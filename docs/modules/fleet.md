# fleet

> Not in the code yet: planned for M1.

Owner: naezo. Paths: `scripts/genesis.ts`, `scripts/smoke.ts`, `scripts/fleet/`.

**Purpose.** Opens and prolongs the team's Genesis voyages, checks the full cycle in mainnet.

**Public API.** Command line. Run only by people: it signs with local keys and spends real money.

Both need `RPC_URL`, `NEXT_PUBLIC_PROGRAM_ID`, `NEXT_PUBLIC_SITE_URL` and a Solana CLI key file; without `--yes` they only print the plan.

- `npx tsx scripts/smoke.ts --key <file> --mint <address> [--usdc 10] [--yes]`
- `npx tsx scripts/genesis.ts --key <file> [--usdc 10] [--yes] <mint>...`: run at least daily until the winners are announced.

The scripts do not give the team wallet its `Genesis Captain` mark (`users.is_genesis`): set it in the database separately.
