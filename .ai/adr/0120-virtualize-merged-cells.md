# 0120. Virtualize very wide or tall merged cells, behind an opt-in `virtualized` option

- Status: Accepted (reconstructed from history)
- Date: 2024-10-03
- Evidence:
  - fbc95c118d "Add support rows/columns virtualization for merged cells (#11162)" (2024-10-03)
  - 3f2ad1ea20 "Add documentation about merged cells virtualization feature (#11219)" (2024-10-30)
  - 18219cd1c7 "Add missing API Docs about merge cells virtualization mode (#11320)" (2024-12-17)
  - #11162
  - CHANGELOG 15.0.0: "Added support for row and column virtualization of merged cells. #11162"

## Context

Merged cells with a very large `rowspan` or `colspan` (the PR names 100 or more) were slow to render. The PR says the goal is to raise rendering performance of such cells "by utilizing the power of DOM virtualization - rendering only the visible part of merged cells".

## Decision

Add a `virtualized` flag to the `mergeCells` option. When it is `true`, the engine renders only the visible part of a merged cell. The flag defaults to off "for compatibility reasons". Add two scroll options, `viewportColumnRenderingThreshold` and `viewportRowRenderingThreshold`, to reduce flicker while scrolling fast.

## How it works (as built then)

- Option shapes: `mergeCells: [ {row, col, rowspan, colspan} ]` still works and equals `{ virtualized: false, cells: [...] }`. The new form is `mergeCells: { virtualized: true, cells: [...] }`.
- Walkontable changes: `calculator/calculationType/renderedRows.js` and `renderedColumns.js`, `viewport.js`, `table.js`, `selection/border/border.js` and `selection/scanner.js` (the selection border of a partly rendered merged cell).
- `handsontable/src/dataMap/metaManager/metaSchema.js` gained the two threshold options. Both default to `0`, meaning a row or column renders as soon as its first or last edge is fully visible in the viewport.
- The PR text describes the thresholds as a way to "almost completely hide the fact that there is a virtual DOM running underneath".

## Alternatives considered

Not recorded in the history. The default-off flag is the only alternative mentioned: virtualization could have been made the default, and the PR chose compatibility.

## Consequences

- Two code paths exist for merged cells: complete rendering and virtualized rendering.
- The thresholds are core options, not options of the merge plugin. Their docs say they are ignored when `renderAllRows` or `renderAllColumns` is `true`, so they work for all rows and columns, not only merged cells.

## Open questions / not recorded

- Known limitations of the virtualized mode. They may be in the guide of #11219; not read.
