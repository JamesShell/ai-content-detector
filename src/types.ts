// Shared types used across the extension.

export type DetectionLabel = "Likely AI-generated" | "Unclear" | "Likely human-made";

export interface ScannedImage {
  src: string;
  index: number;
  width: number;
  height: number;
}

export interface ScannedText {
  text: string;
  index: number;
}

export interface PageContent {
  images: ScannedImage[];
  texts: ScannedText[];
}

export interface ImageResult {
  src: string;
  index: number;
  score: number;
  label: DetectionLabel;
  error?: string;
}

export interface TextResult {
  preview: string;
  index: number;
  score: number;
  label: DetectionLabel;
  error?: string;
}

export interface TextScanResult {
  texts: TextResult[];
  error?: string;
}

export interface SightengineResponse {
  status: string;
  type?: {
    ai_generated: number;
  };
  error?: {
    type: string;
    code: number;
    message: string;
  };
}

// ---- Message types ----

export type MessageType =
  | "SCAN_TEXT"
  | "COLLECT_TEXT"
  | "DETECT_IMAGE"
  | "ENABLE_PICKER"
  | "DISABLE_PICKER"
  | "IMAGE_PICKED"
  | "IMAGE_RESULT"
  | "HIGHLIGHT_ELEMENT"
  | "CLEAR_HIGHLIGHTS";

export interface ExtensionMessage {
  type: MessageType;
  payload?: unknown;
}

export interface HighlightPayload {
  index: number;
  kind: "image" | "text";
}

export interface ImagePickedPayload {
  src: string;
  index: number;
  /** Base64-encoded image data (used when src is a blob:/data: URL). */
  dataBase64?: string;
}
