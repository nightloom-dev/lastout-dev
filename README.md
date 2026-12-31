# LastOut

LastOut is a trading app on Solana where the captain leaves last: a lead trader locks their position on-chain and can only
sell after a public horn and a headstart for everyone who followed them in.

> Work in progress for a hackathon. The program is not deployed yet.

## Why

When a trader calls a coin, the followers find out about the exit from the chart. Here the exit is announced by the program
itself: until the horn sounds and the headstart passes, the captain's withdrawal fails for everyone to see. In return, the
captain earns a share of the trading fees of their crew.

## Quick start

```bash
npm ci
npm run migrate        # applies the schema to $DATABASE_URL (PostgreSQL)
npm run dev:web        # the site on http://localhost:3000
npm run start:worker   # the background worker, health check on :8081
npm test               # unit tests
```

`DATABASE_URL=... scripts/backup` writes a snapshot of the database, `RESTORE_URL=... scripts/backup restore <file>` fills an
empty database from it.

The Solana program needs Rust. The script installs the other tools (Linux x86_64), builds the program and runs its tests:

```bash
scripts/program-check
```

## Verify the program

Anyone can rebuild the program and compare it with what runs on chain. You need Linux x86_64, Docker, Rust and git.

```bash
git clone <this repository> && cd <its folder>
programs/captain_protocol/verify-build                                  # build and print the hash
programs/captain_protocol/verify-build <program address> [<rpc url>]    # ... and compare with the deployed program
```

The script builds the checked out commit (local edits are left out) with `solana-verify` 0.6.2, which it installs on the
first run, inside the official build image for Solana 3.1.8 pinned by its digest. The binary is written to
`target/verifiable/captain_protocol.so`. Without an RPC url the public mainnet one is used.

What must match: the `built:` and `deployed:` hashes. The script then prints `MATCH` and exits with 0; it exits with 1 and
prints `MISMATCH` when they differ, and with 2 when the check could not be made. Check out the commit the program was
deployed from: a later change of the program or of `Cargo.lock` gives another hash. A hash is that of the binary without
its trailing zero bytes, so it is not what `sha256sum` prints.

## How it works

- `programs/captain_protocol`: the Anchor program that holds the captain's position.
- `apps/web`: the Next.js site and its HTTP API.
- `apps/worker`: the process that listens to the program and raises the alarm.
- `packages`: code shared by the site and the worker.

## License

<!-- TODO: add a LICENSE file and name the license here. -->
