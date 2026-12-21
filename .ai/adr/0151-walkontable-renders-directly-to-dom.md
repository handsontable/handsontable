# 0151. Render Walkontable directly to the DOM and remove the diffing renderer and node pool

- Status: Accepted (reconstructed from history)
- Date: 2026-06-25
- Evidence:
  - d5e379f963 "DEV-1940: Render Walkontable directly to DOM, remove diffing renderer" (2026-06-25)
  - 1dbb380da8 "DEV-1942: Skip eager full-grid cell-meta materialization on load" (2026-06-25)
  - 6028678164 "DEV-1945: Evict render-derived cell meta on viewport exit" (2026-06-29)
  - 8f26cab9c0 "DEV-1959: Evict React portal container cache on viewport exit" (2026-06-30)
  - #12844, #12847, #12854, #12895
  - CHANGELOG 18.0.0: "Reduced memory usage and improved initialization time for large datasets by no longer materializing cell metadata for every cell"

## Context

Walkontable, the rendering engine in `handsontable/src/3rdparty/walkontable/`, had two renderer strategies behind a renderer adapter: a differ (`ViewDiffer`, `ViewOrder`) that kept a `NodesPool` with one cached DOM node per source coordinate, and a "direct DOM" renderer used on Firefox. #12844 reports that the pool never evicted nodes, so scrolling grew retained detached DOM at O(rows × columns). At 100,000 rows × 100 columns, after one full scroll, it measured about 2,400,000 detached nodes and a JS heap of about 915 MB with the page stalling; at about 1 million rows the page ran out of memory.

## Decision

Make the direct-DOM renderer the only path. The root node keeps exactly `viewSize` children, and each render cycle reuses them in place, so memory is bounded by the viewport and not by the dataset.

## How it works (as built then)

- Direct-DOM rendering is inlined into `OrderView`. The renderer-adapter directory (factory, differ-based and direct-DOM adapters), `ViewDiffer`, `ViewOrder` and the `CMD_*` constants are deleted. `NodesPool` becomes a thin element factory without a cache.
- Multi-row-header ordering had a reversed loop that compensated for the differ's prepend behavior; it was fixed for direct rendering.
- Measured in #12844 (Chromium, 100k × 100): retained detached nodes about 600 after the change; heap about 520 to 590 MB and stable. Render time per draw was equal or slightly lower in 11 scenarios (for example fast scroll 8.2 to 7.3 ms median).
- Companion changes in the same week keep cell metadata bounded too: no eager creation of metadata for the whole grid on load (#12847), eviction of render-derived metadata when a row leaves the viewport (#12854), and eviction of the React wrapper's portal container cache (#12895).

## Alternatives considered

- Pruning the pool (a "pool-pruning hook" existed temporarily and was removed) was tried and dropped; the PR gives no reason beyond the simpler design.
- The PR says the differ added "substantial complexity for no measurable rendering benefit on modern browsers".

## Consequences

- Every render rewrites cell content in place. The July work on stationary-DOM scrolling builds on this (see that record).
- Memory growth with dataset size is addressed at the rendering layer; other per-row structures (cell meta, index maps) were handled in separate commits.

## Open questions / not recorded

- Whether other browsers than Chromium and Firefox were measured. Not recorded in the history.
