# Walkontable Rendering Engine

Self-contained rendering engine for viewport calculation, DOM rendering, scroll synchronization, and the overlay system.

## Architecture Boundary

- Walkontable lives in `src/3rdparty/walkontable/src/` (TypeScript, included in the main tsconfig for type-checking — separate build/test pipeline)
- The bridge to core Handsontable is `src/tableView.ts` (TableView class)
- Plugins must NEVER access Walkontable internals directly - always go through TableView
- Do not import core Handsontable modules from Walkontable code
- **The pointer-to-cell lookup is shared with the core.** `findRowAtY`, `findColumnAtX`, `findRowReferenceColumn`
  and `findColumnReferenceRow` live in `helpers/dom/cellMeasure.ts` and reach the grid only through the
  `CellMeasurer` seam. `utils/pointerToCoords.ts` (renderable indexes, spans read from the rendered cell's
  `rowSpan`/`colSpan`, because Walkontable has no cell meta) and `helpers/dom/cellCoords.ts` (visual indexes, spans
  read from the cell meta) each build their own measurer. Fix a merge-related lookup bug there once, not in either
  caller. A slave of a merge resolves to the anchor's element, so measuring a merged column adds the band's full
  height once per slave: each band is measured against a column (or row) no merge spans. The walks skip a cell
  that resolves to the element they just measured, so a walk that starts inside a merge counts the block once; a
  reported span is only a hint (above 1) for the reference scans, and a slave need not report it. `Event#onMouseMove` runs on every pointer move of a held drag, inside the table too, so it asks
  `getTableViewportBounds` + `isPointerOutsideBounds` (bounds only) first, looks the cell up only for a pointer outside, and hands the bounds on to the lookup; keep the lookup off
  that path.
- `Core#getRowHeight` is the provided height only (`rowHeights` / ManualRowResize / AutoRowSize). Walkontable layout uses `max(provided, wtViewport.oversizedRows[renderable])`. Handsontable code that must match that measurement goes through `getRenderedRowHeight` in `src/core/viewportScroll/scrollStrategies/singleScroll.ts` (visual → renderable → `wtTable.getRowHeight`) — never `hot.view._wt.wtViewport.oversizedRows` (Law of Demeter) and never `Core#getRowHeight` alone. Content-tall rows without those plugins keep `getRowHeight` at `undefined`. Forced mouse start-snap on an oversized axis bypasses Walkontable's auto-snap frozen-row/column guard, so frozen start columns and frozen top/bottom rows must not count as oversized.

## Dependency injection & DOM reads (mandatory)

- **Wiring:** every module is built through the single composition root `wire.ts` (`buildContext(wot)` → `EngineContext`). Each module has a co-located `create<Module>Deps(ctx)` factory whose type is **inferred** (`export type XDeps = ReturnType<typeof createXDeps>`) — do **not** hand-write dep interfaces. Modules store deps in a private `#deps` and take a single `deps` constructor argument (plus at most one per-instance identity arg like a table `name` or overlay `type`). A read-only `get deps()` getter is used only where a subclass/mixin/collaborator must reach the deps (Table, Overlay, RowUtils, ColumnUtils). Copy any existing module (`scroll.ts` is the simplest) when adding a new one.
- **Layout-forcing DOM reads MUST go through the `GeometryReader` proxy — never read the DOM directly.** These are the reads that force a reflow: `getBoundingClientRect`, `getComputedStyle`, `offset{Width,Height,Top,Left,Parent}`, `client{Width,Height}`, `scroll{Width,Height}` (content size), the `helpers/dom/element` measurement helpers (`offset`, `outer{Width,Height}`, element `inner{Width,Height}`, `getMaximumScroll{Top,Left}`, `getScrollbarWidth`, `getStyle`). Route them through the injected reader: `this.#deps.geometryReader.X(el)` / `this.deps.geometryReader.X(el)`, or `wotInstance.domBindings.geometryReader.X(el)` where only the instance is available. This is the seam a `CachingGeometryReader` will slot into for per-draw memoization — a single raw read defeats it.
- **Scroll-position and window-viewport reads do NOT go through the proxy — read them directly.** `scrollX`/`scrollY`/`pageXOffset`/`pageYOffset`, element `scrollTop`/`scrollLeft`, and window `innerWidth`/`innerHeight` do not force a layout recalculation, so they are cheap to read at any point in a draw and gain nothing from memoization. Read them straight off the element/window (e.g. `rootWindow.scrollX`, `scrollEl.scrollLeft`); for the polymorphic element-or-window scroll position use the raw `getScroll{Left,Top}(el, rootWindow)` helper. Routing them through an `instanceof Window`-gated helper also breaks across an iframe realm boundary (returns `undefined`), so the direct read is both cheaper and more correct.
- **If the proxy lacks a method for a layout-forcing read, add it** to both `domMeasure/geometryReader.ts` (interface) and `domMeasure/liveGeometryReader.ts` (adapter), then use it. Never fall back to a direct read for a layout-forcing measurement.
- **Enforced by ESLint:** `handsontable/no-direct-dom-geometry-read` (`error`) flags any direct layout-forcing read across all of `src/3rdparty/walkontable/src` (only `domMeasure/**`, the adapter itself, is exempt). It allows access on a `geometryReader`, writes (`el.scrollTop = n`), `this.<field>`, and the scroll/viewport reads listed above. The rule lives in `handsontable/.config/plugin/eslint/rules/`; it is a pnpm `file:` dep that is **copied**, so after editing the rule run `pnpm install` or eslint errors "definition not found".

## Key Subsystems

- **Overlay system** (8 subclasses plus the shared base): Frozen rows/columns on all four edges and scroll sync. Fragile - proceed with caution. See "The inline-end overlay (`fixedColumnsEnd`)" below.
- **Viewport calculation**: Determines visible rows/columns based on scroll position
- **Renderer**: DOM element management, cell reuse
- **Scroll handling**: requestAnimationFrame batching required
- **Draw cycle** (`table/drawCycle.ts`): `Table.draw()` is a two-line delegate to the class-free `runDrawCycle(table, fastDraw)`, which dispatches by role into `runMasterDrawCycle` and `runCloneDrawCycle` over shared phase helpers (`buildRenderFilters`, `renderCellBand`, `renderActiveSelections`, `placeFixedOverlays`). The clone cycle is the strict subset (no begin-layout, no view hooks, no fixed-position pass). Phase functions use the public surface + `get deps()` only — the same free-function-over-instance pattern as the `cellAccess`/`domScaffold` mixins. A per-draw `DrawContext` captures the header renderers **pre-`beforeDraw`-hook** — the cell render must use those captured values. See `.ai/RENDERING-LIFECYCLE.md` §2.
- **With an external row calculator, the visible calculators are built again when a `beforeDraw` listener changed row
  heights** (`runMasterDrawCycle`, the `rowHeightCache.isCurrent()` branch). The rows were chosen before the listener
  ran, so without it `getLastFullyVisibleRow()` answers from the old heights. AutoRowSize is the one that does this.

## Naming gotcha: two "selectionHandles" in border.ts

`Border` in `src/selection/border/border.ts` has TWO distinct handle systems: `selectionHandles` (mobile touch handles, created by `createMultipleSelectorHandles()`, CSS classes `topSelectionHandle`/`bottomSelectionHandle`) and `adjustHandles` (desktop drag-to-resize handles added in 18.0.0, CSS class `.wtSelectionHandle`, controlled by the `selectionHandles` grid option). Do not conflate them.

## Each adjust handle has exactly one owning overlay (DEV-3084)

A selection that crosses a freeze line is drawn once per overlay. `appear()` runs in the master and in
every clone, and each run clamps the corners to what that overlay renders. So a slice drawn by
`inline_start`, for example, ends on the freeze line. When each slice placed its own full set of
`adjustHandles`, handles showed up on the freeze line in the middle of the selection, and the top and
bottom edges got one pair per slice.

The rules now live in `selection/border/adjustHandlesOwnership.ts`. They are pure functions over a
per-axis layout, unit-tested table-driven in `test/unit/selection/border/adjustHandlesOwnership.unit.ts`.
`getHandleOwnership` gives each handle to exactly one overlay. `Border#planAdjustHandles` resolves the
inputs and `Border#applyAdjustHandles` writes the result.

- **One snapshot per draw.** The clones render their selections inside `wtOverlays.refresh()`, and
  the master renders its own afterwards. In between, `createVisibleCalculators()` can run again, when a
  frozen-derived row height changed. Read live, the clones and the master could decide on different
  ranges and draw a handle twice or not at all. So `snapshotSelectionVisibleRange` (`table/drawCycle.ts`)
  stores the master's visible ranges on `Overlays#selectionVisibleRange` right before each `refresh()`.
  Every overlay reads that snapshot through `cloneSource`. A master draw that never reaches `refresh()`
  keeps the previous snapshot, which is also what the clones last drew with.
- **Visible, not rendered.** The master renders more tracks than the user can see:
  - the rendering offset (`viewport*RenderingOffset: 'auto'`) adds one track on each side;
  - the directional overscan adds more;
  - `renderAllRows` and `renderAllColumns` render everything.

  Those extra tracks sit behind a frozen pane or outside the holder. The visible calculators leave the
  frozen panes out.
- **Fully visible decides the center, and edges are checked per side.** A few pixels of a scrollable
  column past the pane count as "partially visible". If that were enough to make the scrollable part
  own the centered handles, they would be drawn on the sliver, behind the pane. So:
  - `getCenterSegment` asks for a *fully* visible track of the selection's scrollable part.
  - `isTrackEdgeVisible` checks each edge separately. The first partially visible track has lost its
    start edge but keeps its end edge, and the last one the other way round. So a sliver's end handle
    is still drawn, and can still be grabbed.
- **On the handle's own axis,** the overlay's segment must contain the edge. Each overlay has a
  segment on each axis: frozen `start`, scrollable `main`, or frozen `end`. The overlay must also
  render the edge unclamped, and in `main` the edge must be on screen. An edge clamped to the
  rendered band lies inside the selection.
- **On the cross axis,** where the handle is centered, only the segment `getCenterSegment` picks may
  draw it. Without the frozen fallback, the top and bottom handles vanish once the scrollable part is
  scrolled away.
- **The midpoint comes from the owner's visible segment** (`getHandlesSpan`, then
  `Border#getAdjustHandlesBox`), not from the clamped box. At a scroll offset of 0 the master and the
  scroll-synced clones render the frozen rows or columns at the start of their band, underneath the
  frozen overlays. At any offset they render overscan tracks. So a handle centered on the whole box can
  land on the freeze line, behind a pane, or outside the holder. As a result, a crossing selection's
  top and bottom handles are **not** centered on the whole range. That is deliberate.
- **The geometry is read before `appear()` writes any style.** `appear()` calls `planAdjustHandles`
  before its first style write. A read after the writes would force a second synchronous layout per
  border on every draw, including scroll frames. The reads cover the reference cell and the new edge
  cell, and only for an edge the narrowing actually moves.
- **Merged cells need care.** `getCell` resolves a covered coordinate to the merge's root, so the
  edge it finds can be the whole block's, not the track's.
  - `measureTrackEdgeDelta` walks the selection's other axis until it finds a cell whose own block
    (`getCoords` plus the span on that axis) starts or ends on the track.
  - When every cell on the track belongs to such a merge, it sums the master's size caches instead
    (`measureTrackEdgeDeltaFromSizes`). It reads `PositionCache#getOffset` without `ensureBuilt()`,
    because a build mid-draw skips a recalculation the draw cycle still owes.
  - Skipping the narrowing is not safe: a merge crossing the freeze line then centers the pair on the
    whole box, which can straddle the line.
  - A selection of exactly one merged block shows no adjust handles at all, since it is not an area
    selection.
- **The rule also applies with no frozen panes.** In a plain grid the master is the only overlay,
  and the visible-range checks still apply to it. When a selection is taller or wider than the
  viewport, its handles are centered on the visible part. An edge that lies in the overscan rows
  gets no handle; before, it got one drawn at the rendered band's edge, inside the selection.

The older "edge lies exactly on a freeze line" hides (`isFrozenBoundaryEdge` and friends) still apply
on top of this. So does the grid-boundary hide in `positionAdjustHandles`, which works in renderable
space. With visual row 0 hidden, a selection starting at visual row 1 is at the boundary and gets no
top handle.

Testing needs care:
- A crossing selection's master slice already shows the right number of handles, so the
  master-scoped `handle()`/`visibleHandles()` locators pass on the bug. Count with
  `visibleHandlesInAnyOverlay()` instead.
- `:visible` does not check occlusion, so a handle drawn under a frozen pane still counts. Assert
  with `reachableHandleEdges()`, which hit-tests each handle's center.
- The rendered-versus-visible trap only shows when a scrollable track of the selection stays
  rendered behind the pane. Scroll just one track past it (`scrollToColumn(2)` with one frozen
  column), or leave a sliver (`scrollToLeaveSliverOfColumn()`), not to the far end.

All of this is in `tests/e2e/selection-handles.spec.ts`, "a selection crossing a frozen pane".

The `moveCells` bands (`.wtMoveZone`, `Border#positionMoveZone`) follow the same ownership idea, but
only its own-axis half (`getMoveZoneOwnership`, built on the `ownsEdgeOnOwnAxis` predicate the handle
rule also uses). Each slice used to show all four bands on its clamped box, so a band sat on each
freeze line inside the selection (16 bands for a selection crossing both lines, where 8 are right).

- **No cross-axis center rule.** A band spans its whole edge, so an edge that crosses a freeze line is
  drawn by every overlay it passes through, each band covering that overlay's slice.
- **No visibility clause.** A band on an overscan track is clipped by the holder or covered by a
  frozen pane, so it cannot be grabbed and needs no hiding.
- **Resolved apart from the handles.** `Border#getMoveZoneOwnership` builds the layout itself, because
  `planAdjustHandles` gives up when the adjust handles are off (`selectionHandles: false`).
- **The clamp applies to every grid, frozen panes or not.** In a plain grid the master is the only
  overlay, so a selection taller or wider than the rendered band loses the band on an edge that lies
  past the band, where it used to get one on the rendered band's edge, inside the selection. A
  "missing" top or bottom band on a tall selection is therefore expected while that edge is scrolled
  out of the rendered rows; it comes back once the edge is rendered. The adjust handles behave the
  same way.
- **Header-anchored corners never reach it.** `canMoveRange` rejects entire-row, entire-column, and
  header selections, so the negative raw corners of such a selection never meet the rule.

The same testing trap applies: the master-scoped `visibleMoveZones()` passes on the bug, so count with
`visibleMoveZonesInAnyOverlay()` and hit-test with `moveZoneHitsAt()` (`tests/e2e/move-zone.spec.ts`,
"a selection crossing a frozen pane").

## A merged block crossing a freeze line keeps one outline and one fill handle (DEV-143)

A merged focus cell reaches `Border#appear()` as ONE coordinate (`[r, c, r, c]`), so `isMultiple` is
false and the box is measured from the block's root cell. Every overlay renders that cell over its
own band only: with `mergeCells.virtualized` MergeCells clamps the `rowspan`/`colspan` to the band
(`clampToVirtualViewport`), and without it the cell keeps the full span and the browser truncates it
at the edge of the overlay's table (measured: `rowspan=3` in the two-row `top` clone lays out two
rows tall). Either way an overlay that renders part of the block measures a box ending on the freeze
line. Left alone, every slice drew a closed box (a selection edge through the merged cell on each
seam) and its own fill handle and mobile bottom handle.

- **The block's extent comes from the `onModifyGetCellCoords` setting, asked once per `appear()`**
  (`Border#resolveMergedBlockEdges`). `getEdgesInsideBlock` (`selection/border/utils.ts`) compares it
  with the overlay's rendered band and hides every edge the block reaches past; the overlay that
  renders the block's outline there draws it.
- **What the extent is depends on the MergeCells mode.** Without `virtualized` it is the full block,
  and the master is a no-op because MergeCells' viewport-calculator overrides widen the master's band
  to cover every merged block in view. With `virtualized` the `'render'` source clamps it to the
  master's band (and reads `getActiveOverlayName()` for the frozen-start side, which names the clone
  while that clone draws), so the master is a no-op by construction. The clamp also means the master
  and a clone that start past the block's root (the master's band starts at column 1 behind a
  frozen column) still draw a start edge inside the block; a frozen pane covers it, which is why the
  E2E probe hit-tests instead of counting displayed edges.
- **Only the single-cell path takes the interior-edge rule.** A multi-cell range crossing a seam has
  the same geometry, but its clamped edge falls on the clone holder's clip edge, where a 1px layer
  is hidden by accident; a 2px edge there still shows. That clamp also serves the master's overscan
  and the entire-row/column header paths, so it was left alone.
- **The fill handle and the mobile bottom handle are drawn only by an overlay that renders the
  corner** (`checkRow`, `checkCol` inside the band, on BOTH paths). `isSouthEastOfAreaSelection`
  answers `true` whenever there is no area range, and the hook remap points every clone at the
  block's bottom-end, so an area whose bottom-end lies in a crossing block also put a handle on the
  seam in each clone. A block entirely inside the frozen corner keeps the corner's handle; the
  master's and the other clones' copies sit under it.
- **A block whose scrollable part is scrolled behind a pane shows an outline open at the seam and no
  fill handle**, like a multi-cell range in the same state; before, the frozen slice drew a closed
  box with a handle on the seam. Checked against `functional continuity`: an ordinary (non-merged)
  drag-selection whose real bottom-end is scrolled out of the rendered band already showed no fill
  handle either, on develop before this fix - `toRow`/`toColumn` are clamped to the rendered band
  before `resolveMergedBlockEdges` runs, and `isSouthEastOfAreaSelection` compares that clamped value
  against the selection's real (unclamped) corner, which then disagrees. A stray handle on the freeze
  line only ever showed for a merge that is also a SINGLE selected cell (`cellRange` null), where
  `isSouthEastOfAreaSelection` returns `true` unconditionally without checking the corner at all -
  the same shape that produced the 4-handle bug this section opens with. So this case loses no
  behavior the rest of the grid guarantees; it extends the one general rule.
- **`resolveBlockExtent` (`selection/border/utils.ts`) is what makes `resolveMergedBlockEdges` safe
  for a cell that never touches MergeCells.** `modifyGetCellCoords` is documented to return either
  `[row, column]` or a full `[row, column, row2, column2]` extent, and a hook indifferent to `source`
  legitimately answers even this fix's own `'render'`-sourced lookup with the short form (found in
  review on #13667: a custom hook returning `[row, column]` hid every plain cell's fill handle and
  mobile handle, not only a merged one's). `TableView`'s adapter turns a short result into a 4-element
  array whose last two slots are `null`, and `Number.isInteger` is what tells that apart from a real
  extent - `undefined`/`null` fail it, so does a partial 3-element result. Read `blockExtent[2]`/`[3]`
  only after that check passes.

**An edge on a freeze line spans the block, not its first cell.** `Border#drawFrozenBoundaryEdge` re-draws
a selection edge that lies on a freeze line inside the frozen overlay that owns it. It gets the same single
coordinate, so it resolves the bottom-end corner past the block first (`Border#getBlockEndCorner`, the
`'meta'` source, which is never clamped to the overlay being drawn) and every branch reads it: the spans of
the start-line and end-line edges, and the bottom and end freeze-line tests. Read from the first cell, the
edge was one row tall on the `fixedColumnsStart` line (the master hides its own copy there, so the rest of
the side had no edge), one column wide on the `fixedRowsTop` line, missing on the `fixedRowsBottom` line for
a block ending on it and drawn through the block for one whose first row ends on it, and one row tall on the
`fixedColumnsEnd` line. The hides in `paint()` read the same corner: a block that starts in a frozen column
and runs past `fixedColumnsStart` is not "all in frozen columns", so the master keeps its half of the top
edge on the `fixedRowsTop` line, and the bottom-line hide tests the block's last row. The corner is extended
only for a box of one coordinate, which is how a merged cell arrives (the call sites read it from the
unclamped corners). A cell range is already grown over whole merges, and a header selection is never grown
(it can cut a merge, MergeCells R4, also one rooted on its own first cell, as a row selection with no row
headers starts on column 0):
extending its bottom-end cell's block moved `selectRows()` past the `fixedRowsBottom` line, and the bottom clone
stopped drawing its edge there. The end-line test read the block for any range before, so a `selectColumns()`
cut by a block running into the end band drew no edge on the `fixedColumnsEnd` line either; it does now. The
lookup is one `onModifyGetCellCoords` call (a hook run plus two index
translations, no layout, about 50 ns). `drawFrozenBoundaryEdge` makes it once an edge lies on a line or the
overlay is a bottom or end one; the bottom-line hide in `paint()` makes it on the master and the inline-start
overlay on every paint while `fixedRowsBottom` is set; the top clones make it only for an edge on a line. A custom border keeps its own row (no frozen overlay
draws a copy of it, so a bottom-line rule read for the block's last row would hide an edge nothing redraws);
its column follows the block, as the end-line test always read it. The fill handle and the mobile bottom
handle ask the same corner: `paint()` lifts the handle off the bottom or end line (`isCornerLiftedAtBlockEnd`,
`isCornerLiftedAtInlineEnd`, `getCornerScrollbarShift`) and `updateMultipleSelectionHandlesPosition` pulls the
mobile handle inside (`isBottomHandleOccludedByClone`, `isBottomHandleOccludedByInlineEndClone`) for the
block's last row and column, kept to the part of the block the overlay shows (`Border#getRenderedBlockEndCorner`:
the table's last rendered track and, on an axis the overlay scrolls, the master's last partially visible one,
because MergeCells without `virtualized` renders the whole block). Read from the first cell, a block ending on
the line kept its handle half under the frozen pane, its center the clone's, and so did a block ending on the
grid's last row. Read unclamped, a block reaching the last row with its end scrolled out counted as ending on
that row, and its handle, whose cell ends off screen, was pulled to the viewport's edge. Pinned by the
"selection of a merged cell with an edge on a freeze line" block of
`tests/e2e/merge-cells-frozen-selection.spec.ts`. The outline hit test cannot see the `fixedRowsTop` case,
because the master's own copy reaches the line, so that case measures the top overlay's edge
(`SelectionFeaturesPage#hasHorizontalEdgeAcrossBlockIn`).

A block crossing the `fixedRowsBottom` line is covered since DEV-176, by the same rules. The bottom
clone never holds the block's origin, so MergeCells gives the span to the clone's FIRST rendered row instead
of hiding every covered cell, which slid the rest of the row one column to the inline start. The lookup half
lives here: `Table#getCell` (`table/cellAccess.ts`) resolves a block extent that starts before a clone's
first rendered row but reaches into it to that first row, for clones only and without asking which overlay is
being drawn, so `hot.getCell(8, 1, true)` and `Event#parentCell` (a press on the clone's outline) work outside
a draw. The block extent that `resolveMergedBlockEdges` reads stays the real one, so the clone's top edge on
the freeze line is hidden and the clone owns the fill handle at the corner. Do not clamp the extent too: that
drew a closed box in the clone with an edge through the block. The clone's span cell is emptied by the plugin.
Pinned by `tests/e2e/merge-cells-frozen-bottom.spec.ts`.

Pinned by `tests/e2e/merge-cells-frozen-selection.spec.ts` (both MergeCells modes, hit-tested: one
reachable handle on the block's corner, no visible edge inside the block, the outline on every track
of every side, and a plain cell keeping its handle against a naive `modifyGetCellCoords` hook), the
merged-cell and plain-cell cases in `tests/e2e/ipad-selection-handles.spec.ts`, and
`test/unit/selection/border/utils.unit.ts`.

## The `top` overlay draws a fill handle only for a column the viewport shows (DEV-800)

`TopOverlay#adjustRootChildrenSize` makes the `top` clone's `.wtHolder` half a fill handle taller than
its table whenever the selection's bottom-end corner is in the frozen top rows, so the handle can hang
past the frozen rows (#6937). That strip belongs to `.ht_clone_top` (z-index 160) and paints above both
inline panes (`inline_start`, `inline_end`, 120); the top corners (180) cover only down to the frozen
rows' bottom edge, not the strip. The `top` clone also renders the master's whole column band, frozen
and off-screen columns included. So a handle it drew for a column the viewport did not show landed in
the strip over the row headers or a frozen column: with a column scrolled behind the row headers, with
its inline-end edge under the `fixedColumnsEnd` pane, and as a stale copy, one scroll offset off, of a
frozen column's handle that the corner clone draws in the right place.

`Border#canOverlayDrawFillCorner` gates it, folded into `appear()`'s `rendersFillCorner` (so the
mobile bottom handle follows): in the `top` overlay the corner column must be in the scrollable segment
(`getAxisSegment`) and its inline-end edge visible (`isTrackEdgeVisible` on the per-draw
`selectionVisibleRange` snapshot, the same inputs the adjust handles use). Every other overlay is
unchanged. A column whose inline-end edge lies past the holder's edge (the last, partially visible
column with no end pane) also loses the `top` overlay's handle, which the holder clipped anyway. Two
rules:

- **Do not fix it by clipping the `top` holder.** That holder is a composited scroll container (see "The
  clone holders are composited scroll containers"), and the overhang is what #6937 needs.
- **The test is by column, not by pixel.** A column whose inline-end edge is on screen but closer than
  half a handle to a pane still lets the handle overlap that pane by up to that much. Accepted, as for
  the adjust handles; making it exact means re-deriving the pane geometry inside `Border`.

The bottom overlay needs no gate: nothing reserves a strip outside it, and the bottom corners cover the
pane part of it. Pinned by the "fill handle of a frozen top row" block of
`tests/e2e/fill-handle-frozen-panes.spec.ts`, which hit-tests the strip below the frozen rows
(`SelectionFeaturesPage#fillHandlesBelowFrozenRows`) in LTR, RTL and with `fixedColumnsEnd`, and checks
that the corner overlays still draw the overhang for a frozen column; the iPad bottom handle is pinned in
`tests/e2e/ipad-selection-handles.spec.ts`.

## The last track's fill handle clears an overlay scrollbar (DEV-982)

An overlay ("floating") scrollbar takes no layout space and is painted over the content at the
holder's edge: Firefox and Chrome on Windows 11, and macOS with "Show scroll bars" set to "When
scrolling". The grid's last column's and last row's fill handle sits at that edge (flush with it once
`isCornerLiftedAtInlineEnd` / `isCornerLiftedAtBlockEnd` pull it inside), so the scrollbar takes the
hover and the press, and the drag scrolls the grid instead of filling. `Border#getCornerScrollbarShift`
keeps the handle out of the strip the frozen overlays already keep clear (`axisScrollbarClearance`,
`OVERLAY_SCROLLBAR_CLEARANCE`, read through `Border#getCornerScrollbarClearance`). Six rules:

- **Measured from the holder's edge, not from the lift.** The shift is what the handle needs to end
  16px before the holder's visible inline-end edge (the LEFT one in RTL) or bottom edge, from the
  cell's client rect. Keying it on the lift predicates got both directions wrong: a last column ending
  4-15px short of the edge is not lifted and stayed under the scrollbar, and an RTL grid narrower
  than its holder is lifted against its own edge, far from the scrollbar, and moved for nothing. A
  shifted handle is always lifted too, so `wtCornerInlineEndEdge` / `wtCornerBlockEndEdge` keep its
  hit area out of the strip. The shift stops 1px inside the cell's start, so a track narrower than
  the strip keeps the handle in its own cell, partly in the strip.
- **Static, not tied to `ScrollbarVisibility`.** A shift that followed the bands would move the
  handle 16px each time a scroll opens a band and back each time it fades, so the handle would jump
  under a pointer on its way to it. The bands are also the grid's own estimate of when the browser
  shows its scrollbar (a scroll opens one, a hover only holds it open), not a report from the
  browser, and a handle that is always clear does not depend on that estimate. The cost is a handle
  16px inside the cell's corner on the last column and row whenever the scrollbar is an overlay one
  and the axis scrolls.
- **The master only, the grid's last track only, and no end pane.** With `fixedColumnsEnd` or
  `fixedRowsBottom` the last track is drawn by an end clone, and a frozen row's or column's handle by
  the `top` or `inline_start` clone. Those clones are clipped out of the strip while its band is open
  (the clip-path `InlineEndOverlay` / `BottomOverlay` publish), so a handle they draw on the last track
  is cut, not covered; that case is not handled here. The cut lasts only while the band is open: a pointer
  holds the band open with no timer, and only from the band itself (`OVERLAY_SCROLLBAR_PROXIMITY` equals
  `OVERLAY_SCROLLBAR_CLEARANCE`, DEV-3975). A wider reach (it was 26px) held the band from the visible part
  of a `fixedColumnsEnd` column, so its last 16px stayed cut for as long as the pointer rested on the cell.
  Keep the two constants equal, and mirror a change in `visual-tests/src/test-runner.ts`. Known limit:
  Chromium's non-Fluent overlay scrollbars (ChromeOS, Linux with the overlay scrollbar flag) keep the thumb
  up from further away than the band: the thumb expands within 25px of it and fades in within 30px of the
  scrollbar (`cc/input/single_scrollbar_animation_controller_thinning.cc`; both are 0 for Fluent). A pointer
  resting 17 to 30px from the edge there keeps a thumb on screen after the band closed, under a frozen
  overlay (#10370). Read from the Chromium source, not measured on such a device. macOS, Fluent, and Gecko
  keep the thumb up only from the 16px the band covers.
- **A grid the window scrolls is not covered.** `holderOwnsAxisScrollbar` gates the clearance, so an
  axis the window owns (a grid with no `height`) gets 0, while the page's own overlay scrollbar can
  still sit over a last column that reaches the viewport edge. The changelog names the holder case
  only.
- **The resize pills step aside.** A moved handle lands where the bottom pill (last column) or the end
  pill (last row) of a one-column or one-row range is centered, and the pills are above the handle
  (115 against 110). `positionAdjustHandles` slides that pill toward the selection's start until it
  clears the handle and its hit area (`cornerScrollbarAvoidance`, written by the corner pass of
  `paint()`, which runs first), and a moved handle takes `z-index: 116` inline for the case a pill
  cannot clear, such as the end pill of a one-row range. 116 stays below every overlay clone (120 and
  up).
- **No browser the suite launches paints an overlay scrollbar, and none hit-tests one.**
  `tests/e2e/fill-handle-overlay-scrollbar.spec.ts` hides the grid's scrollbars with
  `.wtHolder, .htScrollbarTest { scrollbar-width: none !important; }` before the grid loads (the
  `!important` is what beats the theme's `scrollbar-width: auto` on `.wtHolder`; Chromium alone would
  pass without it, because Playwright launches it with `--hide-scrollbars`), so the holder and the
  width probe read 0, and asserts the geometry and that the handle stays out of the clearance band a
  wheel scroll opens. It carries `CROSS_BROWSER_TAG`. The covered handle itself is checked by hand on
  a real device. Unit-pinned in `test/unit/selection/border/cornerScrollbarClearance.unit.ts`.

Known limit: in the bottom-end corner cell both shifts apply, and on a dropdown or autocomplete cell
there the handle lands on the top-start part of `.htAutocompleteArrow`, which itself lies mostly in
the strips. Shifting one axis only would put the handle back under the other scrollbar.

## Row header widths are resolved per level, in one place

`resolveRowHeaderWidths()` (`axisSizing/rowHeaderWidths.ts`) is the only reader of `onModifyRowHeaderWidth`: it hands the hook the per-level `rowHeaderWidth` setting (never a sum of the levels), reads a number answer as the width of every level, keeps the setting when the hook gives no answer (`null` or `undefined`, which is also what the unset Walkontable default gives), and gives a missing, `null` or non-finite level `defaultColumnWidth`. `ColumnUtils#calculateWidths` (the `col` widths) and `Viewport#getRowHeaderWidth` (the sum the hider, the column calculators and the inline-end overlay use) both go through it. A second reader that sums first or reads the answer as a total puts the `fixedColumnsEnd` clone off its column and the hider past the table whenever a handler answers per level (RowSelection, NestedRows, AutoRowHeaderSize). Pinned by `test/unit/axisSizing/rowHeaderWidths.unit.ts` and `tests/e2e/row-header-width-per-level.spec.ts`.

## Custom border `width: 0` is a real value (DEV-1137)

`getBorderSettingsProperty` in `src/selection/border/utils.ts` reads per-side settings with `??`, not a truthy check. `width: 0` must stay 0 so the edge paints at 0px. A truthy `posSettings[property] ? … : settings.border[property]` falls back to the default 1px and the zero-width border reappears. The same helper keeps an explicit empty `style: ''` rather than inheriting `settings.border.style`; `Border#createBorders` then takes the solid-fill `else` path (`if (borderStyle)` is false). Omitting the key, or setting `null`/`undefined`, still falls through. Do not special-case `style`; keep `??` for every property on this helper, because a truthy check would resurrect the width-0 bug.

## A custom border has no copy in the frozen overlays, so the freeze-line hides skip it

The "edge on a freeze line" rules (`isFrozenBoundaryEdge`, `isEdgeOnStartFreezeLine`, and the `display: none` they drive in `Border#appear`) assume the frozen overlay re-draws the edge it hides (`drawFrozenBoundaryEdge`). A selection has a border in every overlay. A `customBorders` range does not: the selection manager draws it only in the overlay that renders its cell. A custom border on the first column after the frozen ones (column C with `fixedColumnsStart: 2`) is rendered by the master and the `top` and `bottom` clones only, so a hide there leaves nothing on screen.

- `isEdgeOnStartFreezeLine` is false for a custom border on both axes, so the edge takes the 1px shift off the overlay's last pixel like any other custom border. `appear` hides the start edge by index only when the border is not a custom one (the row-axis hide goes through `isEdgeOnStartFreezeLine`, so it follows the same rule). The two checks are written apart, so keep them in step.
- On the row axis the same gap hid the top edge of the first row after the frozen rows: the top overlay (z-index 160) covers the line pixel in a scrollable column, and in a frozen column both the master and the `inline_start` clone hid it, so nothing drew it.
- On the two end lines the edge moves back by `ceil(width / 2)`, not by 1px. `paint()` centers an edge on its gridline (`bottomDelta`, `endDelta`), so that many pixels of it lie on and past the line, under the clone's first pixel row or column, and a 1px shift left a 1px edge hidden whole and showed a 3px one as 2px. `measure()` shortens the box by it, only when that edge is drawn (a cell whose edge on that side is hidden, inside a range that runs on into the frozen tracks, keeps its box, or its other edges would stop short of the clone) and is the block's own in this overlay (an overlay that renders part of a merged block crossing a freeze line hides the edge inside the block, `interiorEdges`, and keeps its box, or its side edges would stop short of that seam), and tests the block's last row and column for a merged cell (`Border#getCustomBorderEdgeCorner`), for the bottom row (`Border#isCustomBottomEdgeUnderBottomClone`) and the end column (`isFrozenEndBoundaryEdge` or `isEdgeOnEndFreezeLine`, gated on `getFreezeLineOverlap()` so a band that covers every column changes nothing). A row of the top band is never under the bottom clone: the top overlays (z-index 160) draw it above the clone (130), also where the two bands meet. A column of the start band is: the inline-end clones paint over the inline-start ones (both 120, later in the DOM), so the last start column's edge moves too where the start and end bands meet. Both cover the last scrollable track at any scroll position as well as a lined-up one: the snapshot does not read the last scrollable column as lined up when nothing scrolls (the band's first column is partly visible), and the last scrollable row was never part of `isRowLinedUpWithBottomFreezeLine`.
- The bottom row has a third shape, for a scrollable row before the last one only (a row of the bottom band is the clone's own): no column header, where a bottom snap leaves the row calculators counting the grid's first-row pixel of the next row (limit (1) in "Border ownership"; with AutoRowSize too, because there the pixel is in the measured row heights). `PartiallyVisibleRowsCalculationType` records how much of its last row the viewport shows (`endRowVisibleHeight`), the draw snapshot carries it (`Overlays#selectionVisibleRange.lastPartialRowVisibleHeight`), and the predicate counts a row as lined up when the next one shows no more than that pixel (`getHiderHeightCompensation()`, or 1 where `heightsCarryFirstRowPixel()` says AutoRowSize carries it), plus half a pixel. A selection keeps limit (1); only the custom border reads that shape.
- The bottom-line hide in `paint()` (`hidesBottomCopy`, the master and the `inline_start` clone) skips a custom border, as the start-line hide does: the `inline_start` clone's copy is the only one over a frozen start column, and nothing redraws it.
- A new freeze-line rule must say whether a custom border takes part. The "Border ownership" rules below describe the selection. Pinned by `test/unit/selection/border/frozenStartBoundary.unit.ts` and the "edges on the first track after the frozen ones", "bottom edge on the fixedRowsBottom line" and "inline-end edge on the fixedColumnsEnd line" blocks of `tests/e2e/customBorders.spec.ts`, which reads pixels (`CustomBordersLabPage#edgePixelCount`) because the clone holder answers a hit test over the cell. The freeze-line blocks read through `CustomBordersLabPage#freezeLineEdgePixelCount` and `#freezeLineCrossingEdgePixelCount`; the bottom predicate is also pinned by `test/unit/selection/border/frozenBottomLine.unit.ts`, the end predicate and the merged-block corner by `test/unit/selection/border/customBorderFreezeLine.unit.ts`. A control that an edge off the line stays put reads the edge's pixel offsets (`CustomBordersLabPage#edgePixelOffsets`), not its count: the 8px strip holds a moved edge whole.

## The master table must remain a stacking context below overlay clones

`.ht_master` is `position: relative` with `z-index: 0`. The explicit zero is load-bearing: it traps
the scroll holder and every browser-promoted scrolling layer below the overlay clone divs
(`inline_start` and `inline_end` 120, `bottom` 130, `bottom_inline_start_corner` and
`bottom_inline_end_corner` 150, `top` 160, `top_inline_start_corner` and `top_inline_end_corner` 180). Removing the stacking context lets the holder compete directly with
the clones. Under a transformed ancestor, mobile browsers can then composite the scrolling master
above the frozen panes.

The window 101–119 remains reserved for these: the `moveCells` bands (100, inlined by `createMoveZone`),
the autofill fill handle (`.wtBorder.corner`, 110) and the desktop resize handles
(`.wtSelectionHandle`, 115). Do not raise any of them to clear something else — every frozen overlay
draws its own copy of each affordance, so none of them needs to outrank a clone to appear inside a
pane. `.ht_clone_master: 100` in the z-index map does **not** apply to the master overlay; that class
is stamped on the editor container by `src/editors/factory.ts`.

Two related mechanisms that look like counter-examples and are not: the mobile selection handles take
an inline `zIndex = '9999'` inside their table's stacking context (`border.ts`, legacy #9850), and the
fill handle is *repositioned* rather than re-layered at the `fixedRowsBottom` line
(`isCornerLiftedAtBlockEnd`). Since the master became a stacking context, that 9999 can no longer
clear a clone, so a mobile handle that would hang into a pane it cannot paint over is repositioned
instead: the top handle is inset by `isTopHandleOccludedByClone` and the bottom handle is lifted by
`isBottomHandleOccludedByClone`.

**Each mobile handle is drawn by ONE overlay, the one that owns its corner cell (DEV-749).** The top
handle belongs to the overlay whose segments hold the selection's top-start cell, the bottom handle
to the one holding its bottom-end cell (a merged block's real corner), through `ownsCornerCell()`
(`adjustHandlesOwnership.ts`), resolved once per draw in `Border#measure` and handed to
`updateMultipleSelectionHandlesPosition` as one `{ top, bottom }` object. The master renders the
frozen panes' cells too, under the clones, and used to draw their handles as well: its copy of a
frozen cell's bottom handle hung past the freeze line into the master's own visible area, next to
the clone's copy, so the user saw two. Do not give frozen cells back to the master to get its
unclipped copy: it sits in the scrolling table and slides off the cell after any scroll. Two
consequences. A clone's bottom handle is clamped inside its own table, so for a cell in the last
frozen row or column it sits a few pixels inside the corner (accepted, pinned by
`mobile-selection-handles.spec.ts`). And the occlusion checks are per overlay, not per master.

On iPad the same handles also force the top overlay to reserve the fill-corner's protruding
half-height whenever the selection's bottom-end sits inside `fixedRowsTop`
(`TopOverlay#shouldReserveSelectionCornerOffset`, gated on `isMobileOrIpadOS()`). That branch runs
even when the fill square is hidden (`fillHandle: false` / `cornerVisible` false); reverting the
gate to `isMobileBrowser()` drops iPad onto the desktop fallback and skips the reserve.
`tests/e2e/ipad-selection-handles.spec.ts` pins the frozen-row holder overhang.

**The trigger for those two is clone presence, not the fixed-pane count, and the difference is not
cosmetic.** `shouldRenderTopOverlay` is true for `colHeaders` alone, so with `fixedRowsTop: 0` a
row-0 selection sits flush against the `top` clone exactly as row `fixedRowsTop` does with a frozen
pane, and an outward-hanging handle dies under it either way. `isFrozenBoundaryEdge` answers the
narrower "is this a freeze line" question and is the right helper for the fill handle and the
boundary edges; routing the handle *position* through it silently drops the header case (and, on the
other axis, `rowHeaders` plus `shouldRenderInlineStartOverlay`). **Both helpers apply to every overlay
on the scrollable side of the axis, not only to the master** (DEV-749): the `inline_start` clone owns
its frozen cells' handles, and the `top_inline_start_corner` clone covers its row `fixedRowsTop`
exactly as the `top` clone covers the master's. An overlay on the END side of an axis (the `bottom`
clone, the `inline_end` clone, their corners) pulls the top handle of its FIRST track inside too
(`Border#isFirstTrackOfEndPane`), because its `.wtHolder` clips the part hanging out before the pane.
The bottom handle has the same rule on both axes: `isBottomHandleOccludedByClone` lifts it on the last
scrollable row before `fixedRowsBottom`, and `isBottomHandleOccludedByInlineEndClone` pulls it inside
on the last scrollable column before `fixedColumnsEnd`, where the `inline_end` clone paints over it.
Restricting the helpers to the master again loses the frozen-column top handle after a horizontal
scroll and the first frozen-bottom row's or end column's top handle after scrolling to the end.
Note `.wtHolder` is the clipping box on the three scroll-mirrored clones
(`overflow: auto` with the scrollbar suppressed, which clips like `hidden` did — see "The clone
holders are composited scroll containers" below), while the clone element is `overflow: visible`
and ends a few pixels earlier — measure the holder, not the clone.

A range that starts at the first rendered row or column, with no clone over that edge (a header or a
frozen pane), would put the top handle at a negative offset that the master's or the clone's `.wtHolder`
clips: with both headers off and no frozen pane, or in the frozen corner clone at A1.
`updateMultipleSelectionHandlesPosition` therefore moves the handle back onto the table per axis, and
shifts the hit area by the same distance so the two stay centered. The off-grid part of the hit area clips.
The hit area hangs further out than the handle (`hitAreaSize * 3 / 4`, against `handleSize + 1`), so it
overhangs the table for a cell within that distance of the start while the painted handle does not move.

- **Gate each axis on the real corner being rendered** (`fromRow >= getFirstRenderedRow()`, the same for
  columns; the same two booleans decide the display below). `top` and `left` measure the first rendered track, not the selection's corner, so for a range
  whose start is scrolled out of the rendered band the handle would move onto that track, inside the range.
  Such a handle keeps the unclamped placement. Whether anything else renders above the viewport depends on
  `viewportRowRenderingOffset`: with `0` the first rendered row is the first visible one.
- **A handle whose real corner is not rendered is not drawn at all** (`isCornerScrolledOut` in
  `updateMultipleSelectionHandlesPosition`, which sets `display: none` on the handle and its hit area, on
  either axis). A clone-covered edge puts the handle
  at `top + 1`, and `top` is the first rendered row, so with `viewportRowRenderingOffset: 0` and column headers
  on the handle sat on the first visible row, grabbable, though the range's start was off screen (the column
  axis the same way with `viewportColumnRenderingOffset: 0` and row headers). With the default overscan the
  first rendered row sits under the header, which is why it only showed without overscan. A negative corner
  index is a header-anchored selection and counts as rendered. Ownership comes first: a clone
  never draws a handle for a corner it does not own. On its own frozen axis the owning clone always renders the
  corner; on the other axis a clone follows the master's band, so a frozen-row start whose column is scrolled
  out is hidden too. The comparison is in renderable indexes, the space the corners arrive in: translating
  them to visual would break it with hidden rows. With `mergeCells: { virtualized: true }` and no overscan,
  a merged block whose root is scrolled out loses its top handle while part of the block is still on screen,
  because that mode does not pull the render band back to the root (without `virtualized` it does, and the
  handle stays). The handle belongs to the real corner, so that is intended.
- **Do not snap the hit area to the edge on its own.** Clamping it alone moves the 40px touch target over
  A1 and over the `moveCells` band next to it (`multipleSelectionHandles/AGENTS.md`).

`handsontable/src/3rdparty/walkontable/test/unit/selection/border/topHandleClamp.unit.ts` pins each branch;
`tests/e2e/mobile-selection-handles.spec.ts` pins the clamp for both axes, RTL, the frozen corner, the
scrolled-out start on both axes with and without headers, and the outer corner in LTR.

The declarations live in `src/styles/base/_z-index-map.scss`, `css/walkontable.scss` (master and
clone values, duplicated — keep in sync) and `src/styles/components/core/_selection.scss` (the
affordances).

## The spreader is moved by a transform, and the offset chain cannot see it

`div.wtSpreader` holds the rendered rows and columns and is repositioned on every scroll draw to the
offset of the first rendered row and column inside the hider. That offset is written as a CSS
`transform: translate(x, y)`, never as the `top`/`left` insets (`overlay/spreaderOffset.ts`, DEV-54).
An inset write is a layout move that the browser reports as a layout shift: it subtracts the scroll
distance, but the spreader can only sit on a row boundary, so a sub-row remainder is reported on every
frame and the page's CLS grows without bound — 10.4 after 25 wheel steps, where 0.1 is "good". A
transform moves pixels without moving layout and is exempt. Measured on the same build with and
without it: CLS 10.44 → 0.004, forced layouts per scroll run 154 → 106, everything else within noise.

Six rules follow, and the first is the one that bites.

- **`offsetTop`/`offsetLeft` and the `offset()` helper walk the layout chain, so they no longer see
  this distance.** Any code that compares a cell's document position against an element OUTSIDE the
  spreader lands short by the spreader offset unless it adds it back with
  `wtTable.getSpreaderOffset()` (a `{ x, y }` in physical pixels, `x` negative in RTL). The sites
  that do: `BaseEditor#getEditedCellRect` (the editor box), `Border#getFillHandleAnchor` (the fill
  handle), `Overlay#getRelativeCellPosition` (the resize handles). Differences between two elements
  both inside the spreader — `Border#appear`'s `offset(TD) - offset(TABLE)` — cancel the term and
  need nothing. `getBoundingClientRect()` follows the transform and needs nothing either, which is
  why `Autofill#getIfMouseWasDraggedOutside` switched to it. The offset is a recorded number, not a
  DOM read, so adding it costs no layout.
- **The spreader opens a stacking context now.** A transform always does. It sits at z-index auto in
  the master's own context (`.ht_master` is `z-index: 0`, see the section above), so the selection
  layers inside it keep their order among themselves and stay below the scrollbar clearance filler
  (300) as before; nothing inside the spreader can outrank a sibling of the spreader any more, and
  nothing needed to.
- **Each axis is owned by a different overlay, and neither reads the DOM back.** The top overlay
  writes `y` on the master spreader and `x` on its clone's; the inline-start overlay the reverse; the
  bottom overlay the same as the top. `setSpreaderOffset` keeps the last value per element in a
  `WeakMap` so a write to one axis preserves the other — never compose the transform string at a call
  site.
- **The sticky-scroll strategy lifts the transform for a native scrollbar drag, and a lifted
  transform reads as zero.** For the drag it positions the master spreader through `position:
  sticky` and the insets - which the offset chain DOES see - so `clearSpreaderTransform` marks the
  record lifted and `getSpreaderOffset()` returns `{0, 0}` until `applySpreaderTransform` puts it
  back on release; otherwise the editor, fill handle and resize handles would add the offset on top
  of the inset and land a whole scroll offset away mid-drag. The master's writes are suspended
  while `Overlays#isStickyScrollActive()` is true. The CLONES are a narrower case: the strategy
  only takes them over in element mode (in window mode they keep the overlay system's positioning
  and the strategy returns before touching them), so their writes are suspended only while
  `Overlays#isStickyScrollOwningClones()` is true - suspend them on the master's flag and the
  frozen columns freeze for the length of a page-scrollbar drag. `#activate` reads its starting
  offset from the record, not from `style.top`, which is empty now.
- **`StickyScrollStrategy#setScrollPosition` hands `window.scrollTo` a negative x on an RTL page.** A
  page that the window scrolls horizontally in RTL has a negative `scrollX`, so a positive x clamps to
  the origin and the release of a scrollbar drag throws the page back to its start. The hider-coordinate
  magnitude is negated, as the element branch does for `scrollLeft`. The sign comes from the PAGE's
  direction (`#isPageRtl`, read from the sign of `scrollX`), not the grid's `rtlMode`: an RTL grid on an LTR page scrolls into positive
  `scrollX`, and negating there drops the page to 0. The drag is safe because `deactivate` is the only
  caller of `#setScrollPosition`, and `#getScrollLeft` reads through `Math.abs`.
- **`StickyScrollStrategy#syncOffsets` resolves each axis on its own.** An axis with nothing
  rendered (no rows, or every row hidden, trimmed or filtered out; likewise for columns) has a
  `null` render-calculator `startPosition`, and it takes offset 0 on that sync, the same value the
  overlays' `applyToDOM()` writes for that axis outside a drag; both axes are re-resolved on every
  call, so an axis that gets rows back mid-drag follows them again. Skipping the whole update when
  either axis is `null` froze the OTHER axis at its activation inset: on a grid with no rows the
  column headers drifted off their columns mid-drag, and `deactivate()`, which derives the release
  scroll from the inset, snapped the grid back towards its start (DEV-3083, regressed in 17.1.0 by
  #12235). Pinned by `tests/e2e/walkontable/scrollbar-drag-empty-grid.spec.ts`.

Pinned by `test/unit/overlay/spreaderOffset.unit.ts` and `tests/e2e/walkontable/spreader-layout-shift.spec.ts`,
which reads the browser's own `layout-shift` entries under a real wheel scroll — a scripted
`scrollTop` assignment is not a scroll-driven draw — and carries a positive control, because an
observer that saw nothing reports the same zero as a spreader that moved no layout. The spec fails
on the inset write (1.17 blamed on `div.wtSpreader` after 12 wheel steps).

## The clone holders are composited scroll containers

`ScrollSync` mirrors the master's scroll offset onto three clones once per scroll frame:
`syncScrollPositions` writes `scrollTop` on the inline-start holder and `scrollLeft` on the top and
bottom ones, and `syncScrollWithMaster` repeats the write after a draw that changed a clone's render
state. Those holders used to be `overflow: hidden` like every other `.wtHolder`, and that made each
write expensive out of all proportion: a browser composites only a box the user can scroll, so a
`hidden` holder has no compositor layer, every write re-recorded the clone's contents on the main
thread (one Paint per row-header cell) and dirtied the document's paint artifact, and the browser then
re-layerized every paint chunk on the page — the master's untouched cells included. The cost scaled
with how much DOM the cells render, not with what moved: ~850 ms of main-thread paint per 2.5 s scroll
on a grid of SVG-rich cells (#13446, DEV-2937), ~20 ms on a plain-text grid. It is also why CSS
containment on the cells made things worse (more chunks to re-layerize) and why the master's own
scroll was always cheap: `.ht_master .wtHolder` is `overflow: auto`.

So `src/styles/base/_base.scss` makes each of those holders a scroll container on the ONE axis the
engine writes (`overflow-y: auto` on the inline-start holder, `overflow-x: auto` on the top and
bottom ones, the cross axis `hidden`), with the scrollbar suppressed (`scrollbar-width: none
!important` plus the `::-webkit-scrollbar` fallback, written out in place: a `&` inside a mixin body
fails the SonarCloud gate as "missing scoping root", S8776) and `overflow-anchor: none`. The same
writes then take the compositor's scroll-offset fast path: measured on that grid, paint 850 → 90 ms
per run and total main-thread time −45…−65 % on every renderer, with renderer calls, draws and frames
identical. The worst frame and the long tasks do not move — they are the two full draws' renderer
work — so the win is per-frame headroom, not a shorter stall. The corner clones are untouched (their
holders were never clipped): nothing scrolls them. `css/walkontable.scss` carries the same rule for
the engine's own test runner and must be kept in sync, or `npm run test:walkontable` runs against the
old clip.

Keep the `.handsontable` prefix and the `!important` on that `scrollbar-width` (DEV-3160). A page-wide
`.handsontable .wtHolder { scrollbar-width: thin }` would otherwise win, and paint an 11px scrollbar
into these holders that shrinks the row-header layer. The bare selector tied such a rule on
specificity, so the winner was the source order, and `!important` was needed against a rule that
carried it. Only `scrollbar-width` matters here: the theme's `scrollbar-styles` mixin sets
`scrollbar-color` on every `.wtHolder`, which already makes Chrome 121+ skip `::-webkit-scrollbar`, so
the pseudo-element rule is a fallback for older engines. The rule still loses to a host `!important`
rule with higher specificity and to one inside a CSS `@layer` (important declarations reverse layer
order), so do not claim the holders are immune to host CSS.

Four rules come with it.

- **A user can now scroll a clone holder, and the engine must catch that.** A touch pan over a frozen
  header, or a wheel `#onCloneWheel` did not cancel (window-scroll mode), moves the clone on the
  compositor before any script runs. `NativeScrollInput#onCloneScroll` listens to `scroll` on every
  clone holder, undoes the drift on the holder and hands it to the axis owner through
  `scrollVertically`/`scrollHorizontally`, whose own scroll event then re-syncs every clone the
  ordinary way — so a pan over a frozen header scrolls the grid, like a wheel over it does. (Before,
  such a pan chained to the page; a hidden box cannot be panned.)
- **The reference for "drift" is the ledger of what the engine wrote, never the master's current
  offset.** `ScrollSync` records every clone write in `#cloneScrollTargets` (all writes go through
  `#writeCloneScrollTop`/`#writeCloneScrollLeft`; a holder never written is expected at zero; `ScrollSync`
  is the only writer of those offsets, and a new writer elsewhere must go through it or its write reads
  as a user scroll), and `measureCloneScrollDrift` (`overlay/scroll/cloneScrollDrift.ts`) clamps the
  target to the range the holder has NOW — the browser clamped the write the same way — and ignores
  sub-pixel differences. The listener compares the offset with the ledger first, by the same
  sub-pixel rule (`matchesCloneScrollTarget`), and measures the range only on a mismatch, so the
  engine's own three writes per frame cost no geometry read — on a fractionally zoomed page too,
  where an integer write reads back fractional. A write the browser DID clamp (the master sits past
  the clone's momentary range during a relayout) resolves to no drift, and the clamped offset is
  handed back to the ledger (`recordClampedCloneScrollTarget`, the one writer outside `ScrollSync`
  and only with the value the listener just resolved), or the two disagree until the next in-range
  write and every scroll event on that holder pays both range reads to reach the same answer.
  Comparing against the master instead is wrong by one frame: scroll events dispatch a frame after the
  offset changed, and a clone's pending event can run before the master's in the same frame, so the
  clone still reads last frame's offset while the master already moved — a comparison would call that a
  user scroll backwards and undo the master's own move. **That is measurable only in the same
  synchronous block**: with the master reference the listener pulls the master back and pushes the
  clone forward, and a second correction a frame later happens to undo both, so the settled offsets
  are identical either way. The spec's race case therefore reads the offsets the listener left behind,
  not the ones that settle.
- **The four scroll containers carry `tabindex="-1"`** (`table/domScaffold.ts`): the master's holder
  and the three clone holders above. Chrome 127+ makes a scroll container with no focusable content a
  keyboard tab stop of its own. The corner clones are not scroll containers and get no tabindex.
- **`getTrimmingContainer` counts `hidden` and `auto` alike, and `getScrollableElement`'s callers walk
  up from the MASTER table**, so the axis owners and the scrolling element are unchanged by this. A
  new caller that walks up from a clone's cell would now find the clone holder; do not add one.

Pinned by `test/unit/overlay/cloneScrollTargets.unit.ts` (the drift measure and the ledger) and
`tests/e2e/clone-holder-scroll.spec.ts` (the computed `overflow` per axis on every holder, no
scrollbar space, the tab order, the mirror, a scroll of the clone itself landing on the master, the
ledger-versus-master race above, touch pans over the row headers AND the column headers driven
through CDP `Input.dispatchTouchEvent` — `Input.synthesizeScrollGesture` moves nothing on the CI
runners — an RTL grid driving the clones into negative `scrollLeft` and forwarding from there, and
the frozen column staying in step under a page scroll). The
stylesheet half has no unit test that can see it, so the E2E is what stops a future stylesheet edit
from silently giving the paint back. Window-scroll mode was probed at device scale 0.67–1.5 and CSS
zoom 0.8–1.33: every clone holder has zero scroll range on both axes there, so a wheel over a frozen
header cannot latch to a clone and `#onCloneWheel`'s window branch stays as it is.

## A window-scrolled grid pins its clones with CSS, not from the scroll listener

Whichever axis the WINDOW owns, the clones along that axis must stay at the viewport's edge while the
page slides underneath them: `inline_start` and both corners sideways (DEV-127), `top`, `bottom` and
both corners up and down (DEV-126). They used to be moved from the `scroll` listener (a `translate3d`
on most of them, a `left` or `bottom` inset on the bottom ones). In window mode the wheel listener is
passive, so the browser scrolls the page on its compositor and the listener runs afterwards: the clone
was painted one step behind on about every other frame of a wheel scroll — the row headers torn away
or gone, 49 of 98 frames on Chromium, 49% on Firefox, 15-24% on WebKit; the column headers 49 of 98
frames, measured with the same harness. Element mode never had it: there the wheel listener is not
passive and JavaScript scrolls the holder itself, in the same frame.

The clones are now held by `position: sticky` (`overlay/overlayRail.ts`, reached through
`Overlay#getRail()`), which the browser resolves on the scroll's own frame. A rail spans the table on
each axis its clone travels, and each region overlay names the axes it follows: the inline-start one
sideways, the top and bottom ones up and down, the corners both. Nine rules follow; most were a
measured defect of a simpler version.

- **A sticky box only travels inside its parent's box, and every ancestor of the clones is as large as
  the viewport, not the table.** Pinned where it stands, a clone stops after one viewport width or
  height. So the clone is moved into a rail: an absolutely positioned `div.htOverlayRail` holding only
  that clone, at the clone's old slot among the master's siblings, as wide as the master's total width
  when the clone travels sideways and as tall as its total height when the clone travels up and down.
  A rail that spans neither axis has **no height** and covers nothing; one that spans the block axis
  lies over the cells, so it takes `pointer-events: none` and the clone takes its own back. A corner
  that travels on one axis only keeps the zero-height form, and a bottom one hangs from its rail's
  bottom edge, so that rail's `bottom` is the corner's offset PLUS its height. Moving the clone in or
  out detaches it for a moment, and the focus manager focuses the topmost copy of a cell – for a
  frozen-column, header or corner cell, one inside this clone – so `pin()`/`release()` give the focus
  back the way row recycling does (`render/rows.ts`), for an engine that blurs a detached element at
  once.
- **A sticky box only shifts from where it would otherwise stand, so a `bottom`-anchored clone has to
  stand at the rail's BOTTOM.** Inside the rail a clone is the only child and stands at its top, where
  a `bottom: 0` inset engages never: the clone is already above the viewport's bottom edge, so the
  browser leaves it at the table's top (measured — the frozen bottom rows sat under the column
  headers). The rail is a column flex box for that case, with the clone pushed down by `margin-top:
  auto`, and `align-items: flex-start` so the clone keeps its own width instead of stretching to the
  table's.
- **A bottom rail reaches the table's PAINTED bottom, not its CSS-integer one.** At fractional zoom the
  browser rounds each row's border to a physical pixel, so the table ends a fraction below the hider's
  integer height. The bottom overlay used to subtract that fraction from its own inset; the rail's
  height carries it instead (`getTotalHeight()` plus the master table's overflow), or the frozen rows
  come to rest a fraction above the table's last row.
- **A sticky shift is part of the layout; a transform never was.** `offsetLeft`/`offsetTop` and the
  `offset()` helper see it (measured on Chromium, Firefox and WebKit: 300 against 0 at a 300px scroll),
  so a reader that walks that chain and then adds `getOverlayOffset()` counts the scroll twice.
  `BaseEditor#getEditedCellRect` did exactly that for a frozen-column cell, and on the vertical axis
  for a frozen row; both add `Overlay#getOverlayTransformOffset()` instead, which is 0 while a rail
  holds that overlay's OWN axis. `Overlay#railAxis` names it: `inline` for the inline-start overlay,
  `block` for the top and bottom ones, nothing for the corners, which no such reader asks. Readers that subtract
  two offsets inside the same clone (the fill-handle anchor, `Border#appear`) cancel the shift and need
  nothing; `getRelativeCellPosition` derives it from the root's rect and needs nothing either.
  `getOverlayOffset()` itself keeps its meaning — `manualColumnMove` places its backlight in the
  master's hider from it.
- **An inset on an axis the clone does NOT travel is a sticky constraint too.** On a sticky box
  `top`/`bottom`/`left`/`right` are constraints, not offsets: the `top: 0` the clone factory writes
  would pin the row headers to the viewport top as the page scrolls down. The rail clears every inset
  it does not mean and carries that axis's place itself; `release()` restores `position: absolute;
  top: 0` and drops every inset `pin()` wrote. Whatever the rail does not hold stays the listener's
  transform, which is what a corner in a grid whose other axis an element owns still uses for that
  half.
- **An overlay that stops rendering must leave its rail.** `Overlay#reset()` clears the clone's inline
  `width`, and a width-less clone behaves differently in the two positioning schemes: absolutely
  positioned it shrinks to its empty table (0px), in the rail's normal flow it stretches to the rail's
  full table width. `InlineStartOverlay#resetFixedPosition` returns early for a non-rendering overlay,
  so nothing else would release it; `reset()` does. Four legacy specs caught this
  (`rowHeader.spec.js` and `settings/fixedColumnsStart.spec.js` turn the overlay off and expect
  `getInlineStartClone().width()` to be 0) — the frame-capture spec cannot, it never turns an overlay off.
  The height has the same twin, and it is why `release()` must drop the `bottom` inset: a released
  clone gets its `top` back, and an absolutely positioned box carrying BOTH insets is stretched to its
  container instead of shrinking to its table, so a bottom overlay turned off went on measuring the
  whole grid (`core/batch.spec.js`). Both bottom overlays write their own `bottom` again on every
  element-mode draw, after the release, so nothing is lost by clearing it.
  The corners go on positioning while they do not render (their `resetFixedPosition()` has no render
  gate), so they pin only while `needFullRender` is set; otherwise the next draw would move an idle
  corner straight back into a rail.
- **Anything that recognizes a clone by its PARENT must look through the rail — stylesheets and
  JavaScript alike.** `_base.scss` carries `.ht_master ~ .htOverlayRail > .handsontable` next to
  `.ht_master ~ .handsontable` for the row-header seam color. `isInternalElement()`
  (`helpers/dom/element.ts`) decided "this element belongs to this grid" by requiring the nearest
  `.handsontable` to be a direct child of the root; with the clone in a rail it answered `false` for
  every frozen-column, row-header and corner cell of a window-scrolled grid, and copy/paste, the text
  editor's focus check and the focus manager all ask it. It now steps over a rail (pinned by
  `element.unit.ts` and the legacy `helpers/dom/__tests__/element.spec.js`, which caught it).
  `Border#getDimensionsFromHeader` reads the root's `ht__selection--rows`/`--columns` classes, and a
  `Border` belongs to one clone, so it takes the root through the master (`cloneSource`), never
  through its own table's parent. The class name lives in `overlay/constants.ts`: the rail imports its
  focus helpers from `helpers/dom/element.ts`, which reads the class name, and the rail module would
  close a cycle. Descendant queries (`root.querySelector('.ht_clone_*')`, `closest('.ht_clone_*')`)
  need nothing.
- **Not a pixel moves at rest, and one edge case moves by design.** A clone in a rail at `top: 0` lays
  out exactly where the absolute clone did, and a bottom-anchored one at the rail's bottom edge lands
  where its inset put it. Past the table's END, the listener reset the offset to 0 (the headers jumped
  back to the table start); sticky keeps them against the table's end instead, on either axis. That
  regime needs a page larger than the grid, scrolled past it. There `getOverlayOffset()` still snaps to
  0 (legacy specs assert that reset), so a reader that places something over the clone from it – the
  `manualColumnMove` backlight over a frozen column, `manualRowMove` over a frozen row – is off by the
  parked distance in that regime only.

**No DOM read can test this.** The engine's read-back agrees with itself on every frame, and a
`page.screenshot()` forces a composite, which is the step the race loses. The pinning is pinned by
`tests/e2e/walkontable/window-scroll-pinned-overlays.spec.ts`, which records a real wheel scroll through
a CDP screencast (lossless PNG, the compositor's own scroll offset per frame) and scans the color the
fixture paints each clone, next to a positive control whose clones stay behind; its placement tests
(editor, fill handle, row-resize handle over the frozen columns and rows, LTR and RTL) are the ones
that fail on a double-counted offset. The fixture is wide and short for the sideways legs and tall and
narrow for the up-and-down ones (`?tall=1`), so one wheel moves one axis. Three traps for anyone
extending it: keep the scroll profile inside the table (parking at max scroll measures end-of-table
handling); do not record a scroll after an axis-owner flip — the wheel listener bound in element mode
stays non-passive, JavaScript then scrolls the page itself, and nothing can tear either way; and scan
only the clones a leg can see — with the clones unpinned they all stand at the table's top, where the
top clone covers the bottom one, so the control names the two it scans.

**A re-pin writes each style property once, with its final value.** On a window-scrolled grid every
draw re-pins every clone a rail holds (`resetFixedPosition()` → `OverlayRail#pin()`), and the reads of
the same draw (`getTotalWidth()` in the
`pin()` argument, `adjustRootElementSize()`) sit between the overlays' writes. Clearing an inset and
setting it back (`bottom: ''` then `bottom: 0`), or removing a margin and adding it again, leaves the
same state behind, but each write marks the layout dirty, so the read after it forces a synchronous
style recalculation and layout. That cost was most of a window scroll's layouts with frozen panes:
290 style recalculations and 240 layouts over 40 wheel steps of the `?tall=1&frozen=1` fixture, against
50 and 80 once the churn was gone. A write of the value already there is free, so `pin()` may rewrite
every property on every draw, as long as no write passes through another value. The rail owns the
clone's insets and flow margins, so an overlay must not set one to another value before calling `pin()`
(the `style.top = ''` the bottom overlays write first is harmless only because a pinned clone's `top` is
already empty). The margins are cleared with `removeProperty()`, not by assigning `''`: jsdom 16, the
unit environment, ignores an empty assignment to a margin. Pinned by the "a draw leaves the pinned
clones' inline style alone" block of the same spec (a `MutationObserver` on the clone roots and rails
sees each passing write, where the end state hides it, beside the master spreader's changes as the
in-test control that the draws were observed) and by the repeated-pin cases in
`test/unit/overlay/overlayRail.unit.ts`. The fixture has no `fixedColumnsEnd`, so the inline-end
margins are covered by the unit cases only.

## Naming gotcha: `moveCells` grid option vs. HyperFormula engine method

The Handsontable `moveCells` grid option (added 18.0.0) enables drag-to-move for selections. HyperFormula exposes an identically named `engine.moveCells()` method that the `Formulas` plugin calls internally to relocate formula references. They are unrelated -- do not confuse the user-facing option with the HyperFormula engine API.

## A size cache only notices a changed item COUNT, never a rearrangement

`PositionCache#isCurrent()` (`axisSizing/positionCache/`) tests one thing: `totalItems === totalItemsFn()`. So **any update that keeps the count but changes which physical index each render index points at is invisible to it**, and the cache goes on serving the previous layout's offsets. The viewport calculator then maps a scroll offset onto the wrong band and the grid renders short, leaving blank space past the last rendered track — DEV-2823, a client-visible 18.1.0 regression.

Two shapes do that, and **both** were measured stale before the fix:

- a **pure permutation** — sorting rows, moving a row or column (820px of row drift after a sort; 617px of column drift after a move);
- a **trim/hide swap** that changes *which* indexes are excluded without changing *how many* (120px of row drift). Trimming and hiding are **not** safe by accident — only the ones that happen to change the count are.

The caches are keyed by **render** index while the sizes behind them resolve per **physical** index (`sizeFn` → `wtTable.getRowHeight` → `modifyRowHeight` → AutoRowSize / ManualRowResize; per-column `width` through `getCellMeta`). Any consumer holding per-physical sizes is blind in the same way: AutoRowSize invalidates through `observeMapChange(rowHeightsMap, …)` and that map is keyed by physical row, so a sort changes no value in it and the observer never fires.

The invalidation is therefore explicit, in one place for both axes: `onIndexMapperCacheUpdate(state, axis)` in `src/core.ts` calls `view.invalidateRowHeightCache()` or `view.invalidateColumnWidthCache()` whenever **any** of the three change flags is set. Two ways to get that gate wrong, both hit during DEV-2823:

- Gating on `indexesSequenceChanged` alone — the first version of the fix, which left the same-count trim/hide swap broken. This is the one that matters: it is a correctness bug, and each of the three flags needs its own test or a dropped flag ships green.
- Dropping the gate entirely — `updateCache(force = true)` reaches here with every flag false and nothing rearranged (`pagination.ts` when there is nothing to page, and the DataProvider), so skipping those saves a cache and layout drop that cannot change anything. This one is only tidiness, **not** a measured win: an earlier version of this note blamed a unit-test timeout on the unconditional call, and re-running it showed the full suite passes either way — the timeout was machine load from a concurrent Playwright run.

(`AutoColumnSize#onColumnIndexMapperCacheUpdate` clearing `#columnSamplesCache` is a *different* cache and does not cover this.)

**The position cache is not the only reorder-blind cache.** `wtViewport.oversizedRows` is keyed by renderable row too, and `resetOversizedRows` (`axisSizing/oversizedRows.ts`) deliberately wipes only the rendered band, so on a reorder every index outside that band keeps the previous order's measurement and the rebuilt prefix sums inherit it. That matters when walkontable measures the rows itself rather than a `modifyRowHeight` provider supplying them; `resetAllOversizedRows()` is the call that clears it. Not addressed by DEV-2823 and not yet reproduced — flagged here so the next person does not assume invalidating the position cache is sufficient.

Before trusting a size cache across an operation, ask whether the operation changes the item count. If it does not, nothing invalidates for you.

## A frozen clone's band is live, its DOM is not: `getCell` answers "not rendered" in between

The three bottom clones (`bottom`, `bottom_inline_start_corner`, `bottom_inline_end_corner`, `BOTTOM_CLONE_TYPES`)
take their rendered band from the live `totalRows` and `fixedRowsBottom` settings (`stickyRowsBottom`), while
`Table#getCell` resolves the element through the `rowFilter` and the TBODY of the LAST draw. The two agree at rest
and part between a change of the row count and the draw that follows it. `loadData()` is the case that shows it: it
refreshes the selection before it renders, and `afterSelectionEnd` listeners (the focus manager, a user hook)
call `hot.getCell(row, col, true)`. With 10 rows and one frozen bottom row, a load of 3 rows put the live band on
row 2 while the clone still held row 9, so the row passed the "is it rendered" gate and the lookup threw
`TR was expected to be rendered but is not` (GitHub #14315). With two or more frozen rows the same mismatch
returned the cell of ANOTHER row, with no error.

`hasStaleBottomBand()` in `table/cellAccess.ts` asks three questions. A clone that was never drawn (no `rowFilter`, no
TBODY) holds nothing: a grid built without frozen rows, then given `data` and `fixedRowsBottom` in one
`updateSettings()` call, which is how the wrappers send them. The filter's `offset` against the live first rendered
row (`buildRenderFilters` builds it from the same getter, so they agree after every draw) catches a band that moved
(`loadData()` to fewer rows, a removal, a new `fixedRowsBottom` with the same row count). The rows in the clone's TBODY
against `getRenderedRowsCount()` catches a band that only grew at its end, where the first row stays put: every row
pinned, or rows and pinned rows growing by the same amount. When any of them says stale, `getCell` returns `-1` for a
row before the rows the clone drew and `-2` from there on. `TableView#getCellAtCoords` maps both to `null`, the
documented answer for a cell that is not rendered. Two rules:

- **Do not turn the `throwWithCause` in `getCell` into a `null` for every table instead.** That throw is the loud
  signal for the desync class `restoreRenderedStateIfSafe` fixes on the master, and it would keep the
  wrong-cell answer above.
- **A new reader of a bottom clone's rendered range that runs between a data change and the render needs the same
  question answered**, or it sees a band the DOM does not hold. The master's band comes from its calculators,
  which are stale but consistent with its DOM, so `getCell` does not throw there. It answers the cell the DOM
  holds, which still shows the data from before the change (with two frozen bottom rows, `getCell(3, 0, true)` in
  `afterRemoveRow` after `alter('remove_row', 0)` returns the cell showing the old row 3 until the render).

The top clones (`TOP_CLONE_TYPES`) count their rows from the live settings too (`stickyRowsTop`), but start at row 0,
so only GROWTH opens the gap: with `fixedRowsTop: 5`, a grid drawn with 3 rows and loaded with 8 names rows 3 and 4
before the clone has a TR for them, and a top clone that was never drawn (no frozen top rows and no column headers
yet) has no TR for any row. `isBeyondDrawnTopRows()` answers `-2` for a body row past the clone's TBODY, which is
exactly what used to throw. Shrinking needs nothing: the rows the clone still holds are the rows it should
hold, so a guard on the row count there would hide correct cells.

Pinned by `test/unit/table/stickyBottomCellAccess.unit.ts` (bottom and top clones) and
`tests/e2e/fixed-rows-bottom-load-data.spec.ts`.

## Content-driven sizes the master never renders

The master renders a **contiguous** column band starting at the column under the horizontal scroll offset, so as soon as that band starts past column 0 it does not render the frozen (inline-start) columns at all — the inline-start overlays are the only tables holding that content. Any size measured from the master's rendered DOM therefore misses it. Two syncs in `axisSizing/oversizedRows.ts` close that gap, both called from `runMasterDrawCycle` **after** `wtOverlays.refresh(false)`:

- `syncOversizedColumnHeadersWithFrozenOverlays` — header heights. Reads the corner clone's natural height and writes it onto the master/top THEAD. Deliberately does **not** cache (caching would re-inflate the corner it measured).
- `syncOversizedRowsWithFrozenOverlays` — body row heights (DEV-2193). Measures all three tables that render frozen columns (the inline-start clone, which mirrors the master's row band, plus the two corners, which hold the frozen top/bottom rows the clone does not), then re-applies the heights to the tables that render those rows without the frozen columns. It **does** record into `wtViewport.oversizedRows`, because the hider height comes from the summed row heights (`spreaderSize`), not from the DOM — a DOM-only patch would leave the scrollbar short.

### Frozen-derived records survive the wipe

The record cannot be re-created by the master, so it must not be destroyed before the consumers that need it. `resetOversizedRows` skips any key in `wtViewport.frozenOversizedRows`; `resetFrozenOversizedRows` clears those keys instead, in the seam between the master's render and `wtOverlays.refresh(false)`. That single ordering choice is what makes the rest correct:

| Consumer | Sees the record because |
|---|---|
| The master's own render | It rendered before the clear |
| The row-height cache + viewport calculators | They are built before the clear |
| The master's `markOversizedRows` | The record was never in its wiped map, so it cannot mistake it for a shrunk row |
| The bottom clone's `markOversizedRows` | Same — it cannot wipe a record only the sync can create |
| The inline-start clone / corners | They render *after* the clear, so at their natural height — re-measurable, no ratchet |

Everything else follows from that table, and each row of it was a separate bug before the records were made to survive.

**Only rows the frozen pass actually measured may be marked frozen-derived.** `markOversizedRows` reports what it recorded; the sync registers exactly that. Registering every oversized row in the band instead looks equivalent and is not: a row that is tall because of a SCROLLABLE column would be adopted, and the frozen overlays can never re-detect a height they never saw — so the next draw reads it as shrunk and drops it, the master rediscovers it on the one after, and the row oscillates every other draw. That is the common case (any wrapped row in a grid with frozen columns), not an edge case.

**Ownership moves back when the master out-measures the frozen side.** A row can be tall in a frozen column and taller still in a scrollable one. When the master's re-measure records a height above the frozen one, that row is the master's again and must be dropped from `frozenOversizedRows` — the sync does this with the same `recordedRows` out-param, applied in reverse. Leaving the mark on is invisible and never settles: the next draw clears a height only the master can recreate, the frozen pass re-records its own shorter one, the master out-measures it again, and both invalidate the row-height cache on every draw for as long as both cells stay oversized.

**On a draw where a height changed, release and re-measure the master before matching the others.** A row can be tall in a frozen column *and* in a scrollable one. While the frozen height dominates, the master's own pass measures the forced value and records nothing — so when the frozen part goes away there is no record of the height the master still legitimately has. The change-draw path therefore re-applies to the master (dropping the height that went away), re-measures it, and only then brings the frozen overlays into line.

**The clear opens a window, and three things can fall into it.** Between `resetFrozenOversizedRows` and the sync putting the records back, `oversizedRows` is missing every frozen-derived height. Anything reading it in that window gets an incomplete answer, and because the records return *unchanged*, nothing invalidates afterwards to correct it:

- **A row-height cache built in the window** is short by all of them — a scrollbar that cannot reach the end of the grid, with every rendered row still correct. The bottom clone reaches this: it renders and measures inside `wtOverlays.refresh()`. `PositionCache#buildSeq` is snapshotted at the clear and compared after; a changed counter means drop the build and re-size the elements. (`isCurrent()` cannot answer this — invalidate-then-rebuild leaves it `true` at both ends.)
- **Only overlays that actually rendered this draw may be measured.** `Overlay#refresh` is a no-op when `needFullRender` is false, and a skipped clone still owns its previous draw's DOM. The master's own pass gets this guarantee structurally; the frozen list has to filter for it.
- **The viewport calculators are built before the frozen overlays render**, so a frozen-derived height cannot be in them. An ordinary oversized row never has this problem — the master invalidates inside `renderCellBand`, which is earlier. The sync reports whether it changed anything so the draw cycle can rebuild them; otherwise the frame answers `getLastVisibleRow` against the previous heights and silently corrects on the next draw.

Two neighbours worth knowing about:

- **`RenderSizeProbe` must measure every table that can hold a recorded row.** It is the intended replacement for the engine's measurement, and its characterization spec pins equality with `oversizedRows` — so a height sourced from a table it does not measure leaves it mirroring a subset while the spec stays green. The master's band plus the top and bottom clones cover every recordable row; the inline-start clone mirrors the master's band and adds none.
- **MergeCells inflates the height of a row that starts with a block's spanning cell** (`modifyRowHeightByOverlayName`), to the block's rows, so a frozen clone can write that cell at the whole block's height while the overlay-agnostic `getRowHeight` that `markOversizedRows` compares against reports one row. That does not produce a bogus record: the height is written on a TD whose `rowspan` covers the rows it accounts for, and the row itself is pinned at its own height (next section), so no single TR measures tall. The listener counts that one cell's own span only (DEV-299); see `src/plugins/mergeCells/AGENTS.md`.

Three more things that pass every functional test and only show up in a profile or a screenshot:

- **Every table gets `applyRowHeightsToRenderedRows` on any draw that has a frozen record** — the top and bottom clones and the frozen overlays because they rendered *after* the clear, at their natural height, and the master because at the band boundary that natural height is 1px more than it rendered with. See the pixel below; an earlier version skipped the master here to save the DOM writes and that is exactly what left the panes 1px apart.
- **The 1px boundary flip is a DOM-sync problem, not a cache problem, and the two must stay separate.** On a table that renders no head row of its own, the band's first `<tr>` gains a 1px border-top, so a row's total height changes by 1px purely by scrolling onto the boundary, and the measured value then alternates between the two across draws. `markOversizedRows` keeps a `> 1` tolerance before invalidating the row-height cache — **do not tighten it**: counting 1px as a change invalidates on every single draw for as long as the row sits at the boundary. But the DOM side still has to be reconciled, because a table whose content genuinely needs the larger total (the frozen overlay holding the tall cell) cannot render it one pixel shorter, while the master honours whatever it was given. Re-applying the current record to every table is what closes that gap. Since the row axis settled (below), a table that DOES render a column header no longer flips: the header owns that gridline at every offset, so its first row's height does not depend on where the band starts. The predicate is per table (`table.THEAD.hasChildNodes()`), not per grid — the bottom clones never hold a head row and keep the flip — so the tolerance stays for all of them.
- **`adjustElementsSize` is gated on a real height change.** It walks every column (`sumCellSizes` must stay a live walk) and resizes three overlays; calling it on every draw taxes wide grids for nothing. But it *must* run when the heights did change, including a shrink where there is nothing left to re-apply — `wtOverlays.refresh()` sized the elements earlier in the draw, so the scrollbar would keep the old length.
- **Steady state must cost zero row-height cache invalidations.** Each one drops the per-draw layout snapshot as well, and with a non-uniform row-size source (`rowHeights`/`minRowHeights` as an array or function, or any non-AutoRowSize `modifyRowHeight` hook) `PositionCache` has no sparse path, so a rebuild is a full prefix-sum walk over every row. Verified by counting: 0 invalidations/draw and an unchanged `createVisibleCalculators` count in every configuration. Two specs in `tests/e2e/walkontable/frozen-column-row-heights.spec.ts` pin the invalidation count at 0 through the fixture's `countRowCacheInvalidations` — the only way to see this class of bug, since the rows stay aligned and every visual assertion passes while it happens.

When you add a new content-driven measurement, ask which tables actually render the content — measuring the master alone is the trap both of these exist to work around.

## A row whose first cell cannot carry its height is pinned on the `tr`

`applyRowHeight` (`render/exactRowHeight.ts`) writes a row's floor height on `TR.firstChild`. With row headers
that is a 1x1 `th` and always works. Without them it can be a cell spanning several rows (a merged block,
`rowspan > 1`) or a cell a merge covers (`display: none`). A spanning cell takes the height the host hands it
(MergeCells inflates it to the rows it spans), but nothing pinned the rows inside the span, so the browser split
the span between them as it liked: each pane drew the block's rows at different heights, and so did the master
as its column band moved (DEV-299). Such a row is now pinned on the `tr`, and the spanning cell keeps the
hooked height as before. Both call sites pass the row-size source and the source index (`rowUtils`,
`sourceRowIndex`) rather than a closure, and the source is asked only for a row whose first cell cannot carry
the height, so a grid without merges pays one style read per row.

Five rules ride along:
- **Only a pin this module wrote is ever taken off** (`pinnedRows`, a `WeakSet` like `exactRows`). The floor path
  used to leave the row element alone, so a renderer or an `afterRenderer` hook that sizes `TD.parentElement`
  still works; clearing `tr.style.height` for every row whose first cell can carry the height would have wiped it
  on every draw.
- **The pin is the row's OWN height, not the hooked one** (`RowUtils#getHeight`): the inflated height would make
  the row as tall as the block. In the first row of a bottom table it is the own height plus the freeze line's
  pixel (`topBorderOutsideHeight`, see the bottom freeze line paragraph in "Border ownership").
- **A row without a height of its own is pinned at the default height, plus the first row's border pixel.** A
  row the block covers entirely has no cell to size it, and the browser hands the whole span to whichever row it
  likes (measured: 29.5/29.5 for a 30/29 pair). The first row of a table whose head row is empty draws its own
  1px top border (`thead:not(:empty) + tbody > tr:first-child`), so it is the default plus one. The question is
  asked in ONE place, `firstRowDrawsTopBorder(thead)` (`axisSizing/boxModel.ts`), which `markOversizedRows`
  shares; the callers hand `applyRowHeight` the answer for the row (`isFirstRow && drawsTopBorder`) rather than
  letting it sniff the DOM. A recorded or provided height already includes that pixel, except in the bottom
  tables, where the first row's pixel is the freeze line and is added on top (`topBorderOutsideHeight`). The host's inflation has to stay: pinning alone, with no inflated span, collapsed
  rows a block covers entirely and broke seven legacy MergeCells specs.
- **Clear the pin as soon as the first cell can carry the height again.** A row height is a minimum in CSS table
  layout, and the row elements are recycled across rows, so one left behind would stop an ordinary row
  shrinking. The write is skipped when the value is unchanged.
- **The exact shape is untouched, apart from the freeze line.** It picks its own carrier among all the cells and
  already falls back to the `tr`. The same box adjustment as the exact shape applies to the pin. The first row of
  a bottom table is written one pixel above its height in the exact shape too (`getExactCarrierHeight` adds it to
  the row's own height), so an exact `rowHeights` row there renders at `height + 1`.

Pinned by `tests/e2e/walkontable/merged-rows-frozen-columns.spec.ts` (all panes agree at rest and scrolled, with
AutoRowSize, `rowHeights`, and measured heights; rows inside a block keep their own heights; a hidden first row;
a reused row element sheds the pin; `renderMode: 'onChange'`), in the `main`, `horizon` and `classic` themes, and
by the floor-shape cases in `test/unit/renderer/exactRowHeight.unit.ts`.

## Rendered row band is refilled, bounded, when the measured rows shrink

The rendered band is computed BEFORE the cells render, from `rowHeightCache` — provided heights merged with `wtViewport.oversizedRows`, i.e. heights **measured on a previous render**. Content that shrinks between draws (column autosize widening a wrapped column, `setDataAtCell` replacing long text, `colWidths` changes) therefore yields a band that is too short for the new heights: `markOversizedRows` records the shrink and invalidates the cache, but nothing re-renders — the classic "blank area under the last row until you scroll" (#6452, DEV-406). `runMasterDrawCycle` calls `refillRenderedRowsBandIfShrunk` (`table/drawCycle.ts`) only when `renderCellBand` reports a height change AND `externalRowCalculator` is off. The helper **proposes** a fresh rendered band with `createRowsCalculator(['rendered'], …)` (no assignment), and runs `createCalculators(false)` + `buildRenderFilters` + `renderCellBand` again only if the proposal grows the BOTTOM edge (a later `endRow`). #6452 is exclusively an under-filled bottom, and an earlier proposed `startRow` on its own is **not** a refill trigger: that is the virtualized merged-cell signature — per-band `modifyRowHeightByOverlayName` heights plus rowspan-inflated `oversizedRows` records make every scroll draw of such a grid propose a band that starts one row earlier and ends far short of the rendered one, and the band it rendered is already correct (`src/plugins/mergeCells/__tests__/selection.spec.js` catches a refill there). When a pass does run, the band that gets applied is the UNION of the previous band and the proposal (`Viewport#extendRenderedRowsBandTo`), never the proposal alone: a proposal built from re-measured heights can still move the START edge inwards while `endRow` grows, and applying it wholesale would drop rows the DOM already shows from under the viewport. One pass is often not enough: a stale record for a row just *outside* the first band (never rendered on the shrink draw, so never re-measured) caps the proposal, and only rendering it reveals it shrank too — so the helper loops, bounded by `MAX_ROWS_BAND_REFILL_PASSES`, and exits as soon as a pass reports no height change or the proposal stops growing the bottom edge. **Passes scale roughly one-per-stale-out-of-band tall record** (each pass's proposal is capped at the first row below the band with a stale record, and `resetOversizedRows` wipes only in-band records, so every stale record below survives to cap the next proposal), and the overscan cannot shortcut it — but only because `applyRenderedRowsBandOverscan` runs solely under `stationaryBands`, which the refill's `createCalculators(false)` never sets. Do not reason from `rowHeightsUniform` here: it is settings-only (`rowHeights`/`minRowHeights`/`modifyRowHeight`, `tableView.ts`) and stays `true` in the #6452 fixture — measured `oversizedRows` never enter it. On a SCROLL-driven shrink draw, pass 1's overscan genuinely can fire (`allowsStationaryBands` drops the uniformity requirement) and can pull a stale out-of-band record into the band. Rules that keep it safe: (1) `MAX_ROWS_BAND_REFILL_PASSES` bounds the loop; never turn this into a "loop until stable". The practical limit follows from the growth rate: a shrink that leaves MORE stale out-of-band tall records between the pre-shrink band and the settled one than the cap keeps the blank strip — not for want of information (the last pass left every in-band height correct, so the next draw's band would reach the next stale record, re-measure it, and fire the refill again) but because nothing schedules that next draw; the viewport stays under-filled until a scroll, resize, or content change triggers one, exactly the pre-fix #6452 behavior. A deferred draw on cap exhaustion or an adaptive cap would both close that gap; neither is part of this fix (the #6452 fixture itself, rows 1-7 tall over a ~5-row band, already consumes all three passes); (2) the union keeps every row the DOM already showed inside the band, so each pass strictly grows it and the loop is bounded by monotonic growth as well as by the cap — the rows the proposal dropped stay rendered as plain overscan; never widen the trigger back to "grows at least one edge", which makes every virtualized merged-cell scroll draw refill and render rows above the viewport that the pre-fix engine never rendered; applying a grown band is safe only because `renderCellBand` runs immediately afterward and brings the TBODY into agreement with it — never insert a `getCell` call or a band-gated range query between `createCalculators` and that `renderCellBand`, and never leave a reassigned band without the re-render; (3) `stationaryBands` stays off for the re-passes — it is a content change, not a scroll step, so the overscan/stabilizer logic must not pad it; (4) zero extra passes on a steady-state redraw (`markOversizedRows` reports no change). Three more declines keep a pass cheap or safe: `renderAllRows` and a band already at the dataset end skip the proposal walk (no bottom edge can grow); a proposal that does not overlap or touch the previous band is declined, or the union would span the whole gap and one `renderCellBand` would build it (a whole-dataset shrink while scrolled deep reaches this) — this no-overlap guard is also what bounds the union's start-edge growth to the two bands' combined span; and a pass whose recomputed column band disagrees with the captured `ctx.syncFrozenRows` decision is declined (`refillDisagreesWithFrozenColumnSync` — pass 1's column band can carry the columns overscan down to column 0 while the refill's recompute, with no `stationaryBands`, starts past it, and rendering after `releaseFrozenOversizedRows()` already ran would wipe frozen-tall records the master can never re-measure). Rows that *grew* need no refill: the band then overflows the viewport, which is harmless, and the scrollbar height is already taken from the rebuilt cache. A propose-only calculator build passes `{ proposeOnly: true }` to `createRowsCalculator`/`createColumnsCalculator`, which skips the build's one side effect — the `rowHeaderWidth`/`columnHeaderHeight` memo reset — so a declined refill costs no header re-measure. One deliberate exception: `refillDisagreesWithFrozenColumnSync` resets `rowHeaderWidth` itself before its column prediction, because on the legacy measured path the column band's width is `getViewportWidth()` minus that header and the assignment (`createCalculators(false)`) re-measures it — a prediction reading pass 1's memo could land `startColumn` on the other side of 0 from the band actually assigned, which is the mismatch the guard exists to catch. That costs one extra TH measure, only with `fixedColumnsStart` set. (Do not hoist those resets out of the create methods instead: the memos re-measure lazily on the next read, so WHERE the reset happens relative to the surrounding `getViewportWidth`/`getViewportHeight` reads is load-bearing — moving them to the assigning call sites changed measurement timing and broke AutoRowSize.)

Two consequences worth stating out loud. **A refill pass repaints only the rows it appends** (DEV-2908). `resolveRefillPaintWindow` gives `renderCellBand` a paint window (`TableRenderer#setPaintWindow`, one render only — `render()` clears it) that starts right after the previous band, and `resetOversizedRows`/`markOversizedRows` take the same window, so over a refilled draw the cell renderer — and with it the core `beforeRenderer` / `afterRenderer` hooks `tableView.ts` fires from inside it — runs once per cell of the FINAL band, never once per pass. Three rules keep the window sound, and each is a fallback to a full repaint, not a tweak: (1) the band's start row must be unchanged — TR/TD nodes are reused in place by visible index, so a moved start re-identifies every element; (2) the column band must be unchanged — the refill's `createCalculators(false)` recomputes both axes without pass 1's columns overscan, so compare the captured `startColumn`/count against the assigned ones; (3) the host's `renderEpoch` setting must be unchanged since the DRAW started (`ctx.renderEpochAtDrawStart`, snapshotted before pass 1 renders — snapshotting per pass would put a change made by the previous pass' own render hooks on both sides of the compare) — a structural change from inside a render hook (a column reorder or hide) can keep the column start and count while re-identifying every TD; (4) the band must render no merged cell (`rendersMergedCells`, one `td[rowspan], th[rowspan]` query) — not because a `rowspan` has to grow (MergeCells caps a span at the merge's own last non-hidden row and only ever raises the ANCHOR to the band's first row, so a span reaching the band end already carries its full value) but because the plugin's after-renderer writes `TD.style.height` on the cells NEXT TO a merged block from row heights pass 1 read before the re-measure, and a skipped row would keep that stale height until the next draw. The skip is also all-or-nothing per TR: `CellsRenderer` and `RowHeadersRenderer` share one `SharedOrderView` size set per TR, so a row skipped by one must be skipped by the other, or a lone `start()` resizes the TR's children with half the count. A windowed measure never takes `markOversizedRows`' TBODY-height fast path — that path judges the whole band — and the wipe (`resetOversizedRows`, before the render, calculator count) and the measure (`markOversizedRows`, after it, TBODY row count) are bound by different sources on purpose: the measure reads a TR per row and the two counts can differ mid-draw (a bottom clone measured from `syncScrollPositions` has fewer TRs than its calculator reports — a calculator-bound measure loop threw on the missing TR in the full E2E suite), so the DOM count is the only safe bound for it; after a normal render they agree, and a windowed call comes only from the refill right after such a render. `TableRenderer#render()` clears the window in a `finally`, so a throwing `cellRenderer` cannot leave it armed. One documented cost under the host's `renderMode: 'onChange'`: the `band` identity handed to `shouldPaintCell` carries `rowsToRender`, so a skipped row keeps the stamp of its own pass and the next ordinary draw repaints the skipped cells once (self-healing; the host owns the stamps, so the engine cannot re-stamp them); where the rows recycle (`hasStableCellIdentity()`), the stable identity carries no band size, so a skipped row's stamp still matches and no repaint follows. The draw-level hooks do not repeat: the `beforeDraw` setting (core's `beforeViewRender`) fires once before the first pass, and the `onDraw` setting (core's `afterViewRender`) fires once after the last one — both sit outside the loop in `runMasterDrawCycle`. `renderCycleSeq` does advance once per pass whatever the window (the pass-cap spec counts passes through it, since cell paints no longer can), but its only consumer is the `skipRender` rollback guard (`restoreRenderedStateIfSafe`). **Every pass rebuilds both size caches**, so the post-render second-calculator-pass skip right after the call site cannot ask `rowHeightCache.isCurrent()` alone — it also asks `!rowHeightsChanged`. Nothing placed between `renderCellBand` and that predicate may call `ensureBuilt()` without feeding the predicate too, or a draw whose rows changed height silently keeps pre-render visible calculators.

## A recorded row height keeps its fraction (DEV-544)

A row laid out at `118.27px` reads `118` through `offsetHeight`. `markOversizedRows` used to record that
whole pixel, and the record is what the row-header clone and the corners are written as their row height
(`applyRowHeight`), while the master keeps sizing the row from its own content. The clone's row came out
`0.27px` short, the next one `0.4px` long, and the error stacked down the grid. It needs no display
scaling: any content height that is not a whole pixel does it, such as a fractional `line-height` on a
wrapped cell (`13.3px * 1.37`), at 100% zoom as at 150%. The default theme at a fractional scale lands on
whole pixels, which is why the ticket's own report no longer reproduces.

- **A row with a height to compare with is judged on the fractional height.** A row that has a floor
  (`minRowHeights`, a `modifyRowHeight` hook) or a surviving record is compared with the height the browser
  laid it out at, read from the computed style, not with `offsetHeight`: a floor of `118` over `118.27px` of
  content reads `118` and `118` is not below it, so a decision on the whole pixel recorded nothing and the
  clone row was `0.27px` short (`modifyRowHeight: () => 40.6` over `40.89px`: `Math.round(40.6)` is the `41`
  `offsetHeight` reads, so even a floor with a fraction went unrecorded). `isHeightBelow()`
  (`helpers/dom/layoutUnit.ts`) is the comparison, with half a layout step of margin so a height that is on
  the grid is not below itself. The read is made only for a border-box row whose height is within a pixel
  above its whole-pixel read (`previous < current + 1`): a floor a pixel or more above the content is no
  floor for it, and a row with no height to compare with is judged on the whole pixel as it always was
  (the default-height branch).
- **Computed style, not `getBoundingClientRect()`.** A rect is scaled by an ancestor's CSS `zoom` and
  `offsetHeight` is not, so a record taken from a rect sits in another space than the heights it is
  compared with. `getComputedStyle(el).height` is in `offsetHeight`'s space at any zoom, and the read
  runs only for a row that is compared or recorded.
- **Snap to 1/64 of the layout's own space.** A computed style serializes three decimals (`118.266px` for a
  row laid out at `118.265625px`), which written back lands on the neighbouring layout step and leaves a
  `0.008px` difference per row. `snapToLayoutUnit()` rounds to the grid the browser lays out on. Under an
  ancestor's CSS `zoom` that grid is the ZOOMED one while the computed height is unzoomed, so
  `resolveFractionalHeight()` takes the element's `currentCSSZoom` and snaps `used * zoom`, then divides
  back (`99.8625px` under `zoom: 1.25` is laid out at `99.859375 * 1.25`'s neighbour, and a snap in the
  unzoomed space left every fractional row `0.003px` off, `0.1px` over 30 rows). `currentCSSZoom` is a style
  read, not a layout one, and an engine that lacks it reads as `1`.
- **Content-box cells keep the whole pixel** (`areCellsBorderBox()` false): that branch reads
  `clientHeight` and adds `1`, which has no computed-style twin. `RenderSizeProbe` also still records
  whole pixels, so its map equals `oversizedRows` for whole-pixel rows only; nothing reads that map yet, so
  there is no drift to see today. Give it the same read before the single-pass work starts consuming it.
- **The comparison tolerates a record that survives the wipe.** A frozen-derived record
  (`frozenOversizedRows`) is fractional and was snapped by this same read, so the read of the same row
  compares equal to it: a record of `117.73` over `117.73px` of content is not below itself and is not
  recorded again, so the row-height cache is not dropped on every draw (a decision on the whole pixel
  compared `117.73` with the `118` that `offsetHeight` gives it, and it was). Only a counter sees it
  (`costs no row-height cache invalidation` in `row-header-fractional-height.spec.ts`, frozen column,
  rows of 63.61px).
- The AutoRowSize half of the same drift is in `plugins/autoRowSize/AGENTS.md`: there the height is rounded UP
  to a whole pixel, because that plugin's heights are whole pixels by contract.
- Pinned by `tests/e2e/row-header-fractional-height.spec.ts` (autoRowSize off and on, a floor at the rounded
  content, an ancestor CSS zoom, row recycling, a frozen column, all three themes) and
  `helpers/dom/__tests__/layoutUnit.unit.ts`.

## The hider height is fractional below 100% zoom, and two coordinate spaces meet there

`SpreaderSize#adjustElementsSize` writes the master hider's height, and below 100% browser zoom or
display scaling it writes a **fractional** value (`"1210.45px"`). That element is what decides
whether the grid shows a scrollbar: with `height: 'auto'` the holder keeps `style.height = 'auto'`
and simply resolves to the hider, so a hider a fraction shorter than the table inside it is a
vertical scrollbar on a grid that must never scroll — and, because `stretchH` already sized the
columns against the full width, a horizontal one behind it (DEV-2525).

Four rules come out of that, and each of them was a defect first.

- **Never `parseInt` a value read back off `hider.style.height`.** It truncates the fraction and
  hands back the shortfall. The one method that read it back, `expandHiderVerticallyBy`, used
  `parseFloat` for that reason; it is gone since DEV-2786 removed its only caller, so nothing reads
  the written height back today - keep it that way. (`topOverlay.ts`'s
  `parseInt(holderParent.style.height, 10)` reads the *clone's* holder parent, a different element,
  and is not this.)
- **The sum's fixed terms must carry their fraction too.** `getHiderHeightCompensation`
  (`axisSizing/hiderCompensation.ts`) adds the amount by which the browser *inflated* the cells'
  bottom border past the whole pixel the row heights were summed with — a browser cannot paint a
  border thinner than one device pixel, so a declared `1px` resolves to 1.11111px at 90% and
  1.49254px at 67% — and `Viewport#getColumnHeaderHeightFraction()` supplies what
  `getColumnHeaderHeight()`'s integer `offsetHeight` rounded away. Both are 0 at 100%.
- **Add the inflation to the historical `1`; never return the border itself.** The menu grids and
  the Filters by-value list drop all four borders on `td:first-child`
  (`.handsontable.htDropdownMenu table tbody tr td:first-child` and its two siblings), and
  `StylesHandler`'s probe cell IS a `td:first-child` inside them, so the border reads `0px` there —
  at 100% zoom, on every platform. Returning it would have resized those grids by a whole pixel at
  the default zoom. The same trap runs the other way at 50% (`2px`) and above 100% (`0.8px`), where
  the row sum already accounts for the whole pixel. The `> Math.round(…)` gate is deliberately the
  one `StylesHandler#calculateRowHeight` uses, because the two have to agree about which borders the
  rows already carry.
- **`getBoundingClientRect()` and `offsetHeight` are NOT in the same coordinate space.** A rect is
  scaled by an ancestor's CSS `zoom`; `offsetHeight`, `clientHeight` and the computed style are not.
  Subtracting one from the other to get a fraction looks right under
  `--force-device-scale-factor` (where they agree) and yields a large **negative** number under CSS
  `zoom`, shrinking the hider instead of growing it. Take the fractional height from
  `getComputedStyle(el).height`, which matches `offsetHeight`'s space at any zoom. The same trap
  ruins measurements in tests — never compare a rect against a `clientHeight`.
- **`gatherLayoutInput` re-derives the same total independently**, so both sites fold in the same two
  terms and the same device-pixel rounding. A prediction built on whole pixels while the DOM carries
  fractional ones disagrees exactly at the knife edge, which is a scrollbar the solver said would not
  be there.

`addContentHeightSlack()` adds a fixed 0.05px to a *fractional* total, because summing the rows
reproduces the browser's own sub-pixel snapping only to about 0.024px and that is enough to summon a
full-size bar on a small grid at 67%. Two things about it are load-bearing and were both learned the
hard way.

**Do not round up to the device-pixel grid instead.** It reads as the principled choice — one device
pixel is the smallest distance a screen can show, so the added height is invisible — but this total
is also what the browser weighs against a fixed `height` setting. A 264px box holding 264.22px of
rows at 80% zoom shows no scrollbar, because the browser rounds that deficit away; inflating the
content by most of a device pixel pushes it over and produces a full 15px bar. That trades one
unwanted scrollbar for another. Deciding the rounding from the holder's own height does not rescue
it either: with `height: 'auto'` the holder resolves FROM the hider being written, so the test would
read the previous draw's height.

**A whole-pixel total is returned untouched**, which is every total at 100% zoom — there is no
sub-pixel residue to cover when nothing was measured in fractions.

**Only the hider write gets the slack; `gatherLayoutInput` deliberately does not.** The two ask
different questions. The slack stops the hider ELEMENT falling a hair short of the table inside it,
a comparison the browser makes and rounds to device pixels. The solver asks whether the content
overflows the workspace, and both of its tests are an exact `>` — element mode against
`workspaceHeight`, window mode against `documentClientHeight` after subtracting the hider's INTEGER
`offsetHeight`. A deliberate 0.05px overshoot fed into an exact comparison models nothing the browser
can see and can only flip the verdict the wrong way: the solver reserves a vertical bar, `stretchH`
shrinks the columns to make room, and no bar is ever painted. The two shared sub-pixel terms (the
border inflation and the header fraction) still go into both, because those describe real height.

**`stylesHandler` is a user-supplied setting that defaults to `null`, and a standalone Walkontable
host may implement only part of it** — the engine's own Puppeteer harness (`test/helpers/common.js`)
does. `getStyleForTD` is therefore declared optional on the `StylesHandler` interface in `types.ts`,
and calling it unguarded threw inside the draw and took out 695 of 816 specs. Guard every method you
add a dependency on, and teach the harness stub the same method.

## Past the tallest element the browser allows, a scroll offset is not a row offset

A browser caps the height of one element: 33,554,428px in Chromium at a device pixel ratio of 1, half of that at 2 (page
zoom and CSS `zoom` count too). The hider used to be written as tall as the rows whatever their number, so every row past
the cap was out of reach. `SpreaderSize#writeHiderHeight` caps it now, and `RowScrollScale`
(`overlay/scroll/rowScrollScale.ts`, one per engine, on `EngineContext`) maps the scroll range of the capped hider onto the
rows. While the rows fit, every mapping returns its input and the two offsets below are one number, so **a mix-up shows
only past the cap**. `tests/e2e/walkontable/rows-past-max-element-height.spec.ts` is what sees it.

**Firefox has two caps, at any pixel ratio, and the lower one counts.** Past 17,895,697px an element gets no height at all,
where Chromium and WebKit cut it. Past 8,947,848px `position: sticky` stops following the scroll: the headers of a
page-scrolled grid went away, and a dragged scrollbar left no rows in view (`StickyScrollStrategy`). The probe measures
how far a sticky child gets, so the hider stays under both.

| You need | Read |
|---|---|
| Which rows are in view, anything compared with a sum of row heights | `topOverlay.getScrollPosition()` / `setScrollPosition()` |
| A place among drawn boxes: inside the hider, next to `getSpreaderOffset()`, `offsetTop`, `getTotalHeight()` | `topOverlay.getNativeScrollPosition()` |
| Where a sum of row heights stands inside the hider | `topOverlay.getPositionInHider(sum)`; from a plugin, `TableView#getDrawnRowPosition(sum)` |

- **Never write `holder.scrollTop` or `rootWindow.scrollTo` with a sum of row heights.** `setScrollPosition()` also pins
  the pair it wrote, which is what puts a row on its exact pixel although one pixel of scroll stands for several of rows.
- **Never copy `hider.style.height` to another element.** Chromium writes a large length out with six significant digits
  (`1.653e+07px`), so the copy is another height. The inline clones were up to 50px short of the master that way, and they
  held its scroll back from the end. `Overlay#syncHiderHeight()` writes the number.
- **The spreader moves on every scroll while the range is scaled**, the fast draws included
  (`Overlays#followScaledScroll()`). At one to one, a spreader that stays in place scrolls with the hider and needs no write.
- **A change of the content height keeps the rows in view, not the scroll offset** (`changeRowRange()` in
  `overlay/scroll/rowScroller.ts`). It writes the scroll offset only when an end would get out of reach or one side of the
  mapping would get more than twice as steep, because a write in the middle of a wheel gesture can stop it. Three orders
  in there matter. The scroll offset is read before the hider is resized. A viewport that grew at the end is read on its
  new range, since the browser has pulled the offset back by then. A refused pin is dropped before the rows are scrolled,
  or it answers that they are there already, and every row added is squeezed into the few pixels left below.
- **The end of the range comes from the scroller's `clientHeight`**, not `getWorkspaceHeight()`, which counts the
  horizontal scrollbar.
- **The hider clips its block axis while scaled** (`overflow-y: clip`). The rows drawn past the viewport can reach below the
  capped hider, and would lengthen the scroll range.
- Past about 16.8 million drawn pixels (half as many CSS pixels at a device pixel ratio of 2) the browser keeps only every
  other whole scroll offset, so a read-back can differ from the write by 1px. `SCROLL_OFFSET_STEP` accounts for it.
- The probe (`domMeasure/maxElementHeight.ts`) forces a layout, so it runs only for content above 1,000,000px, once for
  each pixel ratio and zoom.
- **A change here is not checked until it ran in Firefox and in WebKit on Linux** (the engines job). A too tall
  probe measures 0 in Firefox, so its cap is searched for, and WebKit on Linux has no `currentCSSZoom`.
- The inline axis is not scaled. It would take several hundred thousand columns.

## `getDimensionsFromHeader` header levels (DEV-1176)

`Border#getDimensionsFromHeader` looks up a header `th` so a full-row or full-column selection can
measure from the header instead of the first data cell. Custom header padding lives on that `th`
(or its inner `.relative`); `offset` / `outerHeight` already include it, but only if the lookup
succeeds.

The header level is **not** `columnHeaders.length - headerIndex`:

- Use the **axis** count: `getRowHeadersCount()` for `'rows'`, `getColumnHeadersCount()` for
  `'columns'`.
- Translate the coordinate with `resolveHeaderLevel` in `selection/border/utils.ts`. Header coords
  are negative (`-1` = closest to the cells). Levels are the opposite (`0` = farthest).
  `count - headerIndex` with `-1` is `count + 1` (out of range); with a clamped body `0` it is
  `count` (also out of range). The method then returns `false` and the selection ignores the
  header box.
- Pass the **unclamped** corner (`originalFromRow` / `originalFromColumn`). After `appear` clamps
  a `selectRows` range, `fromColumn` is `0` even though the selection started at `-1`.
- A resolved level can still land on a nested-header **placeholder**. NestedHeaders stamps
  `hiddenHeader` on colspan continuations and rowspan-covered cells, but Walkontable must not
  key off that plugin class: `thead th.hiddenHeader:not(:first-of-type)` keeps the first-of-type
  continuation as a real box, and only rowspan placeholders also set inline `display: none`.
  `lookupSelectionHeader` takes the axis size function (`outerWidth` / `outerHeight`) and skips
  a TH only when that size is `0`. A laid-out first-of-type `hiddenHeader` is measured. When the
  selected level is collapsed, fall back to the closest header, which maps 1:1 onto the index.
  Do not revert to `columnHeaders.length - headerIndex` to "fix" this; that formula is out of
  range and drops the padding lookup.
- Column measurements are **not** always `header.left - table.left`. `appear()` writes the inline
  start to `style.right` in `rtlMode`. `measureHeaderSelectionBox` is the shared formula: LTR
  columns stay left-edge math; RTL columns use
  `table.left + table.width - (header.left + header.width) - 1` (the same identity as the
  body-cell path, which is written in `innerWidth` / `gridRightPos` form). Feeding left-edge math
  into `style.right` puts the full-column / select-all highlight on the wrong side of the cell.
  Rows are top/height on both directions.

## An empty column-header section measures as 0

`beginDrawLayout` reads the column-header section before its rows exist, and an empty
section measures as 0. On the snapshot path that 0 stays until the next render, so the
empty section has to use the known header heights. Do not hide it with another calculator rebuild.

AutoRowSize's ghost measurement omits the bottom gridline (`.htGhostTable table thead th`
zeroes `border-bottom-width`). `knownColumnHeaderBandHeight` adds that pixel only when
`columnHeaderHeightOmitsBottomBorder` is set and the first level is taller than the default
row. The paint value stays the ghost number: putting the pixel into `style.height` makes
every nested level after the first 1px taller. An explicit `columnHeaderHeight` and the
first-draw content probe already include the gridline, so they do not get another pixel.

`adjustColumnHeaderHeights` writes a raised level's height on its first header cell, and those cells are
reused across draws, so it clears that inline height once the level is back at the default. Otherwise a
header row that once held multi-line labels stayed tall: the render-size probe measured the written height
back into the funnel on every draw. `TableView` drops a stored header height above one line at the start
of each full render for the same reason (`#dropRaisedColumnHeaderHeights`), so the pre-measure takes the new
content. "One line" is the default row height PLUS the header's bottom gridline (`#hasRaisedColumnHeader`,
shared with the post-draw overlay re-sync): the probe measures a border-box height, so against the default
height alone every one-line header read as raised and each full render re-measured and re-synced for
nothing. Pinned by `test/unit/axisSizing/columnHeaderHeights.unit.ts`,
`src/__tests__/columnHeaderHeightReset.unit.js` and `tests/e2e/sheets-bar-header-height.spec.ts`.

## Border ownership: the header owns its gridline, on both axes

Both axes are settled, and they are now symmetric. On the column axis a row header `th` carries its
own `border-inline-end` at **every** scroll position, and no `td` standing behind a row header
carries a `border-inline-start`. So one declared `colWidths` produces one content width in every
column, and `col.rowHeader` is written verbatim from the `rowHeaderWidth` setting whatever the scroll
offset (`render/colGroup.ts`). The row axis is the same shape, one section down.

It used to work the other way round, and that was issue #6673. `td:first-of-type` was given an
inline-start border on top of the inline-end border every cell has, and `box-sizing: border-box` took
both out of the same `col` width — so column 0's content box was 1px narrower than everybody else's.
The row header then dropped its own inline-end border at offset 0 to keep the seam from doubling, and
a `correctHeaderWidth` flag widened the row header by 1px the moment the grid scrolled, with matching
compensations in `inlineStartOverlay#scrollTo`, the hider width (`spreaderSize`) and the two column
calculators (`viewportWidth + 1`). The table therefore changed width by being scrolled. All of that is
gone; do not reintroduce a scroll-dependent header width or a per-axis `+ 1` in a column calculator —
`getViewportWidth()` is exact at every offset now.

Consequences worth knowing:

- **`innerBorderInlineStart`, `innerBorderLeft` and `emptyColumns` still get stamped on `.ht_master`**
  (`overlay/regions/inlineStartOverlay.ts`) and are kept for backward compatibility, but no stylesheet
  reads them any more. `innerBorderInlineStart` also only toggles when the grid has row headers and NO
  frozen columns, so it is not a usable "has scrolled" signal in a test — poll the holder's
  `scrollLeft` instead.
- **`InlineStartOverlay#resetFixedPosition` reports `false` unconditionally**, and `ctx.positionChanged`
  no longer exists at all — the top and bottom overlays were the last contributors and the row axis
  took the same treatment, so the flag, the reconciliation branch and `prepareHeaderBorders` are gone.
  The class shifts no layout, so the flag's one job (reconciling a 1px shift) had nothing to do, yet
  every scroll crossing horizontal offset 0 ran `refreshAll()`: a nested `wot.draw(true)` over the
  master and every clone. Grids on the single-pass path did not pay it, because `prepareHeaderBorders`
  applies the class before the cells render and the post-render toggle then finds it already in place.
  `usesLayoutSnapshotForCalculators()` requires `!isHorizontallyScrollableByWindow()`, which is true only while
  the window owns the horizontal axis **and** `isScrolledByWindow()`. So a grid whose holder scrolls the columns,
  the reverse split (`preventOverflow: 'vertical'` or an ancestor clipping the vertical axis alone) included,
  takes the single-pass path like any element-scrolled grid; `preventOverflow` matters only through that answer.
  The cost therefore landed on the grids that drop off that path, and there are TWO ways to do that, both of which paid:
  breaking the uniform-size requirement (`colWidths` as an array, or an active `manualColumnResize`),
  and breaking the element-mode requirement (a window-scrolled grid, i.e. no `width`/`height`). The
  window shape is the harsher one, since `prepareHeaderBorders` bails on it outright and so could
  never have pre-applied the class whatever the other settings said. Both have a leg in
  `tests/e2e/walkontable/inline-start-border-refresh.spec.ts`.
- **Counting `refreshAll` cannot measure a reconciliation draw on its own.** `ScrollSync` calls
  `refreshAll` once per scroll event as the normal response to a scroll (`overlay/scroll/scrollSync.ts`),
  so a per-crossing count is at least 1 whether or not anything reconciled, and that baseline hides the
  difference. The reconciliation was the **re-entrant** call: the scroll-driven one runs `wot.draw(true)`,
  and a draw that saw `positionChanged` called `refreshAll` again from inside it. Nothing sets that flag
  any more, so the re-entrant count is 0 on both axes — which is the assertion, not a reason to stop
  counting: a reintroduced report shows up here and nowhere else. Count by nesting depth
  **on `refreshAll` itself**, which is reachable: `ScrollSync` holds it as a late-bound closure
  (`refreshAll: () => overlays.refreshAll()`), so replacing the method is observed through that call too.
  Do **not** try to get the depth by patching `draw` on the instance `hot.view._wt` hands you:
  `wtOverlays.wot !== hot.view._wt`, so a patched `_wt.draw` counts **zero** calls even for a
  `refreshAll()` invoked directly, which definitely runs `this.wot.draw(true)`.
  `tests/e2e/walkontable/inline-start-border-refresh.spec.ts` measures it this way.
- **The row axis is the same shape, and the gate is PER TABLE.** A column header `th` carries its own
  `border-bottom` at every scroll position, and no body row abutting a head row draws a `border-top`.
  The CSS says `thead:not(:empty) + tbody > tr:first-child`, and that per-table form is load-bearing:
  every overlay clone has its own `thead`, empty unless that clone renders the head row, so the rule
  matches the master and the inline-start clone (no frozen top rows), and the top clone and top corner
  (frozen top rows). The bottom clones' `thead` is always empty, so their first row keeps its
  `border-top` — there the pixel is the bottom-freeze seam, not a header seam, and a grid-wide gate on
  the root's `htColumnHeaders` class would have taken it away. A grid with no column headers keeps the
  border everywhere for the same reason: it is the grid's own top frame, deliberately left as-is, the
  mirror of column 0 staying 1px narrower on a grid with no row headers.
- **The `+ 1` that goes with it is asked as a question, not answered per call site.** It used to be
  reimplemented independently in `StylesHandler#getDefaultRowHeight`, `AutoRowSize` and
  `ManualRowMove`'s drop guideline; they all now route through
  `StylesHandler#firstRenderedRowDrawsTopBorder()`. In the engine the same question is
  `getHiderHeightCompensation(wtSettings)` in `axisSizing/hiderCompensation.ts`, which reads the
  `externalRowCalculator` and `columnHeaders` settings itself. It is read by
  `SpreaderSize#adjustElementsSize` (which writes the hider height) and by `gatherLayoutInput`
  (which predicts the scrollbars from the same total before the DOM is written). Those two must agree
  to the pixel or a grid predicts a scrollbar it does not get — that is how a StretchColumns spec
  failed on a layout snapshot describing a scrollbar the DOM never grew. Do not add a fifth copy.
- **`getColumnHeaderHeight()` no longer changes with the scroll offset**, and neither does the hider
  height or `getViewportHeight()`. `calculatorFactory` still resets the cached value to `NaN` on every
  draw, so it is re-measured each time — it just measures the same number now. Anything that was
  compensating for the flip is gone: `columnHeaderBorderCompensation`, `expandHiderVerticallyBy`,
  `isScrolledBeyondHiderHeight` and the `scrollTo` bottom-edge term. Do not reintroduce a
  scroll-dependent header height.
- **Anything positioning an element over a cell must read the cell's border, not its index.** Which
  cells own an inline-start border is no longer "column 0": with row headers none of them do, and
  `htFirstDatasetColumnNotRendered` takes it off the first rendered column too. `BaseEditor#getEditedCellRect`
  keys both the editor's width and its inline-start offset off the same value (the computed border, or a
  row-header previous sibling, see the next bullet) for exactly that reason — key them off different
  things and the editor is a pixel wider than where it starts, overhanging the next column.
- **Reading the border is not enough for anything the overlays paint over.** The shared pixel in front
  of column 0 belongs to the inline-start overlay, which is z-index 120 against the selection border
  layer's 10, so an affordance centred on that gridline is *geometrically* right and *invisible*.
  `Border#appear` therefore shifts the edge onto the cell's own boundary when the cell owns an
  inline-start border, has a row-header `th` as its previous sibling, **or** stands where an inline-start
  overlay ends (`Border#isStartGridlineCoveredByOverlay`). The row-header test is what keeps a selection
  on column 0 visible; without it the edge lands at `rowHeaderWidth - 1` and disappears behind the row
  header. It is not enough on its own: with the default overscan the cell after the row header is a
  hidden column, so the first fully visible column of a scrolled grid has a data cell as its previous
  sibling, and so has the first column past `fixedColumnsStart`. Both showed 1px of their 2px edge.
  The rectangle test (`isStartGapCovered` in `helpers/dom/element.ts`, the rule
  `BaseEditor#isStartPixelCovered` shares) asks the overlay that is painted over the layer the border
  lives in: the inline-start clone for the master table, the top start corner for the `top` clone, the
  bottom start corner for the `bottom` clone. The top edge has the same blind spot and the same answer
  (`isTopGapCovered`, `Border#isTopGridlineCoveredByOverlay`): `standsBelowColumnHeader` keys on the
  first row of the body, so the first visible row of a scrolled grid and the first row after
  `fixedRowsTop` kept 1px of their 2px edge. The covering overlay is the top clone for the master
  table and the top corner on the clone's own side for the inline-start and inline-end clones. Neither test applies to an
  edge that lands on a freeze line (`Border#isEdgeOnStartFreezeLine`): the first track after the frozen ones
  (`isFrozenBoundaryEdge`), or a later one that scrolling lined up with the frozen area (the first track the
  master shows whole, with none partly hidden before it, read from `Overlays#selectionVisibleRange`). The
  master and the frozen overlay draw its two halves around the line, so the line pixel is the selection's color
  as at any gridline, and `frozenBoundaryEdge.spec.js` pins that a shift would break it. Moving such an edge off
  the line instead shows a gray line beside it. The master's copy is hidden only in the index case; for a lined-up
  track the frozen overlay's holder clips its copy at the line, so the master keeps the inside half. The bottom
  line has its own lined-up case (`Border#isEdgeOnBottomFreezeLine`, DEV-3984): the bottom clone is 1px taller
  than the height the row calculators count (its first row draws its own top border), so the bottom border of
  a row that ends at the calculators' boundary lies under the clone's first pixel row, and that pixel is the
  freeze line. `TopOverlay#scrollTo` adds its bottom-edge `+ 1` above frozen bottom rows only
  when the summed row heights leave out the top border the first body row draws
  (`getHiderHeightCompensation() > 0`). They do not leave it out in two cases: a column header owns that
  gridline (DEV-2786), or AutoRowSize measures the rows (`externalRowCalculator`) and counts the border in the
  first rendered row's height. There the nudge put a row that an arrow key or a bottom snap lined up 1px above
  the clone, so its border and the clone's showed as a double line (the maximum scroll, which the browser
  clamps, never had it). Without frozen bottom rows the nudge is unchanged. Gating the nudge on the column
  header alone brings the double line back for AutoRowSize without column headers. For a lined-up row the
  bottom clone and its corners draw the selection's line pixel, the fill handle and the mobile bottom handle
  are pulled inside the cell as on the last scrollable row, and a custom border, which no frozen overlay draws,
  ends above the clone (see "A custom border has no copy in the frozen overlays"). The clone is always 1px taller than counted, whether or not the first bottom row has a height
  of its own. A row without one gets the pixel from the default height (counted without the top border, drawn
  with it). A row with one (`rowHeights`, `minRowHeights`, ManualRowResize, a recorded content height) would
  hold the border inside that height, so a lined-up row ended at the clone's top edge with both borders
  showing, as in 18.1.2. `firstRowTopBorderOutsideHeight()` (`axisSizing/boxModel.ts`) names the tables
  where the first row is therefore written one pixel above its height (`applyRowHeight`'s
  `topBorderOutsideHeight`: the `bottom` clone and its two corners, border-box cells, no head row), and
  `markOversizedRows` takes that pixel off what it measures for that row. Without that, the measured `+1`
  would be recorded as the row's height, the counted height would grow with it, and the double line would
  return. The pixel is never counted, so the scroll range and the hider do not change. The corners get it
  too, or their first row would sit 1px off the clone's. Content-box cells are left alone (their row height
  already leaves the border out). `Overlays#bottomCloneCoversLinedUpRow()` answers
  it from the clone's drawn height against the counted one, once per draw: on the first ask, which the bottom
  overlay makes right after it rendered (it is the first overlay `refresh()` renders), and then from the
  draw's snapshot. Reading it with the snapshot, before `refresh()`, used the clone of the previous draw, so
  a `fixedRowsBottom` or `minRowHeights` change was one draw late. `Border#isRowLinedUpWithBottomFreezeLine`
  is false without it: the row's selection and custom border are
  drawn on the row's own gridline, as for any row. An AutoRowSize plugin turned on through `updateSettings()`
  used to put every grid in that state: the host read `externalRowCalculator` only when it built the engine, so
  the engine kept measuring and recorded the clone's first row with its border (`syncExternalRowCalculator()`
  in `tableView.ts`, see `src/plugins/autoRowSize/AGENTS.md`). Two limits. (1) Without a column header, the row below is
  one pixel inside the calculators' viewport, so the snapshot does not report the row as lined up. With
  AutoRowSize off that pixel is the nudge; with it on the nudge is dropped, but the measured row heights carry
  the first-row pixel instead (`heightsCarryFirstRowPixel()`), and a bottom snap leaves the same shape. The line is one border high there, but the selection is drawn as for any
  row and the fill handle is partly under the bottom rows, as it was before the bottom freeze line rule. (2) The nudge cannot tell a first
  row with a height of its own from one without: `getHiderHeightCompensation()` reads settings only, and the
  hider and the layout prediction read the same helper, so it cannot be changed for the scroll target alone.
  With no column header and a first row that has a height of its own, the nudge still moves a lined-up row
  1px above where the clone's border is: measured 0px between the row's bottom edge and the clone's top edge,
  so the two borders sit side by side, where a grid with column headers has the clone covering the row's
  border. Pinned by `tests/e2e/fixed-rows-bottom-line.spec.ts` and
  `test/unit/selection/border/frozenBottomLine.unit.ts`. A cell of the inline-start clone and of the corners is in
  the overlay's own layer and draws its edge itself. The decision is made on each draw, so a scroll that
  brings a column next to the overlay moves its edge too. Pinned by
  `tests/e2e/selection-start-edge-row-header.spec.ts`, which measures how much of the edge lies inside
  the overlay's table. Hit-testing cannot do it: the clone's `.wtHolder` is wider than its table and
  answers `elementFromPoint` over the cell.

  The `customBorders` specs cannot catch the covered edge either. They count visible
  elements, and the element is there, just covered. The editor is the second such affordance, with a
  split rule by the layer its holder is in. The holder of a cell the MASTER table draws is at z-index 100,
  under the inline-start overlay (120); that of a frozen top row is at 160, under the top start corner
  (180); that of a frozen bottom row is at 130, under the bottom start corner (150). An editor that
  reaches 1px into the pixel in front of its cell shows 1px of its 2px start border when that pixel is
  the last of the covering overlay. `BaseEditor#getEditedCellRect` therefore drops its 1px shift (start
  on the cell's edge, exactly as wide as the cell) when the covering overlay's table ends where the cell
  starts: column 0 behind the row headers, the first visible column of a scrolled grid, the first column
  past `fixedColumnsStart`, in all three layers. A cell of a frozen COLUMN clone has its holder in the
  clone's own layer (120, painted after the row header by DOM order), so the overlap was never hidden
  there; it takes the row-header test only, to stay the same width as the master column A (and
  `Border#appear`). Both the editor and `Border#appear` read the borders with `parseFloat`: above 100%
  zoom a 1px border computes as 0.8px, and `parseInt` reads it as none.

  The row axis has the same branch and a wider z-gap: `.ht_clone_top` is 160 (the corner 180) against
  the same border layer's 10. `standsBelowColumnHeader(cellElement)` in `selection/border/utils.ts` is
  the twin of `standsBehindRowHeader` — the cell is the first `<tr>` of a `tbody` whose previous
  sibling is a NON-empty `thead` — and `Border#appear` moves the top edge onto the cell's own boundary
  for it. Same blind spot: the edge is present, just painted over.
- **Under AutoRowSize the first-row pixel moves with the band, and two readers must not depend on which band
  the grid was in (DEV-4050).** AutoRowSize puts the grid's top-border pixel in the height of the row that is
  first rendered NOW, and the engine's row-height cache bakes it at the row that was first rendered when the
  cache was built (`#rowFirstRenderedAtBuild`). With no column header that is the case
  `heightsCarryFirstRowPixel()` (`axisSizing/hiderCompensation.ts`) answers; ask it there, never a fifth copy
  of the question.
  - **A bottom-snap target sums for the layout AFTER the scroll.** `TopOverlay#scrollTo` sums `[0, row + 1)`,
    and `Viewport#sumRowHeights` holds the pixel only when the current first rendered row is in that range, but
    the band that will exist after the scroll starts above the row. `Viewport#getFirstRowPixelMissingFrom()`
    adds the pixel when the current band left it out. Without it a snap from a band below the target ended
    1px low, and the result followed the scroll history (the ticket's 1, 1, 2, 2, 1). With no frozen bottom
    rows the target keeps its extra pixel after it, so that shape now ends one pixel above the viewport edge
    from every band, as it already did from the ones that held the pixel.
  - **A band start is not read raw from the cache.** Every published rendered-band `startPosition` (the
    calculator build through `rowBandStartOffsetFn`, and the two band-extension sites in
    `viewport/calculatorFactory.ts`) goes through `Viewport#getRowBandStartOffset()`, which takes the baked
    pixel out for a band that starts below the baked row. A cache rebuilt at one band and then read for another
    drew the band a pixel low (`startPosition` 871 against 870 live). The fully and partially visible
    calculators still read the cache directly, on purpose: that keeps their borderline answers unchanged.
  - A top-edge snap under AutoRowSize shows the same 0 or 1px alternation of `scrollTop` and renders
    identically, so it was left alone.
  - Pinned by the `bottom snap with AutoRowSize` blocks of `tests/e2e/fixed-rows-bottom-line.spec.ts` (the
    cache-rebuild case fails without the band-start rule, the sequence cases without the target rule),
    `test/unit/viewport/firstRowPixel.unit.ts`, `test/unit/calculator/viewportRows.unit.ts`,
    `test/unit/viewport/calculatorFactory.unit.js` and `test/unit/overlay/topOverlayScrollTarget.unit.ts`.
- **The active-header accent on the first rendered row moves to the CORNER.** `-row-seam-bottom` /
  `-row-seam-top` colour the row *above* an active one, and row 0 has none — the accent used to come
  from the row's own `border-top`, which is now 0px wide. `SelectionManager` therefore tags the last
  head row's first `rowHeadersCount` `th`s in the top-inline-start corner with
  `${activeHeaderClassName}-row-seam-top`, reusing the rule that already matches a `thead`'s
  `tr:last-child`. It is gated on the corner clone and on the selection actually starting at the first
  rendered row, so it cannot widen into every row-header selection. A colour assertion cannot police
  that gate: `--ht-header-active-border-color` resolves to the plain border colour in `classic`, so the
  negative control has to assert the CLASS.
- **Ownership covers the seam's COLOR, not only which element draws it.** In the overlay that renders
  nothing but the row-header column, the row header `th` is also `:last-child`, and the header rule
  keyed on that paints the grid's OUTER frame color. So the same gridline came out
  `--ht-border-color` with plain `rowHeaders` and `--ht-cell-horizontal-border-color` with
  `fixedColumnsStart` — invisible in `horizon`, where the cell-border token is transparent, and
  visible in the other shape. `_base.scss` pins the seam owner to the cell-border color under
  `.htRowHeaders`, with three carve-outs: `.emptyColumns`, where the row header really is the grid's
  inline-end edge; `ht__active_highlight-prev`, which is how an active column-0 header gets its
  inline-start accent (that pixel moved to the corner); and `ht__active_highlight`, because the seam
  is the active row header's own inline-end and the accent has to win there. The grid managed that
  last one only when scrolled before, since the border was 0px at horizontal offset 0.
  The corner's `-prev` class has two sources. With `fixedColumnsStart` the corner clone renders
  column 0's header itself, so the neighbor pass (`#markActiveHeaderNeighbor`, `previousElementSibling`
  in one table) stamps it. Without frozen columns that pass only reaches the top clone's hidden corner
  `th`, which the visible `ht_clone_top_inline_start_corner` paints over, so
  `#markCornerColumnSeamHeader` stamps the visible corner's last cell when column 0 is active and
  is the first column the viewport shows (`getFirstPartiallyVisibleColumn()`, not the render band,
  which overscans) and the host highlights that header level (`onBeforeHighlightingColumnHeader`, so
  nested headers tag only the active levels). Assert the CLASS on the visible corner, not its color: `classic` maps the accent and the cell border to
  the same value.
- **A grid can carry more than one row header column**, and then the seam to column 0 is the LAST
  one's `border-inline-end`. `afterGetRowHeaderRenderers` is a documented hook that appends
  renderers, and `autoRowHeaderSize` measures each of them, so this is a supported shape rather than
  a curiosity. The body selector therefore matches every `th` in a body row - all of them are row
  headers - rather than `th:first-child`; the inner ones need no override because they are never
  `:last-child`. The HEAD row cannot be keyed the same way, because CSS cannot count how many corner
  cells precede the first column header - a corner is a `th` like the column headers beside it. It
  keys on **`htLastRowHeaderColumn`** instead, a marker the engine stamps in `render/columnHeaders.ts`
  on the last CORNER cell of each head row. **Head rows only** - a body row needs no marker, since
  every `th` there is a row header and the rule matches them all, so stamping one in
  `render/rowHeaders.ts` would put a class no stylesheet reads on every row header of every rendered
  row (and it broke a dozen exact-markup specs when it was tried). That renderer runs once per
  `Table`, so the marker lands in every clone with no extra wiring, exactly as `htLastVisibleHeader`
  does. It is stamped AFTER the header renderer runs - `TH.className` is reset first and a renderer
  may assign to it. No clearing pass is needed, and the invariant behind that is `orderView.start()`:
  it sizes the root to exactly the nodes the view owns and the loop then visits every one of them,
  resetting `className` before deciding, so nothing can keep a marker from a previous draw. Gating
  that reset the way `render/cells.ts` gates its own behind `shouldPaintCell()` would break it, and
  would have to bring a clearing pass along. (`htLastVisibleHeader` needs its backward walk for a
  different reason: `hiddenHeader` moves between draws.)
  Before the marker this half keyed on `:first-child`, which picks the same cell with one row header
  and the WRONG one with more: the first corner, whose inline-end is an inner seam, while the real
  seam fell through to the `th:last-child` frame rule. Only `horizon` could see it, since `main` and
  `classic` map the cell-border token to the frame token.
- Without row headers, column 0 is the first cell of its row and still draws the grid's own
  inline-start frame inside its declared width. It stays 1px narrower than the rest — deliberately out
  of scope for #6673, and pinned as a control case in
  `tests/e2e/row-header-border-ownership.spec.ts`.

## Exact row heights

A provided row height has two possible meanings, chosen per row by the `rowHeightMode` setting (`'min'` by default; the `RowSizeSource#getMode` port, resolved once in `RowUtils#isExact`): a **floor** the content may grow past (the historical behavior, every path above), or an **exact** height the row renders at, with taller content clipped. A row is exact only when the mode says so AND it has a positive provided height — `0` and `undefined` are "no height", so a hidden row's `0` never becomes a 0px exact row, and `rowHeights: 0` falls through to the default like `colWidths: 0`. **`isExact` reads the mode before the size, and the order is load-bearing**: the size read is the host's whole row-height funnel (every `modifyRowHeight` hook in Handsontable), while the mode is a literal `'min'` until a host supplies a function, so a default grid must never reach the size read from there. **Every loop over rows asks `RowUtils#mayHaveExactRows()` once and skips the per-row probe when it is `false`** — the render loop, the measurement walk and the re-apply pass all do. Without it a grid that never sets the mode paid one settings read per rendered row per table per draw (measured: 61 per draw on a 30-row band, against 3 with it). The render loop also resolves exactness once per row and hands it to `getHeightByOverlayName`, so the funnel runs no extra time in either mode; measured on the fixture, a draw costs 3 `modifyRowHeight` calls per rendered row in `min` mode (the same as before the mode existed) and 5 in `exact` mode. Measured against the pre-change bundle on a 100k-row grid with a 570-cell viewport, a default grid's draw time is unchanged (2.2ms full draw, 10ms scroll step on both), and the exact mode matches it.

Four things hold a row up, and exactness has to defeat each of them:

1. **The DOM read-back.** `markOversizedRows` skips exact rows (before the geometry read, so they cost nothing), `RowUtils` returns the provided height without the `Math.max` against `oversizedRows`, and a record an exact row may still hold from before it became exact stays wiped so the shrink detection reports the change. The frozen sync inherits the skip because it calls `markOversizedRows`. A **uniform exact band skips the walk outright**: the uniform early-out compares the TBODY against `rowCount * defaultRowHeight`, which an exact band never matches, so without the shortcut the most common exact configuration (`rowHeights: <number>`) would walk every rendered row on every draw. The shortcut needs the sizes AND the mode to be uniform (`RowSizeSource#isModeUniform`: the setting is a literal — neither a function nor an array, both of which `getSetting` resolves per row) — `isUniform()` describes the size source alone, and one row's mode cannot stand for the band's otherwise, so a host that wants the shortcut passes a literal mode when it applies to every row. On an exact row, `getHeightByOverlayName` falls back to the row's own height when an overlay listener answers nothing, so no overlay can drop to the floor shape while the row-height cache carries the exact value.
2. **The cells the height is not written to.** The floor shape writes the height to `TR.firstChild` only. That is enough for a floor, and it is why the stylesheet's default `height` on every `td`/`th` holds an exact row up even when the cells are empty. The exact shape (`render/exactRowHeight.ts`, used by both the render loop and `applyRowHeightsToRenderedRows`) marks the **row** with `htExactRow`, and the stylesheet releases the cells' minimum height through that class (`tr.htExactRow > td { height: auto }`), so the height still goes on one cell only — the first that spans a single row and is rendered; a cell spanning several rows (a merged cell) never carries it, the span sizes it, and a cell MergeCells covers is `display: none` with its `rowspan` removed, so a height on it would hold nothing up. When no cell can carry it at all (every cell covered or spanning) the height goes on the `tr` instead, or the row would collapse to its borders now that the stylesheet released the cells' minimum. **The marker must stay on the row, not the cells.** The cell renderers reset every cell's class and inline style on each draw, and a per-cell marker was measured at +2.2 ms of style recalculation per draw on 462 cells (the browser recomputed the whole band); the row renderer leaves the row's class alone, so re-asserting the row marker each draw costs nothing (adding a present class is a no-op) and heals a hook that rewrote `className`. The release clears every cell's inline height, because the carrier need not be the first cell and the out-of-render path has no renderer to reset it.
3. **CSS table layout.** A table cell's `height` is a minimum, full stop: `overflow: hidden` on the cell does not shrink it, and a `height: 100%` child resolves to the content height (measured, not guessed). The only thing that works is taking the content out of flow: each data cell's content is moved into `div.htCellClip`, which the stylesheet positions absolutely over the cell's padding box and clips; the cell drops its own padding through the row class (a border-box cell cannot be shorter than its padding plus border — 17px in `horizon`), while the wrapper's insets carry the same padding so the text does not move. Row headers keep their `.relative` wrapper (taken out of flow the same way; it must stay `TH.firstChild` or `appendRowHeader` rebuilds it every draw) and the header's own `span.rowHeader` clips — never `.relative` and never the `th`: the active-row accent bar is a `.relative::after` inset by -1px on three sides to meet the gridlines, and a clip on either box cuts it off (a body-row `th` has `padding: 0`, so its padding box is its content box). A custom row-header renderer that builds no `.rowHeader` is simply unclipped; it can never grow the row, because `.relative` is out of flow. Vertical alignment (`htMiddle`/`htBottom`) maps onto the wrapper through `align-content` on the block box, never `display: flex` — `.ht-multi-select-arrow` and the select-editor overlay's `.htAutocompleteArrow` still float, and a flex container ignores floats. In-cell `.htAutocompleteArrow` is absolutely positioned (DEV-348) and would survive flex, but the remaining floats would not.
4. **The renderers.** The cell renderer resets a painted cell's class and inline style, so the one inline height is re-applied on every draw (the reason the height pass must stay after `cells.render()`). The pass runs for every rendered row whatever the cell painter decided, which is what keeps it correct under `renderMode: 'onChange'`: a cell the diffing pass skips keeps its wrapper and its height, and re-applying them is idempotent. The painter reads its own stamps and never inspects cell DOM, so the wrapper is invisible to it. The wrapper is the expensive part: `fastInnerText`'s fast lane needs `firstChild` to be a text node, and `empty(TD)`/`innerHTML` wipe it. Every built-in renderer therefore writes through `getCellContentRoot(TD)` (`helpers/dom/element.ts`), which returns the wrapper when it is the cell's only child, and `fastInnerText`/`fastInnerHTML` do the same — so the wrapper survives a redraw and the row-height pass sees "already wrapped" and does nothing. A custom renderer that wipes the cell costs one re-wrap per draw, on exact rows only; that is the accepted cost, and it is the exception to the "no structural DOM mutation per draw" rule in `tableRenderer.ts`. A renderer that inserts a node **next to** the wrapper (the old `TD.insertBefore(ARROW, TD.firstChild)` shape) grows the row back — in-flow content outside the wrapper counts — which is why the arrow renderers went through the content root too.

**The host sets the mode (DEV-361).** Handsontable passes `rowHeightMode` from `TableView#resolveRowHeightMode()` (see `handsontable/AGENTS.md`, "`rowHeights` is exact"): `rowHeights` is exact, `minRowHeights` and any `AutoRowSize` row are the floor. **A row whose first cell spans several rows (or a merge covers it) is written at its OWN height in the exact shape**, not the height the overlay listener answered (`getExactCarrierHeight` in `render/exactRowHeight.ts`). MergeCells answers the whole block's height for the row a block starts on, for the spanning cell's benefit; the exact shape gives that cell no height, so the block's total landed on the carrier cell beside it and stretched the row by every row the block spans (a 6-row block of `rowHeights: 50` rendered 550px, not 300). It is the exact twin of the floor shape's "the pin is the row's own height" rule above. Pinned by the merged-block case in `tests/e2e/row-heights-exact.spec.ts` and the `first cell that spans several rows` block of `test/unit/renderer/exactRowHeight.unit.ts`.

Switching a row back to the floor shape unwraps it once (a `WeakSet` of exact rows, so floor rows are never inspected). Column headers are out of scope on purpose: `adjustColumnHeaderHeights` writes a minimum by design.

Pinned by `test/unit/axisSizing/rowHeightMode.unit.ts`, `test/unit/renderer/exactRowHeight.unit.ts`, and `tests/e2e/walkontable/exact-row-heights.spec.ts` (the fixture flips the mode on the engine directly; the `min`-mode case there is the precondition that a short provided height alone does not shrink a row).

## Per-axis trimming containers

Each scroll axis has its own **owner**: the nearest ancestor of `.ht_master` whose `overflow-x` (or
`overflow-y`) is `scroll`, `hidden`, `auto`, or `clip`, else the window. The two answers can differ.
A root with `overflow-x: clip` and nothing on the vertical axis — what core writes for a definite
`width` with no sized `height` — owns the horizontal axis while the window owns the vertical one:
the holder scrolls the columns inside the root's box, and the page scrolls the rows. Resolved by
`resolveAxisOwner()` (`overlay/axisOwner.ts`) over the per-axis form of `getTrimmingContainer()`.

The owners live on the overlays: the top and bottom overlays carry the vertical owner in
`trimmingContainer`, the inline-start overlay the horizontal one, and
`isVerticallyScrollableByWindow()` reads the top overlay's field. `isHorizontallyScrollableByWindow()`
reads the inline-start overlay's owner **and** `isScrolledByWindow()` (see the page-offset rule below): it is `false` in the reverse split, where the window owns the axis but the holder scrolls the columns.
Nine rules follow.

- **A decision about the other axis goes through the viewport predicate, never `this.trimmingContainer`.**
  The width of the top and bottom clones is a horizontal question and the height of the inline-start
  clone a vertical one (`rootSized`); a scrollbar is subtracted from a clone only when the holder owns
  the axis that scrollbar belongs to (`hasVerticalScroll() && !isVerticallyScrollableByWindow()`);
  the scrollbar clearance strips read the owner of the axis the strip lies on. Reading the overlay's
  own owner for any of those sized the frozen-column clone to the full hider height, or shrank the
  top clone by a page scrollbar the holder does not have. An overlay that spans BOTH edges needs two
  predicates, not one: `BottomOverlay`'s inline-end strip clears the vertical scrollbar and asks its
  own (vertical) owner, while its bottom strip clears the horizontal one and asks the inline-start
  overlay's. One predicate for both published 0 in split mode, and the frozen bottom rows painted over
  the holder's horizontal scrollbar at the grid's end. A bottom strip also needs the clone to actually
  REST on the holder's bottom edge — `hasVerticalScroll()` is not that question on a window-owned
  vertical axis, where it stays true while the clone floats mid-page and `repositionOverlay` (which
  lifts the clone clear in element mode) never runs; `BottomOverlay#restsOnHolderBottomEdge` answers
  it per axis owner. **Compute that answer on every read, never cache it in the positioning pass:**
  the sizing pass that consumes it (`adjustRootElementSize`, and the band `Overlays` derives from the
  strip it publishes) runs from `Overlays#refresh` BEFORE `resetFixedPosition` in the same draw, so a
  cached value is one draw behind exactly when the clone arrives on the edge or leaves it — and the
  band would then disagree with the clip. **The bottom-inline-start corner reads that overlay's finished strip
  through `getBottomClearance()` and never recomputes it** — it is drawn over the same edge, so two
  gates that disagree leave a notch where the frozen columns stop and the frozen rows carry on
  (#10370). The draw cycle positions the bottom overlay before the corner, which is what makes the
  read safe.
- **A wheel gesture must move each axis exactly once, so the grid scrolls BOTH axes itself and then
  always consumes the event.** `Overlays#scrollVertically` / `scrollHorizontally` move whatever owns
  the axis, and for a window owner that means `rootWindow.scrollBy({ behavior: 'instant' })` — the
  page is scrolled by the grid, not by the browser. So `NativeScrollInput#onCloneWheel` calls
  `preventDefault()` on any gesture the translation reports as scrolled, in every mode where an
  element scrolls the grid. Full window mode is the exception: there `#onCloneWheel` returns before
  the translation, the listeners are passive, and the browser scrolls the page itself. **Do not add
  a guard that refuses `preventDefault` when a named axis is window-owned.** That was tried on the
  root-size branch, to stop the page freezing under the pointer while `scrollableElement` is the
  holder for the whole grid — a real defect, but one `scrollBy` had already fixed. With the delta
  written by the grid AND the event left unconsumed, the browser applied the same delta a second
  time: a diagonal trackpad swipe moved the columns 200px for a 100px `deltaX`, and the page 480px
  for a 240px `deltaY`. The listeners are correctly non-passive in split mode, because a
  horizontal-only gesture there still has to be preventable. Pinned by the two exact-distance wheel
  tests in `tests/e2e/width-window-scroll.spec.ts`; a "moved more than zero" assertion cannot see a
  doubling, which is how this survived a full review round.
- **The grid converts Shift + wheel into a horizontal scroll itself.** Chromium outside macOS (Windows,
  Linux, ChromeOS, Android) and Firefox on every platform leave `deltaX` at 0 on a Shift + wheel event
  and apply the Shift-to-horizontal conversion only as the default action. The grid scrolls from the event and then consumes it, so that default action never
  runs, and the gesture scrolled the rows (GitHub issue #13752). `resolveWheelDeltas`
  (`overlay/scroll/nativeScrollInput.ts`) moves a vertical delta onto the horizontal axis when `shiftKey`
  is set and `deltaX` is 0. The `deltaX === 0` guard is what keeps a browser that already rewrote the
  deltas from being swapped twice. **macOS is excluded** (`!isMacOS()` at the call site): Chromium and
  Safari leave a Shift + trackpad swipe vertical there and the OS converts only mouse wheels, so the
  swap would change what a Mac trackpad does, and a frame with a pixel of `deltaX` noise would zigzag
  between the axes. Mac users keep the vertical scroll they had. **Keep the exact-zero test.** On a Windows
  precision touchpad (Edge 154) `deltaX` was 0 on all 328 events of four straight vertical swipes with Shift
  held, so the small-nonzero-`deltaX` hole did not occur. A nonzero `deltaX` came only with a diagonal swipe,
  where a dominance test (`|deltaX| < |deltaY|`) flips the axis inside one gesture. The numbers, the two known
  warts of the exact-zero test, the logger demo to re-run, and what is not measured (native Edge behavior,
  Firefox, a Linux touchpad): `.ai/CONCERNS.md`, "Shift + wheel on a touchpad". Pinned by `test/unit/overlay/resolveWheelDeltas.unit.ts` and
  `tests/e2e/shift-wheel-scroll.spec.ts`, which needs real wheel input: a dispatched `WheelEvent` carries
  whatever deltas the test gives it and proves nothing about the browser.
- **`preventOverflow` is an alias, not a mode.** `'horizontal'` forces the horizontal owner to the
  root's parent and `'vertical'` the vertical one; everything the option used to switch by string
  comparison now follows from the owners. Its only remaining reads are the window-mode overflow
  reset in `MasterTable` (`true` still suppresses it), `InlineStartOverlay#getTableParentOffset`, and
  the two header-border suppressions, which are visual rules pinned by
  `src/__tests__/settings/preventOverflow.spec.js`. The option stays forever, without a warning. The
  one thing the owners do not give is a clip: `core/rootSize.ts` (core, not the engine) writes
  `overflow-x: clip` inline on the root of a root instance under `'horizontal'`, the same clip a definite
  `width` gets, so the scroll spacer and the overlay rails cannot reach through the root and widen the
  page. It only reads and writes the inline style, so an inline `overflow` on the root is left alone and
  a stylesheet `overflow-x` on `.handsontable` is overridden. Pinned by the `'horizontal'` cases of `tests/e2e/width-window-scroll.spec.ts`.
  The forced `y` branch of `resolveAxisOwner()` has its own pin in the same file: the `'vertical'`
  alias in a parent with a `height` and no `overflow`. The forced owner there is the grid's root
  element (`ht_master`'s parent), which gets the parent's height through the root wrapper chain, so
  the cases measure `hot.rootElement` and not the element the height is written on.
- **Never ask `instanceof HTMLElement` whether an axis owner is an element — use `isHTMLElement()`.**
  `resolveAxisOwner` takes its realm from `ownerDocument`, so it correctly hands back an iframe's
  element to a parent-realm caller; `instanceof` then fails to recognize it against the parent's
  constructor, and the axis silently reads as window-owned. The two halves of the engine then
  disagree about the same axis: `isHorizontallyScrollableByWindow()` answers `false` while the master
  lays the holder out in window mode, so it is left `overflow: visible` and never sized, and the
  columns past the width are unreachable — the exact defect this section exists to remove, one realm
  over. Scroll offsets have the mirror of it: read them with `isHTMLElement(el) ? el.scrollLeft :
  rootWindow.scrollX`, off the INJECTED `rootWindow`, because `instanceof Window` misses a
  cross-realm window just as surely and a fall-through to `0` reports a motionless axis on every
  frame — the scroll hooks then never fire. The shared helpers `getScrollTop` / `getScrollLeft`
  (`helpers/dom/element.ts`) had the same shape and are what `Overlay#getScrollPosition` reads, so
  the row calculators built the band from `undefined` and put it on the LAST rows of the grid at
  page top; and the key-press guards in `NativeScrollInput` (`#onTableScroll`, `#onCloneWheel`) told
  the holder from the window the same way, so an arrow-key scroll skipped `syncScrollPositions`
  for the whole key press and the clones kept the old band. Pinned by
  `tests/e2e/iframe-cross-realm-scroll.spec.ts`, which builds a grid in an iframe from the parent
  page's constructor; nothing else in the suite crosses a realm, so an `instanceof` reintroduced
  here stays green everywhere else. jsdom is a second such realm: its `window` fails
  `instanceof Window` too, which is why `getScrollTop(window)` returned `undefined` in every unit
  test and kept the window-scroll strategies' `scrollIntoView` call unreachable there — the
  `Element.prototype.scrollIntoView` stub in `test/bootstrap.js` exists because the fix made it
  reachable.
- **The vertical owner's box is shared with the host's layout slots.** Both sizing paths ask
  `layoutReservedHeight(trimmingContainer)` and hand the table what is left through ONE helper,
  `subtractReservedHeight()` (`viewport/layoutReservation.ts`): `measureWorkspaceHeight` and
  `MasterTable#alignOverlaysWithTrimmingContainer` (the holder height, in both the split-owner and
  the cached single-owner path — the reservation is part of the trimming-cache fingerprint, or a bar
  that mounts after the first draw keeps the cached full-box height). The helper floors a REAL
  subtraction at 1px, so the two paths cannot disagree once a bar is taller than the box, and
  passes a zero reservation or a zero-height box through untouched — that `0` is the master
  table's "no defined size" signal (`hasDefinedSize()`, the `#3119` fallback), and flooring it
  broke six engine specs. The host answers with the slots the owner CONTAINS – a root element that
  owns the axis contains none. Window mode never asks: the page sizes nothing, a slot takes its own
  space there. Unit-pinned in `test/unit/viewport/layoutReservation.unit.ts` and
  `test/unit/viewport/workspaceSize.unit.ts`, end-to-end in `tests/e2e/bottom-slot-sizing.spec.ts`
  (DEV-2848).
- **Scroll offsets are read and written per axis, off each overlay's `mainTableScrollableElement`,
  never off one shared element.** The inline-start overlay's element scrolls the horizontal axis
  and the top overlay's the vertical one, and in split mode they are different things (the holder
  and the window). Three paths follow that rule: `ScrollSync#syncScrollPositions` (the per-frame
  direction flags), `ScrollSync#syncScrollWithMaster` (the offset handed to a clone whose render
  state just changed) and `Overlays#scrollVertically` / `scrollHorizontally` (the wheel
  translation). Each one used to read both axes off ONE element and reached three different dead
  ends in split mode: the direction flags missed the window's vertical scroll, the clone sync read
  the top overlay's element — the window — and gave up, so a `fixedRowsBottom` enabled after a
  holder scroll came up a whole scroll away from the master, and the wheel translation consumed
  the horizontal part on the holder and then cancelled the event, taking the window-owned vertical
  part with it: a diagonal trackpad swipe moved the columns and not the page. A window-owned axis
  is scrolled from the wheel path with `rootWindow.scrollBy({ behavior: 'instant' })`, so the event
  is consumed on both axes and the offset is readable at once whatever `scroll-behavior` the page
  sets; the clone sync skips it instead, because a clone holder must not accumulate the page offset:
  on a window-owned axis the clone's cells are placed by the spreader, so a holder offset would
  double-shift them.
- **`ScrollSync#setRenderingStateChanged` latches until `syncScrollWithMaster` consumes it.** A
  draw nests: the master `beforeDraw` hook can run a full draw of its own, and that draw's
  `beforeDraw` fires before the outer `afterDraw`. The outer `beforeDraw` has already advanced the
  overlays' render state, so the nested one sees no change — and an overwriting setter then wiped
  the flag the outer one raised, so no `afterDraw` in the whole sequence synced the clone. The trace
  reads `beforeDraw, beforeDraw, afterDraw(false), afterDraw(true)`; if you see that shape, the flag
  was raised in the first call and must still be set in the last.
- **The public, no-axis `getTrimmingContainer()` keeps the single-axis-clip exemption and must not be
  used inside the engine.** It has to name one container for both axes, so it ignores an
  `overflow-x: clip` next to a `visible` vertical axis (DEV-1025). Ask per axis instead.

`MasterTable#alignOverlaysWithTrimmingContainer` lays the holder out from the same two owners: one
element on both axes is the element mode, the window on both the window mode, and anything else the
split mode — an element-owned axis gets the owner's box, a window-owned one is left to the DOM
(`height: auto`, block-fill width), and the holder's inline overflow is cleared so the stylesheet's
`overflow: auto` scrolls the element-owned axis. **Every mode must undo what the others wrote.** The
window mode sizes nothing, because the page sizes it, so it has to CLEAR the pixel `width` and
`height` split mode left on the holder — otherwise a grid that leaves split mode (a clip removed from
an ancestor, `preventOverflow` switched off) stays pinned to the box it had there, and the stale box
feeds the column calculators as well as the layout. Split mode caches nothing and is a **measured**
mode: the broad and strict single-pass gates both fall back to DOM measurement when either axis is
window-owned. A fourth rule applies there: **a vertical owner with no intrinsic height gets
`height: auto`, never its own pixel height.** A parent with `overflow-y: hidden` and no `height` is
sized by its content, which is the grids inside it, so a holder sized to that height in pixels
feeds it back – with two grids in the parent each holder takes the sum of both and the parent grows
to the CSS height limit (issue #3119, the same loop the element mode's clone probe guards
against). `alignHolderWithSplitOwners` runs that probe (`measureIntrinsicHeight`) on every full
draw whenever the vertical owner is an element; the common split layout (vertical owner = window)
never probes. **The element mode answers the same probe differently, on purpose, and only the host
can override it.** When ONE element owns both axes and has no intrinsic height, the element mode
writes `auto` only for the `overflow-x: auto|scroll` + non-scrolling `overflow-y` shape; any other
heightless owner (`overflow: hidden`, `overflow: auto`, no `height`) keeps `0px`, and the engine
specs in `test/spec/table/table/master.spec.js` pin that for a host that asked for nothing. So a
Handsontable `height: 'auto'` grid in such a parent rendered at 0px once core stopped clipping the
root for `'auto'` (DEV-3062, a regression from DEV-2789: before it, the clipped root was the owner
and its inline `height: auto` hit the `trimmingHeight === 'auto'` branch). The host now says so
through the `heightFollowsContent` setting (`TableView#isHeightContentDriven`, the root's inline
`height === 'auto'`), which turns a zero probe into `auto` in the element mode, and it is part of the
trimming-cache fingerprint because flipping `height` between `'auto'` and unset moves no box. Do not
widen that `auto` to every heightless owner: an unset `height` in the same parent has been 0px since
before 18.1, and `auto` there renders every row of the dataset (the parent grows to the hider, and the
workspace with it). `ScrollSync#scrollableElement` stays the holder
whenever any axis is element-owned, so the wheel translation, the sticky scroll and the scrollbar
bands keep treating the grid as one that scrolls inside its box; the per-axis scroll positions are
read off each overlay's own `mainTableScrollableElement`.

**An element owner's box is not the grid's box, and on the horizontal axis `height: 'auto'` is where
that shows.** An element that owns the horizontal axis sizes the holder to its own box (the smaller
of `offsetWidth` and `scrollWidth`) and the workspace to its `clientWidth`. That is the grid's box
only while the grid fills the owner edge to edge. The owner's padding, a padded wrapper between the
two (the docs layout: `.hot-example` clips, `.hot-example-preview` pads), or a relative `width` under
100% leave the grid narrower. A holder as wide as the owner then overflows the grid, and `.ht_master`
(`overflow: hidden`, exactly as wide as the root) cuts off the part past the grid's inline-end edge:
a stretched grid loses its end border, and a scrolling one never brings its last column fully into
view. Before #13381 `height: 'auto'` clipped the root, so the root owned both axes and this never
showed; an unset height has always had it and still does. The host now says so through
`widthFollowsRoot` (the same `TableView#isHeightContentDriven` answer that `heightFollowsContent`
reads), `resolveWidthBoundingRoot()` (`overlay/axisOwner.ts`) names the grid's root element – the
Walkontable root's parent, the element `preventOverflow` forces an axis to – and
`viewport/rootWidthBound.ts` resolves two widths from it, kept apart on purpose:

- **The width the holder is used at is capped by CSS, not computed.** The holder carries
  `max-width: 100%` (`applyHolderWidthCap`, element and split modes), so `.ht_master` bounds it, and
  `boundWorkspaceWidth` bounds the columns the same way. In a chain sized by its content that
  percentage is cyclic, so the browser leaves it out of the chain's intrinsic width: the cap never
  narrows the element it depends on. A first version bounded the holder's pixel width by the root
  instead, and in an inline-block host a `'90%'` grid decayed to a few pixels while a
  `'calc(100% - 20px)'` one redrew forever through `ResizeMonitor`.
- **The holder's pixel width is measured, because it is the grid's intrinsic width.** It decides how
  wide a chain sized by its content becomes, and whether a flex item or a grid track with a
  content-based minimum (`flex: 1` without `min-width: 0`, a `1fr` track) is pushed past its share.
  The owner's box is wrong both ways: it pushes such a share open by its neighbors' width, and it
  pushes a content-sized chain into a padded owner's padding. The container's current width is wrong
  too: a content-sized container is only as wide as the holder made it on the draw before, so a grid
  bounded by it shrank with the owner and never grew back, and a modal `<dialog>` with no width kept
  the grid at its padding. `resolveHolderWidth()` measures the room instead
  (`measureAvailableWidths()`): for one read the holder takes no width, and a probe that takes
  whatever width it gets – a run of short words, one word wide at its narrowest and wider than any
  page on one line – sits in `.ht_master`. The element the root sits in (core's `.ht-grid-content`
  for a root instance, which takes its width from the host's chain above `.ht-root-wrapper`) then
  shows the room that chain gives it: its own width, its share, or the room around it. The answer is bounded by the owner's content box, because core's
  edge slots hold a content-sized container at their pixel width and the probe then overstates it –
  except for a root wider than its container (a `width` above 100%), which fills up to the owner's
  box as before.
- **The probe only grows or keeps what is around the grid, and restores synchronously.** The holder
  losing its width widens its own scroll range, nothing changes height, and both styles are back
  before anything else reads the layout, so no scroll offset is clamped and no resize observer sees
  it. It runs in the slow path of the element mode's trimming cache, whose fingerprint now carries
  the root's width, its container's width, and the window's (a content-sized owner keeps its box
  while the room around it grows), and on every full draw of the split mode, which caches nothing.
  Scroll draws never align the holder.
- **The workspace is bounded from the layout around the grid, never from the holder's inline
  width.** It is measured before the holder is aligned in the same draw (the layout snapshot, the
  column calculators), so a bound read off the holder would be the previous draw's, and a draw that
  widened the holder would leave the columns short with nothing to redraw them. `boundWorkspaceWidth`
  takes `.ht_master`'s width and the owner's content box (the latter again not for a root that
  spills past its container). In a chain sized by its content a draw that widens the holder still
  stretches the columns only on the draw the root's resize brings; a root that is back at its old
  size within the same frame brings none, which only a test does.

Known limits. A `flex: 1` item without `min-width: 0` (or a `1fr` track, or an auto-layout table
cell) does not shrink below the width the grid has, because the holder and core's edge slots are its
content minimum; it follows the item back up, and `min-width: 0` on the item removes the limit – 18.1.1
behaves the same. In a chain sized by its content, a resize of the owner alone redraws nothing,
because `refreshDimensions()` compares the root's size and the chain keeps it; the next render takes
the new room. An unset `height` keeps the owner's box: the gate is `height: 'auto'`, and extending the
cap to unset heights changes a released behavior, so it is left to its own change. And the vertical
axis has the same inset problem inside a padded owner with a height of its own (the holder takes the
owner's `offsetHeight`, padding included); nothing bounds it yet. Pinned by the `inside a parent that
clips the grid and insets it` block of `tests/e2e/root-size-options.spec.ts`,
`test/unit/viewport/rootWidthBound.unit.ts`, and `src/__tests__/core/widthFollowsRoot.unit.js`.

**"Left to the DOM" is not symmetric between the axes, and one place has to know it.** Vertically it
means `height: auto` — the holder's content *is* its height, so it can never scroll and the window
is the only candidate. Horizontally it means a block-fill width, and the holder's stylesheet
`overflow: auto` then really does scroll the columns whenever the table is wider. CSS offers no way
out: `overflow: visible` beside a non-`visible` axis computes to `auto`, so a holder that scrolls one
axis scrolls both. This only bites the **reverse** split — an element owning the vertical axis and
the window the horizontal one, which is `preventOverflow: 'vertical'`, or an ancestor clipping the
vertical axis alone — where the holder takes a pixel height and becomes a real scroll port.
`Overlay#ownsWindowScroll()` is where that asymmetry lives: a window-owned **vertical** axis always
resolves to the window, a window-owned **horizontal** one only while the vertical axis is
window-owned too (window mode, where the holder is unsized on both axes and `MasterTable` clears its
overflow). Without it the horizontal listener bound to the window while the holder did the
scrolling, and `syncScrollPositions` read `window.scrollX` forever — the column band stayed pinned at
column 0. `isHorizontallyScrollableByWindow()` therefore answers `false` in that mode even though the owner
is the window: it asks "does the window scroll the columns", which is the owner being the window **and**
`Overlay#isScrolledByWindow()`. The clone sizing, the rails, the scroll range of the page and the pointer
bounds all read it, and they must treat the holder as the scroller, exactly as for a grid inside an ancestor
that clips both axes.

The same mode has a second trap, and it is about **how much the table overhangs its holder.** That
measurement (`masterTableRect.bottom - masterHolderRect.bottom`) is the fractional-zoom rounding
error the bottom overlay and the bottom corner subtract — but only while the holder's height is the
DOM's to decide. Give the holder an owner's pixel height and the same subtraction returns the whole
clipped remainder of the table, which threw the corner hundreds of pixels below the grid. So gate it
on the **vertical** owner (`bottomOverlay.trimmingContainer === rootWindow`), not on the corner's
`anyAxisOnWindow`, which the horizontal axis alone can satisfy.

An owner can move without a settings change (a page rule that clips the root, a `width` that
becomes definite). `Overlays#beforeDraw` re-resolves the three region overlays' owners on every
full draw – `adjustElementsSize` re-resolves them too, but only on a draw that moved the overlays or
resized the spreader, and a removed clip changes neither, so an overlay kept the element while the
master resolved the window for the same draw – and
`ScrollSync#resyncScrollableElementsWithOwners` (run from `Overlays#beforeDraw` right after the
owners are refreshed, AND from `Overlays#afterDraw` after the provisional-layout pass) re-picks the
scrolling elements once when an owner's identity changed since the listeners were bound. Both call
sites earn their place: only the `afterDraw` one can settle a provisional layout, and only the
`beforeDraw` one is early enough for THIS draw's calculators — bound solely in `afterDraw`, the
rebind is one draw late, the calculators read the offset off the element the owner moved away from,
and the band the old scroller was scrolled to stays on screen until something else redraws. The call
is idempotent, so running it twice costs a comparison — by identity, never by re-deriving the answer, because a cross-realm owner
can disagree with the scrolling element for the instance's life (next section).

## A table built outside the layout cannot read its own styles

A container that generates no boxes — detached from the document, or a light-DOM child of a shadow
host that no `<slot>` accepts yet — resolves `getComputedStyle()` to an **empty declaration** for
itself and every ancestor, per the CSSOM specification (Chromium since 151; Firefox and Safari
always). Every style-driven layout decision taken in that state therefore reads "no ancestor clips
or scrolls", and the ones that pick a scroll container (`getTrimmingContainer`,
`getScrollableElement`, `ScrollSync#computeScrollableElement`,
`Overlay#updateMainScrollableElement`) hand the whole grid to the **window**.

The same is true of every size such a table measures: the row heights and column widths it records
describe a layout it never had, and a window-scrolled table records them for a different column band
at a different width.

The trimming container is re-resolved on every `adjustElementsSize`, so it heals by itself. Nothing
else does. `ScrollSync` marks its state provisional when `geometryReader.isRendered()` was false at
construction, and `Overlays#afterDraw` calls `resolveProvisionalLayout()` — after the overlays
refreshed their trimming containers and the holder got its final overflow, which is why it cannot run
in `beforeDraw` (the scrollable element would settle on the window again and clear the flag). While
the answer is still the window although an element trims the table, the layout has not settled and
the pass is retried on the next draw — but only while the resolved element keeps changing. It is
checked before anything is rebound, so a pass that cannot settle costs one style read. Two rules make
that necessary: `getTrimmingContainer` counts `overflow: hidden` and `getScrollableElement` does not,
so the two can disagree for good. (An iframe driven from the parent realm used to be the second one:
`MasterTable#alignOverlaysWithTrimmingContainer` judged the owner with a realm-bound `instanceof` and
left the holder `overflow: visible`. That is fixed — see the realm rule in the per-axis section
above.) Retrying such a table forever rebinds the scrollable-element listeners on every draw, which also drops
whichever scroll event is in flight. Re-arming the flag (through the
public `updateMainScrollableElements`, which `updateSettings` calls whenever `height` moves to or from
`''`, and which the owner resync above calls when an axis owner moved) forgets the answer the
previous series gave up on — otherwise the first retry of the new series matches its own stale
answer and gives up at once, spending the retry the design counts on. The owner resync runs after
the provisional pass and skips a provisional answer, so it never settles a layout in the provisional
pass's place and never spends its retry.

Only a **full** draw resolves it. A fast draw has aligned nothing, so it must not judge a table
nothing has laid out; no such draw can currently precede the first full one (`refreshAll()` returns
while `drawn` is false, and a table built outside the layout stays undrawn until it joins it), so the
gate in `Overlays#afterDraw` guards a state the settle test never has to answer for.

Once it settles, the pass does **not** drop the sizes itself. It marks them, and
`Overlays#beforeDraw` drops them on the way into the next draw that renders cells
(`resetSizesMeasuredBeforeLayoutSettled`), so reset, re-measure and resize run in the order this
cycle documents. Dropping them after a draw and asking for a redraw leaves them dropped: the request
is a fast draw, and a draw that re-renders nothing never re-runs `markOversizedRows`. For the same
reason a scroll-driven draw must not consume the mark — it stays pending for the next full draw, and
so does a draw that got as far as the `beforeDraw` hook and had its render cancelled by `skipRender`
(NestedRows does this; any user hook can). The mark is spent in `Overlays#afterDraw`, and only when
the draw cycle reports that the band actually rendered (`confirmSizesRemeasured`); the drop itself is
idempotent, so retaking it on the next draw costs one invalidation, and the two gates read the same
fast/full question at different moments (the reset at draw entry, the render after
`createCalculators` could downgrade it), so `ScrollSync` also refuses to spend a mark it never
dropped — an escalated scroll draw satisfies the second gate without ever passing the first.

What the drop covers is the engine's own record: the oversized-row heights and the column-width
prefix sum. A rebuilt width cache re-asks `modifyColWidth`, so `AutoColumnSize` answers from its own
map and a width it measured against no layout survives the settle — the narrow-container
`AutoColumnSize` follow-up, filed separately. And
no redraw is requested from the settle frame at all: forcing one measures a DOM whose column widths
have not settled, which records heights for rows that leave the band on the next draw, and those
records survive (DEV-2515).

The theme measurements have their own copy of the problem, on the core side: `StylesHandler` caches
`getComputedStyle(rootElement)` once, so a grid built outside the flat tree has no theme variables and
its default row height reads `null` — which makes every rendered row look oversized. The handler
records whether its own caching pass ran against unresolved styles, and `TableView#render` asks it
(`recacheValuesMeasuredWithoutStyles`) rather than reading the `null` — **before** `_wt.draw()`, not
from the engine's `beforeDraw` setting, which fires after `createCalculators()` and would leave that
draw's row band built from the heights being dropped (the grid renders short for a frame and nothing
schedules another draw). The drop stays pending until a draw has rendered the cells and re-measured
them, which `afterRender` reports — the engine fires `onDraw` from no other kind of draw — so a
`beforeViewRender` listener setting `skipRender` cannot spend it either. Keying off the row
height instead wipes the caches on **every** draw of any page that loads no grid stylesheet, where
that value never resolves. Note the two questions are deliberately different: the engine asks about
geometry (`isRendered`, no boxes), the styles handler asks whether `getComputedStyle` resolves at all
— `display: none` reads its styles fine. The engine versions are stated once, above.

Never guess a container from an empty style read, and never cache a layout decision taken while
`isRendered()` is false without a way to retake it.

## Dual-listener devices: touch AND mouse events reach the grid

`isMobileBrowser()` reads the user agent, `isTouchSupported()` reads `'ontouchstart' in window`. iPad Safari/Chrome (desktop UA since iPadOS 13) and Windows touchscreens are **desktop UA + touch**, so `event.ts` registers both listener sets and the browser's synthesized `mousedown`/`mouseup`/`click` sequence after every `touchend` reaches the mouse listeners.

**Keep `event.ts` on `isMobileBrowser()`.** Mobile selection-handle UI (`border.ts` constructor / `MultipleSelectionHandles.isEnabled()`, the top-overlay corner reserve) uses `isMobileOrIpadOS()` so iPad gets the round range handles instead of the desktop fill square (DEV-1081). The `moveCells` drag band in `border.ts` stays on `!isMobileBrowser()` so iPad keeps the band it had with a desktop UA — do not fold that gate into `isMobileOrIpadOS()`. Folding iPad into `isMobileBrowser()` would drop mouse listeners on iPad and break the dual-listener path. Rules:

- **Cancel `touchend` when a tap moved focus onto the cell, and when the gesture was not a tap on a cell that was not selected at `touchstart`.** A non-tap never runs the deferred mousedown, so the focus range does not include that cell. The cancel stops a compatibility mousedown inside the browser's tap slop from selecting it (#11659). A drift that ends on the already-selected cell is not cancelled (DEV-2687). `disableVisualSelection` of `true`, `'current'`, or an array containing `'current'` never commits a range (`Highlight#isEnabledFor` skips `add().commit()`), so a tap there is not cancelled. A hook that stops selection leaves the previous range where it was, so a tap is not cancelled either. A checkbox stays exempt. On iOS Chrome and iOS Firefox, `preventDefault` also runs for a non-interactive target whether or not a range was committed, because those engines drop the second tap otherwise. `A`, `BUTTON`, `INPUT`, and a label whose control is a file input stay exempt. Read the range, not the Handsontable setting.

- **Drop only the first synthesized pair after a tap, gated veto → pending pair → ceiling.** `#isTouchSynthesizedMouseEvent()` gates both `mousedown` and `mouseup` in that order: an engine that reports the origin and says "not touch" wins first (Blink's `sourceCapabilities.firesTouchEvents === false` means a real mouse or pen click, always processed, even right after a tap); otherwise the event is synthesized only if a touch-driven `onMouseUp` just armed `#synthesizedPairPending` AND the `TOUCH_SYNTHESIZED_MOUSE_WINDOW` (500 ms) ceiling since `#lastTouchMouseUpAt` has not passed — a tap that drifted past the move threshold is classified as a scroll by the touch path (no `onMouseDown`/`onMouseUp`, no stamp, pair never armed) — a drift ending over the already-selected cell gets its compatibility pair processed on every engine alike (DEV-2687); a drift over an unselected cell is `preventDefault`-ed and synthesizes nothing — provided no tap armed the pair inside the ceiling; a scroll-classified gesture clears the flag at its `touchend`, before its own compatibility pair arrives. The `mouseup` half consumes the pair (`#synthesizedPairPending = false`), so any later real mouse event inside the ceiling is treated as real — a fill-handle grab, a drag-selection, or a right-click started with a mouse right after a tap works on engines that do not report the input origin (WebKit, Firefox), where the residual gap is only the FIRST synthesized pair itself. Dropping only `mouseup` (the original #12804 fix) fired `onCellMouseDown` twice per tap and re-armed the pairing slot and made iPad double-tap-to-edit nondeterministic. `TOUCH_SYNTHESIZED_MOUSE_WINDOW` lives in `helpers/dom/inputOrigin.ts`, alongside `getMouseEventTouchOrigin()`, and is shared with `tableView.ts` (its `#recentTouchEndTimeout` uses the same constant), so both layers use the same fallback window. `tableView.ts`'s own gate (`#isSyntheticMouseEvent()`) deliberately keeps its older `reported ?? #recentTouchEnd` policy instead of adopting `event.ts`'s consume-once order: a Blink-flagged pair (`firesTouchEvents === true`) must never be allowed to close the editor through the outside-click handler, so the two gates are not to be "harmonized".
- **The long-press timer is the shared `LongPressDetector`** (`helpers/dom/longPress.ts`: `LONG_PRESS_DELAY` 500 ms, `LONG_PRESS_MOVE_THRESHOLD` 10 px). `event.ts` keeps what a long press does on a cell (`#onLongPress`: the mouse-down, the double-click reset, the synthetic `contextmenu`); the detector only times the press. The sheets bar's tabs use the same detector, so a change to the delay or the drift changes both surfaces, which is the point: one touch rule across the grid's UI. `#onLongPress` replays the press through `onMouseDown` while the finger is still down and marks that event with `markLongPressReplay()`: a control that acts on the release of a press (the header and row checkboxes, the collapse indicator and button) reads `isLongPressReplay(event)` and skips its action, because a tap is replayed at `touchend` and a long press has no release behind it yet.
- **Touch double-taps are paired independently of the mouse double-click slots.** `#handleTouchTap()` tracks `#lastTapCoords`/`#lastTapAt` and fires the double-click callbacks when a second tap lands on the same coordinates within `TOUCH_DBLTAP_TIMEOUT` (1000 ms); a long-press, a tap outside the cells, or a tap on different coordinates resets the detector. Coordinates, not the resolved TD, because Walkontable recycles TD elements across scrolls and re-renders (DEV-2687 review). Touch taps never arm `#dblClickOrigin` — only a mouse `mousedown` with `button === 0` does — so a real mouse click right after a tap cannot complete a double-click by pairing with it. Mouse double-click timing (`DBLCLICK_MOUSEDOWN_TIMEOUT` 1000 ms / `DBLCLICK_MOUSEUP_TIMEOUT` 500 ms) is unchanged. `touchcancel` resets the per-gesture state (`onTouchCancel`) — `touchApplied`, the mouse-down flag, the long-press timer, and the pending synthesized pair — so a cancelled gesture cannot leave `touchApplied` stuck and route real mouse events into the tap detector, leave drag-selection armed with no `mouseup` coming, or leave an earlier tap's pending flag dropping the next real mouse pair inside the ceiling.
- **Before 18.1, a tap on an already-selected cell opened the editor** on these devices (the unsuppressed synthesized pair completed a second double-click match). A first tap that commits a focus range is `preventDefault`-ed and synthesizes nothing. A first tap that does not commit a range (visual selection off, or a hook that blocks selection) is not cancelled, except on iOS Chrome and iOS Firefox, where a non-interactive target still is. The pre-18.1 editor-on-first-tap behavior was a side effect. Do not restore it.
- Test it in Playwright with `test.use({ ...devices['Desktop Chrome'], hasTouch: true, browserName: 'chromium' })` (`tests/e2e/touch-tap-to-edit.spec.ts`); Chromium synthesizes the same mouse sequence after `locator.tap()`. Use `page.clock` to drive the pairing timers. Script-dispatched `MouseEvent`s have `sourceCapabilities === null` and exercise the WebKit fallback.

## The ResizeObserver loop guard counts frames, not milliseconds

`overlay/resizeMonitor.ts` guards against a parent sized in dynamic units (`dvh`) whose size the grid's
own dimensions refresh feeds back into — a callback that re-triggers itself forever. Two properties of
that guard are load-bearing, and both were defects until DEV-2740.

**Never reset the succession on a wall-clock timer.** A `ResizeObserver` delivers at most once per
rendering frame, so a self-sustaining loop occupies every frame whatever the machine is doing, while the
frame *interval* stretches without bound under CPU contention. The original guard counted 300 consecutive
deliveries and zeroed the count after 100 ms of wall-clock quiet, which made the trip a function of CPU
speed: on a loaded machine every frame outlasted the reset, so the count never reached the threshold and
the loop ran forever — the guard was disabled in exactly the state it exists for. The count is now reset
only when a whole frame passes with **no** delivery, which a loop cannot produce.

**Record the delivery synchronously in the observer callback.** Within one frame the browser runs the
animation-frame callbacks, then style and layout, then delivers the `ResizeObserver` callbacks, then
paints; and a callback registered during a frame's animation-frame phase lands in the *next* frame's
list, in registration order. So the quiet-frame watchdog — itself an animation-frame callback — runs
BEFORE a callback registered by that same frame's observer delivery. Setting the "delivered" flag from
inside the deferred (rAF) part of the observer callback therefore lets the watchdog read it one frame too
early and call a busy frame quiet. Only the setting fire may be deferred.

**The disconnect is a cooldown, not a kill.** The guard cannot tell a feedback loop from a gap-free
legitimate stream — dragging a splitter around the grid for a few seconds also occupies every frame — so
a permanent disconnect silently ended container-resize reactivity for the instance's lifetime. The
observer is observed again after a delay that doubles on every trip no quiet frame separated from the
last one, capped at `RESIZE_LOOP_GUARD_RECONNECT_MAX_DELAY`, and returns to base on the first quiet
frame. Consequences: the public `observe()` must cancel a pending reconnect (`NativeScrollInput`
re-registers its listeners whenever the scrollable element changes, so an explicit re-observe can land
mid-cooldown); a reconnect that finds the wrapper DETACHED must schedule another one rather than give
up, or a host that parks the grid's subtree outside the document (a framework re-render, a
`keep-alive` cache, a tab that caches its panel) can land its detach on the timer and restore the
permanent disconnect through DOM timing alone; and `destroy()` must cancel **three** handles, not
two - the reconnect timeout, the watchdog frame, and the deferred `onContainerElementResize` fire. All three outlive a task boundary,
and the third is the easy one to miss: `getSetting()` on a function-valued key invokes the setting
synchronously, so a delivery that landed one frame before the teardown refreshes the dimensions of a
torn-down grid. Core's own handler happens to guard `isDestroyed`, which is what keeps that from
throwing today - do not rely on it. An `#isDestroyed` flag backs the cancels up, because an observer
entry carries the state from its own snapshot and can be dispatched after the disconnect.

Everything the guard uses comes off the injected `rootWindow` - the timers, the animation frames AND
the `ResizeObserver` itself. That last one is not cosmetic: for a grid whose document is an iframe's,
the page-global constructor belongs to another window and delivers observations on that window's
rendering, which decouples the deliveries from the frames this guard counts and breaks the
one-delivery-per-frame invariant the whole design rests on. It is built in the constructor rather than
as a class field, because a field initializer runs before `#deps` is assigned.

The warning text is printed once per instance and pinned verbatim by two specs -
`tests/e2e/refresh-dimensions.spec.ts` and `test/unit/overlay/resizeMonitor.unit.ts`. Reword it and
both specs together, never alone. It ends "disconnected and reconnected after a short delay" because
the original "will be disconnected" described the permanent kill and stopped being true when the
cooldown replaced it.

## The selection pass is a diff, and every wipe must clear the applied record

`selection/manager.ts` no longer resets selection classes by querying the table. It collects, per
element, the classes and attributes every layer wants, then applies that as a **diff** against the
signature each element carried after the previous pass (`selection/appliedSelection.ts`, a
`WeakMap` keyed by element). An unchanged element is not touched, which is what keeps a full draw
from toggling the classes of every selected cell — on 40000 selected cells that toggle cost ~800 ms
of style recalculation, not JavaScript. Three consequences:

- **A renderer that resets an element's classes MUST call `clearAppliedSelection(element)`** right
  after (`render/cells.ts`, `render/rowHeaders.ts`, `render/columnHeaders.ts` do). Without it
  the record says "applied" while the DOM is blank, and the element stays unselected until the
  selection changes.
- **Reset an inline style with `removeInlineStyle()` (`helpers/dom/element.ts`), never a bare
  `removeAttribute('style')`.** Chromium synchronizes the `style` attribute lazily from the
  `element.style` declaration; on an element whose inline style was written and never read back
  (a covered merged cell's `display: none`, a renderer's height), the bare removal lands before the
  synchronization and leaves an empty `style=""` behind. It is cosmetic for the user, but it makes
  the same cell come out differently depending on what its element held before, which is exactly
  what a byte-for-byte comparison against a full repaint catches (`incremental-render.spec.ts`, the
  `merge` scenario: a covered cell that becomes a block's clamped origin on a scroll). jsdom does not
  reproduce the trap, so no unit test pins it; a `no-restricted-syntax` override for `src/render/**`
  in `handsontable/.eslintrc.js` bans the bare call instead, and the helper's `hasAttribute` read is
  the fix, not a shortcut.
- **The cell-range scan is cached** per layer and overlay (`selection/scanCache.ts`) under the
  layer's corners, the rendered band (offsets, counts, header counts), and the host's `renderEpoch`
  setting. Header scans are not cached: the `onBeforeHighlightingRowHeader`/`ColumnHeader` settings
  run inside them and plugins redirect headers through those. Anything that changes which cell an
  element holds without moving the band must advance the epoch — core does it on every index-mapper
  cache update, data reload, settings update, and `markAllCellsChanged()`.
- The `onAfterDrawSelection` extra class (MergeCells) is **asked on every draw, for every source
  coordinate that resolved to an element** — the cached scan keeps the coordinates per element for
  exactly this. The answer depends on plugin state (MergeCells answers only for a block's first
  renderable coordinate, and only when every layer covers the block), so it can never be cached,
  and a merged block reached from several coordinates must be asked for each of them. The class
  then joins the diff like any other. The query reset survives only for
  `onBeforeRemoveCellClassNames`, a public hook that predates the diff, and runs only when a
  plugin returns class names from it.

## `shouldPaintCell`: the host may keep a cell element untouched

`render/cells.ts` asks the `shouldPaintCell` setting before it resets and paints a cell element.
`false` skips the reset, the `cellRenderer` call, and the ARIA re-stamp for that element. The
engine keeps no per-cell state of its own here; the host (`TableView` through `CellPainter`) owns
the stamps and answers from the cell's `renderMode`. The default answers `true`, so a Walkontable
built without the setting behaves as before. A renderer spec's `TableRendererMock` must provide it,
together with `hasStableCellIdentity()` and `isRowRecyclingAllowed()` (both `false` reproduces the
pre-recycling engine).

The fourth and fifth arguments are the two identities of the rendered band. The engine hands over
both and the host picks per cell, because only the host knows which cells paint something that
depends on where the band starts or ends:

- **`band`**, always: `overlay,rowOffset,rowCount,columnOffset,columnCount`. A cell stamped with it
  repaints whenever the band moves or resizes. MergeCells needs that for a merged block's cells: it
  clamps the block's `rowspan`/`colspan` to the rendered band, so the cell's paint changes even though
  its coordinates did not. It marks the block's origin meta `spanned`, the covered cells resolve to
  that meta, and `CellPainter#bandIdentity` keeps the full band for them. The other
  `getFirstRenderedVisibleRow` readers feed row heights (`stylesHandler`, `autoRowSize`), meta
  eviction (`dynamicCellMeta`) and the selection layer (`customBorders`), not a cell's paint — with
  one indirect exception: `mergeCells/renderer.ts` `getHeightNextToMergedBlock` runs in
  `afterRenderer` for the cell RIGHT OF a block and, on Safari with no row headers and no row-height
  setting, sums cell heights through `getRowHeight` → `modifyRowHeight` → `autoRowSize`, which adds
  1px on the band's first rendered row. That neighbor cell carries no `spanned`, so it takes the
  stable identity and keeps a sub-pixel height across a scroll. Narrow, known, accepted; do not read
  the list above as a proof that no paint depends on the band.
- **`stableBand`**, the overlay name alone where the rows recycle (`TableRenderer#hasStableCellIdentity()`,
  from `Overlays#rowRecyclingAllowed`), `null` otherwise. It is offered on EVERY draw of such a table,
  scroll-driven or not: the host compares a stamp with the one the previous draw wrote, so the identity
  has to be the same kind on consecutive draws or a full draw after a scroll draw would repaint every
  cell; only the rotation is scroll-driven. A cell's own source coordinates then carry
  its identity, so a band that grows or shrinks repaints only the cells it adds, and an element that
  kept its row across a scroll (next section) reads as unchanged.

The master draw cycle resolves `Viewport#allowsRowRecycling()` once per draw, after `beforeDraw()`
refreshed the axis owners, into `Overlays#rowRecyclingAllowed`, which `renderCellBand` reads for the
master and for every clone (through the clone source), so the recycling and the stable identity never
disagree within a draw. `Viewport#allowsStationaryBands()` has one reader, the `createCalculators`
call right there, so it is not stored. The two predicates differ by the single-pass term only:
MergeCells opts out of single-pass layout for the height-versus-viewport circularity, and that must
not switch the recycling off for the rest of the grid.

A paint outside `'onChange'` drops the element's stamp (`CellPainter#paint`,
`deleteCellPaintStamp`): a TD that painted row 11 under `'onChange'`, then row 60 under `'always'`
(a column-level override), then rotated back to row 11 would otherwise rebuild the same stamp field
for field, match, and keep showing row 60. Pinned in `core/incrementalRender/__tests__/cellPainter.unit.js`.

## Scrollbar thickness is per axis, and it is the holder's

`getScrollbarWidth()` measures one throw-away div on `document.body` and caches it. That number is not the master holder's scrollbar, and the two axes are not the same number. The theme sets `scrollbar-color` on `.wtHolder`, so Chrome 121+ ignores a page `::-webkit-scrollbar` rule there while the probe (outside the theme, so its `scrollbar-color` variables do not resolve) follows the rule. A rule on the holder alone does the reverse.

The layout input carries `scrollbarWidth` (vertical bar, consumes width) and `scrollbarHeight` (horizontal bar, consumes height). `scrollbarAxisThickness` in `overlay/scrollbarClearance.ts` uses the holder's gutter (`offset` minus `client`, the same read as `reservedScrollbarSpace`) when it is above zero, and the probe only when there is no holder or that axis has no gutter yet. Window scroll keeps the probe: the document owns those scrollbars and the calculators do not read the snapshot. `gatherLayoutInput` reads one offset/client pair per axis. On the snapshot path a full draw reads that pair again in `syncVisibleCalculatorsToHolderScrollbars`, after `adjustElementsSize`, because the first read runs before the hider exists. The second read rebuilds the visible range only when the gutter disagrees. Neither read is per cell. `.wtHolder` has no border, so the gutter is the scrollbar.

## A classic scrollbar runs beside the scrolling part of its edge only (DEV-3629)

The master holder's native scrollbars run the whole edge: the vertical one beside the column headers
and the frozen rows too, the horizontal one under the row headers and the frozen columns.
`overlay/scrollbarProxies.ts` moves each bar onto the part of the edge that scrolls. The holder keeps
scrolling the grid and keeps its gutters, so no size the viewport is computed from changes. In each
gutter it adds:

- **a proxy**: an empty `overflow: scroll` div beside the scrolling part only. Its spacer gives it the
  holder's scroll range (`proxy length + content - view`), and its native scrollbar is the one the user
  sees and drags.
- **two fillers** in `--ht-scrollbar-track-color`, over the rest of the gutter.
- **a corner square** (`.htScrollbarCorner`) in the same color where the two gutters meet, whenever the
  holder reserves both. The holder paints that corner itself, and Safari paints it white once
  `scrollbar-color` applies, because it then ignores `::-webkit-scrollbar-corner`. Playwright's WebKit
  uses overlay scrollbars on macOS, so only a real Safari shows it.
- **the frame** (`.htScrollbarFrame`), described below.

A piece that shares an outer corner of the holder takes the holder's radius on that corner
(`resolveOuterCorners`): the holder's own scrollbar is clipped to its rounded box, and a square piece
there stuck a few track-colored pixels out past the rounded frame.

Everything is a sibling after the holder in `.ht_master`: the proxies and the fillers at z-index 1, the
frame last at z-index 2. `.ht_master` is `overflow: hidden` and the stacking context the clones sit
above, so nothing reaches past the grid or over a clone. The CSS is duplicated in `_base.scss` and
`css/walkontable.scss`; keep them in sync.

An axis gets a proxy only when the holder owns it (`mainTableScrollableElement === holder`), the holder
reserves a CLASSIC gutter for it, and a header or a frozen band is rendered along it. An overlay
scrollbar takes no space and keeps the clearance band (`scrollbarClearance.ts`), so a browser with
overlay scrollbars gets no element at all, and neither does a grid the window scrolls.
`#scrollbarProxyCandidates` answers from flags, so such a grid pays no DOM read either, and a holder
with no gutter stops after four size reads. `ScrollbarProxies#update()` runs once per draw, in
`Overlays#afterDraw`: after every full draw, and after a scroll draw that resized the overlays (the
postponed resize changes the scroll range). `adjustElementsSize` is reached several times inside one
draw, before the clones have their final sizes, so there it only marks the proxies stale; called
outside a draw (`hot.view.adjustElementsSize()`), it places them at once. The insets are the clone
TABLES' outer sizes, not their holders': the top clone's holder grows by half a fill handle when a
frozen cell is selected.

Eight rules, each from a measured defect:

- **Compare an offset with the ledger, never with the other element.** The two offsets are copied both
  ways. A proxy scroll is the user's only when it differs from the last value copied INTO the proxy
  (`#copied`). Comparing with the holder fails while the proxy's range lags the holder's (rows added
  before the next layout): the browser clamps the copy, the clamped value reads as a user scroll, and
  the grid is pulled back. A holder scroll is the copy's own echo when it equals the last value copied
  FROM the proxy (`#written`). That echo can arrive after the proxy has moved on, and copying it back
  jumps the thumb backwards. `#written` is spent on the first holder scroll after it, echo or not: kept,
  it swallowed a later real scroll back to the same offset, and the thumb stayed a wheel notch off the
  grid until the next full draw.
- **Never write to a proxy while the pointer is down on it.** The browser moves a dragged thumb ahead of
  the page's script, so any write, even of a value the proxy held a frame ago, pulls the thumb back
  under the pointer; the next pointer move pushes it forward again (measured in Firefox: a 528px jump
  mid-drag). `#dragging` is set on the proxy's `pointerdown` for the primary button only (a right-click's
  release can be taken by a native menu, which left the flag set) and cleared on the document's
  `pointerup`, `pointercancel` and `mouseup` (a drag can end anywhere). The release first sends the
  holder a thumb move whose scroll event is still pending, then copies the holder's offset in once, in
  case the grid moved during the drag; the other order snapped the thumb back by its last move.
- **Measure the vertical bar's side, never take it from the layout direction.** The holder's
  `clientLeft` is the bar's width when the browser draws it on the left, so the layout and the frame
  clip read it (`viewX`). Chromium and Firefox put the bar on the left of an RTL scroll container, but
  Safari follows the system's direction and can keep it on the right. `rtlMode` still decides which end
  of the horizontal edge is the start.
- **The proxies' holder `scroll` listener must run before the engine's.** `Overlays` builds
  `ScrollbarProxies` before `ScrollSync` and `NativeScrollInput`, so the copy into the proxy runs while
  the layout is still clean, before the draw that the engine's listener starts writes to the DOM.
- **A press on a proxy is a scrollbar press.** `StickyScrollStrategy#isScrollbarTarget` asks
  `Overlays#isScrollbarProxy`. Without it a thumb drag never turns on sticky mode, the spreader
  positioning the engine uses for every native scrollbar drag.
- **The frame's `box-shadow` comes from the stylesheet, never from the holder's computed style.** The
  theme frames the grid with an inset `box-shadow` on the holder, and a browser paints a scroll
  container's scrollbars ABOVE its own `box-shadow`. So wherever a classic bar runs, the inline-end and
  bottom frame (the inline-start one in RTL) were hidden, on develop too. The frame element takes the
  holder's box and `border-radius` and is clipped to the gutters (`resolveScrollbarFrameClip`, an
  L-shaped `clip-path`), so a selection outline on the grid's edge is never covered; it takes no
  pointer events. Its shadow is declared next to BOTH holder-frame rules in `_base.scss` (the
  `ht-slot-*-filled` one and the `htHasScrollX`/`htHasScrollY` one): core sets those root classes only
  after the draw this runs in, so a copy of the computed shadow read `none`. A surface that drops the
  holder's frame on purpose must drop this one in the same rule: the Filters "Filter by value" list
  (`_dropdown-menu.scss`) and the sheets bar menu (`_sheets-bar.scss`) do, and without it the list drew
  a 1px line that doubles the menu separator below it.
- **Copy the holder's computed `scrollbar-width` and thumb color onto each proxy, with a transparent
  track** (`resolveProxyScrollbarColor`), so a host rule on `.wtHolder` (a thinner bar, another thumb)
  shapes the proxy too and its bar keeps filling the gutter. The track is left to the proxy's
  background, which the fillers share. Firefox draws a classic track it colors itself with a 1px darker
  line and a 1px shadow along its content side (it derives them from the track color, alpha included),
  so with the track copied the line ran beside the bar only, stopped where the fillers began, and read
  as a border over the bar under the last row. Chromium draws nothing there either way (0 pixels
  differ). The split point is the first space outside parentheses, since each color can hold spaces;
  `auto` is kept as it is. A host track color on `.wtHolder` therefore reaches neither the proxy nor the
  fillers; `--ht-scrollbar-track-color` is the way to change it.
  A host `::-webkit-scrollbar` rule scoped to `.wtHolder` cannot be copied (a pseudo-element's style is
  not readable onto another element): the holder's gutter widens and the proxy's own bar keeps the
  theme's width. The proxy therefore carries the track color as its background, which its own bar
  normally covers whole; without it the holder's thumb showed through beside the proxy's (two thumbs,
  378–504 thumb-colored pixels in a 30px gutter). A page-wide `::-webkit-scrollbar` rule styles both
  bars alike, because the two carry the same rules at the same specificity. The proxy and the fillers
  paint the track color over `--ht-background-color`, as the holder's own track sits on its
  background, so a see-through track color in a custom theme still covers the holder's bar.
- **Destroy with `destroyWithOwnEventsOnly()`.** The engine's modules share one listener context, and
  `EventManager#destroy()` clears all of it, the scroll, wheel and mouse listeners of the other modules
  included.

The proxies carry `tabindex="-1"` (an empty scroll container is a tab stop in Chrome 127+) and every
added element `aria-hidden="true"`: the holder's own scroll range and the keyboard already cover what
they do.

Safari 18 (WebKit 18.2, the Safari and iOS floor in `browser-targets.js`) has no `scrollbar-color`:
`getComputedStyle(holder).scrollbarColor` is `undefined` there. The proxy copies the color only when the
engine returns a string, so the proxy keeps the default color on such an engine. Do not pass the computed
value to `resolveProxyScrollbarColor()` without that check: it reads `.length`, and the throw inside the
draw destroyed every grid with a header or a frozen band next to a scrolling edge. CI's WebKit supports
the property, so only the unit test (a computed style without `scrollbarColor`) catches it.

Testing traps:

- **Playwright launches Chromium with `--hide-scrollbars`**, which makes every gutter 0, so no proxy is
  ever created. The spec drops that flag (`ignoreDefaultArgs`). It simulates an overlay scrollbar with
  `.wtHolder, .htScrollbarTest { scrollbar-width: none !important; }` before the grid loads. Headless
  Firefox reads every gutter as 0 too, so the spec has no engine tag; check Firefox headed, with
  `firefoxUserPrefs: { 'ui.useOverlayScrollbars': 0 }` on macOS. The spec pins the transparent track
  through the computed `scrollbar-color`, because Chromium draws no track line to see.
- **A thumb drag alone cannot catch a broken drag guard.** While the user drags, the holder only echoes
  the proxy, and the echo check already skips that. The guard matters when the GRID scrolls during the
  drag (an API call, a resize), so the drag test scrolls the holder mid-drag. It counts the script's
  writes to the proxy: a property write, which the browser's own thumb scroll is not.
- **Wait for the offsets to stop moving before scrolling from script mid-drag.** The last pointer move
  lands a frame later. If the script scrolls first, that move is the user's and correctly scrolls the
  grid back (2 of 5 runs on horizon). And the thumb returns within about one pointer pixel's worth of
  scroll of where it was pressed, not exactly there (7–8px measured under load).

Pinned by `test/unit/overlay/scrollbarProxies.unit.ts` (the layout, the frame clip, and the class over
stub elements: both ledgers, the drag guard, no DOM read for a window-scrolled grid, destroy) and
`tests/e2e/scrollbar-proxies.spec.ts` (headers, frozen bands on all four sides, RTL, no gutter, window
scroll, the scroll range after rows are added, sync both ways, the wheel over a bar, a real thumb drag
that keeps the selection, the frame, the Filters list without it, a host rule that widens the holder's
bar alone (pixels sampled through a canvas, since the suite has no PNG decoder), hit tests, and the ARIA
attributes). The unit file's stub event manager shares one listener list, as the engine's context does,
so a `destroy()` that clears the neighbors' listeners fails there.

## Row recycling: a scroll keeps a row's TR

`render/rows.ts` rotates the TR elements on a scroll-driven draw by the band's offset delta (one
`DocumentFragment` move of the rows that left the band to the other end, in order), so a row that
stays in the band keeps its TR and its TDs, and the cell pass paints the entering rows into the
elements the leaving rows freed. The DOM order stays the band order, so `TR.rowIndex` and child
order still say which row an element holds; what changed is that an element now follows its row
across a scroll. Gated by `TableRenderer#isRowRecyclingAllowed()` = scroll-driven draw AND
`Viewport#allowsRowRecycling()` (element-scrolled on both axes, single-pass layout NOT required, so a
grid with merged cells recycles too), on the master and the inline-start clone only
(`recyclesRowsOnClone`, `table/drawCycle.ts`): the top and bottom clones and their corners hold the
frozen rows, which never scroll, and the bottom clone's band offset moves in renderable space on a
hide or trim, so they keep the stationary elements and the full band identity. The rotation also
needs the host's `renderEpoch` unchanged since the previous render (`TableRenderer#renderEpoch`,
recorded with the band): a renderable index names the same row only within one index-mapper state,
so after a mapping change with no render in between the rows are rebuilt in place — the host repaints
every cell then anyway. The host leaves a carried-over cell untouched
(`renderMode: 'onChange'`) only when the cell took the stable identity above, which a merged block's
cell never does. A `forceFullRender`
(`hot.render()`) enters as `draw(false)` and never rotates: it rebuilds the band in place, and the
stamps' coordinates then repaint every element whose row moved. The rotation is also skipped when no
row survives the move: the shift reaches the previous band's size in either direction (there are no
more elements to move; scrolling up past it ran the move out of elements once, a bot-review catch), or
the new band's size scrolling up. It is also skipped when the band is empty, and when the TBODY does
not hold exactly the previous band (something else touched it). A focused cell in a leaving row is detached with its row for the
duration of the move; Chromium blurs a removed element only at its next rendering step, by which
time the row is back, and for an engine that blurs at once the renderer gives the element the focus
back without scrolling, so the keyboard keeps reaching the grid either way. The restore runs after
the row pass has settled the TBODY (`#restoreFocus`, after `orderView.end()`), so the `focusin` it
fires sees every TR in place, and only while `document.hasFocus()`: `activeElement` stays set in a
blurred iframe, and refocusing it would pull the focus into the frame. The restore keeps the focus
WHERE it was, on an element about to show another row; it does not preserve what the element shows
(a TD outlives the paint, an embedded control only if its renderer updates it in place, as on a
stationary grid). A band that SHRINKS on the same draw (merged-cell grids, where the band is not
stabilized) drops the TRs past the new size in `start()`, leaving rows that wrapped to that end
included; the focused row's TR is swapped into the last surviving slot first, so the element stays in
the DOM and that slot's row repaints into it. Both reads cross shadow
boundaries: the focused element comes from `getDeepActiveElement()` (inside a shadow root
`document.activeElement` is the host), and "in the band" holds when the TBODY contains the element
or one of its `getShadowHostChain()` hosts (`contains()` stops at a web-component cell's shadow
root). The unit tests emulate an engine that blurs at once by wrapping the fragment the rotation
moves rows through; without that, jsdom keeps the focus like Chromium and the restore never runs.

Only rows that LEAVE the band wrap. A band that moves up and grows past its old end at the same time
(a refill re-pass in `table/drawCycle.ts`, or a recompute with non-uniform heights) keeps every tail
row's TR in place and gets fresh TRs for the front slots the leaving rows cannot fill; `start()`
counts them as part of the band. Without that, a row still in the band would hand its element (and a
live control in it) to an unrelated row. Pinned by the "moves up and grows" cases in
`test/unit/renderer/rowRecycling.unit.ts`.

Row mapping changes (hide, trim, move, sort) need nothing here. The rotation assumes one thing: the
TR at position `i` held renderable row `lastOffset + i` after the previous render, which every
render records. The host's paint stamps carry the visual index and the value, so a cell whose row
now maps elsewhere repaints whatever its TR held. Core's `onIndexMapperCacheUpdate` does set
`forceFullRender`, which enters as `draw(false)` and skips the rotation, but the recycling does not
depend on that; `tests/e2e/incremental-render.spec.ts` (the `mapping` scenario) interleaves
scroll-driven draws with hiding, moving, and sorting rows and checks the tables equal a full repaint.

While the band size is unchanged it is a move, not an insertion or removal, so the stationary-DOM
invariant (no structural mutation while scrolling, see the comment above `rows.render()` in
`tableRenderer.ts`) holds; a band that grows while it moves up obtains fresh TRs for the front slots
(above), which is the same growth `start()` would perform at the tail. Measured against a host
document of 30,000 nodes and three `:has()` rules (one anchored on the host nodes), style recalculation
stayed flat: 55 ms with the rows in place, 53 ms rotated, on an identical 2,702 ms of main-thread time;
the worst frame went from 210 ms to 100 ms. No `performance-tests/` scenario carries a host-page
`:has()` rule yet, so that number lives in the DEV-2892 research notes and the PR body, not in CI. The
row axis only; the column axis renders a contiguous band into stationary TDs as before.

What it buys, measured on the reporter's Angular grid (#13446, SVG-rich component cells, 65 rows by
7 columns, one 1,000 px scroll): under `renderMode: 'onChange'` the official Angular renderer's worst
frame went from 170 ms to 70 ms and its renderer calls per run from 3,108 to 462 (the cells that entered); a renderer
that caches per `td` (the pattern framework wrappers use) hits again for every row that stays,
which is what the rotation exists for.

Pinned by `test/unit/renderer/rowRecycling.unit.ts` (the rotation and its guards),
`test/unit/renderer/cellBand.unit.ts` (the two band forms, and that a carried-over element is
offered to the host with its own coordinates) and `tests/e2e/incremental-render.spec.ts` (paints on
a scroll down and up, element identity in the master and the frozen-columns clone, equality to a
full repaint, an open editor across a scroll).

## The row that holds the focus is never emptied or reused

A reader that follows the browser focus reads the focused cell again when its content changes. So the
row element of the focused cell keeps its cells whatever the band does (`render/persistedRow.ts`,
`TableRenderer#keepsFocusedRow`, on for the master and the inline-start clone):

- inside the band it is an ordinary row, and every other element moves around it;
- outside the band, on either side, it is a **persisted row**: the same element, the first or last
  child of the TBODY, with `htPersistedRow`, which takes it out of the table's flow (`planKeptRow()`).

It is released on the first render after the focus left it, never from a `focusout` listener: the
accessibility pass names its cells in `aria-owns` until the next pass runs, and a row removed between
two passes would leave an id that names nothing.

### The kept row and the one-tree row model

Whenever a column stands between the frozen ones, the grid row (`role="row"`, `aria-rowindex`) is the
`tr` of the master, the inline-start clone's `tr` of the same row is `role="presentation"`, and the
master row lists the clone's row headers and frozen cells before its own in `aria-owns` (see "A painted
element's accessibility attributes are reconciled"). The inline-start clone leads only when every column
is frozen at the start. The kept row keeps that model:

- **`reconcileAriaTree` stays the only writer of `aria-owns` and `aria-hidden`.** `Table#getTreeRows()`
  hands it the body rows with their grid rows when the TBODY holds more than the band (a kept row),
  because the pass otherwise maps `tbody.children[i]` to `rowFilter.renderedToSource(i)`. A second
  writer in the renderer would race the pass and leave an id that names a removed cell.
- **The kept row is kept grid-wide.** The focus is in one table, the grid row spans two. The draw cycle
  tells each table the source row that holds the focus in the other one
  (`TableRenderer#setFocusedRowKeeping(keeps, partnerFocusedRow)`, read from
  `RowsRenderer#getFocusedSourceRow()`), and each keeps its own row for that index exactly as if it
  held the focus. So the clone row whose row header the focused master row owns stays whole, and a
  focused row header keeps the master row that owns it.
- **Not covered: the inline-end clone (`fixedColumnsEnd`).** It keeps no row; it has no element for a
  kept row outside the band, so that row's end cells leave the tree until the row is rendered again.

### What a kept row changes for everything else

- **No selector may count rows.** The band's first and last row are not always the TBODY's first and
  last child, and a pseudo-class of the `nth` family (`:nth-child()`, `:nth-child(1 of …)`,
  `:first-of-type`) makes the browser restyle every sibling row on each insert or removal, in proportion
  to the rows the body holds. The renderer stamps `htBandFirstRow` and `htBandLastRow` when the first or
  last child is not a band row, and the stylesheets match
  `tr:first-child:where(:not(.htPersistedRow))` or `tr.htBandFirstRow`. A new first-row or last-row rule
  in any stylesheet takes that pair.
- **A band row is found through `Table#getBandRow(renderedIndex)` and counted with
  `getBandRowsCount()`, never through `TBODY.childNodes[i]` or `childElementCount`.** `getCell`, `getRow`,
  the oversized-row walks and the render-size probe do.
- **The kept row is read from the table that owns the body, never from the table that was asked.** The
  core calls the master's `getCoords()` for cells of every table, and the inline-start clone keeps a row
  too. `Table#getPersistedRowOf(body)` finds the owner; reading `this.tableRenderer.getPersistedRow()`
  for a clone's cell made every row header of the clone one row off while a row was kept before the band.
- **The range a table drew is its band.** `readDrawnRange()` (`overlay/ariaCells.ts`) takes the band's
  count and first row from `getTreeRows()` while a row is kept: `TBODY.children.length - 1` is then no
  band index, and a merged block that starts in the row after the band read as drawn.
- **A kept row does not outlive the index mapping.** Its source row is a renderable index of the epoch it
  was recorded in. On a draw with another `renderEpoch`, a row kept outside the band becomes a band
  element again, in the place it stands in (`RowsRenderer#absorbKeptRow`): it is not removed and not
  moved, because it holds the focus, and the draw paints every row in place, as it does for a row kept
  inside the band. Keeping it gave the
  focused cell an `aria-rowindex` and `getCoords()` of a row that moved (a row insert above it).
  `getFocusedSourceRow()` and the partner lookup answer nothing for a row kept in another epoch.
  The epoch is wider than the mapping: a data reload, a settings update and `markAllCellsChanged()`
  advance it too, and the renderer cannot tell them from a remap, so each of them ends the keeping. A
  comparison of a scrolled grid with its full repaint therefore starts with no cell focused
  (`IncrementalRenderPage.blurFocusedCell()`).
- **The order view sizes the band from the end of the TBODY, so a draw that keeps no row takes the
  surplus out itself, around the focused row** (`RowsRenderer#spareFocusedRow`). `OrderView#start()`
  removes `lastChild` until the TBODY holds the band, whichever element that is. A draw that plans
  around a kept row (`planKeptRow()`) leaves it nothing to remove. A draw in another `renderEpoch`, or
  over a TBODY that does not hold the previous band, plans nothing, and the focused row can stand at
  the end: a row kept after the band is the last child, and it was removed whenever the next band was
  smaller (a full draw after a wheel scroll renders fewer rows than the scroll draws did), so a row
  insert, a row removal, a sort, `loadData()` or `updateSettings({})` dropped the focus to `<body>`
  with the grid still listening. A band that shrinks dropped a focused band row the same way. Before
  the order view runs, the surplus now leaves from the end while the last element is not the focused
  row, and from the start after that; the focused row is not removed and not moved, and a row of the
  band is painted into it. The work runs only on a draw that found a focused row and could not keep
  it, so a scroll pays nothing. Do not give the focus back after the draw instead: a reader announces
  the cell again. A draw that renders no row still removes the focused row.

Pinned by `test/unit/renderer/persistedRow.unit.ts`, `focusedRowKeeping.unit.ts` and
`bandEdgeMarks.unit.ts`, the tree-rows cases of `test/unit/overlay/ariaCells.unit.ts`, and
`tests/e2e/focused-row-kept.spec.ts`.

## A painted element's accessibility attributes are reconciled, never stripped and rewritten

Every draw repaints recycled TD and TH elements, mostly with the attributes they already carry. The
renderers used to remove every `aria-*` and `role` attribute (a regex walk) and write the managed ones
again for a DOM that ended up identical. They now write only what differs, which cut the scripting time
of the `scroll-down` performance scenario by about 13% (DEV-4105):

- **Cells are brought to their start state before the renderer runs** (`prepareCellAriaAttributes` in
  `render/cells.ts`). Every attribute whose name contains `aria-` or `role` is removed (the old unanchored
  regexes, so a renderer's `data-role` still goes), except the cell's own `role`, `aria-colindex` and
  `aria-describedby`, which are then set to this draw's values with `tabindex`, each written only when it
  differs. A vertical scroll and a plain redraw write none of these; a horizontal scroll rewrites the two
  that follow the column, in place. An attribute the cell renderer adds itself (core's base renderer adds
  `aria-readonly` and `aria-invalid`) is still cleared and written again on every paint.
- **A cell renderer therefore starts from core's attributes**: `role="gridcell"`, `tabindex`,
  `aria-colindex` and `aria-describedby`, on a new element and a recycled one alike. Before, it started from
  none of them. Keep that state the same for both: when a fresh element and a recycled one reach the renderer
  in different states, a renderer that reads before it writes (`if (!TD.hasAttribute('role'))`, or appending
  to `aria-describedby`) gives output that depends on the element's paint history.
- **After the renderer** (`restoreCellAriaAttributes`), `role` and `aria-describedby` are written back only
  when the renderer removed them, so a renderer's own value wins; `aria-colindex` and `tabindex` are written
  when the renderer changed them, so core wins there, as before.
- **Headers** (`columnHeaders.ts`, `rowHeaders.ts`) write before their header renderers, so they use
  `syncAriaAttributes(element, attributes)` from `render/ariaAttributes.ts`: clear the rest, then write each
  one that differs. The object lists the attributes in the order a new element gets them.
- **`ariaTags: false` keeps nothing** (`NO_KEPT_ARIA_ATTRIBUTES`): every such attribute is cleared, as
  before.
- Do not reintroduce an unconditional strip-and-rewrite, and do not move the clearing pass after the
  renderer: an attribute the previous cell's renderer set must be gone before this cell's renderer runs.
- **A table section is a `rowgroup` only while it holds rows** (`giveRowGroupRole` and `dropRowGroupRole` in
  `render/ariaAttributes.ts`, called by `render/rows.ts` for the TBODY and `render/columnHeaderRows.ts` for
  the THEAD). Every clone has both sections and most leave one empty: the top clone's body without frozen top
  rows, a corner's body, a bottom clone's head. A `rowgroup` with no `row` is an invalid structure, read as an
  empty group and reported by axe as "needs review" (DEV-3652). The sections are reused across draws, so the
  role is removed when a section is drawn with no rows, and only a `rowgroup` role is removed: a role another
  module wrote on such a section stays. "Holds rows" means rows with a cell that stand for grid rows: in a grid
  that joins its tables into one tree, only the rows `isGridRowOfTable` names (see "The grid is one tree of
  rows" below). With a column between the frozen ones that is the master's TBODY (with or without row headers),
  and the inline-start clone's TBODY holds rows with cells and is still no `rowgroup`. A
  side clone that is turned off (`rowHeaders: false`, `fixedColumnsStart` or `fixedColumnsEnd` back to 0) is
  drawn one last time with the master's rows and none of its columns, and is never drawn again, so its rows
  stayed in the tree as rows with nothing in them; both renderers therefore key the section's role and each
  row's `row` role and `aria-rowindex` (`dropRowRole`) on `columnsToRender + rowHeadersCount > 0`. Pinned by
  `test/unit/renderer/rowGroupRole.unit.ts` and `tests/e2e/rowgroup-roles.spec.ts`.
- **The clones of the top band stand before the master table in the DOM** (`Overlay#insertClone` in
  `overlay/regions/_base.ts`, DEV-3652): start corner, top clone, end corner, master, then every other clone.
  The accessibility tree follows the DOM order, so a screen reader meets the column headers and the frozen
  top rows before the data. Nothing may reorder the tree from outside: an `aria-owns` on the grid's root that
  lists the row groups makes WebKit 18.2 expose no rows at all, and a row group that owns rows loses them
  there. Three rules. The paint order does not depend on the DOM order (each clone has its own `z-index`).
  No selector may assume a clone follows the master: `_base.scss` reaches the top clones by their own class,
  and they carry `emptyColumns` themselves (`TopOverlay#adjustHeaderBordersPosition`), also inside a rail.
  And a clone pinned under a window scroll enters its rail at its own slot, so the rail keeps the order.
  axe keeps reporting `aria-required-children` on the root: its reason is the holders' `tabindex`. Pinned by
  `tests/e2e/grid-tree-reading-order.spec.ts`.
- **The grid is one tree of rows for assistive technology** (`overlay/ariaCells.ts`, DEV-3652). A cell can be
  drawn by up to four tables (the master and the clones over it), and a grid row is spread over up to three
  (start clone, master, end clone). Two rules, both pure functions of the frozen layout:
  - *One copy of each cell is exposed*: the one in the table `resolveOwningOverlay` names, which is the copy
    the user sees and the one the focus manager focuses (`getCell(coords, true)` uses the same function, so
    the two cannot disagree and the focused copy is never hidden). Every other copy gets `aria-hidden`.
  - *One table row stands for each grid row* (`isGridRowOfTable`): the row of the table that draws the row's
    band (top, middle, bottom) and belongs to the leading column segment (`getLeadingSegment`: the
    master/top/bottom tables whenever a column lies between the frozen ones, else the start tables with row
    headers or frozen start columns, else the end tables). The master leads because Firefox builds its table
    model from the leading row's own children only: it ignores `aria-owns` on a row (any markup, tables or
    divs) and does not count the cells a row owns, so only the leading table's cells get a row and a column
    there, and the scrollable columns are the most of them. Do not drop `aria-owns` in Firefox: measured with
    NVDA, it then loses the row header's row and reads the body out of order.
    `render/rows.ts` and `render/columnHeaderRows.ts` give only that row the `row` role and its index, and
    only a section that holds such a row is a `rowgroup`. That row takes the cells the other tables own
    (`aria-owns`). A row that takes cells lists every exposed cell of the grid row in column order (the
    `BAND_TABLES` order, so the start clone's cells come before the leading master row's own), its own cells
    included: WebKit 18.2 drops the natural children of a row that owns others, and a list without them read 10
    of 13 cells there. A row that takes none has no list, and its cells get no id.
  Rules that come with it:
  - **`reconcileAriaTree` is the only writer of `aria-hidden` and of a row's `aria-owns`, and it runs after
    every table rendered** (`table/drawCycle.ts`, before `onDraw`), for every rendered row whatever the cell
    renderers painted. Do not move the hiding into the cell renderers: under `renderMode: 'onChange'` a cell
    keeps its paint while its owner changes (a row added under frozen bottom rows, a column frozen later).
  - **The renderers keep what the pass wrote.** They clear every `aria-*` on a painted element, so
    `isKeptForAriaTree` (`render/ariaAttributes.ts`) spares the pass's `aria-hidden`, and the column header
    renderer spares an id the pass gave (`hasAriaTreeId`); without that each paint would remove and the pass
    write again, on every draw. The pass records what it wrote in `WeakSet`/`WeakMap`s and writes only on a
    change or for a row a renderer attached again (next bullet), so a redraw and a scroll step that keeps
    every row element in place write nothing. An `aria-hidden` a cell renderer writes itself is not kept and
    not removed by the pass.
  - **In WebKit a list is written again, unchanged, when a renderer put its row or the row of a listed cell
    into a table again.** WebKit resolves `aria-owns` when the attribute is written, and it does not
    resolve it again for an element that left its place and came back, so the same string on a row that was
    moved names nothing for VoiceOver (the row headers and the corner went unread after a height moved the
    clones). **Only WebKit records and writes (`isSafari()` in `utils/attachedRows.ts`).** Chromium keeps
    every owned cell after a row rotation and after a clone move with no second write (read in its
    accessibility tree), and Firefox builds a row from the row's own children. Recording in every engine
    made each wheel step write `aria-owns` on every rotated row: 66 writes over 10 wheel steps on a
    2000-row grid with row headers, against 6 without the record. Do not take the engine condition off
    without the `scroll-down` numbers. WebKit still writes on a rotation: no reader run has shown whether
    a row that moved together with the rows of its listed cells needs it. The write is the same-task
    remove and set, not `rebuildOwnedElements`: the recorded VoiceOver with WebKit goldens read the row
    headers with it, and the two-frame rebuild would leave each rotated row without its cells for a frame
    on every scroll step. The renderers report each insert with `noteAttached()`
    (`utils/attachedRows.ts`: a `WeakSet` of rows; an inserted cell records its row), and `joinBandRows`
    takes the record of every table's row for a grid row (`takeAttached`). A recorded row makes the pass
    remove the attribute and set it again in the same step (`writeOwned(…, rewrite)`). No observer, no
    timer, and nothing per cell: a draw that inserts nothing records nothing and writes nothing. **The sites
    that report:** `OrderView#start()` and `#render()` (every row added to a section and every cell added to
    or replaced in a row, head rows included), and in `render/rows.ts` the rows a changed band adds (`#addRows`), the rows a scroll step rotates through the
    fragment (the rows that stay in place are not moved and are not reported), and the two rows the focused
    row swap moves. A move
    above the row level reports too: `OverlayRail#pin()` and `#release()` record every row of the clone
    (`noteAttachedRows()`, one walk of the clone's rows) when they really move it into or out of its rail,
    through `#moveClone`. A height set on a window-scrolled grid, or removed again, moves the `top`,
    `inline_start` and corner clones that way: no row or cell is inserted, the lists stay equal, and
    WebKit then read no corner and no row header. The draw cycle places the overlays
    (`placeFixedOverlays`) after the accessibility pass, so it asks `Overlays#takeMovedClones()` right
    after and, in WebKit, runs `reconcileAriaTree` once more in the same draw when a clone moved; without that the
    lists waited for the next draw, which nothing schedules. A re-pin that moves nothing records nothing
    and asks for no second pass, so the draws of a window-scrolled grid still write no `aria-owns`. **The sites that do not report:** the clone
    factory (`Overlay#makeClone` and `#insertClone` run once, in the overlay's constructor, with an empty
    table, and never move the master), the wrappers `table/domScaffold.ts` builds around a table at
    construction, the measuring probes (`masterTable.ts`, `rootWidthBound.ts`), and the scrollbar proxies
    and the clearance filler, which hold no table row; and anything outside the renderers that moves a
    row or a cell (a cell renderer, a plugin). A new insert of a row or a cell in a renderer calls
    `noteAttached()`, and a new move of a clone or of any ancestor of table rows calls `noteAttachedRows()`.
    Pinned by `test/unit/utils/attachedRows.unit.ts`, the "rows of a clone it moves" block of
    `test/unit/overlay/overlayRail.unit.ts`, the "a row or a cell that a renderer
    attached again" block of `test/unit/overlay/ariaCells.unit.ts` and
    `tests/e2e/grid-tree-owned-list-rewrite.spec.ts`, which runs on the three engines and pins both sides:
    no list written again on a wheel in Chromium and Firefox, every attached row's list written again in
    WebKit. A unit test of this path sets WebKit's browser meta first (`setBrowserMeta`), or it records
    nothing.
  - **A cell's id belongs to the element.** A cell another table's row lists gets `${guid}-cell-<n>` once and
    keeps it while the element lives, so a recycled element reaches its renderer with that id and a new one
    without: the one exception to "a new and a recycled element start equal". An id a renderer wrote is kept
    and used only while it names that copy (`getElementById` on the copy's root returns it): a renderer paints
    every copy of a cell, the copies share its id, and `aria-owns` would resolve it to the first in the
    document, the master's hidden copy. A later copy gets the pass's own id instead. Row elements that rotate
    together keep their pairing, so a vertical scroll rewrites no list.
  - **WebKit keeps the order of a list that changed in place, so such a list is taken off for a frame.** A
    cell added in front of the ones a row already owned (a row header column turned on at run time, as
    `rowSelection` through `updateSettings()` does) went to the end of the row, and a cell whose accessibility
    object was rebuilt (`rebuildAccessibilityObject`, the in-place announcement of a toggled row checkbox) did
    too, so VoiceOver read "A1 column 1" for the first cell after two row headers (measured with VoiceOver in
    WebKit 26.5). Writing the list again in the same task changes nothing: WebKit handles only its last value.
    `rebuildOwnedElements` (`helpers/a11y.ts`) takes the list off in the next frame and writes it back in the
    frame after; `writeOwned` asks for it when a list changed other than at its end (an appended column keeps
    its order), `rebuildAccessibilityObject` for the row that owns the rebuilt element, and `dropOwned`
    cancels it. A test that reads `aria-owns` right after such a change reads the new list; one that polls
    across frames can see it missing for one frame.
  - **A draw that changed nothing costs a compare per row.** Each row keeps the cells it was given and the ids
    they were listed under (`ownedByRow`), so the pass compares elements and ids and builds a list only on a
    mismatch; and a cell's `style` is read only when it has
    a `style` attribute (reading `style` on a pooled cell creates a declaration that lives with it). The layout
    (`readAriaTreeLayout`, which runs hooks and walks the index mappers in core) is read once per master draw
    that renders cells, into `Overlays#ariaTreeLayout`, and the master's and the clones' row renderers and the
    pass all read that copy (`TableRenderer#setAriaTreeLayout`). The host reads the same tables the pass joins
    through `Overlays#getTables()`.
  - **Merged cells**: a block that crosses a freeze line is drawn in slices, and a slice can be a plain 1 by 1
    cell. The pass asks the host for the block (`onModifyGetCellCoords`, source `meta`) and judges every cell of
    the block by its first cell, so the block is one cell in the row it starts in, as long as the table that
    owns the first cell draws some part of the block. When it draws none (a block that starts in rows scrolled
    out of the master and reaches into the frozen bottom rows), the slice on screen is the only copy, and it is
    judged as a cell of its own. The host is asked
    only when a body draws a spanning cell of its own (`:scope > tr > td[rowspan]`, and the same for `colspan`):
    one question per cell per draw is a cost a grid without merged cells does not pay, and a table a renderer
    drew inside a cell (a nested grid with merged cells) is no merged cell of this grid. Each cell is asked once
    in a pass (`readBlock`, a map in the pass's context), because up to four tables draw a frozen cell and each
    answer runs the host's index translations and the `modifyGetCellCoords` hook.
  - **A header that spans columns across a freeze line** (a nested header) is drawn in parts too: each of the
    three top tables draws the columns of it that the table renders, as a header cell of its own. One drawn
    part stands for the header and every other part is a covered copy. The parts cannot be told from the DOM:
    a part one column wide carries no `colspan`, and a part that starts where a table's columns start looks
    like a header of its own. So `readHeaderSpans` asks the host where the header over each drawn head cell
    starts, through the `hasColumnHeaderStarts` and `columnHeaderStart` settings. Handsontable answers them
    from `TableView#setColumnHeaderStartResolver()`, which NestedHeaders registers in `onGridReady()`
    (`findLeftMostColumnIndex`) and removes in `disablePlugin()`. The cells that share a start are one header.
    Do not answer through a public hook: every listener of the hook would run with it, for every header cell
    on every render (`__tests__/hooks/beforeHighlightingColumnHeader.spec.js` counts the calls). Five rules:
    - **The widest part stands for the header, not the one whose table owns its first column.** Chromium
      places a row's cells one after another, each over its own `colspan` (`tableCellColumnIndex` in
      `chrome://accessibility`), and ignores `aria-colspan` on a native `th`. NestedHeaders clamps the frozen
      start corner's part to the frozen columns, so exposing that part put every later header of the row on
      the wrong column: with two columns frozen on each side, `NH7` over column H landed on column D. The top
      table draws the same header as wide as it renders it. Ties go to the part whose table owns its first
      column, then to the first in column order.
    - **The focus goes to the exposed part.** NestedHeaders focuses the topmost copy of the header's first
      column (`modifyFocusedElement`), which can be the hidden corner part, so `FocusGridManager` hands a `th`
      to `getExposedCopy()` before it focuses it, and `#announceChangeInPlace()` compares through it too.
      `getExposedCopy()` returns the element itself for every body cell, whose exposed copy is the topmost one.
    - **Each header cell is asked once in a pass**, and only when the host has a resolver
      (`hasColumnHeaderStarts`). A host that answers nothing (a Walkontable used on its own) gets the plain
      ownership rule.
    - **A scrolled-out part is not covered.** When the header's first columns are scrolled out under the
      frozen start columns, no single part spans every rendered column of it, so the row can still be off by
      the columns the other parts draw. Native `colspan` is the only lever, and changing it changes the layout.
    - **Pinned by** the nested-header cases of `test/unit/overlay/ariaCells.unit.ts` and, in
      `tests/e2e/grid-tree-rows.spec.ts`, `FrozenEdgesPage#misplacedCells()` (each cell's place counted the way
      Chromium counts it, against its `aria-colindex`) and the focus case. A check of names alone passes on
      the clamped part.
  - **The performance suite runs with the browser's accessibility engine off, so it does not see what
    `aria-owns` costs a screen reader user.** The cost is in the row rotation (`RowsRenderer#recycleRows`):
    a moved `tr` that owns cells, or whose cells are owned, makes the browser resolve every owned id again,
    and it grows with the ids a row lists. Measure with `--force-renderer-accessibility` before changing how
    many ids a row lists or how rows move. Do not turn the rotation off for a joined grid: a page cannot tell
    whether a screen reader runs, so every grid would pay for it.
  - **Hidden by the stylesheet, not by the pass**: the master's head, the side clones' heads and the master's
    own row headers (`visibility: hidden`) are left alone.
  - **No instance id, no single tree**: `readAriaTreeLayout` answers `null` without `ariaTags` or without the
    `guid` setting (a Walkontable used on its own), and every table then keeps its own rows as before.
  - Read in the trees of Chromium 131, Firefox 132 and WebKit 18.2 (rows whole, headers first). WebKit's tree
    API gives no cell names, so the order of the cells in a row there, and what VoiceOver says, is the screen
    reader lanes' to judge.
  - **A row that does not stand for a grid row is presentational** (`dropRowRole`, `role="presentation"`), not
    role-less: Firefox 132 exposed a role-less `tr` whose cells another row owns as a row with nothing in it
    (five on a grid with frozen rows on both edges). Never hide such a row or its section with `aria-hidden`
    instead: WebKit 18.2 closes the page when a hidden row or row group holds cells another row owns. That is
    also why axe's `aria-required-children` on the root stays in the baseline: axe does not follow `aria-owns`
    out of a presentational row, so it counts those cells as children of the grid, and the one shape that
    satisfies it (the rows kept as `row` inside a hidden `rowgroup`, plus no `tabindex` on the holders) is the
    shape WebKit cannot take. Chromium, Firefox and WebKit build the rows correctly.
  - **The focus never stays on a hidden copy.** A change of the frozen layout can hide the copy that holds the
    focus. The host moves the focus to the copy the selection names (`FocusGridManager#refocusHiddenCopy` in
    core, after each render). It resolves the cell from the focused element first, because
    `modifyFocusedElement` can put the focus on a control inside the cell, and with no selection (the cell kept
    the focus after `deselectCell()`) the focus leaves the cell.
  Pinned by `test/unit/overlay/ariaCells.unit.ts`, `test/unit/renderer/ariaTreeHiddenKept.unit.ts` (the
  renderers keep the pass's `aria-hidden` across a repaint and clear any other), `tests/e2e/grid-tree-rows.spec.ts`
  (the tree read through CDP: every row whole, every cell once, no empty row, no cell outside a row, the
  keyboard never on a hidden copy) and the legacy `src/__tests__/a11y/rows.spec.js`.

**The strip had a side effect a screen reader depended on, and it is now asked for on purpose (DEV-4151).**
Removing and re-adding a cell's `role` makes the browser build a new accessibility object for it. That is what
made VoiceOver with WebKit and NVDA with Firefox read a focused cell again when it changed in place, or read a
cell the focus jumped to as a move, with its column and row. An attribute that keeps its value does neither: the
reader keeps the object of the cell the recycled element showed before and says nothing (checkbox toggles, async
values, `Ctrl+ArrowDown` to a row the grid renders only then). The rebuild is
`rebuildAccessibilityObject()` (`helpers/a11y.ts`), asked for in three places, each for the cells that need it:

- **A focus move onto a data cell** (`FocusGridManager#announceCellFocus`, `focusManager/grid.ts`): the cell's
  `role` is rebuilt right before `focus()`, unless the cell holds the focus already, and the cell's state is
  recorded (`rememberAnnouncedCell()`). A column header only gets the record. This is the case the old strip
  covered for the cell about to take the focus. The rebuild runs for the root grid only: the lists and menus the
  editors build are grids of their own, a reader reaches their options through the editor that keeps the focus,
  and a rebuilt option lost the speech of the list (autocomplete and dropdown arrow keys, the intl date editor).
  Those grids still record the cell, so a checkbox toggled in a menu list is read again.
  - **Safari gets no rebuild on this path (`isSafari()`, DEV-4345).** WebKit drops the accessibility object of
    an element whose `role` is removed at once and attaches the new one in a later task
    (`AXObjectCache::handleRoleChanged`), so a `focus()` in the same task lands on an object VoiceOver does not
    know yet: Safari 27 said nothing on Tab into the grid and on every arrow key. Measured on a page with no
    Handsontable: the rewrite and the focus in one task are silent, also with a forced layout or a microtask
    in between; the focus in a later task, or a rewrite done well before it, reads. Without the rebuild Safari
    27 reads a cell move on its own, also onto a recycled element and after `Cmd+ArrowDown`. The other
    engines keep the rebuild: without it NVDA with Firefox read `virtualization-reading` one row low in two
    of three runs and said "not selected … selected" on `Ctrl+ArrowUp` onto a recycled row. **Do not move the
    rebuild behind the focus instead:** a rewrite one task after the focus left one of five moves silent in
    Safari 27. No lane shows the silence: `vo-webkit` runs Playwright's WebKit 26.5, where the rewrite before
    the focus reads. That lane counts as Safari too, so it gets no rebuild and says nothing on Shift+Tab back
    onto a cell (`license-missing-features`, `shift-tab-to-grid`), as before DEV-4151, and its `status` report
    counts that step as a regression. The real Safari 27.2 reads the same move without the rebuild ("City Oslo
    column 3, row 1"), as 19.0.0 does, and says nothing with it.
  - **The gate has no version, on purpose.** Every Safari gets no rebuild: older versions, iOS, and the other
    browsers on iOS, which are WebKit too. Only Safari 27.2 on macOS is measured, and the version the silence
    starts at is not known, so a version gate would leave a Safari between the lane's 26.5 and 27.2 on the
    path that goes silent. Without the rebuild Safari takes the path 19.0.0 shipped with. What an older
    Safari loses is what the rebuild added after 19.0.0, such as the lane's Shift+Tab step.
  - **`Cmd+ArrowDown` goes through this path too, not through the change in place:** the jump moves the focus
    to another element, so in Safari it writes no `role` (pinned by the Safari case of the spec), and Safari
    27.2 reads the cell it lands on.
  - **Two other paths can still rewrite the `role` of a cell in the task that focuses it, in Safari too**:
    the header count rebuild below (`updateSettings({ rowHeaders: true })`, then `selectCell()`), and a
    renderer that sets a `role` of its own on a cell whose value changed (`setDataAtCell()`, then
    `selectCell()`). An arrow key and `selectCell()` alone write none. Not measured in Safari 27.
- **The focused cell or header changes in place, or the grid draws the selected cell into it**
  (`FocusGridManager#announceChangeInPlace`, `focusManager/grid.ts`, on `afterRender`): when the element that holds
  the focus is the cell the selection points at (`getCell()` of the highlight, not the `current` class, which a grid
  with `disableVisualSelection` never gets), `hasCellChangedSinceAnnounced()` compares it with the record. The record holds
  what the cell showed and where it was (`readCellAnnouncementSignature()`: markup, form control state, `aria-*`
  attributes) when it took the focus, not what it showed before this draw, because the browser can change the
  state before the draw (a checkbox flipped by Space). A different signature, row or column rebuilds it. The
  selection check is what keeps a scroll quiet: a wheel scroll with the selection fixed recycles the focused
  element for rows the user is not on, and the old paint-time check rebuilt it for each of them. A jump to a row the
  grid renders only then (`Ctrl+ArrowDown`) draws the selected cell into the element that keeps the focus, so the
  row in the record is what tells it from a repeated paint, and the readers read the cell as a move. The coordinates are the
  selection's highlight, never `getCoords()`: looking an element up fires the public `modifyGetCoordsElement` hook,
  which a legacy spec counts. Only the one focused element is looked at. An element whose markup changes on every paint (a
  generated id, an animated bar) reads as changed on every draw, so such a cell is read again each time.
- **The offsets that position the cells change** (`#hasPositionOffsetChanged` in `render/cells.ts`, and the same
  question for the column header count in `render/rows.ts`): when the number of row headers or column headers
  changes, every painted cell, and every row for a change of the column headers, is rebuilt once, so a reader that
  learned the old positions counts again (NVDA with Firefox read the first rows of a grid that got column headers
  one row too low, and the cells alone were not enough: a row keeps the position the reader cached for it). A grid
  with `renderMode: 'onChange'` is covered by the same test.

Do not make any of these unconditional: the cost of the strip was the reason it went. The rebuild does not reach
NVDA or VoiceOver with Chromium, which were silent on these steps before DEV-4105 too (DEV-4004 and DEV-4011).
The readers' speech is not testable in Chromium: the specs pin the mechanism (a `MutationObserver` on `role`), and
the `Screen reader nightly` lanes (`vo-webkit`, `nvda-firefox`) show whether the reader says it.

Pinned by `test/unit/renderer/ariaAttributes.unit.ts`, `test/unit/renderer/cellsAnnounce.unit.ts` (the header counts), `helpers/__tests__/a11y.unit.ts`,
`focusManager/__tests__/grid.unit.ts` and `tests/e2e/cell-aria-recycle.spec.ts`: a TD that
showed a custom-rendered row and then a plain one ends with the default attributes only, a renderer starts
from the same attributes on a new and a recycled element, a redraw plus a vertical scroll write no
accessibility attribute on an element that already holds it (a `MutationObserver`, with a horizontal scroll
as the positive control), and the three rebuilds above happen once, for the cell that needs them.

## The corner header is a plain `gridcell` with no name of its own

The column header row's cells above the row headers (one per row-header column, in every overlay that draws
them) get `role="gridcell"`, `aria-colindex` and `tabindex` from `getCornerAriaAttributes` in
`render/columnHeaders.ts`, and nothing else: no `aria-label`, no `scope`, no `id`. They are not column headers
(a `columnheader` there would be counted as one), and they have no action of their own to name.

- **A control rendered into the corner names itself.** RowSelection puts its "select all" checkbox there, with
  its own translated `aria-label` and `aria-checked`. A label on the cell would replace the name the cell takes
  from that content, so a screen reader would announce the cell's label instead of the checkbox. The cell
  used to carry `role="gridcell button"` and an English `aria-label="Select whole grid"`, which did exactly that.
- **A recycled header needs no extra removal.** `syncAriaAttributes` clears every `aria-*` and `role` attribute
  the kept set does not hold before it writes, so a TH that was a corner with a label, or a column header, sheds
  what it carried on the next draw. `scope` and `id` are not in that clearing pass and are removed explicitly
  (`writeColumnHeaderAriaAttributes`).

Pinned by `tests/e2e/corner-header-role.spec.ts` (every overlay's copy, the RowSelection checkbox as the cell's
name, `ariaTags: false`, and row selection toggled on and off) and `src/__tests__/a11y/headers.spec.js`.

## A data cell names its column header through `aria-describedby`, and the owner is per column

So a screen reader announces the header with the cell ("Position, C1", not "C1"), `render/cells.ts`
sets `aria-describedby` on each data cell to `` `${guid}-colheader-${sourceColumnIndex}` `` and
`render/columnHeaders.ts` stamps that `id` on the matching header (DEV-29). `guid` is the core
instance's id, threaded in as a wtSetting (`tableView.ts` → `defaults.ts`), so the id is unique when
several grids share a page; keyed by the rendered (renderable) column index, so it survives horizontal
scroll and pooled-node reuse. The id-prefix builder, the ownership predicate, and the grid-wide header
test live together on `TableRenderer` (`getAriaColumnHeaderIdPrefix`, `ownsAriaColumnHeaderId`,
`hasColumnHeaders`); the prefix is draw-constant and both renderers hoist it out of their per-element
loop, appending the column index per element.

**On Windows, in a grid that joins its tables into one tree, only a cell another table's row takes writes the
reference** (DEV-3652). A cell of the table whose row is the grid row (`isGridRowOfTable`: the master's row, or the top
or bottom clone's for a frozen row) is a natural child of that row, so the browser gives it its column header from the
table model. The readers split on that: NVDA reads the header from the table and the reference again ("34 age row 2 age
column 3", on Firefox and Chromium), while VoiceOver reads the header from the reference only (without it, about 185
steps per VoiceOver lane lost the header, run 49603880967). NVDA and JAWS run on Windows and VoiceOver on macOS and iOS,
so `isWindowsOS()` gates it; do not drop the gate to "fix" one reader, it breaks the other. A cell of a frozen column,
which the grid row takes through `aria-owns`, keeps the reference on every platform: Firefox ignores `aria-owns` on a
row and places such a cell in no column. A hidden copy of a cell may carry the reference too; it is `aria-hidden`, so
nothing reads it. Pinned by the column header reference cases of `tests/e2e/grid-tree-rows.spec.ts` (default platform
and `navigator.platform` set to `Win32`) and `src/__tests__/a11y/cells.spec.js`.

A cell may also point at a description element (`utils/cellDescription/AGENTS.md`): the cell painter appends a reference that starts
with `CELL_DESCRIPTION_ID_PREFIX` after this one, once the renderer ran. `prepareCellAriaAttributes` keeps such a value
(`isKeptDescribedBy()` in `render/ariaAttributes.ts`: the cell's own header reference, then only description references) instead of
resetting it to the header, which cost two writes per described cell per paint. A value with any other reference, or the header of
another column, is reset as before.

Four things are load-bearing, and each was a bug first:

- **No single overlay owns every column header.** The master renders a contiguous band and does **not**
  render the frozen (inline-start) columns once scrolled past column 0; those headers live only in the
  inline-start overlay (and the top corner). So ownership is per column: a frozen column
  (`sourceColumnIndex < fixedColumnsStart`, in the renderable space Walkontable already works in) is
  owned by the `inline_start` overlay, every other column by the `master`. The sticky clones (`top`,
  `bottom`, the corners) are duplicate copies and never stamp an id. The master also renders the frozen
  columns at horizontal offset 0, so it must **decline** them there or two elements carry the same id.
  The invariant to hold: every rendered data cell's `aria-describedby` resolves to exactly one element.
- **The cell gate is grid-wide, not this table's `columnHeadersCount`.** A bottom clone renders no
  header row, so its own count is `0` while the grid has headers its cells must still reference — read
  `hasColumnHeaders()` (from the grid-level `columnHeaders` setting), not the per-table count.
- **`id` is not covered by the `aria-*`/`role` clearing pass, so `render/columnHeaders.ts` handles it
  explicitly each paint**: written when the header owns an id and differs, removed otherwise. Header nodes
  are pooled and reused across draws; without that a header that stops owning an id (scrolled to a
  different column, or a corner cell reused as a header) keeps a stale id a data cell points at.
- **A renderer spec's `TableRendererMock` must provide `hasColumnHeaders`, `ownsAriaColumnHeaderId`,
  and `getAriaColumnHeaderIdPrefix`** (same reason the mock must provide `shouldPaintCell`). The
  no-column-header path is inert without a `guid`, so a standalone Walkontable host that sets none
  behaves exactly as before.

Two v1 limitations, both of which degrade to the pre-DEV-29 behavior for the affected column (the
cell's `aria-describedby` resolves to nothing, so the header is not announced — no worse than before,
never a duplicate or a wrong header):

- **A custom `columnHeaders` renderer that assigns its own `TH.id` clobbers the stamped id.** It runs
  (`columnHeaderFunctions[...]`) after the stamp, so that column's cells then dangle. Setting a DOM
  `id` on a header is rare; a future revision could re-stamp after the header function if it matters.
- **A colspan on the *leaf* header row (nested headers).** The stamp assumes the leaf row is 1:1 with
  columns; a leaf colspan makes the continuation columns' ids land on `hiddenHeader` (`display:none`)
  THs, which assistive tech ignores. Colspans on higher (group) rows are fine — those rows are not the
  leaf and are never stamped. Group-label announcement is a deliberate v1 scope-out.

## The engine decides for itself when the overlays need resizing — never ask it from outside

`Overlays#adjustElementsSize()` writes the hider's size and re-sizes the three region overlays. It is
**not** something core or a plugin should call. The engine runs it on the draw where the geometry it
would write differs from the geometry it last wrote, and on no other draw.

The gate is `Overlays#currentLayoutSignature()`. It joins the size the write itself would produce
(`SpreaderSize#getProposedHiderSize()`) with the workspace box and its scrollbars (off the
`LayoutSnapshot` the draw already resolved), the three `shouldRender*Overlay` settings, the frozen
counts, and the frozen extents. Those extra terms are **not** there for the overlay roots — the three
region overlays re-size themselves on every master draw, because `placeFixedOverlays` calls each
region's `resetFixedPosition()` outside the render gate and each of those ends in its own
`adjustElementsSize()`. They are there for the two things this writer does that nothing else repeats:
`ScrollbarVisibility#notifyResized()` and `Overlays#syncScrollbarTrackBands()`, both decided by the
scrollport box, the scrollbar state, which clones render, and how deep the frozen regions reach. Drop
them and the scrollbar bands stop following a container resize.

`adjustElementsSize()` records the signature **after** it writes, so a write that changes one of its
own terms does not re-fire on the next draw, and so the paths that reach the writer directly
(`markOversizedRows`, the `skipRender` path of the draw cycle — the one master draw that never
reaches `refresh()` — the bottom clone's draw, and `refreshColumnHeaderHeights`) cannot leave it
stale. It also hands back the size it wrote, which the signature reuses: a resizing draw then walks
the columns twice rather than three times.

Two rules follow, and both have cost real bugs:

- **Never gate a resize on a measurement of the spreader.** That is what the engine did until DEV-19,
  and it is blind on both axes: `.handsontable .wtSpreader` is `width: 0` in the stylesheet, so
  `clientWidth` is always 0 and can never report a width change; and `height: auto` measures the
  rendered band, which on a virtualized grid moves independently of the total. Measured on a
  500 × 40 grid: hiding columns moved the hider from 1161px to 3650px and the spreader-measuring
  gate still answered `false`; dropping 300 rows to 60 moved it from 8730px to 1770px, also
  `false`. That blindness is why 30 call sites across core and the plugins used to force the resize
  by hand.
- **The gate must ask the writer what it would write, not recompute it.** `getProposedHiderSize()`
  exists for exactly that. A gate built on a separate approximation drifts from the writer, and every
  drift is either a missed resize (overlays out of step) or a wasted one. In particular it must keep
  using the **live** column walk — see the `stretchH` note under Performance, where caching the column
  sum freezes the stretch cycle.

`TableView#adjustElementsSize()` survives as legacy because it is reachable as
`hot.view.adjustElementsSize()`. Its contract moved: it used to schedule a resize for the next render,
and it now forwards to `Overlays#adjustElementsSizeIfNeeded()` — the engine's own gate — so it resizes
straight away if the geometry really differs and costs nothing if it does not. `flush = true` skips the
gate and resizes unconditionally. No plugin and no core path calls either form; a handful of specs
still do, deliberately, to pin that the escape hatch keeps working
(`__tests__/core/resumeRender.spec.js`, `__tests__/settings/fixedRowsTop.spec.js`,
`__tests__/settings/fixedColumnsStart.spec.js`). `tests/e2e/walkontable/overlay-self-resize.spec.ts` asserts that
none of the deleted plugin paths ask for a resize on its fixture.

## The selection pass measures every border, then paints them (DEV-3459)

`SelectionManager#render` collects `[border, corners]` for every selection layer, then calls `Border#measure()` on all of them and `Border#paint()` on all of them. `Border#appear()` is only `paint(corners, measure(corners))`, kept for direct callers. The split exists because a style write between two geometry reads makes the browser lay the table out again. With 2,100 custom borders, each visible border read cell geometry right after the previous one wrote its edges: about 180 forced layouts per scroll draw (18 ms of layout per frame, 61% of scroll time in `offset()`), and 31 FPS against 60 for the same grid without borders. After the split it is about 1 layout per draw (318 layouts over 388 frames, against ~22,400 over 126 frames before).

- **`measure()` never writes.** Not a style, not a class, not `disappear()`: where `appear()` used to hide the border and return, `measure()` returns `null` and `paint()` hides it. One write in the measure pass puts the thrash back for every border after it. Read computed-style numbers inside `measure()` too, never keep the live declaration for `paint()`.
- **`paint()` reads no layout for a plain edge.** `drawFrozenBoundaryEdge()` (which also makes `measure()` wasted work for those borders), the fill handle corner (`cornerVisible`, and `isCellEndWithinHolder` in the `top` overlay) and the move zone still read geometry after writes, which is fine for the few selection borders that use them. Core custom borders use none of them. A new feature that adds a geometry read to the paint path of every border brings the cost back, so measure it in `measure()` and carry the number in `BorderMeasurement`.
- **`beforeDrawBorders` listeners run before the measure pass, not just before their own border.** The hook gets a fresh visual-index copy of the corners (`tableView.ts` `onBeforeDrawBorders`), and Walkontable ignores what it returns, so a listener cannot change what is drawn. A listener that reads DOM state of other borders now sees none of this pass painted.
- **The mobile selection handles clamp to the table size**, so `measure()` reads `wtTable.getWidth()/getHeight()` when a border owns handles (phones and iPad create them for every border) and `paint()` takes the numbers from the measurement.
- Pinned by `tests/e2e/custom-borders-scroll-layout.spec.ts`, which counts Chromium `LayoutCount` per scroll draw against the same grid without borders.

## Known Tech Debt

- The DAO layer has been replaced by constructor injection + the `wire.ts` composition root (see the DI section above) — do not reintroduce DAO getters or `wot`-god-object passing.
- Filter objects are recreated instead of updated
- Overlays still reach the master through `this.wot.wtTable`/`.wtViewport`/`.wtOverlays` in their hot-path methods (the deep `wot` decoupling is deferred; the `Clone` is a second Walkontable instance holding a handle to the master)
- See `handsontable/src/3rdparty/walkontable/.ai/CONCERNS.md` for full list

## Performance

- Batch scroll events with requestAnimationFrame
- Never `arr.push(...largeArray)` with 10k+ elements
- Reuse DOM elements, minimize layout thrashing
- **Row-height sums go through `Viewport#sumRowHeights`** (prefix-sum `PositionCache`, O(1)) — never add a new per-row summation loop. Two constraints it encodes: (1) the first rendered visible row reports a +1px border-top compensation (`StylesHandler#getDefaultRowHeight`, AutoRowSize), so `sumRowHeights` re-reads the build-time and current first-rendered rows live (`PositionCache#onBuildFn` records the build-time row) — bypassing this breaks totals by exactly 1px (AutoRowSize/Pagination specs catch it). (2) **Column-width sums must stay live walks** (`sumCellSizes` in `inlineStartOverlay`, `sumColumnWidths` in `workspaceSize`): stretched widths (`stretchH`) derive from the workspace width, which derives from the column sum — caching would freeze that cycle inside a draw (Core_init display-none and StretchColumns window-mode specs catch it). Across draws the cache is kept honest by its producers: the four `modifyColWidth` producers that own a widths map — `StretchColumns`, `ManualColumnResize`, `AutoColumnSize`, `NestedHeaders` (its ghost table, in `buildWidthsMap()` and `clear()`) — call `view.invalidateColumnWidthCache()` when the map changes, `HiddenColumns` rides on the `hiddenIndexesChanged` invalidation, and `gatherLayoutInput` relies on that (a per-column cell-meta `width` is not covered — the DEV-2902 follow-up) when it reads `columnWidthCache.getTotalSize()` for the layout snapshot (DEV-2902: with the stretch producer missing, the snapshot predicted phantom scrollbars after every container resize and the top overlay clipped the last header).

## Testing

Separate test runner - do NOT mix with main E2E tests:
`npm run test:walkontable --prefix handsontable`

Tests in: `src/3rdparty/walkontable/test/`

New engine coverage is Playwright: `tests/e2e/walkontable/*.spec.ts`, page objects in
`tests/fixtures/pages/walkontable/`. The Jasmine specs here may be edited, not added to.

For detailed guidance: use skills `walkontable-dev`, `walkontable-testing`

## MCP Tools: code-review-graph

A Tree-sitter knowledge graph (28k+ nodes, 419k+ edges) pre-built over the full codebase. Provides structured, function-level results for cross-file queries that would otherwise require many Grep+Read round-trips.

**Prerequisite:** `pipx` must be installed. The MCP server starts automatically via `pipx run` on first use (one-time ~10s PyPI download, then cached). Rebuild after switching branches: `pipx run code-review-graph==2.3.6 build`.

**Maintainer note:** the pinned version `2.3.6` appears in `.mcp.json`, `.cursor/mcp.json`, the two hook commands in `.claude/settings.json`, `.ai/MCP.md`, `.claude/skills/code-graph/SKILL.md`, and the guidance below. Bumping requires updating all locations in sync.

### First-call protocol - load schema before grep

In Claude Code, graph MCP tools are **deferred** at session start; their schemas are not loaded. Calling them directly fails with `InputValidationError`. The sequence is always:

1. `ToolSearch` with `query: "select:mcp__code-review-graph__query_graph_tool"` to load the schema (comma-separate names to load several in one call).
2. Call `mcp__code-review-graph__query_graph_tool` with `pattern` and `detail_level: "minimal"`.

Agents without deferred tool loading (e.g. Cursor) skip step 1 — the graph tools are callable directly.

If you reach for `grep -r "from.*foo"`, `grep -rn` for a symbol, or repeated `Read` calls to answer a cross-file question, **stop and load the graph tool first.** Grep produces 2-6x more tokens, lacks structural context, and misses dynamic dispatch.

### Trigger phrases - these mean "use the graph"

The first tool call should be `ToolSearch` for the graph schema whenever the user asks any of: "dependency chain", "who calls X", "callers of X", "callees of X", "where is X used", "find references", "what imports Y", "blast radius", "impact of changing X", "methods on class Z", "find dead code", "trace this bug". The matching `code-graph-*` skill is helpful but not required - a single `ToolSearch` -> `query_graph_tool` round trip is fine.

### Use the graph for cross-file traversal

| Task | Tool + pattern | Token advantage |
|------|---------------|-----------------|
| Who calls `foo`? | `query_graph` `callers_of` | ~5k tokens vs ~11k for grep+context (2x cheaper) |
| What does `Foo` call? | `query_graph` `callees_of` | Same advantage as above |
| What files import `bar.ts`? | `query_graph` `importers_of` | Structured; no grep context needed |
| Blast radius before a refactor | `get_impact_radius` | ~100 tokens for count + risk score |

### Use Grep/Read for single-file work

| Task | Why Grep wins |
|------|--------------|
| Methods in one file | `children_of` standard = ~2,845 tokens; grep = ~473 tokens (6x cheaper) |
| Recent change review | `detect_changes` requires the graph to be on the same branch |
| Test coverage lookup | `tests_for` returns 0 incorrectly for files with known tests - not reliable |
| Natural-language search | No embeddings built; `semantic_search_nodes` falls back to keyword matching |
| Architecture overview | `get_architecture_overview` returns 3.9M characters - do not call it |

### Mandatory rules

1. **Always pass `detail_level: "minimal"`** - standard mode repeats the full absolute path per node and inflates token cost 6x.
2. **Use fully qualified names**: `path/to/file.ts::ClassName.methodName`. Bare names return an "ambiguous" error.
3. **Rebuild on branch switch**: `pipx run code-review-graph==2.3.6 build`. A stale graph causes `detect_changes` to report function names from unrelated files.

### Reliable tools

| Tool | Use when |
|------|----------|
| `query_graph` pattern=`callers_of` | Finding all functions that call a target |
| `query_graph` pattern=`callees_of` | Finding all functions a target calls |
| `query_graph` pattern=`importers_of` | Finding all files that import a target |
| `query_graph` pattern=`children_of` | Listing all methods in a class (use minimal mode) |
| `get_impact_radius` | Quick blast-radius count before a large refactor |
| `semantic_search_nodes` | Name-based lookup by exact or partial function/class name |

## The inline-end overlay (`fixedColumnsEnd`)

The overlay set is 8 concrete overlays (plus the shared base class): `top`, `bottom`, `inline_start`, `inline_end`, and the four corners
(`top_inline_start_corner`, `top_inline_end_corner`, `bottom_inline_start_corner`,
`bottom_inline_end_corner`). The end overlays mirror the start ones: `overlay/regions/inlineEndOverlay.ts`,
`topInlineEndCornerOverlay.ts`, `bottomInlineEndCornerOverlay.ts`, backed by `table/regions/inlineEndTable.ts`
and the two end corner tables. The end band is the LAST `fixedColumnsEnd` columns, so the end clone renders
the range `[total - N, total)`, queried through `table/rangeQuery/stickyColumnsEnd.ts`.

- **The overlap clamp lives in one place.** `clampFixedColumnsEnd` in `settings/fixedColumnsEnd.ts` is
  applied by `Settings#getSetting('fixedColumnsEnd')` (`settings/accessor.ts`), so every reader in the
  engine sees the clamped number. Start has priority: `min(end, max(0, total - start))`. The host
  (`TableView#countNotHiddenFixedColumnsEnd`) counts only columns that are not hidden or trimmed, then
  passes the number in. Do not re-clamp in a caller, and do not read the raw option.
- **The end clone is positioned like the bottom clone, not like the inline-start one.** In element
  mode it is an absolutely positioned box with an inline-end inset, lifted off the holder's vertical
  scrollbar. In window mode it is held by `position: sticky` in a rail, anchored to the rail's inline END:
  `RailPlacement.inlineEdge` (`'start'` default, `'end'`) in `overlay/overlayRail.ts`. An inline-end
  sticky inset only engages when the clone stands at the rail's inline end, so the rail pushes it there
  with an auto margin on the clone's physical start side. Re-test all nine rail rules for the end side,
  in LTR and RTL, when you touch the rail.
- **`ScrollSync` mirrors vertical scroll to both vertical-axis holders.** The inline-start and the
  inline-end clones hold the same rows, so every vertical write that used to reach only the start holder
  (`#writeCloneScrollTop` and its readers) now reaches the end holder too. A new vertical write path
  that forgets the end holder leaves the end columns showing stale rows.
- **Scrollbar clearance.** The vertical scrollbar sits on the inline-end edge, exactly where the end
  clone stands. `overlay/scrollbarClearance.ts` (`axisScrollbarClearance`, `overlayExtentBesideScrollbar`)
  lifts the end clone off a real scrollbar and keeps an overlay ("floating") scrollbar reachable. The end
  clone is the only overlay that needs the inline-end clearance.
- **The main table renders the end columns only when the viewport is near the end.** The master draws a
  contiguous band of columns, so while it is scrolled far from the end it does not render the last
  columns at all. `TableView#isMainTableNotFullyCoveredByOverlays` therefore subtracts only the
  end columns the master really rendered (`getLastRenderedColumn()` against `total - fixedColumnsEnd`).
  A plain `renderedCols - fixedColumnsEnd` sum is wrong and makes the check lie in the middle of the
  scroll range.
- **The editor layer class drives the editor's z-index.** `checkEditorSection` and
  `getEditedCellsLayerClass` (`editors/baseEditor/baseEditor.ts`) pick the overlay class the editor
  is stacked with. An end-column cell must resolve to the end class, or the editor opens under the clone.
- **Walkontable's overlay holder is a DIV in window mode.** A `scrollableContainerLeft !== rootWindow`
  check in `getEditedCellRect` is therefore always true. Use `mainTableScrollableElement` to decide
  which element scrolls.
- **Local test traps.** A CSS-only rebuild (`build:styles`) makes a negative control pass falsely:
  `handsontableStyles.ts` is bundled and injected, so rebuild `build:umd` after any SCSS change.
- **The end clones are constructed AFTER the start ones, and `getOverlays()` follows that order, not the DOM
  order.** `initOverlays()` builds top, bottom, inline-start, the two start corners, and only then inline-end and
  the two end corners, and `#overlays` keeps that construction order. Each constructor places its clone through
  `Overlay#insertClone`: the three clones of the top band go BEFORE `.ht_master` (start corner, top, end corner),
  so the accessibility tree meets the column headers first (DEV-3652), and every other clone is appended after the
  clones already there. So the DOM reads start corner, top, end corner, master, bottom, inline-start, bottom start
  corner, inline-end, bottom end corner. The first `.wtHolder`, `.htCore`, `thead` and `.wtBorder` under the root
  belong to a top clone, not to the master: look the master's up through `.ht_master` (`.ht_master > .wtHolder`).
  Do not build an end overlay earlier, and keep `#overlays` in the construction order.
- **`Overlays#getParentOverlay` skips clones that are not rendered.** It runs once per header cell of every draw,
  so it walks the stored overlay list (no list or closure per call) and tests only the overlays whose
  `needFullRender` is true. An idle clone (the three end clones with the option at 0) holds none of the cells being
  drawn. `needFullRender` turns true in `beforeDraw` and false only after the draw that stopped rendering the clone,
  so a clone that renders is always tested.
- **The three end clones are always constructed, even when the option is 0.** That is a decision, the same
  one the bottom corners follow: an idle clone costs one empty `ht_clone_inline_end*` root and nothing per
  draw (`shouldBeRendered()` gates every read, `resetFixedPosition()` returns first), so the DOM of every
  grid holds three idle end roots. Building them lazily was weighed and rejected as not worth the lifecycle
  cost. Do not make them lazy without re-checking `updateSettings` toggling, `Overlays#currentLayoutSignature` and the scroll sync,
  which all assume the clones exist.
- **`getSetting('fixedColumnsEnd')` is a hot read, and 0 must stay cheap.** It runs many times per draw and
  per pointer move (`CoreAbstract#getCell`, `getCellCoordsFromMousePosition`, the `Border` freeze-line
  predicates, `shouldRenderInlineEndOverlay`, `stickyColumnsEnd`), and the clamp needs `fixedColumnsStart`,
  which in core is a thunk that walks the index mapper. The accessor therefore returns 0 as soon as the
  requested value is not positive, before it touches the start band or the column count. Keep that order,
  and read the setting once into a local in a hot path instead of calling it twice
  (`test/unit/settings/fixedColumnsEnd.unit.ts` spies on the other thunks).
- **An idle end overlay is not refreshed by `ScrollSync`, so it refreshes itself when it wakes up.**
  `ScrollSync#updateMainScrollableElements` skips an overlay with `needFullRender === false`, and
  `#refreshAxisOwners` skips the end overlay's owner too. A grid that starts with `fixedColumnsEnd: 0` and
  later gets a definite `width` or `height`, or a different `preventOverflow`, would then wake the end
  overlay with the element it was born against. `InlineEndOverlay#updateStateOfRendering` re-reads
  `mainTableScrollableElement` on the idle-to-active edge. The horizontal axis is owned by the
  inline-start overlay; the end overlay only mirrors its answer.
- **A selection edge on the first end column is drawn by the end clones alone.** The master and the top and
  bottom clones also render that column, under the end overlay, and their copy of the start edge sits one
  pixel off the freeze line, so both showed and the edge came out thicker (3px against 1px for an area in
  the `main` theme). `Border#appear` hides it through `isFrozenEndBoundaryOppositeEdge`, the mirror of the
  `isFrozenBoundaryEdge('column', ...)` rule on the start side. The end edge of a selection that stops on the
  column lined up with the band is the other way round: the master draws it, and the end clones draw it again
  over themselves (see the freeze line bullet below).
- **A selection edge on a row freeze line is drawn by the end corners over the end columns (DEV-3638).**
  `Border#drawFrozenBoundaryEdge` splits an edge on the `fixedRowsTop` or `fixedRowsBottom` line by column:
  the `top` or `bottom` clone draws it over the scrollable columns, and the corners over the frozen ones. The
  `top` and `bottom` clones render the end columns too, but the end corners paint over that part, so
  `top_inline_end_corner` and `bottom_inline_end_corner` draw their own slice, clamped to their rendered
  columns like the start corners. Without them the edge stopped short of the end band. A hit test is the
  only test that sees it, because the `top` or `bottom` clone's slice is still in the DOM, just covered
  (`tests/e2e/frozen-seam-edge-end-corners.spec.ts`). Which overlay draws which line is read from
  `getOverlaySegment`, never from a list of overlay names: a hand-written list is how the end corners were
  left out.
- **The end corners start a row-freeze edge on their first cell, which draws the freeze line.**
  `drawHorizontalFreezeEdge` starts an edge one pixel before its first cell, onto the border the previous
  column draws. In the end corners the band's first cell draws the end freeze line itself at every scroll
  offset (its column reaches one pixel over the column before the band), and the corner's holder does not
  clip, so the shifted edge would show a 1px stub outside the selection. `Border#getFreezeEdgeStartShift`
  drops the shift for an edge that starts on the band's first column; one that starts on a later column of the
  band keeps it, onto the gridline the column before it draws. Decided by index, never by the cell's computed
  border: an RTL numeric or time cell (`dir="ltr"`) carries its inline-start border on the left. The spec
  measures the signed offset of the corner's edges against
  the band's first cell, with the side taken from the grid's direction: a hit test half a pixel off the
  band's edge returns the corner's cell either way.
- **Known limitation: a selection that crosses the freeze line shows a seam line, on both sides.** An area
  that spans the last scrollable column and the first end column is drawn once by the master and once by the
  end clone, each clamped to what it renders, so the clone draws an edge on its own start boundary inside the
  selection. The start side behaves identically with `fixedColumnsStart` (a crossing area shows a line on the
  freeze line). It is one border wide and has been so since before `fixedColumnsEnd`. The same goes for an
  area that crosses the `fixedRowsTop` or `fixedRowsBottom` line inside the end columns, where the end clone
  and the end corner each draw their own clamped slice and the corner's slice sits above the clone's.
- **The end freeze line is the clone's own border, on one pixel in every scroll state, because the clone's first
  column reaches 1px over the column before it.** The line at an end clone's inline-start edge must be exactly 1px
  and must not move as the grid scrolls, as the start side's does not. Cell borders sit on the inline-end side, so
  the column before the band draws its border on the pixel right before the band. `ColGroupRenderer` therefore
  renders the band's first column 1px wider in the three end tables (`TableRenderer#getFreezeLineOverlap`: 1 while
  a column precedes the band, 0 in every other table and when the band covers every column). The clone root and
  its `.wtHolder` follow the table width, and they are anchored at the inline end, so the clone starts on that
  pixel. Its first cell keeps its own 1px inline-start border (the generic `td:first-child` / `th:first-child`
  rule in `_base.scss`) at every scroll offset. The content box of that cell is as wide as any other cell of its
  width. Six consequences:
  - The line no longer moves at the end of the scroll range (DEV-3636). It used to be the clone's border
    mid-scroll and the master's at the junction, one pixel further, so the column looked 1px wider there. In
    `horizon`, where the scrolling cells draw no visible inline-end border, the line vanished at the junction.
  - A scrolling column that ends exactly on the band's edge mid-scroll (a column snapped to the end by a
    selection or a keyboard move) has its border under the clone's. Before, that drew a 2px line. An offset one
    pixel further, which only a free scroll reaches, still puts a master border right beside the line and draws
    2px; the start side has the same limit.
  - A selection's inline-start edge on the band's first column lands on the line pixel inside the clone's holder,
    because the cell owns an inline-start border (`Border#appear` shifts the edge onto the cell's boundary). It
    used to be clipped at the junction, where the cell had no border and the edge went to `left: -1`.
  - The column lined up with the band (by an arrow key, a snapped scroll, or the end of the scroll range) has its
    own inline-end border under the clone, and that border is the line. A selection ending there keeps its end
    edge where every other end edge is, on that border, and the end clones draw the same edge over themselves
    (`Border#drawColumnFreezeEndEdge`, from `drawFrozenBoundaryEdge`), so the line pixel is the selection's color,
    as at any gridline. The fill handle is lifted inside the cell (`isCornerLiftedAtInlineEnd`). "Lined up" is
    `Border#isEdgeOnEndFreezeLine`: the column is the last one the master shows whole and no column after it is
    partly visible, read from `Overlays#selectionVisibleRange`, the snapshot every overlay draws its selection from,
    never from cell rectangles (the clones draw before the master, so a geometry read can disagree between them).
    Narrowing the edge off the covered pixel instead leaves a gray line beside a blue edge. Two exceptions. A
    `customBorders` edge has no copy in the clones (the selection manager draws a custom border only where its
    cell is rendered), so it is the one that moves off the covered pixel, as it does on the start and top lines
    (`Border#isCustomBorder`), by `ceil(width / 2)`, on the last scrollable column too (see "A custom border has
    no copy in the frozen overlays"). And a selected merged cell reaches the border as its first cell only, so the end
    column is the block's (`Border#getBlockEndCorner`): a block that starts on the lined-up column and runs into
    the band does not end there (for a merged cell only, not a range that cuts a block), and the end clones must draw its outline and fill handle as usual.
  - The pointer on the line pixel hits the end clone's first cell, not the column before it.
  - An open editor on the column before the band ends right before the line, because
    `BaseEditor#getEditedCellRect` keeps the overlap out of its `maxWidth`; reaching 1px under the clone hid half
    of its 2px end border. The resize gesture subtracts the overlap from the first end header's size and puts the
    handle of the edge before the band on the line (`utils/manualResize/AGENTS.md`).

  `getBandWidth()` and `getColumnWidth()` stay logical (no overlap): a column scrolled to `viewport - band` ends
  with its border under the clone's line, which is the intent. `htFreezeLineShared` (`INLINE_END_FREEZE_LINE_SHARED_CLASS`)
  is now set from the settings alone (`InlineEndOverlay#isFreezeLineShared`): only when the band covers every
  column and the grid has row headers, where the row header's border is the line and the clone adds none.
  `Overlays#syncInlineEndFreezeLine` runs after every draw and writes a root only when its state changes. With no
  column and no row header before the band, the clone's border is the grid's outer frame line.
  `tests/e2e/fixed-columns-end-line.spec.ts` measures the line in every scroll state, the band-edge junction mid-scroll,
  its position and the first cell's width, in LTR and RTL.
- **RTL window scroll: read the inline-end edge from the table, not from the scroll position.**
  `InlineEndOverlay#getOverlayOffset` compares the scroll position with the table's offset from the page start,
  which is the inline-start margin. That margin is the one on the right in RTL, which
  `InlineStartOverlay#getTableParentOffset` reports there (the next bullet); this method's LTR branch still adds
  it. The RTL branch measures where the hider's left edge really is
  against the viewport's left edge (`documentElement.clientLeft` carries a left-hand scrollbar).
- **`InlineStartOverlay#getTableParentOffset` is the inline-start margin, so in RTL it is the RIGHT one.** It feeds
  `scrollTo`, the viewport's column calculator, and the overlay offsets. It used to return the holder's left offset in
  both directions, which equals the right margin only when the grid fills the page width. A grid in a shrink-to-fit
  wrapper (`display: inline-block`, a float, `max-content`) reaches far past the page's left edge (-3770 to 1280), and
  the calculator then saw every column as off screen: Enter scrolled the window to 0, `selectCell()` moved it for a
  visible cell, and a `position: fixed` editor (the multiselect) stayed off screen. The RTL branch takes
  `Table#holderInlineStartMargin`, the `documentElement` client width minus the holder's right edge, measured in the
  master draw next to `holderOffset` (a right edge stays put when a draw widens the table, a left one moves). It
  does not depend on the scroll position, and it is `0` while the holder, not the window, scrolls the columns.
  `tests/e2e/rtl-shrink-wrapped-grid-scroll.spec.ts` pins it; the RTL block layout alone cannot catch it.
- **The page offset counts only while the window scrolls the columns, in LTR too.** In the reverse split (an
  ancestor with `overflow-y: clip`, or `preventOverflow: 'vertical'`) `trimmingContainer` is the window but the
  holder scrolls, and the margin in front of the grid is not part of `holder.scrollLeft`. `getTableParentOffset`
  therefore returns `0` unless `mainTableScrollableElement` is the window, as `TopOverlay` and `BottomOverlay`
  already did for the vertical axis (`preventOverflow` already returned `0`). The same split decides
  `measureWorkspaceWidth`: it takes `documentElement.clientWidth` only while the window scrolls the columns,
  otherwise the holder's own width. Without that, a grid offset from the page edge rendered columns for a
  workspace as wide as the page (two more, for a 200px offset and 100px columns), reported the wrong last visible
  column, and `stretchH` spread the columns over the page width when the header plus the columns sat between
  the holder width and the page width. That half also applies to `preventOverflow: 'vertical'`.
  The same offset feeds `getOverlayOffset()`, which `manualColumnMove` reads to place the column-move backlight:
  in the reverse split it is the raw holder scroll position (the backlight lives in the scrolling master), not that
  minus the page offset. Ask `Overlay#isScrolledByWindow()` for "does the window scroll the columns"; do not compare
  `trimmingContainer` or repeat the `mainTableScrollableElement` check. `isHorizontallyScrollableByWindow()` now asks
  it too (owner is the window **and** the window scrolls the columns), so `measureHasHorizontalScroll`,
  `InlineStartOverlay#adjustRootElementSize`, `InlineStartOverlay#resetFixedPosition`, the top-start and
  bottom-start corners' `inlineOnWindow`, and the pointer bounds (`pointerToCoords.ts`, `helpers/dom/cellCoords.ts`)
  all follow the holder in the reverse split. `InlineStartOverlay#getOverlayTransformOffset()` is `0` there (the clone sits in the holder's box and no rail
  moves it), while `getOverlayOffset()` stays the raw holder scroll position for the column-move backlight; the editor
  position adds the transform offset, so returning the raw value put a frozen cell's editor a scroll length away. A new inline-start reader of "the window scrolls the columns" goes
  through one of those two, never `trimmingContainer === rootWindow` alone.
  `tests/e2e/page-offset-reverse-split.spec.ts` pins the offset, each offset layout against its no-offset twin of
  the same holder width; `tests/e2e/page-offset-reverse-split-clones.spec.ts` pins the clone sizes, the page's
  scroll range and the drag in the offset gap against the `overflow-y: hidden` twin.
- **Ask the scroller, not the axis owner, whether the window holds the end clone.**
  `InlineEndOverlay#isScrolledByWindow` reads `mainTableScrollableElement`, and the end corners call it too.
  The horizontal axis owner (`trimmingContainer`) is the window in the reverse split (`preventOverflow:
  'vertical'`, or an ancestor that clips the vertical axis only) while the holder scrolls the columns. A
  clone pinned to the viewport there stands outside a grid narrower than the page. Do not test
  `trimmingContainer === rootWindow` anywhere in the end overlays.
- **A column header names its column by its grid position in every table.** `aria-colindex` of a header is
  `renderedColumn + rowHeadersCount + 1`, the number the body cells of that column carry
  (`TableRenderer#getAriaColumnHeaderIndex`). Counting rendered cells gave a scrolled master or top clone
  headers that disagreed with the end clone's header and with the cells under them.
- **The inline clones take the master's `fastDraw` on purpose; there is no horizontal twin of `bottomFastDraw`.**
  A pure horizontal scroll that moves the master's column band fully redraws every clone, the end ones and
  the start ones alike (measured: one full redraw per clone per ten 20px steps, identical for `inline_start`
  and `inline_end`; the end side costs more only because it adds three clones). Skipping it looks safe, since
  the cells of a fixed-column clone cannot change on a horizontal scroll, but it is not: a full master draw
  wipes the frozen-derived row heights and relies on the clones re-rendering at their natural content height
  right after (`resetFrozenOversizedRows`, then `syncOversizedRowsWithFrozenOverlays`), so a clone that kept
  its DOM would be measured at the height it was last given and a wrapped row could no longer shrink. The
  master can also grow a row on that same scroll when a new column holds a taller cell. If you add the twin,
  gate it on "no frozen-derived rows are being synced and no row height changed in this draw", and keep a
  test that a vertical scroll, a data change and `updateSettings` still redraw the clone.
- **`bottomFastDraw` is gated on the column band, not on the scroll direction alone.** The `bottom` overlay
  renders the master's column band, and a vertical scroll can move that band. Small horizontal scrolls are
  fast draws while every column they show is already rendered, so the master keeps an old band. The next
  vertical scroll that moves the master's row band runs a full master draw, and that draw resolves the
  column band again for the current horizontal offset, often one column away. A fast-drawn `bottom` clone
  then kept the cells of the old band behind the spreader offset of the new one, and the `fixedRowsBottom`
  row stood a whole column off its headers until the next horizontal re-render. `Overlays#refresh` records
  the master's band (first rendered column and count) each time the `bottom` clone renders, and lets it
  fast-draw only while the band is the same. The bottom corners keep the direction-only rule
  (`bottomCornersFastDraw`): they render the frozen columns, which no scroll moves. Do not reach for
  `clone.wtTable.getFirstRenderedColumn()` to learn what the clone holds: a clone reads the master's
  calculators, so it answers with the new band while its DOM still holds the old one. Pinned by
  `tests/e2e/bottom-row-column-band-scroll.spec.ts`, which also counts the bottom row's renders on a
  vertical scroll that keeps the band (0), so the fix cannot turn into a full redraw on every scroll.
- **Header heights only grow, with or without the end corners.** The render-size probe measures the master's
  THEAD, which already carries the height it was given, so a column header row never shrinks until the grid
  is rebuilt (same with `fixedColumnsStart` alone). The two-sided sync in
  `syncOversizedColumnHeadersWithFrozenOverlays` writes the taller corner's height onto both corners and
  their clones; a full draw re-renders those cells and clears the written style, so the write cannot ratchet.

- **Tests.** Do not add Walkontable Jasmine specs (the suite is frozen). New coverage is Jest
  (`test/unit/**`, for example `test/unit/settings/`, `test/unit/table/stickyColumnsEnd.unit.ts`,
  `test/unit/viewport/columnsCalculatorEnd.unit.ts`, `test/unit/overlay/inlineEndOverlay.unit.ts`,
  `test/unit/table/endCloneAccess.unit.ts`) plus Playwright
  (`tests/e2e/walkontable/inline-end-overlay.spec.ts`,
  `tests/e2e/walkontable/inline-end-overlay-review.spec.ts`, `tests/e2e/fixed-columns-end.spec.ts`).
  A unit test of an overlay or table module imports the `walkontable/overlay` barrel first: the table
  modules and the overlays import each other and only that entry resolves the cycle.

## A scroll-owner change re-binds only the scroller's listeners

`ScrollSync#updateMainScrollableElements()` runs inside `updateSettings()` whenever a call moves the
scroll owner of an axis (`height` to or from auto, turning Pagination or the sheets bar on) and from
`resyncScrollableElementsWithOwners()` during a draw. It used to clear every listener of the overlays'
event manager and register them all again. The ones on the window and the document (`pointermove`,
`pointerleave`, the capture-phase window `scroll`, `keydown`, `keyup`, `visibilitychange`, `resize`,
and the sticky scroll's `mousedown`/`mouseup`) were then added from inside the caller's call stack,
and a listener belongs to whatever context added it: in an Angular app that called `updateSettings()`
from a component handler, every pointer move and click anywhere on the page ran change detection.

So the listeners are split by what they are bound to. `Overlays#registerListeners()` runs once, from
the constructor, and binds both sets. `NativeScrollInput#registerScrollableElementListeners()` (through
`Overlays#registerScrollableElementListeners()`) is what a scroll-owner change calls: it removes the
listeners it added last time through the removers `EventManager#addEventListener` returns, resets the
sticky-scroll state (`StickyScrollStrategy#resetForScrollableElementChange()`), and binds again the
`scroll` listeners on the axis owners, the `wheel` listeners on the root and the clone holders (their
`passive` flag depends on the owner), the clone holders' `scroll` listeners, and the resize observer.
Two rules:

- **Never call `eventManager.clearEvents()` to rebind.** It drops the page-wide listeners too, and
  re-adding them puts them back in the caller's context.
- **A new listener goes in the set that matches its target.** One bound to the window, the document,
  or an element that lives for the instance's life (the holder) goes in the constructor-time set; one
  bound to an axis owner, or whose options depend on it, goes in `registerScrollableElementListeners()`
  through `#addScrollableElementListener()`, or a rebind adds a second copy of it.

When the window owns an axis, its `scroll` listener is still re-added on a rebind; that one fires only
when the page scrolls, which is the grid's own scroll there.
