# ColumnSummary plugin — sum / min / max / count / average rows

The `columnSummary` plugin computes a value over a range of a column and writes it into a destination cell.
Read this before touching `columnSummary.ts` (the calculations), `endpoints.ts` (endpoint configuration and
bounds) or `utils.ts`.

The plugin is unusual in two ways, and both are the source of most of its bugs:

1. **It writes into the grid's own data.** The result is a real cell value, put there with `setDataAtCell`
   under the source `'ColumnSummary.set'` (or `'ColumnSummary.reset'` for a batch).
2. **Endpoint coordinates are PHYSICAL.** `destinationRow`, `destinationColumn`, `sourceColumn` and every
   range bound are physical indexes, on both axes, and every Handsontable call that reads or writes a cell
   takes a visual one. See "Translate at every call" below.

## Under a value overlay: calculate on committed values, write past it by source (PendingChanges)

- **`calculate()` runs inside `this.hot._runOnCommittedValues('summary', …)`**, so while PendingChanges
  holds pending values a total is the committed one (AG Grid aggregation does the same: its Batch Editing page, https://www.ag-grid.com/javascript-data-grid/cell-editing-batch/), `custom`
  functions included, since they run inside. The total moves on `commit()`: the commit fires one
  `afterChange` (source `'pendingChanges.commit'`) and `#onAfterChange` refreshes the changed endpoints.
  During the session the edits' `afterChange` is held, so nothing refreshes; `discard()` leaves the total
  where it was.
- **The re-anchor emptiness probe reads committed values too.** On a row removal a `reversedRowCoords`
  endpoint re-anchors only onto an empty slot (`endpoints.ts`, the `isRemoval` branch); that
  `getSourceDataAtCell()` runs inside `_runOnCommittedValues('summary', …)`, so a pending value in the slot
  does not decide it.
- **The results are written with NO suspension and pass through by source.** Every write goes through
  `setDataAtCell(…, 'ColumnSummary.set' | 'ColumnSummary.reset')`, and PendingChanges lets those two
  sources through to the data source (`CellValueOverlay#write(…, source)` declines them, and `holdChanges()`
  answers `false`, so their `afterChange` fires at once). A result is derived from committed values, so it
  is committed data and never becomes a pending change. Because the overlay is not suspended, the change
  hooks of a summary write (`beforeChange`, `afterChange`, a validator) run with the pending layer in
  force: a listener that reacts to a summary write and writes another cell writes a pending change. Do not
  wrap the writes in `_runWithoutValueOverlay()` / `_runOnCommittedValues()`: an earlier draft did, which
  sent those listener writes to the data source, and a numeric (validated) destination landed after the
  suspension ended (its validator answers a task later) and became a pending total that joined every
  commit and went blank on `discard()`. Changing a source name breaks the pass-through
  (`PASS_THROUGH_SOURCES` in `../pendingChanges/pendingChanges.ts`).
- **`#writeCachedResults()` is the one batch write.** The four batch paths (`resetAllEndpoints()`,
  `refreshAllEndpoints()`, `refreshChangedEndpoints()`, `refreshEndpointsBySourceColumns()`) write the
  cached results through it as one `ColumnSummary.reset` change and empty the cache; the single-endpoint
  `render` branch of `setEndpointValue()` writes with `ColumnSummary.set`. A new write site uses one of
  those two sources, or its result becomes a pending change.

Pinned by `__tests__/committedReads.unit.js` (with PendingChanges and with a test overlay). The user-visible
side is `tests/e2e/pending-changes-committed-views.spec.ts` (text and numeric totals, commit, discard).

## Never compare an endpoint row against `countRows()`

`countRows()` counts only *visible* rows, and it shrinks whenever a plugin trims — NestedRows collapsing a
group, TrimRows, Filters. Endpoint rows are physical, so the count to compare against is
`countPhysicalRows()` (`rowIndexMapper.getNumberOfIndexes()`).

Two related helpers, with a deliberate split:

- `countAddressableRows()` = physical count capped by `maxRows`, normalized the way `DataMap#getLength` does
  it (`0` or less → zero rows; anything falsy → no cap). It exists for settings *defaults* that need a row
  count.
- `isEndpointOutOfBounds()` is the *bounds check*, and a **trimmed destination row is deliberately not
  reported as out of bounds** — the row exists, it is only hidden. A row that is *visible* but past
  `maxRows` **is** out of bounds, because the grid renders no cell for it.

## Trimmed destinations behave in a specific, documented way (DEV-2587, #11674)

- **Writing to a trimmed destination throws** in `DataMap.set`, so the write is skipped. The result stays on
  the endpoint object and the cell keeps its previous value.
- **Nothing re-runs the endpoints on untrim.** A destination hidden at the moment of a change therefore
  shows a stale value until the next recalculation that runs while the row is visible. That is a known,
  accepted limitation — do not "fix" it by re-running on every untrim without measuring the cost.
- **A trimmed row's cell meta cannot be read**, so the `columnSummaryResult` class is unavailable and a
  hidden summary row would be summed as plain data, inflating every summary covering it. The fallback is
  `endpoints.isSummaryDestination(row, col)`.

  **The two tests are exclusive, not OR-ed**, and that matters: a *visible* destination cell still holds the
  user's own value on the first calculation pass, before any result was written, and that value counts
  toward the summary. Three long-standing specs pin exactly that.

## A summary result is skipped unless the reading endpoint opts in (DEV-495)

`getCellValue()` returns `null` for a cell that holds a summary result, so a range that covers another
summary's destination does not count it. An endpoint with `includeSummaryResults: true` reads that
destination through `#readIncludedSummaryResult()` instead. The option is off by default and stays off.

- **The skip is what keeps a whole-subtree range from double counting.** A parent range that spans its
  children's subtotals would count every leaf twice. Never flip the default: measured, `count` goes from 5
  to 6.
- **The included value comes from the endpoint object of the same pass, never from the cell.** Cell writes
  are batched, and a trimmed destination is never written, so the cell can hold a stale or no value.
  `Endpoints#resolveDependencyResult()` calculates the dependency on demand and applies its `roundFloat`.
  A dependency whose `roundFloat` gives a string (`roundFloat: 0`) still sums, because the built-in types
  test every value with `holdsNoNumber`, and the summing ones convert it with `Number()`.
- **The memo lives for at most one pass, and only a pass that has the option uses it.**
  `#passCalculated` holds the endpoints already calculated, so a dependency is calculated once per pass,
  whatever the declaration order. `#passIncludesResults` (read from the endpoints
  `cacheSummaryDestinations()` receives) turns the memo off for a grid with no `includeSummaryResults`
  endpoint: there every endpoint is calculated each time it is asked for, as before the option, so a
  `custom` function runs as many times as it did (pinned: three custom endpoints with a nested
  `refreshAllEndpoints()` log `A, nested, A, B, C, B, C`). `#runPass()` drops the memo when the outermost
  pass exits, and `cacheSummaryDestinations()` drops it whenever it runs.
- **`endpoint.result` holds the rounded value outside a calculation, and the memo never writes it.**
  `setEndpointValue()` rounds `endpoint.result` in place, and `resolveDependencyResult()` rounds it the
  same way and keeps the rounded value on the endpoint. Rounding a rounded result gives the same value
  back (`roundFloat()` returns a string unchanged), so an endpoint calculated only as a dependency, and
  one included after it was written, both keep a `result` equal to the cell. An earlier version put the
  raw memoized result back, and `getAllEndpoints()[i].result` read `3.345` beside a cell showing `3.35`.
- **A refresh that starts inside another pass is a pass of its own.** A cell read can run a pending
  Formulas resync, which refreshes the endpoints again. The three refreshes of a set
  (`refreshAllEndpoints()`, `refreshChangedEndpoints()`, `refreshEndpointsBySourceColumns()`) call
  `#runPass(callback, true)`, which gives a nested pass its own `#resolving`, memo and loop warning, and
  puts the outer `#resolving` back on exit. The endpoint the outer pass is still calculating is not part
  of a loop in the nested one. Sharing the guard reported a loop that did not exist: the nested parent
  read `null` for the dependency (11 in place of 35) and the wrong value stayed memoized for the outer
  pass. After the nested pass the outer memo starts empty, so the outer pass calculates a dependency
  again (a recalculation, never a stale value). `#calculateInPass()` removes the endpoint from the
  `#resolving` set it added it to, because the field can point at another set by then.
- **Identity-keyed state must use the pass's own endpoint array.** A function-form `columnSummary` returns
  new endpoint objects on every call, so `#passResults`, `#resolving` and `#destinationEndpoints` hold or are
  keyed by the objects of the pass's endpoint array (the one `cacheSummaryDestinations()` received), never
  by a fresh `getAllEndpoints()` result.
- **The own-destination check compares coordinates as well as identity.** A nested pass under function-form
  settings swaps the destination cache for new endpoint objects while the outer endpoint is still being
  calculated, so its own destination answers a copy of it. Identity alone double counted (254 instead of
  127); `includeSummaryResults.unit.js` pins it.
- **`#resolving` is deliberately not cleared in `cacheSummaryDestinations()`.** A `try`/`finally` in
  `#calculateInPass()` keeps it balanced, and the method also runs lazily from a cell read in the middle
  of a calculation, where clearing would drop the cycle guard of the calculation that is running. A
  nested pass swaps the set in `#runPass()` instead (see above). Two endpoints that include each other
  warn once per pass, and the result that closes the loop counts as empty.
- **`#withDependents()` exists because the refresh paths select by `sourceColumn`.** An edit in a leaf
  column selects only the endpoints reading that column, so a parent that reads a subtotal column would
  stay stale. The method adds every `includeSummaryResults` endpoint whose range covers the destination row
  of another selected endpoint and whose source column is that endpoint's destination column, repeated
  until the set stops growing, so a change reaches a parent through several levels. It returns at once
  when no endpoint has the option, so a grid without it pays one `filter()`. Each sweep indexes the
  destination rows of the selected endpoints by column, sorted, and a candidate looks its ranges up
  with a binary search: comparing every candidate with every selected endpoint cost n² range checks and
  one array per candidate on every edit.
- **The XLSX export writes an `includeSummaryResults` destination as its value, never as a formula.**
  The export leaves every summary destination out of every formula's ranges, so a formula would
  recalculate to the direct rows only. `ExportDataProvider` marks the descriptor
  (`includesSummaryResults`) and `buildSummaryFormula()` answers `null` for it. See
  `../exportFile/AGENTS.md`.
- **The refresh order of a grid without the option must not change.** When no selected endpoint has
  `includeSummaryResults`, `#withDependents()` returns the endpoints in the order the caller collected them:
  change order for `refreshChangedEndpoints()` (each change in turn, every endpoint reading its column in
  declaration order, each once), declaration order for `refreshEndpointsBySourceColumns()`. The order is
  observable: the entries of the `ColumnSummary.reset` batch, the value that lands when two endpoints share a
  destination, and the call order of `custom` functions. Once an endpoint with the option takes part, the
  set is refreshed in declaration order, as `refreshAllEndpoints()` does. An acyclic result is the same in any
  order, but a loop of endpoints that include each other is broken at the endpoint calculated first, so
  declaration order keeps the break where the initial pass put it (refreshed in change order, the loop in
  `includeSummaryResults.unit.js` read 11 instead of 127 after an edit).
- Pinned by `__tests__/includeSummaryResults.unit.js` and
  `tests/e2e/column-summary-include-summary-results.spec.ts`.

## Empty ranges report "Not enough data", not `NaN` (DEV-2691)

`min` and `max` have always returned the `NOT_ENOUGH_DATA` string for a range with nothing to calculate
from. `average` now does the same: an all-empty range divides by zero, and a malformed range bound makes the
count negative or `NaN`. The guard is `!Number.isFinite(entriesCount) || entriesCount <= 0` — check the
count, not the sum.

## `holdsNoNumber` is the calculation gate for "this cell has nothing to add" (DEV-2776, #5905)

Every **built-in** summary type decides emptiness through that one helper in `utils.ts` —
`getPartialSum`, `getPartialMinMax` and `countEmpty` all call it — so a change there moves `sum`,
`min`, `max`, `count` and `average` together. That is the point: they must agree on what "empty"
means. A `custom` function calls nothing and is on its own.

**The trap it exists to close:** the global `isNaN()` coerces with `Number()` first, and `Number('')`
is `0`, not `NaN`. So a bare `isNaN(value)` reports an empty string as a real value, and the two
summing sites then run `Number(rawValue)` and turn it into an actual zero. That is not theoretical —
the Delete key clears a cell to `null`, but clearing it **in the editor** stores `''`, and data loaded
from a backend routinely carries `""`. The symptom was `min` returning `0` for a column of 10/20/30
and `count` counting the blank. `' '` and `'  '` coerce the same way, hence the `trim()`.

Three things not to "fix" on top of it:

- **Booleans deliberately still count.** `true` coerces to `1`, and a `sum` summary over a `checkbox`
  column is how you count the ticked boxes. Excluding them would break that.
- **`getCellValue`'s data-type check is a second numeric gate, and it is meant to disagree.** It still
  asks `isNaN(Number(cellValue))`, and it answers a different question: *is this bad data worth
  telling the user about?* A letter is (it throws when `suppressDataTypeErrors` is `false`); a blank
  cell is not. Unifying the two would make an empty cell raise "not in a numeric format", which is
  wrong — an empty cell is not a data-type error. Keep them separate and keep the split deliberate.
- **`forceNumeric` is not the same rule, so do not "align" the two.** It runs `parseFloat`, which
  agrees on empty strings (`parseFloat('')` is `NaN`) but *disagrees* on booleans —
  `parseFloat(true)` is `NaN`, so a checkbox column summed with `forceNumeric: true` yields `0`.
  It also throws on an empty cell when `suppressDataTypeErrors` is `false`, except inside a default range
  (see DEV-2995 below). It is the opt-in
  "parse a number out of text" path, not the reference implementation.

## Translate at every call: the endpoints are physical, the API is visual (DEV-145)

The guide documents all four coordinates as physical, and the plugin stores them that way. Every call that
touches a cell takes **visual** coordinates, so each one translates first: `getCellValue` (`getDataAtCell`,
`getCellMetaTransient`), `setEndpointValue` and `refreshCellMetas` (`getCellMetaTransient`,
`_setCellMetaDeclarative`, `setDataAtCell`), `resetEndpointValue`, and the DEV-144 re-derive block. The
Formulas listener is the exception: it passes the physical `sourceColumn` straight to
`columnAxisSyncer.getHfIndexFromPhysicalIndex()`. The other direction matters too:
`refreshChangedEndpoints` gets a `prop` from `afterChange`, and `propToCol()` answers with a VISUAL column,
so it goes through `toPhysicalColumn()` before it is compared with `sourceColumn`.

Until DEV-145 the columns were passed through raw, so they acted as visual indexes while the result value
and its meta (both physical-keyed) travelled with the column on a move. The endpoint then pointed at a
different column than its own result. Editing the moved column left its summary stale, and editing the
column that moved into the old position wrote a second summary there.

Three rules follow:

- **`getSourceDataAtCell(row, column)` takes a PHYSICAL row and a VISUAL column.** It resolves the column
  through `colToProp()`, so the trimmed-row fallback in `getCellValue` and the DEV-144 removal check both pass
  `toVisualColumn(physicalColumn)`. `isSummaryDestination()` is keyed by physical coordinates and takes the
  physical column unchanged.
- **A move needs no coordinate update, and no column-move hook exists on purpose.** The data and the meta
  are physical-keyed, so an index permutation (ManualColumnMove, ManualRowMove, sorting, undo of a move)
  leaves every endpoint pointing at the same column and the same records. `afterRowMove` still recalculates
  whenever `orderChanged` is set, for NestedRows (below) and for a `custom` function that reads the row
  order. Do not narrow it to `custom` endpoints to save the no-op undo step the rewrite costs: that broke
  the NestedRows "moving rows between groups" spec. Before
  DEV-145 that hook rewrote the ranges through `extendEndpointRanges()` + `recreatePhysicalRanges()`,
  which re-read the already-physical ranges as visual ones and corrupted them on every move after the
  first. Do not bring back a range rewrite: a row moved out of a range still counts, and one moved into it
  does not, because a range names records, not visual positions.
- **NestedRows is the exception: its row move is a data splice, not a permutation.**
  `nestedRows/utils/rowMoveController.ts` moves the record through `dataManager.moveRow` and
  `spliceCellsMeta`, so the physical indexes themselves shift. Under NestedRows a fixed physical range
  therefore behaves like a fixed visual one (a record dragged out stops counting, and the next one slides
  in), and a dragged summary row carries its stale result and class away while the destination index
  receives whatever record lands there. That was true before DEV-145 as well. The guide's NestedRows
  example uses the function form, which re-reads its settings and is not affected.
- **A column that has no visual index is skipped, not guessed.** Every translation checks for `null`,
  the same way a trimmed destination row is skipped.

## Structure alterations shift in the physical space (DEV-145)

`afterCreateRow`/`afterCreateCol` report the VISUAL index of the first inserted row or column, and
`afterRemoveRow`/`afterRemoveCol` report the physical indexes they took out. One caller breaks the first
rule: NestedRows' `addChild()` and the parent branch of `addChildAtIndex()` (`nestedRows/data/dataManager.ts`)
run `afterCreateRow` with a physical index. Its own collapsed groups do not make that wrong:
`beforeAddChild` opens the collapsed-rows stash, so every group is expanded while the hook runs and the
two indexes coincide (measured: all rows untrimmed, `toPhysicalRow(index) === index`, pinned in
`moveAndPhysicalCoords.unit.js`). It is wrong only when ANOTHER trimmer (Filters) is active at the same
time. Comparing a physical endpoint
against that visual index is right only for the identity order, so `#createPhysicalIndexShift()` works in the
physical space instead:

- An insertion translates the reported index back with `toPhysicalRow()`/`toPhysicalColumn()` (which, after
  the insert, is the first inserted physical index) and moves every index at or past it.
- A removal moves an index down by the number of removed physical indexes at or before it. A **range
  start** counts only the removed indexes strictly before it, so a start whose own row was removed lands on
  the next surviving row instead of pulling the range onto the previous record. A range whose rows were
  all removed (its shifted end falls below its shifted start) is dropped, and a single-row range `[row]`
  is treated as `[row, row]` for that test.

With the identity order both rules give exactly what the old visual comparison gave. `shiftEndpointCoordinates()`
applies the shift to **each coordinate on its own** (the destination, `sourceColumn`, and every range bound),
because they can sit on different sides of the alteration. Before, the source column and the ranges only
moved together with the destination, so a summary placed ABOVE its range kept the old range bounds when a row
was inserted inside it, and a source column on the far side of an insertion was shifted onto another
column. `alterRowOffset`/`alterColumnOffset` still carry the destination's shift into `resetAllEndpoints()`,
which clears the old result and runs the bounds gate. The function-form settings path is unchanged: it
re-reads the settings function on the next render instead.

Known residuals, both identical to what the visual comparison gave before:

- Removing an endpoint's own `sourceColumn` or `destinationColumn` collapses it onto the preceding index, so
  the summary silently moves to (or sums) the previous column.
- Removing the destination row makes the reset clear, and the refresh overwrite, the preceding row's cell.

## The endpoints are computed in the ready step

`enablePlugin()` and `updatePlugin()` compute nothing. The ready step (`onGridReady()`,
`../base/AGENTS.md`) parses the endpoints and writes the summaries once after each enable or update, when
the data is loaded and the editor manager exists (`setDataAtCell()` throws without one). `#endpointsOwed`
is set by `enablePlugin()` and cleared by whichever path computes them, so `onDataReady()` and the step
never both run `initEndpoints()`. That covers what used to take three paths: the `afterInit` listener at
init, `updatePlugin()` on a live grid, and its `this.hot.view` guard for a settings update made while the
grid is still being built (the sheets bar applying its opening sheet), which checked the endpoints against
the data the grid held before the sheet loaded. A direct `enablePlugin()` call used to compute nothing.

At init the step runs before the `init` hook, and core holds the renders the writes ask for, so the first
render draws the summaries and the grid renders once. A consequence for hook order: the summaries'
`afterChange` (`ColumnSummary.set`) now fires before the `init` hook and before the init load's own
`afterChange`. Pinned by `__tests__/readyStep.unit.js`.

**An `afterUpdateSettings` listener sees the summaries before the update.** The step of an
`updateSettings()` that changes `columnSummary` runs after the call's `afterUpdateSettings` listeners and
before its render, so the grid draws the new summaries while such a listener still reads the old ones. When
the same call also passes `columns`, core has reset the cell meta by then, so the listener also reads a
summary cell that is not read-only yet (`#onAfterUpdateSettings` re-applies the meta of the endpoints it
holds, and the update replaced those with endpoints the step has not parsed). Before, `updatePlugin()`
computed them on a live grid, behind the `this.hot.view` guard this step replaced. Documented as a behavior
change; not worked around, because the listener runs before any step can.

## `exportEndpointSettings()` gives back the endpoints where they are now

A row or column alteration moves an endpoint, while `this.settings` keeps the declared positions.
`ColumnSummary#exportEndpointSettings()` (`@private`, through `Endpoints#exportSettings()`) answers the
current endpoints in settings form, so a caller that applies the settings again later (the sheets bar,
on a return to a sheet) does not write a summary over the data cell an insert moved into the declared
position. A `reversedRowCoords` destination is given back as the offset from the bottom it has now
(`countAddressableRows() - destinationRow - 1`), not the declared `reversedRowOffset`: a removal that
leaves the summary parked above a data row, or a `minSpareRows` row that an `auto` insert adds below it,
changes that offset, and re-applying the declared one wrote the total over the data row. A whole-table
default range is left out so it keeps following the table. An explicit `ranges: []` is exported as `[]`,
because leaving the key out would make the return parse it as the whole-table default.
The function form answers `null`, because it reads its settings again on every pass.

## Styling uses `_setCellMetaDeclarative`, not `setCellMeta`

`readOnly` and the `columnSummaryResult` class are written through `hot._setCellMetaDeclarative()`. That is
an **internal** Core method, deliberately kept off the public `HotInstance` type — this plugin reaches it
through a local `HotInstanceInternal` type.

Why it exists: such meta must survive the viewport meta eviction (DEV-1945) but must *not* be recorded as
user-defined, so an `updateSettings` cache reset clears it and it is re-applied for the current endpoints.
It fires neither `beforeSetCellMeta` nor `afterSetCellMeta` and **cannot be vetoed** — matching the direct
DOM write it replaced.

`refreshCellMetas()` exists because `updateSettings({ columns })` resets cell metas to their initial state, and so does a payload with `cells` or `cell`, or a call that really changes the grid-level `type`. `#onAfterUpdateSettings` therefore names all four; pinned by `__tests__/cellMetaReset.unit.js`.

## A read-only summary cell is locked by a `beforeSetCellMeta` veto (DEV-148)

The plugin owns the `readOnly` state of a destination whose endpoint is `readOnly` (the default), and
nothing else may clear it. `#onBeforeSetCellMeta` vetoes every `setCellMeta(row, col, 'readOnly', falsy)`
on such a cell, and `#onBeforeRemoveCellMeta` vetoes `removeCellMeta(row, col, 'readOnly')`, which unlocks
it just the same. `isLockedSummaryCell(visualRow, visualColumn)` is the predicate, backed by
`Endpoints#isReadOnlyDestination()`, which reads the same per-pass `#summaryDestinations` cache as
`isSummaryDestination()`. The cache now maps each destination column to its endpoint's `readOnly` flag.

Why a veto, and not just a smarter menu item: the menu click is only one of four write paths that
unlocked the cell. The other three:

- **Undo of a column toggle.** The old `ReadOnlyToggleAction.undo` wrote `Boolean(stateBefore[row]?.[col])`
  over the whole range. A "make read-only" click records an **empty** snapshot by design (every toggled
  cell was writable), so undo wrote `false` onto the summary.
- **Redo** wrote the toggle's value over the whole range.
- **A direct `setCellMeta` or `removeCellMeta` call.** It held until that endpoint was next
  recalculated (a change in its source column), which re-applied `readOnly`. That is the "comes back
  after a reload" symptom in the ticket, and it can last indefinitely.

Known limit, inherited rather than introduced: under `manualColumnMove` the lock's cache and the
declarative meta it protects can name different cells until the endpoint's next refresh. There is no
`afterColumnMove` refresh, the declarative meta stays on its physical column (`metaManager` stores it
that way, translation-invariant), and `destinationColumn` is read as a visual index by the meta writers
but as a physical one by `resetEndpointValue`. Concretely: `getPlugin('manualColumnMove').moveColumn(1,
0)` on a summary configured `destinationColumn: 1` moves that physical column - and its `readOnly` +
`columnSummaryResult` meta with it - to visual column 0, while the cache still names column 1 as locked,
until the next recalculation re-stamps column 1 per the writers' own (also stale) convention.

`isLockedSummaryCell()` confirms a cache hit against the cell's own current `readOnly` flag and
`columnSummaryResult` class before trusting it, which closes the half of this that is a usability
regression: a plain cell that moved into the stale cached column is never reported as locked, because it
carries neither signal. It does **not** close the other half - immediately after such a move and before
any recalculation, the real summary (now sitting at the moved-to column) has no cache entry for that
column at all, so the menu can unlock it in that narrow window. Fixing that fully belongs to column-move
support for the plugin as a whole, not to the lock; a live-meta-only redesign (dropping the cache and
keying off `readOnly` + `columnSummaryResult` alone) was considered and rejected, because a
`readOnly: false` endpoint's cell also carries the class, and a user manually toggling it to `readOnly:
true` through the very menu item this file exists to fix would then read as permanently locked.

Three rules the lock follows:

- **It never blocks the plugin itself.** Its own writes go through `_setCellMetaDeclarative`, which fires
  no hooks. That includes the vacated-cell `readOnly: false` reset in the `reversedRowCoords` re-derive.
- **An endpoint configured `readOnly: false` is not locked.** Its cell toggles like any other, as before.
- **The column is passed as is**, the same way `refreshCellMetas` and `setEndpointValue` address
  `destinationColumn` when they write the meta. Do not "fix" it to a physical column in the predicate
  alone, or the lock and the meta it protects land on different cells.

The "Read only" menu item (`utils/menu/predefinedItems/readOnly.ts`) asks
`getPlugin('columnSummary').isLockedSummaryCell()` too. It leaves locked cells out of its mark, its
direction check, and its write loop, and it hides itself when nothing in the selection can be toggled.
Its "make writable" undo snapshot records a locked cell as it really is (read-only), so that undo
writes `true` back; the "make read-only" snapshot is empty, and undo's `false` for the summary is what
the veto stops. The veto is the safety net for everything the item itself cannot reach. See `../../utils/menu/AGENTS.md`.

## A `reversedRowCoords` endpoint is anchored to the bottom and must be re-derived on alteration (DEV-144)

`reversedRowCoords: true` means the destination is counted from the **bottom** of the table, so
`destinationRow: 0` is the last row and the summary must follow the bottom as rows are added or removed.
`assignSetting()` resolves that once, at parse time, into an absolute physical index
(`countAddressableRows() - destinationRow - 1`) and keeps **only** the boolean — so the original
offset-from-the-bottom is otherwise lost. It is preserved on `endpoint.reversedRowOffset` for exactly this
reason.

The array-form `resetSetupAfterStructureAlteration()` shift moves an index only when the alteration sits
**at or before** it (see "Structure alterations shift in the physical space" below). That is correct for a
fixed (non-reversed) endpoint, and it happens to be correct for a reversed one when a row is inserted
*above* the anchor. It is **wrong** for a row appended *below* the anchor, because an append past the last
row sits after every index. That left the summary parked on the old last row instead of moving down
(DEV-144). So after the generic shift, every reversed **row** endpoint re-derives `destinationRow` from
`countAddressableRows()` and its stored offset. The generic `resetAllEndpoints()` pass already ran first
and cleared the old destination cell's **value** (its `alterRowOffset` is 0 for a below-anchor alteration,
so it clears the pre-move position); the refresh afterwards writes the value onto the new anchor.

`reversedRowOffset` is the caller's original offset-from-the-bottom, kept because `assignSetting()` resolves
the reversed destination into an absolute index and would otherwise lose it. It is an **internal** field:
it is deliberately *not* declared on the exported `EndpointConfig` interface (it rides the interface's
`[key: string]: unknown` index signature) and `parseSettings()` never copies it, so a caller cannot set it.

Three rules the re-derive follows, each with a reason:

- **The vacated cell is fully de-summarized.** When the anchor moves, the old cell's value is cleared by
  `resetAllEndpoints()` and its declarative `readOnly` + `columnSummaryResult` class are dropped with
  `_setCellMetaDeclarative(...)` — otherwise it stays uneditable and `getCellValue` keeps treating it as a
  summary result, so it never counts in any range. `readOnly` is reset to `false` (the schema default), not
  to a column-level override the cell may carry; the cell had shadowed that override since the initial
  parse, so this is not a new shadow, but it is an approximation rather than a true cascade restore.
- **A removal never re-anchors onto occupied data.** On a removal the re-derived slot can be a row that
  already holds user data; moving there would let the refresh overwrite it. So the move is gated on the
  target cell being empty and the endpoint is otherwise left parked (non-destructive, matching pre-fix
  behavior). An **insert** re-anchoring onto data *is* allowed — it mirrors the initial parse planting the
  anchor on whatever the reversed slot holds. Residual: a parked endpoint sits at a stale offset until the
  next alteration frees the slot.
- **A below-zero re-derive warns and parks.** Enough removals drive `count - reversedRowOffset - 1`
  negative; the re-derive raises the out-of-bounds warning and leaves the endpoint parked at its last
  valid row rather than storing the negative index. Storing it would poison the all-or-nothing bounds
  check in `resetAllEndpoints()` — one endpoint below zero would make later alterations skip clearing
  every sibling. For the same reason the lower bound is handled here, not added to
  `isEndpointOutOfBounds()` (which that shared gate calls).

`reversedRowCoordsAlter.unit.js` pins the add, remove, data-safety, multi-endpoint, and out-of-bounds cases.

## A default `ranges` follows the table; an explicit one never does (DEV-2995)

An endpoint with no `ranges` gets the whole table, `getDefaultRanges()`: `[[0, countAddressableRows() - 1]]`,
or no range at all for an empty table (`[0, -1]` would read row `-1`). It was resolved once, at parse time.
The generic alteration shift moves a bound only when the alteration sits at or before it, so a row appended
past the end stayed outside the range, the same parse-time root as DEV-144. `loadData()`, `updateData()`
and the `afterChange` refresh never re-parse either. `assignSetting()` therefore marks such an endpoint with
the internal `rangesFromDefault` flag (not on `EndpointConfig`, never copied by `parseSettings()`), and
`refreshAllEndpoints()` and `refreshChangedEndpoints()` re-derive its range first, through
`#rederiveDefaultRanges()`.

- **Only the flag decides.** An explicit range names records and must not auto-grow, so it is never re-derived.
  `ranges: []` is an explicit range too: it summarizes no rows, the same result as an empty table, and
  carries no flag. It used to leave `ranges` unset. In 17.x `objectEach` skipped the unset value, so `[]`
  already summarized nothing; from 18.0.0 the built-in types loop with `for...of` and threw `endpoint.ranges
  is not iterable`, at build and on `updateSettings()`. A `custom` function never threw, and it now gets
  `[]` instead of `undefined`. Do not read `[]` as the whole-table default: a caller that builds `ranges` in
  code and filters it down to nothing would then get a total over every row. Any other non-array value
  (`null`) takes the default, so every stored `ranges` is an array. `emptyRanges.unit.js` pins it.
- **The default means the whole table**, so a row inserted above row 0 is included, and a removal under
  `maxRows` pulls in the row the cap used to hide. The shift alone would have moved the start to 1 and
  shortened the end.
- **The re-derive lives in the refresh path, not in the alteration handler.** Every path that can change the
  row count ends in one of the two refreshes: a row alteration (`forceRefresh` is always `true`), a data
  reload, and the `afterChange` that follows a write into a `minSpareRows` row. That is why the `auto`
  insertion skip in `resetSetupAfterStructureAlteration()` needs no special case. The generic shift's result
  is overwritten, so the re-derive must not read it.
- **A `reversedRowCoords` summary keeps its destination on an `auto` insertion (DEV-2206) while its default
  range follows the table**, so a spare row created below the summary would join the range. That is the
  whole-table rule applied to a summary that is not on the last row. Reaching it takes a write into the
  read-only summary row, so no test pins it; the test beside it is a smoke test of the combination.
- **A blank cell inside a default range never throws, whatever `suppressDataTypeErrors` says.** With
  `forceNumeric: true` and `suppressDataTypeErrors: false`, `getCellValue()` throws on any cell that parses to
  `NaN`, and a row the grid adds is empty. A default range that follows the table therefore threw from
  `afterCreateRow` on every append, and on the undo of a row removal, which stopped halfway and left the grid
  one row short. `getCellValue()` now skips the throw for a blank cell (`isBlank()`, `utils.ts`) when
  `rangesFromDefault` is set. An EXPLICIT range keeps throwing on a blank cell, which the legacy Jasmine spec
  "should throw for an empty cell when `forceNumeric` is on and errors are not suppressed" pins, and a
  non-numeric value such as `'abc'` still throws in a default range. The physical row count is not the cause:
  a cap at `countSourceRows()` was tried and the throw stayed, so do not add one.
- `defaultRangesAlter.unit.js` pins append, repeated append, insert (inside and above row 0), removal,
  `maxRows`, `minSpareRows`, column alterations, trimmed rows, `loadData()`/`updateData()`, the empty table,
  multiple endpoints and the explicit-range controls.

## The refresh pass caches every endpoint, not just the matched ones

`cacheSummaryDestinations(endpoints)` is called with **all** endpoints even though only the matched ones are
refreshed. A summary result must stay excluded from the ranges of the endpoints being refreshed, whatever
its own source column is.

## The `afterCreateRow` deferral, and the stale comment above it

When `settingsType === 'function'`, `resetSetupAfterStructureAlteration()` does not recreate the ranges
inline — it defers them to `addHookOnce('beforeViewRender', …)`, because a trimming plugin's
`afterCreateRow` has to run first for the endpoint value to come out right. **Do not collapse that back
into the original handler.**

The comment above the `beforeViewRender` callback in `resetSetupAfterStructureAlteration()` blames TrimRows,
and that attribution is stale: `trimRows.ts` registers **no hooks at all**. `nestedRows.ts` is the trimmer
that does register `afterCreateRow`. So check what still depends on the ordering before you touch the deferral — the
comment names the wrong plugin, which is not the same as naming a problem that no longer exists.

## An automatic insertion is skipped, an automatic removal is not (DEV-2206)

`resetSetupAfterStructureAlteration()` returns early for the `auto` source only when the action is an
insert. The skip was written for the rows and columns `minSpareRows`/`minSpareCols` create, and it stays
for them. Removals were never `auto` until a lowered `minRows`/`minSpareRows`/`minCols`/`minSpareCols` started giving
its rows back that way (`grid.removeSurplusRowsAndCols()`, see the DEV-2206 bullet in
`handsontable/AGENTS.md`), and the endpoints must follow such a removal like any other — a `reversedRowCoords`
summary otherwise stays put while the rows below it go, and ends up at the wrong offset from the bottom. Do
not widen the skip back to every `auto` action. `reversedRowCoordsAlter.unit.js` pins it.

## A replaced data array gets its destination values back

The plugin writes its results into the data array, so an array loaded again used to sum the previous result
as input: a sheets bar round trip grew a total 3, 6, 9, and stored the grown total in the sheet's data.
`DestinationWrites` (`destinationWrites.ts`) records, per source row object and cell property, what a
destination cell held before the first result (`beforeChange` with the plugin's own sources) and what it holds
after the last one, read back from the cell (`afterChange`), so two summaries writing one cell in one batch
leave the value that landed. Right before the array is replaced (`beforeLoadData`, and `beforeUpdateData` with
another array) the outgoing array gets the original values back, written straight into its rows: no hooks, no
undo step, no render. Six rules:

- **Never throw from the restore.** `replaceData()` destroys the `DataMap` before those hooks run, so a throw
  there leaves a grid that cannot read, render or destroy. A row frozen after the result was written
  (`Object.freeze`, Immer) is skipped through a writability test (`canAssign`, `removeKey`), never a try/catch.
- **A key the write created is removed, not set to `undefined`.** The record keeps the first segment of the
  path that held no object (a dot path whose parent was missing) and whether it was an own key, so the row
  gets its shape back; an array element the write appended is taken off by shortening the array.
- **A `columns[].data` function is followed through the function**, read with `fn(row)` and restored with
  `fn(row, value)`, skipped on a frozen row.
- **A cell that no longer holds the last result** (the user or the host replaced it) and a row no longer in
  the array are left alone. `updateData()` with the array the grid holds restores nothing, because the kept
  cell meta still keeps the result out of its range (a wrapper re-render must not churn the cell).
- **The records outlive `updatePlugin()`**, because a switch re-enables the plugin before its data loads. A
  grid with a `modifyRowData` listener (NestedRows) records nothing, because its physical rows are not array
  indexes.
- **A real disable restores too.** When the settings turn the plugin off (`!this.isEnabled()` in
  `disablePlugin()`, the way `search.ts` tells it apart from the `updatePlugin()` cycle), the data the grid
  holds gets its original values back and the records are dropped. Otherwise the disabled plugin's later
  loads never restore, and the array sums its old total again when the plugin returns (a summary in one
  sheet's own settings, switched away from and back).

A duplicate of the sheet the grid shows is a deep copy of rows that hold the results, so the sheets bar asks
`restoreDestinationValuesInCopy()` (`@private`) to put the original values into the copy, row for row, or the
copy sums the copied result again on its first visit. Pinned by `__tests__/replacedDataDestination.unit.js`
and `tests/e2e/sheets-bar-column-summary-round-trip.spec.ts`.

## Where to look next

- The formula engine this plugin queries for its own cells: `../formulas/AGENTS.md`.
- Trimming plugins whose row counts it must not trust: `../trimRows/AGENTS.md`, `../filters/AGENTS.md`,
  `../nestedRows/AGENTS.md`.
- Cell meta layers, eviction and the declarative tier: `../../dataMap/metaManager/AGENTS.md`.
- Plugin contract, lifecycle, priorities: `../base/AGENTS.md`.

## Testing

- `npm run test:e2e --prefix handsontable -- --testPathPattern='columnSummary'`
- `npm run test:unit --prefix handsontable -- --testPathPattern='columnSummary'` (includes
  `__tests__/committedReads.unit.js`, the summaries under a value overlay).
- Under PendingChanges, in a real browser: `tests/e2e/pending-changes-committed-views.spec.ts`.

Note: the legacy Jasmine E2E runner swallows `console.log`, so debugging a calculation there needs an
assertion, not a print.

## Endpoints applied ahead of their data wait for `onDataReady()`

While core's `_applySettingsAndData()` applies settings ahead of their data (`isDataWorkDeferred()`,
`../base/AGENTS.md`), `updatePlugin()` leaves `initEndpoints()` to `onDataReady()`, and the `afterLoadData`
refresh is skipped: run against the rows the grid still held, the endpoints were checked against the wrong
size and their results were written into those rows. `onDataReady()` parses and computes the pending
endpoints, or recalculates the ones already parsed, because the load replaced the rows they read.

## A vetoed removal

The `beforeRemoveRow` / `beforeRemoveCol` listeners run at the last order (`Number.MAX_SAFE_INTEGER`) and
skip a removal an earlier listener vetoed (the hook then hands `false` as the index). The reset they do
empties the function endpoints and records an offset that only the `after` hook puts right, and a vetoed
removal fires no `after` hook: run at the default order, a function endpoint stayed empty after any veto.
PendingChanges vetoes every removal of a session, one order before this
(`__tests__/vetoedRemoval.unit.js`).
