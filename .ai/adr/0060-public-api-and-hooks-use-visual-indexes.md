# 0060. The public API and hooks use visual indexes, with RecordTranslator for conversion

- Status: Accepted (reconstructed from history)
- Date: 2016-01-18
- Evidence: be9a37d678 "Pass the visual row index to the afterValidate, beforeValidate and poastAfterValidate hooks" (2016-01-18); b6647eef3d "Rename physicalRow and physicalCol to visualRow and visualCol in the cell properties. #3132" (2016-01-18); cb68056531 "Add the unmodifyCol hook … #3091" (2016-02-12); 70f56c74cf "Add implementation of RecordTranslator and move fireing afterColumnSort hook before table render" (2016-09-16); a5d636bec4 "Fix setCellMeta index processing + add additional methods to Core." (2017-01-03); c724e33692 "Changes & test #4409" (2017-07-17); GitHub releases 0.21.0, 0.30.0, 0.34.0

## Context

- Plugins such as column sorting and row moving make the order shown on screen differ from the order in the data array.
- Some hooks and cell-meta methods gave callers physical indexes, others gave visual indexes. Not recorded in the history which callers hit this first.

## Decision

- Anything the user sees or passes to the API uses visual indexes. Data access inside the core converts to physical indexes.
- The conversion is centralized in `src/utils/recordTranslator.js` with the Core methods `toVisualRow`, `toVisualColumn`, `toPhysicalRow`, and `toPhysicalColumn`.

## How it works (as built then)

- 0.21.0 (2016-01): `afterValidate` receives visual rows (#3132). The release note tells users of the sorting plugin to call `translateRow` where they need the physical row. The cell property names change from `physicalRow` and `physicalCol` to `visualRow` and `visualCol`.
- `RecordTranslator` (2016-09-16) calls the `unmodifyRow` and `unmodifyCol` hooks. `unmodifyCol` was added on 2016-02-12 (#3091).
- 0.30.0: `setCellMeta` takes visual indexes. a5d636bec4 routes it through `recordTranslator.toPhysical` and adds `spliceCellsMeta` and `getCellMetaAtRow`.
- 0.34.0: `beforeGetCellMeta`, `afterGetCellMeta`, and `afterSetCellMeta` use visual coordinates (#4409). Tests for visual indexes continue in 3bc5135bcb (#4377).

## Alternatives considered

Not recorded in the history.

## Consequences

- Three breaking releases (0.21.0, 0.30.0, 0.34.0) changed which index a hook or method receives, so the rule was applied method by method over 18 months, not at once.
- Plugin authors must convert indexes themselves when they cross between layers.

## Open questions / not recorded

- Why the first change was made on hooks (validation) and not on the whole API.
- Whether any API still receives physical indexes. Not checked.
- Scope note: the first implementing commits are in January 2016. The `RecordTranslator` class, which formalizes the rule, arrives in September 2016.
- Record dated by be9a37d678, the first commit that passes a visual row to a hook.
- Release dates: 0.21.0 and 0.30.0 and 0.34.0 are in the GitHub release list, which the repository CHANGELOG.md points to.
