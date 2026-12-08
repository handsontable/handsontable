# PendingChanges – Stage 9 Implementation Plan (impact on dependent cells: `showImpact`, `dependsOn`, `getChanges().affected`)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** With `pendingChanges: { showImpact: true }`, a cell whose value follows from a pending change shows what the change does to it: a number shows a signed difference with an arrow next to its new value (`↑ 40,122`, in the cell's own number format), any other value shows its committed value crossed out. Two kinds of cell are dependents: a formula cell that HyperFormula reports as depending on a pending cell, and a cell of a column that declares `dependsOn`, in a row with a pending cell in one of those columns. `getChanges().affected` lists them. Nothing about them is written on commit: they recalculate by themselves.

**Architecture:** A new `impact.ts` in the plugin holds two small structures with no DOM: `DependsOnIndex` (which columns follow which, built from column meta) and `ImpactBaselines` (the committed value of each formula dependent, by physical row and column). Declared dependents need no stored value: the committed layer is readable at any time through `Core#_runWithoutValueOverlay()`. Formula dependents do: during a session the engine holds pending values (stage 7), so the committed value is read once, **before** the first pending write that can reach the cell, in a `beforeChange` listener and again in the overlay's `write()`. The dependents come from HyperFormula's dependency graph through one new private Formulas method, `_getDependentCells()`, which reuses the breadth-first walk the plugin already has (`#collectDependentKeys()`). The affected set is never kept: it is derived per painted cell and per `getChanges()` call by comparing the current value with the baseline. The decoration extends `decoration.ts`.

**Tech Stack:** TypeScript, Jest (jsdom) unit tests with HyperFormula, Playwright E2E in `tests/e2e/`, SCSS and the theme token pipeline, the docs site.

**Spec:** `.ai/specs/2026-12-08-pending-changes-design.md` ("Showing what a change does (beyond AG Grid)", "Impact on dependent cells (stage 9, after Formulas in stage 7)", "Implementation stages" item 9). Earlier plans: `.ai/plans/2026-12-08-pending-changes-stage-1.md` to `-stage-8.md`; stage 2 is the model for the decoration, the phrases and the tokens.

**Branch and ticket:** `feature/DEV-4370_Pending-Changes`, ClickUp DEV-4370. Every commit subject starts with `DEV-4370: `. Local only: never push. The spec lets this stage ship as a follow-up PR; that is Marek's call (Open questions, 1), and nothing below depends on it.

**Prerequisite:** stage 7 (Formulas) is committed. Tasks 1 to 4, 6 to 8 and 10 need only stage 5; Task 5 and the formula cases of Tasks 9 and 11 need stage 7.

---

## What this stage needs from stage 7

Stage 7 is not implemented. This plan assumes its decision: **the engine holds pending values during a session, and a computed dependent is never in the store.** On top of that, six things, each checked by a named step:

1. **A pending value reaches the engine after `beforeChange` has run for it**, and for every write that does not run `beforeChange` (a `setSourceDataAtCell()`, an undo or redo, an edit inside an inserted row), after the overlay's `write()` for that cell returned. Today Formulas has no `beforeChange` listener and syncs on `afterSetDataAtCell`, `afterSetSourceDataAtCell`, `afterUndo` and `afterRedo`, all after the data layer was written, so this holds unless stage 7 moves the sync earlier. Task 5, Step 1 proves it; if it fails, stage 7 must expose the moment (a private `Formulas` hook or a call into the overlay) before this stage can capture a baseline.
2. **A formula dependent is never a `cells` entry** of `getChanges()` and never written by `commit()`. Task 9, Step 1.
3. **`discard()` restores the engine**, so every dependent reads its committed value again. Task 9, Step 1.
4. **Formulas marks the cells of a `valuesUpdated` batch changed** for `renderMode: 'onChange'`, or stage 7 does. Task 9, Step 3; the fallback is in Decision 7.
5. **The Formulas plugin keeps `engine`, `sheetId`, `rowAxisSyncer` and `columnAxisSyncer` public**, and `#collectDependentKeys()` (or its successor) still walks `getCellDependents()` through ranges.
6. **What a sort or a filter reads for a formula column during a session** (committed or pending-derived values) is stage 7's decision. This stage does not change it and does not re-apply a view for a dependent (Decision 8).

---

## Deviation from the spec (decided here, flagged for review)

**A declared dependent's committed value is read when it is needed, not captured.** The spec says the committed value "is captured the first time it becomes a dependent (… declared columns: the cell's value read with the overlay suspended)". For a declared column that read gives the same answer at any moment of the session: the committed layer does not change while changes are pending, except through a bypass write, and after a bypass write the new server value **is** the committed value (stage 4, Marek's decision 1), which a captured copy would miss. Reading on demand costs no memory, needs no remapping when rows move, and works for a row that was filtered out when its precedent changed. Formula dependents are captured, as the spec says, because the engine cannot answer later.

---

## Decisions (settled here, each with its reasoning)

### 1. HyperFormula dependents come from `getCellDependents()`, walked once per source cell, inside the Formulas plugin

- **The API:** `HyperFormula#getCellDependents(addressOrRange)`. It returns the **direct** dependents, as cells and ranges, so "depends, directly or not" is a breadth-first walk that follows ranges too. Formulas already has that walk (`#collectDependentKeys()`, used to split deferred writes). This stage turns it into `#collectDependents(addresses, limit)`, which returns the addresses, and adds one private-by-convention method on the plugin, `_getDependentCells(visualRow, visualColumn, limit)`, which returns the dependents on the grid's own sheet as visual cells. PendingChanges calls it through `getPlugin('formulas')` and a structural interface, the way it calls `Filters#_reapplyAppliedConditions()`. No import between plugins, and the raw HF index space (`formulas/AGENTS.md`: `getCellDependents` speaks HF indexes) stays inside Formulas.
- **Rejected: `afterFormulasValuesUpdate` (HF `valuesUpdated`) as the source.** It lists exactly the cells that changed, transitively, for free, but it carries new values only and fires after the recalculation, when the committed value is gone. It is used for nothing here.
- **Rejected: `getCellPrecedents()` per painted formula cell.** It answers "is this cell a dependent" lazily, but not "what was its value".
- **Once per source, per session.** A set of walked source cells (`physicalRow × prop`) skips the walk on every later write to the same cell. This is sound: a dependent a source gains later in the session can only be reached through a formula cell edited later, and that cell is a source of its own, walked at its own first write.

### 2. Baselines are captured before the engine learns the value; the affected set is derived, never stored

- **Capture points:** a `beforeChange` listener (every edit, paste and autofill passes it before anything is written), and the overlay's `write()` as the net for the paths without `beforeChange` (`setSourceDataAtCell()`, undo, redo). Both call one method that returns at once for a walked source.
- **A rejected or vetoed edit** leaves baselines behind for cells that never change. They cost memory only: a cell is affected when its current value differs from its baseline.
- **No recompute step.** "Is this cell affected" is asked per painted cell (two map lookups and one comparison) and per `getChanges()` call (one pass over the baselines and over the rows with pending cells). A pending cell typed back to its committed value drops out of the store, its dependents read their baseline again, and they stop being affected with no code.
- **Cleared** on commit, discard, load, disable and when `showImpact` is turned off.
- **`showImpact` turned on in the middle of a session** tracks formula dependents only for changes made from then on (the baseline of an earlier change is gone). Declared dependents work at once. Documented.

### 3. Memory and time bounds

- **`IMPACT_DEPENDENTS_LIMIT = 50_000` formula baselines per session.** One baseline is one number or string in a nested `Map`. Past the limit the walk stops, one `warnOnce()` says so, and later dependents get no decoration and are not in `affected`. The bound is also the time bound: one keystroke in a cell that 50,000 formulas read does 50,000 value reads once (Task 12 measures it and adjusts the constant with the number).
- **Nothing is allocated with `showImpact: false`** (the default): the trackers are `null`, and the per-cell cost is one `null` check.
- **Values only.** A baseline holds what `getDataAtCell()` returns for a formula cell (a primitive, or the error text). No cell meta, no DOM.
- **The walked-sources set** is at most as large as the set of cells the user touched.
- **Declared dependents hold nothing per cell.** The index is one small map per grid: dependency prop → dependent columns.

### 4. `dependsOn` is a column option, validated when the index is built

```js
columns: [
  { data: 'qty', type: 'numeric' },
  { data: 'price', type: 'numeric' },
  { data: 'total', type: 'numeric', readOnly: true, dependsOn: ['qty', 'price'],
    valueGetter(value, row) { return this.instance.getDataAtRowProp(row, 'qty') * this.instance.getDataAtRowProp(row, 'price'); } },
],
```

- **Where:** `columns[n].dependsOn` (`@configScope columns`), read with `hot.getColumnMeta()`. Not on a cell and not through `cells`: "this column is computed from those columns" does not vary by row, and a per-cell answer would have to be asked for every row of every edit.
- **Entries:** a string is a column property; a number is a **physical column index** (with array data the two are the same thing). The spec's wording.
- **The name** matches `dependsOn` of the AsyncValues calls (`setAsyncValuesForRows(…, { dependsOn: ['sku'] })`), which means the same thing: columns of the same row.
- **Validation,** once per index build, with one `warn()` per bad column and the entry ignored: the value must be an array; each entry a string or a non-negative integer; it must name a column of the grid; a column cannot depend on itself.
- **Transitive:** `total` depends on `price`, `tax` depends on `total`: a pending `price` makes `tax` a dependent. The closure is computed when the index is built (a handful of columns; cycles end the walk).
- **Used only with `showImpact: true`.** Without it the option is inert, and the index is never built.
- **Rebuilt lazily** after `afterUpdateSettings` with `columns`, `data` or `dataSchema` in the payload, `afterLoadData`, and a column insert or removal.
- **Same row only** (spec). A formula is the way to reach another row.

### 5. Display

| Cell | Gets |
|---|---|
| Any dependent | class `htPendingImpact`, a dotted 3px bar at its inline-start edge (`span.htPendingMarker.htPendingMarkerImpact`), the description "affected by unsaved changes" |
| + text-like renderer, both values finite numbers, different | `span.htPendingImpactDelta` after the value: `↑ 40,122` or `↓ 40,122`, and the hidden text "increased by 40,122" / "decreased by 40,122" |
| + text-like renderer, any other values | the committed value crossed out before the value (`del.htPendingPrevious`, the `showPrevious` box), and the hidden text "changed from <old>" |

- **Text-like renderers only** for the difference and the old value (`TEXT_LIKE_RENDERER_TYPES`), never `password`, exactly as `showPrevious`. A custom renderer that computes its text itself gets the class, the bar and the description; `affected` then reports whatever the data layer holds for it, which may be the same value twice. Documented.
- **The difference is formatted by the cell's own formatter:** `formatCellValue(Math.abs(delta), cellProperties, renderer)`, so a currency cell shows `↑ $40,122.00` and a percent cell `↓ 5%`. The sign is the arrow; the number is never negative. The delta is rounded to 12 significant digits first, so `0.1 + 0.2 - 0.3` does not show.
- **No background.** The reference shows the difference in the accent color on a plain cell, and a second tinted cell state next to `htPendingCell` would make "what I changed" and "what follows" hard to tell apart. The dotted bar is the cue that does not depend on color, and it stays in forced colors (a border).
- **The same layout rules as `showPrevious`:** one flex box (`span.htPendingValue`), the new value never shrinks or breaks inside a number, the difference gives way first and ends in an ellipsis.
- **A cell that is pending itself is never a dependent** (the user typed over a formula, or edited a `dependsOn` column by hand): it is drawn as a changed cell and is in `cells`.
- **`showImpact` and `showPrevious` are independent.** One is about dependents, the other about changed cells.

### 6. `getChanges().affected`

```ts
affected: Array<{ physicalRow: number; prop: string | number; oldValue: unknown; newValue: unknown }>
```

- Always present; `[]` with `showImpact: false`, so the shape does not depend on an option.
- Only cells whose current value differs from the committed one, and only cells with a visual row and column when the call is made (a dependent in a row a filter trims is left out: reading a computed value goes through the visual cell). Documented.
- `beforeCommitChanges`, `afterCommitChanges`, `beforeDiscardChanges` and `afterDiscardChanges` receive it with the rest of the change set, as it was before the commit or the discard.
- It never reaches `afterChange`, and `commit()` writes none of it.
- `hasChanges()` does not count it: with nothing pending, nothing is affected.

### 7. Repainting under `renderMode: 'onChange'`

- A declared dependent's value changes with no write to its own cell, so the plugin marks the declared dependents of a row changed whenever a cell of one of their `dependsOn` columns is written, and again for every row of the change set on commit and discard.
- A formula dependent is repainted by whoever repaints recalculated formulas (stage 7, need 4). At capture time the plugin marks the dependents it has just walked, and on commit, discard and reset it marks every baseline cell, because a commit leaves the value on screen and only the decoration must go.
- **Fallback** if a later edit of an already-walked source leaves a formula dependent stale: an `afterFormulasValuesUpdate` listener that marks each reported cell of the grid's sheet through the Formulas axis syncers. Added only if Task 9, Step 3 is red.

### 8. Sorting, filters and summaries

- **Keys are physical**, so a sort, a filter or a row move never moves an impact to another record.
- **ColumnSummary cells never show an impact.** A summary is calculated from committed values and written past the session (stage 3), so its value does not change while changes are pending: there is nothing to show. A live total with an impact is a formula row (`=SUM(D1:D10)`), which this stage covers. Showing a "would-be" summary would need a second `calculate()` on pending values after every edit and a place to keep its result that is neither the data source nor the store; not in this stage.
- **A commit does not re-sort or re-filter for a dependent.** The re-apply looks at the columns of the committed cells (stage 3). A sorted or filtered computed column whose precedents changed keeps its order until the next sort, as it does after a plain edit without the plugin. Known limit; if it should re-apply, it belongs with stage 7's answer for formula columns (need 6), not behind a display option.
- **A dependent in a filtered-out row** is not painted and not in `affected` (Decision 6); it appears once the row is shown, if its baseline was captured while it had a visual row, and always for a declared dependent.

### 9. Rows and columns (stage 5)

- Baselines are keyed by physical row and column, so they are remapped on every insert and removal through the same mapper listeners that remap the store (stage 5, Task 2).
- A value written into an inserted row is a pending write like any other for this stage: its formula dependents are captured.
- **A row marked for removal changes no value until the commit**, so its dependents show no impact. Known limit.

---

## Accessibility plan

- Surface: cell decoration only. No control, no menu item, no announcement.
- Non-color cue: the dotted bar (a border, so forced colors keep it), and the arrow glyph of a difference.
- Description: one part, `PENDING_CHANGES_CELL_AFFECTED` ("affected by unsaved changes"), at rank `PENDING_CHANGE`. A cell is changed or affected, never both, so they share the rank.
- Name channel, not the description, for the per-cell text, as stage 2 decided for "changed from <old>" (the description channel keeps one element per distinct text for the grid's life): a visually hidden `span.htPendingImpactMessage` in the cell, starting with a space, holding `PENDING_CHANGES_CELL_INCREASED_BY` ("increased by [value]"), `PENDING_CHANGES_CELL_DECREASED_BY` ("decreased by [value]") or the existing `PENDING_CHANGES_CELL_CHANGED_FROM`. The visible difference and the `<del>` are `aria-hidden`, so the text is heard once and no reader says "up arrow".
- A dependent reads: name "1,240,122 increased by 40,122", description "affected by unsaved changes".
- Phrases: three new, lowercase, in `i18n/constants.ts` and all 22 language files (machine translations, added to the native-review list).
- Keyboard and focus: nothing changes.
- Theme: one token, `pendingImpactForegroundColor` (`--ht-pending-impact-foreground-color`, alias of `accentColor`), for the difference text. The bar reuses `pendingCellMarkerColor`. Text needs 4.5:1 against the cell background: Task 8 measures it in the six themes and adds the rows to the open contrast table; **no contrast is asserted and no color is changed until the designer decides** (the stage 2 rule).
- Proof: unit `impactDecoration.unit.js`; E2E `pending-changes-impact.spec.ts` (accessible name and description, forced colors keep the bar). The axe page stays with stage 8 Task 12 (blocked); when it is unblocked, its fixture query gains an impact cell.

---

## Assumptions to verify (guessed while planning; check before relying on them)

1. **The order in "What this stage needs from stage 7", item 1.** Task 5, Step 1.
2. **`rowAxisSyncer.getHfIndexFromVisualIndex()` and `getVisualIndexFromHfIndex()`** translate as `Formulas#getCellType()` and `#markCellsThatBecameHyperlinks()` use them, and the second returns a negative number for an index with no visual place.
3. **`hot.getDataAtCell()` on a formula cell returns the computed value** (through Formulas' `modifyData`), a primitive, and the error text for an error. Task 5, Step 1.
4. **`beforeChange` receives visual rows and props**, also for a paste that creates rows (a row past the last one has no physical row yet: skip it).
5. **`hot.getColumnMeta(visualColumn)` returns the column's own options**, `dependsOn` included, for both the array and the function form of `columns`. Task 3, Step 1.
6. **`hot.propToCol(prop)` returns a visual column index for a known property** and something that is not a non-negative integer for an unknown one (`#toVisualCell()` in `pendingChanges.ts` relies on the same).
7. **Stage 5's mapper listeners** (`#onRowIndexesInserted`, `#onRowIndexesRemoved`, and the column pair) hand the store a `toRow` / `toColumn` function (`PendingStore#remapRows(toRow)`). Task 6 calls the baselines with the same function. If the store remaps differently, mirror what it does.
8. **A `valueGetter` runs for `getDataAtCell()` with the overlay suspended**, and reads committed values of the other columns then (stage 2 relies on it for `showPrevious`).
9. **Adding `dependsOn: undefined` to `metaSchema.ts`** puts the option in the Vue wrapper's prop schema (`propFactory()` copies `DefaultSettings`) and passes `wrappers/vue3/test/propSchemaKeys.spec.ts`. Task 2, Step 6.
10. **The numeric renderer's formatter accepts a bare number** and applies `numericFormat` (`formatCellValue()` with the renderer's `valueFormatter` static, which the cell type copies into the meta).
11. **`warnOnce(this.hot, key, message)`** is the helper for one warning per grid (used in `disablePlugin()`).
12. **HyperFormula is available to Jest** the way `formulas/__tests__/batchEvaluation.unit.js` imports it.

---

## File map

| File | Change |
|---|---|
| `handsontable/src/plugins/pendingChanges/impact.ts` (create) | `DependsOnIndex`, `ImpactBaselines`, `toImpactDelta()` |
| `handsontable/src/plugins/pendingChanges/pendingChanges.ts` | the option, the capture points, the dependent lookup, `affected`, the decoration call, repaint marks |
| `handsontable/src/plugins/pendingChanges/decoration.ts` | `decorateImpactCell()`, the new classes, the sweep selector |
| `handsontable/src/plugins/pendingChanges/types.ts`, `index.ts` | `showImpact`, `PendingAffectedCell`, `affected` |
| `handsontable/src/plugins/formulas/formulas.ts` | `#collectDependents()`, `_getDependentCells()` |
| `handsontable/src/core/settings.ts`, `handsontable/src/dataMap/metaManager/metaSchema.ts` | the `dependsOn` column option; `showImpact` in the `pendingChanges` block |
| `handsontable/src/i18n/constants.ts`, `handsontable/src/i18n/languages/*.ts` (22) | three phrases |
| `handsontable/src/styles/components/plugins/_pending-changes.scss` | `htPendingImpact`, `htPendingMarkerImpact`, `htPendingImpactDelta`, `htPendingImpactMessage` |
| theme token sources (the four layers of `handsontable-css-dev`, as stage 2 Task 8) | `pendingImpactForegroundColor` |
| `handsontable/src/plugins/pendingChanges/__tests__/` (create) | `impact.unit.js`, `dependsOnOption.unit.js`, `impactDeclared.unit.js`, `impactFormulas.unit.js`, `impactDecoration.unit.js`, `impactStructure.unit.js`; extend `settingsValidation.unit.js`, `pendingChanges.types.ts` |
| `handsontable/src/plugins/formulas/__tests__/dependentCells.unit.js` (create) | `_getDependentCells()` |
| `handsontable/src/__tests__/core/settings.types.ts` | `dependsOn`, `showImpact` |
| `docs/content/guides/configuration/configuration-option-levels/option-levels.json` and `.md` | regenerated |
| `tests/fixtures/demo/pending-changes-impact.html`, `tests/fixtures/pages/PendingChangesImpactPage.ts`, `tests/e2e/pending-changes-impact.spec.ts` (create) | E2E |
| `examples/next/visual-tests/js/demo/src/demos/pendingChanges/`, `visual-tests/tests/js-only/pending-changes/pending-changes-impact.spec.ts`, `visual-tests/visual-budget.json` | one capture |
| `docs/content/guides/data-management/pending-changes/` | the section and example 5 |
| `handsontable/src/plugins/pendingChanges/AGENTS.md`, `handsontable/src/plugins/formulas/AGENTS.md`, the spec | what this stage changed |

---

### Task 0: Environment and baseline

- [ ] **Step 1**

```bash
git branch --show-current
git log --oneline -30
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/formulas/__tests__/deferredValidatedWrite'
```
Expected: the branch, the stage 7 commits, PASS twice. Read the stage 7 section of `pendingChanges/AGENTS.md` and check it against "What this stage needs from stage 7" before Task 5.

---

### Task 1: The pure structures (`impact.ts`)

**Files:** `impact.ts` (create), `__tests__/impact.unit.js` (create).

- [ ] **Step 1: The failing test** – create `__tests__/impact.unit.js`:

```js
import { DependsOnIndex, ImpactBaselines, toImpactDelta } from '../impact';

describe('ImpactBaselines', () => {
  it('keeps the first value captured for a cell', () => {
    const baselines = new ImpactBaselines(10);

    expect(baselines.capture(2, 3, 100)).toBe(true);
    expect(baselines.capture(2, 3, 250)).toBe(true);
    expect(baselines.has(2, 3)).toBe(true);
    expect(baselines.get(2, 3)).toBe(100);
    expect(baselines.size).toBe(1);
  });

  it('tells a captured `undefined` from a cell never captured', () => {
    const baselines = new ImpactBaselines(10);

    baselines.capture(0, 0, undefined);

    expect(baselines.has(0, 0)).toBe(true);
    expect(baselines.has(0, 1)).toBe(false);
  });

  it('stops at its limit and says so', () => {
    const baselines = new ImpactBaselines(2);

    expect(baselines.capture(0, 0, 1)).toBe(true);
    expect(baselines.capture(0, 1, 2)).toBe(true);
    expect(baselines.isFull).toBe(true);
    expect(baselines.capture(0, 2, 3)).toBe(false);
    expect(baselines.has(0, 2)).toBe(false);
    // A cell captured before the limit is still answered.
    expect(baselines.capture(0, 0, 9)).toBe(true);
  });

  it('walks a source once', () => {
    const baselines = new ImpactBaselines(10);

    expect(baselines.markWalked(1, 'qty')).toBe(true);
    expect(baselines.markWalked(1, 'qty')).toBe(false);
    expect(baselines.markWalked(1, 0)).toBe(true);
    expect(baselines.markWalked(1, '0')).toBe(true);
  });

  it('moves with inserted and removed rows and columns', () => {
    const baselines = new ImpactBaselines(10);

    baselines.capture(1, 1, 'a');
    baselines.capture(3, 2, 'b');
    // One row inserted at 2, and row 1 removed.
    baselines.remapRows(row => (row === 1 ? null : row + (row >= 2 ? 1 : 0)));

    expect(baselines.has(1, 1)).toBe(false);
    expect(baselines.get(4, 2)).toBe('b');

    baselines.remapColumns(column => column + 1);

    expect(baselines.get(4, 3)).toBe('b');
    expect(baselines.size).toBe(1);
  });

  it('lists every cell and clears', () => {
    const baselines = new ImpactBaselines(10);

    baselines.capture(0, 1, 5);
    baselines.markWalked(0, 0);

    expect(baselines.entries()).toEqual([{ physicalRow: 0, physicalColumn: 1, committed: 5 }]);

    baselines.clear();

    expect(baselines.size).toBe(0);
    expect(baselines.markWalked(0, 0)).toBe(true);
  });
});

describe('DependsOnIndex', () => {
  const columns = [
    { prop: 'qty', dependsOn: undefined },
    { prop: 'price', dependsOn: undefined },
    { prop: 'total', dependsOn: ['qty', 'price'] },
    { prop: 'tax', dependsOn: ['total'] },
  ];

  it('answers which columns a column follows, transitively', () => {
    const { index } = DependsOnIndex.build(columns);

    expect(index.getPrecedents(2)).toEqual(['qty', 'price']);
    expect(index.getPrecedents(3).sort()).toEqual(['price', 'qty', 'total']);
    expect(index.getPrecedents(0)).toEqual([]);
  });

  it('answers which columns follow a property, transitively', () => {
    const { index } = DependsOnIndex.build(columns);

    expect(index.getDependents('qty')).toEqual([2, 3]);
    expect(index.getDependents('total')).toEqual([3]);
    expect(index.getDependents('tax')).toEqual([]);
    expect(index.isEmpty).toBe(false);
  });

  it('takes a physical column index for a property', () => {
    const { index } = DependsOnIndex.build([
      { prop: 0, dependsOn: undefined },
      { prop: 1, dependsOn: [0] },
    ]);

    expect(index.getDependents(0)).toEqual([1]);
  });

  it('resolves a physical column index to the property of an object column', () => {
    const { index } = DependsOnIndex.build([
      { prop: 'qty', dependsOn: undefined },
      { prop: 'total', dependsOn: [0] },
    ]);

    expect(index.getPrecedents(1)).toEqual(['qty']);
  });

  it('reports and ignores what it cannot use', () => {
    const { index, problems } = DependsOnIndex.build([
      { prop: 'qty', dependsOn: 'price' },
      { prop: 'price', dependsOn: ['missing', 'price', {}, 'qty'] },
    ]);

    expect(problems).toEqual([
      { column: 0, reason: 'not-an-array' },
      { column: 1, reason: 'unknown-column', entry: 'missing' },
      { column: 1, reason: 'self', entry: 'price' },
      { column: 1, reason: 'invalid-entry', entry: {} },
    ]);
    expect(index.getPrecedents(1)).toEqual(['qty']);
    expect(index.getPrecedents(0)).toEqual([]);
  });

  it('ends on a cycle', () => {
    const { index } = DependsOnIndex.build([
      { prop: 'a', dependsOn: ['b'] },
      { prop: 'b', dependsOn: ['a'] },
    ]);

    expect(index.getPrecedents(0)).toEqual(['b']);
    expect(index.getDependents('a')).toEqual([1]);
  });
});

describe('toImpactDelta()', () => {
  it('returns the direction and the size of a numeric change', () => {
    expect(toImpactDelta(1200000, 1240122)).toEqual({ direction: 'up', amount: 40122 });
    expect(toImpactDelta(10, 4)).toEqual({ direction: 'down', amount: 6 });
  });

  it('hides floating-point noise', () => {
    expect(toImpactDelta(0.3, 0.1 + 0.2)).toBeNull();
    expect(toImpactDelta(0.1, 0.3)).toEqual({ direction: 'up', amount: 0.2 });
  });

  it('returns `null` unless both values are finite numbers that differ', () => {
    expect(toImpactDelta(1, 1)).toBeNull();
    expect(toImpactDelta('1', 2)).toBeNull();
    expect(toImpactDelta(1, null)).toBeNull();
    expect(toImpactDelta(1, Infinity)).toBeNull();
    expect(toImpactDelta(NaN, 1)).toBeNull();
  });
});
```

- [ ] **Step 2: Run it and see it fail**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/impact.unit'
```
Expected: FAIL, `Cannot find module '../impact'`.

- [ ] **Step 3: Write `impact.ts`**

```ts
import type { CellProp } from '../../dataMap/valueOverlay';

/**
 * A column as the index reads it: the property it is bound to, and its `dependsOn` option as declared.
 */
export interface DependsOnColumn {
  prop: CellProp;
  dependsOn: unknown;
}

/**
 * Why a `dependsOn` value, or one entry of it, was ignored.
 */
export interface DependsOnProblem {
  column: number;
  reason: 'not-an-array' | 'invalid-entry' | 'unknown-column' | 'self';
  entry?: unknown;
}

/**
 * Which columns follow which, from the `dependsOn` column option. Columns are physical indexes;
 * precedents are column properties, the keys the pending store uses.
 */
export class DependsOnIndex {
  /**
   * Physical column → the properties it follows, directly or through other columns.
   */
  #precedents = new Map<number, CellProp[]>();
  /**
   * Property → the physical columns that follow it, directly or through other columns.
   */
  #dependents = new Map<CellProp, number[]>();

  /**
   * Builds the index from the columns of a grid, in physical order.
   *
   * @param {object[]} columns The property and the `dependsOn` option of each physical column.
   * @returns {object} The index, and what it ignored.
   */
  static build(columns: DependsOnColumn[]): { index: DependsOnIndex; problems: DependsOnProblem[] } {
    const problems: DependsOnProblem[] = [];
    const columnOfProp = new Map<CellProp, number>(columns.map(({ prop }, column) => [prop, column]));
    const direct = columns.map(({ dependsOn }, column) => {
      if (dependsOn === undefined || dependsOn === null) {
        return [];
      }

      if (!Array.isArray(dependsOn)) {
        problems.push({ column, reason: 'not-an-array' });

        return [];
      }

      return dependsOn.reduce<number[]>((resolved, entry) => {
        const target = DependsOnIndex.#resolve(entry, columns.length, columnOfProp);

        if (typeof target === 'string') {
          problems.push({ column, reason: target, entry });

        } else if (target === column) {
          problems.push({ column, reason: 'self', entry });

        } else if (!resolved.includes(target)) {
          resolved.push(target);
        }

        return resolved;
      }, []);
    });
    const index = new DependsOnIndex();

    direct.forEach((targets, column) => {
      if (targets.length === 0) {
        return;
      }

      const closure = DependsOnIndex.#close(column, direct);

      index.#precedents.set(column, closure.map(target => columns[target].prop));
      closure.forEach((target) => {
        const { prop } = columns[target];

        index.#dependents.set(prop, [...(index.#dependents.get(prop) ?? []), column]);
      });
    });

    return { index, problems };
  }

  /**
   * Resolves one `dependsOn` entry to a physical column.
   *
   * @param {*} entry The entry: a property, or a physical column index.
   * @param {number} count The number of columns.
   * @param {Map} columnOfProp Property → physical column.
   * @returns {number|string} The physical column, or the reason the entry is ignored.
   */
  static #resolve(entry: unknown, count: number, columnOfProp: Map<CellProp, number>): number | DependsOnProblem['reason'] {
    if (typeof entry === 'number') {
      return Number.isInteger(entry) && entry >= 0 && entry < count ? entry : 'unknown-column';
    }

    if (typeof entry !== 'string') {
      return 'invalid-entry';
    }

    return columnOfProp.get(entry) ?? 'unknown-column';
  }

  /**
   * Collects every column a column follows, through other columns too. A cycle ends the walk.
   *
   * @param {number} column The physical column.
   * @param {Array<number[]>} direct The columns each column names itself.
   * @returns {number[]} In the order the walk reaches them.
   */
  static #close(column: number, direct: number[][]): number[] {
    const reached: number[] = [];
    const queue = [...direct[column]];

    while (queue.length > 0) {
      const target = queue.shift()!;

      if (target !== column && !reached.includes(target)) {
        reached.push(target);
        queue.push(...direct[target]);
      }
    }

    return reached;
  }

  /**
   * Whether no column declares a usable `dependsOn`.
   *
   * @returns {boolean}
   */
  get isEmpty(): boolean {
    return this.#precedents.size === 0;
  }

  /**
   * @param {number} physicalColumn The physical column.
   * @returns {Array} The properties the column follows.
   */
  getPrecedents(physicalColumn: number): CellProp[] {
    return this.#precedents.get(physicalColumn) ?? [];
  }

  /**
   * @param {string|number|Function} prop A column property.
   * @returns {number[]} The physical columns that follow it.
   */
  getDependents(prop: CellProp): number[] {
    return this.#dependents.get(prop) ?? [];
  }
}

/**
 * The committed values of the formula cells a pending change can reach, by physical row and column, and
 * the source cells whose dependents were already collected. No DOM and no `hot`.
 */
export class ImpactBaselines {
  #limit: number;
  #rows = new Map<number, Map<number, unknown>>();
  #walked = new Map<number, Set<CellProp>>();
  #size = 0;

  constructor(limit: number) {
    this.#limit = limit;
  }

  /**
   * The number of cells held.
   *
   * @returns {number}
   */
  get size(): number {
    return this.#size;
  }

  /**
   * Whether the limit is reached, so no new cell is taken.
   *
   * @returns {boolean}
   */
  get isFull(): boolean {
    return this.#size >= this.#limit;
  }

  /**
   * Records that the dependents of a source cell were collected.
   *
   * @param {number} physicalRow The physical row.
   * @param {string|number|Function} prop The column property.
   * @returns {boolean} `false` when they were collected before.
   */
  markWalked(physicalRow: number, prop: CellProp): boolean {
    const props = this.#walked.get(physicalRow) ?? new Set<CellProp>();

    if (props.has(prop)) {
      return false;
    }

    props.add(prop);
    this.#walked.set(physicalRow, props);

    return true;
  }

  /**
   * Keeps the committed value of a cell. The first value wins: a later call is made with a value the
   * pending changes already moved.
   *
   * @param {number} physicalRow The physical row.
   * @param {number} physicalColumn The physical column.
   * @param {*} committed The value the cell shows now.
   * @returns {boolean} `false` when the limit kept the cell out.
   */
  capture(physicalRow: number, physicalColumn: number, committed: unknown): boolean {
    const row = this.#rows.get(physicalRow);

    if (row?.has(physicalColumn)) {
      return true;
    }

    if (this.isFull) {
      return false;
    }

    (row ?? this.#rows.set(physicalRow, new Map()).get(physicalRow)!).set(physicalColumn, committed);
    this.#size += 1;

    return true;
  }

  /**
   * @param {number} physicalRow The physical row.
   * @param {number} physicalColumn The physical column.
   * @returns {boolean}
   */
  has(physicalRow: number, physicalColumn: number): boolean {
    return this.#rows.get(physicalRow)?.has(physicalColumn) === true;
  }

  /**
   * @param {number} physicalRow The physical row.
   * @param {number} physicalColumn The physical column.
   * @returns {*} The committed value.
   */
  get(physicalRow: number, physicalColumn: number): unknown {
    return this.#rows.get(physicalRow)?.get(physicalColumn);
  }

  /**
   * @returns {object[]} Every cell held.
   */
  entries(): Array<{ physicalRow: number; physicalColumn: number; committed: unknown }> {
    const entries: Array<{ physicalRow: number; physicalColumn: number; committed: unknown }> = [];

    this.#rows.forEach((row, physicalRow) => {
      row.forEach((committed, physicalColumn) => {
        entries.push({ physicalRow, physicalColumn, committed });
      });
    });

    return entries;
  }

  /**
   * Moves the cells to their rows after an insert or a removal. The walked sources are dropped: a source
   * walked twice costs one walk, a source kept on a wrong row would skip one.
   *
   * @param {Function} toRow Returns the new physical row, or `null` for a removed one.
   */
  remapRows(toRow: (row: number) => number | null) {
    const rows = new Map<number, Map<number, unknown>>();

    this.#rows.forEach((row, physicalRow) => {
      const target = toRow(physicalRow);

      if (target === null) {
        this.#size -= row.size;

      } else {
        rows.set(target, row);
      }
    });
    this.#rows = rows;
    this.#walked.clear();
  }

  /**
   * Moves the cells to their columns after an insert or a removal.
   *
   * @param {Function} toColumn Returns the new physical column, or `null` for a removed one.
   */
  remapColumns(toColumn: (column: number) => number | null) {
    this.#rows.forEach((row, physicalRow) => {
      const moved = new Map<number, unknown>();

      row.forEach((committed, physicalColumn) => {
        const target = toColumn(physicalColumn);

        if (target === null) {
          this.#size -= 1;

        } else {
          moved.set(target, committed);
        }
      });
      this.#rows.set(physicalRow, moved);
    });
    this.#walked.clear();
  }

  /**
   * Drops everything.
   */
  clear() {
    this.#rows.clear();
    this.#walked.clear();
    this.#size = 0;
  }
}

/**
 * The digits a difference is rounded to, so binary floating-point noise is not shown as a change.
 */
const DELTA_PRECISION = 12;

/**
 * Describes the change between two numbers.
 *
 * @param {*} committed The committed value.
 * @param {*} current The value the cell shows now.
 * @returns {object|null} The direction and the size of the change, or `null` unless both are finite
 * numbers that differ.
 */
export function toImpactDelta(committed: unknown, current: unknown): { direction: 'up' | 'down'; amount: number } | null {
  if (typeof committed !== 'number' || typeof current !== 'number' ||
      !Number.isFinite(committed) || !Number.isFinite(current)) {
    return null;
  }

  const delta = Number((current - committed).toPrecision(DELTA_PRECISION));
  const scale = Math.max(Math.abs(committed), Math.abs(current));

  // The difference of two close numbers keeps the noise of their last digits: compare it with their size.
  if (delta === 0 || Math.abs(delta) < scale * Number.EPSILON * 4) {
    return null;
  }

  return { direction: delta > 0 ? 'up' : 'down', amount: Math.abs(delta) };
}
```

A static private method (`static #resolve`) is fine for the build targets; if ESLint or the cognitive-complexity rule (15) objects to `build()`, move the per-column resolution into a module function, keeping the test as it is.

- [ ] **Step 4: Run it and see it pass**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/impact.unit'
```
Expected: PASS. If the `0.1` → `0.3` case reports `0.19999999999999998`, the `toPrecision()` rounding is not applied to `amount`: fix the code, not the test.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/impact.ts handsontable/src/plugins/pendingChanges/__tests__/impact.unit.js
git commit -m "DEV-4370: Add the structures that track what a pending change affects"
```

---

### Task 2: The `showImpact` setting and the `dependsOn` column option

**Files:** `pendingChanges.ts`, `types.ts`, `core/settings.ts`, `metaSchema.ts`, `__tests__/settingsValidation.unit.js`, `__tests__/pendingChanges.types.ts`, `src/__tests__/core/settings.types.ts`, the option-levels files.

- [ ] **Step 1: The failing tests.** In `__tests__/settingsValidation.unit.js`, next to the `showPrevious` cases and with the file's own `createGrid()`:

```js
  it('defaults showImpact to false', () => {
    const hot = createGrid(true);

    expect(hot.getPlugin('pendingChanges').getSetting('showImpact')).toBe(false);
  });

  it('reads showImpact from the object option', () => {
    const hot = createGrid({ showImpact: true });

    expect(hot.getPlugin('pendingChanges').getSetting('showImpact')).toBe(true);
  });

  it('warns about a showImpact that is not a boolean and keeps the previous value', () => {
    const hot = createGrid({ showImpact: true });

    hot.updateSettings({ pendingChanges: { showImpact: 'yes' } });

    expect(warn).toHaveBeenCalled();
    expect(hot.getPlugin('pendingChanges').getSetting('showImpact')).toBe(true);
  });

  it('takes an unset showImpact without a warning', () => {
    const hot = createGrid({ showImpact: undefined });

    expect(warn).not.toHaveBeenCalled();
    expect(hot.getPlugin('pendingChanges').getSetting('showImpact')).toBe(false);
  });
```

(`warn` is the console spy the file already has for the `showPrevious` cases; use its name.)

- [ ] **Step 2: Run and see them fail**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/settingsValidation'
```
Expected: FAIL on the four new cases.

- [ ] **Step 3: The setting.** In `pendingChanges.ts`, `DEFAULT_SETTINGS` gains `showImpact: false,` and `SETTINGS_VALIDATORS` gains:

```ts
      showImpact: (value: unknown) => value === undefined || typeof value === 'boolean',
```

In `types.ts`, `PendingChangesSettings`:

```ts
  /**
   * Shows what the pending changes do to the cells that follow from them: a formula cell that depends
   * on a changed cell, and a cell of a column that lists a changed cell's column in its `dependsOn`
   * option. A number shows the difference with an arrow, any other value its committed value crossed
   * out. Only cells drawn by a text-like renderer show either; every such cell is described as affected.
   */
  showImpact?: boolean;
```

and, after `PendingCellChange`:

```ts
/**
 * A cell whose value follows from a pending change: its physical row, its column property, the value
 * it had before the changes, and the value it shows now. It is reported, never written.
 */
export interface PendingAffectedCell {
  physicalRow: number;
  prop: CellProp;
  oldValue: unknown;
  newValue: unknown;
}
```

`PendingChangeSet` gains `affected: PendingAffectedCell[];`, and `index.ts` exports the new type. `getChanges()` returns `affected: []` for now (Task 4 fills it), so every existing `toEqual()` on a whole change set fails until its expectation gains `affected: []`: update them in this step (`grep -rn "removedColumns: \[\]" handsontable/src/plugins/pendingChanges/__tests__ tests/e2e wrappers`), and prefer `toMatchObject()` where a test does not care.

- [ ] **Step 4: The column option.** In `core/settings.ts`, next to the other column-level options of `GridSettings` (find where `title` is typed):

```ts
  dependsOn?: Array<string | number>;
```

In `metaSchema.ts`, in alphabetical place:

```ts
    /**
     * @description
     * The `dependsOn` option lists the columns a column's values are computed from, in the same row.
     * Set it on a column whose values come from a [`valueGetter`](#valuegetter) or a renderer, so the
     * [`PendingChanges`](@/api/pendingChanges.md) plugin can show what a pending change does to it
     * (the [`pendingChanges.showImpact`](#pendingchanges) setting).
     *
     * Each entry is a column's [`data`](#data) property, or a physical column index. An entry that
     * names no column, or the column itself, is ignored with a warning.
     *
     * Read more:
     * - [Pending changes](@/guides/data-management/pending-changes/pending-changes.md)
     *
     * @memberof Options#
     * @type {Array<string|number>}
     * @default undefined
     * @since 19.1.0
     * @category PendingChanges
     * @configScope columns
     *
     * @example
     * ```js
     * columns: [
     *   { data: 'quantity', type: 'numeric' },
     *   { data: 'price', type: 'numeric' },
     *   {
     *     data: 'total',
     *     type: 'numeric',
     *     readOnly: true,
     *     // the total follows the quantity and the price of its row
     *     dependsOn: ['quantity', 'price'],
     *   },
     * ],
     * ```
     */
    dependsOn: undefined,
```

and in the `pendingChanges` block, one row in the settings table and one example:

```ts
     * | `showImpact`           | `false` (default) or `true`         | Shows what the pending changes do to formula cells and to columns that declare `dependsOn` |
```

```ts
     * // show the difference in every cell that follows from a pending change
     * pendingChanges: {
     *   showImpact: true,
     * },
```

- [ ] **Step 5: Types.** In `__tests__/pendingChanges.types.ts`:

```ts
const affected: Array<{ physicalRow: number; oldValue: unknown; newValue: unknown }> = pendingChanges.getChanges().affected;
```

In `src/__tests__/core/settings.types.ts`, next to the `pendingChanges` lines:

```ts
const impactSettings: GridSettings = {
  pendingChanges: { showImpact: true },
  columns: [{ data: 'total', dependsOn: ['quantity', 0] }],
};
```

- [ ] **Step 6: Regenerate and run**

```bash
npm run generate:option-levels --prefix handsontable
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges'
npm run test:types --prefix handsontable
npm run build --prefix handsontable
npm run test --prefix wrappers/vue3 -- propSchemaKeys
```
Expected: PASS. `git diff --stat docs/content/guides/configuration` shows the `dependsOn` row (column level) and nothing else. A red `propSchemaKeys` is Assumption 9: read what the suite expects for a column-only option (`title` is the model) and follow it.

- [ ] **Step 7: Commit**

```bash
git add handsontable/src docs/content/guides/configuration tests wrappers
git commit -m "DEV-4370: Add the showImpact setting and the dependsOn column option"
```

---

### Task 3: The `dependsOn` index in the plugin

**Files:** `pendingChanges.ts`, `__tests__/dependsOnOption.unit.js` (create).

- [ ] **Step 1: The failing test** – create `__tests__/dependsOnOption.unit.js`:

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { registerCellType, NumericCellType } from 'handsontable/cellTypes';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerCellType(NumericCellType);

describe('PendingChanges and the dependsOn column option', () => {
  let container;
  let hot;
  let warn;

  const createGrid = (columns, pendingChanges = { showImpact: true }) => {
    hot = new Handsontable(container, {
      data: [{ qty: 2, price: 10, total: null }, { qty: 3, price: 5, total: null }],
      columns,
      pendingChanges,
      licenseKey: TEST_LICENSE_KEY,
    });

    return hot.getPlugin('pendingChanges');
  };

  const total = {
    data: 'total',
    readOnly: true,
    dependsOn: ['qty', 'price'],
    valueGetter(value, row) {
      return this.instance.getDataAtRowProp(row, 'qty') * this.instance.getDataAtRowProp(row, 'price');
    },
  };

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
    hot.destroy();
    container.remove();
  });

  it('reports the cell that follows a changed cell of its row', () => {
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, total]);

    hot.setDataAtCell(0, 0, 5);

    expect(plugin.getChanges().affected).toEqual([{ physicalRow: 0, prop: 'total', oldValue: 20, newValue: 50 }]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('reports nothing for another row, and nothing once the change is typed back', () => {
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, total]);

    hot.setDataAtCell(0, 0, 5);
    hot.setDataAtCell(0, 0, 2);

    expect(plugin.getChanges().affected).toEqual([]);
  });

  it('reports nothing with showImpact off, and never reads the option', () => {
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, { ...total, dependsOn: 'qty' }], true);

    hot.setDataAtCell(0, 0, 5);

    expect(plugin.getChanges().affected).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns once about a column it cannot use, and ignores the entry', () => {
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, { ...total, dependsOn: ['qty', 'missing'] }]);

    hot.setDataAtCell(0, 0, 5);
    hot.setDataAtCell(1, 0, 6);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('dependsOn'));
    expect(plugin.getChanges().affected.map(cell => cell.physicalRow)).toEqual([0, 1]);
  });

  it('follows a new `columns` setting', () => {
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, { ...total, dependsOn: ['price'] }]);

    hot.updateSettings({ columns: [{ data: 'qty' }, { data: 'price' }, total] });
    hot.setDataAtCell(0, 0, 5);

    expect(plugin.getChanges().affected).toHaveLength(1);
  });

  it('does not report a dependent that is pending itself', () => {
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, { ...total, readOnly: false, valueGetter: undefined }]);

    hot.setDataAtCell(0, 2, 99);
    hot.setDataAtCell(0, 0, 5);

    expect(plugin.getChanges().affected).toEqual([]);
    expect(plugin.getChanges().cells).toHaveLength(2);
  });
});
```

- [ ] **Step 2: Run it and see it fail**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/dependsOnOption'
```
Expected: FAIL (`affected` is always `[]`).

- [ ] **Step 3: The index and the declared dependents.** In `pendingChanges.ts`:

```ts
import { DependsOnIndex, ImpactBaselines, toImpactDelta } from './impact';
import type { PendingAffectedCell, PendingChangeSet } from './types';
```

```ts
/**
 * The most formula cells one session keeps a committed value for. Past it the dependents of a change
 * are not collected: one edit in a cell that many formulas read would otherwise read every one of them.
 */
const IMPACT_DEPENDENTS_LIMIT = 50_000;
```

Fields, after `#showPrevious`:

```ts
  /**
   * The `showImpact` value the plugin applied last.
   */
  #showImpact = false;
  /**
   * Which columns follow which (`dependsOn`), or `null` while it has to be built again. Only with
   * `showImpact`.
   */
  #dependsOnIndex: DependsOnIndex | null = null;
  /**
   * The committed values of the formula cells the pending changes can reach, or `null` without
   * `showImpact`.
   */
  #baselines: ImpactBaselines | null = null;
```

In `enablePlugin()`, after the `#showPrevious` line:

```ts
    this.#applyShowImpact(this.getSetting('showImpact') === true);
    this.addHook('afterUpdateSettings', this.#onAfterUpdateSettings);
```

In `updatePlugin()`, after the `showPrevious` block:

```ts
    const showImpact = this.getSetting('showImpact') === true;

    if (showImpact !== this.#showImpact) {
      this.#applyShowImpact(showImpact);
      this.hot.markAllCellsChanged();
    }
```

In `disablePlugin()`, after `#resetSession()`: `this.#applyShowImpact(false);`. In `#resetSession()`: `this.#baselines?.clear();`.

Private methods:

```ts
  /**
   * Turns the impact tracking on or off. Off, nothing is held.
   *
   * @param {boolean} showImpact The `showImpact` setting.
   */
  #applyShowImpact(showImpact: boolean) {
    this.#showImpact = showImpact;
    this.#dependsOnIndex = null;
    this.#baselines = showImpact ? new ImpactBaselines(IMPACT_DEPENDENTS_LIMIT) : null;
  }

  /**
   * Returns the `dependsOn` index, built from the column meta when a settings update, a load or a
   * column insert or removal dropped it. Each column that declares something unusable is reported once
   * per build.
   *
   * @returns {DependsOnIndex}
   */
  #getDependsOnIndex(): DependsOnIndex {
    if (this.#dependsOnIndex !== null) {
      return this.#dependsOnIndex;
    }

    const columns = Array.from({ length: this.hot.columnIndexMapper.getNumberOfIndexes() }, (_, physicalColumn) => {
      const visualColumn = this.hot.toVisualColumn(physicalColumn);

      return {
        prop: this.hot.colToProp(visualColumn) as CellProp,
        dependsOn: this.hot.getColumnMeta(visualColumn).dependsOn,
      };
    });
    const { index, problems } = DependsOnIndex.build(columns);

    new Set(problems.map(({ column }) => column)).forEach((column) => {
      warn(`The "dependsOn" option of column ${column} names something that is not another column of the ` +
        'grid. It must be an array of column properties or physical column indexes. The entry was ignored.');
    });
    this.#dependsOnIndex = index;

    return index;
  }

  /**
   * Returns the committed value of a cell that follows from the pending changes, wrapped so `undefined`
   * can be a value, or `null` when the cell is not a dependent.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {object|null}
   */
  #getImpactBaseline(row: number, column: number): { committed: unknown } | null {
    const physicalRow = this.hot.toPhysicalRow(row);
    const physicalColumn = this.hot.toPhysicalColumn(column);

    if (!this.#showImpact || physicalRow === null || physicalColumn === null || this.isCellChanged(row, column)) {
      return null;
    }

    if (this.#baselines!.has(physicalRow, physicalColumn)) {
      return { committed: this.#baselines!.get(physicalRow, physicalColumn) };
    }

    const precedents = this.#getDependsOnIndex().getPrecedents(physicalColumn);

    if (precedents.some(prop => this.#store.has(physicalRow, prop))) {
      return { committed: this.getCommittedDataAtCell(row, column) };
    }

    return null;
  }

  /**
   * Drops the `dependsOn` index when the columns may have changed.
   *
   * @param {object} settings The settings of the update.
   */
  #onAfterUpdateSettings = (settings: Record<string, unknown>) => {
    if ('columns' in settings || 'data' in settings || 'dataSchema' in settings) {
      this.#dependsOnIndex = null;
    }
  };
```

`warn` comes from `../../helpers/console` (extend the existing import). `#onAfterLoadData` gains `this.#dependsOnIndex = null;`. The column insert and removal listeners of stage 5 gain the same line (Task 6).

- [ ] **Step 4: `affected` in `getChanges()`.** Replace `affected: []`:

```ts
      affected: this.#collectAffected(),
```

```ts
  /**
   * Lists the cells whose value follows from the pending changes and differs from the committed one:
   * the formula cells a baseline is held for, and the cells of `dependsOn` columns in rows that hold a
   * pending cell. A cell with no visual row or column is left out: its value is read through the
   * visual cell.
   *
   * @returns {object[]}
   */
  #collectAffected(): PendingAffectedCell[] {
    if (!this.#showImpact || this.#store.size === 0) {
      return [];
    }

    const candidates = new Map<string, { physicalRow: number; physicalColumn: number }>();
    const add = (physicalRow: number, physicalColumn: number) => {
      candidates.set(`${physicalRow}:${physicalColumn}`, { physicalRow, physicalColumn });
    };
    const index = this.#getDependsOnIndex();

    this.#baselines!.entries().forEach(({ physicalRow, physicalColumn }) => add(physicalRow, physicalColumn));

    if (!index.isEmpty) {
      this.#store.entries().forEach(({ physicalRow, prop }) => {
        index.getDependents(prop).forEach(physicalColumn => add(physicalRow, physicalColumn));
      });
    }

    const affected: PendingAffectedCell[] = [];

    candidates.forEach(({ physicalRow, physicalColumn }) => {
      const row = this.hot.toVisualRow(physicalRow);
      const column = this.hot.toVisualColumn(physicalColumn);
      const baseline = row === null || column === null ? null : this.#getImpactBaseline(row, column);

      if (baseline === null) {
        return;
      }

      const newValue = this.hot.getDataAtCell(row!, column!);

      if (!isSameImpactValue(baseline.committed, newValue)) {
        affected.push({
          physicalRow, prop: this.hot.colToProp(column!) as CellProp, oldValue: baseline.committed, newValue,
        });
      }
    });

    return affected;
  }
```

and a module function next to the constants:

```ts
/**
 * Tells whether a dependent shows the value it had before the changes. Two numbers are compared as
 * `toImpactDelta()` compares them, so floating-point noise is not a change.
 *
 * @param {*} committed The committed value.
 * @param {*} current The value the cell shows now.
 * @returns {boolean}
 */
function isSameImpactValue(committed: unknown, current: unknown): boolean {
  if (typeof committed === 'number' && typeof current === 'number' &&
      Number.isFinite(committed) && Number.isFinite(current)) {
    return toImpactDelta(committed, current) === null;
  }

  return Object.is(committed, current);
}
```

`Object.is()` on purpose: a formula value is a primitive, and a `valueGetter` that returns a new object on every call is a dependent whose value cannot be compared, so it counts as changed while its row holds a pending precedent.

The order of `affected` is the order of the candidates: baselines first, then by store entry. The tests compare rows after `map()`, or a single cell; if a test needs a fixed order, sort by `physicalRow` then visual column in `#collectAffected()` and say so in the JSDoc.

`getChanges()` is called for every hook argument of a commit and a discard, which builds `affected` once per call; `commit()` and `discard()` already build the change set once and pass it on. Do not call `#collectAffected()` from the render path.

- [ ] **Step 5: Run it and see it pass**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/dependsOnOption'
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges'
```
Expected: PASS. If the first case reads `oldValue: 50` (the committed read ran the `valueGetter` on pending values), `getCommittedDataAtCell()` does not suspend the overlay around the getter: Assumption 8, fix it there with `_runWithoutValueOverlay()`.

- [ ] **Step 6: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Report the cells of dependsOn columns a pending change affects"
```

---

### Task 4: Repaint declared dependents under `renderMode: 'onChange'`

**Files:** `pendingChanges.ts`, `__tests__/impactDeclared.unit.js` (create).

- [ ] **Step 1: The failing test** – create `__tests__/impactDeclared.unit.js` with the setup of `dependsOnOption.unit.js` plus `renderMode: 'onChange'`, `width: 400`, `height: 200`, and a spy:

```js
  it('marks the dependents of a written cell for the next paint', () => {
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, total]);
    const markCellChanged = jest.spyOn(hot, 'markCellChanged');

    hot.setDataAtCell(1, 1, 7);

    expect(markCellChanged).toHaveBeenCalledWith(1, 2);
    expect(markCellChanged).not.toHaveBeenCalledWith(0, 2);
    expect(plugin.getChanges().affected).toHaveLength(1);
  });

  it('marks them again on commit and on discard', () => {
    const plugin = createGrid([{ data: 'qty' }, { data: 'price' }, total]);

    hot.setDataAtCell(1, 1, 7);

    const markCellChanged = jest.spyOn(hot, 'markCellChanged');

    plugin.commit();

    expect(markCellChanged).toHaveBeenCalledWith(1, 2);

    hot.setDataAtCell(0, 0, 9);
    markCellChanged.mockClear();
    plugin.discard();

    expect(markCellChanged).toHaveBeenCalledWith(0, 2);
  });

  it('marks nothing with showImpact off', () => {
    createGrid([{ data: 'qty' }, { data: 'price' }, total], true);

    const markCellChanged = jest.spyOn(hot, 'markCellChanged');

    hot.setDataAtCell(1, 1, 7);

    expect(markCellChanged).not.toHaveBeenCalledWith(1, 2);
  });
```

- [ ] **Step 2: Run and see it fail**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/impactDeclared'
```
Expected: FAIL on the first two.

- [ ] **Step 3: Mark them.**

```ts
  /**
   * Marks the cells of `dependsOn` columns that follow a cell for the next paint: their value changes
   * with no write of their own, which `renderMode: 'onChange'` cannot see.
   *
   * @param {number} physicalRow The physical row of the written cell.
   * @param {string|number|Function} prop Its column property.
   */
  #markDeclaredDependents(physicalRow: number, prop: CellProp) {
    if (!this.#showImpact) {
      return;
    }

    const row = this.hot.toVisualRow(physicalRow);

    if (row === null) {
      return;
    }

    this.#getDependsOnIndex().getDependents(prop).forEach((physicalColumn) => {
      const column = this.hot.toVisualColumn(physicalColumn);

      if (column !== null) {
        this.hot.markCellChanged(row, column);
      }
    });
  }
```

Call it in `#onOverlayWrite()` right after `this.#store.set(…)`, in `#rebaseCell()` (the committed value changed, so the difference did), and in `#markCellsChanged(changeSet)` for every cell of the set:

```ts
    changeSet.cells.forEach(({ physicalRow, prop }) => {
      const cell = this.#toVisualCell(physicalRow, prop);

      if (cell !== null) {
        this.hot.markCellChanged(cell.row, cell.column);
      }

      this.#markDeclaredDependents(physicalRow, prop);
    });
```

`#markCellsChanged()` runs before `#closeSession()` in `commit()` and `discard()` only if stage 6 left the order so; check that `#showImpact` and the index are still in force where it is called (they are plugin settings, not session state, so they are).

- [ ] **Step 4: Run and commit**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges'
git add handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Repaint the cells of dependsOn columns when their precedents change"
```

---

### Task 5: Formula dependents

**Files:** `formulas/formulas.ts`, `formulas/__tests__/dependentCells.unit.js` (create), `pendingChanges.ts`, `__tests__/impactFormulas.unit.js` (create).

- [ ] **Step 1: Prove the order** (need 1, Assumptions 1 and 3) before writing anything. A throwaway test in `__tests__/impactFormulas.unit.js`:

```js
import Handsontable from 'handsontable/base';
import HyperFormula from 'hyperformula';
import { registerPlugin, PendingChanges, Formulas, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(Formulas);
registerPlugin(UndoRedo);

describe('PendingChanges impact on formula cells', () => {
  let container;
  let hot;

  const createGrid = (pendingChanges = { showImpact: true }, data = [[10, 5, '=A1*B1'], [1, 2, '=SUM(C1:C1)+A2']]) => {
    hot = new Handsontable(container, {
      data,
      formulas: { engine: HyperFormula },
      undoRedo: true,
      pendingChanges,
      licenseKey: TEST_LICENSE_KEY,
    });

    return hot.getPlugin('pendingChanges');
  };

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  it('lets a beforeChange listener read the committed value of a dependent', () => {
    const seen = [];

    createGrid();
    hot.addHook('beforeChange', () => seen.push(hot.getDataAtCell(0, 2)));
    hot.setDataAtCell(0, 0, 20);

    expect(seen).toEqual([50]);
    expect(hot.getDataAtCell(0, 2)).toBe(100);
  });
});
```

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/impactFormulas'
```
Expected: PASS. If `seen` is `[100]`, stage 7 writes the engine before `beforeChange`: stop and report (need 1). If the second expectation fails, stage 7 does not recalculate from pending values: stop and report. Keep the case; it pins the contract.

- [ ] **Step 2: The failing Formulas test** – create `formulas/__tests__/dependentCells.unit.js` (copy the imports and the grid setup of `formulas/__tests__/deferredValidatedWrite.unit.js`):

```js
  it('returns the cells that read a cell, directly, through a formula and through a range', () => {
    const hot = createGrid([
      [1, '=A1+1', '=B1*2'],
      [2, '=SUM(A1:A2)', 'text'],
    ]);
    const cells = hot.getPlugin('formulas')._getDependentCells(0, 0, 100);

    expect(cells.sort((a, b) => a.row - b.row || a.column - b.column)).toEqual([
      { row: 0, column: 1 }, { row: 0, column: 2 }, { row: 1, column: 1 },
    ]);
  });

  it('returns nothing for a cell no formula reads', () => {
    const hot = createGrid([[1, '=A1+1'], [2, 3]]);

    expect(hot.getPlugin('formulas')._getDependentCells(1, 0, 100)).toEqual([]);
  });

  it('stops at the limit', () => {
    const hot = createGrid([[1, '=A1', '=A1', '=A1', '=A1']]);

    expect(hot.getPlugin('formulas')._getDependentCells(0, 0, 2).length).toBeLessThan(4);
  });

  it('returns visual cells after a sort', () => {
    const hot = createGrid([[2, '=A1+1'], [1, 5]], { columnSorting: { initialConfig: { column: 0, sortOrder: 'asc' } } });

    // The record `[2, '=A1+1']` is the second visual row now.
    expect(hot.getPlugin('formulas')._getDependentCells(1, 0, 100)).toEqual([{ row: 1, column: 1 }]);
  });
```

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/formulas/__tests__/dependentCells'
```
Expected: FAIL, `_getDependentCells is not a function`.

- [ ] **Step 3: The Formulas method.** In `formulas.ts`, turn the walk into one that keeps the addresses, and keep the old name as a thin wrapper so its callers do not change:

```ts
  /**
   * Collects every cell that depends on the given cells, directly or through other formulas and
   * ranges, from the engine's dependency graph, by its key (`toCellKey()`).
   *
   * @param {object[]} addresses The engine addresses to start from.
   * @param {number} [limit] Stops the walk once this many cells were reached.
   * @returns {Map<string, object>}
   */
  #collectDependents(addresses: FormulasCellAddress[], limit = Infinity) {
    const engine = this.engine!;
    const reached = new Map<string, FormulasCellAddress>();
    const visitedRanges = new Set<string>();
    const queue: (FormulasCellAddress | FormulasCellRange)[] = [...addresses];

    while (queue.length > 0 && reached.size < limit) {
      engine.getCellDependents(queue.pop()!).forEach((dependent) => {
        if ('start' in dependent) {
          const key = `${toCellKey(dependent.start)}:${toCellKey(dependent.end)}`;

          if (!visitedRanges.has(key)) {
            visitedRanges.add(key);
            queue.push(dependent);
          }

        } else if (!reached.has(toCellKey(dependent))) {
          reached.set(toCellKey(dependent), dependent);
          queue.push(dependent);
        }
      });
    }

    return reached;
  }

  /**
   * Collects the keys (`toCellKey()`) of every cell that depends on the given cells.
   *
   * @param {object[]} addresses The engine addresses to start from.
   * @returns {Set<string>}
   */
  #collectDependentKeys(addresses: FormulasCellAddress[]) {
    return new Set(this.#collectDependents(addresses).keys());
  }
```

and, with the other `_`-prefixed methods (public methods first, per the file's order):

```ts
  /**
   * Returns the cells of this grid's sheet whose value depends on a cell, directly or through other
   * formulas and ranges, as visual coordinates. A dependent with no visual place (a trimmed row,
   * another sheet, a named expression) is left out.
   *
   * @private
   * @param {number} row Visual row index of the cell.
   * @param {number} column Visual column index of the cell.
   * @param {number} limit The most engine cells to collect.
   * @returns {Array<{row: number, column: number}>}
   */
  _getDependentCells(row: number, column: number, limit: number): Array<{ row: number; column: number }> {
    if (!this.enabled || this.engine === null || this.sheetId === null ||
        this.rowAxisSyncer === null || this.columnAxisSyncer === null) {
      return [];
    }

    const cells: Array<{ row: number; column: number }> = [];
    const source = {
      sheet: this.sheetId,
      row: this.rowAxisSyncer.getHfIndexFromVisualIndex(row),
      col: this.columnAxisSyncer.getHfIndexFromVisualIndex(column),
    };

    this.#collectDependents([source], limit).forEach((address) => {
      if (address.sheet !== this.sheetId) {
        return;
      }

      const visualRow = this.rowAxisSyncer!.getVisualIndexFromHfIndex(address.row);
      const visualColumn = this.columnAxisSyncer!.getVisualIndexFromHfIndex(address.col);

      if (visualRow >= 0 && visualColumn >= 0) {
        cells.push({ row: visualRow, column: visualColumn });
      }
    });

    return cells;
  }
```

The handsontable rule is `#` for private fields; `_getDependentCells` is the documented exception for a method another plugin calls through `getPlugin()` (`Filters#_reapplyAppliedConditions()` is the precedent). Keep it off the public typings the way that one is.

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/formulas/__tests__/dependentCells'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/formulas/__tests__/deferredValidatedWrite'
```
Expected: PASS, both (the second guards the refactored walk).

- [ ] **Step 4: The failing plugin tests** – add to `__tests__/impactFormulas.unit.js`:

```js
  it('reports a formula cell that reads a changed cell, and the one that reads that formula', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 20);

    expect(plugin.getChanges().affected).toEqual([
      { physicalRow: 0, prop: 2, oldValue: 50, newValue: 100 },
      { physicalRow: 1, prop: 2, oldValue: 51, newValue: 101 },
    ]);
    expect(plugin.getChanges().cells).toHaveLength(1);
  });

  it('keeps the first committed value across later edits', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 20);
    hot.setDataAtCell(0, 1, 6);
    hot.setDataAtCell(0, 0, 30);

    expect(plugin.getChanges().affected[0]).toEqual({ physicalRow: 0, prop: 2, oldValue: 50, newValue: 180 });
  });

  it('reports nothing once the change is typed back', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 20);
    hot.setDataAtCell(0, 0, 10);

    expect(plugin.getChanges().affected).toEqual([]);
  });

  it('reports nothing after a commit or a discard', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 20);
    plugin.commit();

    expect(plugin.getChanges().affected).toEqual([]);

    hot.setDataAtCell(0, 0, 30);
    plugin.discard();

    expect(plugin.getChanges().affected).toEqual([]);
    expect(hot.getDataAtCell(0, 2)).toBe(100);
  });

  it('hands the affected cells to the commit hooks, and never to afterChange', () => {
    const afterCommitChanges = jest.fn();
    const afterChange = jest.fn();
    const plugin = createGrid();

    hot.addHook('afterCommitChanges', afterCommitChanges);
    hot.setDataAtCell(0, 0, 20);
    hot.addHook('afterChange', afterChange);
    plugin.commit();

    expect(afterCommitChanges.mock.calls[0][0].affected).toHaveLength(2);
    expect(afterChange.mock.calls[0][0]).toEqual([[0, 0, 10, 20]]);
  });

  it('tracks a change that undo makes', () => {
    const plugin = createGrid({ showImpact: true, autoStart: false });

    hot.setDataAtCell(0, 0, 20);
    plugin.start();
    hot.getPlugin('undoRedo').undo();

    expect(plugin.getChanges().affected[0]).toMatchObject({ physicalRow: 0, oldValue: 100, newValue: 50 });
  });

  it('does not report a formula cell the user overwrote', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 2, 7);
    hot.setDataAtCell(0, 0, 20);

    expect(plugin.getChanges().affected.map(cell => cell.physicalRow)).toEqual([1]);
  });

  it('holds nothing with showImpact off', () => {
    const plugin = createGrid(true);

    hot.setDataAtCell(0, 0, 20);

    expect(plugin.getChanges().affected).toEqual([]);
  });
```

The limit itself is pinned in `impact.unit.js` ("stops at its limit and says so") and in `dependentCells.unit.js` ("stops at the limit"). The warning needs 50,001 formula cells in a grid; add that case here only if it runs in under two seconds in jsdom, and never add a test-only method to the plugin to lower the limit.

Expected order of `affected` in the first case is by physical row; if `#collectAffected()` yields another order, sort there (Task 3, Step 4's note).

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/impactFormulas'
```
Expected: FAIL on the new cases.

- [ ] **Step 5: Capture in the plugin.**

```ts
/**
 * The part of the Formulas plugin the impact tracking calls. Structural, so this file imports nothing
 * from another plugin.
 */
interface DependentsView {
  enabled: boolean;
  _getDependentCells(row: number, column: number, limit: number): Array<{ row: number; column: number }>;
}
```

In `enablePlugin()`:

```ts
    // Before any write: the committed value of a formula cell can be read only until the engine gets
    // the pending value, and no listener writes the engine in `beforeChange`.
    this.addHook('beforeChange', this.#onBeforeChange);
```

```ts
  /**
   * Keeps the committed value of every formula cell that depends on a cell about to change, the first
   * time the cell changes in a session. Later the engine holds pending values, and the committed one
   * cannot be read.
   *
   * @param {number} physicalRow The physical row of the cell about to change.
   * @param {string|number|Function} prop Its column property.
   */
  #captureFormulaBaselines(physicalRow: number, prop: CellProp) {
    const baselines = this.#baselines;
    const formulas: DependentsView | undefined = baselines === null ? undefined : this.hot.getPlugin('formulas');

    if (baselines === null || formulas?.enabled !== true || !this.#isActive || baselines.isFull) {
      return;
    }

    const cell = this.#toVisualCell(physicalRow, prop);

    if (cell === null || !baselines.markWalked(physicalRow, prop)) {
      return;
    }

    const dependents = formulas._getDependentCells(cell.row, cell.column, IMPACT_DEPENDENTS_LIMIT - baselines.size);
    const isComplete = dependents.every(({ row, column }) => {
      const dependentRow = this.hot.toPhysicalRow(row);
      const dependentColumn = this.hot.toPhysicalColumn(column);

      if (dependentRow === null || dependentColumn === null) {
        return true;
      }

      // A dependent that is pending itself (a formula the user overwrote) holds the user's value.
      if (this.isCellChanged(row, column)) {
        return true;
      }

      this.hot.markCellChanged(row, column);

      return baselines.capture(dependentRow, dependentColumn, this.hot.getDataAtCell(row, column));
    });

    if (!isComplete || baselines.isFull) {
      warnOnce(this.hot, 'pendingChanges.impactLimit',
        `The PendingChanges plugin tracks the impact of pending changes on at most ${IMPACT_DEPENDENTS_LIMIT} ` +
        'formula cells. Cells past that limit are not marked as affected.');
    }
  }

  /**
   * Keeps the committed values of the formula cells a change set can reach, before anything is written.
   *
   * @param {Array} changes The changes, as `[visualRow, prop, oldValue, newValue]`.
   * @param {string} source The change source.
   */
  #onBeforeChange = (changes: (CellChange | null)[], source: string) => {
    if (this.#baselines === null || !this.#isActive || PASS_THROUGH_SOURCES.has(source)) {
      return;
    }

    changes.forEach((change) => {
      const physicalRow = change === null ? null : this.hot.toPhysicalRow(change[0]);

      if (physicalRow !== null) {
        this.#captureFormulaBaselines(physicalRow, change![1] as CellProp);
      }
    });
  };
```

In `#onOverlayWrite()`, before `this.#store.set(…)` (the net for the writes without `beforeChange`; a walked source returns at once):

```ts
    this.#captureFormulaBaselines(physicalRow, prop);
```

`change[1]` is the prop as `beforeChange` reports it; the store normalises props with `toOverlayProp()`. If `markWalked()` then sees `'0'` in one path and `0` in the other for array data, the source is walked twice (harmless) but `#toVisualCell()` must resolve both: check with the array-data cases above, and normalise through the same helper the overlay uses if `core` exports it.

`#isSameImpactValue()` and `#collectAffected()` already read the baselines (Task 3). On commit, discard and reset, mark the baseline cells for the next paint before they are cleared (the value stays on screen after a commit, only the decoration goes):

```ts
  /**
   * Marks every formula cell a baseline is held for, so `renderMode: 'onChange'` takes its decoration off.
   */
  #markBaselineCellsChanged() {
    this.#baselines?.entries().forEach(({ physicalRow, physicalColumn }) => {
      const row = this.hot.toVisualRow(physicalRow);
      const column = this.hot.toVisualColumn(physicalColumn);

      if (row !== null && column !== null) {
        this.hot.markCellChanged(row, column);
      }
    });
  }
```

called at the top of `#markCellsChanged()`. `#resetSession()` clears the baselines afterwards (Task 3).

- [ ] **Step 6: Run and see it pass**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/impactFormulas'
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/formulas'
```
Expected: PASS. The undo case red with `oldValue: 50` means the engine was written before the overlay's `write()` on the undo path (need 1): report it; do not capture in `beforeUndo` without knowing which cells the step restores.

- [ ] **Step 7: Commit**

```bash
git add handsontable/src/plugins/formulas handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Report the formula cells a pending change affects"
```

---

### Task 6: Rows and columns

**Files:** `pendingChanges.ts`, `__tests__/impactStructure.unit.js` (create).

- [ ] **Step 1: The failing test** – create `__tests__/impactStructure.unit.js` (the Formulas setup of Task 5):

```js
  it('keeps a baseline on its record when a row is inserted above it', () => {
    const plugin = createGrid({ showImpact: true }, [[10, 5, '=A1*B1'], [1, 2, 3]]);

    hot.setDataAtCell(0, 0, 20);
    hot.alter('insert_row_above', 0);

    expect(plugin.getChanges().affected).toEqual([
      expect.objectContaining({ physicalRow: 1, oldValue: 50, newValue: 100 }),
    ]);
  });

  it('drops the baseline of a removed column', () => {
    const plugin = createGrid({ showImpact: true }, [[10, 5, '=A1*B1', '=A1+1']]);

    hot.setDataAtCell(0, 0, 20);
    hot.alter('remove_col', 3, 1, 'pendingChanges.bypass');

    expect(plugin.getChanges().affected.map(cell => cell.prop)).toEqual([2]);
  });

  it('builds the dependsOn index again after a column insert', () => {
    // A `dependsOn: [0]` column keeps following physical column 0 after a column is inserted at the end.
  });
```

Write the third case out against the object-data grid of Task 3 (`hot.alter('insert_col_end')` needs array data or a `columns`-free grid; choose the shape stage 5's own structure tests use).

- [ ] **Step 2: Wire the remap.** In the four mapper listeners stage 5 added (`#onRowIndexesInserted`, `#onRowIndexesRemoved`, `#onColumnIndexesInserted`, `#onColumnIndexesRemoved`), where each hands its `toRow` / `toColumn` function to the store, add the same call on the baselines, and drop the index in the column pair:

```ts
    this.#baselines?.remapRows(toRow);
```

```ts
    this.#baselines?.remapColumns(toColumn);
    this.#dependsOnIndex = null;
```

If stage 5's listeners build no such function (Assumption 7), build it the way the store's remap does and share one helper between the store and the baselines.

- [ ] **Step 3: Run and commit**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/impactStructure'
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges'
git add handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Keep impact baselines on their records through row and column changes"
```

---

### Task 7: The phrases

**Files:** `i18n/constants.ts`, `i18n/languages/*.ts` (22). Load `i18n-translations`.

- [ ] **Step 1:** `i18n/constants.ts`, after `PENDING_CHANGES_CELL_CHANGED_FROM`:

```ts
export const PENDING_CHANGES_CELL_AFFECTED = `${PENDING_CHANGES_NAMESPACE}cell.affected`;
export const PENDING_CHANGES_CELL_INCREASED_BY = `${PENDING_CHANGES_NAMESPACE}cell.increasedBy`;
export const PENDING_CHANGES_CELL_DECREASED_BY = `${PENDING_CHANGES_NAMESPACE}cell.decreasedBy`;
```

`i18n/languages/en-US.ts`, after `PENDING_CHANGES_CELL_CHANGED_FROM`:

```ts
  [C.PENDING_CHANGES_CELL_AFFECTED]: 'affected by unsaved changes',
  [C.PENDING_CHANGES_CELL_INCREASED_BY]: 'increased by [value]',
  [C.PENDING_CHANGES_CELL_DECREASED_BY]: 'decreased by [value]',
```

Every other language file gets the three keys in the same place, lowercase like its `PENDING_CHANGES_CELL_UNSAVED`, with `[value]` kept as written. Machine translations: add the three constants to the "Translations" list in `AGENTS.md` ("Before release").

- [ ] **Step 2: Run and commit**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='i18n'
git add handsontable/src/i18n
git commit -m "DEV-4370: Add the phrases for cells affected by pending changes"
```

---

### Task 8: The decoration, the stylesheet and the token

**Files:** `decoration.ts`, `pendingChanges.ts`, `_pending-changes.scss`, the token layers, `__tests__/impactDecoration.unit.js` (create). Load `handsontable-renderer-dev`, `handsontable-css-dev`, `handsontable-a11y`.

- [ ] **Step 1: The failing test** – create `__tests__/impactDecoration.unit.js`. Use the mounting helper of `__tests__/decoration.unit.js` for the pure function cases, and a grid for the wiring:

```js
import { decorateImpactCell, undecoratePendingCell } from '../decoration';

describe('decorateImpactCell()', () => {
  const createCell = (text) => {
    const TD = document.createElement('td');

    TD.textContent = text;

    return TD;
  };

  it('marks the cell and describes it', () => {
    const TD = createCell('100');

    decorateImpactCell(TD, {
      description: 'affected by unsaved changes', delta: null, previousText: null, message: '', ariaTags: false,
    });

    expect(TD.classList.contains('htPendingImpact')).toBe(true);
    expect(TD.querySelector('.htPendingMarker.htPendingMarkerImpact')?.getAttribute('aria-hidden')).toBe('true');
    expect(TD.querySelector('.htPendingImpactDelta')).toBeNull();
    expect(TD.textContent).toBe('100');
  });

  it('shows a difference after the value, hidden from assistive technology, with its message', () => {
    const TD = createCell('1,240,122');

    decorateImpactCell(TD, {
      description: 'affected by unsaved changes',
      delta: { direction: 'up', text: '40,122' },
      previousText: null,
      message: 'increased by 40,122',
      ariaTags: false,
    });

    const delta = TD.querySelector('.htPendingValue > .htPendingNew + .htPendingImpactDelta');

    expect(delta.textContent).toBe('↑ 40,122');
    expect(delta.getAttribute('aria-hidden')).toBe('true');
    expect(delta.classList.contains('htPendingImpactUp')).toBe(true);
    expect(TD.querySelector('.htPendingNew').textContent).toBe('1,240,122');
    expect(TD.querySelector('.htPendingImpactMessage').textContent).toBe(' increased by 40,122');
  });

  it('shows a decrease with a down arrow', () => {
    const TD = createCell('4');

    decorateImpactCell(TD, {
      description: '', delta: { direction: 'down', text: '6' }, previousText: null, message: 'decreased by 6',
      ariaTags: false,
    });

    expect(TD.querySelector('.htPendingImpactDelta').textContent).toBe('↓ 6');
    expect(TD.querySelector('.htPendingImpactDelta').classList.contains('htPendingImpactDown')).toBe(true);
  });

  it('shows the old value crossed out for a value that is not a number', () => {
    const TD = createCell('Late');

    decorateImpactCell(TD, {
      description: '', delta: null, previousText: 'On time', message: 'changed from On time', ariaTags: false,
    });

    expect(TD.querySelector('.htPendingValue > del.htPendingPrevious').textContent).toBe('On time');
    expect(TD.querySelector('.htPendingImpactMessage').textContent).toBe(' changed from On time');
  });

  it('is taken off by undecoratePendingCell(), leaving the value', () => {
    const TD = createCell('1,240,122');

    decorateImpactCell(TD, {
      description: '', delta: { direction: 'up', text: '40,122' }, previousText: null, message: 'increased by 40,122',
      ariaTags: false,
    });
    undecoratePendingCell(TD);

    expect(TD.querySelectorAll('span, del').length).toBe(0);
    expect(TD.textContent).toBe('1,240,122');
  });
});
```

and the wiring cases (grid of Task 3, plus a `type: 'numeric'` total with `numericFormat` and a checkbox column):

```js
  it('draws the difference in the cell number format', () => {
    // total: 20 -> 50 with a currency format
    expect(hot.getCell(0, 2).querySelector('.htPendingImpactDelta').textContent).toBe('↑ $30.00');
    expect(hot.getCell(0, 2).classList.contains('htPendingCell')).toBe(false);
  });

  it('draws the class and the bar only, for a renderer that is not text-like', () => {
    // a `checkbox` column that declares dependsOn
    expect(cell.classList.contains('htPendingImpact')).toBe(true);
    expect(cell.querySelector('.htPendingImpactDelta, .htPendingPrevious')).toBeNull();
  });

  it('describes the cell with ariaTags on', () => {
    // aria-describedby resolves to an element whose text includes 'affected by unsaved changes'
  });

  it('draws nothing on a dependent whose value did not change', () => {
    // qty 2 -> 0 and price 10 -> 0 in a row whose total is 0 either way
  });
```

Write the bodies in the style of `__tests__/rendering.unit.js` (it already reads the description element and waits for a numeric cell's validator).

- [ ] **Step 2: Run and see it fail**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/impactDecoration'
```
Expected: FAIL, `decorateImpactCell` is not exported.

- [ ] **Step 3: `decoration.ts`.** New constants:

```ts
/**
 * The class of a cell whose value follows from a pending change.
 */
export const IMPACT_CELL_CLASS_NAME = 'htPendingImpact';

/**
 * The class the marker carries on such a cell: a dotted bar, so it differs from a changed cell's
 * without color.
 */
export const IMPACT_MARKER_CLASS_NAME = 'htPendingMarkerImpact';

/**
 * The class of the difference shown after the value of a numeric dependent.
 */
export const IMPACT_DELTA_CLASS_NAME = 'htPendingImpactDelta';

/**
 * The class of the visually hidden text that tells assistive technology what changed in a dependent.
 */
export const IMPACT_MESSAGE_CLASS_NAME = 'htPendingImpactMessage';

/**
 * The arrow shown before a difference. A glyph, not a word: the hidden message says it in words.
 */
const DELTA_ARROWS = { up: '↑', down: '↓' } as const;
```

`ELEMENTS_SELECTOR` gains `IMPACT_DELTA_CLASS_NAME` and `IMPACT_MESSAGE_CLASS_NAME`, so `undecoratePendingCell()` removes them and then unwraps `.htPendingValue` as it does today. `removeClass` is not needed: Walkontable resets the cell's classes before each paint, as for `htPendingCell`.

```ts
/**
 * What to draw on a cell whose value follows from a pending change.
 */
export interface ImpactCellDecoration {
  /**
   * The translated "affected by unsaved changes" phrase, for the cell's description.
   */
  description: string;
  /**
   * The difference of a numeric cell: its direction, and its size as the cell formats it. `null` to
   * show none.
   */
  delta: { direction: 'up' | 'down'; text: string } | null;
  /**
   * The committed value as the cell's renderer formats it, for a cell that shows no difference, or
   * `null` to show no old value.
   */
  previousText: string | null;
  /**
   * The translated phrase for the hidden text: "increased by", "decreased by" or "changed from".
   */
  message: string;
  /**
   * Whether the grid writes ARIA attributes (`ariaTags`).
   */
  ariaTags: boolean;
}

/**
 * Puts the difference after the renderer's nodes, in one flex box:
 * `span.htPendingValue > span.htPendingNew > <the renderer's nodes> + span.htPendingImpactDelta`.
 *
 * @param {HTMLElement} host The element the renderer wrote the value into.
 * @param {object} delta The direction and the formatted size of the difference.
 */
function showDelta(host: HTMLElement, delta: { direction: 'up' | 'down'; text: string }): void {
  const rootDocument = host.ownerDocument;
  const value = createElement(rootDocument, 'span', VALUE_CLASS_NAME, '');
  const newValue = createElement(rootDocument, 'span', NEW_VALUE_CLASS_NAME, '');
  const difference = createElement(
    rootDocument, 'span', IMPACT_DELTA_CLASS_NAME, `${DELTA_ARROWS[delta.direction]} ${delta.text}`,
  );

  addClass(difference, delta.direction === 'up' ? 'htPendingImpactUp' : 'htPendingImpactDown');
  // The hidden message says it in words; read from here too, a reader would say "up arrow" first.
  difference.setAttribute('aria-hidden', 'true');

  while (host.firstChild) {
    newValue.appendChild(host.firstChild);
  }

  value.appendChild(newValue);
  value.appendChild(difference);
  host.appendChild(value);
}

/**
 * Decorates a cell element whose value follows from a pending change: the class, the dotted marker,
 * the description part, and either the difference after the value or the old value crossed out before
 * it, with its hidden message.
 *
 * @param {HTMLTableCellElement} TD The cell element.
 * @param {object} decoration What to draw.
 */
export function decorateImpactCell(TD: HTMLTableCellElement, decoration: ImpactCellDecoration): void {
  const rootDocument = TD.ownerDocument;
  const marker = createElement(rootDocument, 'span', `${MARKER_CLASS_NAME} ${IMPACT_MARKER_CLASS_NAME}`, '');

  // Before the marker goes in, for the reason `decoratePendingCell()` gives.
  if (decoration.delta !== null) {
    showDelta(findValueHost(TD), decoration.delta);

  } else if (decoration.previousText) {
    showPrevious(findValueHost(TD), decoration.previousText);
  }

  marker.setAttribute('aria-hidden', 'true');
  addClass(TD, IMPACT_CELL_CLASS_NAME);
  TD.setAttribute(DECORATION_ATTRIBUTE, '');
  TD.appendChild(marker);

  if (decoration.message !== '') {
    TD.appendChild(createElement(rootDocument, 'span', IMPACT_MESSAGE_CLASS_NAME, ` ${decoration.message}`));
  }

  if (decoration.ariaTags) {
    addCellDescriptionPart(TD, CELL_DESCRIPTION_RANK.PENDING_CHANGE, decoration.description);
  }
}
```

The `htPendingImpactUp` / `htPendingImpactDown` classes carry no style in this stage (one color, Open questions 2); they are there so an application can color a rise and a fall itself.

- [ ] **Step 4: The render path.** `#onAfterRenderer` becomes (the early return keeps the no-pending cost at one attribute check and one size check):

```ts
    undecoratePendingCell(TD);

    if (this.#store.size === 0) {
      return;
    }

    if (this.isCellChanged(row, column)) {
      this.#decorateChanged(TD, row, column, cellProperties);

    } else if (this.#showImpact) {
      this.#decorateImpact(TD, row, column, value, cellProperties);
    }
```

`#decorateChanged()` is today's body of the listener, moved. And:

```ts
  /**
   * Decorates a cell whose value follows from the pending changes and differs from the committed one.
   *
   * @param {HTMLTableCellElement} TD The rendered cell element.
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {*} value The cell value.
   * @param {object} cellProperties The cell meta object.
   */
  #decorateImpact(
    TD: HTMLTableCellElement, row: number, column: number, value: unknown, cellProperties: CellProperties,
  ) {
    const baseline = this.#getImpactBaseline(row, column);

    if (baseline === null || isSameImpactValue(baseline.committed, value)) {
      return;
    }

    const renderer = this.#getTextLikeRenderer(cellProperties);
    const delta = renderer === null ? null : toImpactDelta(baseline.committed, value);
    const deltaText = delta === null ? null : stringify(formatCellValue(delta.amount, cellProperties, renderer!));
    const previousText = renderer === null || delta !== null
      ? null
      : stringify(formatCellValue(baseline.committed, cellProperties, renderer));
    let message = '';

    if (delta !== null) {
      message = this.hot.getTranslatedPhrase(
        delta.direction === 'up' ? PENDING_CHANGES_CELL_INCREASED_BY : PENDING_CHANGES_CELL_DECREASED_BY,
        { value: deltaText },
      ) ?? '';

    } else if (previousText) {
      message = this.hot.getTranslatedPhrase(PENDING_CHANGES_CELL_CHANGED_FROM, { value: previousText }) ?? '';
    }

    decorateImpactCell(TD, {
      description: this.hot.getTranslatedPhrase(PENDING_CHANGES_CELL_AFFECTED) ?? '',
      delta: delta === null ? null : { direction: delta.direction, text: deltaText! },
      previousText,
      message,
      ariaTags: !!cellProperties.ariaTags,
    });
  }
```

`#getTextLikeRenderer(cellProperties)` is the renderer check `#formatPrevious()` has today, extracted so both use it (it returns the renderer, or `null` for one that is not in `TEXT_LIKE_RENDERER_TYPES`). `value` is the fifth argument of `afterRenderer`, the value the renderer drew.

Per painted cell with pending values and `showImpact` on: `isCellChanged()` (already paid), two index translations, one nested `Map` lookup, one `getPrecedents()` lookup, and `store.has()` once per declared precedent. `getCommittedDataAtCell()` runs only for a cell that is a dependent.

- [ ] **Step 5: The stylesheet.** In `_pending-changes.scss`, inside the file's existing scope and next to `.htPendingMarker` and `.htPendingPrevious` (copy the selector shapes of those rules, the `tbody tr > td` specificity included):

```scss
    // A cell that follows from a pending change: no background, so it does not read as changed.
    .htPendingMarker.htPendingMarkerImpact {
      border-inline-start-style: dotted;
    }

    // The difference gives way before the value does, as the old value of a changed cell does.
    .htPendingImpactDelta {
      flex: 0 1 auto;
      min-width: 0;
      margin-inline-start: max(0.35em, var(--ht-gap-size, 4px));
      overflow: hidden;
      color: var(--ht-pending-impact-foreground-color);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .htPendingImpactMessage {
      // the visually hidden block `.htPendingPreviousMessage` uses: move both selectors onto one rule
    }
```

Do the last one as a selector list on the existing `.htPendingPreviousMessage` rule, not a copy. The `<del>` of a non-numeric dependent needs nothing: it is the `showPrevious` element.

- [ ] **Step 6: The token.** Follow the four layers of `handsontable-css-dev` exactly as stage 2 Task 8 did for the four pending tokens (same files, same script, same "in code only" status): `pendingImpactForegroundColor` → `--ht-pending-impact-foreground-color`, alias of `accentColor`, in `main`, `horizon` and `classic`, light and dark. Extend `handsontable/src/themes/__tests__/pendingChangesTokens.unit.js` with the fifth token.

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='themes/__tests__/pendingChangesTokens'
npm run stylelint --prefix handsontable
```
Expected: PASS.

Then measure the difference text against the default cell background in the six themes (the script or the method stage 2 used for its table) and add a third column, "Difference (`accentColor` on the cell background, needs 4.5:1)", to the contrast table in `AGENTS.md`, failing values in bold. **Assert no contrast and change no color** (the stage 2 rule).

- [ ] **Step 7: Run and commit**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges'
npm run eslint --prefix handsontable -- src/plugins/pendingChanges
git add handsontable/src
git commit -m "DEV-4370: Draw the difference a pending change makes in the cells that follow from it"
```

---

### Task 9: Formula dependents on screen

**Files:** `__tests__/impactDecoration.unit.js`, `pendingChanges.ts` (only if Step 3 is red).

- [ ] **Step 1: The contract with stage 7** (needs 2 and 3) – in `impactFormulas.unit.js`:

```js
  it('never writes a formula dependent, and a discard brings its value back', () => {
    const data = [[10, 5, '=A1*B1']];
    const plugin = createGrid({ showImpact: true }, data);

    hot.setDataAtCell(0, 0, 20);

    expect(plugin.getChanges().cells.map(cell => cell.prop)).toEqual([0]);

    plugin.discard();

    expect(hot.getDataAtCell(0, 2)).toBe(50);
    expect(data[0][2]).toBe('=A1*B1');
  });
```

Expected: PASS with no code. Red is stage 7's.

- [ ] **Step 2: The decoration of a formula cell** – in `impactDecoration.unit.js`, a Formulas grid: after `setDataAtCell(0, 0, 20)` the cell `C1` has `htPendingImpact` and the difference `↑ 50`; after `commit()` it has neither and still shows `100`; after an edit and a `discard()` it has neither and shows the committed value.

- [ ] **Step 3: `renderMode: 'onChange'`** – the same three checks with `renderMode: 'onChange'`, plus: a second edit of the same source (`setDataAtCell(0, 0, 30)`) updates the difference to `↑ 100`. That last check is need 4. If it is red, add the fallback of Decision 7:

```ts
  /**
   * Marks the formula cells the engine recalculated, so `renderMode: 'onChange'` redraws the difference
   * of a dependent whose source was walked earlier in the session.
   *
   * @param {Array} changes The engine's changes.
   */
  #onAfterFormulasValuesUpdate = (changes: unknown[]) => {
    const formulas = this.#baselines === null || this.#baselines.size === 0 ? undefined : this.hot.getPlugin('formulas');

    if (formulas?.enabled !== true) {
      return;
    }

    changes.forEach((change) => {
      const address = (change as { address?: { sheet: number; row: number; col: number } }).address;

      if (address === undefined || address.sheet !== formulas.sheetId) {
        return;
      }

      const row = formulas.rowAxisSyncer.getVisualIndexFromHfIndex(address.row);
      const column = formulas.columnAxisSyncer.getVisualIndexFromHfIndex(address.col);

      if (row >= 0 && column >= 0) {
        this.hot.markCellChanged(row, column);
      }
    });
  };
```

with `sheetId`, `rowAxisSyncer` and `columnAxisSyncer` added to `DependentsView`. Add it only when the check is red, and say in `AGENTS.md` which.

- [ ] **Step 4: Run and commit**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges'
git add handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Pin the impact decoration of formula cells across commit, discard and onChange rendering"
```

---

### Task 10: Sorting, filters and summaries

**Files:** `__tests__/impactViews.unit.js` (create). No source change is expected: this task pins Decision 8.

- [ ] **Step 1: The tests**

```js
  it('keeps the impact on its record through a sort', () => {
    // dependsOn grid, columnSorting on `qty`; edit qty of a row, sort descending:
    // getChanges().affected names the same physicalRow, and the cell at its new visual row has htPendingImpact.
  });

  it('leaves out a dependent whose row a filter hides, and reports it again once the row is shown', () => {
    // filters: hide the edited row by a condition on another column; affected is []; clear the filter; affected has it.
  });

  it('shows no impact on a ColumnSummary cell', () => {
    // columnSummary sum of `qty` into the last row; edit a qty; the summary cell keeps its value,
    // has no htPendingImpact, and is not in affected.
  });

  it('does not re-sort for a dependent on commit', () => {
    // sorted by the computed `total` column; edit `qty` so the total would move the row; commit;
    // beforeColumnSort is not called (the known limit).
  });
```

Write the bodies with the grids of `__tests__/committedViews.unit.js`.

- [ ] **Step 2: Run and commit**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/impactViews'
git add handsontable/src/plugins/pendingChanges/__tests__/impactViews.unit.js
git commit -m "DEV-4370: Pin the impact of pending changes under sorting, filters and summaries"
```

A red case here is a finding, not a test to bend: report it with Decision 8.

---

### Task 11: Playwright E2E and the visual capture

**Files:** `tests/fixtures/demo/pending-changes-impact.html`, `tests/fixtures/pages/PendingChangesImpactPage.ts`, `tests/e2e/pending-changes-impact.spec.ts`, the visual demo and spec. Load `handsontable-playwright-e2e`, `visual-testing`, `creating-visual-test-examples`.

- [ ] **Step 1: The fixture** – copy the head and the parameter handling of `tests/fixtures/demo/pending-changes.html` (theme, bundle, `scheme`, `renderMode`). Grid: an orders table with array data, `Qty` and `Unit price` numeric, `Order value` a formula column (`=B1*C1`, currency `numericFormat`), a totals row of formulas (`=SUM(D1:D5)`), a `Status` text column that declares `dependsOn: [1]` with a `valueGetter` (`qty > 100 ? 'Bulk' : 'Standard'`), `formulas: { engine: HyperFormula }`, `pendingChanges: { showImpact: true }`, and `window.hot`. An 80px-wide variant of the value column behind `?narrow=1`.

- [ ] **Step 2: The page object** – `PendingChangesImpactPage extends PendingChangesPage`: `open(params)`, `impactDelta(row, column)` (the `.htPendingImpactDelta` locator), `affected()` (`page.evaluate(() => hot.getPlugin('pendingChanges').getChanges().affected)`).

- [ ] **Step 3: The spec** (`THEMES_TAG`, so it runs on the three theme legs):

  - Typing a quantity (real keys) shows `↑ $…` in the order value cell and in the totals cell, and `Standard` crossed out before `Bulk` in the status cell. The edited cell has `htPendingCell`, not `htPendingImpact`.
  - The accessible name of the order value cell ends with "increased by $…", and its description is "affected by unsaved changes" (the helpers `pending-changes-decoration.spec.ts` uses for name and description).
  - Typing the old quantity back removes every impact.
  - **Save** (`commit()`) removes the decorations and keeps the new values; **Discard** restores the values.
  - `getChanges().affected` matches what is on screen.
  - `?narrow=1`: the value is whole and unbroken, the difference is cut with an ellipsis or gone (the stage 2 rule, on auto and exact rows).
  - Forced colors: the dotted bar keeps a non-zero inline-start border width (reset the emulation in a `finally`, as the decoration spec does).
  - `renderMode=onChange`: the first three checks again.

Poll `getChanges()` or wait on the class after typing into a numeric cell (its validator answers a task later).

```bash
npm run build --prefix handsontable
cd tests && npx playwright test --project=e2e-main --project=e2e-horizon --project=e2e-classic e2e/pending-changes-impact.spec.ts
```
Expected: PASS.

- [ ] **Step 4: One visual capture.** Add an impact state to the stage 2 demo route (`examples/next/visual-tests/js/demo/src/demos/pendingChanges/`) behind a query parameter, and `visual-tests/tests/js-only/pending-changes/pending-changes-impact.spec.ts` with one screenshot of the three kinds of dependent (a rise, a fall, a crossed-out text). It earns a capture for the same reason the `showPrevious` one did: the flex box and the dotted bar are layout no DOM probe states. Raise `visual-tests/visual-budget.json` by one per js prefix (five), and add the new total to the PR's `[visual budget: N – reason]` marker (stage 8 Task 11, Step 2).

- [ ] **Step 5: Commit**

```bash
git add tests/fixtures tests/e2e/pending-changes-impact.spec.ts examples/next/visual-tests visual-tests
git commit -m "DEV-4370: Cover the impact of pending changes in Playwright and one visual capture"
```

---

### Task 12: Measure the cost

No new CI scenario: the question is one number, and the default path is unchanged.

- [ ] **Step 1: The default path.** Run `performance-tests/scenarios/sorting-pending-changes` before and after this stage (the commands in `performance-tests/README.md`). Expected: no difference beyond noise; `showImpact` is off there, and the added cost per painted cell is one boolean.

- [ ] **Step 2: The walk.** In a scratch page on the built bundle: a 50,000-row grid, column B `=A1*$D$1` in every row, `showImpact: true`. Time one edit of `D1` (`performance.now()` around `setDataAtCell()` plus the render), with `showImpact` off and on, three runs each.

- [ ] **Step 3: Decide the constant.** If the edit with `showImpact` on costs more than 250 ms over the one without, lower `IMPACT_DEPENDENTS_LIMIT` until it does not, and say so. Write the three numbers and the limit into `AGENTS.md` ("Impact on dependent cells", "Performance").

- [ ] **Step 4: Commit** (with Task 13 if only `AGENTS.md` changed).

---

### Task 13: Docs, knowledge files, spec, lint and the full run

- [ ] **Step 1: The guide** (stage 8's page, `docs/content/guides/data-management/pending-changes/pending-changes.md`; load `writing-docs-pages`, `creating-docs-examples`, `writing:brand-voice`). A new section "Show the impact of a change" after "Show the previous value":

  - What `showImpact` shows, and for which cells: formula cells that depend on a changed cell, and columns that declare `dependsOn`.
  - `dependsOn`: the snippet of Decision 4, and the rule that entries are `data` properties or physical column indexes of the same row.
  - `getChanges().affected` in the shape table, with the sentence that it is reported and never written.
  - Example 5 in JavaScript, TypeScript, React, Angular and Vue (the orders grid of the E2E fixture, 25 to 60 lines, generated JS, each variant opened in the dev server, the Angular type check run).
  - Known limitations gain: impact is tracked from the moment `showImpact` is on; a dependent in a filtered-out row is not listed; a column summary shows no impact (use a formula row); a commit does not re-sort or re-filter by a computed column; a row marked for removal shows no impact until the commit; the 50,000-cell limit; custom renderers get the marker only.
  - "Style pending cells" gains the class `htPendingImpact`, the elements, and the token.
  - "Accessibility" gains the description and the name text.

- [ ] **Step 2: The API page.** `getChanges()`'s table gains the `affected` row; the class description names `showImpact`. Run `npm run build:types --prefix handsontable && npm run docs:api --prefix docs` and read `docs/content/api/pendingChanges.md` and `options.md#dependson`.

- [ ] **Step 3: `pendingChanges/AGENTS.md`**, a new section "Impact on dependent cells (stage 9)":

  - Two kinds of dependent and where each committed value comes from (declared: read on demand with the overlay suspended; formula: captured in `beforeChange` and in the overlay's `write()`, because the engine holds pending values).
  - "A source is walked once per session", with the argument of Decision 1, and that a remap drops the walked set.
  - The affected set is derived, never stored; do not add a cache keyed by anything the engine changes.
  - `Formulas#_getDependentCells()` is the only thing this plugin asks Formulas; do not call `getCellDependents()` from here (HF index space).
  - The limit, the warning, and the measured numbers (Task 12).
  - `dependsOn`: column level only, validated at index build, when the index is dropped.
  - The `renderMode: 'onChange'` marks, and whether the `afterFormulasValuesUpdate` fallback was needed.
  - Decision 8 (summaries, no re-apply for dependents) and Decision 9 (marked rows).
  - Known limits, and the three phrases in "Translations".
  - "Testing": the six unit suites, the Formulas suite, the E2E spec.

  `formulas/AGENTS.md`: one paragraph on `_getDependentCells()` (who calls it, that it returns visual cells of the own sheet, that `#collectDependentKeys()` is now a wrapper of `#collectDependents()`).

- [ ] **Step 4: The spec.** "Impact on dependent cells": replace "captured the first time it becomes a dependent … declared columns: the cell's value read with the overlay suspended" with the rule of the Deviation section; add the limit, the summary decision and the `affected` rules of Decision 6. The option block at the top gains `showImpact: false`, and `PendingChangeSet` gains `affected`.

- [ ] **Step 5: Lint and the full run**

```bash
npm run eslint --prefix handsontable
npm run stylelint --prefix handsontable
npm run test:types --prefix handsontable
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/formulas'
npm run test:unit --prefix handsontable -- --testPathPattern='i18n'
npm run build --prefix handsontable
npm run test --prefix wrappers/vue3 -- propSchemaKeys
cd tests && npx playwright test --project=e2e-main --project=e2e-horizon --project=e2e-classic e2e/pending-changes*.spec.ts; cd ..
npm run docs:test:plugins --prefix docs
```
Expected: PASS, all.

- [ ] **Step 6: Commit**

```bash
git add docs handsontable/src/plugins/pendingChanges/AGENTS.md handsontable/src/plugins/formulas/AGENTS.md \
  .ai/specs/2026-12-08-pending-changes-design.md
git commit -m "DEV-4370: Document the impact of pending changes on dependent cells"
```

If stage 8's changelog entry exists by now, fold one clause into its title ("…, and shows what the changes do to formula cells and computed columns"); one entry per PR. If this stage ships as its own PR, it gets its own entry after that PR exists (`type: added`).

---

## What this stage cannot do (known limits)

1. **Formula impact is tracked from the moment `showImpact` is on** in a session, not for changes made before.
2. **A bypass write to a precedent of a tracked formula cell** leaves the baseline at the value captured first; the true committed value now includes the server's value and cannot be computed while the engine holds pending ones.
3. **Dependents past 50,000 per session** are not tracked (one warning).
4. **A dependent with no visual row** (filtered out, trimmed) is not painted, not in `affected`, and, for a formula cell, not captured while it is hidden.
5. **Dependents on other sheets** (SheetsBar, a shared engine) are not tracked.
6. **ColumnSummary cells** show no impact; a commit does not re-sort or re-filter for a dependent (Decision 8).
7. **A row marked for removal** shows no impact until the commit (Decision 9).
8. **A renderer that computes its own text** gets the class, the bar and the description; `affected` may list the same value twice for it.
9. **`dependsOn` is same-row and column-level only.**
10. **AutoColumnSize does not count the difference** (the ghost table runs no `afterRenderer`), as for the old value of a changed cell.
11. **Colors are provisional**; the difference text joins the contrast table the designer owes.

## Open questions for Marek

None blocks Tasks 1 to 7.

1. **Same PR or a follow-up?** The spec allows either. This stage touches Formulas (one private method) and adds a column option; as a follow-up it keeps the first PR's review smaller. Recommendation: follow-up.
2. **One color for a rise and a fall** (the accent color, as in the reference), with `htPendingImpactUp` / `htPendingImpactDown` classes for an application to color. Or two tokens (positive and negative)? A rise is not always good, which is why one is planned. For the designer, together with the dotted bar and the open contrast table.
3. **The deviation: a declared dependent's committed value is read on demand, not captured.** Confirm, or say what the capture should protect against.

## Out of this stage

- A "would-be" ColumnSummary on pending values.
- Re-applying a sort or a filter on commit for computed columns (with stage 7's answer for formula columns).
- Dependents across rows for declared columns; computed columns without `dependsOn`.
- A percentage difference, or a custom formatter for the difference.
