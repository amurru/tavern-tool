# SECURITY - pre-deployment review

Review date: 2026-12-08/09. Scope: the realm, the brief store and the web app,
before the first Onyx deployment. Nothing here replaces an audit of a deployed
realm; it records what was checked and what changed.

## Tooling

| Check | Tool | Result |
| --- | --- | --- |
| Static analysis (JS/TS) | semgrep, `p/javascript`, `p/typescript`, `p/owasp-top-ten`, `p/secrets` | 143 rules, 0 findings |
| Workflow supply chain | semgrep, `p/github-actions` | 4 findings, fixed by pinning actions to commit SHAs |
| Dependencies | OSV-Scanner 2.7.1 on committed lockfiles | 4 react-router advisories (1 high), fixed by upgrading to react-router-dom 7 |
| Exploit-path review | security-audit-engine subagent | report below |
| Adversarial review | security-audit-deep subagent | report below |

OSV-Scanner only sees dependencies that have a lockfile, so `web/package-lock.json`
and `brief-store/package-lock.json` are committed and CI runs the scan.

## Findings and disposition

| ID | Severity | Finding | Status |
| --- | --- | --- | --- |
| F1 | High | `RejectWork` had no deadline bound: a client could reject after the review deadline, preempting the freelancer's timeout, then a colluding arbiter could take the escrow and the bond | Fixed: `RejectWork` and client `RaiseDispute` from `Submitted` panic with `ErrReviewWindowClosed` after `reviewDeadline`; `TestReviewTimeout` covers it |
| F2 | Medium | `MaxBidsPerJob` counted withdrawn bids, so bid-and-withdraw churn could permanently close bidding | Fixed: `WithdrawBid` removes the bid from the job list; `TestBidCapIgnoresWithdrawnBids` covers it |
| F3 | Medium (design) | The arbiter is the client's unilateral choice; `arbiter != client` is the only independence check | Mitigated: the bid form now shows the arbiter and warns to check their record. A staked arbiter registry is future work |
| F4 | Low | `Render` counted jobs by scanning every job; cheap job churn can grow that set | Partially fixed: `Stats.OpenJobs` is maintained incrementally and the board total is O(1). The pagination walk remains O(jobs) per page |
| F5 | Low | The brief store is an open, unauthenticated pinning proxy | Accepted for the hackathon: content is hash-verified and size-capped; add a Cloudflare rate limit and set `CORS_ORIGIN` at deploy |
| F6 | Medium | Brief-store node and gateway responses were buffered without a size cap before hashing | Fixed: `readResponseCapped` streams through `MAX_BRIEF_BYTES`; covered by a test |
| F7 | Low | Invalid UTF-8 in stored text could make every JSON view unparseable | Fixed: `isValidUTF8` guards title, skills, profile name, bio and skills; `utf8_test.gno` covers it |
| F8 | Low | A server-provided gateway URL was used directly as an `href` | Fixed: `safeHttpUrl` only allows http(s) |
| F9 | Low | CI used mutable action tags | Fixed: full commit SHAs |

## Verified-safe areas

The auditors separately checked and found no path for: realm fund drain,
double refunds or double releases; `splitEscrow` overflow at `MaxBudget`;
`addHeight` overflow; caller spoofing through realm context; client bids on
their own job; a dead zone between dispute resolution and dispute timeout;
unbounded loops in `AcceptBid` after the bid cap; gnoweb XSS through stored
text; frontend XSS, wallet phishing or unintended `DoContract` payloads; brief
hash substitution or KV cache poisoning (both require a SHA-256 preimage);
SSRF through the `IPFS_*` environment variables; and oversized request bodies.

## Dependency advisories after the Adena SDK (2026-12-17)

The in-job thread UI uses `@adena-wallet/sdk` to verify sign-data proofs. Its
browser dependency tree carries three advisories that Bench's own code cannot
reach:

| ID | Package | Why it is accepted |
| --- | --- | --- |
| GHSA-848j-6mx2-7j84 | elliptic 6.6.1 | No fixed version exists. Transitive crypto dependency of the wallet SDK; Bench does not use elliptic directly |
| GHSA-w5hq-g745-h8pq | uuid 9.x under `@metamask/utils` | Bench never calls uuid v3/v5/v6 with a caller-provided buffer |
| GHSA-37g9-w4hg-h9qr | ws 8.21 nested under ethers | Bench talks HTTP to the Gno RPC; only the wallet UI opens websockets |

They are ignored explicitly in `osv-scanner.toml`, with the same reasons, so
the scan stays honest instead of red. `web/package-lock.json` was also
regenerated because it had pinned typescript to a local symlink that does not
exist on CI.

## Residual risks

- The arbiter is chosen by the client and their independence cannot be proven
  on chain. Freelancers should inspect the arbiter before bidding. This is the
  honest limitation of the v1 trust model.
- The brief store's `PUT` is open by design for a public dApp. Rate limiting
  and a restricted `CORS_ORIGIN` are deployment settings.
- `Render` pagination still walks the job list per page.
- Late submissions remain allowed by design (F9 in `docs/REALM-ARCH.md`).

## Reproduce

```bash
# Realm
export PATH="$PWD/.gno/bin:$PATH"
export GNOROOT=/path/to/gno-v1.8.0
cd realm && gno test . && gno lint . && gno fmt -diff .

# Brief store
cd brief-store && npm test

# Frontend
cd web && npm run build

# Dependencies
osv-scanner scan source -r web brief-store

# Static analysis
semgrep scan --config=p/javascript --config=p/typescript \
  --config=p/owasp-top-ten --config=p/secrets --config=p/github-actions \
  web/src brief-store .github
```
