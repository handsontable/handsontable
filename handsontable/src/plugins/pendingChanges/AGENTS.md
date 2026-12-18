# PendingChanges plugin – a pending layer over the data source

Covers `pendingChanges.ts` (the plugin), `pendingStore.ts` (the store), `impact.ts` (what `showImpact` keeps),
`structure.ts` (the inserted and marked rows and columns), `carriedFlags.ts` (the flags a session hands over), `contextMenuItem/restoreItem.ts`
(the "Restore row" and "Restore column" menu items), `contextMenuItem/revertItem.ts` (the "Revert change" menu item), `decoration.ts` (how a pending cell, row and column is drawn), the stylesheet `../../styles/components/plugins/_pending-changes.scss`, and the core seam it
registers (`../../dataMap/valueOverlay.ts`). Read this before touching any of them, or the overlay checks in
`DataMap` and `DataSource`.

## What it owns and what it does not

- It owns the pending values and the session. It never writes the data source itself except in
  `commit()`, through `Core#_runWithoutValueOverlay()`. During a session only the pass-through sources
  (`PASS_THROUGH_SOURCES`, see "Sorting, filters and summaries") reach the data source. A bypass write to a
  cell that holds a pending value also changes that cell's committed value in the store (see "Validation, validations in flight and the bypass source").
- **It decides which features read committed values** (`readsCommitted()`: sorting, filters, ColumnSummary,
  always `true`). The features ask through `Core#_runOnCommittedValues(purpose, fn)` and never name this
  plugin. A new feature that must not move rows under a pending edit takes a new purpose there, not a
  `getPlugin('pendingChanges')` check. The dependency runs one way only: `commit()` re-applies the views
  through `getPlugin('filters' | 'multiColumnSorting' | 'columnSorting')`, and those plugins never learn
  PendingChanges exists.
- It does not own reading or writing: core asks the overlay at the raw primitives (`DataMap#readCell`,
  `DataMap#setAtPhysicalRow`, `DataSource#getAtPhysicalCell`, `DataSource#getRawAtCellByProp`,
  `DataSource#setAtCell`), turns off the fast paths of `DataMap#getAtColumnForRows` and
  `DataSource#getData` while the overlay holds a cell, and normalises every prop with `toOverlayProp()`.
  A new raw read or write path in core must ask it too, or that path sees committed values while the
  grid shows pending ones. **The overlay answers `isEmpty()`** (no session, or an empty store), and
  `holdsNoCell()` keeps those fast paths on then: with the per-cell path a grid that only enabled the
  plugin returned other rows from `getSourceData()` (a literal dotted key `{ 'a.b': 1 }` came back as
  `{ a: {} }`). A new bulk read takes the same test, never `_getValueOverlay() === null`
  (`readState.unit.js`, the `getSourceData()` case). **An object row read whole** (`DataSource#getAtRow()`
  with no range, behind `getSourceData()` and `getSourceDataAtRow()`) walks the row's own keys, so it also
  walks the declared columns for a pending value under a property the row does not own
  (`#readOverlaidProps()`: a dotted property, a key the row has not got yet). The row copy shares its nested
  objects with the data, so a dotted write copies every object on its path first (`writeToCopiedPath()`), or
  the pending value would reach the committed row. An accessor column has no key and stays out.

## The traps

- **Keys are physical rows.** A sort, a filter, a row move or a hidden row must not move a pending value
  to another record. Translate visual rows with `toPhysicalRow()` at the API edge only.
- **`holdChanges()` answers `true` exactly while a session is open, and not for a pass-through source.**
  With no session `write()` declines every write, so the source was written and core must fire
  `afterChange` as usual. Holding it back then would lose the call for good, since the store has nothing
  to replay on commit. The same holds for a pass-through source during a session: `write()` declined its
  writes, so `holdChanges()` must answer `false` for it too, or its `afterChange` is never fired.
- **The undo journal records the layer a write went to.** `writeChange()` and `writeSourceChange()` in
  `core.ts` journal a write the overlay took with `CellDelta#overlay` (`heldBefore`, `heldAfter`) and the
  values the cell showed. Any other delta holds source values, also for a write the overlay declined to a
  cell it holds (a bypass write over a pending value journals committed to server value). A replay acts on
  that layer: an overlay delta comes back through `restoreCell()`, a source delta through
  `setSourceDataAtCell(…, 'UndoRedo.undo' | 'UndoRedo.redo')`, which `write()` declines (`REPLAY_SOURCES`)
  and rebases under a held cell. Offered to the session instead, the undo of a commit, of a summary write or
  of a write made before the session became a pending change. See "Undo and redo".
- **`commit()` flushes with the overlay suspended.** Without `_runWithoutValueOverlay()` the flush writes
  go straight back into the store.
- **`commit()` writes the stored values raw, never through `setSourceDataAtCell()`.** `setDataAtCell()`
  ran the column's `valueSetter` before the value reached the store, and `setSourceDataAtCell()` would run
  it again (a setter that appends stores the suffix twice) and would also run the `sourceDataValidator`,
  which an edit never runs (a value the grid accepted could be refused at commit). `#writeSourceCell()`
  calls `DataSource#setAtCell(…, byProp = true, …, runsModifyHook = false)`, so `modifySourceData` runs as
  often as without the plugin (once for a `setSourceDataAtCell()` edit, at the edit; never for a
  `setDataAtCell()` one; `commitRawWrite`), and journals the
  write with `recordCellChange()` the way core's `writeSourceChange()` does, so the flush is in the
  commit's undo step (see "Undo and redo"). The overlay is suspended then, so the entry has no
  `CellDelta#overlay`. A commit fires `afterChange` once and `afterCommitChanges`; it does not
  fire `afterSetSourceDataAtCell`.
- **`commit()` builds `afterChange` from the store, not from the held calls.** One tuple per cell, from
  its committed value to its last pending value, with the visual row and the prop a plain `setDataAtCell()`
  reports (the property, or the physical column index for array data). A cell whose record has no visual
  row (trimmed before the commit) is written but left out of the call; `afterCommitChanges` lists every cell
  by physical row. **`afterChange` fires BEFORE the commit filters and sorts again**
  (`#fireCommitEvents()` calls `#reapplyAfterCommit()` after it, in a `finally`): a cell whose edit makes
  its row fail an applied condition still has its visual row there, so the call names it. Built after the
  re-apply, the tuple had no row to name and the cell was dropped, and an application that saves in
  `afterChange` never learned of it (`committedViews`, the hidden-row case). Do not move the re-apply back
  in front of the event.
- **`afterChange` is held, the other change hooks are not.** `beforeChange` and the validators run per
  edit, so an app can still reject a single edit. `afterSetDataAtCell` and `afterSetSourceDataAtCell` still
  fire per write; only `afterChange` is the "data changed" signal apps save on.
- **A load ends the session silently.** `afterLoadData` drops the store: the data it described is gone. The
  one exception is the load of a SheetsBar switch, which keeps each sheet's session (see "A sheet switch").
- **`updatePlugin()` must not reset the session.** The React and Vue wrappers send `pendingChanges` again
  on every render, so the usual `disablePlugin()` + `enablePlugin()` update would drop the user's edits on
  every re-render. It re-reads the settings in place: the store and the overlay stay, `autoStart` turned on
  opens a session, and `autoStart` turned off closes it only when nothing is pending (otherwise it stays
  open until `commit()` or `discard()`). It still calls `super.updatePlugin()` for the ready-step bookkeeping.
- **`discardCells()` deletes store entries, it never writes the committed value back.** A write
  (`setDataAtCell()` or `setSourceDataAtCell()` with the committed value, the way typing it back works) would run
  the column's `valueSetter` on a value that already passed it (a setter that appends stores the suffix twice,
  the commit trap above), run `beforeChange` and the validators on a value nobody typed (an app's veto could
  refuse the revert), and, for `setSourceDataAtCell()`, the `sourceDataValidator`. So `#revertCells()` deletes the
  entry and does by hand what the session does when a pending value disappears with no write hook: it journals
  the deletion as a write the overlay took (`recordCellChange()` with `overlay: getOverlayCellState(true, false)`,
  old value the pending one, new value the committed one), so an undo comes back through `restoreCell()` (`held:
  true`, the value pending again over the source's current value) and a redo through `restoreCell()` (`held:
  false`), exactly the path an undone edit takes; `#syncStepGroup()` after the deletion (the group closes when
  nothing is left, with the revert as its last step, as `restoreRows()` does); `#writeCellsToFormulaEngine()`
  with `[physicalRow, prop, pending, committed]` after the store lost the cells (the discard re-feed, per cell);
  `markCellChanged()` and `#markDeclaredDependents()` for `renderMode: 'onChange'`; and a revalidation of the
  committed value of each cell whose pending value was invalid (`#revalidateReverted()`, the same call
  `#revalidateDiscarded()` makes). `afterChange` does not fire (nothing committed), `afterUpdateChanges` fires
  from the operation's settle. A new follow-up of a disappearing pending value goes into `#revertCells()` too.
- **`afterStartChanges` fires once the first change set is pending.** For an edit `holdChanges()` fires it;
  for a write no change set holds back (`setSourceDataAtCell()`) `#onOverlayWrite` only owes it
  (`#isStartOwed`) and the operation's settle (`#reportChanges()`) fires it, so a listener that reads
  `getChanges()` sees every cell of the call.
- **A listener that throws once the flush starts does not stop the commit.** `#commitSession()` runs the
  flush (per cell), the removal, the re-apply and the selection restore through `collectError()`: the session
  closes, `afterChange` and `afterCommitChanges` fire, and `#commitStoredChanges()` rethrows the first error
  after them. A cell whose write threw keeps its committed value and is left out of `afterChange`. Before the
  flush (the gate, `beforeCommitChanges`) a throw still leaves the data untouched (`commitListenerThrows`).
- **`beforeCommitChanges` is a veto, and the commit does not trust the session it left.** While the
  listeners run (`#isAskingCommit`), `commit()`, `commitAsync()` and `discard()` warn and return `false`: the
  hook fires before `runOperation()`, so `discard()`'s in-action guard cannot see it, and a session discarded
  there was reported as saved. Any other change a listener makes is told by two counters read around the hook
  (`PendingStore#writes`, `StructureState#version`, so an unchanged session costs nothing): the commit then
  reads `getChanges()` again and re-runs the in-flight check and the gate (`#askBeforeCommit()`), and
  `afterCommitChanges` gets that set. Without it the flush wrote cells the gate never saw
  (`commitHookChangesSession`).
- **A commit keeps the cells of the rows and columns it carries over.** A marked row whose removal was vetoed
  (or trimmed) stays marked into the next session, and `#resetSession(REMOVED)` puts its store entries back,
  so `restoreRows()` makes them pending again, as its JSDoc says.
- **Change sources are compared by name, and a plugin's own source is its registered name.** MergeCells
  clears the cells a merge covers under `this.pluginName`, which the plugin registry upper-cases
  (`'MergeCells'`, not the `'mergeCells'` key). It is a pass-through source: held, a merge in the settings
  opened a session at init. A merge made during a session clears its covered cells under the same source, so
  `#onOverlayWrite` drops the pending value of such a cell (`#dropCoveredCell()`): it would show nowhere, and
  the commit would write it under the merge.
- **`columns[].data` accessor functions key their cells by identity.** A wrapper sends new instances on every
  render, so `#onAfterUpdateSettings` moves the cells of a function no column has any more to the prop its
  physical column has now (`#accessorColumns`, noted on the first write with the column count;
  `PendingStore#replaceProps()`). Only when the columns kept their number and the new prop is a function too:
  a column added or removed ahead of it shifts the physical indexes, and the cell is dropped with a warning
  instead of landing on a neighbour. The public `propToCol()` type takes no function, so `#accessorToColumn()`
  scans `colToProp()` instead of casting. **A reorder with new instances is not detected** (`columns: [a, b]`
  to `[b2, a2]`): the count is kept and both props are functions, so the cell follows its physical position
  and the commit writes through the function that took the place. Nothing in a new function says which old
  one it stands for, so the guide's known limitations tell the application to commit or discard first, or to
  keep the instances.
- **A lookup by `colToProp()` goes through `#toStoreProp()`.** Core normalises a prop before it asks the
  overlay (`toOverlayProp()`: `columns: [{ data: '1' }]` on array rows is stored under the index `1`), and
  `colToProp()` still answers `'1'`. `#toAddress()`, the "Revert change" item's `isChanged()` and
  `discardCells()` normalise the same way, or the cell had no marker, no description and no menu item while
  `commit()` still wrote it. A new store lookup that starts from a visual column does too.
- **The same array sent again keeps the session, unless its records moved.** The structure keeps a row map
  of records (`pendingChanges.records`, the row object each held or flagged row had when it joined, shifted
  by the mapper like the flags; `#noteRecords()`). `#onAfterUpdateData` ends the session when a noted row
  holds another object (`#hasShiftedRecords()`): rows were spliced off ahead of it in place, or the array was
  reordered. The row count does not decide it: a splice with as many rows appended, and a `reverse()`, keep the
  count. An application that replaces a row object in place (`data[1] = { ...data[1] }`) under a pending
  cell keeps the session only when the `rowId` option reads the same id from the new object (a property or a
  function: the id is noted with the record; a generated id follows the row index and proves nothing).
  Without such an id the replacement cannot be told from a record that slid there, and the session ends. The
  rows are read from the data array itself (`#readRawRecord()`), never through `modifyRowData`, whose
  listener may return a new object per call. Identity, not values: a session with marks only is checked too, and an equal value on another
  record is not taken for the same one. Rows spliced off the end keep it (`suppressedShifts`).
  A noted row the update cut off the end is a second case: the mapper trims the record map before
  `afterUpdateData`, so `hasMovedRecords()` never sees its note. `#onBeforeUpdateData` takes the notes
  (`Structure#takeNotedRecords()`) and `Structure#hasCutOffMovedRecords()` ends the session when such a record
  is still in the array (a row spliced off the middle moved it up), by identity or by its id. The warning asks
  whether changes were pending before the update too: by `afterUpdateData` the store has dropped the cells of
  the rows past the new end, and `hasChanges()` may already be `false`.
- **Marked rows do not count against `maxRows`.** `CellValueOverlay#countRowsPendingRemoval()` (read from
  `Structure#markedRowCount`, no list built: `DataMap#getLength()` asks it on every `countRows()`) lowers the
  count both insert guards compare (`core.ts` `alter()`, `DataMap#createRow()`) and raises the `getLength()`
  cap, so the row inserted in place of a marked one is created and shown. Every marked row counts, also one a
  filter or TrimRows hides: then more than `maxRows` unmarked rows can show until the commit, and with data
  longer than `maxRows` a mark shows one more record past the cap. Accepted: the count is read on every
  `countRows()`, and a per-row trim check there would cost more than the edge is worth.
- **Only `pendingChanges: false` drops the pending values** (`disablePlugin()`, base branch 1), with one
  warning per grid.
- **The object settings merge on update.** A key the update leaves out keeps its value, `undefined` means
  "use the default", an invalid value warns and keeps the previous one, and `pendingChanges: true` resets
  every key to its default (`__tests__/settingsValidation.unit.js`). `undefined` must stay valid in every
  `SETTINGS_VALIDATORS` entry: a wrapper re-sends a prop the app left unset as `undefined` on every render,
  and a validator that refused it would warn on each one.

## Sorting, filters and summaries

- **During a session the sort, the filter conditions and the "filter by value" list use committed
  values** (AG Grid parity). That includes a sort or a filter applied during the session (a
  product decision): a filter applied then hides a row whose pending value passes and committed value fails, and
  keeps one whose pending value fails. AG Grid does the same. Do not "fix" it per row. The public
  `Filters#getDataMapAtColumn()` reads through the same funnel, so it returns committed values while
  values are pending; that is accepted and documented, not a bug.
- **`commit()` order: flush, `#closeSession()`, a render, `afterChange`, the re-apply
  (`#reapplyAfterCommit()`) with its own render, `afterCommitChanges`**, all inside the `commitChanges`
  operation. `#closeSession()` must stay BEFORE `afterChange` and the re-apply: a listener of the
  re-filter or the re-sort (`afterFilter`, `afterColumnSort`) that writes a cell then lands in the next
  session, as a write from an `afterChange` listener does. Closed after, the write went into the store the
  close then cleared, and was lost. `discard()` re-applies nothing: the committed data never changed.
- **The re-apply is filter, then sort, and only when relevant** (a product decision). It re-filters when a
  committed cell is in a column with an APPLIED condition (`Filters#_getAppliedConditionColumns()`, so a
  condition added and not applied yet neither triggers nor joins it), through
  `Filters#_reapplyAppliedConditions()`, never `filter()`. It re-sorts when a committed cell is in a sorted
  column (any column of a multi-column sort) **or when it re-filtered**: the sort orders only the rows the
  filter shows, and a row the re-filter shows again keeps its unsorted slot otherwise. The columns are
  compared as physical indexes (`#getPhysicalColumns()`, `#isSortedByAny()`). A vetoed re-sort or
  re-filter (`beforeColumnSort` / `beforeFilter` returning `false`) does not fail the commit.
- **`reapplyViewOnCommit: false` turns the re-apply off** (a product decision, default `true`): rows stay
  where they are, as after a plain edit. A grid whose `hasExternalDataSource` listener answers `true`
  re-applies nothing either: the application filters and sorts on its server. The DataProvider plugin answers
  that hook too, but `dataProvider` keeps this plugin off, so the skip serves an application's own listener.
- **A commit renders once, and a second time only when it filters or sorts again** (a product decision).
  The write phase (`#writeCommit()`) and the re-apply (`#reapplyAfterCommit()`) each run in `suspendRender()`
  with `resumeRender()` in a `finally`, with `afterChange` between them, so the event runs on a rendered grid
  and before the rows move. One render for both would put `afterChange` either after the re-apply (it then
  drops the cells of rows the re-filter hides) or under a suspended render. With nothing to re-apply (`plan`
  is `null`) there is one render. Not `batch()`: the hooks of the removals, the re-filter and the re-sort are
  host code that runs inside, and `batch()` does not resume rendering when one of them throws, which would
  leave the grid frozen.
- **The selection follows its records, not its visual coordinates** (`#captureSelection()` before the
  re-apply, `#restoreSelection()` after). Every layer is read as physical rows and columns (a header
  keeps its negative index) and laid again with `selectCells(coords, false, false)`: no scroll, no
  `listen()`, no focus change. The rules:
  - **The active record is hidden now: the selection is deselected.** Core drops a selection a trim
    strands the same way, and AG Grid clears the focus there too. Moving it to a neighbour would make the
    next key (Delete, typing) act on a record the user never picked.
  - A layer that spanned every row (a column selection) keeps spanning every row, whichever row hides.
  - Any other layer whose first corner is hidden is dropped; one whose second corner is hidden shrinks to
    its first corner.
  - Nothing re-applied (no relevant column, the option off, a data provider): the selection is untouched,
    `#captureSelection()` never runs.
- **The pass-through sources** (`PASS_THROUGH_SOURCES`): their writes reach the data source during a
  session and their `afterChange` fires at once.
  - `ColumnSummary.set` and `ColumnSummary.reset`: a summary result is calculated from committed values,
    so it is committed data. Held as pending, every summary cell was pending from init (the source held
    `null`, the view the result), and every `commit()` left one new pending total behind, because the
    refresh on the commit's `afterChange` wrote into the reopened session.
  - `pendingChanges.bypass`: an application's write that must skip the session (a server push during a
    long edit; AG Grid's `setDataValue(…, 'data')`).
  - The source reaches the overlay through `CellValueOverlay#write(…, source)`; core passes the change
    source of `setDataAtCell()` and `setSourceDataAtCell()` writes, the deferred write after an
    asynchronous validator included. Remember the matching `holdChanges()` answer (see "The traps").
- **ColumnSummary does not suspend the overlay around its writes.** The pass-through is by source, so the
  change hooks of a summary write run with the pending layer in force: a listener that reacts to a
  `ColumnSummary.reset` write and writes another cell writes a pending change. An earlier draft suspended
  the overlay there, which sent those listener writes to the data source, and a numeric (validated)
  destination landed after the suspension ended and became a pending total anyway.
- **The commit's `afterChange` and `afterCommitChanges` fire inside the commit operation**, after its
  render, so the summary refresh joins the commit's undo step (see "Undo and redo").
- **Known limits.**
  - Two columns sharing one `data` prop, or a `columns` function that creates new accessor functions on
    every call: `#getPhysicalColumns()` resolves a cell's prop with `propToCol()`, which finds the first
    column only, and an accessor is compared by identity, so the re-apply can miss a relevant column.
  - A `ColumnSummary.set` / `ColumnSummary.reset` write to a cell that holds a pending value reaches the
    source, but the grid keeps showing the pending value, and `commit()` writes the pending value over it.
    A `'pendingChanges.bypass'` write rebases the cell instead (see "Validation, validations in flight and
    the bypass source").
  - `dataProvider` is a hard conflict (`registerConflict()` at the top of `pendingChanges.ts`): the plugin stays
    off, with a warning, while the setting is truthy, also an object that is not complete yet (the registry
    reads the setting, it has no predicate). At init the option is rewritten to `false`; a later
    `updateSettings({ dataProvider })` disables the running plugin and drops the pending changes with the
    "disabled with pending changes" warning. Why: a data provider saves each change when it is made
    (`onRowsUpdate` per edit) and ends a session on every `fetchRows` load; provider support is a later PR.
    `#reapplyCommittedViews()` still skips for a `hasExternalDataSource` listener an application adds itself.
  - `selectCells()` takes no highlight, so the active cell inside a restored multi-cell layer restarts at
    the layer's first corner.

## Formulas

### The invariant: the engine holds what the grid shows

- **The formula engine holds the pending layer, cell for cell** (raw values, a formula as its text), for the
  sheet shown and, under the SheetsBar plugin, for every sheet that keeps a session (see "A sheet switch"). Every
  rule below exists to keep that true, and every formula test checks it (`expectEngineToMatchGrid()` in
  `__tests__/formulasGrid.js`, `engineAndGrid()` in the E2E page object): `engine.getSheetSerialized()`
  equals `hot.getSourceDataArray()`, which reads through the overlay.
- **An edit needs nothing from this plugin.** The Formulas plugin writes the engine from its own
  `afterSetDataAtCell`, `beforeChangeRender` and `afterSetSourceDataAtCell` listeners, which are not held
  back, with its own validation split, `valueGetter` projection, text escaping and `#syncedContent` record.
  A second push from the overlay would write every cell twice and skip all four. A dependent therefore
  recalculates the moment the user edits.
- **This plugin acts only where the pending layer changes without a write hook**, and each such place
  must tell the engine, or the grid shows results calculated from values that are gone. A new way to drop
  or change a pending value without a write calls `#writeCellsToFormulaEngine()` too.
- **One seam, one way.** The plugin reaches Formulas through `hot.getPlugin('formulas')` behind the
  structural `FormulaEngineView` type (`#getFormulaEngine()`, which reads `.enabled`, never `isEnabled()`:
  a license key can leave the setting on and the plugin off). Formulas exposes `@private` methods and never
  learns this plugin exists: `_writeCellsToEngine(changes)`, `_getDependentColumns(cells)`,
  `_setHeldFormulaTexts(holder)`, `_isWritingPeerRewrites()`, `_runSyncingPeers(fn)`, `_toEngineCells(cells)`
  and `_writeEngineCells(cells)` (a hidden sheet's engine cells, see "A sheet switch"), plus the
  engine-detach listener (`addEngineDetachListener()`) FormulaBuilder uses too. `_setHeldFormulaTexts()` and
  the detach listener are set on the plugin instance whether it is enabled or not (`#getFormulasPlugin()`),
  so a Formulas plugin enabled later still has them.
- **Every engine write goes through `_writeCellsToEngine()`: never `engine.undo()`, never a loop of
  `setSourceDataAtCell()`.** The engine's undo stack holds entries the grid never made (the validation
  probe's batches, another grid's writes on a shared engine, a host's own calls) and drops its oldest at
  `undoLimit`. A loop writes cell by cell and recalculates once per cell (an engine batch does not nest).
  The one call takes the path an undo's cell writes take (`#writeSourceChangesToEngine(changes, true)`):
  one engine batch, one recalculation, one `valuesUpdated`, the dependents validated once, every other grid
  on the engine painted once. It also draws a new Formulas `dataVersion`.
- **Computed values are never pending changes.** They live in the engine only and are read at render and
  `getDataAtCell()` time through Formulas' `modifyData`. They are not in the store, not in
  `getChanges().cells`, `isCellChanged()` is `false` for them, they get no `htPendingCell`, and the commit's
  `afterChange` lists the edited cells only. The data source gets the typed input, a formula as its text.
- **Formula text is a pending value like any other.** A formula typed into a plain cell, or an edited
  formula cell, keeps its text in the store (`cells[].newValue` is `'=B1*100'`), the engine evaluates it,
  the grid shows the result, and `commit()` writes the text.

### The mechanisms, and why each exists

- **Discard re-feed** (`discard()`, `#toCommittedEngineChanges()`). The store's entries are turned into
  `[physicalRow, prop, pending, committed]` after the discard removed the inserted rows and columns (so the
  physical indexes are the current ones) and before `#closeSession()` empties the store. They are written
  AFTER the close, so the dependents the engine write validates, and any listener of the recalculation,
  read committed values. Without it the engine kept the discarded values, the grid showed `A1 = 1` next to
  a result calculated from 5, and a later commit of another cell kept that state for good. A grid without
  Formulas builds nothing (`#toEngineChanges()` returns at once).
- **Session ends without a discard.**
  - `disablePlugin()` with pending changes re-feeds the committed values the same way, after the inserted
    rows are removed. Its own mapper hooks are gone by then, so it adds two temporary `indexesRemoved`
    listeners (`#onDisablingRowsRemoved`, `#onDisablingColumnsRemoved`) to keep the store's cells on their
    records while those rows go.
  - **The Formulas plugin lets go of its engine first** (`#onFormulaEngineDetach`, an engine-detach
    listener): `updateSettings({ formulas: false, pendingChanges: false })` updates Formulas (priority 260)
    before this plugin (345), so `disablePlugin()` here finds no engine; Formulas turned off alone, or its
    engine replaced, does the same. The listener writes the committed values while Formulas can still write
    (`_writeCellsToEngine()` accepts a write from a detach listener, and Formulas drops the resync a settings
    update owes BEFORE it calls the listeners, or the listener's repaint drained it and wrote the pending
    values back). The session goes on without the engine; a Formulas plugin bound again later fills its sheet
    through the pending layer. During `destroy()` the overlay is already gone, so nothing is written (see
    Known limits).
  - A data load (`loadData()`, `updateData()` or `updateSettings({ data })` with another array) drops the
    store from `afterLoadData` / `afterUpdateData` at `Number.MIN_SAFE_INTEGER`: before the Formulas plugin
    refills its engine from the new data through `getSourceDataArray()`, which would otherwise read the
    departed pending values over it. Nothing is re-fed; the engine gets the new data whole.
  - A sheet switch does not end it: see "A sheet switch" below.
- **Bypass feed-back** (`#noteEngineStaleCell()`, `#syncFormulaEngine()`). A pass-through write under a
  pending value (`PASS_THROUGH_SOURCES`: the bypass and the two ColumnSummary sources) reaches the data source
  and, through the Formulas plugin, the engine. A `'pendingChanges.bypass'`
  write to a cell that keeps its pending value rebases the cell in the store (a summary result does not, it
  only notes the cell), and the Formulas plugin hands
  the bypassed value to its engine from its own listener, while the grid keeps showing the pending one. The
  rebase notes the cell; `#syncFormulaEngine()` then writes what the grid shows there, read at that moment
  through the pending layer, in one batch. It runs from `afterChange` at `Number.MIN_SAFE_INTEGER` for a
  `setDataAtCell()` bypass (so an application's `afterChange` listener already reads results calculated from
  the pending value) and from `afterSetSourceDataAtCell` at `Number.MAX_SAFE_INTEGER` for a
  `setSourceDataAtCell()` bypass (after Formulas' own listener wrote the engine). Without it the source held
  50, the grid 5, the engine 50, and a SUM read 52. Inside an undo or a redo both listeners stand aside, and
  `#onAfterStepRestoreEngine` (on `afterUndo` / `afterRedo`, last) syncs once: a restore also brings pending
  values back with no hook (`#onOverlayRestore()` notes them), and a rebase made by the restore wrote the
  source under them. `#onBeforeStepRestore` runs LAST on `beforeUndo` / `beforeRedo` and ignores a `false`
  first argument: an earlier listener vetoed, nothing is restored, and a flag set then stayed until the
  microtask, so a bypass write in the same task skipped its sync.
- **The committed value of a cell whose pending value is a formula** (`getCommittedDataAtCell()`,
  `#holdsPendingFormula()`, and so `showPrevious`). A read past the overlay still ends in the engine, which
  holds the pending formula and answers with its result, so `showPrevious` crossed out the NEW result. For
  such a cell the store's raw committed value is returned: `10` for a plain cell that became `=B1*100`, the
  text `=B1*C1` for an edited formula cell. A pending PLAIN value needs nothing, also over a committed
  formula: the engine holds a plain value there, so Formulas hands the read to the data source, which holds
  the formula text. Either way the old value shown is the raw one; the old computed result is gone from the
  engine (keeping it is the impact capture, see "Impact on dependent cells"). An unchanged formula cell has no committed result:
  `getCommittedDataAtCell()` returns the value calculated from the pending inputs, as its JSDoc says.
- **Structure write-back** (`#structureWriteBack`, `#isStructureWriteBack()`, the
  `FORMULA_WRITE_BACK_SOURCE` branch of `#onOverlayWrite()`). Formulas writes back the formula TEXT the
  engine rewrote for a row or column change (`'Formulas.syncSourceData'`), from its own listener of the
  change's `after*` hook. Two listeners on each of `afterCreateRow`, `afterCreateCol`, `afterRemoveRow` and
  `afterRemoveCol`, one at `Number.MIN_SAFE_INTEGER` that sets the flag and one at
  `Number.MAX_SAFE_INTEGER` that clears it, tell such a write from a cell move's. A physical change (an
  insert, the removals a commit or a discard makes, a bypass change; also the plugin's own removals while
  `disablePlugin()` runs, through `#isRemovingStructure`) moved the source rows for real, so the text goes
  to the data source at once, and the overlay declines it. A cell that holds a pending value takes the
  text as its pending value instead (that is the text the engine rewrote); its committed text is rewritten
  by the next mechanism. Without this every formula below an inserted row became a pending cell. **The write
  of another grid's change is structural too** (`_isWritingPeerRewrites()`): grid A's insert makes the
  engine rewrite grid B's formulas, and A's Formulas plugin writes them into B's source
  (`#syncPeerSources()`) inside B's `suppress()`, so B's own bracket is not running. Taken as pending, an
  unheld cell got an entry, a step group and `afterStartChanges`, and an undo of A's insert (which writes
  B's formulas back through the same path, with no held-text rewrite after it) left B with pending cells. A cell move (`moveCells`: cut and paste, a
  dragged selection) is not a physical change: the moved values are pending, so the references HyperFormula
  rewrote to follow them are pending too, or a discard would put the values back and leave the references
  on the empty destination. `#finishDisabling()` clears the flag, in case a listener threw between the two.
- **The committed formula text of a held cell follows every row and column change**
  (`#heldFormulaTexts`, `#listCommittedFormulas()`, `#rewriteCommittedFormulas()`; on the Formulas side
  `#rewriteHeldFormulaTexts()`). The engine holds the pending value of such a cell, so it cannot rewrite the
  committed text, and a pending PLAIN value over a committed formula is not rewritten by anything at all.
  Left alone, a discard after a change it does not take back (a bypass insert or removal, an inserted row it
  cannot remove and carries over, a disable in the same state, another grid's change) fed text written for
  the old layout into the engine and left it in the data: C2 showed 0 instead of 3. The plugin hands Formulas
  a holder (`_setHeldFormulaTexts()`): `list()` is `[physicalRow, prop, committedFormula]` for every stored
  cell whose committed value is formula text, `rewrite(cells)` takes the new text. After each of its own
  `after*` row and column listeners, Formulas asks every grid on the engine that registered a holder (this
  one, and each other grid whose formulas can name the changed sheet), puts the texts on a THROWAWAY engine
  built from the same class and `getConfig()` with the same sheet names, at the engine address each had
  before the change (`toIndexBeforeChange()`: the store's keys and the mapper already moved; for another
  grid's sheet the address did not move), makes the same `addRows` / `addColumns` / `removeRows` /
  `removeColumns` call there, and reads the text back. That is HyperFormula's own rewrite, `#REF!` for a
  removed reference included, with no event and no undo entry on the shared engine. `rewrite()` writes the
  text into the store (`PendingStore#rebase()`: a pending value equal to it leaves nothing pending) and into
  the data source raw (`#writeSourceCell()` inside `_runWithoutValueOverlay()`, so the engine, which shows
  the pending value, hears nothing, and the write is journaled in the change's own step: an undo of a session
  insert rebases the cell back to the old text). Another grid's holder is called inside that grid's
  `suppress()`. A session insert rewrites the text too, and the discard's removal rewrites it back, the way
  the engine treats the formulas it holds. The throwaway engine is built only when a holder lists a cell.
  **The commit's removal lists nothing** (`#isFlushed`, set after the flush, inside the same
  `_runWithoutValueOverlay()`): the flushed cells hold their pending value in the data source by then, and the
  store still lists their old committed text until the session closes, so a rewrite of that text replaced the
  flushed `=SUM(D1:D2)+1` with the old formula rewritten for the removal (`=SUM(D1:D2)`).
  **A grid out of the physical order is skipped with one warning** (`formulas.heldFormulaTextNotRewritten`):
  its source data and engine do not share a reference frame, the same reason Formulas skips its own
  write-back there (the Formulas sort limitation, `../formulas/AGENTS.md`, "Sorting does not remap formula addresses").
- **A discard or a disable removal still brings the other grids' data in line** (`#runSyncingPeers()`,
  Formulas `_runSyncingPeers()`). Formulas lists the other sheets' candidate formulas
  (`#collectPeerFormulas()`) only while an undo step records, because the list fed the step and costs a scan.
  The discard's removal runs under `suppress()`, so the engine took B's `=Data!A2*3` back to `=Data!A1*3`
  while B's data kept the A2 text, and B's next `updateSettings({})` reloaded it. Inside `_runSyncingPeers()`
  the candidates are listed and the peers' data is written, and nothing is recorded (a rewrite kept in
  `#pendingPeerRewrites` would land in the next step's capture). Narrow on purpose: no other suppressed change
  (a settings update, a restore) syncs peers, so a grid without this plugin behaves as before.
- **`commit()` removes marked rows and columns inside the same `_runWithoutValueOverlay()` as the flush.**
  The removal's write-back (references into the removed rows become `#REF!`, references below shift) must
  reach the data source. With the overlay in force a flushed cell still in the store took the rewritten
  text as a pending value and lost it when the session closed, so the source kept `=SUM(D1:D3)+1` after
  the row it counted was removed. A mark itself is a vetoed removal: the engine never hears of it, so a
  marked row stays in every formula, with its pending values, until commit.
- **`commit()` writes nothing into the engine**: it already holds every pending value, and the flush
  writes the same values into the source raw (`DataSource#setAtCell`, no `afterSetSourceDataAtCell`). A
  commit that calls `setCellContents` is a regression (`formulasPerformance.unit.js`).
- **Commit re-apply for formula dependents** (`#addFormulaDependentColumns()`). The re-apply re-sorts or
  re-filters when a committed cell is in a sorted or filtered column. With Formulas a committed cell in
  column A changes a formula column D, and a grid sorted by D kept a stale order. The relevant columns
  therefore grow by the physical columns of this sheet's formulas that read a committed cell, directly or
  through other formulas and ranges (`Formulas#_getDependentColumns()`, a walk of the engine's dependency
  graph). **The cells of the rows and columns the commit removes start the walk too** (`#listRemovedCells()`,
  every column of a removed row and every row of a removed column, read before the removal): a commit that
  only removed a row left a filtered running total (`=SUM($A$1:A1)`) or a sort on a formula reading a range
  over the row in the old order. The engine is asked only while a sort or an applied filter condition is
  active, and not when an inserted row re-applies every view anyway.
- **One engine, one state.** A pending value in this grid's sheet is visible to every formula that reads
  it: another grid on the same engine, another sheet of the workbook, a named expression. They show
  pending-derived values while the session is open and are repainted with the committed ones by the
  re-feed, which runs in a plugin engine write scope. A named expression is engine state, not a cell:
  changing one is not a pending change and `discard()` does not revert it. `afterFormulasValuesUpdate`
  fires during the session with pending-derived values; an application that persists computed values does
  it from `afterChange` or `afterCommitChanges`. A copy of the engine per session was ruled out by cost
  and by the two-way sync it would need.

### The accepted exception: views over a formula column

- **Sorting, filtering and ColumnSummary over a formula column use values calculated from pending
  inputs**, while over a plain column they read committed values (see "Sorting, filters and summaries"). The engine is the only place a
  computed value exists and it holds one state. Committed computed copies would need a second evaluation
  of the sheet on committed inputs, or a snapshot of every dependent taken before the first pending write
  reached it and kept current across sorts, moves and structure changes, which is the capture "Impact on dependent cells"
  builds for `affected`.
- **Nothing jumps while the user types**: a sort or a filter applied before the edit is not run again
  during the session, so rows keep their places. Only a sort or a filter the user applies DURING the
  session on a formula column uses the live results, and the commit re-apply above catches up.
- **A ColumnSummary of a formula column follows the engine**: it refreshes on `afterFormulasValuesUpdate`
  during the session, writes the pending-derived result to the source (its sources pass through), and
  returns to the committed result after `discard()` because the re-feed fires the same event. A total that
  must follow pending edits everywhere is better written as a `=SUM()` formula.

### A sheet switch: one session per sheet

- **Each sheet of the SheetsBar plugin keeps its own session** (a product decision). A switch never
  drops pending changes and is never refused for them. The departing sheet's session is kept in
  `#sheetSessions` (by sheet id) and the arriving sheet's comes back, exactly. `commit()`, `discard()`,
  `getChanges()`, `hasChanges()`, `isCellChanged()` and the hooks act on the sheet shown, as every other grid
  API does under the bar; `hasChangesOnAnySheet()` (public) answers for every sheet, so an app can warn before
  the page closes.
- **What a sheet keeps** (`SheetSession`, `#captureSession()`): the store's entries (pending values and
  committed baselines, by physical row and prop), the `INSERTED` / `REMOVED` flags per axis as
  `[physicalIndex, flags]`, the carried flags (`CarriedFlags#export()`), `#unvalidatedWrites`, `#isActive` and
  `#hasStarted`, the data array and the physical row and column counts it was left with, and the committed
  values of its stored cells as engine cells (`Formulas#_toEngineCells()`, read while Formulas is still bound to
  that sheet). Not kept, on purpose: the `'hide'` hiding map (`addFlag(…, hide)` derives it again from the
  flags in the `removed` mode in force on return), the forced `readOnly` (the cell meta goes with the load; the
  `afterGetCellMeta` listener forces it again from the marks, and core's `beforeCellMetaSnapshot` gives it
  back before the bar captures the user's cell meta, so it is never kept as the user's own), the commit wait
  (the bar refuses a switch while a change waits for its validator, so none can run), and the step group
  (below).
- **How a switch is told from a data replacement.** `#onBeforeSheetTabChange` (last, so a refusal before it
  arrives as a `false` first argument) notes the switch (`#sheetSwitch`: departing and arriving id); nothing
  changes yet, because the bar can still refuse after its listeners ran, and a microtask forgets a note no load
  used. `#onAfterSheetTabStateCapture` (last, after the application's capture listeners, before the bar's
  `#switchTo()` rebinds Formulas in phase A of `_applySettingsAndData()`) captures the departing session. The
  ONE load of the switch reaches `#onAfterLoadData` while the note is set: `#swapSheetSessions()` keeps the
  departing session, ends the shown one silently, and restores the arriving one (`#restoreSession()`); any
  other load (a host `loadData()`) ends the shown sheet's session only. That runs at `Number.MIN_SAFE_INTEGER`,
  before the Formulas plugin's `afterLoadData` (-1) feeds the engine from `getSourceDataArray()`, which reads
  through the pending layer, so the arriving engine sheet gets the pending values. `afterSheetTabChange` clears
  the note. The "another data array ends the session" rule (`#onAfterUpdateData`) is not reached: the switch
  loads with `loadData()`.
- **A return on other records ends the kept session** (`#restoreSession()`): the data array is not the one
  the sheet was left with, or the physical row or column count changed (a `sheetsBar: true` top-level `data`
  that replaced the hidden owner sheet, a server response). The kept physical keys would name other records.
  One warning (`pendingChanges.sheetDataReplaced`).
- **The engine holds what each sheet would show.** A sheet that is not shown keeps its pending values in its
  engine sheet; a formula on another sheet, another grid or a named expression reads them, before and after a
  switch, until that sheet commits (nothing changes in the engine) or discards (its committed values go back).
  So nothing is written into the engine on a switch, and the Formulas engine-detach listener stands aside
  during one (a sheet without formulas turns Formulas off, and the departing sheet must keep its values).
- **Undo.** The switch's `loadData()` clears the UndoRedo stacks, so the session's step group is dropped
  (`#dropStepGroup()` in `#swapSheetSessions()`) and the pending values stay pending: on return `undo` has
  nothing to take back, the next edit opens a new group, and a commit after the return is one step over
  the edits made since. UndoRedo's `clear()` keeps its group open, so the drop is what ends it (a mutation that
  skips it still passes the unit suite, because the next switch drops it anyway).
- **Sheets the user manages.** A removed sheet drops its kept session with a warning (its rows and its engine
  sheet are gone); the active sheet is first switched away from by the bar, so its session is kept and then
  dropped. A renamed or moved sheet keeps its id, so its session follows it. **A duplicate starts with a copy
  of the session** (`#onAfterSheetTabAdd`, `duplicateOfId`): its data is a copy of the original's, inserted and
  marked rows included, so without the session the copy would show the inserted rows as committed data and its
  pending values as gone, while an engine copy of a sorted original holds them. Its copy carries no data array
  (any array of the same size is taken) and no engine cells (see Known limits).
- **`pendingChanges: false` ends every session** (`#endHiddenSheetSessions()`): the shown sheet's as before;
  each kept one gets its committed values written into its engine sheet (`Formulas#_writeEngineCells()`), with
  one warning.

### Known limits

- A grid built from an engine sheet without `data` reads the engine as its data source, so a settings
  update reloads the pending values as data and ends the session. PendingChanges with such a grid is not
  supported.
- With the SheetsBar plugin: `pendingChanges: false` leaves the inserted rows and columns of a sheet that is
  not shown in its data (and its engine sheet), as committed blank records; only the shown sheet's go. A
  duplicate's engine sheet holds the duplicated (committed) values until the copy is first shown, and the
  plugin turned off before then writes nothing there. A sheet that declares its own `pendingChanges` value in
  its `settings` turns the plugin off and on during the switch, which ends every session. A workbook the
  host rebuilds (a new `sheets` value) keeps nothing: the sheets of the old workbook have other ids, so
  `#dropOrphanedSheetSessions()` drops their kept sessions on the settings update (left in the map, they kept
  `hasChangesOnAnySheet()` answering `true` for good), and their engine sheets keep the pending values. Formulas turned off
  for the shown sheet (`formulas: false` there) leaves the hidden sheets' engine cells unwritten when the plugin
  is turned off.
- **A row or column change on one sheet does not reach the held formula text of the other sheets.** The
  Formulas plugin rewrites the text a session holds outside the engine through `_setHeldFormulaTexts()`, and
  the holder lists the shown sheet's store only. A session kept for a hidden sheet is not listed: after
  `alter('insert_row_above', 0)` on `Data`, a pending `=Data!A4` on `Summary` stays `=Data!A4`, and the
  committed `=Data!A5` under a pending value there is not shifted either (the engine holds the pending value in
  that cell, so the sheets bar's own sync from the engine cannot rewrite it). Closing it needs the holder to
  list hidden sessions with their sheet name and the engine column of each prop, which only the shown sheet's
  syncer knows today. In the guide's Known limitations.
- `destroy()` with pending changes leaves them in an engine the host passed in: call `discard()` first.
  Core drops the overlay, the data and the index mappers before it destroys the plugins, so the detach
  listener cannot write the committed values then.
- A formula cell edited and discarded while the rows are sorted or moved gets its source text back, which
  can read other cells than before (the Formulas sort limitation; its undo does the same).
- The committed formula text of a held cell is not rewritten while the rows or columns are sorted or moved
  (one warning). Nor by an undo or a redo of another grid's change: that writes the peer's formulas back
  through `#restorePeerRewrites()`, with no throwaway replay, so a held cell of the peer keeps the text of the
  layout before the undo. A cell move (`moveCells`) does not rewrite it either.
- A bypass write to a held cell paints once with dependents calculated from the bypassed value, and
  `afterFormulasValuesUpdate` fires twice (the Formulas plugin's write, then the feed-back from
  `afterChange`). Firing once needs Formulas to write what the overlay shows from `afterSetDataAtCell`, which
  runs before the value is applied; not cheap, left.
- An edit of a ColumnSummary destination cell makes the summary write its result there (`ColumnSummary.reset`)
  in the same call, before the edit is applied: Formulas writes the edit into the engine, then the result,
  and the engine keeps the result while the grid shows the edit. Seen with this plugin on; whether a grid
  without it ends the same way was not checked.
- A mark leaves `AxisSyncer#setRemovedHfIndexes()` set and `#validateHeldWritesBeforeAlter` flushes for a
  removal that does not happen (see "Rows and columns", Known limits). Both are harmless: the next real
  removal overwrites the list.
- A discard re-feeds every stored cell in one batch, but costs more than the edits did: on 10,000 cells in
  jsdom the edit took about 0.5 s, the discard about 1 s, and the commit about 0.05 s (see Testing).

## Validation, validations in flight and the bypass source

`commit()` never writes a set the user did not finish. The rules, by part:

- **The validation gate** (`#refusesInvalidChanges()`, option `blockCommitOnInvalid`, default `true`).
  - **It runs before `beforeCommitChanges`, and a blocked commit fires no hook**: `commit()` returns `false`,
    nothing changes, the session stays open. A refused commit is not about to happen, so a listener that
    starts a save spinner would have no `after` hook to stop it. The app learns it from the `false` return
    and from `getChanges().cells[].valid`. The option is read at commit time (`getSetting()`), so an
    `updateSettings()` applies to the next commit.
  - **The refusal is announced politely**: "Changes not saved: 1 cell is invalid" / "Changes not saved:
    [count] cells are invalid", through `#announce()` (only with `ariaTags` on). Polite, not assertive,
    although it is an error: it is the result of a command the user waits on, like "N changes saved", and an
    app that answers the `false` return with its own polite message replaces it within 100 ms. Not announced:
    nothing pending, a `beforeCommitChanges` veto (the app owns that message), a change still in flight.
  - **Every pending value the gate reads must have an answer of its own.** The gate reads `valid` from the
    cell meta, which holds the answer of the last validator call for that cell, whatever value it was for.
    A new way for a value to reach the store needs its own validation, or the gate reads a stale answer:
    - `setSourceDataAtCell()` runs no validator (only the `sourceDataValidator`, which never writes
      `valid`), so `#onOverlayWrite()` records every store write in `#unvalidatedWrites` and
      `afterSetSourceDataAtCell` validates the recorded cells again (`#revalidateIfValidated()`).
    - Core's `holdChanges()` call marks the end of a change set core validated itself, and
      `#onOverlayHoldChanges()` clears the record there, in its first line. **Do not move that clear**, not
      below the `#isActive` / pass-through return and not into another hook: an edit `setDataAtCell()`
      already validated would stay recorded, and the next `setSourceDataAtCell()` call would validate it a
      second time (`commitGate.unit.js`, "does not validate again a value an edit already validated").
    - A row with no visual position (a filter or another trimming map hides it) is read from the meta
      stored for its physical row and column (`getCellMetaIfExists()` in `#isEntryValid()`), where the
      validator's answer stays. `getCellMetaTransient()` takes visual indexes, so it cannot name that row,
      and counting it valid let an invalid value in a filtered-out row through the gate.
- **Validations in flight** (`hasPendingValidations()`). A cell with a validator (every `numeric` cell)
  reaches the store when the validator answers, a microtask or more after the edit.
  - **The answer is core's `_getWaitingChangeSets()` plus `#revalidations`.** The list is the one
    ColumnSorting's header sort waits on; a set leaves it in the step that writes it, before that answer's
    `postAfterValidate`. Not `_hasPendingValidation()`: that counter drops before the write, so it reads
    "done" while the value is not in the store yet. API writes count, unlike in ColumnSorting: a late API
    write is exactly what a commit would leave behind. **A waiting set's `source` can be `undefined`**
    (`setDataAtCell()` called without one), and such a set counts: test `source === undefined` before
    `PASS_THROUGH_SOURCES.has(source)`.
  - **A pass-through set counts only when it writes a cell that holds a pending value**
    (`#writesPendingCell()`). Any other pass-through write goes to the data source and never reaches the
    store, so waiting for it would block a commit for nothing. On a pending cell, a commit made before it
    lands would write the pending value, and then the pass-through value over it.
  - **`commit()` and `discard()` return `false` while it is `true`**, and change nothing. A commit then
    would leave the late value for the next session (a partial set, silently); a discard would let it land
    afterwards and come back as pending. There is no `discardAsync()`.
  - **A revalidation's answer is tagged with `#revalidationGeneration`**, which `#resetSession()` raises
    when it zeroes the count (a load, a disable). `#endRevalidation()` ignores an answer from an older
    generation. Do not go back to a counter clamped at zero: the late answer of a revalidation a load dropped
    then counted out a revalidation started after the load, and `hasPendingValidations()` read `false`
    while that one still ran.
- **`commitAsync()`**: saves the open editor, waits for the validations in flight, then commits what the
  store holds then (a value that landed during the wait goes in too).
  - **One shared promise** (`#commitWait`): a call made while another waits returns the same promise, so a
    double click on "Save" commits once.
  - **The commit runs through `_runAfterValidatorAnswer()`.** `#checkCommitWait()` runs from
    `postAfterValidate` (and from the end of a revalidation), inside the answer's hold on the edit's
    operation; a commit started there joined the edit's undo step, and the step read `change`. Deferred, the
    commit has its own operation, whose step takes the edit's step in (see "Undo and redo").
  - **The deferred commit must never throw into core's answer loop.** A listener that throws
    (`beforeCommitChanges`, `afterChange`, `afterCommitChanges`, a re-filter or re-sort listener) is caught:
    the promise rejects with the error, and the error is logged (`logError`), because nothing else would
    show it there. Thrown on, it left core's loop of queued answer callbacks and stranded the ones queued
    after it (an editor's reopen on a rejected value).
  - **The immediate path is built with `new Promise`**, with the commit inside the executor, not
    `Promise.resolve(this.#commitStoredChanges())`: a listener that throws then rejects the promise, and
    `commitAsync()` itself never throws.
  - **It settles `false`** on `afterLoadData`, `disablePlugin()` and `destroy()` (`#dropCommitWait()`: the
    changes it waited for are gone, and after a destroy nothing would settle it), at once while the plugin is
    disabled (no `postAfterValidate` listener would ever check the wait), when an editor is open once the
    validations are done (the validator refused the value under `allowInvalid: false` and reopened it, so
    the commit would leave that edit out), and when the gate or `beforeCommitChanges` refuses.
  - **A validator that never answers keeps the promise pending** until a load, a disable or a destroy.
    `commit()` returns `false` and `hasPendingValidations()` returns `true` meanwhile, so the app can tell.
  - **The `postAfterValidate` order `Number.MAX_SAFE_INTEGER` is defensive, not load-bearing.** It queues
    the commit after any callback an editor's own listener queues (its reopen on the Pagination page a
    rejected record moved to). An editor that waits for such a reopen still reads `isOpened()`, so the wait
    resolves `false` either way; `commitAsyncPagination.unit.js` pins the result, not the order.
- **An open editor** (AG Grid's `commitBatchEdit` / `cancelBatchEdit`).
  - **`commit()` and `commitAsync()` save it first, only while a session is open** (`#saveOpenEditor()`).
    With no session the save would write the data source, with an `afterChange` the app did not ask for.
  - **`discard()` cancels it only when the discard goes ahead** (`#cancelOpenEditor()`, after the in-flight
    check, the empty check and `beforeDiscardChanges`): a `false` from `discard()` changes nothing, so a
    vetoed discard keeps what the user types.
  - **`commit()` after saving a validated editor returns `false`, and the value stays pending.** The save
    starts a validation, and the in-flight check refuses. It is the one `false` with a side effect, on
    purpose: the value is saved as Enter saves it, never lost. `commitAsync()` is the API for that case.
- **Discard.**
  - **`discard()` validates again the restored value of every cell whose pending value was invalid**
    (`#revalidateDiscarded()`, source `'pendingChanges.revalidate'`, after `#closeSession()`, so the
    validator reads the committed value). The validator wrote `valid` for the pending value, and without
    this `htInvalid` and `aria-invalid` stayed on the value the discard put back. A cell whose pending value
    was valid keeps its meta.
  - **No `render()` per validator answer**, here or in `#revalidatePending()`. Core's answer repaints a
    rendered cell itself and marks its meta changed for the next paint, so the mark comes off under
    `renderMode: 'onChange'` and on a cell that was not rendered when the validator answered. A `render()`
    in each callback was one full render per discarded invalid cell (`discardValidity.unit.js`, "the
    repaint").
- **The bypass source on a cell that holds a pending value** (a product decision).
  - **`PendingStore#rebase()` makes the server value the committed baseline** (`#rebaseCell()`, from
    `#onOverlayWrite()`). The write still goes to the data source; the grid keeps showing the user's value,
    `discard()` returns to the server value, `commit()` writes the user's, and `getChanges()` reports the
    server value as `oldValue`. **Only `'pendingChanges.bypass'` rebases.** The ColumnSummary pass-through
    sources leave the record alone: a summary result written over a pending value is not a new baseline the
    user should fall back to.
  - **A server value equal to the pending value drops the entry** (`Object.is`, the store's own
    comparison): nothing is left to change.
  - **The pending value is validated again, only when the cell has a validator** (`#revalidateIfValidated()`,
    then `#revalidatePending()` in a microtask, so no `beforeValidate` listener runs inside a data write).
    A validated bypass `setDataAtCell()` stored the SERVER value's answer on the meta of a cell that shows,
    and will commit, the pending value. It counts in `hasPendingValidations()` until it answers. A cell
    with no validator has no `valid` to fix, and counting it made a `commit()` right after the write refuse
    for nothing.
  - **`#rebaseCell()` calls `markCellChanged()`.** The cell shows the same pending value and no meta was
    written, so `renderMode: 'onChange'` would skip it, while with `showPrevious` the crossed-out value is
    now the server value, and after an equal value the decoration has to come off.
  - **`setSourceDataAtCell()` never fires `afterChange`**, with or without a session. A bypass through it
    reports via `afterSetSourceDataAtCell` (physical rows), a bypass through `setDataAtCell()` via
    `afterChange`, at once. In both, the tuple's old value is the DISPLAYED (pending) value, not the previous
    committed one, because the old value is read through the pending layer. No hook announces the conflict.
- **Other traps.**
  - **`getSourceDataAtCell()` reads through the pending layer** (`DataSource#getAtPhysicalCell`). A test of
    what the data source holds reads the data array itself or `getCommittedDataAtCell()`; a
    `getSourceDataAtCell()` assertion passes on the pending value.
  - **`_getValueToValidate()` goes through the local `HotInstanceInternal` type** (`#getValueToValidate()`).
    The method is kept off the public `HotInstance` type on purpose; do not add it there and do not cast to
    `any`. ColumnSorting reaches `_getDataAtColumnForRows` the same way.
- **Known limits.**
  - A bypass write is never an undo step (`UndoRedo#_addUnrecordedSource()`), so Ctrl+Z does not take a
    server push back. An undo of the user's own edit under it takes the cell out of the session, so the
    cell shows the server value; a redo holds the user's value over it again.
  - Core's write ledger (`core/writeLedger.ts`) orders the writes to one cell and takes out a write a newer
    one has overtaken. With asynchronous validators, an edit made while a bypass `setDataAtCell()` still
    waits for its validator can overtake it, so the server value may never be written and the cell is not
    rebased. Core's rule, not pinned by a test here.
  - A second `commitAsync()` made between `#checkCommitWait()` scheduling the commit and the commit running
    (from a `postAfterValidate` listener) finds no wait and commits at once. The first promise then resolves
    `false`, although its changes were committed.
  - The bypass write's `afterChange` fires before the revalidation (a microtask later): a listener that
    reads `getChanges().cells[].valid` there reads the server value's answer. `hasPendingValidations()` is
    already `true` then.
  - A pending value in a trimmed row cannot be validated again (core validates visual cells): after a bypass
    or a `setSourceDataAtCell()` write it keeps the answer its meta holds.
  - The discard revalidation is not counted in `hasPendingValidations()` (`#revalidateDiscarded()` calls
    `validateCell()` directly): with an asynchronous validator the invalid mark stays on the restored value
    until the answer, and `commitAsync()` does not wait for it.
  - Two writes to one cell in one `setSourceDataAtCell()` call are recorded twice, so the cell is validated
    twice.
  - A waiting pass-through set is matched by the VISUAL row of its changes, translated when
    `hasPendingValidations()` is asked. A sort, a filter or a row move during the wait can make it name
    another record.
  - A committed value that was already invalid before a valid edit reads valid after the discard, until it
    is validated again.
  - No hook reports a server value that conflicts with a pending one as a conflict (`afterUpdateChanges`
    fires for the new baseline, with counts only) (`afterPendingBaselineChange` is a
    later product question); `getChanges()` shows the new `oldValue`.

## Rows and columns

Inserting and removing rows and columns joins the session. An inserted row or column is inserted physically
and flagged; a removed one stays in the data, marked, until `commit()`.

### Where the state lives (`structure.ts`)

- **The flags are in registered index maps**: one `physicalIndexToValue` map per axis
  (`pendingChanges.structure`, flags `INSERTED` = 1 and `REMOVED` = 2) and one hiding map per axis
  (`pendingChanges.removed`). The index mapper shifts them on every insert and removal, and UndoRedo
  snapshots them, so an undo of a mark or an insert needs no code here.
- **All four maps are registered in `enablePlugin()`, never lazily.** Registering a map drops the undo
  history, so a map registered on the first mark would wipe the user's history mid-session.
- **The flags are the truth, the hiding map is a view of them** (`removed: 'hide'`). `syncHiding()`
  re-derives it after a switch of the option and after a restore UndoRedo makes: a mark made in `'strike'`
  and undone in `'hide'` (or the reverse) otherwise left a row hidden with no mark.
- **No bitwise operators** (ESLint `no-bitwise`): use `hasFlag()`.
- **`StructureState` counts the flagged indexes incrementally.** `isEmpty`, `hasAny(flag)` and
  `flagsOf()` cost nothing and are what the per-cell paths use. `read()` builds the lists (one pass per
  flagged axis, cached by a version counter) and is for `getChanges()`, the commit and the sort only.
- **It tells three kinds of write apart.** Its own writes are in place, so the map keeps its value array.
  A shift the mapper makes is announced by `noteInserted()` / `noteRemoved()`, called from the mapper's
  `indexesInserted` / `indexesRemoved` local hooks, which fire BEFORE the maps change (so a removed
  index's flags can still be read). Anything else replaces the value array: `reconcile()` counts again
  and `takeForeignWrite()` reports it once.
- **A foreign write is either a restore or a restart of the index mapper, and they need opposite
  answers.** A restore UndoRedo makes (`beforeUndo` / `beforeRedo` to `afterUndo` / `afterRedo`,
  `#isRestoringStep`) and a `loadData()` (`#isLoadingData`) are adopted. Any other one is a settings
  update that restarted the mappers with the data kept (`updateSettings({ columns })` with no `data`, a
  `dataSchema` or a `{ data, columns }` with another column layout): `restoreReplacedFlags()` writes the
  flags back. When a flagged axis has another length now, they cannot be written back and the session
  ends silently with one warning. Do not read "is this a restore" from
  `operationScope.isSuppressed()`: a settings update runs suppressed too.
- **The index mapper's batch is a switch, not a counter.** `addFlag()` opens a mapper batch only when
  none is open: resuming one it did not open ended the insert's own batch, and every later map write
  rebuilt the caches.
- **The store follows the mapper's local hooks, not `afterCreateRow`** (`PendingStore#insertRows()`,
  `removeRows()`, `insertColumns()`, `removeColumns()`): they fire for every physical insert and removal
  (a bypass, an UndoRedo replay, a data fit) and carry physical indexes. A numeric prop moves only where a
  column can be inserted at all (`isColumnModificationAllowed()`). The shared rule for the first inserted
  index is `translations/indexShift.ts`.

### Inserts

- The plugin flags the new rows in `afterCreateRow` / `afterCreateCol`, inside the insert's operation, so
  the flag is part of the insert's undo step. **`afterCreateRow` and `afterCreateCol` fire at once**, not
  on commit: twelve plugins keep their state in step with the physical rows through them.
- **The filler rows and columns of `minRows` / `minSpareRows` / `minCols` / `minSpareCols` are never
  "new"** (`Core#_isTrailingFillerRow()` / `_isTrailingFillerColumn()`). Do not key that on the `'auto'`
  source: a paste past the last row creates its rows with it too, and those are new rows. Core gives the
  fillers back through `datamap.removeRow(…, 'auto')` when an option is lowered, so a removal of nothing
  but trailing fillers passes through `beforeRemoveRow` unmarked.
- **`STRUCTURE_PASS_THROUGH_SOURCES`**: `'pendingChanges.commit'`, `'pendingChanges.discard'`,
  `'UndoRedo.undo'`, `'UndoRedo.redo'`, `'pendingChanges.bypass'`. Their inserts are not flagged and their
  removals are real.
- **The values typed into an inserted row or column are part of it.** They go through the store like any
  edit, are listed in `getChanges().insertedCells` (not in `cells`), are checked by `blockCommitOnInvalid`,
  and `isCellChanged()` answers `false` for them. `cells` therefore means "update an existing record" and
  `insertedRows` plus `insertedCells` means "create one".
- **A sort or a filter applied during the session leaves an inserted row where it is**: it has no
  committed values to sort or filter by. The overlay answers `rowsKeptInPlace()`, asked through
  `Core#_getRowsKeptInPlace()`, which reads the registered overlay even inside
  `_runWithoutValueOverlay()`. ColumnSorting and Filters never name this plugin.

### Marks

- **A removal during a session is a vetoed removal.** `#onBeforeRemoveRow` / `#onBeforeRemoveCol` set
  `REMOVED` on the hook's physical list and return `false`, so core removes and journals nothing, and the
  selection and the frozen counts stay.
- **The listener order is load-bearing**: application listeners (default order, they can still veto and
  then the hook hands `false` as the index), this plugin at `REMOVAL_VETO_ORDER`
  (`Number.MAX_SAFE_INTEGER - 1`), ColumnSummary at `Number.MAX_SAFE_INTEGER`. A listener that prepares for
  a removal that goes ahead must run after the mark and skip `index === false`: ColumnSummary emptied its
  function endpoints on every mark before it did.
- **Never call `render()` from inside `beforeRemoveRow`.** `alter()` makes a full render at its end, and a
  render from one of its hooks paints state the call has not finished writing. `#mark()` sets
  `forceFullRender`, marks every cell changed and drops the memo of the meta extensions
  (`invalidateMetaExtensions()`), because a `getCellMeta()` before that render would be stale.
- **Marked cells are read-only through the cell meta** (`afterGetCellMeta`), so the editor, Delete, paste,
  Autofill and the checkbox toggle refuse them and they carry `aria-readonly`.
  - The listener is registered only while a mark or a forced meta exists (`#syncCellMetaListener()`). A
    listener on that hook makes every transient meta read run the hook, and AutoColumnSize reads the meta
    of every row it samples after a structural change: always registered, an insert on 100,000 rows took
    235 ms where it takes 125 ms now (87 ms with the plugin off).
  - The original `readOnly` of each stored meta is kept in a `WeakMap`, with a `Set` of `WeakRef`s for
    enumeration, so no meta the grid evicted is kept alive. `_countForcedCellMetas()` is a seam for the
    plugin's own tests.
  - It is given back lazily (the next extension after the mark is gone) and eagerly: when nothing is
    marked, when the plugin is disabled, and before core snapshots the user's cell meta
    (`beforeCellMetaSnapshot` on the MetaManager). Without the last one the forced `true` was replayed as
    the user's own value after an `updateSettings()`, and the cell stayed read-only for good.
- **A row both inserted and marked** keeps both flags, is in no list of the change set, is drawn as
  marked, and is removed by a commit and by a discard.
- **Edits made to a row before it was marked stay in the store** (an undo of the mark or a restore shows them
  again), are in no list, are never written, and are dropped when the session closes, also when the mark is
  carried over.

### Restore (`restoreRows()`, `restoreColumns()`, the menu items)

- **Physical indexes**, the ones `getChanges().removedRows` / `.removedColumns` report, so
  `restoreRows(getChanges().removedRows)` restores everything. `true` when at least one index was marked. An
  index that is not marked, out of range or negative is skipped (`StructureState#removeFlag()` filters on
  `hasFlag()`; `flagsOf()` answers `0` outside the map).
- **One operation** (`runOperation('restoreStructure', …)`), so one undo marks them again and a redo restores
  again: UndoRedo snapshots the flag maps around it. Inside it, `#syncStepGroup()` runs AFTER the flags are
  off: the step joins the session's group while something stays pending (a commit then merges it, a discard
  removes it), and closes the group when nothing is left, with the restore as the group's last step
  (`_closeStepGroup()` keeps the running transaction's step in the group). Calling `#beginStepGroup()` first
  instead would open a group for a session that holds only carried marks, and leave it closed around one step.
- **A carried mark it takes off leaves the carried list too** (`CarriedFlags#removeFlag()`). Kept there, the
  next restore UndoRedo makes put the mark back (`#reapplyCarriedFlags()`).
- **A row both inserted and marked** loses `REMOVED` and is an inserted row again.
- `StructureState#removeFlag()` writes in place (no foreign write), counts as `addFlag()` does, shows the index
  again in the hiding map (`'hide'`), and opens a mapper batch only when none is open (the batch is a switch).
  No bitwise operators: the flag is subtracted after `hasFlag()`.
- `#refreshMarkedMeta()` repaints and gives `readOnly` back; the description part and `aria-readonly` leave
  with the mark. No announcement, as a mark has none.
- **The menu items** (`contextMenuItem/restoreItem.ts`) are registered through `registerMenuEntries()` with
  `contextMenu: {}`, in the defaults, as HiddenRows' `hidden_rows_show` is. Not in the dropdown menu: a new
  dropdown default is a visible change for every `dropdownMenu: true` grid (`../../utils/menu/AGENTS.md`).
  Each is `hidden()` unless the selection touches a marked index the user can see. The walk goes over the
  marks (`StructureState#indexesWith(axis, REMOVED)`, every mark, a row inserted and then marked included,
  which is in no list of the change set), not over the selection, so a whole-column selection costs the
  number of marks. Listing the marks walks the axis once (the flag map holds a value per index), and
  `indexesWith()` keeps the list until the structure version changes (a flag set or taken off, an index
  inserted or removed, a foreign write), so a menu opened again, or asked again by `name()`, `hidden()` and
  `callback()`, costs only the marks. A hidden index is left out (`mapper.isHidden()`), so in `removed: 'hide'` the items never
  show, also for a selection around the hidden row: the API is the way there. The name is singular or plural
  by the number of marks in the selection. The item gets the plugin through a small `RestoreItemSource`
  closure (`#restoreItemSource`), not the plugin object.

### Revert a changed cell (`discardCells()`, the "Revert change" menu item)

- **Cells by physical row and column property**, `{ physicalRow, prop }`, the address `getChanges().cells` reports,
  so `discardCells(getChanges().cells)` reverts every changed cell and an entry of that list works as is. Not the
  visual `(row, column)` of `isCellChanged()` and `getCommittedDataAtCell()`: the plugin's mutators
  (`restoreRows()`, `restoreColumns()`) take what `getChanges()` reports, a physical key survives a sort, a filter
  and a row move, and a trimmed record can still be named. `true` when at least one cell was reverted.
- **Skipped:** an entry that is not a plain object or has no non-negative integer `physicalRow`, a cell the store
  does not hold, a cell of an inserted or marked row or column (`#isStructureCell()`: it is part of its row or
  column, which `discard()`, a removal or "Restore row" handles), and a duplicate. The whole call returns `false`
  while `hasPendingValidations()` is `true`, as `discard()` does: a value waiting for its validator would land
  after the revert and be pending again.
- **One operation** (`runOperation('discardCells', …)`), one undo step; the mechanics and why there is no write
  are in "The traps". It announces "1 change reverted" / "[count] changes reverted" politely (`ariaTags` only):
  the a11y skill's rule C12, a change without a focus move (the API from a toolbar button, or the cells of a range
  other than the one the focus returns to) is announced. Nothing is announced when nothing was reverted.
- **The menu item** (`contextMenuItem/revertItem.ts`, key `pending_changes_revert_cell`) is registered with the
  restore items, after them, in the context menu defaults only. It is `hidden()` unless the selection touches a
  changed cell the user can see (a hidden row or column is left out). `getSelectedPending()` walks the selection
  or the store, whichever is smaller (the selection's cell count is counted up to the store's size only), so a
  whole-column selection costs the number of stored cells and a one-cell selection one lookup. The plugin hands it
  a `RevertItemSource` closure (`#revertItemSource`), never itself. Name: singular or plural by the cells found.

### Commit, discard, disable

- **Commit order, inside the `commitChanges` operation:** plan the re-apply (before the removals: a column
  removal renumbers the props the plan reads), capture the selection, flush every stored cell that is not
  in a marked row or column, remove the marked rows then columns (one `alter()` call per axis with every
  visual run), `#closeSession(REMOVED)`, restore the selection after a removal, render, `afterChange`, then
  the re-apply with the selection captured and restored around it, render, `afterCommitChanges`.
- **`afterChange` and the selection are renumbered through `#structureRemovals`**, which the plugin's own
  `afterRemoveRow` / `afterRemoveCol` listener fills, because an application can veto a removal at commit.
  The tuples are built after the removals and before the re-apply.
- **A commit that inserts a row re-filters on any applied condition and re-sorts on any active sort**,
  whichever column was typed into: the row took its place by hand.
- **Carry-over is one mechanism with a flag.** A marked row a commit cannot remove (a filter or TrimRows
  trims it, so it has no visual index, or an application vetoed the removal) keeps `REMOVED`
  (`#closeSession(REMOVED)`); an inserted row a discard cannot remove keeps `INSERTED`
  (`#closeSession(INSERTED)`). The session stays open, also with `autoStart: false`, and one warning is
  logged per grid.
- **`commit()` returns `true` only when it changed the data.** With nothing it can carry out (only
  carried-over marks with no visual index) it returns `false` before `beforeCommitChanges` and fires no
  hook. When every removal is vetoed at commit and nothing else is pending it returns `false` and
  announces nothing, but `afterCommitChanges` still fires, because `beforeCommitChanges` did. "N changes
  saved" counts `cells`, the inserted rows and columns, and the removals that went ahead
  (`#committedRemovals`, counted in the plugin's `beforeRemoveRow` listener, after every veto).
- **`getChanges()` and the commit and discard hooks name every row and column by its physical index
  before the commit.** `afterCommitChanges` gets that same object, including rows whose removal was
  vetoed; `getChanges()` afterwards lists what is still marked.
- **After a commit or a discard with inserted or marked rows, do not call `#markCellsChanged(changeSet)`**:
  its indexes are stale. The reset of the flag maps updates the mapper caches, which marks every cell.
- **Discard** removes every `INSERTED` row and column with the source `'pendingChanges.discard'`. The work
  is one method, `#discardSession()`, which `discard()` runs under `operationScope.suppress()`: it records
  no step, and the session's steps are dropped (see "Undo and redo").
- **`disablePlugin()` does to the data what a discard does** (it removes the inserted rows and columns)
  and fires no discard hook. It stops observing the flag maps first: its mapper hooks are gone by then, so
  the removals would read as a restart of the mapper. `hot.destroy()` does not call `disablePlugin()`, so
  a destroyed grid leaves the inserted rows in the data array.
- **The session is tied to the data array** (`#sessionData`). `updateData()` or `updateSettings({ data })`
  with another array ends it silently with one warning, with no row removed: the flags and the store's
  keys would sit on other records. The same array sent again keeps it (a wrapper sends `data` on every
  render, and that array holds the session's inserted rows).
- **Hard conflict with `nestedRows`** (`registerConflict`). NestedRows fires the row hooks by hand, ignores
  a `beforeRemoveRow` veto when it detaches a child, and rewrites its tree without the mapper hooks, so a
  flag would sit on another record. `dataProvider` is a hard conflict too (see "Sorting, filters and
  summaries", Known limits).

### Drawing

- A cell is drawn as marked (`htPendingRemoved`, with an `aria-hidden` `span.htPendingStrike`), then as a
  new row, then as a new column (both `htPendingRow`), and never also as changed. The description phrase
  ("marked for removal", "new row", "new column") goes through `cellDescription` at rank
  `PENDING_CHANGE`; a marked cell reads "marked for removal, read only".
- **The markers are drawn in every mode.** They are the cue that is not a color (WCAG 1.4.1): the tint of a
  changed cell or an inserted row reaches 1.05:1 against a plain cell, and `showPrevious` is off by default. They
  were hidden outside forced colors for a while as visual noise; that failed 1.4.1 and was reverted in the
  review of #14619. They are borders, so forced colors keep them. `pending-changes-structure.spec.ts` asserts
  them on the header's edge.
- The marker of an inserted row is on its row header, of an inserted column on its column header
  (`htPendingMarkerColumn`), or on the first rendered cell when there is no header. A header keeps its own
  background. A column header that spans several columns is left plain.
- **Decorated headers are tracked by the `data-ht-pending` attribute**: the engine resets a header's
  classes between paints and keeps the rest, so the markers piled up when the classes were the test.
- **The stylesheet's three traps.** The removed color needs `!important`, because a marked cell is
  read-only and `.htDimmed` sets its color with `!important`. In a row with an exact height the text sits
  in the absolutely positioned `.htCellClip`, which a decoration set on the cell does not reach and which
  is inset by the cell padding, so the wrapper is struck itself and stretched to the cell's inline edges.
  The number of a header is drawn by an inline-block (`.rowHeader`, `.colHeader`), which needs the
  decoration too. The strike line sits on the middle of the first text line.
- An E2E test that overrides a theme token must write it on the element that carries the `ht-theme-*`
  class nearest to the cell: the theme declares the token there.

### Known limits

- The "Filter by value" list reads committed values, so the cells of a row inserted during a session show up as
  blank cells there ("(Blank cells)" appears on a column with no blank of its own). The row is kept in place
  (`rowsKeptInPlace()`), so unticking that entry hides nothing until the commit filters again. Leaving the kept
  rows out of the list builders would touch the Filters value list that develop rebuilt as plain DOM; not done.
- **Committing or discarding many scattered rows is slower than removing them without the plugin.** On
  100,000 rows, 1,000 scattered inserted rows discard in about 4.0 s and 1,000 scattered marks commit in
  about 3.9 s, where one `alter()` with the same 1,000 groups takes about 2.8 s with the plugin off
  (contiguous rows take milliseconds). The time is in core's by-record removal, which rebuilds the mapper
  caches once per run; the plugin's two maps per axis add about 1.2 ms per run. Three routes were
  rejected: `batchExecution()` around the call (core reads `toVisualRow()` between runs, from stale
  caches), widening one removal's physical list in `beforeRemoveRow` (`afterRemoveRow` listeners that
  shift by visual index and amount would be wrong for scattered rows), and regrouping the rows in the
  sequence first (the same). It needs a bulk removal in core.
- An insert costs about 1.5 ms more than without the plugin at 100,000 rows (the two extra maps per axis),
  and the value overlay turns off the bulk read paths the size samplers use.
- A sort with 1,000 inserted rows costs about 25 ms more than with none (one pass that puts them back).
- An application that builds a new data array on every render loses its pending changes on each render.
- `discard()` gives back the filler row a pending value made the grid append (`Core#_removeSurplusFillers()`,
  inside the discard's `suppress()`): the value filled a `minSpareRows` row, so core added another, and with the
  value gone that one is surplus. Left there, each such discard grew the data by one empty row and changed
  the row count UndoRedo compares after a discard. `discardCells()` does not: its revert is a recorded
  operation, and a filler it leaves is given back by the next discard or lowered option.
- A value typed into a `minSpareRows` / `minRows` filler row is reported in `cells` (old value `null`, `rowId`
  `null`), not in `insertedRows`: the filler is never flagged (see "Inserts"), and flagging it on the first
  held write would make a discard remove a row the option then adds back. The guide says how a server tells
  such an entry from an update.
- With `navigableHeaders`, a focused header of a marked or new row or column announces nothing.
- `RowSelection#removeSelectedRows()` returns `true` when the rows were only marked.
- `setCellMeta(…, 'readOnly', …)` on a cell while it is marked is overwritten when the mark goes.
- An inserted row that TrimRows trims when the plugin is disabled stays in the data.
- The carried-over warnings and the data-replaced warning are logged once per grid.
- Formulas: `setRemovedHfIndexes()` is left behind after a mark, and
  `#validateHeldWritesBeforeAlter` flushes for a removal that does not happen. Both are harmless.
- The three structure phrases and the three menu phrases in the 21 non-English language files are machine
  translations.
- `discardCells()` revalidates only a reverted cell with a visual row; a trimmed one keeps the `valid` of its
  pending value until it is validated again. The revalidation is not counted in `hasPendingValidations()`, as the
  discard's is not.

## Undo and redo

The plugin keeps undo and redo coherent with the pending layer through three mechanisms in shared code,
none of which names this plugin: the layer in the journal (`CellDelta#overlay`), change sources UndoRedo
never records, and step groups. Their rules are in `../undoRedo/AGENTS.md`; this section holds what the
plugin does with them.

### Inside a session

- **Every action is its own step.** An undo of a pending edit calls `restoreCell()`
  (`#onOverlayRestore()`): `held: false` takes the cell out of the store, so it shows what the data source
  holds NOW (after a bypass write, the server's value); `held: true` holds the value over the source's
  current one. The store entry is deleted first, so the read of the committed value reaches the source. No
  hook fires and `afterChange` does not fire, because nothing was committed. `afterUndo` / `afterRedo` do.
- **`#onOverlayRestore()` does nothing with no session open**: the layer the write was made in is gone. It
  calls `markCellChanged()` for `renderMode: 'onChange'`, and does not note the cell in
  `#unvalidatedWrites`: UndoRedo validates every visible cell a restore changed. A restored cell with no
  visual row keeps the `valid` of the value it held before.
- **`REPLAY_SOURCES` are declined in `#onOverlayWrite()` and rebase a held cell**, as the bypass source
  does. Undo is not blocked at the session boundary: a source write under a pending value no step records
  rebases it, and `afterChange` fires at once.
- **`'pendingChanges.bypass'` never records a step.** The source is added in `enablePlugin()` and removed in
  `#finishDisabling()`. UndoRedo judges it by the root source: a bypass write made inside another action
  belongs to that action's step. A bypass insert or removal of rows in the middle of the data drops the undo
  history, as any unrecorded structural change does.

### The step group

- **The group lives only while something is pending** (`#syncStepGroup()`, `#isSessionClean()`). It opens at
  the first pending value, inserted row or column, or mark. It closes, with its steps left on the stacks,
  when nothing is pending anymore: the last pending edit was undone, the committed value was typed back, a
  bypass write made the only pending value equal. Steps recorded after that (a sort, a resize, a comment)
  are ordinary steps. Left open, every later step of the grid's life was tagged, and the next discard
  removed them all from the undo stack.
- **A carried flag belongs to no group**, so a session that holds nothing but carried marks is clean
  (`CarriedFlags#covers()`).
- **The plugin keeps no flag of its own for the group.** UndoRedo ignores `_beginStepGroup()` while a group
  is open and forgets the group when undo is turned off. A flag here went stale then.
- **A restore reopens the group its step was recorded in** (`_beginStepGroup(step)`, from
  `#onAfterStepRestore()`). Edit, undo, redo, commit is one commit step that goes back to before the
  session. The bookkeeping runs once per restore, not per restored cell: the snapshot can also bring an
  inserted row or a mark back with no code of the plugin running, and the step is known there. The first
  pending change a restore makes in a session fires `afterStartChanges` (`#followRestoredSession()`).
- **Typing the committed value back leaves two edit steps in a closed group.** They stay on the stack.
  Undoing the second makes the first value pending again and reopens their group; undoing both leaves
  nothing pending.
- **Every way a session ends must end the group**: `_mergeStepGroup()` in a commit, `#dropStepGroup()` in
  `discard()`, in `#endSessionSilently()` (a load, other data, a layout change) and in `#finishDisabling()`.
  A group left open tags the steps of the next session's lead-in.

### Commit

- **`commit()` leaves one step.** `#commitStoredChanges()` runs the flush, the removals, the re-apply AND
  the events in one `commitChanges` operation and calls `_mergeStepGroup()` first thing inside it. When the
  operation's step is recorded it replaces the group's steps. The step carries the committed set as
  `changeSet` (`OperationScope#describe()`), unless the commit ran inside another operation.
- **Undoing a commit un-commits**: the data source goes back to before the session's first pending change
  and NOTHING is pending. Redo commits again. The alternative (undo brings the pending set back) needs the
  per-edit steps back on the stack, so nested steps in UndoRedo. Do not put the store into `captureState()`:
  a capture must not walk anything that grows.
- **The events fire inside the operation, after the render**, so a write a listener makes in reply (the
  ColumnSummary refresh) joins the commit's step. A `numeric` total waits for its validator past the return
  of `commit()`; the merge is made when the step is recorded, and undo is unavailable until then. The
  session closes before the events, so a listener's pending write is in the next session and still in the
  commit's step.
- **Hooks on undo and redo of a commit**: `beforeUndo` / `afterUndo`, the row and column hooks of the
  replay, and one `afterChange`, all with `UndoRedo.undo` / `UndoRedo.redo`, at once. Never
  `beforeCommitChanges` or `afterCommitChanges`. An application that saves in `afterCommitChanges` must also
  save in `afterUndo` / `afterRedo` for a step with a `changeSet`.
- **A commit inside `batch()` is part of the `batch` step**, which has no `changeSet`. A pending edit made
  earlier in the same batch belongs to the session the commit ends, so UndoRedo leaves it out of the step;
  one made after the commit is kept.
- **A commit that changed nothing leaves no step.** When every removal is vetoed and nothing else is
  pending, the operation records no step and the group's steps are dropped: the marks are carried now.

### Discard

- **`discard()` records nothing and removes the group's steps from both stacks**, so it cannot be undone.
  UndoRedo then compares the grid with the state before the group's first step: another row or column
  count (an inserted row the discard could not remove) drops the whole history. So does a group step left
  under a legacy `done()` action.
- **`discard()` refuses inside an operation or a suppressed scope**: `batch()`, a listener of another
  action, an undo or a redo and its listeners, a settings update. It warns and returns `false`. Inside an
  operation, that operation's step would hold snapshots with the inserted rows and a journal without their
  removal. With nothing pending it returns `false` without a warning. `disablePlugin()` does not go through
  `discard()`, so it still removes the inserted rows inside a settings update.

### Rows and columns

- **The merged step starts before the session's first pending change, so the flag maps it puts back are
  clear.** The restore is adopted through the `beforeUndo` / `afterUndo` flags (`#isRestoringStep`).
- **A carried flag is in no step** (`carriedFlags.ts`). The carried rows and columns are followed by
  physical index with core's `createRecordTracker()` on the mapper hooks, which fire for a replay too. After
  every restore the plugin puts their flags back (`#reapplyCarriedFlags()`). After a restore of a commit
  step, in either direction, the flags are set to exactly the carried set as it is now: a redo of a commit
  would otherwise bring back the marks it carried over then, also the ones a discard took off since.
  `isCommitStep()` reads `step.sources`, so a commit inside a `batch()` counts.
- **A carried row the next commit removes comes back unmarked** when that commit is undone.
- **A shift is trusted unless a restore or a load is running** (`#noteShift()` passes `isPlainShift`). The
  test is the `beforeUndo` / `beforeLoadData` flags, never `operationScope.isSuppressed()`: a settings
  update that gives `minSpareRows` rows back, an `updateData()` with the same array made shorter and the
  plugin's own discard all shift with recording suppressed, and taken for a restore they ended the session.
- **The step of a mark or an insert carries `pending: true`**, and a mark also `markedIndexes` (physical).
  The step of a mark has an empty journal, so its `amount` is `0`. Only the outermost operation describes
  its step.

### Known limits

- Every action made while something is pending is in the group: a sort or a resize made then is undone with
  the commit, and loses its step on discard (its effect stays).
- A legacy `done()` action ends the group's run. On commit the steps under it are not merged (the commit's
  own flush still puts every cell back). On discard the history is dropped.
- A group cut by `maxHistory` merges what is left. Every cell goes back; a row inserted by a cut step stays.
- An undone pending edit stays on the redo stack when its session is closed with nothing pending
  (`autoStart` turned off). Redoing it then changes nothing.
- After a redo of a commit, a mark a commit listener made during the original commit is not restored, while
  a pending value it wrote is.
- `afterChange` listeners of a restore run before the carried flags are back.
- While something is carried, each undo and redo ends with one more render.
- A replay a `beforeRemoveRow` or `beforeCreateRow` listener vetoes is reverted in the data source; the
  cells it had already restored in the session are not.

## The plugins that follow `afterChange`: the held changes

The session holds `afterChange` back until the commit (`CellValueOverlay#holdChanges()`). Several plugins use
that hook as their own bookkeeping signal, and went silent during a session: AsyncValues never saw its value
land or the user's edit (a late answer overwrote the edit, `meta` was not applied, an `undo: 'record'` call
recorded nothing), MergeCells kept the merge a paste overwrote, CopyPaste did not correct the selection of a
validated paste, CheckboxHeader kept a stale header state, the formula bar kept stale text, and core lost a
validator's correction written before the validator answered.

- **Core tells them instead.** `runAfterChangeUnlessHeld()` calls the functions
  `Core#_addHeldChangesListener(listener, orderIndex)` added when the overlay holds the call. A plugin joins
  through `BasePlugin#addHeldChangesListener()`, which removes the function with the plugin's hooks, and passes
  the same function and order index as its `afterChange` listener. Core's own validator-correction fold joins
  the list for the time of a validation.
- **The plugin reports what no write reports.** A discard, `discardCells()` and the undo or redo of a pending
  edit change what a cell shows with no hook. The plugin calls `Core#_notifyHeldChanges()` with tuples from
  the value shown before to the value shown after: source `'pendingChanges.discard'` for a discard and a
  revert, `'pendingChanges.restore'` for an undo or a redo (collected in `#restoredChanges`, sent once per
  restore from `#onAfterStepRestoreEngine`). The restored cells are kept by PHYSICAL row and moved with the
  row index hooks (`#remapRestoredChanges()`): the same restore can go on to insert or remove rows, and a
  visual row read during it named another record once it was through. A discard with inserted or marked rows or columns sends nothing:
  the index maps change, and the listeners hear that.
- **The commit reports the changes a second time**, as `afterChange` with `'pendingChanges.commit'`. It goes
  through `Core#_reportHeldChanges()`, and a listener that must not hear a change twice asks
  `Core#_isReportingHeldChanges()`. The answer is `false` again for a change set applied inside that call (a
  listener of the commit's `afterChange` that writes a cell): `runAfterChangeUnlessHeld()` clears the flag
  for its own run. AsyncValues does, or the commit canceled a request started after its
  cell's pending value landed, as if the cell was edited again.
- **A new internal `afterChange` listener is the trap.** A plugin that keeps state in step with the shown
  values and listens to `afterChange` only is silent during a session. Filters, ColumnSummary and UndoRedo
  stay on `afterChange` on purpose: they follow the committed values. RowSelection's bound column still
  reports `afterRowSelectionChange` on the commit.
- **A cell of a `{ data: null }` column** has no property and never reaches the overlay, so its write is in the
  data source. `#onOverlayHoldChanges` fires `afterChange` for those tuples at once (`hasNoProp()`), and holds
  the rest of the set; core leaves the same tuples out of what it tells the listeners of the held changes,
  so nobody hears them twice.
- **AsyncValues.** A resolved value is a pending change. Its undo step (`undo: 'record'`) is recorded with
  `CellDelta#overlay` when the layer took the write (`PendingWrite#heldBefore`, read again on finalize), or the
  undo replayed a source write the session declines. `commit()`, `commitAsync()` and `discard()` neither wait
  for a request nor cancel it: a late value joins the next session, or with `autoStart: false` and no session
  goes to the data source. A discard and `discardCells()` tell the held changes listeners with
  `_notifyHeldChanges(…, true)`, and AsyncValues skips that call (`_isNotifyingDiscardedChanges()`); an undo
  restore passes no flag, so it cancels as the source write it stands for would. A request writes into a row marked for removal too. All of it is in the guide.
- **A sheet rename.** The sheets bar writes the renamed committed formula text through `setDataAtCell()`
  under `'SheetsBar.api.rename'` / `'SheetsBar.ui.rename'`. Taken as pending, every formula that named the
  sheet became a changed cell, and a discard put the old name back as `#REF!`. `isSheetRenameSource()` lets
  those two sources through, by name (a held cell is rebased) and lets their `afterChange` fire. The write
  puts the committed text into the engine under a held cell, so `#onAfterSheetTabRename` ends with
  `#syncFormulaEngine()`: without it the grid showed the saved value while the store still held the pending
  one. Also,
  `#onAfterSheetTabRename` renames the sheet in the pending formula text: the shown store, and the `entries`
  and `committedEngineCells` of every kept session.
- Pinned by `heldChanges`, `asyncValues`, `rowIds` and the rename cases of `sheetSessions`.

## The change set and row ids

With the `rowId` option, `getChanges()` adds `rowId` to every entry of `cells` and `insertedCells`, and
`insertedRowIds` and `removedRowIds`. Without it none of the keys exist, so the shape existing listeners
compare stays as it was. The id is read from the data source (`getRowIdAtPhysicalRow()`), not through the
pending layer: an inserted row whose key the user typed has `null` until the commit. Row ids do not keep a
session alive across another data array: the store is keyed by physical row.

## The change hook: `afterUpdateChanges`

`afterUpdateChanges(summary)` fires once per outermost operation in which what is pending changed, so an app
can keep a Save button and an "N unsaved changes" count in step without polling in `afterRender` (a
product decision). Name: verb + `Changes`, like `afterStartChanges`, `afterCommitChanges`, `afterDiscardChanges`.

- **It carries counts, not the change set** (`PendingChangesSummary`: `hasChanges`, `total`, and the length of
  each list of `getChanges()`). Measured on 10,000 pending cells in jsdom: `getChanges()` about 7.7 ms (10.4 ms
  with a mark), one `setDataAtCell()` about 12 ms. Building the set on every edit would have cost about two
  thirds of an edit. The counts cost nothing with no inserted or marked row or column (`cells` is the store's
  size) and one pass over the stored addresses otherwise (about 0.9 ms at 10,000 cells). Nothing is built with
  no listener (`hot.hasHook()`). `total` counts what a commit's "N changes saved" counts: `cells` plus the
  inserted and removed rows and columns, not `insertedCells`.
- **What "changed" means.** `PendingStore` notes what each cell held before its first write since the last
  check (`#note()`, called by `set()`, `rebase()`, `delete()`), and `takeChanged()` compares only
  those cells, so a value written and written back inside one operation reports nothing, and the check costs
  the number of writes. A remap that moves a cell to another physical index (a bypass insert above it) counts
  as a change (`#moved`), and so does a `clear()` of a store that held anything (O(1), no note per cell). With
  no `afterUpdateChanges` listener (`setTracking()`, asked through `hot.hasHook()` on each write) a write notes
  nothing and the round reads as changed (`#untracked`); nobody reads it then. A listener added between two
  operations gets an exact first report (the next operation's writes are noted); one added inside an operation
  gets a report for that operation even when it wrote everything back. The structure counts when its four lists or its flagged count
  (`StructureState#flaggedCount`) differ from what was last reported; the count catches a row or column
  inserted and then marked, which no list names. The snapshot `read()` returns is cached per version, so an
  unchanged structure is told by identity. Validity is not compared: a value whose validator answer changes
  alone does not fire it (documented in the hook's JSDoc).
- **When it is checked** (`#reportChanges()`). On every settle of an operation of the grid, in the AFTER-settle
  phase (`OperationScope#addAfterSettleListener()`, `src/core/operationScope.ts`): after every settle listener,
  UndoRedo's recording of the step included, so a listener that edits or commits records its own step after
  the operation's, whichever plugin was enabled first. An after-settle listener runs with the transaction
  already off the stack (a write opens a new transaction), synchronously, and one that throws does not skip the
  others (the first error is thrown after all ran; the step stays recorded). The edit, a paste, a `batch()`, a
  commit and an edit that waits for its validator (the hold keeps the transaction open until the value lands,
  so a 500-cell paste reports once).
  It returns while `OperationScope#isOpen()` answers `true`, which also covers a suppressed pass (a load, a
  settings update) that runs inside an open operation: its settle reports. `isOpen()` was added for this;
  `isActive()` answers `false` while suppressed, and the report then fired in the middle of a `batch()`.
  Explicit checks where no operation settles: the end of `discard()` (suppressed), the end of
  `disablePlugin()`, `#onAfterStepRestoreEngine` (last on `afterUndo` / `afterRedo`), `#onAfterLoadData` (not
  for a sheet switch), `#onAfterUpdateData`, and `#onAfterSheetTabChange` (once per switch, with the arriving
  session in place). A safety net covers the rest: the store's first change outside any open operation
  (`#onFirstStoreChange`), and a layout change that ends the session (`#onStructureMapChange`), queue one check
  at the end of the task (`#queueChangeCheck()`). That is how another grid's change that rewrites the
  committed formula text of a held cell (`rewrite()` of the held-text holder, inside this grid's
  `suppress()`) reports. An explicit check that runs first leaves the queued one nothing to report.
- **Order on commit**: `afterChange`, `afterCommitChanges`, then `afterUpdateChanges` (the commit's
  operation settles after its events).
- **Disabled inside an operation** (`batch()`): the plugin's own after-settle listener is removed with it, so
  `#reportWhenSettled()` registers a one-shot after-settle listener that reports the dropped changes when the
  operation settles (`changesUpdateTiming.unit.js`).
- **Known limits.** A removed sheet that held pending changes, or `hasChangesOnAnySheet()` changing for a
  sheet that is not shown, does not fire it: it reports the sheet shown. The `hasHook()` skip is a performance
  guard no test observes.

## Drawing a pending cell (`decoration.ts`)

- **The decoration runs last: `afterRenderer` at orderIndex 3**, after AutoLink (default order 0) and the
  Formulas listeners (the show-formulas paint at 1, its description at 2). Run earlier, AutoLink linked the
  old value and the hidden message, and the formula paint emptied the decoration. The description part
  still lands, because `cellPainter` composes the description after the last listener. A new listener that
  rewrites a cell's content needs an order below 3.
- **`renderMode: 'onChange'` cannot see plugin state.** `commit()` leaves every value on screen as it was,
  so it must mark the cells of the change set (`#markCellsChanged()`), or the decoration stays on cells
  that are no longer pending; a mutation test pins it (`tests/e2e/pending-changes-decoration.spec.ts`,
  the commit test, and the unit `rendering` suite). Discard, an edit and a revert change the value and
  repaint the cell on their own (`discard()` marks its cells anyway). Enabling the plugin, a `showPrevious`
  toggle, a load and disabling mark every cell (`markAllCellsChanged()`).
- **`disablePlugin()` sweeps `td[data-ht-pending]`.** With the `afterRenderer` listener gone, the next
  paint takes off the class and the description only, and a renderer that keeps its DOM (one that does not
  empty the cell) would keep the marker. `DECORATED_CELL_SELECTOR` finds every decorated cell and
  `undecoratePendingCell()` takes the elements off before every cell is marked for a repaint.
- **Find the value host before appending the marker.** `findValueHost()` reads the cell's content root,
  and the `.htCellClip` wrapper of an exact-height row counts as the root only while it is the cell's one
  child; the marker appended first made the cell itself the host. `undecoratePendingCell()` searches
  descendants, not children, for the same reason: an exact row moves the cell's nodes into `.htCellClip`
  after the paint.
- **The `.htPendingValue` / `.htPendingNew` box.** With `showPrevious` the old and new values sit in one
  flex box (`span.htPendingValue > span.htPendingNew > <the renderer's nodes> + del.htPendingPrevious`).
  The new value is first in the DOM, the order a screen reader meets; the stylesheet's `order: -1` puts the
  `<del>` before it in a cell aligned to its end (`htRight` in LTR, `htLeft` in RTL), so the new value keeps the
  cell's alignment edge.
  It exists because, laid out inline, `wordWrap` (`pre-wrap`) broke the line between the old and the new
  value, and an exact-height row then clipped the new value on its second line. The `<del>` is the one
  item that shrinks (ellipsis, at most half the cell); the new value keeps its width. The box is
  `width: 100%`, so its items are placed by the cell's `htLeft` / `htCenter` / `htRight` class only; a
  custom class that sets `text-align` does not move them.
- **The old value only in `TEXT_LIKE_RENDERER_TYPES`** (`text`, `numeric`, `date`, `time`, `intl-date`,
  `intl-time`, `intl-datetime`): these write one text node that their next paint replaces. Checkbox,
  dropdown arrow, chips, `html`, `handsontable` and custom renderers build their own DOM, so they get the
  background, the marker and the description only. **Never `password`**: its old value must not show.
- **An old value that formats the same as the new one is not shown** (`formatDistinctPrevious()`): `1.001` and
  `1.004` under a `0.00` format read "1.00 ~~1.00~~" and "1.00 changed from 1.00". The cell keeps its highlight and
  "unsaved change". The impact path keeps its own rule on purpose: a difference the format rounds to zero shows the
  old value crossed out, as the guide says (`impactDecoration.unit.js`).
- **The old value is on the name channel, not the description.** The description holds the constant
  "unsaved change" (rank `PENDING_CHANGE`). "changed from <old>" differs per cell, and the description
  channel keeps one element per distinct text for the grid's life, so it is visually hidden text in the
  cell (`span.htPendingPreviousMessage`, starting with a space, `white-space: pre`), and the `<del>` is
  `aria-hidden`. The accessible name reads "<new> changed from <old>".
- **Performance.** With nothing pending a painted cell costs one `hasAttribute` (in
  `undecoratePendingCell()`) and one `size` check (`#store.size === 0`) before the listener returns.
  Keep that path free of DOM reads and phrase lookups.
- **Announcements.** `commit()` ("1 change saved" / "[count] changes saved") and `discard()` ("Changes
  discarded") announce politely, before `afterChange` / `afterDiscardChanges`, only with `ariaTags` on and
  only when the call returns `true`. A commit the validation gate refuses announces "Changes not saved:
  [count] cells are invalid" the same way (see "Validation, validations in flight and the bypass source"). A later polite announcement within 100 ms replaces it (an app's toast
  in `afterChange` wins, which is why the plugin goes first). One and many are two phrases: the phrase
  formatters cannot pluralize and substitute in one call. Cell phrases are lowercase, announcements
  sentence case.
- **Known limits.**
  - AutoColumnSize measures through the ghost table, which runs no `afterRenderer`, so it does not count
    the `<del>`: a column is not widened for the old value.
  - A merged block that crosses a freeze line puts the `<del>` on its own line.
  - With formulas shown, the `<del>` holds the formatted old value, not the old formula.
  - In RTL the ellipsis of a Latin old value shows the end of the value, not its start.
  - `justify-content: left` / `right` (the `htLeft` / `htRight` placement) has been verified in Chromium
    only.

## Impact on dependent cells: `showImpact`, `dependsOn`, `affected` 

With `showImpact: true` a cell whose value follows from a pending change shows what the change does to it, and
`getChanges().affected` lists it. Two kinds of dependent, with their committed value from two places:

- **A formula cell** that depends, directly or not, on a pending cell. Its committed result is CAPTURED
  (`ImpactBaselines`), because the engine holds the pending values (see "Formulas") and cannot answer later. The capture
  runs in a `beforeChange` listener (every edit, paste and autofill passes it before anything is written), in
  `#onOverlayWrite()` (the net for `setSourceDataAtCell()`, which runs no `beforeChange`) and in
  `#onOverlayRestore()` (a redo brings a pending value back with no hook). All three run before the Formulas
  plugin writes the engine from its own `afterSetDataAtCell` / `afterSetSourceDataAtCell` listeners
  (`impactFormulas.unit.js`, the first case, pins the order). A pass-through source captures nothing.
- **A cell of a `dependsOn` column**, in a row with a pending cell in a column it follows. Its committed value is
  READ ON DEMAND (`getCommittedDataAtCell()`, the overlay suspended, so the `valueGetter` runs on committed
  values), never captured: the committed layer does not move during a session except through a bypass write,
  and after one the server's value IS the committed value. A product decision.

The rules:

- **`Formulas#_getDependentCells(cells, limit, isKnown)` is the only thing this plugin asks the engine about
  dependents.** Do not call `getCellDependents()` from here: it speaks HF indexes. Formulas walks its graph
  (`#walkDependents()`, which `#collectDependentKeys()` now wraps), translates a cell of the grid's sheet to its
  physical row and column and the value the grid shows (`#toGridValue()`, the tail of `modifyData`: an error as
  its text, a date cell's date), and hands a cell of another sheet back by engine address with the engine's raw
  value. `_toEngineAddresses()` and `_fromEngineCells()` move kept values between the two forms on a sheet switch.
  A trimmed dependent (a filter) reads its meta by physical indexes without stamping a visual index on it.
- **The walk comes before the read** (M4). `getCellDependents()` answers while a `batchEvaluation` hold
  suspends the engine; `getCellValue()` does not. So `_getDependentCells()` walks first, leaves out what
  `isKnown` names (a value kept already, a cell the store holds), and flushes the hold only when something is
  left to read. A change whose dependents are all kept (a `SUM` over the edited column) keeps the hold. A new
  dependent still needs its value before the pending write reaches the engine, and a held engine has none to
  give, so each such change flushes the writes held so far: `batch()` of 1,000 edits that each reach a new
  formula costs what it costs without `batchEvaluation` (jsdom, 1,000 rows: 39 ms off, 147 ms on; a shared
  dependent only: 134 ms before, 33 ms after; no dependent: 35 / 33 ms). Reading the engine's stale values
  while suspended would need HyperFormula internals (`dependencyGraph`), which nothing here uses.
- **A source is walked once per session** (`WalkedSources`, by physical row and prop). A dependent a source
  gains later can only come through a formula edited later, and that edit is a source of its own, walked then.
  A remap, a sheet switch and a session end forget the walked set: a source walked twice costs one walk, a
  source kept on a wrong row would skip one.
- **The first value wins** (`capture()`): a later walk reads values the pending changes already moved.
- **A formula cell that holds a pending value is not captured** (its engine value is the user's): once the user
  types the original formula back, it is not affected, because its committed result is unknown. The derived
  check also skips any cell the store holds, so a cell is changed or affected, never both, and a cell of an
  inserted or marked row or column is never affected.
- **Kept values end with what they measured** (H2). Once nothing is pending (`#syncStepGroup()` closes the
  step group: an undo, or the committed value typed back), every kept value and walked source goes
  (`#dropSessionImpact()`): kept on, it would turn a later server write into an impact no commit or discard
  takes off. A bypass write to a cell (or a replay) drops the kept values of its formula dependents on every
  sheet (`#dropDependentBaselines()`, a walk that reads no value); they are not captured again in the session,
  because the engine holds the pending values.
- **The affected set is derived, never stored.** A painted cell (`#decorateImpact()`) and `#collectAffected()`
  compare the value now with the committed one (`isSameImpactValue()`: two finite numbers through
  `toImpactDelta()`, so float noise is no change; anything else `Object.is`). A pending cell typed back drops
  out of the store and its dependents read their baseline again with no code. Do not add a cache keyed by
  anything the engine changes.
- **Kept by physical row and column, owned by a sheet.** `#remapImpact()` follows the four mapper listeners (a
  column insert or removal moves the physical columns whether or not the store's props move). Each kept value
  records the sheets bar id of the session that reached it first (`-1` without the bar): a commit or a discard
  drops that owner's values on every sheet (`#dropSessionImpact()`), a load drops the shown sheet's whole set,
  disabling or turning `showImpact` off drops everything, a removed sheet drops its owner's values, and the
  values kept for an engine sheet the engine no longer has (`#dropRemovedEngineSheets()`, after
  `afterSheetTabRemove`; the engine gives the freed id to the next sheet added). The engine is remembered from
  the capture (`#hiddenBaselinesEngine`), for a removal made while the shown sheet has no Formulas plugin.
- **Per sheet (the formula stash of a sheet switch).** The departing sheet's values go by engine address
  (`#exportShownImpact()`, read in `#onAfterSheetTabStateCapture` while Formulas is still bound) into
  `#hiddenBaselines` (by engine sheet id); a dependent another sheet's change reaches is kept there too, `raw`.
  The arriving sheet's are taken over lazily on the first read (`#getShownBaselines()`, `#isImpactArriving`),
  once the load and Formulas' own `afterLoadData` ran, and a raw value is turned into the grid's value then. So a
  formula on another sheet shows the impact when its sheet is shown, also while that sheet holds nothing pending
  (`#holdsImpact()` keeps the paint path going then).
- **The limit is one budget for all sheets** (`IMPACT_DEPENDENTS_LIMIT`, 50,000 kept values,
  `ImpactBudget`). Past it the walk stops and one `warnOnce` says so (`pendingChanges.impactLimit`).
- **`dependsOn`** is a column option (`columns[n].dependsOn`, `@configScope columns`), read from the physical
  column's meta and only with `showImpact` on. `DependsOnIndex.build()` resolves each entry as a column
  property, a string or a number, as AsyncValues' `dependsOn` does: `columns: [{ data: 2 }]` is named by `2`,
  and with array rows and no `columns` a property is the physical index, so a number names that column there.
  It closes the set transitively (a cycle ends the walk) and reports what it ignores through `warnOnce`, keyed
  by the column's property and the entry, so a wrapper that re-sends the settings on every render warns once.
  The index is dropped on `afterUpdateSettings` with `columns`, `data` or `dataSchema`, a load, a sheet switch
  and a column insert or removal (`#onColumnIndexesInserted`, `#onColumnIndexesRemoved`), and rebuilt only when the layout really changed
  (`isSameDependsOnLayout()`: the same props in order and the same entries). Set at the grid level it cascades
  to every column, as any column option does. Same row only; a formula is the way to reach another row.
- **`renderMode: 'onChange'`.** A declared dependent's value changes with no write of its own:
  `#markDeclaredDependents()` marks it from `#onOverlayWrite()`, `#rebaseCell()`, `#onOverlayRestore()` and
  `#markCellsChanged()` (commit, discard). A formula dependent is repainted by Formulas, which marks every cell
  of a `valuesUpdated` batch; the capture marks the cells it walked, and the session end marks every kept cell
  (`#markBaselineCellsChanged()`) before it drops them. The `afterFormulasValuesUpdate` fallback of the plan was
  not needed (`impactDecoration.unit.js`, the `onChange` formula case with a second edit of a walked source).
- **`afterUpdateChanges` does not count `affected`, and an impact change alone does not fire it.** Counting it
  would read every kept value and every declared dependent on each operation (about 70 ms for 50,000), and an
  impact changes only as a consequence of a pending change, which fires the hook already. A listener calls
  `getChanges()` for `affected` (example 5 of the guide does).
- **`affected` order**: by physical row, then by visual column (`#collectAffected()`), whatever order the
  values were kept in.
- **Drawing** (`decorateImpactCell()`): `htPendingImpact`, the marker with `htPendingMarkerImpact` (a dotted
  border), no background. A text-like renderer gets the difference on the value's
  inner side (`span.htPendingImpactDelta`, after the value in the DOM, so a reader meets the value first; the
  stylesheet's `order: -1` draws it before the value in a cell aligned to its end, so the value keeps the cell's
  alignment edge and lines up with the unchanged cells of its column (a product decision);
  `htPendingImpactUp` / `htPendingImpactDown`, `aria-hidden`, formatted by the
  cell's own formatter through `formatCellValue()`) or, for anything that is not two finite numbers, the
  committed value crossed out (the `showPrevious` box), which a difference that the cell's format rounds to
  zero ("↑ $0.00") falls back to as well. The per-cell text is on the name channel
  (`span.htPendingImpactMessage`: "increased by", "decreased by", "changed from"); the description is the fixed
  "affected by unsaved changes" at rank `PENDING_CHANGE` (a cell is changed or affected, never both). The
  difference gives way before the value, as the old value of a changed cell does. One color for a rise and a fall
  (`pendingImpactForegroundColor`, an alias of `accentColor`, in code only like the other pending tokens).
- **Views.** A sort, a filter or a row move never moves an impact (physical keys). A ColumnSummary cell shows
  none (its result is calculated from committed values; a live total is a `=SUM()` formula). A commit does not
  re-sort or re-filter for a dependent. `impactViews.unit.js` pins all three.
- **Performance** (Chromium, the built `handsontable.js`, median of three; `pendingChanges` with and without
  `showImpact`):
  - one edit of a cell 50,000 formulas read (`=A{r}*$D$1`): 298 ms off, 348 ms on (the walk and the capture of
    50,000 values), and `getChanges()` 0 ms off, 72 ms on (50,000 `affected`). Under the 250 ms the plan allows
    over the edit, so the limit stays at 50,000;
  - 10,000 pending cells, each read by a formula, plus a `SUM` of them: the paste 330 / 346 ms, `getChanges()`
    3 / 16 ms, a later edit 24 / 23 ms, `discard()` 782 / 789 ms.
  - With `showImpact` off the per-cell cost is one `null` check in the paint path, the `beforeChange` listener
    returns at its first check, and nothing is allocated. With only rows or columns pending, the paint path asks
    no `isCellChanged()` (`structureDecoration.unit.js`).
- **Known limits.**
  - Formula impact is tracked from the first change after `showImpact` is on.
  - A bypass write to a precedent of a tracked formula cell drops its kept value, and the session does not
    capture it again (the engine holds the pending values), so that cell shows no impact until the session
    ends. A `dependsOn` dependent is read on demand and keeps showing it.
  - A dependent with no visual row is not painted and not in `affected` (it is captured, by physical index).
  - Two sheets' sessions that reach one formula: the first owner's commit or discard drops the value, so the
    other's impact on that cell is no longer shown.
  - A duplicated sheet shows no impact for the session it copied. A formula of another grid on a shared engine
    is captured by engine address and never shown.
  - A row marked for removal changes no value until the commit, so it shows no impact.
  - A renderer that computes its own text gets the class, the bar and the description; `affected` may list the
    same value twice for it. AutoColumnSize does not count the difference.
  - `dependsOn` is column-level and same-row only.
  - Colors are provisional; the difference joins the open contrast table below.

## Before release

- **Figma.** The five tokens (`pendingCellBackgroundColor`, `pendingCellForegroundColor`,
  `pendingCellMarkerColor`, `pendingRemovedForegroundColor`, `pendingImpactForegroundColor`) were added in code only (a product decision). There is no `tokens.json` in the repo: the generated files came from a script that reuses
  the generator's own write functions. Before release, add `component/pending-changes/*` to the
  Handsontable Design System in Figma (file `LGHQ25fTQMJouoO4qSdZJV`, `themes` collection), export a real
  `tokens.json` and run `npm run generate:themes`: the run must leave `src/themes/static` unchanged. The
  background is the design system's `cell-warning-background` (#FBE952 at 20%, 30% in horizon, the same
  in light and dark); alias it to `cellWarningBackgroundColor` once that token reaches code. The text
  aliases `foreground-color`, the bar `accent-color`, and the removed text `foreground-secondary-color`.
- **Contrast, awaiting the designer.** WCAG ratios against the pending background. The bar needs 3:1, the
  old value (`foregroundSecondaryColor`) 4.5:1; the failing ones are in bold. Do not change the colors
  and do not assert a contrast in a test until the designer decides.

  | Theme | Bar (`accentColor`) | Old value (`foregroundSecondaryColor`) |
  |---|---|---|
  | main light | 6.70 | 5.23 |
  | main dark | **2.82** | 5.09 |
  | horizon light | **2.28** | **4.48** |
  | horizon dark | 5.02 | **4.04** |
  | classic light | **2.94** | **4.27** |
  | classic dark | 5.02 | **4.00** |

  The difference of an affected cell (`pendingImpactForegroundColor`, `accentColor`) on the plain cell background
  (no pending tint), needs 4.5:1: main light 7.03, main dark **4.47**, horizon light **2.45**, horizon dark
  11.33, classic light **3.08**, classic dark 8.44 (computed from the token values).

- **The axe page**: done. `pending-changes` in `tests/a11y/pages.mjs` (state `pending-changes` in
  `tests/a11y/harness.ts`: a changed cell, an inserted row and a marked row), `pages: ['pending-changes']` in
  `tests/a11y/coverage.mjs`; its only finding on the three themes is the grid-wide `aria-required-children` on the treegrid root, which
  every page carries in `tests/a11y/axe-baseline.json` (`grid-roles`). axe marks `color-contrast` incomplete on
  the pending cells (it cannot resolve the tint), so the scan says nothing about their text contrast, and it does not measure the bar's 3:1 (WCAG
  1.4.11), so the open contrast table above still stands. The screen reader map has the page and the plugin
  as `gap` (`SR_GAP_LIMIT` 5) until a scenario is recorded.
- **The visual test**: done. Route `/pending-changes-demo`
  (`examples/next/visual-tests/js/demo/src/demos/pendingChanges/`), spec
  `visual-tests/tests/js-only/pending-changes/pending-changes-show-previous.spec.ts`, on every js variant.
  A second spec, `pending-changes-structure.spec.ts`, photographs an inserted row and column and a marked
  row (`?structure=1`). The goldens come from the develop seed after the merge, and the pull request
  raises `visual-tests/visual-budget.json`, so its description needs
  `[visual budget: 264 – pending rows and columns, and the impact of pending changes]`.
  The colors it photographs are the provisional ones above: a color decision updates the goldens.
- **The new value has priority and never breaks inside a word or a number** (a product decision). The old
  value gives way first: the `<del>` shrinks down to its ellipsis and disappears when there is no room
  (`min-width: 0`, nothing reserved for it). `.htPendingNew` does not shrink (`flex: 0 0 auto`), takes at
  most the cell's width (`max-width: 100%`) and has no `overflow-wrap: anywhere`: with `wordWrap` it wraps
  at the usual break points only (between words), without it it is cut with an ellipsis like a plain cell,
  and on an exact-height row a short value is always whole. Why: an earlier rule kept `3em` back for the
  old value and allowed breaks anywhere, and the visual test caught it breaking numbers when the content
  box was not much wider than 3em (`horizon`, wider padding: `15` as `1` over `5` in an 80px column,
  `$99.00` as `$99.0` over `0` at 110px, `$260.00` clipped to `$260.` on an exact-height row; `main-dark`
  the same). Before that, a shrinking new value next to a `<del>` held at its `max-width` broke `$165.00`
  after `$165.0`: the flex algorithm freezes an item clamped by `max-width` and shrinks the others. Pinned by
  the 80px cases of `tests/e2e/pending-changes-decoration.spec.ts` on every theme leg. When the new value
  fills the cell, the old value's margin can push it into the cell's padding by that margin (still
  visible). The `<del>`'s margin is at least `0.35em`: `classic`'s 2px gap made a struck `4` before `5`
  read as `45`.
- **Translations.** The revert added three phrases, `PENDING_CHANGES_CONTEXTMENU_REVERT_CELL`
  (`['Revert change', 'Revert changes']`, as many forms as each pack's `CONTEXTMENU_ITEMS_SHOW_ROW`),
  `PENDING_CHANGES_ANNOUNCE_REVERTED_ONE` ("1 change reverted") and `_MANY` ("[count] changes reverted"),
  machine-translated in the 21 non-English packs: they need a native review too. The impact adds three cell phrases, `PENDING_CHANGES_CELL_AFFECTED` ("affected by unsaved
  changes"), `PENDING_CHANGES_CELL_INCREASED_BY` and `PENDING_CHANGES_CELL_DECREASED_BY` ("increased by [value]",
  "decreased by [value]"), lowercase, machine-translated in the 21 non-English packs. Every phrase of the plugin in the 21 non-English language files is a machine
  translation and needs a native review. The restore adds the two context menu items,
  `PENDING_CHANGES_CONTEXTMENU_RESTORE_ROW` (`['Restore row', 'Restore rows']`) and
  `PENDING_CHANGES_CONTEXTMENU_RESTORE_COLUMN` (`['Restore column', 'Restore columns']`), with as many forms as
  each pack's `CONTEXTMENU_ITEMS_SHOW_ROW`. The commit gate adds two, `PENDING_CHANGES_ANNOUNCE_BLOCKED_INVALID_ONE` ("Changes not
  saved: 1 cell is invalid") and `_MANY` ("Changes not saved: [count] cells are invalid"). The packs that
  cannot pluralize with one form use "label: [count]" for the many phrase, as their saved phrase does.

## Docs and wrappers

- **The guide** is `docs/content/guides/data-management/pending-changes/pending-changes.md` (permalink
  `/pending-changes`, sidebar after "Saving data"), with four executed examples in
  `javascript/`, `react/`, `angular/` and `vue/` next to it. Example 1 keeps its buttons and its "N unsaved
  changes" count from `afterUpdateChanges`. `server-side-data.md` and `saving-data.md` link to it.
- **The API pages are generated** from JSDoc (`npm run docs:api`, from the transpiled `handsontable/tmp`, so
  build the package first) and git-ignored. A renamed plugin page needs four registrations: the SEO entry in
  `docs/scripts/jsdoc-convert/configuration.mjs`, the guide link in `apiGuideLinks.mjs`, and the entries in
  `docs/content/api/sidebar.js` and `docs/content/api/plugins.md`. The class description must not link the
  guide (`docs/AGENTS.md` §2.19: the renderer adds that line); the option's "Read more" list does.
- **The wrappers need no source change**: React and Vue derive props from `GridSettings` and
  `Handsontable.hooks.getRegistered()`, Angular's `AVAILABLE_HOOKS_SET` from `getRegistered()`, so a new hook
  in `core/hooks/constants.ts` and `GridSettings` reaches all three. Their behavior is pinned by
  `wrappers/react-wrapper/test/pendingChanges.spec.tsx`, `wrappers/vue3/test/pendingChanges.spec.ts` and
  `wrappers/angular-wrapper/projects/hot-table/src/lib/hot-table-pending-changes.spec.ts`.

## Where to look next

- `../base/AGENTS.md` for the plugin contract.
- `../undoRedo/AGENTS.md` for step groups, unrecorded sources and the layer of a cell delta.
- The `handsontable-plugin-dev` skill for the workflow.

## Testing

- Unit: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges'` (store, editing,
  commit and discard, settings, `decoration`, `rendering`, `announcements`). The views add
  `committedReads` (the `readsCommitted()` answer), `committedViews` (the re-apply, its relevance rules,
  the option), `committedViewsWithoutSorting` (the re-apply with no sorting plugin registered),
  `commitSideEffects` (the selection by record, a listener write landing in the next session, the single
  render, the re-sort after a re-filter, a vetoed re-filter, undo keeping an unapplied condition) and
  `passThroughSources` (the bypass source). The validation adds `commitGate` (the gate, the option read at
  commit time, a `setSourceDataAtCell()` value validated, a filtered-out invalid row), the blocked message
  in `announcements`, `validationsInFlight` (`hasPendingValidations()`, `commit()` and `discard()`
  refusing, the pass-through rule, a revalidation a load dropped), `openEditor` (saved on commit,
  cancelled on discard), `commitAsync` (the wait, the one commit step, the shared promise, every
  `false`, a listener that throws), `commitAsyncPagination` (an editor reopened on another page),
  `discardValidity` (the revalidation and its repaint) and `bypassBaseline` (the rebase, the equal value,
  the hooks, the repaint, the validity), plus the `rebase()` cases in `pendingStore`.
- Rows and columns unit suites: `pendingStore` (the remap), `storeFollowsStructure`, `structureState` (inserts),
  `removalMarks`, `markedReadOnly` (the meta, the replay, the tracking list), `commitStructure`,
  `discardStructure`, `keptInPlace`, `structureUndo`, `structureDecoration`, `structureInteractions`
  (MergeCells, the hiding plugins, TrimRows, ManualRowMove, `minSpareRows`, `dataSchema`, ColumnSummary),
  `nestedRowsConflict`, `dataReplaced`, `mapperReinit`, and the disable cases in `lifecycle`. Outside the
  plugin: `translations/__tests__/indexShift.unit.ts`, `columnSorting/__tests__/keepRowsInPlace.unit.js`,
  `columnSummary/__tests__/vetoedRemoval.unit.js`, and the seams in `src/__tests__/core/valueOverlay.unit.js`.
- Undo and redo unit suites: `undoInSession` (a pending edit, a bypass write, a pass-through write, the rebase),
  `commitUndo` (one step, un-commit, listener writes, `batch()`, the re-sort and re-filter), `discardUndo`
  (no step, both stacks, the refusals, silent ends), `structureCommitUndo` (rows and columns, the clear flag
  maps, carried marks, the step descriptions), `undoAcrossSessions`, `stepGroupLifetime` (the group closes
  when nothing is pending and reopens on a restore), `carriedFlags`, `suppressedShifts` (a `minSpareRows`
  update and `updateData()` under a mark). The shared code is pinned without the plugin, with a fake
  overlay: `src/__tests__/core/valueOverlayJournal.unit.js`, `dataMap/__tests__/stripOverlayChanges.unit.ts`
  and `undoRedo/__tests__/overlayReplay`, `unrecordedSources`, `stepGroups`.
- Formulas unit suites, each on a real HyperFormula engine built by `__tests__/formulasGrid.js`
  (`createFormulasGrid()`, `createEngine()`, and `expectEngineToMatchGrid()`, the invariant):
  `formulas` (an edit recalculates at once and lists the edited cell only, a typed and an edited formula,
  the discard re-feed and its order against the listeners, the session ends: disable, a load, other data,
  a settings update, a layout change; the bypass feed-back; the committed value of a formula cell),
  `formulasStructure` (the write-back of an inserted row or column, a bypass insert, a cell move kept
  pending; marked rows kept in the formulas until commit, the commit's removal written past the overlay,
  the next real removal), `formulasViews` (the commit re-apply for dependents with ColumnSorting,
  MultiColumnSorting and Filters, the engine not asked without a view; a sort, a filter and a
  ColumnSummary over a formula column during a session; a commit that only removes a row a filtered running
  total or a sorted range reads), `formulasCommittedText` (the committed formula text of a held cell through a
  bypass insert, removal and column insert, a session insert and its discard and undo, a carried-over insert,
  a disable, a `#REF!` and a `#DIV/0!` through discard), `formulasSharedEngine` (a switch writes no
  engine cell, cancelled and refused, a commit before a refused switch's microtask; a second grid and a named
  expression on one engine, Formulas turned off with or before this plugin; another grid's row change
  written to a reader's data with and without a session, its undo, and the discard and disable removals),
  `sheetSessions` (one session per sheet of the SheetsBar plugin: a switch away and back, the engine of a sheet
  not shown, commit and discard per sheet, a formula on another sheet, inserted and marked rows with `'strike'`
  and `'hide'`, a sheet without formulas between, removal, rename and move, duplicate, undo, `pendingChanges:
  false`, `loadData()`, data replaced while hidden, `hasChangesOnAnySheet()`),
  `formulas` also pins a ColumnSummary write and a vetoed undo under a pending value, `formulasUndo` (in a
  session, after a commit, rows and columns, after a discard) and `formulasPerformance` (counts on 200
  cells: an edit writes `setCellContents` once per cell; a discard is one `batch`, one `valuesUpdated` and
  one render; a commit calls no `setCellContents`, `setSheetContent` or `getCellDependents` and fires no
  `valuesUpdated`; no work without Formulas). The Formulas side: `formulas/__tests__/writeCellsToEngine`.
  Measured on 10,000 cells (one column of inputs and one of formulas reading them, jsdom, median of three
  runs, not asserted): one `setDataAtCell()` of every input about 505 ms, `discard()` about 970 ms,
  `commit()` of the same edit about 46 ms.
- jsdom renders only the first rows and columns of a grid, so a decoration test reads low indexes.
- A ColumnSummary result in a `numeric` column is validated asynchronously: wait for it.
- The core seam: `npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'`
- The runner does not take a `|` alternation in the pattern, so run one pattern at a time.
- Docs and wrappers unit suites: `dataProviderConflict` (at init, turned on later on a `dataProvider` grid,
  `dataProvider` set later with pending changes, enabled again once it is gone), `restoreStructure` (the API,
  physical indexes, `'hide'`, a row inserted and marked, a carried mark, the undo step and the step group, the
  menu items: hidden, plural, a whole-column selection, `'hide'`, the language), `changesUpdate`
  (`afterUpdateChanges`: the payload, every trigger, once for a 500-cell paste with and without validators,
  once per `batch()`, nothing for an unchanged set, the end-of-task checks), and the `isOpen()` case in
  `core/__tests__/operationScope.unit.js`. Wrappers: `npm run test --prefix wrappers/react-wrapper --
  pendingChanges`, `npm run test --prefix wrappers/vue3 -- pendingChanges`, and the Angular
  `hot-table-pending-changes.spec.ts` (`npm run test --prefix wrappers/angular-wrapper`).
- `discardCells` unit suite: the API (physical keys under a sort, string props, every skip rule, the in-flight
  refusal, no `afterChange`, `valueSetter` or `beforeChange`, one `afterUpdateChanges`, the announcement, a
  rebased cell), undo and redo, the step group (joined, dropped by a discard, closed when nothing is left,
  reopened by an undo), the revalidation, the decoration in both render modes and a declared dependent, the
  formula engine (`expectEngineToMatchGrid()`, a pending formula, undo and redo, the impact), and the menu item
  (hidden, plural, a multi-range and a whole-column selection, structure cells, a hidden column, a sorted grid,
  not in the dropdown menu, next to the restore items, the language). E2E: `tests/e2e/pending-changes-revert.spec.ts`
  (`PendingChangesStructurePage`, `THEMES_TAG`): "Revert change" through Shift+F10, the arrows and Enter, the
  value, the decoration, the description, the announcement, Ctrl+Z and Ctrl+Y, and "Revert changes" on a range.
- Impact unit suites: `impact` (`ImpactBaselines`, the shared budget, the owner, the remap, `WalkedSources`,
  `DependsOnIndex`, `toImpactDelta()`), `dependsOnOption` (declared dependents, the warning, a `columns`
  update, the hooks), `impactDeclared` (the `onChange` marks), `impactFormulas` (the capture order, the paths:
  edit, undo and redo, `setSourceDataAtCell()`, bypass; a formula the user overwrote, a trimmed row),
  `impactStructure` (rows and columns, a mark, an inserted row), `impactSheets` (the sheets bar: another
  sheet's formula, the stash, commit, discard, removal, a date cell), `impactDecoration` (the DOM, the
  phrases, the `onChange` repaint, a formula cell) and `impactViews` (sort, filter, ColumnSummary, no re-sort).
  The Formulas side: `formulas/__tests__/dependentCells.unit.js`. E2E: `tests/e2e/pending-changes-impact.spec.ts`
  (page object `PendingChangesImpactPage`, fixture `tests/fixtures/demo/pending-changes-impact.html`, params
  `renderMode`, `narrow`, `rows`; `THEMES_TAG` and `BUNDLES_TAG`: real keys, the arrows, the names and
  descriptions, Save and Discard, the 80px column on auto and exact rows, forced colors). Visual:
  `visual-tests/tests/js-only/pending-changes/pending-changes-impact.spec.ts` (`/pending-changes-demo?impact=1`,
  declared dependents only: the visual demo app has no formula engine), which raises the budget to 264.
- Types (`__tests__/pendingChanges.types.ts`, `showPrevious` included, plus the option and hooks in
  `src/__tests__/core/settings.types.ts`): `npm run test:types --prefix handsontable`, which builds the
  declarations first.
- E2E (Playwright, real key presses on the built bundle), one fixture for the first two specs and the two
  validation ones, `tests/fixtures/demo/pending-changes.html` (params `showPrevious`, `renderMode`,
  `rows=exact`, `engine`, `scheme`, `autoStart`):
  - `tests/e2e/pending-changes.spec.ts` (page object `PendingChangesPage`): the pending layer and
    `afterChange`. It declares no leg tags, so it runs on `e2e-main` only.
  - `tests/e2e/pending-changes-decoration.spec.ts` (page object `PendingChangesDecorationPage`, which
    extends it): the class and marker, the accessible name and description, the polite announcements, the
    `showPrevious` box in a narrow column and a short number that never breaks in the 80px one (auto and
    exact rows), the colors from the theme engine in light and dark, and forced colors. It declares `THEMES_TAG`, so it runs on `e2e-main`, `e2e-horizon` and
    `e2e-classic`.
  - `tests/e2e/pending-changes-committed-views.spec.ts` (page object `PendingChangesCommittedViewsPage`,
    its own fixture `tests/fixtures/demo/pending-changes-committed-views.html`): a pending edit in a sorted
    or filtered column keeps its row until `commit()`, the commit moves or hides it and keeps the
    selection on its record, `reapplyViewOnCommit: false`, an edit in another column, the ColumnSummary
    total (text and numeric) and `discard()`. It declares `CROSS_BROWSER_TAG`, so it also runs on the
    engine legs (`e2e-firefox`, `e2e-webkit`, `tests/playwright-engines.config.ts`).
  - `tests/e2e/pending-changes-validation.spec.ts` (page object `PendingChangesDecorationPage`): the gate,
    its polite announcement and the cell's `aria-invalid`, the invalid mark taken off by `discard()`, an
    open text editor saved by `commit()`, an open numeric editor that `commit()` saves and refuses while
    `commitAsync()` waits and commits, and an open editor closed by `discard()`. No leg tags: `e2e-main`
    only.
  - `tests/e2e/pending-changes-session.spec.ts` (same page object): a bypass write to a changed cell through
    `setDataAtCell()` and through `setSourceDataAtCell()` (`showPrevious`, `renderMode: 'onChange'`), the
    equal value that leaves no change, a valid bypass write to an invalid pending numeric cell, and the
    `autoStart: false` flow. `e2e-main` only.
  - Both start with two `// leg-declarations: ignore` lines (`computed-style` and `css-token`). The
    leg-declarations check reads the page object a spec imports: `PendingChangesDecorationPage` has
    `colors()` and `backgroundToken()`, which read computed styles and theme tokens, so the check asks the
    spec for `THEMES_TAG`. These two specs call neither and assert classes, text, ARIA and data, which do
    not differ per theme. Keep the lines, and their reasons, while that stays true; a new test that reads a
    color needs the tag instead.
  - Performance: `performance-tests/scenarios/sorting-pending-changes` (the `sorting` grid with
    PendingChanges on and one pending edit in the sorted column) guards the sort gather's fast path; see
    `../columnSorting/AGENTS.md`.
  - Rebuild first (`npm run build --prefix handsontable`), then
    `cd tests && npx playwright test --project=e2e-main --project=e2e-horizon --project=e2e-classic e2e/pending-changes*.spec.ts`.
  - A `numeric` cell has a validator, so its edit reaches the pending layer a task after the key: poll
    `getChanges()` or wait on the cell's class, never read it right after typing.
  - The forced-colors test resets the emulation (`forcedColors: null`) in its `finally`: a browser left in
    forced colors colored later screenshots once.
  - `tests/e2e/pending-changes-structure.spec.ts` (page object `PendingChangesStructurePage`, fixture
    `tests/fixtures/demo/pending-changes-structure.html`): inserted and marked rows and columns through the
    context menu, "Restore row" reached with Shift+F10 and the arrow keys, the strike line in rows of an automatic and an exact height, the headers, the removed
    color of the theme, a sort and a filter around an inserted row, forced colors. It declares
    `THEMES_TAG`.
  - Performance: `performance-tests/scenarios/structure-pending-changes` (row inserts and marks one at a
    time with held edits, then a discard).
  - `tests/e2e/pending-changes-undo.spec.ts`: Ctrl+Z and Ctrl+Y in a session, after Save (with the
    ColumnSummary total, text and numeric, the re-sort, the re-filter, rows), after Discard, after a server
    push, a sort made after the last pending edit was undone, a carried mark, and `discard()` inside
    another action. It declares `CROSS_BROWSER_TAG`, so it also runs on the engine legs.
  - Performance: `performance-tests/scenarios/commit-undo-pending-changes` (a commit that merges a session
    of single-edit steps, and its undo).
  - `tests/e2e/pending-changes-formulas.spec.ts` (page object `PendingChangesFormulasPage`, fixture
    `tests/fixtures/demo/pending-changes-formulas.html`, param `showPrevious`; HyperFormula loaded as an
    external script on the `umd` legs, as `auto-link.html` does): a SUM that follows a typed edit and
    returns on Discard, a later edit calculated from the committed values, Save writing the typed input
    (never a result), Ctrl+Z and Ctrl+Y after Save, a typed formula pending as text and its Save,
    `showPrevious` crossing out the old raw value (a plain value and a formula's text), a bypass write
    through `setDataAtCell()` and `setSourceDataAtCell()` under a pending value, and a marked row counted
    by a SUM until Save, with the formulas rewritten on Save (also a pending formula the removal rewrites), and
    (`?sheets=1`, a sheets bar workbook of `Items` and `Summary` on one engine) an edit kept pending and
    decorated through a real tab click away and back, with the other sheet's total following it.
    After each step it checks the engine against what the grid shows. It declares `BUNDLES_TAG` and
    `CROSS_BROWSER_TAG`: `e2e-main`, `e2e-main-min`, and the engine legs.
