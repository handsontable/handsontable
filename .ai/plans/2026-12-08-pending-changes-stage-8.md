# PendingChanges – Stage 8 Implementation Plan (docs, API reference, wrappers, changelog, the `dataProvider` conflict, "Restore row", PR preparation)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The feature is ready to open as a pull request. A user can read one guide that covers the whole plugin, find the plugin, the option and the five hooks in the API reference, and use the option and the hooks from React, Angular and Vue with pinned behavior. A grid with `dataProvider` refuses the plugin with a warning. A row or column marked for removal can be brought back from the context menu or the API. The changelog entry and the PR description are drafted, and the PR is **not** opened.

**Architecture:** Almost no new runtime code. One `registerConflict()` line, one unmark path over stage 5's flag maps (`restoreRows()` / `restoreColumns()` plus two context menu entries through `registerMenuEntries()`), and JSDoc. Everything else is docs content (`docs/content/guides/data-management/pending-changes/`), docs tooling registration (`jsdoc-convert`), wrapper tests, and text prepared for the PR.

**Tech Stack:** TypeScript, Jest (jsdom) unit tests, Playwright E2E, Astro Starlight docs (Node 22), `jsdoc-to-markdown`, React / Angular / Vue wrapper Jest suites.

**Spec:** `.ai/specs/2026-12-08-pending-changes-design.md` ("Public API", "Interactions", "Implementation stages" item 8). Earlier plans: `.ai/plans/2026-12-08-pending-changes-stage-1.md` to `-stage-5.md`. Plugin knowledge file: `handsontable/src/plugins/pendingChanges/AGENTS.md`.

**Branch and ticket:** `feature/DEV-4370_Pending-Changes`, ClickUp DEV-4370. Every commit subject starts with `DEV-4370: `. **Local only: never push, never run `gh pr create`.**

**Prerequisite:** stages 5, 6 and 7 are committed (`git log --oneline -30` shows their knowledge-file commits). Tasks 1, 3, 4 and 9 need only stage 4. Task 2 needs stage 5. Tasks 5 to 8 describe the behavior of stages 5 to 7, so write them last.

**Skills to load, per task:** `handsontable-plugin-dev` and `handsontable-unit-testing` (Tasks 1, 2), `handsontable-a11y` and `i18n-translations` (Tasks 2, 12), `react-wrapper-dev`, `angular-wrapper-dev`, `vue-wrapper-dev` (Task 3), `writing-docs-pages`, `creating-docs-examples`, `writing:brand-voice` (Tasks 5 to 8), `changelog-creation` (Task 10), `pr-creation` and `writing:pr-description-writing` (Task 11).

---

## Decisions (settled here, each with its reasoning)

### 1. `dataProvider` is a hard conflict, and it blocks on the setting, not on a complete configuration

`registerConflict('pendingChanges', ['dataProvider'])` at module scope in `pendingChanges.ts`, where a reader of the plugin finds it (`base/AGENTS.md`, "Hard conflicts"). The check is `!!settings.dataProvider`, so an incomplete `dataProvider` object (one that does not make `hasExternalDataSource` answer `true`) blocks the plugin too.

Why a hard conflict: a data provider writes each change to the server when it is made (`onRowsUpdate` per edit), and loads rows through `fetchRows`, which ends a session silently (`afterLoadData`). Holding edits in a layer the provider never sees cannot be made to work without the provider support the spec leaves to a later PR ("one `onRowsUpdate` per commit").

Why the setting and not the complete configuration: the conflict registry checks a setting key and has no predicate. A softer rule ("only when the configuration is complete") would have to live in the plugin's own `isEnabled()`, and a user who is half-way through wiring `dataProvider` would see the plugin switch off the moment the last callback is added. One rule, stated in the warning and in the guide, is easier to reason about.

The two sites behave differently (`base/AGENTS.md`): at init the plugin is not enabled and `getSettings().pendingChanges` reads `false`; on `updateSettings({ dataProvider })` the running plugin is disabled, which drops the pending changes with the existing "disabled with pending changes" warning. Both are tested.

### 2. The `hasExternalDataSource` skip in `#reapplyCommittedViews()` stays

Checked: it is not dead after Decision 1. `hasExternalDataSource` is a public hook (`@since 17.1.0`), and an application can answer it itself for a grid it filters and sorts on its own server without the DataProvider plugin. `__tests__/committedViews.unit.js` ("re-applies nothing while a data provider backs the grid") does exactly that with `hot.addHook('hasExternalDataSource', () => true)`, and it stays green. Only the wording changes: the comment and the knowledge file say "a grid whose `hasExternalDataSource` listener answers `true`", not "a data provider".

### 3. The wrappers need no source change, only tests

Checked in each wrapper:

| Wrapper | How an option reaches core | How a hook reaches core |
|---|---|---|
| React | prop types derive from `GridSettings` (`RemoveIndexSignature<GridSettings>`), `SettingsMapper.getSettings()` forwards every prop | the same: hooks are `GridSettings` keys, already typed in `core/settings.ts` |
| Vue 3 | `propFactory()` builds the schema from `Handsontable.DefaultSettings` (`pendingChanges: false` is in `metaSchema.ts`) | `Handsontable.hooks.getRegistered()` (the five hooks are in `core/hooks/constants.ts`) |
| Angular | the `settings` input is `GridSettings` | `AVAILABLE_HOOKS_SET` in `hot-settings-resolver.service.ts` is built from `getRegistered()`, so a hook in `settings` runs inside the Angular zone |

Nothing lists options or hooks by hand, so no list needs a new line. The presence gate asks for a wrapper test only when wrapper source changes; the tests are added anyway, because the plugin's `updatePlugin()` exists for the wrappers (they send the option again on every render) and nothing in a wrapper suite proves a re-render keeps the user's edits.

### 4. One guide page, in "Data management", right after "Saving data"

- Path `docs/content/guides/data-management/pending-changes/pending-changes.md`, permalink `/pending-changes`, `category: Data management`, `type: how-to`, `menuTag: new`, `addedIn` equal to the plugin's `@since`.
- Sidebar: `dataManagementItems` in `docs/content/guides/sidebar.js`, the line after `saving-data`. A reader who has learned to save on every `afterChange` meets the alternative next.
- Title "Pending changes" (the option and the plugin name). "Batch editing" is AG Grid's name and the term people search for, so it goes in `tags`, the description and the migration section, not in the title.
- The "Migrating from AG Grid Batch Editing" table is the last section of the same page. A page of its own under `upgrade-and-migration/` would sit among version migrations, and the table is twelve rows.
- Four executed examples, each in JavaScript, TypeScript, React, Angular and Vue; the rest of the content is code-only snippets. Twenty more example files (five per extra example) for sections that need three lines of code would cost review time and visual-check time for nothing.
- The "Saving data" page gets one sentence and a link.

### 5. "Restore row" / "Restore column" belongs here, with an API under it

Stage 5 left it as open question 2. It goes in this stage because the guide's "Rows and columns" section otherwise has to tell a mouse user "press undo, or discard everything" to take back one removal, and it is cheap: the marks are flags in index maps, and undo already restores them through the snapshot, so unmarking is the same write in the other direction.

- **API:** `restoreRows(rows: number[]): boolean` and `restoreColumns(columns: number[]): boolean`, **physical** indexes, the ones `getChanges().removedRows` / `.removedColumns` report, so `plugin.restoreRows(plugin.getChanges().removedRows)` restores everything. `true` when at least one index was unmarked. Each call is one undoable operation.
- **Menu:** keys `pending_changes_restore_row` and `pending_changes_restore_column`, through `registerMenuEntries()` with `contextMenu: {}` (in the defaults, as HiddenRows' `hidden_rows_show` is). Each is `hidden()` unless the selection touches a marked row (or column). Not in the dropdown menu: a new dropdown entry in the defaults is a visible change for every `dropdownMenu: true` grid (`utils/menu/AGENTS.md`).
- **`removed: 'hide'`:** a hidden row cannot be selected, so the item never shows there. The API is the way; the guide says so.
- **A row both inserted and marked** (stage 5, Decision 3) loses its `REMOVED` flag and is an inserted row again.
- No announcement, as a mark has none. The "marked for removal" description and `aria-readonly` leave with the mark.

### 6. The changelog entry is one file, written after the PR exists

The file name is the PR number (`changelog-creation`), and the PR is not open. Prepared now: the title text and the exact command with a `<PR>` placeholder (Task 10). One entry, `type: added`, `framework: none`; the ColumnSummary fix of stage 5 Task 7 folds into it only if it is user-visible on develop without the plugin (it is a bug any `beforeRemoveRow` veto hits), as a second sentence of the same title.

### 7. The axe page and the screen reader entries are the last task, BLOCKED

Stage 2 Task 10 as it was written, plus the two entries `tests/screenreader/coverage.mjs` then needs. Blocked until the designer settles the contrast table in `AGENTS.md` ("Before release"): the scan would report `color-contrast` on the pending background today, and a contrast finding is the PR's to fix, never a baseline entry.

---

## Accessibility plan (Task 2, the only new UI)

- Surface: two context menu items. No new element type, dialog or control.
- Pattern: the shared menu library renders them as `menuitem`; nothing to add.
- Names: `PENDING_CHANGES_CONTEXTMENU_RESTORE_ROW` (`['Restore row', 'Restore rows']`) and `PENDING_CHANGES_CONTEXTMENU_RESTORE_COLUMN` (`['Restore column', 'Restore columns']`), plural by the number of marked rows in the selection, in `i18n/constants.ts` and all 22 language files (machine translations, added to the native-review list).
- Keyboard: the menu's own (arrows, Enter, Escape). Focus returns to the grid when the command runs, as for every menu command.
- State after the command: the cells lose `htPendingRemoved`, the strike line, the "marked for removal" description part and `aria-readonly`.
- Announcement: none (Decision 5).
- Theme: no token.
- Proof: unit `restoreStructure.unit.js`; E2E in `tests/e2e/pending-changes-structure.spec.ts` (open the menu with the keyboard on a marked row, run the item, read the cell's accessible description).

---

## Assumptions to verify (guessed while planning; check before relying on them)

1. **Stage 5 landed with the names its plan uses:** `StructureState` (with `flagsOf()`, `addFlag()`, `invalidate()`, the `REMOVED` flag and the two maps per axis), the plugin fields `#structure` and `#removedMode`, and `#refreshMarkedMeta()`. Read `pendingChanges.ts` and the structure file first; if a name differs, use the real one. Task 2's code is written against the plan.
2. **`runOperation()` records an undo step for a change that touches only index maps** (stage 5, Assumption 3, proved by its Task 11). If stage 5 found it does not, `restoreRows()` follows whatever stage 5 did for a mark.
3. **`registerMenuEntries()` entries with `hidden()` returning `true` leave no stray separator.** HiddenRows relies on the same thing. Task 2, Step 6 counts the separators.
4. **`isHardConflictBlocked()` is all the plugin needs.** `asyncValues.ts` registers its conflict with one module-scope line and no check in `enablePlugin()`; confirm with `grep -n "isHardConflictBlocked" handsontable/src/plugins/asyncValues/asyncValues.ts handsontable/src/plugins/base/base.ts` and copy that shape.
5. **The conflict warning names both keys.** Task 1 asserts `stringContaining('pendingChanges')` and `stringContaining('dataProvider')`; read the text in `base.ts` (`getHardConflict` / `isHardConflictBlocked`) and tighten the assertion to it.
6. **`TEST_LICENSE_KEY` covers the `professional` tier**, so the license gate does not keep the plugin off in the wrapper suites (the core suite already runs with it).
7. **`addedIn: "19.1.0"` passes `docs:validate-added-in`.** The validator allows the next major, minor and patch after the newest released version. Read the plugin's `@since` and run the validator (Task 5, Step 5); if the release train moved, change `@since` and `addedIn` together.
8. **ts-jest reports type errors in the React wrapper specs** (`test-tsconfig.json`, diagnostics on), so a spec that passes `pendingChanges` and `afterCommitChanges` as props is also the type check. If diagnostics are off, add the props to an existing type-checked file instead.
9. **AG Grid's names.** The mapping table uses `startBatchEdit()`, `commitBatchEdit()`, `cancelBatchEdit()`, `isBatchEditing()`, the events `batchEditingStarted` and `batchEditingStopped`, and the classes `ag-cell-batch-edit` and `ag-row-batch-edit`. Check each against the AG Grid 34 "Batch Editing" page before the guide is committed; fix the table, never guess.
10. **`npm run docs:api` needs `handsontable/tmp`** (`pathToSource` in `docs/scripts/jsdoc-convert/configuration.mjs`), built by `npm run build:types --prefix handsontable`.
11. **`docs:validate-api-guide-links` fails today**, because `pendingChanges` is a plugin directory that is in neither `apiGuideLinks` nor `unmappedPlugins`. Task 4, Step 1 uses it as the failing check. If it passes, read why before going on.
12. **The docs dev server renders all four framework variants locally** (`npm --prefix docs run dev`, Node 22). A variant nobody opened counts as untested (`creating-docs-examples`).

---

## File map

| File | Change |
|---|---|
| `handsontable/src/plugins/pendingChanges/pendingChanges.ts` | `registerConflict()`; `restoreRows()`, `restoreColumns()`, the menu entries; JSDoc for the API page |
| `handsontable/src/plugins/pendingChanges/structureState.ts` (stage 5's file) | `removeFlag()` |
| `handsontable/src/plugins/pendingChanges/contextMenuItem/restoreRow.ts`, `restoreColumn.ts` (create) | the two entries |
| `handsontable/src/i18n/constants.ts`, `handsontable/src/i18n/languages/*.ts` (22) | two menu phrases |
| `handsontable/src/plugins/pendingChanges/__tests__/dataProviderConflict.unit.js` (create) | the conflict |
| `handsontable/src/plugins/pendingChanges/__tests__/restoreStructure.unit.js` (create) | the unmark API and the menu entries |
| `handsontable/src/plugins/pendingChanges/__tests__/pendingChanges.types.ts` | the two methods |
| `tests/e2e/pending-changes-structure.spec.ts` | the menu flow |
| `handsontable/src/core/hooks/constants.ts`, `handsontable/src/dataMap/metaManager/metaSchema.ts` | JSDoc completeness (examples, the option table) |
| `wrappers/react-wrapper/test/pendingChanges.spec.tsx` (create) | React |
| `wrappers/vue3/test/pendingChanges.spec.ts` (create), `wrappers/vue3/test/types/vue3.types.ts` | Vue |
| `wrappers/angular-wrapper/projects/hot-table/src/lib/hot-table-pending-changes.spec.ts` (create) | Angular |
| `docs/scripts/jsdoc-convert/configuration.mjs` | the `PendingChanges.md` SEO entry |
| `docs/scripts/jsdoc-convert/apiGuideLinks.mjs` | `'pendingChanges.md'` → the guide |
| `docs/content/api/sidebar.js`, `docs/content/api/plugins.md` | the plugin page in the API navigation and the plugin list |
| `docs/content/guides/sidebar.js` | the guide, after `saving-data` |
| `docs/content/guides/data-management/pending-changes/pending-changes.md` (create) | the guide |
| `docs/content/guides/data-management/pending-changes/{javascript,react,angular,vue}/example1…4.*` (create) | the examples |
| `docs/content/guides/getting-started/saving-data/saving-data.md` | one sentence and a link |
| the server-side data guide (find it: `grep -rl "dataProvider" docs/content/guides --include=*.md`) | the conflict, one sentence |
| `handsontable/src/plugins/pendingChanges/AGENTS.md`, `.ai/specs/2026-12-08-pending-changes-design.md` | what this stage changed |
| `tests/a11y/pages.mjs`, `tests/a11y/coverage.mjs`, `tests/screenreader/coverage.mjs` | Task 12 (BLOCKED) |
| `.changelogs/<PR>.json` | Task 10, after the PR exists |

---

### Task 0: Environment and baseline

- [ ] **Step 1: The branch and the prerequisite**

```bash
git branch --show-current
git log --oneline -30
git status --short
```
Expected: `feature/DEV-4370_Pending-Changes`, the stage 5 to 7 commits, a clean tree (or only files another agent owns; do not touch them).

- [ ] **Step 2: The baseline is green**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges'
npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'
```
Expected: PASS. A red baseline is somebody else's stage: stop and report.

- [ ] **Step 3: Node for the docs**

```bash
node --version
```
Expected: v22 for every `docs/` command (`docs/AGENTS.md`).

---

### Task 1: The `dataProvider` conflict

**Files:** `pendingChanges.ts`, `__tests__/dataProviderConflict.unit.js` (create), `__tests__/committedViews.unit.js` (a test name).

- [ ] **Step 1: The failing test** – create `handsontable/src/plugins/pendingChanges/__tests__/dataProviderConflict.unit.js`:

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

/**
 * A `dataProvider` setting. The conflict reads the setting, so the DataProvider plugin itself stays
 * unregistered here and nothing is fetched.
 */
const DATA_PROVIDER = { rowId: 'id' };

describe('PendingChanges and dataProvider', () => {
  let container;
  let warn;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
    container.remove();
  });

  it('stays off, with a warning, on a grid created with `dataProvider`', () => {
    const hot = new Handsontable(container, {
      data: [['a']],
      pendingChanges: true,
      dataProvider: DATA_PROVIDER,
      licenseKey: TEST_LICENSE_KEY,
    });

    expect(hot.getPlugin('pendingChanges').enabled).toBe(false);
    expect(hot._getValueOverlay()).toBeNull();
    // A block at init rewrites the option (`base/AGENTS.md`, "Hard conflicts").
    expect(hot.getSettings().pendingChanges).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('pendingChanges'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('dataProvider'));

    hot.destroy();
  });

  it('writes an edit straight to the data source on such a grid', () => {
    const afterChange = jest.fn();
    const data = [['a']];
    const hot = new Handsontable(container, {
      data,
      pendingChanges: true,
      dataProvider: DATA_PROVIDER,
      afterChange,
      licenseKey: TEST_LICENSE_KEY,
    });

    afterChange.mockClear();
    hot.setDataAtCell(0, 0, 'b');

    expect(data[0][0]).toBe('b');
    expect(afterChange).toHaveBeenCalledTimes(1);

    hot.destroy();
  });

  it('is switched off, and drops the pending changes, when `dataProvider` is set later', () => {
    const data = [['a']];
    const hot = new Handsontable(container, { data, pendingChanges: true, licenseKey: TEST_LICENSE_KEY });

    hot.setDataAtCell(0, 0, 'b');
    hot.updateSettings({ dataProvider: DATA_PROVIDER });

    expect(hot.getPlugin('pendingChanges').enabled).toBe(false);
    expect(hot._getValueOverlay()).toBeNull();
    expect(data[0][0]).toBe('a');
    expect(hot.getDataAtCell(0, 0)).toBe('a');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('dataProvider'));

    hot.destroy();
  });

  it('is enabled again by an update that turns the option on once `dataProvider` is gone', () => {
    const hot = new Handsontable(container, { data: [['a']], pendingChanges: true, licenseKey: TEST_LICENSE_KEY });

    hot.updateSettings({ dataProvider: DATA_PROVIDER });
    hot.updateSettings({ dataProvider: undefined, pendingChanges: true });

    expect(hot.getPlugin('pendingChanges').enabled).toBe(true);

    hot.destroy();
  });
});
```

- [ ] **Step 2: Run it and see it fail**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/dataProviderConflict'
```
Expected: FAIL on the first three cases (the plugin is enabled). The fourth passes already.

If the first case fails on `data` instead (core warns `The "data" setting is ignored when "hasExternalDataSource" returns true` only with the DataProvider plugin registered, which it is not here), keep `data`.

- [ ] **Step 3: Register the conflict** – in `pendingChanges.ts`, add the import next to the other `../base` import and the call right after the `PLUGIN_PRIORITY` constant:

```ts
import { registerConflict } from '../base/conflictRegistry';
```

```ts
// A data provider sends every change to the server when it is made and loads rows through `fetchRows`,
// which ends a session. A layer of edits it never sees cannot work until it saves a whole commit at once.
registerConflict(PLUGIN_KEY, ['dataProvider']);
```

Follow Assumption 4 for whether `enablePlugin()` needs a check of its own.

- [ ] **Step 4: Run it and see it pass**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/dataProviderConflict'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/base/__tests__'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/dataProvider'
```
Expected: PASS, all three.

- [ ] **Step 5: The `hasExternalDataSource` skip keeps its test, with an honest name** (Decision 2). In `__tests__/committedViews.unit.js` rename `'re-applies nothing while a data provider backs the grid'` to `'re-applies nothing while a hasExternalDataSource listener answers true'`. In `pendingChanges.ts`, the last sentence of the `#reapplyCommittedViews()` JSDoc becomes:

```ts
   * (`#captureSelection()`). Nothing runs with `reapplyViewOnCommit: false`, or while a
   * `hasExternalDataSource` listener answers `true`: the application filters and sorts on its server.
   * (The DataProvider plugin answers it too, but `dataProvider` keeps this plugin off.)
```

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/committedViews'
```
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/pendingChanges.ts \
  handsontable/src/plugins/pendingChanges/__tests__/dataProviderConflict.unit.js \
  handsontable/src/plugins/pendingChanges/__tests__/committedViews.unit.js
git commit -m "DEV-4370: Keep PendingChanges off on a grid with dataProvider"
```

---

### Task 2: `restoreRows()`, `restoreColumns()` and the two context menu items

**Files:** `structureState.ts`, `pendingChanges.ts`, `contextMenuItem/restoreRow.ts`, `contextMenuItem/restoreColumn.ts` (create), `i18n/constants.ts`, `i18n/languages/*.ts`, `__tests__/restoreStructure.unit.js` (create), `__tests__/pendingChanges.types.ts`, `tests/e2e/pending-changes-structure.spec.ts`.

Read Assumption 1 first.

- [ ] **Step 1: The failing unit test** – create `__tests__/restoreStructure.unit.js`:

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, ContextMenu, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(ContextMenu);
registerPlugin(UndoRedo);

describe('PendingChanges restoreRows() and restoreColumns()', () => {
  let container;
  let hot;

  const createGrid = (pendingChanges = true) => {
    hot = new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd'], ['e', 'f']],
      contextMenu: true,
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

  it('unmarks a row marked for removal', () => {
    const plugin = createGrid();

    hot.alter('remove_row', 1);

    expect(plugin.getChanges().removedRows).toEqual([1]);
    expect(plugin.restoreRows([1])).toBe(true);
    expect(plugin.getChanges().removedRows).toEqual([]);
    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('returns `false` and changes nothing for a row that is not marked', () => {
    const plugin = createGrid();

    hot.alter('remove_row', 1);

    expect(plugin.restoreRows([0, 7, -1])).toBe(false);
    expect(plugin.getChanges().removedRows).toEqual([1]);
  });

  it('brings back the edits the row held before it was marked', () => {
    const plugin = createGrid();

    hot.setDataAtCell(1, 0, 'x');
    hot.alter('remove_row', 1);
    plugin.restoreRows([1]);

    expect(plugin.getChanges().cells.map(cell => cell.newValue)).toEqual(['x']);
  });

  it('shows a row again that `removed: "hide"` hid', () => {
    const plugin = createGrid({ removed: 'hide' });

    hot.alter('remove_row', 1);

    expect(hot.rowIndexMapper.isHidden(1)).toBe(true);

    plugin.restoreRows(plugin.getChanges().removedRows);

    expect(hot.rowIndexMapper.isHidden(1)).toBe(false);
  });

  it('is one undo step', () => {
    const plugin = createGrid();

    hot.alter('remove_row', 1);
    plugin.restoreRows([1]);
    hot.getPlugin('undoRedo').undo();

    expect(plugin.getChanges().removedRows).toEqual([1]);
  });

  it('unmarks a column marked for removal', () => {
    const plugin = createGrid();

    hot.alter('remove_col', 1);

    expect(plugin.restoreColumns([1])).toBe(true);
    expect(plugin.getChanges().removedColumns).toEqual([]);
  });

  it('offers "Restore row" only while the selection touches a marked row', () => {
    createGrid();
    hot.alter('remove_row', 1);

    const isHidden = (visualRow) => {
      hot.selectCell(visualRow, 0);

      const items = hot.getPlugin('contextMenu').itemsFactory.getItems(hot.getSettings().contextMenu);
      const item = items.find(({ key }) => key === 'pending_changes_restore_row');

      return item.hidden.call(hot);
    };

    expect(isHidden(1)).toBe(false);
    expect(isHidden(0)).toBe(true);
  });
});
```

If `itemsFactory.getItems()` is not how the neighbouring suites read a plugin's entry, copy the way `hiddenRows/__tests__` reads `hidden_rows_show`.

- [ ] **Step 2: Run it and see it fail**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/restoreStructure'
```
Expected: FAIL with `plugin.restoreRows is not a function`.

- [ ] **Step 3: `StructureState#removeFlag()`** – next to `addFlag()`:

```ts
  /**
   * Takes a flag off physical indexes, and shows the ones `removed: 'hide'` hid.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number[]} physicalIndexes The physical indexes.
   * @param {number} flag `INSERTED` or `REMOVED`.
   * @returns {number[]} The indexes that carried the flag.
   */
  removeFlag(axis: Axis, physicalIndexes: number[], flag: number): number[] {
    const flagged = physicalIndexes.filter(physicalIndex => (this.flagsOf(axis, physicalIndex) & flag) !== 0);

    if (flagged.length === 0) {
      return flagged;
    }

    this.#hot.batchExecution(() => {
      flagged.forEach((physicalIndex) => {
        this.#states[axis].setValueAtIndex(physicalIndex, this.flagsOf(axis, physicalIndex) & ~flag);

        if (flag === REMOVED) {
          this.#hiding[axis].setValueAtIndex(physicalIndex, false);
        }
      });
    }, true);
    this.invalidate();

    return flagged;
  }
```

`flagsOf()` answers `0` for an index the map does not cover, so `7` and `-1` fall out in the filter.

- [ ] **Step 4: The plugin methods** – public, after `getCommittedDataAtCell()`; the private helper goes with the other private methods:

```ts
  /**
   * Takes the removal mark off rows, so a commit keeps them. In `removed: 'hide'` the rows show again. The
   * edits a row held before it was marked are pending again.
   *
   * @since 19.1.0
   * @param {number[]} rows Physical row indexes, as `getChanges().removedRows` reports them.
   * @returns {boolean} `true` when at least one row was marked.
   */
  restoreRows(rows: number[]): boolean {
    return this.#unmark('row', rows);
  }

  /**
   * Takes the removal mark off columns, so a commit keeps them. In `removed: 'hide'` the columns show again.
   *
   * @since 19.1.0
   * @param {number[]} columns Physical column indexes, as `getChanges().removedColumns` reports them.
   * @returns {boolean} `true` when at least one column was marked.
   */
  restoreColumns(columns: number[]): boolean {
    return this.#unmark('column', columns);
  }
```

```ts
  /**
   * Takes the removal mark off rows or columns, in one operation, so one undo marks them again.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number[]} physicalIndexes The physical indexes.
   * @returns {boolean} `true` when a mark was taken off.
   */
  #unmark(axis: 'row' | 'column', physicalIndexes: number[]): boolean {
    if (!this.enabled || this.#structure === null) {
      return false;
    }

    const restored = this.runOperation('pendingChanges.restore', () => (
      this.#structure!.removeFlag(axis, physicalIndexes, REMOVED)
    ));

    if (restored.length === 0) {
      return false;
    }

    this.#refreshMarkedMeta();

    return true;
  }
```

`#refreshMarkedMeta()` repaints and puts `readOnly` back (stage 5, Decision 6). If stage 5 named the nullable field or the operation differently, follow it (Assumptions 1 and 2).

- [ ] **Step 5: The phrases.** `i18n/constants.ts`, after the last `PENDING_CHANGES_` constant:

```ts
export const PENDING_CHANGES_CONTEXTMENU_RESTORE_ROW = `${PENDING_CHANGES_NAMESPACE}contextMenu.restoreRow`;
export const PENDING_CHANGES_CONTEXTMENU_RESTORE_COLUMN = `${PENDING_CHANGES_NAMESPACE}contextMenu.restoreColumn`;
```

`i18n/languages/en-US.ts`, after the last `PENDING_CHANGES_` phrase:

```ts
  [C.PENDING_CHANGES_CONTEXTMENU_RESTORE_ROW]: ['Restore row', 'Restore rows'],
  [C.PENDING_CHANGES_CONTEXTMENU_RESTORE_COLUMN]: ['Restore column', 'Restore columns'],
```

Every other language file gets the two keys, each with as many plural forms as that file's `CONTEXTMENU_ITEMS_SHOW_ROW` has (copy its array length and word order; machine translation, listed for review). The i18n completeness unit test names a file that misses a key:

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='i18n'
```
Expected: PASS.

- [ ] **Step 6: The menu entries.** Create `contextMenuItem/restoreRow.ts`:

```ts
import type { HotInstance } from '../../../core/types';
import * as C from '../../../i18n/constants';

/**
 * The part of the plugin the entry calls.
 */
interface RestoringPlugin {
  getChanges(): { removedRows: number[]; removedColumns: number[] };
  restoreRows(rows: number[]): boolean;
  restoreColumns(columns: number[]): boolean;
}

/**
 * Collects the marked physical rows the selection touches.
 *
 * @param {Core} hot The Handsontable instance.
 * @param {number[]} removedRows The physical rows marked for removal.
 * @returns {number[]}
 */
function getSelectedMarkedRows(hot: HotInstance, removedRows: number[]): number[] {
  const marked = new Set(removedRows);
  const selected = new Set<number>();

  (hot.getSelectedRange() ?? []).forEach((range) => {
    const { row: from } = range.getTopStartCorner();
    const { row: to } = range.getBottomEndCorner();

    for (let visualRow = Math.max(from, 0); visualRow <= to; visualRow += 1) {
      const physicalRow = hot.toPhysicalRow(visualRow);

      if (physicalRow !== null && marked.has(physicalRow)) {
        selected.add(physicalRow);
      }
    }
  });

  return [...selected];
}

/**
 * The "Restore row" context menu entry: takes the removal mark off the marked rows in the selection.
 *
 * @param {PendingChanges} plugin The plugin instance.
 * @returns {object}
 */
export default function restoreRowItem(plugin: RestoringPlugin) {
  return {
    key: 'pending_changes_restore_row',
    name(this: HotInstance): string {
      const count = getSelectedMarkedRows(this, plugin.getChanges().removedRows).length;

      return this.getTranslatedPhrase(C.PENDING_CHANGES_CONTEXTMENU_RESTORE_ROW, count > 1 ? 1 : 0);
    },
    callback(this: HotInstance) {
      plugin.restoreRows(getSelectedMarkedRows(this, plugin.getChanges().removedRows));
    },
    hidden(this: HotInstance): boolean {
      return getSelectedMarkedRows(this, plugin.getChanges().removedRows).length === 0;
    },
  };
}
```

`restoreColumn.ts` is the same over columns: `getTopStartCorner().col` to `getBottomEndCorner().col`, `toPhysicalColumn()`, `removedColumns`, `restoreColumns()`, key `pending_changes_restore_column`, phrase `PENDING_CHANGES_CONTEXTMENU_RESTORE_COLUMN`. Put the shared loop in one helper file (`contextMenuItem/selectedMarked.ts`, taking the axis) rather than copying it.

A whole-column selection spans every row, so the loop is O(rows) per menu build with marks present. Return at once when `removedRows` is empty, before reading the selection.

In `enablePlugin()`, before `super.enablePlugin()`:

```ts
    registerMenuEntries(this, () => [
      restoreRowItem(this),
      restoreColumnItem(this),
    ], {
      contextMenu: {},
    });
```

with `import { registerMenuEntries } from '../../utils/menu/menuEntries';` (never from `../contextMenu/*`: the `no-restricted-imports` rule fails it).

- [ ] **Step 7: Run the unit tests**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/restoreStructure'
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges'
npm run test:unit --prefix handsontable -- --testPathPattern='contextMenu'
```
Expected: PASS. A context menu test that counts the default items of a grid without the plugin must be untouched: the entries exist only while the plugin is enabled.

- [ ] **Step 8: Types** – in `__tests__/pendingChanges.types.ts`, next to the other method lines:

```ts
const restoredRows: boolean = pendingChanges.restoreRows([1, 2]);
const restoredColumns: boolean = pendingChanges.restoreColumns([0]);
```

```bash
npm run test:types --prefix handsontable
```
Expected: PASS.

- [ ] **Step 9: E2E, the keyboard path.** In `tests/e2e/pending-changes-structure.spec.ts` (stage 5's spec and page object `PendingChangesStructurePage`), add:

```ts
  test('a marked row is restored from the context menu', async({ page }) => {
    const grid = new PendingChangesStructurePage(page);

    await grid.open('strike');
    await grid.runContextMenuItem(1, 0, 'Remove row');
    await expect(grid.cell(1, 0)).toHaveClass(/htPendingRemoved/);

    await grid.runContextMenuItem(1, 0, 'Restore row');

    await expect(grid.cell(1, 0)).not.toHaveClass(/htPendingRemoved/);
    await expect(grid.cell(1, 0).locator('.htPendingStrike')).toHaveCount(0);
    await expect(grid.cell(1, 0)).not.toHaveAttribute('aria-readonly', 'true');
    expect(await grid.getChanges()).toMatchObject({ removedRows: [] });
  });

  test('"Restore row" is not offered on a row that is not marked', async({ page }) => {
    const grid = new PendingChangesStructurePage(page);

    await grid.open('strike');
    await grid.runContextMenuItem(1, 0, 'Remove row');
    await grid.openContextMenu(0, 0);

    await expect(page.getByRole('menuitem', { name: 'Restore row' })).toHaveCount(0);
    // No separator is left where the hidden entries would be (Assumption 3).
    await expect(page.locator('.htContextMenu tr.htSeparator + tr.htSeparator')).toHaveCount(0);
  });
```

Use the page object's real method names (`runContextMenuItem`, `openContextMenu`, `open`); add `openContextMenu()` if stage 5 has only the combined one.

```bash
npm run build --prefix handsontable
cd tests && npx playwright test --project=e2e-main e2e/pending-changes-structure.spec.ts
```
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add handsontable/src/plugins/pendingChanges handsontable/src/i18n tests/e2e/pending-changes-structure.spec.ts tests/fixtures/pages
git commit -m "DEV-4370: Restore a row or column marked for removal, from the API and the context menu"
```

---

### Task 3: The wrappers – pinned by tests, no source change

**Files:** `wrappers/react-wrapper/test/pendingChanges.spec.tsx`, `wrappers/vue3/test/pendingChanges.spec.ts`, `wrappers/vue3/test/types/vue3.types.ts`, `wrappers/angular-wrapper/projects/hot-table/src/lib/hot-table-pending-changes.spec.ts` (all created except the Vue type file).

The wrappers resolve `handsontable` from its build, so build core first:

```bash
npm run build --prefix handsontable
```

- [ ] **Step 1: React** – create `wrappers/react-wrapper/test/pendingChanges.spec.tsx`:

```tsx
import { act } from '@testing-library/react';
import { registerAllModules } from 'handsontable/registry';
import { renderHotTableWithProps, sleep } from './_helpers';
import { TEST_LICENSE_KEY } from './licenseKey';

registerAllModules();

/**
 * Builds the props of a grid that holds edits as pending changes. Every call returns a new
 * `pendingChanges` object, as a component that writes the option inline does on each render.
 *
 * @param {object} hooks The hook props.
 * @returns {object}
 */
function createProps(hooks: Record<string, jest.Mock> = {}) {
  return {
    licenseKey: TEST_LICENSE_KEY,
    data: [['Desk lamp', 12], ['Monitor stand', 4]],
    width: 400,
    height: 200,
    pendingChanges: { showPrevious: true },
    ...hooks,
  };
}

describe('`pendingChanges` prop', () => {
  it('should keep the pending changes when the parent re-renders', async() => {
    const hotTableRef = renderHotTableWithProps(createProps(), false);

    await act(async() => {
      await sleep(50);
    });

    const hot = hotTableRef.current!.hotInstance!;

    hot.setDataAtCell(0, 0, 'Reading lamp');
    renderHotTableWithProps(createProps(), false, hotTableRef);

    await act(async() => {
      await sleep(50);
    });

    expect(hot.getPlugin('pendingChanges').getChanges().cells).toEqual([
      expect.objectContaining({ physicalRow: 0, oldValue: 'Desk lamp', newValue: 'Reading lamp' }),
    ]);
    expect(hot.getSourceDataAtCell(0, 0)).toBe('Reading lamp');
  });

  it('should call the hook props, and `afterChange` only on commit', async() => {
    const hooks = {
      afterChange: jest.fn(),
      afterStartChanges: jest.fn(),
      beforeCommitChanges: jest.fn(),
      afterCommitChanges: jest.fn(),
      beforeDiscardChanges: jest.fn(),
      afterDiscardChanges: jest.fn(),
    };
    const hotTableRef = renderHotTableWithProps(createProps(hooks), false);

    await act(async() => {
      await sleep(50);
    });

    const hot = hotTableRef.current!.hotInstance!;
    const plugin = hot.getPlugin('pendingChanges');

    hooks.afterChange.mockClear();
    hot.setDataAtCell(0, 0, 'Reading lamp');

    expect(hooks.afterStartChanges).toHaveBeenCalledTimes(1);
    expect(hooks.afterChange).not.toHaveBeenCalled();

    plugin.commit();

    expect(hooks.beforeCommitChanges).toHaveBeenCalledTimes(1);
    expect(hooks.afterCommitChanges).toHaveBeenCalledTimes(1);
    expect(hooks.afterChange).toHaveBeenCalledTimes(1);
    expect(hooks.afterChange.mock.calls[0][1]).toBe('pendingChanges.commit');

    hot.setDataAtCell(1, 0, 'Laptop stand');
    plugin.discard();

    expect(hooks.beforeDiscardChanges).toHaveBeenCalledTimes(1);
    expect(hooks.afterDiscardChanges).toHaveBeenCalledTimes(1);
    expect(hot.getDataAtCell(1, 0)).toBe('Monitor stand');
  });
});
```

`getSourceDataAtCell()` reads the pending layer (spec, "Who reads which layer"), which is why the first test expects the new value there; the committed value is `plugin.getCommittedDataAtCell(0, 0)`.

```bash
npm run test --prefix wrappers/react-wrapper -- pendingChanges
```
Expected: PASS. A first test that fails with an empty `cells` means the wrapper's update path resets the plugin: stop, read `settingsMapper.ts` (`forwardedSettings`) and the plugin's `updatePlugin()`, and report; do not change the test.

- [ ] **Step 2: Vue** – create `wrappers/vue3/test/pendingChanges.spec.ts`:

```ts
import { nextTick } from 'vue';
import { mount, config } from '@vue/test-utils';
import { registerAllModules } from 'handsontable/registry';
import HotTable from '../src/HotTable.vue';
import { TEST_LICENSE_KEY } from './licenseKey';

config.renderStubDefaultSlot = true;

registerAllModules();

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
});

describe('`pendingChanges` option', () => {
  it('should keep the pending changes when the `settings` prop changes', async() => {
    const afterCommitChanges = jest.fn();
    const createSettings = (showPrevious: boolean) => ({
      data: [['Desk lamp', 12], ['Monitor stand', 4]],
      pendingChanges: { showPrevious },
      afterCommitChanges,
    });
    const testWrapper = mount(HotTable, {
      props: { licenseKey: TEST_LICENSE_KEY, settings: createSettings(false) },
    });
    const { hotInstance } = testWrapper.getComponent(HotTable).vm;
    const plugin = hotInstance.getPlugin('pendingChanges');

    hotInstance.setDataAtCell(0, 0, 'Reading lamp');
    await testWrapper.setProps({ settings: createSettings(true) });
    await nextTick();

    expect(plugin.getChanges().cells).toHaveLength(1);
    expect(hotInstance.getCell(0, 0).querySelector('.htPendingPrevious')?.textContent).toBe('Desk lamp');

    expect(plugin.commit()).toBe(true);
    expect(afterCommitChanges).toHaveBeenCalledTimes(1);

    testWrapper.unmount();
  });

  it('should take `pendingChanges` and its hooks as props of their own', async() => {
    const afterStartChanges = jest.fn();
    const testWrapper = mount(HotTable, {
      props: {
        licenseKey: TEST_LICENSE_KEY,
        data: [['Desk lamp']],
        pendingChanges: true,
        afterStartChanges,
      },
    });
    const { hotInstance } = testWrapper.getComponent(HotTable).vm;

    hotInstance.setDataAtCell(0, 0, 'Reading lamp');

    expect(hotInstance.getPlugin('pendingChanges').hasChanges()).toBe(true);
    expect(afterStartChanges).toHaveBeenCalledTimes(1);

    testWrapper.unmount();
  });
});
```

The Vue watcher sends a new `data` array to `updateSettings({ data })`, which is a load and ends the session. `createSettings()` builds a new array on purpose only if this must be shown; here it would drop the edit, so if the first test fails with zero cells, hoist the `data` array out of `createSettings()` (one array for both calls) and add a line to the guide's known limits ("In Vue, replacing the `data` array discards the pending changes", Task 6).

In `wrappers/vue3/test/types/vue3.types.ts`, next to the last option the file checks, add the prop types (follow the file's own pattern for a settings object):

```ts
const pendingChangesSettings: GridSettings = {
  pendingChanges: { autoStart: false, showPrevious: true, removed: 'hide' },
  afterCommitChanges: changes => changes.cells.length,
  beforeDiscardChanges: () => false,
};
```

```bash
npm run test --prefix wrappers/vue3 -- pendingChanges
npm run test --prefix wrappers/vue3 -- propSchemaKeys
npm run test:types --prefix wrappers/vue3
```
Expected: PASS. `propSchemaKeys` is the suite that fails when an option or hook of the settings types is missing from the schema.

- [ ] **Step 3: Angular** – create `wrappers/angular-wrapper/projects/hot-table/src/lib/hot-table-pending-changes.spec.ts`:

```ts
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CUSTOM_ELEMENTS_SCHEMA, NgZone, SimpleChange } from '@angular/core';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { HotTableModule } from './hot-table.module';
import { HotTableComponent } from './hot-table.component';
import { TEST_LICENSE_KEY } from './test-helpers/license-key';

registerPlugin(PendingChanges);

/**
 * The `pendingChanges` option through the Angular wrapper: the wrapper sends the settings again whenever
 * its `settings` input changes, and the pending changes survive it.
 */
describe('HotTableComponent with pending changes', () => {
  let fixture: ComponentFixture<HotTableComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HotTableModule],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    }).compileComponents();
  });

  it('should keep the pending changes when the `settings` input changes', () => {
    const data = [['Desk lamp', 12], ['Monitor stand', 4]];

    fixture = TestBed.createComponent(HotTableComponent);
    fixture.componentInstance.settings = { licenseKey: TEST_LICENSE_KEY, pendingChanges: true };
    fixture.componentInstance.data = data;
    fixture.detectChanges();

    const component = fixture.componentInstance;
    const hot = component.hotInstance;
    const plugin = hot.getPlugin('pendingChanges');
    const nextSettings = { licenseKey: TEST_LICENSE_KEY, pendingChanges: { showPrevious: true } };

    hot.setDataAtCell(0, 0, 'Reading lamp');
    component.settings = nextSettings;
    component.ngOnChanges({ settings: new SimpleChange(null, nextSettings, false) });

    expect(plugin.getChanges().cells.length).toBe(1);
    expect(data[0][0]).toBe('Desk lamp');
  });

  it('should run the plugin hooks of `settings` inside the Angular zone', () => {
    const zones: boolean[] = [];

    fixture = TestBed.createComponent(HotTableComponent);
    fixture.componentInstance.settings = {
      licenseKey: TEST_LICENSE_KEY,
      pendingChanges: true,
      afterStartChanges: () => zones.push(NgZone.isInAngularZone()),
      afterCommitChanges: () => zones.push(NgZone.isInAngularZone()),
    };
    fixture.componentInstance.data = [['Desk lamp']];
    fixture.detectChanges();

    const hot = fixture.componentInstance.hotInstance;

    hot.setDataAtCell(0, 0, 'Reading lamp');
    hot.getPlugin('pendingChanges').commit();

    expect(zones).toEqual([true, true]);
  });
});
```

The Angular wrapper forwards `data` with every `settings` change (`ALWAYS_FORWARDED_SETTINGS`), through `updateData()`. If the first test loses the edit, that is the same array reaching `afterLoadData`: check whether `updateData()` with the same reference fires it, report the finding, and record the limit in the guide instead of weakening the test.

```bash
npm run test --prefix wrappers/angular-wrapper -- hot-table-pending-changes
```
Expected: PASS.

- [ ] **Step 4: Lint and commit**

```bash
npm run lint --prefix wrappers/react-wrapper
npm run lint --prefix wrappers/vue3
npm run lint --prefix wrappers/angular-wrapper
git add wrappers/react-wrapper/test/pendingChanges.spec.tsx wrappers/vue3/test/pendingChanges.spec.ts \
  wrappers/vue3/test/types/vue3.types.ts \
  wrappers/angular-wrapper/projects/hot-table/src/lib/hot-table-pending-changes.spec.ts
git commit -m "DEV-4370: Pin the pendingChanges option and hooks in the React, Vue and Angular wrappers"
```

---

### Task 4: API reference – the plugin page, the option, the hooks

How the pages are made: `npm run docs:api --prefix docs` runs `docs/scripts/jsdoc-convert/index.mjs`, which reads the JSDoc of `handsontable/tmp` (the declaration build) through `jsdoc-to-markdown` and writes `docs/content/api/*.md`. Those files are **generated and git-ignored** (`docs/.gitignore`: `/content/api/*`, except `introduction.md`, `plugins.md`, `sidebar.js`). So nothing under `content/api/` is committed but the two hand-written files; what must exist is the JSDoc and four registrations.

What must exist:

| Thing | Where | State |
|---|---|---|
| The plugin page `pendingChanges.md` | class JSDoc in `pendingChanges.ts` (`@plugin`, `@class`, `@description`, `@example`), every public method with `@since`, `@param`, `@returns`, `@fires` | present; complete it for stages 4 to 7 and Task 2 |
| The options entry `options.md#pendingchanges` | `metaSchema.ts`, the `pendingChanges` block | present; the settings table must list every key |
| The hooks `hooks.md#afterstartchanges` and the four others | `core/hooks/constants.ts` | present, with `@since`; add an `@example` to the two cancelable ones |
| SEO for the page | `docs/scripts/jsdoc-convert/configuration.mjs`, `seo['PendingChanges.md']` | **missing** |
| "See the guide" line | `docs/scripts/jsdoc-convert/apiGuideLinks.mjs` | **missing** (the validator fails without it or an `unmappedPlugins` entry) |
| API sidebar | `docs/content/api/sidebar.js`, "Data & tools" | **missing** |
| Plugin list | `docs/content/api/plugins.md` | **missing** |
| Option levels page | `docs/content/guides/configuration/configuration-option-levels/option-levels.json` | present (`pendingChanges`, grid level) |

- [ ] **Step 1: The failing check**

```bash
npm run docs:validate-api-guide-links --prefix docs
```
Expected: FAIL, naming `pendingChanges` as a plugin with neither a guide link nor an `unmappedPlugins` entry (Assumption 11). It stays red until Task 5 creates the guide; that is the order on purpose.

- [ ] **Step 2: Register the page.** In `docs/scripts/jsdoc-convert/apiGuideLinks.mjs`, in alphabetical place inside `apiGuideLinks`:

```js
  'pendingChanges.md': 'guides/data-management/pending-changes/pending-changes.md',
```

In `docs/scripts/jsdoc-convert/configuration.mjs`, inside `seo`, after the `'Pagination.md'` entry (or wherever the neighbours are alphabetical):

```js
    'PendingChanges.md': {
      id: 'p3c7h9k2',
      metaTitle: 'PendingChanges | Handsontable DataGrid for JavaScript',
      description: 'Options, members, and methods of Handsontable DataGrid\'s PendingChanges API.',
      react: {
        id: 'r6m2x8q4',
        metaTitle: 'PendingChanges | Handsontable DataGrid for React',
      },
      angular: {
        id: 'a4t9w5n7',
        metaTitle: 'PendingChanges | Handsontable DataGrid for Angular',
      },
    },
```

The ids are arbitrary and must be unique in the file: `grep -c "p3c7h9k2\|r6m2x8q4\|a4t9w5n7" docs/scripts/jsdoc-convert/configuration.mjs` must print `3`.

In `docs/content/api/sidebar.js`, the "Data & tools" list:

```js
      children: ['copyPaste', 'exportFile', 'filters', 'pagination', 'pendingChanges', 'search', 'sheetsBar', 'undoRedo'],
```

In `docs/content/api/plugins.md`, in alphabetical place in the table:

```markdown
|[PendingChanges](@/api/pendingChanges.md)| Hold edits as pending changes, then save or discard them all at once.|
```

- [ ] **Step 3: Complete the JSDoc.** Read the three blocks and fix what the earlier stages left:

  - **Class block** (`pendingChanges.ts`): the description names sessions, `commit()` / `commitAsync()` / `discard()`, the validation gate, rows and columns, and links the guide with an absolute docs path the way `loading.ts` or `pagination.ts` links theirs. The `@example` has the framework variants those class blocks have (copy their `::: only-for` shape; do not invent one).
  - **Methods:** every public method (`start`, `isActive`, `commit`, `commitAsync`, `discard`, `hasChanges`, `hasPendingValidations`, `getChanges`, `isCellChanged`, `getCommittedDataAtCell`, `restoreRows`, `restoreColumns`, and whatever stages 5 to 7 added) has `@since`, typed `@param`s, `@returns`, and `@fires Hooks#…` with a bare target. No private member leaks: `#` fields never reach the page, but check that no `_`-prefixed method does.
  - **`getChanges()`:** the returned shape is a TypeScript interface (`types.ts`), which the JSDoc pipeline does not render. Describe it in the method's description as a table, so the API page is self-contained:

```ts
   * | Key | Type | Description |
   * | --- | --- | --- |
   * | `cells` | `Array<object>` | One entry per changed cell: `physicalRow`, `prop`, `oldValue`, `newValue`, `valid` |
   * | `insertedRows` | `number[]` | Physical indexes of the rows added in the session |
   * | `removedRows` | `number[]` | Physical indexes of the rows marked for removal |
   * | `insertedColumns` | `number[]` | Physical indexes of the columns added in the session |
   * | `removedColumns` | `number[]` | Physical indexes of the columns marked for removal |
```

  - **Links:** inline `link` tags in `Class#member` form only, never `[[Target]]` (`handsontable/CLAUDE.md`). `{@link PendingChanges#getChanges}` resolves; a type name such as `PendingChangeSet` does not, so it is inline code.
  - **Option block** (`metaSchema.ts`): the settings table lists every key of `DEFAULT_SETTINGS` at this point, the paragraph about rows and columns names `removed`, and "Read more" gains the guide as its first line:

```ts
     * Read more:
     * - [Pending changes](@/guides/data-management/pending-changes/pending-changes.md)
     * - [Plugins: `PendingChanges`](@/api/pendingChanges.md)
```

  - **Hooks** (`constants.ts`): add to `beforeCommitChanges` (and the same shape to `beforeDiscardChanges`):

```ts
   * @example
   * ```js
   * // refuse a commit that changes more than 100 cells
   * beforeCommitChanges: (changes) => changes.cells.length <= 100,
   * ```
```

- [ ] **Step 4: The JSDoc gates**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='jsdocLinkSyntax'
npm run eslint --prefix handsontable -- src/plugins/pendingChanges src/core/hooks/constants.ts src/dataMap/metaManager/metaSchema.ts
```
Expected: PASS, no warning.

- [ ] **Step 5: Generate and read the pages**

```bash
npm run build:types --prefix handsontable
npm run docs:api --prefix docs
ls docs/content/api/pendingChanges.md
grep -n "^## \|^### " docs/content/api/pendingChanges.md
grep -n "afterstartchanges\|beforecommitchanges\|aftercommitchanges\|beforediscardchanges\|afterdiscardchanges" docs/content/api/hooks.md | head
grep -n "^### pendingChanges" docs/content/api/options.md
grep -c "\[\[" docs/content/api/pendingChanges.md
```
Expected: the page exists with one heading per public method, the five hooks and the option are found, and the last command prints `0`. Read the page top to bottom once: a method described only by its implementation ("calls `#commitStoredChanges()`") is rewritten for a reader who has never seen the source.

The generated files stay untracked: `git status --short docs/content/api` shows only `plugins.md` and `sidebar.js`.

- [ ] **Step 6: Commit** (the validator of Step 1 is still red; the next task turns it green)

```bash
git add handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/core/hooks/constants.ts \
  handsontable/src/dataMap/metaManager/metaSchema.ts docs/scripts/jsdoc-convert/configuration.mjs \
  docs/scripts/jsdoc-convert/apiGuideLinks.mjs docs/content/api/sidebar.js docs/content/api/plugins.md
git commit -m "DEV-4370: Register the PendingChanges API page and complete its JSDoc"
```

---

### Task 5: The guide page and the first example

Load `writing-docs-pages`, `creating-docs-examples` and `writing:brand-voice` first. House rules that bite here (`docs/AGENTS.md`): second person, present tense, hyphens or `--` between clauses (never en dashes on the docs site), sentence-case headings, no "simply / just / easy / allows you to", every sentence ends with a full stop, the first prose mention of the product and the `description:` say "Handsontable DataGrid", later mentions say "Handsontable".

- [ ] **Step 1: The sidebar.** In `docs/content/guides/sidebar.js`, `dataManagementItems`:

```js
  { path: 'guides/getting-started/saving-data/saving-data' },
  { path: 'guides/data-management/pending-changes/pending-changes' },
```

- [ ] **Step 2: The page skeleton** – create `docs/content/guides/data-management/pending-changes/pending-changes.md`:

```markdown
---
type: how-to
title: Pending changes
metaTitle: Pending changes | Handsontable DataGrid for JavaScript
description: Hold edits, new rows, and removed rows as pending changes in Handsontable DataGrid, review them, and save or discard them all at once.
permalink: /pending-changes
canonicalUrl: /pending-changes
tags:
  - pending changes
  - batch editing
  - save
  - discard
  - unsaved changes
  - commit
react:
  metaTitle: Pending changes | Handsontable DataGrid for React
angular:
  metaTitle: Pending changes | Handsontable DataGrid for Angular
vue:
  metaTitle: Pending changes | Handsontable DataGrid for Vue
searchCategory: Guides
category: Data management
menuTag: new
addedIn: "19.1.0"
---

Hold edits as pending changes, review what changed, and save or discard everything at once.

[[toc]]

## Overview
## Enable pending changes
## Save and discard changes
## Read the pending changes
## Show the previous value
## Validate before saving
## Apply server updates during a session
## Sort and filter with pending changes
## Add and remove rows and columns
## Undo and redo
## Use formulas
## Style pending cells
## Accessibility
## Known limitations
## Migrate from AG Grid Batch Editing
## Related API reference
```

The headings are the outline; Tasks 5 to 8 fill them. Task 5 writes "Overview", "Enable pending changes" and "Save and discard changes".

- [ ] **Step 3: The three sections.** Content, in the order a reader needs it:

  - **Overview** (no example): with the `PendingChanges` plugin, the grid shows an edit right away, and your data changes only on a commit. The `afterChange` hook waits: it fires once on commit, with every change and the source `'pendingChanges.commit'`, and never on discard. `beforeChange` and validators run on every edit as usual. Link `@/api/pendingChanges.md` and `@/api/options.md#pendingchanges`. One sentence: the plugin does not work with `dataProvider` (link the server-side data guide).
  - **Enable pending changes:** a code-only snippet per framework (`::: only-for`), `pendingChanges: true`; then the object form with the settings table (key, default, what it does) for every key of `DEFAULT_SETTINGS`. State the two start modes: `autoStart: true` (every edit is pending) and `autoStart: false` with `start()`.
  - **Save and discard changes:** `commit()` and `discard()` return a boolean; the five hooks in a table (hook, when, cancelable); example 1.

- [ ] **Step 4: Example 1, TypeScript first** – `javascript/example1.ts` (the JavaScript file is generated from it):

```ts
import Handsontable from 'handsontable/base';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

const container = document.querySelector<HTMLElement>('#example1')!;
const saveButton = document.querySelector<HTMLButtonElement>('#save')!;
const discardButton = document.querySelector<HTMLButtonElement>('#discard')!;
const output = document.querySelector<HTMLOutputElement>('#output')!;

const setButtonsDisabled = (disabled: boolean) => {
  saveButton.disabled = disabled;
  discardButton.disabled = disabled;
};

const hot = new Handsontable(container, {
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
  data: [
    ['SKU-4821', 'Stainless Steel Water Bottle', 'Harbor Goods', 142, 18.5],
    ['SKU-0093', 'Wireless Mouse', 'Alpine Supply Co.', 67, 24.99],
    ['SKU-1170', 'Ergonomic Office Chair', 'Cascade Distributors', 12, 289],
    ['SKU-2208', 'USB-C Charging Cable', 'Summit Trading', 310, 9.75],
    ['SKU-3341', 'Aluminum Water Filter', 'Northgate Wholesale', 0, 42],
  ],
  colHeaders: ['SKU', 'Product', 'Supplier', 'In stock', 'Unit price'],
  columns: [
    { readOnly: true },
    {},
    {},
    { type: 'numeric' },
    { type: 'numeric', numericFormat: { style: 'currency', currency: 'USD' } },
  ],
  pendingChanges: true,
  height: 'auto',
  afterStartChanges() {
    setButtonsDisabled(false);
    output.textContent = 'You have unsaved changes.';
  },
  afterCommitChanges(changes) {
    setButtonsDisabled(true);
    output.textContent = `Saved ${changes.cells.length} changed cell(s).`;
  },
  afterDiscardChanges() {
    setButtonsDisabled(true);
    output.textContent = 'Changes discarded.';
  },
});

const pendingChanges = hot.getPlugin('pendingChanges');

saveButton.addEventListener('click', () => pendingChanges.commitAsync());
discardButton.addEventListener('click', () => pendingChanges.discard());
```

`commitAsync()`, not `commit()`: two columns are `numeric`, so their edits wait for a validator, and "Validate before saving" explains it. `numericFormat` takes the shape the numeric guide's current examples use; copy it from there.

`javascript/example1.html`:

```html
<div class="example-controls-container">
  <div class="controls">
    <button id="save" class="button button--primary button--blue" disabled>Save</button>
    <button id="discard" class="button button--primary button--blue" disabled>Discard</button>
  </div>

  <output class="console" id="output">Edit a cell to start.</output>
</div>

<div id="example1"></div>
```

```bash
cd docs && npm run docs:code-examples:generate-js -- content/guides/data-management/pending-changes/javascript/example1.ts
```

- [ ] **Step 5: The framework variants of example 1.**

`react/example1.tsx` (then generate `example1.jsx` the same way):

```tsx
import { useRef, useState } from 'react';
import { HotTable, HotTableRef } from '@handsontable/react-wrapper';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

const data = [
  ['SKU-4821', 'Stainless Steel Water Bottle', 'Harbor Goods', 142, 18.5],
  ['SKU-0093', 'Wireless Mouse', 'Alpine Supply Co.', 67, 24.99],
  ['SKU-1170', 'Ergonomic Office Chair', 'Cascade Distributors', 12, 289],
  ['SKU-2208', 'USB-C Charging Cable', 'Summit Trading', 310, 9.75],
  ['SKU-3341', 'Aluminum Water Filter', 'Northgate Wholesale', 0, 42],
];

const ExampleComponent = () => {
  const hotRef = useRef<HotTableRef>(null);
  const [hasChanges, setHasChanges] = useState(false);
  const [output, setOutput] = useState('Edit a cell to start.');
  const getPlugin = () => hotRef.current?.hotInstance?.getPlugin('pendingChanges');

  return (
    <>
      <div className="example-controls-container">
        <div className="controls">
          <button className="button button--primary button--blue" disabled={!hasChanges}
            onClick={() => getPlugin()?.commitAsync()}>Save</button>
          <button className="button button--primary button--blue" disabled={!hasChanges}
            onClick={() => getPlugin()?.discard()}>Discard</button>
        </div>
        <output className="console">{output}</output>
      </div>
      <HotTable
        // licenseKey="your-license-key" // get a key at https://handsontable.com/pricing/
        ref={hotRef}
        data={data}
        colHeaders={['SKU', 'Product', 'Supplier', 'In stock', 'Unit price']}
        columns={[{ readOnly: true }, {}, {}, { type: 'numeric' }, { type: 'numeric' }]}
        pendingChanges={true}
        height="auto"
        afterStartChanges={() => { setHasChanges(true); setOutput('You have unsaved changes.'); }}
        afterCommitChanges={(changes) => {
          setHasChanges(false);
          setOutput(`Saved ${changes.cells.length} changed cell(s).`);
        }}
        afterDiscardChanges={() => { setHasChanges(false); setOutput('Changes discarded.'); }}
      />
    </>
  );
};

export default ExampleComponent;
```

`data` lives outside the component: a `data` array built inside it is new on every render, the wrapper forwards it, and a load ends the session. The guide says this in one sentence under the React example (`::: only-for react`).

`angular/example1.ts` follows the standalone skeleton of `creating-docs-examples` (`/* file: app.component.ts */` and `/* file: app.config.ts */`, inline `template`, hooks inside `gridSettings`, `@ViewChild(HotTableComponent)` for the instance). The hooks write template-bound state from a Handsontable callback, so the component injects `ChangeDetectorRef` and calls `markForCheck()` after each write (`docs/AGENTS.md`, "Mark the component dirty"); without it the buttons stay disabled. `angular/example1.html` is the outer wrapper with the selector tag.

`vue/example1.vue` is one TypeScript SFC (`<script setup lang="ts">`): `useTemplateRef<InstanceType<typeof HotTable>>('hotRef')`, `hotRef.value?.hotInstance?.getPlugin('pendingChanges')`, the hooks inside a plain `const hotSettings: GridSettings` (not a `ref`: only the status text changes, and a deep-reactive settings object would call `updateSettings()` for nothing), `ref()` for `hasChanges` and `output`, the license placeholder inside the settings object.

Embed the four variants under "Save and discard changes" with the directive shapes of `writing-docs-pages` §4 (`--html 1 --js 2 --ts 3` for JavaScript because the example has an HTML file; `:react --tsx 1 --jsx 2`; `:angular --ts 1 --html 2`; `:vue3`).

- [ ] **Step 6: The gates**

```bash
npm run docs:validate-api-guide-links --prefix docs
npm run docs:validate-added-in --prefix docs
npm run docs:test:plugins --prefix docs
```
Expected: PASS, all three. The first was red since Task 4, Step 1. A red second one is Assumption 7.

- [ ] **Step 7: Look at every variant.** `npm --prefix docs run dev`, open `/docs/pending-changes` in each framework (the framework switcher), and for each: no console error, the grid fills its width, an edit enables the buttons, **Save** writes the status line, **Discard** restores the value, Tab leaves the grid. A variant not opened is untested.

- [ ] **Step 8: Angular type check** (the CI job that fails most often after an example edit)

```bash
npm run build --prefix handsontable
npm run build --prefix wrappers/angular-wrapper
SKIP_LATEST=1 npm run typecheck --prefix docs/angular-type-check
```
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add docs/content/guides/sidebar.js docs/content/guides/data-management/pending-changes
git commit -m "DEV-4370: Add the pending changes guide with the Save and Discard example"
```

---

### Task 6: The review, validation and structure sections, with examples 2 to 4

Each example is 25 to 60 lines, one concept, the inventory data of example 1, all four framework variants, TypeScript first, the JavaScript and JSX generated, each variant opened in the dev server (Task 5, Steps 7 and 8, repeated per example).

- [ ] **Step 1: "Read the pending changes" and "Show the previous value", example 2.** `showPrevious: true`, and a **Show changes** button that prints `getChanges().cells` as lines "`<product>`: `<prop>` `<old>` → `<new>`" into the `<output>`. Text of the sections:

  - `hasChanges()`, `isCellChanged(row, column)` (visual indexes), `getCommittedDataAtCell(row, column)`, `getChanges()` with the shape table (the same five keys as the API page) and the rule that a cell typed back to its saved value drops out.
  - `getChanges()` reports **physical** rows; one sentence with `hot.toVisualRow()` and a link to the indexes guide (`@/guides/getting-started/understanding-data-and-indexes/understanding-data-and-indexes.md`).
  - `showPrevious` shows the saved value crossed out before the new one, in cells of the `text`, `numeric`, `date`, `time`, `intl-date`, `intl-time` and `intl-datetime` types. Other cells (checkbox, dropdown, password, custom renderers) get the highlight only.

- [ ] **Step 2: "Validate before saving", example 3.** A `numeric` **In stock** column and a custom validator on **Unit price** (`value > 0`), `blockCommitOnInvalid` left at its default, **Save** calling `commitAsync()` and writing "Saved." or "Fix the invalid cells first." from the resolved boolean. Text:

  - A commit refuses while a pending cell is invalid; `getChanges().cells[].valid` names the cells; `blockCommitOnInvalid: false` turns the gate off.
  - A cell with a validator (every `numeric` cell) reaches the pending changes a moment after the edit, so `commit()` returns `false` until then. `commitAsync()` waits and resolves to the result; `hasPendingValidations()` tells you whether anything is still waiting.
  - A commit saves an open editor first, as Enter does; a discard cancels it.

- [ ] **Step 3: "Add and remove rows and columns", example 4.** `contextMenu: true`, `rowHeaders: true`, `undoRedo: true`, and a `<select>` (with a visible `<label>`) that switches `removed` between `'strike'` and `'hide'` through `updateSettings()`. Text, taken from the stage 5 section of `AGENTS.md` (read it; do not restate from memory):

  - A row or column added during a session is in the grid at once and is removed again by a discard. One removed during a session stays in your data until the commit, marked as struck through (`'strike'`) or hidden (`'hide'`), and read-only.
  - **Restore row** and **Restore column** in the context menu take a mark back; in `'hide'` mode use `restoreRows()` / `restoreColumns()` with the indexes `getChanges()` reports.
  - Which structure hooks wait for the commit and which fire at once (stage 5, Decision 7), as a two-row table.

- [ ] **Step 4: "Undo and redo"** (no example, from the stage 6 section of `AGENTS.md`): inside a session each action is its own step; a commit becomes one step; a discard removes the session's steps. Link `@/api/undoRedo.md`.

- [ ] **Step 5: Gates and commit**

```bash
cd docs && for n in 2 3 4; do npm run docs:code-examples:generate-js -- content/guides/data-management/pending-changes/javascript/example$n.ts; npm run docs:code-examples:generate-js -- content/guides/data-management/pending-changes/react/example$n.tsx; done; cd ..
SKIP_LATEST=1 npm run typecheck --prefix docs/angular-type-check
npm run docs:test:plugins --prefix docs
git add docs/content/guides/data-management/pending-changes
git commit -m "DEV-4370: Document reviewing, validating and structural pending changes"
```

---

### Task 7: The remaining sections and the links from other pages

Code-only snippets, no executed example. Every claim comes from the knowledge file of the stage that built it; where the file and this list disagree, the file wins.

- [ ] **Step 1: "Apply server updates during a session".**

```js
// a value that arrives from the server while the user edits
hot.setDataAtCell(row, column, serverValue, 'pendingChanges.bypass');
```

The write goes to your data at once and fires `afterChange` at once. On a cell that holds a pending value, the server value becomes the value a discard returns to, and the grid keeps showing the user's value. `loadData()`, `updateData()` and `updateSettings({ data })` discard the pending changes without events.

- [ ] **Step 2: "Sort and filter with pending changes".** While changes are pending, sorting, filters, the "filter by value" list and column summaries read the saved values, so an edited row keeps its place. A commit filters and sorts again, once, and keeps the selection on the same records; `reapplyViewOnCommit: false` leaves the rows where they are. One `:::tip`-style callout in the form the neighbouring guides use: a filter applied during a session hides rows by their saved values.

- [ ] **Step 3: "Use formulas".** From the stage 7 section of `AGENTS.md`: formulas recalculate from pending values right away, and a discard restores them. If stage 9 has landed, one sentence and a link for `showImpact`; if not, nothing.

- [ ] **Step 4: "Style pending cells".** Two tables. The classes: `htPendingCell`, `htPendingRow`, `htPendingRemoved`, and the elements `htPendingMarker`, `htPendingPrevious`. The theme tokens, read from `handsontable/src/themes` at writing time (today `pendingCellBackgroundColor` / `--ht-pending-cell-background-color`, `pendingCellForegroundColor`, `pendingCellMarkerColor`, `pendingRemovedForegroundColor`), with one CSS snippet that overrides a variable on the grid's container. If the designer has changed a token by then, the table follows the code.

- [ ] **Step 5: "Accessibility".** What a screen reader hears: a changed cell is described as "unsaved change"; with `showPrevious` its name ends with "changed from `<old>`"; a marked row reads "marked for removal, read only"; a commit announces "N changes saved", a discard "Changes discarded", a refused commit how many cells are invalid. The non-color cues: the bar at the cell's start and the strike line stay visible in forced-colors mode. Keyboard: nothing new; the context menu opens as usual. Link the accessibility guide.

- [ ] **Step 6: "Known limitations".** One bullet each, collected from every "Known limits" list in `AGENTS.md` at writing time. Today's list:

  - Not available with `dataProvider`.
  - A changed cell's old value does not widen a column sized by `autoColumnSize`.
  - `afterCreateRow` and `afterCreateCol` are not held back (stage 5).
  - A row marked for removal that a filter hides at commit time stays in the data, marked (stage 5).
  - Two columns bound to the same `data` property: the commit may not re-sort or re-filter.
  - `Filters#getDataMapAtColumn()` returns saved values while changes are pending.
  - Whatever the wrapper tests of Task 3 found about replacing `data`.
  - No built-in bar that counts unsaved changes; build it from the hooks (example 1).

- [ ] **Step 7: "Migrate from AG Grid Batch Editing".** One intro sentence, then the table. Verify every AG Grid name first (Assumption 9).

```markdown
| AG Grid | Handsontable | Notes |
| --- | --- | --- |
| Batch Editing enabled in the grid options | [`pendingChanges: true`](@/api/options.md#pendingchanges) | Every edit is pending from the start. Use `autoStart: false` to start by hand. |
| `api.startBatchEdit()` | [`start()`](@/api/pendingChanges.md#start) | Needed only with `autoStart: false`. |
| `api.commitBatchEdit()` | [`commit()`](@/api/pendingChanges.md#commit) or [`commitAsync()`](@/api/pendingChanges.md#commitasync) | Returns `false` when the commit is refused. |
| `api.cancelBatchEdit()` | [`discard()`](@/api/pendingChanges.md#discard) | |
| `api.isBatchEditing()` | [`isActive()`](@/api/pendingChanges.md#isactive) | [`hasChanges()`](@/api/pendingChanges.md#haschanges) tells you whether anything is pending. |
| `batchEditingStarted` event | [`afterStartChanges`](@/api/hooks.md#afterstartchanges) hook | Fires on the first change of a session. |
| `batchEditingStopped` event | [`afterCommitChanges`](@/api/hooks.md#aftercommitchanges) and [`afterDiscardChanges`](@/api/hooks.md#afterdiscardchanges) hooks | Two hooks, so you know which one happened. |
| No equivalent | [`beforeCommitChanges`](@/api/hooks.md#beforecommitchanges) and [`beforeDiscardChanges`](@/api/hooks.md#beforediscardchanges) hooks | Return `false` to cancel. |
| `cellValueChanged` fired once per cell on commit | [`afterChange`](@/api/hooks.md#afterchange) fired once, with every change | The source is `'pendingChanges.commit'`. |
| `setDataValue(colKey, value, 'data')` | `setDataAtCell(row, column, value, 'pendingChanges.bypass')` | Writes past the pending changes. |
| `.ag-cell-batch-edit` class | `.htPendingCell` class | |
| `.ag-row-batch-edit` class | No row class for edited rows | `.htPendingRow` marks a new row, `.htPendingRemoved` a removed one. |
| Rows cannot be added or removed in a batch | Rows and columns are part of the pending changes | See [Add and remove rows and columns](#add-and-remove-rows-and-columns). |
```

This page is not a `migrating-from-*` page, so its `metaTitle:` keeps the standard shape.

- [ ] **Step 8: "Related API reference".** A list in the shape the saving-data page ends with: the option, the plugin page, the five hooks, `afterChange`.

- [ ] **Step 9: Links from other pages.** In `docs/content/guides/getting-started/saving-data/saving-data.md`, after the intro paragraph of "Save changes using a callback":

```markdown
To save only when the user confirms, hold the edits as [pending changes](@/guides/data-management/pending-changes/pending-changes.md) and save them all at once.
```

In the server-side data guide (the file map's `grep`), in its limitations section, one sentence: the `PendingChanges` plugin is not available with `dataProvider`, linked the same way. Leave both pages' `menuTag` as it is (a link is not a substantive change).

- [ ] **Step 10: Read the page as its reader**, top to bottom, in the dev server, once per framework. Check: no en dash, no banned word (`grep -n -i "simply\|just \|easy\|allows you to\|in order to\|note that" docs/content/guides/data-management/pending-changes/pending-changes.md` prints nothing), every heading in sentence case, every internal link resolves (the dev server logs a broken `@/` link), the first product mention reads "Handsontable DataGrid". Run the `writing:brand-voice` self-check on the page text.

- [ ] **Step 11: Gates and commit**

```bash
npm run docs:validate-api-guide-links --prefix docs
npm run docs:test:plugins --prefix docs
npm run test:unit --prefix handsontable -- --testPathPattern='jsdocLinkSyntax'
git add docs/content/guides
git commit -m "DEV-4370: Finish the pending changes guide and link it from the saving and server-side data guides"
```

`jsdocLinkSyntax` scans `docs/content` too, which is why it runs here.

---

### Task 8: A full docs build

- [ ] **Step 1: Build**

```bash
npm run build:types --prefix handsontable
npm run build --prefix docs
```
Expected: the build finishes; it runs `docs:validate-api-guide-links`, `docs:api`, `docs:validate-highlights`, `docs:validate-added-in` and `docs:validate-layer-order` on the way. A failure names its page.

- [ ] **Step 2: Nothing generated is staged**

```bash
git status --short docs
```
Expected: clean (the API pages are ignored). If the build rewrote a tracked file, read the diff before deciding; do not commit a build artifact.

No commit in this task unless Step 1 forced a fix.

---

### Task 9: Knowledge file and spec

- [ ] **Step 1: `handsontable/src/plugins/pendingChanges/AGENTS.md`.**

  - "Known limits" under "Sorting, filters and summaries": replace the `dataProvider` bullet with: "`dataProvider` is a hard conflict (`registerConflict()` at the top of `pendingChanges.ts`): the plugin stays off, with a warning, while the setting is truthy. `#reapplyCommittedViews()` still skips for a `hasExternalDataSource` listener an application adds itself."
  - The stage 5 section: replace "No 'Restore row' UI or unmark API" with the rule of Decision 5 (physical indexes, one operation, the item hidden unless the selection touches a mark, API only in `'hide'`).
  - "Before release", "Translations": add the two menu phrases to the count.
  - A new section "Docs and wrappers (stage 8)": where the guide and its examples live; that the API pages are generated from JSDoc and git-ignored, and the four registrations a renamed plugin page needs; that the wrappers need no source change and which three specs pin them.
  - "Testing": the new unit suites (`dataProviderConflict`, `restoreStructure`) and the three wrapper commands.

- [ ] **Step 2: The spec** (`.ai/specs/2026-12-08-pending-changes-design.md`).

  - "Methods": add `restoreRows(rows)` and `restoreColumns(columns)`.
  - "Interactions", the `dataProvider` bullet: "registered as a hard conflict: the plugin stays off while `dataProvider` is set."
  - "Out of scope for PR 1" stays as it is (provider support is still later).

- [ ] **Step 3: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/AGENTS.md .ai/specs/2026-12-08-pending-changes-design.md
git commit -m "DEV-4370: Record the dataProvider conflict, the restore API and the docs in the PendingChanges knowledge file"
```

---

### Task 10: The changelog entry – prepared now, written after the PR exists

The flow is PR first (`changelog-creation`): the file is `<repo-root>/.changelogs/<PR-number>.json`, and a guessed number goes stale.

- [ ] **Step 1 (now): Settle the title.** One entry, `type: added`, `framework: none`, `breaking: false`, `issuesOrigin: private`. Past tense, user-facing, ends with a period, no `@/api/…` link (it renders verbatim into `CHANGELOG.md` and the GitHub release):

> Added the `PendingChanges` plugin, which holds cell edits and added or removed rows and columns as pending changes that you review, then save or discard all at once.

If stage 5's ColumnSummary fix (a summary range left shifted after a vetoed row removal) changes behavior on a grid without the plugin, fold it in as a second sentence: "Fixed column summaries pointing at the wrong rows after a `beforeRemoveRow` hook cancelled a removal." One file either way.

- [ ] **Step 2 (now): Check what the branch already adds**

```bash
git fetch origin develop
git diff --name-only --diff-filter=A origin/develop...HEAD -- '.changelogs/*.json'
```
Expected: no output. A file here was hand-written by an earlier stage: delete it and keep its text for Step 3.

- [ ] **Step 3 (WAITS for the PR number – Marek opens the PR):**

```bash
node bin/changelog entry --issuesOrigin private --issueOrPR <PR> --type added --no-breaking --framework none \
  "Added the \`PendingChanges\` plugin, which holds cell edits and added or removed rows and columns as pending changes that you review, then save or discard all at once."
git add .changelogs/<PR>.json
git commit -m "DEV-4370: Add changelog entry for PR #<PR>"
```

Never write the JSON by hand. The reference links for the new option, hooks and methods are added later on the docs changelog page at release time (`.changelogs/README.md`, "Publishing to the docs changelog page"); nothing to do now.

---

### Task 11: PR preparation checklist (do NOT open the PR)

Load `pr-creation` and `writing:pr-description-writing`. The output of this task is a body file and a list for Marek, nothing pushed.

- [ ] **Step 1: Pre-flight, all green**

```bash
npm run eslint --prefix handsontable
npm run stylelint --prefix handsontable
npm run build --prefix handsontable
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges'
npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'
npm run test:types --prefix handsontable
npm run test --prefix wrappers/react-wrapper
npm run test --prefix wrappers/vue3
npm run test --prefix wrappers/angular-wrapper
cd tests && npx playwright test --project=e2e-main --project=e2e-horizon --project=e2e-classic e2e/pending-changes*.spec.ts; cd ..
npm run test:tooling
```
Expected: PASS. Keep the final line of each for the "Commands run" section.

- [ ] **Step 2: The visual budget number.** The marker's N is the full-tier golden total after the change, and it must equal what the file sums to:

```bash
node -e "const b=require('./visual-tests/visual-budget.json');console.log(Object.values(b.prefixes).reduce((a,c)=>a+c,0))"
git diff origin/develop...HEAD -- visual-tests/visual-budget.json
```
Write the first number into the marker, and the reason from the diff (stage 2 raised five prefixes by one for `pending-changes-show-previous`; stage 5 added `pending-changes-structure`).

- [ ] **Step 3: One task ID only.** The title, the body and every commit may name `DEV-4370` and no other ID:

```bash
git log origin/develop..HEAD --format=%s%n%b | grep -oE '\b[A-Z]{2,}-[0-9]+\b' | sort -u
```
Expected: `DEV-4370` only. Another ID in a commit message is reported to Marek (the squash message is his to write); it cannot be edited out of pushed history, and nothing is pushed yet.

- [ ] **Step 4: Write the body file.** Start from the live template (`cat .github/PULL_REQUEST_TEMPLATE.md`) and mirror every `###` heading and checklist line. Write it with the Write tool to `/tmp/pr-body-DEV-4370.md` (add `-2` if one exists). Content:

  - **Title:** `DEV-4370: Add the PendingChanges plugin`
  - **Context** (starts with "The PR adds", SMART, short): what the plugin does in two sentences; AG Grid Batch Editing parity plus rows and columns; the two core seams (`CellValueOverlay` in `DataMap` / `DataSource`, `_runOnCommittedValues()`), and the one-line cost without the plugin (a `null` check per read and write); what is deliberately out (`dataProvider` support, a built-in bar, `showImpact` if stage 9 is not in).
  - **On its own line, outside any HTML comment:** `[visual budget: <N> – pending-changes decoration and structure captures]`.
  - **Test evidence:** unit `handsontable/src/plugins/pendingChanges/__tests__/` and `handsontable/src/__tests__/core/valueOverlay*`; E2E `tests/e2e/pending-changes*.spec.ts`; type tests `__tests__/pendingChanges.types.ts` and `src/__tests__/core/settings.types.ts`; wrapper specs (Task 3); visual specs `visual-tests/tests/js-only/pending-changes/*.spec.ts`; performance `performance-tests/scenarios/sorting-pending-changes` (and stage 5's scenario); demo `tests/fixtures/demo/pending-changes.html`.
  - **Commands run:** Step 1's commands and final lines.
  - **Types of changes:** "New feature or improvement" ticked, and "Additional language file or change to the existing one (translations)" ticked (22 language files gained phrases).
  - **Related issue(s):** `1. DEV-4370`.
  - **Checklist:** guidelines and CLA ticked; "My change requires a change to the documentation" ticked (the guide is in the PR); **MANUAL QA NEEDED ticked**, with the one line: "Screen reader reading of a changed cell (name 'new value changed from old value', description 'unsaved change') with NVDA + Firefox and VoiceOver + Safari; automation asserts the accessibility tree, not what a reader says." Ticking it means the `Requires Manual QA` label after the PR exists (`gh pr edit <number> --add-label "Requires Manual QA"`; Marek's call).
  - **A "Before release" section** at the end of Context, three bullets, each a thing a reviewer must not assume is done:
    1. **Figma.** The pending-changes tokens exist in code only. Before release: add `component/pending-changes/*` to the Handsontable Design System (file `LGHQ25fTQMJouoO4qSdZJV`, `themes` collection), export a real `tokens.json`, run `npm run generate:themes`; the run must leave `src/themes/static` unchanged.
    2. **Contrast.** The designer's decision on the marker and old-value colors is open (the table in `AGENTS.md`); the axe page for the feature is not in the scan until then.
    3. **Translations.** N phrases in 21 non-English language files are machine translations and need a native review. Get N from `grep -c "PENDING_CHANGES_" handsontable/src/i18n/languages/pl-PL.ts`, and list the constants.
  - `ClickUp task: https://app.clickup.com/t/9015210959/DEV-4370`

- [ ] **Step 5: Check the body**

```bash
grep -oE '\b[A-Z]{2,}-[0-9]+\b' /tmp/pr-body-DEV-4370.md | sort -u
grep -n "visual budget" /tmp/pr-body-DEV-4370.md
grep -c "MANUAL QA NEEDED" /tmp/pr-body-DEV-4370.md
```
Expected: `DEV-4370` only; the marker on a line that is not inside `<!-- -->`; `1`. Then run the `writing:pr-description-writing` self-review (word counts included).

- [ ] **Step 6: Hand over.** Report to Marek: the body file path, the title, the commands he runs (`gh pr create --draft --base develop --title … --body-file …`, then `node scripts/claude/pr-labels.mjs`, then Task 10 Step 3, then the labels script again), and the three "Before release" items. **Stop here. Do not push, do not create the PR.**

---

### Task 12: The axe page and the coverage entries – BLOCKED until the colors are final

**Do not start this task until the designer has decided the contrast table in `AGENTS.md` ("Before release") and the token values are in code.** It is stage 2 Task 10, unchanged, plus the screen reader map. Load `handsontable-a11y`; read `tests/AGENTS.md`, "Adding a page" and "Coverage: every plugin and editor is accounted for".

- [ ] **Step 1: The failing tooling test** – in `tests/a11y/coverage.mjs`, replace the `pendingChanges` entry:

```js
  pendingChanges: { pages: ['pending-changes'] },
```

```bash
node --test tests/lib/__tests__/a11y-coverage.test.mjs
```
Expected: FAIL, page id `pending-changes` is not in `pages.mjs`.

- [ ] **Step 2: Add the page** – `tests/a11y/pages.mjs`, after the `async-values` entry:

```js
  { id: 'pending-changes', fixture: 'pending-changes.html', query: 'edits=1&showPrevious=1', state: 'none',
    surface: 'changed cells: the pending background, the marker, the crossed-out old value and the description' },
```

The fixture is the one the decoration spec uses (`tests/fixtures/demo/pending-changes.html`, `AGENTS.md`, "Testing"). It must leave a changed text cell (with the old value) and a changed checkbox at rest for `?edits=1`, so the scan needs no opener; if the parameter does not exist, add it to the fixture (two `setDataAtCell()` calls after init, behind the parameter). If stage 5 is in, a second page scans the structure fixture:

```js
  { id: 'pending-changes-structure', fixture: 'pending-changes-structure.html', query: 'removed=strike&marks=1', state: 'none',
    surface: 'a new row and a row marked for removal: the row background, the header marker and the strike line' },
```

and the coverage entry lists both ids.

- [ ] **Step 3: The screen reader map.** `tests/screenreader/coverage.mjs` needs an entry for every catalog page, and its `pendingChanges` plugin entry is stale (it says the plugin announces nothing). No scenario can be recorded locally (the goldens come from NVDA and VoiceOver runs), so both become honest gaps:

```js
  // in SR_PAGE_COVERAGE
  'pending-changes': { gap: 'a changed cell reads "unsaved change" and, with showPrevious, "changed from <old>"; no scenario reads it yet' },
```

```js
  // the plugin entry
  pendingChanges: { gap: 'changed cells carry a description and a name suffix, and commit and discard announce; no scenario reads them yet' },
```

Raise `SR_GAP_LIMIT` by the number of gaps added (the test fails on a new gap until the limit says so), and say in the PR description that a `pending-changes` scenario is owed.

- [ ] **Step 4: The tooling tests**

```bash
node --test tests/lib/__tests__/a11y-coverage.test.mjs tests/lib/__tests__/a11y-baseline.test.mjs \
  tests/lib/__tests__/a11y-check-run.test.mjs tests/lib/__tests__/screenreader-coverage.test.mjs
```
Expected: PASS.

- [ ] **Step 5: Run the scan**

```bash
npm --prefix handsontable run build:umd
npm --prefix handsontable run build:styles.min
npm --prefix handsontable run build:themes-css.min
npm --prefix tests run test:a11y -- -g " pending-changes on main$"
npm --prefix tests run test:a11y -- -g " pending-changes on horizon$"
npm --prefix tests run test:a11y -- -g " pending-changes on classic$"
```
Expected: no `new` finding in `tests/test-results/a11y/a11y-findings.json`. A `color-contrast` finding on a pending cell means the colors are not final after all: stop, it is never a baseline entry. The same run opens the page dark and right to left (`a11y/discovery-targets.spec.ts`); both must build.

- [ ] **Step 6: Update the knowledge file** – in `AGENTS.md`, "Before release", replace "The axe page … Blocked on the color decision above" with where the page is and how to run it, and take the contrast table out once every row passes.

- [ ] **Step 7: Commit**

```bash
git add tests/a11y/pages.mjs tests/a11y/coverage.mjs tests/screenreader/coverage.mjs tests/fixtures/demo \
  handsontable/src/plugins/pendingChanges/AGENTS.md
git commit -m "DEV-4370: Scan the PendingChanges decoration in the axe suite"
```

---

## What this stage cannot do (known limits)

1. **The PR is not opened and nothing is pushed.** Task 10 Step 3 and the labels wait for Marek.
2. **Task 12 is blocked** on the designer.
3. **No screen reader scenario** for the feature; two honest gaps are recorded instead (Task 12).
4. **`dataProvider` blocks on the setting**, complete or not (Decision 1).
5. **"Restore row" is absent in `removed: 'hide'`**; the API covers it.
6. **Examples for the sections of Task 7 are snippets**, not executed examples (Decision 4).
7. **The AG Grid names** are verified by a person reading AG Grid's page (Assumption 9); nothing in CI checks them.

## Open questions for Marek

None blocks Tasks 1 to 9.

1. **No hook fires when the set of pending changes changes** (only `afterStartChanges`, once per session). The guide's example enables **Save** on `afterStartChanges` and cannot show a live "N unsaved changes" count, and a cell typed back to its saved value leaves **Save** enabled with nothing to save. Ship the docs with that and leave a counter to the later built-in bar, or add one hook (`afterPendingChange`?) in this PR?
2. **MANUAL QA NEEDED** is planned as ticked (screen reader reading). It holds the Tests run for a manual-qa approval. Tick it, or cover the reading only by the owed scenario?

## Out of this stage

- `showImpact`, `dependsOn`, `getChanges().affected` (stage 9).
- `dataProvider` support, a built-in unsaved-changes bar (later PRs).
- A screen reader scenario and its goldens.
- The Figma tokens and the `tokens.json` export (before release, not before the PR).
