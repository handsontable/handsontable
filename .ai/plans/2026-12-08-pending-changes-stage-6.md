# PendingChanges – Stage 6 Implementation Plan (undo and redo)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Undo and redo are coherent with the pending layer. Inside a session every action stays its own undo step. `commit()` leaves ONE step: undoing it un-commits (the data source goes back to what it held before the session, nothing is pending), redoing it commits again. `discard()` removes the session's steps from both stacks. An undo never turns a committed value, a server push or a summary result into a pending change.

**Architecture:** Three small mechanisms, none of which makes UndoRedo name PendingChanges.

1. **The journal says which layer a cell write went to.** A `CellDelta` the value overlay took carries `overlay: { heldBefore, heldAfter }`; any other delta holds SOURCE values. A replay acts on the layer the delta recorded: a source delta is written to the data source (the overlay declines `UndoRedo.undo` / `UndoRedo.redo` writes and only rebases a cell it holds), an overlay delta goes to the new `CellValueOverlay#restoreCell()`.
2. **Step groups in UndoRedo.** While a group is open every recorded step is tagged with it. `_mergeStepGroup()`, called inside an operation, makes that operation's step take in the group's steps when it is recorded (`before` of the first, `after` of its own, the journals joined with the overlay deltas left out). `_dropStepGroup()` removes the group's steps from both stacks.
3. **The plugin** opens a group at the first pending change of a session, merges it in `commit()` and drops it in `discard()`. The commit's `afterChange` moves inside the commit operation, so the ColumnSummary refresh joins the commit's step.

**Tech Stack:** TypeScript, Jest (jsdom) unit tests, Playwright E2E in `tests/e2e/`, the performance harness in `performance-tests/`.

**Spec:** `.ai/specs/2026-12-08-pending-changes-design.md` ("Core change 2: undo/redo", "Commit" steps 4 to 7, "Discard", "Implementation stages" item 6). Earlier plans: `.ai/plans/2026-12-08-pending-changes-stage-1.md` to `-stage-5.md`. Read `handsontable/src/plugins/undoRedo/AGENTS.md` completely before Task 1.

**Branch and ticket:** `feature/DEV-4370_Pending-Changes`, ClickUp DEV-4370, local only, never pushed. Every commit subject starts with `DEV-4370: `.

**Prerequisite:** stage 5 is committed (`git log --oneline -5` shows "Document pending rows and columns" or later). The code below is written against stage 5's plan: `#structure`, `#removeFlagged()`, `#closeSession(keepRemoved)`, `#flushCells()`, `#toAfterChangeTuples(written)`, `DISCARD_SOURCE`, `STRUCTURE_PASS_THROUGH_SOURCES`. Where a name differs in the code, keep the code's name. Tasks 1 to 8 do not need structure and can start on the stage 4 code; Task 9 needs stage 5.

---

## Decisions (settled here, each with its reasoning)

### 1. Undoing a commit goes back to before the session, with nothing pending. Redo commits again.

One Ctrl+Z after Save puts the data source back to what it held before the session's first pending change: flushed cells get their old values, rows the commit removed come back, rows inserted during the session go. The session that is open afterwards is empty. Redo writes everything again; nothing is pending after it either.

- This is AG Grid's rule ("a committed batch is one undo step; undo reverts it") and the spec's wording ("the session's steps are replaced by one combined step"): a combined step, undone, undoes all of its parts.
- **Rejected: undo re-opens the session with the pending set restored.** It reads well ("back to unsaved"), but the first Ctrl+Z then changes nothing on screen except the highlights, while the data source and the server are reverted. To be useful it also needs the per-edit steps back on the undo stack, so the commit step would have to hold child steps and UndoRedo would have to expand and collapse them: every stack invariant (`maxHistory`, the stack hooks, `#dropStepsWhere`, the `columns` check) would learn about nested steps. Too much risk for a behaviour AG Grid does not have.
- A commit step is an ordinary UndoRedo step: two snapshots and a journal of source changes. Nothing in it describes the pending layer, so there is no pending state to put back or to get wrong.
- The step's public shape: `actionType: 'commitChanges'`, `source: 'pendingChanges.commit'`, and `changeSet`, the `PendingChangeSet` the commit wrote (stage 5's pre-commit physical indexes). An application that saves on commit reads it in `afterUndo` / `afterRedo`.

### 2. Hooks on undo and redo of a commit

| Hook | Fires | Source |
|---|---|---|
| `beforeUndo(step)` / `beforeRedo(step)` | once, can veto | – |
| `beforeCreateRow`, `afterCreateRow`, `beforeRemoveRow`, `afterRemoveRow` (and the column ones) | for every row and column the replay puts back or takes out | `'UndoRedo.undo'` / `'UndoRedo.redo'` |
| `afterChange(changes, source)` | once, at once (never held back), with every source cell the replay wrote | `'UndoRedo.undo'` / `'UndoRedo.redo'` |
| `afterUndo(step)` / `afterRedo(step)` | once | – |
| `beforeCommitChanges`, `afterCommitChanges`, `afterStartChanges`, `afterDiscardChanges` | never | – |

- This is what UndoRedo does for every step; the plan adds nothing. An undo is not a commit: nobody called `commit()`, the gate (`blockCommitOnInvalid`) is not asked, and `beforeUndo` is the veto point.
- `afterChange` fires at once because the committed data changed. An application that saves in `afterChange` already handles the two UndoRedo sources for a grid without the plugin. One that saves only in `afterCommitChanges` must also save in `afterUndo` / `afterRedo` for `step.actionType === 'commitChanges'` (documented in Task 13).
- **`afterChange` no longer fires for an undo or redo of a pending edit.** Today UndoRedo fires `afterChange(…, 'UndoRedo.undo')` for it, although nothing was committed and the application never heard of the value. From this stage `afterChange` reports source cells only (Decision 5). `afterUndo` / `afterRedo` still fire; an "N unsaved changes" bar reads `getChanges()` there.
- No screen reader announcement: UndoRedo announces nothing for any step today, and this stage adds no UI.

### 3. The session's steps become one through a step group, merged when the commit's own step is recorded

UndoRedo gets three `@private` methods and nothing else in its API:

- `_beginStepGroup()`: opens a group; a no-op while one is open. Every step pushed while it is open is tagged with it (`WeakMap<step, group>`).
- `_mergeStepGroup()`: closes the group and marks the transaction that is open now. When that transaction settles and is recorded, the group's steps at the top of the undo stack are replaced by its step: `before` is the first group step's `before`, `after` is its own, the journal is the group's journals in stack order (overlay deltas left out, Decision 5) followed by its own.
- `_dropStepGroup()`: closes the group and removes its steps from both stacks.

Why this shape:

- **The merged step is exactly "undo its members top down".** The undo stack is in settle order and each member's journal is replayed against the grid its predecessor left, so the journals joined in stack order are a valid journal, and the first `before` with the last `after` are the two states around it. A `batch()` of an insert, an edit and a removal already records such a journal, so `restoreStep()` needs no change.
- **Merged at record time, not by a call after `commit()`.** A commit's transaction can settle later than `commit()` returns: a listener's write to a cell with a validator (a ColumnSummary total typed `numeric`) holds it. Only `#recordSettled()` knows when the step exists.
- **Rejected: record the session under one transaction held open** (`operationScope.hold()`). The session's actions would not be steps until commit, which breaks "every action is its own undo step", and a held transaction that journaled a change blocks undo (`#hasHeldChange()`).
- **Rejected: the store in `captureState()` / `restoreState()`.** Every recorded action pays for two captures, and "none of them may walk anything that grows" (`undoRedo/AGENTS.md`); a store snapshot is O(pending cells) per edit.
- **Rejected: a general "merge steps i..j" API.** A range in the middle of the stack cannot be merged: every later step's snapshots sit on it. A tagged run at the top can.

### 4. What is in the group

The group opens at the **first pending change of a session** (the first write the overlay takes, the first inserted row or mark) and closes at `commit()` or `discard()`. Every step recorded in between is in it.

- Not at session start: with `autoStart: true` a session is always open, and a sort made before any edit must stay its own step.
- **Non-pending actions made after the first pending change are in the group too** (a sort, a column resize, a comment). On commit they are part of the commit step, so undoing the commit undoes them; on discard their steps go while their effect stays. Taking only the pending steps out is not sound in general: after an inserted row every later snapshot has another length and sits on the insert. This is a known limit (and Open question 2).
- Steps undone during the session sit on the redo stack and are not merged: the commit pushes a step, which clears the redo stack as any action does.
- **A legacy `done()` action** has no record to merge, is not tagged, and ends the run: group steps under it stay as they are (known limit, pinned in Task 10).
- **A group cut by `maxHistory`** merges what is left. The commit's own journal holds the whole cell flush, so every cell still goes back; a row inserted by a trimmed step stays, flagged as inserted again by the first remaining snapshot (known limit).

### 5. A journal entry records the layer it wrote, and a replay acts on that layer

Today the journal reads through the overlay and every replay is offered to the overlay under `UndoRedo.undo`. That is the root of defects 1, 3 and 4: the replay of a SOURCE write (a commit's flush, a summary result, a write made before the session) lands in the session as a pending value.

- **`CellDelta#overlay?: { heldBefore, heldAfter }`**, set by core when `CellValueOverlay#write()` answered `true`. `oldValue` / `newValue` are then the values the cell showed (as today). `heldBefore` / `heldAfter` say whether the overlay held the cell before and after the write: an edit of a clean cell is `false → true`, a second edit `true → true`, typing the committed value back `true → false`.
- **A delta without `overlay` holds source values**, also for a write the overlay declined to a cell it holds (a bypass write over a pending value journals `C → S`, not `P → P` as today).
- **Replay of an overlay delta:** `CellValueOverlay#restoreCell(physicalRow, prop, held, value)`. `held: false` drops the cell from the layer, so it shows whatever the source holds now; `held: true` holds `value` over the source's current value. No hook fires. With no overlay registered, or no session open, the delta is skipped: the layer it describes is gone.
- **Replay of a source delta:** `setSourceDataAtCell(…, 'UndoRedo.undo' | 'UndoRedo.redo')`, unchanged. The plugin declines both sources, like the pass-through ones, and rebases the cell when it holds it (stage 4's `#rebaseCell()`).
- **`afterChange` after a restore lists source cells only** (`toCellChanges()` skips overlay cells); the re-validation still covers both layers.
- This replaces the stage 1 trap "The undo journal reads through the overlay … Do not route the journal around the overlay": the journal still records what the cell showed, but it now says so.
- The two flags are four shared frozen objects, so a pending delta allocates nothing extra.

### 6. Bypass writes: never an undo step, and an undo under them drops the pending value (defect 3)

- **`'pendingChanges.bypass'` is an unrecorded source.** A server push is not a user action; today Ctrl+Z "undoes" it (as a no-op, because the journal read `P → P`), and merged into a commit step it would be reverted by undoing the Save. UndoRedo gets `_addUnrecordedSource(source)`; the plugin registers its bypass source on enable. Judged by the ROOT source, as `auto` is: a bypass write an application makes inside another action belongs to that action.
- **Defect 3** (edit `C → P`, server push `S`, Ctrl+Z wrote `C` as pending over `S`): the edit's delta is `heldBefore: false`, so its undo drops the cell from the layer and the cell shows `S`. Redo holds `P` over `S` again.
- A bypass insert or removal of rows in the middle of the data is an unrecorded structural change and drops the undo history, as any such change does today (`changesOnlyAxisEnds()`); at the end of the data it keeps it. Documented.

### 7. The commit's events fire inside the commit operation (defects 2 and 4)

- **Defect 2** (three steps: the edits, `commitChanges`, the summary refresh): the group merge removes the first split; the second goes when `afterChange` and `afterCommitChanges` fire inside `runOperation('commitChanges', …)`, after the render block. A listener's write then joins the commit's step, exactly as a write from an `afterChange` listener joins a plain edit's step. The session is closed before (stage 3's order), so a listener's pending write lands in the next session, and it is still part of the commit step: undoing the commit takes it back.
- The commit's step is never tagged with the group a listener's write opened during it, or the next commit would swallow this one.
- **Defect 4** (undoing a summary write made a pending summary cell): a summary write is a source delta, and the plugin declines the UndoRedo sources (Decision 5), so its undo writes the source.

### 8. Undo across sessions is not blocked

By LIFO, every step of the open session is undone before a step from before it, so the store is normally empty when such a step is undone. It can hold values that no step records (writes made under `suppress()`, steps cut by `maxHistory`). Then:

- A source delta under a held cell rebases it (the pending value stays, its committed value follows, an equal value drops the cell). `afterChange` fires at once: the source changed.
- A row insert or removal moves the store through the mapper hooks (stage 5).
- After undoing a commit the session stays open and empty; a new edit clears the redo stack as usual and starts a new group.

Blocking undo at the session boundary was rejected: it would strand the history behind an edit the user cannot undo, and nothing unsound happens without it.

### 9. `discard()` removes the group's steps from both stacks, records nothing, and cannot be undone

- **Undo stack:** the tagged run at the top goes. **Redo stack:** the tagged steps go too (the session's undone edits); they are the oldest-undone ones, so they sit at the bottom, and steps from before the session that are above them stay redoable.
- **Stage 5's recorded `discardChanges` step is dropped.** Its reason was the insert steps under it; those are gone now. The removal of inserted rows runs under `operationScope.suppress()`, not under an `'auto'` source (an unrecorded structural change in the middle resets the history).
- After the drop UndoRedo compares the grid with the first group step's `before`: same row and column counts and index map names, so the steps from before the session still describe the data, and `#lastState` moves to the current state (what stays of the session, a sort for instance, is then a change made outside any step). A difference (an inserted row a TrimRows trim kept in the data) resets the history.
- A discard is final, as the spec says and as AG Grid's cancel is. An application that wants a confirmation asks in `beforeDiscardChanges`.
- A silent session end (`loadData`, `disablePlugin()`) drops the group too.

### 10. What stage 5's design gives this stage

- The structure flags live in registered index maps, so the merged step's `before` (no flags) and `after` (no flags) restore them with no code here, and the replay's `alter()` calls pass the plugin's listeners (`UndoRedo.*` are structure pass-through sources).
- The merged journal for a session with rows: the session's `insertRows`, then the commit's flush and `removeRows`. Undo puts the removed rows back with their content, takes the flushed values out and removes the inserted rows.
- **The mark step's public shape** (`remove_row` with `amount: 0`, a stage 5 known limit): the plugin describes it from its `beforeRemoveRow` listener with `pending: true` and `markedIndexes` (physical). An insert made in a session gets `pending: true` the same way. Best effort: `OperationScope#describe()` only takes details from the outermost operation.

### 11. Performance

- **Without the plugin:** one `null` check per journaled write (`_getValueOverlay()`), nothing else.
- **With the plugin:** two `overlay.has()` reads per journaled write; one more raw read when the write goes to a cell the overlay holds; one `WeakMap#set` per recorded step.
- **Commit:** one pass over the group's journals (O(journal entries of the session)), once.
- Task 12 measures a commit of 1,000 single-edit steps and its undo.

### 12. Accessibility

No new surface: no control, no role, no phrase, no announcement. Ctrl/Cmd+Z and Ctrl/Cmd+Y are the existing shortcuts. The pending decoration follows the store, so a cell an undo makes pending again reads "unsaved change" and one it clears does not (Task 11 asserts the class and, in the decoration fixture's terms, nothing new). `tests/a11y/coverage.mjs` is unchanged.

---

## Assumptions to verify (guessed while planning; check before relying on them)

1. **`DataMap#set()`, `DataMap#setAtPhysicalRow()` and `DataSource#setAtCell()` return nothing today and no caller reads a return value**, so they can return whether the overlay took the write. Read from the source; Task 1, Step 3 greps the callers.
2. **`hot.getPlugin('undoRedo')` returns the instance while the plugin is disabled, and `undefined` in a build without it.** The existing PendingChanges suites register no UndoRedo and must stay green (Task 7, Step 5).
3. **A journal joined from several steps replays correctly** (`restoreStep()`, `toFinalIndex()`, `readKeptFlags()`), as a `batch()` step with an insert, edits and a removal does. Task 6 pins an insert + edit + removal merge. If it is red, stop and report: the merge is then not "undo the members top down".
4. **Snapshot parts keep their identity across the group**, so the merged step looks like it changed only what its members changed. `GridStateTracker#restore()` sets `#last = null`, so after an undo inside the session an unchanged map may be captured as a new equal object. The effect would be harmless (equal values written back) except that a change made outside any step to such a map after the commit is lost on undo. Task 6 has a case (hide a row through settings after the merge, undo, the row stays hidden); if it is red, record it as a known limit, do not rework the tracker.
5. **`operationScope.suppress()` around `alter()` leaves the grid consistent** (UndoRedo's own restore runs `alter()` suppressed). `discard()` called inside a `batch()` suppresses inside a recording transaction: the removal is in no journal while the batch's snapshots see it. Documented as "do not call `discard()` inside `batch()`"; Task 8 does not test it.
6. **`OperationScope#describe()` takes the plugin's details from inside `alter()`'s operation** (`transaction.depth === 1` in a `beforeRemoveRow` listener when `alter()` is the outermost operation). Through the context menu another operation may be outermost; the details are then missing, which is acceptable. Task 9, Step 1.
7. **ColumnSummary recalculates synchronously in its `afterChange` listener**, so its write is nested in the commit operation. A total typed `numeric` is validated and holds the commit's transaction until the answer; the record-time merge covers that. Task 11 runs both total types (`?total=text`, `?total=numeric`) in a browser: jsdom never calculates a summary.
8. **`collectRestoredCells()` is the only source of the restore's `afterChange` list and of the re-validation list**, so one flag on `RestoredCell` separates the two. Read from `undoRedo.ts`.
9. **No existing test relies on `afterChange(…, 'UndoRedo.undo')` for a pending edit.** `grep -rn "UndoRedo" handsontable/src/plugins/pendingChanges/__tests__ tests/e2e/pending-changes*.spec.ts` finds two unit cases today (`commitAsync`, `commitSideEffects`), neither of which does.
10. **Stage 5's commit and discard bodies can move under a wrapper without change** (the commit's `runOperation` becomes the outermost call; the discard's becomes `suppress()`). If stage 5's `#captureSelection()` or `#removeFlagged()` reads `operationScope.current()`, adapt.
11. **`createStep()` copes with a transaction view whose `journal` was replaced** (`{ ...group, journal }`), as `#mergeJoined()` already hands it one.

---

## File map

| File | Change |
|---|---|
| `handsontable/src/dataMap/dataJournal.ts` | `OverlayCellState`, `CellDelta#overlay`, `getOverlayCellState()`, `stripOverlayChanges()` |
| `handsontable/src/dataMap/dataMap.ts`, `dataMap/dataSource.ts` | writes return whether the overlay took them; `DataSource#isHeldByOverlay()`, `#restoreOverlayCell()` |
| `handsontable/src/dataMap/valueOverlay.ts` | `CellValueOverlay#restoreCell?()`, the replay sources in `write()`'s JSDoc |
| `handsontable/src/core.ts` | `writeChange()`, `writeSourceChange()`, `writeValue()` journal the layer |
| `handsontable/src/plugins/undoRedo/restore.ts`, `restoredCells.ts` | replay by layer; overlay cells out of `afterChange` |
| `handsontable/src/plugins/undoRedo/undoRedo.ts` | `_addUnrecordedSource()`, `_removeUnrecordedSource()`, `_beginStepGroup()`, `_mergeStepGroup()`, `_dropStepGroup()`, tagging, the merge in `#recordSettled()` |
| `handsontable/src/plugins/pendingChanges/pendingChanges.ts` | `restoreCell`, replay sources, the group lifecycle, commit events inside the operation, discard without a step, step details |
| `handsontable/src/__tests__/core/valueOverlayJournal.unit.js` (create) | the layer in the journal |
| `handsontable/src/dataMap/__tests__/dataJournal.unit.ts` (extend, or create beside the existing journal tests) | `stripOverlayChanges()` |
| `handsontable/src/plugins/undoRedo/__tests__/overlayReplay.unit.js`, `unrecordedSources.unit.js`, `stepGroups.unit.js` (create) | UndoRedo's side, with a fake overlay and no PendingChanges |
| `handsontable/src/plugins/pendingChanges/__tests__/undoInSession.unit.js`, `commitUndo.unit.js`, `discardUndo.unit.js`, `structureCommitUndo.unit.js`, `undoAcrossSessions.unit.js` (create) | the plugin's side |
| `handsontable/src/plugins/pendingChanges/__tests__/commitAsync.unit.js`, `discardStructure.unit.js` | two expectations change |
| `tests/e2e/pending-changes-undo.spec.ts` (create) | Ctrl+Z in a session, after Save, after Discard, after a server push, with a summary |
| `performance-tests/scenarios/commit-undo-pending-changes/` (create) | the merge and its undo |
| `handsontable/src/plugins/pendingChanges/AGENTS.md`, `plugins/undoRedo/AGENTS.md`, `dataMap/metaManager/metaSchema.ts`, `.ai/specs/2026-12-08-pending-changes-design.md` | docs |

---

### Task 0: Environment and baseline

- [ ] **Step 1: Node 22 + pnpm** (as in stage 1, Task 0)

```bash
cd /Users/marekmartuszewski/Sites/handsontable2
nvm use 22 || nvm install 22
corepack enable && corepack prepare pnpm@10.30.2 --activate
pnpm install
```

- [ ] **Step 2: The earlier stages are green**

```bash
git log --oneline -5
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'
npm run test:unit --prefix handsontable -- --testPathPattern='undoRedo'
npm run test:unit --prefix handsontable -- --testPathPattern='operationScope'
npm run test:unit --prefix handsontable -- --testPathPattern='dataJournal'
```
Expected: PASS. Note any red test with its name: a test red before this stage is not this stage's. If anything in `pendingChanges` or `undoRedo` is red, stop and report.

---

### Task 1: The journal records the layer a cell write went to

**Files:** `dataMap/dataJournal.ts`, `dataMap/dataMap.ts`, `dataMap/dataSource.ts`, `core.ts`, `src/__tests__/core/valueOverlayJournal.unit.js` (create), the `dataJournal` unit file.

- [ ] **Step 1: Write the failing tests.** `src/__tests__/core/valueOverlayJournal.unit.js` (read `src/__tests__/core/valueOverlay*.unit.js` first and copy its setup; the fake overlay below is the whole seam):

```js
import Handsontable from 'handsontable/base';
import { TEST_LICENSE_KEY } from '../../../test/helpers/licenseKey';

// A cell write the value overlay takes is journaled with the overlay's state around it; a write the overlay
// declines is journaled with the values the data source held, also under a cell the overlay holds.
describe('Core: the journal of writes offered to a value overlay', () => {
  let container;
  let hot;
  let data;
  let held;
  let journals;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    data = [['a', 'b']];
    held = new Map();
    journals = [];
    hot = new Handsontable(container, { data, licenseKey: TEST_LICENSE_KEY });
    hot._setValueOverlay({
      has: (row, prop) => held.has(`${row}:${prop}`),
      get: (row, prop) => held.get(`${row}:${prop}`),
      write(row, prop, value, committed, source) {
        if (source === 'past') {
          return false;
        }

        if (value === committed) {
          held.delete(`${row}:${prop}`);
        } else {
          held.set(`${row}:${prop}`, value);
        }

        return true;
      },
      holdChanges: () => true,
      readsCommitted: () => true,
    });

    const scope = hot._getOperationScope();

    scope.setJournaling(true);
    scope.addSettleListener(transaction => journals.push(transaction.journal));
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  const lastDelta = () => journals[journals.length - 1][0].changes[0];

  it('marks a write the overlay took, with what the cell showed', () => {
    hot.setDataAtCell(0, 0, 'x');

    expect(lastDelta()).toEqual({
      physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'x', overlay: { heldBefore: false, heldAfter: true },
    });
    expect(data[0][0]).toBe('a');
  });

  it('tells a second write of a held cell from the first', () => {
    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 'y');

    expect(lastDelta()).toEqual(expect.objectContaining({
      oldValue: 'x', newValue: 'y', overlay: { heldBefore: true, heldAfter: true },
    }));
  });

  it('tells a write that takes the cell out of the overlay', () => {
    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 'a');

    expect(lastDelta().overlay).toEqual({ heldBefore: true, heldAfter: false });
  });

  it('journals the source values of a write the overlay declined, under a held cell too', () => {
    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 's', 'past');

    expect(lastDelta()).toEqual({ physicalRow: 0, prop: 0, oldValue: 'a', newValue: 's' });
    expect(data[0][0]).toBe('s');
  });

  it('marks a setSourceDataAtCell() write the overlay took', () => {
    hot.setSourceDataAtCell(0, 1, 'y');

    expect(lastDelta().overlay).toEqual({ heldBefore: false, heldAfter: true });
  });

  it('journals a plain write as before with no overlay registered', () => {
    hot._setValueOverlay(null);
    hot.setDataAtCell(0, 0, 'x');

    expect(lastDelta()).toEqual({ physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'x' });
  });
});
```

In the `dataJournal` unit file (find it with `ls handsontable/src/dataMap/__tests__ | grep -i journal`; create `dataJournal.unit.ts` there if none):

```ts
import { getOverlayCellState, stripOverlayChanges, type JournalOp } from '../dataJournal';

describe('stripOverlayChanges()', () => {
  const taken = getOverlayCellState(false, true);

  it('drops the changes an overlay took and keeps everything else in order', () => {
    const insert: JournalOp = { type: 'insertRows', physicalIndex: 0, amount: 1, atAxisEnd: false };
    const mixed: JournalOp = {
      type: 'cells',
      changes: [
        { physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'x', overlay: taken },
        { physicalRow: 0, prop: 1, oldValue: 'b', newValue: 's' },
      ],
    };
    const overlayOnly: JournalOp = {
      type: 'cells', reversed: true, changes: [{ physicalRow: 1, prop: 0, oldValue: 1, newValue: 2, overlay: taken }],
    };

    expect(stripOverlayChanges([insert, mixed, overlayOnly])).toEqual([
      insert,
      { type: 'cells', changes: [{ physicalRow: 0, prop: 1, oldValue: 'b', newValue: 's' }] },
    ]);
  });

  it('returns an entry with no overlay change by reference and never changes its input', () => {
    const source: JournalOp = { type: 'cells', changes: [{ physicalRow: 0, prop: 0, oldValue: 1, newValue: 2 }] };
    const journal = [source];

    expect(stripOverlayChanges(journal)[0]).toBe(source);
    expect(journal).toEqual([source]);
  });

  it('hands out one shared object per state', () => {
    expect(getOverlayCellState(true, false)).toBe(getOverlayCellState(true, false));
    expect(Object.isFrozen(taken)).toBe(true);
  });
});
```

- [ ] **Step 2: Run, expect FAIL**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlayJournal'
npm run test:unit --prefix handsontable -- --testPathPattern='dataJournal'
```

- [ ] **Step 3: Implement.**

`dataJournal.ts`, above `CellDelta`:

```ts
/**
 * What the cell value overlay held around a write it took: whether it held a value for the cell before the
 * write and after it. An undo puts the cell back to the first state, a redo to the second.
 */
export interface OverlayCellState {
  readonly heldBefore: boolean;
  readonly heldAfter: boolean;
}

const OVERLAY_CELL_STATES: ReadonlyArray<ReadonlyArray<OverlayCellState>> = [false, true].map(heldBefore => (
  [false, true].map(heldAfter => Object.freeze({ heldBefore, heldAfter }))
));

/**
 * Returns the shared state object for a write the overlay took, so a journaled change allocates none.
 *
 * @param {boolean} heldBefore Whether the overlay held the cell before the write.
 * @param {boolean} heldAfter Whether it holds the cell after the write.
 * @returns {OverlayCellState}
 */
export function getOverlayCellState(heldBefore: boolean, heldAfter: boolean): OverlayCellState {
  return OVERLAY_CELL_STATES[Number(heldBefore)][Number(heldAfter)];
}
```

In `CellDelta`, replace the first JSDoc sentence's claim and add the field:

```ts
  /**
   * Set when the registered cell value overlay took the write (`CellValueOverlay#write()` answered `true`),
   * so the data source did not change. `oldValue` and `newValue` are then what the cell SHOWED before and
   * after the write, and a replay goes to `CellValueOverlay#restoreCell()`, never to the data source. Without
   * it both values are source values, also for a write the overlay declined to a cell it holds.
   */
  overlay?: OverlayCellState;
```

At the end of the file:

```ts
/**
 * Returns a journal without the cell changes a value overlay took. Used when steps recorded over an
 * overlay become one step that describes the data source only. Entries are shared, not copied, unless
 * changes were taken out of them.
 *
 * @param {JournalOp[]} journal The journal.
 * @returns {JournalOp[]}
 */
export function stripOverlayChanges(journal: JournalOp[]): JournalOp[] {
  const stripped: JournalOp[] = [];

  journal.forEach((op) => {
    if (op.type !== 'cells') {
      stripped.push(op);

      return;
    }

    const changes = op.changes.filter(delta => delta.overlay === undefined);

    if (changes.length === op.changes.length) {
      stripped.push(op);

    } else if (changes.length > 0) {
      stripped.push({ type: 'cells', changes });
    }
  });

  return stripped;
}
```

(A partly stripped entry loses `reversed`: only a step's public `changes` list reads it, and a merged step has none.)

`dataSource.ts`: `setAtCell()` returns `boolean` (`false` at every early `return`, `true` where `#writeToValueOverlay()` answered `true`, `false` at the end). Two methods beside `getRawAtCellByProp()`, resolving the row the way that method does:

```ts
  /**
   * Tells whether the registered value overlay holds a value for a cell.
   *
   * @param {number} row Physical row index.
   * @param {string|number|Function} column The column property.
   * @returns {boolean}
   */
  isHeldByOverlay(row: number, column: CellProp): boolean {
    const overlay = this.hot!._getValueOverlay();

    return overlay !== null && overlay.has(row, toOverlayProp(column, this.modifyRowData(row)));
  }

  /**
   * Hands a replayed write of the overlay's own layer to the overlay (`CellValueOverlay#restoreCell()`),
   * under the address every other overlay call uses.
   *
   * @param {number} row Physical row index.
   * @param {string|number|Function} column The column property.
   * @param {boolean} held Whether the overlay holds the cell after the replay.
   * @param {*} value The value it holds then.
   */
  restoreOverlayCell(row: number, column: CellProp, held: boolean, value: unknown) {
    this.hot!._getValueOverlay()?.restoreCell?.(row, toOverlayProp(column, this.modifyRowData(row)), held, value);
  }
```

`dataMap.ts`: `setAtPhysicalRow()` returns `boolean` (`false` when `#namesNoColumn(prop)`, `true` right where `#writeToValueOverlay()` answered `true`, `false` at the end), and `set()` returns its result. `grep -n "\.setAtPhysicalRow(\|datamap\.set(\|dataSource\.setAtCell(\|\.setAtCell(" handsontable/src -r` and confirm no caller reads a value (Assumption 1).

`core.ts`: `writeValue()` returns what `datamap.set()` / `setAtPhysicalRow()` return. A helper next to it:

```ts
  /**
   * Reads what the data source holds for a cell, past the value overlay.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @returns {*}
   */
  function readCommittedRaw(physicalRow: number, prop: string | number | ColumnDataGetterSetterFunction): unknown {
    return instance._runWithoutValueOverlay(() => dataSource.getRawAtCellByProp(physicalRow, prop));
  }
```

`writeChange()`, from the first read on:

```ts
    const heldBefore = dataSource.isHeldByOverlay(physicalRow, prop);
    // What the cell shows; under a held cell the source holds another value, which a declined write changes.
    const shownBefore = detachValue(dataSource.getRawAtCellByProp(physicalRow, prop));
    const committedBefore = heldBefore ? detachValue(readCommittedRaw(physicalRow, prop)) : shownBefore;
    const takenByOverlay = writeValue(visualRow, prop, value, recordRow, source);

    // `writeChangesToData()` writes its changes from the last one to the first. A write of the value
    // the cell already held is journaled too: an edit is a step even when it changed nothing, as it
    // always was (`UndoRedo.spec.js`).
    recordCellChange(operationScope, takenByOverlay ? {
      physicalRow,
      prop,
      oldValue: shownBefore,
      newValue: detachValue(dataSource.getRawAtCellByProp(physicalRow, prop)),
      overlay: getOverlayCellState(heldBefore, dataSource.isHeldByOverlay(physicalRow, prop)),
    } : {
      physicalRow,
      prop,
      oldValue: committedBefore,
      newValue: detachValue(heldBefore ? readCommittedRaw(physicalRow, prop) : dataSource.getRawAtCellByProp(physicalRow, prop)),
    }, run);
```

`writeSourceChange()` the same way: read `heldBefore`, the shown raw value and (when held) the committed raw value before `dataSource.setAtCell()`; keep its "not journaled when nothing changed" rule on the layer the write went to (the shown raw values for a taken write, the committed ones for a declined write); add `overlay` for a taken write. Keep each function at cognitive complexity 15 or below: move the delta building into `buildCellDelta(physicalRow, prop, takenByOverlay, before)` if the linter says so.

- [ ] **Step 4: Run, expect PASS**, then the suites the write path feeds:

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlayJournal'
npm run test:unit --prefix handsontable -- --testPathPattern='dataJournal'
npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'
npm run test:unit --prefix handsontable -- --testPathPattern='undoRedo'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/dataMap handsontable/src/core.ts handsontable/src/__tests__/core/valueOverlayJournal.unit.js
git commit -m "DEV-4370: Journal which layer a cell write went to"
```

---

### Task 2: A replay acts on the layer its entry recorded

**Files:** `dataMap/valueOverlay.ts`, `plugins/undoRedo/restore.ts`, `plugins/undoRedo/restoredCells.ts`, `plugins/undoRedo/__tests__/overlayReplay.unit.js` (create).

- [ ] **Step 1: Write the failing tests** (the fake overlay of Task 1, plus `restoreCell: jest.fn(…)` that applies itself to `held`, and a `write()` that also declines `'UndoRedo.undo'` and `'UndoRedo.redo'`; `registerPlugin(UndoRedo)`; an `afterChange` spy cleared after the setup):

```js
  it('undoes a write the overlay took through restoreCell(), not through the data source', () => {
    hot.setDataAtCell(0, 0, 'x');
    hot.undo();

    expect(restoreCell).toHaveBeenCalledWith(0, 0, false, 'a');
    expect(held.size).toBe(0);
    expect(data[0][0]).toBe('a');
    expect(afterChange).not.toHaveBeenCalled();
  });

  it('redoes it through restoreCell()', () => {
    hot.setDataAtCell(0, 0, 'x');
    hot.undo();
    hot.redo();

    expect(restoreCell).toHaveBeenLastCalledWith(0, 0, true, 'x');
    expect(hot.getDataAtCell(0, 0)).toBe('x');
    expect(data[0][0]).toBe('a');
  });

  it('undoes a write the overlay declined on the data source and reports it', () => {
    hot.setDataAtCell(0, 0, 's', 'past');
    afterChange.mockClear();
    hot.undo();

    expect(data[0][0]).toBe('a');
    expect(restoreCell).not.toHaveBeenCalled();
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 's', 'a']], 'UndoRedo.undo');
  });

  it('validates a cell an overlay replay changed', () => {
    // A column validator spy: called once after hot.undo() of a taken write, with the value the cell shows.
  });

  it('skips an overlay entry when no overlay is registered anymore', () => {
    hot.setDataAtCell(0, 0, 'x');
    hot._setValueOverlay(null);

    expect(() => hot.undo()).not.toThrow();
    expect(data[0][0]).toBe('a');
  });
```

Fill the validator case with `columns: [{ validator: jest.fn((value, callback) => callback(true)) }, {}]`.

- [ ] **Step 2: Run, expect FAIL**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='undoRedo/__tests__/overlayReplay'
```

- [ ] **Step 3: Implement.**

`valueOverlay.ts`, in `CellValueOverlay` after `write()` (and add to `write()`'s `source` paragraph: "An undo or a redo replays a write that reached the data source under `UndoRedo.undo` / `UndoRedo.redo`: an overlay declines those, or the replay of a source write lands in the layer."):

```ts
  /**
   * Puts a cell of the layer back as a recorded write left it, when an undo or a redo replays a write the
   * overlay took (`CellDelta#overlay`). `held: false` takes the cell out of the layer, so it shows what the
   * data source holds now; `held: true` holds `value` over it. Fires no hook. An overlay without the method,
   * or one that is not registered anymore, loses those replays: the layer they describe is gone.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @param {boolean} held Whether the overlay holds the cell after the replay.
   * @param {*} value The value it holds then.
   */
  restoreCell?(physicalRow: number, prop: CellProp, held: boolean, value: unknown): void;
```

`restore.ts`, `replayCells()`:

```ts
  const deltas = direction === 'undo' ? op.changes.slice().reverse() : op.changes;
  const changes: SourceChange[] = [];

  deltas.forEach(({ physicalRow, prop, oldValue, newValue, overlay }) => {
    const row = toRow === null ? physicalRow : toRow(op, physicalRow);

    if (row === null) {
      return;
    }

    const value = deepClone(direction === 'undo' ? oldValue : newValue);

    if (overlay === undefined) {
      changes.push([row, prop, value]);

    } else {
      // A write the value overlay took never reached the data source, so its replay does not either.
      hot._getDataSource().restoreOverlayCell(row, prop, direction === 'undo' ? overlay.heldBefore : overlay.heldAfter, value);
    }
  });

  writeSource(hot, changes, source);
```

(The two layers do not need one order: a cell is restored in the overlay from the source's value at that moment, and a source write under a held cell rebases it afterwards.)

`restoredCells.ts`: add `inOverlay?: true` to `RestoredCell` ("The cell was restored in the value overlay, not in the data source"), set it in `collectRestoredCells()` for a delta with `overlay` (`...(overlay !== undefined && { inOverlay: true })` on both branches), and skip such cells in `toCellChanges()`:

```ts
  cells.forEach(({ physicalRow, prop, oldValue, newValue, inOverlay }) => {
    const visualRow = toVisualRow(hot, physicalRow);

    // `afterChange` reports the data source. A cell restored in the value overlay did not change it.
    if (visualRow !== null && inOverlay !== true) {
      changes.push([visualRow, prop, oldValue, newValue]);
    }
  });
```

`toVisibleCells()` stays as it is: the re-validation covers both layers.

- [ ] **Step 4: Run, expect PASS**, then `--testPathPattern='undoRedo'` whole.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/dataMap/valueOverlay.ts handsontable/src/plugins/undoRedo
git commit -m "DEV-4370: Replay an undo step on the layer each cell write went to"
```

---

### Task 3: UndoRedo takes sources that never record a step

**Files:** `plugins/undoRedo/undoRedo.ts`, `plugins/undoRedo/__tests__/unrecordedSources.unit.js` (create).

- [ ] **Step 1: Write the failing tests**

```js
  it('records no step for a write whose root source was added', () => {
    const undoRedo = hot.getPlugin('undoRedo');

    undoRedo._addUnrecordedSource('server');
    hot.setDataAtCell(0, 0, 's', 'server');

    expect(undoRedo.isUndoAvailable()).toBe(false);
    expect(data[0][0]).toBe('s');
  });

  it('keeps the steps recorded before such a write', () => {
    const undoRedo = hot.getPlugin('undoRedo');

    undoRedo._addUnrecordedSource('server');
    hot.setDataAtCell(0, 1, 'y');
    hot.setDataAtCell(0, 0, 's', 'server');
    hot.undo();

    expect(data[0]).toEqual(['s', 'b']);
  });

  it('records a write with that source nested in another action as part of it', () => {
    const undoRedo = hot.getPlugin('undoRedo');

    undoRedo._addUnrecordedSource('server');
    hot.batch(() => {
      hot.setDataAtCell(0, 1, 'y');
      hot.setDataAtCell(0, 0, 's', 'server');
    });
    hot.undo();

    expect(data[0]).toEqual(['a', 'b']);
  });

  it('records the source again once it is removed', () => {
    const undoRedo = hot.getPlugin('undoRedo');

    undoRedo._addUnrecordedSource('server');
    undoRedo._removeUnrecordedSource('server');
    hot.setDataAtCell(0, 0, 's', 'server');

    expect(undoRedo.isUndoAvailable()).toBe(true);
  });
```

- [ ] **Step 2: Run, expect FAIL**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='undoRedo/__tests__/unrecordedSources'
```

- [ ] **Step 3: Implement.** A field and two methods (public methods first, after `clear()`):

```ts
  /**
   * The change sources another plugin asked never to record: writes that are not the user's actions.
   */
  #unrecordedSources = new Set<string>();

  /**
   * Makes a change source one that never records an undo step, the way the grid's own `auto` rows do not.
   * It is judged by the source of the outermost operation: such a write made inside another action is part
   * of that action's step.
   *
   * @private
   * @param {string} source The change source.
   */
  _addUnrecordedSource(source: string): void {
    this.#unrecordedSources.add(source);
  }

  /**
   * Takes back {@link UndoRedo#_addUnrecordedSource}.
   *
   * @private
   * @param {string} source The change source.
   */
  _removeUnrecordedSource(source: string): void {
    this.#unrecordedSources.delete(source);
  }
```

and one predicate both readers of `BLOCKED_SOURCES` go through:

```ts
  #isBlockedSource(source: string | undefined): boolean {
    return BLOCKED_SOURCES.has(source) || (source !== undefined && this.#unrecordedSources.has(source));
  }
```

Use it in `done()` and in `#isUnrecorded()` (with its JSDoc, as every method here has).

- [ ] **Step 4: Run, expect PASS**, then `--testPathPattern='undoRedo'` whole.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/undoRedo
git commit -m "DEV-4370: Let a plugin name change sources UndoRedo never records"
```

---

### Task 4: Undo and redo inside a session (defects 3 and 4)

**Files:** `plugins/pendingChanges/pendingChanges.ts`, `__tests__/undoInSession.unit.js` (create).

- [ ] **Step 1: Write the failing tests** (`registerPlugin(PendingChanges)`, `registerPlugin(UndoRedo)`; `createGrid(settings)` as in `commitAsync.unit.js` with `data = [['a', 'b'], ['c', 'd']]` and no validator; an `afterChange` spy cleared after the setup):

```js
  it('undoes a pending edit: the cell is not pending and the data source was never written', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.undo();

    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getDataAtCell(0, 0)).toBe('a');
    expect(data[0][0]).toBe('a');
    expect(afterChange).not.toHaveBeenCalled();

    hot.redo();

    expect(plugin.getChanges().cells).toEqual([
      expect.objectContaining({ physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'x' }),
    ]);
    expect(afterChange).not.toHaveBeenCalled();
  });

  it('undoes the second edit of a cell back to the first', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 'y');
    hot.undo();

    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['x']);
  });

  it('undoes typing the committed value back', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 'a');
    hot.undo();

    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['x']);
  });

  // Defect 3: the undo wrote the value from before the server push as a pending change over it.
  it('undoes an edit under a later bypass write to the value the server wrote', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 's', 'pendingChanges.bypass');
    hot.undo();

    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getDataAtCell(0, 0)).toBe('s');
    expect(data[0][0]).toBe('s');

    hot.redo();

    expect(plugin.getChanges().cells).toEqual([
      expect.objectContaining({ oldValue: 's', newValue: 'x' }),
    ]);
  });

  it('records no undo step for a bypass write', () => {
    createGrid();

    hot.setDataAtCell(0, 0, 's', 'pendingChanges.bypass');

    expect(hot.getPlugin('undoRedo').isUndoAvailable()).toBe(false);
  });

  // Defect 4: the undo of a pass-through write became a pending change.
  it('undoes a pass-through write on the data source', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 1, 9, 'ColumnSummary.set');
    hot.undo();

    expect(data[0][1]).toBe('b');
    expect(plugin.hasChanges()).toBe(false);
  });

  it('rebases a pending value when an undo writes the data source under it', () => {
    const plugin = createGrid({ pendingChanges: { autoStart: false } });

    hot.setDataAtCell(0, 0, 'k');
    plugin.start();
    // A pending value no step records.
    hot._getOperationScope().suppress(() => hot.setDataAtCell(0, 0, 'p'));
    afterChange.mockClear();
    hot.undo();

    expect(data[0][0]).toBe('a');
    expect(plugin.getChanges().cells).toEqual([expect.objectContaining({ oldValue: 'a', newValue: 'p' })]);
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'k', 'a']], 'UndoRedo.undo');
  });

  it('repaints a restored cell under renderMode: onChange', () => {
    // spy on hot.markCellChanged: called with (0, 0) during hot.undo() of a pending edit.
  });
```

- [ ] **Step 2: Run, expect FAIL** (the first three may already pass; the others must fail)

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/undoInSession'
```

- [ ] **Step 3: Implement.** Constants, beside `PASS_THROUGH_SOURCES`:

```ts
/**
 * The sources of UndoRedo's replays. A replay of a write that reached the data source is offered under them
 * and must reach it again; a write the session took comes back through `restoreCell()` instead.
 */
const REPLAY_SOURCES: ReadonlySet<string> = new Set(['UndoRedo.undo', 'UndoRedo.redo']);

/**
 * The part of the UndoRedo plugin this plugin calls. Structural, so this file imports nothing from it.
 */
interface StepHistory {
  _addUnrecordedSource(source: string): void;
  _removeUnrecordedSource(source: string): void;
  _beginStepGroup(): void;
  _mergeStepGroup(): void;
  _dropStepGroup(): void;
}
```

(the three group methods arrive in Tasks 5 and 6; declare them now, call them from Task 7). The overlay literal gets `restoreCell: (physicalRow, prop, held, value) => this.#onOverlayRestore(physicalRow, prop, held, value),`. In `enablePlugin()`, before `super.enablePlugin()`: `this.#getHistory()?._addUnrecordedSource(BYPASS_SOURCE);`; in `disablePlugin()`, after `super.disablePlugin()`: `this.#getHistory()?._removeUnrecordedSource(BYPASS_SOURCE);`.

```ts
  /**
   * Returns the UndoRedo plugin, or `undefined` in a build without it.
   *
   * @returns {object|undefined}
   */
  #getHistory(): StepHistory | undefined {
    return this.hot.getPlugin('undoRedo');
  }
```

`#onOverlayWrite()`, the pass-through branch:

```ts
    const isReplay = source !== undefined && REPLAY_SOURCES.has(source);

    if (isReplay || (source !== undefined && PASS_THROUGH_SOURCES.has(source))) {
      // The data source gets a new value under a cell the session holds: the user's value stays pending
      // over it. A replay does that when it undoes a write made before the session, or a commit.
      if ((isReplay || source === BYPASS_SOURCE) && this.#store.has(physicalRow, prop)) {
        this.#rebaseCell(physicalRow, prop, value);
      }

      return false;
    }
```

and the listener:

```ts
  /**
   * Puts a cell of the session back as a recorded write left it (an undo or a redo of a pending edit). The
   * committed value is read now, not taken from the record: a bypass write may have changed it since, and a
   * cell that is not held shows it. Nothing happens with no session open: the layer the write was made in
   * is gone. Fires no hook, as a restore must not.
   *
   * @param {number} physicalRow The physical row index.
   * @param {string|number|Function} prop The column property.
   * @param {boolean} held Whether the session holds the cell after the replay.
   * @param {*} value The value it holds then.
   */
  #onOverlayRestore(physicalRow: number, prop: CellProp, held: boolean, value: unknown) {
    if (!this.#isActive) {
      return;
    }

    this.#store.delete(physicalRow, prop);

    if (held) {
      const committed = this.hot._runWithoutValueOverlay(
        () => this.hot._getDataSource().getRawAtCellByProp(physicalRow, prop));

      this.#store.set(physicalRow, prop, committed, value);
    }

    const cell = this.#toVisualCell(physicalRow, prop);

    // The decoration is plugin state, which `renderMode: 'onChange'` cannot see.
    if (cell !== null) {
      this.hot.markCellChanged(cell.row, cell.column);
    }
  }
```

`#onOverlayRestore()` does not record the cell in stage 4's `#unvalidatedWrites`: UndoRedo validates every visible cell a restore changed (`#revalidateChangedCells()`), so the gate reads an answer for the restored value. A restored cell with no visual row (a filter trims it) keeps the `valid` of the value it held before the undo; list it under the known limits in Task 13. Read the current `#onOverlayWrite()` before editing it: stage 4 added lines there after this plan was written, and only the pass-through branch changes.

- [ ] **Step 4: Run, expect PASS**, then the plugin suite and `passThroughSources` (its bypass cases must not change):

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/undoInSession'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
```

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Undo a pending edit in the session and a source write on the data source"
```

---

### Task 5: Step groups in UndoRedo – tagging and dropping

**Files:** `plugins/undoRedo/undoRedo.ts`, `plugins/undoRedo/__tests__/stepGroups.unit.js` (create).

- [ ] **Step 1: Write the failing tests** (UndoRedo only, `data = [['a', 'b'], ['c', 'd']]`, `const undoRedo = hot.getPlugin('undoRedo')`):

```js
  describe('_dropStepGroup()', () => {
    it('removes the steps recorded since the group began and keeps the older ones', () => {
      hot.setDataAtCell(0, 0, 'k');
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 1, 'x');
      hot.setDataAtCell(1, 1, 'y');
      undoRedo._dropStepGroup();

      expect(undoRedo.doneActions).toHaveLength(1);
      // A drop changes the history, not the data.
      expect(data).toEqual([['k', 'x'], ['c', 'y']]);

      hot.undo();

      expect(data[0][0]).toBe('a');
    });

    it('removes the group steps from the redo stack and keeps an older undone step', () => {
      hot.setDataAtCell(0, 0, 'k');
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 1, 'x');
      hot.undo();
      hot.undo();
      undoRedo._dropStepGroup();

      expect(undoRedo.undoneActions).toHaveLength(1);

      hot.redo();

      expect(data[0]).toEqual(['k', 'b']);
      expect(undoRedo.isRedoAvailable()).toBe(false);
    });

    it('announces the drop through the stack hooks', () => {
      const afterUndoStackChange = jest.fn();

      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 1, 'x');
      hot.addHook('afterUndoStackChange', afterUndoStackChange);
      undoRedo._dropStepGroup();

      expect(afterUndoStackChange).toHaveBeenCalledTimes(1);
      expect(afterUndoStackChange.mock.calls[0][1]).toEqual([]);
    });

    it('keeps the older steps when the group left the row count as it found it', () => {
      hot.setDataAtCell(0, 0, 'k');
      undoRedo._beginStepGroup();
      hot.alter('insert_row_above', 0, 1);
      hot._getOperationScope().suppress(() => hot.alter('remove_row', 0, 1));
      undoRedo._dropStepGroup();
      hot.setDataAtCell(1, 1, 'z');

      expect(undoRedo.doneActions).toHaveLength(2);
    });

    it('drops the whole history when the group left another row count', () => {
      hot.setDataAtCell(0, 0, 'k');
      undoRedo._beginStepGroup();
      hot.alter('insert_row_above', 0, 1);
      undoRedo._dropStepGroup();

      expect(undoRedo.isUndoAvailable()).toBe(false);
    });

    it('does nothing with no group open', () => {
      hot.setDataAtCell(0, 0, 'k');
      undoRedo._dropStepGroup();

      expect(undoRedo.doneActions).toHaveLength(1);
    });

    it('does not tag a legacy done() action, which ends the run', () => {
      const action = { actionType: 'custom', undo: (instance, done) => done(), redo: (instance, done) => done() };

      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      undoRedo.done(() => action, 'custom');
      hot.setDataAtCell(0, 1, 'y');
      undoRedo._dropStepGroup();

      expect(undoRedo.doneActions.map(({ actionType }) => actionType)).toEqual(['change', 'custom']);
    });
  });
```

- [ ] **Step 2: Run, expect FAIL**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='undoRedo/__tests__/stepGroups'
```

- [ ] **Step 3: Implement.** Fields:

```ts
  /**
   * The open step group, or `null`. A plain object used as an identity: every step recorded while it is open
   * is tagged with it, and the tagged steps are the top run of the undo stack (and, once undone, the bottom
   * run of the redo stack), so they can be replaced by one step or removed without leaving a hole.
   */
  #stepGroup: object | null = null;

  /**
   * The group each tagged step belongs to. A step keeps its tag when it moves between the stacks.
   */
  #stepGroups = new WeakMap<object, object>();
```

Public (`@private`) methods, after `_removeUnrecordedSource()`:

```ts
  /**
   * Opens a step group: every step recorded from now on belongs to it, until it is merged or dropped. Does
   * nothing while a group is open, or while the plugin is disabled.
   *
   * @private
   */
  _beginStepGroup(): void {
    if (this.enabled && this.#stepGroup === null) {
      this.#stepGroup = {};
    }
  }

  /**
   * Closes the open step group and removes its steps from both stacks, without undoing them: the caller put
   * the grid back itself. The stack hooks announce it. When the grid then has another row or column count,
   * or other index maps, than before the group's first step, the older steps no longer describe it and the
   * whole history is dropped.
   *
   * @private
   * @fires Hooks#beforeUndoStackChange
   * @fires Hooks#afterUndoStackChange
   * @fires Hooks#beforeRedoStackChange
   * @fires Hooks#afterRedoStackChange
   */
  _dropStepGroup(): void {
    const group = this.#stepGroup;

    this.#stepGroup = null;

    if (group !== null) {
      this.#dropGroupSteps(group);
    }
  }
```

Private helpers:

```ts
  /**
   * Counts the steps of a group at one end of a stack: the top of the undo stack, the bottom of the redo
   * stack. A legacy `done()` action is never tagged, so it ends the run.
   *
   * @param {Array} stack The stack.
   * @param {object} group The group.
   * @param {boolean} fromTop `true` to count down from the top.
   * @returns {number}
   */
  #countGroupRun(stack: unknown[], group: object, fromTop: boolean): number {
    let count = 0;

    while (count < stack.length) {
      const step = stack[fromTop ? stack.length - 1 - count : count];

      if (!isRecord(step) || this.#stepGroups.get(step) !== group) {
        break;
      }

      count += 1;
    }

    return count;
  }

  /**
   * Removes a group's steps from both stacks and makes the current grid state the one the next step starts
   * from, or drops the history when the grid no longer has the shape the older steps were recorded on.
   *
   * @param {object} group The group.
   */
  #dropGroupSteps(group: object) {
    const undoCount = this.#countGroupRun(this.doneActions, group, true);
    const redoCount = this.#countGroupRun(this.undoneActions, group, false);
    const firstStep = this.doneActions[this.doneActions.length - undoCount];
    const baseline = isRecord(firstStep) ? this.#records.get(firstStep)?.before : undefined;

    this.#dropFromStack(
      this.doneActions, undoCount, 'beforeUndoStackChange', 'afterUndoStackChange', this.doneActions.length - undoCount);

    // A stack-change listener can destroy the grid, which clears `this.hot` and the stacks.
    if (!this.hot) {
      return;
    }

    this.#dropFromStack(this.undoneActions, redoCount, 'beforeRedoStackChange', 'afterRedoStackChange');

    if (!this.hot) {
      return;
    }

    if (this.doneActions.length === 0 && this.undoneActions.length === 0) {
      this.#columnProps = null;
    }

    this.#followDroppedGroup(baseline);
  }

  /**
   * After a group's steps were removed: what stays of them in the grid is a change made outside any step.
   * While a transaction is pending its settle reads the state itself.
   *
   * @param {GridStateSnapshot} [baseline] The state before the group's first step, when it had one on the
   *   undo stack.
   */
  #followDroppedGroup(baseline: GridStateSnapshot | undefined) {
    const current = this.#tracker?.capture() ?? null;

    if (current === null || this.#pending.size > 0) {
      return;
    }

    if (baseline !== undefined) {
      this.#lastState = baseline;
    }

    const epoch = this.#epoch;

    this.#detectStructureChange(current);

    if (this.#epoch === epoch) {
      this.#lastState = current;
    }
  }
```

`#dropFromStack()` takes a fifth parameter `start = 0` and splices `stack.splice(start, count)` in both branches (update its JSDoc: "Drops `count` steps of a stack from `start`"). Tagging, at the end of `#pushStep()`'s push (right after `this.doneActions.push(step)`), with a new fourth parameter used by Task 6:

```ts
  #pushStep(step: unknown, source: string | undefined, replaces = 0, group: object | null = this.#stepGroup): boolean {
    …
    this.doneActions.splice(this.doneActions.length - replaces, replaces, step);

    // A legacy `done()` action has no record to merge, so it is never part of a group.
    if (group !== null && isRecord(step) && this.#records.has(step)) {
      this.#stepGroups.set(step, group);
    }
```

(`#recordSettled()` sets the record before it pushes, so a recorded step is tagged and a `done()` action is not.) Reset `#stepGroup = null` in `#stopRecording()`. Do not reset it in `#resetHistory()`: a session that goes on after a history reset still merges what it records from then on.

- [ ] **Step 4: Run, expect PASS**, then `--testPathPattern='undoRedo'` whole (`destroyInHook.unit.ts` pins the `if (!this.hot)` checks: add a case there for `_dropStepGroup()` with a stack hook that destroys the grid).

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/undoRedo
git commit -m "DEV-4370: Add step groups to UndoRedo and drop a group's steps"
```

---

### Task 6: Merging a step group into the step that closes it

**Files:** `plugins/undoRedo/undoRedo.ts`, `plugins/undoRedo/__tests__/stepGroups.unit.js`.

- [ ] **Step 1: Write the failing tests.** A helper that stands for `commit()`: an operation that asks for the merge and then writes.

```js
  function closeGroup(write = () => {}) {
    hot._getOperationScope().run('closeGroup', 'test.close', () => {
      undoRedo._mergeStepGroup();
      write();
    });
  }

  describe('_mergeStepGroup()', () => {
    it('replaces the group steps and the closing step with one', () => {
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      hot.setDataAtCell(0, 1, 'y');
      closeGroup(() => hot.setDataAtCell(1, 1, 'z'));

      expect(undoRedo.doneActions).toHaveLength(1);
      expect(undoRedo.doneActions[0].actionType).toBe('closeGroup');

      hot.undo();

      expect(data).toEqual([['a', 'b'], ['c', 'd']]);
      expect(undoRedo.isUndoAvailable()).toBe(false);

      hot.redo();

      expect(data).toEqual([['x', 'y'], ['c', 'z']]);
    });

    it('keeps the steps recorded before the group', () => {
      hot.setDataAtCell(1, 0, 'k');
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      closeGroup(() => hot.setDataAtCell(0, 1, 'y'));
      hot.undo();

      expect(data).toEqual([['a', 'b'], ['k', 'd']]);
      expect(undoRedo.doneActions).toHaveLength(1);
    });

    it('does not tag the merged step with a group opened while it ran', () => {
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      closeGroup(() => {
        undoRedo._beginStepGroup();
        hot.setDataAtCell(0, 1, 'y');
      });
      hot.setDataAtCell(1, 0, 'k');
      closeGroup(() => hot.setDataAtCell(1, 1, 'z'));

      expect(undoRedo.doneActions).toHaveLength(2);
    });

    it('merges an inserted row, an edit of it and a removal into a step that undoes them all', () => {
      undoRedo._beginStepGroup();
      hot.alter('insert_row_above', 1, 1);
      hot.setDataAtCell(1, 0, 'n');
      closeGroup(() => hot.alter('remove_row', 0, 1));

      expect(data).toEqual([['n', null], ['c', 'd']]);

      hot.undo();

      expect(data).toEqual([['a', 'b'], ['c', 'd']]);

      hot.redo();

      expect(data).toEqual([['n', null], ['c', 'd']]);
    });

    it('leaves out the changes an overlay took', () => {
      // With Task 2's fake overlay registered: one taken write, then closeGroup() with a write under the
      // source 'past'. After undo: restoreCell not called, the source write reverted.
    });

    it('drops the group steps when the closing operation records no step', () => {
      undoRedo._beginStepGroup();
      hot.setDataAtCell(0, 0, 'x');
      closeGroup();

      expect(undoRedo.doneActions).toHaveLength(0);
    });

    it('merges when the closing operation settles after a validator answers', async() => {
      // columns: [{ validator: (value, callback) => setTimeout(() => callback(true), 0) }, {}]
      // begin; setDataAtCell(0, 1, 'y'); closeGroup(() => hot.setDataAtCell(0, 0, 'x')); await the answer;
      // doneActions has length 1 and one undo restores both cells.
    });

    it('keeps a row hidden through settings after the merge when the merged step is undone', () => {
      // Assumption 4. hiddenRows: true; begin; edit; hot.undo(); hot.redo(); closeGroup(edit);
      // hot.updateSettings({ hiddenRows: { rows: [1] } }); hot.undo(); rowIndexMapper.isHidden(1) is true.
    });
  });
```

- [ ] **Step 2: Run, expect FAIL**

- [ ] **Step 3: Implement.**

```ts
  /**
   * The group each transaction's step takes in when it is recorded (`_mergeStepGroup()`).
   */
  #mergingGroups = new WeakMap<OperationTransaction, object>();

  /**
   * Closes the open step group and makes the operation that runs now end it: when that operation's step is
   * recorded, the group's steps on the undo stack are replaced by it. The one step that results starts where
   * the group's first step started and holds every data change the group made, without the cell changes a
   * value overlay took (they never reached the data source). Call it inside an operation, before it changes
   * anything. Called outside one, it drops the group's steps.
   *
   * @private
   */
  _mergeStepGroup(): void {
    const group = this.#stepGroup;
    const transaction = this.hot._getOperationScope().current();

    this.#stepGroup = null;

    if (group === null) {
      return;
    }

    if (transaction === null) {
      this.#dropGroupSteps(group);

      return;
    }

    this.#mergingGroups.set(transaction, group);
  }
```

In `#recordSettled()`:

1. Read `const mergedGroup = this.#mergingGroups.get(transaction);` at the top.
2. In the host branch, before it stores the join: `if (mergedGroup !== undefined) { this.#mergingGroups.set(host, mergedGroup); }` (the host's step is the one the transaction's changes end up in).
3. After `const group = this.#mergeJoined(transaction, joined);`:

```ts
    const run = mergedGroup === undefined ? [] : this.#readGroupRun(mergedGroup);
    const before = run[0]?.before ?? this.#lastState ?? after;
    const journal = run.length === 0 ?
      group.journal : run.flatMap(record => stripOverlayChanges(record.journal)).concat(group.journal);
```

   and use `before` / `journal` where the method used its own. `this.#lastState = after;` stays.
4. Every exit that records no step (`isUnrecorded`, the empty journal with an unchanged snapshot, another epoch) first removes the run: `this.#dropFromStack(this.doneActions, run.length, 'beforeUndoStackChange', 'afterUndoStackChange', this.doneActions.length - run.length);` followed by `if (!this.hot) { return; }`.
5. `createStep(this.hot, { ...group, journal }, before, …)`, the record with `journal`, and the push: `this.#pushStep(step, transaction.source, run.length, mergedGroup === undefined ? this.#stepGroup : null)`. When the push is refused (`beforeUndoStackChange` returned `false`) and `run.length > 0`, remove the run as in 4: its steps describe a group that is closed.

```ts
  /**
   * Returns the records of a group's steps at the top of the undo stack, the oldest first.
   *
   * @param {object} group The group.
   * @returns {StepRecord[]}
   */
  #readGroupRun(group: object): StepRecord[] {
    const count = this.#countGroupRun(this.doneActions, group, true);

    return this.doneActions.slice(this.doneActions.length - count).map(step => this.#records.get(step as object)!);
  }
```

`#recordSettled()` is long already: move the run handling into `#readMergedRun(transaction)` and the three "no step" exits into `#dropRun(count)` so its cognitive complexity stays at 15 or below. Import `stripOverlayChanges` from `'../../dataMap/dataJournal'`.

- [ ] **Step 4: Run, expect PASS**, then `--testPathPattern='undoRedo'` whole. A red insert/edit/removal case is Assumption 3: stop and report. A red hidden-row case is Assumption 4: mark it `it.skip` is NOT allowed (`test-writing-discipline`); change the expectation to what happens, with a comment naming the limit, and list it in Task 13.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/undoRedo
git commit -m "DEV-4370: Merge a step group into the UndoRedo step that closes it"
```

---

### Task 7: `commit()` is one undo step, and undoing it un-commits (defects 1 and 2)

**Files:** `plugins/pendingChanges/pendingChanges.ts`, `__tests__/commitUndo.unit.js` (create), `__tests__/commitAsync.unit.js`.

- [ ] **Step 1: Write the failing tests** (setup as Task 4, plus `afterCommitChanges` and `afterChange` spies):

```js
  it('leaves one step for a session of edits', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 1, 'y');
    plugin.commit();

    const { doneActions } = hot.getPlugin('undoRedo');

    expect(doneActions).toHaveLength(1);
    expect(doneActions[0]).toEqual(expect.objectContaining({
      actionType: 'commitChanges', source: 'pendingChanges.commit',
    }));
    expect(doneActions[0].changeSet.cells.map(({ newValue }) => newValue)).toEqual(['x', 'y']);
  });

  // Defect 1: the undo restored the values as pending changes and left the committed ones in the source.
  it('un-commits on undo: the data source is back and nothing is pending', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 1, 'y');
    plugin.commit();
    afterChange.mockClear();
    afterCommitChanges.mockClear();
    hot.undo();

    expect(data[0]).toEqual(['a', 'b']);
    expect(hot.getData()[0]).toEqual(['a', 'b']);
    expect(plugin.hasChanges()).toBe(false);
    expect(afterChange).toHaveBeenCalledTimes(1);
    expect(afterChange.mock.calls[0][1]).toBe('UndoRedo.undo');
    expect(afterChange.mock.calls[0][0]).toEqual(expect.arrayContaining([[0, 0, 'x', 'a'], [0, 1, 'y', 'b']]));
    expect(afterCommitChanges).not.toHaveBeenCalled();
    expect(hot.getPlugin('undoRedo').isUndoAvailable()).toBe(false);
  });

  it('commits again on redo, with nothing pending', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.undo();
    afterChange.mockClear();
    hot.redo();

    expect(data[0][0]).toBe('x');
    expect(plugin.hasChanges()).toBe(false);
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'a', 'x']], 'UndoRedo.redo');
    expect(afterCommitChanges).toHaveBeenCalledTimes(1);
  });

  it('goes back to the value before the session for a cell edited twice', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 'y');
    plugin.commit();
    hot.undo();

    expect(data[0][0]).toBe('a');
  });

  it('leaves out an edit undone before the commit', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 1, 'y');
    hot.undo();
    plugin.commit();

    expect(data[0]).toEqual(['x', 'b']);

    hot.undo();
    hot.redo();

    expect(data[0]).toEqual(['x', 'b']);
  });

  // Defects 2 and 4: a write an afterChange listener makes on commit (the ColumnSummary refresh) was a
  // step of its own, and its undo made a pending cell.
  it('takes a listener write of the commit into the commit step', () => {
    const plugin = createGrid({
      afterChange(changes, source) {
        if (source === 'pendingChanges.commit') {
          this.setDataAtCell(1, 1, 9, 'ColumnSummary.set');
        }
      },
    });

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();

    expect(hot.getPlugin('undoRedo').doneActions).toHaveLength(1);

    hot.undo();

    expect(data).toEqual([['a', 'b'], ['c', 'd']]);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('takes back a pending write a commit listener made, with the commit', () => {
    const plugin = createGrid({
      afterCommitChanges() {
        this.setDataAtCell(1, 0, 'next');
      },
    });

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();

    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['next']);
    expect(hot.getPlugin('undoRedo').doneActions).toHaveLength(1);

    hot.undo();

    expect(plugin.hasChanges()).toBe(false);
    expect(data).toEqual([['a', 'b'], ['c', 'd']]);
  });

  it('keeps a step recorded before the first pending change out of the commit step', () => {
    const plugin = createGrid();

    hot.setCellMeta(0, 0, 'className', 'before');
    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();

    expect(hot.getPlugin('undoRedo').doneActions).toHaveLength(2);
  });

  // Known limit: an action made after the first pending change is part of the commit step.
  it('takes a non-pending action made during the session into the commit step', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setCellMeta(0, 1, 'className', 'during');
    plugin.commit();
    hot.undo();

    expect(hot.getCellMeta(0, 1).className).toBeUndefined();
  });

  it('leaves the per-edit steps when beforeCommitChanges refuses the commit', () => {
    const plugin = createGrid({ beforeCommitChanges: () => false });

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 1, 'y');

    expect(plugin.commit()).toBe(false);
    expect(hot.getPlugin('undoRedo').doneActions).toHaveLength(2);
  });

  it('un-commits with autoStart: false and leaves the session closed', () => {
    const plugin = createGrid({ pendingChanges: { autoStart: false } });

    plugin.start();
    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.undo();

    expect(data[0][0]).toBe('a');
    expect(plugin.isActive()).toBe(false);
  });

  it('fires afterChange and afterCommitChanges after the grid rendered', () => {
    // afterChange listener reads hot.isRenderSuspended(): false for the 'pendingChanges.commit' call.
  });
```

In `commitAsync.unit.js`, the case "commits as an undo step of its own, not inside the step of the edit it waited for" keeps its point with a new count: rename it "commits as one undo step, which takes in the step of the edit it waited for", expect `doneActions` to have length 1 and `doneActions[0].actionType` to be `'commitChanges'`, and replace its comment with "One step: the edit's step is merged into the commit's. A commit started inside the validator answer would have joined the edit's transaction, and the step would read `change`."

- [ ] **Step 2: Run, expect FAIL**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/commitUndo'
```

- [ ] **Step 3: Implement.**

The group opens at the first pending change. A field and a helper:

```ts
  /**
   * Whether the open session asked UndoRedo for a step group: from its first pending change every recorded
   * step is in it, until `commit()` merges the group into one step or `discard()` drops it.
   */
  #hasStepGroup = false;

  /**
   * Opens the session's step group at its first pending change.
   */
  #beginStepGroup() {
    if (!this.#hasStepGroup) {
      this.#hasStepGroup = true;
      this.#getHistory()?._beginStepGroup();
    }
  }
```

Call `this.#beginStepGroup();` in `#onOverlayWrite()` right before `this.#store.set(…)`, and wherever stage 5 writes a structure flag (its `afterCreateRow` / `afterCreateCol` flagging and its `beforeRemoveRow` / `beforeRemoveCol` mark; one call each, before the flag is written). Clear `this.#hasStepGroup = false;` in `#resetSession()`.

`#commitStoredChanges()`, after `beforeCommitChanges` (the stage 5 body between `suspendRender()` and `resumeRender()` is unchanged; only its place moves):

```ts
    // One operation around the flush, the re-apply AND the events: a write a listener makes in reply (the
    // ColumnSummary refresh on `afterChange`) joins the commit's step, as it joins a plain edit's.
    this.runOperation('commitChanges', () => {
      // Before anything changes: the session's steps become this operation's step when it is recorded.
      this.#getHistory()?._mergeStepGroup();

      const written = this.#writeCommit(changeSet);

      this.#fireCommitEvents(changeSet, written);
    }, { changeSet }, COMMIT_SOURCE);

    return true;
```

`#writeCommit(changeSet)` is the `suspendRender()` … `finally { resumeRender(); }` block of stage 5 without its own `runOperation()` wrapper (the calls it wrapped run directly inside the `try`), followed by `#warnCarriedOverMarks()`; it returns the written cells. `#fireCommitEvents(changeSet, written)` is the tail: the tuples, the announcement, `afterChange`, `afterCommitChanges`. Both get JSDoc. `#closeSession()` inside `#writeCommit()` clears `#hasStepGroup` through `#resetSession()`, so a listener's pending write opens the next session's group, and UndoRedo does not tag the commit's step with it (Task 6).

The `{ changeSet }` details reach the step through `OperationScope#describe()`, which `runOperation()` calls: document on `#commitStoredChanges()` that the step exposes `changeSet`.

- [ ] **Step 4: Run, expect PASS**, then:

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/commitUndo'
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/commitAsync'
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/commitSideEffects'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
```
`commitSideEffects` pins the single render, the listener write landing in the next session and "keeps a condition added and not applied yet when the commit is undone": all three must stay green with the events inside the operation.

- [ ] **Step 5: The suites with no UndoRedo registered** (Assumption 2) are the rest of the plugin suite, run in Step 4. Also run it with undo off once by hand: in `commitDiscard.unit.js` add

```js
  it('commits and discards with the undo option off', () => {
    createGrid({ undo: false });
    hot.setDataAtCell(0, 0, 'x');

    expect(hot.getPlugin('pendingChanges').commit()).toBe(true);
    expect(data[0][0]).toBe('x');
  });
```

(with that file's own `createGrid`).

- [ ] **Step 6: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Make a PendingChanges commit one undo step that un-commits"
```

---

### Task 8: `discard()` removes the session's steps

**Files:** `plugins/pendingChanges/pendingChanges.ts`, `__tests__/discardUndo.unit.js` (create), `__tests__/discardStructure.unit.js`.

- [ ] **Step 1: Write the failing tests**

```js
  it('removes the session steps from the undo stack', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 1, 'y');
    plugin.discard();

    expect(hot.getPlugin('undoRedo').isUndoAvailable()).toBe(false);

    hot.undo();

    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getData()[0]).toEqual(['a', 'b']);
  });

  it('removes the session steps from the redo stack', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 1, 'y');
    hot.undo();
    plugin.discard();

    expect(hot.getPlugin('undoRedo').isRedoAvailable()).toBe(false);

    hot.redo();

    expect(plugin.hasChanges()).toBe(false);
  });

  it('keeps the steps recorded before the session', () => {
    const plugin = createGrid({ pendingChanges: { autoStart: false } });

    hot.setDataAtCell(1, 0, 'k');
    plugin.start();
    hot.setDataAtCell(0, 0, 'x');
    plugin.discard();
    hot.undo();

    expect(data[1][0]).toBe('c');
  });

  it('keeps a commit step under the discarded session', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.setDataAtCell(0, 1, 'y');
    plugin.discard();
    hot.undo();

    expect(data[0]).toEqual(['a', 'b']);
  });

  it('records no step of its own', () => {
    const plugin = createGrid();
    const afterUndoStackChange = jest.fn();

    hot.setDataAtCell(0, 0, 'x');
    hot.addHook('afterUndoStackChange', afterUndoStackChange);
    plugin.discard();

    expect(afterUndoStackChange).toHaveBeenCalledTimes(1);
    expect(afterUndoStackChange.mock.calls[0][1]).toEqual([]);
  });

  it('drops the session steps when the plugin is disabled with pending changes', () => {
    createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.updateSettings({ pendingChanges: false });

    expect(hot.getPlugin('undoRedo').isUndoAvailable()).toBe(false);
  });
```

In `discardStructure.unit.js` (stage 5), replace the case `'is one undo step'` with:

```js
  // Stage 5 recorded the discard as a step. From stage 6 a discard removes the session's steps instead.
  it('removes the insert step with the inserted row, and keeps the older steps', () => {
    const data = [['a'], ['b']];
    const hot = createGrid({ data, pendingChanges: { autoStart: false } });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 0, 'k');
    plugin.start();
    hot.alter('insert_row_above', 0, 1);
    hot.setDataAtCell(0, 0, 'new');
    plugin.discard();

    expect(hot.countRows()).toBe(2);
    expect(hot.getPlugin('undoRedo').doneActions).toHaveLength(1);

    hot.undo();

    expect(data).toEqual([['a'], ['b']]);
  });
```

(the file must `registerPlugin(UndoRedo)`; it does if stage 5's case was filled in).

- [ ] **Step 2: Run, expect FAIL**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/discardUndo'
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/discardStructure'
```

- [ ] **Step 3: Implement.** In `discard()`, stage 5's block becomes:

```ts
    try {
      // Unrecorded, and not under an `auto` source: the session's steps go below, so nothing may record the
      // removal of the rows they inserted, and an unrecorded row change in the middle of the data would drop
      // the whole history.
      this.hot._getOperationScope().suppress(() => {
        const selection = hasInserted ? this.#captureSelection() : null;

        this.#removeFlagged(INSERTED, DISCARD_SOURCE);
        this.#closeSession();
        this.#restoreSelection(selection);
      });
      // After the rows are gone: UndoRedo compares the grid with the state before the session's first step.
      this.#getHistory()?._dropStepGroup();
      …
```

(on the stage 4 code, before stage 5, the body is `this.#closeSession();` and the call after it is the same). `#closeSession()` clears `#hasStepGroup`; call `_dropStepGroup()` whether or not the flag was set (it does nothing with no group open).

Silent session ends: in `disablePlugin()` after `this.#resetSession();` and in `#onAfterLoadData` after `this.#resetSession();`, add `this.#getHistory()?._dropStepGroup();`.

Update `discard()`'s JSDoc: "The session's undo and redo steps are removed, so a discard cannot be undone. Do not call it inside `batch()`."

- [ ] **Step 4: Run, expect PASS**, then the plugin suite.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Remove the session's undo steps on a PendingChanges discard"
```

---

### Task 9: Rows and columns – undo of a commit, and the steps of a mark and an insert

**Files:** `plugins/pendingChanges/pendingChanges.ts`, `__tests__/structureCommitUndo.unit.js` (create). Needs stage 5.

- [ ] **Step 1: Write the tests** (array data `[['a'], ['b'], ['c']]`, UndoRedo registered, stage 5's `createGrid`):

```js
  it('undoes a commit with an inserted and a removed row back to the data before the session', () => {
    const data = [['a'], ['b'], ['c']];
    const sources = [];
    const hot = createGrid({
      data,
      afterCreateRow: (index, amount, source) => sources.push(`create:${source}`),
      afterRemoveRow: (index, amount, rows, source) => sources.push(`remove:${source}`),
    });
    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('insert_row_above', 1, 1);
    hot.setDataAtCell(1, 0, 'n');
    hot.alter('remove_row', 0, 1);
    plugin.commit();

    expect(data).toEqual([['n'], ['b'], ['c']]);
    expect(hot.getPlugin('undoRedo').doneActions).toHaveLength(1);

    sources.length = 0;
    hot.undo();

    expect(data).toEqual([['a'], ['b'], ['c']]);
    expect(plugin.hasChanges()).toBe(false);
    expect(plugin.getChanges()).toEqual(expect.objectContaining({ insertedRows: [], removedRows: [] }));
    expect(sources.sort()).toEqual(['create:UndoRedo.undo', 'remove:UndoRedo.undo']);

    hot.redo();

    expect(data).toEqual([['n'], ['b'], ['c']]);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('shows a row the commit removed in hide mode again when the commit is undone', () => {
    const hot = createGrid({ pendingChanges: { removed: 'hide' } });

    hot.alter('remove_row', 1, 1);
    hot.getPlugin('pendingChanges').commit();
    hot.undo();

    expect(hot.countRows()).toBe(3);
    expect(hot.rowIndexMapper.isHidden(1)).toBe(false);
    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
  });

  it('undoes a commit of an inserted and a removed column', () => {
    // Two columns; insert_col_end, type into it, remove_col 0, commit, undo: the data is the original.
  });

  it('describes the step of a mark and of an insert as pending', () => {
    const hot = createGrid();

    hot.alter('remove_row', 1, 1);
    hot.alter('insert_row_above', 0, 1);

    const [mark, insert] = hot.getPlugin('undoRedo').doneActions;

    expect(mark).toEqual(expect.objectContaining({ actionType: 'remove_row', pending: true, markedIndexes: [1] }));
    expect(insert).toEqual(expect.objectContaining({ actionType: 'insert_row', pending: true }));
  });

  it('keeps a mark the commit carried over when the commit is undone and redone', () => {
    // Stage 5, Decision 10: a marked row a filter trims stays marked after commit(). Undo and redo leave
    // getChanges().removedRows as it was after the commit.
  });
```

- [ ] **Step 2: Run**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/structureCommitUndo'
```
Expected: the first three and the last PASS with Tasks 6 to 8 in (the merge and stage 5's maps do the work); the description case FAILS.

- [ ] **Step 3: Implement the description.** In the plugin's `beforeRemoveRow` / `beforeRemoveCol` listener, where it sets `REMOVED` (after the flag is written):

```ts
      // The step of a mark has an empty journal, so its `amount` is 0: say what it is. Only the outermost
      // operation describes its step, so a mark made inside another operation carries no details.
      this.hot._getOperationScope().describe({ pending: true, markedIndexes: physicalIndexes.slice() });
```

and in `afterCreateRow` / `afterCreateCol`, where it sets `INSERTED`: `this.hot._getOperationScope().describe({ pending: true });`. If the description case stays red, it is Assumption 6: read `transaction.depth` in the listener; when `alter()` is not at depth 1 there, drop the case, keep the calls, and list it in Task 13 as a limit.

- [ ] **Step 4: Run, expect PASS**, then the plugin suite and stage 5's `structureUndo` (undo of a mark and an insert inside a session must not change).

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Pin undo of a commit with pending rows and describe the steps of a mark and an insert"
```

---

### Task 10: Undo across sessions and the edges

**Files:** `__tests__/undoAcrossSessions.unit.js` (create). Code changes only if a case is red.

- [ ] **Step 1: Write the tests**

```js
  it('undoes an earlier commit while a new session is open and empty', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.setDataAtCell(0, 1, 'y');
    hot.undo();
    afterChange.mockClear();
    hot.undo();

    expect(data[0]).toEqual(['a', 'b']);
    expect(plugin.isActive()).toBe(true);
    expect(plugin.hasChanges()).toBe(false);
    // The committed data changed, so the call is not held back.
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'x', 'a']], 'UndoRedo.undo');
  });

  it('undoes and redoes two commits in order', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.setDataAtCell(0, 0, 'y');
    plugin.commit();
    hot.undo();

    expect(data[0][0]).toBe('x');

    hot.undo();

    expect(data[0][0]).toBe('a');

    hot.redo();
    hot.redo();

    expect(data[0][0]).toBe('y');
    expect(plugin.hasChanges()).toBe(false);
  });

  it('redoes a pending edit made after a commit that was undone and redone', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.setDataAtCell(0, 1, 'y');
    hot.undo();
    hot.undo();
    hot.redo();
    hot.redo();

    expect(data[0]).toEqual(['x', 'b']);
    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['y']);

    plugin.commit();

    expect(hot.getPlugin('undoRedo').doneActions).toHaveLength(2);
  });

  it('starts a new group with an edit made after a commit was undone', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.undo();
    hot.setDataAtCell(0, 1, 'y');

    expect(hot.getPlugin('undoRedo').isRedoAvailable()).toBe(false);

    plugin.commit();
    hot.undo();

    expect(data[0]).toEqual(['a', 'b']);
  });

  // Known limit: the group is cut, the commit's own flush still puts every cell back.
  it('puts every cell back when maxHistory cut the session steps', () => {
    const plugin = createGrid({ undo: { maxHistory: 2 } });

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 1, 'y');
    hot.setDataAtCell(1, 0, 'z');
    plugin.commit();
    hot.undo();

    expect(data).toEqual([['a', 'b'], ['c', 'd']]);
  });

  // Known limit: a legacy done() action ends the run, and the steps under it are not merged.
  it('merges only the steps above a legacy done() action', () => {
    const plugin = createGrid();
    const action = { actionType: 'custom', undo: (instance, done) => done(), redo: (instance, done) => done() };

    hot.setDataAtCell(0, 0, 'x');
    hot.getPlugin('undoRedo').done(() => action, 'custom');
    hot.setDataAtCell(0, 1, 'y');
    plugin.commit();

    expect(hot.getPlugin('undoRedo').doneActions.map(({ actionType }) => actionType))
      .toEqual(['change', 'custom', 'commitChanges']);

    hot.undo();

    // The commit's own flush holds both cells.
    expect(data[0]).toEqual(['a', 'b']);
  });

  it('keeps undo available for the commit step when beforeUndo vetoes it', () => {
    const plugin = createGrid({ beforeUndo: () => false });

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.undo();

    expect(data[0][0]).toBe('x');
    expect(hot.getPlugin('undoRedo').isUndoAvailable()).toBe(true);
  });
```

- [ ] **Step 2: Run**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/undoAcrossSessions'
```
Expected: PASS. For a red case, find the cause with `superpowers:systematic-debugging` before changing an expectation: the default is that the code is wrong (`test-writing-discipline`).

- [ ] **Step 3: Scoped mutation** (the `handsontable-code-review` skill, `references/tests.md`): in turn, (a) make `#onOverlayWrite()` take `UndoRedo.undo` writes again, (b) remove the `_mergeStepGroup()` call, (c) remove the `_dropStepGroup()` call in `discard()`, (d) make `toCellChanges()` keep overlay cells, (e) make `restoreCell` ignore `held`. Each must turn at least one case of Tasks 4, 7, 8 or 10 red. Revert each mutation. Add a case for any that survives.

- [ ] **Step 4: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "DEV-4370: Pin undo across PendingChanges sessions"
```

---

### Task 11: Playwright E2E

**Files:** `tests/e2e/pending-changes-undo.spec.ts` (create). No new fixture: `pending-changes.html` (the full bundle has UndoRedo, and `undo` is on by default) and `pending-changes-committed-views.html` (the ColumnSummary total).

- [ ] **Step 1: Write the spec** (load the `handsontable-playwright-e2e` skill first; real key presses; web-first waits):

```ts
import { test, expect } from '../fixtures/test';
import { PendingChangesPage } from '../fixtures/pages/PendingChangesPage';
import { PendingChangesCommittedViewsPage } from '../fixtures/pages/PendingChangesCommittedViewsPage';

/**
 * PendingChanges, stage 6: Ctrl+Z and Ctrl+Y with a pending layer. Inside a session Ctrl+Z takes back one
 * edit; after Save one Ctrl+Z takes the whole save back and nothing is pending; after Discard there is
 * nothing to undo. The unit suite covers the API; this spec proves it with the real shortcuts on a built
 * bundle, and the ColumnSummary case needs a browser (jsdom never calculates a summary).
 */
test.describe('pending changes: undo and redo', () => {
  const undoStackSize = (page: PendingChangesPage['page']) => page.evaluate(
    () => (window as any).hot.getPlugin('undoRedo').doneActions.length);

  test.describe('edits', () => {
    let grid: PendingChangesPage;

    test.beforeEach(async({ page, theme, bundle }) => {
      grid = new PendingChangesPage(page, theme, bundle);
      await grid.goto();
    });

    test('Ctrl+Z inside a session takes back the last edit only', async({ page }) => {
      await grid.typeIntoCell(0, 0, 'Zulu');
      await grid.typeIntoCell(1, 0, 'Yankee');
      await page.keyboard.press('ControlOrMeta+z');

      await expect(grid.cell(1, 0)).toHaveText('Bravo');
      await expect(grid.cell(1, 0)).not.toHaveClass(/\bhtPendingCell\b/);
      await expect(grid.cell(0, 0)).toHaveClass(/\bhtPendingCell\b/);
      expect(await grid.pendingCells()).toEqual([
        { physicalRow: 0, prop: 'name', oldValue: 'Alpha', newValue: 'Zulu' },
      ]);
      // Nothing was committed, so the application hears nothing.
      expect(await grid.afterChangeSources()).toEqual([]);

      await page.keyboard.press('ControlOrMeta+y');

      await expect(grid.cell(1, 0)).toHaveText('Yankee');
      await expect(grid.cell(1, 0)).toHaveClass(/\bhtPendingCell\b/);
    });

    test('one Ctrl+Z after Save takes the whole save back, and Ctrl+Y saves it again', async({ page }) => {
      await grid.typeIntoCell(0, 0, 'Zulu');
      await grid.typeIntoCell(1, 0, 'Yankee');

      expect(await grid.commit()).toBe(true);
      expect(await undoStackSize(page)).toBe(1);

      await grid.cell(2, 0).click();
      await page.keyboard.press('ControlOrMeta+z');

      await expect(grid.cell(0, 0)).toHaveText('Alpha');
      await expect(grid.cell(1, 0)).toHaveText('Bravo');
      await expect(page.locator('.htPendingCell')).toHaveCount(0);
      expect(await grid.appValue(0, 'name')).toBe('Alpha');
      expect(await grid.appValue(1, 'name')).toBe('Bravo');
      expect(await grid.pendingCells()).toEqual([]);
      expect(await grid.afterChangeSources()).toEqual(['pendingChanges.commit', 'UndoRedo.undo']);

      await page.keyboard.press('ControlOrMeta+y');

      await expect(grid.cell(0, 0)).toHaveText('Zulu');
      await expect(page.locator('.htPendingCell')).toHaveCount(0);
      expect(await grid.appValue(0, 'name')).toBe('Zulu');
      expect(await grid.afterChangeSources())
        .toEqual(['pendingChanges.commit', 'UndoRedo.undo', 'UndoRedo.redo']);
    });

    test('Ctrl+Z after Discard brings nothing back', async({ page }) => {
      await grid.typeIntoCell(0, 0, 'Zulu');

      expect(await grid.discard()).toBe(true);

      await grid.cell(2, 0).click();
      await page.keyboard.press('ControlOrMeta+z');
      await page.keyboard.press('ControlOrMeta+y');

      await expect(grid.cell(0, 0)).toHaveText('Alpha');
      expect(await grid.pendingCells()).toEqual([]);
      expect(await undoStackSize(page)).toBe(0);
    });

    test('Ctrl+Z after a server push shows the server value, not the one before it', async({ page }) => {
      await grid.typeIntoCell(0, 0, 'Zulu');
      await grid.writeWithBypass('setDataAtCell', 0, 'name', 'Server');
      await grid.cell(2, 0).click();
      await page.keyboard.press('ControlOrMeta+z');

      await expect(grid.cell(0, 0)).toHaveText('Server');
      await expect(grid.cell(0, 0)).not.toHaveClass(/\bhtPendingCell\b/);
      expect(await grid.appValue(0, 'name')).toBe('Server');
      expect(await grid.pendingCells()).toEqual([]);
    });
  });

  for (const total of ['text', 'numeric'] as const) {
    test(`Ctrl+Z after Save takes the ${total} ColumnSummary total back in the same step`, async({ page, theme, bundle }) => {
      const grid = new PendingChangesCommittedViewsPage(page, theme, bundle);

      await grid.goto({ total });
      await expect(grid.totalCell()).toHaveText('60');
      await grid.typeIntoCell(1, 1, '15');
      await grid.expectPendingQty(1, 15);

      expect(await grid.commitAsync()).toBe(true);
      await expect(grid.totalCell()).toHaveText('65');
      // The edit, the commit and the summary refresh are one step.
      await expect.poll(() => undoStackSize(page)).toBe(1);

      await grid.cell(0, 0).click();
      await page.keyboard.press('ControlOrMeta+z');

      await expect(grid.cell(1, 1)).toHaveText('10');
      await expect(grid.totalCell()).toHaveText('60');
      await expect(page.locator('.htPendingCell')).toHaveCount(0);
      expect(await grid.pendingCells()).toEqual([]);
      expect(await undoStackSize(page)).toBe(0);
    });
  }
});
```

Check against the page objects before running: `goto({ total })` is `PendingChangesCommittedViewsOptions`' own key (read the interface; the fixture's param is `?total=`), `totalCell()` and `expectPendingQty()` exist there. If the leg-declaration lint flags a page object's theme markers, add the `// leg-declarations: ignore …` comments in the form `pending-changes-session.spec.ts` uses, with the true reason. This spec declares no leg tag (it asserts data, text and classes, no computed style), so it runs on `e2e-main`.

- [ ] **Step 2: Build and run**

```bash
npm run build --prefix handsontable
cd tests && npx playwright test --project=e2e-main e2e/pending-changes-undo.spec.ts
```
Expected: PASS. A `numeric` total that leaves the stack at 2 after the commit means the summary write settled outside the commit's transaction (Assumption 7): check that `afterChange` fires inside `runOperation('commitChanges', …)`.

- [ ] **Step 3: The earlier specs** (they must not change), and the undo specs the write path feeds:

```bash
cd tests && npx playwright test --project=e2e-main --project=e2e-horizon --project=e2e-classic e2e/pending-changes*.spec.ts
cd tests && npx playwright test --project=e2e-main e2e/column-summary-undo.spec.ts e2e/undo-redo-keyboard.spec.ts e2e/undo-index-transformations.spec.ts e2e/undo-plugin-state.spec.ts
```

- [ ] **Step 4: Commit**

```bash
git add tests/e2e/pending-changes-undo.spec.ts
git commit -m "DEV-4370: Add Playwright E2E for undo and redo with pending changes"
```

---

### Task 12: Performance check

**Files:** `performance-tests/scenarios/commit-undo-pending-changes/` (create: `fixture.html`, `scenario.config.mjs`, the spec). Load the `performance-testing` skill first.

- [ ] **Step 1: The scenario.** Copy `performance-tests/scenarios/undo-edit/` and change:
  - `fixture.html`: the same grid with `pendingChanges: true`.
  - `scenario.config.mjs`: `name: 'commit-undo-pending-changes'`, the same `warmupRuns` / `iterations` as `undo-edit`, and a comment that it guards the step-group merge.
  - `resetFn` (outside the window): 1,000 single `setDataAtCell()` calls on 1,000 different cells of a text column (1,000 steps, 1,000 pending cells); assert `doneActions.length === 1000` and `getChanges().cells.length === 1000`, so the scenario measures the merge and not an empty group.
  - `actionFn`: `commit()`, then `hot.undo()`, then `hot.redo()`, in one `page.evaluate`; assert `doneActions.length === 1` after it.

- [ ] **Step 2: Run and compare**

```bash
cd performance-tests && npx playwright test scenarios/commit-undo-pending-changes
```
Run the same scenario once with the group calls stubbed out locally (`_beginStepGroup` a no-op, not committed) and quote both means in the PR description. Expected: the merge adds less than 20% to the commit + undo + redo time. If it adds more, profile `stripOverlayChanges()` and the `flatMap` in `#recordSettled()` first.

- [ ] **Step 3: The existing scenarios that cross the touched write path**

```bash
cd performance-tests && npx playwright test scenarios/undo-edit scenarios/cell-editing scenarios/paste-extend-rows scenarios/sorting-pending-changes scenarios/set-cell-meta-loop
```
Expected: within noise of the numbers recorded before this stage. `undo-edit` and `paste-extend-rows` run without the plugin and must not move at all (one `null` check per journaled write).

- [ ] **Step 4: Commit**

```bash
git add performance-tests/scenarios/commit-undo-pending-changes performance-tests/README.md
git commit -m "DEV-4370: Add a performance scenario for the PendingChanges commit step"
```

---

### Task 13: Knowledge files, spec, option docs, lint and the full run

- [ ] **Step 1: Plugin `AGENTS.md`.**

In "The traps", replace the bullet **"The undo journal reads through the overlay."** with:

```markdown
- **The undo journal records the layer a write went to.** `writeChange()` and `writeSourceChange()` in
  `core.ts` journal a write the overlay took with `CellDelta#overlay` (`heldBefore`, `heldAfter`) and the
  values the cell showed; any other delta holds source values, also for a write the overlay declined to a
  cell it holds. A replay acts on that layer: an overlay delta comes back through `restoreCell()`, a source
  delta through `setSourceDataAtCell(…, 'UndoRedo.undo' | 'UndoRedo.redo')`, which `write()` declines
  (`REPLAY_SOURCES`) and rebases under a held cell. Before stage 6 every replay was offered to the session:
  undoing a commit, a summary write or a write made before the session made a pending change of it.
```

and in the `commit()` raw-write bullet replace "so with UndoRedo on the commit is one `commitChanges` step (stage 6 decides how it relates to the session; no stage-1 test enables UndoRedo around a commit)" with "so the flush is in the commit's step (see "Undo and redo")". In "Sorting, filters and summaries", delete the bullet "The commit's `afterChange`, and so the summary refresh, runs after the commit operation: one more undo step (stage 6)" and the known limit "Undo of a commit (with its re-filter and re-sort) is stage 6". In stage 5's section replace "Discard is one recorded step …" and the two undo limits with a pointer to the new section. Then add after the stage 5 section:

```markdown
## Undo and redo (stage 6)

- **Inside a session every action is its own step.** An undo of a pending edit calls `restoreCell()`:
  `held: false` takes the cell out of the store (it then shows what the source holds NOW, so an edit undone
  after a bypass write shows the server's value), `held: true` holds the value over the source's current
  one. It fires no hook, and `afterChange` does not fire: nothing was committed. `afterUndo` / `afterRedo`
  do.
- **`commit()` leaves one step, `commitChanges`.** From the session's first pending change every recorded
  step is in an UndoRedo step group (`#beginStepGroup()`, called before the first store write and before
  every structure flag). `commit()` calls `_mergeStepGroup()` first thing inside its operation; when that
  operation's step is recorded, it replaces the group's steps: `before` of the first, `after` of its own,
  the journals joined without the overlay deltas. The step carries `changeSet`.
- **Undoing a commit un-commits**: the source goes back to before the session and NOTHING is pending (AG
  Grid's rule, Marek's spec: "one combined step"). Redo commits again. The restored-pending-set alternative
  was rejected: it needs the per-edit steps back on the stack, so nested steps in UndoRedo. Do not put the
  store into `captureState()`: a capture must not walk anything that grows.
- **The commit's events fire inside the commit operation**, after the render block: a write a listener
  makes in reply (the ColumnSummary refresh on `afterChange`) joins the commit's step. Fired after it, the
  refresh was a step of its own. The session closes before, so a listener's pending write is in the next
  session and still in the commit's step; UndoRedo never tags the commit's step with the group that write
  opened.
- **Hooks on undo and redo of a commit**: `beforeUndo` / `afterUndo`, the row and column hooks of the
  replay and one `afterChange`, all with `UndoRedo.undo` / `UndoRedo.redo`, at once. Never
  `beforeCommitChanges`, `afterCommitChanges` or `afterStartChanges`.
- **`discard()` records nothing and removes the group's steps from both stacks** (`_dropStepGroup()`), so
  it cannot be undone. Its row removals run under `operationScope.suppress()`: an `auto` source would be an
  unrecorded row change in the middle of the data, which drops the whole history. UndoRedo then compares the
  grid with the state before the group's first step and drops the history if the shape differs. A load and
  `disablePlugin()` drop the group too.
- **`'pendingChanges.bypass'` never records a step** (`UndoRedo#_addUnrecordedSource()`): a server push is
  not the user's action, and merged into a commit step it would be reverted by undoing a Save. Judged by the
  root source: a bypass write made inside another action belongs to it.
- **Undo is not blocked at the session boundary.** By LIFO the store is empty when a step from before the
  session is undone; when it is not (values no step records), a source write under a held cell rebases it.
- **Known limits.**
  - Every action made after the session's first pending change is in the group: a sort or a resize made
    then is undone with the commit, and loses its step on discard (its effect stays).
  - A legacy `done()` action ends the group's run: the steps under it are not merged.
  - A group cut by `maxHistory` merges what is left: every cell goes back (the commit's flush holds them
    all), a row inserted by a cut step stays, flagged as new again.
  - `discard()` inside `batch()` leaves the batch's step with a removal no journal holds: do not nest it.
  - The step of a mark or an insert made inside another operation (a context menu item that wraps
    `alter()`) carries no `pending` details.
```

Add the outcome of Task 6's hidden-row case and Task 9's description case if either became a limit. Update "Testing" with the five new unit files, the E2E spec (`e2e-main`) and the performance scenario; update "Where to look next" (`../undoRedo/AGENTS.md`: "step groups and the layer of a cell delta").

- [ ] **Step 2: `undoRedo/AGENTS.md`.** Three additions:
  - In "How a step is recorded", a new item 9: "**A step group replaces a run of steps by one.** `_beginStepGroup()` tags every step pushed from then on (`#stepGroups`; a legacy `done()` action is never tagged). `_mergeStepGroup()`, called inside an operation, makes that operation's step take the group's steps in when it is recorded: `before` of the first, its own `after`, the journals joined in stack order without the overlay deltas (`stripOverlayChanges()`). That is the same as undoing the members top down, because the stack is in settle order. It is done in `#recordSettled()`, not by a call after the operation: a listener's validated write can hold the transaction past the caller's return. `_dropStepGroup()` removes the tagged run from the top of the undo stack and from the bottom of the redo stack, then checks the grid against the first group step's `before` (`#followDroppedGroup()`). Only PendingChanges uses them. The merged step is never tagged with a group opened while it ran."
  - In "How a step is restored", item 3: "A cell delta with `overlay` was taken by the cell value overlay and never reached the source: its replay goes to `CellValueOverlay#restoreCell()` (through `DataSource#restoreOverlayCell()`), and it is left out of the `afterChange` the restore fires (`RestoredCell#inOverlay`), but not out of the re-validation."
  - In "Traps": "**`BLOCKED_SOURCES` is not the whole list.** A plugin adds a source with `_addUnrecordedSource()` (PendingChanges: its bypass source); read both through `#isBlockedSource()`."

- [ ] **Step 3: The spec** (`.ai/specs/2026-12-08-pending-changes-design.md`):
  - "Core change 2: undo/redo": replace the three bullets with the mechanism (the layer in the journal, `restoreCell()`, step groups, merge on commit, drop on discard, the bypass source unrecorded) and the rule "undoing a commit goes back to before the session with nothing pending; redo commits again".
  - "Core change 1": add `restoreCell()` to the overlay's method list, and "the plugin declines `UndoRedo.undo` / `UndoRedo.redo` writes" beside the pass-through sources.
  - "Commit": step 4 loses "journaled … the way core's `writeSourceChange()` does" only where it speaks of a separate step; step 7 becomes "Still inside the operation, after rendering resumed: announce, `afterChange`, the structure hooks, `afterCommitChanges`. A listener's write joins the commit's undo step (ColumnSummary's refresh)", and its last sentence ("one more undo step until stage 6") goes.
  - "Discard": add "The session's undo and redo steps are removed; a discard cannot be undone."
  - "Hooks": one sentence after the table: "Undoing or redoing a commit fires `afterChange` with `'UndoRedo.undo'` / `'UndoRedo.redo'` at once, and `afterUndo` / `afterRedo` with a step whose `actionType` is `'commitChanges'` and whose `changeSet` is the committed set. It fires no commit hook."
  - "Implementation stages", item 6: append " Done:" and one line naming the mechanism.

- [ ] **Step 4: Option JSDoc** (`metaSchema.ts`, the `pendingChanges` entry), after the stage 5 paragraphs:

```
     * Undo and redo work with pending changes. Before you commit, each edit is one undo step. A commit is
     * one undo step too: undoing it puts your data back to what it was before the first pending change,
     * with nothing pending, and redoing it commits again. Both change your data at once and fire
     * `afterChange` with the source `'UndoRedo.undo'` or `'UndoRedo.redo'`; they do not fire
     * `afterCommitChanges`. If you save in `afterCommitChanges`, also save in `afterUndo` and `afterRedo`
     * when the step's `actionType` is `'commitChanges'` (its `changeSet` holds the committed changes).
     * `discard()` removes the undo steps of the discarded changes, so it cannot be undone. A write with the
     * `'pendingChanges.bypass'` source is never an undo step.
```

Also the JSDoc of `commit()`, `commitAsync()` and `discard()` in `pendingChanges.ts` (one sentence each, the same facts), and `undoRedo.ts`'s class description needs nothing.

- [ ] **Step 5: Lint**

```bash
npm run lint --prefix handsontable
cd tests && npx eslint e2e/pending-changes-undo.spec.ts
```
Expected: no errors. Cognitive complexity: `writeChange()`, `writeSourceChange()`, `#recordSettled()`, `#commitStoredChanges()`, `discard()` and `replayCells()` stay at 15 or below; extract helpers, never disable the rule.

- [ ] **Step 6: The full runs**

```bash
npm run test:unit --prefix handsontable
npm run test:types --prefix handsontable
npm run build --prefix handsontable
npm run test:e2e --prefix handsontable -- --testPathPattern='plugins/undoRedo'
npm run test:e2e --prefix handsontable -- --testPathPattern='columnSummary'
cd tests && npx playwright test --project=e2e-main --project=e2e-horizon --project=e2e-classic e2e/pending-changes*.spec.ts
cd tests && npx playwright test --project=e2e-main e2e/undo-*.spec.ts e2e/*-undo.spec.ts
```
Expected: PASS. Compare any red unit test with the Task 0 baseline. The legacy `plugins/undoRedo` and `columnSummary` suites run without the plugin and pin that the write path and `#recordSettled()` behave as before.

- [ ] **Step 7: Review.** Dispatch the `handsontable-reviewer` agent on the stage's diff (`git diff <stage 5 doc commit>..HEAD`), with the four dimensions of `handsontable-code-review`. Fix what it finds at high confidence; list the rest in the report.

- [ ] **Step 8: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/AGENTS.md handsontable/src/plugins/undoRedo/AGENTS.md \
  handsontable/src/plugins/pendingChanges/pendingChanges.ts handsontable/src/dataMap/metaManager/metaSchema.ts \
  .ai/specs/2026-12-08-pending-changes-design.md
git commit -m "DEV-4370: Document undo and redo with pending changes"
```

---

## What this stage cannot do (known limits)

1. **Actions made after a session's first pending change belong to it**: undone with the commit, without a step after a discard (Decision 4).
2. **A discard cannot be undone** (Decision 9).
3. **Undoing a commit does not bring the pending state back** (Decision 1): to change one cell of a saved set, redo, edit and save again.
4. **A legacy `done()` action inside a session** splits its group.
5. **`maxHistory` smaller than a session** cuts its group; cells still go back, a row inserted by a cut step stays.
6. **A bypass insert or removal of rows in the middle of the data** drops the undo history (an unrecorded structural change, as today).
7. **`discard()` inside `batch()`** is not supported.
8. **Formulas** (stage 7): `restoreCell()` is where an undone pending edit must reach HyperFormula; this stage does not call the engine.
9. **`afterStartChanges` does not fire for a pending value a redo puts back** (a restore fires no hook). In practice the session has started already whenever a redo can do that.

## Open questions for Marek

None blocks the work; both have a decision in place.

1. **Ctrl+Z after Save takes every edit of the save back at once and leaves nothing pending** (Decision 1, AG Grid's rule). The alternative, returning to the unsaved state with the edits pending and individually undoable again, needs nested steps in UndoRedo and is a larger change. Say so before Task 6 if you want it.
2. **A sort, a resize or a comment made after the first pending change is undone together with the commit**, and loses its own step on discard (Decision 4). Keeping such steps separate is possible when the session inserted no row or column; it means stripping steps one by one instead of merging a run. Worth a follow-up?

## Out of this stage

- Formulas (stage 7), the docs guide, the changelog and the wrappers (stage 8), `showImpact` (stage 9).
- A conflict with `dataProvider` (stage 8).
