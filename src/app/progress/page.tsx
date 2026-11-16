import type { Metadata } from "next"
import Link from "next/link"
import { ChevronRight } from "lucide-react"
import { ProgressDashboard } from "@/components/progress/progress-dashboard"
import { buildProgressCatalog } from "@/lib/progress/catalog"

export const metadata: Metadata = {
  title: "Your Progress | Explain Dev",
  description:
    "Continue learning and review explicit lesson activity and Coding Lab progress stored in this browser.",
}

export default function ProgressPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <nav aria-label="Breadcrumb" className="mb-8 text-sm text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <li>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center rounded-md hover:text-foreground"
            >
              Home
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="size-3.5" />
          </li>
          <li>
            <span aria-current="page" className="text-foreground">
              Your Progress
            </span>
          </li>
        </ol>
      </nav>
      <header>
        <p className="mb-4 text-xs font-medium tracking-[0.16em] text-primary uppercase">
          One concept at a time
        </p>
        <h1 className="text-4xl leading-tight font-semibold tracking-[-0.045em] sm:text-5xl">
          Your Progress
        </h1>
        <p className="mt-5 text-lg leading-8 text-muted-foreground">
          Pick up where you left off and see what you&apos;ve practiced.
        </p>
      </header>
      <ProgressDashboard catalog={buildProgressCatalog()} />
    </div>
  )
}
