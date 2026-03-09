import type { DetectionLabel } from "../types";

/** Map a 0-1 confidence score to a human-friendly label. */
export function scoreToLabel(score: number): DetectionLabel {
  if (score >= 0.8) return "Likely AI-generated";
  if (score >= 0.4) return "Unclear";
  return "Likely human-made";
}

/** Format a score as a percentage string, e.g. "82 %". */
export function formatScore(score: number): string {
  return `${Math.round(score * 100)}%`;
}
