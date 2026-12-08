# PendingChanges plugin – a pending layer over the data source

Covers `pendingChanges.ts` (the plugin), `pendingStore.ts` (the store), `decoration.ts` (how a pending cell
is drawn), the stylesheet `../../styles/components/plugins/_pending-changes.scss`, and the core seam it
registers (`../../dataMap/valueOverlay.ts`). Read this before touching any of them, or the overlay checks in
`DataMap` and `DataSource`.

## What it owns and what it does not

- It owns the pending values and the session. It never writes the data source itself except in
  `commit()`, through `Core#_runWithoutValueOverlay()`. During a session only the pass-through sources
  (`PASS_THROUGH_SOURCES`, see "Sorting, filters and summaries") reach the data source. A bypass write to a
  cell that holds a pending value also changes that cell's committed value in the store (stage 4).
- **It decides which features read committed values** (`readsCommitted()`: sorting, filters, ColumnSummary,
  always `true`). The features ask through `Core#_runOnCommittedValues(purpose, fn)` and never name this
  plugin. A new feature that must not move rows under a pending edit takes a new purpose there, not a
  `getPlugin('pendingChanges')` check. The dependency runs one way only: `commit()` re-applies the views
  through `getPlugin('filters' | 'multiColumnSorting' | 'columnSorting')`, and those plugins never learn
  PendingChanges exists.
- It does not own reading or writing: core asks the overlay at the raw primitives (`DataMap#readCell`,
  `DataMap#setAtPhysicalRow`, `DataSource#getAtPhysicalCell`, `DataSource#getRawAtCellByProp`,
  `DataSource#setAtCell`), turns off the fast paths of `DataMap#getAtColumnForRows` and
  `DataSource#getData` while an overlay is registered, and normalises every prop with `toOverlayProp()`.
  A new raw read or write path in core must ask it too, or that path sees committed values while the
  grid shows pending ones.

## The traps

- **Keys are physical rows.** A sort, a filter, a row move or a hidden row must not move a pending value
  to another record. Translate visual rows with `toPhysicalRow()` at the API edge only.
- **`holdChanges()` answers `true` exactly while a session is open, and not for a pass-through source.**
  With no session `write()` declines every write, so the source was written and core must fire
  `afterChange` as usual. Holding it back then would lose the call for good, since the store has nothing
  to replay on commit. The same holds for a pass-through source during a session: `write()` declined its
  writes, so `holdChanges()` must answer `false` for it too, or its `afterChange` is never fired.
- **The undo journal reads through the overlay.** `writeChange()` in `core.ts` reads old and new values
  with `getRawAtCellByProp()`, so during a session it journals pending values. That is what makes an undo
  inside a session update the overlay. Do not route the journal around the overlay.
- **`commit()` flushes with the overlay suspended.** Without `_runWithoutValueOverlay()` the flush writes
  go straight back into the store.
- **`commit()` writes the stored values raw, never through `setSourceDataAtCell()`.** `setDataAtCell()`
  ran the column's `valueSetter` before the value reached the store, and `setSourceDataAtCell()` would run
  it again (a setter that appends stores the suffix twice) and would also run the `sourceDataValidator`,
  which an edit never runs (a value the grid accepted could be refused at commit). `#writeSourceCell()`
  calls `DataSource#setAtCell(…, byProp = true)`, which still runs `modifySourceData`, and journals the
  write with `recordCellChange()` the way core's `writeSourceChange()` does, so with UndoRedo on the
  commit is one `commitChanges` step (stage 6 decides how it relates to the session; no stage-1 test
  enables UndoRedo around a commit). A commit fires `afterChange` once and `afterCommitChanges`; it does not
  fire `afterSetSourceDataAtCell`.
- **`commit()` builds `afterChange` from the store, not from the held calls.** One tuple per cell, from
  its committed value to its last pending value, with the visual row and the prop a plain `setDataAtCell()`
  reports (the property, or the physical column index for array data). A cell whose record has no visual
  row (trimmed) is written but left out of the call.
- **`afterChange` is held, the other change hooks are not.** `beforeChange` and the validators run per
  edit, so an app can still reject a single edit. `afterSetDataAtCell` and `afterSetSourceDataAtCell` still
  fire per write; only `afterChange` is the "data changed" signal apps save on.
- **A load ends the session silently.** `afterLoadData` drops the store: the data it described is gone.
- **`updatePlugin()` must not reset the session.** The React and Vue wrappers send `pendingChanges` again
  on every render, so the usual `disablePlugin()` + `enablePlugin()` update would drop the user's edits on
  every re-render. It re-reads the settings in place: the store and the overlay stay, `autoStart` turned on
  opens a session, and `autoStart` turned off closes it only when nothing is pending (otherwise it stays
  open until `commit()` or `discard()`). It still calls `super.updatePlugin()` for the ready-step bookkeeping.
- **Only `pendingChanges: false` drops the pending values** (`disablePlugin()`, base branch 1), with one
  warning per grid.
- **The object settings merge on update.** A key the update leaves out keeps its value, `undefined` means
  "use the default", an invalid value warns and keeps the previous one, and `pendingChanges: true` resets
  every key to its default (`__tests__/settingsValidation.unit.js`). `undefined` must stay valid in every
  `SETTINGS_VALIDATORS` entry: a wrapper re-sends a prop the app left unset as `undefined` on every render,
  and a validator that refused it would warn on each one.

## Sorting, filters and summaries (stage 3)

- **During a session the sort, the filter conditions and the "filter by value" list use committed
  values** (AG Grid parity). That includes a sort or a filter applied during the session (Marek's
  decision 4): a filter applied then hides a row whose pending value passes and committed value fails, and
  keeps one whose pending value fails. AG Grid does the same. Do not "fix" it per row. The public
  `Filters#getDataMapAtColumn()` reads through the same funnel, so it returns committed values while
  values are pending; that is accepted and documented, not a bug.
- **`commit()` order: flush, `#closeSession()`, then the re-apply** (`#reapplyCommittedViews()`), all
  inside the `commitChanges` operation. `#closeSession()` must stay BEFORE the re-apply: a listener of the
  re-filter or the re-sort (`afterFilter`, `afterColumnSort`) that writes a cell then lands in the next
  session, as a write from an `afterChange` listener does. Closed after, the write went into the store the
  close then cleared, and was lost. `discard()` re-applies nothing: the committed data never changed.
- **The re-apply is filter, then sort, and only when relevant** (Marek's decision 3). It re-filters when a
  committed cell is in a column with an APPLIED condition (`Filters#_getAppliedConditionColumns()`, so a
  condition added and not applied yet neither triggers nor joins it), through
  `Filters#_reapplyAppliedConditions()`, never `filter()`. It re-sorts when a committed cell is in a sorted
  column (any column of a multi-column sort) **or when it re-filtered**: the sort orders only the rows the
  filter shows, and a row the re-filter shows again keeps its unsorted slot otherwise. The columns are
  compared as physical indexes (`#getPhysicalColumns()`, `#isSortedByAny()`). A vetoed re-sort or
  re-filter (`beforeColumnSort` / `beforeFilter` returning `false`) does not fail the commit.
- **`reapplyViewOnCommit: false` turns the re-apply off** (Marek's decision 2, default `true`): rows stay
  where they are, as after a plain edit. A grid whose data provider answers `hasExternalDataSource`
  re-applies nothing either: the server filters and sorts.
- **The whole commit renders once, through `suspendRender()` with `resumeRender()` in a `finally`.** Not
  `batch()`: the hooks of the re-filter and the re-sort are host code that runs inside, and `batch()` does
  not resume rendering when one of them throws, which would leave the grid frozen.
- **The selection follows its records, not its visual coordinates** (`#captureSelection()` before the
  re-apply, `#restoreSelection()` after). Every layer is read as physical rows and columns (a header
  keeps its negative index) and laid again with `selectCells(coords, false, false)`: no scroll, no
  `listen()`, no focus change. The rules:
  - **The active record is hidden now: the selection is deselected.** Core drops a selection a trim
    strands the same way, and AG Grid clears the focus there too. Moving it to a neighbour would make the
    next key (Delete, typing) act on a record the user never picked.
  - A layer that spanned every row (a column selection) keeps spanning every row, whichever row hides.
  - Any other layer whose first corner is hidden is dropped; one whose second corner is hidden shrinks to
    its first corner.
  - Nothing re-applied (no relevant column, the option off, a data provider): the selection is untouched,
    `#captureSelection()` never runs.
- **The pass-through sources** (`PASS_THROUGH_SOURCES`): their writes reach the data source during a
  session and their `afterChange` fires at once.
  - `ColumnSummary.set` and `ColumnSummary.reset`: a summary result is calculated from committed values,
    so it is committed data. Held as pending, every summary cell was pending from init (the source held
    `null`, the view the result), and every `commit()` left one new pending total behind, because the
    refresh on the commit's `afterChange` wrote into the reopened session.
  - `pendingChanges.bypass`: an application's write that must skip the session (a server push during a
    long edit; AG Grid's `setDataValue(…, 'data')`).
  - The source reaches the overlay through `CellValueOverlay#write(…, source)`; core passes the change
    source of `setDataAtCell()` and `setSourceDataAtCell()` writes, the deferred write after an
    asynchronous validator included. Remember the matching `holdChanges()` answer (see "The traps").
- **ColumnSummary does not suspend the overlay around its writes.** The pass-through is by source, so the
  change hooks of a summary write run with the pending layer in force: a listener that reacts to a
  `ColumnSummary.reset` write and writes another cell writes a pending change. An earlier draft suspended
  the overlay there, which sent those listener writes to the data source, and a numeric (validated)
  destination landed after the suspension ended and became a pending total anyway.
- **The commit's `afterChange`, and so the summary refresh, runs after the commit operation**: one more
  undo step (stage 6).
- **Known limits.**
  - Two columns sharing one `data` prop, or a `columns` function that creates new accessor functions on
    every call: `#getPhysicalColumns()` resolves a cell's prop with `propToCol()`, which finds the first
    column only, and an accessor is compared by identity, so the re-apply can miss a relevant column.
  - A `ColumnSummary.set` / `ColumnSummary.reset` write to a cell that holds a pending value reaches the
    source, but the grid keeps showing the pending value, and `commit()` writes the pending value over it.
    A `'pendingChanges.bypass'` write rebases the cell instead (see "Validation, validations in flight and
    the bypass source").
  - Undo of a commit (with its re-filter and re-sort) is stage 6.
  - `dataProvider` has no conflict registered yet (stage 8); only the re-apply checks
    `hasExternalDataSource`.
  - `selectCells()` takes no highlight, so the active cell inside a restored multi-cell layer restarts at
    the layer's first corner.

## Validation, validations in flight and the bypass source (stage 4)

`commit()` never writes a set the user did not finish. The rules, by part:

- **The validation gate** (`#refusesInvalidChanges()`, option `blockCommitOnInvalid`, default `true`).
  - **It runs before `beforeCommitChanges`, and a blocked commit fires no hook**: `commit()` returns `false`,
    nothing changes, the session stays open. A refused commit is not about to happen, so a listener that
    starts a save spinner would have no `after` hook to stop it. The app learns it from the `false` return
    and from `getChanges().cells[].valid`. The option is read at commit time (`getSetting()`), so an
    `updateSettings()` applies to the next commit.
  - **The refusal is announced politely**: "Changes not saved: 1 cell is invalid" / "Changes not saved:
    [count] cells are invalid", through `#announce()` (only with `ariaTags` on). Polite, not assertive,
    although it is an error: it is the result of a command the user waits on, like "N changes saved", and an
    app that answers the `false` return with its own polite message replaces it within 100 ms. Not announced:
    nothing pending, a `beforeCommitChanges` veto (the app owns that message), a change still in flight.
  - **Every pending value the gate reads must have an answer of its own.** The gate reads `valid` from the
    cell meta, which holds the answer of the last validator call for that cell, whatever value it was for.
    A new way for a value to reach the store needs its own validation, or the gate reads a stale answer:
    - `setSourceDataAtCell()` runs no validator (only the `sourceDataValidator`, which never writes
      `valid`), so `#onOverlayWrite()` records every store write in `#unvalidatedWrites` and
      `afterSetSourceDataAtCell` validates the recorded cells again (`#revalidateIfValidated()`).
    - Core's `holdChanges()` call marks the end of a change set core validated itself, and
      `#onOverlayHoldChanges()` clears the record there, in its first line. **Do not move that clear**, not
      below the `#isActive` / pass-through return and not into another hook: an edit `setDataAtCell()`
      already validated would stay recorded, and the next `setSourceDataAtCell()` call would validate it a
      second time (`commitGate.unit.js`, "does not validate again a value an edit already validated").
    - A row with no visual position (a filter or another trimming map hides it) is read from the meta
      stored for its physical row and column (`getCellMetaIfExists()` in `#isEntryValid()`), where the
      validator's answer stays. `getCellMetaTransient()` takes visual indexes, so it cannot name that row,
      and counting it valid let an invalid value in a filtered-out row through the gate.
- **Validations in flight** (`hasPendingValidations()`). A cell with a validator (every `numeric` cell)
  reaches the store when the validator answers, a microtask or more after the edit.
  - **The answer is core's `_getWaitingChangeSets()` plus `#revalidations`.** The list is the one
    ColumnSorting's header sort waits on; a set leaves it in the step that writes it, before that answer's
    `postAfterValidate`. Not `_hasPendingValidation()`: that counter drops before the write, so it reads
    "done" while the value is not in the store yet. API writes count, unlike in ColumnSorting: a late API
    write is exactly what a commit would leave behind. **A waiting set's `source` can be `undefined`**
    (`setDataAtCell()` called without one), and such a set counts: test `source === undefined` before
    `PASS_THROUGH_SOURCES.has(source)`.
  - **A pass-through set counts only when it writes a cell that holds a pending value**
    (`#writesPendingCell()`). Any other pass-through write goes to the data source and never reaches the
    store, so waiting for it would block a commit for nothing. On a pending cell, a commit made before it
    lands would write the pending value, and then the pass-through value over it.
  - **`commit()` and `discard()` return `false` while it is `true`**, and change nothing. A commit then
    would leave the late value for the next session (a partial set, silently); a discard would let it land
    afterwards and come back as pending. There is no `discardAsync()`.
  - **A revalidation's answer is tagged with `#revalidationGeneration`**, which `#resetSession()` raises
    when it zeroes the count (a load, a disable). `#endRevalidation()` ignores an answer from an older
    generation. Do not go back to a counter clamped at zero: the late answer of a revalidation a load dropped
    then counted out a revalidation started after the load, and `hasPendingValidations()` read `false`
    while that one still ran.
- **`commitAsync()`**: saves the open editor, waits for the validations in flight, then commits what the
  store holds then (a value that landed during the wait goes in too).
  - **One shared promise** (`#commitWait`): a call made while another waits returns the same promise, so a
    double click on "Save" commits once.
  - **The commit runs through `_runAfterValidatorAnswer()`.** `#checkCommitWait()` runs from
    `postAfterValidate` (and from the end of a revalidation), inside the answer's hold on the edit's
    operation; a commit started there joined the edit's undo step. Deferred, it is an undo step of its own.
  - **The deferred commit must never throw into core's answer loop.** A listener that throws
    (`beforeCommitChanges`, `afterChange`, `afterCommitChanges`, a re-filter or re-sort listener) is caught:
    the promise rejects with the error, and the error is logged (`logError`), because nothing else would
    show it there. Thrown on, it left core's loop of queued answer callbacks and stranded the ones queued
    after it (an editor's reopen on a rejected value).
  - **The immediate path is built with `new Promise`**, with the commit inside the executor, not
    `Promise.resolve(this.#commitStoredChanges())`: a listener that throws then rejects the promise, and
    `commitAsync()` itself never throws.
  - **It settles `false`** on `afterLoadData`, `disablePlugin()` and `destroy()` (`#dropCommitWait()`: the
    changes it waited for are gone, and after a destroy nothing would settle it), at once while the plugin is
    disabled (no `postAfterValidate` listener would ever check the wait), when an editor is open once the
    validations are done (the validator refused the value under `allowInvalid: false` and reopened it, so
    the commit would leave that edit out), and when the gate or `beforeCommitChanges` refuses.
  - **A validator that never answers keeps the promise pending** until a load, a disable or a destroy.
    `commit()` returns `false` and `hasPendingValidations()` returns `true` meanwhile, so the app can tell.
  - **The `postAfterValidate` order `Number.MAX_SAFE_INTEGER` is defensive, not load-bearing.** It queues
    the commit after any callback an editor's own listener queues (its reopen on the Pagination page a
    rejected record moved to). An editor that waits for such a reopen still reads `isOpened()`, so the wait
    resolves `false` either way; `commitAsyncPagination.unit.js` pins the result, not the order.
- **An open editor** (AG Grid's `commitBatchEdit` / `cancelBatchEdit`).
  - **`commit()` and `commitAsync()` save it first, only while a session is open** (`#saveOpenEditor()`).
    With no session the save would write the data source, with an `afterChange` the app did not ask for.
  - **`discard()` cancels it only when the discard goes ahead** (`#cancelOpenEditor()`, after the in-flight
    check, the empty check and `beforeDiscardChanges`): a `false` from `discard()` changes nothing, so a
    vetoed discard keeps what the user types.
  - **`commit()` after saving a validated editor returns `false`, and the value stays pending.** The save
    starts a validation, and the in-flight check refuses. It is the one `false` with a side effect, on
    purpose: the value is saved as Enter saves it, never lost. `commitAsync()` is the API for that case.
- **Discard.**
  - **`discard()` validates again the restored value of every cell whose pending value was invalid**
    (`#revalidateDiscarded()`, source `'pendingChanges.revalidate'`, after `#closeSession()`, so the
    validator reads the committed value). The validator wrote `valid` for the pending value, and without
    this `htInvalid` and `aria-invalid` stayed on the value the discard put back. A cell whose pending value
    was valid keeps its meta.
  - **No `render()` per validator answer**, here or in `#revalidatePending()`. Core's answer repaints a
    rendered cell itself and marks its meta changed for the next paint, so the mark comes off under
    `renderMode: 'onChange'` and on a cell that was not rendered when the validator answered. A `render()`
    in each callback was one full render per discarded invalid cell (`discardValidity.unit.js`, "the
    repaint").
- **The bypass source on a cell that holds a pending value** (Marek's decision, 2026-12-08).
  - **`PendingStore#rebase()` makes the server value the committed baseline** (`#rebaseCell()`, from
    `#onOverlayWrite()`). The write still goes to the data source; the grid keeps showing the user's value,
    `discard()` returns to the server value, `commit()` writes the user's, and `getChanges()` reports the
    server value as `oldValue`. **Only `'pendingChanges.bypass'` rebases.** The ColumnSummary pass-through
    sources leave the record alone: a summary result written over a pending value is not a new baseline the
    user should fall back to.
  - **A server value equal to the pending value drops the entry** (`Object.is`, the store's own
    comparison): nothing is left to change.
  - **The pending value is validated again, only when the cell has a validator** (`#revalidateIfValidated()`,
    then `#revalidatePending()` in a microtask, so no `beforeValidate` listener runs inside a data write).
    A validated bypass `setDataAtCell()` stored the SERVER value's answer on the meta of a cell that shows,
    and will commit, the pending value. It counts in `hasPendingValidations()` until it answers. A cell
    with no validator has no `valid` to fix, and counting it made a `commit()` right after the write refuse
    for nothing.
  - **`#rebaseCell()` calls `markCellChanged()`.** The cell shows the same pending value and no meta was
    written, so `renderMode: 'onChange'` would skip it, while with `showPrevious` the crossed-out value is
    now the server value, and after an equal value the decoration has to come off.
  - **`setSourceDataAtCell()` never fires `afterChange`**, with or without a session. A bypass through it
    reports via `afterSetSourceDataAtCell` (physical rows), a bypass through `setDataAtCell()` via
    `afterChange`, at once. In both, the tuple's old value is the DISPLAYED (pending) value, not the previous
    committed one, because the old value is read through the pending layer. No hook announces the conflict.
- **Other traps.**
  - **`getSourceDataAtCell()` reads through the pending layer** (`DataSource#getAtPhysicalCell`). A test of
    what the data source holds reads the data array itself or `getCommittedDataAtCell()`; a
    `getSourceDataAtCell()` assertion passes on the pending value.
  - **`_getValueToValidate()` goes through the local `HotInstanceInternal` type** (`#getValueToValidate()`).
    The method is kept off the public `HotInstance` type on purpose; do not add it there and do not cast to
    `any`. ColumnSorting reaches `_getDataAtColumnForRows` the same way.
- **Known limits.**
  - Undo after a rebase is stage 6. The journal reads old and new values through the overlay, so a bypass
    write to a cell that stays pending journals nothing: Ctrl+Z does not undo a server push. What an undo
    of the user's own edit restores after a rebase is not decided or tested yet.
  - Core's write ledger (`core/writeLedger.ts`) orders the writes to one cell and takes out a write a newer
    one has overtaken. With asynchronous validators, an edit made while a bypass `setDataAtCell()` still
    waits for its validator can overtake it, so the server value may never be written and the cell is not
    rebased. Core's rule, not pinned by a test here.
  - A second `commitAsync()` made between `#checkCommitWait()` scheduling the commit and the commit running
    (from a `postAfterValidate` listener) finds no wait and commits at once. The first promise then resolves
    `false`, although its changes were committed.
  - The bypass write's `afterChange` fires before the revalidation (a microtask later): a listener that
    reads `getChanges().cells[].valid` there reads the server value's answer. `hasPendingValidations()` is
    already `true` then.
  - A pending value in a trimmed row cannot be validated again (core validates visual cells): after a bypass
    or a `setSourceDataAtCell()` write it keeps the answer its meta holds.
  - The discard revalidation is not counted in `hasPendingValidations()` (`#revalidateDiscarded()` calls
    `validateCell()` directly): with an asynchronous validator the invalid mark stays on the restored value
    until the answer, and `commitAsync()` does not wait for it.
  - Two writes to one cell in one `setSourceDataAtCell()` call are recorded twice, so the cell is validated
    twice.
  - A waiting pass-through set is matched by the VISUAL row of its changes, translated when
    `hasPendingValidations()` is asked. A sort, a filter or a row move during the wait can make it name
    another record.
  - A committed value that was already invalid before a valid edit reads valid after the discard, until it
    is validated again.
  - No hook reports a server value that conflicts with a pending one (`afterPendingBaselineChange` is a
    later product question); `getChanges()` shows the new `oldValue`.

## Drawing a pending cell (`decoration.ts`)

- **The decoration runs last: `afterRenderer` at orderIndex 3**, after AutoLink (default order 0) and the
  Formulas listeners (the show-formulas paint at 1, its description at 2). Run earlier, AutoLink linked the
  old value and the hidden message, and the formula paint emptied the decoration. The description part
  still lands, because `cellPainter` composes the description after the last listener. A new listener that
  rewrites a cell's content needs an order below 3.
- **`renderMode: 'onChange'` cannot see plugin state.** `commit()` leaves every value on screen as it was,
  so it must mark the cells of the change set (`#markCellsChanged()`), or the decoration stays on cells
  that are no longer pending; a mutation test pins it (`tests/e2e/pending-changes-decoration.spec.ts`,
  the commit test, and the unit `rendering` suite). Discard, an edit and a revert change the value and
  repaint the cell on their own (`discard()` marks its cells anyway). Enabling the plugin, a `showPrevious`
  toggle, a load and disabling mark every cell (`markAllCellsChanged()`).
- **`disablePlugin()` sweeps `td[data-ht-pending]`.** With the `afterRenderer` listener gone, the next
  paint takes off the class and the description only, and a renderer that keeps its DOM (one that does not
  empty the cell) would keep the marker. `DECORATED_CELL_SELECTOR` finds every decorated cell and
  `undecoratePendingCell()` takes the elements off before every cell is marked for a repaint.
- **Find the value host before appending the marker.** `findValueHost()` reads the cell's content root,
  and the `.htCellClip` wrapper of an exact-height row counts as the root only while it is the cell's one
  child; the marker appended first made the cell itself the host. `undecoratePendingCell()` searches
  descendants, not children, for the same reason: an exact row moves the cell's nodes into `.htCellClip`
  after the paint.
- **The `.htPendingValue` / `.htPendingNew` box.** With `showPrevious` the old and new values sit in one
  flex box (`span.htPendingValue > del.htPendingPrevious + span.htPendingNew > <the renderer's nodes>`).
  It exists because, laid out inline, `wordWrap` (`pre-wrap`) broke the line between the old and the new
  value, and an exact-height row then clipped the new value on its second line. The `<del>` is the one
  item that shrinks (ellipsis, at most half the cell); the new value keeps its width. The box is
  `width: 100%`, so its items are placed by the cell's `htLeft` / `htCenter` / `htRight` class only; a
  custom class that sets `text-align` does not move them.
- **The old value only in `TEXT_LIKE_RENDERER_TYPES`** (`text`, `numeric`, `date`, `time`, `intl-date`,
  `intl-time`, `intl-datetime`): these write one text node that their next paint replaces. Checkbox,
  dropdown arrow, chips, `html`, `handsontable` and custom renderers build their own DOM, so they get the
  background, the marker and the description only. **Never `password`**: its old value must not show.
- **The old value is on the name channel, not the description.** The description holds the constant
  "unsaved change" (rank `PENDING_CHANGE`). "changed from <old>" differs per cell, and the description
  channel keeps one element per distinct text for the grid's life, so it is visually hidden text in the
  cell (`span.htPendingPreviousMessage`, starting with a space, `white-space: pre`), and the `<del>` is
  `aria-hidden`. The accessible name reads "<new> changed from <old>".
- **Performance.** With nothing pending a painted cell costs one `hasAttribute` (in
  `undecoratePendingCell()`) and one `size` check (`#store.size === 0`) before the listener returns.
  Keep that path free of DOM reads and phrase lookups.
- **Announcements.** `commit()` ("1 change saved" / "[count] changes saved") and `discard()` ("Changes
  discarded") announce politely, before `afterChange` / `afterDiscardChanges`, only with `ariaTags` on and
  only when the call returns `true`. A commit the validation gate refuses announces "Changes not saved:
  [count] cells are invalid" the same way (stage 4). A later polite announcement within 100 ms replaces it (an app's toast
  in `afterChange` wins, which is why the plugin goes first). One and many are two phrases: the phrase
  formatters cannot pluralize and substitute in one call. Cell phrases are lowercase, announcements
  sentence case.
- **Known limits.**
  - AutoColumnSize measures through the ghost table, which runs no `afterRenderer`, so it does not count
    the `<del>`: a column is not widened for the old value.
  - A merged block that crosses a freeze line puts the `<del>` on its own line.
  - With formulas shown, the `<del>` holds the formatted old value, not the old formula.
  - In RTL the ellipsis of a Latin old value shows the end of the value, not its start.
  - `justify-content: left` / `right` (the `htLeft` / `htRight` placement) has been verified in Chromium
    only.

## Before release

- **Figma.** The four tokens (`pendingCellBackgroundColor`, `pendingCellForegroundColor`,
  `pendingCellMarkerColor`, `pendingRemovedForegroundColor`) were added in code only (Marek's decision,
  2026-12-08). There is no `tokens.json` in the repo: the generated files came from a script that reuses
  the generator's own write functions. Before release, add `component/pending-changes/*` to the
  Handsontable Design System in Figma (file `LGHQ25fTQMJouoO4qSdZJV`, `themes` collection), export a real
  `tokens.json` and run `npm run generate:themes`: the run must leave `src/themes/static` unchanged. The
  background is the design system's `cell-warning-background` (#FBE952 at 20%, 30% in horizon, the same
  in light and dark); alias it to `cellWarningBackgroundColor` once that token reaches code. The text
  aliases `foreground-color`, the bar `accent-color`, and the removed text `foreground-secondary-color`.
- **Contrast, awaiting the designer.** WCAG ratios against the pending background. The bar needs 3:1, the
  old value (`foregroundSecondaryColor`) 4.5:1; the failing ones are in bold. Do not change the colors
  and do not assert a contrast in a test until the designer decides.

  | Theme | Bar (`accentColor`) | Old value (`foregroundSecondaryColor`) |
  |---|---|---|
  | main light | 6.70 | 5.23 |
  | main dark | **2.82** | 5.09 |
  | horizon light | **2.28** | **4.48** |
  | horizon dark | 5.02 | **4.04** |
  | classic light | **2.94** | **4.27** |
  | classic dark | 5.02 | **4.00** |

- **The axe page** (plan Task 10): a `pending-changes` page in `tests/a11y/pages.mjs`, and the
  `pendingChanges` entry in `tests/a11y/coverage.mjs` turned from `none` to `pages: ['pending-changes']`.
  Blocked on the color decision above.
- **The visual test** (plan Task 11): done, owned by DEV-4370. Route `/pending-changes-demo`
  (`examples/next/visual-tests/js/demo/src/demos/pendingChanges/`), spec
  `visual-tests/tests/js-only/pending-changes/pending-changes-show-previous.spec.ts`, on every js variant.
  Its goldens come from the develop seed after the merge, and the pull request raises
  `visual-tests/visual-budget.json` by five, so its description needs `[visual budget: N – reason]`.
  The colors it photographs are the provisional ones above: a color decision updates the goldens.
- **The new value has priority and never breaks inside a word or a number** (Marek, 2026-12-08). The old
  value gives way first: the `<del>` shrinks down to its ellipsis and disappears when there is no room
  (`min-width: 0`, nothing reserved for it). `.htPendingNew` does not shrink (`flex: 0 0 auto`), takes at
  most the cell's width (`max-width: 100%`) and has no `overflow-wrap: anywhere`: with `wordWrap` it wraps
  at the usual break points only (between words), without it it is cut with an ellipsis like a plain cell,
  and on an exact-height row a short value is always whole. Why: an earlier rule kept `3em` back for the
  old value and allowed breaks anywhere, and the visual test caught it breaking numbers when the content
  box was not much wider than 3em (`horizon`, wider padding: `15` as `1` over `5` in an 80px column,
  `$99.00` as `$99.0` over `0` at 110px, `$260.00` clipped to `$260.` on an exact-height row; `main-dark`
  the same). Before that, a shrinking new value next to a `<del>` held at its `max-width` broke `$165.00`
  after `$165.0`: the flex algorithm freezes an item clamped by `max-width` and shrinks the others. Pinned by
  the 80px cases of `tests/e2e/pending-changes-decoration.spec.ts` on every theme leg. When the new value
  fills the cell, the old value's margin can push it into the cell's padding by that margin (still
  visible). The `<del>`'s margin is at least `0.35em`: `classic`'s 2px gap made a struck `4` before `5`
  read as `45`.
- **Translations.** The seven phrases in the 21 non-English language files are machine translations and
  need a native review. Stage 4 added two, `PENDING_CHANGES_ANNOUNCE_BLOCKED_INVALID_ONE` ("Changes not
  saved: 1 cell is invalid") and `_MANY` ("Changes not saved: [count] cells are invalid"). The packs that
  cannot pluralize with one form use "label: [count]" for the many phrase, as their saved phrase does.

## Where to look next

- `../base/AGENTS.md` for the plugin contract.
- `../undoRedo/AGENTS.md` for the journal (stage 6 merges a session into one step).
- The design: `.ai/specs/2026-12-08-pending-changes-design.md`.
- The `handsontable-plugin-dev` skill for the workflow.

## Testing

- Unit: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges'` (store, editing,
  commit and discard, settings, `decoration`, `rendering`, `announcements`). Stage 3 adds
  `committedReads` (the `readsCommitted()` answer), `committedViews` (the re-apply, its relevance rules,
  the option), `committedViewsWithoutSorting` (the re-apply with no sorting plugin registered),
  `commitSideEffects` (the selection by record, a listener write landing in the next session, the single
  render, the re-sort after a re-filter, a vetoed re-filter, undo keeping an unapplied condition) and
  `passThroughSources` (the bypass source). Stage 4 adds `commitGate` (the gate, the option read at
  commit time, a `setSourceDataAtCell()` value validated, a filtered-out invalid row), the blocked message
  in `announcements`, `validationsInFlight` (`hasPendingValidations()`, `commit()` and `discard()`
  refusing, the pass-through rule, a revalidation a load dropped), `openEditor` (saved on commit,
  cancelled on discard), `commitAsync` (the wait, the undo step of its own, the shared promise, every
  `false`, a listener that throws), `commitAsyncPagination` (an editor reopened on another page),
  `discardValidity` (the revalidation and its repaint) and `bypassBaseline` (the rebase, the equal value,
  the hooks, the repaint, the validity), plus the `rebase()` cases in `pendingStore`.
- The core seam: `npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'`
- The runner does not take a `|` alternation in the pattern, so run one pattern at a time.
- Types (`__tests__/pendingChanges.types.ts`, `showPrevious` included, plus the option and hooks in
  `src/__tests__/core/settings.types.ts`): `npm run test:types --prefix handsontable`, which builds the
  declarations first.
- E2E (Playwright, real key presses on the built bundle), one fixture for the first two specs and the two
  stage 4 ones, `tests/fixtures/demo/pending-changes.html` (params `showPrevious`, `renderMode`,
  `rows=exact`, `engine`, `scheme`, `autoStart`):
  - `tests/e2e/pending-changes.spec.ts` (page object `PendingChangesPage`): the pending layer and
    `afterChange`. It declares no leg tags, so it runs on `e2e-main` only.
  - `tests/e2e/pending-changes-decoration.spec.ts` (page object `PendingChangesDecorationPage`, which
    extends it): the class and marker, the accessible name and description, the polite announcements, the
    `showPrevious` box in a narrow column and a short number that never breaks in the 80px one (auto and
    exact rows), the colors from the theme engine in light and dark, and forced colors. It declares `THEMES_TAG`, so it runs on `e2e-main`, `e2e-horizon` and
    `e2e-classic`.
  - `tests/e2e/pending-changes-committed-views.spec.ts` (page object `PendingChangesCommittedViewsPage`,
    its own fixture `tests/fixtures/demo/pending-changes-committed-views.html`): a pending edit in a sorted
    or filtered column keeps its row until `commit()`, the commit moves or hides it and keeps the
    selection on its record, `reapplyViewOnCommit: false`, an edit in another column, the ColumnSummary
    total (text and numeric) and `discard()`. It declares `CROSS_BROWSER_TAG`, so it also runs on the
    engine legs (`e2e-firefox`, `e2e-webkit`, `tests/playwright-engines.config.ts`).
  - `tests/e2e/pending-changes-validation.spec.ts` (page object `PendingChangesDecorationPage`): the gate,
    its polite announcement and the cell's `aria-invalid`, the invalid mark taken off by `discard()`, an
    open text editor saved by `commit()`, an open numeric editor that `commit()` saves and refuses while
    `commitAsync()` waits and commits, and an open editor closed by `discard()`. No leg tags: `e2e-main`
    only.
  - `tests/e2e/pending-changes-session.spec.ts` (same page object): a bypass write to a changed cell through
    `setDataAtCell()` and through `setSourceDataAtCell()` (`showPrevious`, `renderMode: 'onChange'`), the
    equal value that leaves no change, a valid bypass write to an invalid pending numeric cell, and the
    `autoStart: false` flow. `e2e-main` only.
  - Both start with two `// leg-declarations: ignore` lines (`computed-style` and `css-token`). The
    leg-declarations check reads the page object a spec imports: `PendingChangesDecorationPage` has
    `colors()` and `backgroundToken()`, which read computed styles and theme tokens, so the check asks the
    spec for `THEMES_TAG`. These two specs call neither and assert classes, text, ARIA and data, which do
    not differ per theme. Keep the lines, and their reasons, while that stays true; a new test that reads a
    color needs the tag instead.
  - Performance: `performance-tests/scenarios/sorting-pending-changes` (the `sorting` grid with
    PendingChanges on and one pending edit in the sorted column) guards the sort gather's fast path; see
    `../columnSorting/AGENTS.md`.
  - Rebuild first (`npm run build --prefix handsontable`), then
    `cd tests && npx playwright test --project=e2e-main --project=e2e-horizon --project=e2e-classic e2e/pending-changes*.spec.ts`.
  - A `numeric` cell has a validator, so its edit reaches the pending layer a task after the key: poll
    `getChanges()` or wait on the cell's class, never read it right after typing.
  - The forced-colors test resets the emulation (`forcedColors: null`) in its `finally`: a browser left in
    forced colors colored later screenshots once.
