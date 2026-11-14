import { describe, expect, it, vi } from "vitest";
import { initialProgress, progressKey, type ChallengeProgress, type ProgressDefinition } from "./progress-read";
import { getLessonChallengeStatus, readLessonChallengeStatus, subscribeLessonChallengeProgress } from "./lesson-progress-summary";

const definition: ProgressDefinition = { challengeId: "react-use-state-counter", gradingRevision: "counter-behavior-v1", starterRevision: "counter-starter-v1", starterCode: "", totalTests: 7, hintCount: 3 };
const now = "2026-11-14T00:00:00.000Z";
const saved = (overrides: Partial<ChallengeProgress> = {}): ChallengeProgress => ({ ...initialProgress(definition), started: true, savedAt: now, writeRevision: 1, ...overrides });
const status = (overrides: Partial<ChallengeProgress> = {}) => getLessonChallengeStatus(JSON.stringify(saved(overrides)), definition);
const completed = { completion: { revision: definition.gradingRevision, at: now }, bestPassedCount: 7 };

describe("lesson progress summaries reuse persisted verification semantics", () => {
  it("distinguishes a missing/cleared record from an existing draft", () => {
    expect(getLessonChallengeStatus(null, definition)).toBe("not-started");
    expect(getLessonChallengeStatus(JSON.stringify({ version: 1, challengeId: definition.challengeId, cleared: true, writeRevision: 2 }), definition)).toBe("not-started");
    expect(status({ started: false })).toBe("not-started");
    expect(status({ draftCode: "a draft" })).toBe("in-progress");
    expect(status({ verification: { passedCount: 3, at: now }, bestPassedCount: 3 })).toBe("in-progress");
  });
  it("does not treat a completed revision as verification of a later edited or failing draft", () => {
    expect(status(completed)).toBe("previously-completed");
    expect(status({ ...completed, draftCode: "edited", verification: null })).toBe("previously-completed");
    expect(status({ ...completed, verification: { passedCount: 2, at: now } })).toBe("previously-completed");
    expect(status({ ...completed, verification: { passedCount: 7, at: now } })).toBe("currently-verified");
  });
  it("keeps earlier completion while invalidating outdated grading evidence", () => {
    const old = saved({ gradingRevision: "old-behavior", totalTests: 6, bestPassedCount: 6, completion: { revision: "old-behavior", at: now }, verification: { passedCount: 6, at: now } });
    const raw = JSON.stringify(old);
    expect(getLessonChallengeStatus(raw, definition)).toBe("previously-completed");
    expect(JSON.stringify(old)).toBe(raw);
    expect(status({ gradingRevision: "old-behavior", verification: { passedCount: 3, at: now }, bestPassedCount: 3 })).toBe("in-progress");
  });
  it.each(["{broken", "null", "[]", JSON.stringify({ version: 2 }), JSON.stringify(saved({ challengeId: "other-challenge" })), JSON.stringify(saved({ verification: { passedCount: 7, at: now } }))])("labels invalid/future evidence unavailable: %s", raw => {
    expect(getLessonChallengeStatus(raw, definition)).toBe("unavailable");
  });
  it("reads the current stored value each time without acquiring locks or writing", () => {
    const storage = { getItem: vi.fn((): string | null => null), setItem: vi.fn(), removeItem: vi.fn() };
    vi.stubGlobal("window", { localStorage: storage });
    expect(readLessonChallengeStatus(definition)).toBe("not-started");
    storage.getItem.mockReturnValue(JSON.stringify(saved()));
    expect(readLessonChallengeStatus(definition)).toBe("in-progress");
    storage.getItem.mockReturnValue(JSON.stringify(saved({ ...completed, verification: { passedCount: 7, at: now } })));
    expect(readLessonChallengeStatus(definition)).toBe("currently-verified");
    expect(storage.getItem).toHaveBeenCalledWith(progressKey(definition.challengeId));
    expect(storage.setItem).not.toHaveBeenCalled(); expect(storage.removeItem).not.toHaveBeenCalled();
  });
  it("handles denied storage access and throwing reads without inventing progress", () => {
    vi.stubGlobal("window", Object.defineProperty({}, "localStorage", { get() { throw new Error("Disabled"); } }));
    expect(readLessonChallengeStatus(definition)).toBe("unavailable");
    vi.stubGlobal("window", { localStorage: { getItem() { throw new Error("Read failed"); } } });
    expect(readLessonChallengeStatus(definition)).toBe("unavailable");
  });
});

describe("read-only progress observation", () => {
  it("refreshes relevant cross-tab changes, return/focus and visible pages, then removes all listeners", () => {
    const storage = {}, browser = Object.assign(new EventTarget(), { localStorage: storage });
    const page = Object.assign(new EventTarget(), { visibilityState: "hidden" });
    vi.stubGlobal("window", browser); vi.stubGlobal("document", page);
    const changed = vi.fn(), stop = subscribeLessonChallengeProgress(definition.challengeId, changed);
    const storageEvent = (key: string | null, storageArea = storage) => Object.assign(new Event("storage"), { key, storageArea });
    browser.dispatchEvent(storageEvent("unrelated"));
    browser.dispatchEvent(storageEvent(progressKey(definition.challengeId), {}));
    expect(changed).not.toHaveBeenCalled();
    browser.dispatchEvent(storageEvent(progressKey(definition.challengeId)));
    browser.dispatchEvent(storageEvent(null));
    browser.dispatchEvent(new Event("pageshow"));
    browser.dispatchEvent(new Event("focus"));
    page.dispatchEvent(new Event("visibilitychange"));
    expect(changed).toHaveBeenCalledTimes(4);
    page.visibilityState = "visible"; page.dispatchEvent(new Event("visibilitychange"));
    expect(changed).toHaveBeenCalledTimes(5);
    stop();
    browser.dispatchEvent(storageEvent(null)); browser.dispatchEvent(new Event("pageshow")); browser.dispatchEvent(new Event("focus")); page.dispatchEvent(new Event("visibilitychange"));
    expect(changed).toHaveBeenCalledTimes(5);
  });
});
