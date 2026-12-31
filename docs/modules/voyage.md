# voyage

Owner: naezo. Paths: `apps/web/src/voyage/`, `apps/web/app/(trade)/`.

**Purpose.** Screens `/`, `/v/:pda`, `/launch`, `/how`: launch, boarding, exit, horn alarm, `Simulate Betrayal`, `Horn Replay`.

**Public API.** Pages only.

**Rules.** The timer is corrected by the time of the last block. The withdraw button turns on only after a successful simulation.
A purchase without a lock survives a closed tab (`localStorage`) and is never repeated. The limits of the guarantee are shown
next to the lock.
