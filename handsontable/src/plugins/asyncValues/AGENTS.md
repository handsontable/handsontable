# AsyncValues plugin – per-cell async values with a pending and error state

The `asyncValues` plugin fills cells from promises (one source per cell, or a batch source for many cells) and
shows a pending and an error state per cell. Read this before touching `asyncValues.ts` (the plugin),
`launchQueue.ts` (the concurrency cap), `decoration.ts` (the cell's classes, ARIA, and elements), `utils.ts`,
`types.ts`, or `src/styles/components/plugins/_async-values.scss`.

## What it owns and what it does not

- It owns the **in-flight requests and the errors they leave**, in a `physicalIndexToValue` map registered on
  `rowIndexMapper` under the registry name (`'AsyncValues'`), one `RowState` per row: its `physicalRow`,
  `entries` (prop to entry) and `writes` (the values a call with `undo: 'record'` or `meta` wrote, waiting to
  land and for the call to end). Every entry points at its `RowState`, and `#states` holds every state for the
  walks that do not start from a row. The index mapper shifts the values on a row insert and removal;
  sorting, filtering and moving rows do not touch physical indexes, which is what lands a result on the
  record it was started for.
- It does **not** own the value. A resolved value is written to the data like any other write; while a request
  is pending, or after it fails, the cell keeps whatever it held, so "the previous value is kept" needs no code.
- It does **not** re-run a request on its own. A canceled request stays canceled; the application starts a new
  one from its own `afterChange` when an input changes (the guide's pattern), and `afterAsyncValueCancel` reports
  why a request ended. `retry()`/`retryErrors()` re-run a FAILED cell's kept source on request (a function
  source only: a plain promise has already settled; `keepSource: false` drops it).
- It does **not** own row ids. They come from core's row identity (`hot.getRowIdAtPhysicalRow()`,
  `getPhysicalRowById()`, the `rowId` option or `dataProvider.rowId`), read on demand and never stored on an
  entry, because an id can change with the data.
- The state is reported in cell meta (`asyncState`, `asyncError`) by `afterGetCellMeta`, **never** written with
  `setCellMeta`. The hook leaves the keys on stored meta objects, so `disablePlugin()` clears them from
  `getCellsMeta()` (`#clearReportedMeta`), or an off-screen cell kept `'pending'` after the plugin was off.
- It does **not** know whether the grid accepted a resolved value. `resolved` means "passed to the grid":
  `beforeChange` and a validator (`allowInvalid: false`) can still reject it, and an asynchronous validator
  writes it after `afterAsyncValueResolve` has fired. Pinned by "should report a value a validator rejects as
  resolved". Settling from `afterChange` instead would never settle a vetoed write.

## The traps

- **`updatePlugin()` must not cancel anything.** The React and Angular wrappers send every prop again on every
  update, so `asyncValues: true` reaches `onUpdateSettings` on each render. The usual
  `disablePlugin(); enablePlugin();` canceled every request with `'disabled'` whenever the host component
  re-rendered. The sub-settings are read where they are used (`getSetting()`), so `updatePlugin()` only pumps
  the queue (a raised `concurrency` starts what fits) and calls `super`. Pinned by "should keep a pending
  request when `updateSettings()` sends the option again".
- **NestedRows is a hard conflict** (`registerConflict(PLUGIN_KEY, 'nestedRows')`). NestedRows moves and detaches
  rows through its own data manager without shifting the index mapper, and fires `beforeRemoveRow`/
  `afterRemoveRow` for a detach that removes nothing, so a physical index does not follow its record there.
  Supporting it needs NestedRows to report its moves, which is its own change.
- **The state must never reach undo.** A `setCellMeta` write would join the user's undo step, be replayed after
  `updateSettings`, and come back on undo of a row removal. So the map is listed in `DERIVED_INDEX_MAP_NAMES`
  (`translations/indexMapperSnapshot.ts`) and is never captured, and the resolved write runs under
  `operationScope.suppress()`. Without the derived entry an undo of a row removal restores the row's map value,
  a `Map` holding an entry nothing will ever settle, and the cell spins forever. Pinned by "should not bring a
  canceled request back when the row removal is undone" and the `isDerivedIndexMap` case in
  `translations/__tests__/indexMapperSnapshot.unit.js`. The name is case-sensitive (`'AsyncValues'`, not the
  settings key).
- **Undo of an earlier step can overwrite an async value.** With the default `undo: 'skip'` the resolved write
  is not recorded, so undoing an earlier edit of the same cell restores the value that step recorded, over the
  async one. That is the defined behavior, documented in the guide.
- **`undo: 'record'` records one step per call, when the call's last request settles, and never holds a step
  open.** An `operationScope.hold()`ed step that has journaled data absorbs every user edit made meanwhile and
  keeps `isUndoAvailable()` false until it settles (`../undoRedo/AGENTS.md`), which an AI run of minutes cannot
  afford. So every write of the call is suppressed like a `'skip'` write, and `#planWrite` keeps a
  `PendingWrite` in the row's `writes` map (it follows the row through inserts, removals, index resets and
  data replacements, because it lives on the `RowState`) and counts it in `run.unlanded`.
  **A write is matched to its landing by its change tuple, not by `source`.** Every value the plugin passes to
  the grid (kept or not) is a `Flight` in `state.flights`, in write order, with a `sequence`.
  `#onAfterSetDataAtRowProp` maps each tuple of the plugin's own write to its flight (`#flightByChange`, found
  through `#writing` while `#write` runs), and the grid reports an applied tuple to `afterChange` as the
  same object, so a landing names its flight exactly (`#onFlightLanded`); the source is only the fallback
  for a tuple that is not in the map: a source write (`setSourceDataAtCell`) or a foreign write of the same
  source. Two calls with one source can land in either order, so matching by
  source booked `v2`'s landing on the first flight. While a later flight to the cell is still queued, a landing value is
  outdated (two calls wrote the cell while its validator ran) and lands nothing. The grid applies the last
  write made to a cell (`core/writeLedger.ts`) and fires no `afterChange` for a write it dropped, so a flight
  never ends by itself: a validated write that lands ends every older flight of the cell, and a write of
  another source ends the flights queued when it reached `beforeChange` (`#foreignWrites`, stamped by
  `#stampForeignWrite`). Both look at `validated` only, the flag `#onBeforeValidate` sets on the flight of a
  cell whose own validator started, and never at `validating`, which a write group spreads to its other
  cells: the grid orders only the cells that have a validator. A write made before every queued flight ends
  none, and a write that skips validation is not ordered by the grid, so it ends none either. A dropped
  flight left in the queue made every later write to the cell look outdated: its kept write was dropped and
  its undo step missing. A validator's answer names no flight, so a rejected
  or overtaken one is found by the grid's own list instead: `#onAfterSetDataAtRowProp` keeps, on each flight,
  the change tuple and the list core validates and applies (the list after `beforeChange` and the
  `valueSetter`), the grid splices a rejected or overtaken tuple out of that list, and `#onPostAfterValidate`
  (it runs after the answer is applied) ends every flight on the answer's prop whose tuple is gone. For a
  number row it checks only that row's state: a tuple leaves its list only in its own cell's answer, and core
  reports that cell's current visual row, so walking every state there made a run of N answers O(N²) (pinned
  by "should check only the answered row's flights when the answer reports a row"). The reported row is `null`
  once a filter or a trim took the record out during the wait, and then every row is walked: a tuple that left
  the list never lands anywhere. Skipping a `null` row, the rejected flight stayed queued, the call never
  finalized and its row state was never released (pinned by "should finalize a call whose value a validator
  rejected after a trim took its record out"). Source and value cannot do it: two calls can write the same
  value with the same source. A call's kept write that has not
  landed stays under the next call's write to the cell (`PendingWrite#supersedes`): the grid applies the
  last write made, so the older write lands only when the newer one does not, a rejection for one
  (`#removeWrite` reveals it again), and the newer one landing drops it (`#dropSuperseded`). A change of
  another source drops the kept write unless its flight is validated and was written after that change.
  Any other change to the cell drops the kept write, so
  the user's edit stays a step of its own, and its own landing never cancels a newer request for the cell
  (only the cells that depend on it). Core runs EVERY validator in a later microtask, so a validated write
  cannot land inside the flush: `beforeValidate` (synchronous, inside the write) marks the flight
  `validating`, `afterValidate` with `allowInvalid: false` ends a rejected one, and any flight that neither
  landed nor validates by the end of `#write` never lands (a `beforeChange` veto) and is ended. Core holds a
  whole `setDataAtRowProp()` call until every validator in it answered, so the flights of one write group
  (`group`) all wait when one of them validates, and once the group's change lands a flight of it still queued
  was vetoed and is ended. Core also reports a change its `sourceDataValidator` rejected in
  `afterSetSourceDataAtCell`, so a source change whose cell does not hold the reported value is no change at
  all: it only ends its flight. A change whose
  source ends with `Validator` is a correction: core applies it after the value it corrects, so it updates a
  landed write's `landedValue` instead of dropping it (and is ignored while the flight still validates).
  `'auto'`, the two `UndoRedo.*` sources, and a `*Validator` source are reserved for the `source` option
  (`#resolveSource` warns and falls back): UndoRedo ignores the first three, and core reads the last as a
  correction. A call is finalized
  (`#maybeFinalize`) once `live` and `unlanded` are both 0: inside a flush right after the write (so the step
  exists when the caller's promise resolves and when `afterAsyncValuesIdle` fires), anywhere else a microtask
  later, out of the operation that triggered it. A fixed timeout was used before and lost the `meta` and the
  step whenever a validator answered in a timer. `#finalizeRun` walks only the call's `writeStates` and
  journals every landed write whose cell still holds `landedValue` (a data replacement can bring the
  server's value in without any change event, and undo must not write the old value over it) with
  `recordCellChange()` inside ONE `operationScope.run('change', source, …)`, so the step carries `changes` and
  `selected` like any edit. Nothing is written again:
  an earlier design wrote the old values back suppressed and the new ones recorded, which reset an open editor
  (`setSourceDataAtCell` refreshes it), fired every change listener twice, and compared against the RESOLVED
  value, so a `valueSetter` or numeric parse that changed it dropped the cell from the step. The step records
  what the grid stored. Named and valued like the `undo` option of the view-state API (`'record' | 'skip'`,
  default `'skip'`). Pinned in `__tests__/api.unit.ts` ("undo" block).
- **Two hooks see every write, and both are needed.** `afterChange` covers the visual API (editor, paste,
  autofill, `populateFromArray`, `setDataAtCell`) and UndoRedo's repeat of the visible restored cells.
  `afterSetSourceDataAtCell` (physical rows) covers `setSourceDataAtCell`, which fires no `afterChange`, and the
  undo of a filtered-out row. The plugin's own write needs no source filter: the entry is deleted before the
  write, so the write cancels only the requests that depend on the written cell, which is intended (a value
  computed from another async value is stale once its input lands).
- **Both are registered at order `-1`.** The documented way to re-run a lookup is to start it from the
  application's own `afterChange`. A plugin enabled at runtime registers its hooks after the settings
  listeners, so at the default order the application's new request was canceled with `'dependency'` by the
  very change that started it. Pinned by "should keep a request the application starts from its own
  `afterChange`".
- **A `dependsOn` change clears an error too**, silently (no cancel hook: nothing was pending). Without it, a
  fixed input left a stale error on the cell forever.
- **A resolved value takes one of two write paths.** A row with a visual index goes through
  `setDataAtRowProp`, so `beforeChange`, validators, `afterChange`, ColumnSummary and Formulas see it. A row
  trimmed out of the grid (Filters, TrimRows) has no visual index and goes through `setSourceDataAtCell`: the
  cell's validator does not run (a `sourceDataValidator` does) and no `afterChange` fires. Do not route everything through the
  source path to "simplify" it: ColumnSummary listens to `afterChange` only.
- **Settled requests are flushed by the `flush` setting:** `'microtask'` (results of one task share a write),
  `'frame'` (`requestAnimationFrame`, canceled on disable/destroy), or a number of ms (`_registerTimeout`), which
  coalesces separate network responses into one write per window. Each flush writes one `setDataAtRowProp` call
  per write source (`options.source`) and path, and renders once, under `suspendRender()`/`resumeRender()` in a
  `finally` (not `batch()`, because validators and `beforeChange` listeners are host code). The notification
  runs in a `finally` after the write, so a throwing `beforeChange` listener cannot leave a caller's promise
  unsettled. `meta` is applied when the write lands (see the undo trap above), suppressed, to rows with a
  visual index only (`setCellMeta` is visual; a filtered-out row has none), so a value `beforeChange` or a
  validator rejected gets none. It is never part of an undo step.
- **The user's edit wins over a value for the cell being edited.** `#findStaleResults` cancels (`'edit'`) a
  resolved value whose cell has an open editor, instead of writing it (the write closed the editor and lost the
  typed text). It also cancels (`'dependency'`) a value whose `dependsOn` input the same flush writes: entries
  are deleted before the write, so the write could not cancel it, and in two flushes it would have been.
  Writes to OTHER cells keep the open editor because core's `setSourceDataAtCell()` refreshes an open editor
  only when the call writes its cell; the plugin's own save-and-restore workaround is gone (it corrupted a
  half-typed date input and moved the caret).
- **A flush renders at most once per animation frame.** The first flush of a frame renders; a later one in the
  same frame holds the render with `suspendRender()` (`#renderHeld`) until `#onFrame`. With `'microtask'`,
  2,000 separate responses rendered 2,000 times (11 s on 10k rows). A hidden tab pauses the frame, so the data
  lands and only painting waits. `disablePlugin()` releases the hold, `destroy()` only cancels the frame.
- **Visual rows are read right before each write group.** `#planWrite` keeps the state, and `#write` turns
  `state.physicalRow` into a visual row just before the group's `setDataAtRowProp()`: an `afterChange` listener
  of an earlier group can sort or filter the grid, and a row read at plan time then wrote onto another record.
- **A call canceled by `disablePlugin()` still gets its step.** `#finalizeRun` reads no map (it runs a microtask
  after the plugin is off) and skips the states a row removal or a data replacement dropped (`state.dropped`).
- **A promise source gets a no-op `catch`** in `#startCell`, because a canceled-while-queued or vetoed cell never
  awaits it, and its later rejection would be reported as unhandled.
- **Read a cell's source by prop through `#readSource()`, never `getSourceDataAtCell(row, prop)` directly.** The
  public method takes a number as a VISUAL column, so a numeric prop (array data, or `columns[].data` as an index)
  read another column once columns were moved or remapped: a user's source write looked rejected, and the undo
  step recorded the wrong old value. `#readSource()` maps the prop to its visual column first.
- **A cell listed twice in one call is started once**, in `#startCells` as in `#startBatches`: a second start
  would restart the first request and report it `'restart'`.
- **`maxRows` hides rows `toVisualRow()` still returns.** `#visualRowOf` treats a visual row at or past
  `countRows()` as having none, so such a row is written through the source path (`setDataAtRowProp` skipped it
  while the promise said `resolved`) and its context `row` is `null`.
- **A throwing listener must not strand a cell.** The flush runs in two phases: `#decide` asks every
  `beforeAsyncValueResolve` listener before anything is written (a listener that moves rows cannot misplace a
  write; a throw fails its own cell with the thrown error), then `#apply` writes, and the promises settle and
  the hooks fire in `finally` blocks. Every write group runs on its own (`#write`), and every per-cell hook
  loop goes through `#runEach`, so one throwing listener costs no other cell its write or its hook. The first
  error is thrown again at the end, from the flush's task. Start listeners (`before`/`afterAsyncValueStart`)
  and the cancel hook of the request a restart replaces run through `#runDeferringErrors`: a throwing
  `beforeAsyncValueStart` counts as a veto of its cell, the call starts every other cell (batches launch in a
  `finally`), and `#afterStarting` throws the first error. `disablePlugin()` catches a cancel listener's error
  and throws it after `super.disablePlugin()`, so the plugin is never left half disabled. A listener can also
  destroy the grid: `BasePlugin#destroy()` drops `hot`, so `#runEach`, `#afterSettling`, `#apply` and
  `#finalizeRun` check `#isGone()`. `#settlingDepth` holds `afterAsyncValuesIdle` until the outermost flush is
  done, so it never fires before that flush's resolve hooks. Pinned by
  `__tests__/listeners.unit.ts`.
- **`beforeAsyncValueResolve` takes the value as its FIRST argument** because a hook listener's return feeds the
  next listener's first argument. `false` discards, any other non-`undefined` return replaces the value. A
  resolved literal `false` that the listeners pass through unchanged is written (`answer === false && value !==
  false` is the veto test), so a listener cannot REPLACE a value with `false`; documented on the hook. The hook is
  only run when it has listeners, because with none `runHooks` returns the first argument, and a resolved `false`
  would then read as a veto.
- **Concurrency is a FIFO of `Launch`es (`launchQueue.ts`).** A cell stays pending while its launch waits. A batch
  is one launch. A launch gives its slot back when its source settles OR when its last cell is canceled
  (`#releaseSlot`), so a source that ignores the abort signal cannot hold a slot forever. `pump()` is re-entrancy
  safe: a source that starts a request runs inside it. `updatePlugin()` pumps, so a raised `concurrency` starts
  the queued launches at once.
- **A batch aborts its own signal only when every one of its cells was canceled.** Each cell still gets its own
  signal in its context. The batch's answer is distributed by index to the cells still pending when the batch
  STARTED; an `Error` element rejects its cell, a missing element rejects with an empty message, a rejection
  rejects them all, and so does an answer that is not array-like (with a `warnOnce`: reading it by index made
  every cell resolve with `undefined`). A row listed twice is installed once and shares its promise, because a
  second install would restart the first entry and count as a canceled cell of its own batch.
  `retryErrors()` re-runs failed batch cells as batches again, per source and call. The default `concurrency`
  is 6 (the per-host connection limit of HTTP/1.1 browsers); `Infinity` lifts it.
- **A result is applied only when its entry is still in `#entries`.** The entry object is the generation
  counter: a restart, an edit or a removal deletes it, so a source that ignores its `AbortSignal` and resolves
  late is still dropped. The check runs twice, when the promise settles and again at the flush, because an edit
  can land between the two.
- **The row index can be reset without a data load.** `updateSettings()` with `columns` or `dataSchema` runs
  `initToLength()`, which resets every index map to `null`, this one included, and fires no load hook. The
  plugin listens to the mapper's `init` local hook (removed by hand in `disablePlugin()`, since `BasePlugin`
  does not track local hooks) and puts every `RowState` back on its `physicalRow`, pending writes included:
  the data and its physical rows did not change. The
  Angular wrapper sends `columns` again on every settings change, so without this every such change hid all
  async state. Pinned by "should keep a pending request when `updateSettings()` rebuilds the row index".
- **A data replacement keeps the requests whose rows survive.** The React wrapper sends `data` on every commit,
  so core runs `updateData()` on every re-render, and Angular on every data change; cancelling there killed every
  run on the first re-render. `before*Data` captures every `RowState` with its row id, and `after*Data` (order
  `-1`) puts each back: on the row that holds the same id now, or, without ids, nowhere for `loadData()` (a new
  dataset, `'dataReplaced'`) and, for `updateData()`, on the row that holds the source row object its row held
  (`#readRowObject()`, the raw row through `_getDataSource().modifyRowData()`, never the `getSourceDataAtRow()`
  copy), else on the same physical row (copies; core's convention for cell meta and generated ids). The row
  object step is how core finds the record of a change waiting for its validator (`resolveUnkeyedRecord()` in
  `core/waitingRecords.ts`, whose `createIndexedLocator()` the plugin reuses): kept on its physical row while core
  followed the moved object, a state never saw the landing or the overtaking of its write, so the call never
  finalized and the state was never released. The copies step is not core's: core keeps a waiting change on its
  physical row only while the row still stores the cell meta its validator call used, so it drops a change of a
  cell no validator checked (no meta was noted for its record). The plugin cannot follow that rule, because a
  state also stands for requests no change waits on yet, which core holds no record of. A change core drops there
  reaches `#onChangesDropped` in a new array of the removed tuples, and the flight whose `flight.change` is in it
  ends (pinned by "should record a call whose write core dropped for a record updateData() replaced with
  copies"). A row object two rows hold names no row. A state whose row still
  holds its object reads no other row, so the wrapper's per-commit `updateData()` builds no index. A row not found
  cancels its requests with `'rowRemoved'`. Settled requests waiting for the
  flush keep their place, so a result that lands after the replacement still reaches its record. With
  `dataProvider.rowId`, requests survive a DataProvider refetch too. The capture must happen in `before*Data`:
  `updateData()`'s `fitToLength` has already truncated the map, and `loadData()` re-initialized it, by `after*`.
  A state that stays on its row is left alone, and nothing is marked changed when no state moved: the React
  wrapper runs this on every commit, and rewriting every state cost about 60 ms per commit with 100k pending.
- **The index mapper can change the row count with no row hook.** The Vue wrapper keeps the data array by
  reference and only resizes the mapper at its end (`matchHotMappersSize`). The `cacheUpdated` local hook
  notices the count change, and a microtask later (after an `alter()` has synced itself) `#followRows` first
  puts every state that has a `rowId` hint (kept on the `RowState`) on the row that holds the id, wherever the
  map holds it, and cancels (`'rowRemoved'`) one whose id no row holds: a row spliced out of the middle leaves
  its index to the next record, which the map cannot tell. Only then does `#syncRows()` re-read the states
  without an id from the map and drop the ones it lost. The order matters: the map loses its LAST index, so
  `#syncRows()` first dropped the state of the last row, which still exists one index lower after a splice
  (the Vue wrapper's `matchHotMappersSize`). Without ids the states keep their physical rows, so the fix
  covers only the rows that have an id: a `rowId` function that returns `null` for a row leaves that row's
  state on its index. That state then points at another record: after `splice(1, 1)` its request stays on
  the old index, its value lands in the record that moved there, and that record's own request is canceled
  as `'rowRemoved'` (the state also blocks any id'd state that has to move to its index). Known limit, the
  same as before the fix. Pinned by the "with row ids and an in-place splice" block in `__tests__/writes.unit.ts`.
- **A change set the Core drops ends its flights as failed.** When `loadData()` replaces the data while a
  written value waits for its validator, the Core drops the whole set: no `afterChange`, and no tuple is
  spliced out of the list, so neither `#onFlightLanded` nor `#onPostAfterValidate` ends the flight. On a
  row whose id survives the load the flight stayed queued, its kept write stayed unlanded, and an
  `undo: 'record'` call never finalized: no step, even for the cells that landed. `#onChangesDropped`,
  added through the Core's `@private` `_addDroppedChangesListener()` in `enablePlugin()` and removed in
  `disablePlugin()` and `destroy()`, ends every queued flight whose `flight.changes` is the dropped array, or
  whose own tuple is in it (a set core resolved without a record comes as a new array), the way a rejection does. Walking the tuples still in the array is not enough: the last answer drops the
  set before its own `postAfterValidate` runs, and a tuple that answer rejected under `allowInvalid: false`
  was already spliced out.
  The call's promise still reports `resolved` (the value was passed to the grid), as for a rejected value.
  Pinned by "should record a call whose earlier write a data load dropped while its validator ran" and
  "should record a call whose dropped write lost a rejected tuple after a load reordered the rows".
- **A load is guarded by `#replacingData`.** A load's spare rows fire `afterCreateRow` before `afterLoadData`,
  and the requests belong to the replacement, not to a row removal. A load that throws never reaches
  `after*Data`, so a microtask queued in `before*Data` clears the flag and runs the replacement as a load.
- **A removed row is found by comparing `#states` against the map, in `afterRemoveRow`.** The map has
  already dropped the removed rows' values there, so a state it no longer holds belonged to one. A stash
  filled in `beforeRemoveRow` was tried first and was wrong three ways: a vetoed removal left it behind for the
  next one, a nested `alter()` from a `beforeRemoveRow` listener overwrote it, and a listener that widened
  `physicalRows` after the plugin's own ran was never in it. Each left an entry with a stale `physicalRow`
  whose result then landed on another record. Pinned by the veto and nested-removal cases.
- **The cancel hook reports a dropped row's id from its `RowState`, never from the map.** By the time
  `#notifyCleared()` runs for a removed or replaced row, the index map and the data hold another record (or
  none) at that physical index, so `#rowIdOf(physicalRow)` named the neighbor, or `null` for the last row.
  `RowState#rowId` is read when the state is created. `#onCellsChanged()` re-reads it for every changed row
  that holds a state (`#refreshRowId()`), because an edit can change the id (`rowId: 'id'`, or a function
  over other cells), and `#followRows()` looks a state up by that hint: a stale id there cancels a live row
  as `'rowRemoved'`. `#onDataReplaced()` refreshes it from the id captured before the replacement. A write
  that bypasses both hooks leaves the hint stale. A state that is not `dropped` (a `'dependency'`, `'edit'`
  or `'columnsChanged'` cancel) still reads the live id. Pinned by the "`afterAsyncValueCancel` payload"
  block in `__tests__/rows.unit.ts`.
- **A `RowState`'s `physicalRow` goes stale on a row insert or removal.** The map shifts the values, not the
  states, so `#syncRows()` re-reads every state's row from the map after `afterCreateRow` and `afterRemoveRow`
  (one pass over the rows, only while a state exists), before any cancel hook runs. Both are registered at
  order `-1`, so a listener of those hooks that cancels or writes a cell already sees current rows. An entry
  reaches its row through its state, so removing it never needs the row (ColumnSummary writes from its own row
  hooks and enables earlier); `#releaseRowState()` nulls the map slot only while it still holds that state.
- **Host code runs only after the entries are consistent.** `#detach()` removes without running host code;
  `#notifyCleared()` then settles every promise, aborts (an `abort` listener is host code), and only then runs
  the hooks, so a throwing listener cannot leave another caller's promise pending. The flush does the same
  (`#settleResult` for all, then `#reportSettled`). A rejection whose error the same flush already cleared
  (a resolved `dependsOn` input) settles as rejected but fires no hook and no announcement.
  `disablePlugin()` sets `#disabling`, and a request started from a cancel listener meanwhile resolves as
  canceled instead of outliving the plugin. A start listener that cancels its own request keeps the source
  from being called. A restart stores the new entry BEFORE it detaches the previous one (detaching the
  row's last entry first released the row's state, and the new entry then lived in an orphaned state), and
  before the previous one's cancel hook runs, so a listener that restarts the same cell from that hook
  replaces the new entry instead of leaving an orphan that later wrote its value and canceled the live
  request. Pinned by "should let a cancel listener restart the same cell". A vetoed entry is counted done when
  it is detached, so `countPending()` is right inside the flush's own `afterChange`.
- **Columns of array data are indexes.** An insert or removal shifts the ones after it, so the entries keyed
  by a number at or after the first shifted physical column are canceled (`'columnsChanged'`); the ones
  before it, and string props, stay. Cancelling every numeric entry made `minSpareCols` (which appends a
  column after a write into the last one) cancel every request.
- **The decoration is plugin state, so `renderMode: 'onChange'` cannot see it.** Every state flip calls
  `markCellChanged()` for the visual cell before the render. A cell edit renders BEFORE `afterChange`
  (`beforeChangeRender` → `render()` → `afterChange`), so a cancellation from `afterChange` renders once more.
- **Taking the decoration off a recycled cell element.** Walkontable resets `className` and every `aria-*`
  attribute before each paint, but not the indicator span or `title`. The `data-ht-async` attribute marks a
  decorated element and holds the `title` the plugin wrote, so a `title` a renderer wrote in the same paint is
  left alone. `disablePlugin()` clears every entry and paints once while `afterRenderer` is still registered,
  or the spinners would outlive the plugin; that is why its cleanup runs before `super.disablePlugin()`.
- **The error message is in the cell twice.** `title` serves a pointer only, and a screen reader ignores it
  whenever the cell has `aria-describedby`, which Walkontable sets to the column header on every cell. So the
  message is also visually hidden text (`span.htAsyncErrorMessage`, `user-select: none`) read with the cell's
  content, and a rejection on the active cell is announced while the grid listens and `ariaTags` is on
  (`utils/a11yAnnouncer.ts`, the message itself, so no i18n string). A failed cell also gets a bar at its
  inline start (`span.htAsyncErrorMarker`), drawn as a border so it survives forced-colors mode. The hidden
  error text is part of `TD.textContent` (E2E text assertions include it). **It starts with a space**
  (`createElement()` in `decoration.ts`), and `_async-values.scss` sets `white-space: pre` on it so the space
  survives at the start of the box. The element follows the value with nothing in between, and VoiceOver with
  WebKit read a value and a status with no space as one word (DEV-4011).
- **A pending cell is described as loading, through `utils/cellDescription/`** (rank `PENDING`, read before
  `read only`), with the existing `LOADING_TITLE` phrase, so every language pack already has it. No common screen
  reader announces `aria-busy` on a grid cell, so the cell needs words. The phrase is the same for every pending
  cell, which is what that channel is for, so the cell's own text, its accessible name and what is copied stay
  the value (DEV-4011 review; it was a hidden `span.htAsyncPendingMessage` child before 19.0 shipped). The
  part is added only with `ariaTags` on, like every description part. The error message stays a hidden child,
  because it differs per cell, and that channel holds one element per distinct text. Do not trim the text, and do not go
  back to `white-space: nowrap`, which collapses that space. Known leaks of that text: AutoLink reads
  `TD.textContent`, so when it is enabled AFTER this plugin its `afterRenderer` runs later and links a URL in
  the message; Formulas `showFormulas` repaints the content and drops the span (the `title` stays).
- **The three theme tokens come from Figma.** `asyncIndicatorColor`, `asyncErrorBackgroundColor` and
  `asyncErrorMarkerColor` alias `accentColor`, `cellErrorBackgroundColor` and `notificationErrorAccent`. In the
  design file they are `component/async-values/*` in the `themes` collection, aliasing
  `common/colors/accent-color`, `component/cell/states/cell-error-background-color` and
  `component/notification/notification-error-accent` in every theme, and they reach
  `themes/static/variables/tokens/{main,classic,horizon}.ts` and the six static theme CSS files through
  `npm run generate:themes`. Change them in Figma first, never in the static files
  (`src/themes/__tests__/asyncValuesTokens.unit.js` pins the aliases). The stylesheet falls back to the aliased variables
  (`var(--ht-async-indicator-color, var(--ht-accent-color))`), so a custom theme built from an older token set
  still paints both states. The E2E spec sets both variables to values no theme uses, which is what proves the
  rules read them.
- **The indicator turns four times and then rests (DEV-4011).** `animation: ... 1s linear 4`, not
  `infinite`: motion that starts on its own and runs past five seconds needs a way to pause it (WCAG 2.2.2),
  and the audit's `forced-colors-motion` check reports an animation that repeats without end or lasts five
  seconds or more. The ring stays drawn while the request is pending. A repaint of the cell builds a new
  indicator element, whose animation would start again, so `decorateCell()` gives it a negative inline
  `animation-delay` of the time the request has been pending (`entry.startedAt`, `Date.now()`). The turns
  count from the start of the request, and past four seconds the ring rests on every repaint. `prefers-reduced-motion: reduce` still sets `animation: none`.
- **The indicator is a real element, not a pseudo-element.** `td::after` is taken by the Comments indicator
  and `td.area::before` by the selection fill; a cell can be commented, selected and pending at once. It covers
  the end of a long value (it moves next to a dropdown arrow, and to the left in a `htRight` cell); padding the cell instead would rewrap text and change the row
  height while the request runs.
- **DataProvider: a resolved value is saved only with `saveToDataProvider`.** `'AsyncValues.resolve'` is not in
  `DATA_PROVIDER_BATCH_UPDATE_SOURCES` on purpose, and it must stay out. Every saved update is an `onRowsUpdate`
  call plus a full refetch, so a column of separate responses would be N saves and N refetches, and a refetch
  cancels the requests of the rows that left the page. The values of filtered-out rows go through
  `setSourceDataAtCell`, which fires no `afterChange`, so only the visible rows would be saved. And DataProvider
  blocks undo for its batch sources, which `undo: 'record'` relies on. The opt-in option does it from the
  plugin instead: `#onFlightLanded` calls `#queueSave()` for a value the grid stored (not a vetoed or rejected
  one, which end their flight as failed), and `#saveLanded()` sends the queue in ONE `updateRows()` call, at the
  end of `#apply` (so one call per flush) or a microtask later for a validated value that lands after the flush.
  The id comes from `#rowIdOf()` and the value from `#readSource()`, so a `valueSetter` result is what the
  server gets. A row without an id is skipped with a one-time warning. A value of a call with
  `undo: 'record'` is skipped with a one-time warning, because the save would refetch under the undo step. A
  failed save does NOT put the cell into the error state: the value did land, and DataProvider reports the
  failure through `afterRowsMutationError`. `dataProvider.rowId` is required, so the requests of the rows still
  on the page survive the refetch each save causes (the data-replacement remap above).
  The queue is keyed by ROW ID, with the value the grid stored: `#endFlight` releases the state of a call with
  no write to keep at once, so a state-keyed queue held a state nothing remaps, and a prepended row sent
  another record's value. `#saveLanded` finds the row by `getPhysicalRowById()` and sends a prop only while
  the cell still holds the landed value, so a user edit made after the landing is left to DataProvider's own
  save. The option is re-read at the save, and `#canSave()` needs an enabled DataProvider with `rowId` and
  `onRowsUpdate` (core prefers `dataProvider.rowId`, so the ids are the server's). DataProvider conflicts
  with `trimRows`, so a trimmed row never reaches a save. A value whose cell meta says `valid === false` is not queued, because DataProvider's own save leaves
  such a cell out too (an invalid value was sent to the server before). `#onAfterChange` keeps listening while
  the queue is non-empty, because a plain call has no row state, and a validator's correction (a `*Validator`
  source, which DataProvider never saves) refreshes the queued value through `#refreshQueuedSave()`; without
  it the corrected cell never matched the landed value and was dropped. Known limits, all in the guide:
  every save refetches (`loadData` clears undo) and a save during a page change refetches the old page; a
  validator correction that lands after the save is not saved again; a custom `source` that is in
  `DATA_PROVIDER_BATCH_UPDATE_SOURCES` is saved by DataProvider's own `afterChange` handler too (plugins do
  not import each other, so the set is not reachable here). Values that land in separate tasks share one save
  per task through `#saveScheduled`, and a nested flush leaves the save to the outermost one (not pinned by a
  test). Pinned by `__tests__/dataProvider.unit.ts`.
- **The `'microtask'` flush is a bare `rootWindow.queueMicrotask()`**, not `_registerMicrotask()`: `#cancelFlush`
  cancels it, and `#flush` returns before touching `hot` when nothing is queued, which is the state after
  `destroy()`, so it needs no core bookkeeping. A numeric `flush` uses `_registerTimeout()`, which drops each
  handle once it fires.
- **The launch queue compacts its array.** It advances a head index instead of `shift()`, and with a standing
  backlog the array would never empty, keeping every started launch (and the cells its closure holds), so
  `pump()` cuts the started part off once the head passes `COMPACT_THRESHOLD` and half the array.
- **`copyPendingAs: 'empty'`** blanks pending cells in `beforeCopy`'s and `beforeCut`'s data (a cut builds its own
  data and runs only `beforeCut`). The data is laid out over the union
  of the copied ranges' rows and columns in first-seen order (`normalizeRanges()`, shared with CopyPaste in
  `utils/copiedRanges.ts`). CopyPaste also puts the source data on the clipboard as its own flavor, which
  `beforeCopy` never receives; CopyPaste reconciles it against the hook's edits, so a blanked cell is blank in
  that flavor too (the flavor always carries objects and arrays as JSON, and another grid parses it only with
  `parsePastedValue: true`, which is off by default and on for the `autocomplete`, `dropdown` and
  `multiSelect` types). Export keeps the current value.
- **`afterAsyncValuesIdle` fires once per busy-to-idle transition**, from `#afterSettling()`, which every settle
  path (flush, cancel, removal, replacement) ends with. `#pendingCount` is kept by `#setEntry` and `#finish`, so
  the query methods and the idle check never walk the entries.
- **`destroy()` settles every pending promise as canceled (`'disabled'`)**, so an unmounting wrapper's
  `await setAsyncValue()` does not hang. It fires no hook: the grid is gone.

## Where to look next

- Plugin contract, lifecycle and the priority table (340): `../base/AGENTS.md`.
- The undo journal and the derived maps: `../undoRedo/AGENTS.md`.
- A plugin that keeps per-row state in a `physicalIndexToValue` map: `../rowSelection/AGENTS.md`.
- Abort handling for a grid-level request: `../dataProvider/AGENTS.md`.
- Workflow: the `handsontable-plugin-dev` skill.

## Testing

- Unit: `npm run test:unit --prefix handsontable -- --testPathPattern=asyncValues` (jsdom grids). Nine files:
  `asyncValues.unit.ts` (the lifecycle, cancellation, re-entrancy, rows, other plugins), `rows.unit.ts` (starting by
  physical row and row id, data replacement), `batching.unit.ts` (batch sources, concurrency, flush strategies),
  `api.unit.ts` (progress, retry, request options, before-hooks, copying, `undo: 'record'`), `listeners.unit.ts`
  (throwing listeners, the order of the hooks, the counts and the editor during a write), `launchQueue.unit.ts`
  (FIFO order through the compaction), `writes.unit.ts` (the flight queue, stale results, `maxRows`, the
  mapper resize, the render hold, settings, write groups, rejected writes), `utils.unit.ts` (`isArrayLike`), `dataProvider.unit.ts` (`saveToDataProvider`).
  Shared builders are in
  `__tests__/helpers/grid.ts`. Results settle through the returned promise; a late result needs a macrotask
  (`setTimeout(0)`) to prove it was dropped, because the default flush is a microtask. `flush: 'frame'` is tested
  with a stubbed `requestAnimationFrame`.
- Wrappers: `wrappers/react-wrapper/test/asyncValues.spec.tsx`, `wrappers/vue3/test/asyncValues.spec.ts` (in-place
  data changes), `wrappers/angular-wrapper/projects/hot-table/src/lib/hot-table-async-values.spec.ts`.
- E2E: `cd tests && npx playwright test e2e/async-values.spec.ts` (fixture `tests/fixtures/demo/async-values.html`,
  page object `AsyncValuesPage`) and `e2e/async-values-batch.spec.ts` (fixture `async-values-batch.html`, a batch
  run with Classify and Stop buttons). They check the painted indicator and the error colors on every theme, so
  rebuild the full package first (see `tests/AGENTS.md`).

## With PendingChanges

During a PendingChanges session `afterChange` is held back until the commit, and this plugin learns from that
hook that a value landed and that the user edited a cell. `#onAfterChange` is therefore also added through
`addHeldChangesListener()` (order index -1, as the hook), and returns early while
`hot._isReportingHeldChanges()` answers `true`: the commit reports the same changes again, and a request
started since must not be canceled by it. A write the pending layer took is recorded for `undo: 'record'` with
`CellDelta#overlay` (`PendingWrite#heldBefore` and the state read in `#finalizeRun`), so the undo goes back to
the layer. Without it the undo replayed a write to the data source, which the session declines, and the
pending values stayed. Pinned by `../pendingChanges/__tests__/asyncValues.unit.js`.
