import { decodeProgress, progressKey, reconcileProgress, type ProgressDefinition } from "./progress-read";

export type LessonChallengeStatus = "not-started" | "in-progress" | "previously-completed" | "currently-verified" | "unavailable";

export const lessonChallengeStatusLabels: Record<LessonChallengeStatus, string> = {
  "not-started": "Not started",
  "in-progress": "In progress",
  "previously-completed": "Previously completed",
  "currently-verified": "Currently verified",
  unavailable: "Local progress unavailable",
};

/** Summarize the existing persisted record, without writing or executing its source. */
export function getLessonChallengeStatus(raw: string | null, definition: ProgressDefinition): LessonChallengeStatus {
  const decoded = decodeProgress(raw, definition);
  if (decoded.kind === "empty") return "not-started";
  if (decoded.kind !== "valid") return "unavailable";
  if ("cleared" in decoded.data) return "not-started";
  const progress = reconcileProgress(decoded.data, definition);
  if (progress.verification?.passedCount === definition.totalTests) return "currently-verified";
  if (progress.completion) return "previously-completed";
  return progress.started ? "in-progress" : "not-started";
}

export function readLessonChallengeStatus(definition: ProgressDefinition): LessonChallengeStatus {
  try {
    return getLessonChallengeStatus(window.localStorage.getItem(progressKey(definition.challengeId)), definition);
  } catch {
    return "unavailable";
  }
}

/** Read-only listeners: never acquire an editor lease or mutate browser storage. */
export function subscribeLessonChallengeProgress(challengeId: string, changed: () => void): () => void {
  const key = progressKey(challengeId);
  const storage = (event: StorageEvent) => {
    if (event.key !== key && event.key !== null) return;
    try { if (event.storageArea && event.storageArea !== window.localStorage) return; } catch { /* Refresh the unavailable state. */ }
    changed();
  };
  const visible = () => { if (document.visibilityState === "visible") changed(); };
  window.addEventListener("storage", storage);
  window.addEventListener("pageshow", changed);
  window.addEventListener("focus", changed);
  document.addEventListener("visibilitychange", visible);
  return () => {
    window.removeEventListener("storage", storage);
    window.removeEventListener("pageshow", changed);
    window.removeEventListener("focus", changed);
    document.removeEventListener("visibilitychange", visible);
  };
}
