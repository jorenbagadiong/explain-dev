import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import type { ProgressDefinition } from "@/lib/lab/progress-read"
import { LessonChallengeProgress } from "./lesson-challenge-progress"

const definition: ProgressDefinition = {
  challengeId: "react-use-state-counter",
  gradingRevision: "counter-behavior-v1",
  starterRevision: "counter-starter-v1",
  starterCode: "",
  totalTests: 7,
  hintCount: 3,
}
describe("progressive lesson progress hydration", () => {
  it("server-renders stable loading text without reading browser storage or introducing a live region", () => {
    const getItem = vi.fn(() => {
      throw new Error("Server must not read browser storage")
    })
    vi.stubGlobal("window", { localStorage: { getItem } })
    const html = renderToStaticMarkup(createElement(LessonChallengeProgress, { definition }))
    expect(html).toContain('data-lesson-progress="react-use-state-counter"')
    expect(html).toContain('data-progress-state="loading"')
    expect(html).toContain("Loading local progress…")
    expect(html).not.toContain("aria-live")
    expect(html).not.toContain('role="status"')
    expect(getItem).not.toHaveBeenCalled()
  })
})
