# 0106. Walkontable is refactored behind a facade and declared not part of the public API

- Status: Accepted (reconstructed from history)
- Date: 2022-01-10
- Evidence:
  - 4c2858deff "Refactoring of walkontable (#9005)" (2022-01-10)
  - 9aa8035f7f "Docs: Add a release note and migration guide entry about Walkontable not being part of public API (#9550)" (2022-06-15)
  - #9005, #9550
  - CHANGELOG 12.0.0: `hot.view.wt` renamed to `hot.view._wt`
  - Migration guide 11.1 to 12.0

## Context

Walkontable is the rendering engine inside Handsontable. Its classes depended on each other directly, and some applications reached into `hot.view.wt`. Every internal change risked breaking those applications.

## Decision

1. Refactor Walkontable with inversion of control and dependency injection through constructors, a data access object, and a facade layer that keeps the old API for Handsontable code.
2. Rename `hot.view.wt` to `hot.view._wt` to show that Walkontable is not public API (12.0.0).

## How it works (as built then)

- Core and clone (overlay) code are split. A `wtSettings` service holds settings. A `facadeGetter` provides the facade.
- The pull request author states that the facade grows with every internal change. The author recommends a future rewrite with a new API instead of keeping the facade. The history shows no such rewrite in this period.
- The 12.0.0 release notes and the migration guide say Walkontable is not part of the public API and may change in any release.
- A related fix, "Fix the Walkontable viewport calculations for oversized rows and columns (#9542)", used the new structure.

## Alternatives considered

The pull request names a full rewrite with a new API as a later option. Why it was not done now is not recorded in the history.

## Consequences

- Breaking for code that used `hot.view.wt`.
- Later features (RTL overlays, accessibility focus handling) change Walkontable internals without a public deprecation step.
- The facade keeps the old method surface, so the code base carries two layers.

## Open questions / not recorded

- Which applications used `hot.view.wt`, and how many. Not recorded in the history.
