# e2e

End-to-end scenarios of the whole app, one file per scenario.

A scenario marked `test.fixme` waits for its screens. Enable it, by removing the mark, once they are merged.
The scenarios run against a local database and recorded answers of the market and the chain: no real money moves.

What the scenarios expect from the environment:

- the database and the fake chain hold four voyages, found on the home page by name: `Steady` (active, more than an hour before unlock,
  someone else is the captain), `Horn` (the horn has sounded, the head start is running) and `Ashore` (the head start is
  over), with the test wallet as the captain of these two; and `Aboard` (active, more than an hour before unlock, someone
  else is the captain, the test wallet already holds its token, and the market builds a sale of it);
- `NKE` is a listed stock with the mint as mainnet answered it; `seedVoyage('NKE')` starts a voyage on it, and none is there before;
- the scenarios reach the same database through `DATABASE_URL`;
- the browser has a wallet named `Test Wallet` that signs everything and counts its prompts in `window.testWallet.prompts`:
  a scenario gets it by importing `test` from `wallet.ts` instead of `@playwright/test`.

`Leaving` (the horn has sounded, someone else is the captain, the test wallet holds its token) is only made by `seedVoyage`.

A scenario that changes a voyage, or needs a fresh head start, begins with `seedVoyage(name)` from `stand.ts`: it adds a new voyage
of that name, which the home page shows first, and resets what the wallet holds of its token. So a scenario can run twice.

Playwright starts the fake Cards API (`cards-api.ts`), one process that is both the Solana node and the Terminal API (`node.ts`, the
rules of the chain are in `ledger.ts`) and the real worker. It creates the empty database `lastout_e2e` (`prepare-db.ts`) on the
PostgreSQL server of `TEST_DATABASE_URL`, by default `localhost:5432`.

`worker.ts` starts the real worker for the scenarios that need it. Give it only the variables of the loops under test.
`ac-10` gives it a fake Telegram (`telegram-api.ts`) through `TELEGRAM_API_URL`.
