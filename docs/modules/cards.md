# cards

Owner: artem. Paths: `packages/vibed/src/cards/`, `apps/worker/src/cards/`, `apps/web/src/cards/`, `/cards`, `/api/cards`,
`/api/webhooks`.

**Purpose.** Virtual Card Hub: the sandbox for guests, live cards for listed captains, webhooks, activation polling.

**Public API.** The routes above and the `cards` client, which ledger uses for payouts.

**Rules.** The owner is checked in every request. Card details need a fresh wallet signature and are answered with `no-store`.
Bodies of answers and webhooks are never logged. HMAC is checked on the raw body before parsing.
