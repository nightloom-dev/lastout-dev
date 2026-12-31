# ADR-0003: npm workspaces and the product stack

- Status: accepted
- Date: 2026-12-31
- Decided by: lead naezo, from the stack section of the spec

## Context

The spec fixes the stack and a workspace layout (`programs/`, `packages/core`, `apps/web`, `apps/worker`). The template tooling
expects `src/contracts` and `src/modules`. Two machines work in parallel, so paths must split cleanly between them.

## Decision

- Layout as in `ARCHITECTURE.md`. It replaces `src/contracts` and `src/modules` of ADR-0002: the contract is `packages/core`, a
  module is a directory `apps/web/src/<module>`, `apps/worker/src/<module>` or `packages/vibed/src/<client>`. Files under
  `apps/web/app/` are thin routes. The boundary rules move to these paths; `jscpd`, `knip` and `vitest` read all workspaces.
- `packages/vibed` holds the HTTP clients of Vibed: web and worker both need them, and they are not a contract.
- Pinned exactly: `@solana/web3.js` 1.99.0 (3.x is a different API; Anchor and wallet-adapter use 1.x) and
  `@anchor-lang/core` 1.0.2 (same version as the program). `@solana/spl-token` for token accounts.
- Web: `next` 16, `react`, `react-dom`, `@solana/wallet-adapter-react`, `@solana/wallet-adapter-base`, `lightweight-charts` 5,
  `tailwindcss` 4 with `@tailwindcss/postcss`; `@types/react`, `@types/react-dom`.
- Data: `drizzle-orm`, `drizzle-kit` (SQL migrations), `pg` with `@types/pg` (a direct connection: `LISTEN` needs it), `zod`.
- Worker: `tsx` runs TypeScript sources in production, `grammy` for the bot.
- Program: `anchor-lang` (with `init-if-needed`) and `anchor-spl` 1.0.2; tests in Rust with `litesvm` 0.10 and the
  `solana-{keypair,message,signer,transaction}` 3.x crates it uses. `litesvm` 0.15 does not compile next to Anchor 1.0.2 with the
  versions Cargo picks. Anchor's own macro crates are held at 1.0.2 by `Cargo.lock`: update it only with `--precise`.
- `cargo build-sbf` of Agave 3.1.8 builds the program (`scripts/install-solana`). `verify` builds and tests it only when it changes.

## Consequences

- Every package above is in `deps.allow`; anything else takes a new ADR.
- `init-if-needed` is used for one account, the captain's token account in `withdraw`; it is an associated account, so it cannot
  be reinitialized by someone else.
