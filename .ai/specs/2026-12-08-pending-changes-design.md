# PendingChanges plugin: design

Date: 2026-12-08. Status: approved design, before implementation plan.
Background research: AG Grid Batch Editing vs Handsontable DataGrid (AG Grid 34+, Enterprise, Client-Side Row Model only).

## Goal

Let users edit many cells, insert and remove rows and columns, review what changed, then save or discard everything at once. PR 1 matches AG Grid Batch Editing (pending value layer, commit/discard, deferred change events, highlighting, validation gate, one undo step per commit) and also covers rows and columns, which AG Grid does not.

Out of scope for PR 1 (later PRs, "beyond AG Grid"): `dataProvider` support (one `onRowsUpdate` per commit), a built-in "N unsaved changes · Save · Discard" bar, per-feature choice of committed vs pending reads.

## Public API

Consistent with other plugins: everything goes through `hot.getPlugin('pendingChanges')`; method names are verb + noun without the plugin name; hooks are `before`/`after` + verb + noun, registered in the plugin file.

### Option

```js
pendingChanges: true
// same as
pendingChanges: {
  autoStart: true,            // true: every edit is pending until commit(); false: only after start()
  removed: 'strike',          // 'strike' | 'hide': how pending-removed rows and columns look
  blockCommitOnInvalid: true, // commit() refuses while any pending cell has valid === false
  showPrevious: false,        // stage 2: show the committed value of a text-like cell, crossed out
  showImpact: false,          // stage 9: show what the pending changes do to formula cells and `dependsOn` columns
  reapplyViewOnCommit: true,  // stage 3: commit() filters and sorts again, once, when a committed cell is in a filtered or sorted column
}
```

An object update merges into the previous settings: a key left out keeps its value, `undefined` means
"use the default" (a wrapper re-sends unset props on every render, so it must not warn), an invalid value
warns and keeps the previous one, and `pendingChanges: true` resets every key to its default.

### Methods

| Method | Returns | Notes |
|---|---|---|
| `start()` | `void` | Opens a session. No-op when one is open. With `autoStart: true` a session is always open. |
| `commit()` | `boolean` | Writes everything to the data source. `false` when blocked (a change waiting for its validator, invalid cells with `blockCommitOnInvalid`, `beforeCommitChanges` returned `false`) or nothing is pending. Saves an open editor first, while a session is open. |
| `commitAsync()` | `Promise<boolean>` | Saves an open editor, waits for the changes waiting for their validators, then commits as `commit()` does. One promise for calls made during the wait. Rejects with the error of a listener that throws during the commit. Stage 4. |
| `discard()` | `boolean` | Throws pending changes away and restores the display. `false` when a change waits for its validator, `beforeDiscardChanges` returned `false`, or nothing is pending. Closes an open editor without saving, only when it goes ahead. |
| `hasPendingValidations()` | `boolean` | A change waits for its validator, so `commit()` and `discard()` return `false`. Stage 4. |
| `isActive()` | `boolean` | A session is open. |
| `hasChanges()` | `boolean` | Anything pending. |
| `getChanges()` | `PendingChangeSet` | See below. Detached copy. |
| `isCellChanged(row, column)` | `boolean` | Visual indexes. |
| `getCommittedDataAtCell(row, column)` | `unknown` | Visual indexes. The value the data source holds, ignoring the pending layer. |
| `hasChangesOnAnySheet()` | `boolean` | Anything pending on any sheet of the SheetsBar plugin; `hasChanges()` without it. |
| `restoreRows(rows)` | `boolean` | Takes the removal mark off rows, by physical index (as `getChanges().removedRows` lists them), in one undoable operation. `true` when one of them was marked. The rows' earlier edits are pending again; a row inserted and then marked is an inserted row again. |
| `restoreColumns(columns)` | `boolean` | The same for columns. |

The context menu has a "Restore row" and a "Restore column" item (keys `pending_changes_restore_row`, `pending_changes_restore_column`), hidden unless the selection touches a marked row or column the user can see; in `removed: 'hide'` only the API restores. Not in the dropdown menu.

After `commit()` or `discard()` with `autoStart: false`, the session closes; with `autoStart: true` a new one opens right away.

```ts
interface PendingChangeSet {
  cells: Array<{ physicalRow: number; prop: string | number; oldValue: unknown; newValue: unknown; valid: boolean }>;
  insertedCells: Array<{ physicalRow: number; prop: string | number; oldValue: unknown; newValue: unknown; valid: boolean }>;
  insertedRows: number[];     // physical indexes
  removedRows: number[];      // physical indexes
  insertedColumns: number[];  // physical indexes
  removedColumns: number[];   // physical indexes
  affected: Array<{ physicalRow: number; prop: string | number; oldValue: unknown; newValue: unknown }>; // stage 9
}
```

- `cells` holds the changes of cells that existed before the session: an application updates existing records from it.
- `insertedCells` holds the values entered into the inserted rows and columns (`oldValue` is what the insert put there: `null`, or the `dataSchema` default). With `insertedRows` it is what an application creates records from. An invalid one blocks a commit like any pending cell.
- The cells of a removed row or column are in neither list: they are not committed and not checked.
- A row or column inserted and then removed in the same session is in no list.
- Every index is the physical index the row or column has before the commit, in `getChanges()` and in all four commit and discard hooks. `afterChange` is different: its rows are the visual rows of the grid after the commit.

A cell whose pending value equals its committed value again (user typed the old value back) drops out of `cells`.

### Hooks

| Hook | Args | Cancelable |
|---|---|---|
| `afterStartChanges` | – | no. Fires on the first real change of a session, not on `start()` (AG Grid `batchEditingStarted`). |
| `beforeCommitChanges` | `changes` | `false` cancels |
| `afterCommitChanges` | `changes` | no |
| `beforeDiscardChanges` | `changes` | `false` cancels |
| `afterDiscardChanges` | `changes` | no |
| `afterUpdateChanges` | `summary` | no. Fires once per outermost operation that changed what is pending (a cell added, dropped or changed, the inserted and marked rows and columns), never while it stays the same. Carries counts, not the change set: `{ hasChanges, total, cells, insertedCells, insertedRows, removedRows, insertedColumns, removedColumns }` (`PendingChangesSummary`). Fires synchronously in the after-settle phase of the operation (`OperationScope#addAfterSettleListener()`), after UndoRedo recorded the step, so a listener's own edit or commit is a later step. |

While a session is open, `afterChange` is held back. On commit it fires once, with the whole set (source `'pendingChanges.commit'`). On discard it never fires.

The structure hooks are not held back the same way:

| Hook | When it fires |
|---|---|
| `afterCreateRow`, `afterCreateCol` | At once, when the row or column is inserted, as without the plugin. Other plugins keep their state in step with the physical rows through them. A commit does not fire them again, so an application saves new rows from `afterCommitChanges`. |
| `beforeRemoveRow`, `beforeRemoveCol` | When the user removes the row or column (the plugin answers `false` there, after every other listener, so nothing is removed), and again on commit with the source `'pendingChanges.commit'`. An application can veto at either. |
| `afterRemoveRow`, `afterRemoveCol` | Only when rows or columns really go: on commit (`'pendingChanges.commit'`), and on discard for the inserted ones it removes (`'pendingChanges.discard'`). |

`beforeChange`, `beforeCreateRow` etc. and validators run on every action as today, so an app can still reject or rewrite single edits.

### CSS

`htPendingCell` (changed cell), `htPendingRow` (inserted row, cells of an inserted column), `htPendingRemoved` (removed row or column with `removed: 'strike'`). Stage 2 ships `htPendingCell` only; the other two come with stage 5. Classes go away on commit and discard.

A changed cell also holds `span.htPendingMarker` (`aria-hidden`), a 3px `border-inline-start` at the cell's inline-start edge: a border, so forced-colors mode keeps it. With `showPrevious` a text-like cell's value host holds `span.htPendingValue` (a flex box, `width: 100%`) with `del.htPendingPrevious` (`aria-hidden`) and `span.htPendingNew` (the renderer's own nodes, moved), and the cell holds the visually hidden `span.htPendingPreviousMessage`. The `<del>` never wraps, takes at most half the cell and shrinks first, cut with an ellipsis; the new value does not shrink. The box is placed by the cell's `htLeft` / `htCenter` / `htRight` class, not by `text-align`.

Colors come from four theme tokens, added through the four-layer token process in `handsontable-css-dev` (in code only for now; Figma `component/pending-changes/*` and a real `tokens.json` export must follow before release):

| Token | CSS variable | Value |
|---|---|---|
| `pendingCellBackgroundColor` | `--ht-pending-cell-background-color` | the design system's `cell-warning-background`: `#FBE952` at 20% (main, classic) or 30% (horizon), light and dark |
| `pendingCellForegroundColor` | `--ht-pending-cell-foreground-color` | alias of `foregroundColor` |
| `pendingCellMarkerColor` | `--ht-pending-cell-marker-color` | alias of `accentColor` |
| `pendingRemovedForegroundColor` | `--ht-pending-removed-foreground-color` | alias of `foregroundSecondaryColor`, reserved for stage 5 |

The struck old value uses `foregroundSecondaryColor` directly.

**Known contrast issue, awaiting the designer.** WCAG ratios against the pending background:

| Theme | Bar (`accentColor`, needs 3:1) | Old value (`foregroundSecondaryColor`, needs 4.5:1) |
|---|---|---|
| main light | 6.70 | 5.23 |
| main dark | 2.82 | 5.09 |
| horizon light | 2.28 | 4.48 |
| horizon dark | 5.02 | 4.04 |
| classic light | 2.94 | 4.27 |
| classic dark | 5.02 | 4.00 |

The bar fails in main dark, horizon light and classic light; the old value fails in horizon and classic. Colors stay as they are until the designer decides.

### Accessibility

Changed cells get a non-color cue: the marker (a border, kept in forced colors) and, with `ariaTags` on, a description part "unsaved change" (rank `PENDING_CHANGE` in `utils/cellDescription/`); removed rows "Marked for removal" (stage 5). Cell phrases are lowercase (`'unsaved change'`, `'changed from [value]'`), announcements sentence case.

With `showPrevious` the old value is on the **name** channel, not the description: the description channel keeps one shared element per distinct text for the grid's life, so a per-cell "changed from <old>" there would leak one element per old value. The cell holds it as visually hidden text (`span.htPendingPreviousMessage`, starting with a space), and the visible `<del>` is `aria-hidden`, so the old value is heard once and no reader says "deletion". An edited cell with `showPrevious` reads with the name "<new> changed from <old>" and the description "unsaved change".

`commit()` announces "1 change saved" or "[count] changes saved", `discard()` "Changes discarded": polite, through the core announcer, only with `ariaTags` on and only when the call returns `true`, before `afterChange`. A commit refused by `blockCommitOnInvalid` announces "Changes not saved: 1 cell is invalid" or "Changes not saved: [count] cells are invalid" the same way (polite, so an app's own message can replace it). A later polite announcement within 100 ms replaces it.

## Architecture

### Files

`handsontable/src/plugins/pendingChanges/`:

- `pendingChanges.ts`: plugin lifecycle, API, hooks, session, held-back events.
- `pendingStore.ts`: pure data structure, no DOM and no `hot`. Cells keyed by `physicalRow × prop` as `{ committed, pending }`, plus inserted and removed row and column sets. Remaps physical indexes when rows or columns are inserted or removed.
- `decoration.ts`: adds and removes the CSS classes in the cell render path (pattern of `asyncValues/decoration.ts`).
- `types.ts`, `feature.json`, `index.ts`, `AGENTS.md` (+ `CLAUDE.md` symlink), `__tests__/`.

### Core change 1: value overlay in the data layer

The overlay cannot live in `DataMap` alone: the undo journal reads old and new values through `DataSource#getRawAtCellByProp()` (`writeChange()` in `core.ts`), and `getSourceDataAtCell()` reads through `DataSource#getAtPhysicalCell()`, and both bypass `DataMap`. So the seam spans `DataMap` and `DataSource`.

- Core holds one private `CellValueOverlay` (`dataMap/valueOverlay.ts`: `has(physicalRow, prop)`, `get(physicalRow, prop)`, `write(physicalRow, prop, value, committed, source)`, `holdChanges(changes, source)`, `readsCommitted(purpose)`), set with `Core#_setValueOverlay()` and read with `Core#_getValueOverlay()`. The plugin registers it in `enablePlugin()` and removes it in `disablePlugin()`. Addresses are physical rows.
- The overlay is consulted at these primitives, and nowhere else:
  - `DataMap#readCell` (through its raw read): overlay first, then the data source.
  - `DataMap#setAtPhysicalRow`: the write is offered to the overlay after `modifyData`, `valueSetter` and dot notation ran as today; when it takes the write, the data source is not written.
  - `DataMap#getAtColumnForRows`: its fast loop reads the rows directly, so it is off while an overlay is registered and every cell goes through the per-cell read.
  - `DataSource#getAtPhysicalCell` and `DataSource#getRawAtCellByProp`: overlay first. The undo journal reads through the second for a write the overlay took, and marks the entry with `CellDelta#overlay`; an undo inside a session puts the cell back through `restoreCell()` ("Core change 2").
  - `DataSource#setAtCell`: the write is offered to the overlay.
  - `DataSource#getData`: its fast path clones the rows, so it is off while an overlay is registered and the read goes through `getByRange()`, cell by cell.
- Props are normalised by `toOverlayProp()` (`dataSource.ts`) at every one of those sites: a numeric string in an array row becomes its index, so `'1'` and `1` are one cell. An accessor function is its own address, compared by identity.
- `applyChanges()` asks `holdChanges(changes, source)` before it fires `afterChange` (`runAfterChangeUnlessHeld()` in `core.ts`); `true` means the overlay holds the call back and core does not fire it. The plugin answers `true` exactly while a session is open.
- The committed layer is read with `Core#_runWithoutValueOverlay(fn)`, which hides the overlay from every primitive for the duration of `fn` (nested calls count). It replaces the `{ layer: 'committed' }` read option first planned here.
- Without the plugin the cost is one `null` check per read and write.
- `write()` gets the change source of the write: core passes it from `setDataAtCell()` and `setSourceDataAtCell()`, the deferred write after an asynchronous validator included. A new raw write path in core must pass it on. The plugin declines (writes to the data source) the pass-through sources `'ColumnSummary.set'`, `'ColumnSummary.reset'` and `'pendingChanges.bypass'`, and `holdChanges()` answers `false` for them, so their `afterChange` fires at once.
- `'pendingChanges.bypass'` as the change source writes straight to the data source even during a session (AG Grid `setDataValue(..., 'data')`): for server pushes during a long edit.
- A bypass write to a cell that holds a pending value rebases the cell (Marek's decision, 2026-12-08): `PendingStore#rebase()` makes the written value that cell's committed value. The grid keeps showing the pending value, `discard()` returns to the written value, `commit()` writes the pending one, and `getChanges()` reports the written value as `oldValue`. A written value equal to the pending one drops the entry. Only `'pendingChanges.bypass'` rebases; the ColumnSummary sources leave the record alone. The cell is marked changed (`renderMode: 'onChange'` sees neither a new displayed value nor a meta write, and with `showPrevious` the crossed-out value changed).
- The pending value of a rebased cell is validated again when the cell has a validator, in a microtask, with the source `'pendingChanges.revalidate'`, and counts in `hasPendingValidations()` until it answers: a validated bypass `setDataAtCell()` stored the server value's answer on the meta of a cell that commits the pending value.
- No new hook reports the conflict. A bypass through `setDataAtCell()` fires `afterChange` at once; a bypass through `setSourceDataAtCell()` fires `afterSetSourceDataAtCell` only (`setSourceDataAtCell()` never fires `afterChange`). In both, the tuple's old value is the displayed (pending) value, because the old value is read through the overlay. A bypass write is never an undo step; an undo of the user's edit under it takes the cell out of the session, so it shows the server value.
- Features that read committed values call `Core#_runOnCommittedValues(purpose, fn)` (`'sort' | 'filter' | 'summary'`); the overlay answers `readsCommitted(purpose)` (the plugin: always `true`). No overlay: one `null` check. When the answer is `true`, `fn` runs inside `_runWithoutValueOverlay()`, so the fast paths of `getAtColumnForRows` and `getData` are on again. Inside any suspension the overlay is `null`, so a nested call of any purpose reads committed values without asking: the outermost call decides. The features never name the plugin.

### Who reads which layer

- Pending layer (default): renderer, editors, copy/paste, autofill, validators, `getDataAtCell`, `getSourceDataAtCell`, `getData`, `getSourceData`, export.
- Committed layer, only while the plugin is active (AG Grid parity): `columnSorting` / `multiColumnSorting` (the gather, `_getDataAtColumnForRows`, once per sort), `filters` (`_readColumn()` and the value list's `getDataAtCol()`: the condition values and the "filter by value" list), `columnSummary` (`calculate()`, `custom` functions included, and the re-anchor emptiness probe). Each reads through `Core#_runOnCommittedValues()`, and none of them knows PendingChanges. Sort and filter results stay as they are until commit; a user editing a sorted column does not see the row jump.
- A sort or a filter applied during a session uses committed values too (Marek's decision 4): a filter hides and shows rows by their committed values, and the "filter by value" list shows committed values. The public `Filters#getDataMapAtColumn()` returns committed values while values are pending (accepted and documented).
- ColumnSummary writes its results with no suspension, under its own sources (`'ColumnSummary.set'`, `'ColumnSummary.reset'`), which the plugin lets through to the data source, so a result is never a pending change, while the change hooks of a summary write run with the pending layer in force (a listener's write in reply is a pending change).
- Formulas: the engine holds the pending layer, cell for cell. An edit reaches it through the Formulas plugin's own write hooks, so dependents recalculate at once. Values HyperFormula computes stay in the engine: they are not written to the overlay or to the source, and they are not pending changes. Formula text is a pending value like any other. `discard()` writes the committed values of the changed cells back into the engine in one batch; a disable and a `'pendingChanges.bypass'` write under a pending value tell the engine the same way. A sheet switch writes nothing: each sheet keeps its pending values in its engine sheet. Sorting, filtering and ColumnSummary over a formula column therefore use values calculated from pending inputs. Details: `handsontable/src/plugins/pendingChanges/AGENTS.md`, "Formulas (stage 7)".

### Rows and columns

- Inserted: inserted physically through the existing `alter` path and flagged in a registered index map (`pendingChanges.structure`, one per axis). The filler rows and columns of `minRows` / `minSpareRows` / `minCols` / `minSpareCols` are not flagged. A sort or a filter applied during the session leaves an inserted row where it is; the commit filters and sorts it. Discard removes it physically.
- Removed: stays in the data source, flagged in the same map. Its cells are read-only through meta. `removed: 'strike'` draws it struck through (`htPendingRemoved`); `removed: 'hide'` hides it through a hiding map `pendingChanges.removed`. Discard clears the mark; commit removes the row or column for real. Lowering a `min*` option still gives its filler rows and columns back at once.
- A value entered into an inserted row or column is part of it (`insertedCells`), not a `cells` entry.
- Edits made to a row before it was removed stay in the store while it is marked (an undo of the removal shows them again), are never saved, and are dropped by the commit or the discard, also when the row stays.
- A row or column inserted and then removed in the same session is removed by a commit and by a discard.
- Changes made with the source `'pendingChanges.bypass'` insert and remove at once.
- The plugin does not run with `nestedRows` (a hard conflict): NestedRows rewrites its tree without the index mapper hooks the flags follow.

### Commit

0. Save an open editor, as Enter saves it (only while a session is open; with none the save would write the data source). Then, while a change waits for its validator (`hasPendingValidations()`) → return `false`, nothing changes. A validated editor's save starts such a wait, so `commit()` then returns `false` with the value pending; `commitAsync()` is the call for that case.
   - `hasPendingValidations()` reads core's `Core#_getWaitingChangeSets()` (the list ColumnSorting's header sort waits on; a set leaves it in the step that writes it) plus the plugin's own revalidations. API writes count, and a set without a source counts. A pass-through set counts only when it writes a cell that holds a pending value.
   - `commitAsync()` returns `Promise.resolve(false)` while the plugin is disabled. With nothing in flight it runs steps 1 to 7 at once, inside a `new Promise` executor, so a listener that throws rejects the promise. Otherwise it stores one wait (a second call gets the same promise), re-checks on every `postAfterValidate` and at the end of every revalidation, and runs steps 1 to 7 through `Core#_runAfterValidatorAnswer()`, so the commit has an operation of its own, whose undo step takes the edit's step in. An editor open by then (a refused value reopened it) resolves it `false`. A listener that throws there rejects the promise and is logged, never thrown into core's answer loop. A load, a disable and a destroy resolve a waiting promise `false`.
1. The validation gate. With `blockCommitOnInvalid` (read at commit time), any pending cell with `valid === false` → return `false`, nothing changes, session stays open. `beforeCommitChanges` does not fire: a refused commit is not about to happen. The refusal is announced politely ("Changes not saved: 1 cell is invalid" / "Changes not saved: [count] cells are invalid", only with `ariaTags` on). `valid` is the cell meta's answer; a row with no visual position is read from the meta stored for its physical row and column; a cell never validated counts as valid. A value that reached the store through `setSourceDataAtCell()`, which runs no validator, is validated from `afterSetSourceDataAtCell`, so the gate reads an answer for the value it commits.
2. `beforeCommitChanges(changes)`: `false` → return `false`.
3. Rendering is suspended for steps 4 to 6 (`suspendRender()`, with `resumeRender()` in a `finally`), so the flush, the re-filter and the re-sort render once. Not `hot.batch()`: host hooks of the re-filter and the re-sort run inside, and `batch()` does not resume rendering when one of them throws.
4. Inside the `commitChanges` operation: flush overlay values to the data source, remove pending-removed rows and columns (stage 5). The flush runs under `Core#_runWithoutValueOverlay()` (otherwise the writes go straight back into the store) and writes each cell raw, with `DataSource#setAtCell(physicalRow, prop, value, true)`, journaled with `recordCellChange()` the way core's `writeSourceChange()` does. `modifySourceData` still runs. There is no `valueSetter` (the edit ran it before the value reached the store; a second run would apply it twice), no `sourceDataValidator` (an edit never runs it, so a value the grid accepted cannot be refused at commit) and no `afterSetSourceDataAtCell`. Then the session is closed (store cleared, a new session opened with `autoStart`), BEFORE step 5, so a write a listener of the re-filter or the re-sort makes lands in the next session instead of in the store the close clears.
5. Still inside the operation (so with UndoRedo the re-apply joins the commit step), the view is re-applied once on the new data, through the plugins' public API (`getPlugin()`; the views never learn PendingChanges exists). Only with `reapplyViewOnCommit: true` (the default) and when `hasExternalDataSource` does not answer `true` (a server-backed grid filters and sorts on the server); with `false`, rows stay where they are, as after a plain edit.
   - Re-filter, through the `@private` `Filters#_reapplyAppliedConditions()`, when a committed cell is in a column with an APPLIED condition (`_getAppliedConditionColumns()`). It re-runs the applied set only, so a condition added with `addCondition()` and not applied stays unapplied; it never reselects, and keeps the applied set's reference when it applied the same conditions (UndoRedo's `captureState()` compares it by identity).
   - Then re-sort (`sort(getSortConfig())` of the active sorting plugin) when a committed cell is in a sorted column (any column of a multi-column sort), or when the re-filter ran: the sort orders only the rows the filter shows, so a row the re-filter shows again would otherwise keep its unsorted slot.
   - Columns are compared as physical indexes. Nothing else is re-applied: an edit in another column moves no rows. A vetoed re-filter or re-sort does not fail the commit.
   - The selection is kept by record: read as physical rows and columns before, laid again with `selectCells(…, false, false)` after, with no scroll, no `listen()` and no focus change. When the active cell's record is hidden now, the selection is deselected (core drops a selection a trim strands the same way, and AG Grid clears the focus; a neighbour would make the next key act on a record the user never picked). A layer that spans every row keeps spanning; any other layer whose first corner is hidden is dropped, and one whose second corner is hidden shrinks to its first. Nothing re-applied: the selection is untouched.
6. Mark the committed cells changed (`renderMode: 'onChange'`), render, and resume rendering.
7. Announce the save, then fire `afterChange` once, built from the store (one tuple per pending cell, source `'pendingChanges.commit'`), then the structure hooks for stage 5 (`afterCreateRow` / `afterRemoveRow` / `afterCreateCol` / `afterRemoveCol`), then `afterCommitChanges(changes)`. Core's own `afterChange` calls during the session are dropped, not queued. ColumnSummary recalculates on this `afterChange`; the events fire inside the commit's operation, so the refresh is part of the commit's undo step.

Stage 5 additions to these steps:

- Step 1 checks `cells` and `insertedCells`. The cells of removed rows and columns are not checked.
- Step 4 writes every stored cell except those of removed rows and columns, then removes the removed rows, then the removed columns. An application can veto a removal there (`beforeRemoveRow` with the source `'pendingChanges.commit'`).
- A removed row or column the commit cannot remove (a filter or TrimRows trims it, or an application vetoed it) stays in the data, still marked, in the next session, which stays open also with `autoStart: false`. One warning is logged per grid.
- Step 5 also runs when a row was inserted: the filter on any applied condition, the sort on any active sort.
- Step 7 announces only what reached the data: the cells, the inserted rows and columns, and the removals that went ahead. `afterChange` is built after the removals and the re-apply, so its rows are those of the grid as it is then. The structure hooks do not fire again (see "Hooks").
- Return value: `true` only when the commit changed the data. With nothing it can carry out (only removed rows that have no visual index) it returns `false` before `beforeCommitChanges`, and no hook fires. When every removal is vetoed and nothing else is pending it returns `false` and announces nothing; `afterCommitChanges` still fires, because `beforeCommitChanges` did.

Discard re-applies nothing: the committed data never changed.

### Discard

0. While a change waits for its validator (`hasPendingValidations()`) → return `false`, nothing changes: the late value would land after the discard and come back as pending. No `discardAsync()`.
1. `beforeDiscardChanges(changes)`: `false` → return `false`.
2. Close an open editor without saving it. After step 1, so a vetoed discard, or one with nothing pending, keeps what the user is typing.
3. Remove the inserted rows and columns (source `'pendingChanges.discard'`), clear the overlay, unmark the removed ones, write the committed values of the changed cells back into HyperFormula, in one batch (stage 7), clear decorations. The selection stays on its records. An inserted row or column the discard cannot remove (a filter or TrimRows trims it, or an application vetoed it) stays, still new, in the next session, with one warning per grid. The removal runs with undo recording suppressed, and the session's undo and redo steps are removed ("Core change 2").
4. Validate again the restored value of each cell whose pending value was invalid (source `'pendingChanges.revalidate'`): the validator wrote `valid` for the pending value. No render per answer: core's answer repaints the cell. This revalidation is not counted in `hasPendingValidations()`.
5. Render, announce "Changes discarded", then `afterDiscardChanges(changes)`. No change events.

### Core change 2: undo/redo

Three mechanisms in shared code, none of which names the plugin (details: `handsontable/src/plugins/undoRedo/AGENTS.md` and the plugin's `AGENTS.md`, "Undo and redo").

- **The journal records the layer a cell write went to.** A write the overlay took is journaled with `CellDelta#overlay: { heldBefore, heldAfter }` and the values the cell showed; any other write with source values, also one the overlay declined to a cell it holds. A replay acts on that layer: an overlay change goes to `CellValueOverlay#restoreCell()`, a source change to the data source under `UndoRedo.undo` / `UndoRedo.redo`, which the plugin declines and uses to rebase a held cell. With no overlay registered an overlay change is skipped. `afterChange` after a restore lists source cells only.
- **Change sources UndoRedo never records** (`_addUnrecordedSource()`): the plugin adds `'pendingChanges.bypass'`.
- **Step groups in UndoRedo** (`_beginStepGroup()`, `_closeStepGroup()`, `_mergeStepGroup()`, `_dropStepGroup()`): a run of steps that one step can take the place of, or that can be removed.

What the user gets:

- **Inside a session each action is its own undo step.** Undoing a pending edit takes the value out of the session (the cell shows what the data source holds now); redoing it holds the value again. No `afterChange`: nothing was committed.
- **A commit is one step, and undoing it un-commits.** The data source goes back to what it held before the session's first pending change, with nothing pending: flushed cells get their old values, removed rows and columns come back, inserted ones go, the re-filter, the re-sort and the ColumnSummary refresh are taken back with it. Redo commits again. `beforeCommitChanges` and `afterCommitChanges` do not fire; `afterChange` fires at once with the `UndoRedo.*` source, and `afterUndo` / `afterRedo` get the step with its `changeSet`.
- **A discard records nothing and removes the session's steps from both stacks.** It cannot be undone. When it could not remove a row or column the session inserted, the whole history is dropped.
- **A bypass write is never an undo step.** An edit undone after a server push shows the server's value.
- **The group covers the steps recorded while something is pending.** It opens at the first pending change and closes when nothing is pending anymore (the last edit undone, the old value typed back), so a sort made after that is an ordinary step. A redo that makes something pending again goes on with the group of its step.
- **Carried flags are in no step.** A mark a commit could not carry out (or an inserted row a discard could not remove) stays on its record through an undo and a redo of that commit and of older steps. After a commit step is undone or redone, the flags are exactly the carried ones.
- **`batch()`.** A `commit()` inside `batch()` is part of the batch's step (no `changeSet` on it); a pending edit made earlier in the batch is not brought back by its undo. `discard()` inside `batch()`, inside a listener of another action, or inside an undo, a redo or a settings update is refused with a warning and returns `false`.

Known limits:

- Every action made while something is pending (a sort, a resize, a comment) is part of the commit step, and loses its step on discard while its effect stays.
- A legacy `done()` action ends the group's run: on commit the steps under it are not merged; on discard the history is dropped.
- A group cut by `maxHistory` merges what is left; a row inserted by a cut step stays.
- An undone pending edit stays on the redo stack when its session is closed with nothing pending; redoing it then changes nothing.
- After a redo of a commit, a mark a commit listener made during the original commit is not restored.
- The step of a mark or an insert made inside another operation carries no `pending` details.

### Interactions

- `dataProvider`: registered as a hard conflict: the plugin stays off, with a warning, while `dataProvider` is set (any truthy value), and a later `updateSettings({ dataProvider })` turns it off and drops the pending changes. The commit's re-apply still skips while a `hasExternalDataSource` listener answers `true`.
- `loadData`: clears pending changes without events (source data replaced). Under SheetsBar it clears the shown sheet's only.
- `sheetsBar` (decided 2026-12-09): one session per sheet. A switch keeps the departing sheet's session and restores the arriving one exactly (pending values and committed baselines, inserted and marked rows and columns, carried flags, the session state); it never drops pending changes and is never refused for them. `commit()`, `discard()`, `getChanges()`, `hasChanges()`, `isCellChanged()` and the hooks act on the sheet shown; `hasChangesOnAnySheet()` answers for every sheet. The formula engine holds what each sheet would show, so a formula on another sheet reads a hidden sheet's pending values. The switch's load clears the undo history, so the session's step group goes and the values stay pending. A removed sheet drops its session with a warning, a renamed or moved one keeps it, a duplicate starts with a copy of it, `pendingChanges: false` ends every session, and a sheet whose data the host replaced while it was hidden loses its session with a warning.
- `updateData` / `updateSettings({ data })`: with another array, clears pending changes without events and without removing a row, and warns once. With the same array (a framework wrapper sends it on every render) the session is kept.
- A settings update that restarts the index mappers with the data kept (`columns` with no `data`, a `dataSchema` or `{ data, columns }` with another column layout): the inserted and removed rows and columns are kept. When a flagged axis has another length afterwards, the session ends without events and warns once.
- `disablePlugin()` with pending changes: discards them (no events), which removes the inserted rows and columns, and warns once. Destroying the grid leaves the data as it is.
- `nestedRows`: a hard conflict, the plugin stays disabled while it is on.
- `mergeCells`, `trimRows`, `hiddenRows`, `hiddenColumns`, `manualRowMove`, `columnSummary`: covered in tests; the store and the flags key by physical index, so moves and hides do not break them. ColumnSummary's totals count an inserted row once committed and a removed row until it is removed.

## Showing what a change does (beyond AG Grid)

Reference: the 1771 Technologies LyteNyte Grid "Order Manager" demo. An edited cell shows its committed value crossed out next to the new one; a computed cell that depends on it (order value = qty × price) is recalculated from pending values and shows the difference next to its new value (`↑ $40,122`), in the accent color.

### Old value in an edited cell (stage 2)

- Option `pendingChanges.showPrevious: boolean` (default `false`). When on, the decoration renders the committed value, formatted the way the cell's renderer formats it (`formatCellValue()`, read with the overlay suspended so the column's `valueGetter` runs), crossed out (`<del>`) before the new value, inside `htPendingCell`.
- Only cells whose renderer type is text-like show it (`text`, `numeric`, `date`, `time`, `intl-date`, `intl-time`, `intl-datetime`), never `password`. Checkbox, dropdown, autocomplete, select, multiselect, `html`, `handsontable` and custom renderers get the background, the marker and the description only.
- The old value never wraps the cell: it sits with the new value in one flex box (`.htPendingValue`), is cut with an ellipsis, and shrinks into the room the new value leaves, also with `wordWrap` and in a row with an exact height.
- Screen readers get it through the cell's accessible name ("<new> changed from <old>", from visually hidden text), not through the description and not from the `<del>`, which is `aria-hidden` (see Accessibility).

### Impact on dependent cells (stage 9, after Formulas in stage 7)

- Option `pendingChanges.showImpact: boolean` (default `false`). A cell is a *dependent* when:
  - it is a formula cell that HyperFormula reports as depending, directly or not, on a pending cell; or
  - its column declares `dependsOn: Array<string | number>` (column props of the same row, as AsyncValues reads them: a number names the column whose `data` is that number, which for array rows without `columns` is the physical index) and one of those cells in its row is pending. This covers computed columns built with `valueGetter` or a renderer. A bad entry warns once (keyed by column prop and entry).
- A formula dependent's committed value is captured before the first pending write reaches the engine (in `beforeChange`, and in the overlay's `write()` and `restoreCell()` for the paths without it), once per source cell per session; the first value wins. The kept values go once nothing is pending (an undo, a value typed back), and a bypass write drops the kept values of the cell's formula dependents, which the session does not capture again. Values kept for a sheet the engine removed are dropped before the engine reuses its id. A declared dependent's committed value is read on demand with the overlay suspended, never captured (Marek's decision: the committed layer does not move during a session except through a bypass write, after which the server's value is the committed value).
- At most 50,000 formula values are kept per grid, all sheets together; past it one warning is logged. With the SheetsBar plugin each sheet keeps its values in its stash, and a formula on another sheet that reads a pending cell shows the impact when its sheet is shown. A commit or a discard drops the values its session reached.
- Display: class `htPendingImpact`, a dotted marker bar and the description "affected by unsaved changes", no background; in a text-like cell, for numbers, the difference with an arrow (`↑` / `↓`) next to the new value (`span.htPendingImpactDelta`, `htPendingImpactUp` / `htPendingImpactDown`), for non-numbers, the old value crossed out, like `showPrevious`, with the per-cell text on the name channel. Difference formatting uses the cell's own number format. One color for a rise and a fall: `pendingImpactForegroundColor`, an alias of `accentColor`, provisional. A cell that is pending itself is never a dependent.
- `getChanges()` gets `affected: Array<{ physicalRow, prop, oldValue, newValue }>`, by physical row then visual column, always present (`[]` with `showImpact: false`), reported but never written on commit (the dependents recalculate by themselves), handed to the commit and discard hooks with the rest of the change set. Only cells with a visual row and column, and not cells of inserted or marked rows or columns. `afterUpdateChanges` carries no count of it and does not fire for an impact change alone. ColumnSummary cells show no impact; a commit does not re-sort or re-filter for a dependent.
- Not in scope: dependents in other rows for declared columns (only formulas reach across rows), and computed columns without `dependsOn`.

## Errors and edge cases

- `commit()` / `discard()` without pending changes return `false` and fire no hooks.
- A hook handler that throws during commit leaves the data source untouched if it throws before step 3; once step 3 starts, the flush finishes and the error is rethrown after the held-back events.
- Invalid cells are reported through `getChanges()` (`valid` copied from meta) so the app can show which cells block the save.
- A commit the gate refuses fires no hook and announces the refusal. A commit or a discard refused because a change waits for its validator fires no hook and announces nothing; `commit()` may have saved an open editor before it refused (the value is pending, not lost).
- `commitAsync()` never throws: an error of a listener rejects its promise (after a wait it is also logged). It resolves `false` for everything `commit()` refuses, when an editor is open once the validations are done, when `loadData()`, disabling the plugin or destroying the grid ends the wait, and at once while the plugin is disabled. A validator that never answers keeps the promise pending until one of those three; `commit()` returns `false` and `hasPendingValidations()` returns `true` meanwhile.
- `getSourceDataAtCell()` reads through the pending layer; the committed value is `getCommittedDataAtCell()` or the data array itself.
- Known limits of stage 5:
  - Committing or discarding many scattered rows is slower than removing them without the plugin (about 4 s against 2.8 s for 1,000 scattered rows of 100,000): core removes them run by run. It needs a bulk removal in core.
  - An application that builds a new data array on every render loses its pending changes on each render.
  - With `navigableHeaders`, a focused header of a removed or new row or column announces nothing.
  - `RowSelection#removeSelectedRows()` returns `true` when the rows were only marked.
  - `setCellMeta(…, 'readOnly', …)` on a cell of a removed row is overwritten when the mark goes.
  - `afterCommitChanges` gets the change set from before the commit, including rows whose removal was vetoed; `getChanges()` afterwards lists what is still marked.
- Known limits of stage 4:
  - A second `commitAsync()` made between the moment the wait schedules its commit and the commit running commits at once; the first promise then resolves `false` although its changes were committed.
  - Core's write ledger can let an edit overtake a bypass `setDataAtCell()` that still waits for an asynchronous validator, so the server value may never be written.
  - The bypass write's `afterChange` fires before the pending value is validated again: `getChanges().cells[].valid` read in that listener is the server value's answer.
  - A pending value in a trimmed row cannot be validated again (core validates visual cells); it keeps the answer its meta holds.
  - The discard revalidation is not counted in `hasPendingValidations()`.
  - Two writes to one cell in one `setSourceDataAtCell()` call validate the cell twice.
  - A waiting pass-through set is matched to pending cells by visual row, translated when asked.
  - A committed value that was already invalid before a valid edit reads valid after a discard, until it is validated again.

## Testing

- Unit (Jest): `pendingStore` (set, revert to committed drops the entry, index remap on insert/remove, inserted-row edits), DataMap overlay read and write and the `committed` layer, held-back event queue.
- E2E (Playwright, `tests/e2e/`): edit → highlight → commit → `afterChange` once; discard restores values and fires nothing; sort and filter keep committed order until commit; formulas recalculate from pending values and restore on discard; copy/paste and autofill land as pending; `blockCommitOnInvalid`; undo inside a session and one step after commit; rows and columns with both `removed` modes; `autoStart: false` flow; `'pendingChanges.bypass'`.
- Type tests for options, methods and hooks.
- Visual test for the three CSS classes in the main themes.
- Undo and redo: unit suites with a fake overlay and no plugin for the shared code (`valueOverlayJournal`, `stripOverlayChanges`, `undoRedo/__tests__/overlayReplay`, `unrecordedSources`, `stepGroups`), the plugin's suites (`undoInSession`, `commitUndo`, `discardUndo`, `structureCommitUndo`, `undoAcrossSessions`, `stepGroupLifetime`, `carriedFlags`, `suppressedShifts`), and `tests/e2e/pending-changes-undo.spec.ts` with real key presses on the engine legs too.
- Performance: one scenario editing 10k cells then committing, to compare against the base branch; `commit-undo-pending-changes` for the step-group merge and its undo.

## Implementation stages (one PR)

1. `pendingStore` + DataMap overlay + plugin skeleton (cells only, commit, discard, held-back `afterChange`).
2. Decorations, theme tokens, a11y cues, `showPrevious`.
3. Committed reads in sorting, filters, columnSummary.
4. Validation gate, `autoStart: false`, bypass source. `commit()` waits for, or refuses during, validations still in flight: an edit to a cell with an async validator (every `numeric` cell) reaches the store a task later, so a `commit()` in the same task would leave it for the next session (found in the stage 1 demo). Done: the `blockCommitOnInvalid` gate (before `beforeCommitChanges`, polite announcement), `hasPendingValidations()` and `commitAsync()` on core's waiting change sets, `commit()` and `discard()` refusing meanwhile, the open editor saved on commit and cancelled on discard, the discard revalidation, the bypass rebase, and the `autoStart: false` and bypass E2E flows.
5. Rows and columns (both `removed` modes).
6. Undo/redo merge and drop.
7. Formulas.
8. Docs guide, API reference, changelog, wrappers prop types.
9. Impact on dependent cells (`showImpact`, `dependsOn`, `getChanges().affected`). Beyond AG Grid; may ship as a follow-up PR.
