import type {
  ExtensionMessage,
  ImagePickedPayload,
  ImageResult,
  ScannedImage,
  ScannedText,
  TextScanResult,
} from "./types";
import { detectImage } from "./services/imageDetector";
import { HeuristicTextDetector } from "./services/heuristicTextDetector";

const textDetector = new HeuristicTextDetector();

const STORAGE_KEY = "last_image_result";

chrome.runtime.onMessage.addListener(
  (msg: ExtensionMessage, sender: chrome.runtime.MessageSender, sendResponse: (response?: unknown) => void) => {
    switch (msg.type) {
      // Content script tells us the user clicked an image.
      case "IMAGE_PICKED": {
        const payload = msg.payload as ImagePickedPayload;
        const tabId = sender.tab?.id;
        if (!tabId) break;

        // Run detection, store result, send back to content script.
        const image: ScannedImage = {
          src: payload.src,
          index: 0,
          width: 0,
          height: 0,
        };

        // If content script sent base64 data (blob:/data: URLs), convert to Blob.
        let imageBlob: Blob | undefined;
        if (payload.dataBase64) {
          const binary = atob(payload.dataBase64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          imageBlob = new Blob([bytes], { type: "image/jpeg" });
        }

        detectImage(image, imageBlob).then((result) => {
          chrome.storage.local.set({ [STORAGE_KEY]: result });
          chrome.tabs.sendMessage(tabId, {
            type: "IMAGE_RESULT",
            payload: result,
          } satisfies ExtensionMessage).catch(() => {});
        });
        break;
      }

      // Popup asks us to scan text on the active tab.
      case "SCAN_TEXT": {
        handleTextScan()
          .then(sendResponse)
          .catch((err) =>
            sendResponse({
              texts: [],
              error: err instanceof Error ? err.message : String(err),
            } satisfies TextScanResult)
          );
        return true;
      }
    }
  }
);

async function handleTextScan(): Promise<TextScanResult> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    return { texts: [], error: "No active tab found." };
  }

  let collected: { texts: ScannedText[] };
  try {
    collected = await chrome.tabs.sendMessage(tab.id, {
      type: "COLLECT_TEXT",
    } satisfies ExtensionMessage);
  } catch {
    return {
      texts: [],
      error: "Could not reach the page. Try reloading it.",
    };
  }

  if (!collected.texts.length) {
    return { texts: [], error: "No text blocks found on this page." };
  }

  const textResults = await textDetector.detectTexts(collected.texts);
  return { texts: textResults };
}
