import type { ImageResult, ScannedImage, SightengineResponse } from "../types";
import { loadCredentials, SIGHTENGINE_ENDPOINT } from "../config";
import { scoreToLabel } from "../utils/score";

/**
 * Analyse a single image via the Sightengine genai model.
 * If imageBlob is provided, it uploads the binary directly (POST).
 * Otherwise it fetches the image from image.src first, then uploads.
 */
export async function detectImage(
  image: ScannedImage,
  imageBlob?: Blob
): Promise<ImageResult> {
  const creds = await loadCredentials();
  if (!creds) {
    return {
      src: image.src,
      index: image.index,
      score: 0,
      label: "Unclear",
      error: "API credentials not configured. Open extension settings.",
    };
  }

  // If no blob provided, fetch the image ourselves (background has host_permissions).
  if (!imageBlob) {
    if (!image.src.startsWith("http")) {
      return {
        src: image.src,
        index: image.index,
        score: 0,
        label: "Unclear",
        error: "Non-HTTP image source and no image data provided.",
      };
    }
    try {
      const resp = await fetch(image.src, { signal: AbortSignal.timeout(10_000) });
      if (!resp.ok) {
        return {
          src: image.src,
          index: image.index,
          score: 0,
          label: "Unclear",
          error: `Failed to fetch image: HTTP ${resp.status}`,
        };
      }
      imageBlob = await resp.blob();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unknown fetch error.";
      return {
        src: image.src,
        index: image.index,
        score: 0,
        label: "Unclear",
        error: `Failed to fetch image: ${message}`,
      };
    }
  }

  return analyseWithUpload(image, imageBlob, creds.apiUser, creds.apiSecret);
}

async function analyseWithUpload(
  image: ScannedImage,
  blob: Blob,
  apiUser: string,
  apiSecret: string
): Promise<ImageResult> {
  const form = new FormData();
  form.append("models", "genai");
  form.append("api_user", apiUser);
  form.append("api_secret", apiSecret);
  form.append("media", blob, "image.jpg");

  try {
    const resp = await fetch(SIGHTENGINE_ENDPOINT, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(20_000),
    });

    if (resp.status === 429) {
      return {
        src: image.src,
        index: image.index,
        score: 0,
        label: "Unclear",
        error: "Rate-limited by Sightengine. Try again shortly.",
      };
    }

    if (!resp.ok) {
      const text = await resp.text().catch(() => "");
      return {
        src: image.src,
        index: image.index,
        score: 0,
        label: "Unclear",
        error: `API HTTP ${resp.status}: ${text.slice(0, 200)}`,
      };
    }

    const data: SightengineResponse = await resp.json();

    if (data.status !== "success" || !data.type) {
      return {
        src: image.src,
        index: image.index,
        score: 0,
        label: "Unclear",
        error: data.error?.message ?? "Unexpected API response shape.",
      };
    }

    const score = data.type.ai_generated;
    return {
      src: image.src,
      index: image.index,
      score,
      label: scoreToLabel(score),
    };
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Unknown error during image check.";
    return {
      src: image.src,
      index: image.index,
      score: 0,
      label: "Unclear",
      error: message,
    };
  }
}
