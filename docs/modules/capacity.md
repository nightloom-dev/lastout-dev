# capacity

> Not in the code yet: planned for M2.

Owner: naezo. Path: `apps/worker/src/capacity/`.

**Purpose.** Every 30 seconds estimates how far the price falls if the whole ship leaves, and closes boarding above 5%.

**Public API.** Writes `voyages.impact_bps` and `voyages.boarding_open`, sends `NOTIFY voyage`.

**Rules.** Both prices (the whole volume and a small part) come from one source. Falls back to Jupiter when the Terminal API
refuses the volume.
