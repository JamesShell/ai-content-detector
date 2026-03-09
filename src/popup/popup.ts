import type {
  ExtensionMessage,
  HighlightPayload,
  ImageResult,
  TextScanResult,
  TextResult,
  DetectionLabel,
} from "../types";
import { formatScore } from "../utils/score";

// ---- DOM refs ----
const domainLabel = document.getElementById("domainLabel") as HTMLDivElement;
const textScanRow = document.getElementById("textScanRow") as HTMLDivElement;
const imageScanRow = document.getElementById("imageScanRow") as HTMLDivElement;
const statusArea = document.getElementById("statusArea") as HTMLDivElement;

const textResults = document.getElementById("textResults") as HTMLDivElement;
const textList = document.getElementById("textList") as HTMLDivElement;
const textResultsClose = document.getElementById("textResultsClose") as HTMLButtonElement;

const imageResult = document.getElementById("imageResult") as HTMLDivElement;
const imageResultCard = document.getElementById("imageResultCard") as HTMLDivElement;
const imageResultClose = document.getElementById("imageResultClose") as HTMLButtonElement;

const settingsBtn = document.getElementById("settingsBtn") as HTMLButtonElement;
const helpBtn = document.getElementById("helpBtn") as HTMLButtonElement;
const tooltip = document.getElementById("tooltip") as HTMLDivElement;

const STORAGE_KEY = "last_image_result";

// ---- Show current domain ----
chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  const tab = tabs[0];
  if (tab?.url) {
    try {
      domainLabel.textContent = new URL(tab.url).hostname || "—";
    } catch {
      domainLabel.textContent = "—";
    }
  }
});

// ---- Events ----
textScanRow.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).closest(".learn-more-btn")) return;
  scanText();
});

imageScanRow.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).closest(".learn-more-btn")) return;
  startPicker();
});

textResultsClose.addEventListener("click", () => {
  textResults.classList.add("hidden");
  sendToContent({ type: "CLEAR_HIGHLIGHTS" });
});

imageResultClose.addEventListener("click", () => {
  imageResult.classList.add("hidden");
  chrome.storage.local.remove(STORAGE_KEY);
});

settingsBtn.addEventListener("click", () => chrome.runtime.openOptionsPage());

helpBtn.addEventListener("click", () => {
  showStatus("Click Scan Text or Scan Image to check content on this page.", "info");
});

// ---- Tooltips ----
document.querySelectorAll<HTMLButtonElement>(".learn-more-btn").forEach((btn) => {
  btn.addEventListener("mouseenter", () => {
    const text = btn.dataset.tooltip || "";
    tooltip.textContent = text;
    const rect = btn.getBoundingClientRect();
    tooltip.style.top = `${rect.bottom + 6}px`;
    tooltip.style.right = `12px`;
    tooltip.style.left = "auto";
    tooltip.classList.remove("hidden");
  });
  btn.addEventListener("mouseleave", () => {
    tooltip.classList.add("hidden");
  });
});

// ---- Restore last image result ----
chrome.storage.local.get(STORAGE_KEY, (data) => {
  const result = data[STORAGE_KEY] as ImageResult | undefined;
  if (result) renderImageResult(result);
});

// ---- Image picker ----
async function startPicker(): Promise<void> {
  hideStatus();
  imageResult.classList.add("hidden");
  chrome.storage.local.remove(STORAGE_KEY);
  await sendToContent({ type: "ENABLE_PICKER" });
  showStatus("Hover over an image on the page and click it.", "info");
}

// ---- Text scan ----
async function scanText(): Promise<void> {
  textList.innerHTML = "";
  textResults.classList.add("hidden");
  showStatus("Scanning page text\u2026", "info");
  sendToContent({ type: "CLEAR_HIGHLIGHTS" });

  try {
    const result: TextScanResult = await chrome.runtime.sendMessage({
      type: "SCAN_TEXT",
    } satisfies ExtensionMessage);

    hideStatus();

    if (result.error && !result.texts.length) {
      showStatus(result.error, result.error.includes("No ") ? "info" : "error");
      return;
    }

    result.texts.forEach((txt) => textList.appendChild(createTextCard(txt)));
    textResults.classList.remove("hidden");
  } catch (err: unknown) {
    showStatus(err instanceof Error ? err.message : String(err), "error");
  }
}

// ---- Rendering ----
function labelClass(label: DetectionLabel): string {
  if (label === "Likely AI-generated") return "ai";
  if (label === "Unclear") return "unclear";
  return "human";
}

function renderImageResult(img: ImageResult): void {
  imageResultCard.innerHTML = "";
  imageResult.classList.remove("hidden");

  const thumb = document.createElement("img");
  thumb.className = "thumb";
  thumb.src = img.src;
  thumb.alt = "";
  thumb.onerror = () => { thumb.style.display = "none"; };

  const info = document.createElement("div");
  info.className = "info";

  const srcUrl = document.createElement("div");
  srcUrl.className = "src-url";
  srcUrl.textContent = img.src;
  srcUrl.title = img.src;

  const meta = document.createElement("div");
  meta.className = "meta";

  const labelEl = document.createElement("span");
  labelEl.className = `label ${labelClass(img.label)}`;
  labelEl.textContent = img.label;

  const scoreEl = document.createElement("span");
  scoreEl.className = "score-text";
  scoreEl.textContent = formatScore(img.score);

  meta.appendChild(labelEl);
  meta.appendChild(scoreEl);
  info.appendChild(srcUrl);
  info.appendChild(meta);

  if (img.error) {
    const err = document.createElement("div");
    err.className = "error-text";
    err.textContent = img.error;
    info.appendChild(err);
  }

  imageResultCard.appendChild(thumb);
  imageResultCard.appendChild(info);
}

function createTextCard(txt: TextResult): HTMLElement {
  const card = document.createElement("div");
  card.className = "text-card";
  card.addEventListener("click", () =>
    sendToContent({
      type: "HIGHLIGHT_ELEMENT",
      payload: { index: txt.index, kind: "text" } satisfies HighlightPayload,
    })
  );

  const preview = document.createElement("div");
  preview.className = "preview";
  preview.textContent = txt.preview;
  preview.title = txt.preview;

  const meta = document.createElement("div");
  meta.className = "meta";

  const labelEl = document.createElement("span");
  labelEl.className = `label ${labelClass(txt.label)}`;
  labelEl.textContent = txt.label;

  const scoreEl = document.createElement("span");
  scoreEl.className = "score-text";
  scoreEl.textContent = formatScore(txt.score);

  meta.appendChild(labelEl);
  meta.appendChild(scoreEl);
  card.appendChild(preview);
  card.appendChild(meta);

  if (txt.error) {
    const err = document.createElement("div");
    err.className = "error-text";
    err.textContent = txt.error;
    card.appendChild(err);
  }

  return card;
}

// ---- Status helpers ----
function showStatus(text: string, kind: "info" | "error"): void {
  statusArea.textContent = text;
  statusArea.className = `status-area ${kind}`;
}

function hideStatus(): void {
  statusArea.className = "status-area hidden";
}

// ---- Messaging ----
async function sendToContent(msg: ExtensionMessage): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    chrome.tabs.sendMessage(tab.id, msg).catch(() => {});
  }
}
