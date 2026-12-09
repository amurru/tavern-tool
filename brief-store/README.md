# Bench brief store

A small Cloudflare Worker that pins job briefs to IPFS and serves them back by
SHA-256. The Gno realm keeps its existing `descriptionHash` field; this service
is the off-chain half that makes the hash readable.

## Why this works

The realm stores a 64-character lowercase hex SHA-256. The brief is pinned as a
single **raw** IPFS block, so the raw CIDv1 is a pure function of that hash:

```text
CIDv1 raw = 0x01 0x55 0x12 0x20 <32-byte sha256>, base32 with a "b" prefix
```

`sha256("hello")` is
`2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824`, so its CID is
`bafkreibm6jg3ux5qumhcn2b3flc3tyu6dmlb4xa7u5bf44yegnrjhc4yeq`. No extra
on-chain field and no CID registry are needed.

The worker asks Kubo for `pin=true`, `cid-version=1`, `raw-leaves=true` and
`hash=sha2-256`. It rejects the pin if Kubo returns a different CID. The default
size cap is 64 KiB, well below Kubo's 256 KiB chunk size, so the root is always
the raw leaf. Raising the cap above the chunk size would produce a dag-pb root
and break the hash-to-CID mapping.

## Pinning providers

Two backends are supported, chosen by configuration:

| Variable | Backend |
| --- | --- |
| `IPFS_API_URL` (+ optional `IPFS_API_TOKEN`) | A Kubo node, such as local IPFS Desktop |
| `IPFS_PSA_URL` (+ `IPFS_PSA_TOKEN`) | Any IPFS Pinning Service API |

Kubo wins when both are configured. The PSA path builds a single-block CARv1
whose root is the raw CID and uploads it to `POST <psa>/pins`. Hosted free
tiers that implement the PSA (Pinata, Filebase, Storacha and similar) work
without running a node. Cloudflare is not a pinning provider; Workers, KV and
R2 can only cache blocks that are already pinned elsewhere.

Reads always go through a gateway (`IPFS_GATEWAY_URL`, default
`https://ipfs.io`), with the Kubo node tried first when configured.

## API

All responses carry permissive CORS headers. Set `CORS_ORIGIN` to restrict them.

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| `PUT` | `/brief/:hash` | UTF-8 brief text | Pins the bytes, returns `{ hash, cid, gatewayUrl, size }` |
| `GET` | `/brief/:hash` | - | Returns the text with `X-Content-Sha256`, `X-Ipfs-Cid`, `X-Ipfs-Url` |
| `GET` | `/brief/:hash/meta` | - | Returns `{ hash, cid, gatewayUrl }` without fetching |
| `GET` | `/health` | - | Liveness check |

`PUT` rejects a body that does not hash to `:hash` (400), an empty body (400),
an oversized body (413), and a Kubo CID that is not the raw hash CID (502).
`GET` re-hashes every response before serving it; a mismatch is a 502. Node and
gateway responses are streamed through the same `MAX_BRIEF_BYTES` cap, so an
oversized block is rejected instead of buffered. A missing block is a 404, an
unreachable node or gateway is a 502.

## Local development

You need one pinning backend: a local Kubo node or a hosted PSA account.

With local IPFS Desktop or Kubo:

```bash
docker run -d --name bench-ipfs -p 5001:5001 -p 8080:8080 ipfs/kubo:latest

cd brief-store
npm install
cat > .dev.vars <<'EOF'
IPFS_API_URL=http://127.0.0.1:5001
IPFS_GATEWAY_URL=http://127.0.0.1:8080
EOF
npm run dev
```

With a hosted pinning service instead, put `IPFS_PSA_URL` and
`IPFS_PSA_TOKEN` in `.dev.vars` and skip the Kubo container. `.dev.vars` in this
repository documents both options and is gitignored.

The worker listens on `http://127.0.0.1:8787`. Point the frontend at it with
`VITE_BRIEF_STORE_URL=http://127.0.0.1:8787`.

Smoke test:

```bash
brief='Build a landing page.'
hash=$(printf '%s' "$brief" | sha256sum | cut -d' ' -f1)
curl -X PUT "http://127.0.0.1:8787/brief/$hash" --data-binary "$brief"
curl "http://127.0.0.1:8787/brief/$hash"
```

Tests use mock Kubo and PSA servers and need no Docker or account:

```bash
cd brief-store
npm test
```

## Deployment

Configure one pinning backend with `wrangler secret put`. Use TLS and a bearer
token in production.

```bash
cd brief-store
# Option A: your own Kubo node
npx wrangler secret put IPFS_API_URL    # https://ipfs.example.com:5001
npx wrangler secret put IPFS_API_TOKEN  # optional bearer token

# Option B: a hosted Pinning Service API
npx wrangler secret put IPFS_PSA_URL    # https://api.pinata.cloud/psa
npx wrangler secret put IPFS_PSA_TOKEN  # provider JWT

npx wrangler deploy
```

`wrangler.toml` sets `IPFS_GATEWAY_URL=https://ipfs.io` and
`MAX_BRIEF_BYTES=65536`. The optional `BRIEFS` KV binding is a read cache only:
every cached response is re-hashed, so a stale or corrupted entry cannot be
served. IPFS remains the source of truth.

Then set `VITE_BRIEF_STORE_URL` to the deployed worker URL when building `web/`.

## Availability and trust

The hash proves integrity, not availability. If the pinning node disappears the
brief is unreadable until someone re-publishes the original bytes at the same
hash. The job page handles this with an explicit "publish the brief" form. It
also means any holder of the original text can restore the brief; no privileged
account is needed.

The `PUT` endpoint is public and content-addressed. If it is abused as a free
pinning service, add a Cloudflare rate limit or restrict `CORS_ORIGIN`; the
worker already caps body size and rejects mismatched hashes.
