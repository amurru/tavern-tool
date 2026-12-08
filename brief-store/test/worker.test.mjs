import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import worker from "../src/index.mjs";
import {
  carForRawBlock,
  cidFromSha256Hex,
  sha256Hex,
} from "../src/ipfs.mjs";

const BRIEF = "Build a landing page.\n\n- Hero\n- Pricing\n";

function encode(text) {
  return new TextEncoder().encode(text);
}

async function listen(handler) {
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) {
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks);
    let result;
    try {
      result = await handler(
        { method: request.method, url: request.url, headers: request.headers },
        body,
      );
    } catch (error) {
      result = { status: 500, body: String(error) };
    }
    response.writeHead(result.status || 200, result.headers || {});
    response.end(result.body ?? "");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function mockKubo({ cid, addCid, catBody } = {}) {
  const body = catBody ?? BRIEF;
  const expectedCid = cid ?? cidFromSha256Hex(await sha256Hex(encode(BRIEF)));
  let addBody = "";
  let addUrl = "";
  const server = await listen((request, raw) => {
    if (request.url.startsWith("/api/v0/add")) {
      addUrl = request.url;
      addBody = raw.toString("utf8");
      return {
        headers: { "Content-Type": "application/json" },
        body:
          JSON.stringify({
            Name: "brief.txt",
            Hash: addCid ?? expectedCid,
            Size: String(BRIEF.length),
          }) + "\n",
      };
    }
    if (request.url.startsWith("/api/v0/cat")) {
      return { headers: { "Content-Type": "text/plain" }, body };
    }
    return { status: 404, body: "not found" };
  });
  return {
    ...server,
    expectedCid,
    getAddBody: () => addBody,
    getAddUrl: () => addUrl,
  };
}

function readVarint(buffer, offset) {
  let value = 0;
  let shift = 0;
  let position = offset;
  for (;;) {
    const byte = buffer[position];
    position += 1;
    value += (byte & 0x7f) * 2 ** shift;
    if ((byte & 0x80) === 0) {
      return [value, position];
    }
    shift += 7;
  }
}

// parseCar reads the single-block CARv1 produced by carForRawBlock.
function parseCar(buffer) {
  const [headerLength, afterHeaderLength] = readVarint(buffer, 0);
  const header = buffer.subarray(afterHeaderLength, afterHeaderLength + headerLength);
  const [blockLength, blockStart] = readVarint(
    buffer,
    afterHeaderLength + headerLength,
  );
  const block = buffer.subarray(blockStart, blockStart + blockLength);
  return {
    header,
    cid: block.subarray(0, 36),
    data: block.subarray(36),
  };
}

function carFromMultipart(headers, body) {
  const contentType = headers["content-type"] || "";
  const boundary = contentType.split("boundary=")[1];
  const raw = body.toString("latin1");
  const partStart = raw.indexOf("\r\n\r\n") + 4;
  const partEnd = raw.lastIndexOf(`\r\n--${boundary}--`);
  return Buffer.from(raw.slice(partStart, partEnd), "latin1");
}

async function mockPsa({ returnedCid } = {}) {
  const requests = [];
  const server = await listen((request, raw) => {
    requests.push({
      method: request.method,
      url: request.url,
      headers: request.headers,
      car: request.method === "POST" ? carFromMultipart(request.headers, raw) : null,
    });
    if (request.method === "POST" && request.url.startsWith("/pins")) {
      const cid = new URL(request.url, "http://psa.test").searchParams.get("cid");
      return {
        status: 202,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestid: "req-1",
          status: "queued",
          pin: { cid: returnedCid ?? cid, name: "bench" },
        }),
      };
    }
    return { status: 404, body: "not found" };
  });
  return { ...server, requests };
}

function memoryKv() {
  const entries = new Map();
  return {
    async put(key, value, options) {
      entries.set(key, { value, options });
    },
    async get(key, type) {
      const entry = entries.get(key);
      if (!entry) {
        return null;
      }
      if (type === "arrayBuffer") {
        if (entry.value instanceof ArrayBuffer) {
          return entry.value;
        }
        return encode(String(entry.value)).buffer;
      }
      return entry.value;
    },
    set(key, value) {
      entries.set(key, { value });
    },
  };
}

test("derives the raw CIDv1 from a SHA-256 hash", async () => {
  const helloHash = await sha256Hex(encode("hello"));
  assert.equal(
    helloHash,
    "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
  );
  assert.equal(
    cidFromSha256Hex(helloHash),
    "bafkreibm6jg3ux5qumhcn2b3flc3tyu6dmlb4xa7u5bf44yegnrjhc4yeq",
  );
  assert.equal(
    cidFromSha256Hex(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    ),
    "bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku",
  );
});

test("pins a brief and verifies the CID returned by Kubo", async () => {
  const hash = await sha256Hex(encode(BRIEF));
  const kubo = await mockKubo();
  try {
    const response = await worker.fetch(
      new Request(`http://worker.test/brief/${hash}`, {
        method: "PUT",
        body: BRIEF,
      }),
      { IPFS_API_URL: kubo.url, IPFS_GATEWAY_URL: "http://127.0.0.1:1" },
    );
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.hash, hash);
    assert.equal(payload.cid, kubo.expectedCid);
    assert.equal(payload.size, encode(BRIEF).byteLength);
    assert.match(kubo.getAddUrl(), /raw-leaves=true/);
    assert.match(kubo.getAddUrl(), /pin=true/);
    assert.match(kubo.getAddBody(), /Build a landing page/);
  } finally {
    await kubo.close();
  }
});

test("rejects a brief whose bytes do not match the hash", async () => {
  const hash = "0".repeat(64);
  const kubo = await mockKubo();
  try {
    const response = await worker.fetch(
      new Request(`http://worker.test/brief/${hash}`, {
        method: "PUT",
        body: BRIEF,
      }),
      { IPFS_API_URL: kubo.url },
    );
    assert.equal(response.status, 400);
    const payload = await response.json();
    assert.equal(payload.error, "hash_mismatch");
  } finally {
    await kubo.close();
  }
});

test("rejects an oversized brief", async () => {
  const hash = await sha256Hex(encode(BRIEF));
  const response = await worker.fetch(
    new Request(`http://worker.test/brief/${hash}`, {
      method: "PUT",
      body: BRIEF,
    }),
    { MAX_BRIEF_BYTES: "8" },
  );
  assert.equal(response.status, 413);
});

test("rejects an empty brief", async () => {
  const hash =
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
  const response = await worker.fetch(
    new Request(`http://worker.test/brief/${hash}`, {
      method: "PUT",
      body: "",
    }),
    {},
  );
  assert.equal(response.status, 400);
  const payload = await response.json();
  assert.equal(payload.error, "brief_empty");
});

test("serves a verified brief from IPFS", async () => {
  const hash = await sha256Hex(encode(BRIEF));
  const kubo = await mockKubo();
  try {
    const response = await worker.fetch(
      new Request(`http://worker.test/brief/${hash}`),
      { IPFS_API_URL: kubo.url, IPFS_GATEWAY_URL: "http://127.0.0.1:1" },
    );
    assert.equal(response.status, 200);
    assert.equal(await response.text(), BRIEF);
    assert.equal(response.headers.get("X-Content-Sha256"), hash);
    assert.equal(response.headers.get("X-Ipfs-Cid"), kubo.expectedCid);
    assert.match(response.headers.get("Cache-Control"), /immutable/);
    assert.match(response.headers.get("Access-Control-Allow-Origin"), /\*/);
  } finally {
    await kubo.close();
  }
});

test("refuses to serve bytes that do not match the hash", async () => {
  const hash = await sha256Hex(encode(BRIEF));
  const kubo = await mockKubo({ catBody: "tampered" });
  try {
    const response = await worker.fetch(
      new Request(`http://worker.test/brief/${hash}`),
      { IPFS_API_URL: kubo.url, IPFS_GATEWAY_URL: "http://127.0.0.1:1" },
    );
    assert.equal(response.status, 502);
    const payload = await response.json();
    assert.equal(payload.error, "hash_mismatch");
  } finally {
    await kubo.close();
  }
});

test("returns 404 when neither the node nor the gateway has the block", async () => {
  const hash = await sha256Hex(encode(BRIEF));
  const node = await listen(() => ({ status: 500, body: "block not found" }));
  const gateway = await listen(() => ({ status: 404, body: "not found" }));
  try {
    const response = await worker.fetch(
      new Request(`http://worker.test/brief/${hash}`),
      { IPFS_API_URL: node.url, IPFS_GATEWAY_URL: gateway.url },
    );
    assert.equal(response.status, 404);
    const payload = await response.json();
    assert.equal(payload.error, "brief_not_found");
  } finally {
    await node.close();
    await gateway.close();
  }
});

test("rejects a Kubo CID that is not the raw hash CID", async () => {
  const hash = await sha256Hex(encode(BRIEF));
  const otherCid = cidFromSha256Hex(await sha256Hex(encode("other")));
  const kubo = await mockKubo({ addCid: otherCid });
  try {
    const response = await worker.fetch(
      new Request(`http://worker.test/brief/${hash}`, {
        method: "PUT",
        body: BRIEF,
      }),
      { IPFS_API_URL: kubo.url },
    );
    assert.equal(response.status, 502);
    const payload = await response.json();
    assert.equal(payload.error, "ipfs_cid_mismatch");
  } finally {
    await kubo.close();
  }
});

test("pins a brief through the Pinning Service API as a CAR", async () => {
  const hash = await sha256Hex(encode(BRIEF));
  const psa = await mockPsa();
  try {
    const response = await worker.fetch(
      new Request(`http://worker.test/brief/${hash}`, {
        method: "PUT",
        body: BRIEF,
      }),
      {
        IPFS_PSA_URL: psa.url,
        IPFS_PSA_TOKEN: "test-token",
        IPFS_GATEWAY_URL: "http://127.0.0.1:1",
      },
    );
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.cid, cidFromSha256Hex(hash));

    assert.equal(psa.requests.length, 1);
    const request = psa.requests[0];
    assert.match(request.url, /^\/pins\?/);
    assert.equal(
      new URL(request.url, "http://psa.test").searchParams.get("cid"),
      cidFromSha256Hex(hash),
    );
    assert.equal(request.headers.authorization, "Bearer test-token");

    const car = parseCar(request.car);
    assert.deepEqual(Buffer.from(car.data), Buffer.from(encode(BRIEF)));
    assert.deepEqual(
      Buffer.from(car.cid),
      Buffer.from([0x01, 0x55, 0x12, 0x20, ...Buffer.from(hash, "hex")]),
    );
    // The dag-cbor header carries the same root CID with the identity prefix.
    assert.ok(
      Buffer.from(car.header).includes(Buffer.from([0x00, ...car.cid])),
    );
  } finally {
    await psa.close();
  }
});

test("rejects a Pinning Service API response with a different CID", async () => {
  const hash = await sha256Hex(encode(BRIEF));
  const otherCid = cidFromSha256Hex(await sha256Hex(encode("other")));
  const psa = await mockPsa({ returnedCid: otherCid });
  try {
    const response = await worker.fetch(
      new Request(`http://worker.test/brief/${hash}`, {
        method: "PUT",
        body: BRIEF,
      }),
      { IPFS_PSA_URL: psa.url },
    );
    assert.equal(response.status, 502);
    const payload = await response.json();
    assert.equal(payload.error, "ipfs_pin_failed");
  } finally {
    await psa.close();
  }
});

test("prefers Kubo when both providers are configured", async () => {
  const hash = await sha256Hex(encode(BRIEF));
  const kubo = await mockKubo();
  const psa = await mockPsa();
  try {
    const response = await worker.fetch(
      new Request(`http://worker.test/brief/${hash}`, {
        method: "PUT",
        body: BRIEF,
      }),
      {
        IPFS_API_URL: kubo.url,
        IPFS_PSA_URL: psa.url,
        IPFS_GATEWAY_URL: "http://127.0.0.1:1",
      },
    );
    assert.equal(response.status, 200);
    assert.equal(psa.requests.length, 0);
  } finally {
    await kubo.close();
    await psa.close();
  }
});

test("builds a CARv1 with a dag-cbor header and one raw block", async () => {
  const hash = await sha256Hex(encode(BRIEF));
  const car = carForRawBlock(hash, encode(BRIEF));
  const parsed = parseCar(Buffer.from(car));
  assert.deepEqual(Buffer.from(parsed.data), Buffer.from(encode(BRIEF)));
  assert.deepEqual(
    Buffer.from(parsed.cid),
    Buffer.from([0x01, 0x55, 0x12, 0x20, ...Buffer.from(hash, "hex")]),
  );
});

test("caps an oversized block served by the gateway", async () => {
  const hash = await sha256Hex(encode(BRIEF));
  const gateway = await listen(() => ({
    headers: { "Content-Type": "text/plain" },
    body: "x".repeat(4096),
  }));
  try {
    const response = await worker.fetch(
      new Request(`http://worker.test/brief/${hash}`),
      { IPFS_GATEWAY_URL: gateway.url, MAX_BRIEF_BYTES: "32" },
    );
    assert.equal(response.status, 502);
    const payload = await response.json();
    assert.equal(payload.error, "brief_unavailable");
    assert.match(payload.message, /brief limit/);
  } finally {
    await gateway.close();
  }
});

test("serves from the optional KV cache and re-verifies it", async () => {
  const hash = await sha256Hex(encode(BRIEF));
  const kv = memoryKv();
  await kv.put(hash, encode(BRIEF).buffer, { metadata: {} });

  const cached = await worker.fetch(
    new Request(`http://worker.test/brief/${hash}`),
    { BRIEFS: kv, IPFS_API_URL: "http://127.0.0.1:1" },
  );
  assert.equal(cached.status, 200);
  assert.equal(await cached.text(), BRIEF);

  kv.set(hash, encode("tampered").buffer);
  const rejected = await worker.fetch(
    new Request(`http://worker.test/brief/${hash}`),
    { BRIEFS: kv, IPFS_API_URL: "http://127.0.0.1:1" },
  );
  assert.equal(rejected.status, 502);
  const payload = await rejected.json();
  assert.equal(payload.error, "hash_mismatch");
});

test("returns metadata for a hash", async () => {
  const hash = await sha256Hex(encode(BRIEF));
  const response = await worker.fetch(
    new Request(`http://worker.test/brief/${hash}/meta`),
    { IPFS_GATEWAY_URL: "https://gateway.example" },
  );
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.hash, hash);
  assert.equal(payload.cid, cidFromSha256Hex(hash));
  assert.equal(
    payload.gatewayUrl,
    `https://gateway.example/ipfs/${cidFromSha256Hex(hash)}`,
  );
});

test("answers CORS preflight", async () => {
  const response = await worker.fetch(
    new Request("http://worker.test/brief/abc", { method: "OPTIONS" }),
    { CORS_ORIGIN: "https://bench.example" },
  );
  assert.equal(response.status, 204);
  assert.equal(
    response.headers.get("Access-Control-Allow-Origin"),
    "https://bench.example",
  );
  assert.match(response.headers.get("Access-Control-Allow-Methods"), /PUT/);
});

test("rejects malformed hashes and unsupported methods", async () => {
  const bad = await worker.fetch(
    new Request("http://worker.test/brief/not-a-hash"),
    {},
  );
  assert.equal(bad.status, 400);

  const method = await worker.fetch(
    new Request("http://worker.test/brief/" + "a".repeat(64), {
      method: "DELETE",
    }),
    {},
  );
  assert.equal(method.status, 405);
});
