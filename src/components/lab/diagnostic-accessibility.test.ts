import { readFileSync } from "node:fs"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { hasScrollableOverflow, ScrollablePre } from "./scrollable-pre"

const { DiagnosticView } = await import("./practice-workspace")
const source = [
  "export default function App() {",
  "  const value = 1;",
  "  return <p>{missing}</p>;",
  "}",
  "",
].join("\n")

// ARIA 1.2 prohibits naming the generic role that an unroled <pre> maps to.
function unroledNamedPre(html: string): string[] {
  return [...html.matchAll(/<pre\b[^>]*>/g)]
    .map((match) => match[0])
    .filter((tag) => /aria-label=/.test(tag) && !/\brole="/.test(tag))
}

describe("ED-025 R10: preformatted diagnostics and reference code", () => {
  it("names the code frame and details as non-landmark groups", () => {
    const html = renderToStaticMarkup(
      createElement(DiagnosticView, {
        diagnostic: {
          name: "ReferenceError",
          message: "missing is not defined",
          line: 3,
          column: 14,
          detail: "at App\nat Preview",
        },
        source,
      }),
    )
    expect(unroledNamedPre(html)).toEqual([])
    expect(html).toContain('role="group" aria-label="Code around line 3"')
    expect(html).toContain('role="group" aria-label="ReferenceError details"')
    expect(html).not.toContain('role="region"')
    // Line numbers stay hidden; the reported line is identified in text, not by color alone.
    expect(html).toContain('<span class="sr-only">Line 3, reported line: </span>')
    expect(html.match(/reported line/g)).toHaveLength(1)
  })

  it("adds no tab stop before overflow is measured and creates no live region", () => {
    const html = renderToStaticMarkup(
      createElement(DiagnosticView, {
        diagnostic: { name: "SyntaxError", message: "Unexpected token", line: 2 },
        source,
      }),
    )
    expect(html).not.toContain("tabindex")
    expect(html).not.toMatch(/aria-live|role="(status|alert)"/)
    expect(html).not.toContain("details")
  })

  it("renders no frame when the line is unknown", () => {
    const html = renderToStaticMarkup(
      createElement(DiagnosticView, { diagnostic: { name: "Error", message: "Boom" }, source }),
    )
    expect(html).not.toContain("<pre")
  })

  it("detects horizontal and vertical overflow with a rounding tolerance", () => {
    expect(
      hasScrollableOverflow({
        scrollWidth: 400,
        clientWidth: 200,
        scrollHeight: 50,
        clientHeight: 50,
      }),
    ).toBe(true)
    expect(
      hasScrollableOverflow({
        scrollWidth: 200,
        clientWidth: 200,
        scrollHeight: 90,
        clientHeight: 50,
      }),
    ).toBe(true)
    expect(
      hasScrollableOverflow({
        scrollWidth: 201,
        clientWidth: 200,
        scrollHeight: 50,
        clientHeight: 50,
      }),
    ).toBe(false)
    expect(
      hasScrollableOverflow({
        scrollWidth: 200,
        clientWidth: 200,
        scrollHeight: 50,
        clientHeight: 50,
      }),
    ).toBe(false)
  })

  it("server-renders the generic wrapper as an unfocused named group", () => {
    const html = renderToStaticMarkup(
      createElement(ScrollablePre, { label: "Example output" }, "text"),
    )
    expect(html).toBe('<pre role="group" aria-label="Example output">text</pre>')
  })

  it("keeps the reference solution focusable with a valid, unchanged name", () => {
    const component = readFileSync(new URL("./learning-progress.tsx", import.meta.url), "utf8")
    const tags = [...component.matchAll(/<pre\b[^>]*>/g)].map((match) =>
      match[0].replace(/\s+/g, " ").replace(/\s+>/g, ">"),
    )
    expect(tags).toEqual([
      '<pre className={styles.referenceCode} role="group" tabIndex={0} aria-label="Challenge reference solution">',
    ])
  })

  it("gives every focusable diagnostic surface a visible focus indicator", () => {
    const css = readFileSync(new URL("./lab.module.css", import.meta.url), "utf8").replace(
      /\s+/g,
      " ",
    )
    expect(css).toContain(
      ".codeFrame:focus-visible, .componentStack:focus-visible { outline: 2px solid var(--ring);",
    )
    expect(css).toContain(".referenceCode:focus-visible { outline: 2px solid var(--ring);")
  })
})
