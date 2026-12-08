# REALM-ARCH - Architecture review of REALM-BLUEPRINT

Review date: 2026-12-01.
Reviewer: Architecture Strategy (system-level review only).
Artifact under review: `docs/REALM-BLUEPRINT.md` (RB-001 to RB-005).
Cross-checked against: `docs/BENCH.md` (sections 6-9), `docs/SESSION-START.md`,
`docs/T-0044.md`.

## Verdict: CONDITIONAL APPROVAL

The blueprint is architecturally sound for its slice: correct state-machine
subset, correct custody model, correct role derivation, heights not
timestamps, checks-effects-interactions, and it correctly flags the banker
API as a verify-before-code gate. Four conditions must be cleared before
implementation starts; all four are cheap now and expensive or impossible
after deploy. No condition requires redesigning the slice.

## Conflicts found

### C1 (blocking) - Job struct is missing the delivery window field it needs

RB-004 sets `DeliveryDeadline = currentHeight + deliveryWindowBlocks` and
explicitly says "delivery window captured at post time; store it on the job
in RB-002". But BENCH.md section 6 `Job` has no `DeliveryWindowBlocks`
field, and RB-001 freezes struct shapes "exactly as BENCH.md section 6".
As written, RB-002 cannot store the window without breaking RB-001's freeze,
or RB-004 cannot compute the deadline without it.

Resolution: amend BENCH.md section 6 first to add
`DeliveryWindowBlocks int64` to `Job`, then implement RB-001 against the
amended struct. BENCH.md is still pre-code, so this is a reversible spec
edit today. After Onyx deploy it becomes a one-way door (stored state uses
field layout). Since spec changes should be append-only in spirit, record
the amendment in BENCH.md with a dated note rather than silently editing.

### C2 (blocking) - CancelJob bid guard is wrong, and the cancel-refund is an unrecorded BENCH.md deviation

Two related defects in RB-002:

1. "Any bids present must all still be `Active`" cannot be a guard. A
   freelancer may `WithdrawBid`, then the client cancels; `Withdrawn` bids
   legitimately coexist with cancel. As written the guard panics on a legal
   state. Cancel must refund only `Active` bids and leave `Withdrawn` (and
   later terminal) bids untouched.

2. The cancel-refunds-bonds extension is correct engineering but is not in
   BENCH.md section 7 `CancelJob` ("Client only. Job must be `Open`. Refund
   escrow"). Without it, BENCH.md as written strands bonds forever:
   `WithdrawBid` requires the job to be `Open`, and losing-bond refunds only
   happen in `AcceptBid`, so a cancelled job's active bonds become
   unwithdrawable. The blueprint fixes a real BENCH.md bug, but BENCH.md is
   the declared source of truth and the fix reuses the
   `Active -> Rejected` transition outside its documented meaning
   ("for losing bids when a winner is accepted"). Record both changes in
   BENCH.md (CancelJob behavior, bid transition table) before
   implementing, so the spec stays the source of truth for later slices.

### C3 (blocking) - BidsJSON(jobID) violates the blueprint's own pagination NFR

The blueprint mandates "pagination mandatory on list views" and BENCH.md
section 12 mandates "paginate all lists, cap the output size". But
`BidsJSON(jobID int)` has no offset/limit: bids on a long-lived `Open` job
grow without bound (withdrawn bids accumulate). This is an unbounded-output
view. Because view signatures freeze at deploy (frontend, gnoweb, ABCI
consumers), the shape must be decided before RB-001/RB-005, not hardened
later. Either:

- amend to `BidsJSON(jobID, offset, limit int) string` with the same
  1..100 clamp as `JobsJSON` (recommended, consistent), or
- keep the signature and hard-cap output to the most recent N bids,
  documented as a deliberate cap.

Pick one and record it in BENCH.md section 7 now.

### C4 (non-blocking condition) - `gno test` feasibility for payable/coin paths is unverified

The DoD requires `gno test ./realm/...` covering "every RB-002 to RB-004
acceptance bullet" including attached-coin equality, banker refunds, and
the realm-balance invariant. Realm crossing functions take a `cur realm`
context that ordinary `_test.gno` code may not be able to construct, and
banker calls may not function under the unit-test machine. Binary-string
inspection of the local v1.8.0 toolchain shows a test execution context
exists (`gnovm/tests/stdlibs/chain/runtime.TestExecContext` with
`MarkOriginSendObserved`), which is promising but not proof that
`_test.gno` files can drive payable paths.

Required action before RB-005 is finalized: spike one trivial payable
function under `gno test`. If coin paths are not unit-testable, restate the
DoD as: state-machine, role, and validation assertions in `_test.gno`;
coin-custody and invariant assertions in the `gnodev` two/three-key flow
(and later filetests). The verification intent is preserved; only the
mechanism may change.

## Banker and context API verification (flagged risk, evidence gathered)

The blueprint's biggest flagged assumption - Gno v1.8.0 banker/coin and
realm-context API - was probed three ways:

- DeepWiki interrogation of `gnolang/gno` returned the older package-level
  surface (`std.PreviousRealm().IsUser()`, `std.ChainHeight()`,
  `std.OriginSend()`, `std.NewBanker(std.BankerTypeRealmSend)`) and claimed
  no `cur` parameter exists. DeepWiki indexes an older or partial snapshot;
  do not treat this as authoritative for v1.8.0.
- String inspection of the local `.gno/bin/gno` v1.8.0 binary found:
  `IsUserCall() bool` (interface method), `std.ChainHeight`,
  `std.CurrentRealm`, `std.OriginCaller`, `std.GetOrigSend`,
  `std.GetCallerAt`, `chain/banker.BankerTypeRealmSend`,
  `BankerTypeOriginSend`, `MarkOriginSendObserved`. This is consistent with
  the modern explicit-realm-context API that BENCH.md section 9 assumes
  (`cur.IsCurrent()`, `cur.Previous().IsUserCall()`,
  `cur.Previous().Address()`), and inconsistent with DeepWiki's answer.
- No local stdlib source tree exists (only stripped binaries), so exact
  signatures cannot be read offline from this repo.

Conclusion: the blueprint's guardrail "verify against the local toolchain,
do not guess from memory" is mandatory and must remain a hard gate at
RB-002. Note in particular that the DeepWiki answer and the binary strings
disagree on naming (`std.OriginSend` vs `std.GetOrigSend`), which is
exactly the class of drift the guardrail exists to catch. The handoff must
record the verified import paths and method names (DoD already requires
this). The blueprint's fallback - record the actual API, do not build a
custom ledger - is the right call; a bespoke ledger would be a one-way
architectural door and is correctly forbidden.

## One-way doors

Ordered by blast radius. All become irreversible at Onyx deploy; most
become effectively irreversible as soon as state is written under them.

1. Realm path (`gno.land/r/<deployer>/bench`). Bound to the deployer
   address, accumulates state, and is embedded in README, gnoweb links,
   frontend env (`VITE_REALM_PATH`) and the demo video. The placeholder in
   `gnomod.toml` is fine for this step; the final path is a deploy-step
   decision tracked by the blueprint. Correct handling.
2. Public function signatures (PostJob, CancelJob, SubmitBid, WithdrawBid,
   AcceptBid, all JSON views, Render). Frozen API for Adena calls and ABCI
   reads after deploy. The blueprint pins them to BENCH.md section 7 -
   good - but see C3 for the one signature that must change first.
3. Struct field names, types, and enum constant order (Job, Bid,
   WorkRecord, JobState/BidState iota values). Stored ints and realm state
   keys are laid out by these. Reordering a JobState constant after state
   exists silently corrupts every stored job. RB-001's "define all enum
   values now even though only a subset is implemented" is the correct
   one-way-door discipline. The C1 field addition is the only permitted
   change window.
4. Storage root variable names and shapes (`jobs`, `bids`, `bidsByJob`,
   `nextJobID`, `nextBidID`). Realm state keys derive from them; renames
   after deploy require manual state migration. RB-001's "or equivalent"
   latitude for the bid index is fine pre-deploy but the implementer must
   commit to one layout in RB-001 and document it.
5. Event names and attribute schemas. The off-chain frontend (no event
   subscription, 5-second polling today, but any future indexer) keys off
   them. Deciding event names in this slice and keeping them stable is
   cheap now.
6. Economic parameters: bond formula `max(amount / 10, 1e6 ugnot)`, ugnot
   denomination, exact-amount (not greater-or-equal) payment semantics.
   Changing these after real users stake is contentious and effectively
   irreversible reputationally. The blueprint freezes all three
   correctly.
7. Error semantics (which invalid inputs panic). Softer door: the frontend
   UX will depend on failure modes; keep panics enumerated in tests now.

Not one-way (correctly kept reversible): storage-bound constants
(title/skills/window/pagination caps) can be tightened or loosened before
deploy; the two-key vs three-key local flow; stub view bodies; test file
organization.

## NFR verdict

- Bounded strings and amounts: PASS. Title 128, descriptionHash/planHash
  64 lowercase hex, skills 256, budget 1..1e15 ugnot, windows 1..100000
  blocks, pagination 1..100. All enforced at entry points.
- Heights not timestamps: PASS. All deadlines are int64 block heights;
  `DeliveryDeadline` set at accept; no timestamp API appears anywhere.
- No exported pointers or callbacks: PASS. Unexported storage, JSON/copy
  getters, no caller-supplied callbacks; RB-005 re-asserts it for views.
- Checks-effects-interactions: PASS. Coin verification before state
  change on payable entry points; state flips before sends in
  CancelJob, WithdrawBid, AcceptBid; no state change after a send.
- Gas boundedness: PASS WITH NOTE. The AcceptBid losing-bond refund loop
  iterates all active bids on a job, unbounded in principle. The blueprint
  documents this and explicitly defers load-based redesign, which is the
  right scope call for a hackathon slice. Follow-up F2 below.
- Pagination: FAIL on one surface - `BidsJSON(jobID)` (C3). `JobsJSON` is
  correctly paginated; out-of-range offset returning an empty list rather
  than panicking is good defensive design.
- Local determinism: PASS. No floats, no wall-clock reads, integer
  division only for the bond.

## Provably local vs cross-module

Local (single `realm/` package, no other realm imports, fully reviewable
in this slice):

- All state transitions, role checks, validation, storage layout.
- Bond and escrow bookkeeping arithmetic.
- All views/stubs and their bounds.

Framework boundary (verified, not trusted):

- Coin custody via the stdlib banker (escrow in, refunds out). The only
  value-leaving-the-realm surface in this slice: CancelJob escrow refund,
  CancelJob bond refunds, WithdrawBid bond refund, AcceptBid losing-bond
  refunds. All gated by the invariant `realm balance >= sum(open +
  assigned escrow) + sum(active + accepted bonds)` after every scenario.
- Caller identity, chain height, and attached coins via the realm context.
- Event emission.

Cross-module: none. No other realm is imported, no cross-realm reads, no
external packages. Future cross-module surface (other realms reading work
records) only materializes with `WorkRecord` writes, which are out of
scope. This slice cannot introduce a cross-module conflict.

## Risks and follow-ups

- F1 (from C1/C2/C3): apply the three BENCH.md amendments (Job delivery
  window field; CancelJob bond refunds plus corrected bid-transition
  table; BidsJSON pagination decision) before RB-001 starts. Owner:
  implementer, first action. Cheap now, one-way after deploy.
- F2: AcceptBid refund-loop gas ceiling. Keep the documented bound; before
  the production-hardening pass, decide between a max-bids-per-job
  constant or a pull-payment refund pattern. Do not redesign now.
  Resolved 2026-12-08: `MaxBidsPerJob = 50` is enforced in `SubmitBid`.
- F3: Accept-after-bid-deadline is unspecified in both BENCH.md and the
  blueprint: nothing forbids `AcceptBid` after `BidDeadlineHeight` passes.
  This is consistent between the two docs (no conflict) but it is a live
  product question the delivery/disputes blueprint will inherit. Answer it
  before that slice, not silently in code.
  Decided 2026-12-08: acceptance after the deadline is allowed by design. The
  deadline gates new bids only. `TestBidLimitAndLateAccept` documents it.
- F4: `gnodev` identity count. SESSION-START says "two-key"; the losing
  refund scenario needs three identities (client, bidder A, bidder B). The
  blueprint already flags this. Recommend treating three keys as the real
  DoD for the flow and two keys as the minimum fallback.
- F5: Enum and storage-root freeze documentation. RB-001 should record,
  in a code comment, that JobState/BidState iota ordering and storage root
  names are frozen at deploy; this prevents a later contributor from
  "tidying" them into a migration nightmare.
- F6: JobsJSON ordering is unspecified. Specify newest-first (descending
  job ID) in this slice so the frontend and gnoweb stubs agree from day
  one.
- F7: Banker/context API verification remains the top implementation risk
  (see evidence section). The spike should be the first payable code
  written, per the blueprint's own constraint. If `IsUserCall` semantics
  differ from expectations, every payable guard changes - catch it in
  RB-002, not RB-005.
- F8: `SubmitBid` did not cap `amount` at `job.Budget`; BENCH.md section 7
  only required `amount > 0`. A bid above escrow would have left the realm
  short when the delivery slice paid it out. Resolved on 2026-12-02 by
  amendment C8: `SubmitBid` rejects `amount > job.Budget`, and `AcceptBid`
  re-checks the cap before assigning.
- F9: late submission can defeat abandonment. `SubmitWork` accepts work after
  `DeliveryDeadline`, while `ClaimAbandonment` requires the job to still be
  `Assigned`. A freelancer who submits after the deadline but before the
  client claims abandonment moves the job to `Submitted`, and can later claim
  the review timeout if the client stays silent. This follows the approved
  spec ("late submission is allowed") and does not break custody, but it
  weakens the deadline. Production-hardening options: reject late work, cap
  the late window, or allow abandonment after a late submission. Not changed
  in this slice.
  Decided 2026-12-08: keep late submission allowed, as the spec says. Lateness
  is recorded and visible on the work record, and the client can still claim
  abandonment until the submission lands.
- F10: `ProfileJSON` computes `total` by scanning every job, so its cost grows
  with the total job count, not with the caller's records. This is acceptable
  for the hackathon and for current page sizes, but a per-address work-record
  index would be the scalable design.
  Resolved 2026-12-08: `ProfileJSON` now reads a per-address work-record index
  (`workIDsByAddress`) and returns lifetime aggregates from `ProfileAgg`, so
  its cost is proportional to the caller's own records. `StatsJSON` is also
  implemented from incremental counters instead of a job scan.

Status after RB-011 (2026-12-02): F1 applied in `docs/BENCH.md`; F4 resolved
with a three-key flow; F6 implemented as newest-first `JobsJSON`; F7 resolved
by the verified API list in `docs/REALM-BLUEPRINT.md`; F8 resolved by C8.
F2, F3 and F9 are resolved or decided as of 2026-12-08 (see their entries).
Delivery,
timeout and dispute settlement are implemented and covered by tests and the
local flow.

## Approval gate summary

Implementation may proceed once C1, C2, and C3 are resolved by BENCH.md
amendments (spec edits, no code). C4 is resolved by the RB-005-time spike;
it may adjust the test mechanism but not the verification intent. No
rejection-level architectural conflict exists: the state model, custody
invariants, role derivation, and one-way-door discipline in the blueprint
are all consistent with BENCH.md sections 6-9 once the three spec
amendments land.
