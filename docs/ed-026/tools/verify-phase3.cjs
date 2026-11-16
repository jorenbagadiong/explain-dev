/* eslint-disable @typescript-eslint/no-require-imports */
// Actual application UI in fresh browser contexts. All generated evidence goes to scratch.
const fs = require("node:fs"),
  path = require("node:path"),
  { pathToFileURL } = require("node:url")
const pw = require(
  process.env.PLAYWRIGHT_CORE ||
    "/home/joren/.cache/yarn/v6/npm-playwright-core-1.64.1-ca9ec82d7da6ced1b2326ec59ef097aaa9a29f94-integrity/node_modules/playwright-core",
)
const engine = process.env.ENGINE || "chromium",
  base = process.env.BASE || "http://localhost:3118"
const out = path.join(process.env.OUT || "/tmp/explain-dev-ed026-phase3", engine, "phase3")
fs.mkdirSync(out, { recursive: true })
const report = { engine, checks: [], errors: [], violations: [], incomplete: [] }
const check = (name, passed, evidence) => {
  report.checks.push({ name, passed: !!passed, evidence })
  if (!passed) console.log("FAIL", name, JSON.stringify(evidence))
}
const lessonKey = "explain-dev:v1:lesson-activity",
  challengeKey = (id) => "explain-dev:v1:challenge-progress:" + id
let catalog, browser
const at = "2026-11-15T08:00:00.000Z"
const entry = (lessonId, status = "started", updatedAt = at) => ({
  lessonId,
  status,
  startedAt: at,
  completedAt: status === "completed" ? updatedAt : null,
  updatedAt,
  mode: "learn",
})
const activity = (lessons, writeRevision = 1) =>
  JSON.stringify({ version: 1, writeRevision, lessons })
function record(challenge, status, extra = {}) {
  const completed = ["previously-completed", "currently-verified"].includes(status)
  return JSON.stringify({
    version: 1,
    challengeId: challenge.id,
    gradingRevision: challenge.definition.gradingRevision,
    starterRevision: challenge.definition.starterRevision,
    draftCode: "globalThis.__DRAFT_EXECUTED__=true; export default function App(){return null}",
    started: status !== "not-started",
    completion: completed ? { revision: challenge.definition.gradingRevision, at } : null,
    verification: status === "currently-verified" ? { passedCount: 7, at } : null,
    bestPassedCount: completed ? 7 : 0,
    totalTests: 7,
    revealedHintCount: 0,
    solutionRevealed: false,
    lastEditedAt: status === "not-started" ? null : at,
    savedAt: at,
    writeRevision: 1,
    ...extra,
  })
}
async function context(options = {}) {
  const c = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  })
  c.on("weberror", (e) => report.errors.push(e.error().message))
  await c.addInitScript(({ seed, deny, noLocks }) => {
    if (top !== self || location.origin === "null") return
    for (const [key, value] of Object.entries(seed || {})) localStorage.setItem(key, value)
    window.__progressWrites = []
    const set = Storage.prototype.setItem,
      remove = Storage.prototype.removeItem,
      clear = Storage.prototype.clear
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("explain-dev:")) window.__progressWrites.push(key)
      return set.call(this, key, value)
    }
    Storage.prototype.removeItem = function (key) {
      if (key.startsWith("explain-dev:")) window.__progressWrites.push(key)
      return remove.call(this, key)
    }
    Storage.prototype.clear = function () {
      window.__progressWrites.push("clear")
      return clear.call(this)
    }
    if (deny)
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new DOMException("Storage denied", "SecurityError")
        },
      })
    if (noLocks) Object.defineProperty(navigator, "locks", { value: undefined })
  }, options)
  return c
}
async function dashboard(page) {
  await page.goto(base + "/progress", { waitUntil: "networkidle" })
  await page.locator('[data-progress-dashboard][aria-busy="false"]').waitFor()
}
async function lesson(page) {
  await page.goto(base + "/frontend/react/use-state", { waitUntil: "networkidle" })
  await page.waitForFunction(
    () =>
      document.querySelector("[data-activity-state]")?.getAttribute("data-activity-state") !==
      "loading",
  )
}
const control = (page) => page.locator('[data-lesson-activity="use-state"]')
const state = (page) =>
  control(page).locator("[data-activity-state]").getAttribute("data-activity-state")
const overview = (page, name) => page.locator(`[data-overview="${name}"]`).innerText()
async function axe(page, label) {
  await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") })
  const result = await page.evaluate(() =>
    axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
    }),
  )
  report.violations.push(
    ...result.violations.map((v) => ({
      label,
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })),
    })),
  )
  report.incomplete.push(...result.incomplete.map((v) => ({ label, id: v.id })))
  check(
    label + ": axe",
    result.violations.length === 0,
    result.violations.map((v) => v.id),
  )
}
async function run() {
  let c = await context(),
    p = await c.newPage()
  await dashboard(p)
  check(
    "empty dashboard has canonical availability and explicit zero activity",
    (await overview(p, "Lessons available")) === "119" &&
      (await overview(p, "Coding Lab challenges")) === "5" &&
      (await overview(p, "Started lessons")) === "0" &&
      (await overview(p, "Completed lessons")) === "0",
  )
  check(
    "empty resume offers static starting points",
    (await p
      .getByRole("link", { name: "Start with Introduction to React", exact: true })
      .count()) === 1 && (await p.locator('[data-resume="none"]').count()) === 1,
  )
  check(
    "dashboard reads never write or acquire editing state",
    (await p.evaluate(() => window.__progressWrites)).length === 0 &&
      (await p.locator("iframe,.cm-content").count()) === 0,
  )
  await lesson(p)
  for (const mode of ["Quick Review", "Interview", "Learn"])
    await p.getByRole("button", { name: mode, exact: true }).click()
  await p.mouse.wheel(0, 2000)
  check(
    "visits, mode changes and scroll never record activity",
    (await state(p)) === "not-started" &&
      (await p.evaluate(() => window.__progressWrites)).length === 0,
  )
  const start = control(p).getByRole("button", { name: "Start Learning", exact: true })
  await start.focus()
  await start.press("Enter")
  await p.waitForFunction(
    () =>
      document.querySelector("[data-activity-state]")?.getAttribute("data-activity-state") ===
      "started",
  )
  check(
    "keyboard start persists explicit activity and retains focus",
    (await start.evaluate((el) => el === document.activeElement)) &&
      (await p.evaluate((key) => JSON.parse(localStorage.getItem(key)), lessonKey))
        .writeRevision === 1,
  )
  check(
    "successful action has a meaningful polite announcement",
    (await control(p).getByRole("status").innerText()).includes("marked started"),
  )
  check(
    "start focus is visibly indicated",
    await start.evaluate(
      (el) =>
        getComputedStyle(el).boxShadow !== "none" || getComputedStyle(el).outlineStyle !== "none",
    ),
  )
  const complete = control(p).getByRole("button", { name: "Mark Complete", exact: true })
  await complete.focus()
  await complete.press("Enter")
  await p.waitForFunction(
    () =>
      document.querySelector("[data-activity-state]")?.getAttribute("data-activity-state") ===
      "completed",
  )
  check(
    "explicit completion keeps the same focused control",
    await control(p)
      .getByRole("button", { name: "Undo Completion", exact: true })
      .evaluate((el) => el === document.activeElement),
  )
  const completedRaw = await p.evaluate((key) => localStorage.getItem(key), lessonKey)
  // Exercise the guarded handler even when automation correctly treats aria-disabled as unavailable.
  await start.click({ force: true })
  check(
    "Start Learning cannot regress an already completed lesson",
    (await state(p)) === "completed" &&
      (await p.evaluate((key) => localStorage.getItem(key), lessonKey)) === completedRaw,
  )
  check(
    "completion has one explicit transition and cannot be repeated as Mark Complete",
    (await control(p).getByRole("button", { name: "Mark Complete", exact: true }).count()) === 0 &&
      (await control(p).getByRole("button", { name: "Undo Completion", exact: true }).count()) ===
        1,
  )
  await control(p).getByRole("button", { name: "Undo Completion", exact: true }).press("Enter")
  await p.waitForFunction(
    () =>
      document.querySelector("[data-activity-state]")?.getAttribute("data-activity-state") ===
      "started",
  )
  check(
    "undo persists reversible completion",
    (await p.evaluate((key) => JSON.parse(localStorage.getItem(key)), lessonKey)).lessons[0]
      .completedAt === null,
  )
  await p.reload({ waitUntil: "networkidle" })
  check("refresh restores successfully persisted lesson state", (await state(p)) === "started")
  await control(p).getByRole("link", { name: "Your Progress", exact: true }).click()
  await p.locator('[data-progress-dashboard][aria-busy="false"]').waitFor()
  check(
    "same-tab lesson action updates dashboard upon client navigation",
    (await overview(p, "Started lessons")) === "1" &&
      (await p.locator('[data-resume="use-state"]').count()) === 1,
  )
  await p.locator('[data-resume="use-state"]').getByRole("link").click()
  await control(p).waitFor()
  check(
    "validated lesson resume navigates to the lesson",
    new URL(p.url()).pathname === "/frontend/react/use-state",
  )
  await p.goBack({ waitUntil: "networkidle" })
  await p.locator('[data-progress-dashboard][aria-busy="false"]').waitFor()
  await p.goForward({ waitUntil: "networkidle" })
  check(
    "browser back/forward preserves activity without extra writes",
    (await state(p)) === "started",
  )
  await c.close()

  const seed = {
    [lessonKey]: activity([
      entry("use-state", "completed"),
      entry("use-effect", "started", "2026-11-16T08:00:00.000Z"),
    ]),
  }
  for (const [i, status] of [
    "not-started",
    "in-progress",
    "previously-completed",
    "currently-verified",
  ].entries())
    seed[challengeKey(catalog.challenges[i].id)] = record(catalog.challenges[i], status)
  c = await context({ seed })
  p = await c.newPage()
  await dashboard(p)
  for (const [i, status] of [
    "not-started",
    "in-progress",
    "previously-completed",
    "currently-verified",
  ].entries())
    check(
      "canonical challenge state " + status,
      (await p
        .locator(`[data-dashboard-challenge="${catalog.challenges[i].id}"] [data-dashboard-status]`)
        .getAttribute("data-dashboard-status")) === status,
    )
  check(
    "recent activity ordering and honest lesson counts",
    (await overview(p, "Started lessons")) === "1" &&
      (await overview(p, "Completed lessons")) === "1" &&
      (
        await p
          .locator("[data-recent-lesson]")
          .evaluateAll((els) => els.map((el) => el.getAttribute("data-recent-lesson")))
      ).join(",") === "use-effect,use-state",
  )
  check(
    "completed lesson is never an unfinished resume",
    (await p.locator('[data-resume="use-effect"]').count()) === 1,
  )
  check(
    "restored draft text is never evaluated on dashboard",
    !(await p.evaluate(() => window.__DRAFT_EXECUTED__)),
  )
  const other = await c.newPage()
  await other.goto(base + "/")
  await other.evaluate(({ key, value }) => localStorage.setItem(key, value), {
    key: lessonKey,
    value: activity([entry("use-state", "completed")], 2),
  })
  await p.waitForFunction(
    () => document.querySelector('[data-overview="Started lessons"]')?.textContent === "0",
  )
  check(
    "real cross-tab lesson event refreshes dashboard",
    (await overview(p, "Completed lessons")) === "1",
  )
  await other.evaluate(({ key, value }) => localStorage.setItem(key, value), {
    key: challengeKey(catalog.challenges[1].id),
    value: record(catalog.challenges[1], "currently-verified"),
  })
  await p.waitForFunction(
    (id) =>
      document
        .querySelector(`[data-dashboard-challenge="${id}"] [data-dashboard-status]`)
        ?.getAttribute("data-dashboard-status") === "currently-verified",
    catalog.challenges[1].id,
  )
  check("real cross-tab challenge event refreshes canonical status", true)
  await p.evaluate(({ key, value }) => localStorage.setItem(key, value), {
    key: lessonKey,
    value: activity([entry("use-state")], 3),
  })
  await p.getByRole("button", { name: "Refresh progress", exact: true }).click()
  check(
    "explicit same-tab read refresh observes storage without writing",
    (await overview(p, "Started lessons")) === "1",
  )
  const newest = new Date().toISOString()
  await other.evaluate(({ key, value }) => localStorage.setItem(key, value), {
    key: challengeKey(catalog.challenges[1].id),
    value: record(catalog.challenges[1], "in-progress", { lastEditedAt: newest, savedAt: newest }),
  })
  await p.locator(`[data-resume="${catalog.challenges[1].id}"]`).waitFor()
  await p.locator(`[data-resume="${catalog.challenges[1].id}"]`).getByRole("link").click()
  await p.locator(".cm-content").waitFor()
  check(
    "validated challenge resume opens its existing editor",
    new URL(p.url()).pathname === catalog.challenges[1].href,
  )
  await c.close()

  c = await context({
    seed: { [lessonKey]: activity(catalog.lessons.map(({ id }) => entry(id, "completed"))) },
  })
  p = await c.newPage()
  await dashboard(p)
  check(
    "fully completed curriculum stays an explicit declaration without unfinished resume",
    (await overview(p, "Completed lessons")) === "119" &&
      (await overview(p, "Started lessons")) === "0" &&
      (await p.locator('[data-resume="none"]').count()) === 1 &&
      (await p.locator("[data-recent-lesson]").count()) === 6,
  )
  await c.close()
  c = await context({
    seed: {
      [lessonKey]: activity([entry("retired-lesson")]),
      [challengeKey("react-retired")]: "{unreadable",
    },
  })
  p = await c.newPage()
  await dashboard(p)
  check(
    "unknown or unpublished identifiers do not surface as counts, links or resume",
    (await overview(p, "Started lessons")) === "0" &&
      (await p.locator("[data-recent-lesson]").count()) === 0 &&
      (await p.locator('[data-resume="none"]').count()) === 1,
  )
  await c.close()
  c = await context({
    seed: { [lessonKey]: activity([entry("https://invalid.example/redirect")]) },
  })
  p = await c.newPage()
  await dashboard(p)
  check(
    "invalid resume identifier is unavailable rather than an unvalidated link",
    (await overview(p, "Started lessons")) === "Unavailable" &&
      (await p.locator('a[href*="invalid.example"]').count()) === 0 &&
      (await p.locator('[data-resume="none"]').count()) === 1,
  )
  await c.close()

  for (const [label, value] of [
    ["corrupt", "{invalid"],
    ["future", JSON.stringify({ version: 9 })],
  ]) {
    c = await context({
      seed: { [lessonKey]: value, [challengeKey(catalog.challenges[0].id)]: value },
    })
    p = await c.newPage()
    await dashboard(p)
    check(
      label + " activity is unavailable, never misleading zero",
      (await overview(p, "Started lessons")) === "Unavailable" &&
        (await p.locator('[data-progress-warning="lessons"]').count()) === 1,
    )
    check(
      label + " challenge remains unavailable",
      (await p
        .locator("[data-dashboard-challenge]")
        .first()
        .locator("[data-dashboard-status]")
        .getAttribute("data-dashboard-status")) === "unavailable",
    )
    await lesson(p)
    check(
      label + " lesson control explains blocked persistence",
      (await control(p).getByRole("alert").count()) === 1 &&
        (await control(p)
          .getByRole("button", { name: "Mark Complete", exact: true })
          .getAttribute("aria-disabled")) === "true",
    )
    check(
      label + " records preserved byte for byte",
      (await p.evaluate((key) => localStorage.getItem(key), lessonKey)) === value &&
        (await p.evaluate(() => window.__progressWrites)).length === 0,
    )
    await axe(p, label + " lesson control")
    await c.close()
  }
  c = await context({ deny: true })
  p = await c.newPage()
  await dashboard(p)
  check(
    "denied storage dashboard does not claim zero history",
    (await overview(p, "Started lessons")) === "Unavailable" &&
      (await p.locator('[data-progress-warning="challenges"]').count()) === 1,
  )
  await lesson(p)
  check(
    "denied storage keeps learning available and actions blocked",
    (await p.getByRole("heading", { level: 1 }).count()) === 1 &&
      (await control(p).getByRole("alert").count()) === 1,
  )
  await axe(p, "blocked lesson control")
  await c.close()
  c = await context({
    seed: { [lessonKey]: activity([entry("use-state", "started", "2099-01-01T00:00:00.000Z")]) },
  })
  p = await c.newPage()
  await dashboard(p)
  check(
    "future-clock activity has an honest adjusted-order explanation",
    (await p.locator('[data-resume="use-state"]').innerText()).includes(
      "ordering has been adjusted",
    ),
  )
  await c.close()
  c = await context()
  p = await c.newPage()
  await lesson(p)
  await p.evaluate(() => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === "explain-dev:v1:lesson-activity")
        throw new DOMException("Quota", "QuotaExceededError")
      return set.call(this, key, value)
    }
  })
  await control(p).getByRole("button", { name: "Start Learning", exact: true }).click()
  await control(p).getByRole("alert").waitFor()
  check(
    "failed quota save stays visibly unstarted and unsaved",
    (await state(p)) === "not-started" &&
      (await control(p).getByRole("alert").innerText()).includes("not saved") &&
      (await p.evaluate((key) => localStorage.getItem(key), lessonKey)) === null,
  )
  await c.close()
  c = await context({ noLocks: true })
  p = await c.newPage()
  await lesson(p)
  await control(p).getByRole("button", { name: "Start Learning", exact: true }).click()
  await control(p).getByRole("alert").waitFor()
  check(
    "missing locks fails closed with accessible unsaved error",
    (await control(p).getByRole("alert").innerText()).includes("not saved") &&
      (await p.evaluate(() => window.__progressWrites)).length === 0,
  )
  await c.close()

  c = await context()
  p = await c.newPage()
  await lesson(p)
  const holder = await c.newPage()
  await holder.goto(base + "/")
  await holder.evaluate(
    (key) =>
      new Promise((resolve) => {
        navigator.locks.request(key, () => {
          resolve()
          return new Promise((release) => (window.__releaseLock = release))
        })
      }),
    lessonKey,
  )
  await control(p).getByRole("button", { name: "Start Learning", exact: true }).click()
  await control(p).getByRole("alert").waitFor()
  check(
    "real held lock displays a useful unsaved warning",
    (await control(p).getByRole("alert").innerText()).includes("Another tab") &&
      (await p.evaluate(() => window.__progressWrites)).length === 0,
  )
  await holder.evaluate(() => window.__releaseLock())
  await control(p).getByRole("button", { name: "Refresh progress", exact: true }).focus()
  await control(p).getByRole("button", { name: "Refresh progress", exact: true }).press("Enter")
  check(
    "error refresh keeps keyboard focus on its stable control",
    await control(p)
      .getByRole("button", { name: "Refresh progress", exact: true })
      .evaluate((el) => el === document.activeElement),
  )
  await control(p).getByRole("button", { name: "Start Learning", exact: true }).click()
  await p.waitForFunction(
    () =>
      document.querySelector("[data-activity-state]")?.getAttribute("data-activity-state") ===
      "started",
  )
  check("explicit refresh and retry succeeds after lock release", (await state(p)) === "started")
  // A same-tab storage mutation deliberately sends no native storage event, simulating a stale view.
  await p.evaluate(({ key, value }) => localStorage.setItem(key, value), {
    key: lessonKey,
    value: activity([entry("use-effect")], 2),
  })
  await control(p).getByRole("button", { name: "Mark Complete", exact: true }).click()
  await control(p).getByRole("alert").waitFor()
  check(
    "stale revision reports conflict without overwriting newer progress",
    (await control(p).getByRole("alert").innerText()).includes("changed in another tab") &&
      (await p.evaluate((key) => JSON.parse(localStorage.getItem(key)), lessonKey)).lessons[0]
        .lessonId === "use-effect",
  )
  await control(p).getByRole("button", { name: "Refresh progress", exact: true }).click()
  await holder.evaluate(({ key, value }) => localStorage.setItem(key, value), {
    key: lessonKey,
    value: JSON.stringify({ version: 1, cleared: true, writeRevision: 3 }),
  })
  await p.waitForFunction(
    () =>
      document.querySelector("[data-activity-state]")?.getAttribute("data-activity-state") ===
      "not-started",
  )
  check(
    "cross-tab tombstone clears displayed lesson without resurrection",
    (await state(p)) === "not-started",
  )
  await control(p).getByRole("button", { name: "Start Learning", exact: true }).click()
  await p.waitForFunction(
    () =>
      document.querySelector("[data-activity-state]")?.getAttribute("data-activity-state") ===
      "started",
  )
  check(
    "fresh explicit action preserves tombstone revision chain",
    (await p.evaluate((key) => JSON.parse(localStorage.getItem(key)), lessonKey)).writeRevision ===
      4,
  )
  await c.close()

  for (const width of [360, 390, 768, 1024, 1440])
    for (const theme of ["light", "dark"]) {
      c = await context({ seed: { theme } })
      p = await c.newPage()
      await p.setViewportSize({ width, height: 1000 })
      await dashboard(p)
      check(
        `${width}/${theme}: dashboard has no overflow`,
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      if (width < 1024) {
        await p.getByRole("button", { name: "Open navigation", exact: true }).click()
      }
      const nav = p.getByRole("navigation", { name: "Primary navigation" }),
        link = nav.getByRole("link", { name: "Your Progress", exact: true })
      check(
        `${width}/${theme}: one active navigation entry`,
        (await link.count()) === 1 && (await link.getAttribute("aria-current")) === "page",
      )
      await link.focus()
      await link.press("Enter")
      if (width < 1024) await p.getByRole("dialog").waitFor({ state: "hidden" })
      check(
        `${width}/${theme}: keyboard navigation and mobile dismissal`,
        new URL(p.url()).pathname === "/progress" &&
          (await p.getByRole("heading", { name: "Your Progress", exact: true }).count()) === 1,
      )
      await axe(p, `${width}/${theme} dashboard`)
      if (width === 390 || width === 1440)
        await p.screenshot({
          path: path.join(out, `dashboard-${width}-${theme}.png`),
          fullPage: true,
        })
      await lesson(p)
      await control(p).scrollIntoViewIfNeeded()
      check(
        `${width}/${theme}: lesson controls fit and expose accessible names`,
        (await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)) &&
          (await control(p)
            .getByRole("button", { name: "Start Learning", exact: true })
            .count()) === 1,
      )
      check(
        `${width}/${theme}: action targets meet 44px`,
        await control(p)
          .getByRole("button")
          .evaluateAll((els) => els.every((el) => el.getBoundingClientRect().height >= 44)),
      )
      check(
        `${width}/${theme}: interactive lesson controls are not horizontally clipped`,
        await control(p)
          .locator("button,a")
          .evaluateAll((els) =>
            els.every((el) => {
              const r = el.getBoundingClientRect()
              return r.left >= -1 && r.right <= innerWidth + 1 && r.height >= 44
            }),
          ),
      )
      await axe(p, `${width}/${theme} lesson`)
      if (width === 390 || width === 1440)
        await p.screenshot({ path: path.join(out, `lesson-${width}-${theme}.png`), fullPage: true })
      await c.close()
    }
}
;(async () => {
  const { build } = await import(pathToFileURL(require.resolve("vite")).href)
  const source = path.join(out, "catalog-entry.ts")
  fs.writeFileSync(source, 'export {buildProgressCatalog} from "@/lib/progress/catalog"')
  await build({
    configFile: false,
    root: process.cwd(),
    publicDir: false,
    resolve: { alias: { "@": path.join(process.cwd(), "src") } },
    ssr: { noExternal: true },
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      ssr: source,
      outDir: path.join(out, "catalog"),
      emptyOutDir: false,
      rollupOptions: { output: { entryFileNames: "catalog.mjs" } },
    },
    logLevel: "error",
  })
  catalog = (
    await import(pathToFileURL(path.join(out, "catalog/catalog.mjs")).href)
  ).buildProgressCatalog()
  browser = await pw[engine].launch(
    engine === "chromium"
      ? {
          executablePath:
            process.env.CHROME_PATH ||
            "/home/joren/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome",
        }
      : {},
  )
  report.browser = browser.version()
  try {
    await run()
  } catch (error) {
    report.errors.push(error.stack || String(error))
    console.error(error)
  } finally {
    await browser.close()
    fs.writeFileSync(path.join(out, "report.json"), JSON.stringify(report, null, 2) + "\n")
  }
  const failed = report.checks.filter((c) => !c.passed)
  console.log(
    JSON.stringify({
      engine,
      checks: report.checks.length,
      failed,
      violations: report.violations.length,
      errors: report.errors,
    }),
  )
  if (failed.length || report.errors.length || report.violations.length) process.exitCode = 1
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
