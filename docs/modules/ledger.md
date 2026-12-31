# ledger

Owner: artem. Paths: `apps/worker/src/trades/`, `apps/web/src/ledger/`, `/me`, `/api/me/earnings`, `/api/me/payout`.

**Purpose.** Reads pending trades from the chain, credits the captain's share, pays out to a card.

**Public API.** The routes above; tables `ledger`, `payouts`.

**Rules.** The share is `floor(partner_fee * 8000 / 10000)` of the actual USDC growth of the fee wallet. A payout has one
idempotency key forever. Transitions of `payouts.status`: `created → processing → completed | failed`, `created → no_funds →
processing`; only `failed` writes a `payout_reversal`, unique by the payout id. The webhook handler of cards makes the last
transition with a conditional update, so a repeated event changes nothing.

**Who sends.** `POST /api/me/payout` only writes the debit and the `payouts` row; the worker calls the top-up (`sendPayout`), at
once after `NOTIFY payout` and then every 10 seconds until the answer is clear. A wallet has one open payout at a time: the
top-up event does not name the payout, so the card must point to one.

**For the webhook of cards.** Call `settleTopup` and `returnCardPayouts` from `apps/web/src/shared/payouts.ts` inside the
transaction that marks the event as handled. `card.failed` also returns completed payouts: the API gives those top-ups back to
our balance. It is the only way from `completed` to `failed`.
