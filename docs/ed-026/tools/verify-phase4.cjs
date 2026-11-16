/* eslint-disable @typescript-eslint/no-require-imports */
// Actual production UI, native file inputs/downloads, localStorage and Web Locks.
// Fresh isolated contexts only. Fault injection is labeled; no production test hooks.
const fs = require("node:fs"),
  path = require("node:path"),
  { pathToFileURL } = require("node:url")
const pw = require(
  process.env.PLAYWRIGHT_CORE ||
    "/home/joren/.cache/yarn/v6/npm-playwright-core-1.64.1-ca9ec82d7da6ced1b2326ec59ef097aaa9a29f94-integrity/node_modules/playwright-core",
)
const engine = process.env.ENGINE || "chromium",
  base = process.env.BASE || "http://localhost:3118"
const out = path.join(process.env.OUT || "/tmp/explain-dev-ed026-phase4", engine, "phase4")
fs.mkdirSync(out, { recursive: true })
const report = { engine, checks: [], errors: [], violations: [], incomplete: [] }
const check = (name, passed, evidence) => {
  report.checks.push({ name, passed: Boolean(passed), evidence })
  if (!passed) console.log("FAIL", name, JSON.stringify(evidence))
}
const at = "2026-11-15T08:00:00.000Z",
  lessonKey = "explain-dev:v1:lesson-activity"
const key = (id) => "explain-dev:v1:challenge-progress:" + id
const secret =
  "globalThis.__ED026_IMPORTED_EXECUTED__=true; export default function App(){return null}"
const lesson = (id, status = "started") => ({
  lessonId: id,
  status,
  startedAt: at,
  completedAt: status === "completed" ? at : null,
  updatedAt: at,
  mode: "review",
})
let catalog, browser, parseCanonical
function progress(c, overrides = {}) {
  return {
    version: 1,
    challengeId: c.id,
    gradingRevision: c.definition.gradingRevision,
    starterRevision: c.definition.starterRevision,
    draftCode: secret,
    started: true,
    completion: { revision: c.definition.gradingRevision, at },
    verification: { passedCount: 7, at },
    bestPassedCount: 7,
    totalTests: 7,
    revealedHintCount: 1,
    solutionRevealed: true,
    lastEditedAt: at,
    savedAt: at,
    writeRevision: 99,
    ...overrides,
  }
}
function backup(
  ids = catalog.challenges.slice(0, 2).map((c) => c.id),
  lessons = [lesson("use-state", "completed")],
) {
  return {
    format: "explain-dev-backup",
    formatVersion: 1,
    exportedAt: at,
    challenges: catalog.challenges.filter((c) => ids.includes(c.id)).map((c) => progress(c)),
    lessonActivity: lessons ? { version: 1, lessons } : null,
  }
}
function seed() {
  return {
    theme: "dark",
    "explain-dev:v1:preferences": '{"version":1,"preserved":true}',
    "unrelated:key": "preserve unrelated",
    ...Object.fromEntries(
      catalog.challenges.map((c) => [
        key(c.id),
        JSON.stringify(progress(c, { draftCode: "LOCAL DRAFT", writeRevision: 4 })),
      ]),
    ),
    [lessonKey]: JSON.stringify({
      version: 1,
      writeRevision: 4,
      lessons: [lesson("use-effect"), lesson("use-state")],
    }),
  }
}
async function context(options = {}) {
  const c = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  })
  c.on("weberror", (e) => report.errors.push(e.error().message))
  const uploads = []
  c.on("request", (request) => {
    if (
      ["POST", "PUT", "PATCH"].includes(request.method()) ||
      request.url().includes("__ED026_IMPORTED_EXECUTED__") ||
      (request.postData() || "").includes("__ED026_IMPORTED_EXECUTED__")
    )
      uploads.push({ method: request.method(), url: request.url() })
  })
  c.on("page", (page) => {
    page.on("console", (message) => {
      if (message.text().includes(secret))
        report.errors.push("Draft canary appeared in browser console")
    })
    page.on("websocket", (socket) =>
      socket.on("framesent", (frame) => {
        if (String(frame.payload).includes("__ED026_IMPORTED_EXECUTED__"))
          uploads.push({ method: "socket", url: socket.url() })
      }),
    )
  })
  await c.addInitScript(({ seed, deny, noLocks }) => {
    if (top !== self || location.origin === "null") return
    if (!localStorage.getItem("qa:phase4:seeded")) {
      for (const [k, v] of Object.entries(seed || {})) localStorage.setItem(k, v)
      localStorage.setItem("qa:phase4:seeded", "1")
    }
    window.__writes = []
    window.__sets = 0
    window.__fileReads = 0
    window.__createdUrls = []
    window.__revokedUrls = []
    const set = Storage.prototype.setItem,
      get = Storage.prototype.getItem,
      remove = Storage.prototype.removeItem
    Storage.prototype.setItem = function (k, v) {
      if (k.startsWith("explain-dev:")) {
        window.__writes.push(k)
        window.__sets++
        if (window.__fault === "quota") throw new DOMException("Quota", "QuotaExceededError")
        if (["second", "rollback"].includes(window.__fault) && window.__sets === 2)
          throw new DOMException("Write denied", "SecurityError")
        if (window.__fault === "rollback" && window.__sets > 2)
          throw new DOMException("Rollback denied", "SecurityError")
      }
      return set.call(this, k, v)
    }
    Storage.prototype.getItem = function (k) {
      if (window.__fault === "mismatch" && window.__sets === 1 && !window.__mismatch) {
        window.__mismatch = true
        return "readback mismatch"
      }
      return get.call(this, k)
    }
    Storage.prototype.removeItem = function (k) {
      if (k.startsWith("explain-dev:")) window.__writes.push("remove:" + k)
      return remove.call(this, k)
    }
    const read = File.prototype.arrayBuffer
    File.prototype.arrayBuffer = function () {
      window.__fileReads++
      return read.call(this)
    }
    const create = URL.createObjectURL,
      revoke = URL.revokeObjectURL
    URL.createObjectURL = function (blob) {
      const url = create.call(this, blob)
      window.__createdUrls.push(url)
      return url
    }
    URL.revokeObjectURL = function (url) {
      window.__revokedUrls.push(url)
      return revoke.call(this, url)
    }
    if (deny)
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new DOMException("Storage denied", "SecurityError")
        },
      })
    if (noLocks) Object.defineProperty(navigator, "locks", { value: undefined })
  }, options)
  return { c, uploads }
}
async function open(p) {
  await p.goto(base + "/progress", { waitUntil: "networkidle" })
  await p.locator('[data-progress-dashboard][aria-busy="false"]').waitFor()
  await p.getByRole("button", { name: "Manage backups", exact: true }).click()
  await p.locator("[data-backup-tools]").waitFor()
}
async function choose(p, value = backup(), bytes) {
  await p.getByLabel("Import Backup", { exact: true }).setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: bytes || Buffer.from(JSON.stringify(value)),
  })
  if (!bytes) await p.locator("[data-import-preview]").waitFor()
}
async function select(p, { challenges = [catalog.challenges[0]], lessons = false } = {}) {
  for (const c of challenges) await p.getByRole("checkbox", { name: c.title, exact: true }).check()
  if (lessons) await p.getByRole("checkbox", { name: /^Lesson activity/ }).check()
}
async function review(p) {
  await p.getByRole("button", { name: "Review Selected Progress", exact: true }).click()
  await p.getByRole("dialog", { name: "Confirm progress restore" }).waitFor()
}
async function confirm(p) {
  await p
    .getByRole("checkbox", { name: "I understand and want to restore this selected progress." })
    .check()
  await p.getByRole("button", { name: "Restore Selected Progress", exact: true }).click()
  await p.getByRole("dialog").waitFor({ state: "hidden" })
}
const stored = (p) =>
  p.evaluate(() =>
    Object.fromEntries(
      Object.keys(localStorage)
        .sort()
        .map((k) => [k, localStorage.getItem(k)]),
    ),
  )
const writes = (p) => p.evaluate(() => window.__writes.length)
async function noExecution(p, name) {
  check(
    name + ": imported source never executes or renders",
    (await p.evaluate(() => !window.__ED026_IMPORTED_EXECUTED__)) &&
      !(await p.locator("body").innerText()).includes(secret),
  )
}
async function axe(p, name) {
  await p.addScriptTag({ path: require.resolve("axe-core/axe.min.js") })
  const result = await p.evaluate(() =>
    axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"] },
    }),
  )
  report.incomplete.push({ name, items: result.incomplete.map((v) => v.id) })
  report.violations.push(
    ...result.violations.map((v) => ({
      name,
      id: v.id,
      nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })),
    })),
  )
  check(name + ": zero axe violations", result.violations.length === 0)
}
async function scenario(name, options, fn) {
  const { c, uploads } = await context(options)
  const p = await c.newPage()
  try {
    await fn(p, c)
    check(name + ": no backup uploads", uploads.length === 0, uploads)
  } finally {
    await c.close()
  }
}

async function auditEdges() {
  await scenario("out-of-schema export clock", { seed: seed() }, async (p) => {
    await open(p)
    let downloads = 0
    p.on("download", () => downloads++)
    await p.evaluate(() => {
      const NativeDate = Date
      window.Date = class extends NativeDate {
        constructor(...args) {
          if (!args.length) super("+010000-01-01T00:00:00.000Z")
          else super(...args)
        }
      }
    })
    await p.getByRole("button", { name: "Export Progress", exact: true }).click()
    await p
      .locator('[data-backup-result="error"]')
      .filter({ hasText: "Export validation failed" })
      .waitFor()
    check(
      "unsupported clock refuses an unimportable export before Blob allocation",
      downloads === 0 &&
        (await p.evaluate(() => window.__createdUrls.length === 0)) &&
        (await writes(p)) === 0,
    )
  })
  for (const failure of ["allocation", "anchor", "activation"])
    await scenario("download failure " + failure, { seed: seed() }, async (p) => {
      await open(p)
      await p.evaluate((f) => {
        if (f === "allocation")
          URL.createObjectURL = () => {
            throw new DOMException("Downloads denied", "SecurityError")
          }
        if (f === "anchor") {
          const create = document.createElement.bind(document)
          document.createElement = function (name, ...args) {
            if (name.toLowerCase() === "a")
              throw new DOMException("Anchor unavailable", "SecurityError")
            return create(name, ...args)
          }
        }
        if (f === "activation")
          HTMLAnchorElement.prototype.click = function () {
            throw new DOMException("Download blocked", "SecurityError")
          }
      }, failure)
      await p.getByRole("button", { name: "Export Progress", exact: true }).click()
      await p.locator('[data-backup-result="error"]').waitFor()
      await p.waitForFunction(() => window.__createdUrls.length === window.__revokedUrls.length)
      check(
        failure + ": failed download leaves no live object URL",
        await p.evaluate(() =>
          window.__createdUrls.every((url) => window.__revokedUrls.includes(url)),
        ),
      )
      check(
        failure + ": no false success or storage mutation",
        (await p.locator('[data-backup-result="success"]').count()) === 0 &&
          (await writes(p)) === 0,
      )
    })
  await scenario("repeated exports", { seed: seed() }, async (p) => {
    await open(p)
    const downloads = []
    p.on("download", (d) => downloads.push(d))
    for (let n = 0; n < 3; n++)
      await p.getByRole("button", { name: "Export Progress", exact: true }).click()
    await p.waitForFunction(
      () => window.__createdUrls.length === 3 && window.__revokedUrls.length === 3,
    )
    let valid = downloads.length === 3
    for (const d of downloads)
      valid = valid && parseCanonical(fs.readFileSync(await d.path(), "utf8"), catalog).ok
    check(
      "repeated explicit exports remain valid and release all URLs",
      valid && (await writes(p)) === 0,
    )
  })
  await scenario("URL cleanup on close", { seed: seed() }, async (p) => {
    await open(p)
    const ready = p.waitForEvent("download")
    await p.getByRole("button", { name: "Export Progress", exact: true }).click()
    await ready
    await p.getByRole("button", { name: "Close backup tools" }).click()
    check(
      "unmount releases pending URL timer and Blob reference",
      await p.evaluate(
        () =>
          window.__createdUrls.length === window.__revokedUrls.length &&
          window.__createdUrls.length === 1,
      ),
    )
  })
  for (const issue of ["future challenge", "future lessons", "unpublished lesson"])
    await scenario(
      "partial source " + issue,
      {
        seed: {
          ...seed(),
          ...(issue === "future challenge"
            ? { [key(catalog.challenges[0].id)]: '{"version":2}' }
            : {
                [lessonKey]:
                  issue === "future lessons"
                    ? '{"version":2}'
                    : JSON.stringify({
                        version: 1,
                        writeRevision: 4,
                        lessons: [lesson("use-state"), lesson("unpublished-lesson")],
                      }),
              }),
        },
      },
      async (p) => {
        await open(p)
        let downloads = 0
        p.on("download", () => downloads++)
        await p.getByRole("button", { name: "Export Progress", exact: true }).click()
        const text = await p.locator("[data-export-report]").innerText()
        check(
          issue + ": partial source category/count reported",
          text.includes("Partial backup") &&
            (issue === "unpublished lesson"
              ? text.includes("1 unpublished or unknown")
              : text.includes("newer format")),
        )
        check(
          issue + ": explicit acknowledgment required and no mutation",
          (await p.getByRole("button", { name: "Download Partial Backup" }).isDisabled()) &&
            downloads === 0 &&
            (await writes(p)) === 0,
        )
        await axe(p, issue + " partial warning")
      },
    )
  await scenario("additional hostile file cases", { seed: seed() }, async (p) => {
    await open(p)
    const before = await stored(p)
    const tests = [
      ["empty file", Buffer.alloc(0), /not valid UTF-8 JSON/],
      [
        "missing field",
        Buffer.from(JSON.stringify(backup()).replace('"formatVersion":1,', "")),
        /invalid records/,
      ],
      [
        "unexpected field",
        Buffer.from(JSON.stringify({ ...backup(), extra: secret })),
        /invalid records/,
      ],
      [
        "long known draft",
        Buffer.from(
          JSON.stringify({
            ...backup(),
            challenges: [progress(catalog.challenges[0], { draftCode: "X".repeat(50001) })],
          }),
        ),
        /invalid records/,
      ],
      [
        "malformed grading revision",
        Buffer.from(
          JSON.stringify({
            ...backup(),
            challenges: [
              progress(catalog.challenges[0], { gradingRevision: "https://bad.invalid" }),
            ],
          }),
        ),
        /invalid records/,
      ],
      [
        "invalid lesson activity",
        Buffer.from(
          JSON.stringify({
            ...backup(),
            lessonActivity: {
              version: 1,
              lessons: [{ ...lesson("use-state"), status: "unearned" }],
            },
          }),
        ),
        /invalid records/,
      ],
      ["wrong envelope type", Buffer.from("[]"), /not an Explain Dev/],
    ]
    for (const [name, bytes, message] of tests) {
      await choose(p, null, bytes)
      await p.locator('[data-backup-result="error"]').filter({ hasText: message }).waitFor()
      check(
        name + ": no preview, no mutation, no input leak",
        (await p.locator("[data-import-preview]").count()) === 0 &&
          (await writes(p)) === 0 &&
          JSON.stringify(await stored(p)) === JSON.stringify(before) &&
          !(await p.locator("body").innerText()).includes(secret),
      )
    }
    await axe(p, "invalid-file alert")
    const input = p.getByLabel("Import Backup", { exact: true })
    await input.setInputFiles({
      name: "not-json.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(JSON.stringify(backup())),
    })
    await p.locator("[data-import-preview]").waitFor()
    check("extension/MIME are hints, canonical bytes decide acceptance", (await writes(p)) === 0)
    check(
      "valid file never claims original v1 completeness",
      (await p.locator("[data-import-preview]").innerText()).includes(
        "does not record whether the original export was complete",
      ),
    )
  })
  await scenario("selection changes invalidate confirmation", { seed: seed() }, async (p) => {
    await open(p)
    await choose(p)
    await select(p)
    await review(p)
    await p
      .getByRole("checkbox", { name: "I understand and want to restore this selected progress." })
      .check()
    await p
      .locator("[data-import-preview] input[type=checkbox]")
      .nth(1)
      .evaluate((el) => el.click())
    await p.getByRole("button", { name: "Restore Selected Progress", exact: true }).click()
    check(
      "out-of-band selection change cannot use stale confirmed capability",
      (await writes(p)) === 0 && (await p.locator('[data-backup-result="success"]').count()) === 0,
    )
    await p.getByRole("button", { name: "Cancel restore", exact: true }).click()
    await choose(p)
    await select(p)
    await review(p)
    await choose(p, backup([catalog.challenges[1].id], null))
    check(
      "new file clears previous dialog, confirmation and selection",
      (await p.getByRole("dialog").count()) === 0 &&
        (await p.locator("[data-import-preview] input:checked").count()) === 0 &&
        (await p.getByRole("button", { name: "Review Selected Progress" }).isDisabled()) &&
        (await writes(p)) === 0,
    )
  })
  await scenario("keyboard-only file selection and restore", { seed: seed() }, async (p) => {
    await open(p)
    async function tabTo(locator) {
      for (let n = 0; n < 250; n++) {
        if (await locator.evaluate((el) => el === document.activeElement)) return
        await p.keyboard.press("Tab")
      }
      throw Error("Keyboard target not reachable")
    }
    const input = p.getByLabel("Import Backup", { exact: true })
    await tabTo(input)
    const chooser = p.waitForEvent("filechooser")
    await p.keyboard.press("Enter")
    await (
      await chooser
    ).setFiles({
      name: "keyboard.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(backup())),
    })
    await p.locator("[data-import-preview]").waitFor()
    const box = p.getByRole("checkbox", { name: catalog.challenges[0].title, exact: true })
    await tabTo(box)
    await p.keyboard.press("Space")
    check("file picker and selection are reachable with the keyboard", await box.isChecked())
    const button = p.getByRole("button", { name: "Review Selected Progress", exact: true })
    await tabTo(button)
    check(
      "keyboard review action has visible focus",
      await button.evaluate((el) => {
        const s = getComputedStyle(el)
        return s.outlineStyle !== "none" || s.boxShadow !== "none"
      }),
    )
    await p.keyboard.press("Enter")
    await p.getByRole("dialog").waitFor()
    const ack = p.getByRole("checkbox", {
      name: "I understand and want to restore this selected progress.",
    })
    await tabTo(ack)
    await p.keyboard.press("Space")
    await tabTo(p.getByRole("button", { name: "Restore Selected Progress", exact: true }))
    await p.keyboard.press("Enter")
    await p.locator('[data-backup-result="success"]').waitFor()
    check("keyboard confirmation writes exactly selected progress", (await writes(p)) === 1)
    await noExecution(p, "keyboard restore")
  })
}

async function run() {
  await auditEdges()
  await scenario("export complete", { seed: seed() }, async (p) => {
    const scripts = [],
      pending = []
    p.on("response", (r) => {
      if (r.request().resourceType() === "script")
        pending.push(
          r
            .text()
            .then((s) => scripts.push(s))
            .catch(() => {}),
        )
    })
    await p.goto(base + "/progress", { waitUntil: "networkidle" })
    await Promise.all(pending)
    check(
      "canonical backup codec not loaded before explicit action",
      !scripts.some((s) => s.includes("explain-dev-backup") || s.includes("no-restorable-data")),
    )
    await p.getByRole("button", { name: "Manage backups", exact: true }).click()
    await p.locator("[data-backup-tools]").waitFor()
    const before = await stored(p),
      downloads = p.waitForEvent("download")
    await p.getByRole("button", { name: "Export Progress", exact: true }).click()
    const download = await downloads,
      downloaded = fs.readFileSync(await download.path(), "utf8"),
      parsed = JSON.parse(downloaded)
    check(
      "complete download passes canonical import validation",
      parseCanonical(downloaded, catalog).ok,
    )
    check(
      "safe dated JSON download",
      /^explain-dev-progress-\d{4}-\d\d-\d\d\.json$/.test(download.suggestedFilename()),
    )
    check(
      "canonical complete backup, five challenges and lesson entries",
      parsed.format === "explain-dev-backup" &&
        parsed.formatVersion === 1 &&
        parsed.challenges.length === 5 &&
        parsed.lessonActivity.lessons.length === 2,
    )
    check(
      "export excludes theme/preferences/foreign keys",
      Object.keys(parsed).sort().join(",") ===
        "challenges,exportedAt,format,formatVersion,lessonActivity",
    )
    check(
      "export is read only",
      JSON.stringify(await stored(p)) === JSON.stringify(before) && (await writes(p)) === 0,
    )
    await p.waitForFunction(() => window.__createdUrls.length === window.__revokedUrls.length)
    check(
      "download URLs revoked",
      await p.evaluate(
        () =>
          window.__createdUrls.length === 1 && window.__revokedUrls[0] === window.__createdUrls[0],
      ),
    )
    await p.getByRole("button", { name: "Close backup tools" }).click()
    await p.waitForFunction(() => document.activeElement?.textContent === "Manage backups")
    check(
      "closing tools restores focus to launcher and clears tools",
      (await p.locator("[data-backup-tools]").count()) === 0,
    )
  })
  await scenario(
    "partial export",
    { seed: { ...seed(), [key(catalog.challenges[1].id)]: "{damaged" } },
    async (p) => {
      await open(p)
      let downloads = 0
      p.on("download", () => downloads++)
      await p.getByRole("button", { name: "Export Progress", exact: true }).click()
      check(
        "partial export prominently labeled and omitted ID shown",
        (await p.locator("[data-export-report]").innerText()).includes("Partial backup") &&
          (await p.locator("[data-export-omissions]").innerText()).includes(
            catalog.challenges[1].id,
          ),
      )
      check(
        "partial backup requires unchecked acknowledgment and cannot auto-download",
        (await p.getByRole("button", { name: "Download Partial Backup" }).isDisabled()) &&
          downloads === 0,
      )
      await p.getByRole("button", { name: "Cancel partial download" }).click()
      check(
        "partial cancellation releases pending download",
        (await p.locator("[data-export-report]").count()) === 0 && downloads === 0,
      )
      await p.getByRole("button", { name: "Export Progress", exact: true }).click()
      await p.getByRole("checkbox", { name: /I understand this backup is partial/ }).check()
      const ready = p.waitForEvent("download")
      await p.getByRole("button", { name: "Download Partial Backup" }).click()
      const downloaded = fs.readFileSync(await (await ready).path(), "utf8")
      check(
        "partial download passes canonical import validation",
        parseCanonical(downloaded, catalog).ok,
      )
      const parsed = JSON.parse(downloaded)
      check(
        "acknowledged partial backup excludes corrupt challenge",
        parsed.challenges.length === 4 &&
          !parsed.challenges.some((c) => c.challengeId === catalog.challenges[1].id),
      )
      check(
        "partial download never claims complete",
        (await p.locator('[data-backup-result="success"]').innerText()).startsWith(
          "Partial backup",
        ),
      )
      await noExecution(p, "partial export")
    },
  )
  for (const deny of [false, true])
    await scenario("export failure " + deny, { deny }, async (p) => {
      await open(p)
      let downloads = 0
      p.on("download", () => downloads++)
      await p.getByRole("button", { name: "Export Progress", exact: true }).click()
      check(
        "empty/denied export has meaningful failure, no download " + deny,
        (await p.locator('[data-backup-result="error"]').count()) === 1 &&
          downloads === 0 &&
          (await writes(p)) === 0,
      )
    })
  await scenario("import validation", { seed: seed() }, async (p) => {
    await open(p)
    const before = await stored(p)
    const cases = [
      ["malformed JSON", Buffer.from('{"secret":"' + secret), /not valid UTF-8 JSON/],
      ["invalid UTF-8", Buffer.from([0xc3, 0x28]), /not valid UTF-8 JSON/],
      ["UTF-16 encoding", Buffer.from(JSON.stringify(backup()), "utf16le"), /not valid UTF-8 JSON/],
      [
        "unsupported version",
        Buffer.from(JSON.stringify({ ...backup(), formatVersion: 2 })),
        /newer format/,
      ],
      [
        "duplicate challenge",
        Buffer.from(
          JSON.stringify({
            ...backup(),
            challenges: [progress(catalog.challenges[0]), progress(catalog.challenges[0])],
          }),
        ),
        /repeats a challenge ID/,
      ],
      [
        "known invalid record",
        Buffer.from(
          JSON.stringify({
            ...backup(),
            challenges: [{ ...progress(catalog.challenges[0]), totalTests: 1 }],
          }),
        ),
        /invalid records/,
      ],
      [
        "malformed timestamp",
        Buffer.from(JSON.stringify({ ...backup(), exportedAt: "yesterday" })),
        /invalid records/,
      ],
      [
        "prototype payload",
        Buffer.from(
          JSON.stringify(backup()).replace('"format":', '"__proto__":{"polluted":true},"format":'),
        ),
        /invalid records/,
      ],
      [
        "unknown-only backup",
        Buffer.from(
          JSON.stringify({
            ...backup([], null),
            challenges: [{ challengeId: "unknown-challenge" }],
          }),
        ),
        /no progress for currently available/,
      ],
    ]
    for (const [name, bytes, expected] of cases) {
      await choose(p, null, bytes)
      await p.locator('[data-backup-result="error"]').filter({ hasText: expected }).waitFor()
      check(
        name + ": rejected safely without preview or writes",
        (await p.locator("[data-import-preview]").count()) === 0 &&
          (await writes(p)) === 0 &&
          JSON.stringify(await stored(p)) === JSON.stringify(before),
      )
      check(
        name + ": no parser draft leak or prototype mutation",
        !(await p.locator("body").innerText()).includes(secret) &&
          (await p.evaluate(() => Object.prototype.polluted === undefined)),
      )
    }
    const reads = await p.evaluate(() => window.__fileReads)
    await choose(p, null, Buffer.alloc(2 * 1024 * 1024 + 1, 65))
    await p
      .locator('[data-backup-result="error"]')
      .filter({ hasText: "exceeds the 2 MiB" })
      .waitFor()
    check(
      "oversized file rejected before reading",
      (await p.evaluate(() => window.__fileReads)) === reads && (await writes(p)) === 0,
    )
    await choose(p)
    check(
      "valid file follows invalid file without stale error",
      (await p.locator("[data-import-preview]").count()) === 1 &&
        (await p.locator('[data-backup-result="error"]').count()) === 0,
    )
    check(
      "file input accepts JSON as hint only",
      (await p.getByLabel("Import Backup", { exact: true }).getAttribute("accept")).includes(
        ".json",
      ),
    )
  })
  await scenario("selective restore and synchronization", { seed: seed() }, async (p, c) => {
    const other = await c.newPage()
    await other.goto(base + "/progress", { waitUntil: "networkidle" })
    await open(p)
    const before = await stored(p)
    const imported = backup()
    imported.challenges.push({ challengeId: "unknown-challenge", ignored: secret })
    imported.lessonActivity.lessons.push(lesson("unpublished-lesson"))
    await choose(p, imported)
    check(
      "unknown records reported without draft source",
      (await p.locator("[data-import-skipped]").innerText()).includes("unknown-challenge") &&
        !(await p.locator("body").innerText()).includes(secret),
    )
    check(
      "no default selection and empty review disabled",
      (await p.locator("[data-import-preview] input:checked").count()) === 0 &&
        (await p.getByRole("button", { name: "Review Selected Progress" }).isDisabled()),
    )
    check(
      "file validation is read only",
      (await writes(p)) === 0 && JSON.stringify(await stored(p)) === JSON.stringify(before),
    )
    await select(p, { lessons: true })
    await review(p)
    const dialog = p.getByRole("dialog")
    check(
      "read-only preview summarizes exact selected record and lesson merge",
      (await dialog.innerText()).includes(catalog.challenges[0].title) &&
        !(await dialog.innerText()).includes(catalog.challenges[1].title) &&
        (await dialog.innerText()).includes("1 replaced, 1 existing entries kept"),
    )
    check(
      "separate unchecked confirmation is required",
      (await p.getByRole("button", { name: "Restore Selected Progress" }).isDisabled()) &&
        (await writes(p)) === 0,
    )
    check(
      "preview preserves all local bytes",
      JSON.stringify(await stored(p)) === JSON.stringify(before),
    )
    await axe(p, "confirmation desktop")
    await p.keyboard.press("Escape")
    await dialog.waitFor({ state: "hidden" })
    check(
      "Escape cancels full import without writes or reusable preview",
      (await p.locator("[data-import-preview]").count()) === 0 && (await writes(p)) === 0,
    )
    await p.waitForFunction(
      () => document.activeElement === document.getElementById("progress-backup-file"),
    )
    check(
      "dialog cancellation restores focus to file input",
      await p
        .getByLabel("Import Backup", { exact: true })
        .evaluate((el) => document.activeElement === el),
    )
    await choose(p, imported)
    await select(p, { lessons: true })
    await review(p)
    await p
      .getByRole("checkbox", { name: "I understand and want to restore this selected progress." })
      .check()
    const button = p.getByRole("button", { name: "Restore Selected Progress", exact: true })
    await button.evaluate((el) => {
      el.click()
      el.click()
    })
    await p.getByRole("dialog").waitFor({ state: "hidden" })
    await p.locator('[data-backup-result="success"]').waitFor()
    const after = await stored(p),
      restored = JSON.parse(after[key(catalog.challenges[0].id)]),
      activity = JSON.parse(after[lessonKey])
    check(
      "double click performs exactly selected challenge/lesson writes",
      (await writes(p)) === 2 && restored.writeRevision === 5 && activity.writeRevision === 5,
    )
    check(
      "historical completion/hints/solution retained, verification invalidated",
      restored.completion !== null &&
        restored.verification === null &&
        restored.revealedHintCount === 1 &&
        restored.solutionRevealed === true,
    )
    check(
      "unselected/missing challenge/theme/preferences/foreign data untouched",
      Object.keys(before)
        .filter((k) => ![key(catalog.challenges[0].id), lessonKey].includes(k))
        .every((k) => after[k] === before[k]),
    )
    check(
      "lesson merge replaces matching lesson and retains missing lesson",
      activity.lessons.length === 2 &&
        activity.lessons.find((l) => l.lessonId === "use-state").status === "completed" &&
        activity.lessons.some((l) => l.lessonId === "use-effect"),
    )
    check(
      "success is explicit about skipped records and invalidation",
      (await p.locator('[data-backup-result="success"]').innerText()).includes(
        "Skipped 1 unknown challenge(s) and 1 unknown lesson",
      ) &&
        (await p.locator('[data-backup-result="success"]').innerText()).includes(
          "verification was invalidated",
        ),
    )
    await p.waitForFunction(
      () => document.querySelector('[data-overview="Completed lessons"]')?.textContent === "1",
    )
    await other.waitForFunction(
      () => document.querySelector('[data-overview="Completed lessons"]')?.textContent === "1",
    )
    await other
      .locator(
        '[data-dashboard-challenge="' +
          catalog.challenges[0].id +
          '"] [data-dashboard-status="previously-completed"]',
      )
      .waitFor()
    check(
      "same-tab and cross-tab dashboard/resume readers refresh",
      (await p.locator("[data-resume]").getAttribute("data-resume")) !== "none",
    )
    check(
      "finished restore releases file/preview/selection and cannot replay",
      (await p.locator("[data-import-preview]").count()) === 0 &&
        (await p.getByRole("button", { name: "Restore Selected Progress" }).count()) === 0,
    )
    await noExecution(p, "restoration")
    await noExecution(other, "cross-tab restoration")
  })
  // Default blocked-execution profile smoke: all export, validation and selective-restore cases above.
  if (process.env.SMOKE_ONLY === "1") return
  for (const mode of ["multiple challenges", "lessons only"])
    await scenario(mode, { seed: seed() }, async (p) => {
      await open(p)
      const before = await stored(p)
      await choose(p)
      await select(
        p,
        mode === "lessons only"
          ? { challenges: [], lessons: true }
          : { challenges: catalog.challenges.slice(0, 2) },
      )
      await review(p)
      await confirm(p)
      const after = await stored(p)
      check(
        mode + ": success only claims verification changes for selected challenges",
        (await p.locator('[data-backup-result="success"]').innerText()).includes(
          mode === "lessons only"
            ? "verification were left unchanged"
            : "verification was invalidated",
        ),
      )
      const targets =
        mode === "lessons only" ? [lessonKey] : catalog.challenges.slice(0, 2).map((c) => key(c.id))
      check(
        mode + ": only selected records change",
        targets.every((k) => after[k] !== before[k]) &&
          Object.keys(before)
            .filter((k) => !targets.includes(k))
            .every((k) => after[k] === before[k]),
      )
    })
  await scenario("stale preview", { seed: seed() }, async (p, c) => {
    await open(p)
    await choose(p)
    await select(p)
    await review(p)
    const writer = await c.newPage()
    await writer.goto(base + "/progress", { waitUntil: "networkidle" })
    await writer.evaluate(
      ([key, value]) => localStorage.setItem(key, value),
      [
        key(catalog.challenges[0].id),
        JSON.stringify(
          progress(catalog.challenges[0], { draftCode: "NEWER OTHER TAB DRAFT", writeRevision: 5 }),
        ),
      ],
    )
    const newer = await stored(writer)
    await confirm(p)
    check(
      "changed snapshot refuses without overwrite and offers revalidation",
      (await p.locator('[data-backup-result="error"]').innerText()).includes(
        "Local progress changed",
      ) &&
        JSON.stringify(await stored(p)) === JSON.stringify(newer) &&
        (await writes(p)) === 0,
    )
    check(
      "stale capability removed and fresh-file action available",
      (await p.locator("[data-import-preview]").count()) === 0 &&
        (await p.getByRole("button", { name: "Choose Backup Again" }).count()) === 1,
    )
  })
  await scenario("active editor lock", { seed: seed() }, async (p, c) => {
    const editor = await c.newPage()
    await editor.goto(base + catalog.challenges[0].href, { waitUntil: "networkidle" })
    await editor.locator(".cm-content").waitFor()
    await editor.waitForFunction(
      async (name) => (await navigator.locks.query()).held.some((lock) => lock.name === name),
      key(catalog.challenges[0].id),
    )
    await open(p)
    await choose(p)
    await select(p)
    await review(p)
    const before = await stored(p)
    await confirm(p)
    check(
      "real Coding Lab editor lock blocks restore without data changes",
      (await p.locator('[data-backup-result="error"]').innerText()).includes(
        "Another tab holds a progress lock",
      ) &&
        JSON.stringify(await stored(p)) === JSON.stringify(before) &&
        (await writes(p)) === 0,
    )
    await editor.close()
    await p.waitForFunction(
      async (name) => !(await navigator.locks.query()).held.some((lock) => lock.name === name),
      key(catalog.challenges[0].id),
    )
    await choose(p)
    await select(p)
    await review(p)
    await confirm(p)
    check(
      "closing editor permits a freshly revalidated restore",
      (await p.locator('[data-backup-result="success"]').count()) === 1,
    )
  })
  await scenario("two simultaneous restore tabs", { seed: seed() }, async (p, c) => {
    const other = await c.newPage()
    for (const page of [p, other]) {
      await open(page)
      await choose(page)
      await select(page)
      await review(page)
      await page
        .getByRole("checkbox", { name: "I understand and want to restore this selected progress." })
        .check()
    }
    await Promise.all(
      [p, other].map((page) =>
        page.getByRole("button", { name: "Restore Selected Progress", exact: true }).click(),
      ),
    )
    await Promise.all(
      [p, other].map((page) => page.getByRole("dialog").waitFor({ state: "hidden" })),
    )
    const successes =
      (await p.locator('[data-backup-result="success"]').count()) +
      (await other.locator('[data-backup-result="success"]').count())
    check(
      "native two-tab restore: exactly one success, one visible refusal",
      successes === 1 &&
        (await p.locator('[data-backup-result="error"]').count()) +
          (await other.locator('[data-backup-result="error"]').count()) ===
          1,
    )
    await p.waitForFunction(
      (k) => JSON.parse(localStorage.getItem(k)).writeRevision === 5,
      key(catalog.challenges[0].id),
    )
    check(
      "native two-tab restore never overwrites newer revision",
      (await writes(p)) + (await writes(other)) === 1 &&
        JSON.parse((await stored(p))[key(catalog.challenges[0].id)]).verification === null,
    )
  })
  await scenario("missing locks", { seed: seed(), noLocks: true }, async (p) => {
    await open(p)
    const before = await stored(p)
    await choose(p)
    await select(p)
    await review(p)
    await confirm(p)
    check(
      "missing locks visibly fail closed without fallback",
      (await p.locator('[data-backup-result="error"]').innerText()).includes(
        "Web Locks are unavailable",
      ) &&
        (await writes(p)) === 0 &&
        JSON.stringify(await stored(p)) === JSON.stringify(before),
    )
  })
  await scenario("denied preview", { seed: seed(), deny: true }, async (p) => {
    await open(p)
    await choose(p)
    await select(p)
    await p.getByRole("button", { name: "Review Selected Progress" }).click()
    check(
      "storage denial blocks preview without inventing success",
      (await p.getByRole("dialog").count()) === 0 &&
        (await p.locator('[data-backup-result="error"]').innerText()).includes(
          "Local progress could not be read",
        ) &&
        (await writes(p)) === 0,
    )
  })
  for (const fault of ["quota", "second", "rollback", "mismatch"])
    await scenario("injected " + fault, { seed: seed() }, async (p) => {
      await open(p)
      const before = await stored(p)
      await choose(p)
      await select(p, { challenges: catalog.challenges.slice(0, 2), lessons: true })
      await review(p)
      await p.evaluate((f) => {
        window.__fault = f
        window.__sets = 0
      }, fault)
      await confirm(p)
      await p.evaluate(() => {
        window.__fault = null
      })
      if (fault === "rollback") {
        check(
          "failed rollback prominently says recovery required without intact-data claim",
          (await p.locator('[data-backup-result="recovery"]').innerText()).includes(
            "Do not assume your data is intact",
          ) &&
            (await p.locator('[data-backup-result="success"]').count()) === 0 &&
            JSON.stringify(await stored(p)) !== JSON.stringify(before),
        )
        const text = await p.locator('[data-backup-result="recovery"]').innerText()
        check(
          "recovery next steps include stop editing/preserve/inspect/revalidate",
          ["Stop editing", "Keep the original", "inspect current progress", "revalidate"].every(
            (s) => text.includes(s),
          ),
        )
        await axe(p, "recovery warning")
      } else
        check(
          fault + ": verified rollback shown as failure and original bytes retained",
          (await p.locator('[data-backup-result="error"]').innerText()).includes(
            "Rollback was verified",
          ) &&
            JSON.stringify(await stored(p)) === JSON.stringify(before) &&
            (await p.locator('[data-backup-result="success"]').count()) === 0,
        )
      check(
        fault + ": consumed preview and imported contents discarded",
        (await p.locator("[data-import-preview]").count()) === 0,
      )
      await noExecution(p, fault)
    })
  await scenario("future and damaged local records", { seed: seed() }, async (p) => {
    await open(p)
    await p.evaluate((k) => localStorage.setItem(k, '{"version":2}'), key(catalog.challenges[0].id))
    await choose(p)
    await select(p)
    await p.getByRole("button", { name: "Review Selected Progress" }).click()
    check(
      "future local format cannot be overwritten",
      (await p.locator('[data-backup-result="error"]').innerText()).includes("newer format") &&
        (await p.getByRole("dialog").count()) === 0,
    )
    await p.evaluate((k) => localStorage.setItem(k, "{damaged"), key(catalog.challenges[0].id))
    await p.getByRole("button", { name: "Review Selected Progress" }).click()
    check(
      "corrupt selected record replacement explicitly warned before confirmation",
      (await p.locator("[data-invalid-replacement]").count()) === 1 &&
        (await p.getByRole("button", { name: "Restore Selected Progress" }).isDisabled()),
    )
    await p.getByRole("button", { name: "Cancel restore", exact: true }).click()
    await p.evaluate((k) => localStorage.setItem(k, "{lost revision"), lessonKey)
    await choose(p)
    await select(p, { challenges: [], lessons: true })
    await p.getByRole("button", { name: "Review Selected Progress" }).click()
    check(
      "lost lesson revision history refuses repair",
      (await p.locator('[data-backup-result="error"]').innerText()).includes(
        "lost its revision history",
      ) && (await p.getByRole("dialog").count()) === 0,
    )
  })
  await scenario("racing file lifecycle", { seed: seed() }, async (p) => {
    await open(p)
    await p.evaluate(() => {
      const read = File.prototype.arrayBuffer
      let defer = true
      File.prototype.arrayBuffer = async function () {
        const bytes = await read.call(this)
        if (defer) {
          defer = false
          await new Promise((resolve) => {
            window.__releaseRead = resolve
          })
          window.__oldReadReturned = true
        }
        return bytes
      }
    })
    await p.getByLabel("Import Backup", { exact: true }).setInputFiles({
      name: "old.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(backup())),
    })
    await p.waitForFunction(() => typeof window.__releaseRead === "function")
    await choose(p, null, Buffer.from("{bad second file"))
    await p.locator('[data-backup-result="error"]').waitFor()
    await p.evaluate(() => window.__releaseRead())
    await p.waitForFunction(() => window.__oldReadReturned === true)
    await p.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)))
    check(
      "late previous file cannot resurrect a stale preview",
      (await p.locator("[data-import-preview]").count()) === 0 &&
        (await p.locator('[data-backup-result="error"]').count()) === 1 &&
        (await writes(p)) === 0,
    )
    await choose(p)
    await select(p)
    await review(p)
    await p.getByRole("button", { name: "Cancel restore", exact: true }).click()
    await p.getByRole("button", { name: "Close backup tools" }).click()
    await p.getByRole("button", { name: "Manage backups", exact: true }).click()
    check(
      "reopening tools retains no import, partial export or confirmation state",
      (await p.locator("[data-import-preview],[data-export-report]").count()) === 0 &&
        (await p.getByRole("dialog").count()) === 0,
    )
  })
  for (const width of [360, 390, 768, 1024, 1440])
    for (const theme of ["light", "dark"])
      await scenario(width + "/" + theme, { seed: { ...seed(), theme } }, async (p) => {
        await p.setViewportSize({ width, height: 1000 })
        await open(p)
        await choose(p)
        await select(p, { lessons: true })
        const tools = p.locator("[data-backup-tools]")
        check(
          width + "/" + theme + ": page no overflow and controls fit",
          (await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)) &&
            (await tools.locator("button,input[type=file],label").evaluateAll((els) =>
              els.every((el) => {
                const r = el.getBoundingClientRect()
                return r.left >= -1 && r.right <= innerWidth + 1 && r.height >= 44
              }),
            )),
        )
        await axe(p, width + "/" + theme + " tools")
        await p.getByRole("button", { name: "Review Selected Progress" }).focus()
        await p.keyboard.press("Enter")
        await p.getByRole("dialog").waitFor()
        check(
          width + "/" + theme + ": accessible dialog name/description and bounded reflow",
          (await p.getByRole("dialog", { name: "Confirm progress restore" }).count()) === 1 &&
            (await p.getByRole("dialog").evaluate((el) => {
              const r = el.getBoundingClientRect()
              return (
                r.left >= 0 &&
                r.right <= innerWidth &&
                r.top >= 0 &&
                r.bottom <= innerHeight &&
                el.scrollWidth <= el.clientWidth
              )
            })),
        )
        for (let i = 0; i < 7; i++) await p.keyboard.press("Tab")
        check(
          width + "/" + theme + ": modal traps keyboard focus",
          await p.getByRole("dialog").evaluate((el) => el.contains(document.activeElement)),
        )
        await axe(p, width + "/" + theme + " confirmation")
        if ([390, 1440].includes(width))
          await p.screenshot({ path: path.join(out, "confirm-" + width + "-" + theme + ".png") })
        await p.keyboard.press("Escape")
        await p.getByRole("dialog").waitFor({ state: "hidden" })
        await p.waitForFunction(
          () => document.activeElement === document.getElementById("progress-backup-file"),
        )
        check(
          width + "/" + theme + ": keyboard cancellation restores focus and remains read only",
          (await p
            .getByLabel("Import Backup", { exact: true })
            .evaluate((el) => document.activeElement === el)) && (await writes(p)) === 0,
        )
      })
}

;(async () => {
  const { build } = await import(pathToFileURL(require.resolve("vite")).href)
  const source = path.join(out, "catalog-entry.ts")
  fs.writeFileSync(
    source,
    'export {buildProgressCatalog} from "@/lib/progress/catalog"; export {parseBackupText} from "@/lib/progress/backup"',
  )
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
  parseCanonical = (await import(pathToFileURL(path.join(out, "catalog/catalog.mjs")).href))
    .parseBackupText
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
