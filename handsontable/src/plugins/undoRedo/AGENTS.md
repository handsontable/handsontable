# UndoRedo plugin — transactions, snapshots and a journal

The `undoRedo` plugin records every user action as one **step** and restores it on undo and redo. A
step never replays the action backwards. It holds a **snapshot** of the grid state before and after the
action, and a **journal** of the data and cell meta the action changed. Undo restores the "before"
snapshot and replays the journal backwards; redo restores the "after" snapshot and replays it forwards.
Read this before touching anything in this directory, `core/operationScope.ts`,
`dataMap/dataJournal.ts` or `translations/indexMapperSnapshot.ts`.

`PLUGIN_PRIORITY = 1000` (the highest), and `SETTING_KEYS` is `true`.

## Files

| File | Role |
|---|---|
| `../../core/operationScope.ts` | The transaction scope, one per `Core`: `run()`, `hold()`/`resume()`, `suppress()`, the journal |
| `../../dataMap/dataJournal.ts` | Journal entry types and the recorders `DataMap` and `Core` call |
| `../../translations/indexMapperSnapshot.ts` | Copy-on-change capture and restore of every index map on one axis |
| `snapshot/gridState.ts` | `GridStateTracker`: both axes, the plugin states, the settings `alter()` changes |
| `entry.ts` | Builds the public step (`actionType`, `changes`, ...) and the selection each direction puts back |
| `restore.ts` | `restoreStep()`: the restore order below, veto handling |
| `restoredCells.ts` | The cells a restore wrote, addressed in the grid it leaves behind |
| `stepColumns.ts` | Whether a step addresses a column whose field a `columns` update changed |
| `undoRedo.ts` | The stacks, the hooks, the epoch, the settings check, the legacy `done()` path |

## How a step is recorded

1. **Every mutator opens an operation.** Core entry points (`setDataAtCell`, `populateFromArray`,
   `alter`, `setCellMeta`, `batch`, ...) run inside `operationScope`; plugins call
   `this.runOperation(name, fn)` (`BasePlugin`). The outermost operation opens a **transaction**; nested
   ones join it and only append to `operations`. The root name becomes the step's `actionType`.
2. **The journal is written at the lowest level**, not from hooks: `DataMap` records row and column
   inserts and removals (the removal content included), `Core` records cell writes (raw source values,
   read with `getRawAtCellByProp`, never through `modifySourceData`) and `setCellMeta`/`removeCellMeta`.
   `recordMetaRowsShift()` covers meta rows moved by hand (NestedRows, `spliceCellsMeta`).
3. **Validation is asynchronous**, so a write holds its transaction (`hold()`) and applies the changes in
   `resume()`. A held transaction is off the stack, so a new action opens a new one: **the undo stack
   is in commit order**, not call order. `validateCell()` takes a hold of its own and runs the
   validator, `afterValidate` and the callback inside `resume()`, so **an async continuation keeps
   the recording context of the call that started it**: a `setCellMeta()` from `afterValidate`
   joins the edit's step instead of becoming a step of its own. A hold taken while recording is
   suppressed resumes suppressed (`OperationScope#hold()`), so the re-validation after a restore
   stays unrecorded. The no-validator branch takes no hold on purpose: Formulas validates dependents
   on every edit, and a hold there made every edit settle a tick later.
   **A continuation that throws settles its transaction at once** (`OperationScope#broken`): a
   validator that throws never leaves the `ValidatorsQueue`, so the hold of the change waiting for
   the queue is never released, and a structural step would block undo for the grid's life. The step
   is recorded with what it did before the throw (UndoRedo never reads `aborted`). A hold of it
   resumed later runs as an operation of its own, never inside the settled transaction - the record
   holds `transaction.journal` by reference, so an entry appended after the push would change a
   recorded step.
   **Commit order has one exception: a transaction that settles while a RECORDED one is held AFTER it
   already journaled a change joins that one's step** (`#findHost()`, `#joined`). The host's early
   changes (a `batch()` that removed a row before its validated edit) come before the other
   transaction's and its later ones after, so undone apart, one of them replays at addresses the
   other renumbered - a meta write on the row below a removal was undone at the post-removal row.
   While such a host is pending, `#onTransactionOpen` neither moves `#lastState` nor runs the
   structure check: the host's partial changes are its own, not changes made outside any step.
   **A held transaction that changed index maps only is no host either**: nothing is journaled, so the next
   transaction to open moves `#lastState` past its changes and it records nothing. A gesture that holds such a
   step open between its moves takes the hold with a callback (`hold(onForeignOperation)`), which
   `OperationScope#enter()` runs before another transaction opens, so the gesture ends and its step settles
   first. The keyboard move does (`../../utils/manualMove/AGENTS.md`). The grid's own measurements
   (`_batchExecutionWithoutHooks()`) run through `runBookkeeping()` and join the held step instead.
   **An unrecorded transaction is never a host** (root source `auto` or `UndoRedo.*`, or opened under
   `ignoreNewActions`): it records no step, so an edit that joined it was lost with it - a public
   `runOperation(name, fn, 'auto')` with an async-validated write dropped the user's edit made
   meanwhile. While one is held, `#onTransactionOpen` moves `#lastState` past its partial changes (the
   next step starts after them) but skips the structure check, and its own settle judges its journal
   by each entry's `atAxisEnd` (the epoch section below). The
   joined journals are merged by the order their entries were recorded (`OperationScope#append()`
   stamps every entry; `getEntryOrder()`), and a forward cell write merges into its last entry only
   while that entry is still the latest recorded anywhere (`isLatestEntry()`). Two plain async
   edits journal nothing until they resume, so they still stack in commit order.
4. **Undo and redo wait for a held change.** While a held transaction that already journaled a
   change waits for its validator (`#hasHeldChange()` - the host of step 3, or an unrecorded one),
   `isUndoAvailable()`/`isRedoAvailable()` answer `false` and `undo()`/`redo()` do nothing - the grid
   holds half of a change no recorded state describes. It is any change, not only rows or columns:
   a row removal that joins a host whose own journal holds only meta left `#lastState` behind, so an
   undo read it as a
   change made outside any step and dropped the whole history; and undoing an earlier row insert
   moved the meta the host had written away from the row its journal names. A call made then is
   dropped, not queued. A plain edit waiting for its validator journals nothing yet and blocks
   nothing. Corner: a validator that never answers (as opposed to one that throws), in an operation
   that also changed something first, blocks undo until `loadData`/`updateData`. In a recorded
   operation it also takes in every edit made after it: each one joins that host (step 3), so none
   becomes a step of its own.
5. **Each `writeChangesToData()` call journals its own cell run** (`ReversedCellRun`): it appends
   only while its own entry is still the last one. A nested write from `afterChange` therefore gets
   an entry of its own after the outer one, instead of being merged into the outer run's reversed
   order. Writes without a run (`setSourceDataAtCell`) keep merging forward. **A source write that
   leaves the raw value as it was is not journaled** (`writeSourceChange` compares the raw values by
   reference): the value the cell already held, or a row past the end that `setAtCell()` never
   reaches. `setSourceDataAtCell()` was never recorded before the journal, and a no-op step would
   only empty the redo stack. **A grid write (`writeChange`) is journaled even then**: an edit that
   writes the value the cell holds is an undo step, as it always was - `UndoRedo.spec.js` pins it
   ("should save the undo action even if a new value is the same as the previous one"). The old
   recorder's `hasDifferences` was computed and never read, so do not take it as a precedent.
6. **The step's source is the one `beforeChange` reports.** `setDataAtCell()` and
   `setDataAtRowProp()` record `'edit'` for a call with no source, and every data setter takes an
   array-form source from its second argument (`readOperationSource()` in `core.ts`, the one place
   that reads it - the `setSourceDataAtCell` wrapper once missed the lift). The bodies keep their own
   lift, which also takes a non-string second argument, for the hooks. `setSourceDataAtCell`'s body
   has none: it reads its replay flag through `readOperationSource()` too (its body once missed that,
   and ran the `valueSetter` and validator again on an array-form undo), and passes the fourth
   argument to its hooks and validator, as it always did.
7. **`batchExecution()` is an operation like `batch()`** - everything inside it is one `'batch'` step.
8. **On settle** (`#onTransactionSettle`, a settle listener) the tracker captures the "after" state. Settle
   listeners run in insertion order, so a listener that must see the step recorded (PendingChanges'
   `afterUpdateChanges`, whose listener may edit or commit) registers with
   `OperationScope#addAfterSettleListener()` instead: that phase runs after every settle listener, with the
   transaction off the stack, and one listener that throws does not skip the others. "Before" is the state
   the previous step ended in, read at settle time - so a step that committed while this one waited for
   a validator is not undone together with it, unless it joined this one (step 3). A transaction with an empty journal and an unchanged
   snapshot is not recorded. `BLOCKED_SOURCES` (`UndoRedo.undo`, `UndoRedo.redo`, `auto`) are judged
   by the ROOT source only - a nested `auto` write inside a user action is part of that action's step.
   **`BLOCKED_SOURCES` is not the whole list.** Another plugin adds a source with
   `_addUnrecordedSource()` (PendingChanges: `'pendingChanges.bypass'`, a server push), judged the same
   way; read both through `#isBlockedSource()`, which `done()` uses too. Such a source that adds or removes
   a row or column anywhere but at the end of its axis drops the history, as `auto` does. The set outlives
   a disable of this plugin: the plugin that added a source adds it once, when it is enabled itself.
9. **A cell write journals the layer it went to** (`CellDelta#overlay` in `dataMap/dataJournal.ts`).
   While a cell value overlay is registered (`Core#_setValueOverlay()`, PendingChanges), a write the
   overlay took never reaches the data source: its entry holds what the cell SHOWED before and after, and
   `overlay: { heldBefore, heldAfter }` (four shared frozen objects). Any other entry holds source values,
   also for a write the overlay declined to a cell it holds - read past the overlay, or it would journal the
   overlay's value on both sides. `writeSourceChange()` judges "nothing changed" on the layer the write went
   to. With no overlay registered both write paths run as they did before the overlay existed, and allocate
   nothing but the entry (`writeChange()`, `writeSourceChange()` in `core.ts`): a bulk paste journals one
   per cell, and the overlay path's two short-lived objects per write showed as 2 MB of heap on the
   `paste-extend-rows` scenario.

## Step groups

A step group is a run of steps another plugin asks this one to treat as one unit. PendingChanges uses one
for a session: a commit turns the session's steps into one step, a discard removes them. Nothing here names
that plugin. The five methods are `@private`.

- **`_beginStepGroup(step?)`** opens a group: every RECORDED step pushed from then on is tagged with it
  (`#stepGroups`, a `WeakMap`; the tag moves with the step between the stacks). A legacy `done()` action is
  never tagged. A no-op while a group is open or the plugin is disabled. `#stopRecording()` forgets the open
  group; `#resetHistory()` does not, because what is recorded after a reset still belongs to it.
- **`_closeStepGroup()`** closes the group and leaves its steps on the stacks, tagged. What is recorded next
  belongs to no group. The step of the operation that runs now is the group's last one (`#closedGroups`),
  also when it settles after another group began. The group is opened again, not replaced, by
  `_beginStepGroup(step)` with one of its steps (the caller reopens it because an undo or a redo of that
  step brought its state back) and by a `_beginStepGroup()` inside the operation that closed it.
- **`_dropStepGroup()`** removes the group's steps: the tagged run at the top of the undo stack and at the
  bottom of the redo stack (the group's undone steps were undone first, so they sit under the older ones).
  The stack hooks announce it and cannot veto it. Then (`#dropGroupSteps()`, `#followDroppedGroup()`):
  - The grid is compared with the `before` of the group's first step (`#detectStructureChange(current,
    baseline)`): another row or column count, or other index map names, reset the history, because the
    older steps no longer describe the grid.
  - A step of the group still on a stack resets the history too. A legacy action ends a run, so a group
    step can sit under one; it cannot be taken out without a hole, and left there it would be undone
    against a grid the caller put back itself (the undo of a row insert whose row is gone removes another
    record).
  - Otherwise the current state becomes `#lastState`: what is left of the group in the grid is a change
    made outside any step. Not while a transaction is pending: `#lastState` is where that transaction's
    step starts.
  - `#columnProps` is not reset there on purpose: every settings update nulls it while both stacks are
    empty (`#dropSteps(0, 0)` from `updatePlugin()`), before anything compares it.
- **`_mergeStepGroup()`** closes the group and makes the operation that runs now end it. The merge is made
  at record time, in `#recordSettled()`, not by a call after the operation: a listener's validated write can
  hold the transaction past the caller's return. When the step is recorded it takes the place of the
  group's run at the top of the undo stack (`#pushStep(step, source, replaces)`):
  - `before` is the first run step's `before`, `after` its own. The journal is the run's journals in stack
    order, then its own. That equals undoing the run from the top down: the stack is in settle order and
    each journal is replayed against the grid the one before it left, as the entries of a `batch()` are.
  - The cell changes an overlay took are left out of the run's journals (`stripOverlayChanges()`), and out
    of the part of the closing transaction's own journal recorded before it asked
    (`stripEarlierOverlayChanges()`, `GroupMerge`): an edit made earlier in the `batch()` that ends the group
    belongs to the layer the group was recorded over. What the transaction records after asking is kept. One
    `cells` entry can hold both, so the split is by the count of changes it held then.
  - The merged step is in no group, also when one was opened while it ran.
  - The public step is built from the merged journal, so a `change` step lists every cell.
- **The no-step exits of a merge drop the group** (`#dropMergedGroup()`): the closing transaction was
  unrecorded, recorded nothing (its own journal empty and its own snapshot unchanged - judged on its own
  work, not on the run's), settled in another epoch, or its push was vetoed by `beforeUndoStackChange`.
  So does `_mergeStepGroup()` called outside any operation.
- **A held transaction that ends a group is a host, even with an empty journal** (`#hasOpenStep()`, read by
  `#findHost()` and `#hasHeldChange()`). The run sits at the top of the undo stack until the transaction's
  step takes it in; a step recorded meanwhile would land on top of it and leave the run behind as ordinary
  steps, and an undo would take a step out from under the merge. So whatever settles meanwhile joins the
  host, and undo and redo wait.
- **A host keeps the first group handed to it.** A closing transaction that joins a host hands its merge to
  the host. A second one finds the host taken and is ignored: its group opened after the first closed and
  recorded nothing on the stack, because every step made while the host waits joins the host.

## How a step is restored (`restoreStep`)

Everything runs inside `operationScope.suppress()` (nothing the restore does is recorded) and one
`safeBatch()`:

1. **Physical order for the replay.** When the journal adds or removes rows or columns, both axes are
   reset to the identity sequence with no trims, so a visual index names the physical row of the same
   number and `alter()` replays each entry on the record it names. Never replay in visual order - that
   is what broke multi-column removal on a moved column order (the old skipped spec).
2. **A reshaped source (NestedRows)** is put back by reference from the plugin's
   `captureSourceStructure()`, after `beforeCreateRow`/`beforeRemoveRow` were asked about the rows it
   adds and removes (they do not go through `alter()`). Its row entries then move the cell meta rows
   only, and `afterCreateRow`/`afterRemoveRow` report them. Its cell writes are mapped to the restored
   shape's rows (`createRestoredShapeRowMapper()`), because the shape jumps to the end state in one go
   while each write addresses the rows as they were when it was recorded.
3. **The journal**, backwards for undo, forwards for redo. Cell writes go through
   `setSourceDataAtCell` with the `UndoRedo.*` source: no `beforeChange`, no validator gate, no
   `valueSetter` translation (the values are stored values), and `sourceDataValidator` is skipped.
   **A cell change with `overlay` is replayed on the overlay's layer** (`replayCells()`,
   `replaysInOverlay()`), with three outcomes:
   - An overlay with `restoreCell()` is registered: the cell goes to
     `CellValueOverlay#restoreCell(row, prop, held, value)` through `DataSource#restoreOverlayCell()`, with
     `heldBefore` for an undo and `heldAfter` for a redo. The data source is not written.
   - No overlay is registered: the change is skipped. The layer it describes is gone, and written to the
     data source it would store a value that was never committed.
   - An overlay without `restoreCell()` is registered: the change is replayed as a source write, which the
     overlay is offered under the `UndoRedo.*` source, as before the layer was recorded.
   The two layers need no common order inside one entry: the overlay holds a value over whatever the
   source holds. An overlay that implements `restoreCell()` must decline the `UndoRedo.*` sources in
   `write()`, or the replay of a source write lands in its layer.
4. **The snapshot**: index maps, then plugin states, then settings. Only what the step changed is
   written back, so a change made outside any step since survives. Two refinements:
   - **Settings are merged per field**: a setting the step changed takes the target value, every other
     one keeps the value it had before the restore. The replay moves the frozen counts; a later
     `updateSettings({ fixedRowsBottom })` must survive.
   - **Plugin states the step did not change are put back to their pre-restore value** when the replay
     reset the order (`forceOrder`) - a replayed removal shifts merges it never touched. Only when the
     replay moved them: `captureState(base)` returning `base` means it did not, and the state is left
     alone. Re-applied anyway, an unmoved state loses what no capture holds - Filters re-imports its
     applied conditions and drops one added but not applied yet.
   - **Trims and hides the step did not change are kept** after a structural replay. The replay lifts
     every trim, and every map snapshot has another length after an insert or a removal, so identity
     cannot tell what the step changed. `readKeptFlags()` compares the flags before the step, moved
     through the journal, with the flags after it, and puts the live flags of each unchanged map back
     last. A `trimRows` or `hiddenRows` settings update made after the step survives its undo. A map
     whose only change was losing flagged rows the step removed counts as unchanged too
     (`readRemovedFlags()`): its live flags are kept, and an undo flags the rows it brings back
     (`restoredIndexes`), so the removed hidden row returns hidden and a later hide stays.
5. **A veto** of any replayed row or column change reverts the replay and puts the grid back; the step
   stays on its stack, `beforeUndo` has fired and `afterUndo` does not. The stack hooks had already
   announced the pop, so the step goes back through a before/after pair of its own (`#putBackStep`):
   the last stack a listener was told about is always the stack as it is.
6. **A full render when the batch ends** (`hot.render()` inside the batch only flags one). A step that
   changed only cell meta - a comment, a border, a `className` - asks for no render itself, and the
   draw that ends the batch is a fast one, which keeps every cell as it was painted.
7. **A second render only when something needs it** (`#revalidateChangedCells`): after the
   validators of the restored cells ran, or after a step that inserted or removed rows or columns -
   AutoColumnSize measures only the columns the previous draw showed, so it sizes a column the restore
   brought back on the next render (`autoColumnSize.spec.js`, "when removing single column"). An undo
   of an edit with no validator skips it; rendering twice there cost about 4 ms on a 100k-row grid.

After the restore: `afterChange` fires once, with every cell the restore wrote to the data source
(`restoredCells.ts`; a cell restored in the overlay is left out, `RestoredCell#inOverlay`, because
`afterChange` reports the data source), the visible ones are re-validated, the overlay's included (a
skipped change is in neither list), and the selection is put back for the step types that always did
(`change`, `row_move`, `col_move`, `move_cells`) - see `describeStepSelection` in `entry.ts`. All
three run suppressed: what an `afterChange`, an `afterValidate` or a selection listener writes in reply
is part of the undo, and a recorded step there would empty the redo stack the undo is filling.

## Traps

- **A journal position is only valid in the numbering it was recorded in.** A cell write recorded after
  a row removal in the same step addresses rows as they were after the removal. Anything that reports
  restored cells must map them with `restoredCells.ts` (reverse the earlier structural entries for an
  undo, apply the later ones for a redo). Reading `op.physicalRow` against the final maps reports the
  wrong row - that is how a restored row was validated twice. A restore of a reshaped source WRITES
  through the same mapping (`toFinalIndex()`): without it, the formula text Formulas rewrites when a
  nested parent is removed was written back onto the last child of the restored parent.
- **A replay writes a prop the way `DataMap#set` wrote it, and the journal reads it the way `DataMap#get`
  reads it**: a key the row owns is a literal key, a dotted name is walked only with `dataDotNotation`,
  anything else is a literal key (`DataSource#setAtCell` with `byProp`, `getRawAtCellByProp`). The
  general `setProperty()` always walks dots, so with `dataDotNotation: false` an undo created `row.a.b`
  and left `row['a.b']` at the new value. `setSourceDataAtCell()` outside a replay keeps walking dots.
- **Every call into user code in the undo and redo paths is followed by `if (!this.hot)`.** The paths are
  `undo()`, `redo()`, `#restore()`, `#takeStep()`, `#putBackStep()`, `#pushStep()`, `#dropSteps()`,
  `#dropFromStack()`, `#dropGroupSteps()`, `#recordSettled()` after its push (the last stack hook of a push
  can destroy the grid before the column fields are read), `#revalidateChangedCells()`,
  `#restoreSelection()` and the custom-action paths of `done()`. A listener of `beforeUndo`, `afterChange`, `afterRender` (the restore ends in `hot.render()`, and a
  structural step renders again to re-validate), `beforeValidate`, `afterDeselect` or a stack-change hook can
  destroy the grid, which clears `this.hot` and both stacks. `#restore()` then returns `false`, which is NOT a
  veto: `undo()`/`redo()` test `this.hot` first and return, because a veto would put the step back on its
  stack and fire hooks on a destroyed grid. Add the check after any new hook run in these methods. Some checks
  are left out on purpose because the next statement already ends the call: `#restore()` returns `false` when
  the tracker is gone, and a stale history returns before it reads `this.hot`. Not covered: the hooks
  `restoreStep()` fires while `alter()` replays a row or column change, which throw inside core's `alter()`
  (`runInShiftScope`) before this plugin gets control back, and the `afterSelection` and `afterSelectionEnd`
  hooks of `selectCells()` in `#restoreSelection()`, which throw inside core's selection code. Pinned by
  `__tests__/destroyInHook.unit.ts`, where setting any of these checks to `false` fails a case.
- **Undo and redo do not run the operation again.** A step's own hooks - `beforeColumnSort`,
  `beforeFilter`, `beforeRowMove`, `beforeMoveCells` - do not fire and cannot veto. `beforeUndo`/
  `beforeRedo` are the veto points, and both are asked BEFORE the stack changes: a vetoed step stays
  where it was and no stack hook fires. 18.x popped the step before `beforeUndo`, because Formulas
  stepped HyperFormula there; Formulas no longer listens to it, so nothing needs that order. The row
  and column create/remove hooks DO fire, because the replay goes through `alter()` (or the NestedRows
  path above), and `afterChange` fires once.
- **Never `deepClone` a step or a record.** Hooks receive the step object itself. A plugin that puts
  a live object into its details (a `CellRange`) must put a plain copy (`deepClone(range)` at describe
  time), or the step changes with the selection.
- **`captureState(previous)` must return `previous` by reference when nothing changed.** The tracker
  compares states by identity to decide what a step changed; a fresh equal object makes every step look
  like it changed the plugin, and the restore then re-applies it on every undo.
- **`restoreState()` must be hook-silent for what it re-applies** - the hooks fired when the user acted.
- **`restoreState()` runs after the journal replay, so a cleanup there cannot key on meta the journal also
  writes.** A key the plugin stored through `setCellMeta()` is already back to its value before the step when
  `restoreState()` runs; a key a hook wrote straight onto the stored meta is in no journal and still there.
  MergeCells gated its undo cleanup on its own `hidden`/`spanned` marks, which the journal had already removed,
  and left `rowspan`, `colspan` and `copyable: false` on the cells of an undone merge. Key such a cleanup on the
  recorded state (`context.other`) instead. When `context.reordered` is set, the replay inserted or removed rows
  or columns first, so the physical indexes `context.other` records name the grid before the replay: map them
  with `context.toRestoredIndex` (`toFinalIndex()` over the step's journal). The plugin's live state is no
  substitute: the replay ran in the physical order and the index maps are already restored, so a live visual
  column names another physical column once a column was moved.
- **Derived index maps are never captured** (`autoRowSize`, `autoColumnSize`, `stretchColumns`, the
  NestedHeaders widths, `Pagination`, `AsyncValues`, `*.columnMeta` - `DERIVED_INDEX_MAP_NAMES`). They are rebuilt
  from the rest. `AsyncValues` is there because it holds in-flight requests, which an undo must not bring back. Pagination is there because it recomputes its page map on every index cache update:
  it records the page instead, and rebuilds the map in `restoreState()`. The Filters menu components'
  `Filters.component.<id>` maps are derived too: they hold the menu's UI state (a column's whole value
  list, rewritten on every edit in a column filtered by value), and `importConditions()` rebuilds them.
  **A map registered under
  `this.pluginName` carries the capitalized registry name** (`'Pagination'`, not the settings key), and
  an entry in the wrong case silently matches nothing - pin a new entry with a unit test.
- **A method that suppresses recording must call its body directly, never re-enter through the
  instance.** `init()`, `updateSettings()`, `loadData()` and `updateData()` run their bodies
  (`applyInit()`, ...) inside `operationScope.suppress()`. An earlier cut re-entered as
  `instance.updateSettings(...)`, so every wrapper or spy of the public method saw two calls - the Vue
  and Angular wrapper suites and a dropdown-editor Playwright spec failed on it.
- **The journal keeps the write order, and a step's `changes` field must not.** `applyChanges()` walks
  its list backwards, so its cell run is recorded with `reversed: true` and `forEachChangedCell()` (`entry.ts`)
  reads it backwards: `changes` lists the cells in the order they were passed, as it always did. Reordering the
  journal itself would break the replay of a cell written twice in one call.
- **A replayed insertion can land in part** (`maxRows` clamps it). `alterRuns()` takes the rows that
  did land out again before it reverts the earlier runs. A removal that lands in part cannot be taken
  back - its rows are gone. `alterRuns()` counts the columns in the index mapper, not with
  `countSourceCols()`: that one reads the first source row, so with every row removed it answered 0
  before and after each column change, and every column replay read as vetoed.
- **A menu item that writes cell meta over a selection groups it into one operation.** The context
  menu's **Read only** item runs one `read_only_toggle` operation, so one undo step reverts the whole
  selection, and it still fires the public `beforeReadOnlyToggle` hook with its `stateBefore` snapshot
  (DEV-136). The comment items do the same. Without the operation every `setCellMeta()` would be a
  step of its own.
- **A write that must not become a step runs under `operationScope.suppress()`.** The Comments
  editor's box size is the example: its resize observer reports every frame of a drag. A write left
  outside any operation is not enough - the core entry points (`setCellMeta`) open one themselves.
- **A restore that cannot land is refused before any hook**: a step whose source shape was recorded by
  a plugin that is disabled now stays on its stack (`#canRestore`).
- **The cells an undo fills back into removed rows and columns are validated again, on purpose.**
  The journal does not carry `valid` (the validator writes it directly, outside `setMeta`), so
  skipping them brings an invalid cell back without its marker, and leaves a formula in a restored row
  validated by nobody: Formulas leaves every cell the restore reported to this plugin
  (`formulas/__tests__/validation.spec.js`, #dev-2036). It also keeps the second render a structural
  undo needs - with no cell to validate, `#revalidateChangedCells` returned before it, and
  AutoColumnSize never measured the column the undo brought back. The cost is one validator call per
  restored visible cell that has a validator. Each one validates the value bulk validation does (`_getValueToValidate()`, through a local
  internal type), never `getDataAtCell()` alone: the `valueGetter` output of a key/value or multiselect cell
  fails its own validator, so every undo and redo marked such a valid cell invalid (`__tests__/revalidation.unit.js`).
- **`maxHistory` is validated by the plugin itself** (`#readMaxHistory`, `warnOnce`), not through
  `SETTINGS_VALIDATORS`: `PLUGIN_KEY` is `undoRedo` while the setting is `undo`, so BasePlugin never
  hands the value to a validator. `updatePlugin()` re-reads it only when the payload has an `undo`
  key, drops the steps past a lowered limit at once, and a redo trims too - with `0` a push is
  trimmed away right after it.
- **Every recorded action pays for two captures and a push, so none of them may walk anything that grows.**
  A loop of 50,000 `setCellMeta()` calls outside `batch()` took 2.2 s against 28 ms with undo off (DEV-4091),
  because each capture rebuilt the sorted registry list and looked up every plugin by name, and each push
  copied the whole undo stack twice (quadratic in a long run). Three rules keep it flat:
  - `GridStateTracker` resolves the grid plugins that implement `captureState`/`captureSourceStructure`
    once (`#getCapturingPlugins()`: a grid creates all its plugins in its constructor, and a plugin
    registered later never gets an instance on it) and reads `plugin.enabled` on every capture, because a plugin can be
    turned on or off between two actions. The restore walks the same lists, so the order stays the
    plugin priority order. Do not memoize the exported `getPluginsNames()` instead: it has other callers,
    and a shared array would be handed out mutable.
  - The stack hook pairs take their copies only when a listener exists (`#copyForStackHooks()`): the
    "before" copy is the first argument of BOTH hooks, so it is taken when either hook of the pair
    listens - gating it on the `before` hook alone handed an `after`-only listener nothing. With no
    listener nothing can read a copy or veto, so the hooks are not run at all. The inline pairs of
    `undo()`/`redo()` and the legacy custom-action paths keep their copies: user code runs between the
    two halves there, and they run once per undo, not once per action. Known limit: while any stack
    hook listens (an Undo button that follows `afterUndoStackChange`, or DataProvider's
    `beforeUndoStackChange`), every push still copies the stack - the hooks' signatures require it.
  - A `change` step of more than `EAGER_CHANGES_LIMIT` cells builds its `changes` field on its first read
    (`defineLazyChanges()` in `entry.ts`); a smaller one builds it at once, because the deferral costs
    more than the list there.
    Built eagerly it held a second copy of every changed cell next to the journal, about half of a bulk
    write's memory (DEV-3747). The visual rows and columns are resolved WHEN THE STEP IS RECORDED
    (`indexChangedCells()`: an `Int32Array` of rows, one column per prop) and the values are read from
    the journal, so a sort or a move made before the first read does not change what the step reports.
    Never resolve them at read time. On the first read or write the field becomes a plain data property.
    A step frozen before its first read keeps the accessor: reads work, and an assignment is ignored
    (the old data property threw a `TypeError` there in strict mode). The 16/17-cell boundary and the
    frozen assignment are pinned in `__tests__/actions/dataChange.unit.js`.
- **Every drop of a step announces itself** (`#dropSteps`): the `before`/`after` stack hook pair of
  each stack that changes, not vetoable (the return value is ignored). `#resetHistory` goes through
  it, so a toolbar that follows the hooks never keeps an Undo button for a history that is gone. The
  public `clear()` stays silent, as it always was.

## The epoch

Steps describe one dataset. `loadData`, `updateData`, and - outside any step - a row or column count
change or a change to the set of index map NAMES (a plugin that owns a map turned on or off) drop the
whole history (`#resetHistory`; `#detectStructureChange` runs when a transaction opens and before every
undo/redo). A step from an older epoch is never restored. A transaction takes the epoch it OPENED in
(`#openEpochs`), not the one it settles in: a `batch()` that calls `updateData()` journaled changes to the
replaced dataset, and recorded in the new epoch it would write them into the new data on undo. The names are compared, not the map objects:
a settings update that disables and enables a plugin again (a framework wrapper does it on every
render) re-registers the same names and keeps the history (`haveSameIndexMaps`). No warning is logged
on a drop: `updateData` is routine in the wrappers, so one would fire on every data prop change.

**`updateData()` drops the history only when it brings other data (DEV-3754).** A wrapper passes `data`
again on every render (`ALWAYS_FORWARDED_SETTINGS` in the React and Angular wrappers, so an app that
changes rows in place still reloads), so clearing on every call made an unrelated re-render empty both
stacks. `#onAfterUpdateData` compares the data it installed with a COPY of the rows of the last load or update
(`#datasetRows`, set through `#setDataset()` by `#onAfterLoadData`, `#onAfterUpdateData` and `enablePlugin()`; the
live array is `#datasetArray`) through `hasSameRows()` (`sameRows.ts`). The copy is the point: the application can
reorder or replace rows of the live array in place, and the live array would then agree with itself. The array must
have the same length, and each row must be the same object as the copy holds or, while a stack holds a step or a
step is pending, an array or plain object whose cells are `===` equal to the row at that index, for at most
`MAX_COPIED_ROWS` (1000) such rows. The grid writes into the rows in place, so the rows of the copy hold what the
grid shows: equal values mean the recorded steps still describe the data. This keeps the history for the same
array, for `data.slice()`, and for an immutable row update (`rows.map(...)` that copies the edited row, with no
filler row mismatch under `minSpareRows`). A dataset whose rows were all copied (`rows.map(row => ({ ...row }))`,
a JSON clone) is kept up to the cap and counts as other data past it, so the value walk stays bounded. The
reference compare runs first and the value compare ends on the first difference. The copy exists only while there
is a history to protect: `#ensureDatasetRows()` takes it when a transaction opens, an update that keeps the history
copies again, and `#resetHistory()` drops it, so a render with no step recorded copies and compares nothing (the
wrapper's common case costs nothing). With a history, a call costs one `slice()` of the rows (about 0.1 ms at 100k
rows, 3 ms at 1M), the compare (about 0.2 ms at 100k, 2 ms at 1M), and the cell reads of at most 1000 rows. The
copy follows the grid's own row changes: `#followGridRows()` runs when a transaction settles, and when `updateData()`
arrives while one is pending, and copies again only when the row count moved or a source shape is recorded. A change
of the array that no step made is not followed, so it drops the history. A kept history runs a row-count and index-map check (`#keepsHistory()`), so rows spliced out of the
array in place (the index mapper was already fitted to the new length) still drop it. It captures the grid state
only when a stack holds a step and no transaction is pending, because a wrapper calls it on every render.
The columns are left to `#checkSettingsUpdate()`, which keeps the steps that address no changed column.
Limits: (1) a value changed in place in a row outside the grid (`data[0][0] = 'x'`) is not seen, so the history
stays and an undo writes the old value back over it, as in 18.1; a reorder or replacement of rows is seen;
(2) a nested object cell that was copied reads as another value, so the history goes;
(3) with a recorded source shape (NestedRows, `#lastState.sourceStructures`) a copy clears the history,
because the shape names the array it was captured on (`#datasetArray`) and `restoreShape()` skips another one;
(4) `loadData()` with any array clears it (`#onAfterChange`). Vue reaches this path only when column
modification is not allowed and the source column count changed (its `HotTable.vue` then keeps `settings.data`
and passes it to `updateSettings()`); otherwise it deletes `settings.data` and relies on the reference. Pinned by
the `updateData() with the rows the grid already holds` cases in `__tests__/undoRedo.unit.js`,
`__tests__/sameRows.unit.ts`,
`tests/e2e/undo-after-same-rows.spec.ts`, and the re-render cases in the React and Angular wrapper tests.

An UNRECORDED transaction - a blocked one (root source `auto`, the grid's own rows) or an ignored one
(a legacy `done()` action's undo or redo) - does not open an epoch when it only adds or removes rows
and columns at the END of an axis (`changesOnlyAxisEnds`): Enter on the last row with `minSpareRows`
must not wipe the history. Anything else it inserts or removes renumbers the rows the recorded steps
address, so it drops the history. **Each row and column entry records whether it was at the end
when it was made** (`atAxisEnd` in `dataMap/dataJournal.ts`, set where `DataMap`, the two removal
recorders and NestedRows' `shiftCellsMeta()` create it, from the index mapper's count). Do not judge
it from the axis lengths at settle time: those also count what other steps changed while the
transaction waited for a validator. Walked back from them, an `auto` row added at the end read as a
row added in the middle once a recorded row insert landed meanwhile, and the whole history went. The tail case is safe because a restore never resizes an axis to a
snapshot: it resizes the axis to the length the data implies (`countSourceRows()`,
`getInitialColumnCount()` - what `updateData()` fits it to) and fits a snapshot of another length to it
(`fitSequence()` - indexes past the snapshot's end keep their current state). Resizing to the
snapshot is what left the index mapper shorter than the data. The data length is needed on the other
side too: removing the last column empties the ROW axis while the rows stay in the data, and the
replay of that removal brings the column back but not the rows. The reverse needs the opposite rule:
with every row removed, plain array data implies no column count (it counts the columns in the first
row) while the grid keeps its columns, so the column axis keeps the index mapper's length then.
Sized from the data, every undo made on a grid with no rows emptied the column axis.

**A settings update is checked at once** (`#checkSettingsUpdate`, from `updatePlugin()` - `SETTING_KEYS`
is `true`, so it runs for every `updateSettings()`). Three rules keep it cheap and correct:

- **It runs only while no transaction is pending and the history is not empty.** While one is
  (`batch(() => updateSettings(...))`, or an edit waiting for its validator), the next transaction to
  open checks the row count and the map names, and the `columns` check is owed
  (`#owesColumnsCheck`): it runs from `#onTransactionSettle` once the last pending transaction
  settles, and `#columnProps` is not refreshed before it, so it still holds the fields the steps
  were made on (a narrower `columns` would otherwise refresh it to the new fields and pass every
  step). Without that, a field swap made while an edit was validated was never checked, and a
  re-send of the same `columns` (a wrapper re-render) then dropped the steps. The pending step itself
  goes when the update changed the column count: its states span the change. With an empty history
  there is nothing to protect, and the React wrapper calls `updateSettings()` on every render, so
  the capture is skipped there.
- **A row count or index map names change drops everything, now** - `isUndoAvailable()` is accurate
  right after the update. A structural change made while recording is suppressed (from a hook) still
  waits for the next transaction.
- **A `columns` update keeps the history.** Cell writes are journaled by prop, so they survive any
  reshape. `#columnProps` holds the field each physical column showed when the kept steps were
  recorded (read at record time when it is `null` or its length differs; `null` whenever both
  stacks are empty). When the new mapping differs, `addressesChangedColumn()` (`stepColumns.ts`)
  tests every step: a meta entry, a removed row's metas or accessor values, a column index map the
  step changed, the column order and trims a structural restore forces back, `fixedColumnsStart`,
  `colHeaders`, and the plugin states through `getStateColumns()`. A column insert or removal always
  fails. A failing step drops **with every step that can only be restored after it**
  (`#dropStepsWhere`: undo stack `[0..i]`, redo stack `[0..j]`), so the stacks keep no hole. When
  the mapping is the same but `columns` is now set, the column insert and removal steps drop anyway:
  `alter()` refuses them. Then `#lastState` becomes the current state, or the lazy check would read
  the new column count as a change made outside any step.

## The plugin contract (`../base/base.ts`)

Optional methods, found by `typeof plugin.captureState === 'function'` once, on the first capture
(`GridStateTracker#getCapturingPlugins()`). Define them on the class: a method added to an instance later
(in `enablePlugin()`) is never called.

- `captureState(previous)` / `restoreState(state)` - state that lives neither in an index map nor in
  cell meta: MergeCells (merges and their physical anchors), Filters (applied conditions),
  NestedHeaders (group membership after moves), CollapsibleColumns (collapsed header groups),
  NestedRows (collapsed parents), CustomBorders (a model version - the borders live in the `borders`
  cell meta, and `restoreState()` rebuilds the model from it), Pagination (the page and the page
  size), Formulas (see `../formulas/AGENTS.md`).
- `restoreState(state, context?)` gets a `PluginRestoreContext` - `{ other, direction, reordered,
  toRestoredIndex }`: the plugin's state on the other side of the step, `'undo'` or `'redo'`, whether
  the replay reset the order, and, with `reordered`, a function that maps a physical index of `other`
  to the restored grid. A plugin uses it to apply only what the step changed, so a change made outside
  any step survives: MergeCells adds and removes only the merges that differ between `other` and
  `state` (and falls back to a full rebuild when `reordered` or when a merge to remove is not where
  it was, or when a merge to put back overlaps a live merge the step did not make) and clears the
  merge keys of the cells `other` covered and `state` does not: by the recorded physical columns (a
  redo of a column move), or, when `reordered`, by `other` mapped to the restored grid through
  `context.toRestoredIndex`. Formulas reads
  the peer rewrites from `other` on undo. No context is passed when the restore puts back a state no
  step changed.
- `getShownRowsTrimmingMaps()` - the row trimming maps whose change only changes which rows are
  shown (NestedRows: `['nestedRows']`, a collapse or an expand). `GridStateTracker#restore()`
  restores the row maps inside `Selection#followRecordsWhile('row', …)`, so the selection moves
  with its rows on undo and redo as it did on the action itself (DEV-509), only when all of these
  hold (`#readShownRowsFollowers()`): no row or column insert or removal was replayed (`forceOrder`
  is `false`), no source shape changed (a NestedRows row move renumbers the rows), and every row
  trimming map the step changed is declared by an enabled plugin, so a batch that also filtered or
  called `trimRows()` keeps the default repair. The scope sits around `#rows.restore()` because that
  is where the index cache updates, before the plugin states; the declaring plugins' states are
  therefore restored FIRST (and again in the usual loop, which changes nothing), so a selection
  listener the follow runs reads the restored state, as after the action itself. Filters does not
  declare its map on purpose: its trim takes rows out of the working set, and a selection naming a
  row that is gone must drop.
- `getStateColumns(state, other)` - the physical columns whose state differs between the two sides
  of a step, for the `columns` check above. `null` or no method means "cannot tell" and the step
  drops, with every older one. Pagination, NestedRows, and CustomBorders answer `[]`; Filters the
  columns whose conditions differ; Formulas `[]` only for a data-only step in physical order;
  MergeCells the physical columns of the merges that differ (each captured merge carries
  `physicalColumns`, since the anchor holds the first one only); NestedHeaders and
  CollapsibleColumns `[]` (the membership changes only with moves, inserts and removals, which fail
  on their own, and the columns a collapse hides are in the hiding maps, checked per column).
- `captureSourceStructure(previous)` / `restoreSourceStructure(state)` - only for a plugin that
  reshapes the source array itself (NestedRows: the tree shape, by reference).

A plugin whose state lives in index maps (hiding, trimming, moves, sort states, resize widths) or in
the settings `alter()` changes needs no adapter - it only has to run its mutators in `runOperation()`.

## Legacy `done()`

`done(wrappedAction, source)` still stacks a custom action with `undo(hot, cb)`/`redo(hot, cb)`. It
runs the old callback protocol (`#undoCustomAction`), including `canUndo`/`canRedo` and the
`ignoreNewActions` flag. Keep it working: it is public API. An action that settles with
`{ wasUndone: false }` or `{ wasRedone: false }` is put back the way a vetoed replay is - with its own
stack hook pair, and with no `afterUndo`/`afterRedo`.

## Cell writes in a step that moves NestedRows rows

- A step on a NestedRows grid can move rows and edit cells. The cell writes are mapped to the restored
  tree shape through the step's `insertRows`/`removeRows` entries and the `metaRows` entries marked
  `movesData`; a plain `metaRows` entry, which `spliceCellsMeta()` records, is a meta-only shift and maps
  nothing. `restoredCells.ts` reads a removal with `movesData` and the insertion **right after it**, of the
  same amount, as one move, with a row inside the moved block mapped to the same offset on the other side.
  A detach records one such pair (`DataManager#moveCellsMeta()`). A row move records one pair per moved row
  (`RowMoveController#captureCellsMeta()`, the order from `getSingleRowMoves()`): all the removals first and
  the insertions after them do not pair, and an `afterRowMove` listener that edits a cell then gets its edit
  undone on another row. The formula text Formulas writes back after a detach depends on it (pinned by
  `__tests__/restoredCells.unit.ts`, `../formulas/__tests__/nestedRowsDetachUndo.unit.js` and
  `../nestedRows/__tests__/treeMoves.unit.js`).
  `toFinalIndex()` also maps the hide and trim flags a structural restore keeps (`readRemovedFlags()`,
  `applyKeptFlags()` in `restore.ts`), so in a step that also inserts or removes rows those flags follow
  the move too.

## Known gaps

- The value maps and the row and column order of a structural step are restored from its snapshot,
  so a size or an order set outside any step after the step (a `manualColumnResize` or
  `manualColumnMove` settings update) is lost on undo. Trims and hides are kept (step 4 of the
  restore above).
- While a Formulas grid is sorted or moved, every step that writes data re-serializes the engine sheet
  (O(cells) time; the unchanged rows share their arrays with the previous snapshot, so the memory
  grows with the rows that changed).
- An accessor function re-created on every render (an inline `data: row => ...` in React) reads as
  another field, so each render drops the steps that address its column. Documented in the undo-redo
  guide's known limitations and in the 18.1 to 19.0 migration guide's "Undo and redo restore a
  recorded state" change.
- A replayed removal that removes a different number of rows or columns than it recorded cannot be
  taken back (`alterRuns()`): its rows are gone. Also in the guide's known limitations.
- A settings update that changes the row count while a transaction that already journaled a change
  is pending (a join host) is folded into that step's "after" state instead of dropping the history.
- Every transaction that joins a host adds its names to the step's `operations` and `sources`, a
  no-op one included (an AutoRowSize `_batchExecutionWithoutHooks()` during a scroll reads as a `'batch'` entry,
  also inside a keyboard move, whose held step it joins through `runBookkeeping()`).
  Only a capture per settle could tell a no-op from a hide, which changes no journal either.

## Testing

- `npm run test:unit --prefix handsontable -- --testPathPattern=undoRedo` (and `operationScope`,
  `dataJournal`, `indexMapperSnapshot`).
- The overlay layer and the step groups are pinned with a fake overlay and no PendingChanges:
  `__tests__/overlayReplay.unit.js`, `__tests__/unrecordedSources.unit.js`, `__tests__/stepGroups.unit.js`
  (its four stack-hook cases pin the `if (!this.hot)` checks of a drop),
  `../../__tests__/core/valueOverlayJournal.unit.js` and `../../dataMap/__tests__/stripOverlayChanges.unit.ts`.
  The plugin's side is in `../pendingChanges/__tests__/`, and in a browser in
  `tests/e2e/pending-changes-undo.spec.ts`.
- `npm run test:e2e --prefix handsontable -- --testPathPattern=plugins/undoRedo`
- Playwright: `tests/e2e/undo-index-transformations.spec.ts` (the headline index-transformation
  cases), `tests/e2e/undo-plugin-state.spec.ts` (one step per plugin action: hiding, trimming,
  freezing, resizing - the drag and the double-click included -, collapsing, borders, comments, pages),
  plus the per-feature `*-undo.spec.ts` files.
- More unit files by topic: `removeRowsAndColumns.unit.js`, `indexTransformations.unit.js` and
  `pluginState.unit.js` (their shared setup is `__tests__/grid.js` - keep it out of a `helpers/`
  folder, which the E2E bundle loads onto `window`; `no-restricted-imports` in `.eslintrc.js` blocks
  its `handsontable/base` import there), plus
  `../formulas/__tests__/undoRedo.unit.js`. More browser specs by topic: `tests/e2e/column-summary-undo.spec.ts`
  and `tests/e2e/autofill-merge-undo.spec.ts`.
- **A closed undo bug gets its case in the file for what it tests**, with the task id in a comment above
  it - never in a file or a test named after the report. **A ColumnSummary case must run in a browser:**
  the summary is calculated on the first visible render, jsdom grids are never visible, and a jsdom
  summary test passes with nothing calculated.

## `fixedColumnsEnd` is a snapshot setting

`GridSettingsSnapshot` holds `fixedColumnsEnd` next to the other frozen counts. `alter('remove_col')` lowers it
(`tableMeta.fixedColumnsEnd -= ...`, a plain property, no `_` alias like `fixedColumnsStart`), so an undo has to
give it back, and the merge-per-field rule applies: a count set by `updateSettings()` outside any step survives.
`stepColumns.ts` also treats a changed count as a step that addresses columns. Pinned by
`__tests__/gridState.unit.js`, `__tests__/removeRowsAndColumns.unit.js` and `tests/e2e/fixed-columns-end-plugins.spec.ts`.
