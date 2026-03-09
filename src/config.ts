// ⚠️  INSECURE FOR PRODUCTION — secrets live client-side.
// For local development only. In production, proxy all API calls
// through a server you control so secrets never leave the backend.
//
// During development the extension reads credentials from
// chrome.storage.sync (set via the options page). The helpers
// below abstract that away so swapping to a backend relay later
// requires changing only this file.

export interface ApiCredentials {
  apiUser: string;
  apiSecret: string;
}

const STORAGE_KEY = "sightengine_credentials";

/** Persist credentials entered on the options page. */
export async function saveCredentials(creds: ApiCredentials): Promise<void> {
  await chrome.storage.sync.set({ [STORAGE_KEY]: creds });
}

/** Retrieve stored credentials. Returns null when not yet configured. */
export async function loadCredentials(): Promise<ApiCredentials | null> {
  const result = await chrome.storage.sync.get(STORAGE_KEY);
  const creds = result[STORAGE_KEY] as ApiCredentials | undefined;
  if (!creds?.apiUser || !creds?.apiSecret) return null;
  return creds;
}

// ---------------------------------------------------------------------------
// Sightengine endpoint — change this to your backend proxy URL in production.
// ---------------------------------------------------------------------------
export const SIGHTENGINE_ENDPOINT =
  "https://api.sightengine.com/1.0/check.json";
