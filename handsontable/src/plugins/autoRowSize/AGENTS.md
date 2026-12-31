# AutoRowSize plugin — measuring the tallest cell per row

The `autoRowSize` plugin sizes rows from their content. Read this before touching `autoRowSize.ts`.

It mirrors `../autoColumnSize/` closely — same `SamplesGenerator` + `GhostTable` pipeline, same `syncLimit`
split, same `skipUnchangedWrites` index map — so read that file's AGENTS.md too. What follows is only what
differs, and the differences are the part people get wrong.

## Four ways rows are not columns

1. **It is disabled by default.** `autoRowSize: undefined` behaves like `false`. AutoColumnSize is the
   opposite. So enabling this plugin is an opt-in performance cost, and the docs say so.
2. **Rows can only grow.** The source comment is blunt: *"For rows we must calculate row height even when
   user had set height value manually. We can shrink column but cannot shrink rows!"* A manually declared
   row height is a **minimum**, and the measurement still runs. Two code paths repeat that rule — keep them
   in step.
3. **A vertical scrollbar of the right size requires this plugin.** Without it the grid guesses row heights,
   so the scrollbar length and `scrollViewportTo()` are both wrong on any grid with multiline text or custom
   renderers.
4. **The cells of one measurement have different widths.** AutoColumnSize samples down a column, where every
   cell has one width. This plugin samples across a row, so the same text can fit on one line in one cell and
   wrap in the next. See the next section. `allowSampleDuplicates` is still needed for renderers that vary a
   cell's height by its position or other data. The trade is measuring more cells, which lengthens the
   blocking part of the calculation.

## The sampler is told the width of each cell

`SamplesGenerator` keeps `samplingRatio` values of each text length and skips a value it already sampled. Both
rules assume that texts of one length take the same space. In a row they do not, and the one cell that wraps can
be the one left out. The master row then grows with its content while the stored height, which the row header
uses, stays short, and every row header below is out of line.

So the data factory returns a `width` for a body cell, and the sampler adds the narrowest cells of each length
to its samples. It only adds, so no row is measured shorter than without it. Values of one length can still
wrap differently at close widths; that is the sampling trade-off, and `samplingRatio` controls it.

- **A cell with `rowspan` above 1 sends no `width`.** The ghost table measures it on its first row alone, so
  picking it because it is narrow gives that row the height its rows share. It can still be one of the usual
  samples, and the sampler then counts it as the widest, so the narrow cells beside it are picked.
- **No cell sends a `width` while StretchColumns is enabled.** Every render still measures its rows once before
  StretchColumns computes the widths (see "Stretched columns are measured after StretchColumns" below), and a column
  that `stretchH` widens can look narrow then. Such a grid samples the way it did before the rule, and a cell can
  still be missed. Every row is now measured again at the stretched widths, so the rule can probably be turned on;
  nobody has tried it yet.
- **A width that is not a finite number is dropped.** A `modifyColWidth` hook can return `'100px'`.
- **A header sends no `width`.** The column header height keeps its own samples.
- **A block drawn on a covered cell sends none.** It has its own bucket and is always measured.
- **The widths are read once per measurement** (`#sampledColumnWidths`). The factory runs for every cell, and
  `getColWidth()` runs the `cells` function and the `modifyColWidth` hook on each call. A new measuring entry
  point has to clear the map first, or it samples with the widths of the previous measurement.

## The column-header height cache has a guard you must not remove

`modifyColumnHeaderHeight` reuses the cached header height unless the caller explicitly overwrites the
cache (full renders from data or settings changes do). Without that guard **every** render — including a
selection-driven one — re-samples the header row across all columns and forces a ghost-table reflow, even
when every height is already cached.

## Two DOM details

- **`htFirstDatasetColumnNotRendered`** is a class this plugin puts on the root element and must remove in
  `disablePlugin()`. It suppresses the inline-start border on the first rendered data cell, and since
  #6673 that border only exists when the grid has **no** row headers — with row headers the header
  owns the gridline and no cell behind it draws one, so the class is inert there. Do not read it as
  "column 0 has no border": ask the cell's computed border instead (see
  `handsontable/src/3rdparty/walkontable/AGENTS.md`, "Column-axis border ownership").
- **The first rendered row gets +1px** to compensate for its `border-top-width`. That compensation is
  per-render, not baked into the cached height.

## A measured row height rounds UP, unless the row is a default-height one (DEV-544)

`GhostTable#getHeights()` hands this plugin the sampled row's height snapped to the layout grid
(`snapToLayoutUnit()`, `helpers/dom/layoutUnit.ts`), and the plugin stores `toStoredRowHeight()` of it
(`helpers/measuredRowHeight.ts`). The stored heights stay whole pixels, which `getRowHeight()` (plugin and
`hot.getRowHeight()`) keeps returning; the `#dev-1926` case of `__tests__/autoRowSize.spec.js` pins that.

- **A row taller than the default rounds UP.** A row whose content is `118.27px` tall stored as `118` is
  `0.27px` short in the row-header clone, which is written the stored height, while the master keeps sizing
  the row from its own content. With the plugin on, `markOversizedRows` is a no-op (`externalRowCalculator`),
  so this value is the only record of the row, and the shortfall stacked down the grid. Stored as `119`, both
  panes lay the row out at `119`.
- **A row at the default height keeps `Math.round()`.** Below 100% browser zoom the cells' 1px border is
  inflated (1.111px at 90%), so a default row measures `29.11px`. Rounded up it would be `30`, and every
  default row would be a pixel taller than it renders. That is why `GhostTable` hands the height over
  unrounded: it does not know the default, this plugin does (`stylesHandler.getDefaultRowHeight()`).
  `DEFAULT_HEIGHT_TOLERANCE` (0.05px) is what counts as "at the default": both numbers come off the same
  layout, so they differ by a layout step (1/64px) at most. On top of it goes
  `StylesHandler#getMaxDefaultRowOvergrowth()`, what the border inflation adds at the zoom of NOW (`1 / ratio
  - 1`, `0` at 100% and above): the default height keeps the value read when the grid was built until the next `refreshDimensions()`
  re-reads the border (a zoom fires one, a hidden grid waits for its reveal), so a grid built at 100% and zoomed to 90%
  declares `29px` while its default rows measure `29.097px`, more than the tolerance, and every one of them would
  round up to `30`. Rows this plugin stored before the zoom keep their whole-pixel heights until it measures them
  again; the refresh does not trigger that. Do not use a bare `Math.ceil()` (a default row
  measured a fraction above a whole pixel jumps a whole pixel) or a bare `Math.round()` (drops the fraction of
  a taller row, which is the drift).
- **The default is the uncompensated one** (`getDefaultRowHeight()` with no row). The first rendered body row
  of a grid with no column headers draws its own 1px `border-top`, which `getDefaultRowHeight(row)` adds for
  that row, but the ghost table measures every row without it. Compared with the compensated default, a first
  row up to a pixel taller than the real default would count as a default-height row and round down.
- **The header row keeps `Math.round()`** (the `row < 0` branch): it has no content-driven height of its own
  to align.
- Zoom is not testable here with CSS `zoom`: that scales the ghost table's rect too, so the measurement is
  not what a zoomed-out browser reports. The default-row rule is pinned at unit level
  (`__tests__/measuredRowHeight.unit.ts`, and the overgrowth in `utils/__tests__/stylesHandler.unit.js`); the
  stored value of a content-tall row is pinned in `tests/e2e/row-header-fractional-height.spec.ts`.

The engine's half of the same drift is in `src/3rdparty/walkontable/AGENTS.md`.

## A merged block whose first row or column is hidden is measured on the cell it is drawn on

A merge is drawn from the first row and column of it that are not hidden (`mergeCells/renderer.ts`,
`getNearestNotHiddenIndex`). When its top-left cell sits in a hidden row or column, the block is drawn on a covered
cell, and the rows that cell sits in must be as tall as the text. The sampler used to skip every cell with `hidden`
meta, which includes that one, so the row kept the default height in the row-header clone while the master grew to
the text (DEV-986). The measurement was not lost: the hidden top-left row was measured and stored, but
`getRowHeight()` returns the default for a hidden row, so the value was never applied to any row.

- **The sampler asks MergeCells, not the data.** For a covered cell it calls `getBlockDrawnOn(row, column)` through
  `getPlugin('mergeCells')`, which answers only for the cell the renderer draws the block on. The sample carries the
  block's text (formatted with the top-left cell's meta) and `block`, the top-left cell and the columns from the sampled
  cell to the block's last one. A plain covered cell still answers `false`.
- **The width and the meta must be the block's.** `GhostTable` reads `colspan` from the sampled cell's meta for the
  `<col>` width, and a covered cell has none, so it takes the width from the sample's `block`. It also renders the ghost
  cell with the top-left cell's coordinates and meta, because the grid paints a block drawn on a covered cell that way
  (`modifyGetCellCoords`): with the covered cell's own meta a column with another renderer, `wordWrap` or `className`
  measures a different height than the master draws. Without the width the text wraps in one column and the row comes
  out taller than the master draws it.
- **The sample has a bucket of its own** (`bundleSeed`). A bucket holds a few strings of each length and skips a value
  already sampled, so the block's text could otherwise be left out by the other cells of its row.
- **Heights are keyed by the physical row, the cell a block is drawn on follows hiding, trimming and sorting.** A full
  render measures every row it draws, so a row in view is right after any of them. A row below the fold is measured
  only when its cached height is dropped, and scrolling measures nothing once no sweep is running. So
  `#remeasureMovedBlocks()` (called early in `#onBeforeRender`, right after the heights of a finished sweep are applied) compares the covered cells the blocks are drawn on (`getCellsBlocksAreDrawnOn()`, keyed by physical
  row, physical column and the block's width from there) with the ones of the last comparison, and drops the heights of
  the rows that entered or left that set (`clearCache([rows])`, which queues them). The comparison runs only after
  something that can move a block was reported: `cacheUpdated` of either index mapper with a hidden, trimmed or
  sequence change, `afterMergeCells`, `afterUnmergeCells`, an `updateSettings()` that carries `mergeCells` (replacing
  the merges drops the old ones without a hook), and the plugin being enabled. Undo and redo restore merges without a
  hook too, and their own render has run by `afterUndo` and `afterRedo`, so those two compare at once and measure the
  queued rows instead of waiting for a render that may not come. Comparing, rather than
  reacting to the report, is what keeps a settings update that hides nothing new free: HiddenRows registers its hiding
  map again on every update, which reports a hidden change, and the React and Angular wrappers send the settings on every
  commit. The mapper callback only sets the flag: clearing from inside it would write the height map in the middle of a
  cache update. A grid with no merge pays nothing.
- **A change of data re-measures the carrier rows.** `#onBeforeChange` queues the rows of the changes, and a block
  drawn on a covered cell takes its text from another cell, so it queues every row of `#blockCarriers` as well. A change whose row is `null` (a validated change written to a record a trim took out of the visual rows while it waited) has no row to queue, so its record's cached height is dropped by the physical row `getPhysicalRowOfChange()` names, and the row is measured again when it is shown (`__tests__/rowHeightsInteraction.unit.ts`).
- **A merge with nothing hidden is unchanged**: the top-left row takes the whole measured height and the rows it covers
  keep the default, as before. Pinned by `__tests__/mergedBlockSamples.unit.ts` and
  `tests/e2e/auto-row-size-merged-hidden-origin.spec.ts`. The E2E block below the fold is the case that fails without
  the comparison; the cases in view pass without it, because a full render measures them anyway.
- **Not covered:** a merge drawn by `virtualized` from a row the viewport moved it to, and a block drawn on the bottom
  overlay's first row; both are drawn on a cell this rule does not name.
- **A merge that a trim, a filter, or the removal of its first row re-anchors needs no rule here.** The cell it is drawn from afterwards held `hidden`
  while the merge covered it, and the sampler skips every cell with `hidden`, so its text was never measured. MergeCells
  now removes the flag from the new top-left cell when it re-anchors (see "Trimming re-anchors a merge, and clips it"
  in `../mergeCells/AGENTS.md`), so the sampler sees an ordinary cell. Pinned by
  `tests/e2e/auto-row-size-merged-reanchored-origin.spec.ts`.

## The engine is told who measures the rows before every draw

Walkontable's `externalRowCalculator` setting says that this plugin measures the rows, so the engine does not
(`markOversizedRows` returns at once, and the hider gets no first-row compensation). `TableView` used to read
`plugin.enabled` for it only when it built the engine, so a later `updateSettings({ autoRowSize })` left the
setting on its first value. Both directions were wrong:

- **Turned on later:** the engine kept measuring next to the plugin. With `fixedRowsBottom` it recorded the
  bottom clone's first row with its top border, the row calculators counted one pixel more, and a row lined up
  with the bottom rows showed a double line.
- **Turned off later:** nobody measured. A row that grew was drawn taller, but the scroll range kept its height.

`TableView#render()` now calls `syncExternalRowCalculator()`, and so does `updateSettings()` after its
`afterUpdateSettings` hook (a scroll draw is not stopped by `suspendRender()`). It compares `plugin.enabled` with the value
it last gave the engine. On a change it updates the setting and drops every height the engine recorded
(`resetAllOversizedRows()`): the records belong to the other owner. Read `enabled`, not `isEnabled()`: a
plugin the license key leaves out keeps its setting and measures nothing. Pinned by
`src/__tests__/core/externalRowCalculatorSync.unit.js` and the runtime-switch cases of
`tests/e2e/fixed-rows-bottom-line.spec.ts`.

## `updateSettings` does not recalculate — with one exception

Changing `wordWrap`, `textEllipsis` or a renderer changes row heights, but `updateSettings()` alone does not
re-measure. Callers must follow it with `recalculateAllRowsHeight()`. That is documented in the class JSDoc
and in the guides — it is the contract, not a bug.

**The exception is this plugin's own sampling settings.** `updatePlugin()` re-reads `samplingRatio` and
`allowSampleDuplicates` and, when either actually changed, calls `clearCache()` — which schedules the full
recalculation. That is not a widening of the rule above: those two settings decide *which cells get measured
at all*, so heights measured under the previous values describe a different sample and cannot be kept.
Leaving them applied only to rows measured after the change is what made the setting look inert (DEV-2850).

Three rules hold that in place, and all three are load-bearing:

- **The settings must be re-read in `updatePlugin()`, not only in `enablePlugin()`.** `enablePlugin()`
  returns early on an already-enabled plugin, and `BasePlugin` only re-runs the enable/disable pair when the
  plugin's enabled state itself changed — so a plain settings change never reaches it. This is exactly how
  `samplingRatio` came to be silently ignored on every `updateSettings()` call.
- **An update that omits this plugin's key keeps the stored settings.** `SETTING_KEYS` is `true`, so an
  update that never mentions `autoRowSize` still reaches `updatePlugin()`. `BasePlugin#onUpdateSettings`
  then refreshes the plugin settings from `hot.getSettings()[PLUGIN_KEY]`, not from the payload, so
  `updatePlugin()` reads the user's `samplingRatio`, not the default, and an unrelated
  `updateSettings({ colHeaders: true })` drops no measured height. Before that fallback lived in the base
  class, this plugin restored the settings itself. **This is the common path, not an edge case:** the Vue
  wrapper omits every settings key whose value is unchanged (`wrappers/vue3/src/helpers.ts`, `simpleEqual`),
  so a Vue app sends a payload *without* `autoRowSize` on virtually every prop change. Pinned by
  `__tests__/samplingSettings.unit.ts`.
- **A sampling change in the call that turns the plugin on again clears the cache too.** `enablePlugin()`
  applies the new settings first (`BasePlugin` refreshes them before it), so it records the change
  (`#samplingChangedOnEnable`) for the `updatePlugin()` of the same call, which would otherwise see none and
  keep the heights measured under the old settings.
- **Clear the cache only when a value actually changed.** `updatePlugin()` runs on every `updateSettings()`
  call, and the React and Angular wrappers re-send unchanged settings on every update (React on every
  commit). An unconditional `clearCache()` would therefore re-measure every row on every commit.
  `SamplesGenerator#applySamplingOptions()` returns whether anything changed, which is what that decision
  reads; `AutoColumnSize` uses the same method for the same reason.

`samplingRatio` is resolved by `SamplesGenerator.resolveSampleCount()` rather than by each plugin, so all
three sampling plugins agree on what the option means. Anything that is not a whole number above zero
resolves to `null` (the default). That guard is not cosmetic: parsed raw, `true` and `[]` became `NaN`, and
because `NaN !== NaN` the change check reported a change on *every* `updateSettings()` call and never
converged; a negative value produced a `needed` count that collected no samples at all; and `'6'` compared
as different from `6`.

## Only a full render measures rows, and it measures only the visible band

`calculateVisibleRowsHeight()` hangs off **`beforeRender`**, which `TableView#render()` raises — the engine's
scroll draw does not. So scrolling measures nothing, and a render measures only the rows it draws. On an
ordinary grid that is invisible, because `#onInit` sweeps every row up front through `calculateAllRowsHeight()`.
The one exception is the time a sweep is unsettled, see "A sweep changes the layout once, when it ends" below.

Anything that empties the cache has to put that sweep back, or every row below the fold keeps the default
height for good. That is not a cosmetic default: once a wide wrapping column is scrolled into view the data
cell renders at its content height (a cell never renders shorter than its own text) while the row header
honors the default, so the row headers slide out of alignment and the gap accumulates down the grid
(DEV-2812, reported as DEV-2718).

`clearCache()` with no argument therefore sets `#fullRecalculationScheduled`, and `#onBeforeRender` honors it.
Three rules ride along:

- **The full sweep runs *after* `calculateVisibleRowsHeight()`, never instead of it.**
  `calculateAllRowsHeight()` measures only up to `syncLimit` rows synchronously and leaves the rest to an
  idle sweep, so a grid scrolled past that limit would draw its visible band from heights the sweep has not
  reached.
- **The flag is held, not consumed, when the render cannot measure.** `recalculateAllRowsHeight()` is a no-op
  on a hidden grid, and on a column-less one the measurement writes a near-empty height for every row that
  nothing later corrects (`calculateVisibleRowsHeight()` bails out on that grid for the same reason, with the
  comment "Keep last row heights unchanged for situation when all columns was deleted or trimmed"). Consuming
  the flag in either case would leave the cache empty permanently.
- **The flag is consumed before the sweep, then re-owed if the sweep throws.** Holding it across the call
  would let a re-entrant render reach the branch with the flag still set and recurse; spending it outright
  would leave every unmeasured row at the default height for the instance's life when a renderer throws (the
  ghost table runs the real renderers). Clearing it first and restoring it in a `catch` gets both.
  That `catch` in `#onBeforeRender` covers only the **inline** phase. The sweep hands everything past
  `syncLimit` to an idle task, which is a separate turn no caller's `try` can see, so `calculateAllRowsHeight()`
  guards **both** its phases itself and calls `#abandonSweep()`. Skipping the async one leaves `inProgress`
  stuck at `true` for the instance's life — which silently disables the refresh queue too, since
  `#drainRowRefreshQueue()` refuses to run while a sweep is in flight.
- **`#abandonSweep()` must empty the ghost table, or the retry it enables dies on arrival.**
  `GhostTable#addRow()` pushes its row object **before** it runs the renderers and fills in `.table` only
  once they have all returned, so a renderer that throws leaves a half-built entry behind —
  `{ row: 100 }` with no `table`. `getHeights()` reads `.table` on every row it holds, and only the success
  path calls `clean()`. Left there, the next sweep throws on that leftover instead of measuring, and so does
  every sweep after it. Measured: one throw left 46 stale rows in the table.
- **A guard on the row count rides along with the column one.** Nothing is at stake there — a sweep over no
  rows measures nothing — but holding the flag keeps the work owed until there is something to measure.

`clearCache()` must **not** zero `measuredRows`: the public `isNeedRecalculate()` slices the height map by it,
so zeroing it makes that method answer "nothing to recalculate" at the exact moment every height was dropped.
`AutoColumnSize#clearCache()` leaves its counterpart alone too.

The **selective** forms — `clearCache([rows])` and `clearCacheByRange()` — have the same below-the-fold hole,
and close it differently: they push the cleared rows onto `#visualRowsToRefresh` through
`#queueClearedRowsForRefresh()`, so only those rows are re-measured rather than the whole grid.
`#calculateSpecificRowsHeight()` reads a row from the data, so an off-screen row is no obstacle. That queue is
drained in one synchronous pass, so clearing a very large range buys a correspondingly large measurement on
the next render — the same shape `#onBeforeChange` has always had, and the honest cost of the call the caller
made. A physical row with no visual index (outside the dataset, or hidden by a trimming map) is skipped.

## The refresh queue is held back, never dropped

`#drainRowRefreshQueue()` is the single place the queue is measured, and it refuses two moments — **keeping**
the queue both times, so the rows land at the first moment that can measure them:

- **while a sweep is running**, because the sweep and this pass share one ghost table;
- **while the grid has no columns**, because the measurement writes a near-empty height that, no longer being
  `null`, is never re-measured once the columns come back. That is the same trap the scheduled full
  recalculation is guarded against, and it reached the selective path first: `clearCache([5])` on a
  column-less grid used to leave row 5 holding `0` for good.

It is called from the render **and** from `calculateAllRowsHeight()` — from `loop()`'s completion branch, and
from the top-level `else` that runs when the whole grid fitted inside `syncLimit` and `loop()` never ran at
all. A queue held back by the first condition would otherwise wait for the next full render, which on a grid the
user only scrolls never arrives. Both exits need it: covering only one leaves the contract true on some grid sizes
and false on others. The first exit reaches it through the render it asks for (`#settleSweep()`,
`#applyPendingRowHeights()`), which a non-empty queue alone is a reason for.

The queue (`#visualRowsToRefresh`) is a `Set`. While it is held back, overlapping `clearCache` calls and edits would
otherwise pile the same row up and measure it once per copy, and `#raiseRowsToDraw()` asks it about rows on every
draw, so it must answer without a walk over the queued rows.

## A sweep changes the layout once, when it ends (DEV-4432)

The idle chunks of a sweep store their heights in `#pendingRowHeights`, not in `rowHeightsMap`. A height written
to `rowHeightsMap` moves every row below it, while the scroll position stays, so a grid scrolled far down during the
sweep showed rows far above the ones the user was on after the next draw. The rules:

- **The pending heights are applied in one render, with the viewport held.** `#settleSweep()` sets
  `#pendingRowHeightsOwed` and renders; `#applyPendingRowHeights()`, first in `#onBeforeRender`, stores them inside
  `TableView#keepFirstVisibleRowInPlace()`. Do not store them before that render: under `suspendRender()` the scroll
  position would move over cells drawn for the old one, which leaves a blank viewport until the renders resume. The
  row to hold is asked for the current scroll position, not read from the last draw: an app that scrolls and resumes the
  renders in one task has not drawn the scroll yet. That lookup builds the row height cache first: a row inserted
  while the renders are held leaves it dropped, and a calculator on a dropped cache answers the first row.
- **The rows within `syncLimit` do not wait for the end.** The sweep owed to a column re-measure runs in idle tasks
  alone, so `#settleSyncRows()` applies those rows through a render of their own as soon as it is past them. Held with
  the rest, they kept heights measured at the old column widths for as long as the whole grid took.
  The heights stay in the pending map too, so the sweep still knows it measured them.
  `tests/e2e/web-font-load.spec.ts` catches this on a slow machine only; the unit test of `syncLimit` always does.
- **No render when no drawn height changes** (`#hasPendingHeightChange()`): a grid of equal rows renders nothing more.
- **The rows about to be drawn are measured while a sweep is unsettled** (`#raiseRowsToDraw()`). An unmeasured row is
  drawn as tall as its text, and its header at the default height. `#onBeforeViewRender` covers every draw, a scroll
  included, and the frozen bottom rows. `calculateVisibleRowsHeight()` cannot do it: it reads the rows of the *previous*
  draw. `#onBeforeViewportScrollVertically` covers a screen of rows around a target that is not drawn, before the engine
  sums the heights, then resizes the scroll range; without the resize the browser stops short of the last rows. The
  screen is counted in default-height rows that are shown, never in the rows drawn now: those can be taller than the
  ones around the target, and a hidden block would use the count up. A test of this scrolls with `scrollViewportTo()`,
  not `selectCell()`: the browser scrolls a focused cell into view, which hides a target that landed off the screen.
- **A queued row is measured again there, and leaves the queue.** The refresh queue waits for the sweep to end, so a
  row edited after the sweep passed it would be drawn at the height of its old text.
- **That measurement only raises a row.** The engine chose the rows to draw from the stored heights, so a row lowered at
  that point would leave the viewport short. The end of the sweep lowers it.
- **The newest measurement wins.** While a sweep is unsettled, every write to `rowHeightsMap` goes to the pending map
  too (`#storeMeasuredHeight()`), and every clear clears both (`#clearRowHeight()`). A new write site has to use them, or
  the end of the sweep brings the older height back. `clearCache()` and `#abandonSweep()` empty the pending map.
  `#abandonSweep()` also drops the two owed flags: left on after a listener threw, they kept the sweep unsettled, so
  every draw, a scroll included, measured its rows again.
- **`recalculateAllRowsHeight()` hands over what the sweep in flight measured** (`#storeHeightsOfInterruptedSweep()`).
  Dropping it left every row off the screen at the default height in an app that calls it more often than a sweep
  takes. The heights go through a render: stored with the scroll position alone, the grid stayed blank until the sweep
  ended, because the engine takes its own scroll write as handled and draws nothing for the event. That render runs
  listeners, so `#isHandingOver` stops one that calls the method again from recursing, and `#isFullRecalculation` tells
  the outer call that a listener started the same sweep, so the rows within `syncLimit` are not measured twice. A
  listener that measured a part of the grid only does not stop it.
- **A column resize hands over too; `loadData()` and the fonts do not.** The resize restarts the sweep from a timeout,
  where a render is safe. The other restarts call `#recalculateAllRows()`, which drops
  the heights: they belong to the old data or fonts, and a render in the middle of `loadData()` or `afterFontsLoad`
  comes before the core is ready for it.
- **A measurement that ends inside `syncLimit` settles what an interrupted sweep left.** `calculateAllRowsHeight()`
  that does not overwrite keeps the pending heights, and its synchronous exit hands them over through the same render.
  With nothing pending that changes a height it renders nothing, which the init of a small grid relies on.
- **A sweep walks the rows by visual index, so rows that move under it can be stepped over.** `#rowsMovedInSweep` makes
  it walk once more from the first row it has no height for. Without that walk, a sort during the sweep left rows at
  the default height after it ended, and a scroll to them drew the headers off their rows.
- **It is an index map, so a row inserted, removed or moved during the sweep keeps its height**, and
  `autoRowSize.pending` is in `DERIVED_INDEX_MAP_NAMES` (`translations/indexMapperSnapshot.ts`), so an undo never
  restores it.
- **`getRowHeight()` gives the default for an off-screen row until the sweep ends.** `isNeedRecalculate()` counts a pending
  height as measured.

Not covered:

- An app that again and again, before a sweep ends, replaces the data (`loadData()`), hides the grid, or calls
  `recalculateAllRowsHeight()` while the renders are held gets no height for the rows off the screen. `loadData()`
  always reset every height, so before this rule those rows had one only until the next load. The rows on the screen
  are measured at each draw.
- A wheel *up* into unmeasured tall rows moves the rows in view by what the rows above them gain.
- The synchronous part of a sweep started by `calculateAllRowsHeight()` or a web font on a scrolled grid writes to
  `rowHeightsMap` with no scroll correction. `recalculateAllRowsHeight()` and a column resize do correct it, see the
  next section.
- `recalculateAllRowsHeight()` called while the renders are held scrolls at once, so a scrolled grid shows no rows until
  they resume. Nobody sees that in a `batch()`, which ends in the same task.
- A page or a filter that brings or removes the scrollbar changes the stretched widths, so every row is measured again in
  idle tasks.
- An `updateSettings()` that makes the drawn rows taller moves the view by the rows drawn above it, two or three.

Pinned by `tests/e2e/auto-row-size-scroll-while-measuring.spec.ts`, whose fixture holds the idle tasks.

## A new column width keeps the first row in view (DEV-4441)

A narrower column makes every row taller, and the pixel scroll position then belongs to a row far above. The view is
held in each place that writes heights:

- **The render of the resize** (`#onBeforeRender` while `#columnResizeRecalcScheduled` is on) measures the drawn rows
  inside `keepFirstVisibleRowInPlace()`, the frozen ones included (they set where the view starts). The engine draws a few rows above the view, and their growth alone moved the
  grid by two or three rows. Other renders are not held.
- **The sweep after the resize runs in idle tasks alone** (`#recalculateAllRowsInIdleTasks()`). A sweep with a
  synchronous part writes 500 rows with nothing drawn after it. That took a grid from row 3000 to row 715.
- **`recalculateAllRowsHeight()` stays synchronous up to `syncLimit`**, because callers read the heights after it. It
  holds the row, measures the drawn rows in the same hold, and renders when that scrolled the grid. Those rows go through
  `#measureDrawnRows()`, not `calculateVisibleRowsHeight()`: that one overwrites heights only inside a full render. Without the render the old cells stay on the screen at the
  new scroll position, because the engine takes its own scroll write as handled.

- **The retry of an abandoned sweep holds the row too** (`#isAbandonedSweepOwed`): a grid hidden in the middle of a sweep
  lost its row when it was shown again. `clearCache()` and new data turn the flag off, because they drop the heights the hold is
  computed from.

- **A sweep of every row drops the heights of the trimmed rows** (`#clearTrimmedRowHeights()`). It walks the visual rows,
  so a filtered-out row kept the height from the old column width, and the headers stood off their rows once the filter
  was cleared. A render after a trim change looks for a row with no height (`#hasUnmeasuredRowReturned()`) and measures
  the rows that have none in idle tasks. Never overwrite there: with Filters, TrimRows or NestedRows on, an inserted row
  reports a trim change too, and each insert measured the whole grid again. That sweep jumps over the measured
  rows: idle tasks run tens of milliseconds apart, so walking 20,000 of them took 17 seconds.

Pinned by `tests/e2e/auto-row-size-column-width-change.spec.ts`.

## Stretched columns are measured after StretchColumns (DEV-4444)

`#onBeforeRender` runs before StretchColumns (`PLUGIN_PRIORITY` 40 against 155), and has to: that plugin reads the row
heights to predict the scrollbar. So the heights it sees are from the previous widths.
`#onBeforeRenderAfterStretch` measures again, once the widths of the render are known.

- **It registers with `AFTER_STRETCH_ORDER_INDEX`, not by the order of the plugins.** `updateSettings()` can enable
  StretchColumns later than this plugin.
- **It compares with the widths the rows were measured at** (`#measuredStretchedWidths`), not with those of the last
  render. `loadData()` measures new rows at the same final width, so a comparison between renders sees no change.
- **At init and after `loadData()` the columns are stretched before the rows are measured** (`#measureRowsOfNewData()`).
  Measured without that, every row was as tall as its text in the unstretched column. Do not leave it to the next
  render: an application that scrolls, or calls `recalculateAllRowsHeight()`, in the same `batch()` as `loadData()` needs
  the heights by then, and ended up hundreds of rows away.
- **StretchColumns computes once more after the heights changed** (`recalculateWidths()`). Without it the last column
  stayed short by the width of a scrollbar the grid did not have.
- **The drawn rows are measured at once, the frozen ones included, and the rest in idle tasks.** A window that is
  being resized changes the widths on every frame, and a synchronous part would run each time. Each new width starts
  the sweep over, so the rows off the screen wait until the width stops changing.
- **A measurement already owed is not doubled.** During a column resize its timeout covers the rows. During a sweep of
  AutoColumnSize the listener sets `#rowsOwedToColumnSweep`: `recalculateAllColumnsWidth()` does not.
- **A renderer that throws in the full measurement needs no `catch` here.** `#abandonSweep()` owes it to the next render
  and clears the recorded widths. A throw while the drawn rows are measured has no such cleanup, as in any render.
- **`MAX_SWEEPS_IN_CHAIN` stops a loop.** Heights decide the scrollbar, and the scrollbar the widths. For a text this
  settles, because a narrower column never makes it shorter. A renderer that gets taller in a wider column flips the
  scrollbar for ever. Only the renders a sweep asked for count (`#pendingRowHeightsOwed`, `#syncRowHeightsOwed`). Counted
  over every render while a sweep runs, the fourth width an application set during one sweep was never measured.

Pinned by `tests/e2e/auto-row-size-column-width-change.spec.ts` and `tests/e2e/auto-row-size-stretch-scrollbar.spec.ts`
(which needs scrollbars that take up space).

## The sweep reaches the last row

`calculateAllRowsHeight()`'s `length` is the index of the LAST row, not the row count, so both checks that
decide whether another chunk runs are `current <= length`. With `<`, a last row that a chunk would start on
(`(countRows() - 1) % (CALCULATION_STEP + 1) === 0` from row 0, or the row right after `syncLimit`) was never
measured by the sweep. That stayed hidden while the sweep only filled in empty heights, which a render fills
too, and showed once a sweep had to overwrite a stale one (the measure owed to AutoColumnSize's sweep, below):
the last of 256 rows kept 149 px against 49 px. Pinned by "measures the last row again when it starts a chunk
of the row sweep" in `tests/e2e/auto-row-size-column-sweep.spec.ts`.

## One sweep at a time

`calculateAllRowsHeight()` cancels any sweep still in flight before starting its own, through the
instance-held `#idleSweepTimer`. Every sweep starts at row 0 and covers every row, so the new one subsumes
whatever the old one had left. Two running together would double the work and race on `inProgress`: whichever
finished first would clear it while the other was still writing heights, and `#onBeforeRender` reads that flag
to decide whether the refresh queue is safe to drain. Entry points that can overlap in one frame: `#onInit`,
`#onAfterLoadData`, the column-resize gesture, an explicit `recalculateAllRowsHeight()`, and now a
`clearCache()` that schedules one.

## The rows are measured again when AutoColumnSize's idle sweep ends

AutoColumnSize measures some columns before its listener returns and leaves the rest to idle tasks, and this
plugin measures every row right after, against the widths those columns have then. Text wraps more in a
column that has not been measured yet, so a row is stored taller than it is, and the rows outside the rendered
band keep the extra height for good, since a render measures only the band. Three entry points hit it, and all
three go through `#recalculateAllRowsOwingColumnSweep()`:

- **`init` and `loadData()`** (`#onInit`, `#onAfterLoadData`). On a grid with this plugin, AutoColumnSize keeps
  its exact path, which still measures only `syncLimit` columns and one chunk (about 102 columns by default) and
  sends the rest to idle tasks at the default width. A row with a long text in column 120 stayed 149 px tall
  against 49 px on the exact path, after both sweeps ended and after any later render.
- **A web font** (`#onAfterFontsLoad`, DEV-199), after AutoColumnSize's listener (both register `afterFontsLoad`
  with the same order index, and AutoColumnSize enables first). That listener measures one chunk of columns and
  leaves the rest at their fallback-font widths.

The helper measures the rows at once and sets `#rowsOwedToColumnSweep` while AutoColumnSize's sweep is still
running; the first `#onBeforeRender` of a visible grid (with rows and columns) that finds the sweep over measures
every row again from idle tasks only (`#recalculateAllRowsInIdleTasks()`, `#measureRowsInIdleTasksOnly`). The
band on screen is measured just before, by `calculateVisibleRowsHeight()`, against the final widths, so the
render draws it right; the idle sweep starts at row 0 and measures the band once more. Do not route it through
`#fullRecalculationScheduled`: that sweep measures `syncLimit` rows and one chunk synchronously, a task as long
as the init measure, inside the render that ends AutoColumnSize's sweep (about 0.9 s on a 10k × 150 grid of
varied text, measured by hand for this change). Like any sweep, it renders once when it ends and a drawn height
changed: without that render the scroll height stayed at the old heights (14390 px against 10050 px with 10 long rows in 300) until the next `render()`. An idle chunk that
finds the grid hidden abandons the sweep (`#abandonSweep()`, which owes a full recalculation), as does one that
throws: measured in a hidden root, every row was stored at 0 px. That check covers every sweep's idle chunks,
not only this one. The render that starts it comes by itself: AutoColumnSize draws when a re-measure sweep ends (the font path),
and when any other sweep ends in an idle task, with or without this plugin (a fill-only render, see "A grid
with AutoRowSize enabled keeps the exact path" in `../autoColumnSize/AGENTS.md`). Both halves are needed: without
the flag the render measures only the band, and without the render the flag waits for one that may never
come. The check reads `isReMeasurePending()` (the public `inProgress` field, or a re-measure AutoColumnSize owes
its next render), and a sweep AutoColumnSize restarts in the same render reads as still running, because its
`beforeRender` listener runs first. Pinned by `tests/e2e/auto-row-size-column-sweep.spec.ts`, which compares
the heights with a grid that measures every column before `init` returns, and by "measures the rows again once
the column re-measure ends" in `tests/e2e/web-font-load.spec.ts`.

## Listeners stay bound while disabled — deliberately

`disablePlugin()` leaves the height-recalculation listener active, because ManualRowResize's
double-click-to-autofit needs it even with `autoRowSize: false`.

Heights are also kept unchanged when every column is deleted or trimmed.

## The first full measure stays on the `init` hook, on purpose

Every other plugin that parked init work on `init` or `afterInit` moved it to the ready step
(`onGridReady()`, `../base/AGENTS.md`). This one keeps its `init` listener. The steps run in
`PLUGIN_PRIORITY` order, so a step of this plugin would run at 40, before the plugins that build what it
measures: NestedHeaders (280) builds the header labels, MergeCells (150) the merges, and Pagination (900)
the page. Measured from a step, the rows and the header height would be measured before that state exists
(for AutoColumnSize that is the empty-label width defect PR #14080 fixed). Every ready step now runs before
the `init` hook, so `init` is the point where the other plugins' state is in place and the first render has
not run yet. AutoColumnSize keeps its listener for the same reason.

## Size writes fire no execution hooks (DEV-4193)

Every batched write to `rowHeightsMap` goes through `this.hot._batchExecutionWithoutHooks()`, never through
`batchExecution()`. Both methods suspend the execution, open a `'batch'` operation, and flush the index cache
on a forced resume. Only `batchExecution()` fires `beforeSuspendExecution`, `afterSuspendExecution`,
`beforeResumeExecution`, and `afterResumeExecution`. The render that ends a `batch()` runs after the batch
resumed the execution, so a size write made with `batchExecution()` there fired a second full cycle of the
hooks for one `batch()` call, and one more cycle on every render. The hooks report the batches an application
or a feature makes, so a new size write uses the silent method too.

The public `clearCache()` and `clearCacheByRange()` with a list of indexes batch the same way, so they are silent as well. The
full `clearCache()` calls `rowHeightsMap.clear()` with no batch at all: it suspends nothing and fires nothing.
Pinned by `src/__tests__/core/executionSuspendHooks.unit.js`.

## Where to look next

- The shared pipeline, sampling rules and refresh-queue behavior: `../autoColumnSize/AGENTS.md`.
- Row *header* widths, which run their own sampler on column `-1`: `../autoRowHeaderSize/AGENTS.md`.
- Storing user-dragged heights instead of computing them: `../../utils/manualResize/AGENTS.md`.
- Merged-cell interaction has its own spec: `__tests__/mergeCells.spec.js`.
- Plugin contract, lifecycle, priorities: `../base/AGENTS.md`.

## Testing

- `npm run test:e2e --prefix handsontable -- --testPathPattern='autoRowSize'`
- `npm run test:unit --prefix handsontable -- --testPathPattern='rowHeightsInteraction'`
