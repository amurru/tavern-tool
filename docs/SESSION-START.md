# Session start - Bench

Read this first when starting a fresh session. Then read `docs/BENCH.md`.

## What we are building

Bench is a Gno-native hiring bench for crypto freelancers. Clients escrow a job budget in GNOT. Freelancers bid with a refundable commitment bond. The client accepts one bid, the freelancer submits a deliverable hash, and approval releases escrow, returns the bond, and writes a portable on-chain work record. Timeouts and a named arbiter handle non-delivery and disputes.

Working name: Bench. The name must not start with "Gno".

## Hackathon context

- Event: Gnome Tavern on DoraHacks, Gno.land.
- Deadline: 2026-12-18 at 01:00 UTC.
- No required theme. Bench is a dApp.
- Required: live deployment on the Gno.land testnet with a link, public repo, genuine Gno component, README, demo video and short description.
- Judging: technical quality 40 percent, user appeal 20 percent, creativity 20 percent, docs and demo 20 percent.
- Current testnet: Onyx, chain id `onyx-1`, RPC `https://rpc.onyx.testnets.gno.land:443`, gnoweb `https://onyx.testnets.gno.land`.
- The repository is public at `https://github.com/amurru/tavern-tool`.

## Current state

- Specification complete: `docs/BENCH.md`, including amendments C1-C11.
- Realm slices 1 and 2 implemented in `realm/`: jobs, bids, escrow, bonds,
  delivery, approval, review timeout, abandonment and disputes.
- gnoweb pages implemented in `realm/render.gno`: job board, job detail,
  profile and action help links. `StatsJSON` is still a versioned stub.
- TypeScript/Vite/React frontend implemented in `web/`: job board, job detail,
  posting, dashboard, profile and Adena transactions.
- Off-chain brief store implemented in `brief-store/`: a Cloudflare Worker that
  verifies a brief's SHA-256 and pins it as a raw IPFS block. The frontend hashes
  briefs in the browser, verifies them on read, and offers a publish form when a
  brief is missing.
- The realm is deployed on Onyx at
  `gno.land/r/g1rznfnc0l5ct00g280c8xeq57cy9frqleguyuhf/v2/bench`
  (2026-12-17, with in-job threads) and seeded with demo jobs, bids and
  profiles. The earlier deployment at `.../bench` (2026-12-10) remains on chain
  but the frontend now points at v2.
- The frontend is live at https://bench-web.amurru.workers.dev and the brief
  store at https://bench-briefs.amurru.workers.dev (Cloudflare Workers, both
  deployed 2026-12-10). Briefs pin through Filebase's IPFS RPC and the PUT/GET
  round trip is verified.
- A funded Onyx key exists locally. Do not put the key name, address, passphrase path or balance in this public file. The private handoff is in `.local/SESSION.md`, which is gitignored.
- Toolchain installed locally in `.gno/bin`: `gno` v1.8.0, `gnokey` v1.8.0, `gnodev` v1.8.0.
- DoraHacks registration is done.

## Decisions already made

- Product: Bench, a two-sided freelancer marketplace.
- Differentiator: staked bids and portable proof of delivery, not escrow alone.
- "Betting" means a commitment bond on a bid, not wagering.
- v1 is fixed-price, single-milestone, with one named arbiter per job.
- Frontend is TypeScript, with gnoweb pages as a fallback.
- Cut from v1: chat, multi-milestone, teams, fiat, KYC, ratings, algorithmic matching, DAO arbitration, tokens and NFTs.

## Implementation order

1. Create the realm package and `gnomod.toml`.
2. Implement the state types, job lifecycle, bidding, bond accounting,
   delivery, timeouts and disputes.
3. Write `_test.gno` tests for every state transition, role check and accounting invariant.
4. Run `gno test .` and a three-key `gnodev` flow covering approval, timeout and dispute.
5. Deploy the realm to Onyx and smoke test with `gnokey`.
6. Build the TypeScript frontend against the deployed realm.
7. Implement gnoweb `Render` pages for jobs and profiles.
8. Write the project README, record the demo and submit on DoraHacks.

## Commands

```bash
export PATH="$PWD/.gno/bin:$PATH"

# Local tests (run from realm/; the repo root has no gnomod.toml)
cd realm && GNOROOT=/path/to/gno-v1.8.0 gno test .

# Local chain and gnoweb (from realm/)
GNOROOT=/path/to/gno-v1.8.0 gnodev local -no-examples -web-listener 127.0.0.1:8888 .

# Frontend
cd web && npm install && npm run dev
npm run build

# Brief store
cd brief-store && npm test

# Deploy template
gnokey maketx addpkg \
  -pkgpath "gno.land/r/<deployer-address>/bench" \
  -pkgdir ./realm \
  -gas-fee 5000ugnot \
  -gas-wanted 5000000 \
  -chainid onyx-1 \
  -remote https://rpc.onyx.testnets.gno.land:443 \
  <key-name>
```

Use the actual key name and address from `.local/SESSION.md` in a private session. Do not paste secrets into the repository.

## Constraints

- On-chain code is Gno. Off-chain code may be TypeScript.
- Use integer ugnot for all money. No floats.
- Store heights, not timestamps.
- Follow the Gno security guide: `cur.IsCurrent()`, `cur.Previous().IsUserCall()` for payment guards, no exported pointers, no caller-supplied callbacks, checks-effects-interactions.
- Keep public docs free of secrets, private paths, account details and eligibility notes.
- Use plain hyphens, never em dashes.
- Dates use YYYY-MM-DD.

## Definition of done

- Realm deployed on Onyx and linked from the README.
- Frontend deployed and linked from the README.
- Full job, bid, escrow, bond, timeout and dispute flow demonstrated with three accounts: client, freelancer and arbiter.
- Tests pass.
- README explains the product and how to use it.
- Demo video recorded.
- Build submitted on DoraHacks.
