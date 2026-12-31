# 0086. Render Walkontable tables with one renderer per table section

- Status: Accepted (reconstructed from history)
- Date: 2019-07-25
- Evidence:
  - 9e8b832404 "Refactor Walkontable table renderers (#6089)" (2019-07-25)
  - #6089 "Refactor Walkontable table renderers"
  - First tagged in 7.1.1

## Context

Walkontable, the rendering and virtualization layer under Handsontable, built its DOM in one large file, `src/3rdparty/walkontable/src/tableRenderer.js` (666 lines). Pull request #6089 says the change "makes table rendering easier to maintain" and that it helps "to implement an EcoRendering idea in the feature". 

## Decision

Split table rendering by DOM section. Each child list of a `<table>` is rendered by its own unit, called `OrderView` internally, and a specialized renderer wraps each unit.

## How it works (as built then)

- New directory `src/3rdparty/walkontable/src/renderer/`: `_base.js`, `colGroup.js`, `columnHeaders.js`, `rowHeaders.js`, `cells.js`, `rows.js`, `table.js`, and an `index.js` that wires them.
- The pull request diagram maps `<colgroup>` to `ColGroupRenderer`, `<thead>` rows to `ColumnHeadersRenderer`, each `<tr>` to `RowsRenderer`, and the `<th>` and `<td>` cells to `RowHeadersRenderer` and `CellsRenderer`.
- Helpers `utils/orderView/` and `utils/nodesPool.js` hold the node reuse logic. `tableRenderer.js` is deleted. The viewport calculators gain `calculator/constants.js`.
- `src/3rdparty/walkontable/src/polyfilled.js` and `overlay/debug.js` are removed in the same change.

## Alternatives considered

Not recorded in the history.

## Consequences

- Later records in this period build on this structure: the renderable-index change (2020-05-06) edits `renderer/columnHeaders.js`, and the Walkontable CSS split (2019-10-29) follows it.
- The "EcoRendering" idea is named but no commit in this period implements it under that name.

## Open questions / not recorded

- What "EcoRendering" meant beyond the one sentence in the pull request.
- Measured rendering performance before and after; the pull request body read for this record gives none.
