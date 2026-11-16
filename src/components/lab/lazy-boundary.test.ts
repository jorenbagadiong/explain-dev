import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

// Static import-graph check: the global layout and ordinary lesson pages must not statically import
// the editor, the compiler or any sandbox package. The workspace is reached only through next/dynamic.

const src = path.join(process.cwd(), "src")
const SANDBOX_PACKAGES = /^(@codemirror\/|sucrase|acorn)/
const LAB_MODULES = [
  "components/lab/practice-workspace",
  "components/lab/practice-workspace-loader",
  "components/lab/code-editor",
  "components/lab/preview-frame",
  "lib/lab/compiler",
  "components/lab/grading-results",
  "components/lab/learning-progress",
  "components/lab/use-challenge-progress",
  "lib/storage/challenge-progress",
  "content/labs/react/use-state-counter-solution",
  "lib/lab/reference-solutions",
  "lab-runtime/",
]

function resolveImport(from: string, specifier: string): string | null {
  const base = specifier.startsWith("@/")
    ? path.join(src, specifier.slice(2))
    : specifier.startsWith(".")
      ? path.resolve(path.dirname(from), specifier)
      : null
  if (!base) return null
  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  }
  return null
}

function staticImports(file: string): string[] {
  const code = readFileSync(file, "utf8")
  // Value imports and re-exports only; `import type` and dynamic import() are excluded.
  return [
    ...code.matchAll(
      /^(?:import|export)\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']|^import\s+["']([^"']+)["']/gm,
    ),
  ].map((match) => match[1] ?? match[2])
}

function reachable(entry: string) {
  const files = new Set<string>()
  const packages = new Set<string>()
  const queue = [entry]
  while (queue.length) {
    const file = queue.pop()!
    if (files.has(file)) continue
    files.add(file)
    for (const specifier of staticImports(file)) {
      const resolved = resolveImport(file, specifier)
      if (resolved) queue.push(resolved)
      else if (!specifier.startsWith(".") && !specifier.startsWith("@/")) packages.add(specifier)
    }
  }
  return { files: [...files].map((file) => path.relative(src, file)), packages: [...packages] }
}

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? pages(path.join(dir, entry.name))
      : entry.name === "page.tsx"
        ? [path.join(dir, entry.name)]
        : [],
  )
}

// /practice is prefetched from the global sidebar, so it must not pull in the workspace loader either.
const ordinaryEntries = [
  path.join(src, "app/layout.tsx"),
  path.join(src, "app/page.tsx"),
  path.join(src, "app/practice/page.tsx"),
  ...pages(path.join(src, "app/frontend")),
]

describe("Coding Lab lazy-loading boundary", () => {
  it.each([
    "components/lab/lesson-challenge-progress.tsx",
    "components/lab/challenge-progress-status.tsx",
  ])("%s keeps progress decoding independent of grading and starter registries", (entry) => {
    const { files, packages } = reachable(path.join(src, entry))
    expect(packages.filter((name) => SANDBOX_PACKAGES.test(name))).toEqual([])
    expect(files.filter((file) => LAB_MODULES.some((module) => file.startsWith(module)))).toEqual(
      [],
    )
    expect(files).not.toContain("lib/lab/grading.ts")
    expect(files).not.toContain("lib/lab/challenges.ts")
    expect(files.some((file) => file.startsWith("content/labs/"))).toBe(false)
    expect(files).toContain("lib/lab/progress-read.ts")
  })
  // ED-026: modules the future /progress dashboard may load on the client.
  const DASHBOARD_MODULES = [
    "lib/storage/local-environment.ts",
    "lib/storage/lesson-activity.ts",
    "lib/progress/resume.ts",
    "lib/progress/backup.ts",
    "lib/progress/restore.ts",
  ]
  it.each(DASHBOARD_MODULES)(
    "%s stays free of editor, compiler, grading, registries and the server catalog",
    (entry) => {
      const { files, packages } = reachable(path.join(src, entry))
      expect(packages).toEqual([])
      expect(files.filter((file) => LAB_MODULES.some((module) => file.startsWith(module)))).toEqual(
        [],
      )
      for (const forbidden of [
        "lib/lab/grading.ts",
        "lib/lab/progress.ts",
        "lib/lab/progress-definition.ts",
        "lib/lab/challenges.ts",
        "lib/learning/react-topics.ts",
        "lib/progress/catalog.ts",
        "lib/storage/preferences.ts",
      ]) {
        expect(files).not.toContain(forbidden)
      }
      expect(
        files.some(
          (file) =>
            file.startsWith("content/") ||
            file.startsWith("lab-runtime/") ||
            file.startsWith("components/"),
        ),
      ).toBe(false)
    },
  )
  it("keeps the registry-reading catalog server-side and out of client components", () => {
    const clientFiles = readdirSync(src, { recursive: true, withFileTypes: true })
      .filter(
        (entry) => entry.isFile() && /\.tsx?$/.test(entry.name) && !entry.name.includes(".test."),
      )
      .map((entry) => path.join(entry.parentPath, entry.name))
      .filter((file) => /^\s*["']use client["']/.test(readFileSync(file, "utf8")))
    for (const file of clientFiles)
      expect(reachable(file).files, path.relative(src, file)).not.toContain(
        "lib/progress/catalog.ts",
      )
  })
  it("keeps dashboard, backup and restore code out of existing lesson and Practice pages", () => {
    for (const entry of ordinaryEntries) {
      const { files } = reachable(entry)
      expect(
        files.filter(
          (file) =>
            file.startsWith("lib/progress/") ||
            file === "components/progress/progress-dashboard.tsx",
        ),
        path.relative(src, entry),
      ).toEqual([])
    }
  })

  it.each([
    "components/progress/progress-dashboard.tsx",
    "components/learning/lesson-activity-control.tsx",
    "components/progress/backup-recovery.tsx",
  ])("%s never reaches execution or grading code", (entry) => {
    const { files, packages } = reachable(path.join(src, entry))
    expect(packages.filter((name) => SANDBOX_PACKAGES.test(name))).toEqual([])
    expect(files.filter((file) => LAB_MODULES.some((module) => file.startsWith(module)))).toEqual(
      [],
    )
    for (const forbidden of [
      "lib/progress/catalog.ts",
      "lib/progress/backup.ts",
      "lib/progress/restore.ts",
      "lib/lab/grading.ts",
      "lib/lab/challenges.ts",
    ]) {
      expect(files).not.toContain(forbidden)
    }
  })

  it("loads canonical backup/restore only in the opt-in tools, without execution dependencies", () => {
    const { files, packages } = reachable(
      path.join(src, "components/progress/backup-recovery-tools.tsx"),
    )
    expect(files).toContain("lib/progress/backup.ts")
    expect(files).toContain("lib/progress/restore.ts")
    expect(packages.filter((name) => SANDBOX_PACKAGES.test(name))).toEqual([])
    expect(files.filter((file) => LAB_MODULES.some((module) => file.startsWith(module)))).toEqual(
      [],
    )
    for (const forbidden of [
      "lib/progress/catalog.ts",
      "lib/lab/challenges.ts",
      "lib/lab/grading.ts",
      "lib/storage/preferences.ts",
    ])
      expect(files).not.toContain(forbidden)
    const counter = reachable(path.join(src, "app/practice/react/use-state-counter/page.tsx"))
    expect(
      counter.files.filter(
        (file) =>
          file.includes("backup-recovery") ||
          file === "lib/progress/backup.ts" ||
          file === "lib/progress/restore.ts",
      ),
    ).toEqual([])
  })

  it("covers the layout, home, Practice index and every frontend page", () => {
    expect(ordinaryEntries.length).toBeGreaterThanOrEqual(123)
  })

  it.each(ordinaryEntries.map((entry) => [path.relative(src, entry), entry]))(
    "%s does not statically reach lab code or sandbox packages",
    (_name, entry) => {
      const { files, packages } = reachable(entry)
      expect(packages.filter((name) => SANDBOX_PACKAGES.test(name))).toEqual([])
      expect(files.filter((file) => LAB_MODULES.some((module) => file.startsWith(module)))).toEqual(
        [],
      )
    },
  )

  it("does not prefetch the Practice progress graph while reading ordinary lessons", () => {
    const navigation = readFileSync(
      path.join(src, "components/navigation/category-navigation.tsx"),
      "utf8",
    )
    expect(navigation).toMatch(/href=\{PRACTICE_HREF\}\s+prefetch=\{false\}/)
  })

  it("loads the workspace from the Practice route only through a dynamic import", () => {
    const loader = readFileSync(
      path.join(src, "components/lab/practice-workspace-loader.tsx"),
      "utf8",
    )
    expect(loader).toMatch(/dynamic\(\s*\(\) => import\("\.\/practice-workspace"\)/)
    expect(loader).toMatch(/ssr: false/)
    const { files, packages } = reachable(
      path.join(src, "app/practice/react/use-state-counter/page.tsx"),
    )
    expect(packages.filter((name) => SANDBOX_PACKAGES.test(name))).toEqual([])
    expect(files).not.toContain("components/lab/practice-workspace.tsx")
    expect(files).not.toContain("lib/lab/compiler.ts")
  })
})
