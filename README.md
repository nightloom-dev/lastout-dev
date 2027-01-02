# LastOut

LastOut is a trading app on Solana where the captain leaves last: a lead trader locks their position on-chain and can only
sell after a public horn and a headstart for everyone who followed them in.

> A hackathon project, built on the Terminal API and the Cards API of Vibed. See [what is not live yet](#not-live-yet).

## Why

When a trader calls a coin, the followers find out about the exit from the chart. Here the exit is announced by the program
itself: until the horn sounds and the headstart passes, the captain's withdrawal fails for everyone to see. In return, the
captain earns 80% of our 1% fee on the trades of their crew, paid out to a virtual card.

## A voyage

1. The captain buys a token and locks it in the program, choosing the headstart: from 1 to 10 minutes.
2. The crew boards by buying the same token from their own wallets. They can leave at any time.
3. The captain sounds the horn. Everyone aboard sees the alarm, and the headstart starts. If the captain stays silent, the
   horn sounds by itself before the voyage ends.
4. Only after the headstart can the captain withdraw and sell.

Boarding closes while the token is so thin that everyone leaving at once would move the price by more than 5%.

The lock covers the locked tokens and nothing else. The captain may hold the same token in another wallet, the issuer of a
stock can freeze it, and while the program has an upgrade key the team can replace it. The site says so next to every lock.

## The site

| Page | What is there |
| --- | --- |
| `/` | the landing: the idea, told by one ship |
| `/ships` | all voyages and the market |
| `/v/<address>` | a voyage: the chart, boarding, the exit, the horn and its replay |
| `/launch` | opening a voyage |
| `/how` | how the lock works, step by step |
| `/captains`, `/c/<name>` | the ranking and the record of a captain |
| `/scan` | an estimate of how fast a wallet leaves its positions |
| `/cards`, `/me` | virtual cards and the captain's earnings |

`Simulate Betrayal` asks the network to let the captain out early and shows the refusal of the program, `PassengersAboard`.
It needs no wallet.

## Not live yet

- The program is not deployed to mainnet, so there are no real voyages to open or board.
- There are no keys from Vibed yet. Trading, the market and the cards have been tested only against the stand-ins in `e2e/`,
  not against the real APIs.
- Nobody has gone through it with a real wallet: the browser tests use a wallet of their own.

## Quick start

You need Node.js 24 and PostgreSQL. The settings are listed in `.env.example`; set them in the environment. Without the keys
the site starts and says what is missing.

```bash
npm ci
npm run migrate        # applies the schema to $DATABASE_URL (PostgreSQL)
npm run dev:web        # the site on http://localhost:3000
npm run start:worker   # the background worker, health check on :8081
npm test               # unit tests
npx playwright install chromium && npm run e2e   # the whole site in a browser, on a fake chain and fake APIs
```

The browser tests create their own database on the server in `$TEST_DATABASE_URL`
(`postgres://postgres:postgres@localhost:5432/postgres` by default).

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
- `apps/worker`: the process that listens to the program, credits captains and raises the alarm, also in Telegram.
- `packages/core`: the rules, the database and the client of the program, shared by the site and the worker.
- `packages/vibed`: the clients of the Terminal API and the Cards API.
- `e2e`: browser tests with a fake chain and fake APIs.
