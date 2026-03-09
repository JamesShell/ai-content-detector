import type { ScannedText } from "../types";

const MIN_TEXT_LENGTH = 80;

const TEXT_SELECTORS = [
  "article",
  "p",
  "section",
  "[role='article']",
  ".post-body",
  ".entry-content",
  ".article-body",
  "figcaption",
  "blockquote",
].join(",");

/** Collect visible text blocks from the current page. */
export function collectTexts(): ScannedText[] {
  const seen = new Set<string>();
  const results: ScannedText[] = [];
  let index = 0;

  const candidates = document.querySelectorAll<HTMLElement>(TEXT_SELECTORS);
  candidates.forEach((el) => {
    if (el.offsetParent === null && getComputedStyle(el).position !== "fixed") return;

    const text = (el.innerText || "").trim();
    if (text.length < MIN_TEXT_LENGTH) return;

    const key = text.slice(0, 200);
    if (seen.has(key)) return;
    seen.add(key);

    el.dataset.aidetIdx = String(index);
    el.dataset.aidetKind = "text";

    results.push({ text, index });
    index++;
  });

  return results;
}

// ---- Highlighting ----

const HIGHLIGHT_CLASS = "aidet-highlight";

export function highlightElement(index: number, kind: "image" | "text"): void {
  clearHighlights();
  const el = document.querySelector<HTMLElement>(
    `[data-aidet-idx="${index}"][data-aidet-kind="${kind}"]`
  );
  if (!el) return;
  el.classList.add(HIGHLIGHT_CLASS);
  el.scrollIntoView({ behavior: "smooth", block: "center" });
}

export function clearHighlights(): void {
  document
    .querySelectorAll<HTMLElement>(`.${HIGHLIGHT_CLASS}`)
    .forEach((el) => el.classList.remove(HIGHLIGHT_CLASS));
}

/** Inject styles for highlight ring, picker overlay, and hover effect. Only runs once. */
export function injectStyles(): void {
  if (document.getElementById("aidet-styles")) return;
  const style = document.createElement("style");
  style.id = "aidet-styles";
  style.textContent = `
    .${HIGHLIGHT_CLASS} {
      outline: 2px solid #f85149 !important;
      outline-offset: 2px;
    }

    /* Full-page overlay — visual only, pointer-events pass through
       so elementsFromPoint() can find images behind it. */
    .aidet-picker-overlay {
      position: fixed;
      inset: 0;
      z-index: 2147483646;
      cursor: crosshair;
      background: rgba(0, 0, 0, 0.25);
      pointer-events: none;
    }

    /* Hover overlay on images */
    .aidet-picker-hover {
      outline: 2px solid #58a6ff !important;
      outline-offset: 2px;
      box-shadow: 0 0 0 4000px rgba(0,0,0,0.35) !important;
      filter: brightness(1.05);
    }

    /* Floating label near the hovered image */
    .aidet-picker-label {
      position: fixed;
      z-index: 2147483647;
      padding: 4px 8px;
      background: #1f6feb;
      color: #fff;
      font: 600 11px/1.3 -apple-system, system-ui, "Segoe UI", Helvetica, Arial, sans-serif;
      border-radius: 3px;
      pointer-events: none;
      white-space: nowrap;
    }

    /* Result badge shown on the image after detection */
    .aidet-result-badge {
      position: absolute;
      z-index: 2147483647;
      padding: 5px 10px;
      background: rgba(13, 17, 23, 0.92);
      border: 1px solid;
      font: 600 12px/1.3 -apple-system, system-ui, "Segoe UI", Helvetica, Arial, sans-serif;
      border-radius: 3px;
      pointer-events: none;
      white-space: nowrap;
    }
  `;
  document.head.appendChild(style);
}
