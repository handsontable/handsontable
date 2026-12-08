# PendingChanges – Stage 1 Implementation Plan (cells: overlay, commit, discard)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cell edits made while the `pendingChanges` plugin is enabled are held in a pending layer, shown in the grid, and written to the data source only on `commit()`; `discard()` throws them away. `afterChange` is held back until commit.

**Architecture:** A pure `PendingStore` (physical row × prop → committed/pending) lives in the plugin. Core gets one private seam, a `CellValueOverlay` the plugin registers. Core consults it at the four raw read/write primitives (`DataMap#setAtPhysicalRow`, `DataMap#readCell`, `DataSource#getAtPhysicalCell`, `DataSource#getRawAtCellByProp`, `DataSource#setAtCell`) and at the `afterChange` call in `applyChanges()`. Commit flushes the store with the overlay suspended.

**Tech Stack:** TypeScript, Jest (jsdom) unit tests, Playwright E2E in `tests/e2e/`.

**Spec:** `.ai/specs/2026-12-08-pending-changes-design.md`. Stages 2–8 get their own plan files after this one lands.

**Correction to the spec (found while planning):** the overlay cannot live in `DataMap` alone. The undo journal reads old/new values through `DataSource#getRawAtCellByProp` (`core.ts` `writeChange`), and `getSourceDataAtCell` reads through `DataSource#getAtPhysicalCell`; both bypass `DataMap`. The seam therefore covers `DataSource` too. Update the spec's "Core change 1" section in Task 9.

---

## File map

| File | Status | Responsibility |
|---|---|---|
| `handsontable/src/dataMap/valueOverlay.ts` | create | `CellValueOverlay` interface, `CellProp` type. No logic. |
| `handsontable/src/core.ts` | modify | hold the overlay; `_setValueOverlay()`, `_getValueOverlay()`, `_runWithoutValueOverlay()`; skip `afterChange` when the overlay holds it |
| `handsontable/src/dataMap/dataMap.ts` | modify | consult overlay in `#readCell` and `setAtPhysicalRow` |
| `handsontable/src/dataMap/dataSource.ts` | modify | consult overlay in `getAtPhysicalCell`, `getRawAtCellByProp`, `setAtCell` |
| `handsontable/src/plugins/pendingChanges/pendingStore.ts` | create | pure store |
| `handsontable/src/plugins/pendingChanges/pendingChanges.ts` | create | plugin class |
| `handsontable/src/plugins/pendingChanges/types.ts` | create | public types |
| `handsontable/src/plugins/pendingChanges/index.ts` | create | re-exports |
| `handsontable/src/plugins/pendingChanges/feature.json` (+ generated) | create | manifest |
| `handsontable/src/plugins/pendingChanges/AGENTS.md`, `CLAUDE.md` symlink | create | knowledge file |
| `handsontable/src/plugins/pendingChanges/__tests__/*.unit.js` | create | unit tests |
| `handsontable/src/plugins/index.ts`, `src/registry.ts` | modify | registration |
| `handsontable/src/dataMap/metaManager/metaSchema.ts` | modify | default `pendingChanges: false` |
| `handsontable/src/core/settings.ts` | modify | option + hook types |
| `handsontable/src/plugins/base/AGENTS.md` | modify | priority row 345 |
| `tests/a11y/coverage.mjs` | modify | coverage entry |
| `tests/e2e/pending-changes.spec.ts` | create | Playwright E2E |

Priority: **345** (free slot after trimRows 330 / customBorders 335, before loading 350). It must enable after the trimming plugins, and before UndoRedo (1000).

---

### Task 0: Environment

- [ ] **Step 1: Node 22 + pnpm**

```bash
cd /Users/marekmartuszewski/Sites/handsontable2
nvm use 22 || nvm install 22
corepack enable && corepack prepare pnpm@10.30.2 --activate
pnpm install
```
Expected: install finishes without errors. (Machine default is Node 26; the repo pins 22 in `.nvmrc`.)

- [ ] **Step 2: Baseline unit run on a neighbour plugin**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/viewState'
```
Expected: PASS. If it fails on `develop`, stop and report – the baseline is broken.

---

### Task 1: `PendingStore`

**Files:**
- Create: `handsontable/src/plugins/pendingChanges/pendingStore.ts`
- Test: `handsontable/src/plugins/pendingChanges/__tests__/pendingStore.unit.js`

- [ ] **Step 1: Write the failing test**

```js
import { PendingStore } from '../pendingStore';

describe('PendingStore', () => {
  it('records the committed value of the first write and the latest pending value', () => {
    const store = new PendingStore();

    store.set(2, 'name', 'Ann', 'Anna');
    store.set(2, 'name', 'IGNORED', 'Annie');

    expect(store.has(2, 'name')).toBe(true);
    expect(store.get(2, 'name')).toBe('Annie');
    expect(store.getCommitted(2, 'name')).toBe('Ann');
    expect(store.size).toBe(1);
  });

  it('drops a cell whose pending value equals its committed value again', () => {
    const store = new PendingStore();

    store.set(0, 1, 10, 20);
    store.set(0, 1, 10, 10);

    expect(store.has(0, 1)).toBe(false);
    expect(store.size).toBe(0);
  });

  it('never records a write that changes nothing', () => {
    const store = new PendingStore();

    store.set(0, 0, 'a', 'a');

    expect(store.size).toBe(0);
  });

  it('treats NaN as equal to NaN', () => {
    const store = new PendingStore();

    store.set(0, 0, NaN, NaN);

    expect(store.size).toBe(0);
  });

  it('keys accessor functions by identity', () => {
    const store = new PendingStore();
    const accessorA = row => row.a;
    const accessorB = row => row.a;

    store.set(0, accessorA, 1, 2);

    expect(store.has(0, accessorA)).toBe(true);
    expect(store.has(0, accessorB)).toBe(false);
  });

  it('lists entries ordered by physical row, then by write order', () => {
    const store = new PendingStore();

    store.set(5, 'b', 1, 2);
    store.set(1, 'z', 1, 2);
    store.set(1, 'a', 1, 2);

    expect(store.entries().map(({ physicalRow, prop }) => [physicalRow, prop]))
      .toEqual([[1, 'z'], [1, 'a'], [5, 'b']]);
  });

  it('returns detached entries', () => {
    const store = new PendingStore();

    store.set(0, 'a', 1, 2);
    store.entries()[0].newValue = 99;

    expect(store.get(0, 'a')).toBe(2);
  });

  it('clears everything', () => {
    const store = new PendingStore();

    store.set(0, 'a', 1, 2);
    store.set(1, 'a', 1, 2);
    store.clear();

    expect(store.size).toBe(0);
    expect(store.entries()).toEqual([]);
  });

  it('returns undefined for a cell it does not hold', () => {
    const store = new PendingStore();

    expect(store.get(0, 'a')).toBeUndefined();
    expect(store.getCommitted(0, 'a')).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/pendingStore'`
Expected: FAIL, `Cannot find module '../pendingStore'`.

- [ ] **Step 3: Implement**

```ts
import type { CellProp } from '../../dataMap/valueOverlay';

/**
 * One cell the store holds: what the data source holds now (`oldValue`) and what the user entered
 * (`newValue`). A detached copy - changing it does not change the store.
 */
export interface PendingCellEntry {
  physicalRow: number;
  prop: CellProp;
  oldValue: unknown;
  newValue: unknown;
}

interface CellRecord {
  committed: unknown;
  pending: unknown;
}

/**
 * The pending cell values of the PendingChanges plugin, keyed by physical row and column property.
 * Pure data: it knows nothing about the grid, so index translation stays with the plugin.
 */
export class PendingStore {
  /**
   * Rows by physical index, each holding its cells by prop in write order.
   */
  #rows = new Map<number, Map<CellProp, CellRecord>>();
  /**
   * The number of cells held.
   */
  #size = 0;

  /**
   * The number of cells held.
   *
   * @returns {number}
   */
  get size(): number {
    return this.#size;
  }

  /**
   * Records a pending value. The committed value is taken from the first write of a cell only; a
   * pending value equal to the committed one drops the cell.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @param {*} committed What the data source holds.
   * @param {*} pending The value the user entered.
   */
  set(physicalRow: number, prop: CellProp, committed: unknown, pending: unknown): void {
    const row = this.#rows.get(physicalRow);
    const record = row?.get(prop);
    const committedValue = record === undefined ? committed : record.committed;

    if (Object.is(committedValue, pending)) {
      this.delete(physicalRow, prop);

      return;
    }

    if (record !== undefined) {
      record.pending = pending;

      return;
    }

    const targetRow = row ?? new Map<CellProp, CellRecord>();

    targetRow.set(prop, { committed: committedValue, pending });
    this.#rows.set(physicalRow, targetRow);
    this.#size += 1;
  }

  /**
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @returns {boolean}
   */
  has(physicalRow: number, prop: CellProp): boolean {
    return this.#rows.get(physicalRow)?.has(prop) === true;
  }

  /**
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @returns {*} The pending value, or `undefined` for a cell the store does not hold.
   */
  get(physicalRow: number, prop: CellProp): unknown {
    return this.#rows.get(physicalRow)?.get(prop)?.pending;
  }

  /**
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @returns {*} The committed value, or `undefined` for a cell the store does not hold.
   */
  getCommitted(physicalRow: number, prop: CellProp): unknown {
    return this.#rows.get(physicalRow)?.get(prop)?.committed;
  }

  /**
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   */
  delete(physicalRow: number, prop: CellProp): void {
    const row = this.#rows.get(physicalRow);

    if (row?.delete(prop) !== true) {
      return;
    }

    this.#size -= 1;

    if (row.size === 0) {
      this.#rows.delete(physicalRow);
    }
  }

  /**
   * Drops every cell.
   */
  clear(): void {
    this.#rows.clear();
    this.#size = 0;
  }

  /**
   * @returns {PendingCellEntry[]} Detached entries, by physical row, then by write order.
   */
  entries(): PendingCellEntry[] {
    const result: PendingCellEntry[] = [];
    const physicalRows = Array.from(this.#rows.keys()).sort((a, b) => a - b);

    physicalRows.forEach((physicalRow) => {
      this.#rows.get(physicalRow)!.forEach((record, prop) => {
        result.push({ physicalRow, prop, oldValue: record.committed, newValue: record.pending });
      });
    });

    return result;
  }
}
```

Also create the type file it imports, `handsontable/src/dataMap/valueOverlay.ts`:

```ts
import type { DataAccessorFn } from './dataSource';
import type { CellChange } from '../core/types';

/**
 * A column address as the data layer uses it: a property, an array index, or a `columns[].data`
 * accessor function.
 */
export type CellProp = string | number | DataAccessorFn;

/**
 * A layer of cell values that sits over the data source. While one is registered
 * (`Core#_setValueOverlay()`), every raw read asks it first and every raw write is offered to it.
 * Only the PendingChanges plugin registers one. Addresses are physical rows.
 */
export interface CellValueOverlay {
  /**
   * @returns {boolean} `true` when the overlay holds a value for the cell.
   */
  has(physicalRow: number, prop: CellProp): boolean;
  /**
   * @returns {*} The overlay's value for a cell it holds.
   */
  get(physicalRow: number, prop: CellProp): unknown;
  /**
   * Offers a write. `committed` is what the data source holds now.
   *
   * @returns {boolean} `true` when the overlay took the write, so the data source must not be written.
   */
  write(physicalRow: number, prop: CellProp, value: unknown, committed: unknown): boolean;
  /**
   * Offers the `afterChange` call of an applied change set.
   *
   * @returns {boolean} `true` when the overlay holds the call back, so core must not fire it.
   */
  holdChanges(changes: CellChange[], source: string): boolean;
}
```

Before writing it, confirm the `CellChange` import path: `grep -n "export type CellChange\b\|export interface CellChange\b" -r handsontable/src/core handsontable/src/*.ts`. Adjust the import to the file that exports it.

- [ ] **Step 4: Run tests**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/pendingStore'`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/pendingStore.ts handsontable/src/plugins/pendingChanges/__tests__/pendingStore.unit.js handsontable/src/dataMap/valueOverlay.ts
git commit -m "Add PendingStore and the CellValueOverlay interface"
```

---

### Task 2: Core seam – hold the overlay

**Files:**
- Modify: `handsontable/src/core.ts`
- Modify: the `HotInstance` private-method typing (locate in Step 1)
- Test: `handsontable/src/__tests__/core/valueOverlay.unit.js`

- [ ] **Step 1: Find where Core's `@private` methods are typed**

Run: `grep -rn "_isDataWorkDeferred" handsontable/src --include=*.ts | grep -v __tests__`
Use the same file and shape for the three new methods (Steps 3–4). If `_isDataWorkDeferred` is typed on an interface in `core/types.ts`, add the new ones next to it.

- [ ] **Step 2: Write the failing test**

```js
import Handsontable from '../../base';

/**
 * A minimal overlay that holds every write in a Map keyed by `${physicalRow}|${prop}`.
 */
function createMapOverlay({ holdChanges = false } = {}) {
  const values = new Map();
  const key = (physicalRow, prop) => `${physicalRow}|${String(prop)}`;
  const held = [];

  return {
    values,
    held,
    has: (physicalRow, prop) => values.has(key(physicalRow, prop)),
    get: (physicalRow, prop) => values.get(key(physicalRow, prop)),
    write(physicalRow, prop, value) {
      values.set(key(physicalRow, prop), value);

      return true;
    },
    holdChanges(changes, source) {
      if (holdChanges) {
        held.push([changes, source]);
      }

      return holdChanges;
    },
  };
}

describe('Core value overlay', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('sends setDataAtCell writes to the overlay and leaves the source untouched', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const hot = new Handsontable(container, { data, licenseKey: 'non-commercial-and-evaluation' });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    hot.setDataAtCell(1, 0, 'X');

    expect(data[1][0]).toBe('c');
    expect(hot.getDataAtCell(1, 0)).toBe('X');
    expect(hot.getSourceDataAtCell(1, 0)).toBe('X');

    hot.destroy();
  });

  it('reads through the overlay by PHYSICAL row', () => {
    const data = [['a'], ['b'], ['c']];
    const hot = new Handsontable(container, { data, licenseKey: 'non-commercial-and-evaluation' });
    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    overlay.values.set('2|0', 'Z');
    hot.rowIndexMapper.setIndexesSequence([2, 1, 0]);

    expect(hot.getDataAtCell(0, 0)).toBe('Z');

    hot.destroy();
  });

  it('writes to the source while the overlay is suspended', () => {
    const data = [['a']];
    const hot = new Handsontable(container, { data, licenseKey: 'non-commercial-and-evaluation' });

    hot._setValueOverlay(createMapOverlay());
    hot._runWithoutValueOverlay(() => hot.setDataAtCell(0, 0, 'direct'));

    expect(data[0][0]).toBe('direct');

    hot.destroy();
  });

  it('skips afterChange when the overlay holds it back', () => {
    const afterChange = jasmine.createSpy?.() ?? jest.fn();
    const hot = new Handsontable(container, {
      data: [['a']],
      afterChange,
      licenseKey: 'non-commercial-and-evaluation',
    });
    const overlay = createMapOverlay({ holdChanges: true });

    afterChange.mockClear();
    hot._setValueOverlay(overlay);
    hot.setDataAtCell(0, 0, 'X', 'edit');

    expect(afterChange).not.toHaveBeenCalled();
    expect(overlay.held).toEqual([[[[0, 0, 'a', 'X']], 'edit']]);

    hot.destroy();
  });

  it('behaves as before once the overlay is removed', () => {
    const data = [['a']];
    const hot = new Handsontable(container, { data, licenseKey: 'non-commercial-and-evaluation' });

    hot._setValueOverlay(createMapOverlay());
    hot._setValueOverlay(null);
    hot.setDataAtCell(0, 0, 'X');

    expect(data[0][0]).toBe('X');

    hot.destroy();
  });
});
```

Replace `jasmine.createSpy?.() ?? jest.fn()` with `jest.fn()` – the line is there only to flag that this suite is Jest.

- [ ] **Step 3: Run it to see it fail**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'`
Expected: FAIL, `hot._setValueOverlay is not a function`.

- [ ] **Step 4: Implement in `core.ts`**

Near the other closure state at the top of the `Core` function (next to `let dataSource`), add:

```ts
  /**
   * The cell value layer the PendingChanges plugin registers over the data source, or `null`.
   */
  let valueOverlay: CellValueOverlay | null = null;
  /**
   * How many `_runWithoutValueOverlay()` calls are open.
   */
  let valueOverlaySuspendDepth = 0;
```

Import the type at the top: `import type { CellValueOverlay } from './dataMap/valueOverlay';`

Next to `this._getDataAtColumnForRows` add:

```ts
  /**
   * Registers the cell value layer over the data source, or removes it with `null`.
   *
   * @private
   * @param {CellValueOverlay|null} overlay The layer.
   */
  this._setValueOverlay = function(overlay: CellValueOverlay | null) {
    valueOverlay = overlay;
  };

  /**
   * Returns the cell value layer in force: `null` when none is registered or while
   * `_runWithoutValueOverlay()` runs.
   *
   * @private
   * @returns {CellValueOverlay|null}
   */
  this._getValueOverlay = function(): CellValueOverlay | null {
    return valueOverlaySuspendDepth > 0 ? null : valueOverlay;
  };

  /**
   * Runs `fn` with the cell value layer out of the way: reads and writes reach the data source.
   *
   * @private
   * @param {Function} fn The work.
   * @returns {*} What `fn` returns.
   */
  this._runWithoutValueOverlay = function<T>(fn: () => T): T {
    valueOverlaySuspendDepth += 1;

    try {
      return fn();
    } finally {
      valueOverlaySuspendDepth -= 1;
    }
  };
```

In `applyChanges()` (`core.ts`, the `instance.runHooks('afterChange', changes, source || 'edit');` line) replace that single line with:

```ts
      const changeSource = source || 'edit';
      const overlay = instance._getValueOverlay();

      if (overlay === null || !overlay.holdChanges(changes, changeSource)) {
        instance.runHooks('afterChange', changes, changeSource);
      }
```

Add the three method signatures to the typing found in Step 1.

- [ ] **Step 5: Run the test – the afterChange and lifecycle cases pass, the read/write ones still fail**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'`
Expected: "skips afterChange" and "behaves as before" PASS; the three read/write cases FAIL (no read/write hook-up yet – Task 3).

- [ ] **Step 6: Commit**

```bash
git add handsontable/src/core.ts handsontable/src/__tests__/core/valueOverlay.unit.js <typing file>
git commit -m "Add a private cell value overlay seam to Core"
```

---

### Task 3: Consult the overlay in DataMap and DataSource

**Files:**
- Modify: `handsontable/src/dataMap/dataMap.ts` (`#readCell` ~line 1238, `setAtPhysicalRow` ~line 1522)
- Modify: `handsontable/src/dataMap/dataSource.ts` (`setAtCell` ~270, `getAtPhysicalCell` ~369, `getRawAtCellByProp` ~438)

- [ ] **Step 1: DataMap write**

In `setAtPhysicalRow()`, right after the `modifyData` block (after `newValue` is final, before `const { dataDotNotation } = ...`), insert:

```ts
    const overlay = this.hot!._getValueOverlay();

    if (overlay !== null && prop !== null) {
      const committed = this.hot!._runWithoutValueOverlay(
        () => this.hot!.getSourceDataAtCell(physicalRow, this.propToCol(prop) ?? prop)
      );

      if (overlay.write(physicalRow, prop, newValue, committed)) {
        return;
      }
    }
```

Check `getSourceDataAtCell`'s column argument for a function prop: it accepts `number | string | ColumnDataGetterSetterFunction` (`core.ts` `this.getSourceDataAtCell`), so passing `prop` itself when `propToCol` returns `null` is valid. If the type checker objects to `prop` being `DataAccessorFn`, cast through the declared union – do not add `as any`.

- [ ] **Step 2: DataMap read**

At the top of `#readCell()`, before `let dataRow = ...`:

```ts
    const overlay = this.hot!._getValueOverlay();
    const hasOverlayValue = overlay !== null && !this.#namesNoColumn(prop) &&
      isUnsignedNumber(physicalRow) && overlay.has(physicalRow, prop!);
```

Then wrap the raw read so that, when `hasOverlayValue` is true, `value = overlay!.get(physicalRow, prop!)` and the source branches are skipped. The `valueGetter` and `modifyData` steps after the raw read must still run on the overlay value (a pending value is shown exactly like a committed one). Concretely: change the first `if (dataRow && !this.#namesNoColumn(prop) ...)` to `if (hasOverlayValue) { value = overlay!.get(physicalRow, prop!); } else if (dataRow && ...)`, keeping the rest of the chain.

- [ ] **Step 3: DataSource reads**

In `getAtPhysicalCell(row, column, dataRow)`, first line:

```ts
    const overlay = this.hot!._getValueOverlay();
    let result = overlay !== null && overlay.has(row, column)
      ? overlay.get(row, column)
      : this.#readFromRow(column, dataRow);
```

(replace the existing `let result = this.#readFromRow(column, dataRow);`).

In `getRawAtCellByProp(row, prop)`, first lines:

```ts
    const overlay = this.hot!._getValueOverlay();

    if (overlay !== null && overlay.has(row, prop)) {
      return overlay.get(row, prop);
    }
```

- [ ] **Step 4: DataSource write**

In `setAtCell()`, after the `modifySourceData` block (where the final value is known) and before the write into the row, insert:

```ts
    const overlay = this.hot!._getValueOverlay();

    if (overlay !== null) {
      const committed = this.hot!._runWithoutValueOverlay(
        () => this.getRawAtCellByProp(normalizedRow, column)
      );

      if (overlay.write(normalizedRow, column, finalValue, committed)) {
        return;
      }
    }
```

Name `finalValue` whatever local the method uses for the value after `modifySourceData` (read the method body first; it may reassign `value`). Note `column` here may be a visual column index when `byProp` is false: resolve it to the prop the same way the method resolves it for the write, and pass that prop to the overlay, so a `setSourceDataAtCell` write and a `setDataAtCell` write of one cell share one store key.

- [ ] **Step 5: Run the core overlay test**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'`
Expected: all 5 PASS.

- [ ] **Step 6: Run the data layer suites to catch regressions**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='dataMap|core/'`
Expected: PASS with the same count as on `develop` (record the develop count first with `git stash` if unsure).

- [ ] **Step 7: Commit**

```bash
git add handsontable/src/dataMap/dataMap.ts handsontable/src/dataMap/dataSource.ts
git commit -m "Read and write through the cell value overlay in DataMap and DataSource"
```

---

### Task 4: Plugin skeleton and registration

**Files:**
- Create: `handsontable/src/plugins/pendingChanges/{pendingChanges.ts,types.ts,index.ts,feature.json,AGENTS.md}`, `CLAUDE.md` symlink
- Modify: `handsontable/src/plugins/index.ts`, `handsontable/src/registry.ts` (only if it lists plugins explicitly – check with `grep -n "AsyncValues" handsontable/src/registry.ts`), `handsontable/src/dataMap/metaManager/metaSchema.ts`, `handsontable/src/core/settings.ts`, `handsontable/src/plugins/base/AGENTS.md`, `tests/a11y/coverage.mjs`
- Test: `handsontable/src/plugins/pendingChanges/__tests__/lifecycle.unit.js`

- [ ] **Step 1: Write the failing test**

```js
import Handsontable from '../../../base';
import { registerPlugin } from '../../registry';
import { PendingChanges } from '../pendingChanges';

registerPlugin(PendingChanges);

describe('PendingChanges lifecycle', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('is off by default', () => {
    const hot = new Handsontable(container, { data: [['a']], licenseKey: 'non-commercial-and-evaluation' });

    expect(hot.getPlugin('pendingChanges').enabled).toBe(false);
    expect(hot._getValueOverlay()).toBeNull();

    hot.destroy();
  });

  it('registers the overlay when enabled and removes it when disabled', () => {
    const hot = new Handsontable(container, {
      data: [['a']],
      pendingChanges: true,
      licenseKey: 'non-commercial-and-evaluation',
    });

    expect(hot._getValueOverlay()).not.toBeNull();

    hot.updateSettings({ pendingChanges: false });

    expect(hot._getValueOverlay()).toBeNull();

    hot.destroy();
  });

  it('reads the object settings with defaults', () => {
    const hot = new Handsontable(container, {
      data: [['a']],
      pendingChanges: { autoStart: false },
      licenseKey: 'non-commercial-and-evaluation',
    });
    const plugin = hot.getPlugin('pendingChanges');

    expect(plugin.getSetting('autoStart')).toBe(false);
    expect(plugin.getSetting('removed')).toBe('strike');
    expect(plugin.getSetting('blockCommitOnInvalid')).toBe(true);

    hot.destroy();
  });
});
```

Copy the license-key setup the neighbouring suites use (`TEST_LICENSE_KEY` from `test/helpers/licenseKey`) instead of the literal if the suite warns about the key.

- [ ] **Step 2: Run to see it fail**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/lifecycle'`
Expected: FAIL, `Cannot find module '../pendingChanges'`.

- [ ] **Step 3: `types.ts`**

```ts
import type { CellProp } from '../../dataMap/valueOverlay';

export interface PendingChangesSettings {
  /**
   * `true`: every edit is pending until `commit()`. `false`: only after `start()`.
   */
  autoStart?: boolean;
  /**
   * How a pending-removed row or column looks: struck through, or hidden.
   */
  removed?: 'strike' | 'hide';
  /**
   * `commit()` refuses while a pending cell is invalid.
   */
  blockCommitOnInvalid?: boolean;
}

export interface PendingCellChange {
  physicalRow: number;
  prop: CellProp;
  oldValue: unknown;
  newValue: unknown;
  valid: boolean;
}

export interface PendingChangeSet {
  cells: PendingCellChange[];
  insertedRows: number[];
  removedRows: number[];
  insertedColumns: number[];
  removedColumns: number[];
}
```

- [ ] **Step 4: `pendingChanges.ts` skeleton**

```ts
import { BasePlugin } from '../base';
import { Hooks } from '../../core/hooks';
import { PendingStore } from './pendingStore';
import { LICENSE } from './feature.generated';
import type { CellValueOverlay, CellProp } from '../../dataMap/valueOverlay';
import type { CellChange } from '../../core/types';

export const PLUGIN_KEY = 'pendingChanges';
export const PLUGIN_PRIORITY = 345;

Hooks.getSingleton().register('afterStartChanges');
Hooks.getSingleton().register('beforeCommitChanges');
Hooks.getSingleton().register('afterCommitChanges');
Hooks.getSingleton().register('beforeDiscardChanges');
Hooks.getSingleton().register('afterDiscardChanges');

/**
 * @plugin PendingChanges
 * @class PendingChanges
 *
 * @description
 * The `PendingChanges` plugin holds the user's edits as pending changes. The grid shows them right away,
 * but your data changes only when you call {@link PendingChanges#commit}. {@link PendingChanges#discard}
 * throws them away. While changes are pending, `afterChange` waits: it fires once, with every change, on
 * commit, and never on discard.
 *
 * @example
 * ```js
 * const hot = new Handsontable(container, { data, pendingChanges: true });
 * const pendingChanges = hot.getPlugin('pendingChanges');
 *
 * saveButton.addEventListener('click', () => pendingChanges.commit());
 * discardButton.addEventListener('click', () => pendingChanges.discard());
 * ```
 */
export class PendingChanges extends BasePlugin {
  static get PLUGIN_KEY() {
    return PLUGIN_KEY;
  }

  static get PLUGIN_PRIORITY() {
    return PLUGIN_PRIORITY;
  }

  static get LICENSE() {
    return LICENSE;
  }

  static get DEFAULT_SETTINGS() {
    return {
      autoStart: true,
      removed: 'strike',
      blockCommitOnInvalid: true,
    };
  }

  /**
   * The pending cell values.
   */
  #store = new PendingStore();
  /**
   * Whether a session is open.
   */
  #isActive = false;
  /**
   * Whether `afterStartChanges` already fired in the open session.
   */
  #hasStarted = false;
  /**
   * The `afterChange` calls held back during the session, in order.
   */
  #heldChanges: Array<{ changes: CellChange[]; source: string }> = [];
  /**
   * The overlay registered with core.
   */
  #overlay: CellValueOverlay = {
    has: (physicalRow, prop) => this.#isActive && this.#store.has(physicalRow, prop),
    get: (physicalRow, prop) => this.#store.get(physicalRow, prop),
    write: (physicalRow, prop, value, committed) => this.#onOverlayWrite(physicalRow, prop, value, committed),
    holdChanges: (changes, source) => this.#onOverlayHoldChanges(changes, source),
  };

  /**
   * @returns {boolean}
   */
  isEnabled(): boolean {
    return !!this.hot.getSettings()[PLUGIN_KEY];
  }

  enablePlugin() {
    if (this.enabled) {
      return;
    }

    this.hot._setValueOverlay(this.#overlay);
    this.#isActive = this.getSetting('autoStart') === true;
    this.addHook('afterLoadData', this.#onAfterLoadData);

    super.enablePlugin();
  }

  updatePlugin() {
    this.disablePlugin();
    this.enablePlugin();
    super.updatePlugin();
  }

  disablePlugin() {
    super.disablePlugin();

    this.hot._setValueOverlay(null);
    this.#resetSession();
  }

  destroy() {
    super.destroy();
  }

  /**
   * Drops the session state without firing anything.
   */
  #resetSession() {
    this.#store.clear();
    this.#heldChanges = [];
    this.#hasStarted = false;
    this.#isActive = false;
  }

  #onAfterLoadData = () => {
    const keepActive = this.getSetting('autoStart') === true;

    this.#resetSession();
    this.#isActive = keepActive;
  };

  /**
   * @returns {boolean} `true` when the write went into the store.
   */
  #onOverlayWrite(physicalRow: number, prop: CellProp, value: unknown, committed: unknown): boolean {
    if (!this.#isActive) {
      return false;
    }

    this.#store.set(physicalRow, prop, committed, value);

    return true;
  }

  /**
   * @returns {boolean} `true` when the `afterChange` call is held back.
   */
  #onOverlayHoldChanges(changes: CellChange[], source: string): boolean {
    if (!this.#isActive) {
      return false;
    }

    this.#heldChanges.push({ changes: changes.map(change => [...change] as CellChange), source });

    if (!this.#hasStarted && this.#store.size > 0) {
      this.#hasStarted = true;
      this.hot.runHooks('afterStartChanges');
    }

    return true;
  }
}
```

Disabling discards silently; the spec also asks for a one-time warning when there were pending changes – add it with `warn()` from `../../helpers/console` inside `disablePlugin()` when `this.#store.size > 0` before `#resetSession()`, using a module-level `let hasWarnedDisableWithChanges = false` guard. The wording: `The PendingChanges plugin was disabled with pending changes. They were discarded.`

- [ ] **Step 5: `index.ts`**

```ts
export { PLUGIN_KEY, PLUGIN_PRIORITY, PendingChanges } from './pendingChanges';
export type { PendingChangesSettings, PendingCellChange, PendingChangeSet } from './types';
```

- [ ] **Step 6: `feature.json`, then generate**

```json
{
  "schemaVersion": 1,
  "capabilities": [
    {
      "id": "feat:pending_changes",
      "kind": "plugin",
      "module": "PendingChanges",
      "name": "Pending changes",
      "description": "Holds edits as pending changes that you commit or discard at once.",
      "status": "stable",
      "licensing": "token",
      "gate": "enable",
      "tiers": [
        "professional"
      ]
    }
  ]
}
```

Before committing to `"tiers": ["professional"]`, ask Marek which tier this feature belongs to – it is a product decision, and a token is never renamed once merged. Then:

```bash
npm run generate:feature-manifest --prefix handsontable
```
Expected: `handsontable/src/plugins/pendingChanges/feature.generated.ts` is written, with `LICENSE`.

- [ ] **Step 7: Registration**

1. `handsontable/src/plugins/index.ts`: `import { PendingChanges } from './pendingChanges';`, add it to the export list and to the registered-plugins map (`pendingChanges: typeof PendingChanges;`), alphabetically, mirroring `asyncValues` at lines 1 and 65.
2. `handsontable/src/registry.ts`: if it imports plugins by name, add `PendingChanges` the same way as `AsyncValues`.
3. `metaSchema.ts`: add next to `asyncValues` a `pendingChanges: false` entry with the JSDoc block shaped like the `asyncValues` one (table of `false` / `true` / object, the three keys, `@since 19.1.0`, `@category PendingChanges`, an example). Check `@since` against `handsontable/package.json` `version` on develop.
4. `core/settings.ts`: `pendingChanges?: boolean | PendingChangesSettings;` next to `asyncValues`, and the hooks next to `afterAsyncValuesIdle`:

```ts
  afterStartChanges?: () => void;
  beforeCommitChanges?: (changes: PendingChangeSet) => void | boolean;
  afterCommitChanges?: (changes: PendingChangeSet) => void;
  beforeDiscardChanges?: (changes: PendingChangeSet) => void | boolean;
  afterDiscardChanges?: (changes: PendingChangeSet) => void;
```

with `import type { PendingChangesSettings, PendingChangeSet } from '../plugins/pendingChanges';`. Then find where hook names are listed for the public `Events` type / hook catalog (`grep -rn "afterAsyncValuesIdle" handsontable/src --include=*.ts | grep -v plugins/asyncValues`) and add the five names in every place it appears, with JSDoc in the hooks file (`@since`, `@param`, cancel semantics).
5. `plugins/base/AGENTS.md`: add `| | | 345 | pendingChanges |` between 340 and 350.
6. `tests/a11y/coverage.mjs`: open it, find the `asyncValues` entry, add `pendingChanges` the same way. Stage 1 draws nothing, so record it as "no UI of its own until stage 2 (decorations)".

- [ ] **Step 8: Knowledge file**

`handsontable/src/plugins/pendingChanges/AGENTS.md`:

```markdown
# PendingChanges plugin – a pending layer over the data source

Covers `pendingChanges.ts` (the plugin), `pendingStore.ts` (the store) and the core seam it registers
(`../../dataMap/valueOverlay.ts`). Read this before touching any of them, or the overlay checks in
`DataMap` and `DataSource`.

## What it owns and what it does not

- It owns the pending values, the session, and the `afterChange` calls it holds back. It never writes
  the data source except in `commit()`, through `Core#_runWithoutValueOverlay()`.
- It does not own reading or writing: core asks the overlay at the raw primitives (`DataMap#readCell`,
  `DataMap#setAtPhysicalRow`, `DataSource#getAtPhysicalCell`, `DataSource#getRawAtCellByProp`,
  `DataSource#setAtCell`). A new raw read or write path in core must ask it too, or that path sees
  committed values while the grid shows pending ones.

## The traps

- **Keys are physical rows.** A sort, a filter, a row move or a hidden row must not move a pending value
  to another record. Translate visual rows with `toPhysicalRow()` at the API edge only.
- **The undo journal reads through the overlay.** `writeChange()` in `core.ts` reads old and new values
  with `getRawAtCellByProp()`, so during a session it journals pending values. That is what makes an undo
  inside a session update the overlay. Do not route the journal around the overlay.
- **`afterChange` is held, the other change hooks are not.** `beforeChange` and the validators run per
  edit, so an app can still reject a single edit. `afterSetDataAtCell` and `afterSetSourceDataAtCell` still
  fire per write; only `afterChange` is the "data changed" signal apps save on.
- **A load ends the session silently.** `afterLoadData` drops the store: the data it described is gone.

## Where to look next

- `../base/AGENTS.md` for the plugin contract.
- `../undoRedo/AGENTS.md` for the journal (stage 6 merges a session into one step).
- The design: `.ai/specs/2026-12-08-pending-changes-design.md`.

## Testing

- `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges|core/valueOverlay'`
- `cd tests && npx playwright test --project=e2e-main e2e/pending-changes.spec.ts`
```

Then:

```bash
cd handsontable/src/plugins/pendingChanges && ln -s AGENTS.md CLAUDE.md && cd -
```

- [ ] **Step 9: Run the lifecycle test**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/lifecycle'`
Expected: PASS (3 tests).

- [ ] **Step 10: Run the manifest and registration suites**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='featureManifest|plugins/base|registry'`
Expected: PASS.

- [ ] **Step 11: Commit**

```bash
git add handsontable/src/plugins/pendingChanges handsontable/src/plugins/index.ts handsontable/src/registry.ts handsontable/src/dataMap/metaManager/metaSchema.ts handsontable/src/core/settings.ts handsontable/src/plugins/base/AGENTS.md tests/a11y/coverage.mjs
git commit -m "Add the PendingChanges plugin skeleton"
```

---

### Task 5: Editing goes to the pending layer

**Files:**
- Test: `handsontable/src/plugins/pendingChanges/__tests__/editing.unit.js`

No new production code is expected here – Tasks 2–4 already route the writes. This task proves it end to end through the plugin.

- [ ] **Step 1: Write the test**

```js
import Handsontable from '../../../base';
import { registerPlugin } from '../../registry';
import { PendingChanges } from '../pendingChanges';

registerPlugin(PendingChanges);

function createGrid(container, settings = {}) {
  return new Handsontable(container, {
    data: [['a', 'b'], ['c', 'd']],
    pendingChanges: true,
    licenseKey: 'non-commercial-and-evaluation',
    ...settings,
  });
}

describe('PendingChanges editing', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('shows the pending value and keeps the source data unchanged', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const hot = createGrid(container, { data });

    hot.setDataAtCell(0, 1, 'B!');

    expect(hot.getDataAtCell(0, 1)).toBe('B!');
    expect(data[0][1]).toBe('b');

    hot.destroy();
  });

  it('holds afterChange back and fires afterStartChanges once, on the first real edit', () => {
    const afterChange = jest.fn();
    const afterStartChanges = jest.fn();
    const hot = createGrid(container, { afterChange, afterStartChanges });

    afterChange.mockClear();
    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(1, 1, 'y');

    expect(afterChange).not.toHaveBeenCalled();
    expect(afterStartChanges).toHaveBeenCalledTimes(1);

    hot.destroy();
  });

  it('still runs beforeChange per edit, and an edit it cancels stays out of the store', () => {
    const hot = createGrid(container, {
      beforeChange(changes) {
        changes[0] = null;
      },
    });

    hot.setDataAtCell(0, 0, 'x');

    expect(hot.getDataAtCell(0, 0)).toBe('a');
    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);

    hot.destroy();
  });

  it('keeps a pending value on its record when the rows are reordered', () => {
    const hot = createGrid(container);

    hot.setDataAtCell(0, 0, 'x');
    hot.rowIndexMapper.setIndexesSequence([1, 0]);
    hot.render();

    expect(hot.getDataAtCell(1, 0)).toBe('x');
    expect(hot.getDataAtCell(0, 0)).toBe('c');

    hot.destroy();
  });

  it('writes straight to the source while autoStart is false and no session is open', () => {
    const data = [['a']];
    const hot = createGrid(container, { data, pendingChanges: { autoStart: false } });

    hot.setDataAtCell(0, 0, 'x');

    expect(data[0][0]).toBe('x');

    hot.destroy();
  });
});
```

`hasChanges()` comes in Task 7; until then that one case fails. Write it now anyway.

- [ ] **Step 2: Run**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/editing'`
Expected: all PASS except the `beforeChange` case (`hasChanges is not a function`).

- [ ] **Step 3: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/__tests__/editing.unit.js
git commit -m "Cover PendingChanges editing through the overlay"
```

---

### Task 6: `start()`, `isActive()`, `commit()`, `discard()`

**Files:**
- Modify: `handsontable/src/plugins/pendingChanges/pendingChanges.ts`
- Test: `handsontable/src/plugins/pendingChanges/__tests__/commitDiscard.unit.js`

- [ ] **Step 1: Write the failing test**

```js
import Handsontable from '../../../base';
import { registerPlugin } from '../../registry';
import { PendingChanges } from '../pendingChanges';

registerPlugin(PendingChanges);

describe('PendingChanges commit and discard', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  function createGrid(settings = {}) {
    return new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd']],
      pendingChanges: true,
      licenseKey: 'non-commercial-and-evaluation',
      ...settings,
    });
  }

  it('commit() writes every pending value to the source and fires afterChange once', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const afterChange = jest.fn();
    const hot = createGrid({ data, afterChange });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(1, 1, 'y');
    afterChange.mockClear();

    expect(plugin.commit()).toBe(true);
    expect(data).toEqual([['x', 'b'], ['c', 'y']]);
    expect(afterChange).toHaveBeenCalledTimes(1);
    expect(afterChange).toHaveBeenCalledWith(
      [[0, 0, 'a', 'x'], [1, 1, 'd', 'y']],
      'pendingChanges.commit',
    );

    hot.destroy();
  });

  it('commit() reports a cell edited twice once, from its committed to its last value', () => {
    const afterChange = jest.fn();
    const hot = createGrid({ afterChange });

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 'z');
    afterChange.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'a', 'z']], 'pendingChanges.commit');

    hot.destroy();
  });

  it('commit() runs beforeCommitChanges and afterCommitChanges, and a false return cancels', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const beforeCommitChanges = jest.fn(() => false);
    const afterCommitChanges = jest.fn();
    const hot = createGrid({ data, beforeCommitChanges, afterCommitChanges });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');

    expect(plugin.commit()).toBe(false);
    expect(data[0][0]).toBe('a');
    expect(hot.getDataAtCell(0, 0)).toBe('x');
    expect(afterCommitChanges).not.toHaveBeenCalled();
    expect(beforeCommitChanges.mock.calls[0][0].cells).toEqual([
      { physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'x', valid: true },
    ]);

    hot.destroy();
  });

  it('commit() with nothing pending returns false and fires nothing', () => {
    const beforeCommitChanges = jest.fn();
    const hot = createGrid({ beforeCommitChanges });

    expect(hot.getPlugin('pendingChanges').commit()).toBe(false);
    expect(beforeCommitChanges).not.toHaveBeenCalled();

    hot.destroy();
  });

  it('discard() restores the display, leaves the source alone and fires no afterChange', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const afterChange = jest.fn();
    const afterDiscardChanges = jest.fn();
    const hot = createGrid({ data, afterChange, afterDiscardChanges });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');
    afterChange.mockClear();

    expect(plugin.discard()).toBe(true);
    expect(hot.getDataAtCell(0, 0)).toBe('a');
    expect(data[0][0]).toBe('a');
    expect(afterChange).not.toHaveBeenCalled();
    expect(afterDiscardChanges).toHaveBeenCalledTimes(1);

    hot.destroy();
  });

  it('beforeDiscardChanges returning false keeps the changes', () => {
    const hot = createGrid({ beforeDiscardChanges: () => false });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');

    expect(plugin.discard()).toBe(false);
    expect(hot.getDataAtCell(0, 0)).toBe('x');

    hot.destroy();
  });

  it('with autoStart, a new session opens right after commit', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const hot = createGrid({ data });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.setDataAtCell(0, 1, 'y');

    expect(plugin.isActive()).toBe(true);
    expect(data[0][1]).toBe('b');

    hot.destroy();
  });

  it('without autoStart, start() opens a session and commit() closes it', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const hot = createGrid({ data, pendingChanges: { autoStart: false } });
    const plugin = hot.getPlugin('pendingChanges');

    expect(plugin.isActive()).toBe(false);

    plugin.start();
    hot.setDataAtCell(0, 0, 'x');

    expect(data[0][0]).toBe('a');

    plugin.commit();

    expect(plugin.isActive()).toBe(false);
    expect(data[0][0]).toBe('x');

    hot.setDataAtCell(0, 1, 'direct');

    expect(data[0][1]).toBe('direct');

    hot.destroy();
  });

  it('afterStartChanges fires again in the next session', () => {
    const afterStartChanges = jest.fn();
    const hot = createGrid({ afterStartChanges });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.setDataAtCell(0, 0, 'y');

    expect(afterStartChanges).toHaveBeenCalledTimes(2);

    hot.destroy();
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/commitDiscard'`
Expected: FAIL, `plugin.commit is not a function`.

- [ ] **Step 3: Implement**

Add to `PendingChanges` (public methods above the private listeners):

```ts
  /**
   * Opens a session. Edits made from now on are pending until {@link PendingChanges#commit} or
   * {@link PendingChanges#discard}. With `autoStart: true` a session is always open, and this does nothing.
   *
   * @since 19.1.0
   */
  start(): void {
    this.#isActive = true;
  }

  /**
   * @since 19.1.0
   * @returns {boolean} `true` while a session is open.
   */
  isActive(): boolean {
    return this.#isActive;
  }

  /**
   * Writes every pending change to the data source, then fires `afterChange` once with all of them.
   *
   * @since 19.1.0
   * @fires Hooks#beforeCommitChanges
   * @fires Hooks#afterChange
   * @fires Hooks#afterCommitChanges
   * @returns {boolean} `false` when nothing is pending or `beforeCommitChanges` returned `false`.
   */
  commit(): boolean {
    if (this.#store.size === 0) {
      return false;
    }

    const changeSet = this.getChanges();

    if (this.hot.runHooks('beforeCommitChanges', changeSet) === false) {
      return false;
    }

    const changes = this.#toCommittedChanges(changeSet);

    this.runOperation('commitChanges', () => {
      this.hot._runWithoutValueOverlay(() => {
        this.hot.setSourceDataAtCell(
          changeSet.cells.map(({ physicalRow, prop, newValue }) => [physicalRow, prop, newValue]),
          undefined,
          undefined,
          'pendingChanges.commit',
        );
      });
    });

    this.#closeSession();
    this.hot.render();

    if (changes.length > 0) {
      this.hot.runHooks('afterChange', changes, 'pendingChanges.commit');
    }

    this.hot.runHooks('afterCommitChanges', changeSet);

    return true;
  }

  /**
   * Throws every pending change away. The grid shows the data source again; no change hook fires.
   *
   * @since 19.1.0
   * @fires Hooks#beforeDiscardChanges
   * @fires Hooks#afterDiscardChanges
   * @returns {boolean} `false` when nothing is pending or `beforeDiscardChanges` returned `false`.
   */
  discard(): boolean {
    if (this.#store.size === 0) {
      return false;
    }

    const changeSet = this.getChanges();

    if (this.hot.runHooks('beforeDiscardChanges', changeSet) === false) {
      return false;
    }

    this.#closeSession();
    this.hot.render();
    this.hot.runHooks('afterDiscardChanges', changeSet);

    return true;
  }
```

Private helpers:

```ts
  /**
   * Ends the session: drops the store and the held calls, and opens a new session when `autoStart` is on.
   */
  #closeSession() {
    this.#resetSession();
    this.#isActive = this.getSetting('autoStart') === true;
  }

  /**
   * Turns the change set into `afterChange` tuples `[visualRow, prop, oldValue, newValue]`, one per cell,
   * skipping a cell whose record has no visual row now (trimmed).
   */
  #toCommittedChanges(changeSet: PendingChangeSet): CellChange[] {
    return changeSet.cells.reduce<CellChange[]>((changes, cell) => {
      const visualRow = this.hot.toVisualRow(cell.physicalRow);

      if (visualRow !== null) {
        changes.push([visualRow, cell.prop, cell.oldValue, cell.newValue] as CellChange);
      }

      return changes;
    }, []);
  }
```

Two things to check while implementing, both against the real signatures:
1. `setSourceDataAtCell`'s array form: confirm the tuple order (`[row, column, value]`, physical row) and the position of the `source` argument (`grep -n "this.setSourceDataAtCell = function" -A30 handsontable/src/core.ts`). A function prop must be accepted as the column; if it is not, write those cells one by one through `setSourceDataAtCell(row, prop, value, source)`.
2. `afterChange` reports `prop` for object data and the visual column index for array data in what core passes today – compare with a plain `setDataAtCell` on the same grid and match it. The test's `[0, 0, 'a', 'x']` is array data, where the prop is the index.

`getChanges()` is used here before Task 7 defines it; implement Task 7's `getChanges()` in the same edit, or reorder the tasks.

- [ ] **Step 4: Run**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/commitDiscard'`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "Add start, commit and discard to PendingChanges"
```

---

### Task 7: Reading pending state

**Files:**
- Modify: `handsontable/src/plugins/pendingChanges/pendingChanges.ts`
- Test: `handsontable/src/plugins/pendingChanges/__tests__/readState.unit.js`

- [ ] **Step 1: Write the failing test**

```js
import Handsontable from '../../../base';
import { registerPlugin } from '../../registry';
import { PendingChanges } from '../pendingChanges';

registerPlugin(PendingChanges);

describe('PendingChanges read state', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    hot = new Handsontable(container, {
      data: [{ id: 1, name: 'Ann' }, { id: 2, name: 'Bob' }],
      columns: [{ data: 'id' }, { data: 'name' }],
      pendingChanges: true,
      licenseKey: 'non-commercial-and-evaluation',
    });
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  it('hasChanges() and isCellChanged() follow the edits', () => {
    const plugin = hot.getPlugin('pendingChanges');

    expect(plugin.hasChanges()).toBe(false);

    hot.setDataAtCell(1, 1, 'Bobby');

    expect(plugin.hasChanges()).toBe(true);
    expect(plugin.isCellChanged(1, 1)).toBe(true);
    expect(plugin.isCellChanged(0, 1)).toBe(false);
  });

  it('isCellChanged() and getCommittedDataAtCell() take visual indexes', () => {
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 1, 'Bobby');
    hot.rowIndexMapper.setIndexesSequence([1, 0]);

    expect(plugin.isCellChanged(0, 1)).toBe(true);
    expect(plugin.getCommittedDataAtCell(0, 1)).toBe('Bob');
    expect(hot.getDataAtCell(0, 1)).toBe('Bobby');
  });

  it('getChanges() lists cells by physical row and prop, detached', () => {
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 1, 'Bobby');
    hot.setDataAtCell(0, 0, 10);

    const changes = plugin.getChanges();

    expect(changes).toEqual({
      cells: [
        { physicalRow: 0, prop: 'id', oldValue: 1, newValue: 10, valid: true },
        { physicalRow: 1, prop: 'name', oldValue: 'Bob', newValue: 'Bobby', valid: true },
      ],
      insertedRows: [],
      removedRows: [],
      insertedColumns: [],
      removedColumns: [],
    });

    changes.cells.length = 0;

    expect(plugin.getChanges().cells.length).toBe(2);
  });

  it('typing the old value back removes the change', () => {
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 1, 'Annie');
    hot.setDataAtCell(0, 1, 'Ann');

    expect(plugin.hasChanges()).toBe(false);
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/readState'`
Expected: FAIL, `plugin.hasChanges is not a function`.

- [ ] **Step 3: Implement**

```ts
  /**
   * @since 19.1.0
   * @returns {boolean} `true` when anything is pending.
   */
  hasChanges(): boolean {
    return this.#store.size > 0;
  }

  /**
   * Returns the pending changes: cells by physical row and column property, and (from a later
   * release stage) the inserted and removed rows and columns. A detached copy.
   *
   * @since 19.1.0
   * @returns {PendingChangeSet}
   */
  getChanges(): PendingChangeSet {
    return {
      cells: this.#store.entries().map(entry => ({ ...entry, valid: this.#isEntryValid(entry) })),
      insertedRows: [],
      removedRows: [],
      insertedColumns: [],
      removedColumns: [],
    };
  }

  /**
   * @since 19.1.0
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {boolean} `true` when the cell holds a pending value.
   */
  isCellChanged(row: number, column: number): boolean {
    const address = this.#toAddress(row, column);

    return address !== null && this.#store.has(address.physicalRow, address.prop);
  }

  /**
   * Returns the value the data source holds for a cell, ignoring the pending value.
   *
   * @since 19.1.0
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {*}
   */
  getCommittedDataAtCell(row: number, column: number): unknown {
    return this.hot._runWithoutValueOverlay(() => this.hot.getDataAtCell(row, column));
  }
```

Private:

```ts
  /**
   * Resolves a visual cell to its store address, or `null` when either index has no physical one.
   */
  #toAddress(row: number, column: number): { physicalRow: number; prop: CellProp } | null {
    const physicalRow = this.hot.toPhysicalRow(row);
    const prop = this.hot.colToProp(column);

    if (physicalRow === null || prop === null || prop === undefined) {
      return null;
    }

    return { physicalRow, prop: prop as CellProp };
  }

  /**
   * Reads the `valid` flag of a pending cell. A cell with no visual position, or never validated, counts as valid.
   */
  #isEntryValid(entry: PendingCellEntry): boolean {
    const visualRow = this.hot.toVisualRow(entry.physicalRow);
    const visualColumn = this.hot.propToCol(entry.prop as string | number);

    if (visualRow === null || typeof visualColumn !== 'number') {
      return true;
    }

    return this.hot.getCellMetaTransient(visualRow, visualColumn).valid !== false;
  }
```

Import `PendingChangeSet` from `./types` and `PendingCellEntry` from `./pendingStore`. Check `getCellMetaTransient`'s exact name and signature (`grep -n "this.getCellMetaTransient = function" handsontable/src/core.ts`); the root `AGENTS.md` names it as the read-only form.

- [ ] **Step 4: Run all plugin tests**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges|core/valueOverlay'`
Expected: PASS, the `beforeChange` case of Task 5 included.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "Add hasChanges, getChanges, isCellChanged and getCommittedDataAtCell"
```

---

### Task 8: Type tests and Playwright E2E

**Files:**
- Create: `handsontable/src/plugins/pendingChanges/__tests__/pendingChanges.types.ts`
- Create: `tests/e2e/pending-changes.spec.ts` (+ a demo page if the suite needs one)

- [ ] **Step 1: Type test** – load the `handsontable-unit-testing` skill for the pattern (no `declare`, real assignments, ESM + UMD). Copy `handsontable/src/plugins/viewState/__tests__/viewState.types.ts`, then pin: `pendingChanges: true`, `pendingChanges: { autoStart: false, removed: 'hide', blockCommitOnInvalid: false }`, each of the five hooks with its argument type, and `const ok: boolean = hot.getPlugin('pendingChanges').commit();`.

- [ ] **Step 2: Run the type check**

Run: `npm run build:types --prefix handsontable` then the repo's type-test command (find it with `grep -n "types" handsontable/package.json`).
Expected: no errors.

- [ ] **Step 3: Playwright spec** – load the `handsontable-playwright-e2e` skill first, then write `tests/e2e/pending-changes.spec.ts` covering, through real keyboard input on a cell:
  1. Type into a cell + Enter → cell shows the new value; `afterChange` counter on the page stays 0.
  2. Call `commit()` → counter becomes 1; the page's data array holds the value.
  3. Edit again, call `discard()` → cell shows the committed value; counter unchanged.
  Use the suite's existing page-object and demo conventions; do not invent a new harness.

- [ ] **Step 4: Run**

```bash
npm run build --prefix handsontable
cd tests && npx playwright test --project=e2e-main e2e/pending-changes.spec.ts
```
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/__tests__/pendingChanges.types.ts tests/e2e/pending-changes.spec.ts
git commit -m "Add type tests and E2E for PendingChanges stage 1"
```

---

### Task 9: Lint, full unit run, spec update

- [ ] **Step 1: Lint**

Run: `npm run lint --prefix handsontable`
Expected: no errors. Fix cognitive-complexity warnings by extracting helpers, never by disabling the rule.

- [ ] **Step 2: Full unit suite**

Run: `npm run test:unit --prefix handsontable`
Expected: PASS. Any failure in `dataMap`, `core`, `undoRedo` or `formulas` points at the overlay checks; read the failing test before changing either side (`test-writing-discipline` skill: the code is wrong by default).

- [ ] **Step 3: Update the spec**

In `.ai/specs/2026-12-08-pending-changes-design.md`, section "Core change 1", replace "value overlay in DataMap" with the five primitives listed in this plan's Architecture line, and add the `applyChanges()` `afterChange` check.

- [ ] **Step 4: Commit**

```bash
git add .ai/specs/2026-12-08-pending-changes-design.md
git commit -m "Update PendingChanges spec with the overlay primitives"
```

---

## Out of this stage (next plans)

- Stage 2: decorations (`htPendingCell`), theme tokens, a11y description and announcements.
- Stage 3: committed reads in ColumnSorting/MultiColumnSorting, Filters, ColumnSummary (`_runWithoutValueOverlay` at their read sites).
- Stage 4: `blockCommitOnInvalid`, `'pendingChanges.bypass'` source.
- Stage 5: rows and columns (store remap on insert/remove, both `removed` modes).
- Stage 6: undo/redo – merge a committed session into one step, drop a discarded one.
- Stage 7: Formulas.
- Stage 8: docs guide, API reference, changelog, wrapper prop types, `dataProvider` conflict registration.

Known gap left open by this stage on purpose: with UndoRedo enabled, `commit()` records its own step on top of the per-edit steps; undoing it re-enters the overlay. Stage 6 owns that, and no stage-1 test enables UndoRedo.
