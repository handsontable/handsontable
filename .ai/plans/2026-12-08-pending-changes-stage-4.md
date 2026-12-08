# PendingChanges – Stage 4 Implementation Plan (validation gate, validations in flight, the bypass source)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `commit()` never writes a set the user did not finish. It refuses while a pending cell is invalid (`blockCommitOnInvalid`, declared since stage 1 and inert until now), and while a change still waits for its validator. A new `commitAsync()` waits for those validations and then commits. An open editor is saved by a commit and cancelled by a discard (AG Grid parity). A write with the `'pendingChanges.bypass'` source to a cell that holds a pending value becomes that cell's new committed value, and the grid keeps showing the user's value. `autoStart: false` gets its E2E flow.

**Architecture:** Everything lives in the plugin (`pendingChanges.ts`, `pendingStore.ts`) and reuses what core already has. The validations in flight are read from core's own list of change sets that wait for their validators (`Core#_getWaitingChangeSets()`), the same list ColumnSorting's header sort waits on. The wait listens to `postAfterValidate` and runs the commit through `Core#_runAfterValidatorAnswer()`, so it leaves the edit's undo step first. No core file changes in this stage.

**Tech Stack:** TypeScript, Jest (jsdom) unit tests, Playwright E2E in `tests/e2e/`.

**Spec:** `.ai/specs/2026-12-08-pending-changes-design.md` ("Methods", "Commit", "Discard", "Core change 1", "Implementation stages" item 4). Earlier plans: `.ai/plans/2026-12-08-pending-changes-stage-1.md`, `-stage-2.md`, `-stage-3.md`.

**Branch and ticket:** `feature/DEV-4370_Pending-Changes`, ClickUp DEV-4370. Every commit subject starts with `DEV-4370: `.

**Prerequisite:** stage 3 is committed (`git log --oneline -3` shows `DEV-4370: Record the sorting A/B numbers under PendingChanges` or later).

---

## Decisions by Marek (2026-12-08) – these override anything below

1. **A bypass write to a cell that holds a pending value rebases the cell.** The data source gets the server value, and it becomes the cell's new committed value in the store. The grid keeps showing the user's pending value. `discard()` returns to the server value, `commit()` writes the user's value, and `getChanges()` reports `oldValue` = the server value. When the server value equals the pending value, the pending entry drops: nothing is left to change.

## Decisions (settled here, each with its reasoning)

### 1. `blockCommitOnInvalid`: the gate runs first, and `beforeCommitChanges` does not fire

`commit()` with `blockCommitOnInvalid: true` (the default) returns `false` and changes nothing while any pending cell has `valid === false`. The session stays open. The gate runs **before** `beforeCommitChanges`, as the spec's commit steps 1 and 2 order it.

Why no `beforeCommitChanges` on a blocked commit: the hook means "a commit is about to happen, veto it if you must". A blocked commit is not about to happen, so a listener that starts a save spinner or locks a form would start it for nothing, and there would be no `after` hook to stop it. The app learns the result from the `false` return value and from `getChanges().cells[].valid`, which already reports each cell. AG Grid's `commitBatchEdit` likewise does nothing (and fires nothing) while a cell is invalid.

The option is read at commit time (`getSetting()`), so `updateSettings({ pendingChanges: { blockCommitOnInvalid: false } })` applies to the next commit with no update work.

`valid` keeps the meaning it has since stage 1 (`#isEntryValid()`): the cell meta's `valid`, and a cell never validated, or with no visual position (trimmed), counts as valid.

### 2. A blocked commit is announced, politely

The user pressed "Save" and nothing visible happens on screen except the red cells that were already red. A sighted user sees them; a screen reader user hears nothing. So a commit refused by the gate announces "Changes not saved: 1 cell is invalid" or "Changes not saved: [count] cells are invalid".

- Through the same announcer and the same `#announce()` as "N changes saved": only with `ariaTags` on.
- **Polite, not assertive.** The skill's default for an error is assertive, but this is the result of a command the user gave and is waiting on, exactly like "N changes saved", and polite lets an app that reacts to the `false` return with its own message replace ours within 100 ms (the same reason the saved message goes before `afterChange`). An assertive message would cut off whatever the reader is saying and could not be replaced by the app's polite one.
- Two phrases, one and many, as for the saved message: the phrase formatters cannot pluralize and substitute in one call. The Slavic, Baltic, Arabic and Persian packs use "label: [count]" for the many form, as their saved phrase does, so no plural form is wrong.
- **Not announced:** a commit refused because nothing is pending, because `beforeCommitChanges` returned `false` (the app vetoed it and owns the message), or because validations are still in flight (transient; `commitAsync()` is the API for that case, and it announces the outcome when it commits or is blocked).
- The invalid cells themselves already carry `aria-invalid="true"` (`baseRenderer`), so the reader can find them.

**Accessibility plan**
- Surface: none new. One live-region message through `announce()` (`utils/a11yAnnouncer.ts`).
- Pattern: none (no role, no control).
- Names: none. Phrases `PENDING_CHANGES_ANNOUNCE_BLOCKED_INVALID_ONE` / `_MANY` in `i18n/constants.ts` and all 22 language files.
- Keyboard: none. No shortcut is added; the app calls `commit()`.
- Focus: none moves. An open editor that `commit()` saves closes the way Enter closes it, and the focus manager returns the focus to the cell (`#focusAfterEditorWait()` covers a validated save).
- Announcements: "Changes not saved: [count] cells are invalid", polite, once per refused commit, only with `ariaTags` on.
- Theme: none.
- Proof: unit `announcements.unit.js` (phrase, politeness, once, `ariaTags` off, the grid language), E2E `pending-changes-validation.spec.ts` (the polite region's text after a real edit, and the cell's `aria-invalid`). `tests/a11y/coverage.mjs` keeps its stage 2 entry (the axe page is still blocked on the colors).

### 3. Validations in flight: (a) + (b), on core's own list

An edit to a cell with a validator (every `numeric` cell) reaches the store when the validator answers, a microtask or more after `setDataAtCell()` or after the editor's Enter. A `commit()` made in that window committed the rest and left the late value for the next session: a partial set, silently.

Options:
- (a) `commit()` stays synchronous and returns `false` while validations are pending, plus `hasPendingValidations()`.
- (b) `commitAsync(): Promise<boolean>` waits for the validations in flight, then commits.
- (c) `commit()` returns a Promise only while validations are in flight. Rejected: a mixed return type breaks `if (plugin.commit())` in every app and every type test.

**Taken: (a) + (b).** `commit()` must never commit a partial set, and an app with a "Save" button wants one call that does the right thing; `commitAsync()` is that call. `commit()` stays for apps that already know nothing is in flight (and for the tests).

**Mechanism, reused from core, not invented.** Core keeps `waitingChangeSets`, the change sets made by `setDataAtCell()` and by editors that wait for their validators, exposed as the `@private` `Core#_getWaitingChangeSets()` (typed on `HotInstance`). A set leaves the list when its last validator answered and core has written it (`validateAndApplyChanges()`, `core.ts`: `waitingChangeSets.delete(changes)` then `applyChanges()`), and **before** that answer's `postAfterValidate` runs (`validateCell()`: `done()` drains the queue and applies, then `postAfterValidate`). `loadData()` drops every set. ColumnSorting's header sort waits on the same list (`columnSorting/AGENTS.md`, "A mid-edit cell must finish validating"), through `getWaitingEditorSaveChangeSets()`, which filters it to editor saves.

- `hasPendingValidations()` answers `true` while any set in `_getWaitingChangeSets()` has a source that is **not** pass-through (a pass-through set goes to the data source and never reaches the store), or while the plugin's own revalidation of a bypassed cell runs (Decision 7). It counts **every** waiting set, API writes included, unlike ColumnSorting, which counts only editor saves: the demo case is an API write (`setDataAtCell()` of a numeric cell), and a late API write is exactly what a commit would leave behind. ColumnSorting excluded API writes because a validator that never answers would block every later header sort; here it blocks one promise, which `loadData()` and disabling the plugin settle (below).
- Not `Core#_hasPendingValidation()`: that counter is decremented before the change is written ("an `afterChange` listener of the last answer already reads `false`"), so it can read "done" while the value is not in the store yet. The set list is removed in the same step that writes.
- `commitAsync()` saves the open editor (Decision 4), then: nothing in flight → `Promise.resolve(commit())`, committed synchronously in the call. Otherwise it stores one wait and returns its promise. The plugin's `postAfterValidate` listener (registered in `enablePlugin()`, `orderIndex: Number.MAX_SAFE_INTEGER` like ColumnSorting's, so editor listeners decide first) re-checks `hasPendingValidations()` on every answer; so does the end of a revalidation. When nothing is left, it schedules the commit with `hot._runAfterValidatorAnswer()`: `postAfterValidate` runs inside the answer's hold on the edit's operation, and a commit started there would join the edit's undo step. `_runAfterValidatorAnswer()` runs it once the outermost answer has released that hold, in the same task.
- **The wait commits what the store holds then**, not a snapshot: a value that landed during the wait (another cell typed meanwhile) goes in too, because the commit flushes the store as it is. Sets made after the call are waited for as well: waiting for "everything" is what "never a partial set" means, and a stream of edits arriving faster than validators answer is not a real case.
- **A second `commitAsync()` while one waits returns the same promise.** A double click on "Save" commits once.
- **Settled with `false`:** `afterLoadData` (the load drops the sets and the store), `disablePlugin()` (the store is gone), and when an editor is open once the validations are done (the validator refused the value under `allowInvalid: false` and reopened the editor, or the user began another edit): committing then would leave the open edit out.
- **Blocked by the gate after the wait:** resolves `false` and announces the blocked commit (Decision 2), because the wait ends in a real commit attempt.
- Known limit, shared with ColumnSorting: a validator that never answers, or throws asynchronously, keeps its set in core's list, so the promise waits until `loadData()` or `pendingChanges: false`. `commit()` meanwhile returns `false` and `hasPendingValidations()` returns `true`, so the app can tell.

### 4. An open editor: `commit()` saves it, `discard()` cancels it

Today `commit()` ignores an open editor: the typed value stays in the editor, and the next Enter puts it into the next session (with `autoStart: false` and the session closed by the commit, straight into the data source, with an `afterChange` the app did not expect from the pending flow). AG Grid's `commitBatchEdit` stops editing and keeps the editor's value; its `cancelBatchEdit` stops editing and drops it.

- **`commit()` and `commitAsync()` first save an open editor** (`hot._getEditorManager().closeEditorAndSaveChanges()`, the call core makes for an outside click), only while a session is open, and only for an editor that is open and not already waiting. A text cell's save lands synchronously, so `commit()` then commits it in the same call. A validated cell's save waits for its validator, so `commit()` then returns `false` (Decision 3) and the value is pending, not lost; `commitAsync()` waits for it and commits it. This is the one case where a `false` from `commit()` has a side effect, and it is the side effect the user asked for (the editor's value is saved, exactly as Enter would).
- **`discard()` cancels an open editor** (`closeEditorAndRestoreOriginalValue()`), but only when it goes ahead (after `beforeDiscardChanges` let it through). A `false` from `discard()` changes nothing, so a vetoed discard does not throw away what the user is typing. With nothing pending, `discard()` returns `false` and leaves the editor open: the typed value is not a change yet.
- Refusing a commit while an editor is open (the third option) was rejected: it makes the common case, "type, then press Ctrl+S or Save", fail every time.

### 5. `discard()` refuses while validations are in flight

A late value that lands after a discard became pending again in the reopened session (or, with `autoStart: false`, went straight to the data source): the user discarded, and the edit came back. The late set cannot be cancelled from the plugin without inventing a set tracker of its own. So `discard()` returns `false` and changes nothing while `hasPendingValidations()` is `true`, symmetric with `commit()`. In practice the window is a microtask: a click on a "Discard" button closes the editor on mousedown, and the validator has answered before the click. No `discardAsync()`: an app that discards programmatically right after a write can wait on `hasPendingValidations()`.

### 6. `discard()` revalidates the cells it put back that were invalid

Found while planning: the validator writes `valid` on the cell meta for the pending value, and `discard()` never touches it. A discarded invalid edit leaves `htInvalid` and `aria-invalid` on the committed value it restored. `discard()` therefore runs the cell's validator again on the restored value for every discarded cell whose pending value was invalid (`valid === false` in the change set), through `hot.validateCell(hot._getValueToValidate(row, column), hot.getCellMeta(row, column), …, 'pendingChanges.revalidate')`, the call `_validateCells()` makes, and renders on each answer. A cell whose pending value was valid is left alone: its meta says valid, which is what it said before the edit in every grid that validates only edits. Known limit: a committed value that was already invalid before a valid edit reads valid after the discard, until it is validated again.

### 7. The bypass source on a cell that holds a pending value (Marek's decision 1)

- **Where.** `#onOverlayWrite()` already declines pass-through sources. For `'pendingChanges.bypass'`, when the store holds the cell, it first calls `PendingStore#rebase(physicalRow, prop, value)`: the record's committed value becomes `value`, or the record drops when `value` equals the pending value (`Object.is`, the store's own comparison). The write still returns `false`, so the data source is written. `value` is the final value: `DataSource#setAtCell()` runs `modifySourceData` before it offers the write (`dataSource.ts`, lines 324 and 336), and `DataMap#setAtPhysicalRow()` offers it after `valueSetter` and `modifyData`.
- **No new hook.** `afterChange` already fires for the bypass write (pass-through, `holdChanges()` answers `false`), so the app knows a server value landed. A hook for "the user's pending value now conflicts with a server value" (`afterPendingBaselineChange`) is a product question for later; nothing in this stage needs it, and `getChanges()` shows the new `oldValue` at any time. Documented. One trap documented with it: the bypass write's `afterChange` tuple has the **displayed** value as its old value (the pending one, because `setDataAtCell()` reads the old value through the overlay), not the previous committed value.
- **Rendering.** The cell keeps its decoration. With `showPrevious` the crossed-out value is now the server value. Under `renderMode: 'onChange'` a cell repaints when its displayed value or its meta version changes, and neither does here (the pending value is still shown; `setSourceDataAtCell()` runs no validator), so `#rebaseCell()` calls `markCellChanged()`. An equal value that drops the entry is marked too: the decoration has to come off.
- **Validity.** A `setDataAtCell(…, 'pendingChanges.bypass')` write is validated, and its answer writes `valid` for the **server** value onto the meta of a cell that shows, and will commit, the **pending** value. With `blockCommitOnInvalid` that let an invalid pending value through a valid server push, and blocked a valid one behind an invalid push. So when the cell stays pending and has a validator, the plugin validates the pending value again (`#revalidatePending()`), in a microtask after the write (a `beforeValidate` listener must not run inside a data write), counted in `hasPendingValidations()` until it answers, so neither `commit()` nor `commitAsync()` reads the server value's validity. A `setSourceDataAtCell()` bypass is revalidated too: it is one validator call per server push to an edited cell, and telling the two paths apart in `write()` is not possible.
- **Undo.** The undo journal reads old and new values through the overlay (`writeChange()`), so a bypass write to a cell that stays pending journals nothing (old and new read the same pending value): Ctrl+Z does not undo a server push. That is right for a server value. Stage 6 owns the rest.

### 8. Anything else stage 4 lists

- The spec's stage 4 line also names **`autoStart: false`**. Its behaviour is complete and unit-tested since stage 1 (`commitDiscard.unit.js`, `editing.unit.js`, `updateSettings.unit.js`). What is missing is the spec's E2E item "`autoStart: false` flow": Task 10 adds the fixture param, Task 12 the spec.
- The spec's E2E list also names `blockCommitOnInvalid` and `'pendingChanges.bypass'`: Tasks 11 and 12.
- The plugin `AGENTS.md` has no TODO tagged stage 4. Its "Known limits" list has one item this stage closes: "A pass-through write to a cell that holds a pending value reaches the source, but the grid keeps showing the pending value, and `commit()` writes the pending value over it." Task 13 replaces it with the rebase rule.

---

## Assumptions to verify (guessed while planning; check before relying on them)

1. **A set is written before its last answer's `postAfterValidate`.** Read from `validateCell()` (`done(valid, true, answerMeta)` then `runHooks('postAfterValidate', …)`) and `validateAndApplyChanges()` (`hold.resume(() => applyChanges(…))` inside the queue's callback). Task 6, Step 2 proves it: the commit after the wait must contain the late value.
2. **`hot._getEditorManager()`, `_getWaitingChangeSets()`, `_runAfterValidatorAnswer()`, `_getValueToValidate()` and `_registerMicrotask()` are typed on `HotInstance`.** The first four are in `core/types.ts` (lines 334, 364, 366 and the `_getValueToValidate` entry); check `_registerMicrotask` with `grep -n "_registerMicrotask" handsontable/src/core/types.ts`. If it is missing, use `this.hot._registerTimeout(fn, 0)` (a task instead of a microtask; the counter covers the gap either way).
3. **`closeEditorAndSaveChanges()` on a text editor applies the value synchronously** (no validator: `validateChanges()` drains an empty queue at once). Task 5, Step 1 proves it.
4. **The editor's own `isWaiting()` is `true` right after a validated save**, so `#saveOpenEditor()` skips an editor that is already saving. `BaseEditor#finishEditing()` returns early on `isWaiting()` anyway.
5. **A validator that refuses an editor's value under `allowInvalid: false` reopens the editor** before the set leaves the list's last `postAfterValidate`, so the wait sees `isOpened() === true`. If it reopens later (`_runAfterValidatorAnswer()`), the check in `#settleCommitWait()` runs inside the same scheduled callback after it, which is why the check is there and not in the `postAfterValidate` listener. Task 6, Step 1 has the case.
6. **`setDataAtCell(…, 'pendingChanges.bypass')` reports the displayed (pending) value as the old value** in its `afterChange` tuple. Task 8, Step 1 pins it; if it reports the committed value, fix the test and the docs, not the code.
7. **`validateCell()` with a meta from `getCellMeta()` stores the answer on that meta and marks it changed** (`cellProperties.valid = valid; markCellMetaChanged(cellProperties)` in the answer), so a render repaints `htInvalid`.
8. **A bypass `setDataAtCell()` whose server value the validator refuses under `allowInvalid: false`** is never written, so no rebase runs; its answer still wrote `valid = false` on the meta of a cell that shows a pending value. Check in Task 9, Step 1 (last case). If the meta stays `false`, the fix is the same revalidation, started from an `afterValidate` listener for the bypass source; add it only if the case is red.
9. **`setSourceDataAtCell()` fires `afterChange` with its source** during a session for a pass-through source (Task 12 asserts `['pendingChanges.bypass']` for both write methods). If it fires none, or fires `afterSetSourceDataAtCell` only, change the E2E expectation for that method and say so in the `AGENTS.md` bypass bullet.
10. **The E2E fixture's `qty` column is `numeric` with the default `allowInvalid: true`**, so typing `abc` stores the text as pending and marks the cell invalid (`tests/fixtures/demo/pending-changes.html`).

---

## File map

| File | Change |
|---|---|
| `handsontable/src/plugins/pendingChanges/pendingStore.ts` | `rebase()` |
| `handsontable/src/plugins/pendingChanges/pendingChanges.ts` | the gate, `hasPendingValidations()`, `commitAsync()`, editor save and cancel, `discard()` refusal and revalidation, the bypass rebase and revalidation |
| `handsontable/src/i18n/constants.ts` | `PENDING_CHANGES_ANNOUNCE_BLOCKED_INVALID_ONE`, `_MANY` |
| `handsontable/src/i18n/languages/*.ts` (22 files) | the two phrases |
| `handsontable/src/plugins/pendingChanges/__tests__/pendingStore.unit.js` | `rebase()` cases |
| `handsontable/src/plugins/pendingChanges/__tests__/commitGate.unit.js` (create) | the gate |
| `handsontable/src/plugins/pendingChanges/__tests__/announcements.unit.js` | the blocked-commit message |
| `handsontable/src/plugins/pendingChanges/__tests__/validationsInFlight.unit.js` (create) | `hasPendingValidations()`, `commit()` and `discard()` refusing |
| `handsontable/src/plugins/pendingChanges/__tests__/openEditor.unit.js` (create) | the editor on commit and discard |
| `handsontable/src/plugins/pendingChanges/__tests__/commitAsync.unit.js` (create) | `commitAsync()` |
| `handsontable/src/plugins/pendingChanges/__tests__/discardValidity.unit.js` (create) | the revalidation on discard |
| `handsontable/src/plugins/pendingChanges/__tests__/bypassBaseline.unit.js` (create) | the rebase, the repaint, the revalidation |
| `handsontable/src/plugins/pendingChanges/__tests__/pendingChanges.types.ts` | the two methods |
| `tests/fixtures/demo/pending-changes.html` | `?autoStart=` param |
| `tests/fixtures/pages/PendingChangesPage.ts` | `commitAsync()`, `hasPendingValidations()`, `start()`, `isActive()`, `writeWithBypass()` |
| `tests/fixtures/pages/PendingChangesDecorationPage.ts` | `autoStart` option |
| `tests/e2e/pending-changes-validation.spec.ts` (create) | the gate, the announcement, the editor, `commitAsync()` |
| `tests/e2e/pending-changes-session.spec.ts` (create) | the bypass rebase on screen, `autoStart: false` |
| `handsontable/src/plugins/pendingChanges/AGENTS.md` | "Validation and the bypass source (stage 4)", known limits, testing |
| `.ai/specs/2026-12-08-pending-changes-design.md` | methods, commit and discard steps, bypass, stage 4 status |
| `handsontable/src/dataMap/metaManager/metaSchema.ts` | `pendingChanges` JSDoc |

No core file, no hook, no option, no theme token, no CSS changes.

---

### Task 0: Environment and baseline

- [ ] **Step 1: Node 22 + pnpm** (same as stage 1 Task 0)

```bash
cd /Users/marekmartuszewski/Sites/handsontable2
nvm use 22 || nvm install 22
corepack enable && corepack prepare pnpm@10.30.2 --activate
pnpm install
```

- [ ] **Step 2: Stages 1 to 3 are green**

```bash
git log --oneline -5
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'
npm run test:unit --prefix handsontable -- --testPathPattern='i18n'
```
Expected: PASS. If anything is red, stop and report: this stage builds on all three.

---

### Task 1: `PendingStore#rebase()`

**Files:** `handsontable/src/plugins/pendingChanges/pendingStore.ts`, `__tests__/pendingStore.unit.js`.

- [ ] **Step 1: Write the failing test** (append inside the top-level `describe` of `pendingStore.unit.js`):

```js
  describe('rebase()', () => {
    it('replaces the committed value of a held cell and keeps its pending value', () => {
      const store = new PendingStore();

      store.set(0, 'a', 'old', 'user');
      store.rebase(0, 'a', 'server');

      expect(store.getCommitted(0, 'a')).toBe('server');
      expect(store.get(0, 'a')).toBe('user');
      expect(store.entries()).toEqual([{ physicalRow: 0, prop: 'a', oldValue: 'server', newValue: 'user' }]);
    });

    it('drops the cell when the new committed value equals the pending one', () => {
      const store = new PendingStore();

      store.set(0, 'a', 'old', 'user');
      store.set(1, 'a', 'x', 'y');
      store.rebase(0, 'a', 'user');

      expect(store.has(0, 'a')).toBe(false);
      expect(store.size).toBe(1);
    });

    it('does nothing for a cell it does not hold', () => {
      const store = new PendingStore();

      store.rebase(0, 'a', 'server');

      expect(store.size).toBe(0);
      expect(store.has(0, 'a')).toBe(false);
    });

    it('keeps the new committed value through a later edit of the cell', () => {
      const store = new PendingStore();

      store.set(0, 'a', 'old', 'user');
      store.rebase(0, 'a', 'server');
      store.set(0, 'a', 'ignored', 'user2');

      expect(store.getCommitted(0, 'a')).toBe('server');
      store.set(0, 'a', 'ignored', 'server');
      expect(store.has(0, 'a')).toBe(false);
    });
  });
```

- [ ] **Step 2: Run**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/pendingStore'`
Expected: FAIL, `store.rebase is not a function`.

- [ ] **Step 3: Implement** (in `PendingStore`, after `getCommitted()`):

```ts
  /**
   * Replaces the committed value of a cell the store holds: the data source got a new value while the user's
   * value stays pending (a `'pendingChanges.bypass'` write). The cell drops when the new committed value equals
   * the pending one, as a `set()` back to the committed value does. A cell the store does not hold is left
   * alone.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @param {*} committed What the data source holds now.
   */
  rebase(physicalRow: number, prop: CellProp, committed: unknown): void {
    const record = this.#rows.get(physicalRow)?.get(prop);

    if (record === undefined) {
      return;
    }

    if (Object.is(committed, record.pending)) {
      this.delete(physicalRow, prop);

      return;
    }

    record.committed = committed;
  }
```

- [ ] **Step 4: Run** the same command. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/pendingStore.ts handsontable/src/plugins/pendingChanges/__tests__/pendingStore.unit.js
git commit -m "DEV-4370: Let the PendingChanges store take a new committed value"
```

---

### Task 2: The validation gate

**Files:** `pendingChanges.ts`, `__tests__/commitGate.unit.js` (create).

- [ ] **Step 1: Write the failing test** (`commitGate.unit.js`):

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

// The validator answers in a microtask; one task later the value is in the store.
const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

function isNumber(value, callback) {
  callback(typeof value === 'number');
}

// `blockCommitOnInvalid` (default `true`): `commit()` refuses while any pending cell is invalid. The gate
// runs before `beforeCommitChanges`, so a refused commit fires nothing.
describe('PendingChanges commit gate', () => {
  let container;
  let hot;
  let data;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  function createGrid(pendingChanges = true, settings = {}) {
    data = [[1, 'a'], [2, 'b']];
    hot = new Handsontable(container, {
      data,
      columns: [{ validator: isNumber }, {}],
      pendingChanges,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot.getPlugin('pendingChanges');
  }

  it('refuses a commit while a pending cell is invalid, and changes and fires nothing', async() => {
    const beforeCommitChanges = jest.fn();
    const afterCommitChanges = jest.fn();
    const afterChange = jest.fn();
    const plugin = createGrid(true, { beforeCommitChanges, afterCommitChanges, afterChange });

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(1, 1, 'y');
    await nextTask();
    afterChange.mockClear();

    expect(plugin.commit()).toBe(false);
    expect(data).toEqual([[1, 'a'], [2, 'b']]);
    expect(plugin.isActive()).toBe(true);
    expect(plugin.getChanges().cells).toEqual([
      { physicalRow: 0, prop: 0, oldValue: 1, newValue: 'x', valid: false },
      { physicalRow: 1, prop: 1, oldValue: 'b', newValue: 'y', valid: true },
    ]);
    expect(beforeCommitChanges).not.toHaveBeenCalled();
    expect(afterCommitChanges).not.toHaveBeenCalled();
    expect(afterChange).not.toHaveBeenCalled();
  });

  it('commits once the invalid value is fixed', async() => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    await nextTask();
    hot.setDataAtCell(0, 0, 5);
    await nextTask();

    expect(plugin.commit()).toBe(true);
    expect(data[0][0]).toBe(5);
  });

  it('commits invalid values with blockCommitOnInvalid: false', async() => {
    const plugin = createGrid({ blockCommitOnInvalid: false });

    hot.setDataAtCell(0, 0, 'x');
    await nextTask();

    expect(plugin.commit()).toBe(true);
    expect(data[0][0]).toBe('x');
  });

  it('reads the option at commit time', async() => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    await nextTask();

    expect(plugin.commit()).toBe(false);

    hot.updateSettings({ pendingChanges: { blockCommitOnInvalid: false } });

    expect(plugin.commit()).toBe(true);
    expect(data[0][0]).toBe('x');
  });

  it('counts a pending cell that was never validated as valid', () => {
    const plugin = createGrid();

    // `setSourceDataAtCell()` runs no validator, so the cell meta has no `valid` flag.
    hot.setSourceDataAtCell(0, 0, 'x');

    expect(plugin.getChanges().cells[0].valid).toBe(true);
    expect(plugin.commit()).toBe(true);
  });
});
```

- [ ] **Step 2: Run**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/commitGate'`
Expected: FAIL in the first and the "reads the option" cases (`commit()` returns `true` today). The others pass already.

- [ ] **Step 3: Implement.** In `commit()`, right after `const changeSet = this.getChanges();` and before `beforeCommitChanges`:

```ts
    if (this.#refusesInvalidChanges(changeSet)) {
      return false;
    }
```

and the private method (after `#isEntryValid()`):

```ts
  /**
   * Tells whether `blockCommitOnInvalid` refuses the commit of a change set: the option is on and a pending
   * cell is invalid. Read at commit time, so an `updateSettings()` applies to the next commit. The gate runs
   * before `beforeCommitChanges`: a refused commit is not about to happen, so nothing is told it is.
   *
   * @param {object} changeSet The change set.
   * @returns {boolean}
   */
  #refusesInvalidChanges(changeSet: PendingChangeSet): boolean {
    if (this.getSetting('blockCommitOnInvalid') === false) {
      return false;
    }

    return changeSet.cells.some(({ valid }) => !valid);
  }
```

Update `commit()`'s JSDoc `@returns`: `` `false` when nothing is pending, a pending cell is invalid (`blockCommitOnInvalid`), or `beforeCommitChanges` returned `false`. ``

- [ ] **Step 4: Run** the same command. Expected: PASS. Then the whole plugin suite: `npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'`. Expected: PASS (`readState.unit.js` has an invalid pending cell but never commits it; if a stage 1–3 test commits an invalid cell, give that grid `blockCommitOnInvalid: false` and say why in the test).

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/plugins/pendingChanges/__tests__/commitGate.unit.js
git commit -m "DEV-4370: Refuse a PendingChanges commit while a pending cell is invalid"
```

---

### Task 3: Announce a refused commit

**Files:** `handsontable/src/i18n/constants.ts`, the 22 files in `handsontable/src/i18n/languages/`, `pendingChanges.ts`, `__tests__/announcements.unit.js`.

- [ ] **Step 1: Write the failing tests** (append inside the `describe` of `announcements.unit.js`):

```js
  function createValidatedGrid(settings = {}) {
    return createGrid({
      columns: [{ validator: (value, callback) => callback(typeof value === 'number') }, {}],
      data: [[1, 'b'], [2, 'd']],
      ...settings,
    });
  }

  const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

  it('announces a commit the gate refuses, politely, once', async() => {
    createValidatedGrid();

    hot.setDataAtCell(0, 0, 'x');
    await nextTask();
    announce.mockClear();

    expect(hot.getPlugin('pendingChanges').commit()).toBe(false);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Changes not saved: 1 cell is invalid', 'polite');
  });

  it('announces the number of invalid cells', async() => {
    createValidatedGrid();

    hot.setDataAtCell([[0, 0, 'x'], [1, 0, 'y'], [1, 1, 'z']]);
    await nextTask();
    announce.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(announce).toHaveBeenCalledWith('Changes not saved: 2 cells are invalid', 'polite');
  });

  it('announces nothing for a refused commit with ariaTags off', async() => {
    createValidatedGrid({ ariaTags: false });

    hot.setDataAtCell(0, 0, 'x');
    await nextTask();
    announce.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(announce).not.toHaveBeenCalled();
  });

  it('announces a refused commit in the grid language', async() => {
    Handsontable.languages.registerLanguageDictionary(plPL);
    createValidatedGrid({ language: 'pl-PL' });

    hot.setDataAtCell([[0, 0, 'x'], [1, 0, 'y']]);
    await nextTask();
    announce.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(announce).toHaveBeenCalledWith('Nie zapisano zmian. Nieprawidłowe komórki: 2', 'polite');
  });
```

- [ ] **Step 2: Run**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/announcements'`
Expected: FAIL in the three announcing cases (no call); the `ariaTags` case passes already.

- [ ] **Step 3: Add the constants** (`i18n/constants.ts`, after `PENDING_CHANGES_ANNOUNCE_DISCARDED`):

```ts
export const PENDING_CHANGES_ANNOUNCE_BLOCKED_INVALID_ONE =
  `${PENDING_CHANGES_NAMESPACE}announce.blockedInvalidOne`;
export const PENDING_CHANGES_ANNOUNCE_BLOCKED_INVALID_MANY =
  `${PENDING_CHANGES_NAMESPACE}announce.blockedInvalidMany`;
```

- [ ] **Step 4: Add the phrases** to every language file, after its `[C.PENDING_CHANGES_ANNOUNCE_DISCARDED]` line, as two lines:

```ts
  [C.PENDING_CHANGES_ANNOUNCE_BLOCKED_INVALID_ONE]: '<one>',
  [C.PENDING_CHANGES_ANNOUNCE_BLOCKED_INVALID_MANY]: '<many>',
```

| File | `<one>` | `<many>` |
|---|---|---|
| `en-US.ts` | `Changes not saved: 1 cell is invalid` | `Changes not saved: [count] cells are invalid` |
| `ar-AR.ts` | `لم يتم حفظ التغييرات: خلية واحدة غير صالحة` | `لم يتم حفظ التغييرات. عدد الخلايا غير الصالحة: [count]` |
| `cs-CZ.ts` | `Změny nebyly uloženy: 1 buňka je neplatná` | `Změny nebyly uloženy. Neplatné buňky: [count]` |
| `de-CH.ts` | `Änderungen nicht gespeichert: 1 Zelle ist ungültig` | `Änderungen nicht gespeichert: [count] Zellen sind ungültig` |
| `de-DE.ts` | `Änderungen nicht gespeichert: 1 Zelle ist ungültig` | `Änderungen nicht gespeichert: [count] Zellen sind ungültig` |
| `es-MX.ts` | `Cambios no guardados: 1 celda no es válida` | `Cambios no guardados: [count] celdas no son válidas` |
| `fa-IR.ts` | `تغییرات ذخیره نشد: ۱ خانه نامعتبر است` | `تغییرات ذخیره نشد. تعداد خانه‌های نامعتبر: [count]` |
| `fr-FR.ts` | `Modifications non enregistrées : 1 cellule non valide` | `Modifications non enregistrées : [count] cellules non valides` |
| `hr-HR.ts` | `Promjene nisu spremljene: 1 ćelija nije valjana` | `Promjene nisu spremljene. Nevaljane ćelije: [count]` |
| `it-IT.ts` | `Modifiche non salvate: 1 cella non valida` | `Modifiche non salvate: [count] celle non valide` |
| `ja-JP.ts` | `変更を保存できませんでした: 1 件のセルが無効です` | `変更を保存できませんでした: [count] 件のセルが無効です` |
| `ko-KR.ts` | `변경을 저장하지 못했습니다: 잘못된 셀 1개` | `변경을 저장하지 못했습니다: 잘못된 셀 [count]개` |
| `lv-LV.ts` | `Izmaiņas nav saglabātas: 1 šūna nav derīga` | `Izmaiņas nav saglabātas. Nederīgās šūnas: [count]` |
| `nb-NO.ts` | `Endringene ble ikke lagret: 1 celle er ugyldig` | `Endringene ble ikke lagret: [count] celler er ugyldige` |
| `nl-NL.ts` | `Wijzigingen niet opgeslagen: 1 cel is ongeldig` | `Wijzigingen niet opgeslagen: [count] cellen zijn ongeldig` |
| `pl-PL.ts` | `Nie zapisano zmian: 1 komórka jest nieprawidłowa` | `Nie zapisano zmian. Nieprawidłowe komórki: [count]` |
| `pt-BR.ts` | `Alterações não salvas: 1 célula é inválida` | `Alterações não salvas: [count] células são inválidas` |
| `ru-RU.ts` | `Изменения не сохранены: 1 ячейка недопустима` | `Изменения не сохранены. Недопустимых ячеек: [count]` |
| `sr-Latn-RS.ts` | `Izmene nisu sačuvane: 1 ćelija nije ispravna` | `Izmene nisu sačuvane. Neispravne ćelije: [count]` |
| `sr-SP.ts` | `Izmene nisu sačuvane: 1 ćelija nije ispravna` | `Izmene nisu sačuvane. Neispravne ćelije: [count]` |
| `zh-CN.ts` | `未保存更改：1 个单元格无效` | `未保存更改：[count] 个单元格无效` |
| `zh-TW.ts` | `未儲存變更：1 個儲存格無效` | `未儲存變更：[count] 個儲存格無效` |

`sr-SP.ts` writes its PendingChanges phrases in Latin script today (`Sačuvana 1 izmena`); keep it consistent with them. The 21 non-English phrases are machine translations: Task 13 adds them to the "Translations" item of `AGENTS.md`.

- [ ] **Step 5: Announce.** Import the two constants in `pendingChanges.ts` and change `#refusesInvalidChanges()`:

```ts
  #refusesInvalidChanges(changeSet: PendingChangeSet): boolean {
    if (this.getSetting('blockCommitOnInvalid') === false) {
      return false;
    }

    const invalidCount = changeSet.cells.filter(({ valid }) => !valid).length;

    if (invalidCount === 0) {
      return false;
    }

    // Polite, like "N changes saved": the result of a command the user waits on, and an app that answers the
    // `false` return with its own polite message replaces this one within 100 ms.
    this.#announce(invalidCount === 1
      ? this.hot.getTranslatedPhrase(PENDING_CHANGES_ANNOUNCE_BLOCKED_INVALID_ONE)
      : this.hot.getTranslatedPhrase(PENDING_CHANGES_ANNOUNCE_BLOCKED_INVALID_MANY, { count: invalidCount }));

    return true;
  }
```

- [ ] **Step 6: Run**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/announcements'
npm run test:unit --prefix handsontable -- --testPathPattern='i18n'
```
Expected: PASS (the i18n suite checks every language file carries every constant).

- [ ] **Step 7: Commit**

```bash
git add handsontable/src/i18n handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/plugins/pendingChanges/__tests__/announcements.unit.js
git commit -m "DEV-4370: Announce a PendingChanges commit refused for invalid cells"
```

---

### Task 4: `hasPendingValidations()`, and `commit()` / `discard()` refuse while validations are in flight

**Files:** `pendingChanges.ts`, `__tests__/validationsInFlight.unit.js` (create).

- [ ] **Step 1: Write the failing test** (`validationsInFlight.unit.js`):

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

// Column 0 has a validator that holds its callback until the test answers it, so a change to it stays in
// core's list of change sets waiting for their validators (`_getWaitingChangeSets()`) for as long as the test
// wants. Column 1 has no validator: its change is pending at once.
describe('PendingChanges validations in flight', () => {
  let container;
  let hot;
  let data;
  let held;

  beforeEach(() => {
    held = [];
    container = document.createElement('div');
    document.body.appendChild(container);
    data = [[1, 'a'], [2, 'b']];
    hot = new Handsontable(container, {
      data,
      columns: [{
        validator(value, callback) {
          held.push({ value, callback });
        },
      }, {}],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  async function answerAll(valid = true) {
    await nextTask();
    held.splice(0).forEach(({ callback }) => callback(valid));
    await nextTask();
  }

  it('reports a change that waits for its validator', async() => {
    const plugin = hot.getPlugin('pendingChanges');

    expect(plugin.hasPendingValidations()).toBe(false);

    hot.setDataAtCell(0, 0, 5);

    expect(plugin.hasPendingValidations()).toBe(true);

    await answerAll();

    expect(plugin.hasPendingValidations()).toBe(false);
  });

  it('refuses a commit while a change is in flight, and commits it with the rest once it landed', async() => {
    const plugin = hot.getPlugin('pendingChanges');
    const beforeCommitChanges = jest.fn();

    hot.addHook('beforeCommitChanges', beforeCommitChanges);
    hot.setDataAtCell(0, 1, 'x');
    hot.setDataAtCell(0, 0, 5);

    expect(plugin.commit()).toBe(false);
    expect(data[0]).toEqual([1, 'a']);
    expect(beforeCommitChanges).not.toHaveBeenCalled();

    await answerAll();

    expect(plugin.commit()).toBe(true);
    expect(data[0]).toEqual([5, 'x']);
  });

  it('refuses a discard while a change is in flight, so the late value cannot come back', async() => {
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 1, 'x');
    hot.setDataAtCell(0, 0, 5);

    expect(plugin.discard()).toBe(false);
    expect(hot.getDataAtCell(0, 1)).toBe('x');

    await answerAll();

    expect(plugin.discard()).toBe(true);
    expect(hot.getDataAtRow(0)).toEqual([1, 'a']);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('does not count a pass-through write that waits for its validator', () => {
    hot.setDataAtCell(0, 0, 5, 'pendingChanges.bypass');

    expect(hot.getPlugin('pendingChanges').hasPendingValidations()).toBe(false);
  });

  it('does not count validateCells(), which holds no change', () => {
    hot.validateCells();

    expect(hot.getPlugin('pendingChanges').hasPendingValidations()).toBe(false);
  });

  it('stops counting a change a loadData() dropped', async() => {
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 5);
    hot.loadData([[1, 'a']]);

    expect(plugin.hasPendingValidations()).toBe(false);
  });
});
```

- [ ] **Step 2: Run**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/validationsInFlight'`
Expected: FAIL, `plugin.hasPendingValidations is not a function`.

- [ ] **Step 3: Implement.** Add a field after `#showPrevious`:

```ts
  /**
   * The plugin's own validator calls still running: a bypassed cell's pending value validated again
   * (`#revalidatePending()`). Core does not list them, because they hold no change.
   */
  #revalidations = 0;
```

Add the public method after `hasChanges()`:

```ts
  /**
   * Checks whether a change waits for its validator. Such a change reaches the pending changes when the
   * validator answers, a moment after the edit (every `numeric` cell has a validator), so
   * {@link PendingChanges#commit} and {@link PendingChanges#discard} return `false` meanwhile, and
   * {@link PendingChanges#commitAsync} waits.
   *
   * @since 19.1.0
   * @returns {boolean} `true` while a change waits for its validator.
   */
  hasPendingValidations(): boolean {
    // Core's own list of the change sets that wait for their validators, the one ColumnSorting's header sort
    // waits on. A set leaves it in the step that writes it. A pass-through set goes to the data source and
    // never reaches the store, so it does not count.
    return this.#revalidations > 0 || this.hot._getWaitingChangeSets()
      .some(({ source }) => source === undefined || !PASS_THROUGH_SOURCES.has(source));
  }
```

In `commit()`, as the first lines:

```ts
    // A change still waiting for its validator would be left for the next session: never commit part of a set.
    if (this.hasPendingValidations()) {
      return false;
    }
```

In `discard()`, as the first lines:

```ts
    // A change still waiting for its validator would land after the discard and come back as pending.
    if (this.hasPendingValidations()) {
      return false;
    }
```

Update both `@returns`: add "a change waits for its validator (`hasPendingValidations()`)".

- [ ] **Step 4: Run** the same command, then `--testPathPattern='plugins/pendingChanges'`. Expected: PASS. A stage 1–3 test that commits right after a numeric write in the same task now gets `false`: such a test relied on the bug. Make it wait (`await nextTask()`) and note it in the commit message.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/plugins/pendingChanges/__tests__/validationsInFlight.unit.js
git commit -m "DEV-4370: Refuse a PendingChanges commit or discard while a change waits for its validator"
```

---

### Task 5: The open editor on commit and discard

**Files:** `pendingChanges.ts`, `__tests__/openEditor.unit.js` (create).

- [ ] **Step 1: Write the failing test** (`openEditor.unit.js`):

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { registerAllCellTypes } from 'handsontable/cellTypes';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerAllCellTypes();

const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

// `commit()` saves an open editor first (AG Grid's `commitBatchEdit` keeps the editor's value), and
// `discard()` cancels it, but only when the discard goes ahead.
describe('PendingChanges and an open editor', () => {
  let container;
  let hot;
  let data;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  function createGrid(pendingChanges = true, settings = {}) {
    data = [['a', 1], ['b', 2]];
    hot = new Handsontable(container, {
      data,
      columns: [{}, { type: 'numeric' }],
      pendingChanges,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot.getPlugin('pendingChanges');
  }

  function typeIntoEditor(row, column, value) {
    hot.selectCell(row, column);

    const editor = hot.getActiveEditor();

    editor.beginEditing();
    editor.setValue(value);

    return editor;
  }

  it('commit() saves the open editor of a text cell and commits its value in the same call', () => {
    const plugin = createGrid();
    const editor = typeIntoEditor(0, 0, 'typed');

    expect(plugin.commit()).toBe(true);
    expect(editor.isOpened()).toBe(false);
    expect(data[0][0]).toBe('typed');
  });

  it('commit() saves the open editor of a validated cell, returns false, and keeps the value pending', async() => {
    const plugin = createGrid();
    const editor = typeIntoEditor(0, 1, '42');

    expect(plugin.commit()).toBe(false);
    expect(editor.isOpened()).toBe(false);

    await nextTask();

    expect(plugin.getChanges().cells).toEqual([
      expect.objectContaining({ physicalRow: 0, prop: 1, oldValue: 1, newValue: 42 }),
    ]);
    expect(plugin.commit()).toBe(true);
    expect(data[0][1]).toBe(42);
  });

  it('commit() leaves the editor alone while no session is open', () => {
    const plugin = createGrid({ autoStart: false });
    const editor = typeIntoEditor(0, 0, 'typed');

    expect(plugin.commit()).toBe(false);
    expect(editor.isOpened()).toBe(true);
    expect(data[0][0]).toBe('a');
  });

  it('discard() cancels the open editor without saving it', () => {
    const plugin = createGrid();

    hot.setDataAtCell(1, 0, 'x');

    const editor = typeIntoEditor(0, 0, 'typed');

    expect(plugin.discard()).toBe(true);
    expect(editor.isOpened()).toBe(false);
    expect(hot.getDataAtCell(0, 0)).toBe('a');
    expect(plugin.hasChanges()).toBe(false);
  });

  it('discard() keeps the open editor when it returns false', () => {
    const plugin = createGrid(true, { beforeDiscardChanges: () => false });

    hot.setDataAtCell(1, 0, 'x');

    const editor = typeIntoEditor(0, 0, 'typed');

    expect(plugin.discard()).toBe(false);
    expect(editor.isOpened()).toBe(true);
    expect(editor.getValue()).toBe('typed');
  });

  it('discard() with nothing pending returns false and keeps the open editor', () => {
    const plugin = createGrid();
    const editor = typeIntoEditor(0, 0, 'typed');

    expect(plugin.discard()).toBe(false);
    expect(editor.isOpened()).toBe(true);
  });
});
```

- [ ] **Step 2: Run**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/openEditor'`
Expected: FAIL in the two `commit()` saving cases and in "discard() cancels". The others pass already.

- [ ] **Step 3: Implement.** Two private helpers (after `#closeSession()`):

```ts
  /**
   * Saves an open editor before a commit, the way an outside click does, so the value the user is typing is
   * part of the commit (AG Grid's `commitBatchEdit`). Only while a session is open: with none, the save would
   * write the data source. An editor already saving (waiting for its validator) is left to finish.
   */
  #saveOpenEditor() {
    const editor = this.hot.getActiveEditor();

    if (this.#isActive && editor?.isOpened() && !editor.isWaiting()) {
      this.hot._getEditorManager().closeEditorAndSaveChanges();
    }
  }

  /**
   * Closes an open editor without saving it, for a discard that goes ahead (AG Grid's `cancelBatchEdit`).
   */
  #cancelOpenEditor() {
    const editor = this.hot.getActiveEditor();

    if (editor?.isOpened() && !editor.isWaiting()) {
      this.hot._getEditorManager().closeEditorAndRestoreOriginalValue(false);
    }
  }
```

Split `commit()` so the wait in Task 6 can commit without saving an editor again:

```ts
  commit(): boolean {
    // Before the in-flight check: a validated cell's save starts a validation, and the commit then waits
    // for it (`commitAsync()`) or refuses (here). Its value is pending either way, never lost.
    this.#saveOpenEditor();

    // A change still waiting for its validator would be left for the next session: never commit part of a set.
    if (this.hasPendingValidations()) {
      return false;
    }

    return this.#commitStoredChanges();
  }

  /**
   * Commits what the store holds: the gate, `beforeCommitChanges`, the flush, the re-apply, the events.
   *
   * @returns {boolean}
   */
  #commitStoredChanges(): boolean {
    if (this.#store.size === 0) {
      return false;
    }

    // ... the rest of today's commit() body, unchanged, from `const changeSet = this.getChanges();` on
  }
```

In `discard()`, after the `beforeDiscardChanges` check and before `this.#markCellsChanged(changeSet)`:

```ts
    // After the veto: a `false` from discard() changes nothing, the editor included.
    this.#cancelOpenEditor();
```

Add to `commit()`'s JSDoc: "An open editor is saved first, as Enter saves it. A cell with a validator then waits for its answer, so `commit()` returns `false` and the value is pending; {@link PendingChanges#commitAsync} waits for it." Add to `discard()`'s: "An open editor is closed without saving."

- [ ] **Step 4: Run** the same command, then `--testPathPattern='plugins/pendingChanges'`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/plugins/pendingChanges/__tests__/openEditor.unit.js
git commit -m "DEV-4370: Save the open editor on a PendingChanges commit and cancel it on discard"
```

---

### Task 6: `commitAsync()`

**Files:** `pendingChanges.ts`, `__tests__/commitAsync.unit.js` (create).

- [ ] **Step 1: Write the failing test** (`commitAsync.unit.js`):

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { registerAllCellTypes } from 'handsontable/cellTypes';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerAllCellTypes();

const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

// `commitAsync()` waits for every change that waits for its validator, then commits. Column 0 holds its
// validator's callback until the test answers it.
describe('PendingChanges commitAsync()', () => {
  let container;
  let hot;
  let data;
  let held;

  beforeEach(() => {
    held = [];
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  function createGrid(settings = {}) {
    data = [[1, 'a'], [2, 'b']];
    hot = new Handsontable(container, {
      data,
      columns: [{
        validator(value, callback) {
          held.push({ value, callback });
        },
      }, {}],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot.getPlugin('pendingChanges');
  }

  async function answerAll(valid = true) {
    await nextTask();
    held.splice(0).forEach(({ callback }) => callback(valid));
    await nextTask();
  }

  it('commits at once when nothing waits', async() => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 1, 'x');

    const result = plugin.commitAsync();

    // Committed in the call: the promise only reports it.
    expect(data[0][1]).toBe('x');
    await expect(result).resolves.toBe(true);
  });

  it('resolves false at once when nothing is pending', async() => {
    await expect(createGrid().commitAsync()).resolves.toBe(false);
  });

  it('waits for a change in flight, then commits it with the rest', async() => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 1, 'x');
    hot.setDataAtCell(0, 0, 5);

    const result = plugin.commitAsync();

    await nextTask();
    expect(data[0]).toEqual([1, 'a']);

    await answerAll();

    await expect(result).resolves.toBe(true);
    expect(data[0]).toEqual([5, 'x']);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('commits after the last postAfterValidate listener, outside the validator answer', async() => {
    const order = [];
    const plugin = createGrid({
      postAfterValidate: () => order.push('postAfterValidate'),
      afterCommitChanges: () => order.push('commit'),
    });

    hot.setDataAtCell(0, 0, 5);

    const result = plugin.commitAsync();

    await answerAll();
    await result;

    expect(order).toEqual(['postAfterValidate', 'commit']);
  });

  it('returns the same promise to a call made while it waits', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 5);

    expect(plugin.commitAsync()).toBe(plugin.commitAsync());
  });

  it('resolves false when the change it waited for is invalid, and commits nothing', async() => {
    const afterCommitChanges = jest.fn();
    const plugin = createGrid({ afterCommitChanges });

    hot.setDataAtCell(0, 0, 'x');

    const result = plugin.commitAsync();

    await answerAll(false);

    await expect(result).resolves.toBe(false);
    expect(data[0][0]).toBe(1);
    expect(afterCommitChanges).not.toHaveBeenCalled();
    expect(plugin.getChanges().cells).toEqual([expect.objectContaining({ newValue: 'x', valid: false })]);
  });

  it('resolves false when loadData() drops the change it waited for', async() => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 5);

    const result = plugin.commitAsync();

    hot.loadData([[9, 'z']]);

    await expect(result).resolves.toBe(false);
  });

  it('resolves false when the plugin is disabled while it waits', async() => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 5);

    const result = plugin.commitAsync();

    hot.updateSettings({ pendingChanges: false });

    await expect(result).resolves.toBe(false);
  });

  it('saves the open editor, waits for its validator, then commits it', async() => {
    const plugin = createGrid();

    hot.selectCell(0, 0);

    const editor = hot.getActiveEditor();

    editor.beginEditing();
    editor.setValue('5');

    const result = plugin.commitAsync();

    expect(editor.isOpened()).toBe(false);

    await answerAll();

    await expect(result).resolves.toBe(true);
    expect(data[0][0]).toBe('5');
  });

  it('resolves false when the validator refused the editor value and reopened the editor', async() => {
    const plugin = createGrid({ allowInvalid: false });

    hot.setDataAtCell(1, 1, 'y');
    hot.selectCell(0, 0);

    const editor = hot.getActiveEditor();

    editor.beginEditing();
    editor.setValue('bad');

    const result = plugin.commitAsync();

    await answerAll(false);

    await expect(result).resolves.toBe(false);
    expect(editor.isOpened()).toBe(true);
    expect(data[1][1]).toBe('b');
  });
});
```

The editor test expects the string `'5'`: column 0 has a custom validator and no numeric type, so the text editor saves text.

- [ ] **Step 2: Run**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/commitAsync'`
Expected: FAIL, `plugin.commitAsync is not a function`.

- [ ] **Step 3: Implement.** A field after `#revalidations`:

```ts
  /**
   * The `commitAsync()` call waiting for validations in flight, or `null`. One at a time: a second call
   * gets the same promise.
   */
  #commitWait: { promise: Promise<boolean>, resolve: (committed: boolean) => void } | null = null;
```

In `enablePlugin()`, after the `afterLoadData` hook:

```ts
    // Last, so an editor's own listener decides first whether its wait is over (ColumnSorting does the same).
    this.addHook('postAfterValidate', this.#onPostAfterValidate, Number.MAX_SAFE_INTEGER);
```

The public method, after `commit()`:

```ts
  /**
   * Waits for every change that waits for its validator, then commits, as {@link PendingChanges#commit}
   * does. An open editor is saved first. Use it for a "Save" button: an edit to a cell with a validator
   * (every `numeric` cell) reaches the pending changes a moment after the edit, and `commit()` returns
   * `false` until then.
   *
   * The promise resolves to `false` when nothing is pending, when a pending cell is invalid
   * (`blockCommitOnInvalid`), when `beforeCommitChanges` returns `false`, when an editor is open once the
   * validations are done (the validator refused the value under `allowInvalid: false`), and when
   * `loadData()` or disabling the plugin drops the pending changes during the wait. A call made while
   * another waits returns the same promise.
   *
   * @since 19.1.0
   * @fires Hooks#beforeCommitChanges
   * @fires Hooks#afterChange
   * @fires Hooks#afterCommitChanges
   * @returns {Promise<boolean>} Resolves to `true` when the changes were committed.
   */
  commitAsync(): Promise<boolean> {
    if (this.#commitWait !== null) {
      return this.#commitWait.promise;
    }

    this.#saveOpenEditor();

    if (!this.hasPendingValidations()) {
      return Promise.resolve(this.#commitStoredChanges());
    }

    let resolve!: (committed: boolean) => void;
    const promise = new Promise<boolean>((resolvePromise) => {
      resolve = resolvePromise;
    });

    this.#commitWait = { promise, resolve };

    return promise;
  }
```

The private parts (before the listeners):

```ts
  /**
   * Ends the `commitAsync()` wait once no change waits for its validator. The commit runs after the validator
   * answer that ran last has let go of the edit's undo step (`_runAfterValidatorAnswer()`): started inside it,
   * the commit would join the edit's step. An editor open by then (the validator refused its value and
   * reopened it) holds a value the commit would leave out, so the wait resolves to `false`.
   */
  #checkCommitWait() {
    if (this.#commitWait === null || this.hasPendingValidations()) {
      return;
    }

    const { resolve } = this.#commitWait;

    this.#commitWait = null;
    this.hot._runAfterValidatorAnswer(() => {
      resolve(this.hot.getActiveEditor()?.isOpened() ? false : this.#commitStoredChanges());
    });
  }

  /**
   * Resolves a waiting `commitAsync()` with `false`: the changes it waited to commit are gone.
   */
  #dropCommitWait() {
    this.#commitWait?.resolve(false);
    this.#commitWait = null;
  }

  /**
   * Checks the `commitAsync()` wait after every validator answer.
   */
  #onPostAfterValidate = () => {
    this.#checkCommitWait();
  };
```

Call `this.#dropCommitWait();` at the start of `#onAfterLoadData` and in `disablePlugin()` right after `super.disablePlugin();`.

- [ ] **Step 4: Run** the same command, then `--testPathPattern='plugins/pendingChanges'`. Expected: PASS. If "resolves false when the validator refused…" is red because the editor is not open yet inside the scheduled callback (Assumption 5), read when `BaseEditor` reopens on a rejection (`_runAfterValidatorAnswer()` in `baseEditor.ts`) and schedule the check after it the same way; do not loosen the test.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/plugins/pendingChanges/__tests__/commitAsync.unit.js
git commit -m "DEV-4370: Add PendingChanges commitAsync(), which waits for validations in flight"
```

---

### Task 7: `discard()` revalidates the invalid cells it restores

**Files:** `pendingChanges.ts`, `__tests__/discardValidity.unit.js` (create).

- [ ] **Step 1: Write the failing test** (`discardValidity.unit.js`):

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

// The validator writes `valid` on the cell meta for the pending value. A discard puts the committed value
// back, so a cell whose pending value was invalid must not keep the invalid mark.
describe('PendingChanges discard and cell validity', () => {
  let container;
  let hot;
  let validator;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    validator = jest.fn((value, callback) => callback(typeof value === 'number'));
    hot = new Handsontable(container, {
      data: [[1, 'a'], [2, 'b']],
      columns: [{ validator }, {}],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  it('takes the invalid mark off a cell whose invalid edit it discarded', async() => {
    hot.setDataAtCell(0, 0, 'x');
    await nextTask();

    expect(hot.getCellMeta(0, 0).valid).toBe(false);
    expect(hot.getCell(0, 0).classList.contains('htInvalid')).toBe(true);

    hot.getPlugin('pendingChanges').discard();
    await nextTask();

    expect(hot.getDataAtCell(0, 0)).toBe(1);
    expect(hot.getCellMeta(0, 0).valid).toBe(true);
    expect(hot.getCell(0, 0).classList.contains('htInvalid')).toBe(false);
    expect(hot.getCell(0, 0).hasAttribute('aria-invalid')).toBe(false);
  });

  it('validates again only the cells whose pending value was invalid', async() => {
    hot.setDataAtCell([[0, 0, 'x'], [1, 0, 7]]);
    await nextTask();
    validator.mockClear();

    hot.getPlugin('pendingChanges').discard();
    await nextTask();

    expect(validator).toHaveBeenCalledTimes(1);
    expect(validator.mock.calls[0][0]).toBe(1);
  });

  it('validates with its own source, so an app can tell the call apart', async() => {
    const sources = [];

    hot.addHook('afterValidate', (valid, value, row, prop, source) => sources.push(source));
    hot.setDataAtCell(0, 0, 'x');
    await nextTask();
    sources.length = 0;

    hot.getPlugin('pendingChanges').discard();
    await nextTask();

    expect(sources).toEqual(['pendingChanges.revalidate']);
  });
});
```

- [ ] **Step 2: Run**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/discardValidity'`
Expected: FAIL: `valid` stays `false` and `htInvalid` stays.

- [ ] **Step 3: Implement.** Constant after `COMMIT_SOURCE`:

```ts
/**
 * The source of the validator calls the plugin makes itself: a discarded cell's committed value, and a
 * bypassed cell's pending value.
 */
const REVALIDATE_SOURCE = 'pendingChanges.revalidate';
```

A helper that resolves a store address to a visual cell (after `#toAddress()`); reuse it in `#markCellsChanged()` too:

```ts
  /**
   * Resolves a store address to its visual cell, or `null` when the record has no visual row or the property
   * names no visible column.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @returns {object|null}
   */
  #toVisualCell(physicalRow: number, prop: CellProp): { row: number, column: number } | null {
    const row = this.hot.toVisualRow(physicalRow);
    const column = this.hot.propToCol(prop as string | number);

    if (row === null || !Number.isInteger(column) || (column as number) < 0) {
      return null;
    }

    return { row, column: column as number };
  }
```

The revalidation (after `#markCellsChanged()`):

```ts
  /**
   * Runs the validator again on the committed value of every discarded cell whose pending value was invalid:
   * the validator wrote `valid` for the pending value, and the discard put the committed one back. A cell
   * whose pending value was valid keeps its meta, which says valid, as it did before the edit.
   *
   * @param {object} changeSet The discarded change set.
   */
  #revalidateDiscarded(changeSet: PendingChangeSet) {
    changeSet.cells.forEach(({ physicalRow, prop, valid }) => {
      const cell = valid ? null : this.#toVisualCell(physicalRow, prop);

      if (cell === null) {
        return;
      }

      this.hot.validateCell(
        this.hot._getValueToValidate(cell.row, cell.column),
        this.hot.getCellMeta(cell.row, cell.column),
        () => {
          if (this.enabled) {
            this.hot.render();
          }
        },
        REVALIDATE_SOURCE,
      );
    });
  }
```

In `discard()`, right after `this.#closeSession();` (the store is empty, so the read is the committed value): `this.#revalidateDiscarded(changeSet);`.

- [ ] **Step 4: Run** the same command, then `--testPathPattern='plugins/pendingChanges'`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/plugins/pendingChanges/__tests__/discardValidity.unit.js
git commit -m "DEV-4370: Validate the restored value of a discarded invalid PendingChanges cell"
```

---

### Task 8: A bypass write rebases a pending cell

**Files:** `pendingChanges.ts`, `__tests__/bypassBaseline.unit.js` (create).

- [ ] **Step 1: Write the failing test** (`bypassBaseline.unit.js`):

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { registerAllCellTypes } from 'handsontable/cellTypes';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerAllCellTypes();

const BYPASS = 'pendingChanges.bypass';

// Marek's decision (2026-12-08): a bypass write to a cell that holds a pending value writes the data source,
// and the written value becomes the cell's committed value. The grid keeps showing the user's value.
describe('PendingChanges bypass write to a pending cell', () => {
  let container;
  let hot;
  let data;
  let afterChange;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  function createGrid({ data: customData, ...settings } = {}) {
    data = customData ?? [['a', 'b'], ['c', 'd']];
    afterChange = jest.fn();
    hot = new Handsontable(container, {
      data, afterChange, pendingChanges: true, licenseKey: TEST_LICENSE_KEY, ...settings,
    });
    afterChange.mockClear();

    return hot.getPlugin('pendingChanges');
  }

  it('leaves a cell with no pending value a plain pass-through write', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'server', BYPASS);

    expect(data[0][0]).toBe('server');
    expect(plugin.hasChanges()).toBe(false);
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'a', 'server']], BYPASS);
  });

  it.each([
    ['setDataAtCell', (grid, value) => grid.setDataAtCell(0, 0, value, BYPASS)],
    ['setSourceDataAtCell', (grid, value) => grid.setSourceDataAtCell(0, 0, value, BYPASS)],
  ])('%s: writes the source, keeps showing the pending value and reports the new committed value', (
    name, write,
  ) => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'user');
    write(hot, 'server');

    expect(data[0][0]).toBe('server');
    expect(hot.getDataAtCell(0, 0)).toBe('user');
    expect(plugin.getCommittedDataAtCell(0, 0)).toBe('server');
    expect(plugin.getChanges().cells).toEqual([
      { physicalRow: 0, prop: 0, oldValue: 'server', newValue: 'user', valid: true },
    ]);
  });

  it('discard() returns to the server value', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'user');
    hot.setDataAtCell(0, 0, 'server', BYPASS);

    expect(plugin.discard()).toBe(true);
    expect(hot.getDataAtCell(0, 0)).toBe('server');
    expect(data[0][0]).toBe('server');
  });

  it('commit() writes the user value and reports it from the server value', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'user');
    hot.setDataAtCell(0, 0, 'server', BYPASS);
    afterChange.mockClear();

    expect(plugin.commit()).toBe(true);
    expect(data[0][0]).toBe('user');
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'server', 'user']], 'pendingChanges.commit');
  });

  it('drops the pending entry when the server value equals it', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'user');
    hot.setDataAtCell(0, 0, 'user', BYPASS);

    expect(data[0][0]).toBe('user');
    expect(plugin.hasChanges()).toBe(false);
    expect(plugin.isCellChanged(0, 0)).toBe(false);
  });

  it('fires afterChange for the bypass write at once, with the displayed value as the old value', () => {
    createGrid();

    hot.setDataAtCell(0, 0, 'user');
    hot.setDataAtCell(0, 0, 'server', BYPASS);

    // `setDataAtCell()` reads the old value through the pending layer (documented in AGENTS.md).
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'user', 'server']], BYPASS);
  });

  it('keeps the other pending cells of the session', () => {
    const plugin = createGrid();

    hot.setDataAtCell([[0, 0, 'user'], [1, 1, 'other']]);
    hot.setDataAtCell(0, 0, 'server', BYPASS);

    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['user', 'other']);
  });

  it('repaints the crossed-out committed value under renderMode: onChange', () => {
    createGrid({ renderMode: 'onChange', pendingChanges: { showPrevious: true } });

    hot.setDataAtCell(0, 0, 'user');

    expect(hot.getCell(0, 0).querySelector('del.htPendingPrevious').textContent).toBe('a');

    hot.setSourceDataAtCell(0, 0, 'server', BYPASS);
    hot.render();

    expect(hot.getCell(0, 0).querySelector('del.htPendingPrevious').textContent).toBe('server');
    expect(hot.getCell(0, 0).classList.contains('htPendingCell')).toBe(true);
  });

  it('takes the decoration off an entry the equal value dropped, under renderMode: onChange', () => {
    createGrid({ renderMode: 'onChange' });

    hot.setDataAtCell(0, 0, 'user');
    hot.setSourceDataAtCell(0, 0, 'user', BYPASS);
    hot.render();

    expect(hot.getCell(0, 0).classList.contains('htPendingCell')).toBe(false);
  });
});
```

- [ ] **Step 2: Run**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/bypassBaseline'`
Expected: FAIL in the rebase cases (`oldValue` is `'a'`, discard shows `'a'`, commit reports from `'a'`, the equal value keeps the entry, the `<del>` keeps `a`). The plain pass-through and the `afterChange` cases pass already; if the `afterChange` case fails, see Assumption 6.

- [ ] **Step 3: Implement.** Constant after `PASS_THROUGH_SOURCES`:

```ts
/**
 * The change source an application writes with to keep a write out of the session (a server push).
 */
const BYPASS_SOURCE = 'pendingChanges.bypass';
```

and use it in `PASS_THROUGH_SOURCES` instead of the literal. Change `#onOverlayWrite()`:

```ts
  #onOverlayWrite(
    physicalRow: number, prop: CellProp, value: unknown, committed: unknown, source?: string,
  ): boolean {
    if (!this.#isActive) {
      return false;
    }

    if (source !== undefined && PASS_THROUGH_SOURCES.has(source)) {
      if (source === BYPASS_SOURCE && this.#store.has(physicalRow, prop)) {
        this.#rebaseCell(physicalRow, prop, value);
      }

      return false;
    }

    this.#store.set(physicalRow, prop, committed, value);

    return true;
  }
```

and the new method (after `#onOverlayWrite()` is fine, it is private; keep methods before listeners: put it after `#revalidateDiscarded()`):

```ts
  /**
   * Makes a bypass write's value the committed value of a cell that holds a pending value (Marek's decision,
   * 2026-12-08): the grid keeps showing the user's value, `discard()` returns to the written one, and
   * `commit()` writes the user's. An equal value drops the entry. `value` is what the data source stores: the
   * write is offered after `valueSetter`, `modifyData` and `modifySourceData` ran.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @param {*} value The value the data source gets.
   */
  #rebaseCell(physicalRow: number, prop: CellProp, value: unknown) {
    this.#store.rebase(physicalRow, prop, value);

    const cell = this.#toVisualCell(physicalRow, prop);

    // The cell shows the same pending value, so `renderMode: 'onChange'` would not repaint it, while the
    // crossed-out committed value changed, or the decoration has to come off.
    if (cell !== null) {
      this.hot.markCellChanged(cell.row, cell.column);
    }
  }
```

- [ ] **Step 4: Run** the same command, then `--testPathPattern='pendingChanges/__tests__/passThroughSources'` and `--testPathPattern='plugins/pendingChanges'`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/plugins/pendingChanges/__tests__/bypassBaseline.unit.js
git commit -m "DEV-4370: Make a bypass write the committed value of a pending PendingChanges cell"
```

---

### Task 9: A bypassed cell's pending value is validated again

**Files:** `pendingChanges.ts`, `__tests__/bypassBaseline.unit.js`.

- [ ] **Step 1: Write the failing tests** (append inside the `describe` of `bypassBaseline.unit.js`):

```js
  describe('validity', () => {
    const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

    function createValidatedGrid(settings = {}) {
      return createGrid({
        data: [[1, 'b']],
        columns: [{ validator: (value, callback) => callback(typeof value === 'number') }, {}],
        ...settings,
      });
    }

    it('keeps an invalid pending value invalid through a valid server value', async() => {
      const plugin = createValidatedGrid();

      hot.setDataAtCell(0, 0, 'user');
      await nextTask();
      hot.setDataAtCell(0, 0, 7, BYPASS);
      await nextTask();

      expect(plugin.getChanges().cells).toEqual([
        { physicalRow: 0, prop: 0, oldValue: 7, newValue: 'user', valid: false },
      ]);
      expect(plugin.commit()).toBe(false);
    });

    it('keeps a valid pending value valid through an invalid server value', async() => {
      const plugin = createValidatedGrid();

      hot.setDataAtCell(0, 0, 5);
      await nextTask();
      hot.setDataAtCell(0, 0, 'bad server value', BYPASS);
      await nextTask();

      expect(plugin.getChanges().cells[0].valid).toBe(true);
      expect(plugin.commit()).toBe(true);
    });

    it('counts the revalidation as a validation in flight until it answers', async() => {
      const plugin = createValidatedGrid();

      hot.setDataAtCell(0, 0, 5);
      await nextTask();
      hot.setSourceDataAtCell(0, 0, 9, BYPASS);

      expect(plugin.hasPendingValidations()).toBe(true);

      await nextTask();

      expect(plugin.hasPendingValidations()).toBe(false);
    });

    it('lets a commitAsync() wait for the revalidation', async() => {
      const plugin = createValidatedGrid();

      hot.setDataAtCell(0, 0, 'user');
      await nextTask();
      hot.setSourceDataAtCell(0, 0, 9, BYPASS);

      // The source write ran no validator, and the meta still says the pending value is invalid; the
      // promise must answer from the revalidation, which agrees.
      await expect(plugin.commitAsync()).resolves.toBe(false);
    });

    it('validates nothing when the server value drops the entry', async() => {
      const validator = jest.fn((value, callback) => callback(true));
      const plugin = createGrid({ data: [[1]], columns: [{ validator }] });

      hot.setDataAtCell(0, 0, 5);
      await nextTask();
      validator.mockClear();
      hot.setSourceDataAtCell(0, 0, 5, BYPASS);
      await nextTask();

      expect(validator).not.toHaveBeenCalled();
      expect(plugin.hasChanges()).toBe(false);
    });

    it('keeps the pending value valid when the validator refuses the server value under allowInvalid: false', async() => {
      const plugin = createValidatedGrid({ allowInvalid: false });

      hot.setDataAtCell(0, 0, 5);
      await nextTask();
      hot.setDataAtCell(0, 0, 'bad server value', BYPASS);
      await nextTask();

      expect(data[0][0]).toBe(1);
      expect(plugin.getChanges().cells[0].valid).toBe(true);
    });
  });
```

- [ ] **Step 2: Run**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/bypassBaseline'`
Expected: FAIL in the first two (the meta holds the server value's answer) and the in-flight case. The "drops the entry" case passes. The `allowInvalid: false` case is Assumption 8: if it passes, keep it as a pin; if it fails, add an `afterValidate` listener for `BYPASS_SOURCE` that calls `#revalidatePending()` when the answer is `false` and the cell stays pending, in this task.

- [ ] **Step 3: Implement.** After `#rebaseCell()`:

```ts
  /**
   * Validates the pending value of a bypassed cell again. A `setDataAtCell()` bypass write was validated, and
   * its answer wrote the server value's `valid` onto the meta of a cell that shows, and will commit, the
   * pending value. The call is made in a microtask, so no `beforeValidate` listener runs inside the data write,
   * and it counts as a validation in flight (`hasPendingValidations()`) from now until it answers, so no commit
   * reads the server value's answer. A `setSourceDataAtCell()` bypass is validated too: `write()` cannot tell
   * the two apart, and it costs one validator call per server value written to an edited cell.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   */
  #revalidatePending(physicalRow: number, prop: CellProp) {
    this.#revalidations += 1;
    this.hot._registerMicrotask(() => {
      const cell = this.enabled && this.#store.has(physicalRow, prop) ? this.#toVisualCell(physicalRow, prop) : null;
      const cellMeta = cell === null ? null : this.hot.getCellMeta(cell.row, cell.column);

      if (cell === null || cellMeta === null || !this.hot.getCellValidator(cellMeta)) {
        this.#endRevalidation();

        return;
      }

      this.hot.validateCell(this.hot._getValueToValidate(cell.row, cell.column), cellMeta, () => {
        this.#endRevalidation();
      }, REVALIDATE_SOURCE);
    });
  }

  /**
   * Counts a revalidation out, repaints its cell and lets a waiting `commitAsync()` go on.
   */
  #endRevalidation() {
    // Clamped: a load or a disable reset the count while this call ran.
    this.#revalidations = Math.max(0, this.#revalidations - 1);

    if (this.enabled) {
      this.hot.render();
      this.#checkCommitWait();
    }
  }
```

In `#rebaseCell()`, after `markCellChanged()`, still inside the `cell !== null` branch:

```ts
      if (this.#store.has(physicalRow, prop)) {
        this.#revalidatePending(physicalRow, prop);
      }
```

In `#resetSession()`, add `this.#revalidations = 0;`: a load or a disable drops the cells those calls were for (a commit or a discard never resets it, because both refuse while it is above zero). `#endRevalidation()` clamps, so their late answers never count below zero.

- [ ] **Step 4: Run** the same command, then `--testPathPattern='plugins/pendingChanges'`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/plugins/pendingChanges/__tests__/bypassBaseline.unit.js
git commit -m "DEV-4370: Validate a bypassed PendingChanges cell's pending value again"
```

---

### Task 10: E2E fixture and page object

**Files:** `tests/fixtures/demo/pending-changes.html`, `tests/fixtures/pages/PendingChangesPage.ts`, `tests/fixtures/pages/PendingChangesDecorationPage.ts`.

- [ ] **Step 1: Fixture param.** In the head script, after `htRenderMode`:

```js
    // `?autoStart=0` opens no session at init: edits reach `appData` until `start()`.
    window.htAutoStart = htPick({ 0: false, 1: true }, htParams.get('autoStart'), '1', 'autoStart');
```

and in the grid settings: `pendingChanges: { showPrevious: window.htShowPrevious, autoStart: window.htAutoStart },`. Add `autoStart` to the comment block that lists the query params.

- [ ] **Step 2: Page object methods** (`PendingChangesPage.ts`, after `discard()`):

```ts
  /**
   * Calls `commitAsync()` and returns what its promise resolves to.
   */
  async commitAsync(): Promise<boolean> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('pendingChanges').commitAsync());
  }

  /**
   * Whether a change waits for its validator.
   */
  async hasPendingValidations(): Promise<boolean> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('pendingChanges').hasPendingValidations());
  }

  /**
   * Opens a session (`autoStart: false`).
   */
  async start(): Promise<void> {
    await this.page.evaluate(() => (window as any).hot.getPlugin('pendingChanges').start());
  }

  /**
   * Whether a session is open.
   */
  async isActive(): Promise<boolean> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('pendingChanges').isActive());
  }

  /**
   * Writes a value the way a server push does: with the `'pendingChanges.bypass'` source, through
   * `setDataAtCell()` (visual row) or `setSourceDataAtCell()` (physical row).
   */
  async writeWithBypass(
    method: 'setDataAtCell' | 'setSourceDataAtCell', row: number, prop: string, value: unknown,
  ): Promise<void> {
    await this.page.evaluate(([m, r, p, v]) => {
      const hot = (window as any).hot;

      if (m === 'setDataAtCell') {
        hot.setDataAtCell(r, hot.propToCol(p), v, 'pendingChanges.bypass');
      } else {
        hot.setSourceDataAtCell(r, p, v, 'pendingChanges.bypass');
      }
    }, [method, row, prop, value] as const);
  }
```

- [ ] **Step 3: The option** (`PendingChangesDecorationPage.ts`): add `autoStart?: boolean;` to `PendingChangesDecorationOptions`, and `autoStart: options.autoStart === false ? '0' : '1',` to the `URLSearchParams` in `gotoWith()`.

- [ ] **Step 4: Lint**

```bash
cd tests && npx eslint fixtures/pages/PendingChangesPage.ts fixtures/pages/PendingChangesDecorationPage.ts
```
Expected: no errors. Then rebuild and run the existing specs, which must stay green with the default `autoStart=1`:

```bash
npm run build --prefix handsontable
cd tests && npx playwright test --project=e2e-main e2e/pending-changes.spec.ts e2e/pending-changes-decoration.spec.ts
```

- [ ] **Step 5: Commit**

```bash
git add tests/fixtures/demo/pending-changes.html tests/fixtures/pages/PendingChangesPage.ts tests/fixtures/pages/PendingChangesDecorationPage.ts
git commit -m "DEV-4370: Add autoStart and the stage 4 calls to the PendingChanges E2E fixture"
```

---

### Task 11: Playwright E2E, the gate, the editor and `commitAsync()`

**Files:** `tests/e2e/pending-changes-validation.spec.ts` (create).

- [ ] **Step 1: Write the spec:**

```ts
import { test, expect } from '../fixtures/test';
import { PendingChangesDecorationPage } from '../fixtures/pages/PendingChangesDecorationPage';

/**
 * PendingChanges, stage 4: a commit refuses an invalid pending cell and says so to a screen reader, a
 * commit saves the editor the user is typing in, and `commitAsync()` waits for a numeric cell's validator.
 * Real key presses on the built bundle; the unit suite covers the API in depth.
 */
test.describe('pending changes and validation', () => {
  let grid: PendingChangesDecorationPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new PendingChangesDecorationPage(page, theme, bundle);
    await grid.gotoWith();
  });

  test('commit() refuses an invalid pending cell, announces it, and commits once the value is fixed', async() => {
    await grid.typeIntoCell(0, 1, 'abc');

    const cell = grid.cell(0, 1);

    await expect(cell).toHaveClass(/\bhtInvalid\b/);
    await expect(cell).toHaveAttribute('aria-invalid', 'true');
    await expect(cell).toHaveClass(/\bhtPendingCell\b/);

    expect(await grid.commit()).toBe(false);

    await expect(grid.politeAnnouncer()).toHaveText('Changes not saved: 1 cell is invalid');
    expect(await grid.appValue(0, 'qty')).toBe(1);
    expect(await grid.afterChangeSources()).toEqual([]);
    await expect(cell).toHaveClass(/\bhtPendingCell\b/);

    // Enter moved the selection down a row; ArrowUp brings it back.
    await grid.page.keyboard.press('ArrowUp');
    await grid.typeIntoSelected('7');
    await expect(cell).not.toHaveClass(/\bhtInvalid\b/);

    expect(await grid.commitAsync()).toBe(true);
    expect(await grid.appValue(0, 'qty')).toBe(7);
    await expect(grid.politeAnnouncer()).toHaveText('1 change saved');
  });

  test('commit() saves the value typed into an open text editor', async() => {
    await grid.cell(0, 0).click();
    await grid.page.keyboard.type('Zulu');

    expect(await grid.commit()).toBe(true);

    expect(await grid.appValue(0, 'name')).toBe('Zulu');
    await expect(grid.cell(0, 0)).toHaveText('Zulu');
    await expect(grid.cell(0, 0)).not.toHaveClass(/\bhtPendingCell\b/);
  });

  test('commit() saves an open numeric editor but waits for its validator; commitAsync() does not', async() => {
    await grid.cell(1, 1).click();
    await grid.page.keyboard.type('42');

    // The save starts the validator, so the value is not pending yet when commit() looks.
    expect(await grid.commit()).toBe(false);
    await expect.poll(() => grid.hasPendingValidations()).toBe(false);
    await expect.poll(() => grid.pendingCells())
      .toEqual([{ physicalRow: 1, prop: 'qty', oldValue: 2, newValue: 42 }]);
    expect(await grid.appValue(1, 'qty')).toBe(2);

    await grid.cell(2, 1).click();
    await grid.page.keyboard.type('9');

    expect(await grid.commitAsync()).toBe(true);
    expect(await grid.appValue(1, 'qty')).toBe(42);
    expect(await grid.appValue(2, 'qty')).toBe(9);
    expect(await grid.afterChangeSources()).toEqual(['pendingChanges.commit']);
  });

  test('discard() closes an open editor without saving it', async() => {
    await grid.typeIntoCell(2, 0, 'Yankee');
    await grid.cell(0, 0).click();
    await grid.page.keyboard.type('Zulu');

    expect(await grid.discard()).toBe(true);

    await expect(grid.cell(0, 0)).toHaveText('Alpha');
    await expect(grid.cell(2, 0)).toHaveText('Charlie');
    expect(await grid.pendingCells()).toEqual([]);
  });
});
```

- [ ] **Step 2: Run**

```bash
npm run build --prefix handsontable
cd tests && npx playwright test --project=e2e-main e2e/pending-changes-validation.spec.ts
```
Expected: PASS. A red case is a defect in Tasks 2–6 until proved otherwise (`test-writing-discipline`): reproduce it in the unit suite before touching the spec.

- [ ] **Step 3: Prove a case bites.** Comment out the `#refusesInvalidChanges()` call in `commit()`, rebuild, run: the first test must FAIL. Put it back, rebuild.

- [ ] **Step 4: Lint and commit**

```bash
cd tests && npx eslint e2e/pending-changes-validation.spec.ts
cd .. && git add tests/e2e/pending-changes-validation.spec.ts
git commit -m "DEV-4370: Cover the PendingChanges validation gate and commitAsync() in Playwright"
```

---

### Task 12: Playwright E2E, the bypass source on screen and `autoStart: false`

**Files:** `tests/e2e/pending-changes-session.spec.ts` (create).

- [ ] **Step 1: Write the spec:**

```ts
import { test, expect } from '../fixtures/test';
import { PendingChangesDecorationPage } from '../fixtures/pages/PendingChangesDecorationPage';

/**
 * PendingChanges, stage 4: a server push (`'pendingChanges.bypass'`) to a cell the user changed becomes the
 * value the cell is changed FROM, and the `autoStart: false` session flow.
 */
test.describe('pending changes session', () => {
  let grid: PendingChangesDecorationPage;

  test.beforeEach(({ page, theme, bundle }) => {
    grid = new PendingChangesDecorationPage(page, theme, bundle);
  });

  for (const method of ['setDataAtCell', 'setSourceDataAtCell'] as const) {
    test(`a bypass ${method}() write to a changed cell becomes its committed value`, async() => {
      // `onChange` repaints only changed cells: the crossed-out value must follow the server value anyway.
      await grid.gotoWith({ showPrevious: true, renderMode: 'onChange' });
      await grid.typeIntoCell(0, 0, 'Zulu');
      await expect(grid.previousValue(0, 0)).toHaveText('Alpha');

      await grid.writeWithBypass(method, 0, 'name', 'Server');

      expect(await grid.appValue(0, 'name')).toBe('Server');
      await expect(grid.newValue(0, 0)).toHaveText('Zulu');
      await expect(grid.previousValue(0, 0)).toHaveText('Server');
      await expect(grid.cell(0, 0)).toHaveAccessibleName('Zulu changed from Server');
      expect(await grid.pendingCells())
        .toEqual([{ physicalRow: 0, prop: 'name', oldValue: 'Server', newValue: 'Zulu' }]);
      expect(await grid.afterChangeSources()).toEqual(['pendingChanges.bypass']);

      expect(await grid.discard()).toBe(true);

      await expect(grid.cell(0, 0)).toHaveText('Server');
      await expect(grid.cell(0, 0)).not.toHaveClass(/\bhtPendingCell\b/);
    });
  }

  test('a bypass write equal to the pending value leaves no change', async() => {
    await grid.gotoWith({ renderMode: 'onChange' });
    await grid.typeIntoCell(0, 0, 'Zulu');
    await expect(grid.cell(0, 0)).toHaveClass(/\bhtPendingCell\b/);

    await grid.writeWithBypass('setSourceDataAtCell', 0, 'name', 'Zulu');

    await expect(grid.cell(0, 0)).not.toHaveClass(/\bhtPendingCell\b/);
    await expect(grid.marker(0, 0)).toHaveCount(0);
    expect(await grid.pendingCells()).toEqual([]);
  });

  test('autoStart: false writes the data until start(), and commit() ends the session', async() => {
    await grid.gotoWith({ autoStart: false });

    await grid.typeIntoCell(0, 0, 'Zulu');
    expect(await grid.appValue(0, 'name')).toBe('Zulu');
    expect(await grid.afterChangeSources()).toEqual(['edit']);
    await expect(grid.cell(0, 0)).not.toHaveClass(/\bhtPendingCell\b/);

    await grid.start();
    await grid.typeIntoCell(1, 0, 'Yankee');
    await expect(grid.cell(1, 0)).toHaveClass(/\bhtPendingCell\b/);
    expect(await grid.appValue(1, 'name')).toBe('Bravo');

    expect(await grid.commit()).toBe(true);
    expect(await grid.isActive()).toBe(false);
    expect(await grid.appValue(1, 'name')).toBe('Yankee');

    await grid.typeIntoCell(2, 0, 'X-ray');
    expect(await grid.appValue(2, 'name')).toBe('X-ray');
    expect(await grid.afterChangeSources()).toEqual(['edit', 'pendingChanges.commit', 'edit']);
  });
});
```

- [ ] **Step 2: Run**

```bash
cd tests && npx playwright test --project=e2e-main e2e/pending-changes-session.spec.ts
```
Expected: PASS (the bundle from Task 11 is current). Prove the `onChange` case bites: comment out `markCellChanged()` in `#rebaseCell()`, rebuild, run: the two bypass cases must FAIL on the `<del>` text. Put it back, rebuild.

- [ ] **Step 3: Lint and commit**

```bash
cd tests && npx eslint e2e/pending-changes-session.spec.ts
cd .. && git add tests/e2e/pending-changes-session.spec.ts
git commit -m "DEV-4370: Cover the PendingChanges bypass source and autoStart: false in Playwright"
```

---

### Task 13: Knowledge files, spec, option JSDoc, types, lint and the full run

**Files:** `handsontable/src/plugins/pendingChanges/AGENTS.md`, `.ai/specs/2026-12-08-pending-changes-design.md`, `handsontable/src/dataMap/metaManager/metaSchema.ts`, `__tests__/pendingChanges.types.ts`.

- [ ] **Step 1: Types test.** In `pendingChanges.types.ts`, beside `const committed: boolean = plugin.commit();`:

```ts
const committedLater: Promise<boolean> = plugin.commitAsync();
const validating: boolean = plugin.hasPendingValidations();
```

and after the existing `@ts-expect-error` for `commit()`:

```ts
// @ts-expect-error commitAsync() resolves to a boolean, it does not return one
const notSynchronous: boolean = plugin.commitAsync();
```

Add `committedLater, validating, notSynchronous` to the closing list of used names. Run `npm run test:types --prefix handsontable`. Expected: PASS.

- [ ] **Step 2: Plugin `AGENTS.md`.** Add a section after "Sorting, filters and summaries (stage 3)":

```markdown
## Validation and the bypass source (stage 4)

- **The gate runs before `beforeCommitChanges`.** With `blockCommitOnInvalid` (default `true`), a pending
  cell with `valid === false` makes `commit()` return `false` with no hook fired and nothing changed: a
  refused commit is not about to happen, and a listener that starts a save spinner would have no `after`
  hook to stop it. The refusal is announced politely ("Changes not saved: [count] cells are invalid"), like
  the saved message, so an app answering the `false` return with its own message replaces it.
- **A change waiting for its validator blocks `commit()` and `discard()`** (`hasPendingValidations()`). The
  answer comes from core's `_getWaitingChangeSets()`, the list ColumnSorting's header sort waits on; a set
  leaves it in the step that writes it. Do not use `_hasPendingValidation()`: that counter drops before the
  write. API writes count (the stage 1 demo's lost edit was one); pass-through sets do not. Before this,
  a commit in the same task as a numeric edit left the edit for the next session, and a discard let it come
  back as pending.
- **`commitAsync()` re-checks on `postAfterValidate`** (last, `Number.MAX_SAFE_INTEGER`) and commits through
  `_runAfterValidatorAnswer()`: started inside the answer, the commit joins the edit's undo step. It commits
  what the store holds then, returns the same promise to a second call, and resolves `false` on
  `afterLoadData`, on disable, and when an editor is open after the wait (a refused value reopened it).
  Known limit: a validator that never answers keeps it waiting until `loadData()` or disable.
- **The editor.** `commit()` and `commitAsync()` save an open editor first (AG Grid parity), only while a
  session is open. A validated save then makes `commit()` return `false` with the value pending: the one
  `false` with a side effect, on purpose. `discard()` cancels the editor only once it goes ahead, so a vetoed
  discard keeps what the user types.
- **`discard()` validates again the restored value of a cell whose pending value was invalid**, with the
  source `'pendingChanges.revalidate'`: the validator wrote `valid` for the pending value, and without it
  `htInvalid` and `aria-invalid` stayed on the restored value.
- **A bypass write to a pending cell rebases it** (Marek's decision): `PendingStore#rebase()` makes the
  written value the committed one, or drops the entry when it equals the pending value. The grid keeps the
  user's value, `discard()` returns to the written one, `commit()` writes the user's. The cell is marked
  changed (`renderMode: 'onChange'` sees neither a new displayed value nor a meta write), and its pending
  value is validated again in a microtask, counted in `hasPendingValidations()`: a validated bypass write
  stored the server value's answer on the meta of a cell that commits the pending value. No hook announces
  the conflict; the write's own `afterChange` fires at once, and its tuple's old value is the DISPLAYED
  (pending) value, because `setDataAtCell()` reads the old value through the overlay. The undo journal
  records nothing for such a write (old and new read the same pending value), so Ctrl+Z does not undo a
  server push.
```

In "Sorting, filters and summaries", **Known limits**, delete "A pass-through write to a cell that holds a pending value reaches the source, but the grid keeps showing the pending value, and `commit()` writes the pending value over it." In "Before release", **Translations**: "The seven phrases in the 21 non-English language files…". In "Testing", unit list: add `commitGate`, `validationsInFlight`, `openEditor`, `commitAsync`, `discardValidity`, `bypassBaseline`; E2E list: add

```markdown
  - `tests/e2e/pending-changes-validation.spec.ts` (page object `PendingChangesDecorationPage`): the gate and
    its announcement, an open editor saved by `commit()`, `commitAsync()` waiting for a numeric cell. No leg
    tags: `e2e-main` only.
  - `tests/e2e/pending-changes-session.spec.ts` (same page object, fixture param `autoStart`): a bypass write
    to a changed cell on screen (`showPrevious`, `renderMode: 'onChange'`), the equal-value drop, and the
    `autoStart: false` flow. `e2e-main` only.
```

- [ ] **Step 3: The spec.** In `.ai/specs/2026-12-08-pending-changes-design.md`:
  - Methods table: change the `commit()` row's notes to "Writes everything to the data source. `false` when blocked (invalid cells, a change waiting for its validator, `beforeCommitChanges` returned `false`) or nothing is pending. Saves an open editor first."; `discard()` row: add "a change waiting for its validator" to the `false` cases and "Closes an open editor without saving."; add the rows

    ```markdown
    | `commitAsync()` | `Promise<boolean>` | Saves an open editor, waits for the changes waiting for their validators, then commits. Stage 4. |
    | `hasPendingValidations()` | `boolean` | A change waits for its validator. Stage 4. |
    ```
  - "Commit": insert before step 1: "0. Save an open editor (session open only). A change still waiting for its validator (`Core#_getWaitingChangeSets()`, pass-through sources left out) → return `false`; `commitAsync()` waits for them on `postAfterValidate` and runs steps 1 to 7 through `_runAfterValidatorAnswer()`." Extend step 1: "Announce it politely ('Changes not saved: [count] cells are invalid'); `beforeCommitChanges` does not fire."
  - "Discard": insert "0. A change still waiting for its validator → return `false`." and after step 1: "Close an open editor without saving." and to step 2: "validate again the restored value of each cell whose pending value was invalid."
  - In "Core change 1", the `'pendingChanges.bypass'` bullet: append "A bypass write to a cell that holds a pending value makes the written value that cell's committed value (Marek's decision): the grid keeps the pending value, `discard()` returns to the written value, `commit()` writes the pending one, `getChanges()` reports the written value as `oldValue`, and an equal value drops the entry. The pending value is validated again. No new hook: the write's `afterChange` fires at once."
  - "Implementation stages", item 4: append " Done: `blockCommitOnInvalid` (gate before `beforeCommitChanges`, polite announcement), `hasPendingValidations()` and `commitAsync()` on core's waiting change sets, the open editor saved on commit and cancelled on discard, the bypass rebase."

- [ ] **Step 4: Option JSDoc** (`metaSchema.ts`, the `pendingChanges` entry). Change the `blockCommitOnInvalid` row's description to "Refuses a commit while a pending cell is invalid (see below)", and add after the `showPrevious` paragraph:

```
     * With `blockCommitOnInvalid: true`, `commit()` returns `false` and changes nothing while a pending cell
     * is invalid, and the session stays open: fix the cell, then commit again. `getChanges()` reports which
     * cells are invalid. A cell with a validator (every `numeric` cell) reaches the pending changes a moment
     * after the edit, when its validator answers, so `commit()` also returns `false` while a change waits for
     * its validator; `commitAsync()` waits for it, then commits. Both save an open editor first.
     *
     * A write made with the change source `'pendingChanges.bypass'` (for example, a value your server pushes)
     * goes to your data even while changes are pending. When the user changed that cell, the grid keeps
     * showing the user's value, and the written value becomes the value the cell is changed from: a discard
     * goes back to it, and a commit replaces it with the user's value.
```

- [ ] **Step 5: Lint**

```bash
npm run lint --prefix handsontable
cd tests && npx eslint e2e/pending-changes-validation.spec.ts e2e/pending-changes-session.spec.ts fixtures/pages/PendingChangesPage.ts fixtures/pages/PendingChangesDecorationPage.ts
```
Expected: no errors. Cognitive complexity: `commit()`, `#commitStoredChanges()` and `#onOverlayWrite()` must stay at 15 or below; if `#commitStoredChanges()` is over, move the announce-and-fire tail into `#fireCommitEvents(changeSet, changes)`.

- [ ] **Step 6: The full runs**

```bash
npm run test:unit --prefix handsontable
npm run test:types --prefix handsontable
npm run build --prefix handsontable
cd tests && npx playwright test --project=e2e-main --project=e2e-horizon --project=e2e-classic e2e/pending-changes*.spec.ts
```
Expected: PASS. Compare any red unit test with the Task 0 baseline; a new red one is this stage's.

- [ ] **Step 7: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/AGENTS.md .ai/specs/2026-12-08-pending-changes-design.md handsontable/src/dataMap/metaManager/metaSchema.ts handsontable/src/plugins/pendingChanges/__tests__/pendingChanges.types.ts
git commit -m "DEV-4370: Document the PendingChanges validation gate, commitAsync() and the bypass rebase"
```

---

## Open questions for Marek

None blocks the work. Two decisions he may want to overrule, both reversible in one task:

1. **`discard()` refuses while a change waits for its validator** (Decision 5) instead of letting the late value come back as pending. The window is a microtask in practice; the alternative is a set tracker in the plugin.
2. **The blocked-commit message is polite** (Decision 2), against the skill's default of assertive for errors, so an app's own message can replace it.

## Out of this stage

- A hook for a server value that conflicts with a pending value (`afterPendingBaselineChange`).
- `discardAsync()`.
- Undo of a session and of a commit (stage 6); rows and columns (stage 5); Formulas (stage 7); the docs guide, the changelog and the wrapper prop types (stage 8).
