# capacity

Owner: naezo. Path: `apps/worker/src/capacity/`.

**Purpose.** Every 30 seconds estimates how far the price falls if the whole ship leaves, and closes boarding above 5%.

**Public API.** Writes `voyages.impact_bps` and `voyages.boarding_open`, sends `NOTIFY voyage`.

**Rules.** Both prices (the whole volume and a small part) come from one source. Falls back to Jupiter when the Terminal API
refuses the volume. When Jupiter finds no buyers for the whole volume (`ROUTE_PLAN_DOES_NOT_CONSUME_ALL_THE_AMOUNT` or
`NO_ROUTES_FOUND`), the impact is 10000 bps and boarding closes; any other failure keeps the previous estimate.
