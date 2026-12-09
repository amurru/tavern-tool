# Frontend and gnoweb implementation record

Status: implemented and verified locally on 2026-12-02. Not deployed. This
document records the frontend architecture and the gnoweb rendering decisions
that sit on top of `docs/BENCH.md` sections 11 and 12.

## Scope

- `realm/render.gno` - gnoweb job board, job detail, bid pagination, profile
  and action help links.
- `web/` - TypeScript, Vite and React frontend for the job board, job detail,
  posting, dashboard and public profile.
- `brief-store/` - content-addressed IPFS pinning proxy for job briefs.
- `README.md` - local development and deployment instructions.

Out of scope: deploying the realm or the frontend, recording the demo video,
and changing the realm's custody rules.

## Frontend architecture

- React 18, TypeScript, Vite. Routing uses `HashRouter` so the same static
  build works on Cloudflare Pages and GitHub Pages without server rewrites.
- Reads use direct ABCI `vm/qeval` calls over JSON-RPC. No Gno SDK runtime
  dependency is needed.
- The qeval result is wrapped as a Gno string value. `web/src/lib/gno.ts`
  unwraps the outer string literal and then parses the realm JSON.
- Writes use the Adena injected API: `AddEstablish`, `GetAccount` and
  `DoContract`. `DoContract` receives `networkInfo` with the configured chain id
  and RPC URL, so Adena switches network before the approval.
- Polling runs every five seconds and on window focus. There is no event
  subscription.
- Amounts remain integer ugnot in code. `web/src/lib/format.ts` does decimal
  GNOT conversion and display without floating-point arithmetic for the
  conversion.
- The board reads `StatsJSON` for lifetime marketplace numbers, and profiles
  read the `stats` object from `ProfileJSON` instead of summing the visible
  page, so totals stay correct across pagination.
- Block heights are rendered with a wall-clock estimate. `web/src/lib/clock.ts`
  samples the latest block and one 1000 blocks older to estimate block time,
  then renders "in 32m" or "12m ago" next to the height.
- Raw realm errors are rewritten by `web/src/lib/errors.ts` into actionable
  sentences before they reach the user.
- Bid cards lazily fetch and verify a bid's plan text from the brief store.
- Inputs mirror the realm bounds: 64-character lowercase hex hashes, title
  and skills byte limits, positive budget up to `MaxBudget`, windows from 1 to
  `MaxWindowBlocks`, and a valid arbiter address that is not the client.
- `HashField` and `useHashedField` replace raw hex entry for bid plans,
  deliverables and dispute reasons: the user writes text, the browser computes
  the SHA-256, and the text is pinned before the transaction. A manual hex input
  stays available as a fallback.
- Every transaction has idle, pending, success and error UI. A confirmed
  transaction links to GnoScan.
- Theming: `ThemeProvider` resolves light or dark from the stored choice or the
  system preference, sets `data-theme` on the root, and the header toggle
  switches it. The palette is CSS variables, so components do not branch on
  the theme. A skip link, labelled controls and reduced-motion handling cover
  the accessibility basics.
- Job briefs, deliverables and dispute reasons stay off chain. The browser
  hashes the text with SHA-256, pins it to IPFS through `brief-store/`, and posts
  only the hash. The job page fetches the text, re-hashes it, and renders it only
  on an exact match through `OffchainText`, which also offers a publish form when
  the text is missing, so a holder of the original can restore it.
- The raw IPFS block CID is derived from the SHA-256, so no extra on-chain field
  or CID registry is needed. `brief-store/` verifies the hash on write and read
  and rejects a Kubo node that does not return the raw CID.

## Pages

- `/` - newest-first board, status filter, skill or title search, and
  client-side pagination over the first 100 jobs.
- `/freelancers` - declared on-chain profiles with search and an
  availability filter.
- `/job/:id` - job details, verified brief, delivered work, dispute reason,
  accepted bid, bid list and role-aware actions.
- `/post` - job form with brief pinning and exact escrow attached.
- `/dashboard` - jobs posted by the connected address, its work records, its
  bids and a "needs your attention" queue computed from custody states.
- `/u/:address` - public work history with pagination.

Actions are shown by role: client, accepted freelancer or arbiter. An open job
also shows the bid form to any connected non-client. A disputed job shows the
timeout fallback to any connected address, because the realm allows anyone to
call it.

## gnoweb routes

`Render(path string)` parses the path itself instead of importing
`gno.land/p/nt/mux/v0`, which is not part of the local toolchain. gnoweb
separates the package path from the render argument with a colon:

```text
/r/<deployer>/bench              board
/r/<deployer>/bench:/jobs        board page by offset
/r/<deployer>/bench:/open        open jobs only
/r/<deployer>/bench:/job/<id>    job detail
/r/<deployer>/bench:/job/<id>/bids/<offset>
/r/<deployer>/bench:/u/<address>/<offset>
/r/<deployer>/bench$help&func=<Function>&<arg>=<value>
```

`realmPkgPath` in `realm/render.gno` must match `realm/gnomod.toml`. It is used
only to build links. Update both files together when the deploy path changes.

User-provided titles and skills are escaped before they are inserted into
markdown. Lists are bounded: 10 board cards, 20 bids and 10 profile records per
page.

## Configuration

`web/.env.example` documents the build variables:

- `VITE_RPC_URL`
- `VITE_CHAIN_ID`
- `VITE_REALM_PATH`
- `VITE_GNOWEB_URL`
- `VITE_GNOSCAN_URL`
- `VITE_BRIEF_STORE_URL`

`VITE_BRIEF_STORE_URL` points at the `brief-store/` worker. It is optional at
build time: if it is blank the post form falls back to an existing-fingerprint
input and the job page reports that brief publishing is not configured.

Local gnodev values are in `README.md`.

## Verification

- `cd web && npm run build` runs `tsc --noEmit` and `vite build`.
- `cd brief-store && npm test` runs 17 tests against mock Kubo and PSA
  servers: CID derivation, CAR construction, pin verification for both
  providers, hash mismatch on write and read, size cap, missing blocks, CORS,
  KV re-verification and metadata.
- `cd realm && gno test .` passes 26 tests, including four render tests for
  the board, job actions, profile and formatting helpers.
- The build was exercised against a local `gnodev` chain with a 20 GNOT job
  that moved through bid, accept, submit and approve, and against an open job.
- The frontend board, job detail, profile, post and dashboard routes rendered
  against the local realm. The board parsed `JobsJSON` correctly only after
  fixing the Gno string unwrap; the fix is covered by a direct RPC check.
- gnoweb pages were loaded directly from `gnodev` at the colon routes above,
  including the action help page with prefilled arguments.

## Open items

- The brief store needs at least one pinning backend configured (a Kubo node or
  a hosted Pinning Service API) and a `wrangler` deploy before the demo. Without
  `VITE_BRIEF_STORE_URL`, the post form still works but only with an existing
  fingerprint.
- Adena transaction signing was not automated in this environment. The
  `DoContract` payload follows the current Adena docs and needs a manual smoke
  test with the extension before the demo.
- The GnoScan transaction link uses
  `/transactions/details?hash=<hash>`. Recheck the exact explorer route on the
  public deployment.
- `ProfileJSON` counts `total` by scanning all jobs. This is already recorded
  as F10 in `docs/REALM-ARCH.md`.
