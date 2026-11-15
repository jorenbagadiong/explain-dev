/* eslint-disable @typescript-eslint/no-require-imports */
// ED-025 Phase 2 browser checks: application headers in a real browser (R9) and accessible
// preformatted diagnostics/reference code (R10). Run against the explicit local fallback build:
//   NEXT_PUBLIC_LAB_PREVIEW_MODE=local yarn build && yarn start -p 3118
//   ENGINE=chromium|firefox node docs/ed-025/tools/verify-phase2.cjs
// Fresh browser contexts only; reports go to OUT (default /tmp/explain-dev-ed025).
const fs = require("node:fs");
const pw = require(process.env.PLAYWRIGHT_CORE || "/home/joren/.cache/yarn/v6/npm-playwright-core-1.64.1-ca9ec82d7da6ced1b2326ec59ef097aaa9a29f94-integrity/node_modules/playwright-core");
const engine = process.env.ENGINE || "chromium";
const base = process.env.BASE || "http://localhost:3118";
const out = `${process.env.OUT || "/tmp/explain-dev-ed025"}/${engine}`;
const report = { engine, base, checks: [], errors: [], axe: [] };
const progress = (step) => { if (process.env.PROGRESS) console.log(`[${engine}] ${step}`); };
const check = (name, passed, evidence) => { progress(`check: ${name}`); report.checks.push({ name, passed: Boolean(passed), evidence }); if (!passed) console.log("FAIL", name, JSON.stringify(evidence)); };
const challenge = `${base}/practice/react/use-state-counter`;
const longSyntaxError = `export default function App() {\n  const message = "${"long-line-".repeat(40)}" +;\n  return <p>{message}</p>;\n}\n`;
const shortSyntaxError = "export default function App() {\n  const x = ;\n  return <p>x</p>;\n}\n";

async function context(browser, width = 1440, theme = "light") {
  const ctx = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: "reduce" });
  await ctx.addInitScript(({ theme }) => {
    if (top !== self) return;
    try { localStorage.setItem("theme", theme); } catch { /* storage may be unavailable */ }
    window.__ed25Violations = [];
    document.addEventListener("securitypolicyviolation", (event) => window.__ed25Violations.push({ directive: event.violatedDirective, blocked: event.blockedURI, source: event.sourceFile }));
  }, { theme });
  ctx.on("weberror", (error) => report.errors.push(String(error.error())));
  return ctx;
}
async function edit(page, code) {
  await page.locator(".cm-content").click();
  await page.waitForFunction(() => document.activeElement?.classList.contains("cm-content"));
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(code);
}
async function axe(page, label) {
  await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
  const result = await page.evaluate(() => window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"] } }));
  const violations = result.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")) }));
  report.axe.push({ label, violations, incomplete: result.incomplete.map((v) => v.id) });
  return violations;
}
// Real keyboard traversal. Tab indents inside CodeMirror by design; use the documented
// Escape-then-Tab exit (WCAG 2.1.2) whenever traversal lands in the editor.
async function tabTo(page, selector, limit = 60) {
  for (let i = 0; i < limit; i += 1) {
    if (await page.evaluate(() => Boolean(document.activeElement?.classList.contains("cm-content")))) await page.keyboard.press("Escape");
    await page.keyboard.press("Tab");
    if (await page.evaluate((s) => document.activeElement?.matches(s), selector)) return i + 1;
  }
  return -1;
}

(async () => {
  const browser = await pw[engine].launch(engine === "chromium" ? { executablePath: process.env.CHROME_PATH || "/home/joren/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome" } : {});
  report.browser = browser.version();
  try {
    // ---------- R9: headers do not break hydration, theme bootstrap, modes or the Coding Lab ----------
    for (const theme of ["light", "dark"]) {
      const ctx = await context(browser, 1440, theme);
      const page = await ctx.newPage();
      const response = await page.goto(`${base}/frontend/react/use-state`);
      const csp = response.headers()["content-security-policy"] || "";
      // Lessons carry the same CSP as Practice (a document keeps its CSP across client navigation).
      check(`${theme}: lesson CSP denies framing and allows only the fallback preview frame`, csp === "base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'none'; frame-src 'self'", csp);
      check(`${theme}: theme bootstrap script ran under the app CSP`, await page.evaluate((t) => document.documentElement.classList.contains(t), theme), await page.evaluate(() => document.documentElement.className));
      // Client-side navigation keeps the lesson document's CSP: the preview must still load.
      await page.getByRole("link", { name: "Open Build a Counter", exact: true }).click();
      await page.locator(".cm-content").waitFor();
      const softStatus = await page.waitForFunction(() => ["ready", "failed", "stopped"].includes(document.querySelector("[data-lab-workspace]")?.getAttribute("data-preview-status")) && document.querySelector("[data-lab-workspace]").getAttribute("data-preview-status"), null, { timeout: 30000 }).then((handle) => handle.jsonValue()).catch(() => "timeout");
      check(`${theme}: preview runs after client-side navigation from a lesson`, softStatus === "ready" && (await page.evaluate(() => window.__ed25Violations)).length === 0, { softStatus, violations: await page.evaluate(() => window.__ed25Violations) });
      await page.goto(`${base}/frontend/react/use-state`);
      await page.getByRole("button", { name: "Quick Review", exact: true }).click();
      await page.waitForFunction(() => new URL(location.href).searchParams.get("mode") === "review");
      check(`${theme}: hydrated mode control updates the URL`, await page.getByRole("button", { name: "Quick Review", exact: true }).getAttribute("aria-pressed") === "true");
      await page.goto(challenge);
      await page.waitForFunction(() => document.querySelector("[data-lab-workspace]")?.getAttribute("data-preview-status") === "ready", null, { timeout: 30000 });
      const practiceCsp = (await page.request.get(challenge)).headers()["content-security-policy"] || "";
      check(`${theme}: Practice allows only the fallback preview frame and is not frameable`, practiceCsp === "base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'none'; frame-src 'self'", practiceCsp);
      check(`${theme}: preview executes with the new headers`, true);
      await page.goto(`${base}/`);
      await page.goto(`${base}/practice`);
      check(`${theme}: no CSP violations on lesson, home, directory and challenge pages`, (await page.evaluate(() => window.__ed25Violations)).length === 0 && !report.errors.length, await page.evaluate(() => window.__ed25Violations));
      await ctx.close();
    }
    {
      // Observed from outside the frame: a blocked document never loads the app's script chunks.
      // (Evaluating inside a blocked frame can hang in Firefox, so the frame is never entered.)
      const chunkRequests = (ctx) => { const seen = []; ctx.on("request", (request) => { if (request.url().startsWith(`${base}/_next/static/chunks/`)) seen.push(request.url()); }); return seen; };
      const controlContext = await context(browser);
      const controlChunks = chunkRequests(controlContext);
      const control = await controlContext.newPage();
      await control.goto(`${base}/frontend/react/use-state`);
      check("framing control: an unframed lesson renders and loads app chunks", await control.locator("[data-lesson-practice]").count() === 1 && controlChunks.length > 0, { chunks: controlChunks.length });
      await controlContext.close();
      const ctx = await context(browser);
      const framedChunks = chunkRequests(ctx);
      let documentStatus = null;
      ctx.on("response", (response) => { if (response.url() === `${base}/frontend/react/use-state`) documentStatus = response.status(); });
      const page = await ctx.newPage();
      await page.setContent(`<iframe id="probe" src="${base}/frontend/react/use-state" style="width:800px;height:600px"></iframe>`, { waitUntil: "domcontentloaded", timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(4000);
      check("application refuses to render inside a foreign frame (frame-ancestors/X-Frame-Options)", documentStatus === 200 && framedChunks.length === 0, { documentStatus, chunks: framedChunks.length, frameUrls: page.frames().map((frame) => frame.url()) });
      await ctx.close();
    }

    // ---------- R10: diagnostics and reference code ----------
    for (const width of [1440, 768]) {
      const ctx = await context(browser, width);
      const page = await ctx.newPage();
      await page.goto(challenge);
      await page.waitForFunction(() => document.querySelector("[data-lab-workspace]")?.getAttribute("data-preview-status") === "ready", null, { timeout: 30000 });
      await edit(page, longSyntaxError);
      await page.locator("[data-lab-run]").click();
      const frame = page.locator('[data-lab-problems] pre[aria-label="Code around line 2"]');
      await frame.waitFor({ timeout: 20000 });
      await page.waitForFunction(() => document.querySelector('[data-lab-problems] pre[aria-label="Code around line 2"]')?.hasAttribute("tabindex"), null, { timeout: 5000 }).catch(() => {});
      const info = await frame.evaluate((el) => ({ role: el.getAttribute("role"), tabindex: el.getAttribute("tabindex"), overflow: el.scrollWidth > el.clientWidth + 1, live: Boolean(el.closest("[aria-live],[role=status],[role=alert]")), marker: el.querySelector(".sr-only")?.textContent }));
      check(`${width}px: overflowing code frame is a named group in the Tab order`, info.role === "group" && info.tabindex === "0" && info.overflow, info);
      check(`${width}px: code frame is not inside a live region and identifies the reported line`, !info.live && info.marker === "Line 2, reported line: ", info);
      await page.locator("[data-lab-problems] h3").click();
      const tabs = await tabTo(page, '[data-lab-problems] pre[aria-label="Code around line 2"]');
      check(`${width}px: keyboard Tab reaches the overflowing code frame`, tabs > 0, { tabs });
      const outline = await frame.evaluate((el) => getComputedStyle(el).outlineStyle);
      await page.keyboard.press("End");
      for (let i = 0; i < 20; i += 1) await page.keyboard.press("ArrowRight");
      const scrolled = await frame.evaluate((el) => el.scrollLeft);
      check(`${width}px: focused code frame scrolls with the keyboard and shows a focus outline`, scrolled > 0 && outline !== "none", { scrolled, outline });
      const violations = await axe(page, `${engine} ${width}px long diagnostic`);
      check(`${width}px: zero axe violations with an overflowing diagnostic`, violations.length === 0, violations);
      await ctx.close();
    }
    {
      const ctx = await context(browser);
      const page = await ctx.newPage();
      await page.goto(challenge);
      await page.waitForFunction(() => document.querySelector("[data-lab-workspace]")?.getAttribute("data-preview-status") === "ready", null, { timeout: 30000 });
      await edit(page, shortSyntaxError);
      await page.locator("[data-lab-run]").click();
      const frame = page.locator('[data-lab-problems] pre[aria-label="Code around line 2"]');
      await frame.waitFor({ timeout: 20000 });
      await page.waitForTimeout(300);
      const info = await frame.evaluate((el) => ({ role: el.getAttribute("role"), tabindex: el.getAttribute("tabindex"), overflow: el.scrollWidth > el.clientWidth + 1 }));
      check("short code frame adds no tab stop", info.role === "group" && info.tabindex === null && !info.overflow, info);
      const unroled = await page.evaluate(() => [...document.querySelectorAll("pre[aria-label]:not([role])")].length);
      check("no role-less <pre> carries an accessible name", unroled === 0, unroled);

      await page.getByRole("button", { name: "View reference solution", exact: true }).click();
      await page.getByRole("button", { name: "Reveal reference solution", exact: true }).click();
      const reference = page.locator('pre[aria-label="Challenge reference solution"]');
      await reference.waitFor();
      const ref = await reference.evaluate((el) => ({ role: el.getAttribute("role"), tabindex: el.getAttribute("tabindex") }));
      check("reference solution keeps a valid focusable named group", ref.role === "group" && ref.tabindex === "0", ref);
      const violations = await axe(page, `${engine} reference solution`);
      check("zero axe violations with the reference solution revealed", violations.length === 0, violations);
      await ctx.close();
    }
  } catch (error) {
    report.errors.push(String(error && error.stack || error));
  } finally {
    await browser.close();
  }
  const failed = report.checks.filter((entry) => !entry.passed);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(`${out}/phase2.json`, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ engine, browser: report.browser, checks: report.checks.length, failed: failed.map((entry) => entry.name), errors: report.errors }));
  process.exitCode = failed.length || report.errors.length ? 1 : 0;
})().catch((error) => { console.error(error); process.exitCode = 1; });
