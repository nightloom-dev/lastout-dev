# ADR-0004: the Dazzle design system in the web app

- Status: accepted
- Date: 2027-01-01
- Decided by: naezo chose the style and the addresses of the pages; lead naezo decided the placement and the packages

## Context

The chosen style, Dazzle, lives on the branch `design/dazzle` as a Vite prototype: rules in `docs/design-system.md`, reference
shots, a WebGL ship engine, a landing film and demo data. The product is a Next.js app with real data, roles and `data-testid`
that the scenarios in `e2e/` rely on. The branch is a source to read from; it is never merged.

## Options

1. Merge the prototype and rewire its data. Rejected: it brings a second app, invented voyages and a demo wallet.
2. Redraw the screens in Tailwind from the shots. Rejected: the ship, the stripes and the film would be written twice.
3. Carry over the engine, the stage, the styles and the film nearly as they are; build the screens on our own data and logic.

## Decision

Option 3.

- `apps/web/src/shared/dazzle/engine/` holds the patterns, paints, shaders and both renderers, including the solid, lens and
  renderer files the prototype keeps in `src/film`, because the stage draws with them. `shared/dazzle/stage/` holds the voyage
  scene. `shared/dazzle/ui/` holds the frame, the plates and the wordmark. Shared code imports no module; the stage gets its
  data through its own small interface, and each screen maps our voyage view to it.
- The landing and its film are in `apps/web/src/voyage/landing/`.
- `app/tokens.css` stays the only source of colours, fonts and sizes. The existing Tailwind names keep working and point at
  Dazzle paints, so a screen not yet redrawn already has the new colours. Dazzle classes live in a CSS layer below utilities.
- Invented data, the demo wallet and the `Demo data` plate are not carried over. The screen states only what the data or the
  program holds, even where the mock-up shows more.
- Roles, `data-testid` and the names of buttons and regions do not change.
- The landing opens at `/` and the page with voyages and market at `/ships`. `/ships` appears first; `/` switches last, when the
  landing is ready.
- New packages: `@fontsource-variable/anybody` and `@fontsource-variable/golos-text` (fonts served from our own origin, OFL-1.1),
  `earcut` (triangulates the hull outline, ISC, no dependencies).

## Consequences

- Branches stay under the size limit, so files land before their consumers. Until the screens use them, `knip.json` lists
  `src/shared/dazzle/` and the landing as entries and ignores the three packages. The last task of the transfer removes this.
- No new invariant: the boundary rules already cover the new directories.
