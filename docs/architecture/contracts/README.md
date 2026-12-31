# Contracts between modules

APIs and types where modules meet (OpenAPI, `.d.ts`, Rust traits). Fixed in M0.
Changing a contract takes an ADR and a task for the owner of every affected module; both leads accept the ADR.
Until the other module is ready, work against a mock of its contract.

## packages/core

The contract itself is code: `src/schema.ts` (tables), `src/api.ts` (route inputs and the error shape), `src/events.ts` (SSE),
`src/voyage.ts` (`voyagePhase`), `src/constants.ts`, `src/idl.json` and `src/program.ts` (the program and its instructions),
`src/listen.ts` (`LISTEN` with reconnection). Recorded examples are in `fixtures/`. What the types cannot say:

- **Who writes what** follows the table in section 4.1 of the spec. In `voyages`, capacity writes `impact_bps` and
  `boarding_open`, ledger writes `entry_price`, the listener writes the rest. `market` inserts
  `trade_intents` and `pending` trades, `ledger` fills them in.
- **Changes** of a voyage are announced by `NOTIFY voyage, '<pda>'` after the commit. The payload is only the address.
  The other channels (`sync`, `payout`, `card`, `card_otp`) are listed in `../ARCHITECTURE.md`.
- **`horn_at`** holds the captain's own horn. After an auto-horn it stays null; the event has `signature = 'auto:<pda>'`.
- **Money** is `bigint` micro-USDC in the database and a decimal string in JSON. Token amounts are base units.
- **`trades.pda` and `trade_intents.pda`** may point to a voyage that does not exist yet: the captain buys first.
- **`alarms`** is written by the bot after Telegram has accepted a message, one row for a chat and a voyage. Nobody else uses it.
