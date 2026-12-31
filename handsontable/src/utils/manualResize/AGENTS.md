# manualResize — the drag gesture and helpers shared by the two manual resize plugins

This is **not a plugin**, which is why it sits under `src/utils/` and not under `src/plugins/`. It has no
`index.ts`, no `PLUGIN_KEY`, no `PLUGIN_PRIORITY` and no lifecycle, nothing registers it, and the packaging
allowlist (`./plugins/*/index.*` in `package.json`) cannot reach it. `src/utils/ghostTable.ts` is the same
shape: a class several plugins build and own. **Do not move it back into `src/plugins/`.** It holds what
`../../plugins/manualRowResize/` and `../../plugins/manualColumnResize/` share:

- `resizeGesture.ts` — `ResizeGesture`: the resize handle, the guide, the drag and double-click state, and
  the resize hooks a drag fires.
- `axis.ts` — `ROW_RESIZE_AXIS` and `COLUMN_RESIZE_AXIS`, which tell the gesture which axis it resizes.
- `utils.ts` — the size-option rules and the pointer math.

Read this before touching either resize plugin. The two plugins used to carry the whole gesture twice, with a
note in each file to keep them in sync by hand; there is now one copy, here.

## The handle on a frozen edge

`#getFrozenEdge` decides, and `#setupHandlePosition` toggles, `ht-resize-handle--freeze-before` on the handle when the edge it sits on is where the first frozen rows or columns end, and `ht-resize-handle--freeze-after` when it is where the last ones start. All four counts are the DRAWN ones (`TableView#countFixedRowsTop()`, `countFixedColumnsStart()`, `countFixedRowsBottom()`, `countFixedColumnsEnd()`), never the settings: with `limitFixedToViewport` the grid can draw fewer tracks than are configured, and the freeze bar sits on the drawn line, so a mark from the configured count would offset the handle at a column with no bar and leave the one on the bar overlapped. The edge is counted in visual tracks before it: the index plus one, or the index itself for a header anchored at the inline end. The marks only describe the grid and draw nothing: the FreezeBar stylesheet uses them to keep the pills clear of its bar (`../../plugins/freezeBar/AGENTS.md`). Keep them free of any plugin check, so the gesture never has to know which plugin draws on the edge.

## What the gesture owns, and what the plugins own

`ResizeGesture` owns everything about the drag: attaching and detaching the handle and guide, the press,
double-click and autoresize state, the pointer math, the #6926 detached-`event.target` workaround, the
`mouseover` that fires right after `contextmenu`, and firing `before*Resize` / `after*Resize`.

Each plugin owns its sizes: the index map, every public size accessor, `SETTING_KEYS` and the
`updatePlugin()` rules below, the `#onMapInit` replay, and its `modifyRowHeight` / `modifyColWidth` hook. The
row plugin also keeps `getLastDesiredRowHeight()`, and the column plugin keeps its stretching hooks.

**The seam runs both ways.** Facts flow in through the axis descriptor. Calls flow out through the owner the
plugin passes in: `isActive()`, `clampSize()` and `setManualSize()`. The last two are the plugin's
**private** bodies (`#clampSize`, `#setManualSize`), not the public `setManualSize()`: the public method opens
an undo step of its own, and the gesture records its own step. The gesture still never writes a size map
itself, and `setManualSize()` clamps through `clampSize()`, so the clamping rules (the theme-derived column floor,
the theme's default row height) stay in one place.

## One press, one undo step - and nothing stored before the release

A drag stores **no size until the `mouseup`**. `#onMouseMove` only tracks the pointer: it sets `#currentSize`
(which positions the handle and the guide) and `#newSize = clampSize(#currentSize)`, and writes nothing.
UndoRedo reads a step's "before" state at settle time, from the state the previous step ended in. So a step
that settles during the drag - a `setDataAtCell()` made while the button is down - recorded the half-dragged
size as its own "after", the drag's undo then went back only to that size, and undoing the edit moved the
width. `tests/e2e/undo-plugin-state.spec.ts` pins it ("an edit made while a column resize is dragged...").

- **`#onMouseUp` stores the size first, then runs the hooks.** Every selected index gets `setManualSize()`
  with the dragged size, then `before*Resize` / `after*Resize` fire per index as before: `false` puts the
  start size back, a number is stored instead. The order matters for rows: `ROW_RESIZE_AXIS#getHookSize`
  reports `max(dragged, wtTable.getRowHeight())`, and that height is read back from the size map (every
  write clears the row-height cache). Firing the hooks before the write reports the old height, and a
  manually tall row could no longer be reported smaller.
- **Two start sizes, two spaces.** `#startRenderedSize` is what the header rendered at, and the handle and the guide
  (and `#currentSize`, the pointer's rendered size) live there, including the anchored `2 * start - current` math.
  `#startSize` is the size the owner stores: the rendered size minus `owner.getRenderedOverhead(index)`, which is
  what something else adds on every render (the hidden-column indicator's 15px). `#newSize`, the hook sizes, what
  the release stores and the "did it move?" tests all use the stored space, and `mousemove` clamps
  `#currentSize - #startOverhead`. An owner without the optional method has an overhead of 0 and both are equal. A multi-selection stores one size
  for every column, measured from the dragged one, so a selected column without the overhead renders narrower or wider
  than the dragged one by it.
  Starting a drag from the rendered size stored the overhead into the size, so the column ended up wider than the
  drag by it, and by it again on every further drag.
- **`#newSize` is still updated on every mousemove**, even though nothing is stored: the double-click timer's
  "still hold or drag?" test (`#newSize === #startSize`) and the release's "did it move?" test read it.
- **The press holds the step** (`#openStep()` on `mousedown`, `#closeStep()` on `mouseup`), so the autosize a
  held second press runs and the size its release stores are one step. **Three more places close it:** a
  fresh `mousedown` (a step still held there was left by a drag whose `mouseup` never arrived), `detach()`,
  and the context menu. After a `detach()` in the middle of a drag - the `disablePlugin(); enablePlugin();`
  cycle of a wrapper re-render - the `mouseup` records the drag in a step of its own through
  `hot.runOperation()`. That is only safe because nothing was stored before the release.
- **A drag the context menu aborts stores nothing**, so it keeps the size it started from. Before, the
  mousemove writes left the half-dragged size in the map with no resize hook.

## The handle is a snapshot, and a handle press starts listening

`#setupHandlePosition` writes the handle's CSS when the pointer reaches a header. `#refreshHandlePosition`
writes it on every `mousemove` during a drag. `afterUndo` and `afterRedo` call `#setupHandlePosition`
again while the handle is connected, no drag is pressed, and the header it sits on is still in the
document. When that header is gone, the hook detaches the handle. The press holds an empty undo step, so
undo stays available, and rebuilding the snapshot mid-drag makes the next `mousemove` apply the original
pointer delta to the new size. Do not remove the hooks inside `detach()`. The context menu calls
`detach()` to abort a drag. `destroy()` removes the history hooks.

`#onMouseDown` calls `listen()`. A handle press never reaches `onCellMouseDown`. A header `TH` press does,
and that path listens. The document `mouseup` in `tableView.ts` also treats `#selectionMouseDown` as a
grid click, because the handle never sets `#mouseDown`. A release outside the grid would otherwise
unlisten, and Ctrl+Z would do nothing. Pinned by `tests/e2e/manual-resize-undo-handle.spec.ts` (Ctrl+Z
restores the header size and the handle sits on its far edge, including a release outside the grid, and
Ctrl+Shift+Z puts the handle back on the dragged edge) and by `__tests__/resizeGesture.unit.js` (the
handle's CSS follows an undo and a redo, `listen()` runs on the handle press, `destroy()` drops the
history hooks, a removed header detaches the handle, the handle stays where the drag put it when an undo
runs during the press, and it stays detached after `detach()`).

## One gesture for both axes: along and across

The two plugins were never a vocabulary swap of each other. Their CSS geometry is a complete swap:

| | Row (resized vertically) | Column (resized horizontally) |
|---|---|---|
| moves with the pointer | `style.top` | the inline start edge |
| stays put | the inline start edge | `style.top` |
| extent across | `style.width` | `style.height` |
| pointer coordinate | `pageY` | `pageX`, times `getDirectionFactor()` |

So the gesture is written once in *along* / *across* terms, and `ResizeAxis#orientation` alone decides the
geometry.

**The inline start edge is resolved when it is written, never at construction.** It is `left`, or `right`
under RTL, and RTL can change through `updateSettings()`. It is *across* for a row and *along* for a column,
so capturing it once would move the wrong edge on either axis after an RTL switch. `resizeGesture.unit.js`
pins this.

## Multi-index resize: one drag can resize the whole selection

A drag on a header **inside the current selection resizes every selected row or column**. A drag on a header
**outside the selection, or with no selection at all, resizes only that one**. The rule is identical on both
axes and the gesture owns it: `#collectSelectedIndexes()` decides the list, and `#onMouseUp()` then fires the
before- and after-resize hooks once per index in it.

Three parts of it are easy to break, and none of them is visible from a single read of the happy path:

- **A selection only counts when it selects whole rows or columns.** The gate is
  `selection.isSelected() && (selection.isSelectedByCorner() || axis.isSelectedByHeader(hot))`, so the corner
  ("select all") or a header click. A plain cell range is a selection too, and it must not turn a resize into
  a multi-index one.
- **The dragged index wins over the selection.** After collecting, `#setupHandlePosition()` checks
  `!selectedIndexes.includes(currentIndex)` and replaces the whole list with `[currentIndex]`. Remove that
  and a drag started outside the selection resizes the selected headers while leaving the header actually
  under the pointer untouched.
- **Overlapping ranges are de-duplicated.** `getSelectedRange()` can return several ranges that overlap, so
  the collector keeps a `Set` of indexes it has already added. Without it an overlapped index gets
  `setManualSize()` called twice and its resize hooks fired twice.

Both branches are pinned in `__tests__/resizeGesture.unit.js`: "should resize every index of a header
selection the drag starts in" and "should resize only the dragged index when the drag starts outside the
selection".

## What genuinely differs per axis: `axis.ts`

Most descriptor entries are naming. Four hold real logic, and each is easy to get wrong:

- **`getHeaderPosition` - the frozen bands.** Rows test `fixedRowsTop` **and** `fixedRowsBottom`, and a row
  in the bottom band resolves against `bottomInlineStartCornerOverlay`; columns test `fixedColumnsStart`
  only. Both read the counts through Walkontable, not the settings, because `TableView` reduces them by the
  number of hidden rows or columns. When the header is not inside a corner overlay, the fallback is the
  inline-start overlay for rows and the top overlay for columns - that is where the rest of the headers live.
- **`canResizeHeader`.** The column axis refuses a header spanning more than one column (nested headers):
  there is no single column to resize. The row axis resizes every header.
- **`getHookSize` - rows can only grow.** A declared row height is a minimum, not a target
  (`../../plugins/autoRowSize/AGENTS.md`), so the row axis reports `max(dragged, rendered)` to the hooks. The column axis
  reports the stored width unchanged. The row side's standing TODO lives here too: it measures through
  `wtTable.getRowHeight()` because `hot.getRowHeight()` is not yet trustworthy - do not swap them without
  verifying that.
- **`isHeaderElement`.** Rows look for a `TBODY` in three overlays and read `clone?.`; columns look for a
  `THEAD` in two and read `clone!.`. The null-policy difference predates the shared module and was kept as it
  was.

Two differences looked real while the plugins were copies and were not. **Do not re-add them.** The row
plugin read `getBottomStartCorner()` where the column read `getBottomEndCorner()`: both corners take
`Math.max(from.row, to.row)`, so one corner serves both axes. And "rows can only grow" is not a separate
flag - it is `getHookSize` above.

## The teardown traps (DEV-2719)

The handle and guide are created with the gesture and attached lazily - the handle on `mouseover` over a
header, the guide on `mousedown` over the handle. Four traps come with that, and all of them now live in
`ResizeGesture`:

- **Hiding does not detach.** `#hideHandleAndGuide()` only strips the `active` class. `detach()` is the
  teardown, and each plugin calls it from `disablePlugin()` and `destroy()`; the context menu handler calls it
  too.
- **An orphaned handle swallows the click on the header underneath it.** It is `opacity: 0` at rest, so
  nothing looks broken, but it keeps `z-index: 210`, `pointer-events: auto` and a resize cursor, and the core
  resolves a cell from `event.target` - so a click on the band hits the orphan and selects nothing. The guide
  is inert by comparison (`display: none` without `active`).
- **Do not move the detach into `#hideHandleAndGuide()`.** `#onMouseUp` calls it and then positions the
  handle again, which early-returns when `shouldSkipResizeHandlePositioning()` sees a click count above one -
  exactly the second `mouseup` of a double-click. The handle would then be gone for the 500ms until
  `afterMouseDownTimeout()` restores it: a flicker on every double-click autosize. For the same reason a
  completed drag deliberately leaves both elements attached.
- **`detach()` must not reset the drag.** `updatePlugin()` runs `disablePlugin(); enablePlugin();` on any
  `updateSettings()` carrying the plugin's own key, which a framework wrapper sends on every re-render.
  Resetting the pressed flag in the teardown made the `mouseup` ending an in-flight drag take the idle branch:
  the drag was dropped with no after-resize hook and the size never confirmed. The reset lives in the context
  menu handler only, where aborting the drag is the point. The drag's moves and release come from the drag
  controller, which `disablePlugin()` does not touch, so they keep arriving through the cycle. On a *real*
  disable the release finds `owner.isActive()` false and only ends the press (no size, no hook), so the flag
  no longer latches. Do not add `cancelOwner()` to `disablePlugin()`: it would end the drag on every re-init.
- **Build the gesture in the plugin constructor, never in `enablePlugin()`.** The rule above only holds
  because a single `ResizeGesture` spans the whole `disablePlugin(); enablePlugin();` cycle, carrying
  `#pressed`, `#startSize`, `#startOffset` and `#selectedIndexes` across it. Moving the `new ResizeGesture()`
  into `enablePlugin()` reads as a lifecycle tidy-up and satisfies every sentence above, yet it hands the
  `mouseup` that ends the drag a gesture whose `#pressed` is `false`. That is the idle branch again, and the
  fourth trap is back. The spec that would catch it is
  `../../../../tests/e2e/manual-resize-drag-interruption.spec.ts`, which drives that cycle mid-drag. The unit
  suite does not: it builds the gesture directly and never goes through a plugin.

**`afterMouseDownTimeout()` can outlive the plugin.** `#onMouseDown` arms it through `hot._registerTimeout`,
which only `Core#destroy()` clears - `disablePlugin()` does not. So a disable inside the 500ms window leaves
the callback pending on a plugin that is already off, where it would run the resize hooks, write into a size
map that was already unregistered, and re-append the handle into the container the teardown just cleaned. It
therefore opens with a bail on `owner.isActive()` that still resets the timeout and the click count, because
`#onMouseDown` only arms a fresh timer while no timer is pending.

**A held double-click must hide the guide when autosize runs (DEV-1038).** `#onMouseDown` shows the guide
and `#onMouseUp` is what used to hide it. Autosize is not mouseup: it is this 500ms timer, so a second
press that is held left the guide `active` (`display: block`) until the button came up. The timer hides
it when `#dblclick >= 2`. It still must not detach – that is the flicker trap above. A first press that
is held is a drag, so the same timer must leave the guide alone when the count is below two.

**Do not clear `#pressed` on every dblclick timeout.** `#newSize` is reset to `#startSize` on each press
and updated on mousemove. They still matching is a still hold: clear `#pressed` so a later mousemove
cannot overwrite the autosize and mouseup takes the idle branch (no second round of drag-end hooks).
They differing means the second press already started a drag: keep `#pressed`. The `#setupHandlePosition`
that follows then resets `#startSize`, so later mousemove/mouseup keep following the pointer – the
develop path a blanket `#pressed = false` dropped. Pinned in `__tests__/resizeGesture.unit.js` ("should
hide the guide as soon as a held double-click autosizes", "should keep a drag that starts on the second
press alive after the autosize timer"). The still-hold hide is also in
`../../../../tests/e2e/manual-resize-dblclick-hold-guide.spec.ts`.

## `afterMouseDownTimeout()` stays on both plugins

Every other gesture method left the plugins. This one is kept as a one-line forward, because the frozen
`../../plugins/autoRowSize/__tests__/autoRowSize.spec.js` calls `manualColumnResizePlugin.afterMouseDownTimeout()`
directly to close a double-click window between simulated clicks. The row plugin keeps the same forward for
parity. Do not remove either without migrating that spec.

## The size options each plugin answers to

```
ROW_SIZE_OPTIONS    = ['rowHeights', 'minRowHeights']
COLUMN_SIZE_OPTIONS = ['colWidths']
```

Both row options state the row heights, so passing either one re-declares them. They differ at render time:
`rowHeights` is exact and `minRowHeights` is a floor (`Core#_isRowHeightExact`), and `minRowHeights` is no longer
an alias of `rowHeights`. There is **no** `minColWidths` option, which is why the column list has one entry and
the row list two. Do not "symmetrize" them.

## Listing a foreign option in `SETTING_KEYS` changes three things

Both plugins put their size option in `SETTING_KEYS` next to their own key, so that
`updateSettings({ rowHeights })` reaches them at all (issue [#4371](https://github.com/handsontable/handsontable/issues/4371)).
Each consequence below has already shipped as a bug:

1. **The stored setting used to get wiped.** A `{ rowHeights }` call does not carry the plugin's own key.
   `BasePlugin#onUpdateSettings` now refreshes the plugin settings from the merged settings when the payload
   omits that key, so `getSetting()` keeps reporting the declared value. The plugins no longer restore it
   themselves; do not add a restore back.
2. **Do not run the usual `disablePlugin(); enablePlugin();` cycle on such an update.** `#onMapInit` replays
   the declared `manualRowResize` array, so a grid configured with an array reverts a row the user had since
   dragged — to neither the dragged height nor the requested one. Re-initialize only when the plugin's own
   key is present.
3. **A clear that must survive the cycle has to run *after* `enablePlugin()`.** `disablePlugin()` snapshots
   the live map into `#config`, and `#onMapInit` replays it.

Also: `Array.isArray(setting)` is `true` for `[]`, which means "enabled, no presets" — never "the array
states the sizes".

## `redeclaresManualSizes()` — when a config discards dragged sizes

A config object that re-declares the size option is taken as "the option takes effect again", so the sizes
the user dragged are cleared. Three deliberate exceptions:

- **A non-empty plugin array wins.** `pluginSetting` is read from the *merged* settings, not from the config
  object, so a grid configured with a non-empty array keeps what the plugin replays on the map's `init` hook.
  Clearing there would leave the stored sizes and the option disagreeing until the next replay put them back.
- **An empty array presets nothing**, so it does not suppress the clear.
- **A function states no fixed size.** It is called again on every render, and a framework wrapper rebuilds
  an inline one on every render too, so treating it as a re-declaration would discard the stored sizes on
  every render. Clear those with `clearManualSizes()` instead.

The final relevance test is `sizeOption !== undefined` — matching how `BasePlugin` itself tests a config key.
Keep the two in step.

## Scale-aware pointer math

A resize drag reads pointer deltas in *visual* pixels, so a CSS-transformed host page would make the drag
short. `getElementScaleFactor(element, axis)` divides `getBoundingClientRect()` by `offsetWidth`/`offsetHeight`,
and `normalizeVisualDelta(visualDelta, scaleFactor)` converts back.

**The one-pixel tolerance is load-bearing.** Table headers and `border-collapse` can make
`getBoundingClientRect()` one CSS pixel wider or taller than the offset size with no CSS transform at all,
so a difference of `<= 1` is reported as unscaled (factor `1`). Without it, `normalizeVisualDelta` rounds
every resize one layout pixel short. Both helpers also fail safe to `1` on a non-finite or non-positive
measurement, which is what a grid built inside a `display: none` container measures.

## Where the drag runs: the drag controller

`#onMouseDown` hands the press to `hot._getDragController().press()` (`../../dragController/AGENTS.md`), with the
owning plugin as the owner (`ResizeGestureOwner#plugin`), so `cancelOwner(plugin)` ends it. The gesture binds no
`mousemove` or `mouseup` of its own; `#onMouseMove` is `onMove`, `#onMouseUp` is both `onRelease` and `onClick`.

- **Threshold `0`.** The handle and the guide follow the pointer from the first pixel and a 2px drag still stores
  2px, as before. `CLICK_TOLERANCE` keeps telling a click (which arms the pick) from a drag through `#pointerMoved`.
- **Only the primary button presses.** `press()` returns `null` for any other button, and the gesture then sets
  nothing up: a right press no longer counts towards the double-click or opens a step; the `contextmenu` handler
  still ends whatever runs.
- **Cancel** (`#onDragCancel`): Escape while dragging, `blur`, `pointercancel`, `beforeLoadData` (`dataReplace`,
  before the plugin's own `beforeLoadData`), `api` and `destroy` run `abort()`, which stores nothing and keeps the
  start size. `replaced` (a new press while a release never arrived) only drops the press and closes its step,
  like the old stale-step path, so it does not reset the double-click count. `destroy()` calls `cancelOwner()`.
- The keyboard resize and its Escape shortcut do not go through the controller.
- The unit spec builds a real `DragController` into its stand-in grid and dispatches the moves and the release on
  `document.documentElement`, where the controller listens.

## `abort()` ends a drag the owner's data left

`abort()` ends a pressed drag the way the context menu does (`detach()`, which closes the held step, then
`#pressed = false`), and stores no size. It is the drag controller's `onCancel` too. Both resize plugins also call it on `beforeLoadData` (after the
controller already cancelled the drag, so there it only ends the pick, the keyboard resize and the double-click window): the
drag's indexes belong to the data that left, and the release resized the tracks of the data that replaced it (a
sheets bar switch). Not on `updateData()`: the React wrapper sends `data` on every re-render, so a parent re-render would cancel the gesture. It is not called from `detach()` - see the fourth teardown trap. It also
resets the double-click count, even with no press held: a double-click leaves the 500ms timer armed after its second
release, and the timer then auto-sized the same index on the arriving data, with a size and an undo step the user
never made. Pinned by `__tests__/resizeGesture.unit.js` ("should not resize from a double-click window that an
abort() ended").

## Resizing without a drag: click, then click, and the keyboard resize

Both ways reuse the drag's state (`#startSize`, `#startRenderedSize`, `#startOverhead`, `#selectedIndexes`, `#newSize`) and store through `#storeNewSize()`, the body `#onMouseUp` used to hold, so the hooks, the clamp and the multi-index rule are the drag's. Nothing is stored before the user ends the gesture, as for a drag.

- **Click, then click** (`#startPick()`, `armPick()` from `../armedPick.ts`). A release of a press on the handle that moved nothing and was the first of a double-click window (`#pressWasFirst`) arms it. The next click on the grid names the size: the distance from the START of the header to the click (`#applyPickedSize()`, the inline start flips under RTL, and an end-band header measures from its inline end). While armed, `#onMouseOver` returns, so the handle stays on the header that armed it. A press on the handle ends the pick (`#pressEndedPick`), so a double-click still fits the column and a second click never arms again. The armed handle shows through `.ht-resize-handle--armed` in both resize stylesheets.
- **The keyboard resize** (`startKeyboardResize()`): `Ctrl`/`Cmd`+`Alt`+`R` starts it from a cell or a column header (columns) or a selected row or row header (rows). `axis.ownsSelection()` splits the two so one selection never starts both. The mode is a drag whose pointer is the arrow keys: it positions the handle and the guide from the header found by `axis.getHeaderCell()`, `#stepKeyboardResize()` moves `#currentSize`, `Enter` stores, `Escape` or any selection change (`afterSelection`) cancels, and so does a menu that opens (`beforeContextMenuShow`, `beforeDropdownMenuShow`): a menu runs its keys in the grid's own shortcut manager, its arrow keys, `Enter` and `Escape` are the resize's own keys, so `#onBeforeKeyDown` lets them through and the next arrow key after the menu closed resized the header (pinned by `__tests__/menuOpen.unit.js`). The gesture registers the shortcuts itself (`registerShortcuts()` / `unregisterShortcuts()`, called by both plugins in enable, disable and destroy).
- **What survives the update cycle, and what does not.** `updatePlugin()` runs `disablePlugin(); enablePlugin();` on every wrapper re-render. A waiting pick survives it, and so does a keyboard resize, because both plugins run the cycle inside `keepKeyboardResizeThrough()` and `registerShortcuts()` draws the handle and the guide again (`#restoreKeyboardResize()`). A real disable (`updateSettings({ manualColumnResize: false })`) ends the keyboard resize in `unregisterShortcuts()`: its indexes would be stale when the plugin comes back. A press counts as a click for the pick through `#pressWasFirst` (read on the press, because a press held past 500ms has seen `afterMouseDownTimeout()` reset `#dblclick`) and `#pointerMoved` (a drag the clamp leaves at the start size is still a drag).
- **Three shortcut traps.** (1) A shortcut chain stops only when a callback returns `false`; `stopPropagation` is for the DOM event. Without `return false` the grid also moved the selection and took `R` as the start of an edit. (2) `Enter` opens the editor from the `EDITOR_EDIT_GROUP` group of the grid context, not from `GRID_GROUP`, so the mode's `Enter` sits before that group. A `before` position next to a group the key does not have is ignored and the shortcut lands last. (3) `Control/Meta` is Cmd on macOS, so a test presses `ControlOrMeta+Alt+r`; `Control+Alt+r` does not match there.
- **`clampSize` is `NaN` without a theme stylesheet** (`getDefaultRowHeight()` reads CSS), so a row resize in a spec needs the theme CSS built (`build:styles.min`, `build:themes-css.min`).
- **The comment editor has its own copy** of the keyboard mode and the pick, in `../../plugins/comments/commentResize.ts`: it resizes the textarea, not a size map, and the editor's resize observer saves the size.

Pinned by `tests/e2e/manual-resize-alternatives.spec.ts` and the pointer check's `column-resize` and `row-resize` entries in `tests/a11y/checks/drag-operations.mjs`.

## Where to look next

- Row plugin: `../../plugins/manualRowResize/AGENTS.md`. Column plugin: `../../plugins/manualColumnResize/AGENTS.md`.
- Auto-sizing counterparts, which compute rather than store sizes: `../../plugins/autoRowSize/`, `../../plugins/autoColumnSize/`.
- `SETTING_KEYS` semantics in general: `../../plugins/base/AGENTS.md`.

## Testing

- `npm run test:unit --prefix handsontable -- --testPathPattern='manualResize'`
- `npm run test:e2e --prefix handsontable -- --testPathPattern='manualRowResize|manualColumnResize|autoRowSize'`
- `cd tests && npx playwright test --project=e2e-main e2e/manual-resize-teardown.spec.ts e2e/manual-resize-drag-interruption.spec.ts e2e/manual-resize-dblclick-hold-guide.spec.ts e2e/manual-resize-guide-geometry.spec.ts e2e/manual-resize-undo-handle.spec.ts`

`__tests__/resizeGesture.unit.js` drives the gesture through its constructor, with a small grid, axis and owner
passed in - no module is mocked. Each of its tests was checked against a deliberate regression of the
behavior it names: resetting the drag in `detach()`, capturing the inline edge at construction, dropping the
disabled-owner bail, not aborting on a context menu, and dropping the RTL direction factor each turn exactly
one test red. The browser half of the traps is pinned by `tests/e2e/manual-resize-teardown.spec.ts` (hiding,
the swallowed click, the double-click flicker, the pending timeout) and
`tests/e2e/manual-resize-drag-interruption.spec.ts` (the drag surviving the update cycle, and a
held second press whose 500ms window is interrupted by the same re-init).
DEV-1038 is pinned by `__tests__/resizeGesture.unit.js` (the held double-click hides the guide, a held
single press does not, a second press that already moved keeps the drag). The still-hold hide is also
in `tests/e2e/manual-resize-dblclick-hold-guide.spec.ts`.

Where the handle and the guide are DRAWN is `tests/e2e/manual-resize-guide-geometry.spec.ts`: the handle
as wide as the header, flush with its inline edge and centered one pixel above the row boundary (the
`- 6` in `#setupHandlePosition` against the stylesheet's 10px strip); on a press the guide's 1px line
level with that boundary, starting where the handle ends and reaching the table's far edge; both stacked
above every overlay; the line following the pointer by the dragged distance while the row itself stays put
until release; the row grown by exactly that distance on release — on a header in each of the three
overlays `ROW_RESIZE_AXIS.getHeaderPosition` resolves against. The line sits on the boundary because
`.manualRowResizerGuide` has `margin-top: 5px` in `../../styles/components/plugins/_manual-row-resize.scss`
(#11500 moved it from 4px, and until that spec the only guard was a screenshot). A change to that
stylesheet needs both bundles rebuilt (`build:umd` and `build:umd.min`, or the full `build`) before the
Playwright legs see it: the bundles inline the base stylesheet and their copy wins the cascade over the
linked one, and each pair of legs loads one of them (`../../../AGENTS.md`, Build; `tests/AGENTS.md`, The
matrix).

## The frozen end columns anchor to the inline-end edge

A column header rendered by the top inline-end corner overlay (`fixedColumnsEnd`) keeps its inline-end edge
when it is resized: the band stands at the grid's edge, so a wider column grows towards the inline start.
`ResizeAxis#isAnchoredAtInlineEnd` (optional; only `COLUMN_RESIZE_AXIS` implements it, by checking whether the
header sits in `topInlineEndCornerOverlay` AND `wtViewport.hasHorizontalScroll()`) tells the gesture. Without a
horizontal scroll the columns do not fill the holder, the end clone rests against the last column instead of the
edge, so the header is not anchored (anchoring it put its handle on the previous column's handle and inverted the
drag). When it is anchored:

- the handle sits on the header's inline-START edge, not the inline-end one;
- the pointer delta is inverted (dragging towards the inline start widens, in RTL too, because the direction
  factor is applied first);
- the handle moves with the growing edge (`2 * startSize - currentSize`).

`isHeaderElement` includes the end corner's `THEAD`, and `getHeaderPosition` resolves against that corner (the
overlay's `getRelativeCellPosition` already adds the clone's own inline start). The row axis has no end headers
and leaves the hook out. Pinned by `__tests__/axis.unit.js`, `__tests__/resizeGesture.unit.js` and
`tests/e2e/fixed-columns-end-plugins.spec.ts`.

**The band's first column reaches 1px over the freeze line** (walkontable `AGENTS.md`, the end freeze line), so two
optional axis hooks keep the gesture on the line a user sees. `getFreezeLineOverlap(hot, header)` is the pixel the
band's first header renders wider than its column; the gesture adds it to `#startOverhead`, so a drag of that header
stores the dragged width, not one pixel more. `getEndBandEdgeShift(hot)` moves the handle on the edge before the band
(`--freeze-after`, a header that is not anchored) onto the line, one pixel before that header's own inline-end edge,
where the freeze bar sits. Both are 0 when nothing precedes the band. Pinned by
`tests/e2e/fixed-columns-end-plugins.spec.ts`, `tests/e2e/fixed-columns-end-review3.spec.ts` and
`tests/e2e/freeze-bar.spec.ts` (the pills around the end bar).

**The row axis has the same hook, for the frozen bottom rows.** The first row of the bottom tables is drawn one
pixel above its height, and that pixel is the freeze line (walkontable `AGENTS.md`, the bottom freeze line paragraph in "Border ownership").
`ROW_RESIZE_AXIS.getFreezeLineOverlap()` answers 1 for that row's header in the bottom start corner, on the same
rule the engine uses (`firstRowTopBorderOutsideHeight()`), and the gesture subtracts it from the start size like the
column's. Without it every drag of that row stored one pixel more than the pointer moved
(`tests/e2e/fixed-rows-bottom-line.spec.ts`, the drag cases, pins the stored height;
`tests/e2e/manual-resize-guide-geometry.spec.ts` pins the handle and guide geometry against the row boundary). The hook reads `wtTable.name` of the corner clone, so a
new bottom table needs it added to the list in `axisSizing/boxModel.ts`.
