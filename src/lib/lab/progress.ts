import { isGradingResult, type GradingResult } from "./grading";
import type { ChallengeProgress, ProgressDefinition } from "./progress-read";

// Keep the established persistence API; lesson summaries import the read-only module directly.
export * from "./progress-read";

export function editProgress(data: ChallengeProgress, code: string, now: string): ChallengeProgress {
  return code === data.draftCode ? data : { ...data, draftCode: code, started: true, lastEditedAt: now, verification: null };
}
export function resetCode(data: ChallengeProgress, definition: ProgressDefinition, now: string): ChallengeProgress {
  const edited = editProgress(data, definition.starterCode, now);
  return { ...edited, starterRevision: definition.starterRevision, verification: null };
}
export function attemptGrading(data: ChallengeProgress): ChallengeProgress { return { ...data, started: true, verification: null }; }
export function recordGrading(data: ChallengeProgress, result: GradingResult, source: string, now: string): ChallengeProgress {
  if (!isGradingResult(result) || result.challengeId !== data.challengeId || source !== data.draftCode || result.results.length !== data.totalTests) return data;
  const passedCount = result.results.filter((test) => test.status === "passed").length;
  return { ...data, started: true, bestPassedCount: Math.max(data.bestPassedCount, passedCount), verification: { passedCount, at: now },
    completion: result.completed ? (data.completion?.revision === data.gradingRevision ? data.completion : { revision: data.gradingRevision, at: now }) : data.completion };
}
export function revealHint(data: ChallengeProgress, count: number): ChallengeProgress { return { ...data, started: true, revealedHintCount: Math.min(count, data.revealedHintCount + 1) }; }
export function revealSolution(data: ChallengeProgress): ChallengeProgress { return { ...data, started: true, solutionRevealed: true }; }
