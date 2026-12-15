# SheetsBar

A tab bar above or below the grid (`position` picks the layout slot, `'bottom'` by default,
weight 50) for switching between the sheets of a
multi-sheet workbook. `PLUGIN_PRIORITY` 910 — the `900`+ band, because a switch applies another
sheet's settings and data, so every other plugin must already be enabled. Root instance only
(`isEnabled()` gates on `isRootInstance`).

## What it owns

- **Where a sheet's rows live.** With `sheetsBar: true`, Sheet1 is the host's `data` array and every sheet
  added later exists only in the plugin (`Sheet.data` in the model); with a declared workbook the host owns
  every array (`sheets[i].data`). `getSheetData()` reads either without a switch: the model's array for a
  hidden sheet (physical order, also for a sorted one, as a switch loads it) and `#getLiveSourceData()` for
  the sheet the grid holds (`#loadedSheetId`, else the active one), since a host `loadData()` replaces it.
  While a switch runs (`#isSwitching`, `#loadingSheet`) every sheet answers with its own record: the grid's
  live array is the arriving sheet's before `#loadedSheetId` follows in `afterLoadData`, so a hook fired by
  the load (`afterCreateRow` from `minSpareRows`) got the arriving rows for the departing sheet.
- `sheetModel.ts` — the sheet collection (ids, unique clamped names, order). Pure, no
  Handsontable access. Names are compared NFC-normalized and case-insensitively, with plain
  `toLowerCase()` (`isSameName`), the way HyperFormula canonicalizes sheet names: a tab name the
  model accepts is then never a name the engine calls taken. Length is counted in grapheme
  clusters (`Intl.Segmenter`), not UTF-16 units — the rename input enforces the same limit in
  its `input` handler, never through `maxlength`. Five more name, id and copy rules, each pinned in
  `__tests__/sheetModel.unit.js` and `__tests__/apiContract.unit.js`:
  - **`clampSheetName()` is the one gate for a name**, and it answers `''` for a name with no
    visible character (white space and `\p{Cf}`: zero-width spaces and joiners, bidi marks), so
    such a name is "blank" everywhere the model and `#commitRename` test for `''`. A run of line breaks or
    other control characters (`\p{Cc}`, U+2028, U+2029) becomes one space first: the single-line rename
    input drops them, so a stored `A\nB` read back as `AB` and an unchanged confirm renamed the sheet. A look-alike
    (`Budget` plus a zero-width space) stays a separate name, the way HyperFormula treats it.
  - **A collision numbers the whole requested name** (`#freeNumberedName`), never a name with its
    trailing ` (n)` stripped, the way `freeEngineName()` numbers engine sheet names: a stripped
    "Budget (2024)" became "Budget (2)". A duplicate is named the same way from the source name.
  - **Ids come from the plugin, not the model** (`#allocateSheetId`, passed to `new SheetModel()`),
    so a rebuilt workbook never reuses an id a host may hold. The model keeps its own count for the
    `Sheet{n}` default names, so a rebuild still starts at `Sheet1`.
  - **A duplicate's data goes through `copySheetData()`, never `deepClone()`.** `deepClone()` walks
    every object as an object literal, so a `RegExp`, `Map` or `Set` in a cell came out as `{}`.
    `copyCellData()` copies a `Date`, `RegExp`, `Map` and `Set` as a new value of the same kind and
    keeps a class instance in a cell by reference, the rule `copySettingsValue()` follows. Three rules
    ride along. Every ROW gets a copy of its own, a class-instance row too (a new object on the same
    prototype, `copyRow`): shared, an edit in the copy changed the original sheet. The copy has the
    prototype but not the original's `#private` fields, so a prototype getter reading one threw on the copy;
    `copyGetterValues` reads every prototype getter on the original and stores the value as a writable,
    non-enumerable own property (non-enumerable, or a grid without `columns` gained a column on the copy).
    A getter computing from other fields keeps the value it had at copy time. A hole stays a hole
    (`new Array(length)` plus an indexed loop, never `forEach` plus `push`, which compacted a sparse row
    and shifted its values into other columns). And primitives return before any `instanceof` or
    `WeakMap` work: a duplicate copies every cell, and the first cut was 1.5 to 2.4 times slower than
    `deepClone()` in Node; the current one is faster on 100k x 10 and 10k x 50 (measured). Do not reuse
    `copySettingsValue()` for data: the settings snapshot compares class instances by reference
    (`isStructurallyEqual`), so a copied `RegExp` there would read as a new workbook on every re-render.
  - **A value that is neither a number nor a string resolves to no sheet** (`resolveId()`), and a
    `sheets` entry whose `name`, `data` or `settings` has the wrong type makes the whole `sheets`
    value invalid (`isValidSheetEntry`): BasePlugin warns and keeps the current workbook, instead of
    the build throwing after `updatePlugin()` already tore the bar down.
- The view-state capture and restore live in `src/utils/viewState/viewState.ts`, shared with the
  public `ViewState` plugin. The bar calls `captureViewState()`, `restoreViewState()`,
  `restoreViewport()`, `resetViewState()`, `resetViewport()` and `keepSelectionOnPage()` with no part
  filter, so every step runs. The load-bearing order and the per-part traps are in
  `src/utils/viewState/AGENTS.md`. Only the kept cell meta (`cellMeta`, written back by core on a return, see below), the
  merges and the custom borders are SheetsBar's alone: the public API never restores them.
- `formulaSheetData.ts` — where a sheet's cells sit in its formula engine sheet (the column layout,
  the NestedRows row order), the content the bar feeds the engine, and the formula text a rename or a
  sync writes into a sheet's data. Pure, no Handsontable access.
- `ui/` — `bar.ts` (DOM via `buildTemplate`, labels re-applied by `refreshLabels()` on language
  change), `tabStrip.ts` (tabs, inline rename, focus capture/restore across repaints),
  `tabDrag.ts` (pointer drag + FLIP), `menus.ts` (two `Menu` instances built once and refilled
  per opening; each adds an `afterSetTheme` hook to the grid and removes it in `destroy()`),
  `overflow.ts` (paging arrows, `aria-disabled` so a spent arrow keeps the focus, and the
  `ht-sheets-bar__tabs--scrolled` divider class once the strip leaves its start).

## Traps

- **`controls` hides the "+" and "≡" buttons one by one** (`ui/controlsSettings.ts`, the same shape as
  `animation`: a boolean, or `{ addSheet, allSheets }` with an omitted key on; `isValidControlsSetting()` is the
  `SETTINGS_VALIDATORS` entry, so an invalid value warns and the previous one stays). `SheetsBarUI#setControlsVisible`
  takes the resolved flags and sets `hidden` on each button, and on the section only when both are hidden, so the
  section's padding and scrolled-strip divider go with the last button. The button's own `display: flex` wins over the
  browser's `[hidden]` default, so `_sheets-bar.scss` carries `.ht-sheets-bar__button[hidden] { display: none }`;
  drop it and a hidden button stays on screen and in the Tab order. `getFocusableElements()` skips a hidden button
  through `closest('[hidden]')`, which matches the button itself. A change of one key rebuilds the bar through
  `#readUiSettings` (compared structurally, so an equal object a wrapper sends again keeps the bar). The API
  `addSheet()` is not gated. Pinned by `__tests__/controlsSettings.unit.js` and
  `tests/e2e/sheets-bar-controls-option.spec.ts`.
- **The Add, All sheets and page arrow buttons have a 24 px floor, and the strip's reserved padding must
  follow it.** `.ht-sheets-bar__button` sets `min-width` and `min-height` to
  `--ht-icon-button-hit-area-size` (WCAG 2.2 2.5.8), because the classic theme's 12 px icon alone gives
  22 px. `--ht-private-sheets-bar-button-width` in `_sheets-bar.scss` is a `max()` of the old
  icon-plus-padding-plus-border sum and that token, and the sizer's `padding-inline` reserves two of
  them for the arrows. Drop the `max()` and the reserved width falls 2 px short of the real buttons in
  classic, so the tab labels run under the arrows. Main and horizon are unaffected (26 px).

- **The tab strip hides its scrollbar with `scrollbar-width: none !important`** (DEV-3191). Keep
  the `!important`. The selector compiles to `.handsontable.ht-sheets-bar .ht-sheets-bar__tabs`
  (specificity 0,3,0: the bar root carries both classes), so a page-wide rule such as
  `* { scrollbar-width: thin }` loses on specificity whatever the load order. Two kinds of host rule
  beat a plain declaration and paint a bar into the strip: one that carries `!important`
  (`* { scrollbar-width: thin !important }`), and one that ties the selector and loads later
  (`.handsontable.ht-sheets-bar .ht-sheets-bar__tabs { scrollbar-width: thin }`). The `!important`
  covers both. A host `.handsontable .wtHolder` rule never matches the strip, which is not a holder.
  The rule still loses to a host `!important` rule of higher specificity and to one inside a CSS
  `@layer` (important declarations reverse layer order), so do not claim the strip is immune to host
  CSS. Chrome 121+ ignores `::-webkit-scrollbar` once `scrollbar-width` is not `auto`, so that rule
  only backs up older engines.
- **Every bare `<span>` and `<input>` the bar or its menus render resets its own box.** A host
  `span {}` or `input {}` rule (specificity 0,0,1) reaches them: `input { height: 40px }` grew the
  rename field from 20 to 40 px and the bar with it, and `span { padding: 12px; border: 2px solid }`
  grew the all-sheets rows from 29 to 56 px through the name span and the `span.selected` mark. Reset
  `padding`, `margin`, `border` (and `height`/`min-height`/`max-height` on the input) next to the
  text-metric `inherit`s. The menu resets sit under `.handsontable.htSheetsBarMenu` in
  `_dropdown-menu.scss`, so the context and dropdown menus that share `span.selected` keep their
  rules. A new span or input needs the same resets and a case in
  `tests/e2e/sheets-bar-host-element-css.spec.ts`. The tab buttons are covered (see "A tab is a native
  `<button>`" below); the Add, All sheets and page arrow buttons are not yet, so a host `button` rule still
  sizes them, and the bar and its stretched tabs grow with them.
- **The keyboard lives in a shortcut context** (`plugin:sheetsBar`) behind a focus scope, like
  Pagination. The scope's `runOnlyIf` stands aside while one of the bar's menus is open — the
  click that opens a menu reaches the scope manager after the menu has taken the keyboard, and
  re-activating the scope would hand it back to the grid. The activation shortcut sets
  `stopPropagation`, or the menu it opens would run its first item on the same keystroke; the
  rename input stops its own Enter/Escape for the same reason, and ignores them mid-IME
  composition (`isComposing`/keyCode 229).
- **Drag decisions use transform-neutral geometry.** `#reorder` subtracts each tab's in-flight
  FLIP translation before comparing centres; measuring the animated rects makes a 2px pointer
  wobble swap two tabs back and forth for as long as the slide runs. **A reorder moves the
  neighbors, never the dragged tab** (`#moveAround`). Re-inserting the captured tab drops its
  pointer capture, and taking it back from the `lostpointercapture` handler crashes the desktop
  WebKit content process, so do not reintroduce `insertBefore(tab, …)` mid-drag and do not
  re-capture from that handler. The drag controller captures the pointer on the PRESSED element
  (`capture: true`, the label or the chevron under the pointer, often not the tab itself) on the
  first move of the press, and a loss of that capture cancels the gesture (`lostcapture`): the pointer
  is gone. A touch press already holds an implicit capture on that same element, so nothing moves the
  capture during a drag. Pinned by `tests/e2e/sheets-bar-tab-drag.spec.ts` (tagged
  `@cross-browser`, so the WebKit leg runs it) and the reorder cases in `__tests__/tabDrag.unit.js`.
  Moving a neighbor blurs a focused element inside it, so a press that starts a drag first ends an
  open rename by focusing the pressed tab (the `pointerdown` handler in `tabStrip.ts`). A mouse
  press moves the focus on its own; a touch press does not, and the rename input's blur-driven
  commit used to repaint the strip in the middle of `#moveAround`, which then threw
  `NotFoundError`. Pinned by the rename case in `tests/e2e/sheets-bar-touch-drag.spec.ts`.
- **A tab being renamed is as wide as its committed name will make it** (`#syncRenameWidth` in
  `ui/tabStrip.ts`: the input gets the width of the name the tab will show after the commit plus the
  room the gap and the chevron take then). The plugin hands the strip that name
  (`committedLabel`, `#committedTabLabel`): the clamped draft when `#commitRename` would accept it,
  the saved name when it would refuse it (blank, taken in the bar or the engine, a frozen entry), so a
  refused name keeps the tab's width too. Keep the two in step when `#commitRename` gains a rule; a
  `beforeSheetTabRename` veto is not foreseen. A press on
  another tab commits the rename on the input's blur, before the release, and the repaint then showed
  the chevron again. When that changed the tab's width, the tabs after it moved, the release landed on
  another element than the press, and the browser sent the `click` to the strip, so the sheet did not
  switch (a press on the chevron still switched, because the shift kept it inside its own tab). Do not
  bring back a width floor held for the whole edit: a narrower committed name moves the tabs the other
  way, and do not bring back a CSS `min-width` on the input: it held a one- or two-character name 7 to
  13px wider than its committed tab, and a press near the next tab's end edge then released on the tab
  after it. Pinned by the "during a rename that widens/narrows the tab", "during a rename to a taken
  name" and "a press near the end of the next tab" cases in `tests/e2e/sheets-bar-ui-a11y.spec.ts`.
- **The tab drag runs on the core drag controller** (`hot._getDragController()`, passed to `TabStrip` and
  `TabDrag` as `dragController`; contract in `../../dragController/AGENTS.md`). `TabDrag#start` presses with
  `owner: this`, `threshold: #isPastDragThreshold` and `capture: true`; the controller owns the move and release listeners, the
  Escape, `pointercancel`, lost capture and window `blur` cancels, the `beforeLoadData` cancel, and the click
  swallow after a cancel. `TabDrag` keeps the parts that are the strip's own: the X-only `DRAG_THRESHOLD`, the
  long press (`LongPressDetector`) and the touch listeners that block the pan of a lifted tab, the reorder, the
  auto-scroll, `onCommit` and `onHoldRelease`. Four rules ride along.
  - **`TabDrag#isDragging()` equals the controller's dragging state.** The press passes a threshold function
    (`#isPastDragThreshold`): the press becomes a drag at `DRAG_THRESHOLD` px on the x axis from the drag
    origin, and `onStart` sets the strip's flag. The function also reads the moves of a touch press timing its
    hold (the long press drift and `#holdX`) and answers `false` until the tab is lifted, and it aborts a press
    whose tab left the strip. `TabStrip#isDragging()`, the repaint abort in `render()` and the bar's Escape
    shortcut (`runOnlyIf`) read the strip's flag, so a vertical wobble is still a click, and the controller's
    Escape and click swallow see the same state.
  - **Escape is the controller's**, read in the capture phase of the grid's document, and only once the press
    is a drag. It prevents the key and does not stop it, so a modal `<dialog>` around the grid does not close on
    it and a page listener still sees it with `defaultPrevented`. A press that never moved keeps the key, and the release is then a click. The bar's
    own focus scope is inactive while a drag started with a fresh press runs (the focus manager activates
    scopes on the `click` of the release), so its Escape shortcut does not run mid-drag. The controller reads
    Escape on the window in the capture phase, as the old tab drag listener did, so it runs before every
    document listener and a host document capture listener that calls `stopImmediatePropagation()` cannot keep
    the drag running. Do not move it to the document. Pinned by `tests/e2e/sheets-bar-tab-drag-escape.spec.ts`
    and the drag controller's unit tests.
  - **`abort()` is `cancelOwner(this)`**, and `onCancel` puts the strip back. A repaint, a moved held tab, a
    swipe the long press reads as a scroll, and a detached dragged tab all end the press that way.
  - **A cancel after the first move swallows the next `click`** (the controller's rule for `escape`, `blur`,
    `api` and `dataReplace`): the tab keeps the capture and the button is still down, so the release would
    otherwise switch to that sheet. This is broader than the strip's old rule, which ignored the click only
    for a release outside the strip: a canceled drag released over the strip no longer switches the sheet.
  - **A data load during a held press leaves no tab activated or moved by the release**, before the threshold
    too. After the first move the controller's swallow covers it and `onCancel` puts the strip back. Before it
    the controller swallows nothing, so `#onCancel` sets the strip's own `#suppressClick` for the `dataReplace`
    reason, and `onTabClick` ignores the release `click`; a lifted touch tab runs no `onHoldRelease`. Other
    reasons of a press that never moved (`abort()`, a repaint) keep the click. Pinned by `__tests__/tabDrag.unit.js`.
- **A drag released outside the strip does not switch the sheet (pointer cancellation).** A drag holds the
  pointer capture, so the browser sends the `click` of its release to the dragged tab wherever the pointer
  was let go, and `TabStrip#onTabClick` would switch to that sheet from a release far away from the bar.
  `TabDrag#onPointerUp` therefore sets a one-shot `#suppressClick` when a real drag (past the threshold) is
  released outside the strip's rect (`#isOutsideHost`); `TabStrip#onTabClick` asks
  `TabDrag#consumeSuppressedClick()` first and returns when it answers `true`, and `start()` clears the flag so
  a click that never came cannot swallow a later one. A gesture that ends while the pointer is still down
  (Escape, `abort()`, the window losing focus, a data load) is covered by the controller's click swallow
  instead (above). A `pointercancel` and a lost capture swallow nothing: the pointer is gone and no click
  comes. Only the sheet switch is cancelled: a drag that was not cancelled and is released outside the strip
  still commits its reorder, as before. A release back over the strip keeps reordering and activating, and a
  press under the threshold, a touch tap and keyboard activation (`activateFocusedTab()` calls the hook
  directly) are unchanged. Pinned by `__tests__/tabDrag.unit.js` and
  `tests/e2e/sheets-bar-tab-pointer-cancellation.spec.ts`.
- **Every tab is its own stacking context (`isolation: isolate`).** The chevron glyph carries
  `z-index: 1` to stay above its `::before` hover surface. Without the isolation that z-index
  competes in the strip at the dragged tab's level (`--dragging` is `z-index: 1` too), so a tab
  later in the DOM painted its chevron over the dragged tab passing above it. Do not raise the
  dragged tab's z-index instead: any new positioned child of a tab would bring the bug back. A
  hit test cannot see it during a drag, because every tab is `pointer-events: none` then; the
  spec turns pointer events back on for one `elementFromPoint` read.
- **The frozen start count has one name inside the bar.** `#withBaselineFor` runs each sheet's settings
  through core's `normalizeFixedColumnsAlias()`, so a sheet declaring the legacy `fixedColumnsLeft` is
  baselined and applied as `fixedColumnsStart`, and the filter, `updateSheetSettings()` and the baseline
  refresh in `#onAfterUpdateSettings` read it the same way (`renameFixedColumnsLeft()`; core hands
  `afterUpdateSettings` the caller's own names). Before, the baseline kept the legacy key and a switch sent both names in
  one payload, which throws.
- **A sheet's `settings` keep the init-only options only while the grid is being built** (DEV-762,
  `#withoutInitOnlyKeys`, the first step of `#withBaselineFor`). `layoutDirection`, `renderAllRows`,
  `renderAllColumns` and `ariaTags` are read when the grid initializes, and core refuses every later write
  (`MetaManager#isInitialized()`). The opening sheet is applied from `beforeInit`, before that point, so it
  keeps them. Any sheet applied afterwards (a switch, a rebuilt workbook on a live grid) has them taken out of
  the payload with one `warnOnce` per option, or its first tab click would throw. The settings baseline skips them as well, in `#withBaselineFor` and
  `#restoreBaselineToGrid`: the opening sheet's value is recorded there at build, and restoring it later would
  be an update the grid refuses (a switch away from that sheet, or a `sheetsBar: false` teardown). The sheet's own record still
  holds them. `updateSheetSettings()` on the visible sheet is an explicit `updateSettings()` call and is not
  filtered, so core refuses the option there.
- **Per-sheet `settings` go through `updateSettings()` with a baseline.** The grid-level value
  of every key any sheet overrides is captured the first time that key is applied
  (`#withBaselineFor`); `undefined` baselines are restored as `null`, because `updateSettings`
  reads `undefined` as "not provided" (the exception is `editor`, `renderer` and `validator`, `TYPE_OWNED_SETTING_KEYS`: core reads
  `undefined` there as "unset", so the grid-level `type` supplies the option again, and `null` names none of them; the filter takes
  an `undefined` of those keys the visible sheet declares into the baseline like any other grid-level value). The baseline and the model travel across an
  `updatePlugin` whose `sheets` value is structurally unchanged, and are dropped on a genuine
  reconfiguration. Only `sheets` decides the workbook's identity — `updateSettings` replaces
  the grid-level `sheetsBar` object wholesale, so a partial payload (`{ paging: false }`,
  `{ activeSheet: 2 }`) must be judged through the plugin's merged `getSetting('sheets')`, not
  the raw grid value, or every UI tweak would rebuild the workbook. "Structurally unchanged"
  compares each sheet's `settings` by content (a `Date` by its time value, two invalid dates
  equal, a class instance by reference: only object literals are walked, `isObjectLiteral`) and its `data` by reference — an equal fresh literal with stable data references keeps
  the workbook; recreated data arrays rebuild it (a rebuild re-activates the previous sheet by
  name when `activeSheet` itself did not change). **The array the bar writes into keeps the workbook
  with no comparison at all** (`#keepsWorkbookFor`, `#builtSheetsArray`): the bar does not watch the
  host's own edits of it, the way core does not watch a `data` array (see "`sheets` works like `data`"
  below). Another array is compared against a **snapshot** of the array as the bar last wrote it
  (`snapshotSheetsList`: the array and each entry copied, each `settings` copied level by level with dates
  copied too, `data` by reference), taken again after every write the bar makes (`#recordBuiltSheets`), so a
  wrapper that copies the array, or rebuilds its entries as fresh literals of the current state, keeps the
  workbook, and an inline literal of the original declaration does not once the user renamed, added or
  removed a sheet. A preserved cycle that sends another array also re-points `#declaredEntries` at the
  entries just sent, by position (`#repointDeclaredEntries`): a wrapper rebuilds its entry objects on every
  render, and an identity lookup against the first render's objects pruned nothing. The same array is not
  re-pointed: its entries are already the ones the bar wrote, and re-pointing by position after a host edit
  of the array tied a sheet to another sheet's entry. The copy and the
  comparison both carry a cycle guard (`copySettingsValue`'s `copies` map, `isStructurallyEqual`'s
  `compared` pairs): the comparison used to meet the host's own object and stop at `a === b`, and against a
  copy a self-referencing object literal in a sheet's `settings` recursed until the stack overflowed.
  `#builtUiSettings` is a copy for the same reason, or an `animation` object edited in place compared with
  itself and the `move` toggle never reached the strip. A changed `activeSheet` on a preserved cycle is an
  explicit switch request. **A preserved cycle that changes nothing the bar is built from does
  not tear the bar down** (`#readUiSettings`: `position`, `uiContainer`, `controls`, `tabMenu`, `paging`,
  `animation`, the grid's `ariaTags` and direction; the theme is kept in step by
  `#onAfterSetTheme`, so it is not one of them). Every wrapper re-render is such a cycle, and the
  teardown cancelled an open rename and a drag, and the rest of the typed name landed in the
  selected cell. A new setting the bar's elements read at enable belongs in `#readUiSettings`, or
  changing it does nothing until an unrelated rebuild. A sheet's own `settings` cannot carry a
  `sheetsBar` key.
- **A sheet's own settings win over every grid-level `updateSettings()`** (`#filterGridSettings`,
  added through core's `@private` `_addSettingsFilter()` at the start of `enablePlugin()`, so it runs after a
  filter added before it, the Angular wrapper's included, and removed with `_removeSettingsFilter()` on disable, on
  `destroy()`, and when building the workbook throws during the enable; it filters nothing while the plugin is
  not enabled, so a failed enable cannot keep a half-built sheet's settings over later updates). The filter
  reads every payload before core applies it and takes out each key the visible sheet declares; the value
  taken out becomes the grid-level one (`#takeGridLevelValues`: the baseline, or `#takeGridColumnSummary` /
  `#takeGridCellOption`). Without it React and Angular, which send every prop on each render, and Vue, which
  sends the keys that differ from the grid's live settings, wrote the grid-level `colHeaders`, renderer,
  editor and `columns` over the visible sheet's own until the user left the sheet. It stands aside for the
  bar's own writes (`#isSwitching`, `#isRestoringBaseline`, `#isInitializing`, `#isApplyingOwnSettings`), for
  ImportFile's (`_isApplyingImport()`: an import lays the file out on the sheet shown, see "An import lays out
  the visible sheet only" below), and for a payload that
  turns the bar off or declares another workbook (`#filtersGridSettings`). A `sheets` value the plugin's
  validator rejects declares no workbook: the bar keeps the current one, so the filter keeps filtering. It
  never takes `sheetsBar`, `data` (`#keepDeclaredSheetRows` owns it) or `dataProvider` (the gate below owns
  it), and it returns a new object, never changing the caller's. When it takes every key out, core runs no
  settings cycle at all (no `afterUpdateSettings`, no render). A plugin's own corrective `updateSettings()`
  outside a switch on a key the sheet declares is taken off too. The way to change a sheet's own settings is
  `updateSheetSettings()`, which merges into the sheet record's `settings` (a new object: the host's entry
  keeps the `settings` it declared, as `updateSettings()` never writes into the object it was passed). It
  refuses `sheetsBar` and `data` (`UNSETTABLE_SHEET_KEYS`; a sheet's rows are its `data`), reads an
  `undefined` value as "not passed", and returns `false` when nothing is left to change. The visible sheet
  gets the keys through `#applyToVisibleSheet` (baseline first, then the hooks, then `updateSettings()` under
  `#isApplyingOwnSettings`). A hidden sheet the user already visited returns with its kept state, which would
  win over the new value, so `#dropKeptStateFor` drops the kept part the keys describe: the `cell`-option meta,
  the ColumnSummary endpoints, and for `mergeCells` and `customBorders` the stored merges or the kept `borders`
  meta plus a flag (`#redeclaredMerges`, `#redeclaredBorders`) that makes the next return build the declared
  value instead of skipping it. Every other setting a view-state part holds is mapped in
  `VIEW_STATE_PARTS_BY_SETTING` (sorting, order, filters, trimmed, hidden and collapsed rows, hidden columns,
  sizes) and marked in `#redeclaredParts`: the next return resets those parts before the sheet's
  settings apply (`resetViewState()` with the parts), as a first visit does, and restores only the others
  (`restoreViewState()`/`restoreViewport()` with the rest). The sort and the row order are always reset
  together: the kept order is the sorted one, a row order restored without its sort clears the sort, and a
  sort restored without its row order writes the kept unsorted order and sorts it again over a new
  `manualRowMove`. A frozen count is written
  into the kept state instead, since one part holds all four. A new setting a view-state part keeps belongs in
  that map, or `updateSheetSettings()` on a visited hidden sheet silently loses it. Each of those settings was
  measured against `updateSettings()` on a plain grid after a user change, and they all replace what the user
  did there too. Two deliberate exceptions: `pagination` is not a reset part. Each call moves the kept page to
  its `initialPage`, when it has one, and the next visit shows the kept page in the new page size, clamped
  (`#redeclarePage`, `#redeclaredPageSize`, `#withCurrentPageSize`), as calls in the same order do on the
  grid; a reset part made one call with `initialPage` win over every later call without it. And a new
  `manualColumnMove`/`manualRowMove` shows exactly the declared order, while the plain grid applies the
  declared array on top of the user's moves, which depends on what the user did before.
- **A plugin option a sheet sets as an object is that sheet's own** (`#withOwnOptionObjects`, on every
  write the bar makes for a sheet: `#withBaselineFor`, `#applyToVisibleSheet`, `#restoreBaselineToGrid`).
  BasePlugin's `updatePluginSettings()` merges an object into the previous one, and Search and ColumnSorting
  merge theirs the same way, so a key one sheet set stayed on every later sheet that left it out, over the
  grid-level value too. The bar sends the plugin's defaults (`_getObjectSettingDefaults()`, `@private` on
  BasePlugin, overridden by ColumnSorting and Search), then the grid-level object when the sheet declares the
  option, then the sheet's object. Plain `updateSettings()` keeps merging, and so does `updateSheetSettings()`
  into the sheet's own object (`#mergedOptionObjects`, before the completion above): replacing it reset a key
  the sheet declared and the call left out (`columnSorting: { headerAction: false }` lost it on a call that
  set only `indicator`). The `SELF_BASELINED_KEYS` are
  left as sent: a `dataProvider` is told apart by its identity, and a completed copy read as a new provider.
  A new plugin that merges its object option in its own way overrides `_getObjectSettingDefaults()`, or its
  keys leak across sheets again. Pinned by `__tests__/pluginOptionReset.unit.js` and
  `tests/e2e/sheets-bar-plugin-option-objects.spec.ts`.
- **A grid-level value set later through `updateSettings()` refreshes the baseline**
  (`#refreshSettingsBaseline`, the first step of `#onAfterUpdateSettings` at `orderIndex` -1, so it
  runs before BasePlugin's own listener tears the bar down or rebuilds it in the same call). Only
  keys already in the baseline are refreshed. A key the active sheet declares reaches it only from a
  payload the filter let through (a teardown or a rebuild with grid-level values beside it), and is
  refreshed then too. Without it a
  `readOnly` lock the host set on a plain sheet was undone by the next switch, by `sheetsBar: false`,
  and by a rebuild in the same payload. `dataProvider`, `columnSummary` and `cell` keep their own
  rules (`SELF_BASELINED_KEYS`). The four frozen counts' neutral values are not refreshed: they
  describe the grid as the workbook started. The `updateSettings()` calls ImportFile makes while it
  applies an import's result (`_isApplyingImport()`, which answers `false` while the `beforeImport` listeners run,
  so a setting a listener changes is the host's own) are skipped: they carry the imported file's layout for the sheet
  shown, and as the baseline they spread its columns and widths to every sheet without its own. They become the
  visible sheet's own settings instead (next bullet). The neutral `fixedColumnsStart` is captured only
  on a non-preserved enable, and a genuine teardown first restores the settings baseline to
  the grid (`#restoreBaselineToGrid`, which empties the baseline before its `updateSettings`
  call — the write re-enters `disablePlugin` on a `sheetsBar: false` teardown, and the empty
  map is the recursion stop), so the next enable never reads the departing sheet's settings as
  the grid's own.
- **An import lays out the visible sheet only.** ImportFile applies a result with `loadData()` plus
  `updateSettings()` calls (`columns`, `colWidths`, `rowHeights`, `hiddenRows`, `hiddenColumns`, headers, merges,
  borders, frozen counts), all grid-level as far as core knows. `#filterGridSettings` therefore recognizes those
  payloads before core applies them, by identity (`ImportFile#_isImportSettings()`: the plugin passes them through
  its own `#applyImportSettings`, which marks the one object for the length of the call), and `#keepImportedSettings`
  merges their keys into the visible sheet's own `settings` (a new object, as `updateSheetSettings()` makes), after
  `#recordBaselineFor` stored the grid-level value of each key no sheet set before. A value the import resets with
  `undefined` is kept as `null`; `dataProvider` is never taken. The payload itself goes through unchanged. Left as
  grid-level values, the imported columns, locks, sizes, hidden indexes and headers reached every sheet that does
  not declare the key, and a sheet that declares it got its declared value back on the next return. **Do not key
  this on `_isApplyingImport()`**: that window also covers the host listeners the import fires (`afterLoadData`,
  `afterUpdateSettings`, `afterSetCellMeta`), and a `readOnly` such a listener set became the imported sheet's own
  instead of a grid-level value. The check comes first in the filter, before `#filtersGridSettings`, because the
  import's own writes are not grid-level values to take off. The keys each import wrote are kept per sheet
  (`#importedKeys`), and a `sheetsBar: false` teardown leaves the active sheet's on the grid
  (`#restoreBaselineToGrid`'s `keptImportedKeys`): the grid keeps that sheet's rows, so it keeps the layout the file
  gave them, as a grid without the bar does. A rebuild restores them like any other key, because it loads other
  rows. ImportFile's `importWorkbook()` builds on this: it adds the tabs through the public
  `addSheet()`/`removeSheet()`/`renameSheet()`/`setActiveSheet()` (source `'ImportFile.importWorkbook'`) and
  imports each sheet while its tab is shown, so a change to these rules changes that import too. Its waits and
  traps are in `../importFile/AGENTS.md`.
- **The imported stylesheet is kept per sheet** (`#importedStyles`, a `WeakMap<Sheet, …>`). ImportFile installs one
  `<style>` per grid, while the classes it names live in each sheet's cell meta, so a later import into another
  sheet replaced the rules the first sheet's cells needed, and a sheet that declares `importFile: false` removed
  them on its visit (`disablePlugin()` removes the stylesheet). `#captureImportedStyles` stores
  `ImportFile#_exportImportedStyles()` when the user leaves a sheet; while ImportFile is off on that sheet it keeps
  the stored entry instead, so the rules come back once the sheet turns the plugin on again. `#restoreImportedStyles`
  calls `_restoreImportedStyles()` with the arriving sheet's rules (or `{}`, which removes the stylesheet) from
  `#onAfterSheetLoad`, when the rows that carry the classes have loaded and ImportFile is on or off as the sheet
  declares. Restoring there, not after `#applySheet` returns, covers a load listener that throws (the arriving sheet
  stays, and must not keep the departing rules), the rollback, and a workbook built on a live grid (the previous
  workbook's rules go). `updateSheetSettings()` that turns ImportFile on for the visible sheet restores too. A
  duplicate copies its original's rules and imported keys (`#copyImportedState`), so a teardown on the copy keeps its
  imported layout too. `updateSheetSettings()` that changes `importFile` on the visible sheet stores that sheet's rules
  first: they are otherwise stored only on leaving, and turning the plugin off removes them. Every member is ImportFile's own, read through the
  typed `hot.getPlugin('importFile')`; ImportFile never reads the bar.
- **Formulas cooperation is by engine instance + `sheetName`.** Every bound sheet is registered
  in the engine up front and re-fed on every registration (a rebuilt workbook reusing names
  must not leave stale engine content), except the opening sheet, which its own load feeds
  through the Formulas plugin (fed twice, it reached the engine three times per build). The feed
  turns object rows into arrays (`toEngineContent()`, through the sheet's `columns[].data` paths
  or its keys): HyperFormula takes an array of arrays only, and threw at construction and from
  `addSheet()`. A tab rename renames the engine sheet and rewrites the old name in the formula
  text of every bound sheet's data (`#rewriteFormulaText()`, through `../../utils/formulaReferences.ts`, shared with the Formulas plugin):
  HyperFormula rewrites references only inside itself, and the raw arrays would resurrect the
  old name on the next switch. **The data's own text is rewritten, never replaced by the
  engine's**: a sorted or moved sheet is held in another order in the engine (see the next
  bullet), so a cell-by-cell copy of the engine's text overwrote the formulas of other rows.
  Every change is found before any is written (`collectFormulaTextChanges()` in
  `formulaSheetData.ts` scans array rows, object rows at any depth and `__children`), and a row, a
  nested object or an array the host froze (Immer, `Object.freeze`) is replaced by a copy rather
  than written into (`writeFormulaTextChanges()`, copy-on-write along the row's path), so a rename
  never stops halfway. The active sheet's rewrites go through `setDataAtCell()` (so `afterChange`
  fires and the grid repaints) only while the engine holds it in physical order, the grid
  addresses the cell faithfully (the Formulas plugin keys the engine physically while
  `setDataAtCell` writes through `colToProp`), and the cell is not frozen; the physical row is the
  row's position in the flattened tree, so a NestedRows child is addressed as such. The rest are
  direct source writes plus one render, and when one of them had to copy frozen data, the grid
  takes the copy over through `updateData()` inside `Formulas#runWithEngineOrderHeld()`, so a
  sorted sheet keeps its engine order. The active record follows `updateData()` as well as
  `loadData()` (`#onAfterUpdateData`): the wrappers hand a grid new data through `updateData()`,
  and a rename read the old array and wrote its text over the live cells. A new name the engine
  cannot read back unquoted gets quotes (`#sheetNameText()`, checked with the engine's own
  `validateFormula()`): HyperFormula writes `=2026!A1` for a sheet named `2026` and then fails to
  parse it. The engine hands out the same unquoted text everywhere else too (an editor, a copy,
  a write-back), so the Formulas plugin quotes it on the way out (`../formulas/AGENTS.md`, "Sheet
  names the engine reads only in quotes"), and `#syncInactiveSheetsFromEngine()` uses the same
  `quoteUnreadableSheetNames()`, and so does every feed of a sheet's data into the engine
  (`#readableEngineContent()`), so `=Лист2!A1` in a sheet not shown yet calculates too. A rename that renamed an engine sheet is one undo step (`#recordRenameStep()`, the
  legacy `done()` path): the steps before it hold text with the old name, so undoing an older row
  removal against the renamed engine read `#REF!`; undone in order, the rename goes first. The step
  is recorded only while UndoRedo is on and keeps the model it was made in: replayed after the bar was
  turned off or rebuilt, after its sheet was removed, or when another sheet took the name, it passes as
  done (`#lastCommitCanceled` keeps a `beforeSheetTabRename` veto on the stack, nothing else), or it
  threw on a `null` model and every later undo hit it again. Renaming an active sheet whose data the
  host froze goes through `updateData()`, which clears the undo history (a known limitation in the
  guide). A rename that only changes the case of the name renames that one engine sheet, not a collision
  (`isOtherEngineSheet()` compares sheet ids). After a structural change on the active sheet
  (rows or columns inserted, removed or moved, cells moved, a NestedRows detach, or undo/redo of one) the engine's
  rewritten text is copied into the inactive sheets' data (`#syncInactiveSheetsFromEngine()`; for
  undo and redo only after a structural step, `#onAfterUndoRedo`, once the restore is complete, so the
  row hooks of the replay itself are skipped):
  HyperFormula moves `=Data!A5` to `=Data!A6` inside itself, and the Formulas plugin writes the
  new text back only for the grids it knows. A sheet left sorted or moved is written too: skipped, the
  first return hid the old text by taking the engine sheet over, but after a new order and another round
  trip the old text loaded again and the references moved back. Three rules make that write right. (1) Each
  cell is read at the engine position its stored order (`#engineOrders`) gives it, built by
  `listEngineElements()` (`../formulas/indexSyncer/engineElements.ts`), the same function the axis syncer
  orders the engine with: the named `sequence`, then `fillSequence`, then every other index ascending. A
  hand-rolled map treated an empty `sequence` as "no rows" instead of physical order and skipped a row filled
  after the sort. (2) The text is read through `#physicalFormulaText`, which shifts back only what an
  order moved. HyperFormula treats the two ways an order reaches it differently: `setRowOrder` /
  `setColumnOrder` (a sort, the order a hold sends when it ends) moves cells keeping their relative offsets,
  so the text reads its relative references from the new place (`=Main!A1..A6` sorted descending came back
  reversed), while `moveRows` / `moveColumns` (a manual row or column move) keeps every reference on its
  cell. The axis syncer records, per physical line, how far the `set*Order` calls moved it since the order
  was last physical (`AxisSyncer#getOrderShift()`, exported as `orderShifts` in the engine order), and the
  engine's fill transform (`getFillRangeData`) shifts the text back by that much. Running the fill from the
  engine cell to the physical one for every order wrote `=Main!A8` for a row moved to the top, and
  `=Main!#REF!` for one moved down; a sheet moved and then sorted shifts back the sort's part only. A move
  also moves every reference to the cells it moves, so the text's references to its own sheet name engine
  cells: they are rewritten through the map from the moved place (`engine index - order shift`) to the
  physical one (`remapOwnSheetReferences()` in `formulaReferences.ts`, which leaves other sheets, strings,
  error literals and function names alone). Without it, a moved column's `=Main!A1+B1` came back `+C1`, a
  reference to itself (`#CYCLE!` once the column moved back). A sheet moved while an order was on has no
  such map (the moved places collide), and its own references are left as the engine has them. (3) A sheet whose stored order is no longer taken over
  (`#engineOrderToAdopt` answers `null`: the host replaced or resized its data) is skipped: the engine no
  longer holds rows the data has. Two shortcuts keep the cost near the plain path, and both are exact. The
  per-cell quoting pass (`#formulaQuoterFor`) is skipped when every engine sheet name reads unquoted, because
  it can change nothing then. And `#engineTexts` remembers, per sheet, the texts the engine gave in the last
  sync: a cell still holding one is in the engine's own spelling, so the parse that keeps a host's spelling
  (`validateFormula`, `normalizeFormula`) is skipped for it. The parse and the quoting were most of the
  write-back's cost on a large sorted sheet. Pinned by "a sorted sheet the user left, after a structural change on the
  sheet it reads" in `tests/e2e/sheets-bar-formulas-order.spec.ts`. Only its formula cells whose text names the active sheet, or holds `#REF!` (an undone
  removal brings the reference back), are read, one by one. A cell is written only when its references
  differ: the host's own text (`=sum(data!a1)`) is kept when the engine's normalized text of it is the
  same. Reading cell by cell (`getCellFormula`) replaced serializing every inactive sheet, which made
  each insert, removal, move and undo pay for the whole workbook (+21% per `alter` on five 10,000 x 5 sheets, measured). **The bar feeds,
  copies back and renames through one column layout** (`getEngineColumnLayout()` in
  `formulaSheetData.ts`), the one the Formulas plugin feeds a shown sheet with: array rows as they
  are unless `columns` or `maxCols` leaves data columns out, then the shown columns only; object rows
  one column per `columns[].data` path, or per leaf path of the first row (nested objects as `a.b`);
  NestedRows rows flattened parent first. Before it, a sheet whose `columns` skipped a data column
  had the engine's column 1 copied into data column 1 (another formula's cell), and object rows were
  fed by each row's own keys. A `columns` function or a `dataSchema` has no layout the bar can know
  ahead of time, so such a sheet is fed as before and never copied into. A sheet too large for the
  engine is emptied there with a warning, as the Formulas plugin does, instead of throwing out of
  the build. Sheet names are compared with plain `toLowerCase()`, as the engine compares them: a
  locale-aware lower case turned `ITEMS` into `ıtems` on a Turkish host. A sheet added or fed while a grid holds writes (`formulas.batchEvaluation`) flushes them first
  (`#feedFormulaSheet()`): the add and the feed recalculate other cells (a `#REF!` that names the new sheet turns
  into its value), and joining the held recalculation made the release validate cells nothing validates without
  the setting (pinned by "validates the cells it validates without the setting when a sheet is added" in
  `__tests__/batchEvaluationFlush.unit.js`). Every engine call the bar makes itself (add, feed, remove, the copied
  named expressions) runs through `#withEngineWrite()`, which is `Formulas#runEngineWrite` on the engine
  being written. The grids on that engine whose sheet the call recalculated paint once when it ends, including a
  standalone grid while this grid's Formulas plugin is off or bound to another engine. A workbook build
  wraps its registration loop in one scope per engine (`#withEngineWrites()`), so it paints once, not once per fed sheet while the grid
  still shows the previous workbook. A removed sheet is removed
  from the engine; a duplicate binds to an engine sheet of its own, with its references to its
  own sheet name pointed at the copy and the original's sheet-scoped named expressions copied
  before its content is fed (`#registerFormulaCopy()`); a runtime-added sheet with
  no `settings` inherits the shared engine under its own name — and carries no data, so the
  engine reports that sheet as `0x0` while the grid counts its default rows and columns. Its
  axis order is therefore not mirrored into the engine until the sheet holds data; the
  mechanism, and why the stored baseline records identity rather than the grid's order, is in
  `../formulas/AGENTS.md` ("The engine's sheet size is not the grid's axis length"). A brand-new binding (add,
  duplicate) goes through `freeEngineName()` — a `sheetName` may differ from its tab name, so
  a free tab label can still identify another sheet's engine data, and reusing it would
  overwrite that data. **A workbook build reuses an engine sheet that exists** (the host may have
  built it for the sheet), **but not one an earlier declared sheet of the same build bound to**
  (`#claimEngineName`, `#engineNameClaims` per engine, lower-cased as the engine compares names):
  `Data` and `data` were one engine sheet, and the later sheet's data overwrote the earlier one's. The
  later sheet gets a numbered name (`freeEngineName()`, skipping names claimed in the build, names any
  sheet of the build asks for, collected before it registers anything (`#engineNameRequests`, so `data`
  numbered beside `Data` never takes the `Data (2)` a later sheet declares), and taking
  over only a numbered name an earlier build gave, `#numberedEngineNames`, so a rebuild of the same
  sheets binds each to its own sheet again and an engine sheet the host built is never taken), the
  name is written into its `formulas.sheetName`, and `warn()` names both sheets; formula text is not
  rewritten, so `=data!A1` still reads `Data`. The claim is the name the sheet is actually bound under:
  a declared `Q1\nQ2` that binds under its tab name `Q1 Q2` is resolved before the claim
  (`#tabBoundEngineName`), and a name `engine.addSheet()` reports back moves the claim
  (`#recordBoundEngineName`), or a later `q1 q2` bound the same engine sheet. A declared sheet with a built engine and no
  `sheetName` is registered under its tab name in the build: unregistered, the Formulas plugin kept
  the engine sheet the grid was bound to before the switch and wrote this sheet's data into it.
  A sheet `addSheet()` adds with a built engine and no `sheetName` gets `freeEngineName()` of its tab
  name, written into its `formulas.sheetName`, so it never binds another sheet's engine sheet (a duplicate
  of it then copies that name's sheet). Pinned by the "declared sheets whose engine sheet
  names collide" and "sheets bound to a shared engine without a sheetName" blocks of `__tests__/formulaSheets.unit.js` and `tests/e2e/sheets-bar-formulas-order.spec.ts`.
  A rename whose new name already identifies another engine sheet is
  rejected up front (`#renameCollidesInEngine`), the way a tab-name collision is — committing
  the tab first would leave it showing a name its formulas do not resolve against. The binding
  follows the name `engine.addSheet()` reports back — the engine can normalize a name the
  model told apart. `sheetModel.duplicateSheet` copies a sheet's `settings` with
  `copySettingsValue()` (arrays and object literals level by level, with a cycle guard; every class
  instance by reference; own `__proto__`, `constructor` and `prototype` keys left out, since a settings
  object parsed from JSON can carry them), never `deepClone()`, which walks any object: a HyperFormula engine in
  `formulas` or an Angular `TemplateRef` renderer has a cyclic object graph, and the clone recursed
  until the stack overflowed (a cloned engine would be a broken object anyway).
- **The engine keeps a sheet in the order the user left it, and a return takes it over.** The
  Formulas plugin mirrors a sort or a row and column move into the engine, and every order it hands
  the engine moves the formula cells with their references (`#REF!` past the first row), while the
  sheet's data keeps its own order and its old text (the plugin writes text back only in physical
  order). Loading the data again and sorting it, which a switch used to do, produced other formulas
  than the ones the user left: a moved column came back as `#REF!`, a SUM over an edited sorted
  column too, and the values after an insert on a sorted sheet changed. And whether a cross-sheet
  reference read the sorted or the unsorted sheet depended on whether the user had visited the
  sheet before, because the neutral reset of a first visit unsorted the departing sheet in the
  engine and a revisit did not. So the whole switch runs inside
  `Formulas#runWithEngineOrderHeld()` (`#withEngineOrderHeld`): no order change of the reset, the
  load or the restore reaches the engine, and the order the grid ends on is sent once. The departing
  sheet's engine order is stored when it is not physical (`#captureEngineOrder`, through
  `Formulas#exportEngineOrder()`), and a return whose data array is the same object with the same
  length takes the engine sheet over (`#engineOrderToAdopt`): the load writes nothing and adopts the
  order, which the restored grid order then matches, so nothing is sent at all. A host that replaced
  or resized the data while the sheet was away gets the plain load (and the old re-sort). A host
  that changed cells in place on an away sorted sheet is not seen; the sheets bar guide's known
  limitations and the wrapper `AGENTS.md` pitfall tables say so. The order is captured after the
  `afterSheetTabStateCapture` listeners, so a sort one of them makes is part of it.
  **A sheet whose engine sheet does not outlive the switch stores the engine content too**
  (`#keepsEngineSheet`: anything but a `sheetName` in a built engine instance). An engine built from the
  `HyperFormula` class is destroyed when Formulas is disabled (a sheet without formulas) and built again
  on return; a grid-level class keeps one engine whose single sheet every formulas sheet's load
  overwrites; a built engine without `sheetName` gets a new engine sheet. The identity check in
  `#engineOrderToAdopt` then never matched, the return replayed the order with `setRowOrder` /
  `setColumnOrder`, and a moved column came back as `#REF!` and a moved or sorted sheet with an insert or
  an edit came back with other values. `#captureEngineOrder` passes `withContent` to
  `Formulas#exportEngineOrder()` for such a sheet, and the return writes that content into whatever
  engine sheet the load binds before it adopts the order. A duplicate of such a sheet gets the same
  stored order and content for its first visit (`#copyEngineContentOrder`). A rename rewrites that stored
  content with the sheet's data (`#rewriteStoredEngineContent`, from `#rewriteFormulaText`), or the
  return wrote the old name back into the engine as a `#REF!`. Pinned by
  `__tests__/ownEngineOrder.unit.js` and the "engine of its own" cases of the spec below.
  **Open:** a sheet with no `sheetName` on a shared built engine binds the engine sheet the previous
  formulas sheet left bound (the Formulas plugin falls back to its last `sheetName`), so after a visit to
  a named sheet its load overwrites that sheet's engine content. Unrelated to the stored order: it
  happens with no move or sort.
  **Open:** `updateSheetSettings()` that redeclares the order (`manualColumnMove: false`) of a hidden
  sheet with a stored engine order keeps that order: the return adopts it, the reset grid order is sent
  with `setColumnOrder`, and the engine's rewritten text (`=D1+B1`) is written back into the data. Same
  on a shared engine with `sheetName`.
  A sorted inactive sheet's data keeps its old text: the bar does not copy engine text into it
  (`#syncInactiveSheetsFromEngine` skips it), and a rename rewrites only the name in it. Pinned by
  `tests/e2e/sheets-bar-formulas-order.spec.ts`.
  **A duplicate of such a sheet takes the engine order over too.** It copies the original's sort and
  row and column order (see the duplicate bullet below), but its data is the original's stale physical
  text, so seeding the copy's engine sheet with that data and letting the first visit move it into the
  copied order gave `#REF!` for a moved row or column and other values after a moved row plus an insert.
  `#registerFormulaCopy` therefore writes the original's engine content (self-references repointed, as
  for the data) into the copy's own engine sheet and stores the original's order for the copy under the
  copy's sheet id and data (`#seedCopyInEngineOrder`), so the copy's first visit adopts it like a return.
  The original's order is read live from the Formulas plugin when it is the active sheet, else from its
  stored entry (`#engineOrderOf`). The copy never shares the original's engine sheet. Pinned by the
  `duplicate` tests in `__tests__/formulaSheets.unit.js`.
- **Show-formulas mode is per sheet** (`#captureFormulaText`, `#restoreFormulaText`), like a sort:
  it lives on the Formulas plugin, so it carried over to the next formulas sheet and was dropped by a
  sheet without formulas, which turns the plugin off.
- **A sheet's cell meta lives in core's cell meta only, and a return writes it back eagerly.** The bar
  keeps no copy of its own while a sheet is shown, and adds no listener to the cell meta read path or to
  row and column changes. When the user leaves a sheet, `#captureCellMeta` stores in `viewState.cellMeta`,
  by physical indexes, every key set through `setCellMeta()` (core's `getUserDefinedCellMetas()`, which
  includes what an undo put back) and a `valid: false` entry for each cell whose meta holds one
  (`getInvalidCellMetas()`, which also lists the marks the validation flow writes without `setCellMeta()`).
  A return hands them to `_applySettingsAndData()` as `keptCellMetas`, and core writes them in the meta
  phase, before the `cell`-option replay (a restated `cell` entry wins on a key both set, as it does in
  core's own cache-reset replay) and before `afterCellMetaReset`, through `MetaManager` (no hooks, no undo
  entry, no render). An entry past the loaded data, or on a filler row or column the load appended for
  `minRows`, `minSpareRows`, `minCols` or `minSpareCols` (`DataMap#isTrailingFillerRow`/`Column`), is dropped:
  the host may have shortened the sheet's data while it was hidden, and that meta would land on a filler or
  on a row an `auto` append adds later. A filler the user set meta on while the sheet was shown is part of
  the sheet's data by then, so it keeps its meta.
  From then on they are ordinary cell meta, so undo and redo, `alter()`, a host `loadData()` from
  `afterSheetTabStateRestore`, and the `type` expansion act on them as on a grid without the bar. The
  `afterSheetTabStateCapture` JSDoc tells listeners that `cellMeta` is physical and can hold `valid: false`
  and internal `_` keys (`_typeEditorRequested` is what carries an `editor: true` and must stay).
  - **This replaced a lazy overlay, and its failures are the reason not to bring one back.** The old
    `#trackedCellMeta` map was pasted over every meta read from `afterGetCellMeta`. It was a second
    source of truth: an undo restores meta without `setCellMeta()`, so undone values came back; it wrote a
    `type` after the type had expanded, so the cell had no renderer or validator; it survived a host
    `loadData()`; it re-keyed the whole map on every insert and remove; and it translated the row index it
    was handed, which is already physical for a row the filters removed (`getCheckboxCellMeta()` passes it
    as `visualRow`), so "check all" read another row's `readOnly`.
  - **Eager costs what core held anyway.** The restore stores one meta object per cell the user set, the
    same objects core held before the user left. Measured against the overlay on a 5000 x 20 sheet: a
    switch is no slower at any count (about 105 ms against 128 ms with 50k marked cells), meta reads stay
    flat where the overlay made them 1.5 to 2.6 times slower, and an insert with 50k marked cells takes
    about 36 ms against 72 ms. The 130k-entry figure that once argued for the overlay came from `valid`
    entries, which are not stored as user meta.
  - **Left out of the snapshot** (`UNKEPT_META_KEYS`): MergeCells' `hidden` and `spanned`, because the
    switch restores the merges and a kept copy would stay on the cells of a stored merge that no longer
    fits; and `valid` as a user-defined key, because `valid` comes only from core's list of the cells whose
    meta holds `valid: false`, whatever wrote it, so a `valid: false` is kept and a `valid: true` is dropped.
  - **A kept key makes the source-data validators look at every cell only when its name can bring a
    validator in.** The load's `runSourceDataValidators()` runs after the meta phase, and it used to scan
    every cell whenever any user-defined meta existed. With no column validator it now skips unless a kept
    key is `type` or `sourceDataValidator` (`canStoredMetaAddValidator()` in `dataMap/sourceDataValidator.ts`),
    so a comment or a `readOnly` no longer costs a per-cell pass on every switch back. A kept `type` still
    pays it, and validates nothing: the uncached read the validators use does not expand a stored `type`, so
    the cell has no `sourceDataValidator` of its own there. Develop scanned on any user meta, so this is no
    regression.
  - **Known limit:** a mark is put back as it was. A cell that becomes invalid while its sheet is hidden is
    not marked until it is validated again, because validating the whole sheet on every switch costs too
    much; the sheets bar guide says so.
  - **A duplicate takes its original's whole view state** (`#copyViewState`), meta included: the grid's when
    the original is shown, what it left with otherwise. The selection and the scroll position are reset to the
    neutral values, because the copy is a tab the user has not been on; everything else (order, sort, filters,
    hidden, trimmed and collapsed indexes, sizes, merges, freeze, page, checked rows) comes along, so the copy's
    first visit is a restore and fires `afterSheetTabStateRestore`. On a formulas sheet the copied order needs
    the original's engine order with it, or the copy's formulas break (see "The engine keeps a sheet in the
    order the user left it" above). Every value is copied, but not all through
    `deepClone()` (`#cloneViewStateParts`): the flat index arrays (`FLAT_VIEW_STATE_KEYS`) are `slice()`d and
    the size pairs (`SIZE_PAIR_VIEW_STATE_KEYS`) copied pair by pair, because the recursive `deepClone()` over
    arrays the length of the row count made a 100k-row duplicate about 70% slower in jsdom. A new flat number
    array in `ViewState` belongs in that set; anything nested stays on `deepClone()`. The meta is copied entry
    by entry (`#cloneCellMeta`: a plain object or array value is deep-cloned, a class instance at the top level
    is shared, because a clone would lose its prototype, and one nested inside an object value comes out as a
    plain object). A duplicate of a hidden original also takes its `updateSheetSettings()` marks
    (`#copyRedeclaredState`: `#redeclaredParts`, `#redeclaredMerges`, `#redeclaredBorders`,
    `#redeclaredPageSize`). Its settings are the new ones but its view state is the kept one, so without the
    marks its first visit restored the old hidden columns, merges, borders, or page size over the new
    settings. A new per-sheet mark set by `#dropKeptStateFor` belongs in that method too. The meta is copied even when empty, so the copy does not take declared borders its original
    no longer has. An original that was never shown has no view state, and its copy opens the way the
    original would. The copy's engine order (`#engineOrders`) is not copied: the copy has an engine sheet of
    its own, seeded with the duplicated data.
  - **A server response that replaces a hidden sheet's rows removes `cellMeta` from its view state**
    (`#keepDetachedOutcome`), because the meta described the old rows. The field is absent rather than empty
    on purpose: an empty list means "the user left no meta", which on a return keeps a declared
    `customBorders` array from being applied (the user cleared the borders), while an absent one lets the
    declared borders apply to the fresh rows. Pinned by "a response that lands off-screen brings back the
    borders the sheet declares" in `tests/e2e/data-provider-sheets-bar.spec.ts`.
- **A live-grid build resets the view state.** `#buildInitialWorkbook` calls `resetViewState`
  after applying the opening sheet whenever the grid's view exists — `loadData` does not clear
  filters, hidden or trimmed indexes, merges, borders, or manual sizes, and an `updatePlugin`
  rebuild would otherwise capture the previous workbook's collections as the opening sheet's
  own state on the first switch away.
- **The bar owns the grid-level `dataProvider` gate, not the plugin conflict registry.** A `registerConflict('dataProvider', [...])` entry (the mechanism `pagination`, `trimRows` and the rest use) would block *every* sheet's `dataProvider`, including a sheet that declares its own — this needs a per-sheet answer, so the bar decides it directly. The pieces, each pinned by a spec in `tests/e2e/data-provider-sheets-bar.spec.ts`:
  - `#captureGridDataProvider()` records a **truthy** grid-level value in the settings baseline when a workbook starts (a non-preserved enable) and warns once (`GRID_LEVEL_DATA_PROVIDER_WARNING`) — also when every sheet declares its own, and also for `sheetsBar: true` without `sheets`, whose single wrapped sheet gets `null` through `#withBaselineFor(undefined)` like any other sheet. A falsy value is not recorded: a workbook where nobody declares a `dataProvider` must never write the key to the grid (no `dataProvider: null` in a switch payload, no extra `updateSettings({ dataProvider: null })` on a `sheetsBar: false` teardown, `getSettings().dataProvider` stays `undefined`; pinned by unit tests).
  - `#withBaselineFor()` forces `dataProvider: null` on a sheet without a **truthy** own `dataProvider` (a sheet declaring `dataProvider: null` is local, not "has its own"), but only while there is one to take off the grid: a baseline entry, or a truthy value on the grid (the previous sheet's own, which a rebuild does not record in the new baseline). A genuine teardown gives the grid-level value back through `#restoreBaselineToGrid()`. **The baseline never reads `dataProvider` from the grid**: the generic loop in `#withBaselineFor()` stores `undefined` for that key. A truthy grid-level value is already in the baseline by then (`#captureGridDataProvider()` runs before the workbook is built), so whatever the grid holds at loop time is a sheet's own — after a rebuild, the departing server sheet's. Read from the grid, that value became the "grid-level" one: `sheetsBar: false` gave it back, so the plain grid kept fetching from the sheet's server, and a second rebuild warned about a grid-level `dataProvider` nobody had set. Skipping the key instead of storing `undefined` brings the same bug back, since the teardown then writes no `dataProvider: null`.
  - `#onAfterUpdateSettings` blocks a value set later through `updateSettings({ dataProvider })` unless the active sheet declares a truthy own `dataProvider` (the user re-configuring the visible server sheet). It is registered with **`orderIndex` -1**, ahead of every plugin's `onUpdateSettings`: at the default order DataProvider enabled first, started a `fetchRows` call for the blocked value, and raised the loading overlay that the abort never cleared.
  - `#onBeforeUpdateData` keeps the visible sheet's rows. Core writes the new setting and, while `hasExternalDataSource` answers `true`, replaces the grid's data with a fresh `[]` placeholder (`updateData([], 'updateSettings')`) before any `afterUpdateSettings` listener runs; the sheet record still pointed at the local rows, but the grid held `[]`, and the next switch away stored `[]` as the sheet's data. The redirect answers the placeholder with the array the grid already shows (`updateData` on the same array keeps the index maps, so the sort and filters survive). It only matters while DataProvider's `hasExternalDataSource` listener is registered — the constructor one survives until DataProvider's first disable (`clearHooks()`), so the trap is a workbook that opened on a local sheet.
  - `#isRestoringBaseline` makes the gate stand aside while the teardown restores the grid-level value, and `disablePlugin()` drops the model before that restore, so the restored `dataProvider` fetches as a plain grid. On a `sheets` **rebuild** the grid-level value is not written back at all: `updatePlugin()` carries it in `#rebuildGridDataProvider`, `#restoreBaselineToGrid()` skips it, and the new workbook's capture reads it from there (written back, it enabled DataProvider and fetched for the moment between the two workbooks).
  - `#keepActiveSheetDataProvider()` keeps a `dataProvider` the user sets through `updateSettings()` on the visible server sheet as that sheet's own, so a switch away and back applies it again instead of the declared one. An explicit `dataProvider: null` is kept the same way, but only from a payload that does not name `sheetsBar` (only `null`: an `undefined` is "not passed"; and a React `dataProvider={null}` prop arrives beside `sheetsBar` on every render, which is a re-send, not a choice for the sheet), which turns the sheet local; before, the declared provider came back on the next return. The bar's own `updateSettings({ dataProvider: null })` reaches the same listener, and changes nothing there because it only runs for a sheet without a `dataProvider` of its own. It replaces the record's `settings` object (it may be the host's declared one) instead of writing into it. The block itself (`#recordBlockedGridDataProvider()` plus `updateSettings({ dataProvider: null })`) runs on EVERY call that carries a truthy grid-level `dataProvider`, including a wrapper re-sending the same settings on each render: core applies the payload before any listener runs and has no hook to strip a key first, and the value has to be written back through `updateSettings()` because core stores it on the global meta layer a direct write would only shadow. That misconfiguration is warned about once; the fix is on the host's side. On a **server** sheet the same re-send would otherwise read as the user re-configuring that sheet: `#isResentGridDataProvider()` recognizes the recorded grid-level object by identity, and `#restoreActiveSheetDataProvider()` writes the sheet's own `dataProvider` back through a nested `updateSettings()` inside `_runWithoutFetching()` (no abort, no refetch). DataProvider's `updatePlugin()` then skips the outer call, whose payload no longer matches the grid's value, and `#onBeforeUpdateData` keeps the visible rows for both calls (core empties them on any payload that replaces `dataProvider` with another value). Only a stable object is caught: an inline literal the host rebuilds on every render is a new value each time, and reads as a re-configure. That limit is part of the public docs (the `dataProvider` option's JSDoc in `metaSchema.ts` and the sheets bar guide tell a host to keep a grid-level object stable); keep them in step if the gate changes.
  A sheet's own declared `dataProvider` runs the switch's `updateSettings({ dataProvider })` call like any other overridden key; DataProvider applies it without a refetch because the whole `#switchTo` runs inside `dataProvider._runContextChange()` (`#withoutFetching`), which is passive.
- **The bar is the DataProvider context owner; everything sheet-shaped about server data lives here.** The contract is internal (`../dataProvider/AGENTS.md`, "Owner contract: contexts (internal)"): `#contextOwner` is registered with `_setContextOwner()` at the top of `enablePlugin()` and removed at the end of `disablePlugin()`, and all calls go through the `_`-prefixed DataProvider methods. Never replace it with hooks — a user listener could rewrite what the bar receives. The pieces:
  - **Context.** `getContext()` answers a **frozen empty token** per sheet (`#contextOf()`, `#contextTokens` + the reverse `#sheetsByContext`, both `WeakMap`s), never the `Sheet` record, so no outside code can reach a sheet's data or settings through DataProvider. Identity is per record, so a removed sheet or a sheet of a replaced workbook can never be mistaken for a current one. It is registered before the workbook is built: a rebuild on a live grid applies the opening server sheet, and starts its first fetch, inside `enablePlugin()`. Without a model it answers `null`, so the settings a teardown restores fetch as a plain grid.
  - **Server view per sheet** (`#serverViews`, a `WeakMap<Sheet, …>`): the last response, a pending fetch failure, and deferred mutation failures. A visible landing arrives through the owner's `onShownResponse`, which DataProvider calls with the normalized response before `afterDataProviderFetch` fires — never read it from that hook: `Hooks.run` hands a listener's non-`undefined` return to the next listener, so a user listener could rewrite the stored `totalRows` or `queryParameters` and the replay would show a wrong pager, sort, or filters (pinned by the `?userFetchListener=1` spec). Everything that settles for a sheet the grid does not show arrives through `onDetachedRequest` (`#keepDetachedOutcome()`), and an outcome reported for the sheet the grid shows (DataProvider reports one only while it is disabled there) is dropped rather than written over the visible sheet's record: a response's rows **replace** `sheet.data` — and the sheet's kept cell meta (`viewState.cellMeta`) is dropped with the old rows, the way a `loadData()` drops core's cell meta when the grid shown reloads, or a `readOnly` from the old rows came back on the new ones — never written into it: a host-declared `sheets[i].data` may be frozen (an Immer store threw, and the throw was reported as a fetch failure) or reactive (a Vue array ran an extra `updateSettings`); a failure is stored by the `kind` DataProvider reports (`fetch` → the sheet's fetch failure, shown with Refetch and no automatic refetch; `create`/`update`/`remove` → appended mutation failures). An outcome for a sheet of no current workbook is dropped. The owner also answers `getContextResult(context)` with the sheet's last response, so an off-screen save's refetch asks for the page the user left the sheet on, not the one the save was queued on, and a remove's follow-up counts that page's rows. The frozen case and the fetch-vs-mutation filing are pinned in `tests/e2e/data-provider-sheets-bar.spec.ts`, including a user `afterDataProviderFetchError`/`afterRowsMutationError` listener that returns values.
  - **Switch.** `#switchTo` runs inside `#withoutFetching`, i.e. `dataProvider._runContextChange()`: DataProvider stays passive (its state in a `try/finally`), resets the pager's server total before the switch, and syncs the loading overlay and the server-filter rollback after it — Pagination, EmptyDataState, and Filters are released plugins and must not listen to this plugin's hooks, so this plugin never relies on them doing so, and `#isSwitching` is `try/finally` too, so a listener that throws mid-switch leaves nothing stuck (pinned by a unit test). **The passive window covers `#switchTo` only**, and `afterSheetTabStateRestore` fires inside it: a sort or filter applied from that listener on a server sheet is canceled (`#answerPassiveSort` / `#answerPassiveFilter`), not sent to the server. A sort or filter made from an `afterSheetTabStateCapture` or `afterSheetTabChange` listener is an ordinary user action on the sheet shown at that moment and goes to the server. `#showServerSheet()` runs after the switch, before `afterSheetTabChange` fires, so the EmptyDataState and Filters listeners of that hook see the final state: deferred mutation toasts (`_showRequestError`), then the stored response replayed (`_restoreFetchResult(lastResult)`) whenever there is one, and only then `isFetching()` → wait, a stored fetch failure → the fetch toast over the replayed response (no refetch), a stored response → nothing more, else the first fetch (`fetchData()` with no override, failure logged like DataProvider's own internal refetches). **The replay comes before the wait on purpose.** The grid already holds the stored response's rows (`sheet.data`), while the query is the running fetch's (`#adoptPendingQuery`) and the pager's server total was reset by the switch, so waiting without the replay showed those rows under the running fetch's row numbers, with no sort indicator and a one-page pager; and when that fetch then failed, `revertPageTo()` had no total to page by, so the sheet stayed on "page 1 of 1". With the replay, the rows, the sort, the pager, and the row numbers all describe the stored response while the fetch runs, a failure leaves them there with its Refetch toast, and a success loads the requested page. EmptyDataState ignores a replay (`isRestored: true`), so the loading overlay of the running fetch stays up. A sheet without a stored response fetches on the page and page size DataProvider put the pager back to in the switch (the configured `initialPage` and `pageSize`, see `../dataProvider/AGENTS.md`), not on the previous sheet's. `isFetching()` ignores a silent (`skipLoading`) refetch, so arriving while a save's refetch of the sheet still runs replays the stored response first and the refetch lands after it (`afterDataProviderFetch` fires twice, the first with `isRestored: true`); pinned by a spec. The replay keeps the sort indicator, filters, and pager total correct while the refetch runs.
  - **Remove / duplicate / workbook replaced.** A removed sheet's context is released (`_releaseContext`). A genuine teardown releases every sheet of the discarded workbook (captured before the model is dropped) plus `null`; a non-preserved enable releases `null`, which aborts a plain grid's fetch still running when the bar is enabled on a live grid. A plain grid's save still pending then is dropped by DataProvider (no refetch, no revert into the new sheet, no toast; pinned by a spec). A preserved `updatePlugin` round trip releases nothing. A duplicate gets the original's last response (`#copyServerView`), not its pending failures or its running fetch.
- **A `sheetsBar: true` workbook keeps the visible rows when it gets the top-level `data` it already
  received** (`#receivedTopLevelData`: the grid's `data` at build, then every `updateSettings()` array;
  reset when the bar turns off or the workbook is rebuilt). "Declares no sheets" is any `sheets` that is not a
  non-empty array (absent, `null`, `undefined`, `[]`, `#keepsUndeclaredWorkbook`), the rule the build uses;
  checking only for an absent key let a `{ sheets: null }` re-render load the first sheet's array into the
  visible one. Ask "is this the array the grid already got",
  never "does a sheet still hold it": a wrapper re-render after the first sheet was removed sent an array no
  sheet held, and it replaced the visible sheet's rows. **A new array belongs to one sheet**, the one built
  from the grid's data (`#topLevelDataOwnerId`, by id, so a rename or a move keeps it and a duplicate is not
  it): loaded when that sheet is shown, put in as its data while it is hidden (`#replaceHiddenSheetData`, which
  drops what the sheet kept from its last visit, as a `loadData()` would, and feeds its engine sheet), and
  ignored with one warning per array (`REMOVED_DATA_OWNER_WARNING`) once it was removed. Turning the bar off
  and on or rebuilding picks a new owner. A payload that turns a declared workbook into `sheetsBar: true` loads
  its `data` (`#declaredEntries` is not empty yet). The rule covers the `data` of `updateSettings()` and an
  `updateData()` with source `DATA_BINDING_SOURCE` (`'dataBinding'`), which the Angular wrapper sends its
  `data` input with (React and Vue send `updateSettings({ data })`). Any other `updateData()` call acts on
  the visible sheet, as `loadData()` does: routing every host `updateData()` through the rule made a plain
  call update a hidden sheet, and a no-op once the first sheet was removed. The Angular wrapper keeps
  `updateData()` instead of `updateSettings({ data })` because the latter also fires the settings hooks and
  every plugin's settings update.
- **A `sheetsBar: true` workbook on an engine instance takes its tabs from the engine** (`#planEngineSheets`,
  `planEngineWorkbook()` in `engineSheets.ts`, pure and unit-tested in `__tests__/engineSheetsPlan.unit.js`).
  It applies when `sheets` is not a non-empty array and the grid-level `formulas.engine` is an instance holding a
  sheet; a class, an empty engine, or a declared `sheets` keep the old builds. The engine is read only by a
  genuine (non-preserved) enable, so a wrapper re-render never reads it again, and engine sheets the host adds,
  removes or renames later are not followed (documented limitations). The entries go through the same build as a
  declared workbook (`#buildSheetsWorkbook`) with `declared: false`, so nothing lands in `#declaredEntries` and
  the workbook behaves as `sheetsBar: true` (no host array to write into, `#topLevelDataOwnerId` is the tab the
  build opened, which is the data tab whenever `data` was given; keyed on the first tab, a later `data` landed in
  the first engine sheet). Six rules ride along. (1) **Tabs keep the engine's order (`getSheetNames()`), and the
  opening tab is chosen in place** (`openingIndex`, passed to `#buildSheetsWorkbook`): the grid's `data` tab
  (an existing `sheetName` sheet at its engine position, a new engine sheet last, where the engine adds it), else
  the `formulas.sheetName` sheet, else the `activeSheet` position, else the first tab. Nothing is reordered, so
  `activeSheet` means the same position before and after init. (2) **No engine sheet is fed at the build** (`#registerWorkbookFormulaSheets(null)`):
  each already holds its tab's content, and the opening sheet's load writes once. (3) **Every tab, the opening
  one included, carries a `formulas.sheetName`**, so the opening sheet's settings bind Formulas to an existing
  engine sheet before the first load. The stray-sheet trap is what happens without it: `sheetsBar: true` with
  an engine and no `data` used to wrap the grid's default empty rows as `Sheet1` with the grid-level
  `formulas` (no `sheetName`), and Formulas added an empty engine sheet (`Sheet3` on a two-sheet engine) to
  the host's engine. The test "leaves the engine with its own sheets only when no data is given" pins it. (4) **A `sheetName` the engine lacks, without `data`,
  warns and opens the first tab; nothing is created**, while the same name with `data` creates that sheet (as
  Formulas would). The data tab without a `sheetName` is named `peekDefaultName()` made free against the engine
  names, so tab and engine sheet share the name. Pinned by `__tests__/engineSheets.unit.js`, including "writes
  no engine sheet but the opening one while the workbook is built" for rule (2). (5) **Engine sheets bound to
  another grid are left out** (`Formulas#getSheetNamesBoundElsewhere()`, which reads the engine registry and
  names every sheet a Handsontable instance other than this one is bound to, passed as `excludedNames`; it walks the registry list, not `getRegisteredHotInstances()`, whose `sheetId` map keeps one grid per sheet, so a sheet two grids share was missed when the bar was enabled on the later one), so the bar
  never lists, edits, renames over, or removes another grid's sheet on a shared engine. An engine whose every
  sheet belongs to other grids falls back to the plain `sheetsBar: true` build. When the grid-level `sheetName`
  names one of those sheets, that build still binds its one tab to it through the grid-level `formulas`, as the
  grid does without the bar (two grids on one engine sheet is a Formulas misconfiguration the bar cannot undo), so
  `#planEngineSheets` warns before it returns `null` instead of falling back silently. **A grid-level `sheetName` that
  names a sheet bound to another grid gets no tab, with `data` or without:** `planEngineWorkbook()` reports it as
  `boundElsewhereSheetName`, the first tab opens, and `#planEngineSheets` warns that the sheet is bound to another
  grid. Matched against the filtered names, it read as missing: with `data` the data tab was bound to the other
  grid's sheet (removing the tab deleted it), and without `data` the warning said the engine had no such sheet.
  With `data`, the grid's `data` gets no tab at all (`ignoresData`, `#topLevelDataIgnored`): the warning says so,
  the owner is `null`, `#onBeforeLoadData` redirects the init load to the opening tab's array (loaded, `data`
  replaced the first engine sheet's content), and a later `data` is ignored without `REMOVED_DATA_OWNER_WARNING`,
  whose "was removed" would be wrong here.
  (6) **On a live grid (an enable after init, or `false` then `true`) without a grid-level `sheetName`, the sheet
  the Formulas plugin is bound to opens in place** (`#withBoundSheetName`, when that plugin is on and holds the
  same engine): the grid's rows already sit there, so that sheet opens under its own name and no new engine sheet
  is added. Without it, a late enable with `data` added a second copy of the rows (`Sheet1 (2)`), and a re-enable
  after `sheetsBar: false` reopened the first tab instead of the sheet the grid kept. **That sheet is the data tab
  only when nothing else is remembered.** A `sheetsBar: false` teardown remembers the engine sheet of the data
  owner tab with its engine (`#detachedDataSheet`, from `#dataOwnerEngineSheet()`), and the next build takes it
  (any build drops it; destroy too). When it is in the same engine, not bound to another grid, and the grid
  shows another sheet (`#detachedDataTab`; it returns `null` when the grid still shows that sheet, so the usual plan binds the live `data` array and edits keep reaching it), that sheet becomes the data tab (`dataIndex`, returned by
  `#buildInitialWorkbook` as the owner id) and the plan gets no `data`, so every tab, the shown one included, holds
  its engine content and nothing writes the grid's `data` into the shown sheet. Without it, after a switch and a
  toggle, a later `data` replaced the shown sheet's engine content (`Report!A1`, a formula) or landed in a hidden
  sheet while the grid stayed unchanged. **Known limit:** a grid built with
  the engine, no `data` and no bar already holds the empty engine sheet Formulas added at its init, so a later
  `sheetsBar: true` shows that sheet as one more tab (the open one); the guide says so.
  An engine sheet name `clampSheetName()` changes (over 50 characters, outer spaces, control characters) gets the
  clamped tab name and a warning: `formulas.sheetName` keeps the engine name, so a tab rename does not follow into
  the engine (`#renameFormulaSheet` compares names).
- **A sheet added without data starts with `NEW_NESTED_SHEET_ROW_COUNT` empty object rows (`createEmptyObjectRows()`, each its own object) while it would show with NestedRows on**
  (`#blankSheetData`: its own `nestedRows`, else the grid-level value). NestedRows answers an array of
  arrays by logging an error and turning itself off until the next sheet with object rows, so the add
  button's `createEmptySheetData()` showed a new sheet with the tree view off and an error in the console.
  Pinned by `tests/e2e/sheets-bar-data-bound-settings.spec.ts` ("NestedRows on the whole grid").
  When neither `columns` nor `dataSchema` names the columns, each blank row gets the keys of the grid's
  first row with `null` values (no `__children`): core reads object rows' columns from the first row, so
  empty objects gave the new sheet 0 columns and a "no columns" warning. A sheet in `sheets` without
  `data` gets the same rows when the workbook is built (`#buildSheetsWorkbook`), keyed by the opening
  sheet's first row instead: the grid's own `data` is not that sheet's yet, so reading it gave the sheet
  0 columns. The opening sheet is the `activeSheet` entry, or the first one when `activeSheet` names no
  entry, the same fallback the switch uses. Pinned by `tests/e2e/nested-rows-sheet-switch.spec.ts`.
- **A declared workbook wins the initial data load.** `#onBeforeLoadData` redirects the init
  load at the active sheet's array (warning once about a clashing top-level `data`): the grid's
  init pass loads `data` after the plugin already applied its sheet, and without the redirect
  the first switch-away would capture the host array over the sheet's declared rows —
  destroying them. The redirect is a `beforeLoadData` filter at the default `orderIndex`, and
  another plugin that validates the incoming array in the same hook must register behind it —
  `nestedRows` does so with `orderIndex: 1`, because at its `PLUGIN_PRIORITY` (300) it otherwise
  judged the host's placeholder array and self-disabled before this redirect ran (DEV-2939).
  Keep this listener at the default order, or that ordering silently inverts. The warning is
  skipped (redirect still applies) when `hasExternalDataSource` is `true` for the active sheet —
  that load is core's own placeholder `[]` from a `dataProvider`-backed sheet, not a real
  top-level `data` clash, and without the check every workbook whose first sheet declares a
  `dataProvider` would warn on every load. **The same rule holds on an update**:
  `#keepDeclaredSheetRows` (called from `#onBeforeUpdateData` for the `updateSettings` source) hands
  core the rows the grid shows instead of a top-level `data` beside a declared workbook, with the same
  one warning. Applied, it replaced the active sheet's rows, and the next switch away stored the host's
  array as that sheet's data; a wrapper re-sending its `data` prop on a re-render did that unasked. It
  stands aside for a `sheetsBar: true` workbook (no declared entries: the grid's own data is its only
  sheet), during a switch, and while `hasExternalDataSource` answers `true`, because the incoming array
  is then core's `[]` placeholder for a `dataProvider` the user re-configured on the visible server
  sheet. Core writes that placeholder only for a payload that replaces `dataProvider` with another value: a
  top-level `data` beside a server sheet is ignored there with core's warning and keeps the rows, and so is
  the same `dataProvider` object sent again, so neither reaches this listener. It also stands aside when the grid-level `sheetsBar` setting no longer declares a workbook
  (`#declaresWorkbookNow`: `false`, `true`, or `sheets: null`/`[]`): core loads a payload's `data` before
  `afterUpdateSettings`, where the bar is turned off or rebuilt, so `{ sheetsBar: false, data }` reached the
  redirect while the old workbook was still built and lost its rows. Keep the DataProvider redirects ahead
  of it in `#onBeforeUpdateData`. The Angular wrapper's `[data]` input calls `updateData()` with source
  `'dataBinding'`, which goes through this rule like `updateSettings({ data })`.
- **Known and accepted:** a truthy grid-level `dataProvider` triggers the gate warning even when it is not a complete configuration (the gate does not validate it); and a genuine teardown drops the model before it restores the grid-level settings, so listeners of the restore's `updateSettings()` already see a grid without sheets (`getSheets()` is empty).
- **`sheets` works like `data`: the bar writes into the host's array.** A rename writes `entry.name`
  (`#writeDeclaredName`), an add or a duplicate pushes `{ name, data, settings? }` with the sheet's own data
  array (`#appendDeclaredSheet`), and a removal splices the entry out (`#pruneDeclaredSheet`), in every
  configured array (`#configuredSheetArrays`: the grid-level and the merged one, usually one object). Each
  write ends in `#recordBuiltSheets`, so the snapshot stays the array as the bar left it. The host never has
  to copy a change back, and the host's own edits of the array are not watched. A frozen array or entry
  refuses the change with a console warning (`#refuseUnwritable`), from the bar and from the API alike, and
  the docs say so. The check runs before anything changes (`#canWriteSheetArrays`, `#canWriteDeclaredName`,
  called ahead of the model change in add, duplicate, remove and the rename commit): thrown from the write
  itself, it left the tab added or removed with no hook fired and no record in the array. Do not turn it back
  into a throw: from a gesture in the bar the error reached no host code, and a rename left the tab with its
  input in place of the label, a `div` instead of its `button`, because the tab strip had already ended the edit. An added entry is read back from the array after
  the push, so a Vue reactive proxy, not the raw object, is what later renames write into (a write into the
  raw object never reached the app's template). Tab order is NOT written: a move is
  internal, like a row move. Instead `#physicalOrder` keeps the sheet ids in the host array's order (filled by
  the build, appended by an add and a duplicate, spliced by a removal, carried across a preserved cycle).
  `activeSheet` is a position there, not in the tab order: at the build, in `#applyActiveSheetSetting`, and
  after a removal, where `#shiftActiveSheetSetting` lowers the stored value (through `updatePluginSettings()`,
  so the plugin's own copy changes and the host's `sheetsBar` object does not) the way `alter()` lowers
  `fixedRowsBottom`. Resolving it in tab order made a controlled React `activeSheet` switch forever after a
  tab move. **A re-sent `activeSheet` is compared with the last number the host sent**
  (`#lastActiveSheetSetting`), never with the lowered copy: a wrapper re-sending `1` after the removal of
  sheet 0 read as a change from the lowered `0` and jumped to another sheet. A payload without `sheets` (a
  partial `updateSettings({ sheetsBar: { activeSheet } })`) is always an explicit request. Two limits: a
  sheet's `data` the bar replaces with a new array (a server response for a hidden sheet, a frozen array
  copied on a rename) is not written into the entry; and a `sheetsBar: true` workbook has no array, so
  nothing is written there and its `activeSheet` counts in tab order (`#sheetIdAtPosition`).
- **Never wrap host-reachable code in `Core#batch`/`batchRender`** — neither resumes in a
  `finally`, and a listener throwing mid-switch would leave the grid render-suspended for
  life. The plugin's `#batchRender` and core `viewState.ts`'s `safeBatch` are the guarded forms
  (same reasoning as MergeCells).
- **`ariaTags: false` keeps every ARIA state attribute off the bar.** The paging arrows' real
  disabled state is the `ht-sheets-bar__button--disabled` class (`DISABLED_CLASS` in
  `overflow.ts`); `aria-disabled` and the anchors' `aria-expanded` are mirrors written only
  while ARIA is on, and `isArrowEnabled()`/`getFocusableElements()` read the class.
- **A `button: 0` `contextmenu` is not necessarily the keyboard.** A macOS Ctrl+click reports it
  too; the strip tells them apart by `buttons === 0` plus no press held by the drag
  (`TabDrag#isPressing()`), never by a flag of the strip's own, which a release off the strip left
  set, so the next Shift+F10 opened the menu with no item preselected. Focus restores in
  `menus.ts` go through `getDeepActiveElement()` — the raw `activeElement` collapses to the host
  in a shadow root.
- **A touch press on a tab is timed by the shared `LongPressDetector`** (`helpers/dom/longPress.ts`,
  the same 500ms hold and 10px drift Walkontable's cells use to open the context menu). A swipe that
  starts before the hold runs out scrolls the strip (`touch-action: pan-x pan-y`; the drag ends as
  soon as the detector reports the drift). A hold lifts the tab (`ht-sheets-bar__tab--lifted`), and
  only then does a move drag it: the lifted press calls `preventDefault()` on a non-passive
  `touchmove`, which is what keeps the browser from panning once the drag owns the finger. It blocks only while the press is held (`#tab` set), so a press that ended in `pointercancel` blocks nothing, and the touch listeners come off only when no finger is left on the screen (`touches.length === 0` on `touchend` or `touchcancel`): a second finger lifting first ended the held finger's drag. The lift re-bases the drag origin on where the finger rests (`#holdX`), because the hold allows 10px of drift and the drag starts at 4px. A lifted tab looks like a dragged one (raised, opaque, the hover text color), and both carry an outline in forced colors, which drop the shadow. Lifting
  the finger without moving opens the tab menu with no item preselected (`onHoldRelease`). The
  browser's own long-press `contextmenu` is ignored while a touch press is held
  (`TabDrag#isTouchPressing()`), or the menu opened twice. A `contextmenu` the browser reports as touch-raised (`getMouseEventTouchOrigin()`) never opens the menu as from the keyboard: a repaint that moves the held tab ends the press before Android raises its long-press menu, and the press flags alone then read it as Shift+F10. A press that never lifted drops its touch listeners as soon as it ends, because nothing needs its `touchend` canceled. A pen press is timed the same way; a
  mouse press drags at once, as before. The detector's timers are the grid's window, so `page.clock` drives the hold in the
  specs (`tests/e2e/sheets-bar-touch-drag.spec.ts`, `sheets-bar-touch-menus.spec.ts`). Time a hold with
  `page.clock.runFor()`, never with `expect.poll` intervals: the poll runs its callback at once, so a
  finger lifted from inside it is a tap, not a hold.
- **The menus' upward flip needs a negative `above` offset.** The positioner aligns a flipped
  menu's bottom to the cursor point — the anchor's *bottom* edge — so `#openMenu` sets
  `setOffset('above', -(anchorHeight + 4))` per opening; a flat offset covered the chevron.
  Below, the positioner adds one pixel of its own, so `setOffset('below', 3)` is the 4px gap.
- **The bar draws its own top border in the bottom slot.** `.ht-slot-bottom` zeroes the first
  element's top border assuming the grid's edge sits flush above, which fails when the table
  overflows or ends in a scrollbar; `_sheets-bar.scss` reinstates it (same specificity, later
  in the sheet — keep that ordering).
- **The bar does not size the grid; core does — in every layout.** No `beforeHeightChange` hook here.
  With an explicit pixel `height` core subtracts the bar from the height it writes on the root
  (`reserveEdgeSlotsHeight` in `core/rootSize.ts`), so `{ height: 400, sheetsBar }` is a 400px box, bar included, exactly
  like pagination. Inside a scrollable ancestor the engine leaves the bar's height out of the table
  (`layoutReservedHeight`); with window scroll or `height: 'auto'` the grid box follows its content
  so the bar sits after the last row. A layout where the bar covers a row, is clipped, or overshoots
  the declared height is a core/layout bug, not a plugin one (`tests/e2e/bottom-slot-sizing.spec.ts`,
  DEV-2848).
- **`tabMenu: false` turns off the menu and every tab gesture that stands for one of its commands**
  (`#offersTabMenu` in `ui/tabStrip.ts`): no chevron is built, the active tab carries `aria-current` but no
  `aria-haspopup`/`aria-expanded`, `#openMenuFor` returns before it switches (so a right-click on another
  tab neither switches nor opens a menu, and the browser's own menu stays suppressed on the tab), a
  double-click starts no rename, and a press starts no drag (so no touch hold either). A click on another
  tab still switches. The API (`renameSheet()`, `moveSheetToIndex()`, `removeSheet()`) is not gated: the option
  shapes the UI, and the `beforeSheetTab*` hooks stay the way to refuse a change. A new tab gesture that
  edits the workbook belongs behind the same flag. A `sheets` entry can carry its own `tabMenu`, which wins over the
  grid value (`#offersTabMenu(id)`: the entry from `#declaredEntries`, else `getSetting('tabMenu')`; the strip asks
  through its `tabMenuFor` option, so a tab is never judged by the grid flag alone). The entries' values are part of
  `#readUiSettings` (`#readSheetTabMenus`), or a re-sent array that changes only one flag would keep the old tabs.
  Every write the bar makes into the array records them again (`#recordBuiltSheets`), or an add made the re-sent
  array one entry longer than the recorded list, and every wrapper re-render after it rebuilt the bar.
  So a flag the host changes in place reaches the tabs only on a repaint, and every repaint syncs the chevron
  (`#syncChevron`, from `#buildTab` and `#updateTab`): built only by `#buildTab`, a reused tab kept a chevron
  that opened nothing, or advertised a menu with no chevron to anchor it, so the menu never opened.
  On a locked active tab, Enter and Space do nothing and announce nothing, on purpose: the tab keeps its
  `button` role because a click on any other tab still switches, and `aria-current` says it is the sheet shown.
  Do not make them announce a refusal or drop the role.
  A duplicate's appended entry copies the
  original's own `tabMenu`. Other tabs can still be dragged past a locked one. The tabs sizer still reserves the chevron's width, so the
  bar's minimum width is a few pixels wider than the tabs need.
- **A `dblclick` on the chevron is two menu clicks, never a rename (DEV-3086).** The tab's
  `dblclick` handler skips the chevron on every tab, not only the active one: on another tab
  the first click switches sheets and repaints, so the pair's `dblclick` lands on a chevron that
  is active by then. Without the guard the rename input opened on top of the menu the second
  click had just opened. The reverse order needs no guard — opening the menu moves the focus,
  the input blurs, and the blur commits the rename first.
- **The bar is registered as grid UI, so a press on it never deselects.** The bar sits outside
  `rootElement` (a layout slot or `uiContainer`), and with the default `outsideClickDeselects`
  the document `mousedown` in `tableView.ts` used to deselect before a tab's `click` switched
  sheets — every switch from the bar then stored an empty selection. `enablePlugin` registers the
  bar container through `FocusGridManager#registerOutsideClickExemptElement()` and
  `#releaseState` removes it; a press inside it only closes an open editor (saving it, as
  `outsideClickDeselects: false` does), so the outgoing sheet keeps its selection. Do not replace
  this with a selection snapshot taken on `pointerdown`: that covers the tab click only, leaks
  when the release lands off the tab, and still drops the selection on the active tab, the add
  button, and the all-sheets button. Pagination is deliberately not registered —
  `layout-slot-focus.spec.ts` pins its deselect. Three things ride along. (1) With the selection
  alive and the focus in the bar, the editor manager would open the cell editor on any printable
  key — a letter typed into the rename input started editing the selected cell and the rename
  was lost — so `#onKeyDownWithinBar` marks keys and composition starts inside the bar at
  `orderIndex` -1. It sets only the `isImmediatePropagationEnabled` mark, never `cancelBubble`:
  the grid's key listener sits on the `documentElement`, and stopping the bubble there hides every
  bar keystroke from the host page. (2) `setActiveSheet` closes an open editor before it runs
  `beforeSheetTabChange` (`#finishEditing`), so an API switch mid-edit saves into the sheet being
  left; see "A switch never carries work onto the arriving sheet" below. (3) Every switch
  deselects at the start of the switch batch, before `loadData`, whether or not the arriving
  sheet has a stored selection: `loadData` only clamps the selection, so the previous sheet's
  cells used to carry over, and deselecting after the load would let a still-open editor save
  into the arriving sheet. Do not skip it when a stored selection is about to be restored:
  `loadData()` ends in `selection.refresh()`, which replays the departing selection against the
  arriving sheet, and a cell that falls inside the arriving sheet's frozen columns was then looked
  up in the inline-start overlay before that overlay had drawn the new sheet. The switch threw
  `TD or TH was expected to be rendered but is not` and the stored selection was never restored
  (pinned by `tests/e2e/sheets-bar-frozen-columns.spec.ts`). The cost is one `afterDeselect`
  on every switch, followed by the selection hooks when a stored selection
  comes back. The sheets bar guide documents it for host listeners, and the spec pins the order.
  When a stored selection no longer
  fits (the host shrank the sheet's data while it was away, so `restoreViewport()` reports
  `false`), the viewport batch deselects again. Nothing from the previous sheet reaches it any
  more; the call clears only a selection a plugin or a listener made during the switch, and stays
  as a guard. The grid focus scope drops its remembered Tab re-entry cell on `afterLoadData` on
  every grid, not only on a switch: a cell remembered from the previous data does not name a
  record of the new data. Before that load, the switch stores the re-entry cell as the departing
  sheet's selection when the sheet has none (`#withTabReentryCell`), so a keyboard user who
  tabbed into the bar finds their cell on return. It does so only when a <kbd>Tab</kbd> out of the
  grid removed the selection (`wasLeftByTab()` in `focusManager/tabReentry.ts`): the re-entry
  cell also outlives an outside click and `deselectCell()`, and a selection cleared that way must
  stay cleared.
- **The tab listeners live on the strip host, added once when the strip is built** (`#listenToTabs` in
  `ui/tabStrip.ts`), and each handler finds its tab from the event target and its sheet from the descriptors
  of the last `render()`. Do not add listeners to the tabs `#buildTab()` creates: every repaint would add
  them again, inside the context of whatever code caused the repaint. Under Angular an `addSheet()` or a
  rename from a component's click handler bound every tab's listeners to the zone, so each pointer move and
  click on a tab ran change detection. The rename input's listeners are still per input, because the input
  lives only for one rename. `destroy()` removes the host listeners as cleanup: the host goes with the bar
  UI, and a rebuilt strip gets a new one. Two limits ride along. The listeners take the context of the code
  that builds the strip, so a bar enabled or rebuilt from in-zone Angular code (a `sheetsBar` change of
  `position` or `controls` from a click handler) still binds them to the zone; the wrapper builds it outside.
  And an event on a tab element held from before a repaint, or one that does not bubble, no longer reaches
  any listener, where the per-tab listeners still answered it. Pinned by `__tests__/tabListeners.unit.js`
  and the Angular wrapper's `hot-table-sheets-bar.spec.ts`.
- **`render()` keeps the tabs by sheet id and updates them in place** (`#canReuseTab`,
  `#updateTab`). A repaint used to rebuild every tab, which dropped the focus of a tab the user
  had just moved to, jumped a running entrance, and canceled an open rename whenever any
  repaint landed (a host `setActiveSheet()`, an add on another tab). `#updateTab` toggles the
  active and renaming classes, the `tabIndex`, the ARIA and the label only; it keeps the motion
  and the inline style, and never re-applies the entrance. A rename is canceled, silently, only
  when its sheet left the model (`#renamingId`): the cancel-hook handler repaints the strip, and
  dispatching it from inside `render()` re-enters the render pass. **The tab holding an open rename is never moved** (`#placeTabs`): moving a node takes the focus off the input inside it, so an API move of another sheet left the rename open and unfocused in Firefox and WebKit, and in Chromium the blur committed it from inside the reorder loop, which then threw `NotFoundError`. Its neighbors move around it instead, as the drag does. **A press survives a repaint that keeps its tab where it was** (`TabDrag#heldTab()`): a touch press is held for 500ms, and an unrelated repaint in that window (a host `renameSheet()`, an add) used to abort it, after which the browser's own long-press `contextmenu` opened the menu as if from the keyboard. A drag in progress is still aborted first, because its tabs are out of their places. `#restoreFocus` skips when the
  focus is still inside the strip, because the kept tab never lost it.
- **The strip is one Tab stop** (a roving `tabIndex`, `#rovingId`): the active tab holds it until
  the user arrows to another tab, and the stop returns to the active tab when the focus leaves the
  strip (`focusin`/`focusout` on the host). `#sheets` is filled before the tabs are built, or a tab
  built early reads a partial map and two tabs take the stop.
  **A tab being renamed holds no stop** (DEV-4001): it is a `div` with no role then (see the next bullet), so
  a stop on it would be a focus stop with no role beside the name field, which is the one stop there. **Two places carry it, and
  both are needed.** `#holdsTabStop()` keeps the stop off on every repaint: `#buildTab()`, `#updateTab()` and
  `#moveTabStop()` rewrite every tab's `tabIndex`, and a repaint lands mid-rename (a host `renameSheet()` on
  another sheet). The rename start also writes `tab.tabIndex = -1`, because no repaint has to follow it: after
  the first click of a double-click the tab is already the roving stop, `#onTabFocusIn` skips `#moveTabStop()`,
  and `#holdsTabStop()` would not run until the next repaint. Pinned by
  `tests/e2e/sheets-bar-rename-tab-stop.spec.ts`.
- **A tab is a native `<button type="button">`, and a rename swaps it for a `div`.** The platform gives the
  button its role, its name (the label inside it) and its Enter and Space activation, so the tab carries no
  `role` attribute. The bar's own Enter and Space shortcut still runs the activation, and shortcuts prevent the
  key's default, so the button's native `click` never runs a second one; a `click` with no key (a screen
  reader's virtual cursor) switches the sheet once through the strip's click handler. An `<input>` may not sit
  inside a `<button>`, so `startRename()` measures the button, builds a `div` with every attribute copied from
  it (the `data-sheet-id`, the `data-testid` a fixture stamped, the class) minus `type`, `aria-haspopup` and
  `aria-expanded`, moves the children over and replaces the button with it. Nothing holds a tab element across
  the swap: `#tabs()` and `getTab()` query the host, and `#renamingId` marks the rename, so every reader sees the
  `div`. `#canReuseTab()` rebuilds a tab whose rename ended, which brings the button back. **Hold no reference
  to a tab across a rename**: a test that queried the rename input inside a tab element read before the
  double-click found nothing. `_sheets-bar.scss` resets the button's own look on `.ht-sheets-bar__tab`
  (`appearance`, `margin`, `border`, `font: inherit` and the other text properties), and the host guard
  (`_host-guards.scss`) reverts a host `button { height }` on it. A host `button` rule beats the component rule
  for every property the component rule leaves out, so the tab rule also declares the radius, shadow, size
  limits, opacity, text decoration and vertical align at the values a `div` has: a property a host rule may set
  that the tab rule leaves out shows on the tab. Pinned by `tests/e2e/sheets-bar-native-tab-button.spec.ts` (LTR and RTL, on
  the Firefox and WebKit legs too) and the `button` cases in `tests/e2e/sheets-bar-host-element-css.spec.ts`.
- **The grid takes its accessible name from the active tab's label** (`aria-labelledby` on
  `hot.rootElement`, `#syncGridName`), and follows a rename and a switch. A name the host set
  (`aria-label` or its own `aria-labelledby`) wins: the bar then removes only its own id, and
  restores nothing it did not write on teardown. A host can only name the grid after it is built, so the bar watches the root's two attributes (`#gridNameObserver`, a `MutationObserver`); without it the bar's `aria-labelledby`, which wins over an `aria-label`, named the grid after the sheet until the next repaint. The watch stays connected while the host's name is on the root, and when that name goes away the bar names the grid after the sheet again (`#releaseGridName()` drops only the bar's own name, `#clearGridName()` also disconnects and runs on teardown, `ariaTags: false`, or no active tab). Disconnecting it with the name left the grid with no name at all once the host cleared its own: the grid's `ariaLabel` and `ariaLabelledby` options document an empty value as removing their attribute, and only the next sheet action named the grid again. While a rename is open the label is out of the DOM, so a hidden span holding the saved name takes the label's `id`, and the grid keeps its saved name instead of pointing at a missing node. It stays until the tab is rebuilt, so an Escape leaves no moment without the node; the mirror that measures the input carries no `id`, or the grid's name would follow the unsaved text. **That hand-back is a trap in Firefox.** When the rebuilt tab's label takes the `id` back from the hidden span, the attribute does not change, and Firefox keeps the name it read from the span: after renaming Beta to Budget, NVDA with Firefox named the grid "Beta" (Chromium read "Budget"). So `#syncGridName` remembers which element held the `id` (`#gridNameTarget`, from `TabStrip#getActiveLabelElement()`) and, when another element holds it, removes the attribute and sets it back in one task. Writing the same value alone does nothing, because the browser skips a write that changes nothing. A rename updated in place (the API, `#updateTab`) changes only the label's text, which Firefox follows, so it writes nothing. Playwright computes accessible names from the DOM, so `toHaveAccessibleName` cannot see this; `tests/e2e/sheets-bar-grid-name-rename.spec.ts` pins the re-write instead. The strip's `focusout` tells a move within the strip with `isHTMLElement()`, never `instanceof Node`, which is `false` for a grid built in another realm (an iframe) and gave the Tab stop back to the active tab on every arrow.
- **Every message the bar announces is a status message, so every call passes `'polite'`**: a move and a
  duplicate made in the bar (`SHEETS_BAR_SHEET_MOVED`, `SHEETS_BAR_SHEET_DUPLICATED`), a switch made in the
  bar (`SHEETS_BAR_SHEET_CHANGED`), all `SOURCE_UI` only, and a refused rename (`SHEETS_BAR_RENAME_REJECTED`,
  `SHEETS_BAR_RENAME_NOT_CHANGED`). `SheetsBarUI#announce` still defaults to `'assertive'`, so a new call
  states its politeness. A refused rename returns the focus to the tab, and a polite message follows the tab's
  name instead of cutting it off. The switch shares the polite region with Pagination's page message, so when
  both land within the announcer's 100 ms, the later one is read. Pinned by `tests/e2e/sheets-bar-ui-a11y.spec.ts`
  and the announcement cases in `__tests__/sheetsBar.unit.js`.
- **The active-tab marker is a `::after` border, not a `box-shadow`**, and the rename edge is an
  `outline`: forced-colors mode drops box shadows and backgrounds, so neither cue showed there. The sliding marker (`.ht-sheets-bar__tab-indicator`) draws its line with a border for the same reason, or no marker showed while it slid.
  Hide the `::after` while the indicator slides and while a tab is renamed, or two markers show.
- **On a table narrower than the bar's minimum, the whole bar scrolls inside itself.** The bar stays exactly
  as wide as its slot (core sizes the slot to the table, "a narrow table gets a narrow bar") and is a horizontal
  scroll box (`overflow-x: auto`); it never sticks out past the table. Its inner row is a grid (controls, tabs
  pane, arrows) with `min-width: min-content`, and that minimum is the widest tab plus the controls and the
  arrows, so every tab fits whole in the strip when it is revealed. Five parts hold it together:
  - **The widest tab's width comes from a sizer, not from script or `ch`.** `.ht-sheets-bar__tabs-sizer` is a
    hidden (`visibility: hidden`, `aria-hidden`), zero-height grid item in the inner row, holding one line per
    sheet name (`SheetsBarUI#setTabLabels`, called from `#refreshUI`, rebuilt only when the names change), each
    with a tab's padding, gap and chevron. The browser sizes it to the widest name in the tab's own font, so a
    theme, density or font change follows with nothing measured: no measure-then-write loop, nothing read
    while the bar is hidden. `ch` missed a real label by a fraction of a pixel and clipped it. The sizer spans
    the tabs and arrows columns, and its padding includes the arrows' width, so the minimum is the same
    whether the arrows show or not: hiding them gives the strip exactly their width, and
    `OverflowController#refresh()`'s plain measure stays right (no flicker). It reserves 2px beside the widest
    tab: the strip's 1px end allowance, and 1px for the reveal rounding its offset outward, which at 1px of
    slack cut the widest tab by a fraction at the start. It needs `min-width: max-content`: an item spanning a
    flexible track gets no content-based minimum, and without it only the padding counted. It must not be
    `overflow: hidden`, which makes it a scroll container whose minimum is 0; it is `overflow: clip`, which
    is not one. Every label line sits in the same grid cell (`grid-area: 1 / 1`), and the clip keeps them
    from overflowing the zero-height sizer: stacked, they ran below the bar, and since `overflow-x: auto`
    makes `overflow-y` compute to `auto`, the bar showed a vertical scrollbar. The bar also sets
    `overflow-y: hidden`, so that axis can never scroll. On a table narrower than the widest tab, the bar's
    visible width cannot hold that tab whole; the bar scrolls to it instead.
  - **The strip has `contain: inline-size`.** Without it the strip's intrinsic width is its tabs' width, so
    any `min-content` above it grew the bar to all its tabs, and the arrows and the
    focused tab ended far off screen.
  - **The bar reveals a focused control itself** (`SheetsBarUI#revealInBar`, a `focusin` listener). The
    browser's focus scroll leaves a partly visible element where it is, so + or an arrow reached with Tab
    stayed cut at the bar's edge. It measures fractional boxes and rounds outward, like the tab reveal. Two
    rules keep it from fighting the rest. It reveals keyboard focus only (`:focus-visible`): a scroll between
    a press and its release moved a clicked tab away, and the click activated nothing. And
    `TabStrip#focusRelativeTab` reveals the tab in the strip before it moves the focus, or the bar measured
    the tab where the strip had not put it yet and left it partly cut.
  - **The bar shows its own scrollbar while it scrolls, the way the pagination bar does** (a plain
    `overflow-x: auto`, no `scrollbar-width` or `::-webkit-scrollbar` hiding), so a user can see the bar
    scrolls. Where scrollbars are always shown, the bar grows by the scrollbar's height while it overflows;
    that is accepted, as for Pagination. The strip inside keeps hiding its own scrollbar. Pinned by
    `tests/e2e/sheets-bar-classic-scrollbars.spec.ts`, which launches Chromium with `--force-show-scrollbars`
    and without `--hide-scrollbars`.
  - **Test fixtures pin the strip with `width`, not `flex`.** `tests/fixtures/demo/sheets-bar.html` forces a
    600px strip so the arrows always show; the strip is a grid item now, so `flex: 0 0 600px` stopped applying.

  Pinned by "scrolls as a whole on a table narrower than its minimum, and stays as wide as the table" and
  "stays inside a container narrower than its minimum" in `tests/e2e/sheets-bar-ui-a11y.spec.ts`, and by the
  narrow-container guards in `tests/e2e/bottom-slot-sizing.spec.ts`.
- **The theme class goes on the bar only in a `uiContainer`.** In a layout slot the bar sits under
  the grid's own themed wrapper; a class of its own there broke the theme engine's scope (the
  `colorScheme` and `density` tokens of the grid stopped reaching the bar). In a `uiContainer` the bar
  gets the theme engine's scope class too (`applyUiContainerTheme()`, shared with Pagination), or it
  matched only the theme's base rules and stayed light under a dark grid.
- **A reveal measures fractional boxes and rounds outward, flush with the edge** (`#scrollIntoStrip`: the
  tab's `getBoundingClientRect()` less its in-flight translation, relative to the strip; the target
  `scrollLeft` is floored at the start and ceiled at the end). `offsetLeft`/`offsetWidth` round to whole
  pixels, and the browser snaps `scrollLeft` to whole pixels, so either way a tab of fractional width sat up to
  a pixel past the edge, exactly where its inset focus ring is drawn, and the controls or the arrows cut it.
  Do not reveal with a margin instead: a `--ht-gap-size` margin left a visible empty gap in front of the
  focused tab. The strip has `padding-inline-end: 1px` because the browser rounds the scroll range down, and
  without it the last tab of a fractional-width row could not be scrolled fully into view (RTL). Pinned by
  "reveals every tab the arrow keys move the focus to" in `tests/e2e/sheets-bar-ui-a11y.spec.ts`: zero
  tolerance for the ring, and at most 1px between a revealed tab and the strip edge.
- **The active tab's reveal is repeated whenever the strip's layout changes under it**
  (`settleReveal()`: after the overflow refresh in `#refreshUI`, from the overflow controller's
  `onResize`, and from `#onAfterSetTheme`). Two layouts changed under a first reveal: the paging
  arrows narrowing the strip, and the grid's theme, which a `themeName`, `colorScheme` or
  `density` grid applies after the bar is built in `beforeInit`, so the first reveal measured
  unthemed tabs a third of their width. The strip remembers the `scrollLeft` its reveal left
  (`#revealedScrollLeft`) and repeats the reveal only while it still sits there, so a strip the
  user paged by hand stays put through a theme or density switch. "Still sits there" is compared after the clamp the browser applies when the tabs shrink (`#sitsWhereRevealLeftIt`): a shorter scroll range pulls `scrollLeft` back by itself, and an exact comparison read that as a page and left the active tab out of view. The reveal latches only once
  the strip is measured (`clientWidth > 0`), so a bar built in a hidden container reveals the tab
  when it is shown.
- **A listener can cancel the restore's `filter()` and `sort()`, and the restore must survive it.**
  `beforeFilter` and `beforeColumnSort` are cancelable, and DataProvider cancels both on purpose
  (server-side mode), so the restore never forces them through. A canceled `filter()` puts back the
  conditions of the previous pass, which ran on the departing sheet. `restoreFilterConditions`
  imports the plain way, so `beforeFilter` still gets the departing sheet's conditions as the
  previous stack. A canceled pass is recognized by `afterFilter` not firing (`runFilterPass()`), not
  by comparing conditions, which also fired when an `afterFilter` listener edited them and then
  undid the edit. After a canceled pass it re-imports the sheet's own through the Filters plugin's
  `@private` `importBaselineConditions()`, which also makes them the fallback for later canceled
  passes. The skipped branch (nothing to apply, nothing to clear) sets
  an empty baseline too. `loadData` empties the condition collection but not the fallback, so
  without that, a canceled pass or the first undo on an unfiltered sheet brought back the departing
  sheet's filter. A canceled filter leaves the rows unfiltered while the menu shows the sheet's own
  conditions: that is the listener's decision, not the restore's. A canceled `sort()` returns
  before the sort states are written, while `restoreSequence()` still writes the sorted rows, so
  `restoreCanceledSortStates()` writes them back through `setSortConfig()`. It runs right after the
  canceled call, while the rows are still in the captured unsorted order: writing states onto an
  unsorted grid is when the sorting plugin takes its pre-sort cache, so run after the sorted order is
  written, a later clear kept the rows sorted. It runs only when `restoreSequence()` reports the
  unsorted order written: a sheet whose data changed size keeps
  the `loadData` order, and an indicator over it would claim a sort it does not have. It writes nothing when
  the states are no longer empty (the listener set its own config). It writes them when the sorting plugin
  has no `indexesSequenceCache` too, which is the case after the plugin was disabled and enabled again (a
  sheet declaring `columnSorting: false` does that on every switch): `setSortConfig()` builds no cache then,
  and the plugin takes it from the rows of the next sort or clear. A guard that skipped the write there left
  `getSortConfig()` empty and the indicator off over sorted rows, and protected nothing, because a later
  clear takes the restored rows as its order either way.
- **The switch runs under `#withoutUndoEntry`, and so does the live-grid reset in
  `#buildInitialWorkbook` (DEV-3037).** `loadData()` clears the UndoRedo stacks, but the view-state
  restore runs after it and goes through the public `sort()` and `filter()`, whose UndoRedo
  actions register on `beforeColumnSort`/`beforeFilter`. Without the
  guard they land on the fresh stack, and the first Ctrl+Z after a switch took back the arriving
  sheet's own sort. `restoreFilterConditions` also skips `filter()` when neither the stored state
  nor the grid has a condition — the neutral state's `filterConditions: []` is truthy, so every
  switch used to run a filter pass.
- **Merges are cleared before `loadData()` and restored on the automatic path.**
  MergeCells does not react to `loadData()`, so the departing sheet's merges outlive its data,
  and `clearCollections()` resets the cell meta of every cell they cover. Cleared after a
  shorter sheet was loaded, it addressed rows that no longer existed and the switch threw
  `Expecting an unsigned number`. `#switchTo` therefore calls `clearMergedCells()` before
  `#applySheet`, while the departing merges still match the grid (the neutral reset does it
  otherwise, and does it FIRST, before it untrims and unhides rows: `clearCollections()` takes the
  span attributes off the cells `getCell()` finds at the merges' visual coordinates, which name
  other rows once the trimmed and hidden rows are back while the DOM still shows the old layout.
  Cleared last, the merged `td` kept its `rowspan` and shifted the rows below it on the arriving
  sheet, which no render repaired once MergeCells was disabled there; pinned by
  `tests/e2e/sheets-bar-data-bound-settings.spec.ts`). **The merges a sheet declares in its
  `settings` are built after the load, never during the settings update.** `mergeCells` rides on every
  switch's settings payload once any sheet declares it, and phase A of `_applySettingsAndData()` runs
  while the grid still holds the departing sheet's data. Built there, `generateFromSettings()`
  validated the arriving areas against the departing size and wrote its clearing `null`s into the
  departing sheet's array. MergeCells' `updatePlugin()` therefore reads `isDataLoadPending()` and only
  rebuilds the plugin, keeping its record of applied areas. After the call,
  `#runMergeCellsSettingsPass` calls `runDeferredSettingsPass(apply)`: a first visit builds the
  declared merges against the arriving data; a sheet with a stored state passes `false` and builds
  none, because it restores its own merges and the declared ones would win over the ones the user
  unmerged or moved. This one pass stays the bar's call (not MergeCells' `onDataReady()`) because only
  the bar knows whether the sheet returns with a stored state. Skipping the build also writes no cell,
  so a value the user typed into a formerly merged cell survives a round trip. Without a view (the
  init build) the bar runs nothing, and MergeCells' ready step (`onGridReady()`, before the `init` hook)
  builds the merges against the loaded sheet and clears the pending pass. The pass must run before the view-state restore: it sets MergeCells'
  `#initialized`, and the restored merges' anchors are captured only once that is set. Capture
  keeps every merge with a physical anchor, including one whose rows are all trimmed, and a
  merge without an anchor only while the lookup matrix holds it (its stale position would name
  unrelated rows). `restoreMergedAreas()` puts an anchored merge back the way the grid held it,
  as an undo does: added to the collection with its anchor, outside the lookup matrix while none
  of its rows is visible, then re-anchored. It never goes through `mergeRange()`, whose row
  bounds and single-cell rule dropped a merge a sort drew past the last row, one a filter left
  with one visible cell, and (with the old capture) one whose rows a filter hid all; each came
  back after clearing the sort or the filter without a switch, and was gone after a round trip.
  The restore drops a stored merge whose rows or columns no longer exist (the data is the host's
  and can shrink while the sheet is away), and one drawn over a merge already on screen, which
  only a host listener adding merges during the load can produce. Stored merges never block each
  other: two a sort drew over each other come back together, as the grid held them. A drawn merge fires
  `beforeMergeCells`/`afterMergeCells` with `auto: true` (UndoRedo records nothing for that), and
  no cell is written, where the public `merge()` rewrote every covered cell with `null`. An area
  without an anchor goes through `mergeRange(range, true, true)`, the path MergeCells uses for
  merges declared in its settings.
  The capture carries each merge's physical anchor and the restore runs once the restored row and
  column order is in the index cache (`../../utils/viewState/AGENTS.md`), so a merge on a sheet with a row
  or column move or a sort comes back over its own cells, and one whose rows a sort scattered keeps the
  rows it owns. **Every MergeCells member the switch uses is one MergeCells owns** — `_exportMergedAreas()`
  (capture), `clearCollections()` (clear), `restoreMergedAreas()` (restore) and
  `runDeferredSettingsPass()` — read through the typed
  `hot.getPlugin('mergeCells')`, never a structural cast, so a rename or re-signature there fails
  the type check. Under a cast, a rename in MergeCells still compiles here and the first switch
  throws `… is not a function`. Do not reach into `mergedCellsCollection` or call `mergeRange()`
  from here again.
- **A switch applies the arriving sheet's settings and data through core's `_applySettingsAndData()`
  (`#applySheet`), the order the grid's own initialization uses.** A plain `updateSettings()` followed by
  `loadData()` let every plugin reconfigure against the departing sheet's data, and that was the cause of
  a whole family of bugs: ColumnSummary wrote its totals into the departing array, a lowered `minSpareRows`
  removed the rows typed into the departing sheet, CustomBorders dropped borders outside the departing
  size, the sorting plugins sorted the departing rows, NestedRows rejected the departing flat array, and
  the `cell` option was wiped by the load. Core now runs three phases: (A) the settings are merged and
  every plugin enables, disables or updates while `isDataWorkDeferred()` answers `true`, and core skips
  the data phase, the `cell` option, `afterCellMetaReset`, the `min*` padding and surplus removal, and
  the render; (B) the arriving data loads with the new configuration in force, sized to its own `min*`
  values; (C) the `cell` option and `afterCellMetaReset` run, then every enabled plugin's `onDataReady()`
  in priority order, then one render. The rules of that contract are in `../base/AGENTS.md`; the plugins
  that defer work today are ColumnSummary, ColumnSorting (and MultiColumnSorting), CustomBorders,
  MergeCells, NestedRows, Formulas, Pagination, EmptyDataState and DataProvider. Pinned by
  `src/__tests__/core/applySettingsAndData.unit.js`, `__tests__/sheetSwitchSettingsOrder.unit.js`,
  `tests/e2e/sheets-bar-switch-settings-order.spec.ts` and `tests/e2e/sheets-bar-data-bound-settings.spec.ts`.
  Three things ride along.
  - **The `cell` option is restated on every switch** (`#effectiveCellOption`), because the load clears
    every cell meta object: the sheet's own entries, the grid-level ones when the sheet declares none
    (and the grid has entries), or `[]` when the baseline holds no grid-level value, which drops the
    departing sheet's entries from core's record of them. **A return puts the `cell` option's meta back by
    physical index** (`#captureCellOption`, `#cellOptionStates`, the `cellOptionMetas` argument of
    `_applySettingsAndData()`), and the `cell` setting keeps its declared value. Core moves that meta with its
    record on an alteration, while the entries name visual positions, so restating them by coordinate made an
    inserted empty row read-only and left the declared record editable. Do not translate the stored meta back
    into `cell` entries: the visual order on a return is not the physical one whenever the sheet's own settings
    reorder or trim rows during the load (`manualRowMove`, `manualColumnMove`, `trimRows` as an array), and
    entries written with physical indexes moved the `readOnly` to another record on every round trip. A
    duplicate gets its original's current meta, put back on its first visit the same way, and a server
    response that replaces the rows drops it, like the ColumnSummary endpoints below.
  - **NestedRows has to be ON during the load**, so it enables in phase A: an enable with an empty data
    manager then takes its tree from the load (its own `beforeLoadData`) instead of validating the
    departing flat array, which logged "requires an Array of Objects" and turned the plugin off for good.
  - **A new plugin whose `enablePlugin()` or `updatePlugin()` reads or writes the loaded rows must defer
    that work** through `isDataWorkDeferred()`, BasePlugin's `deferDataWork()` and `onDataReady()`. Do not add a per-plugin flag set by
    the bar again, and do not split the payload into a before-load and an after-load part: both were
    the workarounds this contract replaced.
  - **A return applies the ColumnSummary endpoints the sheet left with, not the declared ones.** A
    row or column alteration moves an endpoint, while the declared settings keep naming its old
    position, so re-applying them on a return wrote the summary over the data cell the alteration
    had moved into that place. `#captureColumnSummary` stores `ColumnSummary#exportEndpointSettings()`
    (`@private`, read through the typed `getPlugin`) per sheet when the user leaves it, and
    `#applySheet` applies it after the load when the sheet returns with a stored state
    (`restoresState`, the flag that also skips the declared merges): it replaces the declared value in
    the payload. A function-form setting stores nothing: it reads its settings again on every pass.
    A duplicate gets the original's current endpoints written into its own settings
    (`#copyColumnSummaryEndpoints`), because its copied data already has the summaries at their moved
    positions; and a server response that replaces a sheet's rows drops the stored endpoints
    (`#keepDetachedOutcome`), so the declared positions apply to the fresh rows. A grid-level
    `columnSummary` array that no sheet declares is captured into the settings baseline when the
    workbook starts (`#captureGridColumnSummary`), so every switch restates it like a key a sheet
    overrides. Without that the payload never named `columnSummary`, the stored endpoints were never
    read back, and the plugin kept one sheet's moved endpoints on every other sheet, where they could
    land on a data row. The function form is not captured: it reads its settings again on every pass.
    Two rules ride along. A genuine teardown gives the grid the active sheet's CURRENT endpoints, not the
    captured value, unless that sheet declares its own (`#getActiveSheetGridColumnSummary`, read before the
    model is dropped): the grid keeps the active sheet's rows, and the declared positions wrote the summary
    over the cell a row insert had moved into them. A rebuild restores the captured value, because the new
    workbook loads other rows. And a grid-level `columnSummary` set through `updateSettings()` outside a
    switch, while the active sheet declares none, replaces the captured value and drops the stored endpoints
    of every sheet without its own (`#refreshGridColumnSummary`), or the next first visit put the previous
    configuration back. A structurally equal value changes nothing, so a wrapper re-sending its settings on
    every render keeps the stored endpoints, but only while each `customFunction` is the same function:
    `isStructurallyEqual` compares functions by reference, so an inline one rebuilt per render reads as a
    new configuration and drops them. The same rule as the grid-level `dataProvider`: keep the value stable.
    The grid-level `cell` follows the same rules (`#gridCellOption`, taken when the workbook starts, and
    `#refreshGridCellOption`), and a sheet without its own `cell` restates that snapshot, never the live
    `getSettings().cell`, which a return to another sheet has set to that sheet's value.
  - **The init build applies the opening sheet from `beforeInit`, and core's own init settings pass
    then undoes two parts of it.** It registers the grid-level callback of every hook again (a
    settings hook is one replaceable `initialHook` entry per name, `core/hooks/bucket.ts`), so the
    opening sheet's own hook never ran; and it applied the grid-level `cell` after its first load, which
    clears the cell meta the sheet's own entries wrote. `#handOpeningSheetToInitPass` therefore hands the
    sheet's hook callbacks and `cell` entries (`#takeInitPassSettings`) to that pass through
    `Core#_replaceInitPassSettings()`, callable from `beforeInit` only, so the pass applies them once.
    Do not apply them again afterwards through `updateSettings()`: that was the first cut, from the
    `init` hook, and it fired `afterUpdateSettings` before `afterInit`, ran `updatePlugin()` for every
    plugin whose `SETTING_KEYS` is `true`, and ran the source-data validators three times at init where a
    plain grid runs them once (pinned by "builds the grid with the opening sheet's `cell` and hooks without
    a settings update of their own"). The grid-level callback each hook replaced, which the call returns,
    goes into the settings baseline: the baseline was captured before core put the settings' callbacks on
    the table meta, so it held `undefined` and a switch to another sheet kept the opening sheet's callback.
    A sheet's hook REPLACES the grid-level one on that sheet, like
    every other key, for a function: core keeps one settings callback per hook name. A grid-level ARRAY
    of callbacks is added through `Hooks#add` instead and keeps running beside a sheet's callback on every
    sheet. No write the `cell` option makes is kept as cell meta the user set: core files it in the `cell`-option
    bucket, which `getUserDefinedCellMetas()` does not read, at init or on a switch. Every hook value the bar applies, a sheet's own or a restored grid-level one, first replaces the
    settings callbacks of that hook (`#syncSettingsHooks`, through `Hooks#_replaceFromSettings()`, on a switch,
    on a teardown and in `updateSheetSettings()`; armed as `#pendingHookSync` and run from `#filterGridSettings`
    on the payload the earlier settings filters returned, because the Angular wrapper's filter swaps a declared
    callback for its zone wrapper and a sync of the raw callback kept it outside the zone; so the bar's filter
    is added before the workbook is built): core adds an array beside the earlier callbacks and swaps only the fixed entry for a
    function, so the departing sheet's callbacks kept running on the next sheet whenever either value was an
    array. A function takes the fixed entry's place, so a switch keeps the order of the settings callback and
    the `addHook()` listeners; removing and adding it again moved it behind them. A grid-level array is
    registered again after a sheet's own callback, so it still runs beside it. A hook only sheets declare, with no grid-level
    callback, is restored as `null`, and core removes the settings callback for a `null` hook
    (`registerSettingsHook` in `core.ts`), so it stops running on the sheets that do not declare it and after
    a `sheetsBar: false` teardown. Before that removal existed, `null` removed nothing and the hook ran
    everywhere. The opening sheet's hooks still miss the init load's own events (`afterLoadData` of the
    first load).
- **A sheet's custom borders come back as its kept `borders` cell meta, never from the view state's border
  list.** That list (`customBorders`, captured from `getBorders()`) holds visual coordinates only, so it missed
  a border on a row the filters hid, and replaying it through `setBorders()` after a `clearBorders()` deleted
  that border's meta for good. Three steps keep the meta the one record. (1) On a return `#showSheet` calls
  `clearCustomBorders()` before the load, as it clears merges: CustomBorders' `onDataReady()` writes its model
  into the cell meta when its setting is `true`, and the departing model would land on the arriving rows. (2)
  `#applySheet` turns a declared `customBorders` array into `true` whenever the sheet comes back with kept meta
  (a return, or a duplicate's first visit, which restores the view state it took from its original), because
  the declared pass would replace the borders the user left with. (3) Once the row and column order is restored
  (`restoreViewState`), `rebuildCustomBordersFromCellMeta()` calls CustomBorders' `@private`
  `_rebuildFromCellMeta()`, through the typed `hot.getPlugin('customBorders')`, which marks the model for a
  rebuild from the meta. The rebuild must stay deferred: the restore runs with the index cache suspended, and
  a rebuild run there put a border on a sorted sheet or a moved column onto another record. A border on a
  filtered row has no visual index then and is skipped, and the plugin's own `afterFilter` rebuild draws it
  once the filter is cleared. The view state's `customBorders` list is still captured for listeners to read,
  and nothing replays it. Pinned by the border cases in `__tests__/cellMetaRoundTrip.unit.js`.
- Switching calls `loadData()`, which clears the UndoRedo stacks; the state-restore hook and
  the announced switch fire after the batch, and switch announcements are made for the bar's
  own gestures only (`SOURCE_UI`).
- **A switch runs `loadData()` exactly once, and AutoColumnSize sweeps every column on it
  (DEV-2905, DEV-3040).** When the arriving settings change the Formulas plugin's `sheetName`,
  `Formulas#updatePlugin` would run `switchSheet()`, a `loadData()` of the engine's serialized content,
  right before the switch's own load overwrote it. In phase A it reads `isDataLoadPending()` and only
  binds the sheet, and the load's Formulas `afterLoadData` writes the array into that sheet, so the
  switch's load is the one load. A name the engine does not know still goes through `switchSheet()`,
  which reports it. Phase A also writes nothing into the departing sheet's array: core skips the `min*`
  padding and surplus removal there, and the load pads the arriving sheet's data inside its own
  `adjustRowsAndCols()`, before `afterLoadData`, exactly as a plain load does. Pinned in
  `sheetsBar.unit.js`: "loads the grid once per switch", the four "does not pad a … sheet's data …"
  tests, "pads the arriving sheet before its afterLoadData, with one settings update per switch", and
  "leaves the Formulas switch load and min padding working after a switch threw mid-update". The
  `loadData()` nulls the width map, so the AutoColumnSize `afterLoadData` sweep re-measures every column over the whole row range, and the
  resume render walks the visible columns once more (the sweep drops its samples cache on purpose —
  its own `AGENTS.md`). A further full pass used to come from listener order: the sweep ran before
  the Formulas `afterLoadData` fed the new data to the engine, and the engine's `valuesUpdated` batch
  queued every cell for a synchronous rescan; the Formulas plugin now registers its listener at
  `orderIndex` -1, and `tests/e2e/sheet-switch-autosize.spec.ts` pins the count. What remains is
  O(rows × cols) per `loadData()` by design — the `syncLimit` contract is "first paint exact" — so a
  switch cannot be made proportional to the viewport without an opt-in that drops that guarantee. The
  Formulas `afterCellMetaReset` bookkeeping now runs once, in phase C, against the arriving sheet.
- **A plugin that owns a sheet marks its tab through `_setSheetTabMark(sheetId, mark | null)`** (`@private`
  on the plugin class, read through `hot.getPlugin('sheetsBar')`; not public API, no option, no hook). The
  mark is `{ icon: IconKey, description?: () => string }` (`TabMark` in `ui/tabStrip.ts`). The bar draws
  it: `TabStrip#syncMark` puts the icon before the label through the injected `syncIcon()` (slot class
  `ht-sheets-bar__tab-mark`, `aria-hidden`), so it follows the theme, the color scheme, and an `icons`
  change like every other icon of the bar, and writes the description as the tab's `aria-description`. Do
  not move it into a hidden element inside the tab for `aria-describedby`: the tab's `textContent` then
  reads "Pivot 1Pivot", which broke a name lookup by text. The tab's name, role, and keys do not change. The only
  caller is the Pivot plugin (the tab of a pivot table in its own sheet, icon `pivotRows`). Another plugin
  may use it for a sheet it added and owns; do not let a host or a setting reach it, and do not let a
  plugin restyle or query the tabs instead. Rules:
  - **The bar keeps the mark by sheet id** (`#tabMarks`), so a switch, a rename, a move, a repaint, and an
    `updatePlugin()` round trip keep it. `#removeSheet` drops it with the sheet, and `destroy()` drops all.
    A duplicate starts plain: the caller marks the copy from `afterSheetTabAdd` when the copy is its own
    too (Pivot does, for the copy of a pivot tab). A workbook rebuilt with new ids leaves the old entries
    in the map; they match no tab, because ids are never reused.
  - **Setting a mark never repaints** (`refreshTabMarks()`, then the sizer, the overflow refresh, and
    `settleReveal()`): `TabStrip#render()` aborts a drag. `#buildTab` and `#updateTab` sync the mark on
    every paint, which is also when `description()` is read again, so it follows a language change
    (`#onAfterLanguageChange` repaints). `refreshIcons()` syncs the marks too, for a theme change.
  - **The icon is one more flex item of the tab**, so the tab's own `gap` separates it from the name in
    LTR and RTL, and it is painted with the tab's text color (the mask's `currentColor`), so it has the
    contrast of the name in every state. It has no SCSS rule of its own. The sizer line of a marked tab
    carries `ht-sheets-bar__tabs-sizer-line--marked` (`SheetsBarUI#setTabLabels(names, marked)`), which
    adds the icon and the gap to the bar's minimum width. The drag ghost clones the icon with the label,
    and the rename `div` keeps it (the children move over).
  - **With `ariaTags: false` the icon shows and no description is written.**
  - The all-sheets menu lists names only; it does not show the mark.
  Pinned by `__tests__/tabMark.unit.js`, the "pivot icon of a sheet tab" block of
  `../pivot/__tests__/sheets.unit.ts`, and "the tab of a pivot table shows the pivot icon" in
  `tests/e2e/pivot-sheets.spec.ts`.
- **The bar's icons (paging arrows, add/all-sheets buttons, tab chevrons) are kept through an
  injected `syncIcon()`** — `bar.ts` and `tabStrip.ts` receive `syncIcon` (bound to the
  grid in `sheetsBar.ts`), not `createIcon`, and each owns one slot class
  (`ht-sheets-bar__button-icon`, `ht-sheets-bar__tab-chevron-icon`). `#onAfterSetTheme` calls
  `this.#ui?.refreshIcons()` and `this.#tabStrip?.refreshIcons()`, which update the icons **in
  place** and only when the theme's icons revision moved. **Never answer `afterSetTheme` with
  `#refreshUI()`**: `TabStrip#render()` aborts a tab drag and cancels an open rename, and the hook
  also fires for a color-scheme or density switch (a ThemeBuilder `params()` or `setColorScheme()`
  included), so the user loses the sheet name they were typing (pinned by "a
  color-scheme switch keeps an open tab rename" in `tests/e2e/icon-elements.spec.ts`). The active-sheet check mark in `menus.ts` is different:
  it is built fresh every time a menu row is rendered (`#renderSheetName`, per `open()`), so it
  always reflects the current theme with no `refreshIcons()` involvement.
- **Only the sheet name follows its own script direction, never the menu row.** `#renderSheetName`
  writes the name into a `<span class="ht-sheets-bar__menu-item-name" dir="auto">` inside the
  `.htItemWrapper`; the wrapper itself keeps the menu's direction. With `dir="auto"` on the wrapper a
  Hebrew name in an LTR grid turned the whole wrapper RTL, so the check mark (positioned with
  `inset-inline-end`) and the wrapper's reserved end padding moved to the left, under the text. The
  span is an `inline-block` with its own ellipsis (`_dropdown-menu.scss`), so a long name still
  truncates at its own logical end. Pinned by `tests/e2e/icon-elements-misc.spec.ts`.
- **The bar's motion (`ui/tabStrip.ts`, `ui/motionGate.ts`, `ui/switchTiming.ts`) is the tab
  strip's only: a switch slides the tab marker and nothing else. The grid switches at once.** The
  rules below look optional and are not.
  - Nothing moves while the grid loads. `#switchTransition()` answers `0` until the motion gate
    (`ui/motionGate.ts`) opens, so a tab entrance, a tab slide, or a marker slide made before then
    is exactly the instant path, with no DOM read. The first `afterRender` after a genuine enable
    (init, `sheetsBar` turned on later, a workbook rebuild) arms it with a
    `rootWindow.requestAnimationFrame` that requests a second one, and the gate opens in that second
    frame, after the first has been painted. Opening in the first frame is too early: its callbacks
    run before its paint, and a host's own `requestAnimationFrame()` scheduled right after the
    constructor runs after the gate's, so a saved sheet restored there slid the marker on the first
    painted frame. A host that calls `setActiveSheet()` or `addSheet()` in the constructor's task, or
    in a frame it requested then, therefore animates nothing. `close()` cancels whichever of the two
    frames is pending.
    `#releaseState()` shuts the gate and cancels the frame on a genuine teardown only: a
    workbook-preserving round trip (every wrapper re-render) must keep it open, or the wrappers
    would never animate. Pinned by `tests/e2e/sheets-bar-switch-animation-load.spec.ts` and
    `__tests__/motionGate.unit.js`.
  - The `animation` option only turns motion off, and it does so through the instant path, never
    a path of its own. `ui/animationSettings.ts` validates it (`isValidAnimationSetting()`, the
    `SETTINGS_VALIDATORS` entry, so an invalid value warns and the previous one stays) and resolves
    it to `{ switch, add, remove, move }` (`resolveAnimationSetting()`, an omitted key is on).
    `#switchTransition(motion)` answers `0` for a motion whose key is off, exactly as it does
    before the gate opens, so the marker, the entrance (`add`, which covers duplicate), the leaving
    copy and the gap slide (`remove`), and `slideTabs()` (`move`) all take the existing
    zero-duration branch. The tabs a drag pushes aside belong to `move` too, and they are pure CSS
    (`TabDrag#slideIntoPlace()` only resets the inline transform), so the plugin calls
    `TabStrip.setDragSlide()` after building the strip: with `move` off the strip carries
    `--ht-private-tab-slide-duration: 0ms` at rest, and `#takeSlide()` puts that resting value back
    instead of removing the property. Without a resting value the tabs fall back to
    `var(--ht-table-transition)`, so the `0s` token of classic makes the drag displacement instant
    too. Reduced motion and a `0s` token still win, because the key is checked
    first and the gate and token after it. A preserved `updatePlugin()` filters the handed-over
    motion through `keepAnimatedMotion()` before `resumeMotion()`, so a slide whose key was just
    turned off is not resumed and the rebuilt strip shows its end. The tab slide is shared by
    `remove` and `move`, so `#playTabMotion()` records which one started it (`#tabSlideMotion`).
    The hover text-color fade is deliberately not a key: it is CSS only (the tab's `transition`
    over `--ht-table-transition`, dropped by reduced motion), and `animation: false` leaves it
    running. The guide tells a host to remove it with `transition-property: transform` on
    `.handsontable.ht-sheets-bar .ht-sheets-bar__tabs .ht-sheets-bar__tab` (0,4,0), never
    `transition: none`, which also drops the `transform` slides the option keeps on. The extra
    `__tabs` class is load-bearing: the core stylesheet is injected at the end of `<head>` when the
    first grid is built, after the host's own stylesheet, so a host rule at the bar's own (0,3,0)
    loses the tie and the fade keeps running. Only the property list changes, so the dragged tab
    and reduced motion keep their `0s` durations from `transition: none`. Pinned by `__tests__/animationSettings.unit.js` and
    `tests/e2e/sheets-bar-animation-option.spec.ts`.
  - The marker's start box is read inside the commit callback, before `#switchTo()`, and the slide
    starts only after `#commit()` returns, which is after `afterSheetTabChange`. A listener there
    may switch again: that later switch slides the marker itself, so the outer one starts nothing
    once `#switchCount` moved on or the plugin is off (`#ownsMarkerSlide()`).
  - Cleanup is timer-based (the marker, tab entrances, tab slides, and the leaving copy), never
    `animationend`/`transitionend`. The visual-test runner disables CSS animations and reduced
    motion turns them off, so those events never fire there. The timers run on
    `rootWindow.setTimeout()`, not `hot._registerTimeout()`, a deliberate exception to the core
    rule: `hot.timeouts` keeps every registered handle until the grid is destroyed, even one that
    was cleared, so it grew by one entry per animated switch. The strip owns every handle and
    clears it in the `finish*()` methods, `releaseMotion()` (a preserved round trip), and
    `TabStrip.destroy()`, which `#releaseState()` runs on a genuine teardown and on the grid's
    destroy, so no callback outlives the strip. Pinned by `__tests__/motionTimers.unit.js`.
  - Never move the tab marker by transforming a tab element: the drag FLIP owns each tab's inline
    `transform`. The marker is a separate `aria-hidden` element, and `TabStrip.render()` removes every
    node of the host it does not keep as a tab, so while a slide runs it puts the element back and restarts the slide from the marker's
    on-screen box to the active tab's new box, over the time left (inline `transition-duration`).
    Removing the active tab switches before the model drops it, so the slide's first target is
    stale until that repaint. A newly created tab does animate its own
    `transform` (the `ht-sheets-bar-tab-enter` keyframes). A repaint keeps the tab and its running
    entrance untouched; `#applyEntrance()` runs only for a tab `#buildTab()` creates (a new sheet, or
    a tab whose rename just ended) and in `resumeMotion()`, and then re-applies the class with a
    negative `animation-delay` to resume at the elapsed point. A drag start finishes entrances and the marker, and `TabDrag` measures the grab
    offset from the tab's resting edge, without its in-flight translation.
  - A sheet moved from the tab menu or the API slides the tabs (`TabStrip.slideTabs()`): the plugin
    records each tab's `offsetLeft` before the model moves (`captureTabPositions()`, plus the
    in-flight translation only while a slide already runs), and after the repaint each tab starts
    at its old place through an inline `translateX` and transitions to its new one. The duration
    is `tabSlideDurationMs()` (the marker's `2.25 × T`), written on the strip as
    `--ht-private-tab-slide-duration`, which the tabs' one `transform` transition reads (a drag
    reads the resting value, or `var(--ht-table-transition)` when there is none). The moved active tab carries its own marker (background and
    underline are its own styles), so no indicator element runs. A drag commit skips the slide
    (the drag already placed the tab); a drag start, a rename, and `destroy()` finish it; a
    repaint and a preserved rebuild continue it from the on-screen positions over the time left.
  - A removed sheet's tab leaves through a copy (`captureLeavingTab()` before the model drops it,
    `slideTabOut()` after the repaint): a `div.ht-sheets-bar__tab-ghost` at the tab's old layout box,
    `inert`, `aria-hidden`, `pointer-events: none`, holding clones of the label and chevron. It must
    never carry the `ht-sheets-bar__tab` class or `--active`: every tab query (`#tabs()`, the drag,
    `#activeTabBox()`, the focusable list in `bar.ts`, the fixtures' test-id stamping) would count it.
    It fades out toward the inline start over `T` (`ht-sheets-bar-tab-leave`, the entrance offset
    reversed) and is removed by a timeout, while the tabs after it close the gap through
    the move slide. `render()` removes every node it does not keep as a tab, so it re-inserts each copy first in the strip, under
    the tabs and the marker, with a negative `animation-delay`; a drag start, a rename, and
    `destroy()` remove it, and a preserved rebuild hands it over in `releaseMotion()`.
  - A workbook-preserving `updatePlugin()` keeps the motion running. When nothing the bar is built
    from changed (`#readUiSettings`), the round trip builds nothing and the motion simply runs on.
    When something did, the tab strip is rebuilt, so `#releaseState()` takes its motion first
    (`TabStrip.releaseMotion()`, while the old strip is still laid out) and `enablePlugin()` hands it to
    the new strip after the first render (`resumeMotion()`). The specs drive that second path with an
    `animation` value of the same meaning in another shape (`EVERY_MOTION` in
    `tests/e2e/sheets-bar-switch-animation.spec.ts`).
  - The tab's one `transition` list carries `transform` (drag and move slides) and `color` over
    `T`; reduced motion drops both. A hovered tab changes its text color only
    (`--ht-sheets-bar-tab-hover-foreground-color`) and keeps its resting background: no tab paints
    the hover background token. A dragged tab keeps its resting surface too, and it must stay
    opaque, because the passing tabs travel behind it. Never put `background-color` in the tab's
    transition list: the marker slide switches the tabs it uncovers from transparent back to their
    surface the moment it ends, and a fade there flashes the bar color through an opaque custom tab
    color.
  - The tab marker slides under the tabs. Only the tabs it passes over (between its start and end
    boxes, marked `ht-sheets-bar__tab--indicator-path`) and the active tab drop their background
    while it moves, so a theme whose inactive tab background differs from the strip keeps it on
    every other tab. The strip's `::before` repaints the inactive tab surface under the marker
    across the marked span (`--ht-private-tab-indicator-path-x`/`-width`), so an opaque custom tab color
    does not flash to the bar color.
  - `#revealActiveTab()` measures `offsetLeft`/`offsetWidth` against `scrollLeft`/`clientWidth`,
    never `getBoundingClientRect()`: a new tab is still translated by its entrance when the strip
    reveals it, and the rect under-scrolls it.
  - Every internal custom property the bar writes or reads is `--ht-private-…`, never plain
    `--ht-…`, which is the public theme token namespace. The timing factors live in
    `switchTiming.ts` only: the marker's duration is its inline `transition-duration`, and a
    factor of one stays `var(--ht-table-transition)` in CSS.
  - The token is parsed from `getComputedStyle()` (`resolveTransition()`), never
    `stylesHandler.getCSSVariableValue()`, which runs numeric values through `Math.ceil` and turns
    `0.15s` into `1`.

- **A switch never carries work onto the arriving sheet.** A switch ends in `loadData()`, and
  anything still running then used to finish on whatever data the grid held. The rules, pinned by
  `__tests__/inFlightSwitch.unit.js`, `tests/e2e/sheets-bar-in-flight-work.spec.ts` and
  `tests/e2e/sheets-bar-in-flight-drags.spec.ts`:
  - **`#finishEditing` runs before `beforeSheetTabChange`.** It saves the cell editor and a focused
    comment editor (Comments' `@private` `_saveAndCloseEditor()`: an editor the API focused is not
    blurred by an API switch; an unfocused one holds nothing new and is closed unsaved), then refuses the switch while core's `@private`
    `_hasPendingValidation()` answers `true` or the editor is still open (a value rejected under
    `allowInvalid: false`). A switch in that window used to write the edit into the arriving sheet;
    core now drops a change whose data a load replaced, so the refusal is what keeps the user's
    edit instead of losing it. A
    refused click shows nothing: the editor stays open over its own cell. Do not "defer" the switch
    until the validator answers instead – that was rejected for this bar. Core counts each
    validator call made for a change (`validateCell` from `validateChanges`, never `validateCells()`)
    until it answers or throws, so a validator that throws does not
    block switching for the grid's life; one that never answers does. Every validator answers in a
    microtask, so an API `setActiveSheet()` made while the editor of a cell with a validator is open
    is refused even for a valid value. A tab click is not: a `pointerdown` anywhere in the bar saves
    the cell editor (`#onBarPointerDown`), so the validator has answered by the `click`. The grid's
    own outside press saves it on a mouse press too, but it skips the mouse events a touch screen
    synthesizes, and without the bar's listener the first tap was refused. `#isEditingSettled` is
    asked again right before `#switchTo`, because a `beforeSheetTabChange` or
    `afterSheetTabStateCapture` listener can start a validated change of its own. `oldId` is read
    after `#finishEditing`, because a listener of the save (`afterChange`) can switch first. A call
    refused for coming from a before-hook listener returns before `#finishEditing`, so it closes no
    editor. A `loadData()` restarts core's count, so a validator that never answers blocks switching
    only until other data loads. The workbook rebuild (`updateSettings` with a new `sheets` value)
    replaces the data without asking, so core drops an edit still waiting for its validator there.
    Every UI entry point that switches checks the same rule first: the add button adds nothing,
    and the tab menu of a sheet the switch did not reach does not open (`#openMenuFor` in
    `ui/tabStrip.ts` checks the tab became active), or its Rename and Delete would act on a sheet
    the user cannot see.
  - **`#loadedSheetId` is the sheet whose rows the grid holds**, set from `afterLoadData` (orderIndex
    -1, so a later throwing listener cannot hide the load) while `#applySheet` loads. The model
    points at the arriving sheet before its data loads, so when a switch throws before the load,
    `#switchTo` points the model back at that sheet and shows it again from the view state captured
    a moment before, then rethrows. By then the neutral reset had cleared its filters, hidden rows,
    merges and sizes, and the arriving settings were applied over its rows; only pointing the model
    back left it in that state, and the next switch away stored it as its own. Without the rollback
    the next switch stored the departing rows as the arriving sheet's data, and two tabs shared one
    array. `#syncActiveSheetData` writes into the loaded sheet for the same reason. A throw after
    the load keeps the arriving sheet. When the rollback throws too, the switch's own error is the one
    rethrown.
  - **A listener told about a change before it takes effect cannot change the workbook**
    (`#runBeforeChangeHook`, read by `#commit`): a change's before-hook,
    `afterSheetTabStateCapture`, and `afterSheetTabStateRestore`, which fires inside `#switchTo` (and
    again in its rollback). A restore listener that removed the departing sheet left
    `afterSheetTabChange` reporting a sheet that no longer existed. A nested switch or remove from them used to overwrite the departing
    sheet's view state or throw. The flag does not cover `mutate()`: `#removeSheet` switches to the
    neighbor from inside its own commit, and an `afterSheetTabChange` listener may still switch
    again; `#removeSheet` then checks that the sheet it removes is no longer the active one.
  - **A listener that destroys the grid, turns the bar off, or rebuilds the workbook stops the
    change** (`#isLive`, checked after the before-hook, after `afterSheetTabStateCapture`, and after
    `#switchTo` returns, which covers `afterSheetTabStateRestore`). The last check comes before
    `_adoptViewSelection()`, `#refreshUI()` and `#showServerSheet()`, which read the instance; and
    DataProvider's `_runContextChange()` skips its after-steps once its plugin is destroyed, since the
    restore hook fires inside that callback. `#applyActiveSheetSetting` (the `updateSettings({ sheetsBar: {
    activeSheet } })` path) checks `#isLive` too when `setActiveSheet()` answers `false`, before it asks
    `#isEditingSettled()`, which reads the instance. A listener that destroys the grid from inside
    `_applySettingsAndData()` (`afterUpdateSettings`) ends that call before its load, and `#applySheet`,
    `#showSheet` and every `#batchRender` `finally` stop on `#isGridDestroyed()` (the plugin's `hot` is gone),
    so the switch returns `false` the same way. Pinned by `__tests__/inFlightSwitch.unit.js`,
    `__tests__/restoreHookDestroy.unit.js` (the full build, local and server sheet) and the tab-click case
    in `tests/e2e/sheets-bar-ui-a11y.spec.ts`.
  - **The `activeSheet` setting is recorded once its switch reaches the listeners**
    (`#applyActiveSheetSetting`). A switch a `beforeSheetTabChange` listener cancels stays recorded:
    otherwise every wrapper re-render sent the value again, saved the cell the user was typing in, and
    ran the listener (an unsaved-changes confirm) again. A switch `#finishEditing` refuses is not
    recorded and warns, so the same value sent again retries it. Vue sends a key only when it differs
    from the grid's settings, so a Vue app has to send another value first, unless its template writes
    the `sheets` array inline: that array is new on every re-render, so the whole `sheetsBar` object is
    sent again each time, `activeSheet` included, as React does.
  - **A dialog that was open before the switch takes the arriving sheet's selection** (Dialog's
    `@private` `_adoptViewSelection()`). The dialog stashes the selection it hides when it opens,
    and on hide it put the departing sheet's coordinates on the arriving sheet. A dialog opened
    during the switch already stashed the arriving selection, so it is left alone. This mirrors
    EmptyDataState's `isViewChange`. The departing sheet keeps the selection the dialog stashed
    (`#withDialogSelection`, through Dialog's `@private` `_getStashedSelection()`): the grid shows none
    while a dialog is open, so the capture alone recorded none.
  - **Gestures and async work are each plugin's own.** MoveCells, ManualRowMove,
    ManualColumnResize and ManualRowResize (`ResizeGesture#abort()`), Autofill and FreezeBar cancel a held drag on
    `beforeLoadData` (never on `updateData()`, which the React wrapper sends on every re-render); AutoColumnSize cancels its idle-task sweep; ImportFile
    rejects an import whose read spans a `loadData()`; ExportFile rejects a `downloadFileAsync()`
    whose overlay wait spans one; DataProvider refetches a server sheet whose create finished while
    it was hidden, even with `refetchAfterCreate: false`. The bar does not know about any of them,
    and a new plugin with a gesture or async work that targets the loaded data needs the same.
    DragToScroll stops auto-scrolling a move-cells or autofill drag on `beforeLoadData`, and
    `ResizeGesture#abort()` also ends the double-click window, or the pending auto-size ran on the
    arriving sheet. ManualColumnMove still commits a held drag into replaced data (open).

Tests: `__tests__/*.unit.js` (Jest), `tests/e2e/sheets-bar*.spec.ts` (Playwright),
`visual-tests/tests/js-only/sheetsBar/`. The unit suite drives the strip through DOM events and
a captured `TabStrip` instance — the plugin exposes no test-only methods.

## What each plugin keeps per sheet

`loadData()` drops most runtime state a plugin keeps for the rows it shows, so every piece of it that a user
can change has to be captured when the user leaves a sheet and put back on the return. A plugin that keeps
such state and is missing from this list loses it on every switch.

| Plugin or feature | What it keeps for the loaded rows | How the bar keeps it per sheet |
|---|---|---|
| Row and column order (`manualRowMove`, `manualColumnMove`) | index sequences | `rowSequence`, `columnSequence` |
| ColumnSorting, MultiColumnSorting | sort states, pre-sort row order | `sortConfig` (physical), `unsortedRowSequence` |
| Filters | conditions | `filterConditions` |
| TrimRows, HiddenRows, HiddenColumns | trimming and hiding maps | `trimmedRows`, `hiddenRows`, `hiddenColumns` (physical) |
| NestedRows | collapsed parents | `collapsedParents` (tree paths) |
| CollapsibleColumns | collapsed header groups and the columns they hide | `collapsedColumns` (the groups only; the import derives the hidden columns), through `_exportViewState()`/`_importViewState()` |
| NestedHeaders | the group a moved column joined (membership overrides) | `columnMembership`, through `_exportViewState()`/`_importViewState()`, restored only with `columnOrder` |
| RowSelection | checked rows; with DataProvider the selection by row id and the server row count | `checkedRows`, through `_exportViewState()`/`_importViewState()`; a bound checkbox column needs nothing, the data holds it |
| ManualColumnResize, ManualRowResize | manual sizes | `colWidths`, `rowHeights` (physical pairs) |
| MergeCells | merges | `mergedCells` |
| CustomBorders | borders | the kept `borders` cell meta |
| Frozen rows and columns | counts on the table meta | the four `fixed*` fields |
| Pagination | page and page size | `pagination` |
| Selection, scroll | cell selection and viewport | `selection`, `selectionState`, `scroll` |
| Cell meta | keys set through `setCellMeta()`, invalid marks | `cellMeta` |
| ColumnSummary | endpoints | `#columnSummaryStates` |
| The `cell` option | its meta by physical index | `#cellOptionStates` |
| DataProvider | last response, failures | `#serverViews` |
| Formulas | engine order, formula text | `#engineOrders`, the formula text capture |
| ImportFile | the imported stylesheet's rules (the classes live in the cell meta) | `#importedStyles`, restored from `#onAfterSheetLoad` |
| Pivot | per tab: the layout, the shown view, the collapsed groups, the by-value filters of a pivot tab, and the source sheet of a pivot tab | only the tab mark of a pivot tab (`#tabMarks`, set by the Pivot plugin through `_setSheetTabMark()`); the rest is not in the bar: the Pivot plugin keeps one session per sheet id (its own controller and nested grid) and follows `beforeSheetTabChange`, `afterSheetTabChange`, `afterSheetTabAdd` (`duplicateOfId`), and `afterSheetTabRemove`. A pivot tab is a sheet added with `addSheet(name, [], undefined, 'Pivot.create')` that holds no rows. A drill-through from it switches to the source sheet and back with the source `Pivot.drillThrough`. See `../pivot/AGENTS.md`, "With the SheetsBar plugin" |

`collapsedColumns`, `columnMembership`, and `checkedRows` are restored after the restore batch: the header tree
a collapse is laid on is derived through the column index cache, which the batch holds at the order from before
the restore. `columnMembership` goes first, so the groups collapse on the headers it derives; it is part of the
`collapsedColumns` part, so a `nestedHeaders` redeclared through `updateSheetSettings()` drops it with the
collapses. A sheet
that was never shown gets both cleared by `resetViewState()` before its load, which matters for a
server-backed sheet: without it the arriving sheet's load re-projected the selection by row id of the sheet the
user left, and `removeSelectedRows()` sent its ids to the arriving sheet's `onRowsRemove`.

## The four frozen counts follow the same rules

The per-sheet view state captures and restores `fixedColumnsStart`, `fixedColumnsEnd`, `fixedRowsTop` and
`fixedRowsBottom`. `#getNeutralFrozenCounts()` is the value a sheet with no captured state opens with (read once, when
the workbook starts), `resetViewState(hot, neutral)` takes all four, and `#restoreBaselineToGrid()` puts a runtime
freeze back on teardown. A freeze set at runtime on one sheet therefore does not follow the user onto a sheet they
never visited. The rows were not tracked at first, so a frozen row carried over to every sheet.

**Every switch takes the departing sheet's freeze shadows off the grid before the arriving settings land**
(`#switchTo`, on both the first-visit and the return path). The departing count is already in its captured
state. Left in force, it blocked a Pagination enable on the arriving sheet (Pagination conflicts with
`fixedRowsTop`), and the neutral reset's own shadow outlived the arriving update whenever the arriving count
equalled the departing one, so a sheet declaring the same freeze as the previous sheet opened unfrozen and
stored that as its state. `#getSwitchNeutralFrozenCounts()` therefore leaves a count some sheet declares
(it is in the settings baseline, so the update applies it) at its current value, and the neutral reset
writes no shadow for it.

**A count can be a shadow on the table meta, and `updateSettings()` leaves a shadow alone.** The freeze bar,
`ManualColumnFreeze`, `alter()` and undo write a frozen count as an own property of `getSettings()`, and
`updateSettings()` drops it only when the new value differs from the previous GRID-level one. A sheet's count must win,
so every write of a count goes through `setFrozenCount()` / `clearFrozenCountShadow()` in `src/utils/viewState/viewState.ts`, which
removes the shadow (and `_fixedColumnsStart`, the backing field of the start freeze) first, and then writes the count
as a shadow of its own when it differs from the grid-level value. It does not call `updateSettings()`: that would make
the sheet's count the grid-level one, and a wrapper re-sends the app's own value on each render, which differs from it
and reverts the sheet to the app's count (pinned by "keeps a count restored on its sheet when the app sends its own value
again"). A new path that writes
one of the four options must do the same, or the count a sheet left behind stays in force. Pinned in
`__tests__/sheetsBar.unit.js`, "a freeze written on the table meta".

The new `fixedRowsTop` and `fixedRowsBottom` fields of `SheetsBarViewState` are optional: the type is public, and a
required field would break code that builds one.
