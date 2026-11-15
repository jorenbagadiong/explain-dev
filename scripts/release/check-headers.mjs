// Read-only deployment header validation for an explicitly supplied app and preview origin.
// It never discovers, deploys or modifies anything; it only issues GET requests.
//
// Usage:
//   node scripts/release/check-headers.mjs --app-origin https://app.example --preview-origin https://sandbox.example \
//     [--alias https://www.app.example] [--practice-path /practice/react/use-state-counter] [--json report.json]
//   Local fixtures only: add --allow-insecure-localhost to accept http://localhost / http://127.0.0.1 origins.
// Environment fallbacks: RELEASE_APP_ORIGIN, RELEASE_PREVIEW_ORIGIN, RELEASE_APP_ALIASES (comma-separated).
// Exit codes: 0 no critical failures, 1 critical failure(s), 2 invalid invocation.
import { writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import { parseOrigin } from "../../preview-host/policy.mjs";

const LOOPBACK = new Set(["localhost", "127.0.0.1"]);
const SAFE_REFERRER = new Set(["no-referrer", "same-origin", "strict-origin", "strict-origin-when-cross-origin"]);
const BROAD_SOURCE = /^(?:\*|https?:|data:|blob:|filesystem:|ws:|wss:|\*\..*|https?:\/\/\*.*)$/i;
const DEFAULT_PRACTICE_PATH = "/practice/react/use-state-counter";
const ONE_YEAR = 31_536_000;

export function isLoopback(origin) {
  try { return LOOPBACK.has(new URL(origin).hostname); } catch { return false; }
}

/** Validates an origin argument. Loopback http is accepted only for explicit local-fixture runs. */
export function validateTargetOrigin(value, name, { allowInsecureLocalhost = false } = {}) {
  const origin = parseOrigin(value, name);
  if (origin.startsWith("http://") && !(allowInsecureLocalhost && isLoopback(origin))) throw new Error(`${name} must use https:// (http is accepted only for localhost fixtures with --allow-insecure-localhost).`);
  return origin;
}

/** Parses one or more Content-Security-Policy header values (comma-joined by fetch) into policies. */
export function parseCsp(value) {
  if (!value) return [];
  return value.split(",").map((policy) => {
    const directives = new Map();
    for (const part of policy.split(";")) {
      const tokens = part.trim().split(/\s+/).filter(Boolean);
      if (!tokens.length) continue;
      const name = tokens[0].toLowerCase();
      if (!directives.has(name)) directives.set(name, tokens.slice(1));
    }
    return directives;
  }).filter((policy) => policy.size);
}

/** The effective source list for a directive: every enforced policy must allow a source. */
function directiveSources(policies, name, fallback) {
  const lists = policies.map((policy) => policy.get(name) ?? (fallback ? policy.get(fallback) : undefined)).filter(Boolean);
  if (!lists.length) return undefined;
  return lists.reduce((allowed, list) => allowed.filter((source) => list.includes(source)));
}

// Follows redirects only among the explicitly supplied origins; a redirect anywhere else is
// recorded and returned as the final response without contacting the unexpected host.
async function request(fetchImpl, url, timeoutMs, allowedOrigins) {
  const chain = [];
  let current = url;
  for (let hop = 0; hop < 6; hop += 1) {
    const response = await fetchImpl(current, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(timeoutMs), headers: { "user-agent": "explain-dev-release-check/1" } });
    const location = response.headers.get("location");
    chain.push({ url: current, status: response.status, location: location ?? undefined });
    if (response.status >= 300 && response.status < 400 && location) {
      const next = new URL(location, current);
      if (!allowedOrigins.has(next.origin)) {
        await response.body?.cancel();
        return { finalUrl: next.href, status: response.status, headers: response.headers, body: "", chain, redirected: true, leftAllowedOrigins: true };
      }
      await response.body?.cancel();
      current = next.href;
      continue;
    }
    const body = await response.text();
    return { finalUrl: current, status: response.status, headers: response.headers, body, chain, redirected: chain.length > 1 };
  }
  throw new Error("Too many redirects");
}

class Results {
  constructor() { this.items = []; }
  add(scope, id, severity, passed, message, detail) { this.items.push({ scope, id, severity, status: passed ? "pass" : "fail", message, ...(detail === undefined ? {} : { detail }) }); }
  skip(scope, id, severity, message) { this.items.push({ scope, id, severity, status: "skip", message }); }
}

function checkCommon(results, scope, response, { https, local }) {
  const nosniff = (response.headers.get("x-content-type-options") || "").toLowerCase();
  results.add(scope, "nosniff", "critical", nosniff === "nosniff", "X-Content-Type-Options is nosniff", nosniff || null);
  if (https) {
    const hsts = response.headers.get("strict-transport-security");
    const maxAge = Number(/max-age=(\d+)/i.exec(hsts || "")?.[1] ?? NaN);
    return { hsts, maxAge };
  }
  return { hsts: null, maxAge: NaN, local };
}

async function checkApp(results, target, get) {
  const { appOrigin, previewOrigin, aliases, practicePath, local } = target;
  const https = appOrigin.startsWith("https://");
  if (https) results.add("app", "https-origin", "critical", true, "App origin uses HTTPS");
  else results.skip("app", "https-origin", "critical", "Loopback fixture over http: HTTPS not verified");

  const root = await get(`${appOrigin}/`);
  const rootOrigin = new URL(root.finalUrl).origin;
  results.add("app", "root-final-origin", "critical", root.status === 200 && rootOrigin === appOrigin, "App root responds 200 on the canonical origin", { status: root.status, finalOrigin: rootOrigin, chain: root.chain.map(({ status, location }) => ({ status, location })) });
  results.add("app", "root-content-type", "critical", /^text\/html\b/i.test(root.headers.get("content-type") || ""), "App root Content-Type is text/html", root.headers.get("content-type"));
  const { hsts, maxAge } = checkCommon(results, "app", root, { https, local });
  const referrer = (root.headers.get("referrer-policy") || "").split(",").map((value) => value.trim().toLowerCase()).filter(Boolean).pop();
  if (!referrer) results.add("app", "referrer-policy", "warning", false, "Referrer-Policy is set (browser default is strict-origin-when-cross-origin)", null);
  else results.add("app", "referrer-policy", "critical", SAFE_REFERRER.has(referrer), "Referrer-Policy does not leak full URLs cross-origin", referrer);
  const permissions = root.headers.get("permissions-policy") || "";
  results.add("app", "permissions-policy", "warning", ["camera=()", "microphone=()", "geolocation=()"].every((feature) => permissions.includes(feature)), "Permissions-Policy disables camera, microphone and geolocation", permissions || null);

  const rootCsp = parseCsp(root.headers.get("content-security-policy"));
  results.add("app", "csp-single", "warning", rootCsp.length === 1, "App root sends exactly one CSP", rootCsp.length);
  const ancestors = directiveSources(rootCsp, "frame-ancestors");
  results.add("app", "frame-ancestors", "critical", Boolean(ancestors) && ancestors.every((source) => source === "'none'" || source === "'self'"), "App cannot be framed by other origins (frame-ancestors 'none' or 'self')", ancestors ?? null);
  const objects = directiveSources(rootCsp, "object-src", "default-src");
  results.add("app", "object-src", "warning", objects?.length === 1 && objects[0] === "'none'", "object-src 'none'", objects ?? null);
  results.add("app", "base-uri", "warning", Boolean(directiveSources(rootCsp, "base-uri")), "base-uri is restricted", directiveSources(rootCsp, "base-uri") ?? null);

  if (https) {
    results.add("app", "hsts", "critical", Number.isFinite(maxAge) && maxAge > 0, "Strict-Transport-Security is present", hsts);
    if (Number.isFinite(maxAge) && maxAge > 0) results.add("app", "hsts-duration", "warning", maxAge >= ONE_YEAR, "HSTS max-age is at least one year", maxAge);
    const insecure = `http://${new URL(appOrigin).host}/`;
    try {
      const plain = await get(insecure);
      results.add("app", "http-redirect", "warning", plain.redirected && new URL(plain.finalUrl).origin === appOrigin, "http:// redirects to the canonical HTTPS origin", plain.chain.map(({ status, location }) => ({ status, location })));
    } catch (error) { results.add("app", "http-redirect", "warning", false, "http:// redirects to the canonical HTTPS origin", String(error.message || error)); }
  } else {
    results.skip("app", "hsts", "critical", "Loopback fixture over http: HSTS is not applicable");
    results.skip("app", "http-redirect", "warning", "Loopback fixture over http: HTTP→HTTPS redirect not applicable");
  }

  for (const alias of aliases) {
    try {
      const response = await get(`${alias}/`);
      const finalOrigin = new URL(response.finalUrl).origin;
      results.add("app", `alias-redirect:${alias}`, "critical", response.redirected && finalOrigin === appOrigin && [301, 308].includes(response.chain[0].status), "Alias permanently redirects to the canonical app origin", { finalOrigin, chain: response.chain.map(({ status, location }) => ({ status, location })) });
    } catch (error) { results.add("app", `alias-redirect:${alias}`, "critical", false, "Alias permanently redirects to the canonical app origin", String(error.message || error)); }
  }
  if (!aliases.length) results.skip("app", "alias-redirect", "critical", "No alias origins supplied (--alias); canonical redirects not verified");

  const practice = await get(`${appOrigin}${practicePath}`);
  results.add("app", "practice-final-origin", "critical", practice.status === 200 && new URL(practice.finalUrl).origin === appOrigin, "Practice page responds 200 on the canonical origin", { status: practice.status, path: practicePath });
  const practiceCsp = parseCsp(practice.headers.get("content-security-policy"));
  results.add("app", "practice-csp-single", "warning", practiceCsp.length === 1, "Practice page sends exactly one CSP", practiceCsp.length);
  const practiceAncestors = directiveSources(practiceCsp, "frame-ancestors");
  results.add("app", "practice-frame-ancestors", "critical", Boolean(practiceAncestors) && practiceAncestors.every((source) => source === "'none'" || source === "'self'"), "Practice page cannot be framed by other origins", practiceAncestors ?? null);
  const frames = directiveSources(practiceCsp, "frame-src", "child-src") ?? directiveSources(practiceCsp, "default-src");
  if (previewOrigin) {
    results.add("app", "practice-frame-src", "critical", Boolean(frames) && frames.includes(previewOrigin) && frames.every((source) => source === previewOrigin), "Practice frame-src allows exactly the preview origin", frames ?? null);
    // A document keeps its CSP across client-side navigation: a lesson that blocks the preview
    // frame would break the Coding Lab after an in-app link to Practice.
    const rootFrames = directiveSources(rootCsp, "frame-src", "child-src") ?? directiveSources(rootCsp, "default-src");
    results.add("app", "root-allows-preview-frame", "critical", !rootFrames || rootFrames.includes(previewOrigin), "Non-Practice pages allow the preview frame (client navigation keeps the first page's CSP)", rootFrames ?? null);
  } else {
    results.skip("app", "practice-frame-src", "critical", "No preview origin supplied");
    results.skip("app", "root-allows-preview-frame", "critical", "No preview origin supplied");
  }
}

async function checkPreview(results, target, get) {
  const { appOrigin, previewOrigin } = target;
  const https = previewOrigin.startsWith("https://");
  if (https) results.add("preview", "https-origin", "critical", true, "Preview origin uses HTTPS");
  else results.skip("preview", "https-origin", "critical", "Loopback fixture over http: HTTPS not verified");
  if (appOrigin) results.add("preview", "separate-origin", "critical", new URL(previewOrigin).hostname !== new URL(appOrigin).hostname, "Preview host name differs from the app host name", { app: new URL(appOrigin).hostname, preview: new URL(previewOrigin).hostname });

  const doc = await get(`${previewOrigin}/preview.html`);
  const docOrigin = new URL(doc.finalUrl).origin;
  results.add("preview", "document-final-origin", "critical", doc.status === 200 && docOrigin === previewOrigin, "preview.html responds 200 on the preview origin", { status: doc.status, finalOrigin: docOrigin });
  results.add("preview", "document-no-redirect", "warning", !doc.redirected, "preview.html is served without redirects", doc.chain.map(({ status, location }) => ({ status, location })));
  results.add("preview", "document-content-type", "critical", /^text\/html\b/i.test(doc.headers.get("content-type") || ""), "preview.html Content-Type is text/html", doc.headers.get("content-type"));
  checkCommon(results, "preview", doc, { https });
  results.add("preview", "no-cookies", "critical", !doc.headers.get("set-cookie"), "preview.html sets no cookies");

  const csp = parseCsp(doc.headers.get("content-security-policy"));
  results.add("preview", "csp-present", "critical", csp.length >= 1, "preview.html sends a CSP", csp.length);
  results.add("preview", "csp-single", "warning", csp.length === 1, "preview.html sends exactly one CSP", csp.length);
  const sandbox = csp.map((policy) => policy.get("sandbox")).find(Boolean);
  results.add("preview", "csp-sandbox", "critical", Boolean(sandbox) && sandbox.length === 1 && sandbox[0] === "allow-scripts", "CSP sandbox grants only allow-scripts", sandbox ?? null);
  for (const name of ["default-src", "connect-src", "frame-src", "worker-src", "object-src", "form-action", "base-uri"]) {
    const sources = directiveSources(csp, name, name === "base-uri" || name === "form-action" ? undefined : "default-src");
    results.add("preview", `csp-${name}`, "critical", sources?.length === 1 && sources[0] === "'none'", `${name} 'none'`, sources ?? null);
  }
  const scripts = directiveSources(csp, "script-src", "default-src");
  results.add("preview", "csp-script-src", "critical", Boolean(scripts) && !scripts.some((source) => BROAD_SOURCE.test(source) && source !== "blob:" || /unsafe-inline|unsafe-eval|strict-dynamic/.test(source)), "script-src has no broad, inline or eval sources", scripts ?? null);
  const ancestors = directiveSources(csp, "frame-ancestors");
  const broad = (ancestors ?? []).filter((source) => BROAD_SOURCE.test(source));
  results.add("preview", "frame-ancestors-restricted", "critical", Boolean(ancestors) && ancestors.length > 0 && !broad.length && !ancestors.includes("'none'"), "frame-ancestors is an explicit allowlist", ancestors ?? null);
  if (appOrigin) results.add("preview", "frame-ancestors-app", "critical", Boolean(ancestors?.includes(appOrigin)), "frame-ancestors includes the app origin", ancestors ?? null);
  const extra = (ancestors ?? []).filter((source) => source !== appOrigin);
  results.add("preview", "frame-ancestors-exact", "warning", !extra.length, "frame-ancestors lists only the app origin", extra);
  if (https) results.add("preview", "frame-ancestors-no-loopback", "critical", !(ancestors ?? []).some((source) => isLoopback(source)), "An HTTPS preview host does not trust loopback parents", ancestors ?? null);

  const permissions = doc.headers.get("permissions-policy") || "";
  results.add("preview", "permissions-policy", "warning", ["camera=()", "microphone=()", "geolocation=()"].every((feature) => permissions.includes(feature)), "Permissions-Policy disables camera, microphone and geolocation", permissions || null);
  const referrer = (doc.headers.get("referrer-policy") || "").toLowerCase();
  results.add("preview", "referrer-policy", "warning", referrer === "no-referrer", "Referrer-Policy is no-referrer", referrer || null);
  const cache = (doc.headers.get("cache-control") || "").toLowerCase();
  results.add("preview", "document-cache", "warning", /no-cache|no-store|max-age=0\b/.test(cache) && !/immutable/.test(cache), "preview.html is revalidated (no-cache) so it cannot pin an old runtime", cache || null);
  if (https) {
    const hsts = doc.headers.get("strict-transport-security");
    results.add("preview", "hsts", "warning", Boolean(hsts && /max-age=[1-9]/i.test(hsts)), "Strict-Transport-Security is present", hsts);
  } else results.skip("preview", "hsts", "warning", "Loopback fixture over http: HSTS is not applicable");

  const runtimePath = /<script\b[^>]*\bsrc="(\/runtime\.[0-9a-f]{16}\.js)"/.exec(doc.body)?.[1];
  results.add("preview", "runtime-referenced", "critical", Boolean(runtimePath), "preview.html references a content-hashed runtime", runtimePath ?? null);
  let runtime;
  if (runtimePath) {
    runtime = await get(`${previewOrigin}${runtimePath}`);
    results.add("preview", "runtime-status", "critical", runtime.status === 200 && !runtime.redirected, "Runtime asset responds 200 without redirect", runtime.status);
    results.add("preview", "runtime-content-type", "critical", /^(?:text|application)\/javascript\b/i.test(runtime.headers.get("content-type") || ""), "Runtime Content-Type is JavaScript", runtime.headers.get("content-type"));
    results.add("preview", "runtime-nosniff", "critical", (runtime.headers.get("x-content-type-options") || "").toLowerCase() === "nosniff", "Runtime X-Content-Type-Options is nosniff");
    const runtimeCache = (runtime.headers.get("cache-control") || "").toLowerCase();
    results.add("preview", "runtime-cache", "warning", /immutable/.test(runtimeCache) && Number(/max-age=(\d+)/.exec(runtimeCache)?.[1] ?? 0) >= ONE_YEAR, "Hashed runtime is cached immutably for at least a year", runtimeCache || null);
    results.add("preview", "runtime-no-cookies", "critical", !runtime.headers.get("set-cookie"), "Runtime sets no cookies");
  } else results.skip("preview", "runtime-status", "critical", "Runtime asset not referenced");

  const missing = await get(`${previewOrigin}/__release-check-${randomUUID()}`);
  results.add("preview", "not-found-status", "critical", missing.status === 404, "Unknown paths return 404 (no SPA fallback to preview.html)", missing.status);
  const missingSandbox = parseCsp(missing.headers.get("content-security-policy")).map((policy) => policy.get("sandbox")).find(Boolean);
  results.add("preview", "not-found-sandbox", "warning", Boolean(missingSandbox) && missingSandbox.join(" ") === "allow-scripts", "404 responses carry the sandbox CSP", missingSandbox ?? null);
  results.add("preview", "not-found-nosniff", "warning", (missing.headers.get("x-content-type-options") || "").toLowerCase() === "nosniff", "404 responses send nosniff");
  return { runtimePath, runtimeBody: runtime?.body };
}

/**
 * @param {{ appOrigin?: string, previewOrigin?: string, aliases?: string[], practicePath?: string, allowInsecureLocalhost?: boolean, fetchImpl?: typeof fetch, timeoutMs?: number }} options
 */
export async function checkDeploymentHeaders(options) {
  const { allowInsecureLocalhost = false, fetchImpl = fetch, timeoutMs = 15_000 } = options;
  if (!options.appOrigin && !options.previewOrigin) throw new Error("Supply --app-origin and/or --preview-origin.");
  const appOrigin = options.appOrigin ? validateTargetOrigin(options.appOrigin, "app origin", { allowInsecureLocalhost }) : undefined;
  const previewOrigin = options.previewOrigin ? validateTargetOrigin(options.previewOrigin, "preview origin", { allowInsecureLocalhost }) : undefined;
  const aliases = (options.aliases ?? []).map((alias) => validateTargetOrigin(alias, "alias origin", { allowInsecureLocalhost }));
  const practicePath = options.practicePath ?? DEFAULT_PRACTICE_PATH;
  if (!/^\/practice(?:\/[a-z0-9-]+)*$/.test(practicePath)) throw new Error("practice path must be a /practice route.");
  const local = [appOrigin, previewOrigin, ...aliases].filter(Boolean).every((origin) => isLoopback(origin));
  const results = new Results();
  const target = { appOrigin, previewOrigin, aliases, practicePath, local };
  const allowedOrigins = new Set([appOrigin, previewOrigin, ...aliases].filter(Boolean));
  if (appOrigin?.startsWith("https://")) allowedOrigins.add(`http://${new URL(appOrigin).host}`);
  const get = (url) => request(fetchImpl, url, timeoutMs, allowedOrigins);
  const errors = [];
  let preview = {};
  if (appOrigin) { try { await checkApp(results, target, get); } catch (error) { errors.push(`app: ${error.message || error}`); results.add("app", "reachable", "critical", false, "App origin is reachable", String(error.message || error)); } }
  else results.skip("app", "all", "critical", "No app origin supplied");
  if (previewOrigin) { try { preview = await checkPreview(results, target, get); } catch (error) { errors.push(`preview: ${error.message || error}`); results.add("preview", "reachable", "critical", false, "Preview origin is reachable", String(error.message || error)); } }
  else results.skip("preview", "all", "critical", "No preview origin supplied");
  const summary = {
    criticalFailures: results.items.filter((item) => item.status === "fail" && item.severity === "critical").length,
    warnings: results.items.filter((item) => item.status === "fail" && item.severity === "warning").length,
    passed: results.items.filter((item) => item.status === "pass").length,
    skipped: results.items.filter((item) => item.status === "skip").length,
  };
  return {
    tool: "explain-dev-release-check-headers",
    version: 1,
    checkedAt: new Date().toISOString(),
    // A loopback run proves the checker and local build only; it is never deployed-host verification.
    environment: local ? "local-fixture" : "deployed",
    target: { appOrigin: appOrigin ?? null, previewOrigin: previewOrigin ?? null, aliases, practicePath },
    summary,
    ok: summary.criticalFailures === 0,
    results: results.items,
    errors,
    runtimePath: preview.runtimePath ?? null,
    runtimeBody: preview.runtimeBody,
  };
}

export function formatReport(report) {
  const icon = { pass: "PASS", fail: "FAIL", skip: "SKIP" };
  const lines = [`Explain Dev header check (${report.environment === "local-fixture" ? "LOCAL FIXTURE — not deployed-host verification" : "deployed origins"})`, `  app: ${report.target.appOrigin ?? "-"}  preview: ${report.target.previewOrigin ?? "-"}`];
  for (const item of report.results) lines.push(`  ${icon[item.status]} ${item.severity === "critical" ? "[critical]" : "[warning] "} ${item.scope}/${item.id}: ${item.message}${item.status === "fail" && item.detail !== undefined ? ` — got ${JSON.stringify(item.detail)}` : ""}`);
  lines.push(`Summary: ${report.summary.passed} passed, ${report.summary.criticalFailures} critical failures, ${report.summary.warnings} warnings, ${report.summary.skipped} skipped.`);
  return lines.join("\n");
}

export function parseArguments(argv, env = {}) {
  const options = { aliases: env.RELEASE_APP_ALIASES ? env.RELEASE_APP_ALIASES.split(",").map((value) => value.trim()).filter(Boolean) : [], appOrigin: env.RELEASE_APP_ORIGIN || undefined, previewOrigin: env.RELEASE_PREVIEW_ORIGIN || undefined };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = () => { const next = argv[index + 1]; if (next === undefined || next.startsWith("--")) throw new Error(`${flag} requires a value.`); index += 1; return next; };
    if (flag === "--app-origin") options.appOrigin = value();
    else if (flag === "--preview-origin") options.previewOrigin = value();
    else if (flag === "--alias") options.aliases.push(value());
    else if (flag === "--practice-path") options.practicePath = value();
    else if (flag === "--json") options.json = value();
    else if (flag === "--timeout") options.timeoutMs = Number(value());
    else if (flag === "--allow-insecure-localhost") options.allowInsecureLocalhost = true;
    else if (flag === "--help") options.help = true;
    else throw new Error(`Unknown option ${flag}.`);
  }
  return options;
}

async function main() {
  let options;
  try { options = parseArguments(process.argv.slice(2), process.env); } catch (error) { console.error(error.message); return 2; }
  if (options.help) { console.log("Usage: node scripts/release/check-headers.mjs --app-origin <https origin> --preview-origin <https origin> [--alias <origin>]... [--practice-path <path>] [--json <file>] [--allow-insecure-localhost]"); return 0; }
  let report;
  try { report = await checkDeploymentHeaders(options); } catch (error) { console.error(error.message || String(error)); return 2; }
  const serializable = { ...report };
  delete serializable.runtimeBody;
  console.log(formatReport(serializable));
  if (options.json) await writeFile(options.json, JSON.stringify(serializable, null, 2) + "\n");
  return report.ok ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = await main();
