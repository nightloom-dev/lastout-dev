# cards

Owner: artem. Paths: `packages/vibed/src/cards/`, `apps/worker/src/cards/`, `apps/web/src/cards/`, `/cards`, `/api/cards`,
`/api/webhooks`.

**Purpose.** Virtual Card Hub: the sandbox for guests, live cards for listed captains, webhooks, activation polling.

**Public API.** The routes above and the `cards` client, which ledger uses for payouts.

**Rules.** The owner is checked in every request. Card details need a fresh wallet signature and are answered with `no-store`.
Bodies of answers and webhooks are never logged. HMAC is checked on the raw body before parsing.

**Webhooks.** An event and all it changes are one database transaction; its id is the key, so a repeat does nothing. After the
commit web sends `NOTIFY card, '<card id>'` for any event of a card and `NOTIFY card_otp, '<card id>'` for a payment code. The
code itself is never sent: the listener reads it from the API.

**Worker.** Every 30 seconds it asks about cards that are not settled, because no webhook says that a card is on. Below $100 it
resets the sandbox, which removes the cards of all guests.

**Hub.** `GET /api/cards/stream` sends the id of an own card when something happens to it, and the page reads the card again.
Only sandbox cards take simulated money; a live card is loaded by a payout. For a local run set `VIBED_API_URL` to the fake
server from `packages/vibed/src/cards/testing.ts`.

**Payment for a sale.** `POST /api/cards/payment` takes `cardPaymentInput` and a header `Idempotency-Key` (8-64 characters, one
per sale, the same for a repeat). It answers with the largest top-up that `maxPay` covers with all fees. The client sends exactly
`payAmount` to `payAddress`, after the sale is confirmed. Only an own live card: a sandbox address would swallow real USDC.
