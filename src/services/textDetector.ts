import type { ScannedText, TextResult } from "../types";

/**
 * TextDetector interface.
 *
 * Implement this interface to plug in a real text-detection API.
 * The extension calls `detectTexts()` and expects an array of TextResults.
 *
 * TODO: When you have a text-detection provider, create a new module
 *       (e.g. `realTextDetector.ts`), implement this interface, and
 *       update the re-export in this file to point at the real implementation.
 */
export interface TextDetector {
  detectTexts(texts: ScannedText[]): Promise<TextResult[]>;
}
