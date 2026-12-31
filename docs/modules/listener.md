# listener

Owner: artem. Paths: `apps/worker/src/listener/`, `apps/web/src/stream/`, `/api/stream`, `/api/voyages/sync`.

**Purpose.** Turns program events into rows and browser events. Creates the auto-horn by the clock.

**Public API.** Writes `voyages` and `voyage_events`, sends `NOTIFY voyage`; SSE with `StreamEvent`.

**Rules.** Two channels: `logsSubscribe` and a poll every 5 seconds from the last handled signature. The key
`signature + ix_index` makes a repeat harmless.
