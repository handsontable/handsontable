# PendingChanges – Stage 5 Implementation Plan (rows and columns in the batch)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Inserting and removing rows and columns joins the batch, which AG Grid's batch editing does not cover. A row or column inserted during a session is inserted physically, marked as new, kept where the user put it by sorting and filtering, written on `commit()` and removed by `discard()`. A row or column removed during a session stays in the data source: it is drawn struck through (`removed: 'strike'`, the default) or hidden (`removed: 'hide'`). `commit()` removes it for real, and `discard()` brings it back. `getChanges()` fills `insertedRows`, `removedRows`, `insertedColumns` and `removedColumns`, which are typed but always empty in stages 1 to 4.

**Architecture:** The structure of a session lives in **registered index maps**: one `physicalIndexToValue` map per axis (`pendingChanges.structure`, bit flags `INSERTED` / `REMOVED`) and one `HidingMap` per axis (`pendingChanges.removed`, used by `'hide'`). The index mapper shifts them on every insert and removal, and UndoRedo snapshots them with the other maps, so an undo inside a session restores a mark with no code of ours. The cell store (`PendingStore`, keyed by physical row and prop) follows inserts and removals through the mapper's `indexesInserted` / `indexesRemoved` local hooks, the same hooks `core/recordTracker.ts` uses. A removal is turned into a mark by the plugin's `beforeRemoveRow` / `beforeRemoveCol` listener: it runs last, records the final physical list (NestedRows has widened it by then), and returns `false`, so core removes nothing. Two small core seams: `Core#_getRowsKeptInPlace(purpose)` (asked by ColumnSorting and Filters, answered by the overlay, so neither plugin names PendingChanges) and `Core#_isTrailingFillerRow()` / `_isTrailingFillerColumn()` (so a `minSpareRows` row is not a "new row").

**Tech Stack:** TypeScript, Jest (jsdom) unit tests, Playwright E2E in `tests/e2e/`, the performance harness in `performance-tests/`.

**Spec:** `.ai/specs/2026-12-08-pending-changes-design.md` ("Rows and columns", "Commit", "Discard", "Hooks", "CSS", "Accessibility", "Interactions", "Implementation stages" item 5). Earlier plans: `.ai/plans/2026-12-08-pending-changes-stage-1.md` to `-stage-4.md`.

**Branch and ticket:** `feature/DEV-4370_Pending-Changes`, ClickUp DEV-4370, local only, never pushed. Every commit subject starts with `DEV-4370: `.

**Prerequisite:** stage 4 is committed (`git log --oneline -5` shows the stage 4 documentation commit, "Document the PendingChanges validation gate, commitAsync() and the bypass rebase", or later). The code below assumes stage 4's `commit()` / `discard()` preambles (`#saveOpenEditor()`, `hasPendingValidations()`, the gate, `#cancelOpenEditor()`, `#revalidateDiscarded()`); where this plan shows those methods it shows only the stage 5 part and says where it goes.

---

## Decisions (settled here, each with its reasoning)

### 1. Inserted rows and columns are inserted physically, through `alter()`, and flagged in an index map

As the spec says. Every existing path (the context menu, `alter()`, a paste past the last row, Autofill's row insert) already calls `DataMap#createRow()` / `createCol()`; nothing in core learns a second way to add a row.

- **The flag.** The plugin's `afterCreateRow` / `afterCreateCol` listener sets `INSERTED` on the new physical indexes in `pendingChanges.structure`, while a session is open and the source is not a structure pass-through source (Decision 4). The listener runs inside the `alter()` operation, so UndoRedo records the flag in the insert's own step.
- **Which rows count.** Every row created during a session, whatever its source, **except the filler rows `minRows` / `minSpareRows` append** (`fillsMinimumSize: true`). A paste past the last row creates its rows with the source `'auto'` too (`core.ts`, `applyChanges()`), and those rows hold the pasted pending values, so a discard must remove them; the source cannot tell them from fillers (`handsontable/CLAUDE.md`: "Do not key this on `source === 'auto'`"). The plugin asks the data map, which already tracks the trailing fillers, through a new private `Core#_isTrailingFillerRow(physicalRow)` / `_isTrailingFillerColumn(physicalColumn)`. A filler the user then types into is an ordinary row with pending cells: its edits are cells, and a discard leaves the empty row, exactly as clearing that row does today.
- **Columns** can be inserted only with array rows and no `columns` option (`DataMap#createCol()` throws otherwise). Then a column's prop is its physical index, so the store remaps numeric props on column inserts and removals (Decision 2). With any other data shape no column is ever inserted or removed and the column map stays all zero.
- **The cells of an inserted row or column are part of it** (spec): they go through the overlay like any edit (so the commit's single flush writes them, ColumnSummary keeps its committed total, and the sort and filter keep reading committed values), but `getChanges().cells` leaves them out and `isCellChanged()` answers `false` for them. They are written by `commit()` and reported in its `afterChange` call.

### 2. The store follows inserts and removals through the mapper's local hooks

`PendingStore` gains `insertRows(firstRow, amount)`, `removeRows(physicalRows)`, `insertColumns(firstColumn, amount)` and `removeColumns(physicalColumns)`: each rebuilds the row map once, O(held cells), and touches nothing when the store is empty. The plugin calls them from `indexesInserted` / `indexesRemoved` listeners on both mappers (column ones only while `hot.isColumnModificationAllowed()`).

- **Why the mapper hooks and not `afterCreateRow`:** they fire for every physical insert and removal, including the ones that are not pending (a bypass `alter()`, an UndoRedo replay, `updateData()`'s `fitToLength()`), and they hand over physical indexes. `afterCreateRow` hands a visual index and NestedRows fires it by hand.
- **The first inserted index** is `mode === 'end' ? Math.min(insertedIndexes[0] + 1, countBefore) : insertedIndexes[0]`, the rule `recordTracker.ts` and `columnTracker.ts` already apply. It moves to `translations/indexShift.ts` (`getFirstInsertedIndex()`, `countLowerIndexes()`), and both trackers import it from there (DRY, one rule for three callers).
- The flags in `pendingChanges.structure` and `pendingChanges.removed` need no code: the mapper shifts registered maps itself.

### 3. A removal during a session becomes a mark, in `beforeRemoveRow` / `beforeRemoveCol`

The plugin registers `beforeRemoveRow` and `beforeRemoveCol` at `orderIndex: Number.MAX_SAFE_INTEGER`, so it runs after every other listener. While a session is open and the source is not a pass-through source, it sets `REMOVED` on the final physical list (the hook's third argument, after NestedRows widened a parent to its subtree, `nestedRows.ts:316` at order `-1`), sets the hiding map in `'hide'` mode, closes an editor open on a marked row without saving (as a real removal does), and returns `false`. Core then removes nothing: `DataMap#removeRow()` returns `false`, `alter()`'s group loop skips the selection shift and the `fixedRows*` arithmetic (`core.ts`, `if (!wasRemoved) return;`), and nothing is journaled.

- **An application can still veto** (spec: "`beforeRemoveRow` ... run on every action as today"). A listener that returned `false` before ours makes core pass `false` as the first argument to the rest of the chain (`Hooks#run` threads the return value through `p1`), so our listener sees `index === false` and marks nothing.
- **`beforeAlter` was rejected** as the interception point: it runs before NestedRows widens the list and before the application's `beforeRemoveRow`, so a nested parent would be marked without its children and an application's veto would not be asked.
- **Internal listeners run before ours and see a removal that does not happen.** That is the state every application veto already produces, so those listeners must tolerate it. Two do work there: CustomBorders flushes (harmless) and ColumnSummary sets `alterRowOffset` on its function endpoints and consumes it only in the `after` hook. A vetoed removal leaves that offset behind for the next structural change: Task 7 pins it and fixes it in `columnSummary/endpoints.ts` (a pre-existing bug any veto hits; stage 5 makes vetoes routine). Formulas' `setRemovedHfIndexes()` is stage 7's to check.
- **A row that is both inserted and marked** (the user removes a row they added in this session) keeps both flags. It is drawn struck (or hidden), reported in neither `insertedRows` nor `removedRows`, and removed physically by both `commit()` and `discard()`. Removing it physically at once was the alternative; it would need the list narrowed inside the hook (core's selection and frozen-row arithmetic use the amount the caller named, not the narrowed one), and it would make the mark undo differently from every other mark.
- **Removing an already-marked row** marks nothing new and still returns `false`.

### 4. Pass-through sources for structure

`STRUCTURE_PASS_THROUGH_SOURCES`: `'pendingChanges.commit'`, `'pendingChanges.discard'`, `'UndoRedo.undo'`, `'UndoRedo.redo'`, `'pendingChanges.bypass'`. Their inserts are not flagged and their removals are physical and immediate.

- `commit` / `discard`: the plugin's own physical work.
- `UndoRedo.*`: an undo of an insert made during the session removes the row physically, and the snapshot restore puts the flags back; a redo inserts it again and the snapshot restores `INSERTED`. Flagging in our listener as well would be harmless, but it is the snapshot's job.
- `pendingChanges.bypass`: the application's way to change structure past the session (a server push that adds or deletes a record), as stage 1 made it for values.
- **Not `'auto'`:** a paste past the last row inserts with `'auto'` and its rows are pending (Decision 1). Core never removes rows through `alter(…, 'auto')`; the `min*` lowering goes through `removeSurplusRowsAndCols()`, which is not `alter()` and fires no `beforeRemoveRow`.

### 5. `removed: 'strike'` and `'hide'`

- **`'strike'` (default, Marek's decision):** every cell of a marked row or column gets `htPendingRemoved` and an `aria-hidden` strike line (`span.htPendingStrike`, a 1px `border-block-start` across the middle of the cell, so an empty cell and forced-colors mode keep the cue), and the text is struck and drawn in `--ht-pending-removed-foreground-color`. The row header (or column header) gets the class too. The cells are read-only through meta (Decision 6).
- **`'hide'`:** a `HidingMap` named `pendingChanges.removed` on the axis's mapper, as the spec names it. A hiding map, not a trimming one: hidden rows keep their visual index, so `commit()` can still remove them through `alter()` by visual index, and HiddenRows / HiddenColumns keep working beside it (a row is drawn when no hiding map hides it).
- **Both maps are registered in `enablePlugin()` in both modes.** Registering a map drops the undo history (`handsontable/CLAUDE.md`, the `colWidths` bullet), so a map registered on the first `'hide'` mark would wipe the user's history mid-session. In `'strike'` the hiding map stays all `false`.
- **Switching the option at runtime** (`updateSettings({ pendingChanges: { removed: 'hide' } })`) re-derives the hiding map from the `REMOVED` flags in one `batchExecution()`, inside an unrecorded operation (`runOperation(…, 'auto')`), and repaints every cell. The flags are the truth; the hiding map is a view of them.

### 6. A marked row is read-only through meta, and its earlier edits stay in the store

- **Read-only:** an `afterGetCellMeta` listener sets `readOnly = true` on the meta of a cell in a marked row or column and remembers, per meta object (`WeakMap`), whether `readOnly` was its own property and its value. When the cell is no longer marked (unmark by undo, commit, discard), the next extension puts the original back. Through meta, because the editor, Delete, paste, Autofill and the checkbox toggle all read `readOnly`, and the cell then carries `aria-readonly` and the "read only" description part. Not `setCellMeta()`: that is journaled, survives `updateSettings()` as a user value, and would overwrite a `readOnly` the application set.
- **The fast path:** with no structure flag set and no forced meta left, the listener returns after one boolean check.
- **The edits made to a row before it was marked are kept in the store.** They are left out of `getChanges().cells` and out of the commit (the row is about to go; writing it first would only journal noise), and the cells are drawn struck, not as changed. Dropping them at mark time was the spec's first wording ("Removing a row drops its pending cell edits"); it would make an undo of the mark return the row without the user's edits, because UndoRedo restores the maps, not the store. `discard()` throws them away with everything else: a discard means "back to the committed data", so it never restores a pending edit, of a removed row or any other.

### 7. Structure hooks: `afterCreateRow` fires at once, `afterRemoveRow` only on commit (spec change)

The spec holds back `afterCreateRow`, `afterRemoveRow`, `afterCreateCol` and `afterRemoveCol` until commit. That is not possible for the create hooks and not needed for the remove hooks:

- **`afterCreateRow` / `afterCreateCol` fire at once, as today.** Core fires them from `DataMap#createRow()` / `createCol()`, and twelve plugins keep their state in step with the physical rows through them (MergeCells shifts merges, ColumnSummary endpoints, CustomBorders, Formulas' HyperFormula rows, Filters' and NestedHeaders' columns, CollapsibleColumns, AsyncValues, SheetsBar, AutoRowHeaderSize, NestedRows). The row exists physically from that moment, so holding the hook back from them would corrupt their state, and core cannot tell an application listener from a plugin's. The `commit()` does not fire them again. An application that saves on `afterCreateRow` must save on `afterCommitChanges` while PendingChanges is on (documented in the option's JSDoc and the guide).
- **`afterRemoveRow` / `afterRemoveCol` fire only when rows really go:** on `commit()`, with the source `'pendingChanges.commit'`, once per removal call. A mark fires neither, because nothing was removed.
- **`discard()` fires `beforeRemoveRow` / `afterRemoveRow` (source `'pendingChanges.discard'`) for the inserted rows it removes,** for the same reason as the create hooks: the plugins above must learn that the rows are gone. The spec's "On discard they never fire" holds for `afterChange` only.
- **`beforeRemoveRow` fires twice per committed removal:** at the mark (with the caller's source, e.g. `'ContextMenu.removeRow'`, where an application vetoes) and at the commit (`'pendingChanges.commit'`). A veto at the commit leaves the row in the data, still marked, in the next session (Decision 10).

### 8. `getChanges()` reports pre-commit physical indexes, everywhere

`getChanges()`, `beforeCommitChanges`, `afterCommitChanges`, `beforeDiscardChanges` and `afterDiscardChanges` all describe the data **as it was before the commit**: the physical indexes at which every listed row and column exists, sorted ascending, `insertedRows` and `removedRows` disjoint (a row in both is in neither, Decision 3).

- During a session it is the only frame there is.
- It is the only frame in which every index can be read: an application builds its save payload by reading the inserted records and the ids of the removed ones (`getSourceDataAtRow()`), and after the commit the removed records are gone, so no post-commit index can name them. A mixed object (post-commit inserted rows, pre-commit removed ones) was rejected: one object, two coordinate systems, and the cells' `physicalRow` would need a third rule.
- `afterCommitChanges` receives the same object as `beforeCommitChanges` (it already does). Documented: "the indexes describe the data before the commit; read what you need before calling `commit()` or in `beforeCommitChanges`".
- **`afterChange` is different, on purpose:** it is the "data changed" signal and its rows are visual rows of the grid as it is, so `commit()` builds its tuples **after** the structural flush and the re-apply (`#toAfterChangeTuples()` renumbers each written cell's physical row and numeric prop through the removals, then reads the visual row). Stage 3 built them before the re-apply, which reported a stale visual row for a row the re-sort moved; this fixes that too. The cells of inserted rows and columns are in it; the cells of removed rows are not (they were never written).

### 9. Commit order

Inside `commit()`, after stage 4's preamble (editor save, validations in flight, the gate) and `beforeCommitChanges`, all inside `suspendRender()` / `finally resumeRender()` and one `commitChanges` operation:

1. **Plan the re-apply** (`#planReapply(changeSet)`) and **capture the selection by record** when a removal or a re-apply will run (`#captureSelection()`, physical rows and columns, unchanged from stage 3).
2. **Flush the cells** under `_runWithoutValueOverlay()` (`#flushCells()`): every stored cell except those in a marked row or column, the cells of inserted rows and columns included. The physical indexes are still the pre-commit ones, so the store's keys are valid.
3. **Remove the marked structure**: rows, then columns, each with one `alter('remove_row' | 'remove_col', groups, 1, 'pendingChanges.commit')` over the visual runs of the marked records (several groups go through `alter()`'s by-record path). Rows first: a row removal shifts no column, so the column groups computed after it are still right; the other order is equally right, this one is just fixed. The plugin records what each call really removed from its own `afterRemoveRow` / `afterRemoveCol` listener (`#commitRemovals`, in call order), because an application can still veto one at commit.
4. **Close the session** (`#closeSession({ keepRemoved: true })`): store cleared, `INSERTED` cleared everywhere, and `REMOVED` kept on whatever is still in the data (a record no `alter()` could reach, Decision 10, or one an application vetoed). Before the re-apply, as stage 3 requires, so a listener of the re-filter or the re-sort writes into the next session.
5. **Re-apply the views** (`#runReapply(plan)`), stage 3's rules plus one: an inserted row was kept in place during the session (Decision 11), so when any row was inserted the active filter runs again and then the active sort, as for a committed cell in a filtered or sorted column.
6. **Restore the selection by record** (`#restoreSelection(selection, removals)`): each captured physical index is renumbered through the removal calls in order; a removed record counts as hidden, so stage 3's rules apply unchanged (the active record gone: deselect; a first corner gone: drop the layer; a second corner gone: shrink).
7. **Repaint:** `markAllCellsChanged()` when structure changed (every row below a removal moved), else stage 2's `#markCellsChanged()`; then `render()` and `resumeRender()`.
8. Announce ("N changes saved", N = cells + inserted and removed rows and columns), then `afterChange` (Decision 8), then `afterCommitChanges(changeSet)`.

### 10. A marked record that `alter()` cannot reach stays marked

`alter()` removes by visual index, and a record that a filter or TrimRows **trims** has none (a hidden one keeps it). So a row marked for removal and then filtered out cannot be removed at commit. It **stays in the data, marked, in the next session**, and `commit()` warns once ("N rows marked for removal are filtered out and were not removed. Clear the filter and commit again."). With `autoStart: false` the session stays open while such a mark is left. The same holds for a removal an application vetoes at commit.

- Silently dropping the mark loses the user's intent; refusing the whole commit for one filtered row blocks every other change. Carrying it over loses nothing and is visible as soon as the filter is cleared.
- Widening the list of another removal through `beforeRemoveRow` (the NestedRows trick) was rejected: the other listeners already got the narrower `amount`, and there may be no visible marked row to start from.
- This is the one decision Marek may want to change (Open questions, 1).

### 11. Sort and filter keep inserted rows where the user put them

An inserted row has no committed values (null, or `dataSchema`'s defaults), and sorting and filtering read committed values during a session (stage 3). Left alone, a sort clicked during the session would drop every new row to the bottom (empty cells sort last) and a filter would hide it. The spec says they are kept in place, "left out of the sort".

- **The seam:** `CellValueOverlay#rowsKeptInPlace?(purpose: 'sort' | 'filter'): ReadonlySet<number> | null` and `Core#_getRowsKeptInPlace(purpose)`, which reads the **registered** overlay even inside `_runWithoutValueOverlay()` (where the sort gather runs; which rows stay put is not a value read) and returns `null` for an empty set. The overlay answers the inserted physical rows while a session is open. Same pattern as stage 3's `readsCommitted(purpose)`: ColumnSorting and Filters never name PendingChanges.
- **"Left out of the sort", mechanically:** `ColumnSorting#sortByPresetSortStates()` reads the sequence on screen before it resets to the unsorted cache, sorts as today, and then puts each kept row back at its position in the on-screen sequence (`keepRowsInPlace()` in `columnSorting/utils.ts`, ascending positions, so each splice lands where it was). MultiColumnSorting extends ColumnSorting and inherits it. The kept rows' values still go through the comparator; they are only pulled back. Clearing the sort keeps them in place as well, for the same reason.
- **Filters:** the kept rows are written `false` (not trimmed) next to the pinned fixed rows Filters already keeps (`filters.ts`, the `trimmedRowsState` pass).
- **Removed rows are not kept in place:** they hold committed values and sort and filter as what they are.

### 12. Discard

After stage 4's preamble and `beforeDiscardChanges`, inside `suspendRender()` / `finally resumeRender()` and one `discardChanges` operation (source `'pendingChanges.discard'`):

1. Capture the selection by record when anything was inserted.
2. Remove every `INSERTED` row, then column, physically (`alter(…, 'pendingChanges.discard')`), the inserted-and-marked ones included.
3. Close the session: store cleared, every flag cleared, the hiding maps cleared (the marked rows reappear).
4. Restore the selection by record through those removals.
5. `markAllCellsChanged()` when structure changed, `render()`.
6. Stage 4's revalidation, the announcement, `afterDiscardChanges(changeSet)`.

**The discard is one recorded undo step** (`discardChanges`), not an unrecorded one. Run unrecorded (`'auto'`), UndoRedo would treat the removed rows as a change made outside any step, and undoing an earlier `insert_row` step of the session would then remove whatever record now sits at that index. Recorded, the history stays consistent (undo the discard, then the insert). Stage 6 replaces this by dropping the session's steps.

### 13. Undo inside a session, and what stage 6 inherits

- **Insert:** the `insert_row` step journals the insert and its snapshot holds `INSERTED`. Undo removes the row (an `UndoRedo.undo` removal passes through, Decision 4) and the store drops its cells through the mapper hook; redo inserts it again and the snapshot restores the flag. The cell edits of the row were their own steps and are undone and redone as stage 1 made them.
- **Mark:** the `remove_row` step has an empty journal and a changed snapshot (the two maps), so UndoRedo records it (Assumption 3). Undo restores the maps: the row is unmarked (shown again in `'hide'`), and the edits kept in the store (Decision 6) are back on screen. Its public step reads `actionType: 'remove_row'` with `amount: 0` (`undoRedo/entry.ts` builds the amount from the journal); documented as a stage 6 item.
- **No session state outside what UndoRedo sees.** Every flag is in a registered map and every value goes through the overlay, which the journal reads (stage 1). That is the property stage 6 needs: merging the session's steps into one is a matter of the step list, with no private plugin state to reconcile.

### 14. The UI

- **Context menu.** "Remove row" / "Remove column" call `alter(…, 'ContextMenu.removeRow')`, which our listener turns into a mark: no menu change. "Insert row above / below" and "Insert column" insert a flagged row or column. RowSelection's remove (`'RowSelection.remove'`) marks the same way.
- **Keyboard.** Handsontable has no built-in shortcut that inserts or removes rows or columns (they go through the context menu, which opens with the keyboard as today). Undo and redo (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Y`, `Ctrl/Cmd+Shift+Z`) undo a mark and an insert (Decision 13). Nothing to add; the E2E proves the keyboard path through the context menu.
- **No "Restore row" item and no unmark API in this stage**: undo or `discard()` bring a row back. Open questions, 2.

### 15. Accessibility

**Accessibility plan**
- Surface: cell and header decoration only. No new control, dialog or menu item.
- Pattern: none (no role).
- Names: none. Three description phrases, lowercase like the other cell phrases: `PENDING_CHANGES_CELL_REMOVED` ("marked for removal"), `PENDING_CHANGES_CELL_NEW_ROW` ("new row"), `PENDING_CHANGES_CELL_NEW_COLUMN` ("new column"), in `i18n/constants.ts` and all 22 language files (machine translations, listed for native review in `AGENTS.md`).
- Description: one part at rank `PENDING_CHANGE` (a cell is changed, new, or marked, never two of them: cells of inserted and marked rows are not "changed"). A marked cell also reads "read only" from its meta (`READ_ONLY` rank), so it reads "marked for removal, read only".
- Non-color cues: a marked row has the strike line (a border, so forced colors keep it, and it shows in an empty cell) and struck text; an inserted row or column has the `htPendingRow` background and the 3px marker (`span.htPendingMarker`, the stage 2 element) on its row header, or on its column header (`htPendingMarkerColumn`, `border-block-start`); with no header, on the cell in the first rendered column (or row).
- Keyboard: unchanged (Decision 14). Focus: none moves. A mark that closes an open editor returns the focus to the cell, as a real removal does.
- Announcements: none for a mark or an insert, as today without the plugin (a removal is not announced either). `commit()` and `discard()` announce as before; the count includes rows and columns.
- `'hide'`: a hidden row leaves the accessibility tree like any hidden row; nothing announces it, as for HiddenRows.
- Theme: no new token. `htPendingRow` reuses `pendingCellBackgroundColor` and `pendingCellMarkerColor`; `htPendingRemoved` uses `pendingRemovedForegroundColor`, reserved in stage 2 for this. Its contrast against the default cell background is checked in Task 12 (`foregroundSecondaryColor` passes 4.5:1 on the plain background in all six themes; the open contrast issue is against the pending background, which a marked cell does not have).
- Proof: unit `structureDecoration.unit.js` (classes, strike line, header marker, description, `aria-readonly`), E2E `pending-changes-structure.spec.ts` (accessible description of a marked cell and of a new-row cell, forced colors keep the strike line). `tests/a11y/coverage.mjs` keeps its entry (the axe page is still blocked on the colors).

### 16. Interactions

| Feature | Behaviour | How it is proven |
|---|---|---|
| ColumnSummary | Ranges shift on `afterCreateRow` as today. Totals are committed: an inserted row counts once committed, a marked row until it is removed. Task 7 fixes the offset a vetoed removal leaves. | `structureInteractions.unit.js` |
| MergeCells | A merge shifts on the physical insert as today. A merge over a marked row stays until commit, which shrinks it as a real removal does. A merged cell is drawn by its first cell's row: marked only when that row is. | same |
| NestedRows | A removal of a parent marks its whole subtree (the widened list). Inserts go through NestedRows' own `createRow` path, which may not fire the mapper hooks the store relies on (`recordTracker.ts`: "Code that rewrites the data without these hooks (NestedRows' tree operations) leaves a record on a stale row"). Task 13 tests it; if the store goes stale, the plugin vetoes structural changes under NestedRows during a session with a warning, and that becomes a known limit. | same |
| Filters | Inserted rows are never trimmed during the session (Decision 11). A marked row filters by its committed values; a marked row that is filtered out at commit is carried over (Decision 10). The "filter by value" list shows an inserted row's committed blanks: known limit. | `keptInPlace.unit.js`, E2E |
| ColumnSorting / MultiColumnSorting | Inserted rows keep their place in a sort applied during the session; the commit re-sorts them. | `keptInPlace.unit.js`, E2E |
| HiddenRows / HiddenColumns | Independent hiding maps: a row hidden by the user and unmarked stays hidden. A hidden row can still be marked through the API. | `structureInteractions.unit.js` |
| TrimRows | A trimmed marked row is carried over (Decision 10). An inserted row the application trims through TrimRows during the session cannot be removed by `discard()`: known limit. | same |
| ManualRowMove | Flags are physical; a moved new row keeps its flag and is kept in place where it was moved to. | same |
| `minSpareRows` / `minRows` | Filler rows are never "new" (Decision 1). | same |
| `dataSchema` | An inserted row is built from the schema; its committed values are the schema's defaults, and `commit()` writes the user's values over them. | same |
| Formulas | Stage 7. HyperFormula gets the physical insert at once; a mark is a vetoed removal for it (`setRemovedHfIndexes()` left behind is stage 7's to check). | stage 7 |

### 17. Performance

- **Without the plugin:** two `?.` calls per sort or filter pass (`_getRowsKeptInPlace()`), nothing per cell.
- **With the plugin and no structure in the session:** per painted cell one boolean check in `afterRenderer` and one in `afterGetCellMeta`; per insert or removal one O(1) check in the store hook (empty store returns at once); per sort or filter one `size` check.
- **With structure:** per cell two O(1) map reads; per insert or removal one store rebuild, O(held cells); per sort one O(rows + kept × rows) pass (`keepRowsInPlace()`; the splice is fine for the handful of rows a user inserts by hand, documented).
- Task 17 adds a `structure-pending-changes` scenario (insert and remove 100 rows one at a time on the 100k × 100 grid, with 1,000 held cells) and compares it with the same actions without the plugin.

---

## Assumptions to verify (guessed while planning; check before relying on them)

1. **Our `beforeRemoveRow` listener at `Number.MAX_SAFE_INTEGER` runs after NestedRows (`-1`) and after an application's listener added with the default order**, and receives `false` as its first argument when one of them vetoed. Read from `Hooks#run` (`core/hooks/index.ts`, `p1 = this.#runHandlers(...)` threading `p1`). Task 5, Step 1 has a case for each.
2. **A vetoed `datamap.removeRow()` leaves the selection, `fixedRowsTop` and `fixedRowsBottom` alone** (`core.ts`, the `removeRow` closure returns on `!wasRemoved` before touching them). Task 5 asserts `fixedRowsTop` after a mark of a frozen row.
3. **UndoRedo records a step whose journal is empty and whose snapshot changed only in a `physicalIndexToValue` or hiding map** (`undoRedo/AGENTS.md`: "A transaction with an empty journal and an unchanged snapshot is not recorded"), and its undo restores both maps. Task 11, Step 1. If it records nothing, the snapshot misses plugin-registered maps: stop and report rather than adding a journal entry of the plugin's own, because stage 6 relies on the snapshot carrying every flag.
4. **`observeMapChange()` fires for a value change and for an insert or removal on a `physicalIndexToValue` map.** The plugin invalidates its structure cache from the mapper local hooks too, so a missing insert notification costs nothing; a missing value notification would. Task 4, Step 1 (the undo case reads `getChanges()` after a snapshot restore, which writes the map without our code).
5. **The `indexesInserted` local hook fires before the maps get their slots** (`indexMapper.ts:943-950`), so the plugin cannot write a flag from it; that is why the flag is written in `afterCreateRow`, after `createRow()` finished. Confirmed by reading; Task 4 pins it.
6. **`afterCreateRow`'s visual index resolves to the first new physical row** (`dataMap.ts:597`, `newVisualRowIndex = toVisualRow(physicalRowIndex)`), and a new row is never trimmed (a trimming map's new slots are `false`). If a fixture shows `null` there (TrimRows' `trimRows` set later), the listener flags nothing for it: known limit.
7. **A full render runs the meta extension again after a mark.** Marking writes a `physicalIndexToValue` map, which may not set any of the three cache flags that force a full render (`core.ts`, `onIndexMapperCacheUpdate`). `#refreshMarkedMeta()` therefore sets `this.hot.forceFullRender = true` before `render()`. If that does not clear `metaSyncMemo` (`DynamicCellMetaMod`, cleared on `beforeRender` with `forceFullRender`), add a private `Core#_invalidateMetaExtensions()` delegating to `metaManager.invalidateMetaExtensions()` and call it instead. Task 6, Step 1 (a marked cell's `getCellMeta().readOnly` right after the mark, and after an undo).
8. **`afterGetCellMeta` runs for `getCellMetaTransient()` too**, so paste and Autofill (which read transient meta) see `readOnly`. Task 6 has a paste case.
9. **`selection.refresh()` is not needed when `'hide'` hides the selected row**: core reacts to a hiding-map change as it does for `HiddenRows#hideRows()`. Task 16's hide-mode E2E presses ArrowDown after the mark and checks the active cell is on a shown row.
10. **`alter('remove_col', groups)` with several groups removes the right columns** (it counts by offset, not by record like rows). The marked columns are never widened by a listener, so counting is enough. Task 8, Step 1 removes two non-adjacent columns.
11. **ColumnSorting's `indexesSequenceCache` takes an inserted row at the insert's index in the on-screen sequence**, so clearing the sort with the keep-in-place pass leaves the row where it is. Task 10 checks the clear case; if the row moves, apply `keepRowsInPlace()` only in the sorting branch and document the clear case as a limit.
12. **`unregisterMap(name)` on both mappers** removes the plugin's maps on disable, and registering them in `enablePlugin()` (at init) drops no history a user has (the plugin is enabled before any action). An `updateSettings({ pendingChanges: true })` on a grid that had the plugin off drops the history, as enabling any plugin with a map does; documented.

---

## File map

| File | Change |
|---|---|
| `handsontable/src/translations/indexShift.ts` (create) | `getFirstInsertedIndex()`, `countLowerIndexes()` |
| `handsontable/src/translations/__tests__/indexShift.unit.ts` (create) | the two helpers |
| `handsontable/src/core/recordTracker.ts`, `core/columnTracker.ts` | import the helpers instead of their own copies |
| `handsontable/src/dataMap/valueOverlay.ts` | `KeptInPlacePurpose`, `CellValueOverlay#rowsKeptInPlace?()` |
| `handsontable/src/core.ts`, `core/types.ts` | `_getRowsKeptInPlace()`, `_isTrailingFillerRow()`, `_isTrailingFillerColumn()` |
| `handsontable/src/__tests__/core/valueOverlay*.unit.js` | the seam (existing suite, one new `describe`) |
| `handsontable/src/plugins/columnSorting/utils.ts`, `columnSorting.ts` | `keepRowsInPlace()`, used in `sortByPresetSortStates()` |
| `handsontable/src/plugins/filters/filters.ts` | kept rows are never trimmed |
| `handsontable/src/plugins/columnSummary/endpoints.ts` | clear the alter offsets before a structural change (only if Task 7, Step 1 is red) |
| `handsontable/src/plugins/pendingChanges/pendingStore.ts` | `insertRows()`, `removeRows()`, `insertColumns()`, `removeColumns()` |
| `handsontable/src/plugins/pendingChanges/structure.ts` (create) | flags, `StructureState` (the maps, the cache, the queries) |
| `handsontable/src/plugins/pendingChanges/pendingChanges.ts` | listeners, marks, read-only meta, `getChanges()`, `hasChanges()`, commit and discard structure, kept rows |
| `handsontable/src/plugins/pendingChanges/decoration.ts` | `decorateStructureCell()`, `decorateStructureHeader()`, undecorate the new classes |
| `handsontable/src/styles/components/plugins/_pending-changes.scss` | `htPendingRow`, `htPendingRemoved`, `htPendingStrike`, `htPendingMarkerColumn` |
| `handsontable/src/i18n/constants.ts`, `i18n/languages/*.ts` (22) | three phrases |
| `handsontable/src/plugins/pendingChanges/__tests__/` (create) | `pendingStore.unit.js` (extend), `storeFollowsStructure.unit.js`, `structureState.unit.js`, `removalMarks.unit.js`, `markedReadOnly.unit.js`, `commitStructure.unit.js`, `discardStructure.unit.js`, `keptInPlace.unit.js`, `structureUndo.unit.js`, `structureDecoration.unit.js`, `structureInteractions.unit.js` |
| `handsontable/src/plugins/columnSummary/__tests__/vetoedRemoval.unit.js` (create) | the offset |
| `handsontable/src/plugins/pendingChanges/__tests__/pendingChanges.types.ts` | `getChanges()` fields used |
| `tests/fixtures/demo/pending-changes-structure.html` (create) | array grid, context menu, `?removed=` |
| `tests/fixtures/pages/PendingChangesStructurePage.ts` (create) | page object |
| `tests/e2e/pending-changes-structure.spec.ts` (create) | the user-visible flows |
| `performance-tests/scenarios/structure-pending-changes/` (create) | the `alter` scenario |
| `examples/next/visual-tests/js/demo/src/demos/pendingChanges/`, `visual-tests/tests/js-only/pending-changes/` | one capture of a marked and an inserted row |
| `handsontable/src/plugins/pendingChanges/AGENTS.md`, `columnSorting/AGENTS.md`, `filters/AGENTS.md`, `columnSummary/AGENTS.md`, `dataMap/metaManager/metaSchema.ts`, `.ai/specs/2026-12-08-pending-changes-design.md` | docs |

---

### Task 0: Environment and baseline

- [ ] **Step 1: Node 22 + pnpm** (as in stage 1, Task 0)

```bash
cd /Users/marekmartuszewski/Sites/handsontable2
nvm use 22 || nvm install 22
corepack enable && corepack prepare pnpm@10.30.2 --activate
pnpm install
```

- [ ] **Step 2: Stages 1 to 4 are green**

```bash
git log --oneline -5
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'
npm run test:unit --prefix handsontable -- --testPathPattern='columnSorting'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/filters'
npm run test:unit --prefix handsontable -- --testPathPattern='columnSummary'
npm run test:unit --prefix handsontable -- --testPathPattern='undoRedo'
```
Expected: PASS. Note any red test with its name: a test red before this stage is not this stage's. If anything in `pendingChanges` is red, stop and report.

---

### Task 1: The store moves with inserts and removals

**Files:** `handsontable/src/translations/indexShift.ts` (create), `translations/__tests__/indexShift.unit.ts` (create), `core/recordTracker.ts`, `core/columnTracker.ts`, `plugins/pendingChanges/pendingStore.ts`, `plugins/pendingChanges/__tests__/pendingStore.unit.js`.

- [ ] **Step 1: Write the failing tests**

`translations/__tests__/indexShift.unit.ts`:

```ts
import { countLowerIndexes, getFirstInsertedIndex } from '../indexShift';

describe('indexShift', () => {
  it('getFirstInsertedIndex() takes the first index for `start`', () => {
    expect(getFirstInsertedIndex([3, 4], 'start', 10)).toBe(3);
  });

  it('getFirstInsertedIndex() takes the next index for `end`, never past the old count', () => {
    expect(getFirstInsertedIndex([3, 4], 'end', 10)).toBe(4);
    expect(getFirstInsertedIndex([10, 11], 'end', 10)).toBe(10);
  });

  it('countLowerIndexes() counts the sorted indexes below a value', () => {
    expect(countLowerIndexes([1, 4, 6], 0)).toBe(0);
    expect(countLowerIndexes([1, 4, 6], 4)).toBe(1);
    expect(countLowerIndexes([1, 4, 6], 7)).toBe(3);
  });
});
```

Append to `pendingStore.unit.js`, inside the top-level `describe`:

```js
  describe('structure', () => {
    function filled() {
      const store = new PendingStore();

      store.set(0, 'a', 'a0', 'A0');
      store.set(2, 'a', 'a2', 'A2');
      store.set(2, 1, 'b2', 'B2');
      store.set(5, 0, 'c5', 'C5');

      return store;
    }

    it('insertRows() moves the rows at and after the first inserted row', () => {
      const store = filled();

      store.insertRows(2, 3);

      expect(store.entries().map(({ physicalRow, prop }) => [physicalRow, prop]))
        .toEqual([[0, 'a'], [5, 'a'], [5, 1], [8, 0]]);
      expect(store.size).toBe(4);
    });

    it('removeRows() drops the removed rows and moves the later ones up', () => {
      const store = filled();

      store.removeRows([2, 3]);

      expect(store.entries().map(({ physicalRow, prop }) => [physicalRow, prop])).toEqual([[0, 'a'], [3, 0]]);
      expect(store.size).toBe(2);
    });

    it('insertColumns() moves numeric props only', () => {
      const store = filled();

      store.insertColumns(0, 2);

      expect(store.entries().map(({ physicalRow, prop }) => [physicalRow, prop]))
        .toEqual([[0, 'a'], [2, 'a'], [2, 3], [5, 2]]);
    });

    it('removeColumns() drops the removed numeric props and moves the later ones', () => {
      const store = filled();

      store.removeColumns([0]);

      expect(store.entries().map(({ physicalRow, prop }) => [physicalRow, prop]))
        .toEqual([[0, 'a'], [2, 'a'], [2, 0]]);
      expect(store.size).toBe(3);
    });

    it('keeps the committed and pending values of a moved cell', () => {
      const store = filled();

      store.insertRows(0, 1);

      expect(store.getCommitted(3, 1)).toBe('b2');
      expect(store.get(3, 1)).toBe('B2');
    });

    it('does nothing on an empty store or a zero amount', () => {
      const store = new PendingStore();

      store.insertRows(0, 5);
      store.removeRows([0]);
      expect(store.size).toBe(0);

      const other = filled();

      other.insertRows(0, 0);
      expect(other.size).toBe(4);
    });
  });
```

- [ ] **Step 2: Run them, expect FAIL**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='translations/__tests__/indexShift'
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/pendingStore'
```
Expected: FAIL (`Cannot find module '../indexShift'`, `store.insertRows is not a function`).

- [ ] **Step 3: Implement**

`translations/indexShift.ts`:

```ts
/**
 * Returns the first physical index a block of inserted indexes takes. The index mapper hands its
 * `indexesInserted` listeners the indexes it inserted and the mode: `end` puts the block one index
 * after the first of them, never past the count from before the insert.
 *
 * @param {number[]} insertedIndexes The physical indexes the index mapper inserted, ascending.
 * @param {'start'|'end'} mode Where the block goes.
 * @param {number} countBefore The number of indexes before the insert.
 * @returns {number}
 */
export function getFirstInsertedIndex(
  insertedIndexes: number[], mode: 'start' | 'end', countBefore: number,
): number {
  return mode === 'end' ? Math.min(insertedIndexes[0] + 1, countBefore) : insertedIndexes[0];
}

/**
 * Returns how many items of an ascending list are lower than a value (binary search).
 *
 * @param {number[]} sorted The list, ascending.
 * @param {number} value The value.
 * @returns {number}
 */
export function countLowerIndexes(sorted: number[], value: number): number {
  let low = 0;
  let high = sorted.length;

  while (low < high) {
    const middle = Math.floor((low + high) / 2);

    if (sorted[middle] < value) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  return low;
}
```

In `core/recordTracker.ts`, delete the local `countLower()` and import `countLowerIndexes` and `getFirstInsertedIndex`; replace the `firstRow` line of `onIndexesInserted` with `const firstRow = getFirstInsertedIndex(insertedIndexes, mode, rowsBefore);` and `countLower(` with `countLowerIndexes(`. Do the same in `core/columnTracker.ts` (read it first; it mirrors the row tracker).

In `pendingStore.ts`, import `countLowerIndexes` from `'../../translations/indexShift'` and add after `clear()`:

```ts
  /**
   * Moves the cells of the rows at and after `firstRow` down by `amount`: that many rows were inserted
   * there. O(held cells); nothing when the store is empty.
   *
   * @param {number} firstRow The first inserted physical row.
   * @param {number} amount The number of inserted rows.
   */
  insertRows(firstRow: number, amount: number): void {
    if (amount > 0 && this.#size > 0) {
      this.#remapRows(row => (row >= firstRow ? row + amount : row));
    }
  }

  /**
   * Drops the cells of the removed rows and moves the cells of the later rows up.
   *
   * @param {number[]} physicalRows The removed physical rows, before the removal.
   */
  removeRows(physicalRows: number[]): void {
    if (physicalRows.length > 0 && this.#size > 0) {
      const sorted = Array.from(new Set(physicalRows)).sort((a, b) => a - b);

      this.#remapRows((row) => {
        const lower = countLowerIndexes(sorted, row);

        return sorted[lower] === row ? null : row - lower;
      });
    }
  }

  /**
   * Moves the cells of the numeric props at and after `firstColumn` by `amount`. A numeric prop of
   * array rows is the physical column index; other props never move.
   *
   * @param {number} firstColumn The first inserted physical column.
   * @param {number} amount The number of inserted columns.
   */
  insertColumns(firstColumn: number, amount: number): void {
    if (amount > 0 && this.#size > 0) {
      this.#remapProps(column => (column >= firstColumn ? column + amount : column));
    }
  }

  /**
   * Drops the cells of the removed numeric props and moves the later ones.
   *
   * @param {number[]} physicalColumns The removed physical columns, before the removal.
   */
  removeColumns(physicalColumns: number[]): void {
    if (physicalColumns.length > 0 && this.#size > 0) {
      const sorted = Array.from(new Set(physicalColumns)).sort((a, b) => a - b);

      this.#remapProps((column) => {
        const lower = countLowerIndexes(sorted, column);

        return sorted[lower] === column ? null : column - lower;
      });
    }
  }

  /**
   * Rebuilds the row map with every row moved by `toRow`, dropping the rows it maps to `null`.
   *
   * @param {Function} toRow Maps an old physical row to the new one, or `null`.
   */
  #remapRows(toRow: (row: number) => number | null) {
    const rows = new Map<number, Map<CellProp, CellRecord>>();
    let size = 0;

    this.#rows.forEach((cells, row) => {
      const target = toRow(row);

      if (target !== null) {
        rows.set(target, cells);
        size += cells.size;
      }
    });

    this.#rows = rows;
    this.#size = size;
  }

  /**
   * Rebuilds every row's cells with each numeric prop moved by `toColumn`, in write order, dropping the
   * props it maps to `null`. Non-numeric props keep their place.
   *
   * @param {Function} toColumn Maps an old physical column to the new one, or `null`.
   */
  #remapProps(toColumn: (column: number) => number | null) {
    let size = 0;

    this.#rows.forEach((cells, row) => {
      const moved = new Map<CellProp, CellRecord>();

      cells.forEach((record, prop) => {
        const target = typeof prop === 'number' ? toColumn(prop) : prop;

        if (target !== null) {
          moved.set(target, record);
        }
      });

      if (moved.size === 0) {
        this.#rows.delete(row);
      } else {
        this.#rows.set(row, moved);
        size += moved.size;
      }
    });

    this.#size = size;
  }
```

`#rows` becomes `let`-assignable: it is a private field initialised with `new Map()`, so assigning it is allowed as is.

- [ ] **Step 4: Run, expect PASS**, plus the trackers' own suites:

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='translations/__tests__/indexShift'
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/pendingStore'
npm run test:unit --prefix handsontable -- --testPathPattern='recordTracker'
npm run test:unit --prefix handsontable -- --testPathPattern='columnTracker'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/translations/indexShift.ts handsontable/src/translations/__tests__/indexShift.unit.ts \
  handsontable/src/core/recordTracker.ts handsontable/src/core/columnTracker.ts \
  handsontable/src/plugins/pendingChanges/pendingStore.ts handsontable/src/plugins/pendingChanges/__tests__/pendingStore.unit.js
git commit -m "DEV-4370: Let the PendingChanges store follow inserted and removed rows and columns"
```

---

### Task 2: The plugin keeps the store on its records

**Files:** `plugins/pendingChanges/pendingChanges.ts`, `__tests__/storeFollowsStructure.unit.js` (create).

- [ ] **Step 1: Write the failing test** (`storeFollowsStructure.unit.js`, the scaffolding of `commitDiscard.unit.js`: `registerPlugin(PendingChanges)`, a container, `createGrid(settings)` with `pendingChanges: true` and `TEST_LICENSE_KEY`):

```js
  it('a pending value stays on its record when a row is inserted above it past the session', () => {
    const data = [['a'], ['b'], ['c']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 0, 'B');
    hot.alter('insert_row_above', 0, 2, 'pendingChanges.bypass');

    expect(hot.getDataAtCell(3, 0)).toBe('B');
    expect(plugin.getChanges().cells).toEqual([
      { physicalRow: 3, prop: 0, oldValue: 'b', newValue: 'B', valid: true },
    ]);
  });

  it('a pending value of a removed row is dropped, and the later ones move up', () => {
    const hot = createGrid({ data: [['a'], ['b'], ['c']] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'A');
    hot.setDataAtCell(2, 0, 'C');
    hot.alter('remove_row', 0, 1, 'pendingChanges.bypass');

    expect(plugin.getChanges().cells.map(({ physicalRow, newValue }) => [physicalRow, newValue])).toEqual([[1, 'C']]);
    expect(hot.getDataAtCell(1, 0)).toBe('C');
  });

  it('a pending value of array data follows its column when a column is inserted before it', () => {
    const hot = createGrid({ data: [['a', 'b']] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 1, 'B');
    hot.alter('insert_col_start', 0, 1, 'pendingChanges.bypass');

    expect(hot.getDataAtCell(0, 2)).toBe('B');
    expect(plugin.getChanges().cells[0].prop).toBe(2);
  });

  it('an object-data prop never moves', () => {
    const hot = createGrid({ data: [{ name: 'a' }, { name: 'b' }], columns: [{ data: 'name' }] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 0, 'B');
    hot.alter('insert_row_above', 0, 1, 'pendingChanges.bypass');

    expect(plugin.getChanges().cells.map(({ physicalRow, prop }) => [physicalRow, prop])).toEqual([[2, 'name']]);
  });

  it('stops following the mappers when disabled', () => {
    const hot = createGrid({ data: [['a'], ['b']] });

    hot.updateSettings({ pendingChanges: false });

    expect(() => hot.alter('insert_row_above', 0, 1)).not.toThrow();
  });
```

The bypass source keeps these cases independent of Task 5 (marks) and Task 4 (flags).

- [ ] **Step 2: Run, expect FAIL** (the value stays at physical row 1):

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/storeFollowsStructure'
```

- [ ] **Step 3: Implement.** In `pendingChanges.ts` import `getFirstInsertedIndex` from `'../../translations/indexShift'`. In `enablePlugin()`, after `_setValueOverlay()`:

```ts
    this.hot.rowIndexMapper.addLocalHook('indexesInserted', this.#onRowIndexesInserted);
    this.hot.rowIndexMapper.addLocalHook('indexesRemoved', this.#onRowIndexesRemoved);
    this.hot.columnIndexMapper.addLocalHook('indexesInserted', this.#onColumnIndexesInserted);
    this.hot.columnIndexMapper.addLocalHook('indexesRemoved', this.#onColumnIndexesRemoved);
```

In `disablePlugin()`, after `super.disablePlugin()`, the four matching `removeLocalHook()` calls. Listeners (after `#onAfterLoadData`):

```ts
  /**
   * Moves the pending values of the rows after an insert with their records. The mapper fires this for every
   * physical insert, pending or not (a bypass, an UndoRedo replay).
   *
   * @param {number[]} insertedIndexes The physical indexes the row index mapper inserted.
   * @param {'start'|'end'} [mode] Where the rows go.
   */
  #onRowIndexesInserted = (insertedIndexes: number[], mode: 'start' | 'end' = 'start') => {
    const countBefore = this.hot.rowIndexMapper.getNumberOfIndexes() - insertedIndexes.length;

    this.#store.insertRows(getFirstInsertedIndex(insertedIndexes, mode, countBefore), insertedIndexes.length);
  };

  /**
   * Drops the pending values of removed rows and moves the later ones up.
   *
   * @param {number[]} removedIndexes The physical rows the row index mapper removed.
   */
  #onRowIndexesRemoved = (removedIndexes: number[]) => {
    this.#store.removeRows(removedIndexes);
  };

  /**
   * Moves the pending values of array data after a column insert. Only array rows with no `columns`
   * option can gain a column, and there a numeric prop is the physical column.
   *
   * @param {number[]} insertedIndexes The physical indexes the column index mapper inserted.
   * @param {'start'|'end'} [mode] Where the columns go.
   */
  #onColumnIndexesInserted = (insertedIndexes: number[], mode: 'start' | 'end' = 'start') => {
    if (this.hot.isColumnModificationAllowed()) {
      const countBefore = this.hot.columnIndexMapper.getNumberOfIndexes() - insertedIndexes.length;

      this.#store.insertColumns(getFirstInsertedIndex(insertedIndexes, mode, countBefore), insertedIndexes.length);
    }
  };

  /**
   * Drops the pending values of removed columns of array data and moves the later ones.
   *
   * @param {number[]} removedIndexes The physical columns the column index mapper removed.
   */
  #onColumnIndexesRemoved = (removedIndexes: number[]) => {
    if (this.hot.isColumnModificationAllowed()) {
      this.#store.removeColumns(removedIndexes);
    }
  };
```

- [ ] **Step 4: Run, expect PASS**, then the whole plugin suite:

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/storeFollowsStructure'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/plugins/pendingChanges/__tests__/storeFollowsStructure.unit.js
git commit -m "DEV-4370: Keep pending values on their records across row and column inserts and removals"
```

---

### Task 3: Core seams – rows kept in place, filler rows

**Files:** `dataMap/valueOverlay.ts`, `core.ts`, `core/types.ts`, the existing `src/__tests__/core/valueOverlay*.unit.js` suite (find it with `ls handsontable/src/__tests__/core | grep -i overlay`; add a `describe` there).

- [ ] **Step 1: Write the failing tests** (in the overlay suite; it already builds a grid with a hand-made overlay object, reuse its helper):

```js
  describe('_getRowsKeptInPlace()', () => {
    it('answers null with no overlay', () => {
      const hot = createGrid();

      expect(hot._getRowsKeptInPlace('sort')).toBe(null);
    });

    it('answers null for an overlay that keeps no rows, or an empty set', () => {
      const hot = createGrid();

      hot._setValueOverlay({ ...noopOverlay() });
      expect(hot._getRowsKeptInPlace('filter')).toBe(null);

      hot._setValueOverlay({ ...noopOverlay(), rowsKeptInPlace: () => new Set() });
      expect(hot._getRowsKeptInPlace('filter')).toBe(null);
    });

    it('asks the registered overlay with the purpose, also while it is suspended', () => {
      const hot = createGrid();
      const rowsKeptInPlace = jest.fn(() => new Set([2]));

      hot._setValueOverlay({ ...noopOverlay(), rowsKeptInPlace });

      expect(hot._runWithoutValueOverlay(() => hot._getRowsKeptInPlace('sort'))).toEqual(new Set([2]));
      expect(rowsKeptInPlace).toHaveBeenCalledWith('sort');
    });
  });

  describe('_isTrailingFillerRow()', () => {
    it('answers true for a row minSpareRows appended, false for a data row and a pasted one', () => {
      const hot = createGrid({ data: [['a'], ['b']], minSpareRows: 1 });

      expect(hot._isTrailingFillerRow(2)).toBe(true);
      expect(hot._isTrailingFillerRow(1)).toBe(false);

      hot.populateFromArray(3, 0, [['x']]);

      expect(hot._isTrailingFillerRow(3)).toBe(false);
    });
  });
```

`noopOverlay()` is a helper returning `{ has: () => false, get: () => undefined, write: () => false, holdChanges: () => false, readsCommitted: () => false }`; add it if the suite has none.

- [ ] **Step 2: Run, expect FAIL** (`_getRowsKeptInPlace is not a function`):

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'
```

- [ ] **Step 3: Implement.** `valueOverlay.ts`, after `CommittedReadPurpose`:

```ts
/**
 * A feature that reorders or hides rows by their values: the sort and the filter. An overlay can keep rows
 * out of it (`CellValueOverlay#rowsKeptInPlace()`), asked through `Core#_getRowsKeptInPlace()`.
 */
export type KeptInPlacePurpose = 'sort' | 'filter';
```

and in the interface, after `readsCommitted()`:

```ts
  /**
   * Returns the physical rows a sort or a filter must leave where they are. PendingChanges keeps the rows
   * inserted during a session there: they have no committed values yet, so a sort would drop them to the
   * bottom and a filter would hide them. Asked once per sort or filter pass. An overlay that keeps no rows
   * in place leaves it out.
   *
   * @param {string} purpose `'sort'` or `'filter'`.
   * @returns {Set<number>|null} Physical rows, or `null`.
   */
  rowsKeptInPlace?(purpose: KeptInPlacePurpose): ReadonlySet<number> | null;
```

`core.ts`, after `_runOnCommittedValues`:

```ts
  /**
   * Returns the physical rows the registered cell value layer keeps out of a sort or a filter, or `null`
   * when there are none. Reads the registered layer even inside `_runWithoutValueOverlay()`: the sort gather
   * runs there, and which rows stay where they are is not a value read. With no layer: one `null` check.
   *
   * @private
   * @param {string} purpose `'sort'` or `'filter'`.
   * @returns {Set<number>|null}
   */
  this._getRowsKeptInPlace = function(purpose: KeptInPlacePurpose): ReadonlySet<number> | null {
    const kept = valueOverlay?.rowsKeptInPlace?.(purpose) ?? null;

    return kept !== null && kept.size > 0 ? kept : null;
  };

  /**
   * Checks whether a physical row is one of the filler rows `minRows` / `minSpareRows` appended at the end
   * of the data (`DataMap#isTrailingFillerRow`). A row a paste or an edit past the last row created is not.
   *
   * @private
   * @param {number} physicalRow The physical row index.
   * @returns {boolean}
   */
  this._isTrailingFillerRow = function(physicalRow: number): boolean {
    return datamap.isTrailingFillerRow(physicalRow);
  };

  /**
   * The column counterpart of `_isTrailingFillerRow()` (`minCols` / `minSpareCols`).
   *
   * @private
   * @param {number} physicalColumn The physical column index.
   * @returns {boolean}
   */
  this._isTrailingFillerColumn = function(physicalColumn: number): boolean {
    return datamap.isTrailingFillerColumn(physicalColumn);
  };
```

`core/types.ts`, next to `_runOnCommittedValues`:

```ts
  _getRowsKeptInPlace(purpose: KeptInPlacePurpose): ReadonlySet<number> | null;
  _isTrailingFillerRow(physicalRow: number): boolean;
  _isTrailingFillerColumn(physicalColumn: number): boolean;
```

(import `KeptInPlacePurpose` beside `CommittedReadPurpose`).

- [ ] **Step 4: Run, expect PASS**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/dataMap/valueOverlay.ts handsontable/src/core.ts handsontable/src/core/types.ts handsontable/src/__tests__/core
git commit -m "DEV-4370: Add the kept-in-place and filler-row seams for pending structure"
```

---

### Task 4: Structure state – inserted rows and columns

**Files:** `plugins/pendingChanges/structure.ts` (create), `pendingChanges.ts`, `__tests__/structureState.unit.js` (create).

- [ ] **Step 1: Write the failing tests** (`structureState.unit.js`, same scaffolding, `data: [['a', 'b'], ['c', 'd'], ['e', 'f']]`):

```js
  it('an inserted row is reported by physical index, and its cells are part of it', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 1, 1);
    hot.setDataAtCell(1, 0, 'new');
    hot.setDataAtCell(0, 0, 'A');

    expect(plugin.getChanges()).toEqual({
      cells: [{ physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'A', valid: true }],
      insertedRows: [1],
      removedRows: [],
      insertedColumns: [],
      removedColumns: [],
    });
    expect(plugin.isCellChanged(1, 0)).toBe(false);
    expect(plugin.hasChanges()).toBe(true);
  });

  it('an inserted row moves with a later insert above it', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 2, 1);
    hot.alter('insert_row_above', 0, 1, 'pendingChanges.bypass');

    expect(plugin.getChanges().insertedRows).toEqual([3]);
  });

  it('an inserted column is reported, and its cells are part of it', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_col_end', 1, 1);
    hot.setDataAtCell(0, 2, 'x');

    expect(plugin.getChanges().insertedColumns).toEqual([2]);
    expect(plugin.getChanges().cells).toEqual([]);
  });

  it('the rows a paste past the last row creates are inserted, the minSpareRows filler is not', () => {
    const hot = createGrid({ minSpareRows: 1 });
    const plugin = hot.getPlugin('pendingChanges');

    expect(plugin.getChanges().insertedRows).toEqual([]);

    hot.populateFromArray(4, 0, [['p'], ['q']]);

    expect(plugin.getChanges().insertedRows).toEqual([4, 5]);
  });

  it('nothing is flagged with no session, or for a pass-through source', () => {
    const hot = createGrid({ pendingChanges: { autoStart: false } });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 0, 1);
    plugin.start();
    hot.alter('insert_row_above', 0, 1, 'pendingChanges.bypass');

    expect(plugin.getChanges().insertedRows).toEqual([]);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('an insert fires afterStartChanges once, and afterCreateRow at once', () => {
    const afterStartChanges = jest.fn();
    const afterCreateRow = jest.fn();
    const hot = createGrid({ afterStartChanges, afterCreateRow });

    hot.alter('insert_row_above', 0, 1);
    hot.alter('insert_row_above', 0, 1);

    expect(afterStartChanges).toHaveBeenCalledTimes(1);
    expect(afterCreateRow).toHaveBeenCalledTimes(2);
  });

  it('a load drops the flags', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 0, 1);
    hot.loadData([['z']]);

    expect(plugin.getChanges().insertedRows).toEqual([]);
  });
```

- [ ] **Step 2: Run, expect FAIL**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/structureState'
```

- [ ] **Step 3: Implement `structure.ts`** (pure bookkeeping over the two axes' maps; the plugin owns the listeners):

```ts
import type { HotInstance } from '../../core/types';
import type { HidingMap, PhysicalIndexToValueMap } from '../../translations';

/**
 * The flag of a row or column inserted during the session.
 */
export const INSERTED = 1;
/**
 * The flag of a row or column marked for removal during the session.
 */
export const REMOVED = 2;

/**
 * The name the plugin registers its maps under, on each axis's index mapper.
 */
const STATE_MAP_NAME = 'pendingChanges.structure';
const HIDING_MAP_NAME = 'pendingChanges.removed';

/**
 * What the session did to the structure: physical indexes, ascending. A row both inserted and marked is in
 * neither list.
 */
export interface StructureSnapshot {
  insertedRows: number[];
  removedRows: number[];
  insertedColumns: number[];
  removedColumns: number[];
  /**
   * Every inserted row (marked or not), for the sort and the filter.
   */
  keptRows: ReadonlySet<number>;
  /**
   * Whether any flag is set on either axis.
   */
  isEmpty: boolean;
}

type Axis = 'row' | 'column';

/**
 * The structure of a session, held in registered index maps so the index mapper shifts it and UndoRedo
 * snapshots it: a `physicalIndexToValue` map of flags and a `HidingMap` per axis. The hiding map is the
 * `removed: 'hide'` view of the `REMOVED` flags and stays all `false` in `'strike'`.
 */
export class StructureState {
  #hot: HotInstance;
  #states: Record<Axis, PhysicalIndexToValueMap>;
  #hiding: Record<Axis, HidingMap>;
  #snapshot: StructureSnapshot | null = null;

  constructor(hot: HotInstance) {
    this.#hot = hot;
    this.#states = {
      row: hot.rowIndexMapper.createAndRegisterIndexMap(STATE_MAP_NAME, 'physicalIndexToValue', 0),
      column: hot.columnIndexMapper.createAndRegisterIndexMap(STATE_MAP_NAME, 'physicalIndexToValue', 0),
    };
    this.#hiding = {
      row: hot.rowIndexMapper.createAndRegisterIndexMap(HIDING_MAP_NAME, 'hiding', false),
      column: hot.columnIndexMapper.createAndRegisterIndexMap(HIDING_MAP_NAME, 'hiding', false),
    };
  }

  /**
   * Unregisters the maps.
   */
  destroy() {
    this.#hot.rowIndexMapper.unregisterMap(STATE_MAP_NAME);
    this.#hot.rowIndexMapper.unregisterMap(HIDING_MAP_NAME);
    this.#hot.columnIndexMapper.unregisterMap(STATE_MAP_NAME);
    this.#hot.columnIndexMapper.unregisterMap(HIDING_MAP_NAME);
  }

  /**
   * Drops the cached snapshot. Called on every map change the plugin makes and from the mapper hooks; the
   * map observers cover a restore UndoRedo makes.
   */
  invalidate() {
    this.#snapshot = null;
  }

  /**
   * @param {string} axis `'row'` or `'column'`.
   * @param {number} physicalIndex The physical index.
   * @returns {number} The flags, `0` for an index the map does not cover.
   */
  flagsOf(axis: Axis, physicalIndex: number): number {
    return (this.#states[axis].getValueAtIndex(physicalIndex) as number | null) ?? 0;
  }

  /**
   * Adds a flag to physical indexes, and in `'hide'` hides the ones marked.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number[]} physicalIndexes The physical indexes.
   * @param {number} flag `INSERTED` or `REMOVED`.
   * @param {boolean} hide Whether `removed: 'hide'` is in force.
   */
  addFlag(axis: Axis, physicalIndexes: number[], flag: number, hide: boolean) {
    this.#hot.batchExecution(() => {
      physicalIndexes.forEach((physicalIndex) => {
        this.#states[axis].setValueAtIndex(physicalIndex, this.flagsOf(axis, physicalIndex) | flag);

        if (flag === REMOVED && hide) {
          this.#hiding[axis].setValueAtIndex(physicalIndex, true);
        }
      });
    }, true);
    this.invalidate();
  }

  /**
   * Clears every flag, or every flag but `REMOVED` (a mark the commit could not carry out), and shows every
   * hidden index whose mark is gone.
   *
   * @param {boolean} keepRemoved Whether `REMOVED` flags stay.
   * @param {boolean} hide Whether `removed: 'hide'` is in force.
   */
  reset(keepRemoved: boolean, hide: boolean) {
    this.#hot.batchExecution(() => {
      (['row', 'column'] as const).forEach((axis) => {
        const values = (this.#states[axis].getValues() as number[]).map(flags => (keepRemoved ? flags & REMOVED : 0));

        this.#states[axis].setValues(values);
        this.#hiding[axis].setValues(values.map(flags => hide && (flags & REMOVED) !== 0));
      });
    }, true);
    this.invalidate();
  }

  /**
   * Sets the hiding maps from the `REMOVED` flags: after a switch of the `removed` option.
   *
   * @param {boolean} hide Whether `removed: 'hide'` is in force.
   */
  syncHiding(hide: boolean) {
    this.#hot.batchExecution(() => {
      (['row', 'column'] as const).forEach((axis) => {
        this.#hiding[axis].setValues(
          (this.#states[axis].getValues() as number[]).map(flags => hide && (flags & REMOVED) !== 0));
      });
    }, true);
  }

  /**
   * Physical indexes with a flag, ascending.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number} flag `INSERTED` or `REMOVED`.
   * @returns {number[]}
   */
  indexesWith(axis: Axis, flag: number): number[] {
    const result: number[] = [];

    (this.#states[axis].getValues() as number[]).forEach((flags, physicalIndex) => {
      if ((flags & flag) !== 0) {
        result.push(physicalIndex);
      }
    });

    return result;
  }

  /**
   * The structure of the session, cached until the next change.
   *
   * @returns {object}
   */
  read(): StructureSnapshot {
    if (this.#snapshot === null) {
      const only = (axis: Axis, flag: number) => (this.#states[axis].getValues() as number[])
        .reduce<number[]>((list, flags, physicalIndex) => {
          if ((flags & (INSERTED | REMOVED)) === flag) {
            list.push(physicalIndex);
          }

          return list;
        }, []);
      const insertedRows = only('row', INSERTED);
      const removedRows = only('row', REMOVED);
      const insertedColumns = only('column', INSERTED);
      const removedColumns = only('column', REMOVED);
      const keptRows = new Set(this.indexesWith('row', INSERTED));

      this.#snapshot = {
        insertedRows,
        removedRows,
        insertedColumns,
        removedColumns,
        keptRows,
        isEmpty: keptRows.size === 0 && removedRows.length === 0 && insertedColumns.length === 0 &&
          removedColumns.length === 0 && this.indexesWith('row', REMOVED).length === 0 &&
          this.indexesWith('column', REMOVED).length === 0,
      };
    }

    return this.#snapshot;
  }

  /**
   * Observes the flag maps, so a restore UndoRedo makes drops the cached snapshot.
   *
   * @param {Function} onChange Called after a change.
   * @returns {Function} Disposer.
   */
  observe(onChange: () => void): () => void {
    const disposers = (['row', 'column'] as const).map(axis => (axis === 'row'
      ? this.#hot.rowIndexMapper
      : this.#hot.columnIndexMapper).observeMapChange(this.#states[axis], onChange));

    return () => disposers.forEach(dispose => dispose());
  }
}
```

Check the exported map type names (`ls handsontable/src/translations/maps` and `translations/index.ts`) and adjust the import if `PhysicalIndexToValueMap` / `HidingMap` are exported under another path.

- [ ] **Step 4: Wire it into the plugin.** Fields:

```ts
  /**
   * The rows and columns the session inserted and marked, in registered index maps.
   */
  #structure: StructureState | null = null;
  /**
   * Stops observing the flag maps.
   */
  #unobserveStructure: (() => void) | null = null;
```

The structure pass-through sources, next to `PASS_THROUGH_SOURCES`:

```ts
/**
 * The change source of the rows and columns `discard()` removes.
 */
const DISCARD_SOURCE = 'pendingChanges.discard';

/**
 * The sources whose inserts and removals change the structure at once instead of joining the session: the
 * plugin's own commit and discard, UndoRedo's replays (the snapshot restores the flags) and the bypass source.
 * Not `'auto'`: a paste past the last row inserts with it, and its rows hold the pasted pending values.
 */
const STRUCTURE_PASS_THROUGH_SOURCES: ReadonlySet<string> = new Set([
  COMMIT_SOURCE, DISCARD_SOURCE, 'UndoRedo.undo', 'UndoRedo.redo', 'pendingChanges.bypass',
]);
```

`enablePlugin()`, before `this.addHook('afterLoadData', …)`:

```ts
    this.#structure = new StructureState(this.hot);
    this.#unobserveStructure = this.#structure.observe(() => this.#structure?.invalidate());
    this.addHook('afterCreateRow', this.#onAfterCreateRow);
    this.addHook('afterCreateCol', this.#onAfterCreateCol);
```

`disablePlugin()`, after the overlay is removed: `this.#unobserveStructure?.(); this.#structure?.destroy(); this.#structure = null;` (the guarded calls are for a plugin disabled before it was ever enabled, which `BasePlugin` allows). The four mapper listeners from Task 2 also call `this.#structure?.invalidate()`.

`getChanges()`:

```ts
  getChanges(): PendingChangeSet {
    const structure = this.#structure!.read();

    return {
      cells: this.#store.entries()
        .filter(entry => !this.#isStructureCell(entry.physicalRow, entry.prop))
        .map(entry => ({ ...entry, valid: this.#isEntryValid(entry) })),
      insertedRows: structure.insertedRows.slice(),
      removedRows: structure.removedRows.slice(),
      insertedColumns: structure.insertedColumns.slice(),
      removedColumns: structure.removedColumns.slice(),
    };
  }
```

`hasChanges()`: `return this.#store.size > 0 || !this.#structure!.read().isEmpty;`. `commit()` and `discard()` return `false` on `!this.hasChanges()` instead of `this.#store.size === 0`. `isCellChanged()`: `return address !== null && this.#store.has(...) && !this.#isStructureCell(address.physicalRow, address.prop);`.

Private helpers:

```ts
  /**
   * Checks whether a cell belongs to a row or column the session inserted or marked: such a cell is part of
   * that row or column, not a change of its own.
   *
   * @param {number} physicalRow The physical row.
   * @param {string|number|Function} prop The column property.
   * @returns {boolean}
   */
  #isStructureCell(physicalRow: number, prop: CellProp): boolean {
    const structure = this.#structure!;

    if (structure.read().isEmpty) {
      return false;
    }

    return structure.flagsOf('row', physicalRow) !== 0 ||
      (typeof prop === 'number' && this.hot.isColumnModificationAllowed() && structure.flagsOf('column', prop) !== 0);
  }

  /**
   * Fires `afterStartChanges` on the first change of the session, a cell or a row or column.
   */
  #notifyStarted() {
    if (!this.#hasStarted) {
      this.#hasStarted = true;
      this.hot.runHooks('afterStartChanges');
    }
  }

  /**
   * Checks whether an insert or a removal joins the session.
   *
   * @param {string} [source] The change source.
   * @returns {boolean}
   */
  #holdsStructure(source?: string): boolean {
    return this.#isActive && (source === undefined || !STRUCTURE_PASS_THROUGH_SOURCES.has(source));
  }
```

`#onOverlayHoldChanges()` calls `this.#notifyStarted()` in place of its inline block (same condition). Listeners:

```ts
  /**
   * Flags the rows an insert created during the session, except the filler rows `minRows` and `minSpareRows`
   * append. Runs inside the insert's operation, so UndoRedo records the flag in the insert's step.
   *
   * @param {number} visualRow The visual index of the first created row.
   * @param {number} amount The number of created rows.
   * @param {string} [source] The change source.
   */
  #onAfterCreateRow = (visualRow: number, amount: number, source?: string) => {
    const firstRow = amount > 0 && this.#holdsStructure(source) ? this.hot.toPhysicalRow(visualRow) : null;

    if (firstRow === null) {
      return;
    }

    const rows = Array.from({ length: amount }, (_, offset) => firstRow + offset)
      .filter(physicalRow => !this.hot._isTrailingFillerRow(physicalRow));

    if (rows.length > 0) {
      this.#structure!.addFlag('row', rows, INSERTED, false);
      this.#notifyStarted();
    }
  };
```

`#onAfterCreateCol` is the same on the column axis (`toPhysicalColumn`, `_isTrailingFillerColumn`, `'column'`). `#resetSession()` also calls `this.#structure?.reset(false, false)`; `#onAfterLoadData` needs nothing more (the load re-initialises the maps; `invalidate()` is called from the mapper hooks).

- [ ] **Step 5: Run, expect PASS**, then the plugin suite:

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/structureState'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
```

- [ ] **Step 6: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/structure.ts handsontable/src/plugins/pendingChanges/pendingChanges.ts \
  handsontable/src/plugins/pendingChanges/__tests__/structureState.unit.js
git commit -m "DEV-4370: Record the rows and columns a PendingChanges session inserts"
```

---

### Task 5: A removal during a session is a mark

**Files:** `pendingChanges.ts`, `__tests__/removalMarks.unit.js` (create).

- [ ] **Step 1: Write the failing tests**

```js
  it('remove_row marks the row: the data keeps it, getChanges() reports it, afterRemoveRow does not fire', () => {
    const data = [['a'], ['b'], ['c']];
    const afterRemoveRow = jest.fn();
    const hot = createGrid({ data, afterRemoveRow });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 1, 1);

    expect(data).toEqual([['a'], ['b'], ['c']]);
    expect(hot.countRows()).toBe(3);
    expect(plugin.getChanges().removedRows).toEqual([1]);
    expect(afterRemoveRow).not.toHaveBeenCalled();
  });

  it('an application veto in beforeRemoveRow marks nothing', () => {
    const hot = createGrid({ beforeRemoveRow: () => false });

    hot.alter('remove_row', 0, 1);

    expect(hot.getPlugin('pendingChanges').getChanges().removedRows).toEqual([]);
  });

  it('an application listener added after the plugin still runs first and can veto', () => {
    const hot = createGrid();

    hot.addHook('beforeRemoveRow', () => false);
    hot.alter('remove_row', 0, 1);

    expect(hot.getPlugin('pendingChanges').getChanges().removedRows).toEqual([]);
  });

  it('marks several groups by record', () => {
    const hot = createGrid({ data: [['a'], ['b'], ['c'], ['d'], ['e']] });

    hot.alter('remove_row', [[0, 1], [3, 2]]);

    expect(hot.getPlugin('pendingChanges').getChanges().removedRows).toEqual([0, 3, 4]);
  });

  it('a marked frozen row leaves fixedRowsTop alone', () => {
    const hot = createGrid({ fixedRowsTop: 1 });

    hot.alter('remove_row', 0, 1);

    expect(hot.getSettings().fixedRowsTop).toBe(1);
  });

  it('remove_col marks a column of array data', () => {
    const hot = createGrid({ data: [['a', 'b', 'c']] });

    hot.alter('remove_col', 1, 1);

    expect(hot.countCols()).toBe(3);
    expect(hot.getPlugin('pendingChanges').getChanges().removedColumns).toEqual([1]);
  });

  it('edits made to a row before it was marked stay in the store but leave the change set', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 0, 'B');
    hot.alter('remove_row', 1, 1);

    expect(plugin.getChanges().cells).toEqual([]);
    expect(hot.getDataAtCell(1, 0)).toBe('B');
  });

  it('a row inserted and then marked is in neither list', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 0, 1);
    hot.alter('remove_row', 0, 1);

    expect(plugin.getChanges().insertedRows).toEqual([]);
    expect(plugin.getChanges().removedRows).toEqual([]);
    expect(plugin.hasChanges()).toBe(true);
  });

  it('pass-through sources remove at once', () => {
    const hot = createGrid();

    hot.alter('remove_row', 0, 1, 'pendingChanges.bypass');

    expect(hot.countRows()).toBe(2);
  });

  it('with removed: hide the marked row is hidden, and a switch to strike shows it again', () => {
    const hot = createGrid({ pendingChanges: { removed: 'hide' } });

    hot.alter('remove_row', 1, 1);
    expect(hot.rowIndexMapper.isHidden(1)).toBe(true);

    hot.updateSettings({ pendingChanges: { removed: 'strike' } });
    expect(hot.rowIndexMapper.isHidden(1)).toBe(false);

    hot.updateSettings({ pendingChanges: { removed: 'hide' } });
    expect(hot.rowIndexMapper.isHidden(1)).toBe(true);
  });

  it('a mark closes an editor open on the marked row without saving it', () => {
    const hot = createGrid();

    hot.selectCell(1, 0);
    hot.getActiveEditor().beginEditing();
    hot.getActiveEditor().setValue('typed');
    hot.alter('remove_row', 1, 1);

    expect(hot.getActiveEditor().isOpened()).toBe(false);
    expect(hot.getDataAtCell(1, 0)).toBe('c');
  });
```

(The last case uses `data: [['a'], ['c'], ['e']]`: adjust the `createGrid()` default or pass `data`.) A NestedRows case is in Task 13.

- [ ] **Step 2: Run, expect FAIL**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/removalMarks'
```

- [ ] **Step 3: Implement.** Field `#removedMode: 'strike' | 'hide' = 'strike';` set in `enablePlugin()` from `this.getSetting('removed')`. Hooks in `enablePlugin()`:

```ts
    // Last, so NestedRows has widened the list and every other listener could veto first.
    this.addHook('beforeRemoveRow', this.#onBeforeRemoveRow, Number.MAX_SAFE_INTEGER);
    this.addHook('beforeRemoveCol', this.#onBeforeRemoveCol, Number.MAX_SAFE_INTEGER);
```

Listeners:

```ts
  /**
   * Turns a row removal during the session into a mark: the rows stay in the data until `commit()`. Runs
   * last, so the list is final (NestedRows widened a parent to its subtree) and an earlier veto shows as a
   * `false` first argument. Returning `false` makes core remove and journal nothing.
   *
   * @param {number|boolean} index The visual index, or `false` after an earlier veto.
   * @param {number} amount The number of rows.
   * @param {number[]} physicalRows The physical rows to remove.
   * @param {string} [source] The change source.
   * @returns {boolean|undefined} `false` when the rows were marked.
   */
  #onBeforeRemoveRow = (index: number | boolean, amount: number, physicalRows: number[], source?: string) => {
    if (index === false || !this.#holdsStructure(source)) {
      return undefined;
    }

    this.#mark('row', physicalRows);

    return false;
  };
```

`#onBeforeRemoveCol` is the same with `'column'`. The mark:

```ts
  /**
   * Marks rows or columns for removal, hides them in `'hide'`, closes an editor open on one of them without
   * saving (as a real removal does) and repaints, so their meta turns read-only.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number[]} physicalIndexes The physical indexes.
   */
  #mark(axis: 'row' | 'column', physicalIndexes: number[]) {
    this.#structure!.addFlag(axis, physicalIndexes, REMOVED, this.#removedMode === 'hide');
    this.#closeEditorOnMarked();
    this.#notifyStarted();
    this.#refreshMarkedMeta();
  }

  /**
   * Closes an editor open on a marked cell, dropping what it holds.
   */
  #closeEditorOnMarked() {
    const editor = this.hot.getActiveEditor();
    const highlight = this.hot.getSelectedRangeActive()?.highlight;

    if (editor?.isOpened() && highlight && this.#isMarkedVisual(highlight.row ?? -1, highlight.col ?? -1)) {
      this.hot._getEditorManager().closeEditorAndRestoreOriginalValue();
    }
  }

  /**
   * Checks whether a visual cell is in a marked row or column.
   *
   * @param {number} row Visual row.
   * @param {number} column Visual column.
   * @returns {boolean}
   */
  #isMarkedVisual(row: number, column: number): boolean {
    const physicalRow = row >= 0 ? this.hot.toPhysicalRow(row) : null;
    const physicalColumn = column >= 0 ? this.hot.toPhysicalColumn(column) : null;
    const structure = this.#structure!;

    return (physicalRow !== null && (structure.flagsOf('row', physicalRow) & REMOVED) !== 0) ||
      (physicalColumn !== null && (structure.flagsOf('column', physicalColumn) & REMOVED) !== 0);
  }
```

`#refreshMarkedMeta()` is a stub here (`this.hot.render()`) and gets its body in Task 6. `updatePlugin()`, after the `showPrevious` block:

```ts
    const removedMode = this.getSetting('removed') === 'hide' ? 'hide' : 'strike';

    if (removedMode !== this.#removedMode) {
      this.#removedMode = removedMode;
      // Unrecorded: a view of the flags changes, not the data, and UndoRedo must not take it for an action.
      this.runOperation('pendingChangesRemovedMode', () => {
        this.#structure!.syncHiding(removedMode === 'hide');
      }, undefined, 'auto');
      this.hot.markAllCellsChanged();
    }
```

- [ ] **Step 4: Run, expect PASS**, then the plugin suite:

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/removalMarks'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/plugins/pendingChanges/__tests__/removalMarks.unit.js
git commit -m "DEV-4370: Mark the rows and columns a PendingChanges session removes"
```

---

### Task 6: Marked cells are read-only through meta

**Files:** `pendingChanges.ts`, `__tests__/markedReadOnly.unit.js` (create).

- [ ] **Step 1: Write the failing tests**

```js
  it('a marked row is read-only through meta, and gets its own readOnly back when unmarked', () => {
    const hot = createGrid({ cell: [{ row: 1, col: 1, readOnly: false }] });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 1, 1);

    expect(hot.getCellMeta(1, 0).readOnly).toBe(true);
    expect(hot.getCellMeta(1, 1).readOnly).toBe(true);
    expect(hot.getCellMeta(0, 0).readOnly).toBe(false);

    plugin.discard();

    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(hot.getCellMeta(1, 0), 'readOnly')).toBe(false);
    expect(hot.getCellMeta(1, 1).readOnly).toBe(false);
  });

  it('keeps a readOnly the application set on a marked cell', () => {
    const hot = createGrid();

    hot.setCellMeta(1, 0, 'readOnly', true);
    hot.alter('remove_row', 1, 1);
    hot.getPlugin('pendingChanges').discard();

    expect(hot.getCellMeta(1, 0).readOnly).toBe(true);
  });

  it('a paste over a marked row leaves it as it was', () => {
    const hot = createGrid();

    hot.alter('remove_row', 1, 1);
    hot.populateFromArray(0, 0, [['x'], ['y'], ['z']], undefined, undefined, 'CopyPaste.paste');

    expect(hot.getDataAtCell(1, 0)).toBe('c');
  });

  it('a column mark makes its cells read-only', () => {
    const hot = createGrid({ data: [['a', 'b']] });

    hot.alter('remove_col', 1, 1);

    expect(hot.getCellMeta(0, 1).readOnly).toBe(true);
  });
```

(`createGrid()` default data `[['a', 'b'], ['c', 'd'], ['e', 'f']]`.)

- [ ] **Step 2: Run, expect FAIL**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/markedReadOnly'
```

- [ ] **Step 3: Implement.** Fields:

```ts
  /**
   * The `readOnly` a cell meta had before the plugin forced it on a marked cell: whether it was the object's
   * own property, and its value. Restored on the next meta extension after the mark is gone.
   */
  #forcedReadOnly = new WeakMap<CellProperties, { own: boolean; value: unknown }>();
  /**
   * How many meta objects hold a forced `readOnly`, so the listener can return early with none.
   */
  #forcedReadOnlyCount = 0;
```

Hook in `enablePlugin()`: `this.addHook('afterGetCellMeta', this.#onAfterGetCellMeta);`. Listener:

```ts
  /**
   * Makes a cell of a marked row or column read-only, and gives a cell whose mark is gone its own `readOnly`
   * back. With no mark and nothing forced, one boolean check.
   *
   * @param {number} row Visual row.
   * @param {number} column Visual column.
   * @param {object} cellProperties The cell meta.
   */
  #onAfterGetCellMeta = (row: number, column: number, cellProperties: CellProperties) => {
    if (this.#forcedReadOnlyCount === 0 && this.#structure!.read().isEmpty) {
      return;
    }

    const forced = this.#forcedReadOnly.get(cellProperties);

    if (this.#isMarkedVisual(row, column)) {
      if (forced === undefined) {
        this.#forcedReadOnly.set(cellProperties, {
          own: Object.prototype.hasOwnProperty.call(cellProperties, 'readOnly'),
          value: cellProperties.readOnly,
        });
        this.#forcedReadOnlyCount += 1;
      }

      if (cellProperties.readOnly !== true) {
        cellProperties.readOnly = true;
      }

    } else if (forced !== undefined) {
      if (forced.own) {
        cellProperties.readOnly = forced.value as boolean;
      } else {
        delete cellProperties.readOnly;
      }

      this.#forcedReadOnly.delete(cellProperties);
      this.#forcedReadOnlyCount -= 1;
    }
  };
```

`#forcedReadOnlyCount` over-counts a transient meta object the garbage collector took; it only costs the early return, never correctness. Reset it to `0` in `disablePlugin()` together with a new `WeakMap`. `#refreshMarkedMeta()`:

```ts
  /**
   * Makes every stored cell meta run its extension again on the next render, so `afterGetCellMeta` sets or
   * restores `readOnly` after a mark or its end. A flag map change forces no full render by itself.
   */
  #refreshMarkedMeta() {
    this.hot.forceFullRender = true;
    this.hot.render();
  }
```

Call `#refreshMarkedMeta()` also at the end of `commit()` and `discard()` when the change set had structure (Tasks 8 and 9), and from the flag-map observer (an undo restored a mark). If Step 4 shows the meta not refreshed, follow Assumption 7.

- [ ] **Step 4: Run, expect PASS**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/markedReadOnly'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/plugins/pendingChanges/__tests__/markedReadOnly.unit.js
git commit -m "DEV-4370: Make the cells of a marked row or column read-only"
```

---

### Task 7: ColumnSummary survives a vetoed removal

**Files:** `plugins/columnSummary/__tests__/vetoedRemoval.unit.js` (create), `plugins/columnSummary/endpoints.ts` (only if red).

- [ ] **Step 1: Write the test** (no PendingChanges: any veto hits it):

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, ColumnSummary } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(ColumnSummary);

describe('ColumnSummary after a vetoed row removal', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('keeps a function endpoint on its row when a removal above it was vetoed', () => {
    let veto = true;
    const hot = new Handsontable(container, {
      data: [[1], [2], [3], [null]],
      columnSummary() {
        return [{ sourceColumn: 0, destinationRow: 3, destinationColumn: 0, type: 'sum', forceNumeric: true }];
      },
      beforeRemoveRow: () => (veto ? false : undefined),
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.alter('remove_row', 0, 1);
    veto = false;
    hot.alter('insert_row_above', 0, 1);

    expect(hot.getDataAtCell(4, 0)).toBe(6);
  });
});
```

- [ ] **Step 2: Run it**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='columnSummary/__tests__/vetoedRemoval'
```
If it PASSES, the offset is consumed or overwritten safely: delete the "Task 7 fix" sentence from Decision 3 when documenting (Task 19) and skip Step 3. If it FAILS, go on.

- [ ] **Step 3: Fix** in `endpoints.ts`, `resetSetupBeforeStructureAlteration()`, inside the `arrayEach` callback before the two `if` blocks:

```ts
      // A removal a later `beforeRemoveRow` listener vetoed never reaches the `after` step, which is where the
      // offset is consumed. Start every structural change from no offset, or that stale one shifts this
      // endpoint on the next change.
      val.alterRowOffset = 0;
      val.alterColumnOffset = 0;
```

Run Step 2 again (PASS) and the ColumnSummary suite (`--testPathPattern='columnSummary'`).

- [ ] **Step 4: Commit** (only the files that changed)

```bash
git add handsontable/src/plugins/columnSummary
git commit -m "DEV-4370: Keep ColumnSummary endpoints in place after a vetoed removal"
```

---

### Task 8: `commit()` writes the inserted structure and removes the marked one

**Files:** `pendingChanges.ts`, `__tests__/commitStructure.unit.js` (create).

- [ ] **Step 1: Write the failing tests**

```js
  it('removes marked rows, keeps inserted ones, writes their cells, and fires the hooks in order', () => {
    const data = [['a'], ['b'], ['c']];
    const calls = [];
    const hot = createGrid({
      data,
      afterRemoveRow: (index, amount, physicalRows, source) => calls.push(['afterRemoveRow', physicalRows, source]),
      afterChange: (changes, source) => calls.push(['afterChange', changes, source]),
      afterCommitChanges: changes => calls.push(['afterCommitChanges', changes]),
    });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_below', 2, 1);
    hot.setDataAtCell(3, 0, 'new');
    hot.alter('remove_row', 0, 1);
    hot.setDataAtCell(1, 0, 'B');
    calls.length = 0;

    expect(plugin.commit()).toBe(true);

    expect(data).toEqual([['B'], ['c'], ['new']]);
    expect(calls).toEqual([
      ['afterRemoveRow', [0], 'pendingChanges.commit'],
      ['afterChange', [[0, 0, 'b', 'B'], [2, 0, null, 'new']], 'pendingChanges.commit'],
      ['afterCommitChanges', {
        cells: [{ physicalRow: 1, prop: 0, oldValue: 'b', newValue: 'B', valid: true }],
        insertedRows: [3],
        removedRows: [0],
        insertedColumns: [],
        removedColumns: [],
      }],
    ]);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('removes a row inserted and marked in the session, reporting it in neither list', () => {
    const data = [['a']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 0, 1);
    hot.alter('remove_row', 0, 1);

    expect(plugin.commit()).toBe(true);
    expect(data).toEqual([['a']]);
  });

  it('removes two non-adjacent marked columns', () => {
    const data = [['a', 'b', 'c', 'd']];
    const hot = createGrid({ data });

    hot.alter('remove_col', 0, 1);
    hot.alter('remove_col', 2, 1);
    hot.getPlugin('pendingChanges').commit();

    expect(data).toEqual([['b', 'd']]);
  });

  it('keeps the selection on its record across a removal above it', () => {
    const hot = createGrid({ data: [['a'], ['b'], ['c']] });

    hot.alter('remove_row', 0, 1);
    hot.selectCell(2, 0);
    hot.getPlugin('pendingChanges').commit();

    expect(hot.getSelectedLast()).toEqual([1, 0, 1, 0]);
  });

  it('deselects when the active record was removed', () => {
    const hot = createGrid();

    hot.alter('remove_row', 1, 1);
    hot.selectCell(1, 0);
    hot.getPlugin('pendingChanges').commit();

    expect(hot.getSelected()).toBeUndefined();
  });

  it('a marked row a filter trims stays marked in the next session, with one warning', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const data = [['a'], ['b'], ['c']];
    const hot = createGrid({ data, filters: true });
    const plugin = hot.getPlugin('pendingChanges');
    const filters = hot.getPlugin('filters');

    hot.alter('remove_row', 1, 1);
    filters.addCondition(0, 'neq', ['b']);
    filters.filter();
    hot.setDataAtCell(0, 0, 'A');

    expect(plugin.commit()).toBe(true);
    expect(data).toEqual([['A'], ['b'], ['c']]);
    expect(plugin.getChanges().removedRows).toEqual([1]);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('an application veto at commit keeps the row, still marked', () => {
    const data = [['a'], ['b']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 0, 1);
    hot.addHook('beforeRemoveRow', (index, amount, rows, source) => (source === 'pendingChanges.commit' ? false : undefined));
    plugin.commit();

    expect(data).toEqual([['a'], ['b']]);
    expect(plugin.getChanges().removedRows).toEqual([0]);
  });

  it('re-sorts after a commit with an inserted row, which the session kept in place', () => {
    const hot = createGrid({ data: [[3], [1], [2]], columnSorting: true });
    const plugin = hot.getPlugin('pendingChanges');

    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });
    hot.alter('insert_row_above', 0, 1);
    hot.setDataAtCell(0, 0, 9);

    expect(hot.getDataAtCol(0)).toEqual([9, 1, 2, 3]);

    plugin.commit();

    expect(hot.getDataAtCol(0)).toEqual([1, 2, 3, 9]);
  });

  it('announces rows and columns in the saved count', () => {
    // Reuse announcements.unit.js's spy on announce(); expect '3 changes saved' for one cell, one inserted
    // row and one marked row.
  });
```

Fill the last case with the announcer spy `announcements.unit.js` already uses (copy its `jest.mock` of `utils/a11yAnnouncer` and its `ariaTags: true` grid). The kept-in-place case passes only after Task 10; mark it `it.skip` with a `// Task 10` comment, and turn it on there.

- [ ] **Step 2: Run, expect FAIL**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/commitStructure'
```

- [ ] **Step 3: Implement.** Fields and the removal recorder:

```ts
  /**
   * The physical indexes each removal of the running commit or discard took, in call order, so the
   * selection and the `afterChange` rows can be renumbered through them.
   */
  #structureRemovals: Array<{ axis: 'row' | 'column'; physicalIndexes: number[] }> = [];
```

In `enablePlugin()`: `this.addHook('afterRemoveRow', this.#onAfterRemoveRow); this.addHook('afterRemoveCol', this.#onAfterRemoveCol);`

```ts
  /**
   * Records what a removal of the plugin's own commit or discard really took (an application can still veto
   * one).
   *
   * @param {number} index The visual index.
   * @param {number} amount The number of rows.
   * @param {number[]} physicalRows The removed physical rows.
   * @param {string} [source] The change source.
   */
  #onAfterRemoveRow = (index: number, amount: number, physicalRows: number[], source?: string) => {
    if (source === COMMIT_SOURCE || source === DISCARD_SOURCE) {
      this.#structureRemovals.push({ axis: 'row', physicalIndexes: physicalRows.slice() });
    }
  };
```

(`#onAfterRemoveCol` the same with `'column'`.) The removal of flagged structure, shared by commit and discard:

```ts
  /**
   * Removes the rows, then the columns, that carry `flag`, through `alter()` by their visual runs. A record
   * with no visual index (trimmed) cannot be removed that way and is left; the caller decides what that means.
   *
   * @param {number} flag `REMOVED` for a commit, `INSERTED` for a discard.
   * @param {string} source `COMMIT_SOURCE` or `DISCARD_SOURCE`.
   */
  #removeFlagged(flag: number, source: string) {
    (['row', 'column'] as const).forEach((axis) => {
      const toVisual = axis === 'row'
        ? (physicalIndex: number) => this.hot.toVisualRow(physicalIndex)
        : (physicalIndex: number) => this.hot.toVisualColumn(physicalIndex);
      const visualIndexes = this.#structure!.indexesWith(axis, flag)
        .map(toVisual)
        .filter((visualIndex): visualIndex is number => visualIndex !== null)
        .sort((a, b) => a - b);

      if (visualIndexes.length > 0) {
        this.hot.alter(axis === 'row' ? 'remove_row' : 'remove_col', toVisualRuns(visualIndexes), 1, source);
      }
    });
  }
```

`toVisualRuns()` is a module-level helper (ascending visual indexes to `[[start, length], …]`, the grouping `rowSelection.ts:841-851` does). The cell flush:

```ts
  /**
   * Writes every stored cell to the data source, except the cells of marked rows and columns (they are about
   * to go). Runs with the overlay suspended, before any removal, so the store's physical keys are valid.
   *
   * @returns {object[]} The cells written.
   */
  #flushCells(): PendingCellEntry[] {
    const written = this.#store.entries().filter(({ physicalRow, prop }) => !this.#isMarkedCell(physicalRow, prop));

    this.hot._runWithoutValueOverlay(() => {
      written.forEach(({ physicalRow, prop, newValue }) => this.#writeSourceCell(physicalRow, prop, newValue));
    });

    return written;
  }
```

(`#isMarkedCell(physicalRow, prop)` is `#isStructureCell()` narrowed to `REMOVED`.) The renumbering:

```ts
  /**
   * Follows a physical index through the removals of the running commit or discard, in order.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number} physicalIndex The index before the removals.
   * @returns {number|null} The index after them, or `null` when one of them took it.
   */
  #renumber(axis: 'row' | 'column', physicalIndex: number): number | null {
    let index: number | null = physicalIndex;

    this.#structureRemovals.forEach(({ axis: removalAxis, physicalIndexes }) => {
      if (index === null || removalAxis !== axis) {
        return;
      }

      const sorted = physicalIndexes.slice().sort((a, b) => a - b);
      const lower = countLowerIndexes(sorted, index);

      index = sorted[lower] === index ? null : index - lower;
    });

    return index;
  }
```

`#restoreSelection(layers)` turns each captured record through `#renumber()` first (a header keeps its negative index); a `null` record counts as one with no visual index, so the stage 3 rules apply unchanged. `#toAfterChangeTuples(cells)` now takes the written cells and runs after the operation:

```ts
  #toAfterChangeTuples(cells: PendingCellEntry[]): CellChange[] {
    const columnsMove = this.hot.isColumnModificationAllowed();

    return cells.reduce<CellChange[]>((changes, cell) => {
      const physicalRow = this.#renumber('row', cell.physicalRow);
      const prop = typeof cell.prop === 'number' && columnsMove ? this.#renumber('column', cell.prop) : cell.prop;
      const visualRow = physicalRow === null ? null : this.hot.toVisualRow(physicalRow);

      if (visualRow !== null && prop !== null) {
        changes.push([visualRow, prop, cell.oldValue, cell.newValue] as CellChange);
      }

      return changes;
    }, []);
  }
```

Split stage 3's `#reapplyCommittedViews(changeSet)` into `#planReapply(changeSet, writtenCells)` (returns `{ refilters, sorting }` or `null`, computed before the flush; `#getPhysicalColumns()` now reads the written cells, so cells of inserted rows and columns count; and `changeSet.insertedRows.length > 0` makes `refilters` true when any condition is applied and makes `resorts` true when any sort is active) and `#runReapply(plan)` (the two calls). `#captureSelection()` moves out of it into `commit()`. The new `commit()` body after `beforeCommitChanges` (stage 4's preamble before it is unchanged):

```ts
    const hasStructure = changeSet.insertedRows.length + changeSet.removedRows.length +
      changeSet.insertedColumns.length + changeSet.removedColumns.length > 0 ||
      !this.#structure!.read().isEmpty;
    let written: PendingCellEntry[] = [];

    this.#structureRemovals = [];
    this.hot.suspendRender();

    try {
      this.runOperation('commitChanges', () => {
        const plan = this.#planReapply(changeSet, this.#store.entries());
        const selection = plan !== null || hasStructure ? this.#captureSelection() : null;

        written = this.#flushCells();
        this.#removeFlagged(REMOVED, COMMIT_SOURCE);
        // Before the re-apply: a listener of the re-filter or the re-sort writes into the next session. A mark
        // no removal reached (trimmed, or vetoed by the application) stays.
        this.#closeSession(true);
        this.#runReapply(plan);
        this.#restoreSelection(selection);
      }, undefined, COMMIT_SOURCE);

      if (hasStructure) {
        this.hot.markAllCellsChanged();
        this.hot.forceFullRender = true;
      } else {
        this.#markCellsChanged(changeSet);
      }

      this.hot.render();
    } finally {
      this.hot.resumeRender();
    }

    this.#warnCarriedOverMarks();

    const changes = this.#toAfterChangeTuples(written);
    const count = changeSet.cells.length + changeSet.insertedRows.length + changeSet.removedRows.length +
      changeSet.insertedColumns.length + changeSet.removedColumns.length;

    this.#structureRemovals = [];
    this.#announce(count === 1
      ? this.hot.getTranslatedPhrase(PENDING_CHANGES_ANNOUNCE_SAVED_ONE)
      : this.hot.getTranslatedPhrase(PENDING_CHANGES_ANNOUNCE_SAVED_MANY, { count }));

    if (changes.length > 0) {
      this.hot.runHooks('afterChange', changes, COMMIT_SOURCE);
    }

    this.hot.runHooks('afterCommitChanges', changeSet);

    return true;
```

`#closeSession(keepRemoved = false)`: clears the store and `#hasStarted`, calls `this.#structure!.reset(keepRemoved, this.#removedMode === 'hide')`, and sets `#isActive` to `autoStart || !this.#structure!.read().isEmpty`. `#warnCarriedOverMarks()`:

```ts
  /**
   * Warns once per grid when a commit left marked rows or columns in the data: a filter or TrimRows trims them,
   * so `alter()` could not reach them, or an application vetoed their removal. They stay marked.
   */
  #warnCarriedOverMarks() {
    const { removedRows, removedColumns } = this.#structure!.read();
    const count = removedRows.length + removedColumns.length;

    if (count > 0) {
      warnOnce(this.hot, 'pendingChanges.carriedOverMarks',
        `${count} rows or columns marked for removal were not removed (filtered out, trimmed, or kept by a ` +
        'beforeRemoveRow listener). They stay marked: show them and commit again.');
    }
  }
```

Watch cognitive complexity: `commit()` must stay at 15 or below; move the announce-and-fire tail into `#fireCommitEvents(changeSet, written)` if the linter says so.

- [ ] **Step 4: Run, expect PASS** (the Task 10 case skipped), then the plugin suite, which pins stage 3's selection and re-apply:

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/commitStructure'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/plugins/pendingChanges/__tests__/commitStructure.unit.js
git commit -m "DEV-4370: Commit inserted rows and columns and remove the marked ones"
```

---

### Task 9: `discard()` removes the inserted structure and unmarks the rest

**Files:** `pendingChanges.ts`, `__tests__/discardStructure.unit.js` (create).

- [ ] **Step 1: Write the failing tests**

```js
  it('removes inserted rows and columns, unmarks marked ones, fires no afterChange', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const afterChange = jest.fn();
    const removeSources = [];
    const hot = createGrid({
      data,
      afterChange,
      afterRemoveRow: (index, amount, rows, source) => removeSources.push(source),
    });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 1, 1);
    hot.setDataAtCell(1, 0, 'new');
    hot.alter('insert_col_end', 1, 1);
    hot.alter('remove_row', 0, 1);
    afterChange.mockClear();

    expect(plugin.discard()).toBe(true);

    expect(data).toEqual([['a', 'b'], ['c', 'd']]);
    expect(hot.countRows()).toBe(2);
    expect(hot.countCols()).toBe(2);
    expect(plugin.hasChanges()).toBe(false);
    expect(afterChange).not.toHaveBeenCalled();
    expect(removeSources).toEqual(['pendingChanges.discard']);
  });

  it('shows the rows hide mode hid', () => {
    const hot = createGrid({ pendingChanges: { removed: 'hide' } });

    hot.alter('remove_row', 0, 1);
    hot.getPlugin('pendingChanges').discard();

    expect(hot.rowIndexMapper.isHidden(0)).toBe(false);
  });

  it('keeps the selection on its record below a removed inserted row', () => {
    const hot = createGrid({ data: [['a'], ['b']] });

    hot.alter('insert_row_above', 0, 1);
    hot.selectCell(2, 0);
    hot.getPlugin('pendingChanges').discard();

    expect(hot.getSelectedLast()).toEqual([1, 0, 1, 0]);
  });

  it('is one undo step', () => {
    // With UndoRedo registered: insert a row, discard, undo once -> the inserted row is back and flagged.
  });
```

Fill the last case with `registerPlugin(UndoRedo)` and `undo: true`; it asserts `hot.countRows()` is 3 and `getChanges().insertedRows` is `[0]` after one `hot.undo()`.

- [ ] **Step 2: Run, expect FAIL**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/discardStructure'
```

- [ ] **Step 3: Implement.** `discard()`, after `beforeDiscardChanges` and stage 4's editor cancel:

```ts
    const hasInserted = changeSet.insertedRows.length + changeSet.insertedColumns.length > 0 ||
      this.#structure!.indexesWith('row', INSERTED).length + this.#structure!.indexesWith('column', INSERTED).length > 0;
    const hasStructure = hasInserted || !this.#structure!.read().isEmpty;

    this.#structureRemovals = [];
    this.hot.suspendRender();

    try {
      // One recorded step: unrecorded, UndoRedo would take the removed rows for a change outside any step,
      // and an undo of an earlier insert of the session would then remove another record. Stage 6 drops the
      // session's steps instead.
      this.runOperation('discardChanges', () => {
        const selection = hasInserted ? this.#captureSelection() : null;

        this.#removeFlagged(INSERTED, DISCARD_SOURCE);
        this.#closeSession();
        this.#restoreSelection(selection);
      }, undefined, DISCARD_SOURCE);

      if (hasStructure) {
        this.hot.markAllCellsChanged();
        this.hot.forceFullRender = true;
      } else {
        this.#markCellsChanged(changeSet);
      }

      this.hot.render();
    } finally {
      this.hot.resumeRender();
    }

    this.#structureRemovals = [];
```

then stage 4's revalidation, the announcement and `afterDiscardChanges` as before. An inserted row a TrimRows trim hides is left in the data (known limit, Task 19).

- [ ] **Step 4: Run, expect PASS**, then the plugin suite:

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/discardStructure'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/plugins/pendingChanges/__tests__/discardStructure.unit.js
git commit -m "DEV-4370: Discard inserted rows and columns and unmark the marked ones"
```

---

### Task 10: Sort and filter keep inserted rows in place

**Files:** `plugins/columnSorting/utils.ts`, `columnSorting.ts`, `plugins/filters/filters.ts`, `pendingChanges.ts`, `__tests__/keptInPlace.unit.js` (create), `columnSorting/__tests__/keepRowsInPlace.unit.js` (create).

- [ ] **Step 1: Write the failing tests**

`columnSorting/__tests__/keepRowsInPlace.unit.js`:

```js
import { keepRowsInPlace } from '../utils';

describe('keepRowsInPlace()', () => {
  it('puts each kept row back at its position on screen, the others in sorted order around them', () => {
    // Row 9 sat at position 1 on screen; the sort put it at position 2.
    expect(keepRowsInPlace([0, 1, 9, 3, 4], [3, 9, 1, 4, 0], new Set([9]))).toEqual([0, 9, 1, 3, 4]);
  });

  it('keeps two kept rows at their own positions', () => {
    expect(keepRowsInPlace([7, 0, 8, 1], [8, 0, 1, 7], new Set([7, 8]))).toEqual([8, 0, 1, 7]);
  });

  it('returns the sorted sequence when no kept row is on screen', () => {
    const sorted = [2, 0, 1];

    expect(keepRowsInPlace(sorted, [0, 1, 2], new Set([7]))).toBe(sorted);
  });
});
```

`pendingChanges/__tests__/keptInPlace.unit.js`:

```js
  it('a sort applied during the session leaves an inserted row where it is', () => {
    const hot = createGrid({ data: [[3], [1], [2]], columnSorting: true });

    hot.alter('insert_row_above', 1, 1);
    hot.setDataAtCell(1, 0, 0);
    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

    expect(hot.getDataAtCol(0)).toEqual([1, 0, 2, 3]);
  });

  it('a multi-column sort does the same', () => {
    const hot = createGrid({ data: [[3, 'a'], [1, 'b']], multiColumnSorting: true });

    hot.alter('insert_row_above', 0, 1);
    hot.getPlugin('multiColumnSorting').sort([{ column: 0, sortOrder: 'asc' }]);

    expect(hot.getDataAtCol(0)[0]).toBe(null);
  });

  it('a filter applied during the session never hides an inserted row', () => {
    const hot = createGrid({ data: [['a'], ['b']], filters: true });
    const filters = hot.getPlugin('filters');

    hot.alter('insert_row_above', 0, 1);
    filters.addCondition(0, 'eq', ['b']);
    filters.filter();

    expect(hot.countRows()).toBe(2);
    expect(hot.getDataAtCol(0)).toEqual([null, 'b']);
  });

  it('a marked row sorts by its committed value', () => {
    const hot = createGrid({ data: [[3], [1]], columnSorting: true });

    hot.alter('remove_row', 0, 1);
    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

    expect(hot.getDataAtCol(0)).toEqual([1, 3]);
  });

  it('nothing is kept after a commit', () => {
    const hot = createGrid({ data: [[3], [1]], columnSorting: true });

    hot.alter('insert_row_above', 0, 1);
    hot.setDataAtCell(0, 0, 2);
    hot.getPlugin('pendingChanges').commit();
    hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

    expect(hot.getDataAtCol(0)).toEqual([1, 2, 3]);
  });
```

- [ ] **Step 2: Run, expect FAIL**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='columnSorting/__tests__/keepRowsInPlace'
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/keptInPlace'
```

- [ ] **Step 3: Implement.** `columnSorting/utils.ts`:

```ts
/**
 * Puts the kept rows back at the positions they hold on screen, with the other rows in sorted order around
 * them. A sort or a sort clear never moves a row a value overlay keeps in place (PendingChanges' inserted
 * rows, `Core#_getRowsKeptInPlace()`). One splice per kept row: fine for the handful of rows a user inserts.
 *
 * @param {number[]} sorted The new row sequence, kept rows included somewhere.
 * @param {number[]} onScreen The sequence before this sort.
 * @param {Set<number>} kept The physical rows to keep.
 * @returns {number[]}
 */
export function keepRowsInPlace(sorted: number[], onScreen: number[], kept: ReadonlySet<number>): number[] {
  const slots: Array<[number, number]> = [];

  onScreen.forEach((physicalRow, position) => {
    if (kept.has(physicalRow)) {
      slots.push([position, physicalRow]);
    }
  });

  if (slots.length === 0) {
    return sorted;
  }

  const result = sorted.filter(physicalRow => !kept.has(physicalRow));

  slots.forEach(([position, physicalRow]) => {
    result.splice(position, 0, physicalRow);
  });

  return result;
}
```

`columnSorting.ts`, `sortByPresetSortStates()`:

```ts
  sortByPresetSortStates(sortConfigs: SortConfig[]) {
    // Read before the reset below: the rows a value overlay keeps in place stay where they are on screen.
    const keptRows = this.hot._getRowsKeptInPlace('sort');
    const sequenceOnScreen = keptRows === null ? null : this.hot.rowIndexMapper.getIndexesSequence();

    this.hot.rowIndexMapper.setIndexesSequence(this.indexesSequenceCache!.getValues());

    if (sortConfigs.length === 0) {
      if (keptRows !== null) {
        this.hot.rowIndexMapper.setIndexesSequence(
          keepRowsInPlace(this.hot.rowIndexMapper.getIndexesSequence(), sequenceOnScreen!, keptRows));
      }

      return;
    }
    // ... unchanged down to the last line, which becomes:
    this.hot.rowIndexMapper.setIndexesSequence(keptRows === null
      ? newIndexesSequence
      : keepRowsInPlace(newIndexesSequence, sequenceOnScreen!, keptRows));
  }
```

`filters.ts`, after the `pinnedRows?.forEach(…)` block in the trim pass:

```ts
    // Rows a value overlay keeps in place (PendingChanges' inserted rows, which have no committed values
    // yet) are never trimmed.
    this.hot._getRowsKeptInPlace('filter')?.forEach((physicalRow) => {
      trimmedRowsState[physicalRow] = false;
    });
```

`pendingChanges.ts`, the overlay object: `rowsKeptInPlace: () => (this.#isActive ? this.#structure?.read().keptRows ?? null : null),`. Turn on the skipped case of Task 8.

- [ ] **Step 4: Run, expect PASS**, then the three suites that own the touched code:

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='columnSorting'
npm run test:unit --prefix handsontable -- --testPathPattern='multiColumnSorting'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/filters'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/columnSorting handsontable/src/plugins/filters/filters.ts \
  handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/plugins/pendingChanges/__tests__
git commit -m "DEV-4370: Keep inserted rows in place in a sort or filter during a session"
```

---

### Task 11: Undo and redo inside a session

**Files:** `__tests__/structureUndo.unit.js` (create). Code changes only if a case is red.

- [ ] **Step 1: Write the tests** (`registerPlugin(UndoRedo)` too, `undo: true`):

```js
  it('undoes a mark: the row is unmarked and its kept edits show again', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 0, 'C');
    hot.alter('remove_row', 1, 1);
    hot.undo();

    expect(plugin.getChanges().removedRows).toEqual([]);
    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['C']);
    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);

    hot.redo();

    expect(plugin.getChanges().removedRows).toEqual([1]);
  });

  it('undoes a mark in hide mode: the row shows again', () => {
    const hot = createGrid({ pendingChanges: { removed: 'hide' } });

    hot.alter('remove_row', 1, 1);
    hot.undo();

    expect(hot.rowIndexMapper.isHidden(1)).toBe(false);
  });

  it('undoes an insert: the row goes, and redo brings it back flagged', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 0, 1);
    hot.undo();

    expect(hot.countRows()).toBe(3);
    expect(plugin.hasChanges()).toBe(false);

    hot.redo();

    expect(plugin.getChanges().insertedRows).toEqual([0]);
  });

  it('undoes an edit in an inserted row, then the insert', () => {
    const hot = createGrid();
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 0, 1);
    hot.setDataAtCell(0, 0, 'x');
    hot.undo();
    expect(hot.getDataAtCell(0, 0)).toBe(null);
    hot.undo();
    expect(plugin.hasChanges()).toBe(false);
  });

  it('a mark is one recorded step', () => {
    const hot = createGrid();

    hot.alter('remove_row', 0, 1);

    expect(hot.getPlugin('undoRedo').isUndoAvailable()).toBe(true);
  });
```

- [ ] **Step 2: Run**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/structureUndo'
```
Expected: PASS with Tasks 4 to 9 in. A red mark case is Assumption 3 (stop and report). A red read-only case is Assumption 7: the flag-map observer must call `#refreshMarkedMeta()` (or the core delegate).

- [ ] **Step 3: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Pin undo and redo of pending inserts and marks"
```

---

### Task 12: Drawing inserted and marked rows and columns

**Files:** `decoration.ts`, `pendingChanges.ts`, `styles/components/plugins/_pending-changes.scss`, `i18n/constants.ts`, `i18n/languages/*.ts` (22), `__tests__/structureDecoration.unit.js` (create).

- [ ] **Step 1: Write the failing tests** (grid with `rowHeaders: true`, `colHeaders: true`, `ariaTags: true`, rendered into the container):

```js
  it('a marked row: class, strike line, header class, description, aria-readonly', () => {
    const hot = createGrid({ rowHeaders: true, colHeaders: true });

    hot.alter('remove_row', 1, 1);

    const td = hot.getCell(1, 0);

    expect(td.classList.contains('htPendingRemoved')).toBe(true);
    expect(td.querySelector('.htPendingStrike')?.getAttribute('aria-hidden')).toBe('true');
    expect(hot.getCell(1, -1).classList.contains('htPendingRemoved')).toBe(true);
    expect(descriptionOf(td)).toContain('marked for removal');
    expect(td.getAttribute('aria-readonly')).toBe('true');
    expect(hot.getCell(0, 0).classList.contains('htPendingRemoved')).toBe(false);
  });

  it('an inserted row: htPendingRow on every cell, the marker on its row header, "new row"', () => {
    const hot = createGrid({ rowHeaders: true });

    hot.alter('insert_row_above', 0, 1);

    expect(hot.getCell(0, 0).classList.contains('htPendingRow')).toBe(true);
    expect(hot.getCell(0, 1).classList.contains('htPendingRow')).toBe(true);
    expect(hot.getCell(0, -1).querySelector('.htPendingMarker')).not.toBe(null);
    expect(hot.getCell(0, 0).querySelector('.htPendingMarker')).toBe(null);
    expect(descriptionOf(hot.getCell(0, 0))).toContain('new row');
  });

  it('an inserted row with no row headers: the marker is on its first rendered cell', () => {
    const hot = createGrid({ rowHeaders: false });

    hot.alter('insert_row_above', 0, 1);

    expect(hot.getCell(0, 0).querySelector('.htPendingMarker')).not.toBe(null);
    expect(hot.getCell(0, 1).querySelector('.htPendingMarker')).toBe(null);
  });

  it('an inserted column: htPendingRow, the column marker on its header, "new column"', () => {
    const hot = createGrid({ colHeaders: true });

    hot.alter('insert_col_end', 1, 1);

    expect(hot.getCell(0, 2).classList.contains('htPendingRow')).toBe(true);
    expect(hot.getCell(-1, 2).querySelector('.htPendingMarker.htPendingMarkerColumn')).not.toBe(null);
    expect(descriptionOf(hot.getCell(0, 2))).toContain('new column');
  });

  it('commit and discard take every decoration off, also with renderMode onChange', () => {
    const hot = createGrid({ rowHeaders: true, renderMode: 'onChange' });

    hot.alter('insert_row_above', 0, 1);
    hot.alter('remove_row', 2, 1);
    hot.getPlugin('pendingChanges').discard();

    expect(hot.rootElement.querySelectorAll('.htPendingRow, .htPendingRemoved, .htPendingStrike, .htPendingMarker'))
      .toHaveLength(0);
  });
```

`descriptionOf(td)` reads the elements `aria-describedby` names (copy the helper from `rendering.unit.js` or `decoration.unit.js`).

- [ ] **Step 2: Run, expect FAIL**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/structureDecoration'
```

- [ ] **Step 3: Phrases.** `i18n/constants.ts`, after `PENDING_CHANGES_CELL_CHANGED_FROM`:

```ts
export const PENDING_CHANGES_CELL_REMOVED = `${PENDING_CHANGES_NAMESPACE}cell.removed`;
export const PENDING_CHANGES_CELL_NEW_ROW = `${PENDING_CHANGES_NAMESPACE}cell.newRow`;
export const PENDING_CHANGES_CELL_NEW_COLUMN = `${PENDING_CHANGES_NAMESPACE}cell.newColumn`;
```

In every language file, after `PENDING_CHANGES_CELL_CHANGED_FROM`:

| File | `cell.removed` | `cell.newRow` | `cell.newColumn` |
|---|---|---|---|
| `en-US` | marked for removal | new row | new column |
| `ar-AR` | محدد للإزالة | صف جديد | عمود جديد |
| `cs-CZ` | označeno k odstranění | nový řádek | nový sloupec |
| `de-CH`, `de-DE` | zum Entfernen markiert | neue Zeile | neue Spalte |
| `es-MX` | marcado para eliminar | fila nueva | columna nueva |
| `fa-IR` | علامت‌گذاری‌شده برای حذف | ردیف جدید | ستون جدید |
| `fr-FR` | marqué pour suppression | nouvelle ligne | nouvelle colonne |
| `hr-HR` | označeno za uklanjanje | novi redak | novi stupac |
| `it-IT` | contrassegnato per la rimozione | nuova riga | nuova colonna |
| `ja-JP` | 削除予定 | 新しい行 | 新しい列 |
| `ko-KR` | 제거 예정 | 새 행 | 새 열 |
| `lv-LV` | atzīmēts noņemšanai | jauna rinda | jauna kolonna |
| `nb-NO` | merket for fjerning | ny rad | ny kolonne |
| `nl-NL` | gemarkeerd voor verwijdering | nieuwe rij | nieuwe kolom |
| `pl-PL` | oznaczone do usunięcia | nowy wiersz | nowa kolumna |
| `pt-BR` | marcado para remoção | nova linha | nova coluna |
| `ru-RU` | помечено для удаления | новая строка | новый столбец |
| `sr-Latn-RS`, `sr-SP` | označeno za uklanjanje | novi red | nova kolona |
| `zh-CN` | 已标记为删除 | 新行 | 新列 |
| `zh-TW` | 已標記為刪除 | 新列 | 新欄 |

(Check `sr-SP.ts`: its stage 2 phrases are Latin script like `sr-Latn-RS`; keep the same script as its neighbours.)

- [ ] **Step 4: Decoration.** `decoration.ts`:

```ts
/**
 * The class of every cell of a row or column inserted during the session, and of its header.
 */
export const PENDING_ROW_CLASS_NAME = 'htPendingRow';
/**
 * The class of every cell of a row or column marked for removal (`removed: 'strike'`), and of its header.
 */
export const PENDING_REMOVED_CLASS_NAME = 'htPendingRemoved';
/**
 * The class of the line drawn through a marked cell: a border, so forced colors keep it, and an empty cell
 * shows it too.
 */
export const STRIKE_CLASS_NAME = 'htPendingStrike';
/**
 * The modifier of the marker on a column header: a bar along the block start instead of the inline start.
 */
export const COLUMN_MARKER_CLASS_NAME = 'htPendingMarkerColumn';

/**
 * What to draw on a cell of an inserted or marked row or column.
 */
export interface StructureCellDecoration {
  kind: 'inserted' | 'removed';
  /**
   * The translated "new row", "new column" or "marked for removal" phrase.
   */
  description: string;
  /**
   * Whether this cell carries the marker (an inserted row with no row header: its first rendered cell).
   */
  withMarker: boolean;
  ariaTags: boolean;
}

/**
 * Draws an inserted or marked row or column on one of its cells.
 *
 * @param {HTMLTableCellElement} TD The cell.
 * @param {object} decoration What to draw.
 */
export function decorateStructureCell(TD: HTMLTableCellElement, decoration: StructureCellDecoration) {
  const { ownerDocument } = TD;

  TD.setAttribute(DECORATION_ATTRIBUTE, '');
  addClass(TD, decoration.kind === 'inserted' ? PENDING_ROW_CLASS_NAME : PENDING_REMOVED_CLASS_NAME);

  if (decoration.kind === 'removed') {
    const strike = ownerDocument.createElement('span');

    strike.className = STRIKE_CLASS_NAME;
    strike.setAttribute('aria-hidden', 'true');
    TD.appendChild(strike);
  }

  if (decoration.withMarker) {
    TD.appendChild(createMarker(ownerDocument, false));
  }

  if (decoration.ariaTags) {
    addCellDescriptionPart(TD, CELL_DESCRIPTION_RANK.PENDING_CHANGE, decoration.description);
  }
}

/**
 * Draws an inserted or marked row or column on its header, and takes an earlier decoration off a recycled
 * header first.
 *
 * @param {HTMLTableCellElement} TH The header.
 * @param {string|null} kind `'inserted'`, `'removed'` or `null` for none.
 * @param {string} axis `'row'` or `'column'`.
 */
export function decorateStructureHeader(
  TH: HTMLTableCellElement, kind: 'inserted' | 'removed' | null, axis: 'row' | 'column',
) {
  removeClass(TH, [PENDING_ROW_CLASS_NAME, PENDING_REMOVED_CLASS_NAME]);
  TH.querySelectorAll(`.${MARKER_CLASS_NAME}`).forEach(marker => marker.remove());

  if (kind === null) {
    return;
  }

  addClass(TH, kind === 'inserted' ? PENDING_ROW_CLASS_NAME : PENDING_REMOVED_CLASS_NAME);

  if (kind === 'inserted') {
    TH.appendChild(createMarker(TH.ownerDocument, axis === 'column'));
  }
}
```

`createMarker(document, isColumn)` builds the `aria-hidden` `span.htPendingMarker` (plus `htPendingMarkerColumn`) that `decoratePendingCell()` already builds inline; move that code into it so both use one builder. Add `STRIKE_CLASS_NAME` to `ELEMENTS_SELECTOR`, and make `undecoratePendingCell()` also remove `PENDING_ROW_CLASS_NAME` and `PENDING_REMOVED_CLASS_NAME` (it already removes `htPendingCell`; extend that call).

`pendingChanges.ts`, `#onAfterRenderer` after `undecoratePendingCell(TD)`:

```ts
    const structure = this.#structure!.read();

    if (this.#store.size === 0 && structure.isEmpty) {
      return;
    }

    const kind = structure.isEmpty ? null : this.#structureKindOf(row, column);

    if (kind !== null) {
      decorateStructureCell(TD, {
        kind: kind === 'removed' ? 'removed' : 'inserted',
        description: this.hot.getTranslatedPhrase(STRUCTURE_PHRASES[kind]) ?? '',
        withMarker: kind === 'newRow' && !this.hot.hasRowHeaders() && this.#isFirstRenderedColumn(column) ||
          kind === 'newColumn' && !this.hot.hasColHeaders() && this.#isFirstRenderedRow(row),
        ariaTags: !!cellProperties.ariaTags,
      });

      return;
    }

    if (this.#store.size === 0 || !this.isCellChanged(row, column)) {
      return;
    }
```

with `STRUCTURE_PHRASES = { removed: PENDING_CHANGES_CELL_REMOVED, newRow: PENDING_CHANGES_CELL_NEW_ROW, newColumn: PENDING_CHANGES_CELL_NEW_COLUMN }` and:

```ts
  /**
   * Tells what a visual cell belongs to: a marked row or column (`'removed'`, only drawn in `'strike'`; in
   * `'hide'` the cell is not painted at all), an inserted row (`'newRow'`), an inserted column
   * (`'newColumn'`), or nothing (`null`). A mark wins over an insert.
   *
   * @param {number} row Visual row.
   * @param {number} column Visual column.
   * @returns {string|null}
   */
  #structureKindOf(row: number, column: number): 'removed' | 'newRow' | 'newColumn' | null {
    const physicalRow = this.hot.toPhysicalRow(row);
    const physicalColumn = this.hot.toPhysicalColumn(column);
    const rowFlags = physicalRow === null ? 0 : this.#structure!.flagsOf('row', physicalRow);
    const columnFlags = physicalColumn === null ? 0 : this.#structure!.flagsOf('column', physicalColumn);

    if (((rowFlags | columnFlags) & REMOVED) !== 0) {
      return 'removed';
    }

    if ((rowFlags & INSERTED) !== 0) {
      return 'newRow';
    }

    return (columnFlags & INSERTED) !== 0 ? 'newColumn' : null;
  }
```

`#isFirstRenderedColumn(column)` is `this.hot.columnIndexMapper.getRenderableFromVisualIndex(column) === 0`; `#isFirstRenderedRow(row)` the same on rows. Headers, in `enablePlugin()`: `this.addHook('afterGetRowHeader', this.#onAfterGetRowHeader); this.addHook('afterGetColHeader', this.#onAfterGetColHeader);`:

```ts
  /**
   * Draws an inserted or marked row on its header.
   *
   * @param {number} row Visual row.
   * @param {HTMLTableCellElement} TH The header.
   */
  #onAfterGetRowHeader = (row: number, TH: HTMLTableCellElement) => {
    const physicalRow = row >= 0 && !this.#structure!.read().isEmpty ? this.hot.toPhysicalRow(row) : null;
    const flags = physicalRow === null ? 0 : this.#structure!.flagsOf('row', physicalRow);

    decorateStructureHeader(TH, toHeaderKind(flags), 'row');
  };
```

(`#onAfterGetColHeader` the same on columns; `toHeaderKind(flags)` returns `'removed'` for `REMOVED`, `'inserted'` for `INSERTED`, else `null`.) `disablePlugin()`'s sweep also covers `th.htPendingRow, th.htPendingRemoved` (extend `DECORATED_CELL_SELECTOR`'s use with a header selector, or set `DECORATION_ATTRIBUTE` on headers too and select `[data-ht-pending]`).

- [ ] **Step 5: Styles.** `_pending-changes.scss`, after the `htPendingCell` rules (read the file first and follow its selector prefix and the marker's existing rules):

```scss
.handsontable {
  td.htPendingRow,
  th.htPendingRow {
    background-color: var(--ht-pending-cell-background-color);
  }

  td.htPendingRemoved,
  th.htPendingRemoved {
    position: relative;
    color: var(--ht-pending-removed-foreground-color);
    text-decoration: line-through;
  }

  .htPendingStrike {
    position: absolute;
    inset-inline: 0;
    top: 50%;
    border-block-start: 1px solid var(--ht-pending-removed-foreground-color);
    pointer-events: none;
  }

  th .htPendingMarker {
    // The row header bar sits at the header's inline start, as on a changed cell.
    inset-block: 0;
    inset-inline-start: 0;
  }

  .htPendingMarker.htPendingMarkerColumn {
    inset-inline: 0;
    inset-block-start: 0;
    inset-block-end: auto;
    border-inline-start: 0;
    border-block-start: 3px solid var(--ht-pending-cell-marker-color);
  }
}
```

Contrast: compute `foregroundSecondaryColor` against `backgroundColor` for the six themes with the stage 2 script (`.ai/plans/2026-12-08-pending-changes-stage-2.md`, the contrast table task) and write the numbers into the plugin `AGENTS.md` ("Before release"). Do not change any color.

- [ ] **Step 6: Run, expect PASS**, plus i18n and the plugin suite:

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/structureDecoration'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
npm run test:unit --prefix handsontable -- --testPathPattern='i18n'
```

- [ ] **Step 7: Commit**

```bash
git add handsontable/src/plugins/pendingChanges handsontable/src/styles/components/plugins/_pending-changes.scss \
  handsontable/src/i18n/constants.ts handsontable/src/i18n/languages
git commit -m "DEV-4370: Draw and describe inserted and marked rows and columns"
```

---

### Task 13: Interactions

**Files:** `__tests__/structureInteractions.unit.js` (create); code only if a case is red.

- [ ] **Step 1: Write the tests**, one `describe` per feature (register each plugin the case needs):

```js
  describe('MergeCells', () => {
    it('a merge over a marked row shrinks on commit as on a real removal', () => {
      const hot = createGrid({ data: [['a'], ['b'], ['c']], mergeCells: [{ row: 0, col: 0, rowspan: 3, colspan: 1 }] });

      hot.alter('remove_row', 1, 1);
      expect(hot.getCellMeta(0, 0).rowspan).toBe(3);

      hot.getPlugin('pendingChanges').commit();
      expect(hot.getCellMeta(0, 0).rowspan).toBe(2);
    });

    it('an insert inside a merge grows it at once', () => {
      const hot = createGrid({ data: [['a'], ['b']], mergeCells: [{ row: 0, col: 0, rowspan: 2, colspan: 1 }] });

      hot.alter('insert_row_below', 0, 1);
      expect(hot.getCellMeta(0, 0).rowspan).toBe(3);
    });
  });

  describe('NestedRows', () => {
    it('removing a parent marks its children too', () => {
      const hot = createGrid({
        data: [{ name: 'p', __children: [{ name: 'c1' }, { name: 'c2' }] }, { name: 'q' }],
        columns: [{ data: 'name' }],
        nestedRows: true,
        rowHeaders: true,
      });

      hot.alter('remove_row', 0, 1);
      expect(hot.getPlugin('pendingChanges').getChanges().removedRows).toEqual([0, 1, 2]);
    });

    it('a pending value stays on its record when NestedRows adds a child above it', () => {
      const hot = createGrid({
        data: [{ name: 'p', __children: [{ name: 'c1' }] }, { name: 'q' }],
        columns: [{ data: 'name' }],
        nestedRows: true,
      });

      hot.setDataAtCell(2, 0, 'Q');
      hot.getPlugin('nestedRows').dataManager.addChild(hot.getSourceDataAtRow(0));

      expect(hot.getDataAtCol(0)).toEqual(['p', 'c1', null, 'Q']);
    });
  });

  describe('HiddenRows', () => {
    it('a user-hidden row stays hidden after its mark is discarded in hide mode', () => {
      const hot = createGrid({ hiddenRows: { rows: [1] }, pendingChanges: { removed: 'hide' } });

      hot.alter('remove_row', 1, 1);
      hot.getPlugin('pendingChanges').discard();

      expect(hot.rowIndexMapper.isHidden(1)).toBe(true);
    });
  });

  describe('ManualRowMove', () => {
    it('a moved inserted row keeps its flag', () => {
      const hot = createGrid({ manualRowMove: true });

      hot.alter('insert_row_above', 0, 1);
      hot.getPlugin('manualRowMove').moveRow(0, 3);
      hot.render();

      expect(hot.getPlugin('pendingChanges').getChanges().insertedRows).toEqual([0]);
      expect(hot.getCell(2, 0).classList.contains('htPendingRow')).toBe(true);
    });
  });

  describe('dataSchema', () => {
    it('an inserted row starts from the schema and commits the user values over it', () => {
      const data = [{ name: 'a', qty: 1 }];
      const hot = createGrid({ data, dataSchema: { name: null, qty: 0 }, columns: [{ data: 'name' }, { data: 'qty' }] });

      hot.alter('insert_row_below', 0, 1);
      hot.setDataAtCell(1, 0, 'b');
      hot.getPlugin('pendingChanges').commit();

      expect(data[1]).toEqual({ name: 'b', qty: 0 });
    });
  });

  describe('ColumnSummary', () => {
    it('counts an inserted row once committed and a marked row until removed', () => {
      // sum over rows 0..last into a summary row below; insert a row with 5 and mark a row with 2;
      // the total is unchanged until commit, then +5 -2.
    });
  });
```

Fill the ColumnSummary case with a `columnSummary` function endpoint (`destinationRow` = last row, `reversedRowCoords: true` so it follows inserts) and a numeric column; assert the destination cell before and after `commit()`.

- [ ] **Step 2: Run**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/structureInteractions'
```

- [ ] **Step 3: If the NestedRows add-child case is red** (the store went stale: NestedRows inserted without the mapper hooks the store follows), do not chase NestedRows' tree operations here. Instead, while NestedRows is enabled and a session is open, veto inserts and removals (`beforeCreateRow` returning `false` and the mark path skipped), with `warnOnce(this.hot, 'pendingChanges.nestedRowsStructure', 'Rows cannot be inserted or removed while NestedRows has pending changes. Commit or discard first.')`, change the two NestedRows cases to assert the veto and the warning, and record it as a known limit in Task 19. Read `this.hot.getPlugin('nestedRows')?.enabled` for the check (the plugin contract: `.enabled`, never `isEnabled()`).

- [ ] **Step 4: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Pin pending rows and columns with merges, nested rows, hiding, moves and schemas"
```

---

### Task 14: Types

**Files:** `__tests__/pendingChanges.types.ts`.

- [ ] **Step 1:** Append to the type test (real assignments, no `declare`):

```ts
const structureChanges = pendingChanges.getChanges();
const insertedRow: number | undefined = structureChanges.insertedRows[0];
const removedRow: number | undefined = structureChanges.removedRows[0];
const insertedColumn: number | undefined = structureChanges.insertedColumns[0];
const removedColumn: number | undefined = structureChanges.removedColumns[0];
const removedMode: Handsontable.GridSettings['pendingChanges'] = { removed: 'hide' };
```

Add the names to the closing list of used names. `KeptInPlacePurpose` and the `_…` core members are private: no public type test.

- [ ] **Step 2: Run**

```bash
npm run test:types --prefix handsontable
```
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/__tests__/pendingChanges.types.ts
git commit -m "DEV-4370: Type-test the PendingChanges structure fields"
```

---

### Task 15: E2E fixture and page object

**Files:** `tests/fixtures/demo/pending-changes-structure.html` (create), `tests/fixtures/pages/PendingChangesStructurePage.ts` (create).

- [ ] **Step 1: The fixture.** Copy `tests/fixtures/demo/pending-changes.html` whole (its head script picks theme, bundle, engine and scheme from allowlists; keep it verbatim), change the `<title>` to "pending changes structure", drop the `showPrevious` / `renderMode` / `rows` picks, add

```js
    window.htRemoved = htPick({ strike: 'strike', hide: 'hide' }, htParams.get('removed'), 'strike', 'removed');
```

and replace the grid script with:

```js
    window.appData = [
      ['Alpha', 3],
      ['Bravo', 1],
      ['Charlie', 2],
    ];

    const container = document.getElementById('grid');

    try {
      const themeOptions = window.htEngine
        ? { theme: Handsontable.themes.getTheme(window.htTheme), colorScheme: window.htScheme }
        : {};

      if (!window.htEngine) {
        container.className = `ht-theme-${window.htTheme}${window.htScheme === 'dark' ? '-dark' : ''}`;
      }

      const hot = new Handsontable(container, {
        ...themeOptions,
        data: window.appData,
        colHeaders: ['Name', 'Qty'],
        rowHeaders: true,
        contextMenu: true,
        columnSorting: true,
        undo: true,
        ariaTags: true,
        width: 400,
        height: 220,
        pendingChanges: { removed: window.htRemoved },
        afterRenderer(td, row, col) {
          td.setAttribute('data-testid', `cell-${row}-${col}`);
        },
        licenseKey: window.htTestLicenseKey,
      });

      window.removeRowCalls = [];
      hot.addHook('afterRemoveRow', (index, amount, rows, source) => window.removeRowCalls.push(source));
      window.hot = hot;
    } catch (error) {
      window.htBuildError = String(error && error.stack || error);
    }
```

- [ ] **Step 2: The page object**, extending `PendingChangesPage` (read its `goto()` and copy the wait helpers it uses):

```ts
import { type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt } from '../bundle';
import { PendingChangesPage } from './PendingChangesPage';

/**
 * Page Object for the PendingChanges structure fixture: array rows `[name, qty]`, row and column headers,
 * the context menu, ColumnSorting and UndoRedo, `?removed=strike|hide`.
 */
export class PendingChangesStructurePage extends PendingChangesPage {
  async gotoStructure(removed: 'strike' | 'hide' = 'strike'): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/pending-changes-structure.html?theme=${this.theme}&bundle=${this.bundle}&removed=${removed}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * Opens the context menu on a cell with a real right click and picks an item by its visible name.
   */
  async contextMenuOnCell(row: number, col: number, itemName: string): Promise<void> {
    await this.cell(row, col).click({ button: 'right' });
    await this.page.getByRole('menuitem', { name: itemName }).click();
  }

  /**
   * The row header of a visual row.
   */
  rowHeader(row: number): Locator {
    return this.page.locator('.ht_clone_inline_start tbody tr').nth(row).locator('th');
  }

  async structure(): Promise<{ insertedRows: number[]; removedRows: number[] }> {
    return this.page.evaluate(() => {
      const { insertedRows, removedRows } = (window as any).hot.getPlugin('pendingChanges').getChanges();

      return { insertedRows, removedRows };
    });
  }

  async appRows(): Promise<unknown[][]> {
    return this.page.evaluate(() => (window as any).appData.map((row: unknown[]) => row.slice()));
  }

  async removeRowSources(): Promise<string[]> {
    return this.page.evaluate(() => (window as any).removeRowCalls.slice());
  }

  /**
   * The text of the elements a cell's `aria-describedby` names, joined.
   */
  async description(row: number, col: number): Promise<string> {
    return this.cell(row, col).evaluate((td) => {
      return (td.getAttribute('aria-describedby') ?? '').split(' ')
        .map(id => td.ownerDocument.getElementById(id)?.textContent ?? '')
        .join(' ');
    });
  }
}
```

`commit()` and `discard()` come from `PendingChangesPage`. If the context menu item names differ in the build (`Remove row` / `Insert row above`), read them from `src/i18n/languages/en-US.ts`.

- [ ] **Step 3: Commit**

```bash
git add tests/fixtures/demo/pending-changes-structure.html tests/fixtures/pages/PendingChangesStructurePage.ts
git commit -m "DEV-4370: Add the PendingChanges structure E2E fixture and page object"
```

---

### Task 16: Playwright E2E

**Files:** `tests/e2e/pending-changes-structure.spec.ts` (create).

- [ ] **Step 1: Write the spec** (load the `handsontable-playwright-e2e` skill first; real key presses and clicks; web-first waits):

```ts
import { test, expect } from '../fixtures/test';
import { THEMES_TAG } from '../fixtures/tags';
import { PendingChangesStructurePage } from '../fixtures/pages/PendingChangesStructurePage';

/**
 * PendingChanges, stage 5: rows the user removes from the context menu stay in the data, struck through or
 * hidden, until commit(); rows the user inserts are new until commit(), stay where they were put under a
 * sort, and go on discard(). The unit suite covers the API; this spec proves it through the real menu, keys
 * and the accessibility tree on a built bundle.
 */
test.describe('pending changes: rows and columns', { tag: THEMES_TAG }, () => {
  let grid: PendingChangesStructurePage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new PendingChangesStructurePage(page, theme, bundle);
  });

  test('"Remove row" strikes the row; commit() removes it from the data', async() => {
    await grid.gotoStructure('strike');
    await grid.contextMenuOnCell(1, 0, 'Remove row');

    await expect(grid.cell(1, 0)).toHaveClass(/htPendingRemoved/);
    await expect(grid.cell(1, 0).locator('.htPendingStrike')).toHaveCount(1);
    await expect(grid.rowHeader(1)).toHaveClass(/htPendingRemoved/);
    expect(await grid.appRows()).toHaveLength(3);
    expect(await grid.description(1, 0)).toContain('marked for removal');
    await expect(grid.cell(1, 0)).toHaveAttribute('aria-readonly', 'true');

    expect(await grid.commit()).toBe(true);

    expect(await grid.appRows()).toEqual([['Alpha', 3], ['Charlie', 2]]);
    expect(await grid.removeRowSources()).toEqual(['pendingChanges.commit']);
    await expect(grid.cell(1, 0)).toHaveText('Charlie');
    await expect(grid.cell(1, 0)).not.toHaveClass(/htPendingRemoved/);
  });

  test('typing into a marked row changes nothing', async({ page }) => {
    await grid.gotoStructure('strike');
    await grid.contextMenuOnCell(1, 0, 'Remove row');
    await grid.cell(1, 0).click();
    await page.keyboard.type('x');
    await page.keyboard.press('Enter');

    await expect(grid.cell(1, 0)).toHaveText('Bravo');
  });

  test('removed: hide hides the row; Ctrl+Z brings it back', async({ page }) => {
    await grid.gotoStructure('hide');
    await grid.contextMenuOnCell(1, 0, 'Remove row');

    await expect(grid.page.getByText('Bravo')).toHaveCount(0);

    await grid.cell(0, 0).click();
    await page.keyboard.press('ControlOrMeta+z');

    await expect(grid.cell(1, 0)).toHaveText('Bravo');
    expect(await grid.structure()).toEqual({ insertedRows: [], removedRows: [] });
  });

  test('"Insert row below" adds a new row; discard() removes it', async({ page }) => {
    await grid.gotoStructure();
    await grid.contextMenuOnCell(0, 0, 'Insert row below');
    await grid.typeIntoCell(1, 0, 'Delta');

    await expect(grid.cell(1, 0)).toHaveClass(/htPendingRow/);
    await expect(grid.rowHeader(1).locator('.htPendingMarker')).toHaveCount(1);
    expect(await grid.description(1, 0)).toContain('new row');
    expect(await grid.appRows()).toEqual([['Alpha', 3], [null, null], ['Bravo', 1], ['Charlie', 2]]);

    expect(await grid.discard()).toBe(true);

    expect(await grid.appRows()).toEqual([['Alpha', 3], ['Bravo', 1], ['Charlie', 2]]);
    await expect(grid.page.locator('.htPendingRow')).toHaveCount(0);
  });

  test('a sort by the header keeps a new row where it was inserted', async({ page }) => {
    await grid.gotoStructure();
    await grid.contextMenuOnCell(0, 0, 'Insert row below');
    await grid.typeIntoCell(1, 1, '0');
    await expect.poll(() => grid.pendingCells()).toEqual([]);
    await page.getByRole('columnheader', { name: 'Qty' }).click();

    await expect(grid.cell(1, 1)).toHaveText('0');
    await expect(grid.cell(1, 0)).toHaveClass(/htPendingRow/);
  });

  test('forced colors keep the strike line', async({ page }) => {
    await grid.gotoStructure('strike');
    await grid.contextMenuOnCell(1, 0, 'Remove row');

    try {
      await page.emulateMedia({ forcedColors: 'active' });
      const width = await grid.cell(1, 0).locator('.htPendingStrike')
        .evaluate(element => getComputedStyle(element).borderBlockStartWidth);

      expect(width).toBe('1px');
    } finally {
      await page.emulateMedia({ forcedColors: null });
    }
  });
});
```

Check the tag import path against `pending-changes-decoration.spec.ts` (it declares `THEMES_TAG`) and the column-header click against the sorting E2E specs (the header button may be the `.columnSorting` span, not the `th`).

- [ ] **Step 2: Build and run**

```bash
npm run build --prefix handsontable
cd tests && npx playwright test --project=e2e-main --project=e2e-horizon --project=e2e-classic e2e/pending-changes-structure.spec.ts
```
Expected: PASS on the three legs. A red hide-mode case after the mark (selection on a hidden row) is Assumption 9.

- [ ] **Step 3: Run the earlier PendingChanges specs** (they must not change)

```bash
cd tests && npx playwright test --project=e2e-main --project=e2e-horizon --project=e2e-classic e2e/pending-changes*.spec.ts
```

- [ ] **Step 4: Commit**

```bash
git add tests/e2e/pending-changes-structure.spec.ts
git commit -m "DEV-4370: Add Playwright E2E for pending rows and columns"
```

---

### Task 17: Performance check of the `alter` paths

**Files:** `performance-tests/scenarios/structure-pending-changes/` (create: `fixture.html`, `scenario.config.mjs`, `structure-pending-changes.spec.ts`). Load the `performance-testing` skill first.

- [ ] **Step 1: The scenario.** Copy `performance-tests/scenarios/sorting-pending-changes/` and change:
  - `fixture.html`: the same 100,000 × 100 grid with `pendingChanges: true`, after build 1,000 pending edits (`setDataAtCell` over rows 0 to 999 of column 1, in one `batch()`), and a second variant through `?plugin=0` with the plugin off (the scenario runs both, see Step 2).
  - `scenario.config.mjs`: `name: 'structure-pending-changes'`, `warmupRuns: 1`, `iterations: 5`, `measurementVersion: 1`, and a comment that it guards the store remap and the mark path.
  - The spec's `actionFn`: `hot.alter('insert_row_above', 500, 1)` 100 times, then `hot.alter('remove_row', 500, 1)` 100 times (a mark each), in one `page.evaluate`; `resetFn`: `hot.getPlugin('pendingChanges').discard()` and re-applies the 1,000 edits (outside the window).
  - It asserts before measuring that `getChanges().cells` has 1,000 entries, so the scenario measures the remap and not an empty store.

- [ ] **Step 2: Run and compare**

```bash
cd performance-tests && npx playwright test scenarios/structure-pending-changes
```
Then run the same actions with `?plugin=0` (a second `test()` in the spec, `name` suffix `-off`). Expected: the per-call cost with the plugin is within 2× of the plugin-off run (the mark path removes nothing, so it should be cheaper than a real removal; the insert pays one O(1,000) store rebuild). Quote both means in the PR description. If an insert costs more than 2×, profile `PendingStore#insertRows()` first.

- [ ] **Step 3: The existing scenarios that cross the touched code** (`sorting`, `sorting-pending-changes`, `filtering`, `undo-remove-rows`):

```bash
cd performance-tests && npx playwright test scenarios/sorting scenarios/sorting-pending-changes scenarios/filtering scenarios/undo-remove-rows
```
Expected: within noise of the numbers recorded before this stage (stage 3's README entry for the two sorting ones).

- [ ] **Step 4: Commit**

```bash
git add performance-tests/scenarios/structure-pending-changes performance-tests/README.md
git commit -m "DEV-4370: Add a performance scenario for pending inserts and marks"
```

---

### Task 18: Visual test

**Files:** `examples/next/visual-tests/js/demo/src/demos/pendingChanges/` (the stage 2 demo), `visual-tests/tests/js-only/pending-changes/pending-changes-structure.spec.ts` (create), `visual-tests/visual-budget.json`. Load the `visual-testing` skill first.

- [ ] **Step 1:** In the stage 2 demo route, add a second grid (or a `?structure=1` variant, whichever the route's pattern allows) with array rows, one inserted row (`alter('insert_row_below', 0, 1)` plus a typed value) and one marked row (`alter('remove_row', 2, 1)`), `rowHeaders: true`.
- [ ] **Step 2:** One capture of that grid per js variant, beside a DOM assertion (`htPendingRow` and `htPendingRemoved` present), as the skill requires.
- [ ] **Step 3:** Raise `visual-tests/visual-budget.json` by the number of new captures; the PR description needs `[visual budget: N – pending rows and columns]`.
- [ ] **Step 4: Commit**

```bash
git add examples/next/visual-tests visual-tests
git commit -m "DEV-4370: Add a visual capture of pending rows"
```

---

### Task 19: Knowledge files, spec, option docs, lint and the full run

- [ ] **Step 1: Plugin `AGENTS.md`.** Add after the stage 4 section:

```markdown
## Rows and columns (stage 5)

- **The structure lives in registered index maps, not in the plugin.** `structure.ts`: a
  `physicalIndexToValue` map of flags (`INSERTED`, `REMOVED`) and a `HidingMap` (`pendingChanges.removed`) on
  each axis's mapper, registered in `enablePlugin()` in both `removed` modes (registering one later drops the
  undo history). The mapper shifts them on every insert and removal and UndoRedo snapshots them, so an undo
  inside a session restores a mark with no code here. Do not move a flag into a plugin field: stage 6 merges
  the session's steps and needs every piece of session state where UndoRedo sees it.
- **The store follows the mappers' `indexesInserted` / `indexesRemoved` local hooks** (columns only while
  `isColumnModificationAllowed()`, where a numeric prop is the physical column). Not `afterCreateRow`: the
  mapper hooks fire for every physical change, pending or not, with physical indexes. The first inserted
  index is `getFirstInsertedIndex()` (`translations/indexShift.ts`), shared with the record trackers.
- **The flag is written in `afterCreateRow` / `afterCreateCol`,** never in the mapper hook: that hook fires
  before the maps get their slots. Filler rows (`minRows`, `minSpareRows`) are never new
  (`Core#_isTrailingFillerRow()`); a paste's rows are, though both use the source `'auto'`.
- **A removal is a mark made in `beforeRemoveRow` / `beforeRemoveCol` at `Number.MAX_SAFE_INTEGER`,** which
  returns `false`. Last, so NestedRows has widened the list and an application's veto (a `false` first
  argument) is respected. Every internal `before` listener sees a removal that does not happen, the state any
  application veto produces; ColumnSummary's endpoint offset had to learn it (Task 7 of the stage 5 plan).
- **Structure pass-through sources**: `pendingChanges.commit`, `pendingChanges.discard`, `UndoRedo.undo`,
  `UndoRedo.redo`, `pendingChanges.bypass`. Not `auto` (a paste past the last row).
- **`afterCreateRow` / `afterCreateCol` fire at once, not on commit** (a spec change): a dozen plugins keep
  their state on them, and the row exists physically. `afterRemoveRow` fires only when rows go: on commit
  (source `pendingChanges.commit`) and for the inserted rows a discard removes (`pendingChanges.discard`).
  `beforeRemoveRow` fires at the mark and again at the commit.
- **A marked row's earlier edits stay in the store**, out of `cells` and out of the commit, so an undo of the
  mark shows them again.
- **Read-only through `afterGetCellMeta`,** with the meta's own `readOnly` kept in a `WeakMap` and put back
  after the mark. Never `setCellMeta()`: journaled, replayed as a user value, and it would overwrite the
  application's own `readOnly`.
- **`getChanges()` and every hook's change set use pre-commit physical indexes**; `afterChange` on commit
  uses the visual rows after the removals and the re-apply (`#renumber()` through `#structureRemovals`).
- **Commit order**: flush cells (not those of marked rows), remove marked rows then columns through
  `alter()`, close the session keeping any mark still in the data, re-apply (an inserted row makes the filter
  and the sort run again), restore the selection by record through the removals. A mark `alter()` cannot reach
  (a trimmed record) or an application vetoed at commit stays, with one warning.
- **Discard is one recorded step** (`discardChanges`); unrecorded, an undo of an earlier insert would remove
  another record. Stage 6 drops the session's steps instead.
- **Inserted rows are kept in place** by ColumnSorting (`keepRowsInPlace()`) and Filters, through
  `Core#_getRowsKeptInPlace()` and the overlay's `rowsKeptInPlace()`. Neither plugin names PendingChanges.
- **Drawing**: `htPendingRow` on every cell of a new row or column, the marker on its header (or on its first
  rendered cell with no header); `htPendingRemoved` plus `span.htPendingStrike` on a marked one (a border, for
  forced colors and empty cells). One description part at rank `PENDING_CHANGE`: "new row", "new column",
  "marked for removal".
- **Known limits.**
  - A marked record a filter or TrimRows trims at commit is not removed; it stays marked (Decision 10).
  - An inserted row an application trims with TrimRows during the session is not removed by `discard()`.
  - The "filter by value" list shows an inserted row's committed blanks.
  - The public UndoRedo step of a mark is `remove_row` with `amount: 0` (stage 6).
  - Undo of a commit (with its removals) and of a discard re-inserts data the store no longer describes
    (stage 6).
  - No "Restore row" UI or unmark API: undo or `discard()`.
  - `keepRowsInPlace()` splices once per kept row: fine for rows inserted by hand, quadratic for thousands.
  - NestedRows: see the stage 5 plan, Task 13 (fill in the outcome).
```

Update "Testing" with the new unit files, the E2E spec (`THEMES_TAG`, three legs) and the performance scenario; "Before release": three more machine-translated phrases (eight in all) and the strike-color contrast numbers from Task 12. In "Sorting, filters and summaries", **Known limits**, nothing changes.

- [ ] **Step 2: The sibling knowledge files**, one bullet each:
  - `columnSorting/AGENTS.md`: "`sortByPresetSortStates()` asks `Core#_getRowsKeptInPlace('sort')` before it resets the sequence, and puts those rows back where they were on screen (`keepRowsInPlace()`), in the sort and in the sort clear. PendingChanges keeps its inserted rows there; with no overlay the call is one `null` check."
  - `filters/AGENTS.md`: "The trim pass never trims the rows `Core#_getRowsKeptInPlace('filter')` returns, next to the pinned fixed rows."
  - `columnSummary/AGENTS.md` (only if Task 7 changed code): "`resetSetupBeforeStructureAlteration()` clears every endpoint's alter offsets first: a `beforeRemoveRow` listener after this one can veto, and the offset is consumed only in the `after` step."
  - `dataMap/valueOverlay.ts` interface JSDoc: one line naming `rowsKeptInPlace()` beside `readsCommitted()`.

- [ ] **Step 3: The spec** (`.ai/specs/2026-12-08-pending-changes-design.md`):
  - "Hooks": replace the held-back sentence with: "While a session is open, `afterChange` is held back. `afterCreateRow` / `afterCreateCol` fire at once (the row exists physically, and plugins keep their state on them); `afterRemoveRow` / `afterRemoveCol` fire only when rows really go: on commit, with source `'pendingChanges.commit'`, and for the inserted rows a discard removes (`'pendingChanges.discard'`). On commit `afterChange` fires once with the whole set. `beforeRemoveRow` fires at the mark and again at the commit."
  - `PendingChangeSet`: add "Physical indexes before the commit, in `getChanges()` and every hook. A row inserted and marked in one session is in neither list."
  - "Rows and columns": replace with the mechanism (index maps, the mark in `beforeRemoveRow`, kept edits, read-only through `afterGetCellMeta`, kept in place through `_getRowsKeptInPlace()`, carried-over marks).
  - "Commit" step 4 and "Discard" step 2: the orders from Decisions 9 and 12.
  - "Core change 1": a bullet for `rowsKeptInPlace` / `_getRowsKeptInPlace()` and `_isTrailingFillerRow()`.
  - "CSS": `htPendingRow` and `htPendingRemoved` ship in stage 5, plus `htPendingStrike` and `htPendingMarkerColumn`.
  - "Accessibility": "new row", "new column", "marked for removal".
  - "Implementation stages", item 5: append " Done:" and one line naming the mechanism.

- [ ] **Step 4: Option JSDoc** (`metaSchema.ts`, the `pendingChanges` entry), after the stage 4 paragraphs:

```
     * Rows and columns join the batch too. A row you insert is added to your data at once and marked as new
     * (the `htPendingRow` class, "new row" for screen readers); a sort or a filter applied before the commit
     * leaves it where you put it, and `discard()` removes it. A row you remove stays in your data until
     * `commit()`: with `removed: 'strike'` (the default) it is struck through and read-only, with
     * `removed: 'hide'` it is hidden; `discard()` brings it back. `getChanges()` lists them in
     * `insertedRows`, `removedRows`, `insertedColumns` and `removedColumns`, as physical indexes before the
     * commit: read the records you need before you call `commit()`.
     *
     * `afterCreateRow` and `afterCreateCol` fire when the row or column is inserted, not on commit, so save
     * new rows in `afterCommitChanges`, not in `afterCreateRow`. `afterRemoveRow` fires on commit.
```

- [ ] **Step 5: Lint**

```bash
npm run lint --prefix handsontable
cd tests && npx eslint e2e/pending-changes-structure.spec.ts fixtures/pages/PendingChangesStructurePage.ts
```
Expected: no errors. Cognitive complexity: `commit()`, `discard()`, `#onAfterRenderer`, `#onAfterGetCellMeta` and `#removeFlagged()` stay at 15 or below; extract helpers, never disable the rule.

- [ ] **Step 6: The full runs**

```bash
npm run test:unit --prefix handsontable
npm run test:types --prefix handsontable
npm run build --prefix handsontable
npm run test:e2e --prefix handsontable -- --testPathPattern='columnSorting'
npm run test:e2e --prefix handsontable -- --testPathPattern='filters'
npm run test:e2e --prefix handsontable -- --testPathPattern='columnSummary'
cd tests && npx playwright test --project=e2e-main --project=e2e-horizon --project=e2e-classic e2e/pending-changes*.spec.ts
cd tests && npx playwright test --project=e2e-main e2e/pending-edit-follows-record.spec.ts e2e/pending-edit-follows-column.spec.ts
```
Expected: PASS. Compare any red unit test with the Task 0 baseline. The two `pending-edit-follows-*` specs use the trackers Task 1 changed.

- [ ] **Step 7: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/AGENTS.md handsontable/src/plugins/columnSorting/AGENTS.md \
  handsontable/src/plugins/filters/AGENTS.md handsontable/src/plugins/columnSummary/AGENTS.md \
  handsontable/src/dataMap/valueOverlay.ts handsontable/src/dataMap/metaManager/metaSchema.ts \
  .ai/specs/2026-12-08-pending-changes-design.md
git commit -m "DEV-4370: Document pending rows and columns"
```

---

## What this stage cannot do (known limits)

1. **`afterCreateRow` / `afterCreateCol` are not held back** (Decision 7). An application that persists on them persists rows the user may discard.
2. **`discard()` fires `before/afterRemoveRow`** with source `'pendingChanges.discard'` for the inserted rows it removes.
3. **A marked record that a filter or TrimRows trims at commit is not removed**; it stays marked, with a warning (Decision 10).
4. **An inserted row the application trims with TrimRows during the session** survives `discard()` as an empty committed row.
5. **The "filter by value" list** shows an inserted row's committed blanks.
6. **Undo**: the public step of a mark reads `remove_row` with `amount: 0`; undo of a commit or a discard is not coherent with the store until stage 6.
7. **No "Restore row" item or unmark API.** Undo or `discard()`.
8. **`keepRowsInPlace()` is O(kept × rows)** per sort.
9. **NestedRows**: removals mark the whole subtree; inserts depend on Task 13's outcome (supported, or vetoed during a session with a warning).
10. **Formulas** (stage 7): HyperFormula sees the physical insert at once and a vetoed removal at each mark.
11. **`dataProvider`** (stage 8): no conflict yet; a server-backed grid would insert and remove through the provider, not through `alter()`'s data path.
12. **The axe page** is still blocked on the stage 2 color decision.

## Open questions for Marek

None blocks the work.

1. **A row marked for removal that a filter hides at commit** stays in the data, marked, with a warning (Decision 10). The alternatives: refuse the whole `commit()` while such a row exists, or add a core path that removes a trimmed record by physical index. Recommendation: keep the carry-over; it loses nothing and is visible once the filter is cleared.
2. **A "Restore row" / "Restore column" context menu item** (and `restoreRows()` / `restoreColumns()` on the plugin) for a marked row. Not in this stage; undo and `discard()` cover it. Worth adding in stage 8 with the docs, or later?

## Out of this stage

- Merging the session's steps into one on commit, and dropping them on discard (stage 6).
- Formulas (stage 7), the docs guide and the wrappers (stage 8), `showImpact` (stage 9).
- A conflict with `dataProvider` (stage 8).
