# PendingChanges – Stage 7 Implementation Plan (Formulas / HyperFormula)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** With the Formulas plugin on, formulas recalculate from PENDING values (Marek's decision): a dependent (`=SUM(...)`, a total column) updates the moment the user edits, while the session is open. `discard()` puts the engine back on the committed values. After `commit()` the engine and the data source agree. Values HyperFormula computes are never pending changes: they are not in the store and not in `getChanges().cells` (stage 9 reports them as `affected`).

**Architecture:** One invariant: **the engine always holds what the grid shows (the pending layer), cell for cell.** Formulas already keeps it on every edit, because its write hooks (`afterSetDataAtCell`, `beforeChangeRender`, `afterSetSourceDataAtCell`) fire per write and are not held back. What is missing is every point where the pending layer changes WITHOUT a write hook: `discard()`, the silent session ends (disable, a sheet switch), and a `'pendingChanges.bypass'` write to a cell that keeps its pending value. For those, PendingChanges hands Formulas a list of cells through one new `@private` method, `Formulas#_writeCellsToEngine(changes)`, which reuses the path an undo of the same edits takes (`#writeSourceChangesToEngine(changes, true)`: one engine batch, one recalculation, other grids on the engine repainted, dependents validated). The dependency runs one way, PendingChanges → Formulas through `hot.getPlugin('formulas')`, typed structurally, the way `commit()` already reaches Filters and the sorting plugins. Formulas never learns PendingChanges exists. HyperFormula's own undo stack is not used.

**Tech Stack:** TypeScript, Jest (jsdom) unit tests with a real HyperFormula engine, Playwright E2E in `tests/e2e/`.

**Spec:** `.ai/specs/2026-12-08-pending-changes-design.md` ("Who reads which layer" → Formulas, "Discard" step 2, "Implementation stages" item 7). Earlier plans: `.ai/plans/2026-12-08-pending-changes-stage-1.md` to `-stage-5.md` (stage 3 Decision 5 and open question 9; stage 5 Decision 16, row "Formulas"). Read `handsontable/src/plugins/formulas/AGENTS.md` fully before Task 2: "Undo/redo: the plugin observes", "A change the Core can reject reaches the engine only when the Core applies it", "External engine changes", "`batchEvaluation`".

**Branch:** `feature/DEV-4370_Pending-Changes`. Local only: commit, never push.

---

## What happens today (probe on the branch, 2026-12-08, stage 4 code)

A throwaway Jest file (deleted) with `data: [[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)'], [100, 200, '=A3*2']]`, `pendingChanges: true`, `formulas: { engine, sheetName: 'S' }`:

| Question | Observed |
|---|---|
| Does the engine get pending values? | **Yes, already.** `setDataAtCell(0, 0, 5)`: engine A1 = 5, C1 reads 7, C2 reads 15. Formulas writes from `afterSetDataAtCell`, which is not held. A cell with a validator and `allowInvalid: false` reaches the engine a task later (`beforeChangeRender`), a rejected value never. |
| What does the source hold? | The committed values: `[[1, 2, '=A1+B1'], …]`. Unchanged until `commit()`. |
| What does `getChanges()` show for dependents? | Nothing. `cells` holds the edited cell only. Computed values are served from the engine at read time (`modifyData`), never written anywhere. |
| What does `discard()` leave in the engine? | **The pending values (bug).** Engine A1 stays 5, the grid shows A1 = 1 next to C1 = 7. A later `commit()` of another cell keeps the stale content for good. |
| A formula typed as a pending value | Works: `setDataAtCell(0, 1, '=A1*2')` stores the text in the store (`newValue: '=A1*2'`), the engine evaluates it, the grid shows the result, the source keeps `2`. Editing a formula cell works the same way. After `discard()` the engine keeps both formulas (same bug). |
| `getCommittedDataAtCell()` of a formula cell or a dependent | **The pending-derived value** (7 for C1), because the committed read still ends in Formulas' `modifyData`, which answers from the engine. `showPrevious` therefore crosses out the NEW result of an edited formula cell. |
| Sorting a formula column during a session | Uses pending-derived values (stage 3 open question 9 confirmed): `_runOnCommittedValues('sort', …)` reads `[3, 11, -2000]` for column C after A3 was set to -1000. |
| ColumnSummary over a formula column | Follows the engine: 214 → 222 during the session (it refreshes on `afterFormulasValuesUpdate`), and the 222 is written to the SOURCE (pass-through source). After `discard()` it stays 222, because nothing recalculates. |
| A `'pendingChanges.bypass'` write to a pending cell | **Engine and grid disagree (bug).** Source A1 = 50, grid A1 = 5 (pending), engine A1 = 50, C1 shows 52. |
| Another grid on the same engine, a named expression | See pending-derived values during the session (`=S!A1*3` → 15, `=TOTAL` → 115) and keep them after `discard()` (same bug). |
| Undo inside a session | Works: the undo writes the store and Formulas feeds the engine (`#restoredWrites`). |
| `updateSettings({})` during a session | Consistent: `getSourceDataArray()` reads through the overlay, so the resync feeds pending values. |
| A row inserted during a session (stage 5 not built yet) | Formulas writes the rewritten formula text back with `setSourceDataAtCell(…, 'Formulas.syncSourceData')`, and every rewritten formula becomes a pending cell in `cells` (`'=A1+B1'` → `'=A2+B2'`). |

So the "learn" half exists. Stage 7 is the "revert" half, the points where the two layers drift, and the rules for everything that reads computed values.

---

## Decisions (settled here, each with its reasoning)

### 1. The engine learns pending values through Formulas' existing hooks. Nothing new pushes them.

The spec's "an overlay write also goes to HyperFormula (`setCellContents`)" is already true, one layer up: `setDataAtCell()` fires `afterSetDataAtCell` (and `beforeChangeRender` for a change the Core can reject), `setSourceDataAtCell()` fires `afterSetSourceDataAtCell`, and Formulas writes the engine from them with its validation split, its `valueGetter` projection, its text escaping and its `#syncedContent` record. A second push from the overlay would write every cell twice and bypass all four. Stage 7 pins this with tests and adds nothing on the edit path.

The invariant every test of this stage checks: `engine.getSheetSerialized(sheetId)` equals `hot.getSourceDataArray()` (which reads through the overlay) at every quiet point.

### 2. `discard()` reverts by re-feeding the committed values of the changed cells, in one engine batch. Not HF undo.

- **HF undo is ruled out by Formulas' own rules** (`formulas/AGENTS.md`, "the engine's own stack is never used"): the engine's stack holds entries the grid never made (the validation probe's batches, another grid's writes on a shared engine, a host's own calls), drops its oldest entry at `undoLimit`, and has no "undo to this mark". A session can be hundreds of entries deep with foreign ones between them.
- **Re-feeding is what Formulas already does for an undo.** `restoreState()` with an unchanged structure writes the held cell writes into the engine through `#writeSourceChangesToEngine(changes, true)`: one `runEngineBatch()`, so one recalculation and one `valuesUpdated`; `withPluginEngineWrite`, so every other grid on the engine paints once; `validateDependentCells()` once over the union. A discard is "undo every pending edit", so it takes the same path with the same known limits (a formula cell edited and reverted while the rows are sorted gets its source text back, exactly as its undo does).
- **The seam:** a new `@private` `Formulas#_writeCellsToEngine(changes: CellChange[])` in the `afterSetSourceDataAtCell` format (`[physicalRow, prop, oldValue, newValue]`). PendingChanges calls it through `hot.getPlugin('formulas')` behind a structural type (`FormulaEngineView`), checking `.enabled` (never `isEnabled()`: a license can leave the setting on and the plugin off). Stage 3 set this pattern for Filters and the sorting plugins.
- **What is fed:** the store's entries read right before the session closes, as `[physicalRow, prop, pending, committed]`. Committed is the raw source value the store recorded (formula text for a formula cell), which is what the undo journal would hold. Read from the store AFTER stage 5's discard removed the inserted rows, so the physical indexes are the ones the grid has then.
- **When:** after `#closeSession()`, so the dependent validation and any listener read committed values, and before `render()`.
- **`commit()` writes nothing to the engine.** The engine already holds every pending value, and the flush writes the same values into the source raw (`DataSource#setAtCell`, no `afterSetSourceDataAtCell`). A test pins zero `setCellContents` calls during a commit.

### 3. Computed values live in the engine only

They are read at render and at `getDataAtCell()` time through Formulas' `modifyData`. Nothing writes them to the store, `getChanges().cells` does not list them, `isCellChanged()` is `false` for them, they get no `htPendingCell`, and the commit's `afterChange` holds the edited cells only. The probe confirms all of it; Task 1 pins it. Stage 9 adds `affected`.

**The one thing Formulas does write back is formula TEXT** (`#syncFormulasToSourceData()`, source `'Formulas.syncSourceData'`): the engine rewrote a reference, and the source must hold the same text. That is a source change, not a computed value. Two cases, told apart by what caused the rewrite:

- **A physical structure change** (stage 5: an inserted row or column, the removals a commit or a discard makes, a bypass change). The source rows have really moved, so the rewritten text belongs in the source at once: the overlay declines the write. A cell that already holds a pending value takes the new text as its pending value instead (the store keeps its committed text). Without this, every formula below an inserted row became a pending cell (probe), and a discard of a bypass insert would leave the source with text for the old layout.
- **A cell move** (`moveCells`: cut and paste, a dragged selection). The moved values are pending, so the formulas HyperFormula rewrote to follow them must be pending too, or a discard would put the values back and leave the references pointing at the empty destination. They stay ordinary pending cells, as today: listed in `cells`, written by `commit()`, dropped by `discard()`.

The plugin knows which case it is from its own listeners on the four structure `after*` hooks: one at `Number.MIN_SAFE_INTEGER` sets `#structureWriteBack`, one at `Number.MAX_SAFE_INTEGER` clears it. Formulas runs its write-back synchronously inside its own listener of the same hook, between the two.

### 4. Formula text is a pending value like any other

Typing `=A1*2` into a plain cell, or editing a formula cell, stores the TEXT in the store. The engine evaluates it (Decision 1), the grid shows the result, `cells[].newValue` is the text, and `commit()` writes the text to the source. Autofill and paste of formulas land the same way (Formulas adjusts the references before the write).

**The committed side of such a cell needs one fix.** `getCommittedDataAtCell()` and `showPrevious` read the cell with the overlay suspended, but Formulas answers that read from the engine, which holds the pending formula. For a cell the store holds, when Formulas is on and the committed or the pending raw value is a formula, both return the store's committed raw value: `2` for a plain cell that became `=A1*2`, the text `=A1+B1` for a formula cell that was edited. The old computed result is gone from the engine at that point; keeping it is stage 9's capture. For an unchanged formula cell `getCommittedDataAtCell()` returns the value calculated from pending inputs; the JSDoc says so.

### 5. Sorting and filtering a formula column: accept pending-derived values, and document it

During a session the sort gather, the filter conditions and the "filter by value" list read committed values for plain cells (stage 3) and **pending-derived values for formula cells**, because the engine is the only place a computed value exists and it holds one state.

- **Rejected: committed computed copies.** They need either a second evaluation of the sheet on committed inputs (a second engine, or a suspend/re-feed/read/re-feed round trip per sort) or a snapshot of every dependent's value taken before the first pending write reaches it, kept current across sorts, moves and structure changes. The second is exactly the capture stage 9 builds for `affected`. If Marek wants committed sorting of formula columns, it is a small addition on top of stage 9, not a stage 7 mechanism.
- **Nothing jumps while the user types.** A sort applied before the edit is not run again during the session (stage 3), so rows keep their places either way. Only a sort or a filter the user applies DURING the session on a formula column uses the live results.
- **`commit()` must re-apply for dependents too.** Stage 3 re-filters and re-sorts when a committed cell is in a filtered or sorted column. With Formulas, a committed cell in column A changes the formula column D, and a grid sorted by D would keep a stale order. So the set of relevant columns grows by the columns of the committed cells' formula dependents on the grid's own sheet, read from the engine's dependency graph through a second `@private` method, `Formulas#_getDependentColumns(cells)`. It is asked only when a filter or a sort is active.

### 6. ColumnSummary over a formula column follows the engine

Stage 3 made summaries read committed values. That holds for plain cells. A summary whose source column holds formula cells reads their pending-derived results (the read ends in the engine), ColumnSummary refreshes it on `afterFormulasValuesUpdate` during the session, and the result goes to the source (its sources pass through). Accepted and documented, for the same reason as Decision 5. After `discard()` the re-feed fires `afterFormulasValuesUpdate`, so the summary recalculates and returns to its committed value with no extra code; Task 10 pins it. The docs recommend a `=SUM()` formula for a total that must follow pending edits everywhere, and note that a ColumnSummary total of a PLAIN column stays committed while a formula total does not.

### 7. Structure (stage 5) with formulas

- **Inserted rows and columns** reach the engine at once (`afterCreateRow` fires at once), references shift at once, and the rewritten text goes to the source (Decision 3). `discard()` removes them physically (`'pendingChanges.discard'`), the engine shifts the references back, the write-back restores the source text.
- **Marked rows and columns stay in the engine until commit, so formula references see them,** with their pending values (stage 5 keeps a marked row's edits in the store). `SUM(A1:A5)` keeps counting a struck-through or hidden row. This is the brief's requirement and the cheapest behaviour: a mark is a vetoed removal, and the engine never hears of a vetoed removal.
- **A mark leaves `AxisSyncer#setRemovedHfIndexes()` set** (Formulas' `beforeRemoveRow` ran before the plugin's veto). Every application veto already does that; the next real removal overwrites the list. Task 8 pins that the next removal removes the right engine rows.
- **`commit()` removes the marked structure with the overlay suspended**, in the same `_runWithoutValueOverlay()` as the cell flush, so the write-back of that removal (references into the removed rows become `#REF!`, references below shift) reaches the source. With the overlay in force a cell still in the store would take the text as a pending value and lose it when the session closes.
- **`discard()` re-feeds after its removals**, from the store's entries as they are then (Decision 2).

### 8. Named expressions, several sheets, a shared engine

- **One engine, one state.** A pending value in this grid's sheet is visible to every formula that reads it: another grid on the same engine, another sheet of a workbook, a named expression. They show pending-derived values while the session is open, and they are repainted with the committed ones on `discard()` (the re-feed runs in a plugin engine write scope). An isolated copy of the engine per session is ruled out by cost and by the two-way sync it would need. Documented.
- **A named expression is engine state, not a cell.** Changing one is not a pending change and is not reverted by `discard()`.
- **`afterFormulasValuesUpdate` fires during the session** (it is Formulas' hook, not a "data changed" signal). Documented: an app that persists computed values must do it on `afterChange` / `afterCommitChanges`.
- **A sheet switch in the sheets bar ends the session silently today** (the switch is a load, and a load drops the store) and would leave the departed sheet's pending values in the engine, where other sheets keep reading them. The plugin re-feeds the committed values on `beforeSheetTabChange`, before the switch. Whether a switch should drop pending changes at all is a question for Marek (below); this stage only keeps the engine clean under today's rule.
- **`disablePlugin()` with pending changes** (the warning path) re-feeds too.
- **Known limits:** a grid built from an engine sheet without `data` reads the engine as its data source, so a settings update reloads the pending values as data and ends the session; PendingChanges with such a grid is documented as unsupported. `hot.destroy()` with pending changes leaves them in an engine the host passed in; call `discard()` first.

### 9. Undo interplay (stage 6 has no plan yet: assumptions)

- **Inside a session** nothing changes: each edit is a step, its undo writes the store, and Formulas feeds the engine from `#restoredWrites`. Pinned in Task 12.
- **Assumed of stage 6:** (a) on `commit()` the session's steps become one step whose "before" plugin state is the first step's and whose "after" state is the commit's, so Formulas' `captureState()` versions stay a matching pair; (b) on `discard()` the session's steps are dropped and the discard records no step; (c) an undo of the commit step writes the data source, not the store (the probe shows it becomes a pending change today).
- **What stage 7 adds to that:** the discard's re-feed draws a new Formulas `dataVersion` (`#markDataChanged()`), which is right (the engine changed), and it must run where stage 6 runs the rest of the discard, so no step of its own appears. Task 12 states the invariant as a test that holds whatever stage 6 decided: after any of undo, redo, commit, discard, the engine equals what the grid shows.
- If stage 6 is not merged when this stage starts, Task 12 covers the in-session cases only and the two commit/discard cases move to stage 6's plan.

### 10. Performance

- **Edit:** unchanged, one engine write per edit as without the plugin.
- **Commit:** zero engine writes and zero recalculations (Decision 2), whatever the number of cells. Pinned.
- **Discard:** N `setCellContents` in ONE engine batch, one recalculation, one `valuesUpdated`, one dependent-validation pass. Never a loop of `setSourceDataAtCell()` calls: the forward path writes cell by cell (a batch is not nestable in the engine) and would recalculate N times. Pinned by a `valuesUpdated` count, and measured for 10,000 cells in Task 13.
- **Commit's dependents walk** (Decision 5) runs only with an active filter or sort and Formulas on.
- **`batchEvaluation`:** the re-feed goes through `runEngineBatch()`, so it joins an evaluation hold as every plugin write does.

---

## Assumptions to verify (guessed while planning; check before relying on them)

1. **Stages 5 and 6 are merged.** Tasks 7 and 8 need stage 5's structure state; the names used here (`#flushCells()`, `'pendingChanges.discard'`, the discard and commit order) come from the stage 5 PLAN, so read the code. Tasks 1 to 6 and 9 to 11 only need stage 4.
2. **`#writeSourceChangesToEngine(changes, true)` has no undo-only side effect.** Read `#runRestoreWrite()` and `#trackOwnEngineWrite()` in `formulas.ts` before Task 2. If one assumes an undo is running, add a third mode instead of reusing `restored`.
3. **`hot.getPlugin('formulas')` returns `undefined` when the plugin is not registered** (stage 3 relies on the same for `'filters'`).
4. **`setSourceDataAtCell()` never reaches `holdChanges()` and fires no `afterChange`**, so a declined write-back needs no matching `holdChanges()` answer.
5. **An `afterChange` listener at `Number.MIN_SAFE_INTEGER` runs before the application's**, and a bypass `setDataAtCell()` fires `afterChange` with its source (stage 3's pass-through tests show the second).
6. **`beforeSheetTabChange`** fires before the bar touches the grid, with Formulas still bound to the departing sheet, and a listener that ran before ours and returned `false` reaches us as a `false` first argument. Read `sheetsBar.ts:2617` and `core/hooks`.
7. **A vetoed removal leaves `setRemovedHfIndexes()` harmless** (Decision 7).
8. **Formulas' structural write-back runs synchronously inside its own `afterCreateRow` / `afterCreateCol` / `afterRemoveRow` / `afterRemoveCol` listeners** (`formulas.ts`, the four `#syncFormulasToSourceData()` calls after the engine call), at the default `orderIndex`.
9. **`moveCells` works under PendingChanges at all.** Task 7's move test is the first to try it; if the move itself is broken, pin what is true, list it as a known limit and report it.
10. **`#collectDependentKeys()` is cheap enough for a commit** of thousands of cells with a view active. Task 9 measures it.
11. **The E2E fixture can load HyperFormula for both bundles** the way `tests/fixtures/demo/auto-link.html` does.
12. **`engine.getSheetSerialized()` equals `hot.getSourceDataArray()` on the test grids** (true in the probe). The helper is only used on grids without spare rows.

---

## File map

| File | Change |
|---|---|
| `handsontable/src/plugins/formulas/formulas.ts` | New `@private` `_writeCellsToEngine()` and `_getDependentColumns()`. No behaviour change otherwise. |
| `handsontable/src/plugins/formulas/__tests__/writeCellsToEngine.unit.js` | New. The seam in isolation. |
| `handsontable/src/plugins/pendingChanges/pendingChanges.ts` | The re-feed on discard, disable and sheet switch; the bypass repair; the committed value of a formula cell; the structural write-back rule; the dependents in the re-apply. |
| `handsontable/src/plugins/pendingChanges/__tests__/helpers/formulasGrid.js` | New. Builds a grid with a real engine; `expectEngineToMatchGrid()`. |
| `handsontable/src/plugins/pendingChanges/__tests__/formulas.unit.js` | New. Edit, discard, commit, formula text, committed value, bypass, session ends. |
| `handsontable/src/plugins/pendingChanges/__tests__/formulasStructure.unit.js` | New. Stage 5 structure with formulas, the write-back rule. |
| `handsontable/src/plugins/pendingChanges/__tests__/formulasViews.unit.js` | New. Sort, filter, ColumnSummary, the commit re-apply. |
| `handsontable/src/plugins/pendingChanges/__tests__/formulasSharedEngine.unit.js` | New. A second grid, a named expression, the sheets bar. |
| `handsontable/src/plugins/pendingChanges/__tests__/formulasUndo.unit.js` | New. Undo and redo. |
| `handsontable/src/plugins/pendingChanges/__tests__/formulasPerformance.unit.js` | New. Batch and write counts. |
| `tests/fixtures/demo/pending-changes-formulas.html` | New fixture. |
| `tests/fixtures/pages/PendingChangesFormulasPage.ts` | New page object, extends `PendingChangesPage`. |
| `tests/e2e/pending-changes-formulas.spec.ts` | New spec. |
| `handsontable/src/plugins/pendingChanges/AGENTS.md`, `handsontable/src/plugins/formulas/AGENTS.md` | New sections. |
| `.ai/specs/2026-12-08-pending-changes-design.md` | The Formulas bullet corrected. |
| `handsontable/src/dataMap/metaManager/metaSchema.ts` | A Formulas paragraph in the `pendingChanges` option JSDoc. |

---

### Task 0: Environment and baseline

- [ ] **Step 1: Check the branch and the stages**

```bash
cd /Users/marekmartuszewski/Sites/handsontable2
git branch --show-current   # feature/DEV-4370_Pending-Changes
git log --oneline | head -20
grep -n "discardChanges\|STRUCTURE_PASS_THROUGH_SOURCES" handsontable/src/plugins/pendingChanges/pendingChanges.ts | head
```

No match on the last line means stage 5 is not merged: do Tasks 1 to 6 and 9 to 16, skip Tasks 7 and 8, and say so in the report.

- [ ] **Step 2: Run the two suites this stage touches, one pattern at a time**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/formulas/__tests__/undoRedo'
```

Expected: PASS. Note any failure that exists before your change.

- [ ] **Step 3: Read** `formulas/AGENTS.md` (the four sections named in the header) and, in `formulas.ts`, `#writeSourceChangesToEngine()`, `#runRestoreWrite()`, `#syncFormulasToSourceData()`, `#collectDependentKeys()`. Settle Assumption 2 now.

---

### Task 1: Pin what already works (the engine follows a pending edit)

These tests pass before any change. They are the contract the later tasks must not break, and each is checked once by breaking it on purpose.

**Files:**
- Create: `handsontable/src/plugins/pendingChanges/__tests__/helpers/formulasGrid.js`
- Create: `handsontable/src/plugins/pendingChanges/__tests__/formulas.unit.js`

- [ ] **Step 1: Write the helper**

```js
import { HyperFormula } from 'hyperformula';
import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, Formulas } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(Formulas);

export const SHEET_NAME = 'Data';

/**
 * The default data: two inputs, a formula per row and a range formula.
 *
 * @returns {Array[]}
 */
export function createData() {
  return [
    [1, 2, '=A1+B1'],
    [10, 20, '=SUM(A1:A2)'],
    [100, 200, '=A3*2'],
  ];
}

/**
 * Builds a grid with PendingChanges and Formulas on an engine the test can read.
 *
 * @param {object} [settings] Extra grid settings.
 * @param {object} [engine] An engine to share with another grid.
 * @returns {object}
 */
export function createFormulasGrid(settings = {}, engine = HyperFormula.buildEmpty({
  licenseKey: 'internal-use-in-handsontable',
})) {
  const container = document.createElement('div');

  document.body.appendChild(container);

  const data = settings.data ?? createData();
  const hot = new Handsontable(container, {
    data,
    pendingChanges: true,
    formulas: { engine, sheetName: SHEET_NAME },
    licenseKey: TEST_LICENSE_KEY,
    ...settings,
  });
  const sheetId = () => engine.getSheetId(hot.getPlugin('formulas').sheetName);

  return {
    hot,
    engine,
    data,
    pending: hot.getPlugin('pendingChanges'),
    engineSheet: () => engine.getSheetSerialized(sheetId()),
    engineValue(row, col) {
      const value = engine.getCellValue({ sheet: sheetId(), row, col });

      return value !== null && typeof value === 'object' ? value.value : value;
    },
    destroy() {
      hot.destroy();
      container.remove();
    },
  };
}

/**
 * The invariant of stage 7: the engine holds what the grid shows.
 *
 * @param {object} grid A grid from `createFormulasGrid()`.
 */
export function expectEngineToMatchGrid(grid) {
  expect(grid.engineSheet()).toEqual(grid.hot.getSourceDataArray());
}
```

- [ ] **Step 2: Write the pinning tests**

```js
import { createFormulasGrid, expectEngineToMatchGrid } from './helpers/formulasGrid';

describe('PendingChanges with Formulas', () => {
  let grid;

  afterEach(() => {
    grid?.destroy();
    grid = null;
  });

  describe('a pending edit', () => {
    it('recalculates the dependents at once and leaves the data source alone', () => {
      grid = createFormulasGrid();

      grid.hot.setDataAtCell(0, 0, 5);

      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expect(grid.hot.getDataAtCell(1, 2)).toBe(15);
      expect(grid.data[0]).toEqual([1, 2, '=A1+B1']);
      expectEngineToMatchGrid(grid);
    });

    it('lists the edited cell only, never a dependent', () => {
      grid = createFormulasGrid();

      grid.hot.setDataAtCell(0, 0, 5);

      expect(grid.pending.getChanges().cells).toEqual([
        { physicalRow: 0, prop: 0, oldValue: 1, newValue: 5, valid: true },
      ]);
      expect(grid.pending.isCellChanged(0, 2)).toBe(false);
      expect(grid.pending.isCellChanged(1, 2)).toBe(false);
    });

    it('commits without writing the engine, and reports the edited cell only', () => {
      grid = createFormulasGrid();

      const afterChange = jest.fn();

      grid.hot.addHook('afterChange', afterChange);
      grid.hot.setDataAtCell(0, 0, 5);

      const setCellContents = jest.spyOn(grid.engine, 'setCellContents');
      const setSheetContent = jest.spyOn(grid.engine, 'setSheetContent');

      expect(grid.pending.commit()).toBe(true);

      expect(setCellContents).not.toHaveBeenCalled();
      expect(setSheetContent).not.toHaveBeenCalled();
      expect(afterChange).toHaveBeenCalledTimes(1);
      expect(afterChange).toHaveBeenCalledWith([[0, 0, 1, 5]], 'pendingChanges.commit');
      expect(grid.data[0]).toEqual([5, 2, '=A1+B1']);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expectEngineToMatchGrid(grid);
    });
  });

  describe('a formula as a pending value', () => {
    it('keeps the text pending and shows the result when typed into a plain cell', () => {
      grid = createFormulasGrid();

      grid.hot.setDataAtCell(0, 1, '=A1*20');

      expect(grid.hot.getDataAtCell(0, 1)).toBe(20);
      expect(grid.hot.getSourceDataAtCell(0, 1)).toBe('=A1*20');
      expect(grid.hot.getDataAtCell(0, 2)).toBe(21);
      expect(grid.data[0][1]).toBe(2);
      expect(grid.pending.getChanges().cells).toEqual([
        { physicalRow: 0, prop: 1, oldValue: 2, newValue: '=A1*20', valid: true },
      ]);
    });

    it('keeps an edited formula pending and commits its text', () => {
      grid = createFormulasGrid();

      grid.hot.setDataAtCell(0, 2, '=A1*10');

      expect(grid.hot.getDataAtCell(0, 2)).toBe(10);
      expect(grid.data[0][2]).toBe('=A1+B1');

      grid.pending.commit();

      expect(grid.data[0][2]).toBe('=A1*10');
      expectEngineToMatchGrid(grid);
    });
  });
});
```

- [ ] **Step 3: Run**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/formulas.unit'
```

Expected: PASS (5 tests).

- [ ] **Step 4: Prove the tests can fail.** In `formulas.ts`, make `#onAfterSetDataAtCell` return at its top, run the file: the first, third, fourth and fifth test must go red. Restore the line (`git checkout handsontable/src/plugins/formulas/formulas.ts` only if you changed nothing else there) and run again: green.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/__tests__/helpers/formulasGrid.js handsontable/src/plugins/pendingChanges/__tests__/formulas.unit.js
git commit -m "DEV-4370: Pin that HyperFormula follows a pending PendingChanges edit"
```

---

### Task 2: `Formulas#_writeCellsToEngine()`

**Files:**
- Modify: `handsontable/src/plugins/formulas/formulas.ts` (public methods block, next to `syncChangeWithEngine()`)
- Create: `handsontable/src/plugins/formulas/__tests__/writeCellsToEngine.unit.js`

- [ ] **Step 1: Write the failing test**

```js
import { HyperFormula } from 'hyperformula';
import Handsontable from '../../../base';
import { registerPlugin } from '../../registry';
import { Formulas } from '../formulas';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

describe('Formulas#_writeCellsToEngine', () => {
  let container;
  let hot;
  let engine;

  beforeAll(() => {
    registerPlugin(Formulas);
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });
    hot = new Handsontable(container, {
      data: [[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)']],
      formulas: { engine, sheetName: 'Data' },
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  const sheet = () => engine.getSheetSerialized(engine.getSheetId('Data'));

  it('writes the cells in one engine batch and leaves the data source alone', () => {
    const valuesUpdated = jest.fn();

    engine.on('valuesUpdated', valuesUpdated);

    hot.getPlugin('formulas')._writeCellsToEngine([[0, 0, 1, 5], [1, 0, 10, 50]]);

    expect(valuesUpdated).toHaveBeenCalledTimes(1);
    expect(sheet()).toEqual([[5, 2, '=A1+B1'], [50, 20, '=SUM(A1:A2)']]);
    expect(hot.getDataAtCell(0, 2)).toBe(7);
    expect(hot.getDataAtCell(1, 2)).toBe(55);
    expect(hot.getSourceData()).toEqual([[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)']]);
  });

  it('addresses a cell by its physical row when the rows are reordered', () => {
    hot.rowIndexMapper.setIndexesSequence([1, 0]);

    hot.getPlugin('formulas')._writeCellsToEngine([[1, 1, 20, 99]]);

    // Physical row 1 is on visual row 0 now.
    expect(hot.getDataAtCell(0, 1)).toBe(99);
  });

  it('writes a formula text as a formula', () => {
    hot.getPlugin('formulas')._writeCellsToEngine([[0, 1, 2, '=A1*20']]);

    expect(hot.getDataAtCell(0, 1)).toBe(20);
    expect(hot.getDataAtCell(0, 2)).toBe(21);
  });

  it('does nothing for an empty list', () => {
    const batch = jest.spyOn(engine, 'batch');

    hot.getPlugin('formulas')._writeCellsToEngine([]);

    expect(batch).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run, expect FAIL** (`_writeCellsToEngine is not a function`)

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='formulas/__tests__/writeCellsToEngine'
```

- [ ] **Step 3: Implement**

```ts
  /**
   * Writes cell contents into the engine without touching the data source: one engine batch, so one
   * recalculation, with the dependents validated and the other grids on the engine painted once. For a
   * caller that changed what the grid shows for these cells without a data write (a value overlay that
   * dropped its values). It takes the path the writes of an undo take.
   *
   * @private
   * @param {Array[]} changes The cells, in the `afterSetSourceDataAtCell` format:
   * `[physicalRow, prop, oldValue, newValue]`. `newValue` is the raw value, as the data source would hold it.
   */
  _writeCellsToEngine(changes: CellChange[]): void {
    if (!this.enabled || this.engine === null || !this.#hasOwnSheet() || changes.length === 0) {
      return;
    }

    this.#markDataChanged();
    this.#writeSourceChangesToEngine(changes, true);
  }
```

Keep it with the public methods (method ordering rule), above the private listeners. If Assumption 2 failed, give `#writeSourceChangesToEngine()` the mode it needs and keep this body two lines.

- [ ] **Step 4: Run, expect PASS.** Then the Formulas undo suite, which shares the path:

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='formulas/__tests__/writeCellsToEngine'
npm run test:unit --prefix handsontable -- --testPathPattern='formulas/__tests__/undoRedo'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/formulas/formulas.ts handsontable/src/plugins/formulas/__tests__/writeCellsToEngine.unit.js
git commit -m "DEV-4370: Add a private Formulas method that writes cells into the engine in one batch"
```

---

### Task 3: `discard()` puts the engine back on the committed values

**Files:**
- Modify: `handsontable/src/plugins/pendingChanges/pendingChanges.ts`
- Modify: `handsontable/src/plugins/pendingChanges/__tests__/formulas.unit.js`

- [ ] **Step 1: Write the failing tests** (a new `describe('discard()')` block)

```js
  describe('discard()', () => {
    it('puts the engine back on the committed values', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.setDataAtCell(2, 1, 999);

      expect(grid.pending.discard()).toBe(true);

      expect(grid.hot.getData()).toEqual([[1, 2, 3], [10, 20, 11], [100, 200, 200]]);
      expect(grid.engineSheet()).toEqual([[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)'], [100, 200, '=A3*2']]);
      expectEngineToMatchGrid(grid);
    });

    it('takes a typed formula out of the engine and puts an edited one back', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 1, '=A1*20');
      grid.hot.setDataAtCell(0, 2, '=A1*10');

      grid.pending.discard();

      expect(grid.engineSheet()[0]).toEqual([1, 2, '=A1+B1']);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
    });

    it('leaves the engine alone when beforeDiscardChanges vetoes', () => {
      grid = createFormulasGrid({ beforeDiscardChanges: () => false });
      grid.hot.setDataAtCell(0, 0, 5);

      expect(grid.pending.discard()).toBe(false);

      expect(grid.engineValue(0, 0)).toBe(5);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
    });

    it('keeps a later commit of another cell from writing a discarded value', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);
      grid.pending.discard();
      grid.hot.setDataAtCell(1, 1, 21);
      grid.pending.commit();

      expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
      expectEngineToMatchGrid(grid);
    });

    it('works without the Formulas plugin', () => {
      grid = createFormulasGrid({ formulas: false });
      grid.hot.setDataAtCell(0, 0, 5);

      expect(grid.pending.discard()).toBe(true);
      expect(grid.hot.getDataAtCell(0, 0)).toBe(1);
    });
  });
```

In the helper, `sheetId()` reads `hot.getPlugin('formulas').sheetName`; the last test does not call an engine reader, so it needs no change.

- [ ] **Step 2: Run, expect FAIL** on the first, second and fourth test (the engine keeps 5; the grid shows `[1, 2, 7]`).

- [ ] **Step 3: Implement.** Next to `FilteringView`:

```ts
/**
 * The part of the Formulas plugin the session calls: the engine is told about a cell whose shown value
 * changed without a data write.
 */
interface FormulaEngineView {
  enabled: boolean;
  _writeCellsToEngine(changes: CellChange[]): void;
}
```

A private method, with the other private helpers:

```ts
  /**
   * Tells the formula engine what the grid shows now for cells whose value changed without a data write:
   * a discarded session's cells go back to their committed values. One call, so the engine recalculates
   * once. Without the Formulas plugin it does nothing.
   *
   * @param {Array[]} changes The cells as `[physicalRow, prop, valueBefore, valueNow]`, raw values.
   */
  #writeCellsToFormulaEngine(changes: CellChange[]) {
    const formulas: FormulaEngineView | undefined = this.hot.getPlugin('formulas');

    if (formulas?.enabled === true && changes.length > 0) {
      formulas._writeCellsToEngine(changes);
    }
  }

  /**
   * The store's cells as the engine must read them once the session is gone: from the pending value back
   * to the committed one.
   *
   * @returns {Array[]}
   */
  #toCommittedEngineChanges(): CellChange[] {
    return this.#store.entries().map(({ physicalRow, prop, oldValue, newValue }) => (
      [physicalRow, prop, newValue, oldValue] as CellChange
    ));
  }
```

In `discard()` (stage 4 shape; with stage 5 merged, read the store AFTER the inserted rows were removed, still before the close):

```ts
    this.#cancelOpenEditor();

    // Read before the close empties the store. The engine holds the pending values (Formulas wrote each
    // edit), and nothing but this tells it they are gone.
    const engineChanges = this.#toCommittedEngineChanges();

    this.#markCellsChanged(changeSet);
    this.#closeSession();
    // After the close, so the dependents it validates and any listener read the committed values.
    this.#writeCellsToFormulaEngine(engineChanges);
    this.#revalidateDiscarded(changeSet);
    this.hot.render();
```

- [ ] **Step 4: Run, expect PASS**; then the whole plugin suite for regressions.

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/formulas.unit'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Put HyperFormula back on the committed values on a PendingChanges discard"
```

---

### Task 4: The session ends that fire no discard

**Files:**
- Modify: `handsontable/src/plugins/pendingChanges/pendingChanges.ts`
- Modify: `handsontable/src/plugins/pendingChanges/__tests__/formulas.unit.js`
- Create: `handsontable/src/plugins/pendingChanges/__tests__/formulasSharedEngine.unit.js` (the sheets bar case; Task 11 adds to it)

- [ ] **Step 1: Write the tests**

In `formulas.unit.js`:

```js
  describe('a session that ends without discard()', () => {
    it('puts the engine back when the plugin is disabled with pending changes', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);

      grid.hot.updateSettings({ pendingChanges: false });

      expect(grid.hot.getDataAtCell(0, 0)).toBe(1);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
      expectEngineToMatchGrid(grid);
    });

    it('holds the loaded data after loadData()', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);

      grid.hot.loadData([[7, 8, '=A1+B1']]);

      expect(grid.hot.getDataAtCell(0, 2)).toBe(15);
      expect(grid.pending.hasChanges()).toBe(false);
      expectEngineToMatchGrid(grid);
    });
  });
```

In `formulasSharedEngine.unit.js`, a workbook with two sheets where sheet `Summary` reads `=Data!A1`. Build it the way `handsontable/src/plugins/sheetsBar/__tests__/formulaSheets.unit.js` builds its workbook (copy its setup helper and registrations; do not invent the option shape), then:

```js
  it('leaves no pending value in the sheet the grid switched away from', () => {
    // On sheet "Data": a pending edit of A1 (committed 1).
    hot.setDataAtCell(0, 0, 5);

    switchToSheet('Summary'); // the helper the copied setup uses

    const dataSheetId = engine.getSheetId('Data');

    expect(engine.getCellValue({ sheet: dataSheetId, row: 0, col: 0 })).toBe(1);
    // `=Data!A1` on the sheet now shown.
    expect(hot.getDataAtCell(0, 0)).toBe(1);
  });
```

- [ ] **Step 2: Run, expect:** the disable test FAILS (engine keeps 5), the `loadData()` test PASSES (Formulas rewrites the sheet on a load; it is a pin), the sheets bar test FAILS.

- [ ] **Step 3: Implement.** In `disablePlugin()`, around the reset:

```ts
    const engineChanges = this.#toCommittedEngineChanges();

    this.hot._setValueOverlay(null);
    this.#resetSession();
    // The dropped values are still in the formula engine.
    this.#writeCellsToFormulaEngine(engineChanges);
```

In `enablePlugin()`:

```ts
    // Last: an application's listener may veto the switch first.
    this.addHook('beforeSheetTabChange', this.#onBeforeSheetTabChange, Number.MAX_SAFE_INTEGER);
```

With the private listeners:

```ts
  /**
   * A sheet switch loads another sheet's data, which ends the session silently (`afterLoadData`). The
   * formula engine keeps every sheet, so the pending values of the sheet being left would stay in it and
   * the other sheets would keep reading them. The engine gets the committed values back while the grid
   * still shows that sheet.
   *
   * @param {*} vetoed `false` when a listener before this one cancelled the switch.
   */
  #onBeforeSheetTabChange = (vetoed: unknown) => {
    if (vetoed === false || this.#store.size === 0) {
      return;
    }

    const engineChanges = this.#toCommittedEngineChanges();

    this.#dropCommitWait();
    this.#resetSession();
    this.#isActive = this.getSetting('autoStart') === true;
    this.#writeCellsToFormulaEngine(engineChanges);
    this.hot.markAllCellsChanged();
  };
```

Check Assumption 6 against `sheetsBar.ts` first: the hook's real arguments, and whether a `false` from an earlier listener reaches this one. If the hook cannot serve, leave the sheets bar test as `it.todo`, add the case to "Known limits" and to the report. Do not add a `beforeLoadData` listener in its place: core destroys the data map before that hook, and the re-feed reads the cell meta and `propToCol()`.

- [ ] **Step 4: Run, expect PASS**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/formulas'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/sheetsBar/__tests__/formulaSheets'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Clean HyperFormula when a PendingChanges session ends without a discard"
```

---

### Task 5: A bypass write keeps the engine on the pending value

Stage 4 made a `'pendingChanges.bypass'` write the new committed value of a cell that keeps its pending value. Formulas then writes the server's value into the engine from its own hook, after the overlay took the rebase, so the grid shows 5 over an engine holding 50.

**Files:**
- Modify: `handsontable/src/plugins/pendingChanges/pendingChanges.ts`
- Modify: `handsontable/src/plugins/pendingChanges/__tests__/formulas.unit.js`

- [ ] **Step 1: Write the failing tests**

```js
  describe('a bypass write to a cell that holds a pending value', () => {
    it('keeps the engine on the pending value (setDataAtCell)', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);

      grid.hot.setDataAtCell(0, 0, 50, 'pendingChanges.bypass');

      expect(grid.data[0][0]).toBe(50);
      expect(grid.hot.getDataAtCell(0, 0)).toBe(5);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expectEngineToMatchGrid(grid);
    });

    it('keeps the engine on the pending value (setSourceDataAtCell)', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);

      grid.hot.setSourceDataAtCell(0, 0, 50, 'pendingChanges.bypass');

      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expectEngineToMatchGrid(grid);
    });

    it('returns to the bypassed value on discard', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.setDataAtCell(0, 0, 50, 'pendingChanges.bypass');

      grid.pending.discard();

      expect(grid.hot.getDataAtCell(0, 2)).toBe(52);
      expectEngineToMatchGrid(grid);
    });

    it('lets a bypass write to a cell with no pending value reach the engine', () => {
      grid = createFormulasGrid();

      grid.hot.setDataAtCell(0, 0, 50, 'pendingChanges.bypass');

      expect(grid.hot.getDataAtCell(0, 2)).toBe(52);
    });
  });
```

- [ ] **Step 2: Run, expect FAIL** on the first two (C1 reads 52).

- [ ] **Step 3: Implement.** In `enablePlugin()`:

```ts
    // First, so an application's listener already reads results calculated from the pending values.
    this.addHook('afterChange', this.#onAfterBypassChange, Number.MIN_SAFE_INTEGER);
    this.addHook('afterSetSourceDataAtCell', this.#onAfterBypassSourceWrite, Number.MAX_SAFE_INTEGER);
```

Listeners and their shared helper:

```ts
  /**
   * A bypass `setDataAtCell()` write. Its rows are visual.
   *
   * @param {Array[]|null} changes The applied changes.
   * @param {string} source The change source.
   */
  #onAfterBypassChange = (changes: CellChange[] | null, source: string) => {
    if (source === BYPASS_SOURCE && changes !== null) {
      this.#keepEngineOnPendingValues(changes, row => this.hot.toPhysicalRow(row));
    }
  };

  /**
   * A bypass `setSourceDataAtCell()` write. Its rows are physical.
   *
   * @param {Array[]} changes The written changes.
   * @param {string} [source] The change source.
   */
  #onAfterBypassSourceWrite = (changes: CellChange[], source?: string) => {
    if (source === BYPASS_SOURCE) {
      this.#keepEngineOnPendingValues(changes, row => row);
    }
  };

  /**
   * A bypass write reached the data source and, through the Formulas plugin's own listener, the formula
   * engine. A cell that keeps its pending value must keep it in the engine too: the grid shows it, and
   * every formula that reads the cell is calculated from what the grid shows.
   *
   * @param {Array[]} changes The bypass changes.
   * @param {Function} toPhysicalRow Turns a change's row into a physical row.
   */
  #keepEngineOnPendingValues(changes: CellChange[], toPhysicalRow: (row: number) => number | null) {
    const engineChanges: CellChange[] = [];

    changes.forEach(([row, prop, , writtenValue]) => {
      const physicalRow = toPhysicalRow(row);

      if (physicalRow !== null && this.#store.has(physicalRow, prop)) {
        engineChanges.push([physicalRow, prop, writtenValue, this.#store.get(physicalRow, prop)] as CellChange);
      }
    });

    this.#writeCellsToFormulaEngine(engineChanges);
  }
```

`this.#store.has(physicalRow, prop)` must be asked with the prop form the store keys by (`toOverlayProp()` turns a numeric string of an array row into its index). `setDataAtCell()` reports the physical column index for array data and the property for object data, which are the stored forms; if the object-data test below fails, normalise here with the same helper `dataSource.ts` exports.

- [ ] **Step 4: Add the object-data case, run, expect PASS**

```js
    it('keeps the engine on the pending value for object rows', () => {
      grid = createFormulasGrid({
        data: [{ a: 1, b: 2, c: '=A1+B1' }],
        columns: [{ data: 'a' }, { data: 'b' }, { data: 'c' }],
      });
      grid.hot.setDataAtCell(0, 0, 5);

      grid.hot.setDataAtCell(0, 0, 50, 'pendingChanges.bypass');

      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
    });
```

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/formulas.unit'
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/passThroughSources'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Keep HyperFormula on the pending value after a PendingChanges bypass write"
```

---

### Task 6: The committed value of a cell whose old or new value is a formula

**Files:**
- Modify: `handsontable/src/plugins/pendingChanges/pendingChanges.ts` (`getCommittedDataAtCell()`, `#formatPrevious()` reads through it already)
- Modify: `handsontable/src/plugins/pendingChanges/__tests__/formulas.unit.js`

- [ ] **Step 1: Write the failing tests**

```js
  describe('getCommittedDataAtCell()', () => {
    it('returns the plain value a typed formula replaced', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 1, '=A1*20');

      expect(grid.pending.getCommittedDataAtCell(0, 1)).toBe(2);
    });

    it('returns the formula text an edited formula cell held', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 2, '=A1*10');

      expect(grid.pending.getCommittedDataAtCell(0, 2)).toBe('=A1+B1');
    });

    it('returns the formula text a plain value replaced', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 2, 42);

      expect(grid.pending.getCommittedDataAtCell(0, 2)).toBe('=A1+B1');
    });

    it('reads a plain cell with a plain pending value as before', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);

      expect(grid.pending.getCommittedDataAtCell(0, 0)).toBe(1);
    });

    it('returns the value calculated from the pending inputs for an unchanged formula cell', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);

      // Documented: the engine holds one state, so a dependent has no committed result until stage 9.
      expect(grid.pending.getCommittedDataAtCell(0, 2)).toBe(7);
    });
  });
```

And one rendering case in the existing `rendering` unit suite's style (copy its grid setup, add `formulas`), with `showPrevious: true`: after `setDataAtCell(0, 2, '=A1*10')` the cell's `del.htPendingPrevious` reads `=A1+B1` and its `.htPendingNew` reads `10`.

- [ ] **Step 2: Run, expect FAIL** on the first three (they return 20, 10 and 42).

- [ ] **Step 3: Implement**

At module level:

```ts
/**
 * Tells whether a raw cell value is a formula, the way the Formulas plugin reads one: text that starts
 * with `=`. An escaped formula (`'=text`) starts with the apostrophe, so it is not one.
 *
 * @param {*} value The raw value.
 * @returns {boolean}
 */
const isFormulaText = (value: unknown): boolean => typeof value === 'string' && value.length > 1 && value.startsWith('=');
```

```ts
  getCommittedDataAtCell(row: number, column: number): unknown {
    const address = this.#toAddress(row, column);

    if (address !== null && this.#holdsFormulaEdit(address.physicalRow, address.prop)) {
      return this.#store.getCommitted(address.physicalRow, address.prop);
    }

    return this.hot._runWithoutValueOverlay(() => this.hot.getDataAtCell(row, column));
  }
```

```ts
  /**
   * Tells whether a cell the store holds has a formula on either side, with the Formulas plugin on. A
   * read of such a cell, even past the overlay, ends in the formula engine, which holds the pending
   * content, so its committed value has to come from the store: the raw value the data source holds.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @returns {boolean}
   */
  #holdsFormulaEdit(physicalRow: number, prop: CellProp): boolean {
    if (!this.#store.has(physicalRow, prop)) {
      return false;
    }

    const formulas: FormulaEngineView | undefined = this.hot.getPlugin('formulas');

    return formulas?.enabled === true && (
      isFormulaText(this.#store.getCommitted(physicalRow, prop)) || isFormulaText(this.#store.get(physicalRow, prop))
    );
  }
```

Extend the method's JSDoc: "With the Formulas plugin: for a changed cell whose committed or pending value is a formula, the raw committed value (a formula as its text). For an unchanged formula cell, the value calculated from the pending values."

- [ ] **Step 4: Run, expect PASS**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/formulas.unit'
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/rendering'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Read the committed value of an edited formula cell from the PendingChanges store"
```

---

### Task 7: Formula text the engine rewrites (needs stage 5)

**Files:**
- Modify: `handsontable/src/plugins/pendingChanges/pendingChanges.ts`
- Create: `handsontable/src/plugins/pendingChanges/__tests__/formulasStructure.unit.js`

- [ ] **Step 1: Write the failing tests**

```js
import { createFormulasGrid, expectEngineToMatchGrid } from './helpers/formulasGrid';

describe('PendingChanges with Formulas: rewritten formula text', () => {
  let grid;

  afterEach(() => {
    grid?.destroy();
    grid = null;
  });

  it('writes the references an inserted row shifted to the data source, not to the pending changes', () => {
    grid = createFormulasGrid();

    grid.hot.alter('insert_row_above', 0);

    expect(grid.pending.getChanges().cells).toEqual([]);
    expect(grid.pending.getChanges().insertedRows).toEqual([0]);
    expect(grid.data[1][2]).toBe('=A2+B2');
    expect(grid.data[2][2]).toBe('=SUM(A2:A3)');
    expectEngineToMatchGrid(grid);
  });

  it('restores the references when the inserted row is discarded', () => {
    grid = createFormulasGrid();
    grid.hot.alter('insert_row_above', 0);

    grid.pending.discard();

    expect(grid.data).toEqual([[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)'], [100, 200, '=A3*2']]);
    expect(grid.hot.getData()).toEqual([[1, 2, 3], [10, 20, 11], [100, 200, 200]]);
    expectEngineToMatchGrid(grid);
  });

  it('shifts a pending formula in place and keeps its committed text', () => {
    grid = createFormulasGrid();
    grid.hot.setDataAtCell(0, 2, '=A1*10');

    grid.hot.alter('insert_row_above', 0);

    expect(grid.pending.getChanges().cells).toEqual([
      { physicalRow: 1, prop: 2, oldValue: '=A1+B1', newValue: '=A2*10', valid: true },
    ]);
    expect(grid.data[1][2]).toBe('=A1+B1');

    grid.pending.discard();

    expect(grid.data[0][2]).toBe('=A1+B1');
    expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
    expectEngineToMatchGrid(grid);
  });

  it('keeps the references a cell move rewrote pending, and restores them on discard', () => {
    grid = createFormulasGrid({ data: [[1, null, '=A1*2'], [null, null, null]] });

    // The move the Formulas plugin makes for a cut and paste: A1 goes to B2, and C1 follows it.
    moveCell(grid.hot, { from: [0, 0], to: [1, 1] });

    expect(grid.hot.getSourceDataAtCell(0, 2)).toBe('=B2*2');
    expect(grid.data[0][2]).toBe('=A1*2');

    grid.pending.discard();

    expect(grid.hot.getSourceDataAtCell(0, 2)).toBe('=A1*2');
    expect(grid.hot.getDataAtCell(0, 2)).toBe(2);
    expectEngineToMatchGrid(grid);
  });
});
```

`moveCell()`: write it from the setup of `handsontable/src/plugins/formulas/__tests__/` move tests (search `afterMoveCells` there and in `tests/e2e/formulas-move-cells.spec.ts`), which shows the call the plugin's move path needs. If the move does not work under PendingChanges at all (Assumption 9), replace the test with one that pins what happens, and report it.

- [ ] **Step 2: Run, expect FAIL** on the first three (every shifted formula is a pending cell; the source keeps the old text). The move test may already pass.

- [ ] **Step 3: Implement**

```ts
/**
 * The source the Formulas plugin writes rewritten formula text back with.
 */
const FORMULA_WRITE_BACK_SOURCE = 'Formulas.syncSourceData';

/**
 * The hooks that follow a physical change of the rows or columns.
 */
const STRUCTURE_AFTER_HOOKS = ['afterCreateRow', 'afterCreateCol', 'afterRemoveRow', 'afterRemoveCol'] as const;
```

A field:

```ts
  /**
   * `true` while the listeners of a structure `after*` hook run. The Formulas plugin writes the formula
   * text the engine rewrote for that change back from its own listener of the hook.
   */
  #structureWriteBack = false;
```

In `enablePlugin()`:

```ts
    STRUCTURE_AFTER_HOOKS.forEach((hookName) => {
      this.addHook(hookName, this.#onStructureListenersStart, Number.MIN_SAFE_INTEGER);
      this.addHook(hookName, this.#onStructureListenersEnd, Number.MAX_SAFE_INTEGER);
    });
```

```ts
  #onStructureListenersStart = () => {
    this.#structureWriteBack = true;
  };

  #onStructureListenersEnd = () => {
    this.#structureWriteBack = false;
  };
```

In `#onOverlayWrite()`, before the store takes the write:

```ts
    // The rows or columns moved in the data source, so the text the engine rewrote for them belongs there
    // too. A cell that holds a pending value keeps the rewrite as its pending value, below.
    if (source === FORMULA_WRITE_BACK_SOURCE && this.#structureWriteBack && !this.#store.has(physicalRow, prop)) {
      return false;
    }
```

Also clear `#structureWriteBack` in `#resetSession()`: a listener that throws between the two leaves it set.

If stage 5 already registers a listener on these hooks, keep its `orderIndex` and add these two around it; do not fold the flag into a listener that runs at the default order.

- [ ] **Step 4: Run, expect PASS**; then the stage 5 suites.

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/formulasStructure'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Write formula text a structure change rewrote past the PendingChanges store"
```

---

### Task 8: Marked rows, the commit's removal and the discard's (needs stage 5)

**Files:**
- Modify: `handsontable/src/plugins/pendingChanges/pendingChanges.ts` (the commit's structure removal, the discard's read of the store)
- Modify: `handsontable/src/plugins/pendingChanges/__tests__/formulasStructure.unit.js`

- [ ] **Step 1: Write the tests**

```js
  describe('a row marked for removal', () => {
    it('stays in the formulas until commit', () => {
      grid = createFormulasGrid();

      grid.hot.alter('remove_row', 0);

      expect(grid.pending.getChanges().removedRows).toEqual([0]);
      expect(grid.hot.getDataAtCell(1, 2)).toBe(11);
      expectEngineToMatchGrid(grid);
    });

    it('is removed from the engine and the data source by commit, which agree afterwards', () => {
      grid = createFormulasGrid();
      grid.hot.alter('remove_row', 0);

      grid.pending.commit();

      // `=SUM(A1:A2)` lost its first row; `=A3*2` moved up.
      expect(grid.data).toEqual([[10, 20, '=SUM(A1:A1)'], [100, 200, '=A2*2']]);
      expect(grid.hot.getData()).toEqual([[10, 20, 10], [100, 200, 200]]);
      expectEngineToMatchGrid(grid);
    });

    it('writes a pending formula the commit removal shifted to the data source', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(2, 1, '=A3+1');
      grid.hot.alter('remove_row', 0);

      grid.pending.commit();

      expect(grid.data[1]).toEqual([100, '=A2+1', '=A2*2']);
      expectEngineToMatchGrid(grid);
    });

    it('comes back with its values on discard', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.alter('remove_row', 0);

      grid.pending.discard();

      expect(grid.hot.getData()).toEqual([[1, 2, 3], [10, 20, 11], [100, 200, 200]]);
      expectEngineToMatchGrid(grid);
    });

    it('does not make the next real removal remove the marked row from the engine', () => {
      grid = createFormulasGrid();
      grid.hot.alter('remove_row', 0);
      grid.pending.discard();

      grid.hot.alter('remove_row', 2, 1, 'pendingChanges.bypass');

      expect(grid.engineSheet()).toEqual([[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)']]);
    });
  });

  it('re-feeds a discarded edit below a discarded inserted row at its row after the removal', () => {
    grid = createFormulasGrid();
    grid.hot.alter('insert_row_above', 0);
    grid.hot.setDataAtCell(1, 0, 5);

    grid.pending.discard();

    expect(grid.hot.getData()).toEqual([[1, 2, 3], [10, 20, 11], [100, 200, 200]]);
    expectEngineToMatchGrid(grid);
  });
```

Check the exact text HyperFormula writes for the shrunk range (`=SUM(A1:A1)`) by running the test once and reading the failure; fix the expectation only if the engine and the source agree on another text.

- [ ] **Step 2: Run.** Expected: the first, fourth and fifth pass or fail depending on stage 5; the second, third and sixth FAIL when the commit's removal runs with the overlay in force, or when `discard()` reads the store before its removals.

- [ ] **Step 3: Implement**

1. In `commit()`, run stage 5's removal of the marked structure inside the same `_runWithoutValueOverlay()` as the cell flush:

```ts
        this.hot._runWithoutValueOverlay(() => {
          this.#flushCells(changeSet);
          // Still without the overlay: the formula text the engine rewrites for the removal must reach the
          // data source. With the overlay in force, a cell the store still holds would take the text as a
          // pending value and lose it when the session closes.
          this.#removeMarkedStructure();
        });
```

2. In `discard()`, build `engineChanges` (Task 3) after the inserted rows and columns were removed and before the session closes.

- [ ] **Step 4: Run, expect PASS**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/formulasStructure'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Keep HyperFormula and the data source in step across PendingChanges row and column changes"
```

---

### Task 9: `commit()` re-applies the views for formula dependents

**Files:**
- Modify: `handsontable/src/plugins/formulas/formulas.ts` (`_getDependentColumns()`, `#collectDependentKeys()`)
- Modify: `handsontable/src/plugins/formulas/__tests__/writeCellsToEngine.unit.js`
- Modify: `handsontable/src/plugins/pendingChanges/pendingChanges.ts` (`#reapplyCommittedViews()`)
- Create: `handsontable/src/plugins/pendingChanges/__tests__/formulasViews.unit.js`

- [ ] **Step 1: Write the failing tests**

Formulas side:

```js
  describe('_getDependentColumns', () => {
    it('returns the physical columns of the formulas that read the cells, directly or not', () => {
      hot.loadData([[1, 2, '=A1+B1', '=C1*2', 5]]);

      expect(hot.getPlugin('formulas')._getDependentColumns([[0, 0]]).sort()).toEqual([2, 3]);
      expect(hot.getPlugin('formulas')._getDependentColumns([[0, 4]])).toEqual([]);
    });
  });
```

PendingChanges side (register `ColumnSorting` in the file; copy the registrations `committedViews.unit.js` uses):

```js
  it('sorts again on commit when a committed cell feeds the sorted formula column', () => {
    grid = createFormulasGrid({
      data: [[1, '=A1*10'], [2, '=A2*10'], [3, '=A3*10']],
      columnSorting: { initialConfig: { column: 1, sortOrder: 'asc' } },
    });

    grid.hot.setDataAtCell(0, 0, 9);

    // The row keeps its place while the edit is pending.
    expect(grid.hot.getDataAtCol(0)).toEqual([9, 2, 3]);

    grid.pending.commit();

    expect(grid.hot.getDataAtCol(0)).toEqual([2, 3, 9]);
  });

  it('does not sort again when no committed cell feeds the sorted column', () => {
    grid = createFormulasGrid({
      data: [[1, '=A1*10', 'x'], [2, '=A2*10', 'y']],
      columnSorting: { initialConfig: { column: 1, sortOrder: 'asc' } },
    });

    const afterColumnSort = jest.fn();

    grid.hot.addHook('afterColumnSort', afterColumnSort);
    grid.hot.setDataAtCell(0, 2, 'z');
    grid.pending.commit();

    expect(afterColumnSort).not.toHaveBeenCalled();
  });
```

Note: a sort reorders the engine rows (`setRowOrder`), and Formulas' documented sort limitation (DEV-917) applies to cross-row references. The fixtures above use same-row references only, on purpose.

- [ ] **Step 2: Run, expect FAIL** (no method; the order stays `[9, 2, 3]`).

- [ ] **Step 3: Implement**

In `formulas.ts`, let the walk report each cell it reaches (one optional parameter, the existing callers unchanged):

```ts
  #collectDependentKeys(
    addresses: FormulasCellAddress[],
    onCell?: (address: FormulasCellAddress) => void,
  ) {
    // …
        if (!visited.has(key)) {
          visited.add(key);
          queue.push(dependent);

          if (onCell !== undefined && !('start' in dependent)) {
            onCell(dependent);
          }
        }
    // …
  }
```

```ts
  /**
   * Returns the physical columns of this grid that hold a formula depending, directly or through other
   * formulas, on any of the given cells. Cells on other sheets are left out.
   *
   * @private
   * @param {Array[]} cells The cells as `[physicalRow, prop]`.
   * @returns {number[]}
   */
  _getDependentColumns(cells: Array<[number, string | number]>): number[] {
    if (!this.enabled || this.engine === null || !this.#hasOwnSheet()) {
      return [];
    }

    const addresses: FormulasCellAddress[] = [];

    cells.forEach(([physicalRow, prop]) => {
      const visualColumn = this.hot.propToCol(prop);

      if (isNumeric(visualColumn)) {
        addresses.push({
          sheet: this.sheetId as number,
          row: this.rowAxisSyncer!.getHfIndexFromPhysicalIndex(physicalRow),
          col: this.columnAxisSyncer!.getHfIndexFromVisualIndex(visualColumn as number),
        });
      }
    });

    const columns = new Set<number>();

    this.#collectDependentKeys(addresses, ({ sheet, col }) => {
      const visualColumn = sheet === this.sheetId ? this.columnAxisSyncer!.getVisualIndexFromHfIndex(col) : -1;
      const physicalColumn = visualColumn >= 0 ? this.hot.toPhysicalColumn(visualColumn) : null;

      if (physicalColumn !== null) {
        columns.add(physicalColumn);
      }
    });

    return Array.from(columns);
  }
```

In `pendingChanges.ts`, add `_getDependentColumns(cells: Array<[number, string | number]>): number[];` to `FormulaEngineView`, and in `#reapplyCommittedViews()` widen the columns before they are compared, only when a view could use them:

```ts
    const committedColumns = this.#getPhysicalColumns(changeSet);
    const filters: FilteringView | undefined = this.hot.getPlugin('filters');
    const sorting = SORTING_PLUGIN_KEYS
      .map((key): SortingView | undefined => this.hot.getPlugin(key))
      .find(plugin => plugin?.isSorted() === true);

    if (sorting !== undefined || (filters?.enabled === true && filters._getAppliedConditionColumns().length > 0)) {
      // A committed cell also changed every formula that reads it, so the columns of those formulas count.
      this.#addFormulaDependentColumns(changeSet, committedColumns);
    }
```

```ts
  /**
   * Adds the columns of the formulas that read a committed cell: their values changed with it.
   *
   * @param {object} changeSet The committed change set.
   * @param {Set<number>} columns The physical columns to add to.
   */
  #addFormulaDependentColumns(changeSet: PendingChangeSet, columns: Set<number>) {
    const formulas: FormulaEngineView | undefined = this.hot.getPlugin('formulas');

    if (formulas?.enabled !== true) {
      return;
    }

    const cells = changeSet.cells.reduce<Array<[number, string | number]>>((list, { physicalRow, prop }) => {
      if (typeof prop !== 'function') {
        list.push([physicalRow, prop]);
      }

      return list;
    }, []);

    formulas._getDependentColumns(cells).forEach(column => columns.add(column));
  }
```

Keep `#reapplyCommittedViews()` at cognitive complexity 15 or below: the existing `refilters` / `resorts` lines stay as they are and read the widened set.

- [ ] **Step 4: Run, expect PASS**, then stage 3's suites.

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='formulas/__tests__/writeCellsToEngine'
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/formulasViews'
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/committedViews'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/formulas handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Sort and filter again on a PendingChanges commit that changes a formula column"
```

---

### Task 10: Pin the views over a formula column during a session

These document Decisions 5 and 6. They pass once Tasks 3 and 9 are in.

**Files:**
- Modify: `handsontable/src/plugins/pendingChanges/__tests__/formulasViews.unit.js`

- [ ] **Step 1: Write the tests** (register `ColumnSummary` the way stage 3's summary tests do)

```js
  it('sorts a formula column applied during a session by the values calculated from the pending ones', () => {
    grid = createFormulasGrid({
      data: [[1, '=A1*10'], [2, '=A2*10'], [3, '=A3*10']],
      columnSorting: true,
    });
    grid.hot.setDataAtCell(0, 0, 9);

    grid.hot.getPlugin('columnSorting').sort({ column: 1, sortOrder: 'asc' });

    // Accepted (stage 7, Decision 5): a formula cell has one value, the engine's.
    expect(grid.hot.getDataAtCol(0)).toEqual([2, 3, 9]);
  });

  it('keeps a plain column sorted by its committed values next to a formula column', () => {
    grid = createFormulasGrid({
      data: [[1, '=A1*10'], [2, '=A2*10'], [3, '=A3*10']],
      columnSorting: true,
    });
    grid.hot.setDataAtCell(0, 0, 9);

    grid.hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

    expect(grid.hot.getDataAtCol(0)).toEqual([9, 2, 3]);
  });

  it('lets a summary of a formula column follow the pending values and return on discard', () => {
    grid = createFormulasGrid({
      data: [[1, '=A1*10'], [2, '=A2*10'], [null, null]],
      columnSummary: [{ sourceColumn: 1, type: 'sum', destinationRow: 2, destinationColumn: 1, ranges: [[0, 1]] }],
    });

    expect(grid.hot.getDataAtCell(2, 1)).toBe(30);

    grid.hot.setDataAtCell(0, 0, 9);

    expect(grid.hot.getDataAtCell(2, 1)).toBe(110);
    expect(grid.pending.getChanges().cells).toHaveLength(1);

    grid.pending.discard();

    expect(grid.hot.getDataAtCell(2, 1)).toBe(30);
    expect(grid.data[2][1]).toBe(30);
  });

  it('keeps a summary of a plain column on the committed values', () => {
    grid = createFormulasGrid({
      data: [[1, '=A1*10'], [2, '=A2*10'], [null, null]],
      columnSummary: [{ sourceColumn: 0, type: 'sum', destinationRow: 2, destinationColumn: 0, ranges: [[0, 1]] }],
    });

    grid.hot.setDataAtCell(0, 0, 9);

    expect(grid.hot.getDataAtCell(2, 0)).toBe(3);
  });
```

- [ ] **Step 2: Run**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/formulasViews'
```

Expected: PASS. If the summary does not return to 30 on discard, the re-feed did not fire `afterFormulasValuesUpdate` for this grid: read `#onEngineValuesUpdated` and the write scope `_writeCellsToEngine()` uses, and fix it in Formulas (the hook must fire for a plugin write as it does for an undo), never by calling ColumnSummary from PendingChanges.

- [ ] **Step 3: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/__tests__/formulasViews.unit.js
git commit -m "DEV-4370: Pin sorting and ColumnSummary over a formula column during a PendingChanges session"
```

---

### Task 11: A shared engine and a named expression

**Files:**
- Modify: `handsontable/src/plugins/pendingChanges/__tests__/formulasSharedEngine.unit.js`

- [ ] **Step 1: Write the tests**

```js
import { HyperFormula } from 'hyperformula';
import Handsontable from 'handsontable/base';
import { createFormulasGrid } from './helpers/formulasGrid';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

describe('PendingChanges with Formulas on a shared engine', () => {
  let grid;
  let reader;
  let readerContainer;

  beforeEach(() => {
    const engine = HyperFormula.buildEmpty({ licenseKey: 'internal-use-in-handsontable' });

    grid = createFormulasGrid({}, engine);
    engine.addNamedExpression('TOTAL', '=SUM(Data!$A$1:$A$3)');
    readerContainer = document.createElement('div');
    document.body.appendChild(readerContainer);
    reader = new Handsontable(readerContainer, {
      data: [['=Data!A1*3', '=TOTAL']],
      formulas: { engine, sheetName: 'Reader' },
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    reader.destroy();
    readerContainer.remove();
    grid.destroy();
  });

  it('shows the other grid and a named expression the pending values while the session is open', () => {
    grid.hot.setDataAtCell(0, 0, 5);

    expect(reader.getData()).toEqual([[15, 115]]);
  });

  it('gives the other grid the committed values back on discard and paints it once', () => {
    grid.hot.setDataAtCell(0, 0, 5);

    const afterRender = jest.fn();

    reader.addHook('afterRender', afterRender);
    grid.pending.discard();

    expect(reader.getData()).toEqual([[3, 111]]);
    expect(afterRender).toHaveBeenCalledTimes(1);
  });

  it('keeps both grids on the committed values after commit', () => {
    grid.hot.setDataAtCell(0, 0, 5);
    grid.pending.commit();

    expect(reader.getData()).toEqual([[15, 115]]);
    expect(grid.data[0][0]).toBe(5);
  });
});
```

- [ ] **Step 2: Run, expect PASS** (the re-feed of Task 3 runs in a plugin write scope, which paints the other grids).

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/formulasSharedEngine'
```

If `afterRender` fires twice, the re-feed painted the reader from two scopes: keep the write in ONE `_writeCellsToEngine()` call per discard.

- [ ] **Step 3: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/__tests__/formulasSharedEngine.unit.js
git commit -m "DEV-4370: Cover PendingChanges with a second grid and a named expression on one engine"
```

---

### Task 12: Undo and redo

**Files:**
- Create: `handsontable/src/plugins/pendingChanges/__tests__/formulasUndo.unit.js`

- [ ] **Step 1: Write the tests** (register `UndoRedo`)

```js
import { registerPlugin, UndoRedo } from 'handsontable/plugins';
import { createFormulasGrid, expectEngineToMatchGrid } from './helpers/formulasGrid';

registerPlugin(UndoRedo);

describe('PendingChanges with Formulas and UndoRedo', () => {
  let grid;

  afterEach(() => {
    grid?.destroy();
    grid = null;
  });

  it('keeps the engine on what the grid shows through an undo and a redo inside a session', () => {
    grid = createFormulasGrid({ undoRedo: true });

    const undoRedo = grid.hot.getPlugin('undoRedo');

    grid.hot.setDataAtCell(0, 0, 5);
    grid.hot.setDataAtCell(0, 0, 6);

    undoRedo.undo();
    expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
    expectEngineToMatchGrid(grid);

    undoRedo.undo();
    expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
    expect(grid.pending.hasChanges()).toBe(false);
    expectEngineToMatchGrid(grid);

    undoRedo.redo();
    expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
    expectEngineToMatchGrid(grid);
  });

  it('keeps the engine on what the grid shows after an undo and a redo of a commit', () => {
    grid = createFormulasGrid({ undoRedo: true });

    const undoRedo = grid.hot.getPlugin('undoRedo');

    grid.hot.setDataAtCell(0, 0, 5);
    grid.pending.commit();

    undoRedo.undo();
    expectEngineToMatchGrid(grid);
    expect(grid.hot.getDataAtCell(0, 2)).toBe(grid.hot.getDataAtCell(0, 0) + 2);

    undoRedo.redo();
    expectEngineToMatchGrid(grid);
  });

  it('keeps the engine on what the grid shows when undo is pressed after a discard', () => {
    grid = createFormulasGrid({ undoRedo: true });
    grid.hot.setDataAtCell(0, 0, 5);
    grid.pending.discard();

    grid.hot.getPlugin('undoRedo').undo();

    expectEngineToMatchGrid(grid);
    expect(grid.hot.getDataAtCell(0, 2)).toBe(grid.hot.getDataAtCell(0, 0) + 2);
  });
});
```

The second and third test assert the invariant only, so they hold whatever stage 6 decided about where an undo of a commit writes and whether a discard leaves a step.

- [ ] **Step 2: Run**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/formulasUndo'
```

Expected: PASS. A failure of the third test means the undo after a discard restored a step of the discarded session into the store without Formulas hearing of it: that is stage 6's "drop the session's steps". If stage 6 is not merged, mark the test `it.todo` with that sentence and list it in the report; do not work around it here.

- [ ] **Step 3: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/__tests__/formulasUndo.unit.js
git commit -m "DEV-4370: Cover undo and redo of PendingChanges sessions with Formulas"
```

---

### Task 13: Performance

**Files:**
- Create: `handsontable/src/plugins/pendingChanges/__tests__/formulasPerformance.unit.js`

- [ ] **Step 1: Write the count tests**

```js
import { createFormulasGrid } from './helpers/formulasGrid';

const ROWS = 200;

/**
 * A column of inputs and a column that reads it, with a total at the end.
 *
 * @returns {Array[]}
 */
function createTallData() {
  const data = Array.from({ length: ROWS }, (_, row) => [row, `=A${row + 1}*2`]);

  data.push([null, `=SUM(B1:B${ROWS})`]);

  return data;
}

describe('PendingChanges with Formulas: engine work', () => {
  let grid;

  afterEach(() => {
    grid?.destroy();
    grid = null;
  });

  const editEveryInput = () => {
    grid.hot.setDataAtCell(Array.from({ length: ROWS }, (_, row) => [row, 0, row + 1000]));
  };

  it('recalculates once for a discard of many cells', () => {
    grid = createFormulasGrid({ data: createTallData() });
    editEveryInput();

    const valuesUpdated = jest.fn();
    const setCellContents = jest.spyOn(grid.engine, 'setCellContents');

    grid.engine.on('valuesUpdated', valuesUpdated);
    grid.pending.discard();

    expect(valuesUpdated).toHaveBeenCalledTimes(1);
    expect(setCellContents).toHaveBeenCalledTimes(ROWS);
    expect(grid.hot.getDataAtCell(ROWS, 1)).toBe(ROWS * (ROWS - 1));
  });

  it('does not touch the engine on a commit of many cells', () => {
    grid = createFormulasGrid({ data: createTallData() });
    editEveryInput();

    const valuesUpdated = jest.fn();
    const setCellContents = jest.spyOn(grid.engine, 'setCellContents');

    grid.engine.on('valuesUpdated', valuesUpdated);
    grid.pending.commit();

    expect(setCellContents).not.toHaveBeenCalled();
    expect(valuesUpdated).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run, expect PASS**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/formulasPerformance'
```

- [ ] **Step 3: Measure 10,000 cells, do not assert a time.** The runner only picks up files inside the repo, so add ONE temporary `it` to this file with 10,000 rows. Time three things with `performance.now()`: one `hot.setDataAtCell()` of the 10,000 inputs (the forward write, the comparison), `discard()`, and, after the same edit again, `commit()`. Print the three with `process.stdout.write`, run the file three times, note the medians, then DELETE the temporary test.

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/formulasPerformance'
```

Record in `pendingChanges/AGENTS.md` (Task 15): the three numbers, the machine, HyperFormula's version. Expected shape: discard about the cost of the forward write, commit a small fraction of it. If the discard costs more than twice the forward write, profile `validateDependentCells()` in the restored path before anything else and report the finding instead of tuning.

- [ ] **Step 4: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/__tests__/formulasPerformance.unit.js
git commit -m "DEV-4370: Pin one HyperFormula recalculation per PendingChanges discard and none per commit"
```

---

### Task 14: Playwright E2E

Load the `handsontable-playwright-e2e` skill first. Real key presses, web-first assertions, no `waitForTimeout`.

**Files:**
- Create: `tests/fixtures/demo/pending-changes-formulas.html`
- Create: `tests/fixtures/pages/PendingChangesFormulasPage.ts`
- Create: `tests/e2e/pending-changes-formulas.spec.ts`

- [ ] **Step 1: The fixture.** Copy `tests/fixtures/demo/pending-changes-committed-views.html` whole (its theme and bundle allowlists, the license script, the `try` / `htBuildError` block), drop its `reapply` and `total` params, load HyperFormula the way `tests/fixtures/demo/auto-link.html` does (line 47, before the Handsontable bundle), and replace the grid with:

```js
    window.appData = [
      ['Bolts', 2, 10, '=B1*C1'],
      ['Nuts', 3, 20, '=B2*C2'],
      ['Washers', 4, 30, '=B3*C3'],
      ['Total', null, null, '=SUM(D1:D3)'],
    ];
    window.afterChangeCalls = [];

    const container = document.getElementById('grid');

    container.className = `ht-theme-${window.htTheme}`;

    try {
      const hot = new Handsontable(container, {
        data: window.appData,
        colHeaders: ['Item', 'Qty', 'Price', 'Value'],
        columns: [{}, { type: 'numeric' }, { type: 'numeric' }, { type: 'numeric' }],
        colWidths: [120, 80, 80, 100],
        rowHeaders: true,
        width: 460,
        height: 220,
        formulas: { engine: HyperFormula },
        pendingChanges: true,
        afterRenderer(td, row, col) {
          td.setAttribute('data-testid', `cell-${row}-${col}`);
        },
        licenseKey: window.htTestLicenseKey,
      });

      hot.addHook('afterChange', (changes, source) => {
        window.afterChangeCalls.push({ source, cells: changes.map(([row, prop]) => [row, prop]) });
      });

      window.hot = hot;
    } catch (error) {
      window.htBuildError = String(error && error.stack || error);
    }
```

Update the fixture's comment block to describe this grid: three items with `Value = Qty × Price`, a `SUM` in the last row, a session open from init.

- [ ] **Step 2: The page object**

```ts
import { expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt } from '../bundle';
import { PendingChangesPage } from './PendingChangesPage';

/**
 * Page Object for PendingChanges with Formulas: three items whose `Value` is `Qty × Price` and a `SUM`
 * of the values in the last row (visual row 3, column 3). A session is open from init. `cell()`,
 * `typeIntoCell()`, `pendingCells()`, `commit()` and `discard()` come from {@link PendingChangesPage}.
 */
export class PendingChangesFormulasPage extends PendingChangesPage {
  /**
   * Navigate to the fixture and wait for the grid to render.
   */
  async goto(): Promise<void> {
    const params = new URLSearchParams({ theme: this.theme, bundle: this.bundle });

    await this.page.goto(`/tests/fixtures/demo/pending-changes-formulas.html?${params}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * The `afterChange` calls since the grid was built: the source and the `[row, prop]` of each change.
   */
  async afterChangeCalls(): Promise<Array<{ source: string; cells: Array<[number, number]> }>> {
    return this.page.evaluate(() => [...(window as any).afterChangeCalls]);
  }

  /**
   * The data the application holds for a row.
   */
  async appRow(row: number): Promise<unknown[]> {
    return this.page.evaluate(r => [...(window as any).appData[r]], row);
  }
}
```

- [ ] **Step 3: The spec**

```ts
import { test, expect } from '../fixtures/test';
import { PendingChangesFormulasPage } from '../fixtures/pages/PendingChangesFormulasPage';

const PENDING = /\bhtPendingCell\b/;

/**
 * PendingChanges, stage 7: formulas are calculated from the pending values, so a total follows an edit
 * at once. Discard puts the results back, and Save keeps them. Only the cell the user edited is a
 * pending change. The fixture holds Bolts 2 × 10, Nuts 3 × 20, Washers 4 × 30 and a SUM of the values
 * (200) in the last row. Edits are typed with real key presses.
 */
test.describe('pending changes and formulas', () => {
  test('a SUM follows a pending edit and returns on Discard', async({ page, theme, bundle }) => {
    const grid = new PendingChangesFormulasPage(page, theme, bundle);

    await grid.goto();
    await expect(grid.cell(3, 3)).toHaveText('200');

    await grid.typeIntoCell(0, 1, '5');

    await expect(grid.cell(0, 1)).toHaveClass(PENDING);
    await expect(grid.cell(0, 3)).toHaveText('50');
    await expect(grid.cell(3, 3)).toHaveText('230');
    // The results are not pending changes.
    await expect(grid.cell(0, 3)).not.toHaveClass(PENDING);
    await expect(grid.cell(3, 3)).not.toHaveClass(PENDING);
    expect(await grid.appRow(0)).toEqual(['Bolts', 2, 10, '=B1*C1']);

    expect(await grid.discard()).toBe(true);

    await expect(grid.cell(0, 1)).toHaveText('2');
    await expect(grid.cell(0, 3)).toHaveText('20');
    await expect(grid.cell(3, 3)).toHaveText('200');
    await expect(grid.cell(0, 1)).not.toHaveClass(PENDING);
    expect(await grid.afterChangeCalls()).toEqual([]);
  });

  test('a later edit after a Discard is calculated from the committed values', async({ page, theme, bundle }) => {
    const grid = new PendingChangesFormulasPage(page, theme, bundle);

    await grid.goto();
    await grid.typeIntoCell(0, 1, '5');
    await expect(grid.cell(3, 3)).toHaveText('230');
    await grid.discard();

    await grid.typeIntoCell(1, 1, '4');

    // 20 + 4 × 20 + 120: the discarded 5 is gone from the calculation.
    await expect(grid.cell(3, 3)).toHaveText('220');
  });

  test('Save keeps the results and reports the edited cell only', async({ page, theme, bundle }) => {
    const grid = new PendingChangesFormulasPage(page, theme, bundle);

    await grid.goto();
    await grid.typeIntoCell(0, 1, '5');
    await expect(grid.cell(3, 3)).toHaveText('230');

    expect(await grid.commitAsync()).toBe(true);

    await expect(grid.cell(3, 3)).toHaveText('230');
    await expect(grid.cell(0, 1)).not.toHaveClass(PENDING);
    expect(await grid.appRow(0)).toEqual(['Bolts', 5, 10, '=B1*C1']);
    expect(await grid.afterChangeCalls()).toEqual([{ source: 'pendingChanges.commit', cells: [[0, 1]] }]);
  });

  test('a formula typed into a cell is pending as text and shows its result', async({ page, theme, bundle }) => {
    const grid = new PendingChangesFormulasPage(page, theme, bundle);

    await grid.goto();
    await grid.typeIntoCell(0, 2, '=B1*100');

    await expect(grid.cell(0, 2)).toHaveText('200');
    await expect(grid.cell(0, 2)).toHaveClass(PENDING);
    await expect(grid.cell(0, 3)).toHaveText('400');
    await expect.poll(async() => (await grid.pendingCells()).map(cell => cell.newValue)).toEqual(['=B1*100']);

    await grid.discard();

    await expect(grid.cell(0, 2)).toHaveText('10');
    await expect(grid.cell(0, 3)).toHaveText('20');
  });
});
```

`typeIntoCell()` types into a `numeric` cell, whose edit reaches the pending layer a task later: every assertion after it is a web-first `toHaveText` / `toHaveClass` or an `expect.poll`, never a read right after the key. Use `commitAsync()` for the save for the same reason.

- [ ] **Step 4: Build and run**

```bash
npm run build --prefix handsontable
cd tests && npx playwright test --project=e2e-main e2e/pending-changes-formulas.spec.ts
```

Expected: 4 passed. Then prove the first test can fail: comment out the `#writeCellsToFormulaEngine(engineChanges)` call in `discard()`, rebuild, run: the first two tests must go red on the totals. Restore, rebuild, run: green.

- [ ] **Step 5: Run the other PendingChanges and Formulas specs**

```bash
cd tests && npx playwright test --project=e2e-main e2e/pending-changes*.spec.ts e2e/formulas-validated-write.spec.ts e2e/formulas-external-engine.spec.ts
```

- [ ] **Step 6: Commit**

```bash
git add tests/fixtures/demo/pending-changes-formulas.html tests/fixtures/pages/PendingChangesFormulasPage.ts tests/e2e/pending-changes-formulas.spec.ts
git commit -m "DEV-4370: Cover PendingChanges with Formulas in Playwright"
```

---

### Task 15: Knowledge files, the spec, the option docs, lint and the full run

**Files:**
- Modify: `handsontable/src/plugins/pendingChanges/AGENTS.md`
- Modify: `handsontable/src/plugins/formulas/AGENTS.md`
- Modify: `.ai/specs/2026-12-08-pending-changes-design.md`
- Modify: `handsontable/src/dataMap/metaManager/metaSchema.ts`

- [ ] **Step 1: `pendingChanges/AGENTS.md`.** Add a section after "Sorting, filters and summaries (stage 3)", in the file's style (a rule, then the reason it exists):

```markdown
## Formulas (stage 7)

- **The formula engine holds what the grid shows, the pending layer, cell for cell.** That is the one
  invariant. Formulas keeps it on every edit by itself (`afterSetDataAtCell`, `beforeChangeRender`,
  `afterSetSourceDataAtCell` are not held back). This plugin tells it only where the pending layer changes
  without a write hook: `discard()`, `disablePlugin()` with pending changes, a sheet switch
  (`beforeSheetTabChange`), and a `'pendingChanges.bypass'` write to a cell that keeps its pending value
  (Formulas wrote the bypassed value into the engine from its own listener, after the store took the
  rebase). A new way to drop or change a pending value without a write must call
  `#writeCellsToFormulaEngine()` too, or the grid shows results calculated from values that are gone.
- **It goes through one call, `Formulas#_writeCellsToEngine()`, never `engine.undo()` and never a loop of
  `setSourceDataAtCell()`.** The engine's undo stack holds entries the grid never made. A loop writes
  cell by cell and recalculates once per cell; the one call is one engine batch, and it repaints the
  other grids on the engine and validates the dependents once.
- **The re-feed runs after `#closeSession()` and reads the store before it.** After, so the dependents it
  validates read committed values. Before, because the close empties the store. With rows or columns
  inserted, the store is read after the discard removed them, so the physical rows are the current ones.
- **`commit()` writes nothing into the engine**: it already holds every pending value. A commit that calls
  `setCellContents` is a regression (`formulasPerformance.unit.js`).
- **Computed values are never pending changes.** They exist in the engine only. The one thing Formulas
  writes back is formula TEXT the engine rewrote (`'Formulas.syncSourceData'`). For a physical row or column
  change it goes to the data source at once (`#structureWriteBack`, set and cleared by two listeners around
  the other listeners of the four structure `after*` hooks), unless the cell holds a pending value, which
  takes the text instead. For a cell move it is a pending change like the move itself, or a discard would
  restore the moved values and leave the references on the empty destination.
- **`commit()` removes marked rows and columns with the overlay suspended**, in the same
  `_runWithoutValueOverlay()` as the flush, so the text that removal rewrites reaches the data source.
- **A read past the overlay still ends in the engine.** `getCommittedDataAtCell()` and `showPrevious`
  return the store's raw committed value for a changed cell with a formula on either side
  (`#holdsFormulaEdit()`). An unchanged formula cell has no committed result: it reads the value calculated
  from the pending inputs.
- **Sorting, filtering and ColumnSummary over a formula column use pending-derived values** (accepted,
  Decision 5 and 6 of the stage 7 plan). The commit's re-apply also counts the columns of the formulas that
  read a committed cell (`Formulas#_getDependentColumns()`), asked only while a filter or a sort is active.
- **Other grids on the engine, other sheets and named expressions see the pending values** while the
  session is open.
- **Known limits.** A grid built from an engine sheet without `data` (the engine is its data source) is
  not supported. `destroy()` with pending changes leaves them in an engine the host passed in. A formula
  cell edited and discarded while the rows are sorted gets its source text back, as its undo does (the
  Formulas sort limitation). A formula cell with a pending edit keeps its committed text across a bypass
  row or column change, so a discard after one restores text for the old layout.
```

Add to "Testing": the six `formulas*.unit.js` files and what each pins, the helper, the E2E spec, its fixture and page object, and the measured numbers of Task 13.

- [ ] **Step 2: `formulas/AGENTS.md`.** Add before "Where to look next":

```markdown
## A value overlay over the data source (PendingChanges)

While a value overlay holds pending values, the engine holds the pending layer: every write hook this
plugin listens to still fires per edit, and `getSourceDataArray()` reads through the overlay, so a resync
feeds pending values too. Two `@private` methods exist for the overlay's owner, and neither names it:

- **`_writeCellsToEngine(changes)`** writes cells into the engine with no data write (physical rows, raw
  values), through the restored-write path of `#writeSourceChangesToEngine()`: one batch, the dependents
  validated, the other grids painted. The caller dropped or changed what the grid shows for those cells.
  It draws a new `dataVersion`.
- **`_getDependentColumns(cells)`** returns the physical columns of this sheet's formulas that read the
  cells, from the engine's dependency graph.

`#syncFormulasToSourceData()` keeps its source, `'Formulas.syncSourceData'`: the overlay tells a structural
rewrite from a move by the hook it runs in, so a write-back added to a new path must run inside the
`after*` hook of the change that caused it.
```

- [ ] **Step 3: The spec.** In "Who reads which layer", replace the Formulas bullet with:

```markdown
- Formulas: the engine holds the pending layer. An edit reaches it through the Formulas plugin's own write
  hooks, so dependents recalculate at once. Values HyperFormula computes stay in the engine: they are not
  written to the overlay or to the source, and they are not pending changes. `discard()` writes the
  committed values of the changed cells back into the engine in one batch. Sorting, filtering and
  ColumnSummary over a formula column therefore use values calculated from pending inputs.
```

In "Discard" step 2, change "restore HyperFormula" to "write the committed values of the changed cells back into HyperFormula (one batch)".

- [ ] **Step 4: The option JSDoc** (`pendingChanges` in `metaSchema.ts`): add one paragraph, plain words, no new links to undocumented members:

```
   * With the [`Formulas`](@/api/formulas.md) plugin, formulas are calculated from the pending values: a
   * total follows an edit right away, and `discard()` puts the results back. A calculated value is not a
   * pending change. Sorting, filtering and column summaries of a formula column use the calculated values,
   * while those of other columns use the saved values until `commit()`.
```

- [ ] **Step 5: Lint, types, the suites, one pattern at a time**

```bash
npm run lint --prefix handsontable
npm run test:types --prefix handsontable
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/formulas'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/columnSummary'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/sheetsBar'
npm run test:unit --prefix handsontable -- --testPathPattern='jsdocLinkSyntax'
```

Expected: all PASS, no new lint warnings (cognitive complexity 15 or below in `discard()`, `#onOverlayWrite()` and `#reapplyCommittedViews()`; extract a helper if one goes over).

- [ ] **Step 6: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/AGENTS.md handsontable/src/plugins/formulas/AGENTS.md .ai/specs/2026-12-08-pending-changes-design.md handsontable/src/dataMap/metaManager/metaSchema.ts
git commit -m "DEV-4370: Document PendingChanges with Formulas"
```

The user guide, the API reference page, the changelog entry and the wrappers are stage 8.

---

## What this stage cannot do (known limits)

1. **No committed result for a formula cell during a session.** The engine holds one state. `getCommittedDataAtCell()` of an unchanged formula cell, a sort or a filter on a formula column, and a ColumnSummary of one all read pending-derived values. Stage 9's capture is the place to add a committed copy.
2. **Other grids, sheets and named expressions on the engine see pending values.**
3. **A grid built from an engine sheet without `data`** is not supported with PendingChanges.
4. **`hot.destroy()` with pending changes** leaves them in a host's engine.
5. **Sorted or moved rows:** a formula cell edited and discarded gets its source text back, which can read other cells than before (the Formulas sort limitation, same as its undo).
6. **A bypass row or column change under a pending formula edit:** the cell's committed text is not rewritten, so a discard restores text for the old layout.
7. **`afterFormulasValuesUpdate` fires during the session** with pending-derived values.

## Open questions for Marek

1. **Formula columns in sorting, filters and ColumnSummary.** Stage 3 says these read committed values. For a formula column they will read values calculated from pending inputs, because that is the only state the engine has. The plan accepts and documents it. The alternative, committed copies of every dependent, is the capture stage 9 needs anyway. Accept for now and revisit with stage 9?
2. **A sheet switch with pending changes.** Today a switch in the sheets bar drops them silently, with no event. This stage keeps that and only cleans the engine. Should a switch be blocked while changes are pending, ask the application through a hook, or keep one session per sheet?

## Out of this stage

- Stage 8: the docs guide, the API reference, the changelog, the wrappers' prop types.
- Stage 9: `showImpact`, `dependsOn`, `getChanges().affected` (and, if question 1 goes that way, committed reads of formula cells).
- A fix for the leftover debug line `process.stdout.write('CAUGHT …')` in `#checkCommitWait()` seen in the working tree on 2026-12-08 belongs to whoever owns that uncommitted change.
