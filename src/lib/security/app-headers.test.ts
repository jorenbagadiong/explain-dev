import { describe, expect, it, vi } from "vitest";
import { resolvePreviewConfiguration } from "../../../preview-host/config.mjs";
import { previewSecurityHeaders } from "../../../preview-host/policy.mjs";
import { APP_PATH_SOURCE, applicationContentSecurityPolicy, applicationHeaders, LAB_RUNTIME_SOURCE, previewFrameSource } from "./app-headers.mjs";

type Rule = { source: string; headers: { key: string; value: string }[] };
const dedicated = resolvePreviewConfiguration({ mode: "production", previewOrigin: "https://sandbox.example.net", appOrigin: "https://learn.example.com" });
const profiles = {
  blocked: resolvePreviewConfiguration({}),
  "same-origin": resolvePreviewConfiguration({ mode: "local" }),
  "dedicated-local": resolvePreviewConfiguration({ mode: "local", previewOrigin: "http://127.0.0.1:4100" }),
  dedicated,
};
const expectedFrameSource = { blocked: "'none'", "same-origin": "'self'", "dedicated-local": "http://127.0.0.1:4100", dedicated: "https://sandbox.example.net" };

// Mirror Next's path-to-regexp handling of these sources for the paths that matter.
function matches(source: string, pathname: string): boolean {
  const named = /^\/:path\((.*)\)$/.exec(source);
  if (named) return new RegExp(`^/${named[1]}$`).test(pathname);
  const wildcard = /^(.*)\/:path\*$/.exec(source);
  if (wildcard) return pathname === wildcard[1] || pathname.startsWith(`${wildcard[1]}/`);
  return source === pathname;
}
function effective(rules: Rule[], pathname: string) {
  const headers = new Map<string, string>();
  const cspRules: string[] = [];
  for (const rule of rules.filter((candidate) => matches(candidate.source, pathname))) {
    for (const header of rule.headers) {
      if (header.key === "Content-Security-Policy") cspRules.push(rule.source);
      headers.set(header.key, header.value);
    }
  }
  return { headers, cspRules };
}
const directive = (csp: string, name: string) => csp.split("; ").find((entry) => entry.startsWith(`${name} `));
const appPaths = ["/", "/frontend/react/use-state", "/frontend", "/practice", "/practice/react/use-state-counter", "/practice-notes", "/_next/static/chunks/app.js"];

describe("ED-025 R9: application security headers", () => {
  it.each(Object.keys(profiles) as (keyof typeof profiles)[])("gives every path exactly one CSP in %s mode", (mode) => {
    expect(profiles[mode].mode).toBe(mode);
    const rules = applicationHeaders(profiles[mode]) as Rule[];
    for (const pathname of [...appPaths, "/lab-runtime/preview.html", "/lab-runtime/runtime.js"]) expect(effective(rules, pathname).cspRules, pathname).toHaveLength(1);
  });

  it.each(Object.keys(profiles) as (keyof typeof profiles)[])("uses one identical CSP on every application path in %s mode (client navigation keeps the first document's CSP)", (mode) => {
    const rules = applicationHeaders(profiles[mode]) as Rule[];
    const policies = new Set(appPaths.map((pathname) => effective(rules, pathname).headers.get("Content-Security-Policy")));
    expect(policies.size).toBe(1);
    const [csp] = policies;
    expect(directive(csp!, "frame-src")).toBe(`frame-src ${expectedFrameSource[mode]}`);
    expect(directive(csp!, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(previewFrameSource(profiles[mode])).toBe(expectedFrameSource[mode]);
  });

  it("protects pages from framing and disallows plugins, other frames and base/form redirection", () => {
    const { headers } = effective(applicationHeaders(dedicated) as Rule[], "/frontend/react/use-state");
    expect(headers.get("Content-Security-Policy")).toBe("base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'none'; frame-src https://sandbox.example.net");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.get("Permissions-Policy")).toContain("camera=()");
    expect(headers.get("Permissions-Policy")).toContain("microphone=()");
  });

  it("does not claim script/style protection it cannot enforce on static App Router pages", () => {
    expect(applicationContentSecurityPolicy("'none'")).not.toMatch(/script-src|style-src|default-src|unsafe-inline|unsafe-eval/);
  });

  it("leaves the same-origin fallback document embeddable with its unchanged preview policy", () => {
    const { headers } = effective(applicationHeaders(profiles["same-origin"]) as Rule[], "/lab-runtime/preview.html");
    expect([...headers].map(([key, value]) => ({ key, value }))).toEqual(previewSecurityHeaders(["'self'"]));
    expect(headers.has("X-Frame-Options")).toBe(false);
    expect(headers.get("Content-Security-Policy")).toContain("sandbox allow-scripts");
    expect(headers.get("Content-Security-Policy")).toContain("frame-ancestors 'self'");
  });

  it("emits HSTS only for a validated HTTPS dedicated configuration", () => {
    expect(effective(applicationHeaders(dedicated) as Rule[], "/").headers.get("Strict-Transport-Security")).toBe("max-age=31536000");
    for (const preview of [profiles.blocked, profiles["same-origin"], profiles["dedicated-local"]]) {
      expect(effective(applicationHeaders(preview) as Rule[], "/").headers.has("Strict-Transport-Security")).toBe(false);
    }
  });

  it("rejects malformed frame sources", () => {
    for (const source of ["*", "https:", "https://a.example.com; script-src *", "'unsafe-inline'", ""]) expect(() => applicationContentSecurityPolicy(source)).toThrow();
  });

  it("uses disjoint source patterns", () => {
    expect([APP_PATH_SOURCE, LAB_RUNTIME_SOURCE]).toEqual(["/:path((?!lab-runtime/).*)", "/lab-runtime/:path*"]);
    expect(matches(APP_PATH_SOURCE, "/practice")).toBe(true);
    expect(matches(APP_PATH_SOURCE, "/lab-runtime/preview.html")).toBe(false);
    expect(matches(APP_PATH_SOURCE, "/lab-runtime-notes")).toBe(true);
  });

  it("wires next.config.ts to the shared policy", async () => {
    vi.stubEnv("NEXT_PUBLIC_LAB_PREVIEW_ORIGIN", "https://sandbox.example.net");
    vi.stubEnv("NEXT_PUBLIC_LAB_APP_ORIGIN", "https://learn.example.com");
    vi.resetModules();
    const { default: config } = await import("../../../next.config");
    expect(await config.headers!()).toEqual(applicationHeaders(dedicated));
    vi.unstubAllEnvs();
  });

  it("fails a declared release build that is not dedicated", async () => {
    vi.stubEnv("LAB_RELEASE_PROFILE", "production");
    vi.stubEnv("NEXT_PUBLIC_LAB_PREVIEW_MODE", "local");
    vi.resetModules();
    await expect(import("../../../next.config")).rejects.toThrow(/requires a dedicated HTTPS preview configuration/);
    vi.unstubAllEnvs();
  });
});
