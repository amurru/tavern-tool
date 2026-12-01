# DELIVERY-BLUEPRINT - settlement, timeouts and disputes

Status: approved by the 2026-12-02 "proceed" instruction. Implements the rest
of `docs/BENCH.md` section 7 on top of the committed job and bid slice.

Source of truth: `docs/BENCH.md`, including amendments C1-C11. This document
maps decisions and tests to specs RB-006 to RB-011. Where BENCH.md is silent,
the decision is recorded here and added to BENCH.md as an amendment.

## Scope

In:

- `SubmitWork`, `ApproveWork`, `RejectWork`, `ClaimReviewTimeout`,
  `ClaimAbandonment`.
- `RaiseDispute`, `ResolveDispute`, `ResolveDisputeTimeout`.
- Work records and a paginated `ProfileJSON`.
- Unit tests for every transition, role, deadline, double-release and
  accounting invariant.
- A local `gnodev` flow that runs approval, timeout and dispute settlement.

Out:

- gnoweb `Render`, `StatsJSON` full implementation.
- TypeScript frontend.
- Onyx deploy.

## Decisions resolved before code

- D1 (C5): review and dispute deadlines both use the job's
  `ReviewWindowBlocks`. A bidder sees the arbitration window before bidding,
  so no separate dispute-window parameter is needed. `Job` gains
  `SubmittedHeight`, `DeliverableHash`, `DisputeReasonHash`.
- D2 (C6): lateness is measured at submit time and stored on the work record
  as `Late bool`. No outcome string parsing.
- D3 (C7): approval pays the accepted bid amount, not the whole budget.
  `escrow - amount` returns to the client. This matches the demo ("A receives
  18 GNOT" on a 20 GNOT job) and prevents the realm from keeping a silent
  spread.
- D4 (C8): bids above `job.Budget` are rejected at `SubmitBid` and re-checked
  at `AcceptBid`. Closes F8.
- D5 (C9): deliverable and reason hashes use the same 64-character lowercase
  hex bound as every other hash.
- D6 (C10): `ProfileJSON(addr, offset, limit)` is paginated and newest first.
- D7 (C11): an accepted bond is custody only while the job is `Assigned`,
  `Submitted` or `Disputed`. Settlement returns or forfeits it exactly once.
- D8: `ResolveDispute` rounds the client share down and gives the remainder
  to the freelancer, so the two shares always sum to escrow exactly.
- D9: basis-point math avoids `int64` overflow by splitting the escrow into
  whole and remainder parts before multiplying.
- D10: `ResolveDispute` is legal while `height < DisputeDeadline`; the timeout
  path is legal at `height >= DisputeDeadline`. No gap, no overlap.
- D11: work record `Amount` is what the freelancer received from escrow,
  excluding the bond. Abandonment records 0.
- D12: every settlement function updates job and work-record state before any
  coin send, then emits the shared `JobCompleted` or `JobAbandoned` event,
  then sends. Dispute-specific events (`DisputeResolved`,
  `DisputeTimeoutResolved`) follow the sends. A failed send aborts the whole
  transaction.

## Spec RB-006: state and settlement helpers

- Objective: extend the frozen types and add shared settlement primitives
  without changing any deployed semantics. Nothing is deployed yet.
- Changes:
  - `types.gno`: `Job.SubmittedHeight`, `Job.DeliverableHash`,
    `Job.DisputeReasonHash`, `WorkRecord.Late`.
  - `state.gno`: `reviewDeadline(job)`, `splitEscrow(escrow, bps)` and
    `isCustodyJobState(state)`.
  - `payments.gno`: no change; settlement still uses `sendUgnot`.
- Guards:
  - `splitEscrow` must be exact for any escrow in `1..MaxBudget` and any
    `bps` in `0..10000`.
  - No new exported pointers.

## Spec RB-007: SubmitWork and ApproveWork

- `SubmitWork`: accepted freelancer, `Assigned` only, 64-hex deliverable,
  store `SubmittedHeight` and `DeliverableHash`, state `Submitted`. Late work
  is accepted.
- `ApproveWork`: client, `Submitted` only. Payout is the accepted bid amount,
  remainder to the client, bond to the freelancer. State `Completed`, work
  record outcome `completed`, `Late` from submit height.
- Tests:
  - wrong caller, empty hash, bad hash, submit before assignment, double
    submit.
  - approve before submit, non-client approve, double approve.
  - exact balances for freelancer, client and realm.
  - work record fields, including late and on-time.
  - accounting invariant after each scenario.

## Spec RB-008: Review timeout and abandonment

- `ClaimReviewTimeout`: accepted freelancer, `Submitted`, at or after
  `SubmittedHeight + ReviewWindowBlocks`. Same settlement as approval,
  outcome `completed_by_timeout`.
- `ClaimAbandonment`: client, `Assigned`, at or after `DeliveryDeadline`.
  Client gets escrow and bond, job `Abandoned`, work record outcome
  `abandoned` with amount 0.
- Tests:
  - one block before and exactly at each deadline.
  - wrong caller, double claim, claim in the wrong state.
  - approve after a timeout claim fails.
  - abandonment after submit fails.
  - balances and work record for both paths.

## Spec RB-009: disputes and arbiter resolution

- `RejectWork`: client, `Submitted`, 64-hex reason. State `Disputed`,
  reason stored, deadline set.
- `RaiseDispute`: client or accepted freelancer, `Assigned` or `Submitted`,
  64-hex reason. State `Disputed`, deadline set.
- `ResolveDispute`: arbiter, `Disputed`, before deadline, `bps` in 0..10000.
  Split full escrow, bond to freelancer or client, state `Completed`, work
  record outcome `disputed`.
- `ResolveDisputeTimeout`: anyone, at or after deadline. 50/50 split, bond to
  freelancer, outcome `dispute_timeout`.
- Tests:
  - reject and raise authorization, hash validation, wrong state.
  - arbiter-only resolution, before-deadline guard, bps bounds.
  - 0, 5000 and 10000 bps splits, plus a `MaxBudget` case to prove no
    overflow.
  - bond to client and bond to freelancer.
  - timeout fallback before and after the deadline, called by an unrelated
    address.
  - no settle path runs twice.
  - accounting invariant after every scenario.

## Spec RB-010: work records and ProfileJSON

- `ProfileJSON(addr, offset, limit)` returns work records where `addr` is
  client or freelancer, newest first, bounded 1..100, with a `role` field.
- `JobJSON` gains `submittedHeight`, `reviewDeadline`, `deliverableHash`,
  `disputeReasonHash`.
- `StatsJSON` and `Render` stay stubs.
- Tests:
  - empty profile, paging, offset out of range, clamp.
  - both roles visible, role field correct.
  - work record JSON matches the written record.

## Spec RB-011: local flow and docs

- Extend `realm/LOCAL-FLOW.md` with:
  - submit and approve on job 1, including bond return and remainder refund.
  - a tiny-window job that exercises review timeout or abandonment by
    advancing height with a one-ugnot transfer.
  - a dispute resolved by the arbiter at 60/40.
- Run every step against a local `gnodev` with throwaway keys.
- Update the implementation record in `docs/REALM-BLUEPRINT.md` and the risk
  list in `docs/REALM-ARCH.md`.

## Accounting and failure model

- Custody while a job is `Open`: escrow plus active bonds.
- Custody while `Assigned`, `Submitted` or `Disputed`: escrow plus the
  accepted bond.
- Settlement zeroes escrow and moves the bond exactly once.
- Every guard panics before mutation; `revive()` tests therefore do not see
  partial writes.
- Sends happen last. A send failure aborts the whole transaction.

## Open risks carried forward

- F2: refund-loop gas bound for `AcceptBid` remains.
- F3: accepting after the bid deadline remains allowed. This slice does not
  change it.
- Large pages are expensive to render in Gno. `ProfileJSON` and the job views
  cap at 100; the frontend should request small pages.
