# In-job messaging

Bench threads keep the messages off chain and the commitments on chain. This
document is the protocol reference for the `Thread` panel in the frontend and
the `AnchorThread` function in the realm.

## Message format

Every message is plain text, human-readable, and signed exactly as written:

```
Bench thread message
Job: <job id>
Prev: <64 hex chars>

<free-form body>
```

`Prev` is the SHA-256 of the stored blob of the previous message, or 64 zeros
for the first message of a thread. Because the job ID and the predecessor are
inside the signed text, a message cannot be replayed into another job or
another position in a thread.

The body may not contain control characters other than the line feed, nor
U+2028/U+2029; the wallet refuses them. The whole text must be at most 4096
UTF-8 bytes (the signer's limit).

## Signing

The wallet signs the text with `SignArbitrary` (Adena) under the purpose
`bench/thread`. The result is an ADR-036 sign-data proof bound to:

- the chain ID (`onyx-1`),
- the site origin (taken from the browser, never from the request),
- the purpose (`bench/thread`),
- the exact message text.

The proof is verifiable by `std.VerifySignDataProof` in a realm,
`gnokey verify-data` on the command line, or `checkArbitrarySignature` from
`@adena-wallet/sdk` in the browser. Bench verifies every message it displays.

## Storage

The proof JSON is stored as one immutable blob in the brief store. The blob is
content-addressed: its key is the SHA-256 of its exact bytes, so a reader can
always re-hash what it fetched and compare. The store is shared by design -
anyone can publish - but a message only matters if it is reachable from an
anchored head.

## Anchoring

The realm stores anchored heads per job (`ThreadAnchor{Head, By, Height}`):

- `AnchorThread(jobID, head)` records one head.
- Only the job's client, its accepted freelancer and its arbiter may anchor.
- The same head cannot be anchored twice, and a job keeps at most 64 anchors.

How many anchors a thread needs is decided by the hash chain, not by the
number of messages: anchoring a head commits to every message before it. The
expected set is:

| Anchors | When | Covers |
| --- | --- | --- |
| 1 (minimum) | settlement or dispute close | the final transcript |
| 3 (typical) | accept, delivery, settlement | each party's commitments at the moment they matter |
| 4 | plus dispute open | the transcript frozen before an arbiter reads it |

Anchoring can piggyback on lifecycle calls that already happen, so the anchors
cost no extra transactions when the head is passed alongside `AcceptBid`,
`SubmitWork`, `ApproveWork` or `OpenDispute`. A standalone anchor is only
needed for a message that must be provable before the next lifecycle event.

## Reading a thread

1. Read the anchors with `ThreadJSON(jobID)`; the latest anchor is the head.
2. Fetch the blob for each hash, following `Prev`, until the genesis hash.
   The client caps the walk at 200 messages.
3. Verify the signature of every message against its exact text, the chain,
   the origin and the purpose.

## Seeding a demo thread without a browser wallet

`web/scripts/seed-thread.mjs` signs one message with a local key in the same
ADR-036 form Adena produces, and prints the proof JSON:

```bash
node web/scripts/seed-thread.mjs <mnemonic-file> <signer-address> "<message text>"
```

The mnemonic file is read only and never printed; the script refuses if the
mnemonic does not derive the given address. Publish the proof to the brief
store, then call `AnchorThread` with the blob's SHA-256 to put it on chain.

## What an anchor proves, and what it does not

An anchor proves that the transcript existed at anchor time and was not
altered afterwards. It does not by itself prove who wrote a message - that is
what the per-message signature is for. Both together give a verifiable,
tamper-evident conversation that neither party can rewrite.
