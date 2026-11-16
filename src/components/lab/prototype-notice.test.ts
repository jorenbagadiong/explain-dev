import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

import PracticePage from "@/app/practice/page"
import ConditionalRenderingPage from "@/app/practice/react/conditional-rendering/page"
import ControlledInputPage from "@/app/practice/react/controlled-input/page"
import EffectCleanupPage from "@/app/practice/react/effect-cleanup/page"
import ListFilteringPage from "@/app/practice/react/list-filtering/page"
import CounterPage from "@/app/practice/react/use-state-counter/page"
import { PrototypeNotice } from "./prototype-notice"

// Exercise the real route disclosures without loading the client editor or execution runtime.
vi.mock("./practice-workspace-loader", () => ({ PracticeWorkspaceLoader: () => null }))

const html = renderToStaticMarkup(createElement(PrototypeNotice))
const text = html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")

describe("Coding Lab disclosure", () => {
  it("qualifies sandbox execution by availability", () => {
    expect(text).toMatch(/when code execution is available.*isolated browser sandbox/i)
    expect(text).toMatch(/saved code stays inert until you choose Run or Run Tests/i)
  })

  it("explains browser-local persistence, no cloud sync, and storage clearing", () => {
    expect(text).toMatch(/drafts and learning progress.*saved in this browser/i)
    expect(text).toMatch(/no cloud sync/i)
    expect(text).toMatch(/clearing browser storage can remove saved progress/i)
  })

  it("discloses restricted networking, preview-host requests, and hosting metadata", () => {
    expect(text).toMatch(/sandbox networking is restricted/i)
    expect(text).toMatch(/some requests.*configured preview host may still occur/i)
    expect(text).toMatch(/hosting providers may receive ordinary request metadata/i)
  })

  it("does not promise zero networking, server transmission, or unlimited resources", () => {
    expect(text).not.toMatch(/nothing (?:is|will be) sent to (?:a|any) server/i)
    expect(text).not.toMatch(/(?:all )?network requests are blocked|no network requests/i)
    expect(text).not.toMatch(/code (?:never|cannot).*reach.*server|unlimited.*(?:CPU|memory)/i)
  })

  it("presents the sensitive-information warning as visible list content", () => {
    const warning = [...html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].find((item) =>
      /passwords/.test(item[1]),
    )
    expect(warning).toBeDefined()
    expect(warning![1]).toMatch(
      /Do not enter passwords, API keys, or sensitive personal information/,
    )
    expect(warning![0]).not.toMatch(/\bhidden\b|aria-hidden|\bsr-only\b/)
  })

  it("preserves the labelled aside, list, and existing technical limitations", () => {
    expect(html).toMatch(/^<aside\b[^>]*aria-label="About the Coding Lab"/)
    expect(html).toContain('data-lab-limitations=""')
    expect(html).toMatch(/<p>.*Research prototype\./)
    expect(html.match(/<ul\b/g)).toHaveLength(1)
    expect(text).toContain("TypeScript types are removed, not checked.")
    expect(html).toMatch(/<code\b[^>]*>react<\/code>/)
    expect(html).toMatch(/<code\b[^>]*>react-dom\/client<\/code>/)
  })

  it.each([
    ["Practice directory", PracticePage],
    ["Counter", CounterPage],
    ["Controlled Input", ControlledInputPage],
    ["List Filtering", ListFilteringPage],
    ["Conditional Rendering", ConditionalRenderingPage],
    ["useEffect Cleanup", EffectCleanupPage],
  ] as const)("renders one accessible disclosure on %s", (_name, Page) => {
    const page = renderToStaticMarkup(createElement(Page))
    const notices = [
      ...page.matchAll(/<aside\b[^>]*data-lab-limitations=""[^>]*>[\s\S]*?<\/aside>/g),
    ]
    expect(notices).toHaveLength(1)
    expect(notices[0][0]).toBe(html)
  })
})
