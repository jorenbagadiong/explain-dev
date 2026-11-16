import { describe, expect, it } from "vitest"

import { articleModeFromSearch, parseArticleMode } from "./article-mode"
import { practiceLessonHref, resolveReturnLesson } from "./practice-navigation"

const lessons = [
  { id: "use-state", title: "useState", href: "/frontend/react/use-state" },
  {
    id: "react-introduction",
    title: "Introduction to React",
    href: "/frontend/react/introduction-to-react",
  },
] as const

describe("controlled lesson/practice navigation", () => {
  it("encodes a stable lesson ID and mode without accepting a return URL", () => {
    expect(practiceLessonHref("/practice/react/use-state-counter", "use-state")).toBe(
      "/practice/react/use-state-counter?lesson=use-state&mode=learn",
    )
    expect(
      practiceLessonHref("/practice/react/use-state-counter", "use-state", "review"),
    ).toContain("mode=review")
    expect(() => practiceLessonHref("https://evil.example", "use-state")).toThrow()
    expect(() =>
      practiceLessonHref("/practice/react/use-state-counter", "//evil.example"),
    ).toThrow()
    expect(() => practiceLessonHref("/practice/react/../evil", "use-state")).toThrow()
  })

  it.each(["learn", "review", "interview"] as const)(
    "resolves a known related lesson in %s mode after refresh/new-tab entry",
    (mode) => {
      const query = new URLSearchParams(
        practiceLessonHref("/practice/react/use-state-counter", "use-state", mode).split("?")[1],
      )
      const resolved = resolveReturnLesson(query, lessons)
      expect(resolved).toEqual({
        lesson: lessons[0],
        mode,
        href: `/frontend/react/use-state?mode=${mode}`,
      })
    },
  )

  it("defaults an originating lesson to Learn and supports direct challenge entry without context", () => {
    expect(resolveReturnLesson(new URLSearchParams("lesson=use-state"), lessons)?.mode).toBe(
      "learn",
    )
    expect(resolveReturnLesson(new URLSearchParams(), lessons)).toBeUndefined()
    expect(resolveReturnLesson(new URLSearchParams("mode=review"), lessons)).toBeUndefined()
  })

  it.each([
    "lesson=missing",
    "lesson=use-effect",
    "lesson=https%3A%2F%2Fevil.example",
    "lesson=%2F%2Fevil.example",
    "lesson=use-state&lesson=use-state",
    "lesson=use-state&mode=review&mode=learn",
    "lesson=use-state&mode=javascript%3Aalert(1)",
    "lesson=use-state&mode=unknown",
    "lesson=use-state&mode=",
  ])("rejects invalid, unrelated or ambiguous context: %s", (query) => {
    expect(resolveReturnLesson(new URLSearchParams(query), lessons)).toBeUndefined()
  })

  it("ignores arbitrary return/redirect URLs and never follows a supplied destination", () => {
    const query = new URLSearchParams(
      "lesson=use-state&returnTo=https%3A%2F%2Fevil.example&redirect=%2Fadmin",
    )
    expect(resolveReturnLesson(query, lessons)?.href).toBe("/frontend/react/use-state?mode=learn")
    expect(
      resolveReturnLesson(new URLSearchParams("lesson=use-state"), [
        { ...lessons[0], href: "//evil.example" },
      ]),
    ).toBeUndefined()
    expect(resolveReturnLesson(new URLSearchParams("lesson=use-state"), [])).toBeUndefined()
  })
})

describe("article mode vocabulary", () => {
  it.each(["learn", "review", "interview"] as const)("accepts %s", (mode) =>
    expect(parseArticleMode(mode)).toBe(mode),
  )
  it.each([null, undefined, "unknown", "Review", "https://evil.example"])(
    "defaults unsupported mode %s to Learn",
    (mode) => expect(parseArticleMode(mode)).toBe("learn"),
  )
  it("rejects repeated mode values while leaving unrelated query values irrelevant", () => {
    expect(articleModeFromSearch(new URLSearchParams("mode=review&mode=review"))).toBe("learn")
    expect(articleModeFromSearch(new URLSearchParams("source=practice&mode=interview"))).toBe(
      "interview",
    )
  })
})
