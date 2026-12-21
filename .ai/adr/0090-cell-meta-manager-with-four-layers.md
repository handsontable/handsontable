# 0090. Extract cell meta handling from Core into a manager with four prototype-linked layers

- Status: Accepted (reconstructed from history)
- Date: 2020-01-13
- Evidence:
  - a69c0ee817 "Extracted Cell-Meta logic from Core to separate module (#6254)" (2020-01-13)
  - #6254 "Extracted Cell-Meta logic from Core to separate module"; issue #6233
  - CHANGELOG 8.0.0: "Extracted Cell-Meta logic from Core to separate module. (#6254)"; "The `CellMeta` manager was refactored for future features and improvements. (#6233)"
  - First tagged in 8.0.0-beta.2

## Context

The pull request says cell meta logic was spread through `Core`. It describes the aim: "extract all cell-meta logic from the Core module to separate modules", placed "as close as possible to source data and record translator logic". The 8.0.0 changelog calls the refactor "for future features and improvements"; no feature is named.

## Decision

Introduce a `MetaManager` in `src/dataMap/metaManager/` that keeps four layers of meta objects linked by the prototype chain.

## How it works (as built then)

- Layers (from the pull request): `GlobalMeta` is a prototype object holding all defaults; `TableMeta` is an instance of `GlobalMeta` with the settings passed to the constructor and is what `getSettings()` returns; `ColumnMeta` is a prototype for every `columns` entry; `CellMeta` is an instance of `ColumnMeta` for one rendered cell. A missing property is looked up through the prototype chain up to `GlobalMeta`.
- Changing a property in `GlobalMeta` is visible in the other layers. Changing `TableMeta` or `CellMeta` has no effect on other layers; `ColumnMeta` changes are visible only in `CellMeta`.
- Files: `metaManager/index.js`, `lazyFactoryMap.js` (cell meta is created lazily), `metaLayers/{globalMeta,columnMeta,tableMeta,cellMeta}.js`, `metaSchema.js`, `utils.js`.
- `src/defaultSettings.js` (2,826 lines deleted) becomes `metaSchema.js` (2,928 lines). The old `DefaultSettings` prototype is replaced by it.
- E2e specs cover `getCellMeta`, `spliceCellsMeta`, `minRows`, `minCols`, `minSpareRows`, and `minSpareCols`.

## Alternatives considered

Not recorded in the history.

## Consequences

- `GlobalMeta` and the schema became the single place where option defaults are defined; later changes to options go through `metaSchema.js`. That is an inference from the file layout.
- CHANGELOG 8.0.0 lists the refactor under #6254 and #6233.
- Cell meta is created lazily by a factory map, so unrendered cells do not hold meta objects (inferred from `lazyFactoryMap.js`).

## Open questions / not recorded

- What "future features" the refactor prepared for.
- Memory and speed results of lazy creation.
