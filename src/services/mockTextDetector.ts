import type { TextDetector } from "./textDetector";
import type { ScannedText, TextResult } from "../types";
import { scoreToLabel } from "../utils/score";

/**
 * Mock implementation of TextDetector.
 *
 * Returns a deterministic fake score based on text length so the
 * full UI pipeline works end-to-end without a real API.
 *
 * TODO: Replace this with a real provider by implementing TextDetector
 *       in a new file (e.g. `realTextDetector.ts`), then update the
 *       import in `background.ts` to use the real module instead.
 */
export class MockTextDetector implements TextDetector {
  async detectTexts(texts: ScannedText[]): Promise<TextResult[]> {
    // Simulate a small network delay.
    await new Promise((r) => setTimeout(r, 300));

    return texts.map((t) => {
      // Deterministic pseudo-random score derived from text length.
      const score = parseFloat(
        (((t.text.length * 7 + 13) % 100) / 100).toFixed(2)
      );
      return {
        preview: t.text.slice(0, 120),
        index: t.index,
        score,
        label: scoreToLabel(score),
      };
    });
  }
}
