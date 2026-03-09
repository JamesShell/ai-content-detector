import type { TextDetector } from "./textDetector";
import type { ScannedText, TextResult } from "../types";
import { scoreToLabel } from "../utils/score";

/**
 * Heuristic AI-text detector that runs entirely in the browser.
 *
 * It scores text based on several statistical signals that tend to
 * differ between human-written and AI-generated prose:
 *
 *  1. Sentence-length uniformity — AI tends to produce sentences of
 *     very similar length; humans vary more.
 *  2. Vocabulary richness (type-token ratio) — AI output often reuses
 *     the same words more than humans in comparable-length text.
 *  3. Repeated opening patterns — AI frequently starts consecutive
 *     sentences with the same word or phrase.
 *  4. Filler / hedge phrases — certain phrases like "it is important
 *     to note" or "in conclusion" appear disproportionately in AI text.
 *  5. Paragraph structure regularity — AI tends to produce paragraphs
 *     of very even length.
 *
 * Each signal produces a 0-1 sub-score, then they are combined with
 * fixed weights into a final 0-1 "AI likelihood" score.
 */
export class HeuristicTextDetector implements TextDetector {
  async detectTexts(texts: ScannedText[]): Promise<TextResult[]> {
    return texts.map((t) => {
      const score = this.computeScore(t.text);
      return {
        preview: t.text.slice(0, 120),
        index: t.index,
        score,
        label: scoreToLabel(score),
      };
    });
  }

  private computeScore(text: string): number {
    const sentences = splitSentences(text);
    if (sentences.length < 3) {
      // Too little text to judge — return neutral.
      return 0.3;
    }

    const words = tokenize(text);
    if (words.length < 20) return 0.3;

    const uniformity = sentenceLengthUniformity(sentences);
    const ttr = typeTokenRatio(words);
    const repeatedOpeners = repeatedSentenceOpeners(sentences);
    const filler = fillerPhraseScore(text);
    const paraReg = paragraphRegularity(text);

    // Weighted combination.  Weights are hand-tuned to favour the
    // signals most predictive of AI text.
    const raw =
      uniformity * 0.25 +
      (1 - ttr) * 0.20 +   // lower TTR → more likely AI
      repeatedOpeners * 0.20 +
      filler * 0.20 +
      paraReg * 0.15;

    return parseFloat(Math.min(1, Math.max(0, raw)).toFixed(2));
  }
}

// ---- helpers ---------------------------------------------------------------

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9'\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

/**
 * Measures how uniform sentence lengths are.
 * Low variance → high score (more AI-like).
 */
function sentenceLengthUniformity(sentences: string[]): number {
  const lengths = sentences.map((s) => s.split(/\s+/).length);
  const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  const variance =
    lengths.reduce((sum, l) => sum + (l - mean) ** 2, 0) / lengths.length;
  const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;

  // A coefficient of variation below ~0.3 is very uniform.
  // Map cv: 0 → 1.0 (very uniform/AI), 0.6+ → 0.0 (varied/human).
  return parseFloat(Math.max(0, 1 - cv / 0.6).toFixed(3));
}

/**
 * Type-token ratio: unique words / total words.
 * Lower ratio can indicate repetitive, template-like text.
 */
function typeTokenRatio(words: string[]): number {
  if (words.length === 0) return 1;
  const unique = new Set(words);
  // Normalise for text length — longer texts naturally have lower TTR.
  // Use root-TTR: unique / sqrt(total).
  const rootTTR = unique.size / Math.sqrt(words.length);
  // Typical rootTTR for English prose: 4-8.  Map to 0-1.
  return parseFloat(Math.min(1, rootTTR / 8).toFixed(3));
}

/**
 * Fraction of consecutive sentence pairs that start with the same word.
 */
function repeatedSentenceOpeners(sentences: string[]): number {
  if (sentences.length < 2) return 0;
  let repeated = 0;
  for (let i = 1; i < sentences.length; i++) {
    const prev = firstWord(sentences[i - 1]);
    const curr = firstWord(sentences[i]);
    if (prev && curr && prev === curr) repeated++;
  }
  return parseFloat((repeated / (sentences.length - 1)).toFixed(3));
}

function firstWord(sentence: string): string {
  const m = sentence.match(/[a-zA-Z]+/);
  return m ? m[0].toLowerCase() : "";
}

/**
 * Score presence of phrases that AI models use disproportionately.
 */
const FILLER_PHRASES = [
  "it is important to note",
  "it's important to note",
  "it is worth noting",
  "it's worth noting",
  "in today's world",
  "in today's digital age",
  "in conclusion",
  "to summarize",
  "in summary",
  "overall,",
  "furthermore,",
  "moreover,",
  "additionally,",
  "in this article",
  "delve into",
  "dive into",
  "comprehensive guide",
  "whether you're a",
  "landscape of",
  "navigate the",
  "it's crucial",
  "it is crucial",
  "plays a crucial role",
  "tapestry",
  "multifaceted",
  "ever-evolving",
  "game-changer",
  "cutting-edge",
  "leveraging",
  "utilize",
  "utilizes",
  "paramount",
  "foster",
  "fosters",
  "holistic",
  "synergy",
  "realm",
  "embark",
  "elevate",
];

function fillerPhraseScore(text: string): number {
  const lower = text.toLowerCase();
  const wordCount = text.split(/\s+/).length;
  let hits = 0;
  for (const phrase of FILLER_PHRASES) {
    // Count occurrences of the phrase.
    let idx = 0;
    while (true) {
      idx = lower.indexOf(phrase, idx);
      if (idx === -1) break;
      hits++;
      idx += phrase.length;
    }
  }
  // Normalise: expect roughly 0-1 hits per 100 words for human text.
  const density = hits / (wordCount / 100);
  // Map: 0 hits/100w → 0, 3+ → 1.
  return parseFloat(Math.min(1, density / 3).toFixed(3));
}

/**
 * How regular the paragraph lengths are (similar to sentence uniformity).
 */
function paragraphRegularity(text: string): number {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (paragraphs.length < 2) return 0.5; // not enough data

  const lengths = paragraphs.map((p) => p.split(/\s+/).length);
  const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  const variance =
    lengths.reduce((sum, l) => sum + (l - mean) ** 2, 0) / lengths.length;
  const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;

  return parseFloat(Math.max(0, 1 - cv / 0.6).toFixed(3));
}
