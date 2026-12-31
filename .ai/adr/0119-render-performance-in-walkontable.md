# 0119. Improve render speed in three steps: single-pass viewport calculators, cached cell nodes, cheaper CSS selectors

- Status: Accepted (reconstructed from history)
- Date: 2024-07-24
- Evidence:
  - 86a38efcfd "Refactor Walkontable viewport calculators (improve render performance) (#11069)" (2024-07-24); the same change was cherry-picked as 7541a88c15 (2024-07-25 commit date)
  - eafbc4a580 "Add nodes caching for cells (#11264)" (2024-12-17)
  - b880b3059d "Speed up the rendering performance  (#11443)" (2025-02-19)
  - #11069, #11264, #11443
  - CHANGELOG 14.5.0: "Improved the rendering performance. #11069"
  - CHANGELOG 15.1.0: "Changed the approach to how the table is rendered by reusing the cell nodes. #11264"
  - CHANGELOG 15.2.0: "Sped up the rendering performance for themes. #11443"

## Context

Walkontable (`handsontable/src/3rdparty/walkontable`) renders only the rows and columns in the viewport. Scrolling and arrow-key navigation run its render cycle repeatedly, so its cost is visible. The three PRs measure that cost with navigation and scrolling scenarios, on a 1000 by 1000 dataset in #11069.

## Decision

Three separate changes, each aimed at the render cycle:

1. Compute the rendered, fully visible and partially visible indexes in one loop instead of three loops from index 0.
2. Create each cell element once, keep it, and reuse it in later render cycles. Only the content is updated.
3. Rewrite the SCSS selectors for border radius and selection header borders so the browser matches them faster.

## How it works (as built then)

- #11069: `walkontable/src/calculator/calculationType/` holds `renderedRows.js`, `fullyVisibleRows.js`, `partiallyVisibleRows.js` and the column equivalents. The old `renderAllRows.js` and `renderAllColumns.js` moved there as `renderedAllRows.js` and `renderedAllColumns.js`. The PR gives "up to 3 times faster", about 50% for scrolling from the middle of 1000 rows, and no change near the top-left corner.
- #11264: `walkontable/src/renderer/` (`cells.js`, `rows.js`, `colGroup.js`, `rowHeaders.js`, `columnHeaders.js`) keeps the elements held by the existing `OrderView` and skips work for them. For example, `rows.js` gained `hasStaleContent(visualIndex)` and now changes the even and odd row classes only when the current class is wrong. The PR says "up to 40% faster" and no change with `renderAllRows` or `renderAllColumns` set, because nothing is virtualized then.
- #11443: `handsontable/src/styles/base/_base.scss` and `_border-radius.scss`. The PR says the table renders "almost twice as fast" and adds a missing `htColumnHeaders` class for nested headers.

## Alternatives considered

Not recorded in the history.

## Consequences

- Cell elements now live across render cycles. Renderers receive a reused `td` and must reset what they changed. This follows from the design; the history does not list it as a documented rule. Inferred from the code.
- Later changelog entries for 16.1.0 and 16.1.1 fix row misalignment with `autoRowSize` (for example #11736, #11849). The history does not link those to this change.

## Open questions / not recorded

- Whether the numbers hold outside the author's machine. The PRs report local measurements only.
