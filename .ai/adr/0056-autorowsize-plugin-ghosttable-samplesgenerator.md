# 0056. Measure row heights and column widths with a ghost table and a samples generator

- Status: Accepted (reconstructed from history)
- Date: 2015-07-06
- Evidence:
  - c0a139c36c (2015-07-06; adds `autoRowSize/autoRowSize.js`, `utils/ghostTable.js`, `samplesGenerator.js`; refs issue #493)
  - 4def94c5b5
  - 6a32e66e58 (merge, #493, 2015-07-09)
  - 68fc4270f2 (2015-12-21; `samplingRatio` setting)
  - Issue #493 "Row height changes when scrolling horizontally"
  - First contained in tag 0.16.0

## Context

Issue #493 reports that row heights change when the user scrolls horizontally.
Row height was read from rendered cells, so it depended on which columns were in the viewport.

## Decision

Measure sizes off-screen.
A `GhostTable` renders a sample of cells in a hidden table.
A `SamplesGenerator` picks the sample.
A new plugin, `autoRowSize`, stores the heights.
`autoColumnSize` was refactored to use the same two helpers.

## How it works (as built then)

- In the 0.16.0 plugin: `CALCULATION_STEP = 50` rows per pass and `SYNC_CALCULATION_LIMIT = 500` rows calculated at once. A heights cache holds the result.
- `SamplesGenerator` reads values through `getDataAtCell`.
- `samplingRatio` (December 2015) lets the user set how many cells are sampled.

## Alternatives considered

- Not recorded in the history.

## Consequences

- Heights no longer depend on the rendered columns. Inferred from the issue title and the design, not from a test result in the commits.
- Large tables are calculated in steps, so first render is not blocked. Inferred from the constants.
- Estimated sizes can differ from real sizes for cells outside the sample. Inferred.

## Open questions / not recorded

- Measurements. Not recorded in the history.
- Why 50 and 500. Not recorded.
