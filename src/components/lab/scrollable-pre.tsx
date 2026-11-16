"use client"

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect

/** True only when the element's content cannot be seen without scrolling. */
export function hasScrollableOverflow(
  element: Pick<HTMLElement, "scrollWidth" | "clientWidth" | "scrollHeight" | "clientHeight">,
): boolean {
  return (
    element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1
  )
}

/**
 * Named, non-landmark preformatted output. It joins the Tab order only while its
 * content overflows, so keyboard users can scroll it without extra tab stops.
 */
export function ScrollablePre({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children?: ReactNode
}) {
  const ref = useRef<HTMLPreElement>(null)
  const [scrollable, setScrollable] = useState(false)
  useIsomorphicLayoutEffect(() => {
    if (ref.current) setScrollable(hasScrollableOverflow(ref.current))
  })
  useEffect(() => {
    const element = ref.current
    if (!element || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(() => setScrollable(hasScrollableOverflow(element)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return (
    <pre
      ref={ref}
      role="group"
      aria-label={label}
      tabIndex={scrollable ? 0 : undefined}
      className={className}
      data-scrollable={scrollable ? "" : undefined}
    >
      {children}
    </pre>
  )
}
