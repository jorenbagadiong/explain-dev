// Opt-in release smoke test for an explicitly supplied app/preview pair. Never runs as part of
// build, test or dev. It does not deploy, roll back, or touch real learner data.
//
// Modes (required):
//   --mode dry-run        Validate arguments and print the plan. No network. Never deployed-host verification.
//   --mode local-fixture  Loopback origins only (http://localhost / http://127.0.0.1).
//   --mode deployed       Public https:// origins only. Use only after an authorized deployment.
// Options: --app-origin <origin> --preview-origin <origin> [--alias <origin>]... [--expected-build-id <64 hex>]
//          [--engine chromium|firefox] [--challenge-path /practice/react/use-state-counter] [--json <file>]
// Browser checks need PLAYWRIGHT_CORE=<path to an installed playwright-core>; CHROME_PATH is optional.
// Exit codes: 0 all mandatory checks passed (or dry-run), 1 a mandatory check failed, 2 invalid invocation.
import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { labBuildIdentity } from "../lab-build.mjs";
import { checkDeploymentHeaders, isLoopback, validateTargetOrigin } from "./check-headers.mjs";

const BUILD_ID = /^[0-9a-f]{64}$/;
const DEFAULT_CHALLENGE_PATH = "/practice/react/use-state-counter";
const STATUS_TIMEOUT = 30_000;

export const SMOKE_CHECKS = [
  ["app-available", true, "Application root responds"],
  ["preview-available", true, "Preview document responds"],
  ["security-headers", true, "Deployment headers pass critical checks"],
  ["canonical-redirects", false, "Alias origins redirect to the canonical app origin"],
  ["runtime-identity", true, "Preview runtime carries the expected protocol v5 build identity"],
  ["app-identity", true, "Application client code carries the same build identity"],
  ["handshake", true, "Compatibility handshake reaches ready in a fresh context"],
  ["no-source-before-ready", true, "No learner source crosses before a verified ready"],
  ["preview-execution", true, "Inert starter fixture renders in the preview"],
  ["grading", true, "Grading completes for the inert starter fixture"],
  ["incompatible-identity", true, "A runtime reporting another build identity is rejected without source transfer"],
  ["incompatible-retry", true, "Run succeeds again once the matching runtime is served (rollback recovery)"],
  ["preview-unavailable", true, "Execution fails closed while editing stays available when the preview host is unreachable"],
  ["rollback-pair", false, "Rollback verified by re-running this smoke test against the restored pair"],
];

export function parseSmokeArguments(argv, env = {}) {
  const options = { aliases: [], engine: "chromium", challengePath: DEFAULT_CHALLENGE_PATH, appOrigin: env.RELEASE_APP_ORIGIN || undefined, previewOrigin: env.RELEASE_PREVIEW_ORIGIN || undefined };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = () => { const next = argv[index + 1]; if (next === undefined || next.startsWith("--")) throw new Error(`${flag} requires a value.`); index += 1; return next; };
    if (flag === "--mode") options.mode = value();
    else if (flag === "--app-origin") options.appOrigin = value();
    else if (flag === "--preview-origin") options.previewOrigin = value();
    else if (flag === "--alias") options.aliases.push(value());
    else if (flag === "--expected-build-id") options.expectedBuildId = value();
    else if (flag === "--engine") options.engine = value();
    else if (flag === "--challenge-path") options.challengePath = value();
    else if (flag === "--json") options.json = value();
    else throw new Error(`Unknown option ${flag}.`);
  }
  if (!["dry-run", "local-fixture", "deployed"].includes(options.mode)) throw new Error("--mode must be dry-run, local-fixture or deployed.");
  if (!options.appOrigin || !options.previewOrigin) throw new Error("--app-origin and --preview-origin are required.");
  const local = options.mode === "local-fixture";
  options.appOrigin = validateTargetOrigin(options.appOrigin, "app origin", { allowInsecureLocalhost: local });
  options.previewOrigin = validateTargetOrigin(options.previewOrigin, "preview origin", { allowInsecureLocalhost: local });
  options.aliases = options.aliases.map((alias) => validateTargetOrigin(alias, "alias origin", { allowInsecureLocalhost: local }));
  const origins = [options.appOrigin, options.previewOrigin, ...options.aliases];
  if (local && !origins.every(isLoopback)) throw new Error("local-fixture mode accepts only loopback origins.");
  if (options.mode === "deployed" && origins.some(isLoopback)) throw new Error("deployed mode refuses loopback origins; use --mode local-fixture.");
  if (options.appOrigin === options.previewOrigin) throw new Error("App and preview origins must differ.");
  if (!["chromium", "firefox"].includes(options.engine)) throw new Error("--engine must be chromium or firefox.");
  if (!/^\/practice\/react\/[a-z0-9-]+$/.test(options.challengePath)) throw new Error("--challenge-path must be a /practice/react/<slug> route.");
  if (options.expectedBuildId !== undefined && !BUILD_ID.test(options.expectedBuildId)) throw new Error("--expected-build-id must be 64 lowercase hex characters.");
  return options;
}

class SmokeReport {
  constructor(options, expectedBuildId, expectedBuildIdSource) {
    this.data = {
      tool: "explain-dev-release-smoke", version: 1, startedAt: new Date().toISOString(), mode: options.mode,
      verification: options.mode === "deployed" ? "deployed-host" : options.mode === "local-fixture" ? "local-fixture (NOT deployed-host verification)" : "dry-run (NOT deployed-host verification)",
      target: { appOrigin: options.appOrigin, previewOrigin: options.previewOrigin, aliases: options.aliases, challengePath: options.challengePath, engine: options.engine },
      expectedBuildId, expectedBuildIdSource, checks: Object.fromEntries(SMOKE_CHECKS.map(([id, mandatory, title]) => [id, { title, mandatory, status: "pending" }])),
      releasePair: null, errors: [],
    };
  }
  set(id, passed, detail) { Object.assign(this.data.checks[id], { status: passed ? "pass" : "fail", ...(detail === undefined ? {} : { detail }) }); }
  skip(id, reason) { Object.assign(this.data.checks[id], { status: "skip", reason }); }
  finish() {
    for (const check of Object.values(this.data.checks)) if (check.status === "pending") Object.assign(check, { status: "skip", reason: "Not reached" });
    const checks = Object.values(this.data.checks);
    this.data.summary = {
      passed: checks.filter((check) => check.status === "pass").length,
      failed: checks.filter((check) => check.status === "fail").length,
      skipped: checks.filter((check) => check.status === "skip").length,
      mandatoryNotPassed: Object.entries(this.data.checks).filter(([, check]) => check.mandatory && check.status !== "pass").map(([id]) => id),
    };
    this.data.ok = this.data.mode === "dry-run" ? true : this.data.summary.mandatoryNotPassed.length === 0;
    this.data.finishedAt = new Date().toISOString();
    return this.data;
  }
}

// Observation only: records parent-side port traffic without altering it.
function installTrace() {
  // Parent application realm only; the sandboxed preview realm is never modified.
  if (window.top !== window) return;
  const trace = [];
  Object.defineProperty(window, "__releaseSmokeTrace", { value: trace });
  const send = MessagePort.prototype.postMessage;
  MessagePort.prototype.postMessage = function (message, ...rest) {
    trace.push({ direction: "out", type: message && message.type, source: Boolean(message && message.file && typeof message.file.code === "string"), at: performance.now() });
    return send.call(this, message, ...rest);
  };
  const descriptor = Object.getOwnPropertyDescriptor(MessagePort.prototype, "onmessage");
  Object.defineProperty(MessagePort.prototype, "onmessage", {
    configurable: true, enumerable: descriptor.enumerable, get: descriptor.get,
    set(handler) {
      descriptor.set.call(this, typeof handler === "function" ? function (event) { trace.push({ direction: "in", type: event.data && event.data.type, at: performance.now() }); return handler.call(this, event); } : handler);
    },
  });
}
const sourceGated = (trace) => {
  const firstSource = trace.findIndex((row) => row.direction === "out" && row.source);
  const firstReady = trace.findIndex((row) => row.direction === "in" && row.type === "ready");
  return firstSource === -1 || (firstReady !== -1 && firstReady < firstSource);
};

async function waitForStatus(page, accept) {
  await page.waitForFunction((accepted) => accepted.includes(document.querySelector("[data-lab-workspace]")?.getAttribute("data-preview-status")), accept, { timeout: STATUS_TIMEOUT });
  return page.locator("[data-lab-workspace]").getAttribute("data-preview-status");
}

async function browserChecks(report, options, expectedBuildId, runtimePath) {
  const corePath = process.env.PLAYWRIGHT_CORE;
  if (!corePath) {
    for (const id of ["app-identity", "handshake", "no-source-before-ready", "preview-execution", "grading", "incompatible-identity", "incompatible-retry", "preview-unavailable"]) report.set(id, false, "PLAYWRIGHT_CORE is not set; browser checks could not run.");
    return;
  }
  const pw = createRequire(import.meta.url)(corePath);
  const browser = await pw[options.engine].launch(options.engine === "chromium" && process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  report.data.browser = `${options.engine} ${browser.version()}`;
  const page = async () => {
    // Fresh, isolated context per scenario: no stored progress, discarded afterwards.
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    await context.addInitScript(installTrace);
    const tab = await context.newPage();
    tab.on("pageerror", (error) => report.data.errors.push(`pageerror: ${error.message}`));
    return { context, tab };
  };
  const url = `${options.appOrigin}${options.challengePath}`;
  try {
    // Matching pair: handshake, gated source transfer, execution, grading and app identity.
    {
      const { context, tab } = await page();
      let identityFound = false;
      tab.on("response", async (response) => {
        try {
          if (identityFound || new URL(response.url()).origin !== options.appOrigin || !/javascript/.test(response.headers()["content-type"] || "")) return;
          if ((await response.text()).includes(expectedBuildId)) identityFound = true;
        } catch { /* Response bodies can be unavailable for redirects; ignore. */ }
      });
      await tab.goto(url, { waitUntil: "load" });
      const status = await waitForStatus(tab, ["ready", "failed", "stopped"]).catch((error) => `timeout: ${error.message.split("\n")[0]}`);
      report.set("handshake", status === "ready", { status });
      const trace = await tab.evaluate(() => window.__releaseSmokeTrace);
      report.set("no-source-before-ready", sourceGated(trace) && trace.some((row) => row.direction === "in" && row.type === "ready"), trace.map(({ direction, type, source }) => ({ direction, type, source })));
      const rendered = trace.some((row) => row.direction === "in" && row.type === "rendered");
      report.set("preview-execution", status === "ready" && rendered, { rendered });
      report.set("app-identity", identityFound, identityFound ? "found in application JavaScript" : "expected build identity not found in loaded application JavaScript");
      if (status === "ready") {
        await tab.getByRole("button", { name: "Run Tests", exact: true }).click();
        const summary = await tab.waitForFunction(() => {
          const text = document.querySelector("[data-grading-summary]")?.textContent || "";
          return /\d+ of \d+ tests passed|could not finish|timed out/.test(text) ? text : false;
        }, null, { timeout: STATUS_TIMEOUT }).then((handle) => handle.jsonValue()).catch((error) => `timeout: ${error.message.split("\n")[0]}`);
        report.set("grading", /\d+ of \d+ tests passed/.test(summary), { summary });
      } else report.set("grading", false, "Skipped because the handshake did not reach ready.");
      await context.close();
    }
    // Incompatible identity: serve the real runtime with its identity replaced, original headers kept.
    if (runtimePath) {
      const { context, tab } = await page();
      const other = expectedBuildId.split("").reverse().join("") === expectedBuildId ? "0".repeat(64) : expectedBuildId.split("").reverse().join("");
      let serveOriginal = false;
      await context.route(`${options.previewOrigin}${runtimePath}`, async (route) => {
        const response = await route.fetch();
        const body = await response.text();
        await route.fulfill({ response, body: serveOriginal ? body : body.split(expectedBuildId).join(other) });
      });
      await tab.goto(url, { waitUntil: "load" });
      const status = await waitForStatus(tab, ["ready", "failed", "stopped"]).catch((error) => `timeout: ${error.message.split("\n")[0]}`);
      const trace = await tab.evaluate(() => window.__releaseSmokeTrace);
      report.set("incompatible-identity", status !== "ready" && !trace.some((row) => row.direction === "out" && row.source), { status, sourceSent: trace.some((row) => row.direction === "out" && row.source) });
      serveOriginal = true;
      await tab.locator("[data-lab-run]").click();
      const retry = await waitForStatus(tab, ["ready"]).catch((error) => `timeout: ${error.message.split("\n")[0]}`);
      report.set("incompatible-retry", retry === "ready", { status: retry });
      await context.close();
    } else {
      report.set("incompatible-identity", false, "Runtime path unknown; header check did not find it.");
      report.set("incompatible-retry", false, "Runtime path unknown.");
    }
    // Preview host unreachable: block it in this browser context only.
    {
      const { context, tab } = await page();
      await context.route(`${options.previewOrigin}/**`, (route) => route.abort("connectionrefused"));
      await tab.goto(url, { waitUntil: "load" });
      const status = await waitForStatus(tab, ["ready", "failed", "stopped"]).catch((error) => `timeout: ${error.message.split("\n")[0]}`);
      const trace = await tab.evaluate(() => window.__releaseSmokeTrace);
      const editor = await tab.locator("[data-lab-workspace] .cm-content").count();
      report.set("preview-unavailable", status !== "ready" && !trace.some((row) => row.direction === "out" && row.source) && editor > 0, { status, editorPresent: editor > 0 });
      await context.close();
    }
  } finally {
    await browser.close();
  }
}

export async function runSmoke(options) {
  const expectedBuildId = options.expectedBuildId ?? labBuildIdentity();
  const report = new SmokeReport(options, expectedBuildId, options.expectedBuildId ? "argument" : "local checkout (scripts/lab-build.mjs)");
  if (options.mode === "dry-run") {
    for (const [id] of SMOKE_CHECKS) report.skip(id, "dry-run: no network or browser activity");
    return report.finish();
  }
  let headerReport;
  try {
    headerReport = await checkDeploymentHeaders({ appOrigin: options.appOrigin, previewOrigin: options.previewOrigin, aliases: options.aliases, practicePath: options.challengePath, allowInsecureLocalhost: options.mode === "local-fixture" });
  } catch (error) {
    report.data.errors.push(`headers: ${error.message || error}`);
  }
  if (headerReport) {
    const find = (scope, id) => headerReport.results.find((item) => item.scope === scope && item.id === id);
    report.set("app-available", find("app", "root-final-origin")?.status === "pass", find("app", "root-final-origin")?.detail);
    report.set("preview-available", find("preview", "document-final-origin")?.status === "pass", find("preview", "document-final-origin")?.detail);
    report.set("security-headers", headerReport.ok, { criticalFailures: headerReport.results.filter((item) => item.status === "fail" && item.severity === "critical").map((item) => `${item.scope}/${item.id}`), warnings: headerReport.summary.warnings, skipped: headerReport.results.filter((item) => item.status === "skip").map((item) => `${item.scope}/${item.id}`) });
    const aliasChecks = headerReport.results.filter((item) => item.scope === "app" && item.id.startsWith("alias-redirect:"));
    if (aliasChecks.length) report.set("canonical-redirects", aliasChecks.every((item) => item.status === "pass"), aliasChecks.map((item) => ({ id: item.id, status: item.status })));
    else report.skip("canonical-redirects", "No --alias origins supplied.");
    const runtimeHasId = typeof headerReport.runtimeBody === "string" && headerReport.runtimeBody.includes(expectedBuildId);
    report.set("runtime-identity", runtimeHasId, { runtimePath: headerReport.runtimePath });
    report.data.releasePair = { appOrigin: options.appOrigin, previewOrigin: options.previewOrigin, runtimePath: headerReport.runtimePath, buildId: expectedBuildId };
  }
  try { await browserChecks(report, options, expectedBuildId, headerReport?.runtimePath); } catch (error) { report.data.errors.push(`browser: ${error.message || error}`); }
  report.skip("rollback-pair", "Rollback is verified by re-running this smoke test, with --expected-build-id for the restored pair, after an authorized rollback.");
  return report.finish();
}

export function formatSmoke(data) {
  const lines = [`Explain Dev release smoke test — ${data.verification}`, `  app: ${data.target.appOrigin}  preview: ${data.target.previewOrigin}  build: ${data.expectedBuildId} (${data.expectedBuildIdSource})`];
  for (const [id, check] of Object.entries(data.checks)) lines.push(`  ${check.status.toUpperCase().padEnd(4)} ${check.mandatory ? "[mandatory]" : "[optional] "} ${id}: ${check.title}${check.reason ? ` — ${check.reason}` : ""}${check.status === "fail" && check.detail !== undefined ? ` — ${JSON.stringify(check.detail)}` : ""}`);
  lines.push(`Summary: ${data.summary.passed} passed, ${data.summary.failed} failed, ${data.summary.skipped} skipped.${data.mode === "dry-run" ? " Dry run only: nothing was verified." : ""}`);
  if (data.errors.length) lines.push(`Errors: ${data.errors.join(" | ")}`);
  return lines.join("\n");
}

async function main() {
  let options;
  try { options = parseSmokeArguments(process.argv.slice(2), process.env); } catch (error) {
    console.error(`${error.message}\nUsage: node scripts/release/smoke-test.mjs --mode dry-run|local-fixture|deployed --app-origin <origin> --preview-origin <origin> [--alias <origin>] [--expected-build-id <hex>] [--engine chromium|firefox] [--json <file>]`);
    return 2;
  }
  const data = await runSmoke(options);
  console.log(formatSmoke(data));
  if (options.json) await writeFile(options.json, JSON.stringify(data, null, 2) + "\n");
  return data.ok ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = await main();
