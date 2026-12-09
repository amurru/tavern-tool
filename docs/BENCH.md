# Bench - product and implementation spec

Working name: **Bench**. A Gno-native hiring bench for crypto freelancers.

Status: specification plus implemented realm and frontend. The realm covers
jobs, bids, delivery, timeouts and disputes, and exposes gnoweb pages. The
TypeScript frontend is in `web/`. Onyx deploy and the demo video are pending.

Hackathon: Gnome Tavern on DoraHacks, Gno.land. Submissions close 2026-12-18 at 01:00 UTC.

## 1. Problem

Web3 freelancers and indie developers still depend on Web2 marketplaces such as Upwork and Freelancer. Those platforms charge high fees, hold funds, impose slow payouts, restrict accounts and countries, and lock reputation inside the platform. Clients also lack a credible commitment from freelancers, while freelancers lack payment certainty from clients.

## 2. Product thesis

Bench is a two-sided work marketplace where both sides put something at stake:

- The client escrows the job budget in GNOT.
- The freelancer bids a price and locks a refundable commitment bond.
- The client accepts one bid. Losing bonds are refunded immediately.
- The freelancer submits a deliverable hash, such as a repository commit or file hash.
- The client approves. The escrow releases, the bond returns, and a portable work record is written on-chain.
- If the freelancer abandons the job, the bond goes to the client.
- If the client stops responding, the freelancer can claim the escrow after a review timeout.
- If the parties disagree, a named arbiter resolves the split, with a deterministic timeout fallback.

The differentiator is not escrow by itself. The field already has many escrow and bounty builds. The differentiator is the complete two-sided marketplace with staked bids and portable proof of delivery.

## 3. Why Gno

- Native GNOT, no platform custody and no fiat conversion.
- Realm state is public and auditable.
- Work records are composable: other realms can read a freelancer's completed jobs and dispute history.
- Low fees and fast finality on Onyx.
- gnoweb Render provides a useful page even without the TypeScript frontend.

## 4. Scope

### In scope for v1

- Fixed-price, single-milestone jobs.
- Open bids with a commitment bond.
- One named arbiter per job.
- Deliverable hash submission.
- Client approval, client rejection, review timeout claim, delivery abandonment claim.
- Dispute resolution by the named arbiter, with a timeout fallback.
- Public profile derived from work records.
- TypeScript frontend.
- gnoweb pages for the job board, job detail and profile.

### Out of scope for v1

- Chat or messaging.
- Multi-milestone jobs.
- Teams or agencies.
- Fiat payments, cards or bank transfer.
- KYC or identity verification.
- Star ratings or free-text reviews.
- Algorithmic matching or recommendations.
- DAO or jury arbitration.
- Tokens, NFTs or speculative mechanics.

## 5. Roles

- Client: posts jobs, funds escrow, accepts bids, approves or rejects work, can raise a dispute.
- Freelancer: bids with a bond, delivers work, can claim timeouts, can raise a dispute.
- Arbiter: resolves a disputed job within a bounded window.
- Observer: reads public job and profile pages without a wallet.

## 6. State model

Amounts are `int64` ugnot. Addresses use the Gno `address` type. Hashes are lowercase SHA-256 hex strings.

```go
type JobState int

const (
    JobOpen JobState = iota
    JobAssigned
    JobSubmitted
    JobCompleted
    JobDisputed
    JobCancelled
    JobAbandoned
)

type BidState int

const (
    BidActive BidState = iota
    BidAccepted
    BidRejected
    BidWithdrawn
)

type Job struct {
    ID                  int
    Client              address
    Title               string
    DescriptionHash     string
    Skills              string
    Budget              int64
    Escrow              int64
    BidDeadlineHeight   int64
    DeliveryDeadline    int64
    DeliveryWindowBlocks int64
    ReviewWindowBlocks  int64
    SubmittedHeight     int64
    DeliverableHash     string
    Arbiter             address
    State               JobState
    AcceptedBidID       int
    CreatedHeight       int64
    DisputeDeadline     int64
    DisputeReasonHash   string
}

type Bid struct {
    ID            int
    JobID         int
    Freelancer    address
    Amount        int64
    Bond          int64
    PlanHash      string
    State         BidState
    CreatedHeight int64
}

type WorkRecord struct {
    JobID           int
    Client          address
    Freelancer      address
    Amount          int64
    DeliverableHash string
    CompletedHeight int64
    Outcome         string
    Late            bool
}
```

> Amendment 2026-12-01 (pre-code, reversible): `Job.DeliveryWindowBlocks`
> added. `AcceptBid` needs the delivery window captured at post time to set
> `DeliveryDeadline = currentHeight + deliveryWindowBlocks`, and storing the
> window keeps the deadline derivable from state. This field is frozen once
> the realm is deployed on Onyx.

### State transitions

Job:

- `Open -> Assigned` when the client accepts an active bid.
- `Open -> Cancelled` when the client cancels before accepting a bid.
- `Assigned -> Submitted` when the accepted freelancer submits work.
- `Assigned -> Abandoned` when the client claims abandonment after the delivery deadline.
- `Assigned -> Disputed` when either party raises a dispute before submission.
- `Submitted -> Completed` when the client approves, or when the freelancer claims the review timeout.
- `Submitted -> Disputed` when either party raises a dispute.
- `Disputed -> Completed` when the arbiter resolves, or when the dispute timeout resolves.

Bid:

- `Active -> Accepted` for the winning bid.
- `Active -> Rejected` for losing bids when a winner is accepted, and for every still-active bid when the job is cancelled.
- `Active -> Withdrawn` when the freelancer withdraws before acceptance.

## 7. Functions

All state-changing functions are crossing functions taking `cur realm`. All payable functions must verify the attached coins and must be called only by a user transaction where appropriate.

### Job lifecycle

- `PostJob(cur realm, title, descriptionHash, category, skills string, budget, bidWindowBlocks, deliveryWindowBlocks, reviewWindowBlocks int64, arbiter address) int`
  - Payable. The attached amount must equal `budget`.
  - Reject empty title, empty description hash, budget <= 0, windows <= 0.
  - Reject `arbiter == client` and zero arbiter.
  - Store escrow equal to budget.
- `CancelJob(cur realm, jobID int)`
  - Client only. Job must be `Open`. Refund escrow to the client.
  - Also refund every still-active bid bond on the job and mark those bids
    `Rejected`; `Withdrawn` and other terminal bids are left untouched. This
    prevents bonds from being stranded when the only withdrawal path requires
    the job to remain `Open`.

### Bidding

- `SubmitBid(cur realm, jobID int, amount int64, planHash string) int`
  - Payable. Job must be `Open` and before `BidDeadlineHeight`.
  - Caller must not be the client.
  - One active bid per freelancer per job.
  - `amount` must be greater than 0 and no greater than `job.Budget`.
  - Bond is `max(amount / 10, 1 GNOT)`. The attached amount must equal the bond.
  - Store the bid as `Active`.
- `WithdrawBid(cur realm, bidID int)`
  - Freelancer only. Bid must be `Active` and the job must still be `Open`. Refund the bond.
- `AcceptBid(cur realm, jobID, bidID int)`
  - Client only. Job must be `Open`. Bid must be `Active` and belong to the job.
  - Mark the winning bid `Accepted`, mark all other active bids `Rejected` and refund their bonds.
  - Set the job to `Assigned`, record `AcceptedBidID`, and set `DeliveryDeadline = height + deliveryWindowBlocks`.

### Delivery

- `SubmitWork(cur realm, jobID int, deliverableHash string)`
  - Accepted freelancer only. Job must be `Assigned`.
  - `deliverableHash` must be 64 lowercase hex characters.
  - Store `SubmittedHeight` and `DeliverableHash`, set the job to `Submitted`.
    Late submission is allowed; the work record records whether
    `SubmittedHeight > DeliveryDeadline`.
- `ApproveWork(cur realm, jobID int)`
  - Client only. Job must be `Submitted`.
  - Pay the accepted bid amount from escrow to the freelancer and return the
    escrow remainder, if any, to the client. Return the bond to the
    freelancer. Mark the job `Completed` and write a `WorkRecord` with outcome
    `completed` and `Amount` equal to the amount paid to the freelancer.
- `RejectWork(cur realm, jobID int, reasonHash string)`
  - Client only. Job must be `Submitted`.
  - `reasonHash` must be 64 lowercase hex characters.
  - Store `DisputeReasonHash`, set the job to `Disputed`, and set
    `DisputeDeadline = height + ReviewWindowBlocks`.
- `ClaimReviewTimeout(cur realm, jobID int)`
  - Accepted freelancer only. Job must be `Submitted` and
    `height >= SubmittedHeight + ReviewWindowBlocks`.
  - Settle exactly like `ApproveWork`, with outcome `completed_by_timeout`.
- `ClaimAbandonment(cur realm, jobID int)`
  - Client only. Job must be `Assigned` and `height >= DeliveryDeadline`.
  - Refund escrow to the client, transfer the bond to the client, mark
    `Abandoned`, and write a `WorkRecord` with outcome `abandoned` and
    `Amount` 0.

### Disputes

- `RaiseDispute(cur realm, jobID int, reasonHash string)`
  - Client or accepted freelancer. Job must be `Assigned` or `Submitted`.
  - `reasonHash` must be 64 lowercase hex characters.
  - Store `DisputeReasonHash`, set the job to `Disputed`, and set
    `DisputeDeadline = height + ReviewWindowBlocks`.
- `ResolveDispute(cur realm, jobID int, clientShareBps int64, bondToClient bool)`
  - Arbiter only. Job must be `Disputed` and `height < DisputeDeadline`.
  - `clientShareBps` must be between 0 and 10000.
  - Split the full escrow between client and freelancer by basis points,
    rounding the client share down and giving the remainder to the
    freelancer. Return the bond to the freelancer, or send it to the client
    when `bondToClient` is true.
  - Mark `Completed` and write a `WorkRecord` with outcome `disputed` and
    `Amount` equal to the freelancer share.
- `ResolveDisputeTimeout(cur realm, jobID int)`
  - Anyone may call when `height >= DisputeDeadline`.
  - Split escrow 50/50 and return the bond to the freelancer.
  - Mark `Completed` and write a `WorkRecord` with outcome `dispute_timeout`
    and `Amount` equal to the freelancer share.

### Views

- `JobJSON(id int) string`
- `JobsJSON(offset, limit int) string` (newest first, descending job ID)
- `BidsJSON(jobID, offset, limit int) string`
- `BidsByAddressJSON(addr address, offset, limit int) string` (newest-first across jobs)
- `ProfileJSON(addr address, offset, limit int) string` (work records where
  the address is client or freelancer, newest first)
- `StatsJSON() string`
- `ReputationJSON(addr address) string` (compact record for other realms)
- `FreelancersJSON(offset, limit int) string` (newest-first declared profiles)
- `ProfileOfJSON(addr address) string` (one declared profile)
- `Render(path string) string`

View functions return bounded strings. Pagination is mandatory. The frontend reads these through ABCI JSON queries. gnoweb reads `Render`.

> Amendment 2026-12-01: `CancelJob` now refunds still-active bid bonds (see
> section 7 above), and `BidsJSON` gained `offset` and `limit` because bids
> accumulate without bound on a long-lived `Open` job.

> Amendments 2026-12-02 (pre-deploy, reversible):
>
> - C5: `Job` gains `SubmittedHeight`, `DeliverableHash` and
>   `DisputeReasonHash`. The review deadline is derived as
>   `SubmittedHeight + ReviewWindowBlocks`. The dispute deadline reuses the
>   job's `ReviewWindowBlocks` as the arbiter response window, so a bidder can
>   see the arbitration time limit before bidding.
> - C6: `WorkRecord` gains `Late`, measured when work is submitted.
> - C7: approval and review timeout pay the accepted bid amount, not the whole
>   budget, and refund the remainder to the client. A freelancer cannot be
>   paid more than the job budget.
> - C8: `SubmitBid` rejects `amount > job.Budget`. This closes the
>   over-budget bid gap: without it, settlement could owe more than escrow.
> - C9: `deliverableHash` and `reasonHash` use the same 64-character lowercase
>   hex bound as the other hashes.
> - C10: `ProfileJSON` gains `offset` and `limit` for the same reason as
>   `BidsJSON`.
> - C11: an accepted bond is held only while its job is `Assigned`,
>   `Submitted` or `Disputed`. It is returned or forfeited exactly once when
>   the job reaches `Completed` or `Abandoned`.
>
> Amendment 2026-12-08 (pre-deploy, reversible): the realm stores lifetime
> `Stats` and per-address `ProfileAgg` counters, maintained incrementally on
> every transition. `StatsJSON` returns
> `{jobsPosted, jobsCompleted, jobsDisputed, jobsAbandoned, jobsCancelled,
> totalPaid, totalBondForfeited}`. `ProfileJSON` gains a `stats` object
> `{clientJobs, clientPaid, freelancerJobs, freelancerEarned, freelancerLate,
> disputes}` and paginates through a per-address work-record index instead of
> scanning every job, which closes F10 in `docs/REALM-ARCH.md`. The counters
> are derived state: `totalPaid` must always equal the sum of work-record
> amounts, and the aggregates are asserted against the records in
> `realm/stats_test.gno`.
>
> Amendment 2026-12-08 (pre-deploy, reversible): `UserProfile` is added to
> stored state with a caller-only setter
> `SetProfile(cur realm, name, bio, skills string, rateUgnot int64, available bool)`.
> Bounds: name 1..32 bytes, bio <= 512, skills <= 256, rate 0..MaxBudget. The
> address is always `cur.Previous().Address()`, never an argument. Views:
> `ProfileOfJSON(addr)` and `FreelancersJSON(offset, limit)`; `ProfileJSON` also
> embeds the declared profile. Each address appears once in the directory no
> matter how often it updates.
>
> Amendment 2026-12-08 (pre-deploy, reversible) - F2, F3 and F9 decisions:
> `SubmitBid` rejects a job that already has `MaxBidsPerJob` (50) recorded
> bids, which bounds storage and the losing-bond refund loop in `AcceptBid`.
> `AcceptBid` stays legal after `BidDeadlineHeight`: the deadline gates new
> bids, not the client's selection. Late `SubmitWork` stays legal as
> specified; lateness is recorded on the work record, and the client keeps the
> abandonment path until a submission lands. Stored user text (title, skills,
> profile name, bio) must be valid UTF-8 so the JSON views always round-trip.
>
> Amendment 2026-12-09 (pre-deploy, reversible) - audit F1/F2/F4:
> `RejectWork` and a client `RaiseDispute` from `Submitted` are rejected once
> `reviewDeadline` has passed (`ErrReviewWindowClosed`); the freelancer's
> `ClaimReviewTimeout` is the authoritative settlement path from then on.
> `WithdrawBid` removes the bid from the job's bid list, so `MaxBidsPerJob`
> counts live bids and cannot be exhausted by bidding and withdrawing.
> `Stats` gains `OpenJobs`, maintained on post, accept and cancel, exposed in
> `StatsJSON` and used for the gnoweb board total.
>
> Amendment 2026-12-09 (pre-deploy, reversible): `Job` gains `Category`
> (bounded to 32 UTF-8 bytes, may be empty), and `PostJob` takes it after
> `descriptionHash`. `ReputationJSON(addr)` exposes a compact read-only
> reputation record for other realms to import, and the gnoweb job page gains
> a timeline section.

## 8. Accounting invariants

The realm must never spend more than it holds.

- Escrow for every open, assigned, submitted or disputed job remains in the realm until release, refund or resolution.
- Active bid bonds remain in the realm until the bid is withdrawn, rejected or settled.
- An accepted bond remains in the realm while the job is assigned, submitted or disputed, and is returned or forfeited exactly once at settlement.
- A job can release escrow only once.
- A bond can be refunded, forfeited or returned only once.
- After every test scenario, assert:
  - `realm balance >= sum(open escrow) + sum(active bonds) + sum(accepted bonds on assigned, submitted or disputed jobs)`
  - No job is `Completed` without a work record.
  - No bid is both `Accepted` and refunded.

## 9. Security requirements

These follow the official Gno security guide.

- Payment entry points must use `cur.Previous().IsUserCall()` where the caller must be a direct user call, not `IsUser()`.
- Verify attached coins against the expected amount before changing state.
- Use the banker API for refunds and releases. Verify the exact import path and method names against Gno v1.8.0.
- Derive caller identity from `cur.Previous().Address()` under `cur.IsCurrent()`. Never trust an `address` parameter as the caller.
- Role checks: client, accepted freelancer and arbiter only.
- Reject `arbiter == client`. When a bid is accepted, reject an arbiter equal to the winning freelancer.
- No exported pointers to mutable state. Getters return copies or JSON strings.
- No caller-supplied callbacks.
- Checks-effects-interactions: update state before sending coins where possible.
- Use `panic` for invalid states so the transaction rolls back.
- Bound all strings and pagination limits to control storage and gas.
- Store heights, not timestamps. The frontend converts heights to approximate dates using the live block time.
- Emit events for every state transition, using the current Gno emit API.

## 10. Testing plan

### Unit tests, `_test.gno`

- Post job with exact escrow, wrong amount, zero budget, bad arbiter.
- Bid with correct bond, wrong bond, duplicate bid, client bid, bid after deadline.
- Withdraw bid and bond refund.
- Accept bid, losing bond refunds, winner assignment, delivery deadline.
- Submit work with wrong caller and empty hash.
- Approve work, escrow release, bond return, work record.
- Reject work, dispute state, arbiter resolution with 0, 5000 and 10000 basis points.
- Review timeout claim.
- Delivery abandonment claim.
- Dispute timeout fallback.
- Unauthorized calls for every role-gated function.
- Double release and double refund attempts.
- Accounting invariant after every scenario.

### Filetests

- Render output for the job board, job detail and profile.
- Event output for the main transitions.

### Local end-to-end

- Three keys in `gnodev`: client, freelancer, arbiter.
- Client posts a job, two freelancers bid, client accepts, freelancer submits, client approves.
- Repeat with a timeout and a dispute.

## 11. Frontend

Stack: TypeScript, Vite, React. Keep dependencies small.

Wallet:

- Adena injected API: `AddEstablish`, `GetAccount`, `DoContract`.
- Always pass explicit `networkInfo` with chain id `onyx-1` and the Onyx RPC URL.
- Do not rely on GnoConnect meta tags for wallet behavior on non-gno.land origins. Emit them for compatibility, but drive Adena through the injected API.

Reads:

- Use `GnoJSONRPCProvider` from `@gnolang/gno-js-client` or direct ABCI JSON queries.
- Poll every 5 seconds and on window focus. There is no event subscription.

Pages:

- `/` job board with skill, budget and status filters.
- `/job/:id` job detail, bids, actions.
- `/post` create a job with escrow.
- `/dashboard` client and freelancer views.
- `/u/:address` public profile and work history.

UX requirements:

- Connect wallet and show the truncated `g1` address.
- Network switch before the first transaction.
- Pending, success and error states for every transaction.
- Links to the transaction on GnoScan and to the realm on gnoweb.
- No wallet required to browse jobs or profiles.
- Job briefs are pinned to IPFS and verified against the on-chain hash. The UI
  must not ask for a raw hex hash by default; hashing happens in the browser, and
  a missing brief offers a publish form instead of a dead digest.

Hosting:

- Cloudflare Pages or GitHub Pages.
- Environment variables: `VITE_RPC_URL`, `VITE_CHAIN_ID`, `VITE_REALM_PATH`,
  `VITE_BRIEF_STORE_URL`.
- The README must list the frontend URL, the gnoweb realm URL and a sample transaction.

## 12. gnoweb pages

Use `gno.land/p/nt/mux/v0` for routing if the package is available on Onyx. Otherwise implement simple path parsing.

- `/` job board with open jobs, budget, skills and deadline.
- `/job/{id}` job detail, bids, status and a `$help&func=...` link for actions.
- `/u/{addr}` profile with completed jobs, disputes and total earned.
- Paginate all lists. Cap the output size.

## 13. Milestones

- 2026-12-01: docs and repository setup.
- 2026-12-02 to 2026-12-03: realm types, state machine, unit tests, local gnodev flow.
- 2026-12-04: deploy the realm to Onyx and smoke test with `gnokey`.
- 2026-12-05 to 2026-12-09: frontend job board, post job, bid, accept.
- 2026-12-10 to 2026-12-12: submit, approve, timeout, dispute, dashboards, profile.
- 2026-12-13 to 2026-12-14: polish, README, demo script, record video.
- 2026-12-15: submit the build on DoraHacks.
- 2026-12-16 to 2026-12-17: buffer and fixes.

## 14. Demo script, about 2 minutes 30 seconds

1. 0:00 Problem: Web3 freelancers use Web2 marketplaces with fees, custody and locked reputation.
2. 0:15 Client posts a 20 GNOT job with escrow.
3. 0:40 Freelancer A bids 18 GNOT with a 1.8 GNOT bond. Freelancer B bids 16 GNOT with a 1.6 GNOT bond.
4. 1:00 Client accepts A. B's bond is refunded instantly.
5. 1:15 A submits a repository commit hash.
6. 1:30 Client approves. A receives 18 GNOT, the bond returns, and A's profile shows a completed job.
7. 1:50 Second job: the client goes silent. A claims the review timeout and is paid.
8. 2:10 Dispute path: the arbiter resolves a 60/40 split.
9. 2:20 Close on the gnoweb job page, profile page and repository.

## 15. Submission checklist

- Realm deployed on Onyx with a public link.
- Frontend deployed with a public link.
- Public repository with README and this spec.
- Genuine Gno component: the Bench realm.
- README explains the product and how to use it.
- Demo video, 2 to 3 minutes.
- Short description.
- DoraHacks build submitted.
- Name does not start with "Gno".
- No secrets, keys, passphrases or private paths in the repository.
- Tests pass locally.
- Demo uses two accounts and shows escrow, bond, timeout and dispute.
