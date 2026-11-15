import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolvePreviewConfiguration } from "../../../preview-host/config.mjs";
import { dedicatedHostHeaders, previewSecurityHeaders, renderDedicatedPreviewHtml } from "../../../preview-host/policy.mjs";
import { createPreviewHostServer } from "../../../preview-host/server.mjs";
import { checkDeploymentHeaders, formatReport, parseArguments, parseCsp, validateTargetOrigin } from "../../../scripts/release/check-headers.mjs";
import { applicationHeaders } from "./app-headers.mjs";

type Report = Awaited<ReturnType<typeof checkDeploymentHeaders>>;
type FixtureResponse = { status?: number; headers?: [string, string][]; body?: string };
const RUNTIME = "runtime.0123456789abcdef.js";
const TEMPLATE = '<!doctype html><link rel="stylesheet" href="/lab-runtime/preview.css"><div id="root"></div><script type="module" src="/lab-runtime/runtime.js"></script>';
const root = fileURLToPath(new URL("../../../", import.meta.url));
const failed = (report: Report, severity = "critical") => report.results.filter((item) => item.status === "fail" && item.severity === severity).map((item) => `${item.scope}/${item.id}`);

/** App headers for a path, applying Next's rule order (last matching rule wins per key). */
function appHeadersFor(preview: ReturnType<typeof resolvePreviewConfiguration>, pathname: string): [string, string][] {
  const map = new Map<string, string>();
  for (const rule of applicationHeaders(preview)) {
    const named = /^\/:path\((.*)\)$/.exec(rule.source);
    const prefix = /^(.*)\/:path\*$/.exec(rule.source)?.[1];
    const match = named ? new RegExp(`^/${named[1]}$`).test(pathname) : prefix !== undefined && (pathname === prefix || pathname.startsWith(`${prefix}/`));
    if (match) for (const header of rule.headers) map.set(header.key, header.value);
  }
  return [...map];
}

// ---------- Simulated HTTPS deployment (no network) ----------
const APP = "https://learn.example.com", PREVIEW = "https://sandbox.example.net", ALIAS = "https://www.learn.example.com";
const dedicated = resolvePreviewConfiguration({ mode: "production", previewOrigin: PREVIEW, appOrigin: APP });
type Overrides = { app?: (pathname: string, base: FixtureResponse) => FixtureResponse | undefined; preview?: (pathname: string, base: FixtureResponse) => FixtureResponse | undefined; alias?: FixtureResponse };
function deployment(overrides: Overrides = {}) {
  const html = renderDedicatedPreviewHtml(TEMPLATE, RUNTIME);
  const previewHeaders = (file?: string): [string, string][] => [...previewSecurityHeaders([APP]).map((header): [string, string] => [header.key, header.value]), ...(file ? dedicatedHostHeaders(file).map((header): [string, string] => [header.key, header.value]) : []), ["Strict-Transport-Security", "max-age=31536000"]];
  const handlers: Record<string, (pathname: string) => FixtureResponse> = {
    [APP]: (pathname) => {
      const base: FixtureResponse = { headers: [["Content-Type", "text/html; charset=utf-8"], ...appHeadersFor(dedicated, pathname)], body: "<!doctype html><title>app</title>" };
      return overrides.app?.(pathname, base) ?? base;
    },
    "http://learn.example.com": () => ({ status: 308, headers: [["Location", `${APP}/`]] }),
    [ALIAS]: () => overrides.alias ?? { status: 308, headers: [["Location", `${APP}/`]] },
    [PREVIEW]: (pathname) => {
      const base: FixtureResponse = pathname === "/preview.html" ? { headers: [["Content-Type", "text/html; charset=utf-8"], ...previewHeaders("preview.html")], body: html }
        : pathname === `/${RUNTIME}` ? { headers: [["Content-Type", "text/javascript; charset=utf-8"], ...previewHeaders(RUNTIME)], body: "export {};" }
          : { status: 404, headers: [["Content-Type", "text/plain"], ...previewHeaders()], body: "Not found" };
      return overrides.preview?.(pathname, base) ?? base;
    },
  };
  const requests: string[] = [];
  const fetchImpl = (async (input: string | URL) => {
    const url = new URL(String(input));
    requests.push(url.href);
    const handler = handlers[url.origin];
    if (!handler) throw new TypeError(`fetch failed: no fixture for ${url.origin}`);
    const { status = 200, headers = [], body = "" } = handler(url.pathname);
    return new Response(status === 308 || status === 301 || status === 302 ? null : body, { status, headers });
  }) as typeof fetch;
  return { fetchImpl, requests };
}
const run = (overrides?: Overrides, options: Partial<Parameters<typeof checkDeploymentHeaders>[0]> = {}) => {
  const { fetchImpl } = deployment(overrides);
  return checkDeploymentHeaders({ appOrigin: APP, previewOrigin: PREVIEW, aliases: [ALIAS], fetchImpl, ...options });
};
const replace = (base: FixtureResponse, name: string, value: string | null): FixtureResponse => ({ ...base, headers: [...(base.headers ?? []).filter(([key]) => key.toLowerCase() !== name.toLowerCase()), ...(value === null ? [] : [[name, value] as [string, string]])] });

describe("ED-025 R2: deployment header validation (simulated HTTPS fixtures)", () => {
  it("passes a correctly configured deployment and only issues GET requests to supplied origins", async () => {
    const { fetchImpl, requests } = deployment();
    const report = await checkDeploymentHeaders({ appOrigin: APP, previewOrigin: PREVIEW, aliases: [ALIAS], fetchImpl });
    expect(failed(report)).toEqual([]);
    expect(failed(report, "warning")).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.environment).toBe("deployed");
    expect(report.results.filter((item) => item.status === "skip")).toEqual([]);
    expect(new Set(requests.map((href) => new URL(href).origin))).toEqual(new Set([APP, "http://learn.example.com", ALIAS, PREVIEW]));
  });

  it.each<[string, Overrides, string]>([
    ["sandbox with allow-same-origin", { preview: (p, b) => (p === "/preview.html" ? replace(b, "Content-Security-Policy", b.headers!.find(([k]) => k === "Content-Security-Policy")![1].replace("sandbox allow-scripts", "sandbox allow-scripts allow-same-origin")) : undefined) }, "preview/csp-sandbox"],
    ["preview CSP missing", { preview: (p, b) => (p === "/preview.html" ? replace(b, "Content-Security-Policy", null) : undefined) }, "preview/csp-present"],
    ["wildcard frame-ancestors", { preview: (p, b) => (p === "/preview.html" ? replace(b, "Content-Security-Policy", "default-src 'none'; script-src 'self' blob:; connect-src 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors *; sandbox allow-scripts") : undefined) }, "preview/frame-ancestors-restricted"],
    ["loopback parent on HTTPS preview", { preview: (p, b) => (p === "/preview.html" ? replace(b, "Content-Security-Policy", b.headers!.find(([k]) => k === "Content-Security-Policy")![1].replace(`frame-ancestors ${APP}`, `frame-ancestors ${APP} http://localhost:3000`)) : undefined) }, "preview/frame-ancestors-no-loopback"],
    ["connect-src opened", { preview: (p, b) => (p === "/preview.html" ? replace(b, "Content-Security-Policy", b.headers!.find(([k]) => k === "Content-Security-Policy")![1].replace("connect-src 'none'", "connect-src https:")) : undefined) }, "preview/csp-connect-src"],
    ["preview sets a cookie", { preview: (p, b) => (p === "/preview.html" ? { ...b, headers: [...b.headers!, ["Set-Cookie", "session=abc"]] } : undefined) }, "preview/no-cookies"],
    ["SPA fallback serves 200 for unknown paths", { preview: (p, b) => (p.startsWith("/__release-check-") ? { ...b, status: 200 } : undefined) }, "preview/not-found-status"],
    ["runtime served as text/plain", { preview: (p, b) => (p === `/${RUNTIME}` ? replace(b, "Content-Type", "text/plain") : undefined) }, "preview/runtime-content-type"],
    ["app missing nosniff", { app: (p, b) => replace(b, "X-Content-Type-Options", null) }, "app/nosniff"],
    ["app frameable by anyone", { app: (p, b) => replace(b, "Content-Security-Policy", "frame-ancestors *") }, "app/frame-ancestors"],
    ["app missing HSTS", { app: (p, b) => replace(b, "Strict-Transport-Security", null) }, "app/hsts"],
    ["unsafe referrer policy", { app: (p, b) => replace(b, "Referrer-Policy", "unsafe-url") }, "app/referrer-policy"],
    ["Practice frames any HTTPS origin", { app: (p, b) => (p.startsWith("/practice") ? replace(b, "Content-Security-Policy", "frame-ancestors 'none'; frame-src https:") : undefined) }, "app/practice-frame-src"],
    ["Practice frames itself instead of the preview host", { app: (p, b) => (p.startsWith("/practice") ? replace(b, "Content-Security-Policy", "frame-ancestors 'none'; frame-src 'self'") : undefined) }, "app/practice-frame-src"],
    ["lessons block the preview frame (breaks client navigation into Practice)", { app: (p, b) => (p.startsWith("/practice") ? undefined : replace(b, "Content-Security-Policy", "frame-ancestors 'none'; frame-src 'none'")) }, "app/root-allows-preview-frame"],
    ["app root redirects off-origin", { app: (p, b) => (p === "/" ? { status: 302, headers: [["Location", "https://elsewhere.example.org/"]] } : b) }, "app/root-final-origin"],
    ["alias serves content instead of redirecting", { alias: { status: 200, headers: [["Content-Type", "text/html"]], body: "dup" } }, `app/alias-redirect:${ALIAS}`],
  ])("reports a critical failure for %s", async (_name, overrides, id) => {
    const report = await run(overrides);
    expect(failed(report)).toContain(id);
    expect(report.ok).toBe(false);
  });

  it("treats duplicate CSP headers and weak defense-in-depth as warnings, not critical failures", async () => {
    const report = await run({ app: (p, b) => ({ ...b, headers: [...b.headers!, ["Content-Security-Policy", "object-src 'none'"]] }), preview: (p, b) => (p === "/preview.html" ? replace(b, "Referrer-Policy", "same-origin") : undefined) });
    expect(failed(report)).toEqual([]);
    expect(failed(report, "warning")).toEqual(expect.arrayContaining(["app/csp-single", "app/practice-csp-single", "preview/referrer-policy"]));
  });

  it("never follows a redirect to an origin that was not supplied", async () => {
    const { fetchImpl, requests } = deployment({ app: (p, b) => (p === "/" ? { status: 302, headers: [["Location", "https://elsewhere.example.org/"]] } : b) });
    const report = await checkDeploymentHeaders({ appOrigin: APP, previewOrigin: PREVIEW, aliases: [ALIAS], fetchImpl });
    expect(failed(report)).toContain("app/root-final-origin");
    expect(requests.some((href) => href.startsWith("https://elsewhere.example.org"))).toBe(false);
  });

  it("reports an unreachable host as a critical failure instead of throwing", async () => {
    const report = await checkDeploymentHeaders({ appOrigin: APP, previewOrigin: "https://down.example.org", fetchImpl: deployment().fetchImpl });
    expect(failed(report)).toContain("preview/reachable");
    expect(report.errors.join(" ")).toContain("preview:");
  });

  it("skips canonical redirect checks explicitly when no alias is supplied", async () => {
    const report = await run(undefined, { aliases: [] });
    expect(report.results.find((item) => item.id === "alias-redirect")).toMatchObject({ status: "skip" });
  });
});

describe("ED-025 R2: invocation safety", () => {
  it("accepts only exact HTTPS origins, and loopback http only when explicitly allowed", () => {
    expect(validateTargetOrigin("https://learn.example.com", "app")).toBe("https://learn.example.com");
    expect(() => validateTargetOrigin("http://learn.example.com", "app", { allowInsecureLocalhost: true })).toThrow(/https/);
    expect(() => validateTargetOrigin("http://localhost:3118", "app")).toThrow(/--allow-insecure-localhost/);
    expect(validateTargetOrigin("http://localhost:3118", "app", { allowInsecureLocalhost: true })).toBe("http://localhost:3118");
    for (const bad of ["https://learn.example.com/", "https://user:pw@learn.example.com", "learn.example.com", "https://*.example.com"]) expect(() => validateTargetOrigin(bad, "app")).toThrow();
  });

  it("parses arguments and environment fallbacks without inventing targets", () => {
    expect(parseArguments([], {})).toEqual({ aliases: [], appOrigin: undefined, previewOrigin: undefined });
    expect(parseArguments(["--alias", "https://a.example"], { RELEASE_APP_ORIGIN: "https://app.example", RELEASE_APP_ALIASES: "https://b.example" })).toMatchObject({ appOrigin: "https://app.example", aliases: ["https://b.example", "https://a.example"] });
    expect(() => parseArguments(["--app-origin"], {})).toThrow(/requires a value/);
    expect(() => parseArguments(["--deploy"], {})).toThrow(/Unknown option/);
  });

  it("parses comma-joined CSP headers as separate enforced policies", () => {
    expect(parseCsp("frame-src 'none'; object-src 'none', frame-src https://a.example").map((policy: Map<string, string[]>) => [...policy.keys()])).toEqual([["frame-src", "object-src"], ["frame-src"]]);
    expect(parseCsp(null)).toEqual([]);
  });

  it("exits 2 without targets and never echoes unrelated environment values", () => {
    const result = spawnSync(process.execPath, ["scripts/release/check-headers.mjs"], { cwd: root, encoding: "utf8", env: { PATH: process.env.PATH ?? "", DEPLOY_TOKEN: "do-not-print-ed025" } as unknown as NodeJS.ProcessEnv, timeout: 20_000 });
    expect(result.status).toBe(2);
    expect(`${result.stdout}${result.stderr}`).not.toContain("do-not-print-ed025");
    const remoteHttp = spawnSync(process.execPath, ["scripts/release/check-headers.mjs", "--app-origin", "http://learn.example.com"], { cwd: root, encoding: "utf8", timeout: 20_000 });
    expect(remoteHttp.status).toBe(2);
  });
});

describe("ED-025 R2: real local fixture servers", () => {
  let previewServer: Server, appServer: Server, dir: string, previewOrigin: string, appOrigin: string;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "ed025-headers-"));
    await writeFile(path.join(dir, "preview.html"), renderDedicatedPreviewHtml(TEMPLATE, RUNTIME));
    await writeFile(path.join(dir, "preview.css"), "body{}");
    await writeFile(path.join(dir, RUNTIME), "export {};");
    appServer = createServer();
    await new Promise<void>((resolve) => appServer.listen(0, "127.0.0.1", resolve));
    appOrigin = `http://127.0.0.1:${(appServer.address() as AddressInfo).port}`;
    previewServer = await createPreviewHostServer({ root: dir, frameAncestors: [appOrigin], onRequest: undefined });
    await new Promise<void>((resolve) => previewServer.listen(0, "127.0.0.1", resolve));
    previewOrigin = `http://localhost:${(previewServer.address() as AddressInfo).port}`;
    const preview = resolvePreviewConfiguration({ mode: "local", previewOrigin });
    appServer.on("request", (request, response) => {
      const pathname = new URL(request.url ?? "/", appOrigin).pathname;
      for (const [key, value] of appHeadersFor(preview, pathname)) response.setHeader(key, value);
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end("<!doctype html><title>fixture</title>");
    });
  });
  afterAll(async () => {
    await new Promise((resolve) => previewServer.close(resolve));
    await new Promise((resolve) => appServer.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });

  it("validates the real preview-host server and the application policy over loopback", async () => {
    const report = await checkDeploymentHeaders({ appOrigin, previewOrigin, allowInsecureLocalhost: true });
    expect(failed(report)).toEqual([]);
    expect(report.environment).toBe("local-fixture");
    expect(report.runtimePath).toBe(`/${RUNTIME}`);
    // HTTPS-only properties are skipped, never reported as verified.
    expect(report.results.filter((item) => item.status === "skip").map((item) => `${item.scope}/${item.id}`)).toEqual(expect.arrayContaining(["app/https-origin", "app/hsts", "preview/https-origin", "preview/hsts", "app/alias-redirect"]));
    expect(formatReport(report)).toContain("LOCAL FIXTURE — not deployed-host verification");
  });
});
