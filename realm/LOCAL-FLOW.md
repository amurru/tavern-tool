# Local gnodev flow (realm slice 1)

This walks the implemented slice end to end on a local `gnodev` chain with
three throwaway keys: a client, a freelancer and an arbiter. It covers
`PostJob`, `SubmitBid`, `AcceptBid`, `CancelJob` and the JSON views.

Scope note: delivery, approval, timeouts and disputes are later slices. The
flow stops at `Assigned` or `Cancelled`.

All keys and funds here are local development fixtures. Never reuse them on
Onyx or any public chain.

## Prerequisites

- Gno v1.8.0 binaries in `.gno/bin` at the repository root (`gno`, `gnokey`,
  `gnodev`).
- A Gno v1.8.0 source tree for `GNOROOT`. The published binary reads stdlib
  sources from `$GNOROOT/gnovm/stdlibs`, so point it at a checkout of the
  v1.8.0 tag rather than the default CI path.

```bash
export GNOROOT=/path/to/gno-v1.8.0
export PATH="$PWD/../.gno/bin:$PATH"   # from realm/
```

## 1. Throwaway keybase

Use a temporary home so the real keybase in `~/.config/gno` is never touched.
`gnodev` premines every key it imports from `-home`, so the three keys start
funded.

```bash
export BENCH_HOME=/tmp/bench-keys
mkdir -p "$BENCH_HOME"

for k in client freelancer arbiter; do
  gnokey add -home "$BENCH_HOME" -nobackup "$k"
done
```

For unattended runs, add `-insecure-password-stdin` and feed the passphrase on
stdin. Keep that input out of shell history and out of the repository.

## 2. Start the node

Run from `realm/` so the loader detects the package workspace:

```bash
export BENCH_RPC=127.0.0.1:26657
gnodev local -no-web -no-examples \
  -home "$BENCH_HOME" \
  -node-rpc-listener "$BENCH_RPC" \
  .
```

Wait for `node is ready`. Leave this terminal running.

In a second terminal, share the same environment and a few constants:

```bash
export BENCH_HOME=/tmp/bench-keys
export BENCH_RPC=127.0.0.1:26657
export REALM=gno.land/r/benchowner/bench
export HASH=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
export PLAN_A=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
export PLAN_B=cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc
```

A helper to keep the call lines short:

```bash
bench_call() {
  local key="$1"; shift
  gnokey maketx call \
    -home "$BENCH_HOME" -insecure-password-stdin \
    -broadcast -chainid dev -remote "$BENCH_RPC" \
    -gas-fee 2000000ugnot -gas-wanted 30000000 \
    -pkgpath "$REALM" "$@" "$key"
}
```

Gas note: each transition in this slice uses roughly 5M gas. `-gas-wanted
30000000` leaves headroom; a smaller value fails during simulation with an out
of gas error.

## 3. Post a job as the client

Budget 20000000 ugnot (20 GNOT), bid window 500 blocks, delivery window 1000
blocks, review window 100 blocks. The `-send` must equal the budget exactly.

```bash
arbiter_addr=$(gnokey list -home "$BENCH_HOME" |
  sed -n 's/^[0-9]*\. arbiter (local) - addr: \([a-z0-9]*\).*/\1/p')

bench_call client \
  -send 20000000ugnot \
  -func PostJob \
  -args "Landing page" -args "$HASH" -args "gno,typescript" \
  -args 20000000 -args 500 -args 1000 -args 100 \
  -args "$arbiter_addr"
```

Expected: a `JobPosted` event with `jobID=1`, and a coin transfer of
`20000000ugnot` from the client to the realm. `JobJSON(1)` shows
`"state":"open"` and `"escrow":20000000`.

## 4. Two bids

Bond is `max(amount / 10, 1000000)`. For an 18000000 bid that is 1800000;
for a 16000000 bid it is 1600000.

```bash
bench_call freelancer \
  -send 1800000ugnot \
  -func SubmitBid -args 1 -args 18000000 -args "$PLAN_A"

bench_call arbiter \
  -send 1600000ugnot \
  -func SubmitBid -args 1 -args 16000000 -args "$PLAN_B"
```

Expected: two `BidSubmitted` events, `bidID=1` and `bidID=2`, both `active` in
`BidsJSON(1, 0, 10)`.

The realm now holds the escrow plus both bonds. With a 20 GNOT escrow and the
two bonds above that is 23.4 GNOT. The realm address is the `to` field of the
escrow transfer event printed in step 3; export it and read the balance:

```bash
export REALM_ADDR="<realm address>"
gnokey query "bank/balances/$REALM_ADDR" -remote "$BENCH_RPC"
```

## 5. Accept as the client

The client picks the freelancer bid (`bidID=1`). The losing bond is refunded
immediately; the winner bond stays locked.

```bash
bench_call client -func AcceptBid -args 1 -args 1
```

Expected:
- `BondRefunded` for `bidID=2` with `1600000ugnot` back to the arbiter.
- `BidAccepted` for `bidID=1` with a `deliveryDeadline`.
- `JobJSON(1)` shows `"state":"assigned"`, `"acceptedBidID":1`, and
  `"deliveryDeadline"` equal to the accept height plus 1000.
- The realm now holds escrow plus the winning bond only: 21.8 GNOT in this
  example.

## 6. Cancel a second job

Post a second job, bid on it, then cancel as the client. Cancelling refunds
the escrow and every still-active bond, and marks those bids `rejected`.

```bash
bench_call client \
  -send 10000000ugnot \
  -func PostJob \
  -args "Indexer" -args "$HASH" -args "go" \
  -args 10000000 -args 500 -args 1000 -args 100 \
  -args "$arbiter_addr"

bench_call freelancer \
  -send 1000000ugnot \
  -func SubmitBid -args 2 -args 10000000 -args "$PLAN_A"

bench_call client -func CancelJob -args 2
```

Expected: `JobPosted`, `BidSubmitted`, then on cancel a `BidRejected` event, a
`10000000ugnot` refund to the client, a `1000000ugnot` refund to the
freelancer, and `JobCancelled`. `JobJSON(2)` shows `"state":"cancelled"` and
`"escrow":0`. The realm drops back to the first job's escrow plus bond.

## 7. Authorization check

A non-client cancel must fail without changing state:

```bash
bench_call freelancer -func CancelJob -args 1
```

Expected: the transaction is rejected with
`bench: caller is not authorized`. `JobJSON(1)` still shows `assigned`.

The winning bid stays locked, so the freelancer cannot withdraw it:

```bash
bench_call freelancer -func WithdrawBid -args 1
```

Expected: rejected with `bench: bid is not active`.

## 8. Views

```bash
gnokey query "vm/qeval" -remote "$BENCH_RPC" -data "$REALM.JobsJSON(0, 10)"
gnokey query "vm/qeval" -remote "$BENCH_RPC" -data "$REALM.JobJSON(1)"
gnokey query "vm/qeval" -remote "$BENCH_RPC" -data "$REALM.BidsJSON(1, 0, 10)"
```

`JobsJSON` is newest first and clamps `limit` to 1..100. `BidsJSON` is in
creation order and clamps `limit` the same way. Out-of-range offsets return an
empty page with `total` set.

## 9. Accounting invariant

At every point above the realm balance must be at least:

```text
sum(escrow of open/assigned/submitted/disputed jobs) + sum(active/accepted bonds)
```

After step 5 that is 20000000 + 1800000 = 21800000 ugnot. After step 6 it is
unchanged, because the second job's escrow and bond were fully refunded. The
unit tests assert the same invariant after every scenario. Run them from
`realm/` with `gno test .`.

## 10. Stop and clean up

Stop `gnodev` with Ctrl+C, then remove the throwaway keybase:

```bash
rm -r "$BENCH_HOME"
```

The local chain state is held in memory, so removing the keybase removes
everything this flow created. Nothing here touches `~/.config/gno` or any Onyx
key.
