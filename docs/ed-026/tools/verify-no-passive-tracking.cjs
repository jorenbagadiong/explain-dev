/* eslint-disable @typescript-eslint/no-require-imports */
// ED-026: browsing never records activity; Phase 3 explicitly ships only the lesson control.
// Run against a production build (any profile): yarn build && yarn start -p 3118
//   ENGINE=chromium|firefox node docs/ed-026/tools/verify-no-passive-tracking.cjs
// Reports go to OUT (default /tmp/explain-dev-ed026). Fresh browser contexts only.
const fs = require("node:fs");
const pw = require(process.env.PLAYWRIGHT_CORE || "/home/joren/.cache/yarn/v6/npm-playwright-core-1.64.1-ca9ec82d7da6ced1b2326ec59ef097aaa9a29f94-integrity/node_modules/playwright-core");
const engine = process.env.ENGINE || "chromium";
const base = process.env.BASE || "http://localhost:3118";
const out = `${process.env.OUT || "/tmp/explain-dev-ed026"}/${engine}`;
const report = { engine, checks: [], errors: [] };
const check = (name, passed, evidence) => { report.checks.push({ name, passed: Boolean(passed), evidence }); if (!passed) console.log("FAIL", name, JSON.stringify(evidence)); };
// Phase 3 intentionally ships a small explicit lesson control; backup/restore must remain absent.
const MARKERS = ["explain-dev-backup", "no-restorable-data"];
const lessons = ["/frontend/react/use-state", "/frontend/react/introduction-to-react", "/frontend/react/use-ref", "/frontend/react/rendering-lists"];

(async () => {
  const browser = await pw[engine].launch(engine === "chromium" ? { executablePath: process.env.CHROME_PATH || "/home/joren/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome" } : {});
  report.browser = browser.version();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addInitScript(() => {
      if (top !== self) return;
      const writes = [];
      Object.defineProperty(window, "__ed26Writes", { value: writes });
      const set = Storage.prototype.setItem, remove = Storage.prototype.removeItem, clear = Storage.prototype.clear;
      Storage.prototype.setItem = function (key, value) { writes.push(`set:${key}`); return set.call(this, key, value); };
      Storage.prototype.removeItem = function (key) { writes.push(`remove:${key}`); return remove.call(this, key); };
      Storage.prototype.clear = function () { writes.push("clear"); return clear.call(this); };
    });
    const scripts = new Map();
    context.on("response", async (response) => {
      if (!response.url().startsWith(`${base}/_next/static/`) || !response.url().endsWith(".js")) return;
      try { scripts.set(response.url(), await response.text()); } catch { /* redirects */ }
    });
    context.on("weberror", (error) => report.errors.push(String(error.error())));
    const page = await context.newPage();
    const visited = [];
    for (const path of ["/", ...lessons, "/practice", "/practice/react/use-state-counter"]) {
      await page.goto(base + path, { waitUntil: "networkidle" });
      visited.push(path);
      if (path.startsWith("/frontend/react/")) {
        for (const mode of ["Quick Review", "Interview", "Learn"]) {
          await page.getByRole("button", { name: mode, exact: true }).click();
          await page.waitForTimeout(150);
        }
        await page.mouse.wheel(0, 4000);
        await page.waitForTimeout(300);
      }
      const writes = await page.evaluate(() => window.__ed26Writes.slice());
      const progressWrites = writes.filter((entry) => /explain-dev:/.test(entry) || entry === "clear");
      check(`${path}: browsing, mode switches and scrolling write no Explain Dev progress`, progressWrites.length === 0, writes);
      check(`${path}: lesson activity key is absent`, await page.evaluate(() => window.localStorage.getItem("explain-dev:v1:lesson-activity")) === null);
    }
    // Client-side navigation from a lesson into the Coding Lab (no editing).
    await page.goto(base + "/frontend/react/use-state", { waitUntil: "networkidle" });
    await page.getByRole("link", { name: "Open Build a Counter", exact: true }).click();
    await page.locator(".cm-content").waitFor();
    await page.waitForTimeout(1500);
    const afterNavigation = await page.evaluate(() => window.__ed26Writes.filter((entry) => /explain-dev:/.test(entry)));
    check("lesson → challenge navigation without editing writes nothing", afterNavigation.length === 0, afterNavigation);
    const keys = await page.evaluate(() => Object.keys(window.localStorage));
    check("no Explain Dev keys exist after browsing", !keys.some((key) => key.startsWith("explain-dev:")), keys);
    const shipped = [...scripts].filter(([, body]) => MARKERS.some((marker) => body.includes(marker))).map(([url]) => url);
    check(`no loaded script (${scripts.size}) contains backup or restore code`, scripts.size > 0 && shipped.length === 0, shipped);
    check("no application errors", report.errors.length === 0, report.errors);
    report.visited = visited;
    await context.close();
  } catch (error) {
    report.errors.push(String(error && error.stack || error));
  } finally {
    await browser.close();
  }
  const failed = report.checks.filter((entry) => !entry.passed);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(`${out}/no-passive-tracking.json`, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ engine, browser: report.browser, checks: report.checks.length, failed: failed.map((entry) => entry.name), errors: report.errors }));
  process.exitCode = failed.length || report.errors.length ? 1 : 0;
})().catch((error) => { console.error(error); process.exitCode = 1; });
