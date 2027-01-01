# Architecture of LastOut

> Fixed in M0 and approved at the M0 demo. `arch-auditor` resolves differences between this file and the code.

## Stack

npm workspaces, TypeScript, Node 24. Next.js 16 and React 19 (`apps/web`), a long-living Node process (`apps/worker`, run by
`tsx`), PostgreSQL with Drizzle, an Anchor 1.0.2 program tested with LiteSVM. Pinned on purpose: `@solana/web3.js` 1.99.0
(ADR-0003). `@anchor-lang/core` 1.0.2 is allowed by the same ADR but not installed: `packages/core/src/program.ts` builds the
instructions from the IDL by hand. Hosting: Fly.io, one image, processes `web` and `worker`.

## Layout

| Path | What | Who |
| --- | --- | --- |
| `programs/captain_protocol/` | the on-chain program and its LiteSVM tests | naezo |
| `packages/core/` | **the contract**: DB schema, types, zod schemas, IDL, instruction builders (`program.ts`), constants, `voyagePhase`, `LISTEN` helper, fixtures, a DB per test (`testing.ts`) | both, by consent |
| `packages/vibed/src/{terminal,cards}/` | HTTP clients of Vibed, used by web and worker | naezo / artem |
| `apps/web/app/` | routes only: a page or a handler calls its module in `apps/web/src/` | by `OWNERS` |
| `apps/web/src/<module>/` | logic and components of a web module | by `OWNERS` |
| `apps/web/src/shared/` | layout, UI primitives, DB pool, session, wallet session and proof, rate limit, counters, `use-load`, error responses; `payouts.ts`, where ledger and cards meet | shared |
| `apps/web/src/shared/dazzle/` | the design system (ADR-0004): `engine` (WebGL), `stage` (the voyage scene), `ui` (frame and plates) | shared |
| `apps/worker/src/<module>/` | worker loops; `apps/worker/src/main.ts` starts them | by `OWNERS` |
| `scripts/genesis.ts`, `scripts/smoke.ts`, `scripts/fleet/` | command line of `fleet`, run by people; talks to the site's API and the RPC node | naezo |
| `scripts/cards-smoke.ts`, `scripts/backup` | live probe of the Cards API, database backup | shared |
| `e2e/` | acceptance scenarios with local stands of Vibed, Telegram and the RPC node | shared |

## Modules

| Module | Purpose | Owner | Doc |
| --- | --- | --- | --- |
| program | locks the captain's position until the horn and the headstart | naezo | `docs/modules/program.md` |
| market | Terminal API proxy, trades, RPC proxy, voyage reads | naezo | `docs/modules/market.md` |
| voyage | landing on `/`, `/ships`, voyage screen, Launch Studio, `/how` | naezo | `docs/modules/voyage.md` |
| capacity | estimates the crew's exit, closes boarding | naezo | `docs/modules/capacity.md` |
| fleet | Genesis voyages and the mainnet smoke script | naezo | `docs/modules/fleet.md` |
| account | wallet sign-in, profiles, captain metrics, counters | artem | `docs/modules/account.md` |
| listener | program events, auto-horn, SSE | artem | `docs/modules/listener.md` |
| ledger | reads trades from the chain, fee shares, payouts, `/me` | artem | `docs/modules/ledger.md` |
| cards | Virtual Card Hub, webhooks, card polling | artem | `docs/modules/cards.md` |
| bot | Telegram alarm and card helper | artem | `docs/modules/bot.md` |
| scanner | "Who Rugged You?" | artem | `docs/modules/scanner.md` |

## Boundaries and contracts

Modules know each other only through `packages/core` and the database: a module never imports another one (INV-6). The rules
of the contract — tables, routes, events, who writes what — are in `contracts/README.md`. `web` and `worker` never call each
other: the only link is PostgreSQL. A `NOTIFY` carries an id, the receiver reads the row:

| Channel | Payload | From → to |
| --- | --- | --- |
| `voyage` | voyage PDA | worker → web (SSE), bot |
| `sync` | transaction signature | web → listener |
| `payout` | payout id | web → ledger, both → web (SSE) |
| `card` | card id | card webhook → web (cards stream) |
| `card_otp` | card id | card webhook → bot |

## Data flows

1. **Launch.** Browser → `/api/trade/build` → Vibed `/build`; the wallet signs the purchase and `open_voyage` together; the
   purchase goes to `/api/trade/submit`, then the lock goes to the RPC proxy and its signature to `/api/voyages/sync`.
2. **Horn.** Program event → listener (WebSocket, or the 5 s poll) → `voyage_events`, `voyages` → `NOTIFY` → web reads the row →
   SSE → browser. The auto-horn starts in the listener by the clock, without a transaction.
3. **Fee.** `/api/trade/submit` writes a `pending` trade → ledger reads the transaction from the chain → `trades`, `ledger`
   (`fee_share`, unique by signature) → `/me`.
4. **Payout.** One DB transaction writes the debit and the `payouts` row → Vibed top-up with a permanent idempotency key →
   webhook completes or reverses it.
5. **Exit to a card.** `/api/trade/build` for the sale and `/api/cards/payment` for the address and the amount → the wallet
   signs the sale and the USDC transfer together → the sale goes to `/api/trade/submit` → only after the chain confirms it the
   transfer goes to the RPC proxy → the card webhook reports the top-up.
6. **Capacity.** Every 30 s: balances + two quotes → `voyages.impact_bps`, `boarding_open` → `NOTIFY`.

## Trust

Amounts come from the chain, never from the client. No private keys on the server. Card details, one-time codes and wallet
links are neither stored nor logged. A Vibed transaction is signed exactly as received.

## Decisions

See `adr/`. This file holds only the result, without the history.
