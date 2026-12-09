# PLATFORM-PLAN - from working dApp to full platform

Plan date: 2026-12-08. Deadline: 2026-12-18 01:00 UTC (Gnome Tavern, DoraHacks).
Status: approved and in progress. As of 2026-12-09 the code is feature-complete
for v1: WS1.1 (stats and aggregates), WS1.2 (user profiles), WS1.3 (job
category), WS1.4 (F2/F3/F9 decisions), WS2.1 (human deadlines), WS2.2
(discovery), WS2.4 (dashboard control room), WS2.5 (friendly errors), WS2.6
(timeline, permalink, bid plans), WS2.7 (onboarding), WS2.8 (dark mode,
reduced motion, skip link), WS3 (gnoweb parity) and WS5.1 (CI) are done.
Remaining: WS0 deployment, demo video and submission, which need the user's
Onyx key, hosting accounts and browser.

## 1. Goal

Bench already has a complete custody core: escrow, staked bids, delivery,
timeouts, arbitration, portable work records, a React frontend and gnoweb pages.
What it does not have yet is the platform shell that makes it feel like a
marketplace rather than a demo:

- People cannot be discovered. Freelancers exist only as addresses that bid.
- Time is shown as raw block heights.
- Stats are a stub (`StatsJSON`), and profile totals are wrong across pages.
- Nothing is deployed, seeded, documented with screenshots or demoed on video.

The north star for 2026-12-18 is: a stranger lands on the live frontend, reads a
job, opens a freelancer profile, and understands in under a minute why the money
is safe and what the freelancer has done before - and the same story is visible
on gnoweb and in the repo.

## 2. Research notes

Web research was run on 2026-12-08 through Lightpanda (a headless browser):
DoraHacks pages, search results and the Gno.land docs snippets. This plan is
also grounded in the repository and the local Gno v1.8.0 toolchain. Still to
verify before treating as fact:

- Onyx RPC reachability and faucet funding for the deploy key.
- Current Adena injected API shape (already implemented in `web/src/lib/adena.ts`).
- Availability of `gno.land/p/nt/mux/v0` on Onyx (the realm already avoids it).
- The submission form fields on DoraHacks (they need a logged-in account).

### Hackathon facts (verified 2026-12-08)

From the DoraHacks detail page and search results:

- Prize pool: $40,000 in GNOT. Upfront prizes: $2,000 for 1st, $1,000 for
  2nd, and fourteen $500 Builder Awards. Up to $30,000 more in Builder
  Retention Prizes, judged later on mainnet usage.
- 341 builds and 614 hackers registered at the time of research. Judging runs
  December 18 to 21, winners are announced December 21, and KYC closes
  December 22.
- Judging: technical quality 40, user appeal 20, creativity 20, docs and demo
  20. They explicitly look for "something people would want to use or share,
  with a clear and polished experience".
- Submission needs: testnet deployment link, public repo, genuine Gno
  component, README, demo video, short description. Faucet:
  https://faucet.gno.land. Explorer: GnoScan. Wallet: Adena.

### Literature and comparable platforms

Checked 2026-12-08 with Lightpanda.

Direct competitors in this hackathon (from hackfeed and YouTube):

- TavernEscrow - deterministic milestone bounty and dispute escrow.
- TavernPay - invoice escrow where agents pay autonomously.
- The Gnome Tavern Quest Board - barkeep posts a bounty, adventurer completes.
- Tavern Board - quest and bounty board.
- Lamplighter - scheduler so realms can run due jobs for a reward.
- Errand - a realm exposed as an A2A agent.
- Putaran and Arisan - rotating savings circles (ROSCA).
- Spellcask, Tavern Trivia, Tavern Dice Duel - games.
- RealmCheck - realm source auditor. ClearRing - invoice clearinghouse.
  GnomeSaver - savings vault.

The lesson is sobering: escrow alone is commodity in this hackathon. Bench
must lean on what almost nobody else has - a two-sided loop with bonded bids,
deterministic timeouts, named arbitration, and portable work records shown in a
real marketplace shell.

The wider field:

| Category | Examples | What Bench can borrow |
| --- | --- | --- |
| Web2 marketplaces | Upwork, Fiverr, Freelancer.com, Toptal, Contra, Braintrust | Deep profiles, search and filters, milestones, messaging, reviews, clear status timelines |
| Web3 work platforms | Gitcoin bounties, Dework, Superteam Earn, Bountycaster, LaborX | Escrow plus bonded commitments, task boards, payout flows |
| Reputation | Talent Protocol, Gitcoin Passport, Otterspace and POAP badges, ENS and Farcaster profiles | Portable reputation, sybil-resistance signals, profile identity |
| Arbitration | Kleros, UMA optimistic oracle, Aragon Court | Named arbiter versus decentralized court versus optimistic resolution |
| Payments and records | Sablier and Superfluid streaming, Request Finance invoices | Escrow accounting, invoice and work-record artifacts |
| DAO operations | Coordinape, Charmverse | Contributor records and payout history |

Common trust layer in the literature: escrow, verified profiles, ratings and
reputation, a direct dispute panel, and milestones. Bench already has escrow,
a bond, arbitration and records. Missing compared with the field: profiles,
reputation surfaced as trust signals, discovery, communication, milestones.

Gno package ecosystem available on-chain (from gno.land and the docs):
`p/nt/grc20/v0`, `grc721/v0`, `mux/v0`, `metadata/v0`, `pager/v0`, `ownable/v0`,
`groups/v0`, `avl/v0`, `bptree/v0`, and `grc20reg/v0`. These are options for
gnoweb routing, pagination and tokens if they are needed.

What the repository itself shows:

| Area | Today |
| --- | --- |
| Realm | 7 states, 11 transitions, 26 tests, gnoweb board/job/profile, JSON views |
| Views | `StatsJSON` is a placeholder; `ProfileJSON` scans every job for `total` (F10) |
| Frontend | 5 routes, Adena wallet, polling, brief/plan/deliverable/reason text via IPFS |
| Brief store | Cloudflare Worker, Kubo and Pinning Service API providers, 17 tests |
| Deployment | None: realm, frontend and brief store are all local |
| Docs | Spec, architecture review, blueprints, local flow, session notes |

The hackathon brief (`docs/T-0044.md`) has no required theme. Judging weights:
technical quality 40, user appeal 20, creativity 20, docs and demo 20.

## 3. How the judging maps to work

| Criterion | What moves the needle | Where in this plan |
| --- | --- | --- |
| Technical 40 | Realm invariants, tests, security review, deployed and verifiable, brief store design, CI | WS1, WS5, WS0 |
| User appeal 20 | Readable briefs, human deadlines, discovery, profiles, error messages, mobile/a11y | WS2 |
| Creativity 20 | Staked bids, portable work records, hash-to-CID trick, composable reputation | WS1, WS3, demo |
| Docs and demo 20 | README, screenshots, architecture diagram, 2:30 video, gnoweb pages | WS4, WS3 |

## 4. Workstreams

Effort is S (a day or less), M (two or three days), L (a week). Every M or L
item is a slice with its own tests and docs update.

### WS0 - Ship (P0, critical path)

- 0.1 Verify Onyx RPC and funded key, then deploy the realm to
  `gno.land/r/<deployer>/bench`. Acceptance: gnoweb URL renders the board.
- 0.2 Deploy the frontend to Cloudflare Pages or GitHub Pages with all
  `VITE_*` variables. Acceptance: the live board reads the live realm.
- 0.3 Deploy the brief store with one pinning backend. Acceptance: PUT then GET
  round-trips a brief from the deployed frontend.
- 0.4 Seed 6 to 10 realistic jobs across states with three keys (open, assigned,
  submitted, completed, disputed), so no page is empty during judging.
- 0.5 Record the 2:30 demo against the live deployment.

### WS1 - On-chain platform depth (P1, must freeze before deploy)

All of this changes stored state, so it is a one-way door. Gate: realm freeze on
2026-12-12, deploy by 2026-12-13.

- 1.1 Stats and per-address aggregates (M). Maintain counters incrementally:
  jobs posted, open jobs, settled jobs, disputed jobs, total paid, total escrow
  held, and per address `asClient/asFreelancer` counts, earned, disputed, late.
  Implement `StatsJSON` and extend `ProfileJSON`. This also fixes F10 (full-scan
  cost) instead of living with it. Acceptance: counters asserted after every
  transition in tests; `ProfileJSON` no longer scans all jobs.
- 1.2 User profiles (M). `SetProfile(name, bio, skills, rateUgnot, available)`
  and `ProfileOfJSON(addr)` with 32/512/256-byte bounds and 1..1e15 rate.
  Acceptance: bound, auth and overwrite tests; frontend edit and directory.
- 1.3 Job category (S). A bounded `category` (<= 32 bytes) on `Job`, in
  `PostJob` and the JSON view. Acceptance: filter chips on the board, gnoweb
  shows it, bounds tested.
- 1.4 Close the open questions (S): F3 (no accept after the bid deadline), F9
  (late work policy), F2 (max active bids per job, for example 50). Each gets a
  test and a BENCH.md amendment. Cheap ones are implemented before deploy.
- 1.5 Arbiter economics (cut). A fee or arbiter market changes custody math and
  needs its own invariant work. Documented as future work only.

### WS2 - Frontend product (P1)

- 2.1 Human deadlines (M). Read the latest block time once per poll and render
  "closes in 2h 14m" with the exact height in a tooltip, on board, job and
  actions. BENCH.md section 9 already requires this; it is not implemented.
- 2.2 Discovery (M). Sort by newest, budget and closing soon; skill chips;
  budget range; keep "open" as the default filter.
- 2.3 Freelancer directory and profile (M). Directory from profiles + work
  records; profile shows bio, skills, rate, availability, aggregates from 1.1,
  and an edit form for the connected address.
- 2.4 Dashboard as a control room (M). "Needs your attention" (bids to accept,
  work to review, disputes to resolve, timeouts claimable), my posted jobs, my
  bids, my records, my stats.
- 2.5 Friendly errors (S). Map realm panic strings from `realm/errors.gno` to a
  message plus next action instead of showing `bench: ...` raw.
- 2.6 Job page depth (S). Event timeline derived from state fields, per-bid
  plan text via `OffchainText` (compact), copy permalink, share to gnoweb.
- 2.7 Onboarding (S). A three-step "How Bench works" strip (escrow, bond,
  arbiter) and a wallet-free browse path.
- 2.8 Polish (M). Skeleton and empty states everywhere, 360/768/1280 checks,
  focus states, aria labels, `prefers-reduced-motion`.

### WS3 - gnoweb parity (P2)

- 3.1 Board stats line from `StatsJSON`.
- 3.2 Profile aggregates and simple badges (first job, 5 jobs, disputed).
- 3.3 Job page timeline and links between board, job and profile.
- 3.4 Render bounds and escaping tests.

### WS4 - Docs and demo (P0)

- 4.1 README rewrite: what it is, why Gno, live links, screenshots, an ASCII or
  SVG architecture diagram, "try it in 60 seconds", repo layout, and the
  security notes.
- 4.2 Demo script and storyboard tightened from BENCH.md section 14, recorded
  against the live deployment, 2:30, uploaded with a public link.
- 4.3 DoraHacks short description and submission checklist from BENCH.md
  section 15.
- 4.4 Update BENCH.md, FRONTEND.md, SESSION-START.md and this plan at the end.

### WS5 - Quality (P1)

- 5.1 CI: web build and brief-store tests on push. Realm tests stay a
  documented local command until a GNOROOT is available in CI.
- 5.2 Security pass over payable paths, reentrancy, access control, overflow and
  the brief store before the final deploy.
- 5.3 Every state transition and every view bound has a test; assert the
  accounting invariant at the end of each scenario (already done - keep it).
- 5.4 Verify the deployed realm matches the repository source on gnoweb.

## 5. Priority ladder

- P0: WS0, WS4.1, WS4.2, README links. Without these there is no eligible entry.
- P1: WS1.1, WS1.2, WS2.1, WS2.3, WS2.4, WS5.1.
- P2: WS1.3, WS1.4, WS2.2, WS2.5, WS2.6, WS3, WS2.8.
- P3 (cut first): WS2.7, WS1.5, anything touching milestones, teams,
  messaging, tokens or a second chain.

The rule is simple: no P2 work starts while a P0 item is unshipped.

### Retention track (secondary)

The Builder Retention Prize is judged later on mainnet, so a few choices now
cost nothing and keep it open: keep package paths versioned so a new release
can be deployed beside the old one, keep the frontend and README pointing at the
latest deployment, expose a read-only reputation view that another realm can
import (the "adoption" criterion), and keep a public update cadence. None of
this changes the hackathon plan.

## 6. Day plan

| Date | Main work | Gate |
| --- | --- | --- |
| Dec 8 | Verify Onyx, review plan, start WS1.1 design | Onyx reachable |
| Dec 9 | WS1.1 + tests, WS2.1 in parallel | - |
| Dec 10 | WS1.2 + tests, frontend profile/directory | - |
| Dec 11 | WS1.3/1.4, full realm test run, README start | - |
| Dec 12 | Realm freeze review, deploy to Onyx | Realm on Onyx |
| Dec 13 | Frontend + brief store deploy, seed jobs | Live stack |
| Dec 14 | WS2 discovery/dashboard/errors, WS3 gnoweb | - |
| Dec 15 | Polish, docs, screenshots, architecture diagram | Docs ready |
| Dec 16 | Record and edit the demo, final QA on the live stack | Video ready |
| Dec 17 | Submit on DoraHacks | Submitted |
| Dec 18 01:00 | Deadline | - |

## 7. Risks

- Onyx outage or faucet problems block the P0 deploy. Check on day one; if it
  is down, use local gnodev for the demo and deploy as soon as it returns.
- Brief store pinning backend is still undecided. It must be chosen by Dec 12
  or the live brief-publishing demo does not work.
- Realm changes are one-way doors. The Dec 12 freeze gate is not optional; any
  unmerged slice ships as "future work" instead.
- Scope creep. The cut list in section 5 is the answer to every "wouldn't it be
  cool if" after Dec 14.
- Demo time. The script is written before the recording, and the video is
  recorded two days before the deadline.

## 8. Definition of done

- Realm, frontend and brief store deployed and linked from the README.
- A full job loop plus one timeout and one dispute demonstrated on video.
- Every page has content during judging (seeded jobs).
- `cd web && npm run build` and `cd brief-store && npm test` pass; realm tests
  documented and passing locally.
- README explains the product, the architecture and how to try it.
- DoraHacks submission complete with the video link and short description.
