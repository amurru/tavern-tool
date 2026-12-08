import {
  BriefFetchError,
  cidFromSha256Hex,
  fetchBriefBytes,
  gatewayUrlFor,
  isLowerHex64,
  pinBrief,
  sha256Hex,
} from "./ipfs.mjs";

const DEFAULT_MAX_BRIEF_BYTES = 64 * 1024;

class PayloadTooLargeError extends Error {}

function corsHeaders(env) {
  const origin = String(env?.CORS_ORIGIN || "*").trim() || "*";
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Expose-Headers":
      "X-Content-Sha256, X-Ipfs-Cid, X-Ipfs-Url, X-Brief-Source",
    "Access-Control-Max-Age": "86400",
  };
}

function json(env, body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(env),
      ...headers,
    },
  });
}

function maxBriefBytes(env) {
  const configured = Number(env?.MAX_BRIEF_BYTES);
  return Number.isFinite(configured) && configured > 0
    ? configured
    : DEFAULT_MAX_BRIEF_BYTES;
}

async function readBodyCapped(request, maxBytes) {
  if (!request.body) {
    return new Uint8Array(0);
  }
  const reader = request.body.getReader();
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
        throw new PayloadTooLargeError();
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

function arrayBufferOf(bytes) {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

async function putBrief(request, hash, env) {
  const limit = maxBriefBytes(env);
  const declared = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(declared) && declared > limit) {
    return json(env, { error: "brief_too_large", maxBytes: limit }, 413);
  }

  let bytes;
  try {
    bytes = await readBodyCapped(request, limit);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return json(env, { error: "brief_too_large", maxBytes: limit }, 413);
    }
    return json(
      env,
      {
        error: "bad_request",
        message: error instanceof Error ? error.message : String(error),
      },
      400,
    );
  }

  if (bytes.byteLength === 0) {
    return json(env, { error: "brief_empty" }, 400);
  }

  const actual = await sha256Hex(bytes);
  if (actual !== hash) {
    return json(env, { error: "hash_mismatch", expected: hash, actual }, 400);
  }

  const cid = cidFromSha256Hex(hash);
  let added;
  try {
    added = await pinBrief(bytes, hash, env);
  } catch (error) {
    return json(
      env,
      {
        error: "ipfs_pin_failed",
        message: error instanceof Error ? error.message : String(error),
      },
      502,
    );
  }

  if (added.cid !== cid) {
    return json(
      env,
      { error: "ipfs_cid_mismatch", expected: cid, actual: added.cid },
      502,
    );
  }

  if (env?.BRIEFS) {
    try {
      await env.BRIEFS.put(hash, arrayBufferOf(bytes), { metadata: { cid } });
    } catch {
      // The KV cache is optional; IPFS remains the source of truth.
    }
  }

  return json(
    env,
    {
      hash,
      cid,
      gatewayUrl: gatewayUrlFor(cid, env),
      size: bytes.byteLength,
    },
    200,
  );
}

async function getBrief(hash, env) {
  const cid = cidFromSha256Hex(hash);
  let bytes = null;
  let source = "ipfs";

  if (env?.BRIEFS) {
    try {
      const cached = await env.BRIEFS.get(hash, "arrayBuffer");
      if (cached) {
        bytes = new Uint8Array(cached);
        source = "cache";
      }
    } catch {
      // A broken cache must not break reads.
    }
  }

  if (!bytes) {
    try {
      bytes = await fetchBriefBytes(cid, env);
    } catch (error) {
      const notFound = error instanceof BriefFetchError && error.notFound;
      return json(
        env,
        {
          error: notFound ? "brief_not_found" : "brief_unavailable",
          hash,
          cid,
          message: error instanceof Error ? error.message : String(error),
        },
        notFound ? 404 : 502,
      );
    }
  }

  const actual = await sha256Hex(bytes);
  if (actual !== hash) {
    return json(env, { error: "hash_mismatch", expected: hash, actual }, 502);
  }

  if (env?.BRIEFS && source === "ipfs") {
    try {
      await env.BRIEFS.put(hash, arrayBufferOf(bytes), { metadata: { cid } });
    } catch {
      // The KV cache is optional.
    }
  }

  return new Response(bytes, {
    status: 200,
    headers: {
      ...corsHeaders(env),
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Sha256": hash,
      "X-Ipfs-Cid": cid,
      "X-Ipfs-Url": gatewayUrlFor(cid, env),
      "X-Brief-Source": source,
    },
  });
}

function getMeta(hash, env) {
  const cid = cidFromSha256Hex(hash);
  return json(env, { hash, cid, gatewayUrl: gatewayUrlFor(cid, env) });
}

export async function handleRequest(request, env = {}) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(env) });
  }

  const url = new URL(request.url);
  if (url.pathname === "/health") {
    return json(env, { ok: true, service: "bench-briefs" });
  }

  const match = /^\/brief\/([^/]+)(\/meta)?\/?$/.exec(url.pathname);
  if (!match) {
    return json(env, { error: "not_found" }, 404);
  }

  const hash = match[1];
  const wantsMeta = Boolean(match[2]);
  if (!isLowerHex64(hash)) {
    return json(env, { error: "invalid_hash" }, 400);
  }

  if (request.method === "GET") {
    return wantsMeta ? getMeta(hash, env) : getBrief(hash, env);
  }
  if (request.method === "PUT" && !wantsMeta) {
    return putBrief(request, hash, env);
  }

  return json(env, { error: "method_not_allowed" }, 405, {
    Allow: "GET, PUT, OPTIONS",
  });
}

export default {
  fetch(request, env) {
    return handleRequest(request, env);
  },
};
