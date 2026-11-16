import { isArticleMode, type ArticleMode } from "./article-mode"

export interface LessonNavigationTarget {
  id: string
  title: string
  href: string
}

/** Only registry-derived routes and IDs enter these links; never accept a return URL. */
export function practiceLessonHref(
  challengeHref: string,
  lessonId: string,
  mode: ArticleMode = "learn",
): string {
  if (
    !/^\/practice\/react\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(challengeHref) ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(lessonId) ||
    !isArticleMode(mode)
  ) {
    throw new Error("Invalid lesson practice navigation metadata.")
  }
  return `${challengeHref}?${new URLSearchParams({ lesson: lessonId, mode })}`
}

export function resolveReturnLesson(
  params: Pick<URLSearchParams, "getAll">,
  lessons: readonly LessonNavigationTarget[],
): { lesson: LessonNavigationTarget; mode: ArticleMode; href: string } | undefined {
  const origins = params.getAll("lesson"),
    modes = params.getAll("mode")
  if (origins.length !== 1 || modes.length > 1 || (modes.length === 1 && !isArticleMode(modes[0])))
    return undefined
  const lesson = lessons.find((entry) => entry.id === origins[0])
  if (!lesson || !/^\/frontend\/react\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(lesson.href))
    return undefined
  const mode = modes.length === 1 && isArticleMode(modes[0]) ? modes[0] : "learn"
  return { lesson, mode, href: `${lesson.href}?${new URLSearchParams({ mode })}` }
}
