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
}
```

An object update merges into the previous settings: a key left out keeps its value, `undefined` means
"use the default" (a wrapper re-sends unset props on every render, so it must not warn), an invalid value
warns and keeps the previous one, and `pendingChanges: true` resets every key to its default.

### Methods

| Method | Returns | Notes |
|---|---|---|
| `start()` | `void` | Opens a session. No-op when one is open. With `autoStart: true` a session is always open. |
| `commit()` | `boolean` | Writes everything to the data source. `false` when blocked (invalid cells, `beforeCommitChanges` returned `false`) or nothing is pending. |
| `discard()` | `boolean` | Throws pending changes away and restores the display. `false` when `beforeDiscardChanges` returned `false` or nothing is pending. |
| `isActive()` | `boolean` | A session is open. |
| `hasChanges()` | `boolean` | Anything pending. |
| `getChanges()` | `PendingChangeSet` | See below. Detached copy. |
| `isCellChanged(row, column)` | `boolean` | Visual indexes. |
| `getCommittedDataAtCell(row, column)` | `unknown` | Visual indexes. The value the data source holds, ignoring the pending layer. |

After `commit()` or `discard()` with `autoStart: false`, the session closes; with `autoStart: true` a new one opens right away.

```ts
interface PendingChangeSet {
  cells: Array<{ physicalRow: number; prop: string | number; oldValue: unknown; newValue: unknown; valid: boolean }>;
  insertedRows: number[];     // physical indexes
  removedRows: number[];      // physical indexes
  insertedColumns: number[];  // physical indexes
  removedColumns: number[];   // physical indexes
}
```

A cell whose pending value equals its committed value again (user typed the old value back) drops out of `cells`.

### Hooks

| Hook | Args | Cancelable |
|---|---|---|
| `afterStartChanges` | – | no. Fires on the first real change of a session, not on `start()` (AG Grid `batchEditingStarted`). |
| `beforeCommitChanges` | `changes` | `false` cancels |
| `afterCommitChanges` | `changes` | no |
| `beforeDiscardChanges` | `changes` | `false` cancels |
| `afterDiscardChanges` | `changes` | no |

While a session is open, `afterChange`, `afterCreateRow`, `afterRemoveRow`, `afterCreateCol` and `afterRemoveCol` are held back. On commit they fire once, with the whole set (`afterChange` source `'pendingChanges.commit'`). On discard they never fire. `beforeChange`, `beforeCreateRow` etc. and validators run on every action as today, so an app can still reject or rewrite single edits.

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

`commit()` announces "1 change saved" or "[count] changes saved", `discard()` "Changes discarded": polite, through the core announcer, only with `ariaTags` on and only when the call returns `true`, before `afterChange`. A later polite announcement within 100 ms replaces it.

## Architecture

### Files

`handsontable/src/plugins/pendingChanges/`:

- `pendingChanges.ts`: plugin lifecycle, API, hooks, session, held-back events.
- `pendingStore.ts`: pure data structure, no DOM and no `hot`. Cells keyed by `physicalRow × prop` as `{ committed, pending }`, plus inserted and removed row and column sets. Remaps physical indexes when rows or columns are inserted or removed.
- `decoration.ts`: adds and removes the CSS classes in the cell render path (pattern of `asyncValues/decoration.ts`).
- `types.ts`, `feature.json`, `index.ts`, `AGENTS.md` (+ `CLAUDE.md` symlink), `__tests__/`.

### Core change 1: value overlay in the data layer

The overlay cannot live in `DataMap` alone: the undo journal reads old and new values through `DataSource#getRawAtCellByProp()` (`writeChange()` in `core.ts`), and `getSourceDataAtCell()` reads through `DataSource#getAtPhysicalCell()`, and both bypass `DataMap`. So the seam spans `DataMap` and `DataSource`.

- Core holds one private `CellValueOverlay` (`dataMap/valueOverlay.ts`: `has(physicalRow, prop)`, `get(physicalRow, prop)`, `write(physicalRow, prop, value, committed)`, `holdChanges(changes, source)`), set with `Core#_setValueOverlay()` and read with `Core#_getValueOverlay()`. The plugin registers it in `enablePlugin()` and removes it in `disablePlugin()`. Addresses are physical rows.
- The overlay is consulted at these primitives, and nowhere else:
  - `DataMap#readCell` (through its raw read): overlay first, then the data source.
  - `DataMap#setAtPhysicalRow`: the write is offered to the overlay after `modifyData`, `valueSetter` and dot notation ran as today; when it takes the write, the data source is not written.
  - `DataMap#getAtColumnForRows`: its fast loop reads the rows directly, so it is off while an overlay is registered and every cell goes through the per-cell read.
  - `DataSource#getAtPhysicalCell` and `DataSource#getRawAtCellByProp`: overlay first. The undo journal reads through the second, so during a session it journals pending values, and an undo inside a session updates the overlay.
  - `DataSource#setAtCell`: the write is offered to the overlay.
  - `DataSource#getData`: its fast path clones the rows, so it is off while an overlay is registered and the read goes through `getByRange()`, cell by cell.
- Props are normalised by `toOverlayProp()` (`dataSource.ts`) at every one of those sites: a numeric string in an array row becomes its index, so `'1'` and `1` are one cell. An accessor function is its own address, compared by identity.
- `applyChanges()` asks `holdChanges(changes, source)` before it fires `afterChange` (`runAfterChangeUnlessHeld()` in `core.ts`); `true` means the overlay holds the call back and core does not fire it. The plugin answers `true` exactly while a session is open.
- The committed layer is read with `Core#_runWithoutValueOverlay(fn)`, which hides the overlay from every primitive for the duration of `fn` (nested calls count). It replaces the `{ layer: 'committed' }` read option first planned here.
- Without the plugin the cost is one `null` check per read and write.
- `'pendingChanges.bypass'` as the change source writes straight to the data source even during a session (AG Grid `setDataValue(..., 'data')`): for server pushes during a long edit.

### Who reads which layer

- Pending layer (default): renderer, editors, copy/paste, autofill, validators, `getDataAtCell`, `getSourceDataAtCell`, `getData`, `getSourceData`, export.
- Committed layer, only while the plugin is active: `columnSorting` / `multiColumnSorting` (`_getDataAtColumnForRows`), `filters` (condition values and the value list), `columnSummary`. Each wraps its read in `Core#_runWithoutValueOverlay()`. Sort and filter results stay as they are until commit; a user editing a sorted column does not see the row jump.
- Formulas: an overlay write also goes to HyperFormula (`setCellContents`), so dependents recalculate at once. Values HyperFormula computes are written to the overlay, not to the source. `discard()` restores the committed contents in HyperFormula in one HF batch.

### Rows and columns

- Inserted: inserted physically through the existing `alter` path and recorded in the store. Sorting and filters keep them at their position (left out of the sort). Discard removes them physically.
- Removed: stay in the data source. `removed: 'strike'` marks them `htPendingRemoved` and makes their cells read-only through meta. `removed: 'hide'` hides them through a new `HidingMap` `pendingChanges.removed`. Discard clears the mark or the map; commit removes them for real.
- A cell edit inside an inserted row is part of that row, not a separate `cells` entry. Removing a row drops its pending cell edits.

### Commit

1. With `blockCommitOnInvalid`, any pending cell with `valid === false` → return `false`, nothing changes, session stays open.
2. `beforeCommitChanges(changes)`: `false` → return `false`.
3. Inside `hot.batch()`: flush overlay values to the data source, remove pending-removed rows and columns, clear the store and the decorations. The flush runs under `Core#_runWithoutValueOverlay()` (otherwise the writes go straight back into the store) and writes each cell raw, with `DataSource#setAtCell(physicalRow, prop, value, true)`, journaled with `recordCellChange()` the way core's `writeSourceChange()` does. `modifySourceData` still runs. There is no `valueSetter` (the edit ran it before the value reached the store; a second run would apply it twice), no `sourceDataValidator` (an edit never runs it, so a value the grid accepted cannot be refused at commit) and no `afterSetSourceDataAtCell`.
4. Fire `afterChange` once, built from the store (one tuple per pending cell, source `'pendingChanges.commit'`), then the structure hooks for stage 5 (`afterCreateRow` / `afterRemoveRow` / `afterCreateCol` / `afterRemoveCol`), then `afterCommitChanges(changes)`. Core's own `afterChange` calls during the session are dropped, not queued.
5. Sorting and filters recalculate on the new data.

### Discard

1. `beforeDiscardChanges(changes)`: `false` → return `false`.
2. Inside `hot.batch()`: clear the overlay, remove inserted rows and columns, restore removed ones, restore HyperFormula, clear decorations.
3. `afterDiscardChanges(changes)`. No change events.

### Core change 2: undo/redo

- During a session each action is its own undo step, as today; undo of a pending edit updates the overlay.
- On commit, the session's steps are replaced by one combined step. On discard, they are removed from history.
- Needs a small `undoRedo` method to merge or drop a range of steps (the data journal already records cell and structure operations by physical index).

### Interactions

- `dataProvider`: registered as a conflict in PR 1 (plugin throws or warns per the `base` plugin conflict contract).
- `loadData` / `updateData` / `updateSettings({ data })`: clears pending changes without events (source data replaced).
- `disablePlugin()` with pending changes: discards them (no events) and warns once.
- `nestedRows`, `mergeCells`, `trimRows`, `hiddenRows`, `manualRowMove`: covered in tests; the store keys by physical index, so moves and hides do not break it.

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
  - its column declares `dependsOn: Array<string | number>` (props or physical column indexes of the same row) and one of those cells in its row is pending. This covers computed columns built with `valueGetter` or a renderer.
- The committed value of a dependent is captured the first time it becomes a dependent in a session (formulas: the engine's value before the first pending write reached it; declared columns: the cell's value read with the overlay suspended).
- Display: class `htPendingImpact` and, for numbers, a signed difference with an arrow (`↑` / `↓`) next to the new value; for non-numbers, the old value crossed out, like `showPrevious`. Difference formatting uses the cell's own number format.
- `getChanges()` gets `affected: Array<{ physicalRow, prop, oldValue, newValue }>`, reported but never written on commit (the dependents recalculate by themselves).
- Not in scope: dependents in other rows for declared columns (only formulas reach across rows), and computed columns without `dependsOn`.

## Errors and edge cases

- `commit()` / `discard()` without pending changes return `false` and fire no hooks.
- A hook handler that throws during commit leaves the data source untouched if it throws before step 3; once step 3 starts, the flush finishes and the error is rethrown after the held-back events.
- Invalid cells are reported through `getChanges()` (`valid` copied from meta) so the app can show which cells block the save.

## Testing

- Unit (Jest): `pendingStore` (set, revert to committed drops the entry, index remap on insert/remove, inserted-row edits), DataMap overlay read and write and the `committed` layer, held-back event queue.
- E2E (Playwright, `tests/e2e/`): edit → highlight → commit → `afterChange` once; discard restores values and fires nothing; sort and filter keep committed order until commit; formulas recalculate from pending values and restore on discard; copy/paste and autofill land as pending; `blockCommitOnInvalid`; undo inside a session and one step after commit; rows and columns with both `removed` modes; `autoStart: false` flow; `'pendingChanges.bypass'`.
- Type tests for options, methods and hooks.
- Visual test for the three CSS classes in the main themes.
- Performance: one scenario editing 10k cells then committing, to compare against the base branch.

## Implementation stages (one PR)

1. `pendingStore` + DataMap overlay + plugin skeleton (cells only, commit, discard, held-back `afterChange`).
2. Decorations, theme tokens, a11y cues, `showPrevious`.
3. Committed reads in sorting, filters, columnSummary.
4. Validation gate, `autoStart: false`, bypass source. `commit()` waits for, or refuses during, validations still in flight: an edit to a cell with an async validator (every `numeric` cell) reaches the store a task later, so a `commit()` in the same task would leave it for the next session (found in the stage 1 demo).
5. Rows and columns (both `removed` modes).
6. Undo/redo merge and drop.
7. Formulas.
8. Docs guide, API reference, changelog, wrappers prop types.
9. Impact on dependent cells (`showImpact`, `dependsOn`, `getChanges().affected`). Beyond AG Grid; may ship as a follow-up PR.
