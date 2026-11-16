import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { LessonPractice } from "./lesson-practice"
import { CodeBlock } from "./code-block"

describe("server lesson practice cards", () => {
  it("makes scrollable lesson code keyboard reachable and named without a client wrapper", () => {
    const html = renderToStaticMarkup(
      createElement(CodeBlock, {
        example: {
          id: "scroll",
          title: "Scrollable sample",
          language: "tsx",
          code: "const value = 1;",
          description: "A keyboard-readable code sample.",
        },
      }),
    )
    expect(html).toMatch(/<pre[^>]*tabindex="0"[^>]*aria-label="Scrollable sample code example"/)
    expect(html).toContain('role="region"')
    expect(html).toContain("focus-visible:outline-ring")
    expect(html).toContain("overflow-x-auto")
  })
  it("offers all three useState exercises with validated origin context and inert progress", () => {
    const html = renderToStaticMarkup(createElement(LessonPractice, { lessonId: "use-state" }))
    expect(html.match(/data-lesson-challenge=/g)).toHaveLength(3)
    for (const slug of ["use-state-counter", "controlled-input", "list-filtering"]) {
      expect(html).toContain(`href="/practice/react/${slug}?lesson=use-state&amp;mode=learn"`)
    }
    expect(html.match(/Loading local progress/g)).toHaveLength(3)
    expect(html).toContain("Beginner")
    expect(html).not.toMatch(/<iframe|data-lab-workspace|textarea|role="status"|aria-live=/)
  })

  it("omits unrelated, unknown and URL-shaped lesson IDs", () => {
    for (const lessonId of ["use-ref", "missing", "https://evil.example", "//evil.example"]) {
      expect(renderToStaticMarkup(createElement(LessonPractice, { lessonId }))).toBe("")
    }
  })

  it("introduces conditional rendering practice without publishing a new exercise", () => {
    const html = renderToStaticMarkup(
      createElement(LessonPractice, { lessonId: "react-introduction" }),
    )
    expect(html.match(/data-lesson-challenge=/g)).toHaveLength(1)
    expect(html).toContain("Open Conditional Rendering")
    expect(html).toContain("lesson=react-introduction")
  })
})
