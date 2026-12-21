# 0049. Compute the rendered range with a viewport calculator instead of row and column strategies

- Status: Accepted (reconstructed from history)
- Date: 2014-10-14
- Evidence:
  - a94e224087 (2014-10-14; first calculator commit)
  - 5b30537607 (adds `viewportCalculatorOverride`, used by `mergeCells`)
  - 53106d3df7, 9a177a401c (removes the row strategy)
  - 43f0eddfa8 (2014-11-03; new setting `viewportRowRenderingOffset`)
  - 763d97df0f, 54cb82f952 (2014-11-04; same approach for columns)
  - 6d41cda82a
  - 6f9d2a7db1 "new column algorithm" merge and 785561361b "move fastDraw logic into WalkontableViewport" (January 2015)

## Context

Walkontable decided which rows and columns to render with "strategy" objects.
Merged cells and fixed overlays had to patch that decision from outside.

## Decision

Introduce `WalkontableViewportCalculator`.
It takes the viewport size and scroll position and returns the first and last rendered and visible index.
Remove the row strategies.
Do the same for columns.

## How it works (as built then)

- The calculator class comment lists four results: `renderStartRow`, `renderEndRow`, `visibleStartRow`, and `visibleEndRow`. Columns have the same pair.
- Rendered range is wider than the visible range. A new setting, `viewportRowRenderingOffset`, sets how many extra rows to render.
- `mergeCells` can replace the calculation through `viewportCalculatorOverride` (5b30537607), so a merged cell that starts outside the viewport is still drawn.
- In January 2015 the fast-draw decision moved into `WalkontableViewport`.

## Alternatives considered

- Keep the strategies and add hooks. Not recorded in the history.

## Consequences

- Rendering range is one object that other code can override.
- The row and column code paths became symmetrical after the November 2014 columns commits.
- Later overlay work (separate scroll containers) reads from the same calculators. Inferred from the file layout at 0.14.0.

## Open questions / not recorded

- Performance numbers behind the change. Not recorded in the history.
- Why the row work came first and the column work three weeks later. Not recorded.
