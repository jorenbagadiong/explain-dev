/* eslint-disable @typescript-eslint/no-require-imports */
// Run against a production build with the explicit local preview profile. Reports
// and screenshots stay under /tmp; this runner does not alter earlier QA evidence.
const fs = require("node:fs");
const path = require("node:path");
const pw = require(process.env.PLAYWRIGHT_CORE || "/home/joren/.cache/yarn/v6/npm-playwright-core-1.64.1-ca9ec82d7da6ced1b2326ec59ef097aaa9a29f94-integrity/node_modules/playwright-core");
const engine = process.env.ENGINE || "chromium", base = process.env.BASE || "http://localhost:3118";
const out = `/tmp/explain-dev-ed024/${engine}`;
fs.mkdirSync(out, { recursive: true });
const report = { engine, checks: [], errors: [], violations: [], incomplete: [] };
const check = (name, passed, evidence) => {
  report.checks.push({ name, passed: Boolean(passed), ...(evidence === undefined ? {} : { evidence }) });
  if (!passed) console.log("FAIL", name, JSON.stringify(evidence));
};
const id = "react-use-state-counter", key = `explain-dev:v1:challenge-progress:${id}`;
const lessonPath = "/frontend/react/use-state", challengePath = "/practice/react/use-state-counter";
const gradingSource = fs.readFileSync("src/lib/lab/grading.ts", "utf8");
const challengeSource = fs.readFileSync("src/content/labs/react/use-state-counter.ts", "utf8");
const gradingRevision = /COUNTER_GRADING_REVISION = "([^"]+)"/.exec(gradingSource)[1];
const starterRevision = /starterRevision: "([^"]+)"/.exec(challengeSource)[1];
const solutionSource = fs.readFileSync("src/content/labs/react/use-state-counter-solution.ts", "utf8");
const solution = /code: `([\s\S]*?)`,/.exec(solutionSource)[1];
const at = "2026-11-14T00:00:00.000Z";
const stored = (overrides = {}) => JSON.stringify({
  version: 1, challengeId: id, gradingRevision, starterRevision,
  draftCode: "export default function App(){return <p>INERT_ED024_DRAFT</p>}", started: true,
  completion: null, verification: null, bestPassedCount: 0, totalTests: 7,
  revealedHintCount: 0, solutionRevealed: false, lastEditedAt: at, savedAt: at, writeRevision: 3,
  ...overrides,
});
const completion = { revision: gradingRevision, at };
const fixtures = [
  ["missing", null, "not-started"],
  ["draft", stored(), "in-progress"],
  ["partial verification", stored({ verification: { passedCount: 3, at }, bestPassedCount: 3 }), "in-progress"],
  ["historical completion", stored({ completion, bestPassedCount: 7 }), "previously-completed"],
  ["current verification", stored({ completion, verification: { passedCount: 7, at }, bestPassedCount: 7 }), "currently-verified"],
  ["edited or failing completed draft", stored({ completion, verification: { passedCount: 2, at }, bestPassedCount: 7 }), "previously-completed"],
  ["old revision completion", stored({ gradingRevision: "old-behavior", totalTests: 6, bestPassedCount: 6, completion: { revision: "old-behavior", at }, verification: { passedCount: 6, at } }), "previously-completed"],
  ["old revision partial verification", stored({ gradingRevision: "old-behavior", verification: { passedCount: 3, at }, bestPassedCount: 3 }), "in-progress"],
  ["cleared tombstone", JSON.stringify({ version: 1, challengeId: id, cleared: true, writeRevision: 5 }), "not-started"],
  ["corrupt record", "{broken", "unavailable"],
  ["future version", JSON.stringify({ version: 2 }), "unavailable"],
];

async function context(browser, options = {}) {
  const { raw = null, storageFailure = null, theme = "dark", width = 1440 } = options;
  const c = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: "reduce" });
  await c.addInitScript(({ raw, storageFailure, theme, key, expectedOrigin }) => {
    // newPage/new-tab can run init scripts in about:blank, whose storage is
    // intentionally unavailable. Only instrument the app origin under test.
    if (top !== self || location.origin !== expectedOrigin) return;
    const originalSet = Storage.prototype.setItem, originalRemove = Storage.prototype.removeItem;
    originalSet.call(localStorage, "theme", theme);
    if (raw !== null) originalSet.call(localStorage, key, raw);
    window.__ed24 = { writes: 0, locks: 0 };
    Storage.prototype.setItem = function (name, value) {
      if (name.startsWith("explain-dev:v1:challenge-progress:")) window.__ed24.writes++;
      return originalSet.call(this, name, value);
    };
    Storage.prototype.removeItem = function (name) {
      if (name.startsWith("explain-dev:v1:challenge-progress:")) window.__ed24.writes++;
      return originalRemove.call(this, name);
    };
    if (navigator.locks) {
      const request = navigator.locks.request.bind(navigator.locks);
      navigator.locks.request = (...args) => {
        if (String(args[0]).startsWith("explain-dev:v1:challenge-progress:")) window.__ed24.locks++;
        return request(...args);
      };
    }
    if (storageFailure === "getter") Object.defineProperty(window, "localStorage", { get() { throw new DOMException("Denied", "SecurityError"); } });
    if (storageFailure === "read") Storage.prototype.getItem = () => { throw new DOMException("Denied", "SecurityError"); };
  }, { raw, storageFailure, theme, key, expectedOrigin: new URL(base).origin });
  c.on("page", (p) => { p.setDefaultTimeout(20000); p.on("pageerror", (error) => report.errors.push({ route: p.url(), message: error.message })); });
  return c;
}
const progress = (page) => page.locator(`[data-lesson-progress="${id}"]`);
const indexProgress = (page) => page.locator(`[data-index-progress="${id}"]`);
async function status(page, wanted) {
  await page.waitForFunction(({ id, wanted }) => document.querySelector(`[data-lesson-progress="${id}"]`)?.getAttribute("data-progress-state") === wanted, { id, wanted }, { timeout: 15000 });
}
async function indexStatus(page, wanted) {
  await page.waitForFunction(({ id, wanted }) => document.querySelector(`[data-index-progress="${id}"]`)?.getAttribute("data-progress-state") === wanted, { id, wanted }, { timeout: 15000 });
}
async function editorReady(page) {
  await page.locator(".cm-content").waitFor();
  await page.waitForFunction(() => document.querySelector("[data-lab-workspace]")?.getAttribute("data-preview-status") === "ready", null, { timeout: 15000 });
}
async function edit(page, code) {
  await page.locator(".cm-content").click();
  await page.waitForFunction(() => document.activeElement?.classList.contains("cm-content"), null, { timeout: 5000 });
  await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.insertText(code);
}
async function noArticleWrites(page, label) {
  const counts = await page.evaluate(() => window.__ed24);
  check(label + ": reader obtains no editor lease and writes no challenge progress", counts.writes === 0 && counts.locks === 0, counts);
  check(label + ": reader mounts no editor or sandbox", await page.locator(".cm-content,iframe").count() === 0);
}

async function mappingAndModes(browser) {
  const c = await context(browser), p = await c.newPage();
  const mappings = [
    ["introduction-to-react", ["react-conditional-rendering"]],
    ["use-state", [id, "react-controlled-input", "react-list-filtering"]],
    ["use-effect", ["react-effect-cleanup"]],
    ["controlled-inputs", ["react-controlled-input"]],
    ["rendering-lists", ["react-list-filtering"]],
    ["conditional-rendering", ["react-conditional-rendering"]],
    ["use-memo", []],
  ];
  for (const [slug, expected] of mappings) {
    await p.goto(base + "/frontend/react/" + slug, { waitUntil: "networkidle" });
    const cards = await p.locator("[data-lesson-challenge]").evaluateAll((els) => els.map((el) => el.getAttribute("data-lesson-challenge")));
    check(slug + ": only content-backed practice cards", JSON.stringify(cards) === JSON.stringify(expected), cards);
    await noArticleWrites(p, slug);
  }
  await p.goto(base + lessonPath, { waitUntil: "networkidle" });
  for (const [mode, label] of [["review", "Quick Review"], ["interview", "Interview"], ["learn", "Learn"]]) {
    const button = p.getByRole("button", { name: label, exact: true });
    await button.click();
    await p.waitForFunction(mode => new URL(location.href).searchParams.get("mode") === mode, mode);
    check(label + ": mode updates URL without focus loss", await button.getAttribute("aria-pressed") === "true" && await button.evaluate(el => el === document.activeElement));
    check(label + ": practice remains Learn-only", await p.locator("[data-lesson-practice]").isVisible() === (mode === "learn"));
    await p.reload({ waitUntil: "networkidle" });
    await p.waitForFunction(label => [...document.querySelectorAll('[aria-label="Article mode"] button')].some(el => el.textContent === label && el.getAttribute("aria-pressed") === "true"), label);
    check(label + ": URL mode survives refresh", await p.getByRole("button", { name: label, exact: true }).getAttribute("aria-pressed") === "true");
  }
  await p.goto(base + "/practice", { waitUntil: "networkidle" });
  check("directory keeps five challenges and no editor", await p.locator("[data-lab-challenge]").count() === 5 && await p.locator(".cm-content,iframe").count() === 0);
  const directory = await p.locator("[data-lab-challenge]").evaluateAll(els => els.map(el => ({ id: el.getAttribute("data-lab-challenge"), lessons: [...el.querySelectorAll('a[href^="/frontend/react/"]')].map(a => a.getAttribute("href")) })));
  check("directory exposes all eight associated published lesson links without duplicate links", directory.reduce((n, row) => n + row.lessons.length, 0) === 8 && directory.every(row => row.lessons.length >= 1 && row.lessons.length <= 2 && new Set(row.lessons).size === row.lessons.length), directory);
  await c.close();
}

async function storedProgress(browser) {
  for (const [label, raw, wanted] of fixtures) {
    const c = await context(browser, { raw }), p = await c.newPage();
    await p.goto(base + lessonPath, { waitUntil: "networkidle" }); await status(p, wanted);
    check(label + ": persisted state summarized accurately", await progress(p).getAttribute("data-progress-state") === wanted, await progress(p).innerText());
    check(label + ": no progress live region while reading", await progress(p).getAttribute("role") === null && await progress(p).getAttribute("aria-live") === null);
    await noArticleWrites(p, label);
    check(label + ": storage remains byte-identical", await p.evaluate(key => localStorage.getItem(key), key) === raw);
    await p.goto(base + "/practice", { waitUntil: "networkidle" }); await indexStatus(p, wanted);
    const expectedLabel = wanted === "unavailable" ? "unavailable" : wanted.replaceAll("-", " ");
    check(label + ": directory uses the same four-state summary", (await indexProgress(p).innerText()).toLowerCase().includes(expectedLabel));
    check(label + ": directory leaves storage byte-identical", await p.evaluate(key => localStorage.getItem(key), key) === raw);
    await noArticleWrites(p, label + " directory");
    await c.close();
  }
  for (const failure of ["getter", "read"]) {
    const c = await context(browser, { storageFailure: failure }), p = await c.newPage();
    await p.goto(base + lessonPath, { waitUntil: "networkidle" }); await status(p, "unavailable");
    check("storage " + failure + " failure has understandable unavailable text", (await progress(p).innerText()).includes("Local progress unavailable"));
    await noArticleWrites(p, "storage " + failure + " failure");
    await p.goto(base + "/practice", { waitUntil: "networkidle" }); await indexStatus(p, "unavailable");
    check("storage " + failure + " failure is also unavailable on the directory", (await indexProgress(p).innerText()).includes("Local progress unavailable"));
    await noArticleWrites(p, "storage " + failure + " failure directory"); await c.close();
  }
  const c = await context(browser), p = await c.newPage(), other = await c.newPage();
  await Promise.all([p.goto(base + lessonPath, { waitUntil: "networkidle" }), other.goto(base + lessonPath, { waitUntil: "networkidle" })]);
  await p.bringToFront(); const link = p.getByRole("link", { name: "Open Build a Counter", exact: true }); await link.focus();
  const verified = stored({ completion, verification: { passedCount: 7, at }, bestPassedCount: 7 });
  await other.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key, raw: verified }); await status(p, "currently-verified");
  check("actual cross-tab storage event updates progress and preserves card focus", await link.evaluate(el => el === document.activeElement));
  await other.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key, raw: stored({ completion, bestPassedCount: 7 }) }); await status(p, "previously-completed");
  check("cross-tab edits retain history without claiming current verification", await progress(p).getAttribute("data-progress-state") === "previously-completed");
  await other.evaluate(() => localStorage.clear()); await status(p, "not-started");
  check("cross-tab site-data clear refreshes to not started", await progress(p).getAttribute("data-progress-state") === "not-started");
  await noArticleWrites(p, "cross-tab reader");
  await p.goto(base + "/practice", { waitUntil: "networkidle" }); await indexStatus(p, "not-started");
  await other.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key, raw: verified }); await indexStatus(p, "currently-verified");
  check("directory observes real cross-tab current verification", await indexProgress(p).getAttribute("data-progress-state") === "currently-verified");
  await other.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key, raw: stored({ completion, bestPassedCount: 7 }) }); await indexStatus(p, "previously-completed");
  check("directory distinguishes cross-tab historical completion", await indexProgress(p).getAttribute("data-progress-state") === "previously-completed");
  await other.evaluate(() => localStorage.clear()); await indexStatus(p, "not-started");
  check("directory observes cross-tab site-data clear", await indexProgress(p).getAttribute("data-progress-state") === "not-started");
  await noArticleWrites(p, "cross-tab directory reader"); await c.close();
}

async function navigationAndLearningCycle(browser) {
  const c = await context(browser), p = await c.newPage();
  await p.goto(base + lessonPath, { waitUntil: "networkidle" });
  const link = p.getByRole("link", { name: "Open Build a Counter", exact: true }), href = await link.getAttribute("href");
  check("article link carries stable lesson ID and Learn mode", href === challengePath + "?lesson=use-state&mode=learn", href);
  await link.click(); await editorReady(p);
  const back = p.locator('[data-return-lesson="use-state"] a');
  await back.waitFor(); check("article entry offers descriptive internal return link", (await back.innerText()).includes("Return to useState") && await back.getAttribute("href") === lessonPath + "?mode=learn");
  await p.reload({ waitUntil: "networkidle" }); await editorReady(p);
  check("challenge refresh preserves return origin", await back.getAttribute("href") === lessonPath + "?mode=learn");
  const tab = await c.newPage(); await tab.goto(base + href, { waitUntil: "networkidle" });
  check("new-tab challenge entry needs no browser-history origin", await tab.locator('[data-return-lesson="use-state"] a').getAttribute("href") === lessonPath + "?mode=learn"); await tab.close();
  await edit(p, solution); await p.waitForFunction(() => document.querySelector("[data-save-status]")?.textContent === "Saved in this browser");
  await p.locator("[data-lab-tests]").click();
  await p.waitForFunction(() => document.querySelector("[data-grading-status]")?.getAttribute("data-grading-status") === "finished", null, { timeout: 20000 });
  check("real Counter run passes all seven behavioral tests", await p.locator('[data-test-status="passed"]').count() === 7);
  await back.click(); await status(p, "currently-verified");
  check("returning from real grading shows current saved verification", await progress(p).getAttribute("data-progress-state") === "currently-verified");
  await p.goto(base + "/practice", { waitUntil: "networkidle" }); await indexStatus(p, "currently-verified");
  check("directory reflects actual Counter grading completion as current verification", (await indexProgress(p).innerText()).includes("Currently verified"));
  await p.locator(`[data-lab-challenge="${id}"] a[href="${lessonPath}"]`).click(); await status(p, "currently-verified");
  await p.getByRole("link", { name: "Open Build a Counter", exact: true }).click(); await editorReady(p);
  await edit(p, solution + "\n// ED024 edit after passing"); await p.locator('[data-return-lesson="use-state"] a').click(); await status(p, "previously-completed");
  check("return after a rapid edit flush shows history, not current verification", await progress(p).getAttribute("data-progress-state") === "previously-completed");
  await p.goto(base + "/practice", { waitUntil: "networkidle" }); await indexStatus(p, "previously-completed");
  check("directory reflects actual edited draft as historical completion", (await indexProgress(p).innerText()).includes("Previously completed"));
  for (const [mode, label] of [["review", "Quick Review"], ["interview", "Interview"]]) {
    await p.goto(base + challengePath + "?lesson=use-state&mode=" + mode, { waitUntil: "networkidle" });
    await p.locator('[data-return-lesson="use-state"] a').click();
    await p.waitForFunction(label => [...document.querySelectorAll('[aria-label="Article mode"] button')].some(el => el.textContent === label && el.getAttribute("aria-pressed") === "true"), label);
    check("return link restores " + label + " mode", await p.getByRole("button", { name: label, exact: true }).getAttribute("aria-pressed") === "true" && !await p.locator("[data-lesson-practice]").isVisible());
  }
  await c.close();
  const queries = ["", "mode=review", "lesson=missing", "lesson=use-effect", "lesson=https%3A%2F%2Fevil.example", "lesson=%2F%2Fevil.example", "lesson=use-state&lesson=use-state", "lesson=use-state&mode=review&mode=learn", "lesson=use-state&mode=unknown", "lesson=use-state&mode=javascript%3Aalert(1)"];
  for (const query of queries) {
    const current = await context(browser), page = await current.newPage();
    await page.goto(base + challengePath + (query ? "?" + query : ""), { waitUntil: "networkidle" }); await page.locator(".cm-content").waitFor();
    check("invalid/direct context has no origin return: " + (query || "direct entry"), await page.locator("[data-return-lesson]").count() === 0);
    check("canonical lesson link remains intact: " + (query || "direct entry"), await page.locator("[data-lab-lesson-link]").getAttribute("href") === lessonPath);
    await current.close();
  }
  const current = await context(browser), page = await current.newPage();
  await page.goto(base + challengePath + "?lesson=use-state&returnTo=https%3A%2F%2Fevil.example&redirect=%2Fadmin", { waitUntil: "networkidle" });
  check("arbitrary redirect URL is ignored in favor of registry-derived route", await page.locator('[data-return-lesson="use-state"] a').getAttribute("href") === lessonPath + "?mode=learn");
  await current.close();
}

async function responsiveAndAxe(browser) {
  for (const width of [320, 375, 768, 1024, 1440]) for (const theme of ["dark", "light"]) {
    const c = await context(browser, { width, theme }), p = await c.newPage();
    await p.goto(base + lessonPath, { waitUntil: "networkidle" }); await status(p, "not-started");
    const section = p.locator("[data-lesson-practice]"), links = section.getByRole("link");
    check(`${width}/${theme}: no horizontal overflow`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    check(`${width}/${theme}: descriptive 44px practice links`, await links.evaluateAll(els => els.length === 3 && els.every(el => el.textContent.startsWith("Open ") && el.getBoundingClientRect().height >= 44)));
    const first = links.first(); await first.focus(); await p.keyboard.press("Tab"); await p.keyboard.press("Shift+Tab");
    check(`${width}/${theme}: actual keyboard traversal gives visible practice-link focus`, await first.evaluate(el => el === document.activeElement && el.matches(":focus-visible") && getComputedStyle(el).outlineStyle !== "none"));
    check(`${width}/${theme}: reduced motion and selected theme respected`, await p.evaluate(theme => matchMedia("(prefers-reduced-motion: reduce)").matches && document.documentElement.classList.contains(theme), theme));
    if (width === 375) {
      const blocks = p.locator('pre[tabindex="0"]');
      const index = await blocks.evaluateAll(els => els.findIndex(el => el.scrollWidth > el.clientWidth + 1));
      check(`${width}/${theme}: long code examples provide a keyboard focus target`, index >= 0);
      if (index >= 0) {
        const block = blocks.nth(index); await block.focus();
        const before = await block.evaluate(el => el.scrollLeft);
        for (let i = 0; i < 5; i++) await p.keyboard.press("ArrowRight");
        await p.waitForTimeout(200);
        check(`${width}/${theme}: focused code has a descriptive label and visible focus`, await block.evaluate(el => Boolean(el.getAttribute("aria-label")) && document.activeElement === el && el.matches(":focus-visible") && getComputedStyle(el).outlineStyle !== "none"));
        check(`${width}/${theme}: code can scroll horizontally with the keyboard`, await block.evaluate(el => el.scrollLeft) > before);
      }
    }
    if (width === 375 || width === 1440) {
      await section.screenshot({ path: `${out}/practice-${width}-${theme}.png` });
      await p.addScriptTag({ path: require.resolve("axe-core/axe.min.js", { paths: [process.cwd()] }) });
      const result = await p.evaluate(async () => axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] } }));
      report.violations.push(...result.violations.map(v => ({ width, theme, id: v.id, impact: v.impact, nodes: v.nodes.map(n => n.target) })));
      report.incomplete.push(...result.incomplete.map(v => ({ width, theme, id: v.id, nodes: v.nodes.map(n => n.target) })));
    }
    await c.close();
  }
}

(async () => {
  const browser = await pw[engine].launch(engine === "chromium" ? { executablePath: process.env.CHROME_PATH || "/home/joren/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome" } : {});
  report.browser = browser.version();
  try {
    for (const [name, suite] of [["mapping/modes", mappingAndModes], ["progress", storedProgress], ["navigation/learning cycle", navigationAndLearningCycle], ["responsive/axe", responsiveAndAxe]]) {
      console.log(engine, name);
      try { await suite(browser); } catch (error) { report.errors.push({ suite: name, message: error.stack }); console.error(error); }
    }
  } finally {
    await browser.close(); fs.writeFileSync(path.join(out, "integration.json"), JSON.stringify(report, null, 2) + "\n");
  }
  const failed = report.checks.filter(c => !c.passed);
  console.log(JSON.stringify({ engine, checks: report.checks.length, failed, violations: report.violations, errors: report.errors }));
  if (failed.length || report.violations.length || report.errors.length) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
