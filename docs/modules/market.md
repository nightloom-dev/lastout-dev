# market

Owner: naezo. Paths: `packages/vibed/src/terminal/`, `apps/web/src/market/`, `/api/market`, `/api/trade`, `/api/rpc`,
`/api/voyages` (reads).

**Purpose.** The browser's only door to the Terminal API and the RPC node. Keeps the keys on the server, caches, limits by IP. Server code of other modules (account, scanner, the worker) opens its own RPC connection.

**Public API.** The routes above and the `terminal` client (`tokens`, `search`, `token`, `candles`, `trades`, `quote`, `build`,
`submit`), which capacity will also use. `sellImpactBps(client, { wallet, mint, amount })` of the same package tells how far the
price falls if `amount` base units are sold at once; `voyageVolume(db, pda)` of `@lastout/core/volume` gives that amount for
a ship.

**Rules.** The transaction from `/build` is passed on byte for byte. A `buy` for a voyage is refused with `BOARDING_CLOSED` when
the phase is not `active`, and for a passenger also when boarding is closed; a `sell` is never refused by us. A sale built
without a usable quote shows zero for the unknown numbers. A passenger's `buy` is also refused with `BOARDING_CLOSED` when,
with the tokens it brings, the impact of the whole ship leaving is above `MAX_IMPACT_BPS`. Both prices come from the
Terminal API, or both from Jupiter; if neither answers, `boardingOpen` alone decides. On 429 the last data is served with its age.

**Proxy.** Token pictures are served by `GET /api/market/:mint/logo`: the `logo` of a token in our answers points there.
Every data answer has an `Age` header in seconds. Errors of the clients are `VibedError` of `packages/vibed/src/cards`.

**Trades.** `/api/trade/build` notes who builds what in `trade_intents`; `/api/trade/submit` sends only a transaction noted
for that wallet and writes a `pending` trade, whose amounts are read from the chain later. One address gets 60 calls a minute
over the three routes, and separately 60 calls a minute to `/api/rpc`.

**Refusals of a purchase.** `NOT_CAPTAIN` (403): a captain's purchase for someone else's voyage. `STAKE_LIMIT` (400): a stake
outside the captain's limits. `BELOW_MINIMUM` (400): a passenger's purchase under the minimum. `TRADE_UNCONFIRMED` (502) from
`/api/trade/submit` is not a refusal: the trade may have been sent, so the client must check before it repeats.
