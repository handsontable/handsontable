# ColumnSorting plugin — single-column sort

The `columnSorting` plugin sorts **the view, never the data source**. Read this before touching
`columnSorting.ts`, `columnStatesManager.ts`, `rootComparator.ts`, `domHelpers.ts`, `utils.ts` or anything
under `sortService/` and `sortFunction/`.

`../multiColumnSorting/` extends this class. The two are mutually exclusive at runtime (`pluginConflictsState`
warns and refuses the second one), and most of what follows applies to both — read that file's AGENTS.md for
the differences.

## It sorts the view

The sort is a row-index permutation held in an `indexesSequence` index map. Nothing in the data source
moves. So `getSourceData()` returns the original order, and physical row indexes are unchanged by a sort.

Two index maps and one state map:

| Map | Type | Holds |
|---|---|---|
| `columnSorting` (row) | `indexesSequence` | the sort permutation |
| `columnSorting.columnMeta` (column) | `physicalIndexToValue` | merged plugin settings per column, lazily resolved |
| `columnSorting.sortingStates` | `linkedPhysicalIndexToValue` | which columns are sorted, and in which order |

The `columnMeta` map's initializer converts physical → visual and **falls back to the physical index when
`toVisualColumn()` returns `null`**. Keep that fallback: during an alter the column may have no visual index
yet.

## The pre-sort order is taken whenever a sort starts from unsorted rows

`indexesSequenceCache` (the `columnSorting` row map) is the order the sort starts from and a cleared sort goes
back to. `#capturePresortOrder()` writes it from the live sequence whenever the cache is missing (the first
sort, including one after `setSortConfig()` on a never-sorted grid) and every time a `sort()` starts from empty
states on rows that show no sort result. `setSortConfig()` does the same when it writes states onto such a
grid and the cache exists.

**Open: a row moved after `setSortConfig()` is kept or reverted depending on the cache.** On a grid with no
cache the clear takes the rows as they are then, so the move stays. On a grid that sorted before, the cache
exists and `setSortConfig()` leaves it, so the clear puts the pre-move order back. Making both keep the move
breaks the sheets bar restore, which writes the sort states, then writes the sorted order straight into the
row sequence, and expects a later clear to return to the unsorted order
(`sheetsBar/__tests__/viewStateRoundTrip.unit.js`, "brings back the unsorted order after a switch whose sort a
listener canceled"). It needs a decision, not a patch.

**Empty sort states do not mean unsorted rows.** `setSortConfig([])` and removing the sorted column empty the
states and leave the rows in sorted order. Retaking the cache there makes the sorted order the one a later
`clearSort()` returns to, and a later sort on another column breaks its ties by it. So `#sortedRowOrder` holds
the order the last applied sort or clear left the rows in, and `#rowsShowSortResult()` compares the live
sequence with it: equal means the rows are still the sort result and the cache stays. Compare the order, do
not keep a flag: UndoRedo, `loadData()` and row moves rewrite the sequence without going through `sort()`, and a
flag would miss a row moved after an undone sort.

**`#sortedRowOrder` is a registered `indexesSequence` map (`<pluginKey>.sortedRowOrder`), not a plain copy.**
A plain array is not touched by a row insert or removal, so after either it no longer matched the live order
while the rows still showed the sort, and the next sort from emptied states retook the sorted order as the
pre-sort one. As a registered map it gets the same `insert()`/`remove()` the live sequence and the cache get,
so equal stays equal and different stays different. A row move rewrites only the live order (the rows no longer
show the sort, so the next sort retakes the cache, as for any move). UndoRedo captures and restores it with the
cache and the live order, so an undone sort or clear brings back a matching triple, and `loadData()` resets all
three to the identity order. A clear writes it too (it equals the cache then), which stands in for "no sort
result": a `true` while the rows show the cache only skips a capture that would write the same values. It is
registered and unregistered together with the cache, never alone, so it never changes the set of map names
UndoRedo watches at a moment the cache does not. Every path (both plugins, both ways of emptying the states,
the tie-break, the undo, inserts and removals while sorted) is pinned in `__tests__/presortOrderCapture.unit.js`.
Taking it only on the first sort was wrong twice: a row moved while nothing was sorted was lost on the next
sort-and-clear, and `loadData()` re-initializes the registered map to the identity order (with the states
emptied), so after a load the next clear put back the identity order instead of the one the rows had.

**Do not unregister the map on a clear.** It looks like the clean fix (create on sort, drop on clear, the way
`disablePlugin()` does), but UndoRedo captures this map with the other row maps and drops its whole history
whenever the set of map names changes, and an undo of a clear restores its values. Keep it registered and
rewrite its values. `setSortConfig()` does not create the map when it is missing, so the server-side pattern
(`setSortConfig()` from `beforeColumnSort` on a grid that never sorted) registers nothing. Pinned by
`__tests__/presortOrderCapture.unit.js` (both sorting plugins).

## Sort configs carry VISUAL column indexes

`getColumnNextConfig()`, `sort()` and `getSortConfig()` all speak visual indexes, and
`areValidSortConfigs()` says so explicitly: *"We don't translate visual indexes to physical indexes."* The
`sortingStates` map, by contrast, is keyed physically. Mixing the two is the classic bug here.

## A header press is queued, not acted on (DEV-1782)

The column header is also the surface ManualColumnMove drags a column by, so **which action the user meant
is only known on release**: a press that stays put is a click to sort, a press that travels is a drag.
`#pendingHeaderSort` holds the queued press and `#resolvePendingSort()` decides.

Everything about that machinery is load-bearing:

- **Selection changes still happen on mouse *down***, so the header reacts the moment it is pressed. Only
  the sort waits.
- **`#onBeforeOnCellMouseDown` drops any stale press.** A release that never arrived — the window lost focus
  while the button was held — would otherwise resolve on the next unrelated release and sort a column out of
  nowhere.
- **A column order reset drops the queued press.** `afterColumnSequenceChange` with the `'init'` source
  (`loadData()`, `updateSettings()` with `columns`, a new column layout) names the press's column in an order that
  no longer exists. ManualColumnMove cancels a held drag on the same change, so `isDragging()` then reads `false`
  and the release would have sorted a column of the new order. A same-shape `updateData()` fires no `'init'`.
- **Two release signals, deliberately.** `afterOnCellMouseUp` is primary: on touch devices Walkontable calls
  its `onMouseUp` straight from `touchend` instead of dispatching a DOM `mouseup`, so a document listener
  alone would never fire and tapping a header would stop sorting. A raw `mouseup` on `documentElement`
  (`#onDocumentMouseUp`) is the second signal: a release landing outside any cell — the drag case — or over a
  header before the hook ran. `#resolvePendingSort` takes the queued press first, so whichever signal
  arrives first wins and the rest are no-ops.
- **A release away from the pressed header cancels the sort (pointer cancellation).** A header sort is a
  click, so it completes only on the release over the header that was pressed. `HeaderSortPress` keeps the
  pressed `row` and `column`, and `#resolvePendingSort(release)` compares the release's visual coords with
  them. The hook path passes the hook's `coords`; the document path reads the header the release landed on
  (`closest('th')`, then `hot.getCoords()`), and a release over no header passes `null`. Any mismatch drops
  the press through `#stopWaitingForEditor()` and sorts nothing. **Compare coords, never the `th` element**:
  Walkontable recycles header elements and the frozen overlays clone them, so the element a release lands on
  is rarely the one that was pressed. The drag checks (`consumedByMove`, `#isColumnBeingDragged()`) stay
  first. A touch tap needs nothing extra: `touchend` drives the same hook with the press's own coords, and
  the keyboard `Enter` goes through `sortByUser()`, not through a press. Pinned by
  `__tests__/headerSortPointerCancellation.unit.js` and `tests/e2e/column-sorting-pointer-cancellation.spec.ts`.
- **Two cancel checks, also deliberately.** Both this plugin and ManualColumnMove handle the same `mouseup`
  and **the listener order is not fixed** — re-enabling `columnSorting` after `manualColumnMove` appends
  this listener last. Running first, the drag is still in progress (`#isColumnBeingDragged()`); running
  second, the move has already fired (`consumedByMove`, set from `afterColumnMove`). Either one cancels.
- **A header press whose drag was cancelled sorts nothing.** After Escape (or a blur or a data load) cancels a
  header drag, the button is still down and the release would read as a click, because `isDragging()` is
  `false` by then. `#resolvePendingSort` therefore also asks the drag controller's `isPressCancelled()`. The
  controller clears that state in its own `documentElement` `mouseup`, which runs before this plugin's bubble
  listener, and a `beforeOnCellMouseUp` listener that stops the event leaves only the document path, so a
  capture-phase `mouseup` on `documentElement` (`#onDocumentMouseUpCapture`) reads it first and drops the queued
  press. Pinned by `__tests__/cancelledHeaderDrag.unit.js`, for ColumnSorting and MultiColumnSorting.
- **A mid-edit cell must finish validating before the rows move under it.** The `postAfterValidate` listener
  is subscribed on **press**, not on release: selecting the column closes the editor and its validation runs
  in a microtask, so it is already over by mouse-up — and reading the editor's state on release is wrong
  too, because by then the new selection has opened an editor on the highlighted cell. The wait happens in
  `#resolvePendingSort`, not in `applyHeaderClickSort`, so subclasses overriding that seam still get it.
- **The wait ends on the editor's own answer, not on any answer** (`#waitForEditor()`). After each
  `postAfterValidate` it asks the editor captured at press time `isWaiting()`, and it also waits until core
  has written or dropped every change set an editor save made that waited for its validators at press time
  (snapshot of `getWaitingEditorSaveChangeSets()` from `src/editors/baseEditor/editorSaveChangeSets.ts`, re-read
  per answer; BaseEditor marks the sets its save makes, at the save). Core applies a Ctrl+Enter fill only once every cell of it
  answered, after the edited cell's own answer ended the editor's wait, so a sort on that answer ordered the
  rows by the old values of the rest of the fill. The sets come from the grid, never
  from an editor: the press's selection change has already prepared the clicked column's editor (another
  instance when its class differs, e.g. a `numeric` column B), and a later save on the same editor must not make
  the sort forget a set. Only an editor save's sets count, and sets made after the press do not. An API write
  (`setDataAtCell()` with an async validator) does not hold the sort: it lands on its record after the sort,
  which ordered the rows by the old value (known limit); waiting for it let a validator that never answers block every later header sort until
  `loadData()`. A set leaves core's list right before its last answer's
  `postAfterValidate`, so the listener sees it gone in that same run. A press takes a wait when the editor
  validates or any set waits. It reads the validator from `activeEditor.cellProperties`, the meta the save
  validates: a `modifyGetCellCoords` listener can redirect the save to a validated cell from one without a
  validator, and reading the press cell's validator took no wait there. Known limit: an editor save's set
  whose validator never answers, or throws asynchronously, never leaves core's list, so every header sort
  pressed while it waits stays queued until the set is written or dropped (`loadData()`). That holds also when
  the editor is already closed: a Ctrl+Enter fill whose edited cell answered closes the editor while another
  filled cell still waits, and each later press snapshots the same set again. Sorting earlier would order the
  rows by the late cell's old value. Once the set is written, the queued sorts run once
  each, in press order. Pinned by "should keep every later header sort queued while a closed editor's fill
  waits for one cell (known limit)". The listener sits at
  `orderIndex: Number.MAX_SAFE_INTEGER` as a defensive measure, so an editor listener added after it would
  still decide first. It is not pinned: in the unit flows measured (a changed and an unchanged edit) the editor
  is already done before `postAfterValidate` runs (core's `onQueueEmpty` cancels it, or the validation callback
  finishes it), or its listener was added during the column selection, before the press's, so the order cannot
  be observed today. An unrelated
  validation that answers first (a Formulas dependent cell, a `validateCells()` batch, the batch's validation
  of the edited cell's old value) leaves the editor `WAITING` and the rows in place. Waiting on the first
  answer of any cell, as before, sorted the rows before the edit landed, by the old value. Do not match the cell here: the editor already owns the rules (the edited cell by its
  meta's `visualRow` and `prop`, the sources its save validated with, any answer when its save validated no
  cell yet, `acceptsAnyAnswer`), and a copy would drift from them. So the sort follows the editor on every
  edge: an unchanged edit waits for its stored value's answer; a save a `beforeChange` veto drops cancels the
  editor before the press reads it, so the sort runs on release; a single-cell save moved to another cell
  ends both waits on the first answer among the cells it validated (the sort also waits for its set); a
  `saveValue()` that writes later ends both waits on the first answer of any cell. **The wait is checked on
  three signals, not on `postAfterValidate` alone**, because an edit can end with no validation at all (a
  `beforeChange` veto, Escape, a wait canceled without an answer by `beforeDialogShow`): each
  `postAfterValidate`, each finish of the editor (`BaseEditor#_addFinishListener()`, run from
  `discardEditor()`), and the release itself (`#checkEditorWait()` in `#resolvePendingSort`). Listening to
  `postAfterValidate` only left such a sort queued until an unrelated validation answered, maybe minutes later.
  The check is the same on every signal: the press-time editor no longer waits and no marked set is pending.
  The release adds one condition: the press-time editor is not open. An editor the press did not close (a
  `beforeOnCellMouseDown` that keeps the selection) has not saved yet, and releasing then sorted the rows
  before the save; its save's answer or its finish ends the wait instead. **The check itself holds such an
  editor too** (`isEditorUnsaved` in `#waitForEditor()`): open and not waiting at the press, it has made no
  save, so it neither waits nor has a set, and an unrelated `postAfterValidate` in that window (a Formulas
  dependent, a `validateCells()` batch) passed the check and sorted under the open editor, before or after the
  release. The flag is cleared by the editor's next finish (its own listener, `onFinish`: the save's answer, a
  rejection that reopens it, Escape, a veto), never by `isOpened()` alone: an editor stays open while it waits and
  after a rejection under `allowInvalid: false`, and a plain `isOpened()` guard would leave those sorts queued. An
  editor without `_addFinishListener()` is not held this way.
  Each waiting press owns one entry (`#editorWaitListeners`: the check, registered on both the hook and the
  editor), removed when its wait settles, when the press turns into a drag, when a new press replaces a stale
  one, and by every drop below. Pinned by
  `__tests__/headerSortWaitsForEditedCell.unit.js` (both plugins), and the "waits for the edited cell when an
  unrelated validation answers first" and "waits for the whole Ctrl+Enter fill" cases of
  `tests/e2e/column-sorting-waiting-header-sort.spec.ts`.
- **The waiting sorts are plugin state, and every reset drops them.** Release takes the press out of
  `#pendingHeaderSort`, so a sort that waits for the validator sits in the `#awaitingHeaderSorts` set, and its wait
  runs it only while the set still holds it. It is a set, not one field: the editor stays open until the answer, so
  a second header press during the wait waits too, and one field let the second release overwrite the first (two
  clicks on a header ended `asc` instead of `desc`, and MultiColumnSorting kept only the last Ctrl+click). The waits
  resolve on the same `postAfterValidate`, in press order. `disablePlugin()`, `destroy()`, `afterLoadData` and an
  `'init'` column order reset clear the set (`#dropHeaderSorts()`). Without that a sort waiting through
  `updateSettings({ columnSorting: false })` threw `Cannot read properties of null (reading 'getSortStates')`, and
  one waiting through `loadData()` sorted the loaded rows. `updateData()` keeps the sorts on purpose: the wrappers
  call it with the same records while an edit waits, and dropping there would lose the click. The plugin cannot
  tell the same records from other ones, so an `updateData()` with other records keeps them too and they sort
  those records, the same way core still writes the waiting edit into them. Core keeps a waiting change on its
  record, so a header sort during the wait no longer moves another record under it; the wait stays because
  ColumnSorting never sorts again after an edit, and a sort made before the value lands orders the rows by the
  old value.

`applyHeaderClickSort(press)` is the extension seam: MultiColumnSorting overrides it to build a different
sort config for the same gesture without repeating any of the click-versus-drag handling.

## Compare functions are created once per sort run

`rootComparator` resolves the compare function **outside** the returned comparator. Re-invoking the factory
per comparison would allocate a fresh closure ~n·log(n) times and defeat the per-run value memoization the
built-in compare functions rely on (DEV-2087). Any new compare function that caches must be created at the
same place.

## Two sort shapes, and the guard that picks between them

`sortByPresetSortStates()` has two sort paths, and they must stay behaviorally identical. Both start from
one gather, `#gatherBand()`: one physical-row array, one value array per sorted column, and the highest
physical index. The physical-row array is a plain array, never an `Int32Array`: `getNumberOfRowsToSort()`
is an overridable seam, a widening override makes the gather's `?? null` read answer `null`, and a typed array would
store that as physical row 0. It is never permuted, so it is both paths' `indexesBefore`.

- **Parallel value arrays (the default).** `#sortRowPositions()` builds no per-row object. It sorts a plain
  `number[]` of positions 0..n-1 with `positionComparator()` from `rootComparator.ts`, which reads
  `columnValues[k][position]`.
- **`[rowIndex, ...values]` tuples (the fallback).** `#sortRowTuples()` builds the original shape from the
  gather and goes through the registered root comparator, so the only sorted column's value sits at index
  **1**. This is the shape a **custom root comparator** receives, and the only path that calls one.

**The guard is an identity check on the registered comparator function, re-evaluated on every sort run** —
`getBuiltInPositionComparator(this.pluginKey)`. A key whitelist would be wrong: `staticRegister.register()`
replaces silently, so `registerRootComparator('columnSorting', mine)` overwrites the built-in under the very
key the plugin sorts with, and a whitelist would take the fast path and never call `mine`. `this.pluginKey`
proves nothing either — `sortableRowRangeOverride.unit.js` pins subclass-registered-under-the-parent's-key
as a sanctioned pattern. A new built-in comparator pairs itself with its parallel-arrays equivalent through
`markBuiltInRootComparator(rootComparator, positionComparator)`, beside its `registerRootComparator()` call.

Both paths return `{ indexesBefore, indexesAfter, highestPhysicalIndex }` and share the index-mapping tail,
so a change to the mapping is written once. Both gather **column-major** through the bulk accessor — one
resolved read per sorted column, not one per cell — so with two or more sorted columns a `modifyRowData` or
`modifyData` listener sees all of column A's rows and then all of column B's, where the per-cell gather this
replaced interleaved them. Values are unaffected and a single-column sort is order-identical; only a listener
that counts or logs can observe it. Ties stay deterministic because `Array.prototype.sort` is stable and
both comparators are pure functions of the gathered values.

`registerRootComparator`/`getRootComparator` are not public API: they come from `staticRegister` and are
re-exported only by `sortService/index.ts`, never by `plugins/columnSorting/index.ts` nor the package entry.
The genuinely public seam is `compareFunctionFactory(order, meta, settings) => (value, nextValue) => number`,
and it is untouched by either path.

**One semantic, two implementations, and only the second one runs by default.** Any change to a compare
function, a tie-break rule or the empty handling has to land in both.
`__tests__/comparatorCrossCheck.unit.ts` fuzzes them against each other — random values including empties,
numeric strings, booleans and mixed types, `sortEmptyCells` both ways, both orders, over a seeded
generator so a failure reproduces — and it sorts each trial three ways: the tuple comparator pairwise, the
same tuples through `sort()`, and the positions sort. All three must produce the same permutation.

The comparator is resolved **before** the gather loop, where `sort()` resolved it after. A `modifyRowData`
or `afterGetCellMeta` listener that re-registers the root comparator mid-gather was honored before and is
ignored now. No test covers it and none reasonably could.

## A built-in compare function extracts its keys once, not per comparison

A compare function may implement a `prepare(rows, valueIndex)` / `prepareValues(values)` /
`compare(keys, index, nextIndex)` seam next to being callable (`sortService/preparedComparator.ts`).
`sortService/engine.ts` uses it on the tuple path: it asks the root comparator to prepare, sorts with the
key-reading comparator, then undecorates. `positionComparator()` uses `prepareValues()` directly, because a
position already *is* the row's index into the key store. `sortFunction/default.ts` is the only compare
function that implements the seam today — it lowercases, tests emptiness and parses each row **once**, into
parallel columnar arrays, instead of re-deriving both operands of every comparison. The date and time
factories already memoize their parses per run (`utils.ts`), so they are not worth converting; a compare
function must never do both.

Three rules hold that together:

- **Membership is a module-private `Symbol`, never the presence of the three method names.**
  `markPreparedCompareFn()` sets it and only a built-in factory calls that; `isPreparedCompareFn()` and
  `isPreparingRootCompareFn()` read it. A probe on property names would be a probe on **user-supplied
  objects** — `createColumnCompareFunction()` returns whatever a `compareFunctionFactory` hands it, and a
  user compare function that happens to carry `prepare` and `compare` would be routed down the prepared
  path and silently sort by keys it never produced. The same probe on a root comparator's return crashed on
  the `cleanup()` a comparator outside the seam has no reason to provide. Two symbols, not one: a compare
  function and a root comparator answer different calls.
- **The seam is opt-in and invisible to anyone who does not use it.** The factory still returns a callable
  function, so `sortFunction/checkbox.ts` (which falls back to the default compare function pairwise) and
  every user-supplied factory are untouched. A root comparator outside the seam — every custom one — is
  handed the rows exactly as before, and a root comparator factory that returns nothing still reaches
  `Array.prototype.sort(undefined)` rather than throwing.
- **The decoration is one numeric slot appended at the end of every row array**, holding that row's index
  into the key stores. It is appended, never inserted, so `[rowIndex, ...values]` stays true for slots
  `0..k`, and `cleanup()` pops it once the sort finishes. Keys cannot live in a side array indexed by the
  original position: `Array.prototype.sort` permutes the elements and the comparator receives elements,
  not indices.

`__tests__/sortService/preparedComparator.unit.ts` pins the engagement (a sort through `sort()` calls
`prepare` once and the raw callable zero times) and the guard (a decoy compare function and a decoy root
comparator both stay pairwise).

## `sortService` is a module cycle: import the barrel first, from anywhere

`sortService/registry.ts` → `sortFunction/default.ts` → `sortService/index.ts` (the barrel) → `registry.ts`.
`engine.ts` and `preparedComparator.ts` sit inside it too — `engine` imports `registry`, `preparedComparator`
imports `engine` for `DO_NOT_SWAP`, and `engine` imports `preparedComparator` back for the seam check.
Nothing anywhere in the cycle dereferences at module-init, so `src/` is safe: the plugin entry pulls the
barrel first, and everything after it reads a finished module.

**A test can reverse it, and it will not be obvious why.** A Jest file whose **first** import is
`sortService/registry` — or any deep import that reaches `registry`, `engine` or `preparedComparator` before
the barrel — starts the cycle at the wrong end, and the barrel's re-exports resolve against a half-built
module: every one of them reads as `undefined`. What that looks like depends on what loads next. Import a
plugin module afterwards and it dies at module init with
`TypeError: (0 , _sortService.registerRootComparator) is not a function`, pointing at a line that has been
correct for years (verified, from both `engine` and `preparedComparator`). Import nothing else and it is
silent: `DO_NOT_SWAP` and friends are `undefined` inside the sort functions, so every comparison returns
`undefined`, nothing is reordered, and no error is raised anywhere.

The fix is an import order, not a code change: reach the service through
`handsontable/plugins/columnSorting/sortService`, or import a plugin module (`columnSorting.ts`) first when
the test needs the registration side effects. `sortService/__tests__/registry.unit.ts`,
`__tests__/sortService/preparedComparator.unit.ts` and both `comparatorCrossCheck.unit.ts` files all open
with that import and say why.

## The gather loop reads through a guarded bulk accessor, and the guard is the safety argument

`sortByPresetSortStates()` no longer calls `getDataAtCell()` per cell. It translates the band's physical
rows once and then calls `this.hot._getDataAtColumnForRows(column, physicalRows)` per sort config — an
internal `Core` method backed by `DataMap#getAtColumnForRows()`. That accessor resolves the column
property, the visual and physical column, the settings and the hook answers once, then reads the source
rows in a tight loop. `_getDataAtColumnForRows` is deliberately **not** on the public `HotInstance` type
(`core/types.ts`), which is emitted into the published `.d.ts`; the plugin reaches it through a local
`HotInstanceInternal`, the way `columnSummary/endpoints.ts` reaches `_setCellMetaDeclarative`.

**`physicalRows` is the only row source.** The fast loop reads `dataSource[physicalRows[i]]` and every
fallback translates that same entry back with `toVisualRow()` before calling `get()`, which takes a visual
row. An earlier draft walked the fallback as `firstVisualRow + i`: two row spaces in one function, agreeing
only for a contiguous band.

**That loop runs no user code, so a missing probe does not throw — it sorts by a different value.** No
existing spec would catch it: a fixed benchmark cannot see a fast path that is fast because it reads the
wrong value. The exits, all re-read per call because a host app can register a listener or retype a column
at any time:

- a `columns[].data` accessor function, or a `dataDotNotation` property path;
- a listener on `modifyRowData` (NestedRows), `modifyData` or `modifySourceData` (Formulas);
- a `valueGetter` resolved by the **column meta layer** — `autocomplete`, `dropdown` and `multiSelect` each
  ship one, and `ColumnMeta#_createMeta()` returns the constructor's prototype, so reading `valueGetter`
  off `getColumnMeta(physicalColumn)` resolves exactly what a transient cell meta would;
- **per row**, any cell that carries *stored* meta, which the column layer cannot see. `cells()` and
  `setCellMeta()` both land a `valueGetter` on one cell, and stored meta is created by rendering, so a
  painted grid reads its viewport rows one way and the rest another *today*. The accessor reproduces that
  split instead of picking one answer for the column.

Tests: `dataMap/__tests__/dataMap.unit.js` pins the guard against a hand-built context (in jsdom every row
renders, so the per-row probe alone would make any value come out right and the column probe would go
untested), and `tests/e2e/sort-value-getter-guard.spec.ts` pins the viewport split in a real browser.

## Fixed rows are out of the sort by default, and the flag is grid-level (DEV-1713, DEV-59)

Rows pinned by `fixedRowsTop` and `fixedRowsBottom` take no part in the sort. That landed in #12627
(DEV-1713) and shipped in **18.0.0**, as a deliberate breaking change: a footer row holding a SUM
over absolute addresses was being permuted into the middle of the data.

**The upper bound is an extension seam, so `sortByPresetSortStates()` must read it through `this`.**
The sort walks from `#getSortableRowStart()` (inclusive) to `this.getNumberOfRowsToSort(countRows)`
(exclusive), and `getNumberOfRowsToSort()` is the band's **upper bound**, not a count, whatever its
name suggests. It is a plain method, so a subclass can override it to narrow the sort - and that
only works while the sort calls it. A DEV-59 refactor once folded both bounds into one private
helper and called that instead: the method survived as a wrapper, overriding it silently did
nothing, and a review caught it. `sortableRowRange.unit.js` now pins an overriding subclass, so do
not inline the upper bound again. The lower bound stays private because nothing ever overrode it.

**DEV-59 asked for exactly that change, so the ticket's own text is already delivered.** What DEV-59
added on top is the escape hatch: `sortFixedRows`, default `false`, which when set to `true` puts the
pinned rows back inside the sort range and restores the pre-18.0.0 behavior. `SORT_FIXED_ROWS_DEFAULT`
in `columnSorting.ts` is the single place the default lives - flipping it to `true` would un-pin those
rows for every grid that does not set the option, and is a breaking change in its own right.

Three things about the flag are load-bearing:

- **It is read at sort time, from the grid settings, never cached.** `#sortsFixedRows()` reads
  `getSettings()[this.pluginKey].sortFixedRows` on every call, exactly as `fixedRowsTop` is read one
  line below. So `updateSettings` needs no wiring, and the wrappers re-sending an unchanged settings
  object costs nothing.
- **It is deliberately NOT in `inheritedColumnProperties`** (`columnStatesManager.ts`). The other
  sub-options - `sortEmptyCells`, `indicator`, `headerAction`, `compareFunctionFactory` - resolve per
  column and can be overridden through `columns`. This one cannot: `fixedRowsTop`/`fixedRowsBottom`
  pin rows for the whole table, so two columns could not disagree about which rows are in range. Do
  not "fix" that by adding it to the list. A value written inside `columns` is ignored, and
  `getPluginColumnConfig()` warns about it once per grid (`warnOnce`, scoped to `rootElement`) - that
  method is the one place every per-column config passes through, for both forms of `columns`. It
  must stay a warn-once: the column meta cache rebuilds on every `updateSettings`, and each rebuild
  resolves every column config again.
- **`isPlainObject` guards the boolean form.** `columnSorting: true` enables the plugin with no
  sub-options at all, so the settings value is a boolean and has no properties to read.

`MultiColumnSorting` overrides neither `getNumberOfRowsToSort()` nor `sortByPresetSortStates()`, so it
inherits both the default and the flag. `#sortsFixedRows()` is a `#private` method, which is fine on a
subclass instance: the brand is installed by this class's constructor, which runs through `super()`.

**Only the sorted band is mapped, and nothing is appended after it.** `indexMapping` is built by
walking `indexesBefore`, whose length is the band's, so the rows outside the band keep their place
because they never enter the map. DEV-59 removed an `// Append fixedRowsBottom + spareRows` loop
that ran after the `sort()` call: it pushed **visual** indexes onto `indexesWithData` where every
other entry is **physical**, and `indexMapping` never read past `indexesBefore.length`, so not one
of those entries was ever used. It also paid a `getDataAtCell()` per excluded row per sort config on
every sort. Do not re-add it - if the rows outside the band ever need to move, they need a place in
`indexesBefore` too.

## Body formulas can go `#REF!` after sort — do not remap them (DEV-917)

`#12627` keeps frozen footer and header rows out of the sort. That does **not**
protect formula cells in the sortable body. HyperFormula can return `#REF!`
there, and a later sort does not recover the formulas. Do not add spreadsheet-style
address remapping in this plugin. Documented as a known limitation; the
workaround is `fixedRowsBottom`.

## Spare rows are counted, not assumed (#5983)

`getNumberOfRowsToSort()` keeps the trailing spare rows out of the sortable range, and it decides
how many there are by counting them with `isEmptyRow()`, capped at `minSpareRows`, never from the
option alone. The walk stops at the cap on purpose, so do not swap it for `countEmptyRows(true)`:
that one is uncapped, reads every column of every row it visits, and this runs on every sort.
`minSpareRows` says how many trailing empty rows the Core tops the grid up to, not how many
are on screen: a filter trims an empty spare row exactly like any other non-matching row, and
nothing re-creates it while the filter is on (`adjustRowsAndCols()` runs after alters, data changes
and `updateSettings`, never on `trimmedIndexesChanged`). Subtracting the option from a filtered
row count therefore excluded the last N **real data rows** from the sort and re-appended them
unsorted at the bottom. The cap matters in the other direction too: trailing empty rows beyond
`minSpareRows` are ordinary data and stay in the sort.

`MultiColumnSorting` does not override the method, so both plugins share this and any change to it.

**Spare rows overlap `fixedRowsBottom` (DEV-2881).** A spare row is appended at the end of the
data, so it sits *inside* the band `fixedRowsBottom` already reserves. The bound is
`numberOfRows - Math.max(spareRows, fixedRowsBottom)` - subtracting the terms independently
dropped one real data row per overlapping row. `sortFixedRows: true` zeroes the pinned term,
which used to *mask* the overlap rather than fix it; the `max` still has to run so spare rows
stay out. There is no separate `maxRows` formula: `countRows()` is already
`min(length, maxRows)`, so the walk always runs and the bound is always that `max`.

The spec that sets both options (`__tests__/columnSorting.spec.js`, "should respect
`fixedRowsTop`, `fixedRowsBottom`, and `minSpareRows` together") must keep a **non-extreme**
`Total` value. `111` was the largest value among the sortable rows (`Header` holds `999`, but
`fixedRowsTop` holds it out), so `Total` landed last whether or not it took part in the sort
and the overlap was invisible. Keep `fixedRowsBottom` wider than `minSpareRows` there too:
with both at 1 the bound is the same as either option alone. `sortableRowRange.unit.js` covers
both directions of the overlap (more spares than pinned rows, and more pinned rows than
spares) plus `maxRows` capping the displayed count.

## The band is gathered from an uncached read, because the sort runs inside batches

`sortByPresetSortStates()` resets the sequence to the pre-sort order and then gathers the band. `#gatherBand()`
therefore reads `rowIndexMapper.getNotTrimmedIndexes(false)` once, never `toPhysicalRow()`: the mapper does not
rebuild `notTrimmedIndexesCache` while `isBatched`, so inside `batch()`, between `suspendExecution()` and
`resumeExecution()`, and in ViewState's restore the cached read still holds the PREVIOUS sort's order. The remap
then lands on the reset sequence and the rows come out wrong, with `getSortConfig()` still reporting the new
sort. It only shows on a grid that is already sorted. Do not refresh the cache mid-batch with `updateCache(true)`:
it fires `cacheUpdated`, which runs the selection repair and the size-cache invalidation. The read is fresh for the
sequence only: `getNotTrimmedIndexes(false)` still filters it through the trimming maps' cached merged values, and
`countRows()` (the band's upper bound) is cache-based too, so a trim made earlier in the same batch is not seen by
either, as before. Row axis only: the column axis is not touched. Pinned by `__tests__/sortInsideBatch.unit.js`.

## The remap table must cover the highest physical index the band holds

`sortByPresetSortStates()` rewrites the indexes sequence through an `Int32Array` keyed BY physical row
index, so **its length is `highestPhysicalIndex + 1`, where `highestPhysicalIndex` is the largest physical
index the sorted band actually gathered** — tracked in `#gatherBand()`, which both paths share. That is the
whole rule, and it is sufficient by construction: every write index comes from the band, so no write can
land above it, and every read above it falls through by design (`undefined >= 0` is `false`).

Two lengths that look right and are not. `countRows()` is `getNotTrimmedIndexesLength()` clamped by
`maxRows`, so under `filters`, `trimRows` or a plain `maxRows` the band's physical indexes reach past it.
`getIndexesSequence().length` is no better — `setIndexesSequence()` is public and accepts an index above
the sequence length. Either one undersizes the table; a typed-array write past the end is discarded with no
error and the read gives `undefined`, so those rows silently keep their pre-sort place and the sequence ends
up with duplicated physical indexes.

**Guard the gather's `null` at both ends** (the `?? null` read in `#gatherBand()`, which answers what `toPhysicalRow()` does). A subclass may widen `getNumberOfRowsToSort()`, and the
visual rows past the mapper's reach answer `null`. `null > -1` is `true`, so an unguarded comparison makes
`highestPhysicalIndex` itself `null`; and a typed array coerces a `null` **value** to `0`, so writing one
would remap a real row onto physical row 0 — a duplicated row with no error, where the `Map` this replaced
fell through to the row's own index. Both ends use `isUnsignedNumber()`, which rejects `null` where `>= 0`
accepts it. `__tests__/widenedSortableRange.unit.js` pins the output against the `Map`'s.

`-1` is the "untouched" sentinel, because a physical index is never negative. The typed array is internal
scratch: `setIndexesSequence()` must still receive a plain `number[]`, and that array is grown by ascending
assignment from an empty literal so it stays packed. `__tests__/sortIndexRemap.unit.js` pins the sizing
against a trimmed band.

## The sort indicator reserves room on the header *container*

`has-sort-indicator` goes on the header container, not the label. Padding on the label would enlarge the
area that sorts on click — exactly what it must not do. It is a class rather than a `:has()` selector
because `:has()` is banned in this package (see the **monorepo-root** `../../../../AGENTS.md` — that ban is
declared there, not in the core-package file).

`sortAction` is required before reserving: the CSS that pulls the indicator out of the flex row is keyed on
it, and with `headerAction: false` no indicator is rendered at all (18.1 painted the arrow only through
`.columnSorting.sortAction.ascending::before`), so there is nothing to reserve.

## The sort markup is cleared on every header level, for the instance's life

A column header is reused between renders: `TableView#appendColHeader` keeps the `div.relative` and the
`span.colHeader` and resets only the container's class list, so the sort classes on the label and the
`ht-sort-indicator` element survive a render unless this plugin removes them. A `nestedHeaders` change moves
the previous bottom row up, so a header that was sorted becomes a group header. Two paths clear it, both
through `#clearSortMarkup()`:

- **While the plugin is on**, `#onAfterGetColHeader` clears every header that is not the bottom level
  instead of returning early. Returning early left `sortAction` on the group label (the CSS keyed on it
  shrank and shifted the label) when `nestedHeaders` was added to a sorted grid.
- **While the plugin is off**, `#onAfterGetColHeaderWhileDisabled` runs. It is registered in the
  constructor with `this.hot.addHook()` (the `require-tracked-hook-in-enable` rule bans that inside
  `enablePlugin()`) and does nothing until the first enable sets `#mayHaveMarkedHeaders`, so a grid that
  never sorted pays one boolean check per header. `destroy()` removes it, or a plugin destroyed on a live
  grid keeps running it against a `hot` that `BasePlugin#destroy()` nulled (pinned by
  `__tests__/disabledHeaderCleanup.unit.js`). It replaced a hook `disablePlugin()` added and removed
  after the first `afterViewRender`: that one cleared the bottom level only, and only on one render, so
  `{ columnSorting: false, nestedHeaders }` in one call, or removing `nestedHeaders` later, kept the classes.

**Do not skip the clear on a header without the `columnSorting` class.** `#syncIcon` is
`createTrackedIconSync()` per instance: it removes the indicator only from a container this instance
filled. With ColumnSorting turned off and MultiColumnSorting turned off later, both instances' disabled hooks
run; ColumnSorting's runs first, strips the classes and cannot see MultiColumnSorting's indicator. A
"nothing to clear" check on the class then made MultiColumnSorting skip its own indicator, which stayed.

**While another sorting plugin is on (`pluginConflictsState`), the disabled hook clears on one render only.**
That plugin cannot remove what this one drew: its `#syncIcon` does not know this instance's indicators, and
ColumnSorting's `getClassesToRemove()` has no `sort-N` badge. So `disablePlugin()` sets `#clearsUnderConflict`,
and an `afterViewRender` hook added once resets it: one update that switches the two plugins
(`{ multiColumnSorting: false, columnSorting: true }`, or the other way) clears the old plugin's markup on the
render that follows. After that render the hook skips again. Clearing on every render under the other plugin
removes its indicator each time and it draws a new element, so the `<i>` is replaced on every `render()`.
Pinned by `tests/e2e/header-plugin-markup-all-rows.spec.ts` and `__tests__/disabledHeaderCleanup.unit.js`.

## The indicator is a real element, and it still needs the ghost-table `*` stand-in

`#onAfterGetColHeader` keys `syncIcon(this.hot, container, 'ht-sort-indicator', iconName)` on the sort
order, the `indicator` setting, and the `headerAction` setting: ascending → `arrowNarrowUp`, descending →
`arrowNarrowDown`, anything else (no sort, `indicator: false`, `headerAction: false` — 18.1 parity, the
column keeps its `aria-sort` but shows no arrow — or the whole plugin disabled, through
`#clearSortMarkup()`, see the section above) →
`null`, which removes the slot. `syncIcon` guarantees exactly one `<i class="ht-icon
ht-sort-indicator">` in the container regardless of how many times a render calls this hook.

Two traps if this ever moves again:

- **The icon is `position: absolute`, in the ghost table too — and that means it reserves NOTHING by
  itself, there or in the real table.** `GhostTable#addColumn` clones a header through
  `TableView#appendColHeader`, which fires `afterGetColHeader` unconditionally — so the ghost clone gets
  the same real `.ht-sort-indicator` element the real table does. It does not follow that `AutoColumnSize`
  can drop the old `.htGhostTable … ::before { content: "*"; padding-inline-end: … }` stand-in in
  `_column-sorting.scss` (~line 208) and trust the `<i>` to reserve space by flowing into the row: an
  absolutely positioned element never contributes to a flow-based measurement, in the ghost table or
  anywhere else. Measured empirically while migrating: dropping that rule undersized a `has-header-button`
  auto-sized column by 34px, and the arrow overlapped both the label and the dropdown-menu button. The `*`
  rule stays — it is what stands in, in the ghost table, for the width the real table gets from
  `column-gap` (`--ht-header-button-slot`, zeroed inside `.htGhostTable`).
- **The indicator's own inset needs the same literal `+ 2px` the old pseudo-element carried.** The old
  `::before` used `right: 2px` (physical) *plus* `margin-inline-end: var(--ht-sort-indicator-offset-end)`
  — both stacked. `--ht-sort-indicator-reserve` (the padding the container holds open) is calibrated
  against that same total (`padding + icon-size + 2px`), so the real element's `inset-inline-end` has to
  add the `+ 2px` too, or the icon sits 2px closer to a trailing dropdown-menu button than the reserved
  space accounts for — invisible on a roomy column, a real 1px overlap on a tight auto-sized one.

## A narrow header gives things up in a fixed order, with no JavaScript (DEV-158)

When a column is as narrow as `manualColumnResize` allows (`--ht-icon-size + 2 * --ht-cell-horizontal-padding`,
32px in Main), the header gives things up in this order: the label text, then the sort indicator, then the menu
button, which is the only way into the menu. The rules are in `_column-sorting.scss`, under "Narrow header with a
menu button", and they run on percentages instead of a class or a measurement. Four traps:

- **The cut-offs are steps, not ramps.** `clamp(0px, calc((100% - min) * 1000), icon)` is `0` below `min` and the
  full value above it, so the indicator is either drawn or gone and never squeezed (a squeezed mask icon is
  distorted, not clipped). The same trick closes the indicator slot in `column-gap` and in the start padding of
  the opposite-side alignment (`htRight` in LTR, `htLeft` in RTL).
- **Each percentage has its own basis.** `column-gap` resolves against the `.relative` content box, so it uses
  `--ht-header-indicator-min-content-width`; `max-width` on `.ht-sort-indicator`/the label's `::after` and `padding-inline-start`
  resolve against the padding box and the containing block, so they use `--ht-header-indicator-min-width`. The
  label's `min-width` reads the current gap through `--ht-header-gap`, because with the slot open (20px in Main)
  the label has to leave room for it, not only for the button.
- **`max-width`, not `width`, on the indicator.** `.ht-icon` sets `width: var(--ht-icon-size)` on the
  `.ht-sort-indicator` element, and `max-width` wins over it whatever the specificity. `overflow: hidden` rides
  along so an external icon renderer's inline content is clipped with the box.
- **The ghost table opts out.** It has no width yet - it is measuring one - so a percentage there resolves
  against nothing. `.htGhostTable` restores the pre-DEV-158 `min-width`, `column-gap` and `max-width`, which keeps
  `autoColumnSize` results identical. The one setup that shows it is RTL + right-aligned headers (`className` or
  `headerClassName: 'htRight'`) + a sorted column + a menu button: the ghost table counts the indicator's slot
  there, so such a column auto-sizes 18px wider than when unsorted (14px in Classic), and without the override it
  measured 18px narrower. `tests/e2e/narrow-header-menu-button.spec.ts` pins both numbers. **Check this against the
  bundle, not the stylesheet:** the bundle injects its own copy of the base CSS after the linked one, so deleting
  the rules from `styles/handsontable.css` alone changes nothing.

The threshold uses the same tokens the floor is built from. Change one of them and re-measure all three themes,
both directions, `htRight`/`htLeft`, sorted and unsorted; the menu icon has to stay inside its own `th`.

## `destroy()` has to clear the private field by hand

`BasePlugin.destroy` nulls enumerable *own* properties, which cannot reach a `#private` field. So
`#pendingHeaderSort = null` and `columnStatesManager?.destroy()` are explicit here. Any new `#field` holding
state needs the same treatment.

## The settings sort of an enable runs in the ready step

`enablePlugin()` sorts nothing. It marks the settings sort as owed (`#settingsSortOwed`), and the ready step
(`onGridReady()`, `../base/AGENTS.md`) runs it once the data the settings describe is loaded: at init before
the `init` hook, and after the load on a settings switch. Core holds the renders at init while the steps run,
so the sort's own render is skipped and the first render draws sorted rows; the grid renders once at init
instead of twice. It replaced an `afterInit` listener (which sorted after the first render had drawn the rows
unsorted), the #6806 `this.hot.view` branch in `enablePlugin()`, and an `afterLoadData` listener whose
`initialLoad` branch never ran (it read the data array as the flag). A load an `init` listener makes comes
after the step, so the new `#onAfterLoadData` sorts it (see the `onDataReady()` section below). Pinned by
`__tests__/readyStep.unit.js`.

## Enabling via `updateSettings` must not sort twice (DEV-187)

A `disabled → enabled` transition through `updateSettings()` (e.g. `hot.updateSettings({ columnSorting:
{...} })` on a grid built without the option) can run the settings sort from **two** places in the same
pass: the ready step of the enable (above) and `onUpdateSettings()`'s own tail call to
`sortBySettings(pluginSettings)`. Left unguarded, that runs the comparator twice for the same sort -
the original DEV-187 report blamed construction-time `initialConfig`, which was already fixed and
measures single on develop; the survivor is this enable-via-`updateSettings` path.

`onUpdateSettings()` captures `wasEnabled = this.enabled` **before** calling `super.onUpdateSettings()`
(which is what may flip `enabled` from `false` to `true`), and only re-sorts when the plugin was
`enabled` on **both** sides of that call. A fresh enable is left to its ready step alone; an
already-enabled plugin receiving a new sort config through `updateSettings` still re-sorts here as
before, and its step does nothing (only `enablePlugin()` marks the sort as owed). `MultiColumnSorting`
overrides neither `onUpdateSettings()` nor `sortBySettings()` - its `enablePlugin()` override only adds
an already-enabled early return before delegating to `super` - and it inherits this guard and the step
unchanged. Do not special-case it.

## A sort the user makes is announced, and one the API makes is not

`aria-sort` is a state, read only when the header is focused again, so a gesture also writes a polite status
message (`Sorted by Age, ascending`, `... descending`, `Sorting removed from Age`) through `announce()` from
`utils/a11yAnnouncer.ts`. The three gestures (the `Enter` shortcut, `applyHeaderClickSort()`, and
MultiColumnSorting's `Shift+Enter`) go through `sortByUser(config, column)` instead of `sort()`, and that is the
only place that announces.

- **Never announce from `#sort()`.** `sort()`, `setSortConfig()` and `clearSort()` also run at init, from
  `initialConfig`, from the sheets bar restore, and from the server-side pattern in `beforeColumnSort`, where a
  message is noise. The nested rows plugin follows the same split (`toggleParentByUser()` announces, the API does not).
- **The message follows the column's order before and after, not the config.** `sortByUser()` reads
  `getSortOrderOfColumn()` before `sort()` and announces only when it changed, so a `beforeColumnSort` that
  returns `false` without touching the sort states is silent. The announcement follows the same state as
  `aria-sort`: a server-side hook that writes the states with `setSortConfig()` and then returns `false` (the
  DataProvider plugin does) is announced, before its rows arrive, and stays announced if the fetch fails. Pinned by
  "server-side beforeColumnSort" in the test below. With MultiColumnSorting it names the column the user pressed,
  not the whole queue; naming the queue needs more phrases per language.
- **While more than one column is sorted, the message says the pressed column's place in the sort (DEV-4013).**
  The header draws that number as CSS content, so a reader that does not read the header again after the gesture
  (NVDA and VoiceOver with Chromium) never said it. `#announceSortOrder()` then takes the `..._PRIORITY` phrases
  (`Sorted by Age, ascending, sort priority 2`) with `[order]` from `getIndexOfColumnInSortQueue() + 1`, the same
  source as the header's `sort-<n>` class, so the two cannot disagree. A Ctrl+click or `Shift+Enter` on a column
  that is already sorted moves it to the END of the sort (`getNextSortConfig()`, append strategy), so its number
  changes with its direction: the message is right to say `2` there. One sorted column keeps the old phrases, and
  so does a removal. A custom language pack without the two phrases gets the English ones for these messages.
- **A language pack without the phrases falls back to English**, like every other phrase, so a custom pack is never
  silent.
- **The column is named by the rendered header text** (`.colHeader` `textContent`, `<br>` read as a space), which is
  what the user sees, so markup and character references never reach the message and `textExtractor` is not
  involved. A header that is not rendered (virtualized out) is read from `getColHeader()` and reduced the same way
  (`htmlToPlainText()`, `<br>` as a space), and an empty label is named by its spreadsheet letter. Pinned by "not rendered" in the test below.
- **It is gated on `ariaTags`**, like `aria-sort`, and it is `polite`: `assertive` is for errors.
- The phrases are `COLUMN_SORTING_ANNOUNCEMENT_*` in `i18n/constants.ts`, in all 22 language files (the two `..._PRIORITY` phrases included). A new
  gesture that sorts goes through `sortByUser()`, or it is silent to a screen reader.

Pinned by `__tests__/a11y/sortAnnouncement.unit.js` (both plugins) and `tests/e2e/column-sorting-announcement.spec.ts`.

## `Enter` on a collapsible header belongs to CollapsibleColumns

The `Enter` header shortcut here sits in the `'columnSorting'` shortcut group. CollapsibleColumns anchors its own
`Enter` shortcut before that group by name, and this plugin anchors behind the `'collapsibleColumns'` group by name
when it is already there, so a collapsible header collapses instead of sorting in either registration order. Rename
either group, or register the shortcut under another one, and that order breaks:
`tests/e2e/collapsible-enter-vs-sorting.spec.ts` goes red. Details: `../collapsibleColumns/AGENTS.md`.

## Worker sort: an experiment, off unless `_setWorkerSort(true)`

A proof of concept, not a feature: no option, no public API, no docs. `hot.getPlugin('columnSorting')._setWorkerSort(true)`
turns it on per instance. While it is on, a sort the **user** starts (`sortByUser()`: a header click, `Enter`)
compares its values in a web worker and keeps the grid on hold (`hot.hold()`) until the order comes back.
`sort()`, `setSortConfig()` and `clearSort()` stay synchronous in every case.

- **Files.** `workerSort/workerSource.ts` holds the worker as a string, `workerSort/client.ts` starts it from a
  Blob URL on first use (`rootWindow.Worker`, `Blob`, `URL`) and matches answers to sorts by id. The flow is
  `#startWorkerSort()`, `#finishWorkerSort()` and `#applyWorkerSort()` in `columnSorting.ts`.
- **What qualifies** (`#getWorkerSortKind()`): this plugin only (`pluginKey === 'columnSorting'`), one sorted
  column, `countRows() >= HEAVY_WORK_ROW_COUNT` (10,000), the built-in root comparator, the built-in default or
  numeric compare function for the column's type, no `compareFunctionFactory` on the column, no
  `minSpareRows`, no hold and no worker sort already active, and a worker the page allows. Anything else takes
  the old path: `_runHeavyUserAction()` and the main thread.
- **`multiColumnSorting` never uses the worker.** The worker reads `columns[0]` only, and the plugin key check
  keeps the subclass out.
- **Fallbacks.** No `Worker`, a content security policy without `worker-src blob:`, or a constructor that throws:
  the client reports itself as not available and the sort runs on the main thread at once. A worker that fails
  or answers with an error: the sort runs on the main thread in the same step (`sortByPresetSortStates()`),
  and `beforeColumnSort` does not fire a second time.
- **The band is read without moving a row** (`#readWorkerSortBand()` walks the pre-sort order and skips
  trimmed rows), where the synchronous sort resets the row order first. So a canceled or dropped sort leaves
  the rows as they are. Keep it that way: resetting the order before the answer shows the unsorted rows during
  the wait.
- **A stale answer is dropped, and the sort does not happen.** `#workerSortToken` moves on every `#sort()` and on
  `afterChange`, `afterSetSourceDataAtCell`, `afterLoadData`, `afterUpdateData`, row creation and removal, row
  order changes, trimming, and `afterFilter`. The hold blocks the user's input, so only API calls reach these
  during the wait. The hold ends in a `finally` in every case.
- **`_cancelWorkerSort()`** terminates the worker, ends the hold and keeps the row order. The next sort starts a
  new worker. `disablePlugin()` and `destroy()` call it.
- **Hook order differs from the synchronous sort.** `beforeColumnSort` fires before the wait and outside the
  `col_sort` operation; the sort states, the row order, `afterColumnSort` and the render follow in one
  operation when the answer arrives. A `beforeColumnSort` listener that sorts on a server (`setSortConfig()`,
  then `false`) works as before: the worker never starts.
- **The compare rules exist twice.** The worker repeats `sortFunction/default.ts` and `sortFunction/numeric.ts`
  as plain script, because a stringified function can carry compiler helpers a worker does not have.
  `__tests__/workerSort/workerSource.unit.js` runs the string against the main thread sort; a change to either
  compare function goes in both places.
- **What the worker does not move off the main thread.** Reading the values (`_getDataAtColumnForRows()`), the
  structured clone of the column to the worker, applying the order to the index map, and the render all run on
  the main thread. Measured in Chromium on an Apple silicon laptop, one text column: at 1,000,000 rows the sort
  takes about 1.0 s either way, and the longest frame goes from about 1,000 ms to about 85 ms; at 100,000 rows
  from about 82 ms to about 13 ms. The gain is in frames, not in total time.
- **Not covered:** formula columns (the values are read on the main thread and sent as they are, and the
  Formulas plugin still moves its rows there), date, time, checkbox and custom compare functions, more than one
  sorted column, and `minSpareRows`.

Pinned by `__tests__/workerSort/workerSource.unit.js`, `__tests__/workerSort/workerSortFlow.unit.js` and
`tests/e2e/column-sorting-worker-sort.spec.ts`. The showcase page `tests/fixtures/demo/grid-hold-showcase.html`
has a switch for it.

## Where to look next

- Sort-after-`#REF!` is a known limitation (DEV-917), not a remapping feature: `../formulas/AGENTS.md`.
- User-facing copy: `docs/content/guides/rows/rows-sorting/rows-sorting.md`.
- Multi-column variant and the conflict between the two: `../multiColumnSorting/AGENTS.md`.
- The drag that competes for the same gesture: `../manualColumnMove/AGENTS.md`.
- Compare-function registry per cell type: `sortService/`, `sortFunction/`.
- Index map tiers (a sort is a permutation, not a trim): `../../../.ai/INDEX-MAPPING.md`.
- Plugin contract, lifecycle, priorities: `../base/AGENTS.md`.

## Testing

- `npm run test:e2e --prefix handsontable -- --testPathPattern='columnSorting'`
- `npm run test:unit --prefix handsontable -- --testPathPattern='columnSorting'`

`__tests__/` has `a11y/`, `rtl/`, `sortFunction/` and a dedicated `keyboardShortcuts.spec.js` — a sorting
change usually touches more than the main spec.

## The ghost-table `*` reserve must restate the icon-size width

AutoColumnSize measures headers in `.htGhostTable`, where the arrow is stood in for by
`span.colHeader.columnSorting::before { content: "*" }` plus `padding-inline-end: icon-size + 2px`
(`_column-sorting.scss`). Before icons became elements the real table's `.sortAction::before` glyph rule also matched
that pseudo-element and gave it `width: var(--ht-icon-size, 16px)`, so the measured reserve was
`icon-size + (icon-size + 2px)` — 34px on main. The glyph rule went away with the pseudo-element icon, and
without the width restated on the ghost rule every sortable header with a menu button measured ~10px
narrower than 18.1: the visual suite flagged all 30 nested-headers goldens (complex-demo, nested-headers
collapse, filters active-class). The ghost rule now carries `width: var(--ht-icon-size, 16px)` itself.
Pinned by "the ghost-table `*` stand-in keeps the glyph width on a label without `sortAction`" in
`tests/e2e/icon-elements-sorting.spec.ts`.
A local repro page for the complex demo (gitignored, not in the repository) is the quickest way to
compare its column widths against 18.1.

## The indicator must stay a click target

Before icons became elements the arrow was `::before` of the `.colHeader` label, so a press on it targeted
the label and `wasClickableHeaderClicked()` accepted it. The arrow is a sibling `<i class="ht-icon
ht-sort-indicator">` now, and the base `.ht-icon` rule is `pointer-events: none` — which would make
the arrow the one part of a sortable header that does not sort (hits fall through to `.relative`,
which the gate rejects). Two things keep it working, and both must survive any refactor: the slot
rule in `_column-sorting.scss` sets `pointer-events: auto` (plus `cursor: pointer` via a `.sortAction ~`
sibling selector), and `wasClickableHeaderClicked()` accepts `SORT_INDICATOR_SLOT_CLASS` as a target
alongside `HEADER_SPAN_CLASS`. Pinned by "a click precisely on the indicator icon toggles the sort
order" in `tests/e2e/icon-elements.spec.ts`.

**The label is matched by ancestor too, not by the target's own class.** A header label may carry markup
(`<b>Age</b> in <i>years</i>`), and the press targets the innermost element, so a test on the target's own
class sorted only on the bare text of `span.colHeader`. `wasClickableHeaderClicked()` therefore asks
`closest('.colHeader')` for the label and `closest('.ht-sort-indicator')` for the arrow. Two rules keep that
from over-matching, and both are pinned:

- **The label must sit inside the pressed `th`** (`#isPressOnPlainLabelContent()`). `closest()` walks to the
  document root, so a host element that carries the class `colHeader` around the grid would otherwise make every
  part of a header, its padding included, sort.
- **Markup that handles a press on its own is excluded** (`INTERACTIVE_LABEL_CONTENT_SELECTOR`: links, buttons,
  form fields, `label`, `summary`, the button, link and checkbox roles, `contenteditable`, `tabindex`,
  `onclick`). A press on a link must follow the link, not also sort, and a label around a checkbox must toggle it
  alone. A listener added with `addEventListener()` to any other element cannot be seen from here, so such markup
  sorts as well as running its handler. Before the ancestor match, a press on any child of the label did nothing.

Pinned by `tests/e2e/column-sorting-html-header-label.spec.ts`.

## The `initialConfig` sort applied ahead of its data waits for `onDataReady()`

While core's `_applySettingsAndData()` applies settings ahead of their data (`isDataWorkDeferred()`,
`../base/AGENTS.md`), the sort in `onUpdateSettings()` is held, and `onDataReady()` runs
`#loadOrSortBySettings()` against the loaded rows. The sort of a fresh enable needs no hold: its ready step
runs after the load. Run before the load, either sorted the departing rows and the load reset the order, so
a sheet's own `initialConfig` was ignored on its first visit.

**Rows an `init` listener loads are sorted by `#onAfterLoadData`, not by the ready step.** The ready step sorts
before the `init` hook, so a `loadData()` from an `init` listener replaces the sorted rows, and `replaceData()`
runs no ready step pass for it (it skips `beforeRender` while `firstRun` is truthy). Core passes `afterLoadData`
one of three `initialLoad` values: `true` for the load made before the view exists, the truthy
`[null, 'loadData']` for a load made later during init (from an `init` listener, with the view in place), and
`false` after init. The listener sorts by the settings only for a truthy value with the view in place, which is
that second load alone. A load after init keeps the order it brings. Test
the value as truthy, not `=== true`: the listener this replaced did, and never ran. Pinned by
`__tests__/readyStep.unit.js` and `tests/e2e/column-sorting-init-load.spec.ts`.

## `true` after an object resets the column properties; `true` after `true` does not

The column properties a configuration object sets (`indicator`, `headerAction`, `sortEmptyCells`,
`compareFunctionFactory`) live on the `ColumnStatesManager`, which is created only on enable.
`getMergedPluginSettings()` merges the settings value over them, and a boolean adds nothing there, so an object's
values used to outlive a later `true` (and a sheets bar sheet declaring `true` inherited the previous sheet's
object). `onUpdateSettings()` reads the plugin's previous value (`getSetting()`, before `super`) and calls
`ColumnStatesManager#resetAllColumnsProperties()` when a non-object value replaces an object, before the column
meta cache is rebuilt. `true` sent again (every React or Angular render) changes nothing and keeps the sort; an
object after an object still merges. Object → `false` → `true` also starts from the defaults, as it always did:
`disablePlugin()` destroys the manager and the next enable builds a fresh one, so the reset never runs on that path
(Search keeps the object's options there instead, because its options live on the plugin itself). MultiColumnSorting
inherits all of it unchanged. Pinned by
`__tests__/settingsReset.unit.js` and `../sheetsBar/__tests__/pluginOptionReset.unit.js`.

## `_getObjectSettingDefaults()` lists every column property an object sets

`@private`, read by the SheetsBar plugin (see `../base/AGENTS.md`). An object sent again merges into the column
properties the previous one set (`ColumnStatesManager#updateAllColumnsProperties`), so the override lists the
default of each one: `indicator`, `headerAction`, `sortEmptyCells` and `compareFunctionFactory`. A new key of the
object form must be added there, or a sheet that leaves it out keeps the previous sheet's value. MultiColumnSorting
inherits the override.
