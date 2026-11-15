import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { assertReleaseConfiguration, deploymentMarker, DEPLOYMENT_MARKERS, previewHostProfileProblems, resolvePreviewConfiguration } from "../../../preview-host/config.mjs";
import { previewTargetAllowed } from "./preview-target";

const production = { mode: "production", previewOrigin: "https://sandbox.example.net", appOrigin: "https://learn.example.com" };
const root = fileURLToPath(new URL("../../../", import.meta.url));

describe("ED-025 R11: application preview profiles", () => {
  it("keeps explicit loopback development and local production-like testing", () => {
    expect(resolvePreviewConfiguration({ mode: "local" }).mode).toBe("same-origin");
    expect(resolvePreviewConfiguration({ mode: "local", appOrigin: "http://localhost:3118" }).mode).toBe("same-origin");
    expect(resolvePreviewConfiguration({ mode: "local", previewOrigin: "http://127.0.0.1:4100", appOrigin: "http://localhost:3118" }).mode).toBe("dedicated-local");
  });

  it.each(DEPLOYMENT_MARKERS)("refuses the local profile when hosting marker %s is present", (name) => {
    const deployment = deploymentMarker({ [name]: "1" });
    expect(deployment).toBe(name);
    expect(resolvePreviewConfiguration({ mode: "local", deployment })).toEqual({ mode: "blocked", origin: null, url: null, reason: "local-deployment" });
  });

  it("detects only non-empty markers and reports the name, never the value", () => {
    expect(deploymentMarker({})).toBeUndefined();
    expect(deploymentMarker({ VERCEL: "" })).toBeUndefined();
    expect(deploymentMarker({ NETLIFY: "secret-ish-value" })).toBe("NETLIFY");
    expect(deploymentMarker({ CI: "true", GITHUB_ACTIONS: "true" })).toBeUndefined();
  });

  it("blocks a local build that names a public or malformed app origin", () => {
    expect(resolvePreviewConfiguration({ mode: "local", appOrigin: "https://learn.example.com" }).mode).toBe("blocked");
    expect(resolvePreviewConfiguration({ mode: "local", appOrigin: "https://learn.example.com" })).toMatchObject({ reason: "local-origin" });
    const malformed = resolvePreviewConfiguration({ mode: "local", appOrigin: "https://user:pw@learn.example.com" });
    expect(malformed).toMatchObject({ mode: "blocked", reason: "invalid-origin" });
    expect(JSON.stringify(malformed)).not.toContain("pw@");
  });

  it("never allows fallback execution from a public parent even if a configuration were forged", () => {
    expect(previewTargetAllowed({ mode: "same-origin", origin: null, url: "/lab-runtime/preview.html" }, "https://learn.example.com")).toBe(false);
    expect(previewTargetAllowed({ mode: "dedicated-local", origin: "http://127.0.0.1:4100", url: "http://127.0.0.1:4100/preview.html" }, "https://learn.example.com")).toBe(false);
  });

  it("fails a declared release build unless it resolves to dedicated HTTPS execution", () => {
    expect(() => assertReleaseConfiguration(resolvePreviewConfiguration(production), "production")).not.toThrow();
    expect(() => assertReleaseConfiguration(resolvePreviewConfiguration({}), undefined)).not.toThrow();
    expect(() => assertReleaseConfiguration(resolvePreviewConfiguration({}), "")).not.toThrow();
    for (const unsafe of [{}, { mode: "local" }, { mode: "local", previewOrigin: "http://127.0.0.1:4100" }, { ...production, previewOrigin: "https://lab.example.com" }, { ...production, appOrigin: "http://localhost:3118" }]) {
      expect(() => assertReleaseConfiguration(resolvePreviewConfiguration(unsafe), "production")).toThrow(/requires a dedicated HTTPS preview configuration/);
    }
    expect(() => assertReleaseConfiguration(resolvePreviewConfiguration(production), "prod")).toThrow(/must be "production"/);
  });
});

describe("ED-025 R11: preview-host build profiles", () => {
  it("accepts public HTTPS parents for production and loopback parents for local profiles", () => {
    expect(previewHostProfileProblems({ profile: "production", parentOrigins: ["https://learn.example.com"], releaseProfile: "production", deployment: "VERCEL" })).toEqual([]);
    expect(previewHostProfileProblems({ profile: "local", parentOrigins: ["http://localhost:3118"] })).toEqual([]);
    expect(previewHostProfileProblems({ profile: "development", parentOrigins: ["http://localhost:3000", "http://127.0.0.1:3000"] })).toEqual([]);
  });

  it.each([["http://localhost:3118"], ["http://127.0.0.1:3000"], ["https://learn.example.com", "http://localhost:3000"]])("rejects loopback parents in a production preview host: %s", (...parentOrigins) => {
    const problems = previewHostProfileProblems({ profile: "production", parentOrigins });
    expect(problems.join(" ")).toMatch(/must be a public https:\/\/ origin/);
    expect(problems.join(" ")).not.toContain("localhost");
  });

  it("rejects public parents, hosting environments and release declarations for local profiles", () => {
    expect(previewHostProfileProblems({ profile: "local", parentOrigins: ["https://learn.example.com"] })).toHaveLength(1);
    expect(previewHostProfileProblems({ profile: "local", parentOrigins: ["http://localhost:3118"], deployment: "VERCEL" })).toEqual(["The local profile cannot build in a hosting environment (VERCEL is set)."]);
    expect(previewHostProfileProblems({ profile: "development", parentOrigins: ["http://localhost:3000"], releaseProfile: "production" })).toHaveLength(1);
    expect(previewHostProfileProblems({ profile: "production", parentOrigins: [] })).toHaveLength(1);
    expect(previewHostProfileProblems({ profile: "staging", parentOrigins: ["https://learn.example.com"] })).toEqual(["Unknown preview-host profile."]);
  });

  // Exercises the real CLI; every case exits before Vite builds or touches preview-host/dist.
  it.each([
    [[], { LAB_PARENT_ORIGINS: "http://localhost:3118" }, /must be a public https:\/\/ origin/],
    [[], {}, /LAB_PARENT_ORIGINS is required for the production profile/],
    [[], { LAB_PARENT_ORIGINS: "https://learn.example.com/path" }, /must be an exact https:\/\/ origin/],
    [["--local"], { LAB_PARENT_ORIGINS: "https://learn.example.com" }, /must be http:\/\/localhost or http:\/\/127\.0\.0\.1/],
    [["--local"], { LAB_PARENT_ORIGINS: "http://localhost:3118", NETLIFY: "true" }, /hosting environment \(NETLIFY is set\)/],
    [["--dev"], { VERCEL: "1" }, /hosting environment \(VERCEL is set\)/],
    [["--dev", "--local"], {}, /Choose one preview-host profile/],
  ])("CLI %j refuses unsafe configuration", (args, env, message) => {
    const clean = Object.fromEntries(Object.entries(process.env).filter(([name]) => !["LAB_PARENT_ORIGINS", "LAB_RELEASE_PROFILE", ...DEPLOYMENT_MARKERS].includes(name)));
    const result = spawnSync(process.execPath, ["scripts/build-preview-host.mjs", ...args], { cwd: root, env: { ...clean, ...(env as Record<string, string>) } as NodeJS.ProcessEnv, encoding: "utf8", timeout: 20_000 });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(message);
  });
});
