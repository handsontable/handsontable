# 0030. Compute the rendered range with strategy and filter classes in Walkontable

- Status: Accepted (reconstructed from history)
- Date: 2013-04-10
- Evidence:
  - e4543d06a7 "WalkontableColumnStrategy - initial release; get rid of unpredictable and slow displayColumns" (2013-04-10)
  - b5101589fa "refactor Walkontable to get rid of buggy displayRows/displayColumns/viewportRows/viewportColumns" (2013-04-17)
  - 8cdfa78bdc "implement WalkontableColumnFilter to abstract column index calculations" (2013-04-22)
  - f7aa6b37f3 "implement WalkontableRowFilter to abstract row index calculations" (2013-04-22)
  - 7d14a3b099 "initial release: fixedRowsTop & fixedColumnsLeft" (2013-04-23)
  - 1e5a8f262e "Handsontable 0.8.21" (2013-04-24)
  - 84be8934d7 "create WalkontableRowStrategy (analogous to WalkontableColumnStrategy)" (2013-05-11)
  - 6d6f069a52 "create common class WalkontableCellStrategy" (2013-05-11)
  - 76456861f3 "feature: introduce WalkontableViewport abstraction; fix problem with row header fixed width (now width is dynamically checked)" (2013-05-19)
  - CHANGELOG 0.8.21 and 0.9.0

## Context

The commit subjects call the earlier state "unpredictable and slow" and "buggy". They name the options `displayRows`, `displayColumns`, `viewportRows` and `viewportColumns`, which the user had to set and which Walkontable used to decide what to draw.

## Decision

Remove those four options. Let Walkontable derive the range from the container size and the scroll position, through small classes.

## How it works (as built then)

- Files under `src/3rdparty/walkontable/src/`: `columnStrategy.js` (stretch modes `all`, `last` and `none`), `rowStrategy.js`, `cellStrategy.js` (shared base), `columnFilter.js`, `rowFilter.js`, `cellFilter.js`, `viewport.js`.
- A strategy decides how many rows or columns fit. A filter maps a visible position to a source index.
- Fixed rows and columns use the filter to offset indexes: `fixedRowsTop` and `fixedColumnsLeft` (7d14a3b099).
- `WalkontableViewport` holds viewport size and the dynamic row header width (76456861f3).

## Alternatives considered

Not recorded in the history.

## Consequences

- The four options disappear from the settings. Users who set them lose the effect. Whether a note exists in the changelog beyond 0.8.21: Not recorded in the history.
- Fixed rows and columns exist because of this split. Native scrollbars later reuse them (see that record).

## Open questions / not recorded

- Benchmarks for the new calculation. Not recorded in the history.
