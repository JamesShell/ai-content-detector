import type { ExtensionMessage, HighlightPayload, ImagePickedPayload, ImageResult } from "./types";
import { collectTexts, highlightElement, clearHighlights, injectStyles } from "./utils/dom";

injectStyles();

let pickerActive = false;
let hoveredEl: HTMLElement | null = null;
let overlayEl: HTMLDivElement | null = null;
let labelEl: HTMLDivElement | null = null;
let pickedImg: HTMLElement | null = null;
let pickedSrc: string = "";
let resultBadgeEl: HTMLDivElement | null = null;

// ---- Media finder ----

interface FoundMedia {
  el: HTMLElement;
  src: string;
  isVideo: boolean;
}

/**
 * Find the best image or video element at the given screen coordinates.
 * Uses elementsFromPoint so it works even when the media is behind
 * overlay divs (common on X/Twitter, Instagram, etc.).
 */
function findMediaAtPoint(x: number, y: number): FoundMedia | null {
  const stack = document.elementsFromPoint(x, y);
  for (const el of stack) {
    // Skip our own UI elements.
    if (
      el.classList.contains("aidet-picker-overlay") ||
      el.classList.contains("aidet-picker-label") ||
      el.classList.contains("aidet-result-badge")
    ) continue;

    // Direct <img>
    if (el.tagName === "IMG") {
      const img = el as HTMLImageElement;
      const src = img.currentSrc || img.src;
      if (src && isLargeEnough(img)) return { el: img, src, isVideo: false };
    }

    // <video> element — capture current frame
    if (el.tagName === "VIDEO") {
      const video = el as HTMLVideoElement;
      if (isLargeEnough(video)) {
        const src = video.currentSrc || video.src || video.poster || "video-frame";
        return { el: video, src, isVideo: true };
      }
    }

    // <picture> → find <img> inside
    if (el.tagName === "PICTURE") {
      const img = el.querySelector("img");
      if (img) {
        const src = img.currentSrc || img.src;
        if (src) return { el: img, src, isVideo: false };
      }
    }

    // Element with background-image
    const bg = getComputedStyle(el).backgroundImage;
    if (bg && bg !== "none") {
      const match = bg.match(/url\(["']?(.*?)["']?\)/);
      if (match?.[1] && !match[1].startsWith("data:image/svg")) {
        return { el: el as HTMLElement, src: match[1], isVideo: false };
      }
    }

    // Check for <video> nested inside this element.
    const innerVideo = el.querySelector(":scope > video, :scope > div > video, :scope > a > video, :scope > span > video");
    if (innerVideo) {
      const video = innerVideo as HTMLVideoElement;
      if (isLargeEnough(video)) {
        const src = video.currentSrc || video.src || video.poster || "video-frame";
        return { el: video, src, isVideo: true };
      }
    }

    // Check for <img> nested inside this element (e.g. wrapper divs on X/Instagram).
    // Only check shallow children to avoid grabbing unrelated images.
    const innerImg = el.querySelector(":scope > img, :scope > picture > img, :scope > div > img, :scope > a > img, :scope > span > img");
    if (innerImg) {
      const img = innerImg as HTMLImageElement;
      const src = img.currentSrc || img.src;
      if (src && isLargeEnough(img)) return { el: img, src, isVideo: false };
    }
  }
  return null;
}

function isLargeEnough(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  return rect.width >= 40 && rect.height >= 40;
}

// ---- Picker event handlers ----

function onMouseMove(e: MouseEvent): void {
  if (!pickerActive) return;
  const found = findMediaAtPoint(e.clientX, e.clientY);
  if (found) {
    if (hoveredEl && hoveredEl !== found.el) {
      hoveredEl.classList.remove("aidet-picker-hover");
    }
    hoveredEl = found.el;
    found.el.classList.add("aidet-picker-hover");
    showLabel(found.el, found.isVideo);
    if (overlayEl) overlayEl.style.cursor = "crosshair";
  } else {
    if (hoveredEl) {
      hoveredEl.classList.remove("aidet-picker-hover");
      hoveredEl = null;
    }
    hideLabel();
    if (overlayEl) overlayEl.style.cursor = "not-allowed";
  }
}

function onClick(e: MouseEvent): void {
  if (!pickerActive) return;

  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();

  const found = findMediaAtPoint(e.clientX, e.clientY);
  if (!found) return;

  pickedImg = found.el;
  pickedSrc = found.src;
  disablePicker();

  showResultBadge(found.el, "Checking\u2026", "#8b949e");

  if (found.isVideo) {
    captureVideoFrame(found.el as HTMLVideoElement)
      .then((base64) => {
        chrome.runtime.sendMessage({
          type: "IMAGE_PICKED",
          payload: { src: "video-frame", index: 0, dataBase64: base64 } satisfies ImagePickedPayload,
        } satisfies ExtensionMessage);
      })
      .catch(() => {
        showResultBadge(found.el, "Error: could not capture video frame", "#f85149");
      });
  } else {
    sendImagePicked(found.src);
  }
}

/** Send the picked image to the background for detection. */
function sendImagePicked(src: string): void {
  // For blob: / data: URLs, read the data and encode as base64.
  if (src.startsWith("blob:") || src.startsWith("data:")) {
    convertToBase64(src)
      .then((base64) => {
        chrome.runtime.sendMessage({
          type: "IMAGE_PICKED",
          payload: { src, index: 0, dataBase64: base64 } satisfies ImagePickedPayload,
        } satisfies ExtensionMessage);
      })
      .catch(() => {
        // Fall back to sending URL only.
        chrome.runtime.sendMessage({
          type: "IMAGE_PICKED",
          payload: { src, index: 0 } satisfies ImagePickedPayload,
        } satisfies ExtensionMessage);
      });
    return;
  }

  chrome.runtime.sendMessage({
    type: "IMAGE_PICKED",
    payload: { src, index: 0 } satisfies ImagePickedPayload,
  } satisfies ExtensionMessage);
}

async function convertToBase64(url: string): Promise<string> {
  const resp = await fetch(url);
  const blob = await resp.blob();
  return blobToBase64(blob);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result as string;
      const base64 = dataUrl.split(",")[1];
      if (base64) resolve(base64);
      else reject(new Error("Failed to encode"));
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/** Capture the current frame of a <video> element as base64 JPEG. */
function captureVideoFrame(video: HTMLVideoElement): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth || video.clientWidth;
  canvas.height = video.videoHeight || video.clientHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("Canvas not supported"));
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error("Failed to capture frame"));
        blobToBase64(blob).then(resolve, reject);
      },
      "image/jpeg",
      0.9
    );
  });
}

function blockEvent(e: Event): void {
  if (!pickerActive) return;
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
}

// ---- UI helpers ----

function showLabel(el: HTMLElement, isVideo = false): void {
  if (!labelEl) {
    labelEl = document.createElement("div");
    labelEl.className = "aidet-picker-label";
    document.body.appendChild(labelEl);
  }
  labelEl.textContent = isVideo ? "Click to capture & check this video frame" : "Click to check this image";
  const rect = el.getBoundingClientRect();
  labelEl.style.top = `${Math.max(4, rect.top - 28)}px`;
  labelEl.style.left = `${rect.left}px`;
  labelEl.style.display = "block";
}

function hideLabel(): void {
  if (labelEl) labelEl.style.display = "none";
}

function showResultBadge(el: HTMLElement, text: string, color: string): void {
  removeResultBadge();
  resultBadgeEl = document.createElement("div");
  resultBadgeEl.className = "aidet-result-badge";
  resultBadgeEl.textContent = text;
  resultBadgeEl.style.borderColor = color;
  resultBadgeEl.style.color = color;

  const rect = el.getBoundingClientRect();
  resultBadgeEl.style.top = `${window.scrollY + rect.top + 8}px`;
  resultBadgeEl.style.left = `${window.scrollX + rect.left + 8}px`;
  document.body.appendChild(resultBadgeEl);
}

function removeResultBadge(): void {
  if (resultBadgeEl) {
    resultBadgeEl.remove();
    resultBadgeEl = null;
  }
}

// ---- Picker state ----

function enablePicker(): void {
  pickerActive = true;
  removeResultBadge();
  document.body.classList.add("aidet-picker-active");

  if (!overlayEl) {
    overlayEl = document.createElement("div");
    overlayEl.className = "aidet-picker-overlay";
    document.body.appendChild(overlayEl);
  }
  overlayEl.style.display = "block";
}

function disablePicker(): void {
  pickerActive = false;
  document.body.classList.remove("aidet-picker-active");
  if (hoveredEl) {
    hoveredEl.classList.remove("aidet-picker-hover");
    hoveredEl = null;
  }
  if (overlayEl) overlayEl.style.display = "none";
  hideLabel();
}

// Attach event listeners once (gated by pickerActive flag).
document.addEventListener("mousemove", onMouseMove, true);
document.addEventListener("click", onClick, true);
document.addEventListener("mousedown", blockEvent, true);
document.addEventListener("mouseup", blockEvent, true);
document.addEventListener("keydown", blockEvent, true);
document.addEventListener("keyup", blockEvent, true);
document.addEventListener("keypress", blockEvent, true);
document.addEventListener("submit", blockEvent, true);

// ---- Message listener ----
chrome.runtime.onMessage.addListener(
  (msg: ExtensionMessage, _sender, sendResponse) => {
    switch (msg.type) {
      case "ENABLE_PICKER":
        clearHighlights();
        enablePicker();
        sendResponse({ ok: true });
        break;

      case "DISABLE_PICKER":
        disablePicker();
        sendResponse({ ok: true });
        break;

      case "IMAGE_RESULT": {
        // Background sends detection result after IMAGE_PICKED.
        const result = msg.payload as ImageResult;
        if (pickedImg) {
          const color =
            result.label === "Likely AI-generated" ? "#f85149" :
            result.label === "Likely human-made" ? "#3fb950" : "#d29922";
          const score = `${Math.round(result.score * 100)}%`;
          const text = result.error
            ? `Error: ${result.error}`
            : `${result.label} (${score})`;
          showResultBadge(pickedImg, text, color);
        }
        sendResponse({ ok: true });
        break;
      }

      case "COLLECT_TEXT": {
        const texts = collectTexts();
        sendResponse({ texts });
        break;
      }

      case "HIGHLIGHT_ELEMENT": {
        const payload = msg.payload as HighlightPayload;
        highlightElement(payload.index, payload.kind);
        sendResponse({ ok: true });
        break;
      }

      case "CLEAR_HIGHLIGHTS":
        clearHighlights();
        removeResultBadge();
        sendResponse({ ok: true });
        break;
    }
    return true;
  }
);
