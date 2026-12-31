# Contracts between modules

The code of the contract is `packages/core`. After it lands, a change needs an ADR and the approve of the neighbour's lead
(`peer_approve`, checked by `scripts/land`).

| Part | File in `packages/core/src/` |
| --- | --- |
| Tables | `db/schema.ts` |
| Request and response schemas of the HTTP API, error codes | `api.ts` |
| SSE events, the NOTIFY channel | `events.ts` |
| Voyage phases and times | `voyage.ts` |
| Constants: app name, fees, limits, stock mints | `constants.ts` |
| Program IDL, address, PDA derivation | `program/` |
| Recorded answers of external APIs | `fixtures/` |

## Rules

- Money is micro-USDC in `bigint`; token amounts are base units in `numeric(20,0)`; in JSON both are decimal strings. Time is
  `timestamptz` in the DB and an ISO string in JSON.
- An error is always `{ "error": { "code", "message" } }` with a code from `api.ts`.
- One writer per column. `voyages` is written by listener, except `impact_bps` and `boarding_open` (capacity). `trades`: market
  creates a `pending` row, ledger fills the rest. `trade_intents`: market. `ledger` and `payouts`: ledger; the webhook of a
  top-up changes a payout only through the `payouts.status` transition described in `docs/modules/ledger.md`.
- `NOTIFY voyage, '<pda>'` goes after the commit of the change. The reader takes the fresh row and does not trust the payload.
- `webhook_events` has no column for the body, and no table has card numbers, CVV, one-time codes or wallet links.
- Stored status of a voyage does not exist: everyone calls `voyagePhase(voyage, now)`.
