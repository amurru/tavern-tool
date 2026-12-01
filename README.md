# Bench

**Bench is a Gno-native hiring bench for crypto freelancers.** Clients escrow a job
budget in GNOT. Freelancers bid with a refundable commitment bond. The client
accepts one bid, the freelancer submits a deliverable hash, and approval releases
escrow, returns the bond, and writes a portable on-chain work record. Timeouts
and a named arbiter handle non-delivery and disputes.

Status: in development for the Gnome Tavern hackathon. No live deployment yet.

## Why

Web2 freelance marketplaces charge high fees, hold funds, restrict accounts and
countries, and lock reputation inside the platform. Bench keeps the money and the
work record on Gno.land:

- The client's budget is escrowed in the realm.
- The freelancer's bid carries a commitment bond.
- Both sides have something at stake.
- Completed work becomes a public record that other realms can read.

## Documentation

- [Product and implementation spec](docs/BENCH.md)
- [Session start notes](docs/SESSION-START.md)
- Hackathon brief: [docs/T-0044.md](docs/T-0044.md)

## Repository layout

```
docs/       product and hackathon documentation
realm/      Gno realm and tests (planned)
web/        TypeScript frontend (planned)
.gno/       local toolchain binaries, gitignored
```

## Development

The toolchain is installed locally in `.gno/bin`.

```bash
export PATH="$PWD/.gno/bin:$PATH"
gno version
gno test ./realm/...
gnodev ./realm
```

Deployment targets the Onyx testnet, chain id `onyx-1`, RPC
`https://rpc.onyx.testnets.gno.land:443`.

## Security

Bench handles escrow and bonds, so the realm follows the Gno security guide:
explicit crossing functions, `cur.IsCurrent()`, `cur.Previous().IsUserCall()` for
payment guards, no exported pointers to mutable state, no caller-supplied
callbacks, and checks-effects-interactions.

## Hackathon

Gnome Tavern on DoraHacks, Gno.land. Submissions close 2026-12-18 at 01:00 UTC.
The entry is a dApp with a genuine Gno realm and a TypeScript frontend.
