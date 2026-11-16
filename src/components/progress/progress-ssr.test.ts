import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { buildProgressCatalog } from "@/lib/progress/catalog"
import { ProgressDashboard } from "./progress-dashboard"
import { LessonActivityControl } from "@/components/learning/lesson-activity-control"

describe("deterministic progress hydration", () => {
  it("server-renders all five navigable challenge cards with loading, not invented zero progress", () => {
    const html = renderToStaticMarkup(
      createElement(ProgressDashboard, { catalog: buildProgressCatalog() }),
    )
    expect(html.match(/data-dashboard-challenge=/g)).toHaveLength(5)
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain("Loading local progress")
    expect(html).not.toMatch(/<iframe|textarea|data-lab-workspace|role="alert"/)
  })
  it("keeps lesson actions focusable but unavailable until the canonical snapshot loads", () => {
    const html = renderToStaticMarkup(
      createElement(LessonActivityControl, { lessonId: "use-state" }),
    )
    expect(html).toContain('data-activity-state="loading"')
    expect(html).toContain('aria-disabled="true"')
    expect(html).toContain("Start Learning")
    expect(html).toContain("Mark Complete")
    expect(html).toContain('href="/progress"')
    expect(html).not.toContain('role="alert"')
  })
})
