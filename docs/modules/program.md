# program

Owner: naezo. Path: `programs/captain_protocol/`.

**Purpose.** Holds the captain's tokens in a vault owned by the `Voyage` PDA. The only way out is `withdraw`, after the horn (or
the auto-horn) and the headstart.

**Public API.** Instructions `open_voyage`, `add_stake`, `sound_horn`, `withdraw`; events `VoyageOpened`, `StakeAdded`,
`HornSounded`, `CaptainExited`; error `PassengersAboard` = 6000. The IDL is committed to `packages/core/src/program/`.

**Rules.** No admin instruction, config or fee. All transfers are `transfer_checked`. `withdraw` creates the captain's token
account if it is missing: a simulation must end with `PassengersAboard`, not with an Anchor account error.
