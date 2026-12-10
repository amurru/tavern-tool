import { config } from "../config";

// Keep this in sync with MAX_BRIEF_BYTES in brief-store/wrangler.toml. A larger
// brief would cross Kubo's 256 KiB chunk size and stop being a single raw block,
// so the hash-to-CID mapping would no longer hold.
export const MAX_BRIEF_BYTES = 64 * 1024;

export class BriefNotFoundError extends Error {
  constructor(hash: string) {
    super(`No brief is published at ${hash}.`);
    this.name = "BriefNotFoundError";
  }
}

// The store could not serve the bytes: usually the text was never published,
// but a gateway outage looks the same from here. The UI keeps both readings.
export class BriefUnavailableError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = "BriefUnavailableError";
  }
}

export interface PublishedBrief {
  hash: string;
  cid: string;
  gatewayUrl: string;
  size: number;
}

export interface FetchedBrief {
  text: string;
  hash: string;
  cid: string;
  gatewayUrl: string;
}

export function briefStoreEnabled(): boolean {
  return Boolean(config.briefStoreUrl);
}

export async function sha256Hex(text: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error(
      "This browser cannot compute SHA-256. Use a secure context such as HTTPS or localhost.",
    );
  }
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

async function request(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15_000);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("The brief store did not respond in time.");
    }
    throw new Error(
      "Could not reach the brief store. Check your connection or that the service is running.",
    );
  } finally {
    window.clearTimeout(timer);
  }
}

async function readError(response: Response): Promise<string> {
  const text = await response.text();
  if (!text) {
    return `Brief store returned ${response.status}.`;
  }
  try {
    const payload = JSON.parse(text) as { error?: string; message?: string };
    return payload.message || payload.error || `Brief store returned ${response.status}.`;
  } catch {
    return text.slice(0, 300);
  }
}

export async function publishBrief(
  text: string,
  hash: string,
): Promise<PublishedBrief> {
  if (!config.briefStoreUrl) {
    throw new Error("Brief publishing is not configured for this build.");
  }
  const response = await request(`${config.briefStoreUrl}/brief/${hash}`, {
    method: "PUT",
    headers: { "Content-Type": "text/plain; charset=utf-8" },
    body: text,
  });
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  const payload = (await response.json()) as PublishedBrief;
  if (payload.hash !== hash) {
    throw new Error("The brief store returned a different fingerprint.");
  }
  return payload;
}

export async function fetchBrief(hash: string): Promise<FetchedBrief> {
  if (!config.briefStoreUrl) {
    throw new Error("Brief publishing is not configured for this build.");
  }
  const response = await request(`${config.briefStoreUrl}/brief/${hash}`, {
    headers: { Accept: "text/plain" },
  });
  if (response.status === 404) {
    throw new BriefNotFoundError(hash);
  }
  if (!response.ok) {
    const text = await response.text();
    let code = "";
    let message = "";
    try {
      const payload = JSON.parse(text) as { error?: string; message?: string };
      code = payload.error ?? "";
      message = payload.message ?? "";
    } catch {
      message = text.slice(0, 300);
    }
    if (code === "brief_unavailable") {
      throw new BriefUnavailableError(message || "The gateway could not serve it.");
    }
    throw new Error(message || code || `Brief store returned ${response.status}.`);
  }
  const text = await response.text();
  const actual = await sha256Hex(text);
  if (actual !== hash) {
    throw new Error(
      "The brief returned by the store does not match the on-chain fingerprint.",
    );
  }
  return {
    text,
    hash,
    cid: response.headers.get("X-Ipfs-Cid") || "",
    gatewayUrl: response.headers.get("X-Ipfs-Url") || "",
  };
}
