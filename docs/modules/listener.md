# listener

Owner: artem. Paths: `apps/worker/src/listener/`, `apps/web/src/stream/`, `/api/stream`, `/api/voyages/sync`.

**Purpose.** Turns program events into rows and browser events. Creates the auto-horn by the clock.

**Public API.** Writes `voyages` and `voyage_events`, sends `NOTIFY voyage`; SSE with `StreamEvent`.

**Rules.** Two channels: `logsSubscribe` and a poll every 5 seconds from the last handled signature. The key
`signature + ix_index` makes a repeat harmless.

**How it reads.** Calls are taken from the instructions of a successful transaction, not from its log: a node cuts long logs, so
a horn could be hidden behind other output. The state comes from the `Voyage` account, decoded in the field order of the
program: a change of that order or of an instruction name breaks the listener. `ix_index` is `outer * 1000 + inner`.

**Notes.** The first poll after a start reads the whole history of the program and skips known signatures; the auto-horn waits for
it. `/api/voyages/sync` only passes the signature on (`NOTIFY sync`). A tab that connects late gets the horn again, so the
client must treat a repeated `horn` as one.
