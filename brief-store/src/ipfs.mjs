// Content-addressed IPFS helpers.
//
// The job realm stores a 64-character lowercase hex SHA-256. A brief is pinned
// as a single raw IPFS block, so the raw CIDv1 is derivable from that hash with
// no extra on-chain field. Kubo is asked for raw leaves and a sha2-256 CID; the
// returned CID must equal the derived one or the pin is rejected.

const BASE32_ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";
const CIDV1_RAW_SHA256_PREFIX = [0x01, 0x55, 0x12, 0x20];
const DEFAULT_GATEWAY = "https://ipfs.io";
const DEFAULT_TIMEOUT_MS = 6_000;
const DEFAULT_MAX_BRIEF_BYTES = 64 * 1024;

// maxBriefBytes is the shared size cap for stored and fetched briefs. Keep it
// below Kubo's 256 KiB chunk size so a brief stays a single raw block.
export function maxBriefBytes(env = {}) {
  const configured = Number(env?.MAX_BRIEF_BYTES);
  return Number.isFinite(configured) && configured > 0
    ? configured
    : DEFAULT_MAX_BRIEF_BYTES;
}

export class BriefFetchError extends Error {
  constructor(message, { notFound = false } = {}) {
    super(message);
    this.name = "BriefFetchError";
    this.notFound = notFound;
  }
}

export function isLowerHex64(value) {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

export function hexToBytes(hex) {
  if (!/^[0-9a-f]+$/.test(hex) || hex.length % 2 !== 0) {
    throw new Error("invalid hex");
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

export function bytesToHex(bytes) {
  let out = "";
  for (const byte of bytes) {
    out += byte.toString(16).padStart(2, "0");
  }
  return out;
}

export function base32Encode(bytes) {
  let value = 0;
  let bits = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= bits === 0 ? 0 : (1 << bits) - 1;
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

// cidFromSha256Hex returns the CIDv1 raw block address for a SHA-256 digest.
// Example: sha256("hello") -> bafkreibm6jg3ux5qumhcn2b3flc3tyu6dmlb4xa7u5bf44yegnrjhc4yeq
export function cidFromSha256Hex(hash) {
  if (!isLowerHex64(hash)) {
    throw new Error("CID derivation needs a 64-character lowercase hex hash");
  }
  const digest = hexToBytes(hash);
  const cidBytes = new Uint8Array(CIDV1_RAW_SHA256_PREFIX.length + digest.length);
  cidBytes.set(CIDV1_RAW_SHA256_PREFIX, 0);
  cidBytes.set(digest, CIDV1_RAW_SHA256_PREFIX.length);
  return `b${base32Encode(cidBytes)}`;
}

export async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return bytesToHex(new Uint8Array(digest));
}

export function normalizeBaseUrl(value, fallback = "") {
  const trimmed = String(value ?? "").trim();
  const chosen = trimmed || String(fallback ?? "").trim();
  return chosen.replace(/\/+$/, "");
}

export function gatewayUrlFor(cid, env = {}) {
  const gateway = normalizeBaseUrl(env.IPFS_GATEWAY_URL, DEFAULT_GATEWAY);
  return `${gateway}/ipfs/${cid}`;
}

function timeoutMs(env) {
  const configured = Number(env?.IPFS_TIMEOUT_MS);
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_TIMEOUT_MS;
}

async function fetchWithTimeout(url, init = {}, ms = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// readResponseCapped streams a response body into memory but aborts as soon as
// it exceeds maxBytes. A gateway can return an arbitrarily large block for a
// requested CID, and it must not be buffered before the hash is checked.
export async function readResponseCapped(response, maxBytes) {
  const declared = Number(response.headers.get("content-length") || "0");
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(`response is larger than the ${maxBytes}-byte brief limit`);
  }
  if (!response.body) {
    return new Uint8Array(0);
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value) {
        continue;
      }
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // The stream may already be closed.
        }
        throw new Error(`response is larger than the ${maxBytes}-byte brief limit`);
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Nothing to release after cancel.
    }
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function authHeaders(env) {
  if (env?.IPFS_API_TOKEN) {
    return { Authorization: `Bearer ${env.IPFS_API_TOKEN}` };
  }
  if (env?.IPFS_API_AUTH) {
    return { Authorization: `Basic ${env.IPFS_API_AUTH}` };
  }
  return {};
}

// kuboAdd pins the bytes as a single raw block. The caller must compare the
// returned CID with cidFromSha256Hex(hash); a mismatch means the IPFS node is
// not configured for raw leaves or the brief crossed the 256 KiB chunk size.
export async function kuboAdd(bytes, env = {}) {
  const apiUrl = normalizeBaseUrl(env.IPFS_API_URL);
  if (!apiUrl) {
    throw new Error("IPFS_API_URL is not configured");
  }
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: "application/octet-stream" }), "brief.txt");
  const query = "pin=true&cid-version=1&raw-leaves=true&hash=sha2-256&progress=false";
  const response = await fetchWithTimeout(
    `${apiUrl}/api/v0/add?${query}`,
    { method: "POST", headers: authHeaders(env), body: form },
    timeoutMs(env),
  );
  if (!response.ok) {
    throw new Error(`IPFS add failed with status ${response.status}`);
  }
  const text = await response.text();
  const line = text
    .split("\n")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .pop();
  if (!line) {
    throw new Error("IPFS add returned no CID");
  }
  const result = JSON.parse(line);
  if (!result.Hash) {
    throw new Error("IPFS add returned no CID");
  }
  return { cid: result.Hash, size: Number(result.Size) || bytes.byteLength };
}

// pinProvider picks the configured pinning backend. Kubo is used when a node
// RPC is configured; otherwise the standard IPFS Pinning Service API (PSA) is
// used, which is what hosted free tiers expose.
export function pinProvider(env = {}) {
  if (normalizeBaseUrl(env.IPFS_API_URL)) {
    return "kubo";
  }
  if (normalizeBaseUrl(env.IPFS_PSA_URL)) {
    return "psa";
  }
  return "none";
}

function encodeVarint(value) {
  const out = [];
  let remaining = value;
  while (remaining >= 0x80) {
    out.push((remaining & 0x7f) | 0x80);
    remaining = Math.floor(remaining / 128);
  }
  out.push(remaining);
  return Uint8Array.from(out);
}

function concatBytes(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function ascii(text) {
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

// carForRawBlock builds a minimal CARv1 file whose only block is the raw block
// for `data`. The root CID is the CIDv1 raw SHA-256 address of the same bytes, so
// a pinning service stores exactly the block the on-chain hash commits to.
export function carForRawBlock(hash, data) {
  if (!isLowerHex64(hash)) {
    throw new Error("CAR export needs a 64-character lowercase hex hash");
  }
  const cid = concatBytes([Uint8Array.from(CIDV1_RAW_SHA256_PREFIX), hexToBytes(hash)]);
  // dag-cbor {"roots": [CID], "version": 1}
  const header = concatBytes([
    Uint8Array.from([0xa2]), // map with 2 entries
    Uint8Array.from([0x65]), // text with 5 bytes
    ascii("roots"),
    Uint8Array.from([0x81]), // array with 1 entry
    Uint8Array.from([0xd8, 0x2a]), // tag 42 (CID)
    Uint8Array.from([0x58, 0x25]), // bytes with 37 bytes
    Uint8Array.from([0x00]), // multibase identity prefix
    cid,
    Uint8Array.from([0x67]), // text with 7 bytes
    ascii("version"),
    Uint8Array.from([0x01]), // 1
  ]);
  return concatBytes([
    encodeVarint(header.length),
    header,
    encodeVarint(cid.length + data.length),
    cid,
    data,
  ]);
}

// psaPin pins a CAR through the standard Pinning Service API:
// POST <base>/pins?cid=<cid>&name=<name> with a multipart CAR body.
export async function psaPin(bytes, hash, env = {}) {
  const base = normalizeBaseUrl(env.IPFS_PSA_URL);
  if (!base) {
    throw new Error("IPFS_PSA_URL is not configured");
  }
  const cid = cidFromSha256Hex(hash);
  const car = carForRawBlock(hash, bytes);
  const form = new FormData();
  form.append(
    "file",
    new Blob([car], { type: "application/vnd.ipld.car" }),
    `${cid}.car`,
  );
  const token = env?.IPFS_PSA_TOKEN || env?.IPFS_API_TOKEN;
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const name = encodeURIComponent(`bench-brief-${hash.slice(0, 16)}`);
  const response = await fetchWithTimeout(
    `${base}/pins?cid=${encodeURIComponent(cid)}&name=${name}`,
    { method: "POST", headers, body: form },
    timeoutMs(env),
  );
  if (!response.ok) {
    throw new Error(`Pinning service failed with status ${response.status}`);
  }
  const text = await response.text();
  if (!text) {
    return { cid, size: bytes.byteLength };
  }
  const payload = JSON.parse(text);
  if (payload?.pin?.cid && payload.pin.cid !== cid) {
    throw new Error(`Pinning service returned CID ${payload.pin.cid}, expected ${cid}`);
  }
  return { cid, size: bytes.byteLength };
}

// pinBrief pins the bytes with whichever provider is configured and returns the
// CID it stored. Callers must still compare the CID with the on-chain hash.
export async function pinBrief(bytes, hash, env = {}) {
  const provider = pinProvider(env);
  if (provider === "kubo") {
    const added = await kuboAdd(bytes, env);
    return { ...added, provider };
  }
  if (provider === "psa") {
    const added = await psaPin(bytes, hash, env);
    return { ...added, provider };
  }
  throw new Error("No IPFS pinning provider is configured");
}

// fetchBriefBytes asks the local Kubo node first, then the public gateway. The
// caller re-hashes the bytes before serving them.
export async function fetchBriefBytes(cid, env = {}) {
  const errors = [];
  const cap = maxBriefBytes(env);
  const apiUrl = normalizeBaseUrl(env.IPFS_API_URL);
  if (apiUrl) {
    try {
      const response = await fetchWithTimeout(
        `${apiUrl}/api/v0/cat?arg=${encodeURIComponent(cid)}`,
        { method: "POST", headers: authHeaders(env) },
        timeoutMs(env),
      );
      if (response.ok) {
        return await readResponseCapped(response, cap);
      }
      errors.push(`node ${response.status}`);
    } catch (error) {
      errors.push(`node ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const gateway = normalizeBaseUrl(env.IPFS_GATEWAY_URL, DEFAULT_GATEWAY);
  let notFound = false;
  try {
    const response = await fetchWithTimeout(
      `${gateway}/ipfs/${encodeURIComponent(cid)}`,
      { headers: { Accept: "text/plain" } },
      timeoutMs(env),
    );
    if (response.ok) {
      return await readResponseCapped(response, cap);
    }
    if (response.status === 404) {
      notFound = true;
    }
    errors.push(`gateway ${response.status}`);
  } catch (error) {
    errors.push(`gateway ${error instanceof Error ? error.message : String(error)}`);
  }

  throw new BriefFetchError(errors.join("; ") || "no IPFS endpoint configured", { notFound });
}
