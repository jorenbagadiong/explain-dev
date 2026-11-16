"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { FlaskConical, House, ListChecks } from "lucide-react"

import { PRACTICE_HREF } from "@/lib/lab/practice-route"
import type { ReactLessonNavigationData } from "@/lib/learning/react-navigation"
import { NavigationBranch } from "./navigation-branch"
import { ReactLessonNavigation } from "./react-lesson-navigation"
import { categories } from "@/components/navigation/categories"
import styles from "@/components/navigation/navigation.module.css"

export function CategoryNavigation({
  lessonNavigation,
  onNavigate,
}: {
  lessonNavigation: ReactLessonNavigationData | null
  onNavigate?: () => void
}) {
  const pathname = usePathname()
  const practiceMatch =
    pathname === PRACTICE_HREF
      ? "exact"
      : pathname.startsWith(`${PRACTICE_HREF}/`)
        ? "descendant"
        : undefined

  return (
    <nav aria-label="Primary navigation" className={styles.navigation}>
      <Link
        data-category-link=""
        href="/"
        aria-current={pathname === "/" ? "page" : undefined}
        data-route-match={pathname === "/" ? "exact" : undefined}
        onClick={onNavigate}
        className={styles.link}
      >
        <span className={styles.icon} aria-hidden="true">
          <House className="size-4" />
        </span>
        <span className={styles.label}>Home</span>
      </Link>
      <Link
        data-practice-link=""
        href={PRACTICE_HREF}
        prefetch={false}
        aria-current={practiceMatch === "exact" ? "page" : practiceMatch ? "location" : undefined}
        data-route-match={practiceMatch}
        onClick={onNavigate}
        className={`${styles.link} mt-1.5`}
      >
        <span className={styles.icon} aria-hidden="true">
          <FlaskConical className="size-4" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={styles.label}>Practice</span>
          <span className={styles.status}>Coding Lab prototype</span>
        </span>
      </Link>
      <Link
        data-progress-link=""
        href="/progress"
        prefetch={false}
        aria-current={pathname === "/progress" ? "page" : undefined}
        data-route-match={pathname === "/progress" ? "exact" : undefined}
        onClick={onNavigate}
        className={`${styles.link} mt-1.5`}
      >
        <span className={styles.icon} aria-hidden="true">
          <ListChecks className="size-4" />
        </span>
        <span className={styles.label}>Your Progress</span>
      </Link>
      <p className={styles.sectionLabel}>Learning categories</p>
      <ul className={styles.list}>
        {categories.map((category) => {
          const Icon = category.icon
          const content = (
            <>
              <span className={styles.icon} aria-hidden="true">
                <Icon className="size-4" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={styles.label}>{category.label}</span>
                <span className={styles.status}>
                  {category.status === "coming-soon" ? "Coming soon" : "Available"}
                </span>
              </span>
            </>
          )
          const match =
            category.status === "available"
              ? pathname === category.href
                ? "exact"
                : pathname.startsWith(`${category.href}/`)
                  ? "descendant"
                  : undefined
              : undefined

          const overview =
            category.status === "available" ? (
              <Link
                data-category-link=""
                href={category.href}
                aria-current={match === "exact" ? "page" : match ? "location" : undefined}
                data-route-match={match}
                onClick={onNavigate}
                className={styles.link}
              >
                {content}
              </Link>
            ) : (
              <div className={styles.upcoming}>{content}</div>
            )

          return (
            <li key={category.id} data-category-id={category.id}>
              {category.id === "frontend" && lessonNavigation ? (
                <NavigationBranch
                  key={pathname}
                  label={`${category.label} navigation`}
                  initiallyOpen={Boolean(match)}
                  overview={overview}
                >
                  <ReactLessonNavigation data={lessonNavigation} onNavigate={onNavigate} />
                </NavigationBranch>
              ) : (
                overview
              )}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
