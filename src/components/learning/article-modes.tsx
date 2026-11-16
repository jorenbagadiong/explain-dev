"use client"

import { useSearchParams } from "next/navigation"
import { Suspense, useEffect, useId, useRef, useState, type ReactNode } from "react"
import { articleModeFromSearch, type ArticleMode } from "@/lib/learning/article-mode"

// Keep the initial server markup in Learn mode. URL state is synchronized after
// hydration without remounting the article, controls, or server-rendered slots.
function ArticleModeUrlSync({
  mode,
  onMode,
}: {
  mode: ArticleMode
  onMode: (mode: ArticleMode) => void
}) {
  const params = useSearchParams()
  const urlMode = params ? articleModeFromSearch(params) : "learn"
  const initialized = useRef(false)
  useEffect(() => {
    onMode(urlMode)
  }, [urlMode, onMode])
  useEffect(
    () => () => {
      initialized.current = false
    },
    [],
  )
  useEffect(() => {
    // The initial mode is server-stable Learn. Do not write that initial value
    // over an incoming URL before the parent's restoration render has applied.
    if (!initialized.current) {
      initialized.current = true
      return
    }
    const url = new URL(window.location.href)
    if (articleModeFromSearch(url.searchParams) === mode) return
    url.searchParams.set("mode", mode)
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`)
  }, [mode])
  return null
}

// Server-rendered content is passed as slots; only visibility needs client state.
export function ArticleModes({
  learn,
  review,
  interview,
}: {
  learn: ReactNode
  review: ReactNode
  interview: ReactNode
}) {
  const [mode, setMode] = useState<ArticleMode>("learn")
  const id = useId()
  const modes = [
    { id: "learn", label: "Learn", content: learn },
    { id: "review", label: "Quick Review", content: review },
    { id: "interview", label: "Interview", content: interview },
  ] as const

  return (
    <div className="mt-8">
      <Suspense fallback={null}>
        <ArticleModeUrlSync mode={mode} onMode={setMode} />
      </Suspense>
      <div
        role="group"
        aria-label="Article mode"
        className="article-mode-selector grid grid-cols-3 gap-1 rounded-xl border bg-muted/30 p-1.5"
      >
        {modes.map((item) => (
          <button
            key={item.id}
            id={`${id}-${item.id}-button`}
            type="button"
            aria-pressed={mode === item.id}
            aria-controls={`${id}-${item.id}-panel`}
            onClick={() => setMode(item.id)}
            className="min-h-11 rounded-lg px-1 py-2 text-sm font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:underline aria-pressed:decoration-2 aria-pressed:underline-offset-4 sm:px-4"
          >
            {item.label}
          </button>
        ))}
      </div>
      <noscript>
        <p className="mt-4 text-sm text-muted-foreground">
          The full Learn view is available below. Switching modes and interview answer buttons
          require JavaScript; Learn’s answer disclosures work without it.
        </p>
      </noscript>
      {modes.map((item) => (
        <div
          key={item.id}
          id={`${id}-${item.id}-panel`}
          role="region"
          aria-labelledby={`${id}-${item.id}-button`}
          hidden={mode !== item.id}
        >
          {item.content}
        </div>
      ))}
    </div>
  )
}
