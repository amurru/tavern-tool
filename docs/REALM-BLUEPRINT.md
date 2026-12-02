# REALM-BLUEPRINT - Bench job and bid state machine

Status: planning only. No code implemented. No deploy. No secrets touched.

This is the NEXT implementation step only: `realm/` package scaffold plus the
job and bid state machine with bond accounting. It covers SESSION-START.md
implementation-order steps 1-4 and stops before step 5 (Onyx deploy).

## Context and objective

Bench v1 full spec: `docs/BENCH.md` sections 6 (state model), 7 (functions),
8 (accounting invariants), 9 (security requirements), 10 (testing plan).

This blueprint scopes a vertical slice:

- Create `realm/` with `gnomod.toml` and Gno source files.
- Implement the types plus the job lifecycle subset `Open -> Assigned` and
  `Open -> Cancelled`, and the full bid lifecycle
  (`Active -> Accepted / Rejected / Withdrawn`).
- Implement escrow and bond accounting for those paths only.
- Prove it with `gno test ./realm/...` and a two-key `gnodev` flow.
- Leave delivery, timeouts, disputes, gnoweb `Render`, and the TypeScript
  frontend for later blueprints (stubs only where needed to compile).

Why this slice: every later function (`SubmitWork`, `ApproveWork`,
`ClaimReviewTimeout`, `ClaimAbandonment`, `RaiseDispute`, `ResolveDispute`)
depends on job assignment and bond custody being correct. Getting escrow plus
bond accounting right first bounds all later financial risk.

## Repository dependency map

- `realm/` (does not exist yet): new Gno realm package. Role: all on-chain
  state and crossing functions. Dependencies: Gno v1.8.0 stdlib
  (`std`, banker/coin API, `tm`/`block` height API - exact import paths to be
  verified against the local toolchain in `.gno/bin`). Risk: high, it holds
  funds.
- `realm/gnomod.toml` (new): package manifest. Role: module name and Gno
  version pin. Risk: low, but a wrong module path breaks deploy.
- `docs/BENCH.md`: source of truth for types, function signatures,
  invariants, security rules. No changes in this step.
- `docs/SESSION-START.md`: source of commands and definition of done. No
  changes in this step.
- `.gno/bin` (existing, gitignored): local `gno`, `gnokey`, `gnodev` v1.8.0.
  Role: test and local-chain runner. Risk: none, read-only use.
- `.local/SESSION.md` (existing, gitignored): private key and passphrase
  location. This step must NOT read secrets into code, must NOT deploy, must
  NOT modify funding. The two-key flow uses `gnodev` test keys, not Onyx keys.

No existing application code to collide with. `realm/` is greenfield.

## Architectural guardrails

### Allowed

- Gno realm code only in `realm/`. Off-chain code (later) is TypeScript.
- `int64` ugnot for all money. Integer division for bond
  (`bond = max(amount / 10, 1000000)` where 1000000 ugnot = 1 GNOT).
- Block heights (`int64`) for all deadlines. No timestamps. Frontend converts
  heights to approximate dates later.
- State-changing functions are crossing functions taking the realm context
  (`cur realm` or the v1.8.0 equivalent) as first parameter.
- Caller identity derived only from the chain context under the current-realm
  guard (BENCH.md section 9: `cur.IsCurrent()` plus
  `cur.Previous().Address()` / `IsUserCall()` semantics). Never trust an
  `address` parameter as the caller.
- `panic` on invalid state, role, amount, or deadline so the transaction
  rolls back.
- Checks-effects-interactions: mutate state (job/bid states, balances
  bookkeeping) before sending coins out.
- Getters return copies or JSON strings. Pagination mandatory on list views.
- Events emitted for every state transition using the current Gno emit API
  (verify name against v1.8.0; filetests assert output later).
- Bound all strings (title, hashes, skills) and pagination limits to control
  storage and gas. Reject empty title, empty description hash, budget <= 0,
  windows <= 0.
- Plain hyphens in comments and docs, never em dashes. Dates YYYY-MM-DD.

### Forbidden

- No `float`, no timestamps, no fiat/KYC/rating/matching logic.
- No exported pointers to mutable state (Gno security guide).
- No caller-supplied callbacks or delegate-call patterns.
- No trusting `address` parameters for auth; no `IsUser()` where
  `IsUserCall()` (direct user call) is required on payable entry points.
- No state change after a coin send in the same function (reentrancy hygiene).
- No silent failures: no returning zero-values or swallowing bad payments.
- No secrets, key names, addresses, passphrase paths, or balances in `realm/`
  code, comments, tests, or any public doc.
- No package name starting with "Gno". Working name stays Bench.
- No deploy, no `gnokey maketx`, no faucet, no `.local` modification in this
  step. `gnodev` test keys only.

### Constraints

- Banker/coin API: verify the exact import path and method names against Gno
  v1.8.0 (`gno --help`, stdlib under the toolchain, or a known-good v1.8.0
  realm) before writing payable functions. Do not guess from memory. If the
  API differs from BENCH.md assumptions, record the actual path in code
  comments and in the handoff, do not work around it with a custom ledger.
- Attached-coin verification happens before any state change on payable
  functions (`PostJob`, `SubmitBid`). Expected amount equality, not
  greater-or-equal. Overpayment must fail, not be kept.
- Bond formula is fixed: `max(amount / 10, 1 GNOT in ugnot)`. One active bid
  per freelancer per job. Client may not bid on own job. Zero arbiter and
  `arbiter == client` rejected at post time.
- Accept-time arbiter check: reject acceptance when `arbiter == winning
  freelancer` (BENCH.md section 9). This must be enforced in `AcceptBid`
  even though disputes are out of scope, otherwise a later dispute step
  inherits a conflicted arbiter.
- Delivery deadline set at accept time:
  `DeliveryDeadline = currentHeight + deliveryWindowBlocks`.
- Storage bounds (initial values, tighten only with justification):
  title <= 128 chars, descriptionHash is 64-char lowercase hex, skills <= 256
  chars, planHash 64-char lowercase hex, windows > 0 and <= 100000 blocks,
  budget > 0 and <= 1e15 ugnot, pagination limit 1..100, offset >= 0.
- Gas: keep `AcceptBid` refund loop bounded. Losing-bid count per job is
  naturally bounded by test and review; document the bound. If unbounded
  iteration is a review concern, note it as a risk for the later
  production-hardening pass, do not redesign pagination in this step.

### Accounting invariants (from BENCH.md section 8, enforced now)

1. Escrow for every `Open` or `Assigned` job remains in the realm until
   release, refund, or resolution. (Release/resolution paths land later;
   this step enforces custody plus the cancel refund.)
2. Active bid bonds remain in the realm until the bid is withdrawn, rejected,
   or settled.
3. A job releases escrow only once. `CancelJob` on a non-`Open` job panics;
   double-cancel panics.
4. A bond is refunded, forfeited, or returned only once. Bid state machine
   guarantees single exit from `Active`.
5. After every test scenario assert:
   - `realm balance >= sum(open + assigned escrow) + sum(active + accepted bonds)`
   - No `Completed` job without a work record (vacuous in this step: no
     `Completed` state reachable yet; the assertion helper is introduced now
     and must pass trivially).
   - No bid is both `Accepted` and refunded.

## Atomic specs

### Spec RB-001: Realm package scaffold and canonical types

- Objective: create a compilable `realm/` package with `gnomod.toml`,
  canonical state types from BENCH.md section 6, and storage roots, with no
  financial logic yet. Later specs build only on these types.
- Acceptance criteria:
  - `realm/gnomod.toml` exists with a `gno.land/r/.../bench`-shaped module
    path using a placeholder owner (real deployer address filled at deploy
    step, not now) and Gno version 1.8.0.
  - `realm/bench.gno` (or `types.gno` + `state.gno` if the implementer splits
    for readability) defines `JobState` (all 7 states), `BidState` (all 4
    states), `Job`, `Bid`, `WorkRecord` structs exactly as BENCH.md section 6,
    plus monotonic `nextJobID` / `nextBidID` counters and map/slice roots
    (`jobs`, `bids`, `bidsByJob` index or equivalent).
  - Full state enums and `WorkRecord` are defined now even though only a
    subset of transitions is implemented, so later specs do not rename types.
  - `gno lint`-clean (or `gno build ./realm/...` passes if lint is
    unavailable in v1.8.0). No payable logic yet.
- Affected components/files:
  - New: `realm/gnomod.toml`, `realm/bench.gno` (types + storage roots).
  - Optional split: `realm/types.gno`, `realm/state.gno`.
- Contracts/interfaces:
  - Struct shapes frozen per BENCH.md section 6. Field names and types must
    match the spec so the later TypeScript ABCI reader and `Render` pages
    need no migration.
- Guardrails:
  - Unexported storage; no exported pointers. No logic beyond struct/enum
    definitions and storage init.
  - Heights as `int64`, money as `int64` ugnot.
- Dependencies: none. Blocks RB-002, RB-003, RB-004, RB-005.

### Spec RB-002: PostJob and CancelJob with escrow custody

- Objective: clients can post a funded job and cancel it while still open,
  with exact-amount escrow custody.
- Acceptance criteria:
  - `PostJob(cur realm, title, descriptionHash, skills string, budget,
    bidWindowBlocks, deliveryWindowBlocks, reviewWindowBlocks int64,
    arbiter address) int`:
    - Payable. Attached coins must equal `budget` exactly; wrong amount
      panics with no state change.
    - Rejects: empty title, empty descriptionHash, non-64-hex descriptionHash,
      budget <= 0, any window <= 0, zero arbiter, `arbiter == client`
      (client derived from chain context, not a parameter).
    - Sets `Escrow = budget`, `BidDeadlineHeight = height + bidWindowBlocks`,
      state `Open`, `CreatedHeight = height`. Returns new job ID.
    - Emits a job-posted event.
  - `CancelJob(cur realm, jobID int)`:
    - Client only. Job must be `Open`. Any bids present must all still be
      `Active` (guaranteed in this step since accept is the only bid exit
      besides withdraw; see RB-004 interaction).
    - Refunds full escrow to the client via the banker API, sets state
      `Cancelled`. Cancelling also refunds every `Active` bond on that job
      and marks those bids `Rejected` (prevents locked bonds on a dead job).
    - Double-cancel panics. Non-client call panics. Cancelling an `Assigned`
      job panics (no such path in this step, but the guard must exist).
  - Tests (in RB-005 file, listed here for traceability): exact escrow ok;
    wrong amount; zero budget; empty title/hash; bad arbiter (zero and
    self); cancel refund; double-cancel; non-client cancel; cancel refunds
    active bonds.
- Affected components/files:
  - New: `realm/job.gno` (or extend `bench.gno`).
  - Storage: `jobs` map, `nextJobID`, escrow bookkeeping.
- Contracts/interfaces:
  - Signature matches BENCH.md section 7 exactly. Returns job ID int.
  - Coin denom is `ugnot`.
- Guardrails:
  - Payable guard `cur.Previous().IsUserCall()` (verify against v1.8.0) on
    `PostJob`. Coin verification before state mutation.
    Checks-effects-interactions on `CancelJob` (mark `Cancelled`/bids first,
    then send). Banker API verified, not guessed.
- Dependencies: RB-001. Blocks RB-004 (accept needs open jobs), RB-005.

### Spec RB-003: SubmitBid and WithdrawBid with bond custody

- Objective: freelancers can stake a bond bid and withdraw it while the job
  is still open, with exact-bond custody and one-active-bid-per-freelancer.
- Acceptance criteria:
  - `SubmitBid(cur realm, jobID int, amount int64, planHash string) int`:
    - Payable. Job must exist, be `Open`, and current height must be
      strictly before `BidDeadlineHeight`.
    - Caller must not be the job client (derived from context).
    - One active bid per (job, freelancer): second active bid panics.
    - `amount > 0`; `planHash` 64-char lowercase hex, non-empty.
    - Required bond `= max(amount / 10, 1000000)`. Attached coins must equal
      the bond exactly; wrong bond panics with no state change.
    - Stores bid as `Active` with `CreatedHeight`. Returns bid ID. Emits
      bid-submitted event.
  - `WithdrawBid(cur realm, bidID int)`:
    - Freelancer (bid owner) only. Bid must be `Active`, job must still be
      `Open`.
    - Refunds full bond via banker API, marks bid `Withdrawn`. Double
      withdraw panics. Withdraw after accept panics.
  - Tests (in RB-005 file): correct bond; wrong bond; duplicate active bid;
    client self-bid; bid after deadline; bid on missing/cancelled job;
    withdraw refund; double withdraw; non-owner withdraw.
- Affected components/files:
  - New: `realm/bid.gno`.
  - Storage: `bids` map, `bidsByJob` index, `nextBidID`, bond bookkeeping.
- Contracts/interfaces:
  - Signatures match BENCH.md section 7. Returns bid ID int.
- Guardrails:
  - Payable guard on `SubmitBid` same as RB-002. Coin check before state
    change. Checks-effects-interactions on withdraw. No bid-amount escrow:
    only the bond is locked at bid time (escrow stays client-funded).
- Dependencies: RB-001, RB-002 (needs jobs). Blocks RB-004, RB-005.

### Spec RB-004: AcceptBid with losing-bond refunds and assignment

- Objective: the client accepts exactly one bid, transitioning
  `Open -> Assigned`, settling every losing bond immediately.
- Acceptance criteria:
  - `AcceptBid(cur realm, jobID, bidID int)`:
    - Client only. Job must be `Open`. Bid must be `Active` and `bid.JobID
      == jobID`.
    - Rejects `arbiter == winning freelancer` (conflict guard from
      section 9) with a panic and no state change.
    - Marks winner `Accepted`; marks every other `Active` bid on the job
      `Rejected` and refunds each bond via the banker API.
    - Sets job `Assigned`, `AcceptedBidID = bidID`,
      `DeliveryDeadline = currentHeight + deliveryWindowBlocks`
      (delivery window captured at post time; store it on the job in RB-002
      so RB-004 can use it).
    - Winner bond stays locked in the realm (returned only on later approve
      / timeout / dispute paths, out of scope).
    - Emits bid-accepted event (and losing-bond refund events if the emit
      API supports multiple events per tx).
  - Second `AcceptBid` on the same job panics. Accepting a `Withdrawn` or
    foreign-job bid panics. Non-client accept panics.
  - Tests (in RB-005 file): accept happy path with 2-3 bids; losing refunds
    exact; winner bond retained; `AcceptedBidID` and `DeliveryDeadline`
    correct; double-accept; wrong-job bid; withdrawn-bid accept; arbiter
    conflict rejection; accounting invariant after accept.
- Affected components/files:
  - `realm/bid.gno` and `realm/job.gno` (accept touches both), or new
    `realm/accept.gno` if the implementer prefers.
- Contracts/interfaces:
  - Signature matches BENCH.md section 7. No return value.
- Guardrails:
  - Client-only check from context. State updates (job + all bids) computed
    before any coin send; sends last. Bond refunded exactly once per losing
    bid (state flip before send guarantees it). Refund loop over a bounded
    per-job bid list.
- Dependencies: RB-001, RB-002, RB-003. Blocks RB-005.

### Spec RB-005: Read views (stub scope), unit tests, and local two-key flow

- Objective: make the slice independently verifiable: minimal read views,
  full `_test.gno` coverage of RB-002 through RB-004 plus invariants, and a
  documented `gnodev` two-key walkthrough. This spec is the DoD gate.
- Acceptance criteria:
  - Views (minimal, pagination mandatory):
    - `JobJSON(id int) string`, `JobsJSON(offset, limit int) string`,
      `BidsJSON(jobID int) string` return bounded JSON. `limit` clamped to
      1..100. Out-of-range offset returns empty list, not panic.
    - `ProfileJSON`, `StatsJSON`, `Render` are stubs returning a versioned
      placeholder (for example `{"status":"unimplemented","step":"realm-slice-1"}`)
      so the package API shape exists but no fake data is served. Full
      implementations belong to later blueprints.
  - Tests: one `realm/*_test.gno` file (Gno convention) covering every RB-002
    to RB-004 acceptance bullet, plus:
    - Unauthorized calls for every role-gated function.
    - Double release / double refund attempts (cancel-cancel, withdraw-
      withdraw, accept-accept).
    - `realm balance >= sum(open + assigned escrow) + sum(active + accepted
      bonds)` asserted after every scenario.
    - No `Completed` job without a work record (trivially true; helper
      present for later slices). No bid both `Accepted` and refunded.
  - `gno test ./realm/...` passes from the repo root with
    `export PATH="$PWD/.gno/bin:$PATH"`.
  - Two-key `gnodev` flow documented as a runnable script/section
    (for example `realm/LOCAL-FLOW.md`, git-committable, no secrets):
    client key posts a 20 GNOT job; freelancer A bids 18 GNOT (1.8 bond);
    freelancer B bids 16 GNOT (1.6 bond); client accepts A; B bond refund
    verified; A withdraw correctly fails; balances/invariant checked via
    views. Uses `gnodev ./realm` test keys only.
- Affected components/files:
  - New: `realm/views.gno`, `realm/bench_test.gno` (or split
    `job_test.gno` / `bid_test.gno`), `realm/LOCAL-FLOW.md` (or docs
    section; must not contain secrets).
- Contracts/interfaces:
  - View signatures match BENCH.md section 7 names. Stub bodies clearly
    marked unimplemented.
- Guardrails:
  - No exported pointers in views; copies/JSON only. Bounded output.
    Tests must not hardcode Onyx addresses or key names. No network access
    in tests.
- Dependencies: RB-001 through RB-004. This spec closes the step.

## Execution sequence

1. RB-001 scaffold and types (blocks all others).
2. RB-002 post/cancel escrow (needs RB-001).
3. RB-003 bid/withdraw bonds (needs RB-001 and RB-002; parallelizable with
   RB-002 once the `Job` struct shape is frozen, but sequential is safer for
   a single implementer).
4. RB-004 accept and assignment (needs RB-002 and RB-003).
5. RB-005 views, tests, and `gnodev` flow (needs RB-001 through RB-004; test
   cases should be drafted alongside RB-002 to RB-004, then executed here).

Estimated implementer order for one agent: RB-001, RB-002, RB-003, RB-004,
RB-005. RB-002 and RB-003 test drafting can parallelize.

## Out of scope (explicitly deferred, stubs only)

- Delivery: `SubmitWork`, `ApproveWork`, `RejectWork`. No escrow release and
  no `Submitted -> Completed` path in this step. `WorkRecord` struct defined
  (RB-001) but no records written.
- Timeouts: `ClaimReviewTimeout`, `ClaimAbandonment`. `DeliveryDeadline` and
  review/delivery windows are stored now so later specs can enforce them, but
  no timeout logic executes.
- Disputes: `RaiseDispute`, `ResolveDispute`, `ResolveDisputeTimeout`. Only
  the accept-time arbiter-conflict guard ships now.
- Frontend (TypeScript/Vite/React, Adena, ABCI reads): untouched.
- gnoweb `Render` pages (job board, job detail, profile): stub only.
- `ProfileJSON` / `StatsJSON` full implementations: stubs only.
- Filetests for render/events: deferred to the delivery/dispute slice.
- Onyx deploy, `gnokey` smoke tests, faucet, funding changes: forbidden in
  this step.

## Definition of done (must all hold before any deploy step)

Matches SESSION-START.md implementation-order steps 1-4, scoped to the
job/bid slice:

- [ ] `realm/gnomod.toml` exists; module path is `bench`-shaped and does not
  start with "Gno".
- [ ] Types plus `PostJob`, `CancelJob`, `SubmitBid`, `WithdrawBid`,
  `AcceptBid`, minimal `JobJSON`/`JobsJSON`/`BidsJSON`, and versioned stubs
  for `ProfileJSON`/`StatsJSON`/`Render` are implemented with the exact
  BENCH.md section 7 signatures.
- [ ] `gno test ./realm/...` passes from the repo root (toolchain
  `.gno/bin`, Gno v1.8.0), covering every RB-002 to RB-004 acceptance bullet
  plus double-spend and invariant assertions.
- [ ] A two-key `gnodev ./realm` flow (post, two bids, accept, losing refund,
  failed withdraw) runs locally with test keys and is documented without
  secrets.
- [ ] Accounting invariants (section above) hold after every test scenario.
- [ ] No delivery, timeout, dispute, frontend, deploy, or `.local` changes in
  the diff. No secrets in code, tests, or docs.
- [ ] Handoff notes the verified banker/coin import path and emit API used,
  so the next blueprint (delivery + timeouts + disputes) can rely on them.

## Open questions and risks

- Banker/coin import path and method names in Gno v1.8.0 must be verified
  against the local toolchain; BENCH.md section 9 flags this explicitly.
  Owner: implementer, during RB-002. Mitigation: read stdlib from `.gno`
  before writing payable code.
- `cur` context API shape (`cur.IsCurrent()`, `cur.Previous().IsUserCall()`
  vs `IsUser()`, `Address()`) must be verified the same way. A wrong guard
  breaks every payable function.
- Refund-loop gas on jobs with many losing bids: acceptable for the slice;
  revisit bounds or pull-payment if load testing later shows a problem.
- `gnodev` multi-key ergonomics (two freelancers plus a client): confirm the
  local key setup supports three identities; two keys minimum per DoD, three
  preferred for the full accept scenario.
- Placeholder realm path in `gnomod.toml` will need the real deployer
  address at deploy time; track as a deploy-step task, not this step.

## Implementation record (2026-12-01)

RB-001 through RB-005 are implemented in `realm/` and verified on a local
`gnodev` chain. `docs/BENCH.md` remains the source of truth; this section
records the verified APIs and the places where the build deviates from the
plan wording above.

### Verified Gno v1.8.0 APIs

- Guards: `cur.IsCurrent()`, `cur.Previous().IsUserCall()`,
  `cur.Previous().Address()`. `unsafe.OriginSend()` is read only after the
  user-call guard.
- Coins: `chain.Coins`; `banker.NewBanker(banker.BankerTypeRealmSend, cur)`
  with `.SendCoins(from, to, coins)`; reads through
  `banker.NewReadonlyBanker().GetCoin(addr, "ugnot")`.
  `NewBanker(BankerTypeReadonly, ...)` panics by design.
- Events: `chain.Emit(typ string, attrs ...string)`.
- Height: `chain/runtime.ChainHeight()`.
- Tests: `testing.SetRealm`, `SetOriginSend`, `SetHeight`, `IssueCoins`,
  `NewUserRealm`, `NewCodeRealm`.

### Deviations from this document

- `realm/gnomod.toml` uses `gno = "0.9"`. In v1.8.0 that key is the language
  version, and every v1.8.0 stdlib `gnomod.toml` uses `0.9`; the toolchain is
  still Gno v1.8.0. RB-001's "Gno version 1.8.0" is read as the toolchain.
- Tests run from `realm/` with `gno test .`. There is no repository-root
  `gnomod.toml`, so a root-level `gno test ./realm/...` fails with
  `ErrGnoContextNotFound`.
- `BidsJSON(jobID, offset, limit int)` per amendment C3, not the
  single-argument form written in RB-005.
- `Job.DeliveryWindowBlocks` per amendment C1; `CancelJob` refunds active
  bonds per amendment C2.
- The local flow uses three keys (client, freelancer, arbiter) instead of the
  two-key minimum, because the losing-refund scenario needs a second bidder.
- Crossing-function panics in tests are caught with `revive()`, not
  `defer`/`recover()`. The VM routes a panic crossing a realm boundary to
  `revive`; `recover` does not see it. `revive` does not roll back writes, so
  every guarded function must panic before mutating state.

### Definition of done

- [x] `realm/gnomod.toml` exists; module path is `bench`-shaped and does not
  start with "Gno".
- [x] Types plus `PostJob`, `CancelJob`, `SubmitBid`, `WithdrawBid`,
  `AcceptBid`, `JobJSON`/`JobsJSON`/`BidsJSON`, and versioned stubs for
  `ProfileJSON`/`StatsJSON`/`Render` are implemented against BENCH.md
  section 7 (with C1-C3).
- [x] `gno test .` and `gno lint .` pass from `realm/` with the v1.8.0
  toolchain, covering every RB-002 to RB-004 acceptance bullet plus
  double-release and invariant assertions.
- [x] A three-key `gnodev` flow (post, two bids, accept, losing refund,
  failed withdraw, cancel with bond refund, authorization failure) ran
  locally and is documented in `realm/LOCAL-FLOW.md` without secrets.
- [x] Accounting invariants hold after every test and after every flow step.
- [x] No delivery, timeout, dispute, frontend, deploy, or `.local` changes in
  the diff. No secrets in code, tests, or docs.

## Implementation record (2026-12-02): delivery, timeouts and disputes

RB-006 through RB-011 are implemented on top of the committed job and bid
slice. `docs/BENCH.md` remains the source of truth; amendments C5 through C11
record the spec changes made before code. Nothing is deployed.

### Delivered

- `types.gno`: `Job.SubmittedHeight`, `Job.DeliverableHash`,
  `Job.DisputeReasonHash`, `WorkRecord.Late`.
- `state.gno`: `reviewDeadline`, `submittedLate`, `splitEscrow`,
  `isCustodyJobState`, `acceptedBid`, `boolString`.
- `delivery.gno`: `SubmitWork`, `ApproveWork`, `ClaimReviewTimeout`,
  `ClaimAbandonment`, shared `settleWork` and `recordWork`.
- `dispute.gno`: `RejectWork`, `RaiseDispute`, `ResolveDispute`,
  `ResolveDisputeTimeout`.
- `views.gno`: `ProfileJSON(addr, offset, limit)` with a `role` field;
  `JobJSON` gained the delivery and dispute fields.
- `bid.gno`: `SubmitBid` rejects `amount > job.Budget`; `AcceptBid` re-checks
  the cap before assignment.
- `delivery_test.gno`, `dispute_test.gno`: 15 additional tests covering every
  new transition, role, deadline boundary, double-settlement guard, split
  arithmetic and the accounting invariant.

### Decisions and deviations

- C5-C11 are applied exactly as written in `docs/BENCH.md`.
- Approval pays the accepted bid amount, refunds the escrow remainder to the
  client, and returns the bond to the freelancer (C7).
- An assigned or submitted job that enters dispute uses the job's
  `ReviewWindowBlocks` as the arbiter window. `ResolveDispute` is legal while
  `height < DisputeDeadline`; `ResolveDisputeTimeout` is legal at
  `height >= DisputeDeadline`, so the two paths never overlap.
- `splitEscrow` multiplies whole and remainder parts separately, so a
  10000-bps split at `MaxBudget` does not overflow `int64`.
- An abandoned job writes a work record with outcome `abandoned` and amount
  0, so `Completed` and `Abandoned` both leave a portable record.
- `ResolveDispute` and `ResolveDisputeTimeout` emit the shared
  `JobCompleted` event first and their dispute-specific event second. Coin
  sends happen after all state and work-record writes.
- Tests are split by concern: `delivery_test.gno` for submission, approval,
  timeout, abandonment and profiles; `dispute_test.gno` for rejection,
  raising, arbiter splits and timeout resolution.

### Verified

From `realm/` with `GNOROOT` pointed at a v1.8.0 stdlib tree:

- `gno test -v .`: 22 tests pass, including the 7 from RB-005.
- `gno lint .`: clean.
- `gno fmt -diff .`: no diff.
- Local `gnodev` flow: post, bid, accept, submit, approve (18 GNOT payout plus
  2 GNOT refund plus 1.8 GNOT bond); review timeout after a 3-block window;
  abandonment after a 1-block delivery window; rejection and a 60/40 arbiter
  resolution (12 GNOT client, 8 GNOT freelancer, 1.8 GNOT bond). The realm
  balance was zero after every settlement and the final `ProfileJSON` showed
  all four outcomes. Steps are in `realm/LOCAL-FLOW.md`.

### Definition of done

- [x] Every function in BENCH.md section 7 is implemented, including
  `ProfileJSON`. `StatsJSON` remains the versioned stub; `Render` is
  implemented in `realm/render.gno` (see `docs/FRONTEND.md`).
- [x] Every new transition has a caller-role test, a wrong-state test, a
  deadline-boundary test and a double-settlement test where applicable.
- [x] Settlement transfers match the escrow and bond rules exactly, and the
  post-settlement realm balance is zero in unit tests and on `gnodev`.
- [x] Work records are written once per settled job and are visible through
  `ProfileJSON` with the correct role and outcome.
- [x] `gno test .`, `gno lint .` and `gno fmt -diff .` pass from `realm/`.
- [x] No frontend, deploy or `.local` changes. No secrets in code, tests or
  docs.

### Risks still open

- F2: `AcceptBid` refund-loop gas is bounded only by the per-job bid list.
- F3: accepting a bid after `BidDeadlineHeight` is still allowed. The
  delivery slice does not change it; decide before the production-hardening
  pass.
- F9: late submission can defeat abandonment. Once the freelancer submits
  after `DeliveryDeadline`, the job leaves `Assigned`, so the client can no
  longer claim abandonment. If the client stays silent, the freelancer can
  claim the review timeout. This follows the approved spec but weakens the
  delivery deadline; decide in production hardening.
- F10: `ProfileJSON` counts `total` by scanning all jobs, so its cost grows
  with the job count. A per-address work-record index is the scalable design.
- Large job and profile pages remain expensive to render because each record
  costs several million gas. The views cap at 100 items; the frontend should
  request small pages.
