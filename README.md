# Bench

**Bench is a Gno-native hiring bench for crypto freelancers.** Clients escrow a
job budget in GNOT. Freelancers bid with a refundable commitment bond. The
client accepts one bid, the freelancer submits a deliverable hash, and approval
releases escrow, returns the bond, and writes a portable on-chain work record.
Timeouts and a named arbiter handle non-delivery and disputes.

Status: deployed on Gno's Onyx testnet - realm, frontend and brief store are
live (links below).

## Why

Web2 freelance marketplaces charge high fees, hold funds, restrict accounts and
countries, and lock reputation inside the platform. Bench keeps the money and
the work record on Gno.land:

- The client's budget is escrowed in the realm.
- The freelancer's bid carries a commitment bond.
- Both sides have something at stake.
- Completed work becomes a public record that other realms can read.

## How it works

1. A client writes a brief. The frontend pins it to IPFS and computes its
   SHA-256; the job transaction carries only that fingerprint and the full
   budget as escrow.
2. A freelancer bids a price and attaches a bond of 10 percent, with a 1 GNOT
   minimum.
3. The client accepts one bid. Losing bonds are refunded immediately. The
   winning bond stays locked.
4. The freelancer submits a 64-character deliverable hash.
5. The client approves. The accepted bid amount is paid, the unused escrow is
   refunded, the bond returns, and a work record is written.
6. If the client goes silent, the freelancer claims the review timeout. If the
   freelancer does not deliver, the client claims abandonment. Either side can
   escalate to the named arbiter before or after submission.

Every amount is integer ugnot. Every deadline is a block height.

## Off-chain briefs

The realm stores a 64-character SHA-256, not the brief text. The frontend pins
the brief as a single raw IPFS block, so the on-chain hash is also a CIDv1
address. The job page fetches the text, re-hashes it, and renders it only on an
exact match. A brief that has not been published shows a publish form instead of
a dead hash, and anyone holding the original text can restore it.

`brief-store/` is a small Cloudflare Worker that verifies and pins briefs. It
pins through a Kubo RPC endpoint or any IPFS Pinning Service API. See
`brief-store/README.md`. Set
`VITE_BRIEF_STORE_URL` in the web build to its URL. Without it, the post form
falls back to an "I already have a fingerprint" input.

## In-job threads

Jobs carry a conversation that stays off chain but provable. Each message is
signed by its author's wallet (an ADR-036 sign-data proof), linked to the
previous message by hash, and stored in the brief store. The realm records
anchored heads, so one anchor commits to the whole history. Only the client,
the accepted freelancer and the arbiter may anchor. See `docs/THREAD.md` for
the protocol. The thread panel appears on a job page when the deployed realm
exposes `ThreadJSON`.

## Live links

- Realm on Onyx:
  https://onyx.testnets.gno.land/r/g1rznfnc0l5ct00g280c8xeq57cy9frqleguyuhf/v2/bench
- Frontend: https://bench-web.amurru.workers.dev
- Brief store: https://bench-briefs.amurru.workers.dev
- Sample transaction: `rFJHgQkuQRUwgSTtxR7Pn+th7ORYmbq7A6Zs/2juuFo=`
  (a `SetProfile` call, block height 1754541 on Onyx).

![The Bench job board](docs/screenshots/board.png)

![A job page with a verified brief](docs/screenshots/job-brief.png)

## Repository layout

```
realm/       Gno realm, tests and local gnodev walkthrough
web/         TypeScript, Vite and React frontend
brief-store/ Content-addressed IPFS brief pinning proxy
docs/        product, architecture and hackathon documentation
.gno/        local toolchain binaries, gitignored
```

## Realm development

The toolchain is installed locally in `.gno/bin`.

```bash
export PATH="$PWD/.gno/bin:$PATH"
export GNOROOT=/path/to/gno-v1.8.0
cd realm
gno test .
gno lint .
gno fmt -diff .
```

`realm/LOCAL-FLOW.md` walks the full lifecycle on a local `gnodev` chain with
three throwaway keys: client, freelancer and arbiter. It covers post, bid,
accept, submit, approve, review timeout, abandonment, a 60/40 dispute and the
JSON views. The same realm exposes gnoweb pages at:

- `/r/<deployer>/bench` - job board
- `/r/<deployer>/bench:/job/<id>` - job detail and action help links
- `/r/<deployer>/bench:/u/<address>` - public work profile

## Frontend development

The frontend is React, TypeScript and Vite. It uses direct ABCI queries for
reads and the Adena injected wallet API for writes. No wallet is needed to
browse jobs or profiles.

```bash
cd web
npm install
cp .env.example .env.local
npm run dev
```

For a local `gnodev` chain, set these values in `web/.env.local`:

```dotenv
VITE_RPC_URL=http://127.0.0.1:26657
VITE_CHAIN_ID=dev
VITE_REALM_PATH=gno.land/r/benchowner/bench
VITE_GNOWEB_URL=http://127.0.0.1:8888
VITE_GNOSCAN_URL=https://gnoscan.io
VITE_BRIEF_STORE_URL=http://127.0.0.1:8787
```

The last variable points at the local brief store. Start it as described in
[brief-store/README.md](brief-store/README.md); without it the post form falls
back to an existing-fingerprint input.

For Onyx, use the values in `web/.env.example`:

| Variable | Purpose |
| --- | --- |
| `VITE_RPC_URL` | Gno RPC endpoint |
| `VITE_CHAIN_ID` | Chain id passed to Adena |
| `VITE_REALM_PATH` | Published realm package path |
| `VITE_GNOWEB_URL` | gnoweb origin for realm links |
| `VITE_GNOSCAN_URL` | Transaction explorer origin |
| `VITE_BRIEF_STORE_URL` | Off-chain IPFS brief pinning proxy |

Pages:

- `/` - job board with status and skill filters
- `/freelancers` - on-chain freelancer profiles with search and availability
- `/job/:id` - job detail, verified brief, bids and role-aware actions
- `/post` - post a job with brief pinning and exact escrow
- `/dashboard` - posted jobs and personal work records
- `/u/:address` - public profile and work history

Every transaction shows pending, success and error states. Confirmed
transactions link to GnoScan. Reads poll every five seconds and on window focus,
because Gno has no browser event subscription.

## Deployment

Realm:

```bash
gnokey maketx addpkg \
  -pkgpath "gno.land/r/<deployer>/bench" \
  -pkgdir ./realm \
  -gas-fee 5000ugnot \
  -gas-wanted 5000000 \
  -chainid onyx-1 \
  -remote https://rpc.onyx.testnets.gno.land:443 \
  <key-name>
```

Update `realm/gnomod.toml` and the `realmPkgPath` constant in
`realm/render.gno` together when the deploy path changes. gnoweb links are built
from that constant.

Brief store:

```bash
cd brief-store
npm install
npx wrangler secret put IPFS_API_URL      # Kubo RPC endpoint, for example https://ipfs.example.com:5001
npx wrangler secret put IPFS_API_TOKEN    # optional bearer token
npx wrangler deploy
```

`wrangler.toml` also configures `IPFS_GATEWAY_URL` and `MAX_BRIEF_BYTES`.
Keep `MAX_BRIEF_BYTES` below 256 KiB so the brief stays a single raw IPFS block
and the on-chain hash remains a valid CID. See `brief-store/README.md` for the
API and the local Kubo setup.

Frontend:

```bash
cd web
npm run build
```

Deploy `web/dist` to Cloudflare Pages or GitHub Pages. The app uses a hash
router, so it works on static hosts without a server rewrite. Set the `VITE_*`
variables in the host build settings, including `VITE_BRIEF_STORE_URL` pointing
at the deployed worker.

## Security

Bench handles escrow and bonds, so the realm follows the Gno security guide:
explicit crossing functions, `cur.IsCurrent()`, `cur.Previous().IsUserCall()` for
payment guards, no exported pointers to mutable state, no caller-supplied
callbacks, and checks-effects-interactions. The caller is always derived from
the realm context, never from an argument. Arbiter and accepted-freelancer
conflicts are rejected.

The brief store verifies SHA-256 on every write and read, and rejects a Kubo CID
that is not the raw CID derived from that hash. A brief can only be served if its
bytes hash to the on-chain value.

## Documentation

- [Product and implementation spec](docs/BENCH.md)
- [Realm architecture review](docs/REALM-ARCH.md)
- [Realm implementation blueprint](docs/REALM-BLUEPRINT.md)
- [Delivery and dispute blueprint](docs/DELIVERY-BLUEPRINT.md)
- [Frontend and gnoweb implementation record](docs/FRONTEND.md)
- [In-job thread protocol](docs/THREAD.md)
- [Local gnodev walkthrough](realm/LOCAL-FLOW.md)
- [Session start notes](docs/SESSION-START.md)
- Hackathon brief: [docs/T-0044.md](docs/T-0044.md)

## Hackathon

Gnome Tavern on DoraHacks, Gno.land. Submissions close 2026-12-18 at 01:00 UTC.
The entry is a dApp with a genuine Gno realm and a TypeScript frontend.
