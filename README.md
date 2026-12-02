# Bench

**Bench is a Gno-native hiring bench for crypto freelancers.** Clients escrow a
job budget in GNOT. Freelancers bid with a refundable commitment bond. The
client accepts one bid, the freelancer submits a deliverable hash, and approval
releases escrow, returns the bond, and writes a portable on-chain work record.
Timeouts and a named arbiter handle non-delivery and disputes.

Status: realm and frontend implemented and tested locally. No live deployment
yet.

## Why

Web2 freelance marketplaces charge high fees, hold funds, restrict accounts and
countries, and lock reputation inside the platform. Bench keeps the money and
the work record on Gno.land:

- The client's budget is escrowed in the realm.
- The freelancer's bid carries a commitment bond.
- Both sides have something at stake.
- Completed work becomes a public record that other realms can read.

## How it works

1. A client posts a job and sends the full budget to the realm as escrow.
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

## Live links

Not deployed yet. After the Onyx deploy, this section will carry:

- gnoweb realm URL
- frontend URL
- a sample transaction

## Repository layout

```
realm/      Gno realm, tests and local gnodev walkthrough
web/        TypeScript, Vite and React frontend
docs/       product, architecture and hackathon documentation
.gno/       local toolchain binaries, gitignored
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
```

For Onyx, use the values in `web/.env.example`:

| Variable | Purpose |
| --- | --- |
| `VITE_RPC_URL` | Gno RPC endpoint |
| `VITE_CHAIN_ID` | Chain id passed to Adena |
| `VITE_REALM_PATH` | Published realm package path |
| `VITE_GNOWEB_URL` | gnoweb origin for realm links |
| `VITE_GNOSCAN_URL` | Transaction explorer origin |

Pages:

- `/` - job board with status and skill filters
- `/job/:id` - job detail, bids and role-aware actions
- `/post` - post a job with escrow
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

Frontend:

```bash
cd web
npm run build
```

Deploy `web/dist` to Cloudflare Pages or GitHub Pages. The app uses a hash
router, so it works on static hosts without a server rewrite. Set the five
`VITE_*` variables in the host build settings.

## Security

Bench handles escrow and bonds, so the realm follows the Gno security guide:
explicit crossing functions, `cur.IsCurrent()`, `cur.Previous().IsUserCall()` for
payment guards, no exported pointers to mutable state, no caller-supplied
callbacks, and checks-effects-interactions. The caller is always derived from
the realm context, never from an argument. Arbiter and accepted-freelancer
conflicts are rejected.

## Documentation

- [Product and implementation spec](docs/BENCH.md)
- [Realm architecture review](docs/REALM-ARCH.md)
- [Realm implementation blueprint](docs/REALM-BLUEPRINT.md)
- [Delivery and dispute blueprint](docs/DELIVERY-BLUEPRINT.md)
- [Frontend and gnoweb implementation record](docs/FRONTEND.md)
- [Local gnodev walkthrough](realm/LOCAL-FLOW.md)
- [Session start notes](docs/SESSION-START.md)
- Hackathon brief: [docs/T-0044.md](docs/T-0044.md)

## Hackathon

Gnome Tavern on DoraHacks, Gno.land. Submissions close 2026-12-18 at 01:00 UTC.
The entry is a dApp with a genuine Gno realm and a TypeScript frontend.
