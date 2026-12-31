# 0152. Wire Walkontable through a dependency-injection composition root and route DOM geometry reads through a GeometryReader

- Status: Accepted (reconstructed from history)
- Date: 2026-07-03
- Evidence:
  - b13a7eebfc "DEV-1986: Walkontable DI composition root + GeometryReader DOM-read proxy" (2026-07-03)
  - #12932

## Context

Walkontable modules reached shared state through a "DAO" layer (`DataAccessObject`, `ScrollDao`) and a `domBindings` object, and read layout (`getBoundingClientRect`, `offsetWidth`, `scrollTop` and similar) directly. #12932 says the refactor "builds the seams needed for future rendering optimizations (a per-draw geometry cache in particular)".

## Decision

Replace the DAO layer with a single composition root, and send every layout-forcing DOM read through an injected `GeometryReader`. The change is declared behavior-preserving. A lint rule enforces the geometry rule.

## How it works (as built then)

- `wire.ts`: `buildContext(wot)` returns an `EngineContext`. Each module has a co-located `create<Module>Deps(ctx)` factory. The dependency types are inferred (`ReturnType<typeof ...>`), not hand-written interfaces. They are held in a private `#deps` field, and constructors take one argument. A read-only `get deps()` exists only on `Table`, `Overlay`, `RowUtils` and `ColumnUtils`, where subclasses or mixins need it.
- `domBindings` is dissolved into flat DOM fields on the deps. The unused legacy `instance` alias was deleted.
- `LiveGeometryReader` passes reads through today. A `CachingGeometryReader` can replace it without touching call sites.
- ESLint rule `handsontable/no-direct-dom-geometry-read` (error), in `.config/plugin/eslint/`, forbids direct geometry reads across Walkontable.
- The Walkontable `AGENTS.md` and the `walkontable-dev` skill were updated with the DI and proxy conventions (730 Walkontable specs pass, per the PR).
- The previously re-exported types `DataAccessObject` and `ScrollDao` were internal and are dropped.

## Alternatives considered

- Not recorded in the history. The PR describes only the chosen design.

## Consequences

- Layout reads become visible and countable in one place. As of the end of this period no caching reader exists in the commits seen (checked only through commit subjects; not verified in the code).
- Contributors and agents must follow the DI rules when adding a module; the lint rule makes breaking the geometry rule a CI failure.

## Open questions / not recorded

- Whether the `CachingGeometryReader` was built. Not recorded in this period's history.
