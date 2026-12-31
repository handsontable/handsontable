# 0153. Draw standard tables in one pass by predicting scrollbars, with a modifySinglePassLayout hook to opt out

- Status: Accepted (reconstructed from history)
- Date: 2026-07-08
- Evidence:
  - 294dfcae23 "DEV-1995: Walkontable single-pass layout - scrollbar prediction + sizing ports" (2026-07-08)
  - 07941cfd6d "DEV-2023: Delta-render rows on vertical scroll (rotate surviving rows)" (2026-07-08)
  - de5647d59a "DEV-1777: Improve Walkontable scroll performance" (2026-05-29)
  - c4289338de "DEV-2079: Skip row-height cache rebuilds for unchanged oversized rows, add sparse PositionCache..." (2026-07-16)
  - 6d5c724d76 "DEV-2075: Wire PositionCache into overlay scrollTo row-height sums" (2026-07-15)
  - #12951, #12995

## Context

Walkontable drew the cells, measured the result to find out whether scrollbars were needed, and in some cases redrew. #12951 describes this as the cost of the old flow.

## Decision

For standard fixed-size tables, compute scrollbar need up front from row sizes, column sizes and the container size, and draw once. Separate the engine's own size handling from the optional AutoRowSize and AutoColumnSize plugins behind clear boundaries, and split large files into folders. Expose the choice through a public hook so that features that cannot use the new path can opt out.

## How it works (as built then)

- New public hook `modifySinglePassLayout(current)`: single-pass is on by default; returning `false` forces the earlier measure-then-render path for that table.
- The MergeCells plugin opts out through this hook, replacing a hard-coded check that named the plugin inside the engine. Other "special cases" also keep the earlier path.
- The PR calls itself "groundwork, not an optimization": vertical scrolling is unchanged; horizontal scrolling on 100 × 1,000 was 2.4 to 12.5 percent faster in its measurements.
- The same day, DEV-2023 added delta rendering for vertical scroll: surviving `<tr>` nodes were rotated into place and only entering rows were rendered, gated on single-pass layout through `Viewport.allowsRowDeltaRender()`. The PR measured 17 to 38 percent less cost per scroll draw. Five days later it was replaced (see the record on stationary-DOM rendering).
- `PositionCache` was extended in July with a uniform-size fast path and sparse storage, and wired into overlay `scrollTo`.

## Alternatives considered

- Not recorded in the history beyond the retained fallback path.

## Consequences

- A new public hook name is part of the API surface for plugin authors.
- Two layout paths are maintained; tables with merged cells keep using the earlier one.

## Open questions / not recorded

- Whether an option other than a hook was weighed for the opt-out. Not recorded in the history.
