import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { labBuildIdentity } from "../../../scripts/lab-build.mjs";
import { formatSmoke, parseSmokeArguments, runSmoke, SMOKE_CHECKS } from "../../../scripts/release/smoke-test.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const deployed = ["--mode", "deployed", "--app-origin", "https://learn.example.com", "--preview-origin", "https://sandbox.example.net"];

describe("ED-025 R1/R2/R6: release smoke runner", () => {
  it("requires an explicit mode and explicit origins", () => {
    expect(() => parseSmokeArguments([], {})).toThrow(/--mode/);
    expect(() => parseSmokeArguments(["--mode", "deployed"], {})).toThrow(/required/);
    expect(parseSmokeArguments(deployed, {})).toMatchObject({ mode: "deployed", appOrigin: "https://learn.example.com", previewOrigin: "https://sandbox.example.net", engine: "chromium" });
  });

  it.each([
    [["--mode", "deployed", "--app-origin", "http://localhost:3118", "--preview-origin", "http://127.0.0.1:4100"], /https/],
    [["--mode", "local-fixture", "--app-origin", "https://learn.example.com", "--preview-origin", "http://127.0.0.1:4100"], /loopback/],
    [["--mode", "deployed", "--app-origin", "https://learn.example.com", "--preview-origin", "https://learn.example.com"], /must differ/],
    [[...deployed, "--expected-build-id", "abc"], /64 lowercase hex/],
    [[...deployed, "--engine", "webkit"], /chromium or firefox/],
    [[...deployed, "--challenge-path", "https://evil.example/practice"], /challenge-path/],
    [[...deployed, "--deploy"], /Unknown option/],
    [["--mode", "production", ...deployed.slice(2)], /--mode must be/],
  ])("rejects unsafe invocation %j", (argv, message) => {
    expect(() => parseSmokeArguments(argv, {})).toThrow(message);
  });

  it("does nothing on a dry run and never reports it as deployed-host verification", async () => {
    const data = await runSmoke(parseSmokeArguments(["--mode", "dry-run", "--app-origin", "https://learn.example.com", "--preview-origin", "https://sandbox.example.net"], {}));
    expect(data.verification).toBe("dry-run (NOT deployed-host verification)");
    expect(Object.values(data.checks as Record<string, { status: string }>).every((check) => check.status === "skip")).toBe(true);
    expect(Object.keys(data.checks)).toEqual(SMOKE_CHECKS.map(([id]) => id));
    expect(data.expectedBuildId).toBe(labBuildIdentity());
    expect(data.releasePair).toBeNull();
    expect(formatSmoke(data)).toContain("Dry run only: nothing was verified.");
  });

  it("covers every planned release check, with mandatory gates for compatibility and fail-closed behavior", () => {
    const mandatory = SMOKE_CHECKS.filter(([, required]) => required).map(([id]) => id);
    expect(mandatory).toEqual(expect.arrayContaining(["app-available", "preview-available", "security-headers", "runtime-identity", "app-identity", "handshake", "no-source-before-ready", "preview-execution", "grading", "incompatible-identity", "incompatible-retry", "preview-unavailable"]));
    expect(SMOKE_CHECKS.find(([id]) => id === "rollback-pair")?.[1]).toBe(false);
  });

  it("is opt-in only: no build, test or dev script runs it", () => {
    const scripts = JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")).scripts as Record<string, string>;
    for (const [name, command] of Object.entries(scripts)) if (!name.startsWith("release:")) expect(command, name).not.toMatch(/scripts\/release\//);
    expect(scripts["release:smoke"]).toBe("node scripts/release/smoke-test.mjs");
  });

  it("observes only the parent realm and uses fresh contexts without storage writes", () => {
    const source = readFileSync(new URL("../../../scripts/release/smoke-test.mjs", import.meta.url), "utf8");
    expect(source).toContain("if (window.top !== window) return;");
    expect(source).not.toMatch(/localStorage|sessionStorage|indexedDB|storageState|\.fill\(|keyboard\.type/);
    expect(source.match(/browser\.newContext\(/g)).toHaveLength(1);
  });

  it("CLI exits 2 without a mode and 0 for a dry run without network", () => {
    expect(spawnSync(process.execPath, ["scripts/release/smoke-test.mjs"], { cwd: root, encoding: "utf8", timeout: 20_000 }).status).toBe(2);
    const dry = spawnSync(process.execPath, ["scripts/release/smoke-test.mjs", "--mode", "dry-run", "--app-origin", "https://learn.example.com", "--preview-origin", "https://sandbox.example.net"], { cwd: root, encoding: "utf8", timeout: 20_000 });
    expect(dry.status).toBe(0);
    expect(dry.stdout).toContain("dry-run (NOT deployed-host verification)");
  });
});
