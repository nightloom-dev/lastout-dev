# scanner

Owner: artem. Paths: `apps/web/src/scanner/`, `/scan`, `/api/scan`.

**Purpose.** Shows how fast a wallet leaves its positions, as an estimate, and leads to a launch.

**Public API.** `POST /api/scan`, `GET /api/scan/:wallet`.

**Rules.** No accusing words. Cached for a day, at most 5 runs per hour from one IP.
