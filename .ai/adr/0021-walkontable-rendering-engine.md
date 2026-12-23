# 0021. Replace the table rendering with the Walkontable engine

- Status: Accepted (reconstructed from history)
- Date: 2012-11-27
- Evidence:
  - 5cbb9d8c44 "experimental: add virtual scrolling to avoid row/column header flicker on mouse scroll" (2012-09-08)
  - 6368ccebba "refactor: move table view to separate file (initial version)" (2012-10-20)
  - e180974be4 "walkontable initial commit" (2012-11-27)
  - 0b1e65b4cd "initial integration with walkontable" (2012-11-29)
  - ff696ecf3e "use cell renderers with Walkontable" (2012-12-03)
  - 2f84e07675 "remove redundant mousewheel code" (2012-12-03)
  - 2659884862 "remove rowHeader, colHeader, blockedCols,, blockedRows files" (2012-12-08)
  - 30814b5ea6 "bump version to 0.8.0-beta1" (2012-12-11)
  - 3fd150c30a "expertimental Walkontable async mode; fixed rendering removed row at last scroll page" (2012-12-12)
  - ce7c1301fe "Walkontable don't render cells that are not in viewport" (2012-12-12)
  - 8d3f1ac76c "Walkontable: avoid skipping table draw frames; allow skipping selection and scrollbar draw frames" (2012-12-14)
  - 4760b2a372 "remove container scrollbars because Handsontable will have its own" (2012-12-14)
  - 225d320027 "restore fill handle in 0.8.0" (2012-12-17)
  - 0316c1579e "new methods `rowOffset`, `colOffset`, `countVisibleRows`, `countVisibleCols`" (2012-12-19)
  - CHANGELOG: 0.6.0, 0.8.0-beta1 to beta4

## Context

Through 2012 the grid wrote one HTML table cell for every data cell. Headers were separate tables (see the record on blocked headers). The 0.6.0 CHANGELOG notes the problem of "row/column header flicker in IE and FF when the grids quickly scrolled", fixed with a virtual scroll element (5cbb9d8c44). The 0.8.0-beta1 CHANGELOG describes the new engine as one that "works smoothly even with data sources above 100 000k rows" (as written).

This record replaces the header tables and the virtual scroll element of 5cbb9d8c44.

## Decision

Move drawing to a separate engine, Walkontable, that draws only the rows and columns that fit in the viewport. Handsontable keeps data, selection, editing, and cell types. Walkontable gets data through callbacks and draws the table, scrollbars, borders, and headers.

## How it works (as built then)

- e180974be4 adds `src/3rdparty/walkontable.js`, a built file labeled "walkontable 0.1". It is joined to the build as third-party code. Where the engine's own source lives is not recorded in the history of this repository.
- `src/tableView.js` (split out on 2012-10-20) builds the Walkontable options: a `table` element, `data` as `instance.getDataAtCell`, the total row and column counts, `offsetRow`, the visible size, header settings, and `cellRenderer`, which calls the cell type's renderer for each drawn cell (ff696ecf3e). The `walkontableConfig` hook (see the record on plugin hooks) runs before `new Walkontable(config)`.
- Walkontable has its own classes for borders, DOM helpers, events, scrolling, scrollbars, selection, table, and mouse wheel. The scrollbars use Dragdealer.
- Only cells in the viewport are drawn (ce7c1301fe). Drawing is scheduled with `requestAnimationFrame` (CHANGELOG 0.8.0-beta2). An experimental asynchronous mode was tried (3fd150c30a).
- Inferred from `tableView.js`: the output is still an HTML `<table class="htCore">`, not a canvas, although the CHANGELOG describes "a canvas type approach".
- The old header files, the mouse wheel code, and the container scrollbars are deleted (2659884862, 2f84e07675, 4760b2a372). `rowOffset`, `colOffset`, `countVisibleRows`, and `countVisibleCols` are added to the API (0316c1579e).

## Alternatives considered

- The virtual scroll element (5cbb9d8c44) was the earlier attempt to fix scroll flicker. It is the only other approach in the history.
- Not recorded: any other rendering library or approach.

## Consequences

- Large data sources become practical, because the cost depends on the viewport and not on the data size.
- Several behaviors had to be rebuilt after the switch. The fill handle was "broken" and was restored in 225d320027. The CHANGELOG lists known issues for 0.8.0-beta4: border clicks, large copy in IE8, large paste in Firefox, scrollbar display with `overflow: auto`, and others.
- IE support was reworked during the beta series: IE8 works from beta2, IE7 from beta3 (CHANGELOG).
- A large third-party file is now part of the main build, so Handsontable and Walkontable versions change together.
- The release is marked as a beta, and the old rendering was dropped without a fallback.

## Open questions / not recorded

- Why a separate engine was built, and where it was developed.
- How the old and the new rendering compared in measured speed. The history has no measurements for it.
