# PendingChanges – Stage 3 Implementation Plan (sorting, filters and ColumnSummary read committed values)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** AG Grid parity. While changes are pending, ColumnSorting, MultiColumnSorting, Filters (the condition evaluation and the "filter by value" list) and ColumnSummary use the committed values. A user who edits a sorted or filtered column sees no row jump and no row vanish until `commit()`. `commit()` re-applies an active sort and filter once, on the new data, and the summaries recalculate. `discard()` needs nothing, because the committed data never changed.

**Architecture:** One private, purpose-tagged seam in core: `Core#_runOnCommittedValues(purpose, fn)` with `purpose` one of `'sort' | 'filter' | 'summary'`. It asks the registered `CellValueOverlay` `readsCommitted(purpose)`. With no overlay, or when the overlay says `false`, it just runs `fn`. Otherwise it runs `fn` inside the existing `_runWithoutValueOverlay()`. The sort gather, the filter column reads and the ColumnSummary calculation and result writes call it unconditionally. None of them knows PendingChanges exists. The policy (which purposes read committed values) lives in the overlay, so in PendingChanges. After the flush, `commit()` re-applies the active sort and filter through those plugins' public API (`hot.getPlugin()`, one direction only: PendingChanges → views). ColumnSummary recalculates by itself on the commit's `afterChange`.

**Tech Stack:** TypeScript, Jest (jsdom) unit tests, Playwright E2E in `tests/e2e/`, a Playwright + CDP scenario in `performance-tests/`.

**Spec:** `.ai/specs/2026-12-08-pending-changes-design.md` ("Who reads which layer", "Core change 1: value overlay in the data layer", "Commit", "Implementation stages" item 3). Earlier plans: `.ai/plans/2026-12-08-pending-changes-stage-1.md`, `.ai/plans/2026-12-08-pending-changes-stage-2.md`.

**Branch and ticket:** `feature/DEV-4370_Pending-Changes`, ClickUp DEV-4370. Every commit subject starts with `DEV-4370: `.

**Prerequisite:** stage 2 is committed. Another agent is working on the visual test (`examples/next/visual-tests/`, `visual-tests/`) and on the plugin `AGENTS.md`. Do not touch the visual test files. Task 11 edits `handsontable/src/plugins/pendingChanges/AGENTS.md`, so start it only after that agent's commit is in (`git log -3 -- handsontable/src/plugins/pendingChanges/AGENTS.md`).

---

## Decisions by Marek (2026-12-08) – these override anything below

1. **Mechanism:** (b), `Core#_runOnCommittedValues(purpose, fn)` with `CellValueOverlay#readsCommitted(purpose)`. The PendingChanges plugin triggers the re-apply through `getPlugin()`. `getDataMapAtColumn()` returning committed values during a session is accepted and documented. The `afterChange` summary-write limit (open question 6) is accepted as a known limit. Formulas: decide in stage 7.
2. **Re-apply on commit is an option, on by default.** Add `pendingChanges.reapplyViewOnCommit: boolean` (default `true`): `DEFAULT_SETTINGS`, the `SETTINGS_VALIDATORS` entry (accept `undefined` like the other keys), `types.ts`, the `metaSchema.ts` JSDoc, the type test. With `false`, `commit()` re-applies nothing and rows stay where they are, like a plain edit.
3. **Re-apply only when relevant.** `commit()` re-sorts only when a committed cell is in a sorted column (any column of a multi-column sort), and re-filters only when a committed cell is in a column that has an APPLIED filter condition. Edits in other columns move no rows. Task 7 compares the change set's physical columns with the sort config's columns and the applied conditions' columns (both translated to physical indexes).
4. **A filter applied during a session uses committed values.** AG Grid parity. Document it in the plugin `AGENTS.md`, the spec, and the `pendingChanges` option JSDoc.
5. **Re-filter applies only the conditions that were already applied.** `filter()` would also apply conditions added with `addCondition()` and never applied. Add a small `@private` Filters method (e.g. `_reapplyAppliedConditions()`) that re-runs the last applied set, and have `commit()` call it through `getPlugin('filters')`. Put the method in Task 5 or Task 7, whichever the code makes natural, with its own unit test, and record it in `filters/AGENTS.md`.

## Decisions (settled here, each with its reasoning)

### 1. Mechanism: (b), a purpose-tagged core seam

Every committed read path, traced in the code:

| Consumer | Read | Where | Inside which hook window? |
|---|---|---|---|
| ColumnSorting, MultiColumnSorting | the gather, `hot._getDataAtColumnForRows(column, physicalRows)` per sort config | `columnSorting.ts:1184-1187` (`#gatherBand()`), reached from `sortByPresetSortStates()` (`:1074`), called only from `#sort()` (`:626`) | between `beforeColumnSort` (`:614`) and `afterColumnSort` (`:630`), but `beforeColumnSort` returning `false` returns at `:616-618` **without** `afterColumnSort` |
| Filters, conditions | `_readColumn()` → `hot.getSourceDataAtCell(physicalRow, visualColumn)` per row | `filters.ts:2332`, read at `:2362`; reached from `_createDataFilter()` (`:3191-3197`) in `#writeTrimmedRows()` (`:764-765`) and from the blank-row check (`:820`) | `filter()` → `#filterPass()` (`:2176`) → `beforeFilter` (`:2207`) … `afterFilter` (`:2267`), but `afterFilter` runs only `if (allowFiltering !== false)` (`:2266`) |
| Filters, `ConditionUpdateObserver` | the same `_readColumn()` through its `columnDataFactory` | `filters.ts:1116-1122`, `conditionUpdateObserver.ts:171,180`; runs on the collection's `afterAdd` / `afterRemove` (`conditionUpdateObserver.ts:106-107`), so on `addCondition()` and on a menu change | **no** filter hook |
| Filters, "filter by value" list, column with conditions | `getDataMapAtColumn()` → `_readColumn()` | `filters.ts:3058`, in `_getValueListDataAtColumn()` (`:3048`), called from `ValueComponent#_getColumnVisibleValues()` (`component/value.ts:509`) when the dropdown menu builds the component | **no** filter hook |
| Filters, "filter by value" list, column without conditions | `hot.getDataAtCol(column)` | `filters.ts:3102` in `#getUnconditionedValueList()` | **no** filter hook |
| Filters, list refresh on data change | `#onAfterChange` → `updateValueComponentCondition()` → `updateStatesAtColumn()` | `filters.ts:2488-2513`, `:2531` | `afterChange`, held during a session |
| ColumnSummary, calculation | `getCellValue()` → `hot.getDataAtCell()` / `hot.getSourceDataAtCell()` | `columnSummary.ts:621-641`, reached from `calculate()` (`:392`), and a `custom` endpoint's own function reads the grid itself | refreshes run on `afterChange` (`:829-833`, held during a session), on the ready step (`:333-338`), `afterRowMove`, `afterFormulasValuesUpdate`, structure changes, `afterLoadData` / `afterUpdateData`: none is a PendingChanges window |
| ColumnSummary, **result write** | `hot.setDataAtCell(…, 'ColumnSummary.reset')` and `'ColumnSummary.set'` | `endpoints.ts:718, 743, 794, 828` and `:936` | the same refreshes |

The options:

- **(a) Each plugin checks `getPlugin('pendingChanges')?.enabled && hasChanges()` and wraps its read in `_runWithoutValueOverlay()`.** Correct for every row above, but three plugins learn PendingChanges' name and its API. A second overlay owner, or a per-feature policy (the spec's "per-feature choice of committed vs pending reads", out of scope for PR 1), would need all three to change again. Rejected for coupling.
- **(c) PendingChanges suspends the overlay in `beforeColumnSort` / `beforeFilter` and restores it in `afterColumnSort` / `afterFilter`.** Wrong in three ways. (1) A vetoed sort or filter never fires its `after` hook (`columnSorting.ts:616-618`, `filters.ts:2266`), so the overlay stays suspended and every edit after that goes straight to the data source. (2) Four of the reads above run outside any filter or sort hook window: the value list, the condition observer, the list refresh, and every ColumnSummary refresh. (3) The window also holds application code, the other listeners of those hooks, whose own writes would bypass the pending layer. Rejected.
- **(b) A core seam that the read paths call unconditionally.** Correct for every row above, because the wrap sits at each read and is not tied to a hook. Least coupled: core knows a purpose name, each consumer knows a core method, and only the overlay knows the policy. **Recommended.**

Why a purpose, and not a bare `_runWithoutValueOverlay()` call at each site (which would also be (b)): the decision "sorting reads committed values" is PendingChanges policy, not core's and not ColumnSorting's. The purpose lets the overlay answer per feature, which is also the hook for the spec's deferred per-feature choice and for stage 7, where Formulas may want to answer differently. The cost is one extra method call and one `null` check per read pass, not per cell.

Shape (core, private, beside `_runWithoutValueOverlay`):

```ts
// dataMap/valueOverlay.ts
export type CommittedReadPurpose = 'sort' | 'filter' | 'summary';

interface CellValueOverlay {
  // … existing members …
  readsCommitted(purpose: CommittedReadPurpose): boolean;
}

// core.ts
this._runOnCommittedValues = function<T>(purpose: CommittedReadPurpose, fn: () => T): T {
  const overlay = instance._getValueOverlay();

  if (overlay === null || !overlay.readsCommitted(purpose)) {
    return fn();
  }

  return instance._runWithoutValueOverlay(fn);
};
```

`_getValueOverlay()` already answers `null` while suspended (`core.ts:9317-9319`), so a nested call is a plain `fn()`.

**Scope of each wrap.** Narrow: the read, not the operation. The sort wraps the gather only (`#gatherBand()`). The comparators get values, never the grid, and the sort's hooks and render stay outside. Filters wrap `_readColumn()` and the `getDataAtCol()` of `#getUnconditionedValueList()`. Those are the two funnels; every row of the table goes through one of them. ColumnSummary wraps `calculate()` (built-in types and the `custom` function) and its result writes (see Decision 4).

### 2. Re-sort and re-filter after commit

Today neither plugin reacts to an edit with a re-sort or a re-filter. ColumnSorting has no `afterChange` listener at all (its hooks: `columnSorting.ts:435-454`). Filters' `afterChange` (`filters.ts:2488`) refreshes the value-list component state only and never calls `filter()`. So editing a sorted or filtered column without PendingChanges leaves the row where it is, too.

Expected behaviour, per the spec ("Commit" step 5) and AG Grid:

- `commit()`: an active sort is applied again once, with its current config, and active filter conditions are applied again once, both on the committed data. It runs inside the commit operation, after the flush, so with UndoRedo it joins the `commitChanges` step (`runOperation()` nests, `core.ts:6247-6251`). Filter first, then sort: they are independent (a trim vs a permutation), and this is the order a user would apply them in.
- `discard()`: nothing. The order and the visibility were computed from the committed values, which did not change.
- No active sort and no conditions: no hook fires, and the commit costs nothing extra.

Who triggers it: PendingChanges, through `hot.getPlugin('multiColumnSorting' | 'columnSorting')` (`isSorted()`, `getSortConfig()`, `sort()`) and `hot.getPlugin('filters')` (`exportConditions()`, `filter()`). PendingChanges' commit owns this consequence. The views stay unaware, and the coupling goes one way through public API, which `handsontable/AGENTS.md` allows ("`hot.getPlugin('Name')` if API access is required"). The alternative, where the sorting and filter plugins listen to `afterCommitChanges`, puts PendingChanges' hook name into two plugins. It is listed under open questions.

`sort(getSortConfig())` re-sorts from the stored pre-sort order: `#sort()` captures a new pre-sort order only when the cache is missing or the states are empty (`columnSorting.ts:620-622`). `sortByPresetSortStates()` resets the sequence to that order before the gather. So the re-sort equals a fresh sort by the same config.

### 3. Pending rows that fail the filter or would move under the sort

- **They stay where they are, visible, until commit.** No sort or filter runs on an edit (Decision 2). With this stage, a sort or filter the user applies during a session also uses the committed value, so an edited row keeps its committed place. This matches AG Grid.
- **A filter applied during a session uses committed values.** A row whose pending value would pass and whose committed value fails is **hidden**. A row whose pending value fails and whose committed value passes stays **visible**, showing a value that does not match the condition. AG Grid does the same: its filters evaluate committed data until the batch is committed. It can surprise a user, but any other rule makes the result depend on which rows were edited, and a commit then moves rows a second time. Accepted, and written into the plugin `AGENTS.md` and the spec (Task 11).
- **The "filter by value" list shows committed values.** A value typed during a session is not listed until commit. Same reasoning; documented.
- **A sort applied during a session** puts an edited row where its committed value sorts it. On commit the row moves to where its pending value sorts it.

### 4. ColumnSummary: committed totals

The summary row shows **committed** totals until commit, as AG Grid aggregation does. A second reason specific to Handsontable: the summary result is written into the grid's own data (`ColumnSummary/AGENTS.md`, "It writes into the grid's own data"). A pending total would itself become a pending change, highlighted, listed in `getChanges()`, and written by `commit()` as if the user typed it.

That last part is a **live defect today**, found while planning: the result write goes through `setDataAtCell()`, which offers it to the overlay. With `autoStart: true` the session is open from `enablePlugin()` (`pendingChanges.ts:155`), before ColumnSummary's ready step writes the first results. So a grid starts with its summary cells pending. Then `commit()` closes and reopens the session (`#closeSession()`, before `afterChange` at `pendingChanges.ts:276-284`), ColumnSummary's `afterChange` listener writes the new total, and that write lands in the new session. A commit is never "clean" (Assumption 1).

So the summary's **writes** run on committed values too: the summary is data derived from committed values, so it is committed data. Inside `_runOnCommittedValues('summary', …)` the write reaches the source, and `afterChange` fires as usual (`runAfterChangeUnlessHeld()`, `core.ts:4393-4398`, sees no overlay). PendingChanges answers `readsCommitted()` with `true` even with an empty store, so the write never becomes pending.

The stage 9 "impact" feature may later show the difference between the committed and the pending total. That is out of scope here.

### 5. Formulas (stage 7): what this stage must not preclude

- With Formulas on, a formula cell's value comes from `modifyData` / `modifySourceData` (HyperFormula), not from the overlay. In stage 7 the overlay's writes also go to HyperFormula, so a formula **dependent** of a pending cell returns its pending-derived value even inside `_runOnCommittedValues()`. Sorting by a formula column would then use pending-derived values. Stage 7 decides between keeping a committed copy of the dependents and documenting it as a limit. The purpose seam leaves both open. Formulas can add a query such as `Core#_getCommittedReadPurpose()` (purpose in force, or `null`) without changing any consumer.
- `readsCommitted(purpose)` stays a per-purpose answer, never a global flag, so stage 7 can answer differently per feature.
- With Formulas on, the bulk fast path is off anyway (a `modifyData` listener, `dataMap.ts:1515-1516`).

### 6. Performance

- **No overlay:** `_runOnCommittedValues()` is one `_getValueOverlay()` call, a `null` check and `fn()`, once per read pass: once per sorted column, once per filtered column read, once per summary calculation. No per-cell cost.
- **Suspended overlay restores the fast paths.** `DataMap#getAtColumnForRows` reads `this.hot._getValueOverlay() === null` (`dataMap.ts:1511`), and `DataSource#getData` reads the same (`dataSource.ts:153`). `_getValueOverlay()` answers `null` while suspended (`core.ts:9317-9319`), so inside `_runOnCommittedValues('sort', …)` the gather takes the fast loop again. Today, with PendingChanges enabled, **every** sort takes the per-cell path, pending changes or not. After this stage it takes the fast path. The sort gets faster than on the base branch, not slower. Task 1 pins it (`_getValueOverlay()` reads `null` inside the work), and Task 10 measures it.
- Filters' `_readColumn()` reads per cell through `getSourceDataAtCell()` either way. The suspension makes each read skip the overlay's `has()` lookup.

### Accessibility

No surface. No DOM, no ARIA, no keys, no focus change. A header-press sort keeps its own announcement (ColumnSorting `sortByUser()`). The re-sort and re-filter after `commit()` are API calls, so they announce nothing (ColumnSorting `AGENTS.md`: "A sort the user makes is announced, and one the API makes is not"). `commit()` already announces "N changes saved".

---

## Assumptions to verify (guessed while planning; check before relying on them)

1. **ColumnSummary's results become pending today** with `pendingChanges: true` (Decision 4). The failing test in Task 6, Step 1 proves or disproves it. If the init write is not pending (for example, if the ready step ran before `enablePlugin()` registered the overlay), the "after commit" case of the same test still shows the problem: the commit's `afterChange` write lands in the reopened session.
2. **Sorting reads only through `#gatherBand()`.** Verified by `grep -rn "_getDataAtColumnForRows\|sortByPresetSortStates" handsontable/src --include=*.ts | grep -v __tests__`: the only sorting call site is `columnSorting.ts:1186`. A custom root comparator or `compareFunctionFactory` gets the gathered values and never reads the grid. MultiColumnSorting overrides neither `sortByPresetSortStates()` nor `#gatherBand()` (`multiColumnSorting/AGENTS.md`: "overrides neither").
3. **Filters read through `_readColumn()` and the one `getDataAtCol()`** at `filters.ts:3102`. `ui/multipleSelect.ts:391` (`getDataAtRowProp`) reads the value list's own inner grid, not the data. Re-check with `grep -n "getDataAt\|getSourceDataAt\|_readColumn\|getDataMapAtColumn" handsontable/src/plugins/filters/*.ts handsontable/src/plugins/filters/**/*.ts` before Task 5.
4. **`getPlugin()` of a plugin that is not registered answers `undefined`** (`core.ts:12157-12159`: `pluginsRegistry.getItem()`), so `#reapplyCommittedViews()` needs only optional chaining.
5. **`filters.exportConditions()` answers `[]` with no conditions** (`filters.ts:2050-2052`).
6. **`filters.filter()` applies the live condition collection**, not the last applied one (`captureState()` doc, `filters.ts:2104-2108`). After a UI change the two are the same. They differ only when an app called `addCondition()` without `filter()`, and then the commit applies that condition (open question 7).
7. **The `afterChange` of a commit runs outside the commit operation** (`pendingChanges.ts:263-284`), so ColumnSummary's refresh write is its own undo step after the commit step. Stage 6 owns the merge. This stage does not move `afterChange`.
8. **`'eq'` and `'gt'` are registered condition names**, and `_getValueListDataAtColumn()` returns `{ value, meta }` entries whose `value` went through `toEmptyString()`. Check `grep -n "CONDITION_NAME" handsontable/src/plugins/filters/condition/equal.ts handsontable/src/plugins/filters/condition/greaterThan.ts`.
9. **`_getValueListDataAtColumn()` works without the dropdown menu open**, as long as `dropdownMenu: true` is set (the condition collection exists after enable). If the collection is created lazily, call `filters.addCondition()` on another column first or build the menu with `hot.getPlugin('dropdownMenu').open()` in the test. Confirm by running Task 5, Step 2.
10. **The E2E header pattern** (`.ht_clone_top`, `data-testid="col-header-<col>"` stamped in `afterGetColHeader`, click `span.colHeader`) works as in `tests/fixtures/pages/CellsValueGetterUnrenderedRowsPage.ts:102-108`. The first click sorts ascending, the second descending.
11. **A `fixedRowsBottom` row is out of the sort by default** (ColumnSorting `AGENTS.md`, "Fixed rows are out of the sort by default"), and `filterFixedRows: false` keeps it out of the filter (`filters.ts:2296-2303`). The E2E fixture keeps the summary row there.
12. **`performance-tests/` has no golden for a new scenario** until develop runs it. The first PR run reports "no comparable baseline". The A/B number in Task 10 comes from a local run against the base branch.

---

## File map

| File | Status | Responsibility |
|---|---|---|
| `handsontable/src/dataMap/valueOverlay.ts` | modify | `CommittedReadPurpose`, `CellValueOverlay#readsCommitted()` |
| `handsontable/src/core.ts` | modify | `_runOnCommittedValues()` |
| `handsontable/src/core/types.ts` | modify | `_runOnCommittedValues` on `HotInstance` |
| `handsontable/test/helpers/valueOverlay.js` | create | `createMapOverlay()`, moved out of the core test so the plugin tests share it |
| `handsontable/src/__tests__/core/valueOverlay.unit.js` | modify | import the helper; seam tests |
| `handsontable/src/plugins/pendingChanges/pendingChanges.ts` | modify | `readsCommitted`, `#reapplyCommittedViews()` |
| `handsontable/src/plugins/pendingChanges/__tests__/committedReads.unit.js` | create | the overlay's answer |
| `handsontable/src/plugins/pendingChanges/__tests__/committedViews.unit.js` | create | behaviour: sort, filter, summary through a session, commit, discard |
| `handsontable/src/plugins/columnSorting/columnSorting.ts` | modify | the gather through the seam |
| `handsontable/src/plugins/columnSorting/__tests__/committedReads.unit.js` | create | gather with an overlay and with PendingChanges |
| `handsontable/src/plugins/multiColumnSorting/__tests__/committedReads.unit.js` | create | the same through the subclass |
| `handsontable/src/plugins/filters/filters.ts` | modify | `_readColumn()` and the unconditioned list through the seam |
| `handsontable/src/plugins/filters/__tests__/committedReads.unit.js` | create | conditions, both list branches |
| `handsontable/src/plugins/columnSummary/columnSummary.ts` | modify | `calculate()` through the seam |
| `handsontable/src/plugins/columnSummary/endpoints.ts` | modify | `#writeCachedResults()`, the `'ColumnSummary.set'` write through the seam |
| `handsontable/src/plugins/columnSummary/__tests__/committedReads.unit.js` | create | committed totals, no pending results |
| `tests/fixtures/demo/pending-changes-committed-views.html` | create | E2E fixture |
| `tests/fixtures/pages/PendingChangesCommittedViewsPage.ts` | create | page object, extends `PendingChangesPage` |
| `tests/e2e/pending-changes-committed-views.spec.ts` | create | Playwright E2E |
| `performance-tests/scenarios/sorting-pending-changes/{scenario.config.mjs,fixture.html,sorting-pending-changes.spec.ts}` | create | the sort with an overlay registered |
| `performance-tests/README.md` | modify | scenario table row, the 5-iteration list |
| `handsontable/src/plugins/pendingChanges/AGENTS.md` | modify | committed reads, re-apply on commit, traps |
| `handsontable/src/plugins/{columnSorting,filters,columnSummary}/AGENTS.md` | modify | one section each: the read goes through the seam |
| `.ai/specs/2026-12-08-pending-changes-design.md` | modify | "Who reads which layer", "Commit" step 5, the summary write |

No changelog entry (stage 8 writes one for the feature). No i18n, no CSS.

---

### Task 0: Environment and baseline

- [ ] **Step 1: Node 22 + pnpm** (same as stage 1 Task 0)

```bash
cd /Users/marekmartuszewski/Sites/handsontable2
nvm use 22 || nvm install 22
corepack enable && corepack prepare pnpm@10.30.2 --activate
pnpm install
```

- [ ] **Step 2: Stages 1 and 2 are green**

```bash
git log --oneline -10
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'
```
Expected: PASS. If it fails, stop and report. Stage 3 builds on both.

- [ ] **Step 3: Baselines of the suites this stage touches**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/columnSorting'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/multiColumnSorting'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/filters'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/columnSummary'
```
Expected: PASS. Write down any test already red, so it is not blamed on this stage.

---

### Task 1: The core seam

**Files:** `handsontable/src/dataMap/valueOverlay.ts`, `handsontable/src/core.ts`, `handsontable/src/core/types.ts`, `handsontable/test/helpers/valueOverlay.js` (create), `handsontable/src/__tests__/core/valueOverlay.unit.js`.

- [ ] **Step 1: Move the test overlay into a shared helper.** Cut `createMapOverlay()` (lines 7-59 of `src/__tests__/core/valueOverlay.unit.js`) into `handsontable/test/helpers/valueOverlay.js`, export it, and give it a `readsCommitted` option:

```js
/**
 * Creates a cell value overlay keyed the way the PendingChanges store keys it: by physical row, then by
 * the property itself (identity, so `1` and `'1'` are two cells). A write of the committed value drops
 * the cell, as the store does. Every offered write is recorded as `[physicalRow, prop, value, committed]`.
 *
 * @param {object} [options] The options.
 * @param {boolean} [options.holdChanges=false] Whether the overlay holds `afterChange` back.
 * @param {Function} [options.readsCommitted] Answers `readsCommitted(purpose)`. Defaults to `true` for every purpose.
 * @returns {object}
 */
export function createMapOverlay({ holdChanges = false, readsCommitted = () => true } = {}) {
  // … the body moved unchanged, plus:
  //   readsCommitted: jest.fn(readsCommitted),
}
```

In `valueOverlay.unit.js`, replace the function with:

```js
import { createMapOverlay } from '../../../test/helpers/valueOverlay';
```

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'`
Expected: PASS (a pure move).

- [ ] **Step 2: Write the failing tests.** Append to `valueOverlay.unit.js`:

```js
describe('Core#_runOnCommittedValues', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('runs the work and returns its result when no overlay is registered', () => {
    const hot = new Handsontable(container, { data: [['a']], licenseKey: TEST_LICENSE_KEY });

    expect(hot._runOnCommittedValues('sort', () => hot.getDataAtCell(0, 0))).toBe('a');

    hot.destroy();
  });

  it('reads the committed value for a purpose the overlay sends to the committed layer', () => {
    const hot = new Handsontable(container, { data: [['a']], licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    overlay.set(0, 0, 'pending');

    expect(hot._runOnCommittedValues('filter', () => hot.getDataAtCell(0, 0))).toBe('a');
    expect(hot.getDataAtCell(0, 0)).toBe('pending');
    expect(overlay.readsCommitted).toHaveBeenCalledWith('filter');

    hot.destroy();
  });

  it('reads the pending value for a purpose the overlay keeps on the pending layer', () => {
    const hot = new Handsontable(container, { data: [['a']], licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay({ readsCommitted: purpose => purpose !== 'sort' });

    hot._setValueOverlay(overlay);
    overlay.set(0, 0, 'pending');

    expect(hot._runOnCommittedValues('sort', () => hot.getDataAtCell(0, 0))).toBe('pending');
    expect(hot._runOnCommittedValues('summary', () => hot.getDataAtCell(0, 0))).toBe('a');

    hot.destroy();
  });

  it('writes to the source inside the work and fires afterChange', () => {
    const data = [['a']];
    const afterChange = jest.fn();
    const hot = new Handsontable(container, { data, afterChange, licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay({ holdChanges: true });

    hot._setValueOverlay(overlay);
    afterChange.mockClear();
    hot._runOnCommittedValues('summary', () => hot.setDataAtCell(0, 0, 'total'));

    expect(data[0][0]).toBe('total');
    expect(overlay.writes).toEqual([]);
    expect(afterChange).toHaveBeenCalledTimes(1);

    hot.destroy();
  });

  it('turns the column fast path back on inside the work', () => {
    const hot = new Handsontable(container, { data: [['a'], ['b']], licenseKey: TEST_LICENSE_KEY });

    hot._setValueOverlay(createMapOverlay());

    // The fast loops of `DataMap#getAtColumnForRows` and `DataSource#getData` run only while this is `null`.
    expect(hot._runOnCommittedValues('sort', () => hot._getValueOverlay())).toBeNull();
    expect(hot._getValueOverlay()).not.toBeNull();

    hot.destroy();
  });

  it('puts the overlay back when the work throws', () => {
    const hot = new Handsontable(container, { data: [['a']], licenseKey: TEST_LICENSE_KEY });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);

    expect(() => hot._runOnCommittedValues('sort', () => {
      throw new Error('boom');
    })).toThrow('boom');
    expect(hot._getValueOverlay()).toBe(overlay);

    hot.destroy();
  });
});
```

- [ ] **Step 3: Run to see them fail**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'`
Expected: FAIL, `hot._runOnCommittedValues is not a function`.

- [ ] **Step 4: Implement.**

`valueOverlay.ts`, after `CellProp`:

```ts
/**
 * A feature that can read the committed values while a value overlay holds pending ones. The overlay
 * decides per purpose (`CellValueOverlay#readsCommitted()`); the feature asks through
 * `Core#_runOnCommittedValues()` and never learns who registered the overlay.
 */
export type CommittedReadPurpose = 'sort' | 'filter' | 'summary';
```

and in `CellValueOverlay`, after `holdChanges`:

```ts
  /**
   * Tells whether a feature reads, and writes its own results, past the overlay. Asked once per read
   * pass (`Core#_runOnCommittedValues()`), not per cell.
   *
   * @param {string} purpose The feature: `'sort'`, `'filter'` or `'summary'`.
   * @returns {boolean} `true` when the feature reads the data source, ignoring the overlay.
   */
  readsCommitted(purpose: CommittedReadPurpose): boolean;
```

`core.ts`, right after `_runWithoutValueOverlay` (`:9328-9336`), and add `CommittedReadPurpose` to the `import type` at `:118`:

```ts
  /**
   * Runs `fn` on the committed values when the registered cell value layer says the feature reads them
   * (`readsCommitted(purpose)`): reads and writes inside reach the data source, as in
   * `_runWithoutValueOverlay()`. With no layer, or a layer that keeps the feature on its values, `fn` just
   * runs. The sort gather, the filter column reads and ColumnSummary call it unconditionally.
   *
   * @private
   * @param {string} purpose The feature: `'sort'`, `'filter'` or `'summary'`.
   * @param {Function} fn The work.
   * @returns {*} What `fn` returns.
   */
  this._runOnCommittedValues = function<T>(purpose: CommittedReadPurpose, fn: () => T): T {
    const overlay = instance._getValueOverlay();

    if (overlay === null || !overlay.readsCommitted(purpose)) {
      return fn();
    }

    return instance._runWithoutValueOverlay(fn);
  };
```

`core/types.ts`, after `_runWithoutValueOverlay<T>(fn: () => T): T;` (`:351`), and add `CommittedReadPurpose` to the import at `:26`:

```ts
  _runOnCommittedValues<T>(purpose: CommittedReadPurpose, fn: () => T): T;
```

`pendingChanges.ts` registers an object literal typed `CellValueOverlay`, so TypeScript now asks for the member. Add it as Task 2 does, `readsCommitted: () => true,`, in this commit too, so the build stays green. Task 2 adds its tests.

- [ ] **Step 5: Run**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
npx tsc --noEmit -p handsontable/tsconfig.json
```
Expected: PASS, and no type errors. If `tsc` needs another project file, use the one `npm run lint --prefix handsontable` uses for types (check `handsontable/package.json` scripts).

- [ ] **Step 6: Scoped mutation**

```bash
cd handsontable && node ../evals/score.mjs src/__tests__/core/valueOverlay.unit.js --mutate src/core.ts
```
Read only the mutants inside `_runOnCommittedValues`. Each must be killed (the `||` → `&&`, a dropped `!`, a returned `fn()` in place of the suspended run). A survivor means a missing assertion: add it.

- [ ] **Step 7: Commit**

```bash
git add handsontable/src/dataMap/valueOverlay.ts handsontable/src/core.ts handsontable/src/core/types.ts \
  handsontable/test/helpers/valueOverlay.js handsontable/src/__tests__/core/valueOverlay.unit.js \
  handsontable/src/plugins/pendingChanges/pendingChanges.ts
git commit -m "DEV-4370: Add a core seam for reading committed values by purpose"
```

---

### Task 2: PendingChanges sends sorting, filters and summaries to the committed values

**Files:** `handsontable/src/plugins/pendingChanges/pendingChanges.ts`, `__tests__/committedReads.unit.js` (create).

- [ ] **Step 1: Write the test** (`committedReads.unit.js`):

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

describe('PendingChanges committed reads', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  it.each(['sort', 'filter', 'summary'])('reads the committed value for %s', (purpose) => {
    hot = new Handsontable(container, { data: [['a']], pendingChanges: true, licenseKey: TEST_LICENSE_KEY });
    hot.setDataAtCell(0, 0, 'pending');

    expect(hot._runOnCommittedValues(purpose, () => hot.getDataAtCell(0, 0))).toBe('a');
    expect(hot.getDataAtCell(0, 0)).toBe('pending');
  });

  it('writes past the store for a summary even with nothing pending', () => {
    const data = [['a']];

    hot = new Handsontable(container, { data, pendingChanges: true, licenseKey: TEST_LICENSE_KEY });
    hot._runOnCommittedValues('summary', () => hot.setDataAtCell(0, 0, 'total'));

    expect(data[0][0]).toBe('total');
    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
  });

  it('reads the pending value again once the plugin is disabled', () => {
    hot = new Handsontable(container, { data: [['a']], pendingChanges: true, licenseKey: TEST_LICENSE_KEY });
    hot.setDataAtCell(0, 0, 'pending');
    hot.updateSettings({ pendingChanges: false });
    hot.setDataAtCell(0, 0, 'direct');

    expect(hot._runOnCommittedValues('sort', () => hot.getDataAtCell(0, 0))).toBe('direct');
  });
});
```

- [ ] **Step 2: Run**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/committedReads'`
Expected: PASS already, since Task 1 added `readsCommitted: () => true`. Prove the test bites: change it to `() => false`, run, and expect the three `it.each` cases and the summary case to FAIL. Then put `true` back.

- [ ] **Step 3: Document the member** in `#overlay` (`pendingChanges.ts:129-134`):

```ts
    // Sorting, filters and ColumnSummary use the committed values until commit (AG Grid parity), and
    // a summary result is written past the store, so it never becomes a pending change. `true` with an
    // empty store too: the reads are the same then, and the sort gather keeps its fast path.
    readsCommitted: () => true,
```

- [ ] **Step 4: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/plugins/pendingChanges/__tests__/committedReads.unit.js
git commit -m "DEV-4370: Send sorting, filters and summaries to the committed PendingChanges values"
```

---

### Task 3: ColumnSorting gathers committed values

**Files:** `handsontable/src/plugins/columnSorting/columnSorting.ts`, `__tests__/committedReads.unit.js` (create).

- [ ] **Step 1: Write the failing test:**

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, ColumnSorting, PendingChanges } from 'handsontable/plugins';
import { createMapOverlay } from '../../../../test/helpers/valueOverlay';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(ColumnSorting);
registerPlugin(PendingChanges);

describe('ColumnSorting reads the committed values', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  describe('with a value overlay', () => {
    beforeEach(() => {
      hot = new Handsontable(container, {
        data: [['b'], ['a'], ['c']],
        columnSorting: true,
        licenseKey: TEST_LICENSE_KEY,
      });
    });

    it('sorts by the committed value of a cell the overlay holds', () => {
      const overlay = createMapOverlay();

      hot._setValueOverlay(overlay);
      overlay.set(0, 0, 'z');
      hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

      // Committed: a (1), b (0), c (2). The record that holds 'b' shows its pending 'z' in place.
      expect(hot.getDataAtCol(0)).toEqual(['a', 'z', 'c']);
      expect(overlay.readsCommitted).toHaveBeenCalledWith('sort');
    });

    it('sorts by the pending value when the overlay keeps sorting on it', () => {
      const overlay = createMapOverlay({ readsCommitted: () => false });

      hot._setValueOverlay(overlay);
      overlay.set(0, 0, 'z');
      hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

      expect(hot.getDataAtCol(0)).toEqual(['a', 'c', 'z']);
    });
  });

  describe('with PendingChanges', () => {
    it('keeps an edited row at its committed place when the column is sorted again', () => {
      hot = new Handsontable(container, {
        data: [['b'], ['a'], ['c']],
        columnSorting: { initialConfig: { column: 0, sortOrder: 'asc' } },
        pendingChanges: true,
        licenseKey: TEST_LICENSE_KEY,
      });

      hot.setDataAtCell(1, 0, 'z'); // visual 1 is 'b'
      hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'asc' });

      expect(hot.getDataAtCol(0)).toEqual(['a', 'z', 'c']);
      expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(true);
    });

    it('sorts descending by the committed values', () => {
      hot = new Handsontable(container, {
        data: [['b'], ['a'], ['c']],
        columnSorting: true,
        pendingChanges: true,
        licenseKey: TEST_LICENSE_KEY,
      });

      hot.setDataAtCell(1, 0, '0'); // 'a' → '0', would sort last descending
      hot.getPlugin('columnSorting').sort({ column: 0, sortOrder: 'desc' });

      expect(hot.getDataAtCol(0)).toEqual(['c', 'b', '0']);
    });
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='columnSorting/__tests__/committedReads'`
Expected: FAIL in the first case and both PendingChanges cases (pending values sort: `['a', 'c', 'z']`). The `readsCommitted: () => false` case passes already.

- [ ] **Step 3: Implement.** In `#gatherBand()` (`columnSorting.ts:1179-1187`), widen the local `HotInstanceInternal` type (`:76-78`) with nothing: `_runOnCommittedValues` is on `HotInstance` (Task 1). Replace the `columnValues` block:

```ts
    // One resolved read per sorted column instead of a full `getDataAtCell()` round trip per cell.
    // … (keep the existing comment) …
    // The read runs on the committed values when a value overlay says sorting reads them (PendingChanges:
    // an edited row keeps its place until commit). Without an overlay it is a plain call, and with one it
    // turns the accessor's fast loop back on.
    const columnValues: unknown[][] = this.hot._runOnCommittedValues('sort', () => arrayMap(
      sortConfigs,
      (sortConfig: SortConfig) =>
        (this.hot as HotInstanceInternal)._getDataAtColumnForRows(sortConfig.column, physicalRows)
    ));
```

- [ ] **Step 4: Run**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='columnSorting/__tests__/committedReads'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/columnSorting'
```
Expected: PASS, and the whole ColumnSorting unit suite as in Task 0.

- [ ] **Step 5: Scoped mutation**

```bash
cd handsontable && node ../evals/score.mjs src/plugins/columnSorting/__tests__/committedReads.unit.js --mutate src/plugins/columnSorting/columnSorting.ts
```
The mutant that drops the `'sort'` wrap (or replaces the purpose string) must be killed. Ignore the mutants in code this file never reaches.

- [ ] **Step 6: Commit**

```bash
git add handsontable/src/plugins/columnSorting/columnSorting.ts handsontable/src/plugins/columnSorting/__tests__/committedReads.unit.js
git commit -m "DEV-4370: Sort by committed values while a value overlay holds pending ones"
```

---

### Task 4: MultiColumnSorting, pinned

**Files:** `handsontable/src/plugins/multiColumnSorting/__tests__/committedReads.unit.js` (create). No source change: the subclass uses the inherited gather (Assumption 2). The test keeps a future override honest.

- [ ] **Step 1: Write the test:**

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, MultiColumnSorting, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(MultiColumnSorting);
registerPlugin(PendingChanges);

describe('MultiColumnSorting reads the committed values', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  it('breaks a tie by the committed value of the second column', () => {
    hot = new Handsontable(container, {
      data: [['b', 1], ['a', 2], ['a', 1]],
      multiColumnSorting: true,
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.setDataAtCell(2, 1, 9); // physical 2: ['a', 1] → ['a', 9]
    hot.getPlugin('multiColumnSorting').sort([
      { column: 0, sortOrder: 'asc' },
      { column: 1, sortOrder: 'asc' },
    ]);

    // Committed: a1 (2), a2 (1), b1 (0). Pending values would give a2, a9, b1.
    expect(hot.getDataAtCol(1)).toEqual([9, 2, 1]);
  });
});
```

- [ ] **Step 2: Run, then prove it bites**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='multiColumnSorting/__tests__/committedReads'`
Expected: PASS. Temporarily remove the `_runOnCommittedValues` wrap from Task 3 and run again. Expected: FAIL (`[2, 9, 1]`). Restore it.

- [ ] **Step 3: Commit**

```bash
git add handsontable/src/plugins/multiColumnSorting/__tests__/committedReads.unit.js
git commit -m "DEV-4370: Pin committed reads in MultiColumnSorting"
```

---

### Task 5: Filters read committed values

**Files:** `handsontable/src/plugins/filters/filters.ts`, `__tests__/committedReads.unit.js` (create).

- [ ] **Step 1: Write the failing test:**

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, Filters, DropdownMenu, PendingChanges } from 'handsontable/plugins';
import { createMapOverlay } from '../../../../test/helpers/valueOverlay';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(Filters);
registerPlugin(DropdownMenu);
registerPlugin(PendingChanges);

describe('Filters read the committed values', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * @param {object} [settings] Extra grid settings.
   * @returns {Handsontable}
   */
  function createGrid(settings = {}) {
    return new Handsontable(container, {
      data: [['a'], ['b'], ['c']],
      filters: true,
      dropdownMenu: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });
  }

  /**
   * @param {number} column Visual column index.
   * @returns {Array} The values the "filter by value" list is built from.
   */
  function valueList(column) {
    return hot.getPlugin('filters')._getValueListDataAtColumn(column).map(({ value }) => value);
  }

  describe('with a value overlay', () => {
    it('keeps a row whose committed value passes the condition', () => {
      const overlay = createMapOverlay();

      hot = createGrid();
      hot._setValueOverlay(overlay);
      overlay.set(0, 0, 'zzz');

      const filters = hot.getPlugin('filters');

      filters.addCondition(0, 'eq', ['a']);
      filters.filter();

      expect(hot.getDataAtCol(0)).toEqual(['zzz']);
      expect(overlay.readsCommitted).toHaveBeenCalledWith('filter');
    });

    it('evaluates pending values when the overlay keeps filters on them', () => {
      const overlay = createMapOverlay({ readsCommitted: () => false });

      hot = createGrid();
      hot._setValueOverlay(overlay);
      overlay.set(0, 0, 'zzz');

      const filters = hot.getPlugin('filters');

      filters.addCondition(0, 'eq', ['a']);
      filters.filter();

      expect(hot.countRows()).toBe(0);
    });

    it('lists the committed values for a column without conditions', () => {
      const overlay = createMapOverlay();

      hot = createGrid();
      hot._setValueOverlay(overlay);
      overlay.set(1, 0, 'zzz');

      expect(valueList(0)).toEqual(['a', 'b', 'c']);
    });

    it('lists the committed values for a column with conditions', () => {
      const overlay = createMapOverlay();

      hot = createGrid({ data: [['a', 1], ['b', 2], ['c', 3]] });
      hot._setValueOverlay(overlay);
      overlay.set(1, 0, 'zzz');
      hot.getPlugin('filters').addCondition(0, 'neq', ['c']);

      expect(valueList(0)).toEqual(['a', 'b', 'c']);
    });
  });

  describe('with PendingChanges', () => {
    it('hides a row whose pending value passes and whose committed value fails', () => {
      hot = createGrid({ pendingChanges: true });
      hot.setDataAtCell(1, 0, 'a'); // committed 'b'

      const filters = hot.getPlugin('filters');

      filters.addCondition(0, 'eq', ['a']);
      filters.filter();

      expect(hot.getDataAtCol(0)).toEqual(['a']);
      expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(true);
    });

    it('keeps a row visible whose pending value fails and whose committed value passes', () => {
      hot = createGrid({ pendingChanges: true });
      hot.setDataAtCell(0, 0, 'x'); // committed 'a'

      const filters = hot.getPlugin('filters');

      filters.addCondition(0, 'eq', ['a']);
      filters.filter();

      expect(hot.getDataAtCol(0)).toEqual(['x']);
    });
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='filters/__tests__/committedReads'`
Expected: FAIL in every case except "evaluates pending values…". If `_getValueListDataAtColumn` throws for lack of a condition collection, see Assumption 9.

- [ ] **Step 3: Implement.** Two wraps.

`_readColumn()` (`filters.ts:2332`). Rename the current body to a private `#readColumnValues(physicalColumn, physicalRows)` and make `_readColumn()` the wrapper. This keeps the long body free of one more indentation level (cognitive complexity):

```ts
  _readColumn(physicalColumn: number, physicalRows?: number[]): ColumnDataMap {
    // The conditions, the condition observer and the "filter by value" list all read through here, so
    // they see the committed values while a value overlay holds pending ones (PendingChanges: a filter
    // applied during a session hides and shows rows by their committed values).
    return this.hot._runOnCommittedValues('filter', () => this.#readColumnValues(physicalColumn, physicalRows));
  }
```

Keep the JSDoc on `_readColumn()` and add one sentence: "Reads the committed values while a value overlay says filters read them (`Core#_runOnCommittedValues()`)." Move the implementation JSDoc to `#readColumnValues()` with `@param`/`@returns`.

`#getUnconditionedValueList()` (`filters.ts:3102`):

```ts
    // `getDataAtCol()` reads one `null` from a grid with no rows, which is not a value to list. The list
    // shows the committed values while a value overlay holds pending ones, as the conditions do.
    const visibleValues = this.hot.countRows() === 0
      ? []
      : this.hot._runOnCommittedValues('filter', () => this.hot.getDataAtCol(column));
```

`getCellMetaTransient()` in `#getVisibleValueList()` reads meta, not values. It stays outside.

- [ ] **Step 4: Run**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='filters/__tests__/committedReads'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/filters'
```
Expected: PASS, and the whole Filters unit suite as in Task 0.

- [ ] **Step 5: Scoped mutation**

```bash
cd handsontable && node ../evals/score.mjs src/plugins/filters/__tests__/committedReads.unit.js --mutate src/plugins/filters/filters.ts
```
Both wraps must be killed separately: dropping the `_readColumn` wrap fails the condition and "with conditions" list cases, and dropping the `getDataAtCol` wrap fails the "without conditions" case.

- [ ] **Step 6: Commit**

```bash
git add handsontable/src/plugins/filters/filters.ts handsontable/src/plugins/filters/__tests__/committedReads.unit.js
git commit -m "DEV-4370: Filter and list values by committed values while a value overlay holds pending ones"
```

---

### Task 6: ColumnSummary calculates and writes on committed values

**Files:** `handsontable/src/plugins/columnSummary/columnSummary.ts`, `endpoints.ts`, `__tests__/committedReads.unit.js` (create).

- [ ] **Step 1: Write the failing test:**

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, ColumnSummary, PendingChanges } from 'handsontable/plugins';
import { registerAllCellTypes } from 'handsontable/registry';
import { createMapOverlay } from '../../../../test/helpers/valueOverlay';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerAllCellTypes();
registerPlugin(ColumnSummary);
registerPlugin(PendingChanges);

describe('ColumnSummary on committed values', () => {
  let container;
  let hot;
  let data;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    data = [[1], [2], [3], [null]];
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * @param {object} [settings] Extra grid settings.
   * @returns {Handsontable}
   */
  function createGrid(settings = {}) {
    return new Handsontable(container, {
      data,
      columnSummary: [{ sourceColumn: 0, destinationRow: 3, destinationColumn: 0, type: 'sum', ranges: [[0, 2]] }],
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });
  }

  /**
   * Recalculates every summary, as a row move, a settings update or a load does.
   */
  function refreshAll() {
    hot.getPlugin('columnSummary').endpoints.refreshAllEndpoints();
  }

  describe('with PendingChanges', () => {
    it('writes its results to the source, not as pending changes', () => {
      hot = createGrid({ pendingChanges: true });

      expect(hot.getDataAtCell(3, 0)).toBe(6);
      expect(data[3][0]).toBe(6);
      expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
    });

    it('keeps the committed total while a source cell is pending', () => {
      hot = createGrid({ pendingChanges: true });
      hot.setDataAtCell(0, 0, 10);
      refreshAll();

      expect(hot.getDataAtCell(3, 0)).toBe(6);
      expect(hot.getPlugin('pendingChanges').getChanges().cells).toEqual([
        expect.objectContaining({ physicalRow: 0, prop: 0, oldValue: 1, newValue: 10 }),
      ]);
    });

    it('shows the new total after commit and leaves nothing pending', () => {
      hot = createGrid({ pendingChanges: true });
      hot.setDataAtCell(0, 0, 10);

      expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
      expect(hot.getDataAtCell(3, 0)).toBe(15);
      expect(data[3][0]).toBe(15);
      expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
    });

    it('keeps the committed total after discard', () => {
      hot = createGrid({ pendingChanges: true });
      hot.setDataAtCell(0, 0, 10);

      expect(hot.getPlugin('pendingChanges').discard()).toBe(true);
      expect(hot.getDataAtCell(3, 0)).toBe(6);
      expect(hot.getDataAtCell(0, 0)).toBe(1);
    });

    it('passes the committed values to a custom summary function', () => {
      const seen = [];

      hot = createGrid({
        pendingChanges: true,
        columnSummary: [{
          sourceColumn: 0, destinationRow: 3, destinationColumn: 0, type: 'custom', ranges: [[0, 2]],
          customFunction() {
            seen.push(this.hot.getDataAtCell(0, 0));

            return 0;
          },
        }],
      });
      hot.setDataAtCell(0, 0, 10);
      seen.length = 0;
      refreshAll();

      expect(seen).toEqual([1]);
    });
  });

  describe('with a value overlay', () => {
    it('asks for the summary purpose and sums the pending values when the overlay keeps it on them', () => {
      const overlay = createMapOverlay({ readsCommitted: () => false });

      hot = createGrid();
      hot._setValueOverlay(overlay);
      overlay.set(0, 0, 10);
      refreshAll();

      expect(overlay.readsCommitted).toHaveBeenCalledWith('summary');
      expect(hot.getDataAtCell(3, 0)).toBe(15);
    });
  });
});
```

Check that a `custom` endpoint's function is called with `this` as the plugin (`grep -n "customFunction" handsontable/src/plugins/columnSummary/*.ts`). If it is not, read the grid through the closure `hot` instead.

- [ ] **Step 2: Run to see it fail**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='columnSummary/__tests__/committedReads'`
Expected: FAIL. "writes its results to the source" fails on `hasChanges()` (`true`), which confirms Assumption 1. The others fail on 15 vs 6 and on the extra pending cell. Record the actual failure in the commit body.

- [ ] **Step 3: Implement the reads.** `ColumnSummary#calculate()` (`columnSummary.ts:392`). Rename the switch to a private `#calculateResult(endpoint)` and wrap it:

```ts
  calculate(endpoint: SummaryEndpoint): void {
    // The summaries use the committed values while a value overlay holds pending ones (PendingChanges), as
    // AG Grid aggregation does; a `custom` function reads them too, since it runs inside.
    this.hot._runOnCommittedValues('summary', () => this.#calculateResult(endpoint));
  }
```

- [ ] **Step 4: Implement the writes.** In `endpoints.ts` the four identical blocks (`:716-719`, `:742-744`, `:793-795`, `:827-829`) become one private method:

```ts
  /**
   * Writes the results the pass cached, as one `ColumnSummary.reset` change, and empties the cache. A
   * result is derived from the committed values (`ColumnSummary#calculate()`), so it is committed data
   * too: the write reaches the data source even while a value overlay holds pending values, and never
   * becomes a pending change itself.
   */
  #writeCachedResults() {
    if (this.cellsToSetCache.length) {
      this.hot._runOnCommittedValues('summary', () => {
        this.hot.setDataAtCell(this.cellsToSetCache as unknown[][], null, undefined, 'ColumnSummary.reset');
      });
    }

    this.cellsToSetCache = [];
  }
```

Replace each block with `this.#writeCachedResults();`. Check that every site cleared `cellsToSetCache` right after, as the method does (`:745`, `:797`, `:831`). For `resetAllEndpoints()` (`:716-719`), read the lines after it before replacing. Then wrap the `render` write of `setEndpointValue()` (`:935-937`):

```ts
      if (render) {
        this.hot._runOnCommittedValues('summary', () => {
          this.hot.setDataAtCell(destinationVisualRow, destinationVisualColumn, endpoint.result, 'ColumnSummary.set');
        });
      }
```

Leave `endpoints.ts:637` (a structure alteration reads the destination) alone. Structure changes during a session are stage 5.

- [ ] **Step 5: Run**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='columnSummary/__tests__/committedReads'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/columnSummary'
```
Expected: PASS, and the whole ColumnSummary unit suite as in Task 0 (`readyStep`, `replacedDataDestination` and `includeSummaryResults` cover the refactored blocks).

- [ ] **Step 6: Scoped mutation**

```bash
cd handsontable && node ../evals/score.mjs src/plugins/columnSummary/__tests__/committedReads.unit.js --mutate src/plugins/columnSummary/endpoints.ts
cd handsontable && node ../evals/score.mjs src/plugins/columnSummary/__tests__/committedReads.unit.js --mutate src/plugins/columnSummary/columnSummary.ts
```
The read wrap and the `#writeCachedResults()` wrap must each be killed. The `render` branch of `setEndpointValue()` is not reached by this file. Name the survivor in the report rather than writing a contrived test for it.

- [ ] **Step 7: Commit**

```bash
git add handsontable/src/plugins/columnSummary/columnSummary.ts handsontable/src/plugins/columnSummary/endpoints.ts \
  handsontable/src/plugins/columnSummary/__tests__/committedReads.unit.js
git commit -m "DEV-4370: Calculate and write summaries on committed values while a value overlay holds pending ones"
```

---

### Task 7: `commit()` re-applies the sort and the filter

**Files:** `handsontable/src/plugins/pendingChanges/pendingChanges.ts`, `__tests__/committedViews.unit.js` (create).

- [ ] **Step 1: Write the failing behaviour tests:**

```js
import Handsontable from 'handsontable/base';
import {
  registerPlugin, PendingChanges, ColumnSorting, MultiColumnSorting, Filters, ColumnSummary, UndoRedo,
} from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(ColumnSorting);
registerPlugin(MultiColumnSorting);
registerPlugin(Filters);
registerPlugin(ColumnSummary);
registerPlugin(UndoRedo);

describe('PendingChanges and the views that read committed values', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  describe('sorting', () => {
    let afterColumnSort;

    beforeEach(() => {
      afterColumnSort = jest.fn();
      hot = new Handsontable(container, {
        data: [['b'], ['a'], ['c']],
        columnSorting: { initialConfig: { column: 0, sortOrder: 'asc' } },
        pendingChanges: true,
        afterColumnSort,
        licenseKey: TEST_LICENSE_KEY,
      });
      afterColumnSort.mockClear();
    });

    it('keeps the order until commit, then sorts once by the new values', () => {
      hot.setDataAtCell(1, 0, 'z'); // 'b' → 'z'

      expect(hot.getDataAtCol(0)).toEqual(['a', 'z', 'c']);

      expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
      expect(hot.getDataAtCol(0)).toEqual(['a', 'c', 'z']);
      expect(afterColumnSort).toHaveBeenCalledTimes(1);
      expect(hot.getPlugin('columnSorting').getSortConfig()).toEqual([{ column: 0, sortOrder: 'asc' }]);
    });

    it('sorts nothing on discard', () => {
      hot.setDataAtCell(1, 0, 'z');

      expect(hot.getPlugin('pendingChanges').discard()).toBe(true);
      expect(hot.getDataAtCol(0)).toEqual(['a', 'b', 'c']);
      expect(afterColumnSort).not.toHaveBeenCalled();
    });

    it('commits when an application vetoes the re-sort', () => {
      hot.addHook('beforeColumnSort', () => false);
      hot.setDataAtCell(1, 0, 'z');

      expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
      expect(hot.getSourceDataAtCell(0, 0)).toBe('z');
      expect(hot.getDataAtCol(0)).toEqual(['a', 'z', 'c']);
    });

    it('records the re-sort in the commit undo step', () => {
      hot.updateSettings({ undoRedo: true });
      hot.setDataAtCell(1, 0, 'z');
      hot.getPlugin('pendingChanges').commit();

      const undoRedo = hot.getPlugin('undoRedo');
      const steps = undoRedo.doneActions.length;

      undoRedo.undo();

      expect(undoRedo.doneActions.length).toBe(steps - 1);
      expect(hot.getDataAtCol(0)).toEqual(['a', 'b', 'c']);
    });
  });

  it('sorts nothing on commit when no column is sorted', () => {
    const beforeColumnSort = jest.fn();

    hot = new Handsontable(container, {
      data: [['b'], ['a']],
      columnSorting: true,
      pendingChanges: true,
      beforeColumnSort,
      licenseKey: TEST_LICENSE_KEY,
    });
    hot.setDataAtCell(0, 0, 'z');
    hot.getPlugin('pendingChanges').commit();

    expect(beforeColumnSort).not.toHaveBeenCalled();
  });

  it('re-applies a multi-column sort on commit', () => {
    hot = new Handsontable(container, {
      data: [['b', 1], ['a', 2], ['a', 1]],
      multiColumnSorting: {
        initialConfig: [{ column: 0, sortOrder: 'asc' }, { column: 1, sortOrder: 'asc' }],
      },
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    hot.setDataAtCell(0, 1, 9); // visual 0 is ['a', 1] (physical 2)
    hot.getPlugin('pendingChanges').commit();

    expect(hot.getData()).toEqual([['a', 2], ['a', 9], ['b', 1]]);
  });

  describe('filters', () => {
    let afterFilter;

    beforeEach(() => {
      afterFilter = jest.fn();
      hot = new Handsontable(container, {
        data: [['a'], ['b'], ['a']],
        filters: true,
        pendingChanges: true,
        afterFilter,
        licenseKey: TEST_LICENSE_KEY,
      });

      const filters = hot.getPlugin('filters');

      filters.addCondition(0, 'eq', ['a']);
      filters.filter();
      afterFilter.mockClear();
    });

    it('keeps a failing pending row visible until commit, then hides it', () => {
      hot.setDataAtCell(0, 0, 'x');

      expect(hot.getDataAtCol(0)).toEqual(['x', 'a']);

      hot.getPlugin('filters').filter();

      expect(hot.getDataAtCol(0)).toEqual(['x', 'a']);

      afterFilter.mockClear();
      expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
      expect(hot.getDataAtCol(0)).toEqual(['a']);
      expect(afterFilter).toHaveBeenCalledTimes(1);
    });

    it('filters nothing on discard', () => {
      hot.setDataAtCell(0, 0, 'x');
      hot.getPlugin('pendingChanges').discard();

      expect(hot.getDataAtCol(0)).toEqual(['a', 'a']);
      expect(afterFilter).not.toHaveBeenCalled();
    });
  });

  it('filters nothing on commit when no condition is set', () => {
    const beforeFilter = jest.fn();

    hot = new Handsontable(container, {
      data: [['a']],
      filters: true,
      pendingChanges: true,
      beforeFilter,
      licenseKey: TEST_LICENSE_KEY,
    });
    hot.setDataAtCell(0, 0, 'x');
    hot.getPlugin('pendingChanges').commit();

    expect(beforeFilter).not.toHaveBeenCalled();
  });

  it('shows the committed total until commit, then the new one', () => {
    hot = new Handsontable(container, {
      data: [[1], [2], [null]],
      columnSummary: [{ sourceColumn: 0, destinationRow: 2, destinationColumn: 0, type: 'sum', ranges: [[0, 1]] }],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    hot.setDataAtCell(0, 0, 5);

    expect(hot.getDataAtCell(2, 0)).toBe(3);

    hot.getPlugin('pendingChanges').commit();

    expect(hot.getDataAtCell(2, 0)).toBe(7);
    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
  });
});
```

Check the UndoRedo field names before relying on them (`grep -n "doneActions" handsontable/src/plugins/undoRedo/undoRedo.ts | head -3`). If the step-count assertion reads private state the suite avoids, keep only the data assertion after `undo()`.

- [ ] **Step 2: Run to see it fail**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/committedViews'`
Expected: FAIL in "keeps the order until commit, then sorts once" (`['a', 'z', 'c']` after commit), the multi-column case, "keeps a failing pending row visible until commit" (after commit) and the undo case. The discard, "nothing sorted" and "no condition" cases and the summary case pass already (Tasks 2-6).

- [ ] **Step 3: Implement.** In `pendingChanges.ts`, add above the class:

```ts
/**
 * The sorting plugins, tried in this order: MultiColumnSorting first, because it replaces ColumnSorting
 * when both are on (`multiColumnSorting/AGENTS.md`).
 */
const SORTING_PLUGIN_KEYS = ['multiColumnSorting', 'columnSorting'] as const;

/**
 * The part of a sorting plugin `commit()` re-applies through. Structural, so this file imports nothing
 * from another plugin.
 */
interface SortingView {
  enabled: boolean;
  isSorted(): boolean;
  getSortConfig(): unknown;
  sort(sortConfig: unknown): void;
}

/**
 * The part of the Filters plugin `commit()` re-applies through.
 */
interface FilteringView {
  enabled: boolean;
  exportConditions(): unknown[];
  filter(): void;
}
```

In `commit()`, inside the operation, after the flush (`pendingChanges.ts:263-270`):

```ts
    this.runOperation('commitChanges', () => {
      // With the overlay in force the writes would go straight back into the store.
      this.hot._runWithoutValueOverlay(() => {
        changeSet.cells.forEach(({ physicalRow, prop, newValue }) => {
          this.#writeSourceCell(physicalRow, prop, newValue);
        });
      });
      // Inside the operation, so with UndoRedo the re-sort and the re-filter are part of the commit step.
      this.#reapplyCommittedViews();
    }, undefined, COMMIT_SOURCE);
```

And the method, among the private methods:

```ts
  /**
   * Filters and sorts the rows again by the values the commit wrote. During the session the filters and
   * the sort read the committed values (`readsCommitted()`), so the rows kept the visibility and the order
   * those gave them; the commit changed them. Each runs once, with the conditions and the sort config in
   * force, and only when there is one: no hooks fire for a grid that is neither filtered nor sorted.
   */
  #reapplyCommittedViews() {
    const filters = this.hot.getPlugin('filters') as FilteringView | undefined;

    if (filters?.enabled && filters.exportConditions().length > 0) {
      filters.filter();
    }

    for (const key of SORTING_PLUGIN_KEYS) {
      const sorting = this.hot.getPlugin(key) as SortingView | undefined;

      if (sorting?.enabled && sorting.isSorted()) {
        sorting.sort(sorting.getSortConfig());

        return;
      }
    }
  }
```

If the lint forbids the `as` casts, type the lookups through the plugin registry's typed `getPlugin()` overloads, the way other plugins read `getPlugin('filters')` (`grep -rn "getPlugin('filters')" handsontable/src/plugins --include=*.ts | head`), and drop the local interfaces.

- [ ] **Step 4: Run**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/committedViews'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
```
Expected: PASS.

- [ ] **Step 5: Scoped mutation**

```bash
cd handsontable && node ../evals/score.mjs src/plugins/pendingChanges/__tests__/committedViews.unit.js --mutate src/plugins/pendingChanges/pendingChanges.ts
```
Every mutant in `#reapplyCommittedViews()` must be killed: the call removed, each `enabled` / `isSorted()` / `length > 0` guard flipped, the `return` removed (MultiColumnSorting and ColumnSorting are never on together, so that one may survive: say so), and the key order swapped.

- [ ] **Step 6: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/plugins/pendingChanges/__tests__/committedViews.unit.js
git commit -m "DEV-4370: Re-apply the sort and the filter once on PendingChanges commit"
```

---

### Task 8: E2E fixture and page object

**Files:** `tests/fixtures/demo/pending-changes-committed-views.html` (create), `tests/fixtures/pages/PendingChangesCommittedViewsPage.ts` (create).

- [ ] **Step 1: The fixture.** Copy the head script of `tests/fixtures/demo/pending-changes.html` (the `htPick` allowlists for `theme` and `bundle` only, the stylesheet `document.write`, the license key script). Body:

```html
<body>
  <!--
    Fixture for PendingChanges with the views that read committed values. One grid over `window.appData`:
    a text column (`name`) and a numeric one (`qty`, sortable by its header), with ColumnSorting, Filters
    and a ColumnSummary total of `qty` in a bottom-pinned row (`fixedRowsBottom: 1`), which is out of the
    sort and, with `filterFixedRows: false`, out of the filter. A session is open from init. Cells carry
    data-testid="cell-<row>-<col>" by visual position and the top header data-testid="col-header-<col>".
  -->
  <div id="grid" data-testid="grid"></div>

  <script>
    document.write('<scr' + 'ipt src="/handsontable/dist/' + window.htBundle + '"></scr' + 'ipt>');
  </script>
  <script>
    window.appData = [
      { name: 'Alpha', qty: 30 },
      { name: 'Bravo', qty: 10 },
      { name: 'Charlie', qty: 20 },
      { name: 'Total', qty: null },
    ];
    window.afterChangeCalls = [];

    const container = document.getElementById('grid');

    container.className = `ht-theme-${window.htTheme}`;

    try {
      const hot = new Handsontable(container, {
        data: window.appData,
        columns: [{ data: 'name' }, { data: 'qty', type: 'numeric' }],
        colHeaders: ['Name', 'Qty'],
        rowHeaders: true,
        width: 400,
        height: 220,
        fixedRowsBottom: 1,
        columnSorting: true,
        filters: { filterFixedRows: false },
        columnSummary: [{ sourceColumn: 1, destinationRow: 3, destinationColumn: 1, type: 'sum', ranges: [[0, 2]] }],
        pendingChanges: true,
        afterRenderer(td, row, col) {
          td.setAttribute('data-testid', `cell-${row}-${col}`);
        },
        afterGetColHeader(col, th) {
          if (col >= 0) {
            th.setAttribute('data-testid', `col-header-${col}`);
          }
        },
        licenseKey: window.htTestLicenseKey,
      });

      window.afterChangeCalls = [];
      hot.addHook('afterChange', (changes, source) => {
        window.afterChangeCalls.push(source);
      });

      window.hot = hot;
    } catch (error) {
      window.htBuildError = String(error && error.stack || error);
    }
  </script>
</body>
```

Check how the `filters` option takes `filterFixedRows` (`grep -n "filterFixedRows" handsontable/src/plugins/filters/filters.ts | head -5`). If it is a grid option, not a `filters` key, move it.

- [ ] **Step 2: The page object.** It extends `PendingChangesPage`, so `cell()`, `typeIntoCell()`, `pendingCells()`, `commit()`, `discard()` and `afterChangeSources()` are shared, not copied:

```ts
import { type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt } from '../bundle';
import { PendingChangesPage } from './PendingChangesPage';

/**
 * Page Object for PendingChanges with ColumnSorting, Filters and ColumnSummary: four records (Alpha 30,
 * Bravo 10, Charlie 20 and a pinned "Total" row holding the sum of `qty`), a session open from init.
 */
export class PendingChangesCommittedViewsPage extends PendingChangesPage {
  /**
   * Navigate to the fixture and wait for the grid to render.
   */
  async goto(): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/pending-changes-committed-views.html?theme=${this.theme}&bundle=${this.bundle}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * The sorting label of a column's top header.
   */
  sortLabel(col: number): Locator {
    return this.page.locator('.ht_clone_top').getByTestId(`col-header-${col}`).locator('span.colHeader');
  }

  /**
   * Sorts a column by clicking its header label, the way a user does; each click moves the column to its
   * next order (ascending, descending, none).
   */
  async clickSortLabel(col: number, expectedOrder: 'ascending' | 'descending'): Promise<void> {
    await this.sortLabel(col).click();
    await expect(this.sortLabel(col)).toHaveClass(new RegExp(expectedOrder));
  }

  /**
   * Keeps the rows whose `qty` is greater than the value, through the Filters API.
   */
  async filterQtyGreaterThan(value: number): Promise<void> {
    await this.page.evaluate((v) => {
      const filters = (window as any).hot.getPlugin('filters');

      filters.addCondition(1, 'gt', [v]);
      filters.filter();
    }, value);
  }

  /**
   * The names of the data rows in visual order, without the pinned total row.
   */
  async names(): Promise<string[]> {
    return this.page.evaluate(() => {
      const hot = (window as any).hot;

      return hot.getDataAtCol(0).slice(0, hot.countRows() - 1);
    });
  }
}
```

Check the class name the sorted header gets (`ascending` / `descending`, from `ColumnMoveSortingPage.ts:79-80`) and whether a fixed-bottom row counts in `countRows()` (it does: it is a data row).

- [ ] **Step 3: Lint**

```bash
cd tests && npx eslint fixtures/pages/PendingChangesCommittedViewsPage.ts
```

- [ ] **Step 4: Commit** together with Task 9 (the fixture has no test of its own).

---

### Task 9: Playwright E2E, the user-visible no-jump behaviour

**Files:** `tests/e2e/pending-changes-committed-views.spec.ts` (create).

- [ ] **Step 1: Write the spec:**

```ts
import { test, expect } from '../fixtures/test';
import { PendingChangesCommittedViewsPage } from '../fixtures/pages/PendingChangesCommittedViewsPage';

/**
 * PendingChanges, stage 3: while an edit is pending, the sort, the filter and the summary row use the
 * committed values, so a row does not jump or vanish under the user's hands. `commit()` applies the sort
 * and the filter once on the new values. Edits are typed with real key presses.
 */
test.describe('pending changes and the views over committed values', () => {
  let grid: PendingChangesCommittedViewsPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new PendingChangesCommittedViewsPage(page, theme, bundle);
    await grid.goto();
  });

  test('an edit in a sorted column does not move its row until commit', async() => {
    await grid.clickSortLabel(1, 'ascending');
    expect(await grid.names()).toEqual(['Bravo', 'Charlie', 'Alpha']);

    // Bravo is on visual row 0: 10 → 40 would sort it last.
    await grid.typeIntoCell(0, 1, '40');
    // `qty` is numeric, so the edit reaches the pending layer a task after Enter.
    await expect.poll(() => grid.pendingCells()).toHaveLength(1);
    await expect(grid.cell(0, 1)).toHaveText('40');
    expect(await grid.names()).toEqual(['Bravo', 'Charlie', 'Alpha']);

    // Sorting again during the session uses the committed values: descending is Alpha, Charlie, Bravo.
    await grid.clickSortLabel(1, 'descending');
    expect(await grid.names()).toEqual(['Alpha', 'Charlie', 'Bravo']);
    await expect(grid.cell(2, 1)).toHaveText('40');

    expect(await grid.commit()).toBe(true);
    expect(await grid.names()).toEqual(['Bravo', 'Alpha', 'Charlie']);
    await expect(grid.sortLabel(1)).toHaveClass(/descending/);
  });

  test('a pending row that fails the filter stays visible until commit', async() => {
    await grid.filterQtyGreaterThan(15);
    expect(await grid.names()).toEqual(['Alpha', 'Charlie']);

    // Charlie is on visual row 1: 20 → 5 fails "greater than 15".
    await grid.typeIntoCell(1, 1, '5');
    await expect.poll(() => grid.pendingCells()).toHaveLength(1);
    await expect(grid.cell(1, 1)).toHaveText('5');
    expect(await grid.names()).toEqual(['Alpha', 'Charlie']);

    expect(await grid.commit()).toBe(true);
    expect(await grid.names()).toEqual(['Alpha']);
  });

  test('the total shows the committed sum until commit', async() => {
    await expect(grid.cell(3, 1)).toHaveText('60');

    await grid.typeIntoCell(0, 1, '100');
    await expect.poll(() => grid.pendingCells()).toHaveLength(1);
    await expect(grid.cell(3, 1)).toHaveText('60');

    expect(await grid.commit()).toBe(true);
    await expect(grid.cell(3, 1)).toHaveText('130');
    expect(await grid.pendingCells()).toEqual([]);
  });

  test('discard leaves the order, the visible rows and the total as they were', async() => {
    await grid.clickSortLabel(1, 'ascending');
    await grid.typeIntoCell(0, 1, '40');
    await expect.poll(() => grid.pendingCells()).toHaveLength(1);

    expect(await grid.discard()).toBe(true);
    expect(await grid.names()).toEqual(['Bravo', 'Charlie', 'Alpha']);
    await expect(grid.cell(0, 1)).toHaveText('10');
    await expect(grid.cell(3, 1)).toHaveText('60');
    expect(await grid.afterChangeSources()).toEqual([]);
  });
});
```

`typeIntoCell` clicks the cell and types: with the grid sorted, visual row 0 is Bravo, so the edit lands on Bravo's record. Before stage 3 the total test fails on `hasChanges` / the pending summary cell, and the sort test fails on the descending order (`Bravo` first). Run Step 2 on the commit before Task 3 if you want to watch it fail: `git stash` is not needed, check out `HEAD~6 -- handsontable/src` into a scratch worktree instead.

- [ ] **Step 2: Build and run**

```bash
npm run build --prefix handsontable
cd tests && npx playwright test --project=e2e-main e2e/pending-changes-committed-views.spec.ts
```
Expected: PASS. Run it three times (`--repeat-each=3`) to rule out a timing flake. A red run after Enter means the numeric validator was not awaited: poll, never sleep.

- [ ] **Step 3: Lint**

```bash
cd tests && npx eslint e2e/pending-changes-committed-views.spec.ts fixtures/pages/PendingChangesCommittedViewsPage.ts
```

- [ ] **Step 4: Commit**

```bash
git add tests/fixtures/demo/pending-changes-committed-views.html tests/fixtures/pages/PendingChangesCommittedViewsPage.ts \
  tests/e2e/pending-changes-committed-views.spec.ts
git commit -m "DEV-4370: Add E2E for sorting, filtering and summaries over committed PendingChanges values"
```

---

### Task 10: Performance scenario

**Files:** `performance-tests/scenarios/sorting-pending-changes/` (create), `performance-tests/README.md`. Load the `performance-testing` skill first.

The existing `sorting` scenario stays as it is: changing what its window contains would restart its golden pool. The new scenario is a copy with an overlay registered and one pending edit. It guards the fast path that `_runOnCommittedValues('sort', …)` restores.

- [ ] **Step 1: Copy the scenario**

```bash
cp -R performance-tests/scenarios/sorting performance-tests/scenarios/sorting-pending-changes
mv performance-tests/scenarios/sorting-pending-changes/sorting.spec.ts \
  performance-tests/scenarios/sorting-pending-changes/sorting-pending-changes.spec.ts
```

- [ ] **Step 2: Change the copy**
  - `scenario.config.mjs`: `name: 'sorting-pending-changes'`, `measurementVersion: 1`, and a first comment line: `// Grid: 100000 rows x 100 cols with PendingChanges and one pending edit -- the sort gather must keep its fast path`.
  - `fixture.html`: add `pendingChanges: true` to the options, and after the grid is built, `hot.setDataAtCell(0, 0, 'pending');` so the store is not empty.
  - The spec: only the import path of the config, if it differs. The window stays `beforeColumnSort` → `afterColumnSort`, sorting column 0. Column 0 holds the pending edit, so the gather runs suspended.
- [ ] **Step 3: README.** Add a row to the scenario table (`| **sorting-pending-changes** | 100000 x 100, `columnSorting`, `pendingChanges`, one pending edit | `sort({ column: 0 })` asc/desc | The sort gather reads committed values through `_runOnCommittedValues()`, which turns the bulk fast path back on: it must stay within the gate of `sorting` |`), and add the name to the list of scenarios that run 5 iterations.
- [ ] **Step 4: Run it locally, A/B**

```bash
cd performance-tests && npm run lint && npm run typecheck
node scripts/run.mjs   # builds Handsontable and runs all; or, with fixtures in place:
npx playwright test --grep "sorting"
```
Run once on this branch and once with `git stash` of Task 3's change (or on the commit before it). Expected: with stage 3, `sorting-pending-changes` is within noise of `sorting`. Before stage 3 it is markedly slower (per-cell path). Quote both hook deltas in the PR description.

- [ ] **Step 5: Commit**

```bash
git add performance-tests/scenarios/sorting-pending-changes performance-tests/README.md
git commit -m "DEV-4370: Add a sorting performance scenario with PendingChanges"
```

---

### Task 11: Knowledge files, spec, lint and the full run

Start only after the other agent's commit to `handsontable/src/plugins/pendingChanges/AGENTS.md` is in.

- [ ] **Step 1: `pendingChanges/AGENTS.md`.** Under "What it owns and what it does not", add:

```markdown
- **It decides which features read committed values** (`readsCommitted()`: sorting, filters, ColumnSummary,
  always `true`). The features ask through `Core#_runOnCommittedValues(purpose, fn)` and never name this
  plugin. A new feature that must not move rows under a pending edit takes a new purpose there, not a
  `getPlugin('pendingChanges')` check.
```

and a new section "Sorting, filters and summaries (stage 3)" with these traps:
- During a session the sort, the filter conditions and the "filter by value" list use committed values. A filter applied during a session hides a row whose pending value passes and committed value fails, and keeps one whose pending value fails. AG Grid does the same. Do not "fix" it per row.
- `commit()` re-applies the filter and then the sort once, inside the commit operation (`#reapplyCommittedViews()`), through the plugins' public API. `discard()` re-applies nothing. A vetoed re-sort or re-filter does not fail the commit.
- `filter()` applies the live conditions: an `addCondition()` the app never applied with `filter()` is applied by the commit.
- ColumnSummary writes its results past the store (`'summary'` covers writes). Without it, every summary cell was pending from init, and every commit left one new pending change behind.
- A `beforeChange` / `afterChange` listener that reacts to a `ColumnSummary.reset` write runs with the overlay suspended, so a write it makes reaches the data source, not the store.
- The commit's `afterChange`, and so the summary refresh, runs after the commit operation: one more undo step (stage 6).

Testing section: add `committedReads.unit.js` and `committedViews.unit.js`, and the E2E `tests/e2e/pending-changes-committed-views.spec.ts` (page object `PendingChangesCommittedViewsPage`, fixture `pending-changes-committed-views.html`).

- [ ] **Step 2: The three consumers' `AGENTS.md`**, one short section each:
  - `columnSorting/AGENTS.md`, in "The gather loop reads through a guarded bulk accessor…": "The gather runs inside `this.hot._runOnCommittedValues('sort', …)`. With a value overlay that sends sorting to committed values (PendingChanges) the sort ignores pending edits, and the suspended overlay turns the fast loop back on. Keep the wrap around the gather only: the comparators get values, and the sort's hooks are application code."
  - `filters/AGENTS.md`, new section "Committed values under a value overlay": "`_readColumn()` and the unconditioned list's `getDataAtCol()` run inside `_runOnCommittedValues('filter', …)`. They are the two funnels of every value the plugin reads; a new read must go through one of them. `getDataMapAtColumn()` therefore returns committed values while PendingChanges holds pending ones."
  - `columnSummary/AGENTS.md`, under "It writes into the grid's own data": "`calculate()` and every result write run inside `_runOnCommittedValues('summary', …)` (`#writeCachedResults()`, the `render` branch of `setEndpointValue()`). The result is derived from committed values, so it is written as committed data and never becomes a PendingChanges change. A new write site must use `#writeCachedResults()` or the same wrap."

- [ ] **Step 3: The seam's doc** (`dataMap/valueOverlay.ts`, the interface JSDoc): one line after "Only the PendingChanges plugin registers one.": "Sorting, filters and ColumnSummary ask it `readsCommitted(purpose)` through `Core#_runOnCommittedValues()`."

- [ ] **Step 4: The spec** (`.ai/specs/2026-12-08-pending-changes-design.md`):
  - "Core change 1": add the bullet "Features that read committed values call `Core#_runOnCommittedValues(purpose, fn)` (`'sort' | 'filter' | 'summary'`); the overlay answers `readsCommitted(purpose)`. No overlay: one `null` check. Suspended, the fast paths of `getAtColumnForRows` and `getData` are on again."
  - "Who reads which layer", the committed bullet: replace "Each wraps its read in `Core#_runWithoutValueOverlay()`" with "Each reads through `Core#_runOnCommittedValues()`, and none of them knows PendingChanges. ColumnSummary also writes its results there, so a result is never a pending change. A filter applied during a session hides and shows rows by their committed values; the 'filter by value' list shows committed values."
  - "Commit" step 5: "Inside the commit operation, an active filter and then an active sort are applied once on the new data, through the plugins' public API. ColumnSummary recalculates on the commit's `afterChange`. Discard re-applies nothing."

- [ ] **Step 5: Lint**

```bash
npm run lint --prefix handsontable
cd tests && npx eslint e2e/pending-changes-committed-views.spec.ts fixtures/pages/PendingChangesCommittedViewsPage.ts
```
Expected: no errors. Fix cognitive-complexity warnings by extracting helpers, never by disabling the rule.

- [ ] **Step 6: Full unit run and types**

```bash
npm run test:unit --prefix handsontable
npm run test:types --prefix handsontable
```
Expected: PASS. A failure in `columnSorting`, `filters`, `columnSummary`, `core/valueOverlay` or `pendingChanges` points at this stage.

- [ ] **Step 7: The legacy E2E suites of the touched plugins** (they run on the built bundle)

```bash
npm run test:e2e --prefix handsontable -- --testPathPattern='columnSorting'
npm run test:e2e --prefix handsontable -- --testPathPattern='filters'
npm run test:e2e --prefix handsontable -- --testPathPattern='columnSummary'
```
Expected: PASS. No overlay is registered there, so `_runOnCommittedValues()` is a plain call.

- [ ] **Step 8: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/AGENTS.md handsontable/src/plugins/columnSorting/AGENTS.md \
  handsontable/src/plugins/filters/AGENTS.md handsontable/src/plugins/columnSummary/AGENTS.md \
  handsontable/src/dataMap/valueOverlay.ts .ai/specs/2026-12-08-pending-changes-design.md
git commit -m "DEV-4370: Document committed reads in sorting, filters and summaries"
```

---

## Open questions for Marek

1. **A purpose seam or a bare call?** The plan adds `_runOnCommittedValues(purpose, fn)` and `readsCommitted(purpose)`. A bare `_runWithoutValueOverlay(fn)` at each site works today with one member less, but it puts the policy in core and three plugins, and it closes the door on per-feature choice and on stage 7 answering differently. Recommendation: the purpose seam.
2. **Re-sort and re-filter on commit diverges from plain editing.** Without PendingChanges, Handsontable never re-sorts or re-filters on an edit. With it, `commit()` does, once (spec "Commit" step 5, AG Grid). Keep (recommended), or make it an option (`reapplyOnCommit`)?
3. **Who triggers the re-apply.** PendingChanges calls `getPlugin('filters' | 'multiColumnSorting' | 'columnSorting')` (recommended: the views stay unaware). The alternative is for sorting and filters to listen to `afterCommitChanges`, which puts PendingChanges' hook name into two plugins.
4. **A filter applied during a session hides rows by committed values** (Decision 3). Accept as AG Grid parity and document it, as planned?
5. **`getDataMapAtColumn()` is public** and now returns committed values while values are pending. Accept and document it (planned), or wrap only the internal callers and leave the public method on pending values? That needs two read paths in Filters.
6. **Summary writes run with the overlay suspended**, so an app's `afterChange` listener that reacts to `ColumnSummary.reset` and writes another cell writes it past the pending layer. Accept as a known limit (planned)? The alternative is a dedicated "write committed but keep listeners' writes pending" mode in core, which is more machinery.
7. **`filter()` applies live conditions**, so a condition an app added with `addCondition()` but never applied gets applied by the commit. Accept (planned), or add a Filters method that re-applies the last applied stack (a Filters API change)?
8. **Narrowing the re-apply:** re-sort only when a committed cell is in a sorted column, and re-filter only when it is in a conditioned column. That saves a sort on large grids when the edits are elsewhere. Not in the plan (re-apply whenever a sort or filter is active, as AG Grid does). Add it?
9. **Stage 7 and formula columns:** sorting a formula column will use pending-derived values unless stage 7 keeps committed copies of the dependents (Decision 5). Decide in stage 7, but flag it now.

## Out of this stage

- Stage 5: inserted and removed rows and columns in sorting, filters and summaries (the spec's "kept at their position, left out of the sort"), and `endpoints.ts:637` during a session.
- Stage 6: the commit's `afterChange` (and so the summary refresh) inside the commit undo step.
- Stage 7: formulas (Decision 5).
- Stage 9: showing the pending total next to the committed one (`showImpact`).
- Changelog: stage 8.
