# ledger

Owner: artem. Paths: `apps/worker/src/trades/`, `apps/web/src/ledger/`, `/me`, `/api/me/earnings`, `/api/me/payout`.

**Purpose.** Reads pending trades from the chain, credits the captain's share, pays out to a card.

**Public API.** The routes above; tables `ledger`, `payouts`.

**Rules.** The share is `floor(partner_fee * 8000 / 10000)` of the actual USDC growth of the fee wallet. A payout has one
idempotency key forever. Transitions of `payouts.status`: `created → processing → completed | failed`, `created → no_funds →
processing`; only `failed` writes a `payout_reversal`, unique by the payout id. The webhook handler of cards makes the last
transition with a conditional update, so a repeated event changes nothing.
