# 0080. Move sorting state and API into the ColumnSorting plugin and make its parts reusable by MultiColumnSorting

- Status: Accepted (reconstructed from history)
- Date: 2018-04-30
- Evidence:
  - 6e721b4e10 "Refactored columnSorting plugin - stage 1 (#5057)" (2018-04-30)
  - ac913fd611 "Refactored columnSorting plugin - stage 2 (#5228)" (2018-07-04)
  - 5ee45d595a "ColumnSorting refactor & changes for MultiColumnSorting (#5411)" (2018-09-26)
  - 5ead7143ba "The `ColumnSorting` plugin expose common parts to the `MultiColumnSorting` plugin (#5458)" (2018-10-30)
  - 1e3c8cc112 "The `MultiColumnSorting` plugin use common parts of the `ColumnSorting` plugin (#152)" (2018-10-30; Pro repository)
  - #5057, #5411, #5457
  - Release notes 3.0.0 and 6.0.0 (breaking changes)

## Context

Pull request #5057 says the plugin was refactored "for purpose of adapt it to work with global `ArrayMapper` which may be created soon". Sorting state lived on the Handsontable instance (`sortIndex`, `sortColumn`, `sortOrder`, and a `sort` method). Pull request #5411 adds a second goal: the plugin "works seamlessly with the new `MultiColumnSorting` plugin for Handsontable Pro". Issue #5457 asks that the multi-column plugin "should not duplicate the code".

## Decision

Do it in stages.

1. Stage 1 (3.0.0): remove sorting state and the `sort` method from the instance and keep them on the plugin; use a local rows mapper like `manualRowMove` and `trimRows`.
2. Stage 2 and #5411 (6.0.0): rewrite the plugin so its engine is shared with `MultiColumnSorting`.
3. #5458 and #152 (6.2.0): split the shared parts into modules that both plugins import.

## How it works (as built then)

- `src/plugins/columnSorting/columnStatesManager.js`, `comparatorEngine.js`, `domHelper.js`, `utils.js`, `rowsMapper.js`, and `sortFunction/{date,default,numeric}.js`.
- The `sortOrder` value changes from `true/false/undefined` to `'asc'/'desc'/'none'` (3.0.0).
- Options move into the plugin object: `sortFunction` becomes `compareFunctionFactory`, `sortIndicator` becomes `indicator`, and the first state goes under `initialConfig`. Comparators receive plain values instead of `[index, value]` pairs. `sort` takes an object: `{ column: 0, sortOrder: 'asc' }` (6.0.0).
- `headerAction` can disable sorting by header click; indicators are shown by default (6.0.0).
- Translation still goes through `modifyRow` and `unmodifyRow`, with "an extra `if` in `onModifyRow` and `onUnmodifyRow` listeners" (#5057).

## Alternatives considered

Not recorded in the history. Issue #5457 rejects code duplication between the two plugins.

## Consequences

- Two breaking releases (3.0.0 and 6.0.0) for one plugin.
- Sorting remained one of several plugins translating indexes through hooks; the global index mapper (2019-11-08, see its record) replaces that approach. By 2020-10-19 `b68832dc3e` "Using index mappers instead of own created storage for states of sorting (#7276)" moves sorting state to index mappers.

## Open questions / not recorded

- Why the work was split into stages across five months.
- The reasons for each renamed option beyond the release notes.
