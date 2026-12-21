# 0089. Replace per-plugin index translation hooks with a global index mapper

- Status: Accepted (reconstructed from history)
- Date: 2019-11-08
- Evidence:
  - 6e721b4e10 "Refactored columnSorting plugin - stage 1 (#5057)" (2018-04-30; the earlier local-mapper approach)
  - b267f6c428 "New architecture for record translator (#5945)" (2019-11-08)
  - 929b22cff7 "Refactor HiddenColumns and CollapsibleColumns to be compatible with upcoming IndexMappers (#6547)" (2020-05-06; continuation)
  - b68832dc3e "Using index mappers instead of own created storage for states of sorting (#7276)" (2020-10-19)
  - #5945 "New architecture for record translator"; issues #5751 and #5112 "Global index mapper"
  - Release notes 8.0.0-beta.1; CHANGELOG 8.0.0

## Context

Issue #5112 describes the old system: plugins that reorder, hide, or remove rows (`trimRows`, `columnSorting`, `manualRowMove`) each kept their own index map and translated indexes through the `modifyRow`, `modifyCol`, `unmodifyRow`, and `unmodifyCol` hooks. The result "depends on the particular order of execution". The issue has a table of plugin pairs, and several combinations are marked as not working (for example moving a row in sorted data, or trimming after a move). Pull request #5945 says "even simple connections between plugins make them not working properly (part of them works, but they are handled by workarounds)".

## Decision

Introduce one `IndexMapper` per axis (`rowIndexMapper`, `columnIndexMapper` on the instance) that owns all row and column index state. Plugins register small index maps in it and no longer translate indexes themselves.

## How it works (as built then)

- `src/translations/indexMapper.js` is "the centralised source of truth regarding row and column indexes (their sequence, information if they are skipped in the process of rendering, values linked to them)". It has a built-in cache that is rebuilt only when the data or structure changes.
- Maps live in `src/translations/maps/`: an index sequence map (`VisualIndexToPhysicalIndexMap`), `PhysicalIndexToValueMap`, and `SkipMap`. They are kept in two collections (`mapCollection.js`): skip maps, and other maps. An index skipped in any skip map is not rendered. Maps fire local hooks `init` and `change`.
- Maps follow insert, move, and remove actions on their own, so plugin code for those actions is deleted.
- `src/utils/recordTranslator.js` is removed, and so are the `modifyRow`, `modifyCol`, `unmodifyRow`, `unmodifyCol` hooks and `skipLengthCache`.
- Plugins reworked to use it in the first commit: `trimRows`, `filters`, `manualRowMove`, `manualColumnMove`, `manualColumnFreeze`, `columnSorting`, `columnSummary`, `nestedRows`, `bindRowsWithHeaders`.

## Alternatives considered

The commit history of the pull request shows a "WIP: New architecture for purpose of handling the `BindRowWithHeaders` plugin" that was reverted ("Architecture reverted"). No other alternative is recorded.

## Consequences

- Many breaking changes in 8.0.0: data changed "by reference" and then rendered no longer works; new rows are placed in the source data according to their visual position; `toPhysicalRow` and `toVisualColumn` return `null` for non-existing indexes; `afterLoadData` has new arguments; `after`-prefixed hooks run just before `render`; plugin dependencies are removed (`manualColumnFreeze` no longer uses `manualColumnMove`, `filters` and `nestedRows` no longer use `trimRows`, `collapsibleColumns` no longer uses `hiddenColumns`).
- `ObserveChanges` is no longer enabled by `columnSorting` and becomes deprecated.
- The first beta (2019-11-14) shipped this with an earlier version of the maps; the maps were renamed in May 2020 (see the renderable-indexes record).

## Open questions / not recorded

- Performance measurements; the history mentions optimizations suggested by reviewers but no benchmark.
