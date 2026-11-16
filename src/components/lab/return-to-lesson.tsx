"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"

import {
  resolveReturnLesson,
  type LessonNavigationTarget,
} from "@/lib/learning/practice-navigation"

/** Query strings select a known associated lesson; they can never supply a destination URL. */
export function ReturnToLesson({ lessons }: { lessons: readonly LessonNavigationTarget[] }) {
  const params = useSearchParams()
  const origin = resolveReturnLesson(params, lessons)
  if (!origin) return null
  return (
    <p className="mt-4 text-sm" data-return-lesson={origin.lesson.id}>
      <Link
        href={origin.href}
        prefetch={false}
        className="inline-flex min-h-11 items-center rounded-md font-medium text-primary underline underline-offset-4"
      >
        Return to {origin.lesson.title}
      </Link>
    </p>
  )
}
