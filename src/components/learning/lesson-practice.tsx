import Link from "next/link"
import { ArrowUpRight } from "lucide-react"

import { LessonChallengeProgress } from "@/components/lab/lesson-challenge-progress"
import { challengeHref, labChallenges } from "@/lib/lab/challenges"
import { challengeProgressDefinition } from "@/lib/lab/progress-definition"
import { getLessonPracticeChallenges } from "@/lib/learning/lesson-practice"
import { practiceLessonHref } from "@/lib/learning/practice-navigation"

const difficultyLabels = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
} as const

// Server-rendered cards. Only the read-only local progress label hydrates.
export function LessonPractice({ lessonId }: { lessonId: string }) {
  const challenges = getLessonPracticeChallenges(lessonId, labChallenges)
  if (!challenges.length) return null

  return (
    <section
      aria-labelledby="lesson-practice-heading"
      className="mt-12"
      data-lesson-practice={lessonId}
    >
      <h2 id="lesson-practice-heading" className="text-2xl font-semibold tracking-tight">
        Practice this lesson
      </h2>
      <p className="mt-3 leading-8 text-muted-foreground">
        Apply what you learned, then return here to review the explanation.
      </p>
      <ul className="mt-5 grid gap-4">
        {challenges.map((challenge) => (
          <li
            key={challenge.id}
            className="min-w-0 rounded-xl border bg-background p-5 sm:p-6"
            data-lesson-challenge={challenge.id}
          >
            <p className="text-xs font-medium text-muted-foreground">
              {challenge.concept} · {difficultyLabels[challenge.difficulty]}
            </p>
            <h3 className="mt-2 text-lg font-semibold tracking-tight">{challenge.title}</h3>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">{challenge.description}</p>
            <LessonChallengeProgress
              definition={{ ...challengeProgressDefinition(challenge), starterCode: "" }}
            />
            <Link
              href={practiceLessonHref(challengeHref(challenge), lessonId)}
              prefetch={false}
              className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              Open {challenge.title}
              <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
