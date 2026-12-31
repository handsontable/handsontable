# NestedRows — architecture

The plugin turns a nested source array (`__children`) into a flat grid, and collapses or expands
those branches. Read this before changing anything here: the collapse path has two sources of truth
and several methods that look usable but are not.

## The one fact that drives every design choice

**Collapsing a parent _trims_ its descendants — it does not hide them.**

`collapsedRowsMap` is a `TrimmingMap`, created in `enablePlugin()`:

```ts
this.collapsedRowsMap = this.hot.rowIndexMapper.createAndRegisterIndexMap('nestedRows', 'trimming', false, {
  keepsRowsInFilterScope: true,
});
```

A trimmed row is dropped from the DataMap and from `countRows()`, so **it has no visual index at
all** — `hot.toVisualRow(physicalRow)` returns `null` for it. Compare `hiddenRows`, where a hidden
row keeps its visual index. That single difference explains the whole public API:

| Surface | Index type | Why |
|---|---|---|
| `collapseParent`, `expandParent`, `toggleParent`, `isParentCollapsed`, `isParent`, `getRowLevel`, `getRowParent`, `countChildren` | **visual** | They act on a row the user can see, so the house rule holds |
| `getCollapsedParents()`, `expandToRow()` | **physical** | They address rows the collapse itself hid. A parent collapsed inside another collapsed parent cannot be named with a visual index, so the state would be impossible to represent or store |
| the four collapse/expand hooks | **physical** | Matches the column hooks, and it is what an app must save to restore state later |

`trimRows` is physical throughout for the same reason. When you add anything to this plugin, decide
the index type from *whether the row can be trimmed*, not from the house rule alone.

The map is created with `keepsRowsInFilterScope: true` (the internal fourth argument of
`createAndRegisterIndexMap()`). A collapse only folds rows away, and Filters still evaluates them, so
the Filters plugin keeps their values in its "Filter by value" list; it reads the flag off the map and
never names this plugin (DEV-512, `filters/AGENTS.md`). Drop the flag and a collapsed child's value
vanishes from that list while it still filters.

## Files

| File | Role |
|---|---|
| `nestedRows.ts` | The plugin. Lifecycle, 20 core hooks, the shortcut, and the **public API** |
| `data/dataManager.ts` | The tree: flatten, cache, read structure, add/detach/move children |
| `ui/collapsing.ts` | All collapse/expand logic and the hook choke point |
| `ui/headers.ts` | The `+`/`-` button and the indent markers in row headers |
| `ui/contextMenu.ts` | "Insert child row" / "Detach from parent", and it overrides `row_above`/`row_below` |
| `utils/rowMoveController.ts` | Replaces ManualRowMove entirely (see below) |

Note the file names: `ui/headers.ts` and `ui/contextMenu.ts`, not `headersUI.ts`.

## Public API and the choke point

Every collapse and expand goes through **one** method:

```
CollapsingUI#toggleCollapsedRows(physicalParents, action, shouldRunHooks = true)
```

It computes `current` / `destination` / `possible`, fires the cancelable `before*` hook, performs the
change, then fires `after*` with whether the state really changed, and renders once. Four callers
reach it, and they must all keep reaching it or the UI and the API will drift apart:

1. the row header button — `CollapsingUI#toggleState` (a `beforeOnCellMouseDown` listener; it claims the
   press and toggles on the `mouseup` over the same button, see "The button toggles on the release" below)
2. the <kbd>Enter</kbd>, <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+arrow and <kbd>Shift</kbd>+<kbd>Alt</kbd>+arrow shortcuts —
   `registerShortcuts()` in `nestedRows.ts`
   (1 and 2 go through `NestedRows#toggleParentByUser()`, which adds the announcement)
3. `collapsingUI.collapseAll()` / `expandAll()`
4. every public method on `NestedRows`

`toggleCollapsedRows()` is the boolean-returning wrapper; `applyCollapsedRowsChange()` is the same
logic reporting `{ performed, vetoed }` for callers that need to know *why* nothing happened.

**Validity is the choke point's job, not the wrappers'.** A public method only translates its visual
index to physical. "Not a parent" and "out of bounds" are reported as `possible: false`, with both
hooks still firing — that matches `collapsibleColumns`, whose `hooks.spec.js` asserts
`beforeColumnCollapse([], [], false)` for an impossible action. An early return in a wrapper breaks
that mirror silently.

The hooks (`beforeRowCollapse`, `afterRowCollapse`, `beforeRowExpand`, `afterRowExpand`) are declared
in `src/core/settings.ts` and registered in `src/core/hooks/constants.ts`. See
`handsontable/.ai/HOOKS.md` for the two-step and the machine-enforced `allSettings` gate.

## Two sources of truth

- `collapsingUI.collapsedRows` — physical indexes of parents whose children **you collapsed**.
- `plugin.collapsedRowsMap` — which physical rows are **currently trimmed**.

They are written in different places and can drift. Keep this in mind:

- `collapseAll()` records only **top-level** parents while trimming every descendant. So after
  `collapseAll()`, a deep parent is invisible but is *not* in `collapsedRows`. That is intentional and
  self-consistent: it was never explicitly collapsed, and expanding its ancestor restores it.
- `areChildrenCollapsed(row)` reads the **map**; `isAnyParentCollapsed(rowObj)` reads
  **`collapsedRows`**. They answer different questions — do not swap them.

## Landmines

- **The public methods must be gated on `this.enabled`.** `disablePlugin()` unregisters the trimming
  map but leaves `collapsingUI` and `collapsedRowsMap` populated, and a write to an unregistered
  `TrimmingMap` is **silently dropped — it does not throw**. Without the gate, `collapseParent()` on a
  disabled plugin returns `true`, mutates `collapsedRows`, and fires `afterRowCollapse` with
  `successfullyCollapsed: true` while the grid hides nothing. `#isOperational()` is that gate; every
  public entry point goes through it. `CollapsibleColumns` checks `this.enabled` for the same reason.
- **The collapse/expand icon needs no `syncIcon` clearing, unlike the hiding plugins' carets.**
  `HeadersUI#appendLevelIndicators()` (`ui/headers.ts`) creates a brand-new `buttonsContainer` `div`
  every draw and calls `removeLevelIndicators()` first to tear down the previous one, so
  `buttonsContainer.appendChild(createIcon(this.hot, collapsed ? 'collapseOn' : 'collapseOff'))` can
  never stack a second icon — each render starts from an empty container, unlike
  `columnSorting`/`hiddenColumns`/`hiddenRows`, which reuse one persistent slot via `syncIcon` and
  must explicitly clear it on a no-icon path.
- **A row-header rule in `_nested-rows.scss` must not reach inside the button's `.ht-icon`.** An
  `icons` renderer callback for `collapseOn`/`collapseOff` can put its own markup (a `span`, an SVG)
  inside the icon. The leaf-label padding rule used to be `th.ht_nestingLevels span:last-child`, which
  also matched such a `span` (the last child of the icon), padded it by `--ht-icon-size` + 5px, and
  pushed it out of the button over the row number. It is now `> .relative > span:last-child`, a
  direct child of the header's inner `div`, which is only ever the leaf row's `span.rowHeader` (the
  `ht_nestingLevel_empty` spacers come before it). Scope any new rule there the same way. Pinned by
  `tests/e2e/icon-elements.spec.ts` ("renderer markup inside the nested rows button gets no row-header
  label padding").
- **In a row with an exact height, the row header's label and button are aligned to the TOP; every
  other row keeps them centered.** The header's inner `.relative` is a flex row with
  `align-items: center`. A row with an exact `rowHeights` height (`tr.htExactRow`, DEV-2791) stretches
  the `.rowHeader` span to the whole row so a long label clips instead of growing the row, and its text
  then starts at the top, like the cells: centered, the button stayed in the middle, 30px and more
  below the label. So `tr.htExactRow > th.ht_nestingLevels` switches to `align-items: flex-start` and
  gives the button a top margin (`(--ht-line-height - --ht-icon-button-hit-area-size) / 2`) that
  centers the 24px button on the label's first line. Plain `flex-start` is not enough: the button's
  negative margins (meant for centering) then lift it above the label, 3.5px on `classic`, out of the
  row. The rule is scoped to exact rows so a row that grows with its content keeps the 18.1 layout (a
  label that wraps keeps the button centered on it). Pinned by
  `tests/e2e/nested-rows-header-alignment.spec.ts` on every theme.
- **`disablePlugin()` has to strip the header decoration itself, because nothing else ever will.**
  The only code that removes the `+`/`-` button and the `ht_nestingLevel_empty` spacers from a row
  header's inner `div` is `HeadersUI#appendLevelIndicators()`, which runs from `afterGetRowHeader` —
  a hook `disablePlugin()` unregisters. Walkontable recycles `<th>` elements across renders, so whatever
  was inside one at the moment of the disable stayed there for the rest of the instance's life:
  measured, `updateSettings({ nestedRows: false })` left a dead button (its `beforeOnCellMouseDown`
  listener went with the hooks) and the spacers in every rendered header, whether the plugin had been on
  since construction or switched on at runtime (DEV-2982). Only the INNER nodes leak: Walkontable
  resets the `<th>`'s `className` and strips every `aria-*` attribute on each paint
  (`3rdparty/walkontable/src/render/rowHeaders.ts`), so `ht_nestingLevels`, `ht_nestingParent` and
  `aria-expanded` never survive a repaint — but `TableView#appendRowHeader()` reuses the existing
  `div.relative` and rewrites only its `.rowHeader` span. `HeadersUI#removeRenderedLevelIndicators()`
  therefore runs as the LAST line of `disablePlugin()`, after `super.disablePlugin()` has removed the
  hooks - not before: `unregisterMap()` fires the public `afterRowSequenceCacheUpdate` hook, and a
  consumer rendering from it would re-decorate the headers while `afterGetRowHeader` is still
  registered, silently undoing a walk that ran first. It **walks the DOM, not coordinates**: every
  `tbody th` under `rootElement` whose table belongs to this instance, through
  `HeadersUI#removeLevelIndicators()`, which takes only the DIRECT children of the header's inner
  `div` (`:scope > [class^="ht_nesting"]`) - the walk now reaches headers the plugin never decorated,
  and `removeChild()` on a deeper match would throw `NotFoundError`. Two earlier cuts show why the
  DOM. Bounding the walk by `countRows()`
  threw `Cannot read properties of undefined (reading 'getLength')` — `disablePlugin()` is also reached
  from `#acceptsData()` inside `beforeLoadData`, and at construction that hook fires before `hot.view`
  and before the first DataMap exist. That took down 7 specs: `initialization.spec.js` (3),
  `nestedRows.spec.js` (1), `core/destroy.spec.js` (1) and the two sorting a11y `attributes.spec.js`
  (every grid built with `nestedRows: true` and no or invalid data). Resolving the rendered band
  through `view.getFirstRenderedVisibleRow()` and `Core#getCell(row, -1, topmost)` fixed that one and
  broke the mirror case: a later `loadData()` with invalid data reaches the hook AFTER `replaceData()`
  has destroyed the previous DataMap, and both `getCell()` — through the `fixedRowsTop` setting
  accessor, `countNotHiddenFixedRowsTop()` — and `getLastRenderedVisibleRow()`'s fallback call
  `countRows()`, so `loadData([[1, 2]])` on a drawn nested grid threw and left `countRows()` throwing
  for the rest of the instance's life; released 18.1.1 just logged the error. It also missed copies: a
  row header is painted in the master table and in every overlay covering its row — four copies for a
  frozen row — and `getCell()` can name two of them (measured: 2 stale nodes left with
  `fixedRowsTop: 1`). The DOM walk touches no setting, mapper or DataMap, so it is safe on every path
  into `disablePlugin()`, and it covers every copy. **Ownership is "the nearest `handsontable` ancestor
  above the table is this root", never "the table is a direct child of the root"**: `ht_master` and
  every `ht_clone_*` carry the `handsontable` class, as does the root, but on a window-scrolled grid
  (`height: 'auto'`) the overlays sit inside a `div.htOverlayRail` that carries neither — a direct-child
  check skipped the inline-start clone there and left 2 nodes per fixture. The filter is what keeps a
  grid rendered inside a cell out of the walk (a `GhostTable` container also copies the root's
  classes, but it is injected and removed within one measurement pass, so it is never there at
  disable time). The cost is one `querySelectorAll` over the rendered `th` elements plus a scoped
  query per header, so it scales with what is drawn, not with `countRows()`; the earlier
  band-bounded cut measured ~30 µs against a 10 ms no-op `updateSettings()`, and the DOM walk does
  strictly less coordinate work. Pinned by `tests/e2e/nested-rows-runtime-enable.spec.ts`
  (frozen-row copies, `loadData()` with arrays while on, and an inner grid rendered in a cell) and
  `tests/e2e/nested-rows-api.spec.ts`. **The inner-grid spec has to read the inner headers in the
  same tick as the outer disable.** The inner grid redraws shortly after the outer toggle (its own
  observers fire when the cell around it resizes) and its `afterGetRowHeader` puts the decoration
  back, so an auto-retrying `toHaveCount()` passed against a build with the ownership filter removed
  - measured before the synchronous read was added; with it the same build fails 4 → 0.
- **`toggleCollapsedRows()` returns `performed`, which is `false` for two different reasons** — a
  `before*` hook blocked the action, or there was simply nothing to do. Any caller that runs two
  passes must tell those apart, or "already in the right state" reads as "blocked". Use
  `applyCollapsedRowsChange()`, which returns `{ performed, vetoed }`. `expandToLevel()` is the
  reference case: it bails only on `vetoed`, because its expand pass legitimately reports
  `performed: false` whenever the shallower parents are already open.
- **`areChildrenCollapsed()` is vacuously `true` for a row with no children.** It starts from
  `allCollapsed = true` and only the children loop can flip it. Any "is this collapsed?" check must
  first confirm the row is a parent — that is why `isParentCollapsed()` guards with
  `dataManager.isParent()`.
- **`dataManager.getRowIndex()`, `getRowObjectParent()`, and `getRowObjectLevel()` return `null` for a
  row object the cache does not know.** `rewriteCache()` builds a brand new `WeakMap` on every
  `loadData`, `updateData`, `addChild`, `detachFromParent`, `filterData`, `spliceData`, and row move,
  so any object an app held from before becomes unknown. These used to throw
  `TypeError: Cannot read properties of undefined`, which is what forced one customer to retry inside
  `requestAnimationFrame`. Never re-introduce the non-null assertion, and never feed the result
  straight into the trimming map — filter `null` out first.
- **A position inside a parent is not a grid row index, and `hot.alter()` cannot bridge the two.**
  `addChildAtIndex()` takes an index *within the parent*, so for a top-level row that is a position in
  `dataManager.data` — and every preceding parent's subtree sits between it and the row's real place
  in the grid. They agree only while no preceding top-level row has children, which is why this
  survived for years: an insert next to the *first* parent is correct by coincidence, and both shared
  fixtures put that parent at row 0. `hot.alter('insert_row_above', …)` cannot be handed either index,
  because it derives the whole insert from one: `DataMap#createRow()` splices the top-level array at
  the **top-level** position, while the row index maps, the cell meta, and the
  `beforeCreateRow`/`afterCreateRow` hooks all count in **grid rows**. So both branches of
  `addChildAtIndex()` build the insert by hand — splice, `rewriteCache()`,
  `rowIndexMapper.insertIndexes()`, `shiftCellsMeta()` (physical), then the hooks. Three things come
  with that. `disableCoreAPIModifiers()` around such an insert is not a safety measure but the thing
  that **hid** the mistake (the parent branch no longer wraps its write; see the next bullet): with the
  modifiers off, `Core#countSourceRows()` reports the top-level
  count, so a grid-row index above it is silently clamped instead of failing. The `beforeAlter` and
  `beforeDataSplice` hooks no longer fire for a top-level insert, which neither the parent branch nor
  `addChild()` ever fired either. And `beforeCreateRow`'s **veto has to keep being honored** in any
  hand-built insert: `Formulas#onBeforeCreateRow` answers `false` whenever HyperFormula cannot extend
  the sheet, and `'NestedRows.*'` is not in that plugin's `isBlockedSource`, so its own
  `afterCreateRow` listener then calls `engine.addRows()` on the state HyperFormula just refused —
  which throws out of `runHooks`, skips `afterAddChild`, and leaves the collapsed-rows stash open for
  the grid's whole life. A cancel must therefore still fire `afterAddChild` (with a `null` element,
  which `#onAfterAddChild` already tolerates) to close that stash. **The parent branch and
  `addChild()` still ignore that veto** — pre-existing, and a separate behavior change to fix, because
  a cancel there would start actually cancelling. (DEV-2625, following #7727 / DEV-2605.)
- **A source write addressed by a flattened row index must run with the plugin's modifiers ON.**
  `disableCoreAPIModifiers()` turns off `modifyRowData` and `modifySourceLength`, so the source data is
  the top-level array alone and `setSourceDataAtCell(parentIndex, '__children', …)` addresses a
  TOP-LEVEL position by a flattened number. The parent branch of `addChildAtIndex()` did exactly that
  around its write: for a parent whose flattened row was a valid top-level position too (a nested parent
  at row 2 of a three-row tree) it handed the parent's `__children` to an unrelated top-level row, so
  the same row objects sat in the tree twice, undo left the grid a row short, and a following
  `detachFromParent()` duplicated rows. A flattened row at or past the top-level count made the write a
  silent no-op, which is why the defect hid. The write runs with the modifiers on now, so it resolves
  `parentIndex` through the flattened tree to the parent itself: it assigns the list the parent already
  holds, and the payload's old value is that same array, where it used to be another row's list or
  nothing. This is the parent branch only. `syncRowWithRawSource()` addresses a TOP-LEVEL position
  (`getRowIndexWithinParent()` of the upmost parent) and correctly keeps the modifiers off, so do not
  generalize this to "always on". A parent object the cache does not know (one an app kept across
  a data load) makes `addChildAtIndex()` warn once per grid and return before any hook: the old `?? 0`
  fallback wrote its children onto the first top-level row and left an index slot with no data row
  behind it. **The parent's row is read AFTER `beforeAddChild`**, not before: a listener may move the
  parent (add or remove a row above it), and a number read earlier would aim the write, `insertIndexes()`
  and `afterCreateRow` at whatever row holds that position now. If a listener removed the parent
  itself, `afterAddChild` still fires with a `null` element, because `beforeAddChild` opened the
  collapsed-rows stash and only that hook closes it. A test of the write needs a parent whose flattened
  row is below the top-level count, or the write is dropped and the test passes on the broken code. Pinned by
  `__tests__/addChildAtIndexNestedParent.unit.js` and `tests/e2e/nested-rows-undo.spec.ts`.
- **Only the top-level branch translates its index for `insertIndexes()`.** `insertIndexes()` takes a
  **visual** index and resolves it through `getNotTrimmedIndexes()[arg]`, but the parent branch passes
  `finalChildIndex` and `addChild()` passes `getRowIndex(childElement)` — both **physical**. With a
  foreign trimming map above the insertion point the maps then insert one slot past the data, so the
  trim flag of the displaced row lands on the newly inserted one. The existing
  `another plugin trims a row above the insertion point` spec passes only because both slots hold
  `false` there. The top-level branch translates, and two things about that translation are worth
  knowing. **Appending has no row to translate**, because no physical row holds the new index yet, so
  it must be read from the visible row count (`countRows()`) and never from `countAllRows()`, which
  walks the tree and so ignores trimming. Getting that wrong is not an off-by-one: an index one past
  the visible end resolves to no row, `#onBeforeRemoveRow` expands it into a whole parent's subtree,
  and undoing the insert then deleted the last parent **and its five children** (18 rows → 13, caught
  in review on #13401). And the remaining hole is the mirror case: when the **displaced row itself**
  is trimmed it has no visual index, none resolves back to it, so `insertIndexes()` cannot address
  that slot at all — the fallback to the physical index is off by the number of trimmed rows above it.
  Fixing that one means writing the maps directly.
- **`onBeforeDataSplice()` hands the core a grid-row index for a top-level row, and that is still
  broken.** It routes a splice into `DataManager#spliceData()` — which does translate a grid row into
  the right `(parent, indexWithinParent)` pair — but short-circuits with `return true` when
  `isRowHighestLevel(index)`, letting `DataMap#spliceData()` splice the raw top-level array at a grid
  row index. Measured on `getSimplerNestedData()`: `hot.alter('insert_row_above', 12, 1)` **appends**
  the new row at top-level position 3 (grid row 18), because `Array#splice` clamps 12 against a
  three-element array, while the cell meta and the index maps shift at row 12 — so the meta desyncs
  from data that never moved. Neither the context menu nor a redo reaches it anymore (a redo
  restores the recorded tree shape instead of inserting again), but a host calling
  `alter('insert_row_above', ...)` next to a top-level row still does. Fixing it means dropping
  that short-circuit **and** the
  `[element]` re-wrap on the line below it (`elements` is already an array, so `spliceData` currently
  inserts `[row]` as the row object), which also makes the path inherit `spliceData`'s "the row above
  is an empty parent, so adopt the new row as its child" rule. Assert the new row's **shape**, not
  just `countRows()` — the re-wrap leaves the count right and the row an array.
- **An insert below the last row of the tree joins the parent of the row it continues, and only
  that one case is handled (DEV-139).** The splice index of an append is the flattened row count, and
  `isRowHighestLevel()` reads "no row there" as top-level, so the fill handle's `autoInsertRow` rows
  used to become new parents whatever row the drag started from. `#onBeforeCreateRow` records an
  anchor row object (`#findInsertAnchor()`), `onBeforeDataSplice()` consumes it, and
  `DataManager#appendSiblings()` pushes the rows into the anchor's parent. What keeps a vetoed
  insert's anchor from reaching the next one is that the listener REPLACES the anchor on every call
  and every Core insert runs `beforeCreateRow` before it splices; the clear in `onBeforeDataSplice()`
  is defensive only, and a test that removes it stays green (the veto test pins the replacement). Four rules ride along. (1) **Only two inserts name an anchor**: one with a row index
  inside the grid, and the fill handle's, recognized by its source `'Autofill.fill'` and anchored on
  the last RENDERED row (`getRenderableIndexesLength()`), never `countRows() - 1`: HiddenRows keeps a
  hidden row in the visual space, and anchoring on a hidden last child put the rows under a parent the
  user saw as top-level. Every other insert with no index - `minSpareRows`/`minRows` (`auto`), a paste
  or an edit past the last row, a host's bare `alter('insert_row_below')` - still appends a top-level
  row, because an app may rely on that to add a new parent. (2) **Autofill must keep passing no index.**
  An explicit `alter('insert_row_below', X)` used to make the Core move row X's index map values (a
  hidden flag, a manual row height) onto the new row - a Core defect on every grid in 18.1.2, fixed in
  19.0 by `DataMap#createRow()` passing the insert mode to the index mapper (DEV-508) - so the fill
  handle passing the last row's index would have regressed every grid whose last row is hidden or
  resized. The source string is still the contract; the Autofill `AGENTS.md` says the same from its side.
  (3) **The anchor is honored only when the splice is a pure append AND the last row of the flattened
  tree is the anchor or one of its descendants** (`#endsWithSubtreeOf()`). That is exactly when every
  level lands at the flattened end, where the Core already put the index maps and the cell meta. A last
  visible row whose subtree does not end the tree - a TrimRows map trimming the last parent - falls
  back to the top-level append. (4) **A collapsed anchor keeps its own level**: the new row becomes its
  sibling, never its child, so nothing lands inside a collapsed subtree. Pinned by
  `__tests__/insertBelowLastRow.unit.js` and `tests/e2e/nested-rows-autofill.spec.ts`. An insert
  anchored on any row other than the last still goes through the broken path described in the
  previous bullet, and so does `alter('insert_row_below', <index of a collapsed last parent>)`: the
  Core splices at the parent's first hidden child, not at the end, so the row lands INSIDE the
  collapsed parent (as an array, the re-wrap above), on 18.1.2 as well. Moving it to the end here
  would desync it from the index maps and the cell meta the Core inserted at that index, so the
  guide documents the case as unsupported instead (found in review on #13868).
- **The hand-built tree operations have to shift the cell meta themselves.** `MetaManager` is kept in
  step only by `DataMap#createRow`/`removeRow`, and `addChild`, `addChildAtIndex`,
  `detachFromParent` and the row-move path reach neither — they splice `__children` and fire the row
  hooks by hand. So
  stored meta (comments, `className`, everything) stays on the old physical rows and lands on the
  wrong cells: #7727 for the insert side, DEV-2626 for the detach side, same context menu. Use
  `dataManager.shiftCellsMeta()` for an insert and `dataManager.moveCellsMeta()` for a move. The
  declared row heights need less: an array `rowHeights` or `minRowHeights` is read through a core row
  index map (`core/rowSizeSettings.ts`, DEV-508), which `insertIndexes()` and `removeIndexes()` keep
  aligned on their own, so a parent removal needs nothing here. An insert almost does: the parent branch of
  `addChildAtIndex()` hands `insertIndexes()` the row of the next sibling, never `parentIndex + index + 1`, which
  counts the siblings above as leaves and put the slot inside their descendants. That row is a physical index where
  `insertIndexes()` counts in visual ones, so a trimmed row above still displaces the slot, and `shiftCellsMeta()`, which has the real
  physical index, calls `Core#_alignInsertedRowSizes()` to move it there, with no entry unless the row ends
  the rows. A detach and a row move
  renumber rows without the index mapper, so both wrap the tree rewrite in
  `dataManager.captureRowState()`: it records each row OBJECT's entry in every row index map before the rewrite
  and writes it back at the object's new physical index after `rewriteCache()`. Keyed by object, never
  by index arithmetic, because `RowMoveController#moveRows()` moves each row object on its own, in the
  order of the dragged indexes, so a block formula swapped heights on an unsorted multi-row drag (pinned
  by `__tests__/rowHeightsPhysical.unit.js`). Both
  take **physical** indexes, which is what `getRowIndex()` already returns, so never pass the result
  through `toPhysicalRow()` and never use `hot.spliceCellsMeta()`, which takes a **visual** index and
  would translate a second time. `RowMoveController` moves
  the cell meta of a moved row with its own `#captureCellsMeta()`, and the two are not interchangeable —
  it *preserves* the moved rows' meta where the `DataManager` one blanks it. The `DataManager` one
  journals its removal and insertion with `movesData: true` (`recordMetaRowsShift()`), so UndoRedo maps
  the detach's later cell writes through the move; keep that flag on a caller that moves data rows, and
  off for a meta-only shift. `#captureCellsMeta()` moves the meta rows by physical index, one row at a time
  and by row object, so trimmed rows between the moved ones change nothing, with the same flag and every
  insertion right after its removal (`utils/singleRowMoves.ts`; UndoRedo reads only such a pair as a move). It writes
  the meta back through `setCellMetaObject()`, which takes a **visual** index, so it has to run after
  the function `captureRowState()` returned put the trimmed flags on their rows. Three traps ride along, one per fix. Read the destination with
  `getRowIndex(element)` **after** the last `rewriteCache()` — never derive it arithmetically from the
  parent position, because a sibling that owns descendants breaks any `parentIndex + n` formula.
  Keep the raw `getRowIndex()` result out of the `?? 0` fallback the hook arguments use: as a meta
  index that `0` splices from the top of the grid whenever the cache does not know the row object.
  And skip the move when the block lands back on its own index — detaching the last child of a last
  child re-parents it without moving any row, and a remove plus re-insert there would blank meta that
  is still on the right cell. `moveCellsMeta()` resets the moved block's own meta rather than carrying
  it across, because `LazyFactoryMap` has no move primitive; the alternative, `getCellMetas()`, takes
  visual indexes, materializes meta for every column and fires `afterSetCellMeta` per cell.
- **The same hand-built inserts bypass the `minRows`/`minSpareRows` filler count, so a lowered minimum can
  take the wrong empty row.** `DataMap` counts the trailing rows those options appended
  (`#trailingFillerRows`, the DEV-2206 bullet in `handsontable/AGENTS.md`) and keeps that count in step only
  through `createRow`/`removeRow`. A top-level append through `addChildAtIndex()` reaches neither, so the
  source grows while the count stays put, and the window of "filler" rows slides onto the new row. Lowering
  the option afterwards still removes the right NUMBER of rows and never a row holding data — the removal only
  takes empty rows — but it can take the user's new empty row, with its cell meta, and keep a filler.
  Measured: `minSpareRows: 2`, `addSibling()` below the last row, a meta marker set on the new row, then
  `updateSettings({ minSpareRows: 0 })` — 4 rows, as expected, and the marker gone. A known limit, deliberately
  left open: keeping the count in step would mean these inserts calling into `DataMap` internals.
- **Removing a parent must reach every depth, and a two-level fixture cannot tell you whether it
  does.** `#onBeforeRemoveRow()` rewrites the core's list of rows to remove, and the data side and the
  index side of that removal are driven by different things: `DataManager#filterData()` splices the
  parent OBJECT out of its own parent, which takes the whole subtree with it, while
  `rowIndexMapper.removeIndexes()` only loses the rows this hook listed. So a descendant left off the
  list survives as a row with no source row behind it — a blank row that reads back as `null` and that
  no further "Remove row" can clear, because it is not in the tree any more. The hook used to add the
  parent plus its **direct children** only, so everything from the third level down was left behind
  (DEV-56). Two levels is correct by coincidence there — "direct children" and "all descendants" are
  the same set — which is why the whole suite stayed green: **`getSimplerNestedData()` has leaf
  children only**, and the only remove-a-parent spec ran on it. Reach for
  `getMoreComplexNestedData()`, or the four-level Playwright fixture
  (`tests/fixtures/demo/nested-rows-remove-parent.html`), before believing a removal test.
  **The expansion must stay bounded by the flatten CACHE, never by the live tree**, and the tempting
  shortcut is exactly what breaks it. `cacheNode()` flattens depth-first, so a parent's descendants
  *are* the contiguous block right after it — but that invariant only holds **while the cache matches
  the tree**, and **nothing on the render path re-caches** — `rewriteCache()` is called only by the
  tree operations listed at the `getRowIndex()` landmine above, and a plain `render()` is not one of
  them. So
  `physicalIndex + 1 … physicalIndex + countChildren(physicalIndex)` reads its SIZE from the live
  `__children` while the indexes resolve against the cache: push one child straight into the source
  data, call `render()`, then remove the parent, and the range runs past the parent's own subtree and
  silently deletes the next sibling parent and its children (measured: 7 rows → 1, source 0 — worse
  than the blank rows it replaced). `#collectDescendants()` therefore recurses over `__children` and
  keeps only what `getRowIndex()` resolves — a row the cache does not know has no index to remove, and
  the walk **stops** there rather than continuing into its children. In a consistent cache that second
  half is a no-op, because `cacheNode()` caches a parent before its children, so an unknown node has no
  known descendants. It earns its place in exactly the drifted state this bullet is about: a descendant
  the cache still remembers under a parent it no longer knows would hand back an index that now
  addresses a different row, which is the same way the range version destroyed a sibling branch. Two more rules ride along. Keep the `Array.isArray(__children)` guard: `cacheNode()`
  iterates whatever it is handed, so `__children: 'abc'` is cached as one node per character, and a
  walk that trusts it destroys the sibling rows. And **never `physicalRows.push(...list)`** — the list
  is now one entry per descendant, so the spread overflows the call stack (between 80k and 130k rows),
  which the plugin-wide `arr.push(...bigArray)` ban below already forbids. The order of the returned
  list does not matter, and both reasons are worth knowing so nobody adds a sort: `DataMap#removeRow`
  sorts its own copy descending before it touches the meta layer, and `filterData()` re-reads each
  row's position with a live `parent.__children.indexOf(row)` rather than from the cache, so an earlier
  splice cannot leave a later one pointing at the wrong sibling.
- **The `beforeRemoveRow` listener is registered with `orderIndex: -1`, and that number is load-bearing.**
  `beforeRemoveRow` listeners run in registration order, and registration follows ascending
  `PLUGIN_PRIORITY`. At the default order, every plugin below 300 read the list before the
  subtree was added to it. Formulas (260) is the one that broke: it translated the parent alone to HyperFormula
  indexes, so the engine kept the descendants while the grid dropped them, and its
  `isItPossibleToRemoveRows` veto never saw them either (DEV-3092). The negative index puts the
  expansion ahead of every default-order listener, including host hooks and a listener registered by a
  plugin enabled at runtime. **Registration order is not stable even for a grid built with the plugin
  on.** `updatePlugin()` runs `disablePlugin()` (which clears the hooks) and `enablePlugin()` on every
  `updateSettings()` carrying the `nestedRows` key, which in React is every re-render, so before the
  negative index the listener moved to the tail. From then on, a host `beforeRemoveRow` saw the parent
  alone too, so what it received depended on whether a settings update had happened. The negative index
  makes the list the same every time for every default-order listener. UndoRedo is not affected
  either way: it restores the tree shape it recorded, whatever list the hook handed around. The
  guarantee stops at order index `-1`. A host listener registered
  with a lower index always runs before the expansion. One registered with `-1` itself is ordered by
  insertion (`HooksBucket#insertByOrder` places an entry after the existing entries with the same
  index), so it runs after the expansion when it was added after the plugin was enabled, and before it
  once `updatePlugin()` has re-registered the plugin's listener.
  Global (`Hooks.getSingleton()`) listeners still run first, because the
  global bucket runs before the instance bucket. The expansion has no side effects and is idempotent (the
  accumulator is a `Set`), so it may run even when a later listener vetoes the removal, and a detach,
  which hands the hook a list that is already expanded, is unaffected. `amount` is not rewritten, so a
  listener that sizes its work from `amount` (ColumnSummary) still sees the count before expansion. Do
  not "fix" an ordering problem here by raising `PLUGIN_PRIORITY`, and do not make Formulas expand the
  list itself.
- **Undo restores the tree shape, not a list of rows.** See "UndoRedo" under How it interacts. A
  two-level "no error" assertion is not enough — use `__tests__/integration/undoRedo.spec.js` plus
  `tests/e2e/nested-rows-undo.spec.ts`.
- **The button toggles on the release, not on the press** (WCAG 2.5.2 Pointer Cancellation: a pointer moved off
  the button before the release cancels the toggle). `CollapsingUI#toggleState` still claims the press with
  `stopImmediatePropagation()`, so it selects nothing, but arms `armPressRelease()`
  (`helpers/dom/pointerRelease.ts`) and runs `NestedRows#toggleParentByUser()` from the release. The press is kept
  by the PHYSICAL row, and the release target is resolved again (`#armPress()`: its header's coordinates,
  translated), because a render replaces the nodes between the two. A tap acts at once: Walkontable replays it at
  `touchend`, which is already the release. A long press is replayed with the finger still down and is marked
  (`markLongPressReplay()`), so `toggleState()` claims it and skips the toggle for `isLongPressReplay(event)`. A new press drops the one still held (`#armPress()`); no synthetic
  `mouseup` is fired here. The touch branch is found by `hasTouchList(event)`, not `isTouchEvent()`: `instanceof TouchEvent` is false for an event of a grid inside an iframe, and that tap would be armed as a mouse press and never released. A press still held when the plugin is disabled or destroyed needs no disposal of its own: the plugin's event manager, which owns its listeners, is cleared by `BasePlugin#disablePlugin()` and `destroy()`. `beforeRowCollapse`, `afterRowCollapse` and the expand pair, and the
  selection hooks a collapse causes, fire at the release. The keyboard paths are untouched. Pinned by
  `__tests__/pointerCancellation.unit.ts` and `tests/e2e/pointer-cancellation-toggles.spec.ts`.
- **`collapseRow()` and `expandRow()` are dead code.** They delegate with `doTrimming` defaulting to
  `false`, so they neither trim nor render. Do not expose them and do not copy their names.
- **`updatePlugin()` rebuilds everything.** It unregisters the trimming map and constructs a new
  `CollapsingUI`, `DataManager`, `HeadersUI`, `ContextMenuUI`, and `RowMoveController`. Any state that
  must survive has to be copied into a local **before** `disablePlugin()` and replayed after
  `enablePlugin()`. The existing `collapsedRowsStash` cannot carry it — that object dies with the old
  instance. Replay with `shouldRunHooks = false`: it repeats a choice the user already made, and
  firing hooks there reports a collapse on every settings update.
- **An enable while `isDataLoadPending()` answers `true` is held back until the load that follows.** It asks
  `isDataLoadPending()`, not `isDataWorkDeferred()`: the latter stays `true` after the load, so an enable made
  from an `afterLoadData` listener in the same call waited for a load that had already run and stayed on
  with no tree.
  Core's `_applySettingsAndData()` (the sheets bar's switch, see `../base/AGENTS.md`) applies the
  settings while the grid still holds the previous dataset, then loads the new one. Without the hold,
  the settings-driven enable below validated that previous, flat array and turned the plugin off for
  good. With it, `updatePlugin()` only enables the plugin, `onUpdateSettings()` skips its toggle
  repair (`fitToLength`, selection clamp, undo clear, render: the load re-inits the maps and clears the
  history, and before the first load there is no editor manager to clear an editor through), and
  `#onBeforeLoadData` takes the tree from the load (the ready step sizes the header after it). Until
  that load the data manager holds no data, so `modifySourceLength` reports 0 rows. A data manager
  that already holds a tree (a nested sheet after a nested sheet) takes the normal path.
- **A settings-driven enable arrives with an EMPTY data manager and a stale row count, and the plugin
  has to repair both itself.** `DataManager#setData()` is called from the `beforeLoadData` and
  `beforeUpdateData` hooks only, so a grid built with `nestedRows: false` and switched on later reaches
  `updatePlugin()` with `getData()` still `null` — `rewriteCache()` then died on `this.data.length`
  (DEV-2938). `updatePlugin()` therefore falls back to `this.hot.getSettings().data`, and that fallback
  is also where the dataset is validated, because `#acceptsData()` hangs off those same data hooks and
  an array-of-arrays dataset would otherwise be cached as one node per cell. **It has to be the
  setting, never `getSourceData()`** — `replaceData()` assigns one array to both `tableMeta.data` and
  `dataSource.data`, so the setting IS the live source array the data hooks hand over at init, while
  `DataSource#getData()` returns `this.data.map(cloneRow)`: a fresh outer array of shallow row copies.
  Caching that copy detaches every top-level row from the array the host still holds — measured on the
  first cut of this fix, an edit to a parent row landed only in the copy while a child edit still
  arrived (a shallow clone shares `__children`), and the top-level splices in `addChildAtIndex()` and
  `filterData()` would never reach the grid's own data. `getSourceData()` cannot even be used to *see*
  that divergence: with the plugin on it routes through `modifyRowData`, so it reports the plugin's
  copies back to you. Compare the two grids directly, or hold the array reference the test passed in.
  The row count is the second
  half: `modifySourceLength` reports the flattened tree while the plugin runs, but `updateSettings()`
  resizes the index maps for a payload carrying `data` or `columns` only, so a bare
  `{ nestedRows: <bool> }` left the maps on the previous length — no children on an enable, and phantom
  rows reading back as `null` on a disable. `onUpdateSettings()` is overridden to `fitToLength()` when
  the enabled state actually flipped; the Core renders right after that hook. Do not move that repair
  into `enablePlugin()`/`disablePlugin()`: `updatePlugin()` calls both on every rebuild, and the
  intermediate count would be wrong in each direction.
  **The row header width has to be seeded on that path too.** `HeadersUI`'s `rowHeaderWidthCache`
  starts empty on the instance `enablePlugin()` builds. Left empty, `#onModifyRowHeaderWidth` falls
  back to `?? 0` and `Math.max` keeps the grid default, so the indentation and the collapse button are
  clipped: measured 50px against the 71px the same three-level tree gets when the plugin is on at
  construction (found by Bugbot on #13564). The ready step seeds it (`onGridReady()`,
  `../base/AGENTS.md`): core runs it once after every enable or update, after the data is loaded and
  before the next render. That one call covers init (it replaced an `afterInit` listener, which also
  rendered a second time), a settings-driven enable, a direct `enablePlugin()` call, and the enable
  held back for a sheet switch's load. Pinned by `__tests__/readyStep.unit.js`.
  **A row-count change owes the selection and the editor the same protocol `updateData` pays**, and
  `updateSettings()` does not pay it for you: after `afterUpdateSettings` it runs only
  `adjustRowsAndCols()` and a render, neither of which touches the selection. Measured on the first
  cut: with the plugin enabled at runtime and rows 0-4 selected, `updateSettings({ nestedRows: false })`
  left the range at `[0, 0, 4, 0]` in a two-row grid — the shape that appends records on the next fill
  or paste — and an editor opened on row 4 stayed open over a record that no longer existed. So the
  override discards an open editor with `cancelChanges()` (never a commit: the value would be written
  through coordinates the shrink has invalidated) and ends on `selection.refresh()`.
  **The undo history cannot survive the toggle either.** Every recorded step addresses rows by their
  physical index in the numbering it was recorded in, and flattening the tree renumbers them - even
  when the row count stays the same, which the undo stack cannot detect on its own. The override drops
  the history (`getPlugin('undoRedo')?.clear()`), which is what `loadData` does for the same reason.
  The cost is that an edit made before the toggle stops being undoable, and that is the right trade
  against restoring values onto other records.
  **Source the `refresh()` as `updateData`, or the toggle scrolls the grid.** `Selection#refresh()`
  labels itself `refresh`, which is NOT in `core.ts`'s `ignoreScrollSources`, so the clamp scrolls the
  viewport onto the selected cell: measured, a grid scrolled to row 11 jumped back to the top on a
  toggle. `updateData` is in that list and is what the operation is from the selection's side.
  **Seed the header width without its render.** `HeadersUI#updateRowHeaderWidth()` ends with
  `hot.render()`, and the step runs after every `updateSettings()` carrying the `nestedRows` key —
  every re-render in React. Pass `shouldRender: false` there; the Core draws right after the step, and
  leaving the render in doubled every re-render's draw (measured: 2 draws per no-op re-send, now 1).
  **Formulas is carried across the toggle by Formulas itself, not from here.** That plugin
  resyncs its sheet from `afterLoadData` / `afterUpdateData`, and on a settings update from
  `afterCellMetaReset`, which the Core fires *before* `afterUpdateSettings` — a toggle reaches none
  of them with the new layout, so a scan there served the pre-flatten one: measured, the grid
  showed four rows against a two-row HyperFormula sheet, a formula on a moved row rendered as raw
  text, and its value landed on another row. So `afterCellMetaReset` only records that a resync is
  owed, and the scan runs once the plugins have updated — from an `afterUpdateSettings` listener
  registered with `orderIndex: 1`, or earlier, from `beforeRender`, which is where it lands on this
  toggle because `updatePlugin()` above renders (`formulas/AGENTS.md`, "resyncs the sheet ONCE").
  A row-count gate against the layout the last scan recorded is the fallback. Nothing there names
  this plugin. Do not add a `nestedRows`-shaped fix on this side, and do not fire `afterUpdateData`
  by hand — a settings-driven row-count change is a general event, and any other plugin caching a
  row layout needs the same treatment in its own file.
  **The toggle also resets every other row map above the new length**, because `fitToLength()` shrinks
  by dropping the tail and grows by appending defaults, while flattening a tree inserts rows in the
  INTERIOR. For a map a plugin re-applies from its own settings this is invisible and correct — a grid
  with `hiddenRows: { rows: [1] }` enabled at runtime paints exactly what the same grid built with both
  settings paints (measured: `Root A`, `A-2`, `Root B` in both, because physical 1 means `A-1` once the
  tree is flat). `initToLength()` changes nothing there and would additionally reset the indexes below
  the boundary, so it is not the better primitive. What does get lost is map state set
  **imperatively** — a `trimRows()` call, a `manualRowMove` order, a hand-registered IndexMap — across
  an off/on round trip. That is inherent to the physical space meaning two different things, and it is
  the reason a runtime toggle is not a free operation to hand a user a button for.
- **The `beforeLoadData` listener is registered with `orderIndex: 1`, and that number is load-bearing.**
  `#onBeforeLoadData` validates the incoming array through `#acceptsData()` and, on a non-nested
  shape, disables the plugin until data it can handle arrives (next bullet). It
  is a filter hook: every listener sees the value the previous one returned, in registration order,
  and registration follows ascending `PLUGIN_PRIORITY` — so at 300 this plugin used to run before
  `sheetsBar` (910) redirected the init load at the active sheet's array. A grid declaring a
  top-level `data` next to a `sheetsBar` workbook therefore validated the host's placeholder array,
  self-disabled, and never saw the nested sheet that replaced it (DEV-2939). The positive
  `orderIndex` moves only this listener behind every default-ordered `beforeLoadData` listener,
  including that redirect. Do not "fix" this by raising `PLUGIN_PRIORITY` — that reorders all 20
  hooks and the whole lifecycle. The same move puts every host-declared `beforeLoadData` listener
  (the settings object, `hot.addHook()`, a wrapper prop) ahead of this validation too — they land at
  the default order after the plugin hooks, so a host hook that returns a nested array now keeps the
  plugin on, and a host hook reading `dataManager` inside `beforeLoadData` sees the previous
  dataset. `beforeUpdateData` deliberately stays at the default order even though
  `#onBeforeUpdateData` shares the same `#acceptsData` gate: no in-tree listener substitutes the
  array on that hook (sheetsBar switches through `loadData()`, formulas only reads), so there is
  nothing to sit behind, and a host `beforeUpdateData` hook returning a nested array still cannot
  keep the plugin on — move it to `1` only when a redirecting `beforeUpdateData` filter appears.
  The bug does **not** reproduce with `data` omitted: sheetsBar's `enablePlugin` already loads the
  sheet through `loadData()`, so core's init pass skips its own load and the plugin only ever sees
  the valid array. Three specs pin this. In `sheetsBar/__tests__/sheetsBar.unit.js`: the top-level
  `data` shape (keep that `data` in the fixture; without it the test passes on the unfixed code),
  and the no-`data` two-sheet shape — a guard that passes on develop and pins sheetsBar's
  enable-time load, not the fix. In `__tests__/dataHooks.unit.js` here: a host `beforeLoadData`
  returning a nested array, which fails without the `orderIndex`.
- **Data that is not an array of objects turns the plugin off, never the user's setting.**
  `#acceptsData()` logs the error, disables the plugin and sets `#waitsForObjectData`. It used to
  write `nestedRows = false` into the grid settings instead, which left an own `false` on the table
  meta that shadowed the user's value for the grid's life: a later `loadData()` with a tree, a sheets
  bar switch back to a tree sheet, or `updateSettings({ nestedRows: true })` could not turn the plugin
  back on, and `getSettings().nestedRows` reported `false`. While the flag is set, `isEnabled()` answers
  `false`, so a settings update without `nestedRows` (any React re-render) does not enable the plugin
  over the same data and leave it with an empty data manager. Disabling removed the plugin's own data
  hooks, so the wait adds `beforeLoadData` (`orderIndex: 1`, behind the sheets bar redirect, as below)
  and `beforeUpdateData` listeners straight on the instance; an array of objects there drops the
  flag, enables the plugin and hands the data to `#onBeforeLoadData` / `#onBeforeUpdateData` itself,
  because a listener added during a hook run does not fire in that run. An `updateSettings()` that
  carries `nestedRows` drops the flag before `BasePlugin#onUpdateSettings`, and `updatePlugin()`
  validates the settings' `data` again. Pinned by `tests/e2e/nested-rows-runtime-enable.spec.ts` and
  `tests/e2e/nested-rows-sheet-switch.spec.ts` (the `Flat` sheet).
- **In React, `updatePlugin()` runs on every re-render.** `SettingsMapper.getSettings()` copies every
  prop except `children` into the `updateSettings` payload, so the `nestedRows` key is always present
  and `BasePlugin#onUpdateSettings` always fires. Anything you keep outside the settings object is
  lost there unless it is explicitly preserved. This regressed once before — see `CHANGELOG.md` for
  "using `updateSettings()` caused the state of nested rows to reset".
- **No collapse store survives a data replacement, because all of them are keyed by physical row
  index** — `collapsedRows`, `collapsedRowsMap`, and `lastCollapsedRows` (the stash, see below).
  `loadData()` resets the index maps for you (`initIndexMappers()`), but `updateData()` only
  resizes them (`rowIndexMapper.fitToLength()`), so stale trimmed indexes stay behind and land on
  whatever row now sits there — including parent rows, which then vanish while their children stay on
  screen (#10239). The plugin therefore splits the two data hooks: `beforeLoadData` drops the
  collapsed state (`loadData` resets row states by contract), while `beforeUpdateData` records the
  collapsed parents as **tree paths** (`dataManager.getRowTreePath()`), clears both stores, and
  `afterUpdateData` re-collapses whatever those paths still resolve to
  (`dataManager.getRowIndexByTreePath()`). Replay with `shouldRunHooks = false` and
  `forceRender = false` — `replaceData` renders the moment the hook returns, so a render there is a
  second full one, which Angular pays on every `data` input change. Replay order does **not** matter
  (collapsing changes trimming, not physical indexes), unlike the expand path. The replay must end
  with `hot.selection.refresh()`: the Core clamps the selection before `afterUpdateData`, while the
  grid is still fully expanded, and a trimming change never re-clamps it — `selection.commit()`
  follows `hiddenIndexesChanged` only (`core.ts`).
  Two things to keep: a tree path is **positional**, so it follows the slot rather than the object —
  reordering or removing siblings moves it, which is the best that is possible when the new dataset
  carries no identity; and the map must only be cleared when a parent really is collapsed, because
  clearing it rebuilds the row index cache and a data load runs on every grid init
  (`core.unit.js` asserts exactly one cache reset). The stash needs the same treatment for a
  different reason: during a stash window `collapsedRows` is already **empty** (the stash expanded
  the grid), so the main capture sees nothing and only `lastCollapsedRows` still holds the user's
  state — an app that replaces the data from inside an add-child, detach-child, remove-row or
  row-move hook would otherwise get `applyStash()` replayed onto the old row numbers.
- **`collapsedRowsStash.stash()` temporarily expands everything.** Any operation wrapped in
  stash/applyStash briefly un-trims all rows. It is used around add child, detach child, row move,
  and filtering. Do not reach for it to let a user-facing command see the hidden rows - see the next
  bullet for why "Clear column" stopped doing exactly that.
- **A second `stash()` inside an open bracket keeps what the first one stashed.** Only a parent
  collapsed since is added. It used to replace the stash with `collapsedRows`, which the first
  `stash()` had already emptied, so the parents stayed expanded. `alter('remove_row', [[i, n], ...])`
  with several groups is the case that reaches it: it removes the groups one by one, and every
  removal stashes. The same call is why `Core#alter()` follows the later groups by their PHYSICAL
  rows (`removeRowsByRecord`, renumbered from the list `DataMap#removeRow()` hands its
  `onRowsRemoved` callback) and not by an offset counted from the amounts: this plugin widens a
  parent to its subtree and expands collapsed parents while removing, so the offset pointed the
  next group at rows nobody named, or past the last row. Pinned by `__tests__/removeRowGroups.unit.js`.
- **The stash holds the selection's grid-tracking grow for as long as it is open.** `stash()` calls
  `Selection#suspendGridTrackingFits()` and `applyStash()` releases it, so a whole-column selection or
  a select-all does not grow onto the transient expanded height, and is fitted once to the grid the
  operation left (DEV-152). The hold is load-bearing for a removal, whose `applyStash()` runs a tick
  LATER from a `_registerTimeout`: the removal's `alter()` scope has already closed by then, and a grow
  applied there painted highlights over rows the re-collapse then took away (`TR was expected to be
  rendered but is not`). The hold is one flag per `CollapsingUI` (a second `stash()` before
  `applyStash()` does not stack), and `disablePlugin()` releases it with
  `releaseGridTrackingFits(true)`: a stash a disable or an `updatePlugin()` overtakes is never
  applied, so the hold would otherwise outlive it, and its expand stays in place, so the held grow
  must be applied rather than dropped (dropping it left a whole column short of the expanded grid).
  During a destroy `Core` has already suspended the grow for good, so nothing runs there.
- **A menu command that walks a column's visual rows never reaches a collapsed parent's
  descendants**, because they are trimmed and have no visual index. "Clear column" left every
  collapsed child with its value (DEV-150). The predefined `clear_column` callback now hands its
  visible clear to `NestedRows#clearCollapsedRows()` (`@private`), which runs it unchanged and then
  writes the hidden rows through `setSourceDataAtCell()`. **Do not "simplify" this into expanding the
  collapsed parents around the clear** — that was the first cut, and review measured four defects
  in it: (a) `validateChanges()` runs the validators in a microtask, so `applyChanges()` landed after
  the collapse was put back and wrote with expanded-grid row numbers — on a `type: 'numeric'` column
  the hidden rows kept their values, the wrong visible rows were cleared, and seven empty rows were
  appended; (b) the expand and the collapse are two index-cache updates, and the selection repair on
  the second one deselected the grid; (c) the stash is one shared slot (`lastCollapsedRows`), so an
  `afterChange` listener that removed a row re-ran `stash()`/`applyStash()` through `#onFilterData`
  and left every parent expanded; and (d) `afterChange` reported row 9 on a three-row grid. Seven
  rules ride along with the current shape. (1) The visible clear is exactly what it is without this
  plugin: same range (the selection's last row — widening it to `countRows() - 1` dropped an API
  caller's `endRow` and a header selection shrunk with Shift+PageUp), same validators, same
  `afterChange`, and the selection is never touched. (2) Only the rows under a collapsed parent that is
  **visible at or above the clear's last row** are written, by walking the parent's subtree with
  `#collectDescendants()` (cache-bounded, like the removal). A parent collapsed inside another is not
  visible, and its rows come with the outer subtree. (3) Read-only cells are skipped, reading the meta
  by PHYSICAL coordinates (a visual read of a trimmed row resolves to another row), and so are rows a
  TrimRows map trims too — those are absent by design. (4) The hidden writes are resolved by **row
  object** at write time, not by the physical index read before the visible clear, because a listener
  on that clear can restructure the tree (removing P1 from `afterChange` moves P2's children up by
  six rows). (5) One undo step: `clearCollapsedRows()` runs the visible clear and the hidden write
  inside one `change` operation (`this.runOperation('change', ..., source)`), so the UndoRedo journal
  records both cell runs in the same step - the hidden cells appear in the step's `changes` with a
  `null` row, as every trimmed row does. The operation is opened only when there is a hidden cell to
  write, so an ordinary clear records exactly what it records without this plugin. (6) The hidden rows report through `afterSetSourceDataAtCell` (physical rows) and are not
  validated, as every `setSourceDataAtCell()` write. (7) `disabled()` asks `hasEditableCollapsedRowCell()`
  only when every visible cell is read-only, so the item stays enabled when the hidden rows are the only
  editable ones. One gap is deliberately open (WONTFIX in review): a user `beforeChange` that cancels the
  visible clear does not cancel the hidden write, because `beforeChange` never gates a source write;
  `nested-rows-clear-column.spec.ts` pins it. The call is made FROM the predefined item (`hot.getPlugin('nestedRows')`, the pattern
  `readOnly.ts` uses for ColumnSummary), not by wrapping the item in a `before*MenuSetItems` hook: the
  plugins are already ready when DropdownMenu (priority 230) enables, so its `callOnPluginsReady()`
  builds the first item list right away, before this plugin (300) is enabled, and `executeCommand()`
  reuses that list for a known key - a wrapper therefore missed `executeCommand('clear_column')` run
  before the menu was ever opened. A user callback under the same key replaces the predefined one and
  never reaches this method. The same gap is still open for "Alignment" (DEV-151, cell meta instead of data); it needs the
  same physical-row walk inside one operation, not the stash.
- **So every visual index an insert computes is measured in the *expanded* space, and any listener
  that replays it later addresses a different row.** `beforeAddChild` opens the stash and
  `afterAddChild` closes it, which puts the whole of `addChildAtIndex()` and `addChild()` inside a
  window where nothing is trimmed. `afterCreateRow` fires in there, so any listener that stores the
  reported row and replays it after `applyStash()` re-trimmed addresses a row the user never
  inserted. (UndoRedo no longer does: it restores the tree shape and the collapsed state from its
  snapshot.) `selection.shiftRows()` in the top-level branch is measured the same way, so a
  selection between the collapsed-space and expanded-space insertion points does not follow the rows
  that moved. Both are pre-existing in class (the old top-level index was wrong in the collapsed
  space too) and both are still open: repairing them means expressing the index in the space the app
  sees, which is only knowable after `applyStash()`. Do not add a collapsed-parent case to a spec
  here and assume it passes — check which space the number is in first.
- **Construction order matters.** `CollapsingUI`, `HeadersUI`, `ContextMenuUI`, and
  `RowMoveController` all capture `plugin.dataManager` (and some capture `plugin.collapsingUI`) in
  their constructors. Reassigning `plugin.dataManager` later leaves four stale references.
- **The `recursive` parameters of `collapseChildRows()` and `expandChildRows()` are never read.**
  Recursion is unconditional. Do not rely on passing `false`.
- **`tableMeta.data.length` is the TOP-LEVEL count here, never the row count.** The source array
  holds the top-level records only; the flattened rows come from the index mapper. A Core read that
  walks visual rows must reach `countRows()`. `getDataAtCol()` and `getDataAtProp()` ended at
  `data.length - 1` and dropped every row past it (`getLastColumnReadRow()` in `core.ts`, pinned by
  `src/__tests__/core/getDataAtColNestedRows.unit.js`). This plugin is not the only way past
  `data.length`: any `modifySourceLength` listener (this plugin is one) can report more rows than the
  array holds, and those reads cut off the extra rows the same way. Trimming and filtering only
  shrink the visual rows below `data.length`, so they never exposed it. A read that walks SOURCE rows
  takes its count from `DataSource#countRows()` instead, never from the source array:
  `getSourceDataAtCol()` looped over that array and returned only the first `data.length` flattened
  rows (pinned by `src/__tests__/core/getSourceDataAtColNestedRows.unit.js`).
- **Do not use `arr.push(...bigArray)` here.** `collapsing.ts` and `nestedRows.ts` are both listed in
  `handsontable/.ai/CONCERNS.md` as stack-overflow risks with 10k+ rows. Build index lists with a loop.
- **`batchExecution` does not suspend rendering.** Use `hot.batch()` when a method performs two
  passes (as `expandToLevel()` does), or the grid renders the intermediate state.
- **Several collapses reach the trimming map that the user never asked for, and `shouldRunHooks` is
  what tells them apart.** `CollapsingUI#trimRows()` looks like the natural seam for anything that
  reacts to a collapse — every path funnels through it — but it cannot tell a gesture from a replay.
  At least four callers re-collapse a state the user chose earlier, and the list is not closed:
  `updatePlugin()` (which in React runs on **every re-render**, see the `updatePlugin()` landmine
  above), `#onAfterUpdateData()`, `collapsedRowsStash.applyStash()` — which `alter()` opens around
  every insert and remove while it owns the selection (`selection.shiftRows()` moves it with the
  rows) — and `RowMoveController#makeMove()`, which stashes and restores around every row
  move independently of `alter()`. Anything that reaches out and touches shared grid state — the
  selection, the viewport, focus — must therefore hang off `applyCollapsedRowsChange()` and be gated
  on `shouldRunHooks === true`, which is exactly the flag the two hook-silent replays already pass
  `false` for and which both stash paths bypass entirely by calling `collapseMultipleChildren()`
  directly. That is where the DEV-50 selection guard lives. Make the gate opt-**in**, never opt-out:
  a new collapse path then leaves the selection alone until it says otherwise, instead of silently
  inheriting a side effect — which is what keeps the row-move path safe without naming it. Run the
  side effect after `collapseMultipleChildren()` has returned and `collapsedRows` is updated, so an
  `afterSelection` consumer reading `getCollapsedParents()` sees the collapse that caused it.
- **`selectCell()` scrolls and takes the focus, so gate it on `hot.isListening()` too.** That is
  wanted when the user is working inside the grid and rude when they are not: an app calling
  `collapseAll()` from its own toolbar button would otherwise have the focus yanked off that button
  mid-keyboard-navigation. Measured — without the gate, `document.activeElement` moves from the
  app's button to a grid `<td>` and `isListening()` flips to `true`. `changeListener: false` fixes
  only half of it (the listener stays put, DOM focus still moves), so the gate is the whole answer.
- **A collapse that strands the selection must fill in only the case the core gave up on, and start
  the walk at the record the user picked.** `Selection#deselectIfHighlightStranded()` drops a
  stranded single-cell selection but **clamps** an extent that tracks the grid — a full-column
  selection anchored in the column header, a select-all — so that one survives the trim in a form the
  user still recognises. Re-selecting unconditionally replaces that repair with a single cell and
  throws away work the core deliberately did. Check that the selection really is gone first. Read the
  highlight from `getSelectedRangeActive()`, not `getSelectedRangeLast()`: the active layer is the
  one the core judges, and on a multi-layer Ctrl+click selection the two are different ranges. And
  the core drops a selection for **two** reasons, so walking straight to the parent is wrong: the
  picked row was trimmed, OR it survived while rows **above** it were trimmed, which slides its
  visual index down until the stored one sits past the last row. Selecting B-1 and collapsing an
  earlier section is the second shape — the record is still on screen, and moving the user onto the
  parent of a section they never collapsed is a bug. Start the walk at the anchor row itself.
- **A user's collapse or expand moves the selection with its rows (DEV-509), and only that path
  does.** The selection holds visual rows, so a toggle above or inside it used to leave it on other
  records: B, C, and D selected, B expanded, and the selection covered B and its first two children,
  with no selection hook to say so. `#applyCollapsedRowsChange()` therefore runs the trim inside
  `hot.selection.followRecordsWhile('row', …)` when `shouldRunHooks` is `true`, the same opt-in
  gate as the anchor: a hook-silent replay and both stash paths never reach it, so the stash's
  transient expand moves nothing. It is NOT gated on `isListening()`, unlike the anchor, because it
  takes no focus and does not scroll. The rules of the mode (one range between its two corner rows,
  a single row stays single, a trimmed focus drops the selection) live in `handsontable/AGENTS.md`,
  "A trimming index map can strand the selection". Two things to keep. The follow needs the trim to
  land INSIDE the wrapped call, which `trimRows()`/`untrimRows()` guarantee with
  `batchExecution(…, true)`; a path that defers its trim is not followed. And the anchor repair
  below still owns the case the follow gives up on: the focused row itself was collapsed away, the
  core drops the selection, and `#restoreSelection()` walks to the nearest visible ancestor.
  **Undo and redo of a collapse or an expand follow too**, from UndoRedo's side: the plugin declares
  its map in `getShownRowsTrimmingMaps()`, and UndoRedo wraps the row-map restore of such a step in
  the same scope, with this plugin's `restoreState()` run first (`../undoRedo/AGENTS.md`). It cannot be done from `restoreState()`: the row maps
  are restored, and the index cache updated, before any plugin state. Without it the wrong state
  only moved: the collapse left the selection right and the undo left it on other rows.
  **The stash windows are NOT followed through the index mapper. They keep the selection by row
  OBJECT instead.** An insert, a removal and a detach rewrite the tree, so neither the
  visual nor the physical row of a selected record survives: the stash expands every parent, the
  operation shifts the selection by a number measured in that expanded space (and `alter()` counts
  a removed parent as ONE row, whatever its subtree, so a selection below a removed parent was on
  other rows even with nothing collapsed), and the re-collapse runs afterwards, for a removal a
  tick later. `stash()` therefore records the row object under every corner of every layer and the
  selection itself (`#captureSelectionRecords()`, only by the `stash()` that opens the bracket),
  and `applyStash()` ends by reading where those objects are now and handing the rows to
  `Selection#relayRows()`, which re-lays under `shift` when a row moved. Rules, each with a case
  behind it:
  - **A corner whose row is gone or collapsed away aborts the whole restore.** What the operation
    left is then the answer: removing the selected rows through the context menu keeps the
    selection at the place of the removed rows, as before. Only a layer that names records counts:
    a layer whose row extent tracks the grid hands `relayRows()` its focus row alone (its `from` and
    `to` are never read), or `null` when that row is gone, because a whole column ends on the last
    row, and removing that row cancelled the move of every other layer. Its focus still moves with
    its row: skipping the whole layer left the focus of a whole column on another row.
  - **A selection the operation stranded is put back** (`relayRows()` takes the exported
    selection). With B collapsed, removing a row above it left a selection below with nothing
    selected, though every selected row was still there: the default repair dropped it in the
    expanded state the removal passes through.
  - **A change the user or the app made in between wins**, and it is told apart by SOURCE, never by a
    time window. A removal's `applyStash()` runs in a timeout, and a listener of the operation's own
    hooks can run before the plugin's (a global hook, or any listener after a settings update
    re-registered the plugin's), so a window ending in the plugin's `afterRemoveRow` let an app's
    deselect be undone. So: a new selection (`afterSelection` with any source but `shift` and
    `refresh`) drops the recorded rows; a drop (`afterDeselect`) drops them unless its source is
    `trim` (the core's stranded repair, tagged by `Selection#deselectStranded()`) or `shift`; a focus
    move drops them, read from `afterSelectionFocusSet` AND `beforeKeyDown`, because `alter()` leaves
    the selection in progress and a focus move then fires no `afterSelectionFocusSet`; a disable
    drops them, and `#restoreSelectionRecords()` also bails while the plugin is disabled.
    `nested-rows-collapse-selection.spec.ts` ("a collapsed-state stash restore does not move the
    selection") and the `operationSelection.unit.js` cases pin each one.
  - **A dragged row move is left out.** `RowMoveController` selects the moved rows itself after
    `applyStash(false)`, so it drops the records first; a restore there only added a selection hook
    pair and a render before `afterRowMove`. A keyboard or menu move (`run()`) keeps the records: the
    restore is what puts its selection, header or cells, back on the moved rows.
  - **A stash a throw leaves open keeps its records**, as it keeps the expanded grid (a pre-existing
    state of the stash). That is harmless for the selection: the records are row OBJECTS, so a later
    restore still names the rows the user selected, and any selection change made since dropped them.
  - **A layer whose row extent tracks the grid is left to the grid-tracking repair** (`relayRows()`
    skips it), so the DEV-152 hold and grow are untouched.
  - **Do not replace this with a hook-silent `followRecordsWhile()` around the stash's expand and
    re-collapse.** That was the first cut: it broke four specs, one with `TR was expected to be
    rendered but is not` on a row removal under a whole-column selection (the restore re-pinned
    the layer onto the transient height the hold exists to keep it off), and two in the
    clear-column path.
  Pinned by `__tests__/operationSelection.unit.js` and the removal and add-child cases of
  `tests/e2e/nested-rows-toggle-selection.spec.ts`.
- **Do not assert `document.activeElement` straight after clicking the collapse button.** The nesting
  button is not focusable, so a real pointer press on it leaves focus on `<body>` even when the grid
  is working perfectly — a synthetic `dispatchEvent` does not, which makes the two disagree and a
  hand-check look green. Handsontable listens for keys on the document, so the grid still answers the
  keyboard from there; the first key press moves the selection and pulls focus back inside. Prove
  focus-related behavior with a **key press** (`page.keyboard.press`) and assert `activeElement`
  only afterwards. `tests/e2e/nested-rows-collapse-selection.spec.ts` is the reference.

## Treegrid accessibility

The grid root is `role="treegrid"` on every grid (`tableView.ts`), so this plugin only fills in the
row semantics. Six things look simpler than they are.

- **`aria-level`, `aria-posinset` and `aria-setsize` live on the `TR`; `aria-expanded` stays on the
  row header alone.** None of the three is allowed on a `rowheader`, so they go on the row
  (`HeadersUI#updateRowAttributes`, reaching the `TR` through `TH.parentElement`, written from
  `afterGetRowHeader`). The APG puts `aria-expanded` on the row OR on a cell of it; the header is the
  cell that takes the focus, and a copy on the row too would be read twice, so do not add one.
  Walkontable strips every `aria-*` from a `TH` on each paint but **never from a `TR`**, and it
  recycles `TR` elements across rows, so every write covers all three and a row the cache does not
  know clears them. The writer compares before it writes (`writeRowAttributes()`): it runs on every
  header paint, in every overlay copy, and a same-value `setAttribute()` is still a DOM mutation
  that assistive technologies re-read on each scroll. Two cleanups exist because the writer is a header hook. `disablePlugin()` walks
  `tbody tr` (`removeRenderedRowAttributes()`), not the headers, and skips it while `updatePlugin()`
  rebuilds (`#isRebuilding`): a rebuild runs on every React re-render, and stripping there made the
  next draw write every attribute back. A rebuild that stops on invalid data clears them itself.
  And `afterUpdateSettings` clears the rows once `rowHeaders` is off, because `afterGetRowHeader`
  stops firing then while the recycled `TR` elements keep what they carried - but only on a call
  whose payload names `rowHeaders`, so a grid without row headers does not walk its rows on every
  commit (all pinned in `tests/e2e/nested-rows-treegrid-a11y.spec.ts`).
  A grid without `rowHeaders` therefore gets no row attributes at all - it has no button and no
  focusable header either - and every overlay copy of a row gets identical attributes.
- **`getRowSetPosition()` counts only the siblings that no trimming map hides.** While any trimming map
  (a filter, `TrimRows`, a collapse) is active, `aria-posinset`/`aria-setsize` count the untrimmed
  siblings under the same parent, so a screen reader hears "1 of 2" for two surviving rows, not "1 of 5".
  Rows `HiddenRows` hides are not trimmed, so they still count. With nothing trimmed it returns the
  cached structural answer.
- **The sibling position comes from the flatten cache, never from `indexOf`, and it counts the
  data.** `#cacheSiblings()` records `position` and `setSize` in `nodeInfo`, counting only object
  entries (a `null` among the children is not a row). While rows are trimmed, `getRowSetPosition()`
  makes one pass per sibling list and keeps the untrimmed positions in `#reachableSiblings`, so the
  per-row read during a render is O(1) after that pass. The cache is dropped by
  `invalidateSetPositions()`, which the plugin calls from the row index mapper's `cacheUpdated` local
  hook (`#onRowIndexCacheUpdated`, added in `enablePlugin()`, removed in `disablePlugin()`; the removal
  is pinned in `__tests__/filtering.unit.js`) and `rewriteCache()` calls on a tree
  change. NestedRows never names the Filters plugin. An `indexOf` over a 10k-row top level, per
  rendered row, per overlay copy, is millions of comparisons per scroll. Pinned in
  `__tests__/data/dataManager.unit.js` and `tests/e2e/nested-rows-treegrid-a11y.spec.ts`.
- **Only user gestures announce.** `toggleParentByUser()` (the button, <kbd>Enter</kbd>, the <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+arrow
  and <kbd>Shift</kbd>+<kbd>Alt</kbd>+arrow chords)
  wraps the choke point and announces through the shared announcer's POLITE region
  (`announce(message, 'polite')`). Both regions are created in `install()`: some screen readers ignore
  the first update of a live region added to the page a moment earlier, so a region made on the first
  announcement could swallow it. They live in the portal of the first grid that installed them, and
  `Core#destroy()` removes that portal, so `uninstall(rootPortalElement)` moves them into a remaining
  grid's portal; without that, a second grid's announcements went into a detached node. The public methods stay silent on purpose: an app
  driving them knows what it changed, and `collapseAll()` would queue one message per parent. The
  `ariaTags: false` grid announces nothing. The row is named by the TEXT its rendered header shows
  (`getCell(row, -1)` and its `.rowHeader` span), never by `getRowHeader()`: a header configured as
  HTML came back with its markup, and the screen reader read the tags aloud. "expanded rows shown" is a delta of
  `rowIndexMapper.getRenderableIndexesLength()`, not of `countRows()`: a row `HiddenRows` hides keeps
  its visual index, so `countRows()` announced it as shown. The phrase avoids a plural
  ("expanded rows shown: [count]" - an earlier "rows shown" read as the total of visible rows) because the phrase formatters cannot pluralize and substitute in one call -
  `pluralize` needs an integer argument, `substitute` an object, and `getTranslatedPhrase()` passes
  the same one to both.
- **The tree keys are <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+arrows on a row header, never the plain arrows.**
  The plain arrows navigate the selection everywhere in the grid, and taking them over on the header
  changed what <kbd>→</kbd> did on a collapsed parent. The WAI-ARIA treegrid pattern's cell-focus mode
  leaves the arrows to navigation and makes <kbd>Enter</kbd> the toggle, which is what the plain keys
  do here. <kbd>Alt</kbd>+arrows, the other common choice among data grids, was rejected because
  <kbd>Alt</kbd>+<kbd>←</kbd> is the browser's Back on Windows and Linux. The chord is the same one the
  grid uses to jump to the row's edge (`Control/Meta`, so <kbd>Cmd</kbd> on macOS), so no further
  native shortcut is claimed, and it is the reason these chords cannot work from a cell: there the
  jump has to win. The chords that do work from a cell are <kbd>Shift</kbd>+<kbd>Alt</kbd>+arrows, below.
- **On a row header the chord never falls through to the jump.** `runOnlyIf` asks only whether a row
  header holds the focus, so the group claims the chord there even when `#getTreeArrowCommand()`
  returns `null` (an expanded parent's or a leaf's inline-end chord, a top-level row's inline-start
  chord), and the key then does nothing. A fall-through made the same chord expand one row and jump
  to the last cell on the next, which is the ambiguity the product wanted gone: on a tree row's
  header, Ctrl/Cmd+arrows are tree keys only. Inline end is `ArrowRight` in LTR and `ArrowLeft` in
  RTL (`hot.isRtl()`). The
  walk to a parent declines when the parent is not RENDERED: `toVisualRow()` catches a trimmed
  parent, but a parent `HiddenRows` hides keeps its visual index, and `selectCell()` there parked the
  focus on an invisible header, after which every treegrid key stopped answering. The keys act only on
  a focused row header (`navigableHeaders`), like <kbd>Enter</kbd>. A click on the header counts:
  it selects the whole row, so the range runs to the last column and `isSingle()` is false, which
  is why `#getFocusedRowHeaderRow()` asks for a range of that one row instead. A selection of
  several rows still declines, as `__tests__/keyboardShortcuts.spec.js` pins for <kbd>Enter</kbd>. None of them acts while an
  overlay covers the grid body (`isGridBodyCovered()` in `#getFocusedRowHeader()`). The chords still
  CLAIM the key there: their `runOnlyIf` reads `#getFocusedRowHeaderRow()`, which skips the covered
  check, and the callback gets `null` from `#getTreeArrowCommand()`. Gating `runOnlyIf` on the
  covered check let the chord fall through to the jump, which moved the selection onto a covered
  cell and fired `afterSelection` before `keepCoveredCellsUnselectable` put it back. <kbd>Enter</kbd>
  keeps the covered check in its `runOnlyIf`. Not
  `canAccessCellContent()`: that also asks for rendered cells, and with every column hidden it took
  <kbd>Enter</kbd> on a still-visible row header away, which worked before.
- **They sit before `GRID_GROUP`.** `Context#addShortcut()` inserts a `'before'` shortcut next to the first entry of
  the anchor group, in front of the `'before'` entries already placed there, so the chord stays ahead of the
  grid's jump even when a host shortcut shares the key. The newest shortcut next to a group runs first, for
  `'before'` and `'after'` alike. The one `'before'` pair whose order mattered, CollapsibleColumns against the
  sorting plugins on <kbd>Enter</kbd>, is settled in `../collapsibleColumns/AGENTS.md`. A rebuild
  (`updateSettings({ nestedRows })`) unregisters and re-registers the chords, which
  `tests/e2e/nested-rows-treegrid-a11y.spec.ts` pins.
- **<kbd>Shift</kbd>+<kbd>Alt</kbd>+arrows are the tree keys that work from a cell.** A row header
  takes the focus only with `navigableHeaders` on, which is off by default, so <kbd>Enter</kbd> and the
  <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> chords left the tree mouse-only on a default grid.
  <kbd>Shift</kbd>+<kbd>Alt</kbd>+<kbd>ArrowRight</kbd> (inline end) expands the highlighted row when it is
  a collapsed parent. <kbd>Shift</kbd>+<kbd>Alt</kbd>+<kbd>ArrowLeft</kbd> (inline start) collapses an
  expanded parent, and otherwise moves the selection to the parent row **in the same column** (from a
  row header: to the parent's header). Both chords share `#getTreeArrowCommand(key, visualRow, column)`
  with the <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> chords, so the RTL mirror and the "parent not rendered, do
  nothing" guard are one piece of code; the two differ only in the target (`#getTreeKeyTarget()` accepts
  the highlight on a data cell or a row header, `#getFocusedRowHeader()` the header alone) and in the
  column the walk keeps. The family is the one DropdownMenu already uses to open its menu from a cell
  (<kbd>Shift</kbd>+<kbd>Alt</kbd>+<kbd>ArrowDown</kbd>), and CollapsibleColumns takes
  <kbd>Shift</kbd>+<kbd>Alt</kbd>+<kbd>ArrowUp</kbd>, so the four arrows of the chord never clash.
  `runOnlyIf` asks for ONE selection range (`getSelectedRange().length === 1`, as the CollapsibleColumns
  key does: with several Ctrl/Cmd+click ranges the walk's `selectCell()` would drop the others, so the
  key is not claimed), for a selection of ONE row (the active range's `from.row` and `to.row` equal the
  highlight's, so a whole row selected by its header counts and a range over several rows does not) and
  for a grid body nothing covers (`isGridBodyCovered()`); when it applies the callback returns `false`
  whether or not the row had anything to do. They go through `toggleParentByUser()`, so they announce.
  <kbd>Enter</kbd> and the <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> chords on a header are unchanged. Pinned by
  `tests/e2e/nested-rows-tree-keys-a11y.spec.ts`.
- **`aria-expanded` stays on the row header and the `+`/`-` icon stays `aria-hidden`; do not turn the
  icon into a button.** With `navigableHeaders` the header is the focusable control that carries the
  state, and a `button` inside it would nest one interactive element in another (two stops, two names
  for one action). Without `navigableHeaders` nothing in the header takes the focus, which is what the
  <kbd>Shift</kbd>+<kbd>Alt</kbd> chords are for.
- **The level of a row is described on the highlighted cell, because no screen reader reads it from a
  cell, and a live message replaces the cell on VoiceOver.** `aria-level`, `aria-posinset` and
  `aria-setsize` sit on the `TR`, and the tested readers speak none of them while the focus is on a
  cell of the row. `#onHighlightChange` (`afterSelection` and `afterSelectionFocusSet`, one
  arrow-function field for both) therefore adds "Level 2, 1 of 3", with ", expanded" or ", collapsed"
  for a parent (three whole phrases, `NESTED_ROWS_ANNOUNCEMENT_LEVEL*`, never a concatenation, so a
  translation can order them), to the description of the cell the active highlight reached
  (`CELL_DESCRIPTION_RANK.ROW_LEVEL`, `utils/cellDescription/AGENTS.md`). The first version sent a
  polite live message instead, and on VoiceOver it replaced the cell's own announcement in 4 of 6 audit
  steps of the first weekly audit (the user heard the level and not the cell; a second run lost 2 of 6,
  a race), where NVDA read both. A delay would keep the race. The numbers come from
  `DataManager#getRowTreePosition()`, the same call `HeadersUI#updateRowAttributes()` writes the
  attributes from, so the spoken position and the attributes cannot disagree (a filter recounts both).
  Rules:
  - **Only the highlighted cell carries it (`#levelCell`, physical coordinates), and the text is read
    when it is written** (`#getRowLevelText()`), so a toggle or a filter that changed the numbers is
    spoken as they are on the next paint. A part on every cell of a nested row was rejected: it re-reads
    the level on every column move, and `posinset` changes without the cell's value changing.
  - **The level is a description of its own, in ONE hidden element per grid whose text is rewritten in
    place** (`getLevelElementId()` in `utils/cellDescription/cellDescription.ts`), never an element per
    text: walking a long sibling list would leave one hidden element per row visited in the grid root.
  - **A selection change draws with a fast draw, which runs no cell renderer, so the description is
    written onto the rendered elements directly** (`#writeLevelDescription()`, which calls
    `redescribeRenderedCell()` on the master cell and on the overlay copy, from the hook that runs
    BEFORE the render and the focus move). `#onAfterRenderer` adds the same part when a cell is painted,
    which covers a cell that is not drawn yet (the selection scrolls to it) and every later repaint.
    **Do not ask for a full render instead** (`forceFullRender`, or `hot.render()`): it re-measures the
    visible rows and columns (AutoRowSize, AutoColumnSize) on every row move, clears the cell meta memo,
    and makes `beforeRender` and `afterRender` report `isForced: true`, which their documentation says
    is `false` when the selection moves. `tests/e2e/nested-rows-tree-keys-a11y.spec.ts` counts forced
    renders, and reads the description at the `focusin` event, so a description added after the focus
    fails it.
  - **A row header has no description, so a highlight on one still gets the live message**
    (`#announceRowLevel()`). The row header focus and the toggle messages are the remaining uses of
    `announce()` for a level. The header case was not part of the audit's VoiceOver finding, and the
    recording run of this change decides whether it needs a fix of its own.
  - `toggleParentByUser()` takes the description off after a toggle that changed something, because the
    row's state changed. A toggle that did nothing, or that a hook vetoed, leaves it. A public
    `collapseParent()` or `expandParent()` repaints the cell through the row mapper, and the paint reads
    the text again.
  - It fires when the highlight's **record** changed, or when it stepped from the row's header into one
    of its cells. A move between the cells of one row, and a step from a cell back onto its header, are
    silent. A move onto another row's header announces too.
  - The previous position is kept as a PHYSICAL row (`#lastHighlight`), not a visual one: a collapse
    above the highlight shifts its visual index without the user moving, and a visual comparison read
    that as a new row on the next left/right move.
  - **Any selection change while `hot.isListening()` announces, not only a key or a pointer.** The
    selection source would be the clean test, and it is not complete: the arrow and Tab commands mark
    `keyboard` and the pointer marks `mouse`, but Enter after an edit (`EditorManager`) and
    `closeAndSaveByArrowKeys` move the highlight under `unknown`, the same source as `selectCell()`. So
    the gate is `isListening()` plus a short deny list of the sources that only re-lay an existing
    selection (`shift`, `refresh`, `loadData`, `updateData`, `deselect`). An application calling
    `selectCell()` on a grid the user works in is therefore announced; on a grid that does not listen
    it is not, and `selectCell()` starts listening only AFTER the selection is laid, so the first API
    selection of an idle grid is silent.
  - **One gesture, one message.** `toggleParentByUser()` raises `#isUserToggleRunning` around the
    choke point: a collapse that strands the selection re-selects the collapsed parent (the stranded-selection
    guard), and without the flag that move added a level message on top of "Collapsed row 1". The
    highlight is still recorded while the flag is up. `announce()` keeps one pending write per region:
    a second call within its 100 ms replaces the first message, which is never written.
  - **The stranded-selection restore never announces, whoever collapsed.** A public `collapseParent()`
    or `collapseAll()` on a grid that listens re-selects the parent the same way, outside
    `toggleParentByUser()`, and that announced the parent's level although the public methods do not
    announce. `CollapsingUI#isRestoringSelection()` answers `true` for the length of that
    `selectCell()`, and `#shouldAnnounceRowLevel()` reads it. It is a flag, not a selection source:
    marking the restore `shift` would also stop the viewport from scrolling to the parent
    (`ignoreScrollSources` in `core.ts`) and skip the editor close that every selection move makes.
  - `afterDeselect` forgets the position and takes the description off the cell, so selecting the same
    row again describes it.
  - `ariaTags: false` announces nothing, and `updatePlugin()` keeps `#lastHighlight` (a plugin field,
    not a `HeadersUI` one), so a React re-render does not repeat the level of the row the user is on.

## How it interacts with the rest of the grid

- **Pagination** declares a hard conflict against `nestedRows`
  (`registerConflict` in `pagination.ts`). It is the only machine-enforced incompatibility; the
  sorting and filtering limitations in the guide are prose only.
- **MergeCells** detects a collapse by watching the row trimming map, because no hook existed when it
  was written. The new hooks are a better signal — worth migrating.
- **Filters keep the tree whole (DEV-512).** The plugin listens to the public
  `modifyFiltersMatchedRows` hook and returns `DataManager#getRowsToKeepForMatches()`: every
  matching row, all its ancestors, and its whole subtree (a matching parent keeps every descendant,
  matching or not). **A row in the hook's second argument (`blankMatchedRows`: every conditioned
  column reads empty) keeps its ancestors but never its subtree.** Parents often hold empty cells,
  so with "(Blank cells)" checked in a by-value list every parent matched and pulled back each child
  the user had just unchecked; a parent matching a real value still keeps its subtree. The walk
  reads the flatten cache (descendants = the following rows deeper than the match), never the live
  `__children`, for the same drift reason as `#collectDescendants()`. Filters calls the hook once
  per pass on the final match set, so a row another column rejects stays out unless it is an
  ancestor or descendant of a row that matched every column. Kept ancestors carry no special class
  or announcement. A collapse still folds kept rows (Filters' trim and the collapse trim combine),
  so a filtered `collapseAll()` shows the kept top-level parents. (The `filterData` hook is NOT
  filtering: it is the row-removal splice, named after `DataMap#filterData`.)
- **ManualRowMove hands the move over, after `beforeRowMove`.** `ManualRowMove#moveRows()` runs the hook, and when no
  listener returned `false` it calls `NestedRows#moveRows()` (`@private`), which has `RowMoveController#makeMove()`
  restructure `__children` and then fires `afterRowMove` by hand. So a nested-rows move is a source-data change, not an
  index permutation: `IndexesSequence` is untouched, and only trimming makes visual and physical order diverge. Never
  make the move inside a `beforeRowMove` listener again: a veto from a later listener came too late, and a veto from an
  earlier one arrived as `rows === false` and threw. `moveRows()` and `dragRows()` still answer `false` for a made
  nested move, because the mouse-up handler of ManualRowMove would select by the wrong indexes on `true`. Pinned by
  `__tests__/moveVeto.unit.js`.
- **`afterRowMove` listeners that keep a copy of the rows read `getReportedMoves()`.** The hook's visual final index does
  not name the physical place of a row once trimmed rows sit between the visible ones, and an `Escape` can put rows
  back at places that are not adjacent. The controller keeps the single physical moves (`utils/singleRowMoves.ts`) only
  while the hook runs, and answers `null` otherwise. Formulas moves the rows of the engine by them.
- **The keyboard move and the menu items use the same controller** (`getTreeMoves()`, the `TreeMoves` contract in
  `../../utils/manualMove/keyboardMove.ts`). `run()` makes one step through the normal `dragRows()` path, so the
  hooks, the cell meta, the row heights and the collapsed parents follow as they do for a drag. `captureOrigin()`
  keeps the tree shape for `Escape`, as plain data, because `updatePlugin()` replaces the controller and the data manager; when rows were added or removed since, or the data was replaced
  (`DataManager#canRestoreShape()`), the rows go back by their index instead, so no row is lost. Pinned by
  `__tests__/treeMoves.unit.js` and the `nested rows` block of `tests/e2e/manual-move-keyboard.spec.ts`.
- **A move and a detach take the state kept by row index along** (`DataManager#captureRowState()`): the trimmed and hidden
  flags, and every value map (ManualRowResize heights, RowSelection checks, EditableHeaders labels, BindRowsWithHeaders
  numbers, generated row ids, declared row heights, an application's own value map). The maps hold physical indexes, and the
  tree is rewritten under fixed indexes, so the values are carried by row object. They are copied when captured, because
  a detach fires hooks before the restore. Left out: the plugin's own `collapsedRowsMap` (the stash owns it), derived
  maps (`isDerivedIndexMap()`), and the `IndexesSequence` and `LinkedPhysicalIndexToValueMap` maps, whose `getValues()`
  does not list one value per row: read by row index, a linked map lost its entries. The moves are applied on top of the
  map's current values, so what a listener wrote during a detach for a row that stays is kept. Only the maps
  whose values change are written, in one `_batchExecutionWithoutHooks()`: it is bookkeeping of the move, not a batch
  the application asked for, and it flushes at once because the cell meta is written by visual index right after it. A
  `trimRows` array that is sent again after a move trims by the physical indexes it lists, so it trims the rows that are
  there now. Pinned by `__tests__/rowStateMoves.unit.js`.
- **An undo or redo of a move carries the same state** (`restoreSourceStructure()`), for the maps the step did not
  record, such as a row checked after the move. UndoRedo restores the shape first and then writes back the maps the step
  changed. So checks made after a move are lost by its undo when the move itself changed the selection map, as with the
  undo of a row removal.
- **A row never lands under a parent that nobody sees.** Between two visible rows there can be trimmed or hidden ones,
  and the raw drop place takes the parent of the last of them. `#resolveDrop()` puts the rows right behind the visible
  row above instead, for a drag and a step alike, and refuses the drop when no visible row is above. The two differ on a
  collapsed parent: a drag can drop into one, a step skips it (`#isOnlyCollapsed()`). When
  the collapsed rows end with a left-out parent, the place walks back until it names the collapsed parent. TrimRows can trim a parent and
  leave its children (Filters keeps every ancestor of a match): a row still moves among those children, and
  `getPosition()` then names no parent. A row HiddenRows hides keeps its visual index, so `getDropIndex()` (called by
  `ManualRowMove#dragRows()`) and `getStepDropIndex()` move the drop index in front of the hidden rows, or the final
  index, the hook arguments and the selection would be off by their number. Neither applies while `Escape` puts a
  recorded shape back. Pinned by `__tests__/dropPlace.unit.js`.
- **A moved row's cell meta in a trimmed column is written by physical index, with its own journal entry**
  (`#writeTrimmedCellsMeta()`). No plugin trims columns, but an app can with an index map. Such a column has no visual
  index, and `setCellMetaObject()` would write to another column.
- **The moved rows' cell meta is written back only where it was taken out.** A row can change its parent and keep its
  index. Its meta is in place then, and a write of it is recorded for the undo, which removes it
  (`SingleRowMoveStep#finalRow`).
- **The shape version is unique across the managers** (`lastShapeVersion` in `data/dataManager.ts`). `updatePlugin()`
  builds a new manager, and a counter that started over could match the version of an older shape, so the undo of a
  move kept the tree as it was.
- **`updatePlugin()` rebuilds a grid with collapsed parents in one update of the row index** (`#rebuild()` inside
  `_batchExecutionWithoutHooks()`). The rebuild expands every parent and collapses it again. Seen from outside, a
  selection right below a collapsed parent was on one of its children for a moment, and the collapse dropped it: a
  React render then cleared the selection and ended a keyboard move. With no collapsed parent it runs outside the
  batch: a stash can be open then, and the selection grow it holds needs the live index. So `updateSettings()` with a
  collapsed parent fires `afterRowSequenceCacheUpdate` once, where it fired three times. A move fires it once more when
  rows are trimmed or hidden, for the flags it takes along. Pinned by `__tests__/treeMoves.unit.js`.
- **A drag can drop a row into a parent inside a collapsed parent**, which has no visual index. `selectCells()` goes
  up to the closest parent that is shown. With a `null` row it threw after the move was made.
- **`DataManager#moveRow()` counts the source, never the grid.** Its drop index is physical. Compared with
  `hot.countRows()`, a drop in the middle of the grid read as a drop after the last row as soon as another plugin
  trimmed that many rows, and the row landed past its target.
- **A move and a detach keep the collapsed parents by row object** (`CollapsingUI#keepStashedParentsWhile()`, and
  `captureStashedParents()` between the two hooks of a detach, pinned by `detachCollapsed.unit.js`), never by shifting
  their indexes. The index arithmetic this replaced expanded a collapsed parent when a sibling was moved in front of
  it.
- **UndoRedo keeps the tree shape by reference, and the rows' values in its journal.**
  `captureSourceStructure()` returns `DataManager#captureShape()`: the top-level rows and every row's
  `__children` list, as references to the row objects themselves (copy-on-change, keyed by
  `#shapeVersion`, which `rewriteCache()` changes). Never deep-clone the tree for it: a clone taken
  before an edit brings the edited cell's old value back on an unrelated undo. `restoreShape()`
  refills the host's own arrays in place and deletes a `__children` key a row did not have. The
  collapsed parents travel in `captureState()`; the trimming map in the index-map snapshot.
  Five things ride along:
  - **Every hand-built tree operation runs in an operation** - `addChild`, `addChildAtIndex`
    (`insert_row`) and `detachFromParent` (`nested_rows_detach`) - so each is one undo step.
  - **A collapse or expand is a `collapse_rows` / `expand_rows` step, whichever entry point it
    came through.** The choke point opens the operation for a hooked change, and
    `CollapsingUI#collapseChildren`, `expandChildren` and the two `...MultipleChildren` methods
    open it for a direct call (the docs taught `collapseChildren()` for years). Internal callers -
    the stash and the choke point itself - call the private bodies instead, so a hook-silent
    replay and a stash toggle stay unrecorded. Route a new internal caller the same way.
  - **The hand-built insert journals itself as a row insertion** (`shiftCellsMeta()` records
    `insertRows`), so an undo reports the row it takes away through `beforeRemoveRow`/`afterRemoveRow`.
    `moveCellsMeta()` records its meta shifts as `metaRows` entries.
  - **A restore of a reshaped source asks `beforeCreateRow`/`beforeRemoveRow` itself** (with the
    `UndoRedo.*` source), because the rows do not come back through `alter()`. A veto leaves the step
    on its stack. A detach only moves rows, so its undo and redo ask neither hook - `beforeUndo` and
    `beforeRedo` are its only vetoes. A step whose shape this plugin recorded is refused outright once the plugin is
    disabled. Tests that assert the nested source tree must use `dataManager.getRawSourceData()`,
    because the public `getSourceData()` path is intentionally flattened by `modifyRowData`.
  - **A row removal while a parent is collapsed settles one macrotask later.** `#onAfterRemoveRow`
    re-applies the collapsed-rows stash in a `setTimeout`, so it takes a hold (`scope.hold()`) and
    runs the re-collapse in `hold.resume()`: the re-collapse joins the removal's step instead of
    becoming a step of its own. The hold is taken only when `lastCollapsedRows` is not empty (or
    while recording is suppressed), so a removal with nothing collapsed still settles at once and the
    same-tick `alter(); undo()` specs are unchanged. An `undo()` in the same tick as a removal that
    did hold does nothing until the step settles - the pending structural gate in
    `../undoRedo/AGENTS.md`.
- **AutoRowHeaderSize already subsumes `HeadersUI#updateRowHeaderWidth()` — never measure labels
  here.** That method derives a width from the nesting depth alone
  (`Math.max(50, padding * 2 + 10 * levelCount + 25)`, exactly 61px on a two-level tree in
  `ht-theme-main`) and never looks at the label, so a ~40px custom `rowHeaders` label is clipped
  (DEV-64). AutoRowHeaderSize measures the header **as rendered**, decoration included: it runs the
  renderers from `afterGetRowHeaderRenderers` into a `GhostTable`, and the grid's own one
  (`appendRowHeader`, `tableView.ts:2196`) fires `afterGetRowHeader`, which is where
  `appendLevelIndicators` adds the spacers and the button. Measured: toggling nesting alone moves it
  66px -> 104px, and 133px -> 170px with longer labels — a constant ~38px, this plugin's decoration.
  The 61px floor therefore never wins once that plugin is on. So the formula is a deliberately crude
  **fallback for the no-AutoRowHeaderSize case**; teaching it to measure text would duplicate a whole
  sampler and would still disagree with a plain grid, which is fixed-width by default too. If it is
  ever changed to *add* decoration room on top of the incoming width instead of `Math.max`-ing a
  floor, gate that on `this.hot.getPlugin('autoRowHeaderSize')?.isEnabled()` (the pattern
  `manualRowResize.ts:876` uses for `autoRowSize`) or the 38px is counted twice. Users escape with
  `rowHeaderWidth` (works back to 16.2, because the floor is a `Math.max`) or `autoRowHeaderSize: true`.

## Tests

| Location | Covers |
|---|---|
| `__tests__/ui/collapsing.spec.js` | The public API, the four hooks, and collapsed-state integrity |
| `__tests__/data/dataManager.spec.js` | Every DataManager method, including stale-object safety |
| `__tests__/keyboardShortcuts.spec.js` | <kbd>Enter</kbd> on a row header |
| `__tests__/integration/manualRowMove.spec.js` | The richest file — moves into and around collapsed parents |
| `__tests__/nestedRows.types.ts` | Type coverage for the public surface |
| `__tests__/data/dataManager.unit.js` | The tree-path helpers, including the round trip across a data swap |
| `tests/e2e/nested-rows-api.spec.ts` | Playwright: hooks, cancelling, and post-`loadData` safety |
| `tests/e2e/nested-rows-update-data.spec.ts` | Playwright: collapsed parents across `updateData` / `loadData` |
| `tests/e2e/nested-rows-runtime-enable.spec.ts` | Playwright: the plugin switched on and off with `updateSettings()`, including the header cleanup on disable (frozen-row copies, an inner grid in a cell left alone) and a `loadData()` with invalid data while it is on |
| `tests/e2e/nested-rows-remove-parent.spec.ts` | Playwright: removing a parent takes its whole subtree, on a **four-level** tree |
| `tests/e2e/nested-rows-undo.spec.ts` | Playwright: undo restores a removed parent and its descendants |
| `__tests__/insertBelowLastRow.unit.js` | Which inserts below the last row join the last row's parent and which stay top-level, including hidden last rows (DEV-139) |
| `tests/e2e/nested-rows-autofill.spec.ts` | Playwright: the fill handle dragged past the last row adds children to the dragged row's parent, undo, and a collapsed top-level parent |
| `tests/e2e/nested-rows-toggle-selection.spec.ts` | Playwright: the selection stays on its rows across a collapse or an expand (row-header ranges, separate rows, cell ranges, the hooks, the API, a batch, a blocked expand) |
| `__tests__/toggleSelection.unit.js` | The same follow through the public API, and the paths that must NOT follow: a hook-silent replay and another plugin's trim (DEV-509) |
| `__tests__/operationSelection.unit.js` | The selection stays on its rows across a row removal, an added child and a detach, with and without a collapsed parent; a removed selected row, a selection changed in between and a whole column keep their own rules (DEV-509) |
| `tests/e2e/nested-rows-collapse-selection.spec.ts` | Playwright: where the selection lands when a collapse trims the row holding it |
| `tests/e2e/nested-rows-treegrid-a11y.spec.ts` | Playwright: the treegrid row attributes on a three-level tree (also across `TR` recycling, a data replacement, and the plugin switched off), the <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+arrow chords and <kbd>Enter</kbd> on a row header (LTR and RTL, never the grid's jump there, Enter with every column hidden), plain arrows left to navigation, the cleanup when `rowHeaders` is switched off, the HiddenRows cases (a hidden parent, rendered-row counting), and the polite announcements (gestures only, never the API or an `ariaTags: false` grid; named by the header's rendered text, HTML included) |
| `tests/e2e/nested-rows-tree-keys-a11y.spec.ts` | Playwright (Chromium, Firefox, WebKit): the <kbd>Shift</kbd>+<kbd>Alt</kbd>+arrow chords from a data cell with `navigableHeaders` off and from a row header with it on, the walk from a child to its parent in the same column, the RTL mirror, a multi-row selection and a covered body left alone, and the level announcement (another row, a collapsed parent, silence between the cells of one row, header into cell, one message per toggle, a grid that does not listen, `ariaTags: false`) |
| `__tests__/moveVeto.unit.js` | `false` from a `beforeRowMove` listener registered before or after the plugin stops a drag and a step, also with Formulas and MergeCells |
| `__tests__/detachCollapsed.unit.js` | The same parents stay collapsed across a detach, an undo, and a redo |
| `__tests__/dropPlace.unit.js` | Where a drag and a step land next to trimmed, hidden, and collapsed rows, with the hook arguments and the selection |
| `__tests__/rowStateMoves.unit.js` | Heights, checks, labels, ids, and flags stay on their records across a move, a detach, an insert next to a child, an undo, and a redo |
| `tests/e2e/nested-rows-move-state.spec.ts` | Playwright: the same three contracts through the mouse, the keyboard, and the context menu |
| `__tests__/treeMoves.unit.js` | Where a keyboard or menu move may put a row, a made move against a refused one, the way back of `Escape` (tree, cell meta, row heights), collapsed parents staying collapsed, and trimmed or hidden rows and cell meta staying on their rows |
| `__tests__/data/dataManager.unit.js` (`getRowTreePosition`) | The level, position and set size the row attributes and the level announcement share |
| `__tests__/filtering.unit.js` | Filtering keeps ancestors and subtrees, widens once per pass, survives collapse/undo, and the hook's normalization on a plain grid (DEV-512) |
| `tests/e2e/filters-nested-rows.spec.ts` | Playwright: the Filter by value list of a nested grid, and the parent chain and subtree a filter keeps |
| `tests/e2e/nested-rows-clear-column.spec.ts` | Playwright: "Clear column" reaches the rows of collapsed parents, keeps the collapse and the selection, undoes in one step (Formulas included, with a listener removing rows mid-clear, and when every visible cell is read-only), survives a validator and a listener that removes rows, keeps the caller's range, enables the item when only hidden cells are editable, works through `executeCommand()` before any open, and leaves a user callback and TrimRows alone |

Physical layouts of the shared fixtures, which the specs depend on:

- `getSimplerNestedData()` — 18 rows, three top-level parents at physical **0, 6, 12**, five leaf
  children each.
- `getMoreComplexNestedData()` — 13 rows, parents at physical **0** (level 0), **3** (level 1),
  **4** (level 2), **8** (level 0), **10** (level 1).

Getting these wrong is the most common reason a new spec here fails; check the layout before assuming
the code is broken. Remember too that collapsing shifts visual indexes, so a physical row is only
equal to its visual row while nothing above it is trimmed.

Other suites reach into this plugin's internals: `columnSummary.spec.js` and the `formulas` specs call
`collapsingUI` directly. Keep those members working.

## Docs coupling

- The API reference page is generated from the JSDoc in this folder, and `@private` members are
  dropped. A public method with a thin doc block ships a thin docs page.
- The guide is `docs/content/guides/rows/row-parent-child/`. Its examples must use the public API —
  they called `collapsingUI.collapseChildren()` for years, which is how customers learned to do the
  same.

## Deliberate non-goals

- No method collapses or expands more than one parent per call. Callers loop inside
  `hot.batchExecution()`.
- No `getChildren()`. Children can be trimmed, so it would have to return physical indexes for little
  gain; `__children` is already reachable through `getSourceDataAtRow()`.
