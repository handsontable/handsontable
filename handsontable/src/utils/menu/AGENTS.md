# Shared menu library — `Menu`, `ItemsFactory`, `CommandExecutor` and `registerMenuEntries()`

This is **not a plugin**, which is why it sits under `src/utils/` and not under `src/plugins/`. It is the menu code that `ContextMenu` and `DropdownMenu` share: the `Menu` class and its helpers (`menu/`), the predefined items (`predefinedItems/`), `ItemsFactory`, `CommandExecutor`, `menuEntries.ts` and the item types (`types.ts`). `MenuItemConfig` and `PredefinedMenuItemKey` are still exported publicly from `plugins/contextMenu`. Read this before touching any of it, or a plugin that contributes menu items. The ContextMenu plugin itself is in `../../plugins/contextMenu/AGENTS.md`.

## A menu is a list, not a grid (DEV-4268)

Until 20.0 every menu was a nested Handsontable grid of one column (`hotMenu`). It is plain DOM now, and `hotMenu` is gone with no facade. That is **breaking**: step 24 of the 19.0 to 20.0 migration guide covers it, and the codemod rules `20.0.0/menu-list-markup` and `20.0.0/menu-hot-menu` find the code that relied on it. Sections below that say "row" mean a drawn item. The rules:

- **Markup.** `#buildList()` draws the items with `createListView()` (`../ui/list/listView.ts`) as `ul.ht-menu__list`, a direct child of the container, with one `li` per drawn item. Hidden items and extra separators are not drawn. The state is `#list`, `#items` (the drawn items) and `#currentIndex`. Read it through `getDrawnItems()`, `getItemElement(index)`, `getSelectedIndex()`, `countVisibleItems()` (the page size of Page Up and Page Down) and `revealItem(index)`. Every index is an index among the drawn items, not into `menuItems`: map a key with `getItemPositionByKey()`.
- **Roles.** With no section, the container is the `menu`: `role="menu"`, the menu's name, and `tabindex="-1"`. The `ul` between it and the items is `role="presentation"`. The container's earlier `role` and `aria-label` are kept in `#containerAriaBeforeItems` and put back in `#resetToClosed()`, so an owner that named the container (the sheets bar) keeps its name. With a section, the `ul` is the `menu`, named by `itemsAriaLabel`, and the container is a `group` (see "Sections" below).
- **Roving focus.** The current `li` gets the class `current` and the browser focus (`#setCurrentItem()`). Every reachable `li` has `tabindex="-1"`, with `ariaTags` off too. With no current item the focus sits on the element that carries the `menu` role. `#revealCurrentItem()` scrolls the item into view, except during a press, so the item does not move from under the pointer. The first and the last item also reveal the edge of the menu box (`#revealMenuEdge()`), so the box's padding and border show. No item carries `aria-selected`.
- **Keys run in the HOST grid's shortcut manager.** A menu has no manager of its own (`shortcuts.ts`). Its contexts are `menu:<id>` for a top-level menu, `<parent>:sub` for a submenu, and `<name>:sections` for its sections. `Menu#listen()` makes the menu's context (or its sections' context) the active one and calls `hot.listen()`; `Menu#unlisten()` calls `hot.unlisten()`. The manager has no `removeContext()`, so `#resetToClosed()` calls `clear(groups)`, which removes the menu's shortcut groups; the contexts stay for the grid's life, and the next open adds the shortcuts again. **Every menu context passes the keys it leaves unanswered to the `'global'`-scoped contexts** (`setGlobalShortcutsPassThrough(true)` in `shortcuts.ts`, run by `runActiveContextShortcuts()` in `shortcuts/manager.ts`). The host grid listens while a menu is open, so the manager never takes the path that runs the global contexts for a grid that does not listen, and the Notification plugin's F6 died while a menu was open. A key the menu answers runs only the menu's shortcut, and the `grid` context is never reached. Pinned by `menu/__tests__/keyboardOwnership.unit.js` and `shortcuts/__tests__/manager.unit.ts`. **An open menu fires no `afterUnlisten`** on the host grid, as the 19.x menu grid made it do. A grid mode that must end when its keys stop reaching the grid listens to `beforeContextMenuShow` and `beforeDropdownMenuShow` as well (the keyboard move, `../manualMove/AGENTS.md`, and the keyboard resize, `../manualResize/AGENTS.md`).
- **Each open menu registers a focus scope with the host grid** (`#registerFocusScope()`, root instances only): `registerScope(<context name>, container, { shortcutsContextName, enableFocusCatchers: false, coversGridBody: true, runOnlyIf: isOpened, onActivate })`. `.ht-menu` is a `FOCUS_OWNER_SELECTOR`, and the grid scope does not claim it, so without this scope a focus in the menu read as a focus outside the grid, the grid stopped listening, and the menu's keys (which run in the grid's manager) died. `coversGridBody` keeps a typed key from opening the cell editor while the menu holds the keyboard. Catchers are off because a menu is entered through its opener, and two extra children would be read as items. The scope is unregistered on close.
- **A key the menu answers still reaches the grid's own keydown listeners**, because it runs in the grid's manager. Enter and Space call `stopImmediatePropagation()` (the flag only), or Space, a printable key, opened the cell editor once the command had closed the menu. A new menu key that is printable needs the same.
- **A focus moved by a script out of the grid keeps the keys with the open menu** (`#listenForFocusOutsideTheGrid()`, a `focusin` listener on the menu's and the grid's documents while the menu is open). The focus scopes then stop the grid listening; the menu answers with `hot.listen()` and its own scope in a microtask, after them. The menu's own grid kept listening until 20.0 (#6550). A focus inside a `.ht-menu`, a `.ht-popup`, the grid's root, or ANOTHER grid (`.handsontable`, `.ht-root-wrapper`, `.ht-portal`), and a menu with an open submenu, are left alone: a focus moved into another grid gives that grid the keys, and the menu took them back from it before (pinned by `menu/__tests__/focusOutsideTheGrid.unit.js`). Both listeners read the target with `getComposedEventTargetEl()`: on the document, a target inside a shadow root reads as its host, which matches none of those selectors, so a focus or a click in another grid's shadow root gave this menu that grid's keys.
- **A `click` that no press came before keeps the keys with the open menu too** (`#onClickWithoutPress()`, a `click` listener beside the `focusin` one). A press outside the menu closes it, so such a click comes from a button released after a drag that began before the menu opened (the sheets bar's tab drag cancelled by a right press). Firefox dispatches that `click` on the common ancestor of the press and the release targets, which can be the grid's root or the page, and the focus scopes answered it by giving the grid the `grid` context or by stopping it listening: the menu stayed open and Escape never reached it. A click in another grid, in a menu, or in a popup is left alone. Pinned by `menu/__tests__/focusOutsideTheGrid.unit.js` and, on Firefox, the context menu case of `tests/e2e/drag-cancel.spec.ts`.
- **A closed root menu gives the keyboard back to the scope it was opened from** (`#restoreContextBeforeOpen()`, after the `afterClose` hooks). Unregistering the menu's scope rolls the context back to `grid` with no scope active, while the menu may have been opened from a scope of its own that stood aside while it was open (the sheets bar's `runOnlyIf`). When no scope is active and that scope is enabled again, it is activated. A scope that took the keyboard while the menu was open (an overlay a command showed) keeps it, and a scope that is off by then (an overlay a command hid) is not brought back. Pinned by `tests/e2e/sheets-bar.spec.ts` ("deleting a sheet from the menu…") and `tests/e2e/empty-data-state-shortcuts.spec.ts`.
- **Copy and Cut from a menu item fire on the focused `li`**, in the portal, outside the grid's root. CopyPaste accepts that target for a copy or a cut a command asked for (`#isMenuItemTarget()` in `plugins/copyPaste/copyPaste.ts`). Pinned by `tests/e2e/clipboard.spec.ts`.
- **A disabled item is reachable.** The navigator (`navigator.ts`) skips separators and `disableSelection` items only. A disabled item is announced through `aria-disabled`; Enter and Space on it do nothing (`defaultShortcutsList.ts`), and a release on it runs nothing, because it is passive (`isCommandPassive()`). The navigator wraps; a page move (`toNextPage()`, `toPreviousPage()`) does not.
- **A separator item holds no element.** `menuItemRenderer.ts` appends the label `div` (`ht-menu__label`, legacy `htItemWrapper`) to every item but a separator, whose line is the item's own `border-top`; a reused element is emptied first, so an item that becomes a separator loses its label. A custom item keeps its label `div` even when its renderer returns an element of its own: the renderer gets that `div` as its second argument. Pinned by `__tests__/menuItemRenderer.unit.js` and `tests/e2e/menu-roles.spec.ts`.
- **`getCurrentPage()` is the page cursor, not the current item.** A hover moves the cursor (`setPageCursorAt()`) without making the item current, so the next arrow key starts from the item under the pointer, as with the paginator it replaced. Ask `getSelectedIndex()` for the current item.
- **Pointer.** `mousedown` and `touchstart` on the list make the pressed item current (`#onItemPress()`). `mouseup` and `touchend` on the same item run its command and close the menu (`#onItemRelease()`). The Windows right-click case (the `contextmenu` listener closes the menu), the delayed close on a mobile device, and `#endTapBeforeCommand()` are kept from the grid version. The list view's `onPointerEnter` drives the submenu hover timers (`#onItemPointerEnter()`). The list's listeners go in `#listListenerRemovers` and are removed on close, because the event manager lives as long as the menu and a menu is opened many times. A `scroll` of the list closes the open submenus.
- **A custom item `renderer` gets the MAIN grid as its first argument** (`renderer(hot, wrapper, index, 0, 'name', value)`). It got the menu grid until 20.0. `menuItemRenderer.ts` draws into the `li`; the positions come from `countMenuItemPositions()` (`menu/utils.ts`).
- **The container takes the grid's direction**: `dir` from `hot.isRtl()`, which the positioner and the RTL styles read.
- **A menu in another document injects the core styles there.** With `uiContainer` in another document (an iframe's parent page), `#open()` calls `injectCoreStyles()` on the container's document when the host's injection is on (`isCoreCssInjectionEnabled()`). The host's own injection reaches its own document only. The nested grid did this itself until 20.0.
- **Submenus are in `subMenus`**, by the key of the item that opens them. `hotSubMenus` is a legacy alias (a getter that returns the same object), kept with no warning for code that read it from `plugin.menu`. Core code reads `subMenus`.
- **Styles.** The menu box is drawn on `.ht-menu > .ht-menu__list` (on the container under `[data-ht-sections]`), the items are `.ht-menu__item` (`_dropdown-menu.scss`, `_sheets-bar.scss`, `_host-guards.scss`), and a capped list scrolls on the `ul`. The positioner reads a parent menu's insets from `:scope > .ht-menu__list`. The list is a content-box element, so the touch and `scrollInViewport` cap subtracts its own padding and border from the room (`#capHeightToViewport()`), and `revealItem()` measures from the list's content box, not its padding edge.

- **Class names are one BEM block, `ht-menu`** (`menu/classNames.ts`, the one source): the container `ht-menu` with a variant modifier (`ht-menu--context`, `ht-menu--column`, `ht-menu--sheets`, from the `variant` option its owner passes) and `ht-menu--submenu`, the list `ht-menu__list`, the item `ht-menu__item` with state modifiers (`--separator`, `--disabled`, `--submenu`, `--custom`, `--unselectable`), the label `ht-menu__label`, the check mark `ht-menu__mark` (`--checked`, `--mixed`), the submenu arrow `ht-menu__submenu-icon`, and the sections `ht-menu__sections`, `ht-menu__section`, `ht-menu__section-title`. The current item carries `data-ht-active`. **Every element still carries its 19.x name beside the new one** (`LEGACY_*` in `classNames.ts`: `htMenu`, `htContextMenu`, `htSeparator`, `htDisabled`, `current`, `htItemWrapper`, `selected`, `htMixed`, `htSubmenuIcon`, ...): legacy names, kept for good with no warning and no removal date (a CSS class cannot warn, so it cannot be deprecated in the `.ai/BREAKING-CHANGES.md` sense). The migration guide table lists the new names, and the codemod rule `20.0.0/menu-legacy-class-names` reports the old ones so an application can move to them. The theme stylesheets read the new names only, and core code reads the new names only (`menu/utils.ts` `isSeparator()`, `hasSubMenu()` and `isDisabled()` accept either, because a custom item renderer may add a legacy name). A renderer that adds a state name adds both, and lists both in `ITEM_STATE_CLASS_NAMES`, so a re-render removes them. An item that draws the check mark carries `ht-menu__item--checked` (the renderer sets it, and so does the sheets bar's own mark in `#renderSheetName`): the tint of a checked item selects on it, where a `:has()` selector with a stylelint exception stood before. The menu box (border, radius, padding, fill, shadow) is the `menu-box` mixin of `styles/utils/_mixins.scss`, shared by the list, the container of a menu with sections, and the Filters condition list. The Filters panel follows the same rule with its own block (`../../plugins/filters/AGENTS.md`). Pinned by the class-name test in `menu/__tests__/menuItemRenderer.unit.js`.

Pinned by `menu/__tests__/menuRoles.unit.js`, `menu/__tests__/menuItemRenderer.unit.js`, `tests/e2e/menu-roles.spec.ts`, and the menu keyboard specs.

## The old `plugins/contextMenu/` paths are legacy re-exports

This library used to live in `src/plugins/contextMenu/`. Every module it had there (`utils`, `itemsFactory`, `commandExecutor`, `menu/*`, `predefinedItems/*`) is kept as a one-line re-export of its `src/utils/menu/` twin, default export included. They are not in the `exports` map, but the package ships their declaration files, so a consumer on `moduleResolution: node` (or another resolver that ignores the map) can still import them. Legacy means kept, with no warning. Add code here, never there, and import the library from `utils/menu` in core code. `plugins/contextMenu/__tests__/legacyModulePaths.unit.js` checks that each old path exposes the same bindings as its twin, so a module added to, renamed in or removed from `utils/menu` that had an old path fails there.

## A plugin contributing menu items registers them through `registerMenuEntries()`

The two menus build their item lists from separate hooks: `afterContextMenuDefaultOptions` and `afterDropdownMenuDefaultOptions`. A plugin that registers on only one is absent from the other, and **nothing raises**. Until DEV-2758 that was actively misleading: `ItemsFactory` turned a key it could not resolve into a bare `{ name, key }` placeholder, so the menu rendered a row labeled with the RAW KEY that did nothing when clicked. That was issue #5429 — `freeze_column` worked in `contextMenu` and rendered a dead row in `dropdownMenu` for seven years.

An unresolvable key in the **array** form is now **skipped**, with a `warnOnce()` naming both the key and the menu it came from. So the failure is quiet in the UI and loud in the console instead of the other way round. It is still a failure: the item does not appear, so registering the entries for the menu remains the fix, not the warning.

The menu name comes from `ItemsFactory`'s third constructor argument (each plugin passes its own `PLUGIN_KEY`). It is part of the `warnOnce` dedup key as well as the text, because both menus share one `hot.rootElement` scope — without it, a key unresolvable in *both* menus warns once and names neither.

Two cases are deliberately outside the skip. A key naming a built-in `ITEMS` member with no current entry is dropped silently, exactly as before — `allowInsert*`/`allowRemove*` suppress theirs at render time. And the **object** form of `items` is untouched by this PR: there a plain string value is looked up as an item key first and, when no item has that key, becomes the item's *label*, so nothing is reported. Do not describe the skip as covering every unresolvable key.

Register through `registerMenuEntries(plugin, createEntries, targets)` (`menuEntries.ts`), not through the two hooks by hand. `targets` names each menu the entries go to, and each target takes two optional settings:

- `inDefaults` (default `true`) decides whether the entries join the list shown for the `true` option. With `false` the entries are only *available*: the hook adds an entry only when the menu's setting lists its key (an array of keys, an array item object with that `key`, or a key of the object form's `items`, or a string value there, which `ItemsFactory#getItems()` resolves as a key: `{ items: { myHide: 'hidden_columns_hide' } }`). Under `true` it adds nothing, so the `true` list and the hook's `options.items` stay as they were, and `ItemsFactory` needs no record of which keys sit outside the defaults. Decide from the settings, never from a mark on the entry objects: a listener that replaces `options.items` with copies (`options.items.map(item => ({ ...item }))`) drops such a mark. An item an application adds through the same hook under one of these keys stays in the `true` list, because the plugin pushes nothing there to replace it.
- `orderIndex` is the hook's order index, for entries that must land after another plugin's (ManualColumnFreeze places its dropdown entries after Filters this way).

Pick `inDefaults` per menu. Whatever reaches the dropdown hook with `inDefaults: true` is added to every `dropdownMenu: true` grid, which is a visible change for existing users, so a plugin new to the dropdown starts with `inDefaults: false`. An entry that belongs to one menu only (a row action such as `add_child`) targets that menu only. Entries that join the defaults get a separator in front of them. Available-only entries get none, because their position comes from the user's list.

`createEntries` runs on every build of every targeted menu and must return new objects each time, each with its `key`. The hooks go through the plugin's `addHook()`, so `disablePlugin()` removes them from both menus.

Eleven plugins use it: ManualColumnFreeze and ManualColumnMove (both menus, both in defaults), ManualRowMove (context menu, in defaults), HiddenColumns (context menu in defaults, dropdown menu available only), and `comments`, `copyPaste`, `customBorders`, `exportFile`, `hiddenRows`, `mergeCells` and `rowSelection` (context menu only), so `copy`, `mergeCells`, `commentsAddEdit`, `borders` and the row-hiding keys are still absent as dropdown menu keys. `nestedRows` still adds to the context menu hook by hand, because it also rewrites the built-in `row_above` and `row_below` callbacks (`../../plugins/nestedRows/ui/contextMenu.ts`). `filters` adds its items to the dropdown menu hook by hand; its items work only there. A `createEntries` that returns an empty list adds nothing, not even a separator.

A plugin file under `src/plugins/` other than `contextMenu/` must not import from `**/contextMenu/*`: the `no-restricted-imports` rule in `handsontable/.eslintrc.js` fails it. Import the shared library from `src/utils/menu/` instead. The public entry `../contextMenu` stays allowed.

### The skip runs only AFTER the default-options hook — never move it into `getItems()`

`prepareMenuItems()` calls `ItemsFactory#getItems()` **twice**: once to build the list handed to the hook, then `setPredefinedItems()`, then again. On the first pass every plugin key is unknown *by design*, and the placeholder emitted there is load-bearing — `../../plugins/nestedRows/ui/contextMenu.ts` runs `rangeEach(0, items.length - 1, …)` and inserts its entries only when the list is **non-empty**. Filtering inside `getItems()` unconditionally makes `contextMenu: ['add_child']` yield an empty first-pass list, nestedRows never inserts, and `add_child` vanishes — re-breaking issue #9894. The `#predefinedItemsSet` flag is what confines the skip to the second pass; `__tests__/itemsFactory.unit.js` pins both halves. `getItems(pattern, false)` is a quiet second pass: it still skips the key but reports nothing.

An array entry can also be a full item definition **object** rather than a key string. Those are merged in further down and must never reach the unresolved-key path, which is why the skip is guarded by `!isObject(name)`.

**The object-form placeholder must be a COPY of the user's item, never the user's object (DEV-3140).** On the first pass a plugin key such as `commentsAddEdit` is unknown, so `getItems()` falls back to the user's own object as the placeholder. `setPredefinedItems()` then merges the plugin's rich entry into that placeholder with `extend(items[key], value)`, and the plugin's properties win. If the placeholder IS the user's object, the plugin's `disabled` overwrites the user's `disabled` in place, and the final pass has nothing left to re-apply — `disabled()` was never called, while `hidden()` survived only because the plugin defines none. Any plugin item property the plugin also defines (`disabled`, `name`, `callback`) was lost the same way. The copy in `getItems()` keeps the user's object intact, so the final pass re-applies the user's values on top of the plugin's entry. `DropdownMenu` runs the same two passes, so this reaches the Filters items too: a user `hidden()` on `filter_by_value` and its siblings now REPLACES the plugin's own `hidden()` (`isHiddenInMenu()`: the `hide()` flag, the per-column `filters` switch, the active-`dataProvider` rule) instead of being silently discarded. Replacing rather than combining is the same rule every other overridden property follows. Pinned by `__tests__/itemsFactory.unit.js` and `tests/e2e/context-menu-item-override.spec.ts`.

### `execute()` resolves the PARENT name first, and the whole name only as a fallback

Object-form `items` take their key verbatim, so `{ items: { 'alignment:left': … } }` registers a command under the full string, colon included. `CommandExecutor#execute()` used to split on `:` unconditionally and look up only the first segment, so that command was never found and a click threw `Menu command 'alignment' not exists.` (issue #5027). `#findCommand()` now falls back to the whole-name lookup — but **only where the split path used to throw**, and the order matters:

1. `commands[parent]` exists → walk its `submenu` for the subcommand, exactly as before.
2. Otherwise `commands[<whole name>]` exists → return it.
3. Otherwise throw.

Reversing 1 and 2 looks equivalent and is not. Both entries exist at once whenever object-form `items` declare the parent *and* the colon key side by side (`{ items: { alignment: {}, 'alignment:left': {…} } }`): the parent carries the predefined submenu with the real callback, while the colon key is the caller's bare `{ name, key }`. Matching the whole name first hands back the bare entry, which has no `callback`, so an alignment that used to work silently stops running. Pinned by `__tests__/commandExecutor.unit.js`.

Both lookups go through `hasOwnProperty()` — `commands` is a plain object, so a bare index answers `toString` and `constructor` with the inherited member, which then slips past every gate in `execute()` and runs the common callback instead of reporting an unknown command.

`hasCommand()` is the boolean form of the same rule. `DropdownMenu#executeCommand` asks it rather than re-implementing the two lookups, because that method rebuilds the whole item list when a name looks unknown — so a copy of the rule that went stale would re-fire both item hooks on every colon-keyed command.

A subcommand name that matches no submenu entry is a `warnOnce()` and a no-op. It previously read `disabled` off `undefined` and threw a `TypeError`; silence would have been worse than either, since a mistyped *parent* still throws.

Note what none of this does: it does not attach a predefined subcommand's callback to a caller's item. `{ 'alignment:left': { name: 'Left' } }` renders and no longer throws, but it does nothing when clicked, because no `callback` was supplied. Resolving predefined subcommand keys at any menu level is the open request in issue #5027 and was deliberately not built — it would mean changing the shallow `extend` merge that #9894 depends on.

Both menus now rebuild their item list on every `open()` (`prepareMenuItems()`), so the list tracks the current settings. Before that, `DropdownMenu` built its list once in `enablePlugin`, which left it frozen: a plugin enabled later through `updateSettings` never reached the menu, and one disabled later kept entries that still ran. Do not move item building back into `enablePlugin` — and note that the `Menu` instance and its local hooks are still created there, deliberately, so `prepareMenuItems()` stays safe to call repeatedly. `DropdownMenu` still builds once there, quietly, so that a key of a plugin that enables later (Filters) is not reported as unresolved – see `../../plugins/dropdownMenu/AGENTS.md`, "The enable-time build is quiet".

One thing a rebuild does **not** cover: `CommandExecutor` never evicts a command it registered, and `execute()` gates on `disabled`, not `hidden`. So an item contributed by a plugin that is now off is still reachable through `plugin.executeCommand(key)`. An item whose availability depends on its plugin being enabled needs that check on **both** `hidden()` and `disabled()`.

## The renderer builds every node in the menu's document, not the host grid's

With `uiContainer` in another document (a grid in an iframe, its menus in the parent page), the menu
lives in the container's document while the host grid lives in its own. A node built with the
host's `rootDocument` keeps that document's realm after it is appended, and `isHTMLElement()` (which tests
against the node's current `ownerDocument`) rejects it. In 19.x that made Walkontable's `parentCell()`
find no cell under a press on the menu grid: a pointer press on an item highlighted and ran nothing,
while the keyboard worked. `menuItemRenderer.ts` therefore builds its nodes with the `li`'s
`ownerDocument`, and asks `createIcon(mainTableHot, name, { document })` for its icons. The icons still come from
the main grid, because the theme's icon mapping lives on its theme manager, but the `document` option makes
the manager create the element in the menu's document. Never build the icon in the host's document and
`importNode()` it: an `icons` renderer that fills its element later (a React root, a custom element) fills
the original, and the menu shows an empty copy. A custom item `renderer`
that returns a node built by the host's document has the same problem, and the menu cannot fix it.
The Filters UI parts (`plugins/filters/ui/`) still build their nodes with the host's `rootDocument`. The
condition select is a list select of the shared UI layer, whose popup reads its anchor by node type for
that reason (`../ui/AGENTS.md`, `popup/`). Pinned by
`tests/e2e/menu-ui-container-pointer.spec.ts`.

## `executeCommand()` passes no `selection`: a menu item reads the selection off the instance

A menu click hands every item callback `(key, selection, event)`. `DropdownMenu#executeCommand(name, ...params)` (and `ContextMenu`'s) forwards only what the caller passes, so `selection` is `undefined` unless the caller supplies it. An item callback that reads `selection[0]` throws `Cannot read properties of undefined` on every programmatic call: `clear_column` did. A predefined item reads `this.getSelectedRange()` itself and treats the `selection` argument as an optional override (`utils/menu/predefinedItems/clearColumn.ts`). `executeCommand()` also runs the item's `disabled()` first, so a command that needs a column selection does nothing for a cell selection, and a key the menu did not register throws `Menu command '<key>' not exists.` The default dropdown items are `col_left`, `col_right`, `remove_col`, `clear_column`, `make_read_only` and `alignment`; `undo`, `redo` and the row items work only when the `dropdownMenu` setting lists them. The shared rule, for `ContextMenu` too: an item callback treats `selection` as an optional override. `clear_column` does not import `normalizeSelection()` because `menu/utils.ts` imports `predefinedItems`, which would close an import cycle. Pinned by `tests/e2e/menu-execute-command.spec.ts`.

## A menu item's state goes on the item, never inside its `name`

`menuItemRenderer` writes an item's resolved `name` through `fastInnerHTML`, which is a Trusted Types sink. Anything an item bakes into that string as markup therefore takes the whole menu down under a CSP carrying `require-trusted-types-for 'script'`, and it is the grid's own markup, so no `sanitizer` should be needed for it.

That is what DEV-2650 fixed. `markLabelAsSelected()` (`utils.ts`) and its byte-for-byte copy `markSelected()` (`../../plugins/customBorders/utils.ts`) prefixed a label with `<span class="selected">✓</span>`, so a read-only selection or a bordered one threw. Neither is used any more, and both were kept as legacy exports — their modules ship a declaration file, so a consumer on `moduleResolution: node` can import them whatever the `exports` map says. An item declares `checked` instead — `boolean`, `MENU_ITEM_MIXED` (`'mixed'`), or a function returning one, resolved by `getItemCheckedState()` in `menu/utils.ts` the same way `isItemDisabled` resolves `disabled` — and the renderer builds the span with `createElement`. `isItemChecked()` survives as the two-state reader and answers `false` for mixed.

Five things to keep right when touching this:

- **Insert the mark AFTER calling `fastInnerHTML`.** It replaces everything the wrapper holds, so a span appended first is wiped. The rendered DOM must stay `[span.selected, text]`; four legacy positioning specs measure that span's offset.
- **Declaring `checked` makes an item checkable**, so it is announced as `menuitemcheckbox` and carries `aria-checked`. That is not a convenience: `aria-checked` is invalid on a plain `menuitem`, so leaving these items as menu items would draw a mark a screen reader cannot perceive — worse than the markup-in-the-label it replaced, which at least reached the accessible name. Five of the six in-tree items rely on this; only `make_read_only` declares `checkable` itself. An explicit `ariaChecked` still wins, and predates the flag, so that is the one way the mark and the announced state can still be made to disagree.
- **The checkbox branch labels from `ariaLabel ?? itemValue`.** These five items declare no `ariaLabel`, and reading one unconditionally would write the string `"undefined"` as the accessible name.
- **Returning a node from `name` does not work.** The renderer does `String(itemValue)`, and `name` is publicly documented as a string or a function returning one. A new item property is the additive route; widening `name` is not.
- **A mark drawn from a selection must tell "all" from "some" (DEV-124).** `checkSelectionConsistency()` (`utils.ts`) answers "at least one cell" despite its name, and from 2015 until DEV-124 both read-only items drew their mark from it — so one read-only cell in a writable range showed a full check and announced `aria-checked="true"`. Draw a mark from `getSelectionCheckState()` instead, which returns `true`, `false` or `MENU_ITEM_MIXED` and stops after two cells on a mixed selection. The *click* is a separate question: `make_read_only` still acts on "at least one" (a partly read-only selection is cleared), which `plugins/contextMenu/__tests__/predefinedItems/readOnly.spec.js` pins, so do not "fix" the callback to match the mark — and it asks `checkSelectionConsistency()`, which stops at the first read-only cell, because the three-state helper reads a fully read-only selection to the end. Since DEV-136, the click also decides from that same short-circuit whether it needs a second, full pass to snapshot the selection for the public `beforeReadOnlyToggle` hook; the undo itself runs on the journal of the `readOnly` writes, which the click groups into one `read_only_toggle` operation. A comparator returns `null` for a cell that must not count: both read-only items leave out a hidden cell under a merged block (`hidden` meta, the same signal the auto-size plugins skip on), because MergeCells stretches the selection over the whole block while the block's state sits on its top-left cell, and the comment item also leaves out a cell with no comment `value`, including value-less comment meta that older versions of its click wrote. That item's click now sets one state for the whole range too – see `../../plugins/comments/AGENTS.md`. The read-only item also leaves out a read-only column summary cell (DEV-148), whose `readOnly` state belongs to ColumnSummary (`getLockedCellCheck()` asks `getPlugin('columnSummary').isLockedSummaryCell()`, resolved once per call, not per cell). That cell is left out of the mark, the direction check and the write loop, and the item is `hidden()` when the selection holds nothing else. It is not a mark-only exclusion: the summary is always read-only, so counting it in the direction check made every column holding one resolve to "make writable" forever. The write loop skips it, so the step's journal never holds it and undo and redo leave it alone; ColumnSummary also vetoes the write itself in `beforeSetCellMeta` – see `../../plugins/columnSummary/AGENTS.md`. Since DEV-149 the same lock covers a cell whose `readOnly` comes from the `cells` option, because `cells()` is re-applied over every `setCellMeta()` value, and counting such a cell in the direction check made every column holding one resolve to "make writable" forever. `isReadOnlyOwnedByCells()` runs `cells` on a probe object that inherits from the transient meta and reports an own `readOnly` key on the probe (`this.readOnly = ...`) or on the returned object, `true` or `false`. **The `cells` lock applies only when the selection also holds a cell `cells` does not own** (a lazy `hasCellFreeOfCells` walk, run once per call and only after an owned cell is met): a grid whose `cells()` sets `readOnly` on every cell, like the API reference example or the trusted-types fixture, keeps the item, its mark and its old no-op click, instead of losing the item. The lock check takes the cell's transient meta, which every caller has already read, and the click files the locked cells each walk meets in a set so the write loop does not read every cell again: the unit tests pin those read counts. The lock check reports who owns the cell (`'summary'` or `'cells'`): the make-read-only snapshot records a read-only `cells()`-owned cell as `true`, so `beforeReadOnlyToggle` listeners and the step's description see it as it is, while a column summary cell stays out of it as before. A `readOnly` set from `beforeGetCellMeta`/`afterGetCellMeta` hooks is not detected. Undo and redo replay the step's journal, which never holds a locked `cells()`-owned cell, so they leave its stored value alone. One limit remains: `cells()` runs a second time per visited cell (`getCellMetaTransient` already ran it once), which a very large selection with an expensive `cells()` will feel when the menu opens. Specs cannot see a menu write through `getCellMeta()`, which runs `cells()` again on every read: record `afterSetCellMeta` instead (`tests/fixtures/demo/cells-read-only.html`). It is not a mark-only exclusion: the summary is always read-only, so counting it in the direction check made every column holding one resolve to "make writable" forever. The write loop skips it, so the step's journal never holds it and undo and redo leave it alone; ColumnSummary also vetoes the write itself in `beforeSetCellMeta` – see `../../plugins/columnSummary/AGENTS.md`. Since DEV-149 the same lock covers a cell whose `readOnly` comes from the `cells` option (the function is called again on the transient meta and the cell counts as owned when the result has an own `readOnly` key, `true` or `false`), because `cells()` is re-applied over every `setCellMeta()` value, and counting such a cell in the direction check made every column holding one resolve to "make writable" forever. The lock check takes the cell's transient meta, which every caller has already read, and the click files the locked cells each walk meets in a set so the write loop does not read every cell again: the DEV-124/DEV-136 unit tests pin the read counts. A `readOnly` set from `beforeGetCellMeta`/`afterGetCellMeta` hooks is not detected. Undo and redo replay the step's journal, which never holds a locked `cells()`-owned cell, so they leave its stored value alone. One limit remains: `cells()` now runs a second time per visited cell (`getCellMetaTransient` already ran it once), which a very large selection with an expensive `cells()` will feel when the menu opens. With nothing toggleable (reachable through `executeCommand()`, which ignores `hidden`), the click returns before firing `beforeReadOnlyToggle`, so it records no empty undo step. `checkSelectionConsistency()` itself stays exported as legacy. Three details that bit while adding the state. (1) The mixed mark is `span.htMixed`, **not** `span.selected` plus a modifier: `selected` is what the active-row `:has()` background matches (`.htItemWrapper .selected` in `_dropdown-menu.scss`), and a partly-on item is neither. Neither span paints a glyph itself — each holds a real `<i class="ht-icon ht-icon-<name>">` child, appended by `createIcon()` and positioned absolutely inside the span; the span is a positioning wrapper only. (2) Its glyph is the design system's existing `collapseOff` icon (`checkMark.appendChild(createIcon(mainTableHot, isMixed ? 'collapseOff' : 'check'))` in `menu/menuItemRenderer.ts`), sourced from `icons/main.mjs`/`icons/horizon.mjs` in the Figma theme generator (`scripts/themes/figma/`) and rendered to CSS by `iconStyles()` — the successor to the deleted `iconsMap()` pseudo-element generator; `templates/iconStyles.ts` (the emitted artifact) and `utils/helpers/iconStyles.mjs` (the generation-time runtime copy) are asserted identical by `__tests__/iconStyles.test.mjs`. The generated outputs — `ht-icons-*.css`, the icon block at the end of each `ht-theme-<name>.css`, and `variables/helpers/iconStyles.ts` — are deterministic functions of `icons/*.mjs` plus the scope selector, so they can be regenerated without the gitignored `tokens.json`. Renaming or adding an icon touches four lists (both `icons/*.mjs`, `IconKey`, `ICON_NAMES`, `VALID_ICON_KEYS`) — see `scripts/themes/figma/.ai/CONVENTIONS.md`. (3) `MENU_ITEM_MIXED` and `MenuItemCheckedState` are declared in `utils.ts` and re-exported from `menu/utils.ts`, not the other way round: `menu/utils.ts` imports `SEPARATOR` from `predefinedItems`, whose items import `utils.ts`, so a value import in that direction closes a cycle. `isItemCheckable()` accepts the one `'mixed'` literal and no other string, so an unrelated string `checked` still does not change an item's role.

## `className` is `string | string[]` — never do string surgery on it

The `className` cell meta accepts a space-separated string **or** an array (both are documented in `metaSchema`). Always normalize it with `normalizeClassNames()` from `handsontable/src/helpers/dom/element.ts` and then work on whole tokens.

Two shipped bugs came from ignoring this. Both `.replace()`-based: #7427 (an array `className` threw on `.split`) and #7122, where `utils.ts` removed an alignment token with `.replace('htRight', '')` and then "tidied up" with `.replace('  ', '')`. That deleted the double space instead of collapsing it, so the two surviving class names were glued into one (`class_namehtMiddle`) and both stopped matching. The same substring matching also chopped custom classes that merely contained an alignment name (`htTopBar` → `Bar`).

Match alignment classes by exact token (`classNames.includes('htRight')`), as `../../plugins/exportFile/types/xlsx/cell-style.ts` already does — never `indexOf`/`includes` on the raw string.

The `stateBefore` snapshot that `beforeCellAlignment` and the undo step's description receive holds the alignment tokens only (`getAlignmentClassNames()`, `utils.ts`), and `undefined` for a cell with none (DEV-857). It used to carry the cell's whole user `className`, so a custom class such as `htBlue` showed up as alignment state. Narrow the snapshot, never the write: `align()` still keeps the custom classes, and undo replays the cell meta journal, not `stateBefore`. Pinned by `__tests__/utils.unit.js` and `tests/e2e/context-menu-alignment-state-before.spec.ts`.

## `filterSeparators()` drops separators only, never an item for sharing a label (DEV-868)

`filterSeparators()` (`menu/utils.ts`) runs on every menu build and trims leading and trailing separators and collapses runs of them. Its last step used to compare `name` between every item and the one kept before it, so two neighbors with the same STRING `name` collapsed into one row, in object form and array form alike, with distinct keys. A function `name` survived only because two function references never compare equal, which is why the report read "a string name has to be unique". `removeDuplicatedSeparators()` now skips an item only when it and the previously kept item both carry the separator name. Items with no `name` at all are kept too. The test is `name === separator`, an exact match, while the renderer's `isItemSeparator()` is an unanchored regex: two neighbors carrying the same non-canonical dashed name (`'----------'`) used to collapse by the equal-name rule and now both render as separator rows. Use the exported `SEPARATOR`. Never compare display names in this file: a label is not an identity, and a menu may repeat one. Pinned by `menu/__tests__/filterSeparators.unit.js` and `tests/e2e/menu-duplicate-names.spec.ts`.

## A separator is `role="separator"`, and its element drops every item attribute

With `ariaTags` on, `menuItemRenderer` gives a separator `li` `role="separator"` and nothing else: no `aria-label`, no `tabindex`, no item state. It used to be a `menuitem` named `---------`, so screen readers announced a dashed menu option. The renderer only ever sets attributes, and the list reuses an item's element when the item is drawn again, so an element that showed an item before keeps that item's name, tab stop and states unless they are removed. The separator branch removes them (`SEPARATOR_DROPPED_ATTRIBUTES`). The opposite direction needs nothing: an item writes its role and name on every render. Keyboard skipping does not read ARIA: the navigator's `isReachable()` (`#createNavigator()`) asks `isItemSeparator()` of the item itself, so it works with `ariaTags: false` too. The `menu` parent around the items is the next section's subject. Pinned by `menu/__tests__/menuItemRenderer.unit.js` and `tests/e2e/menu-separator-role.spec.ts`.

## Every item states its position, counted over the items the menu draws (DEV-4172)

With `ariaTags` on, `menuItemRenderer` writes `aria-posinset` and `aria-setsize` on every item `li`. Without them each browser derived the position from the markup its own way (in 19.x, a table): NVDA with Firefox restarted the count after each separator, VoiceOver with WebKit counted the separators as items, and only NVDA with Chromium said what a sighted user counts. The count comes from `countMenuItemPositions()` (`menu/utils.ts`). Three rules:

- **Separators and hidden items are not items; disabled ones are.** The count walks the drawn items (`#items`), and a hidden item is never drawn: `#open()` filters it out before `#buildList()`. An item a user cannot select (`disableSelection`) is still a `menuitem` in the tree and still counts.
- **A separator drops both attributes.** The list reuses an item's element, so `SEPARATOR_DROPPED_ATTRIBUTES` lists them beside the name and the states.
- **The menu is counted once per open, not once per item.** `#buildList()` calls `countMenuItemPositions()` once and hands each item its position, because a walk per item is O(n²) (in 19.x a full render of a 1,000-item menu took 580 ms that way; the sheets bar "All sheets" menu has one item per sheet and no cap). The drawn items do not change while the menu is open, so the positions stay right until the next open.

Pinned by `menu/__tests__/menuItemRenderer.unit.js` and `tests/e2e/menu-item-position.spec.ts`.

## Only the list sits between the menu and its items, and it is presentational (DEV-3491)

In 19.x a menu was a Handsontable grid, so a `table`, a `tbody`, a `tr`, and a focusable scroll container sat between the `role="menu"` root and its items. Axe reported that as three findings (`aria-required-parent` on every item, `aria-required-children` on the menu, `aria-allowed-attr` on the highlighted item), and a screen reader could read the menu as a table. The 19.x fix marked the grid's tables presentational after every build. Since 20.0 the only element in between is the `ul`, and with the host grid's `ariaTags` on:

- **The `ul` is `role="presentation"`** when the container is the `menu` (`onAfterInit()`). With a section the `ul` is the `menu` itself. The list view writes no role of its own: the menu decides where the `menu` role goes. A list held in a section (the Filters value list) gets no role from the menu (`menu/__tests__/menuRoles.unit.js`).
- **The current item is the focused `li`, and it never has `aria-selected`.** A menu item role does not support the attribute, and the focus already says which item is current. Nothing in the menu writes it, whatever `ariaTags` is, and the host grid's selected cell keeps its own `aria-selected` while a menu is open.
- **An item that opens a submenu carries `aria-haspopup="menu"` and `aria-expanded`** (the menu sets `true` while its submenu is open). 19.x wrote `aria-expanded` only, so a screen reader could not tell such an item opens a menu. A separator drops both (`SEPARATOR_DROPPED_ATTRIBUTES`).
- **A submenu the keyboard opens takes its keys and its current item at once, and the DOM focus 150 ms later** (`openSubMenu(row, { deferFocus: true })` from ArrowRight and Enter, `SUB_MENU_FOCUS_DELAY`). Measured with VoiceOver in WebKit: with the focus moved in the task that built the submenu (and at 50 ms), it announced the parent item's expanded state and never the submenu's first item; at 150 ms it read "Top, menu item, 1 of 5, menu Borders" every time. Delaying the parent's `aria-expanded` instead did not help. The current item is marked (`data-ht-active`) and the keys run in the submenu's context during the delay, so a key pressed meanwhile acts on the submenu, and the timer focuses whatever item is current then. `openSubMenu()` called with no option keeps the synchronous focus. A test of where the focus goes after ArrowRight polls (`toBeFocused()`), never reads `document.activeElement` once. For the delay the parent's item still has the DOM focus, so it carries `data-ht-submenu-focus-pending` (`#markAnchorFocusPending()`, cleared by the timer and by `#returnToParentMenu()`), and `_dropdown-menu.scss` draws no focus mark on it then: without it the parent's item and the submenu's first item were both marked for 150 ms. Pinned by "marks one item while a submenu the keyboard opened waits to take the focus" in `tests/e2e/submenu-hover-delay.spec.ts`, which sends the key and reads the marks in one task.
- **The label's `div` (`ht-menu__label`) is `role="presentation"` while `ariaTags` is on.** WebKit exposed the plain `div` as a group, so VoiceOver read every item as "menu item, group". Measured with VoiceOver: with the role, and with no `div` at all, it reads "menu item". The `div` stays, because custom renderers and stylesheets target it.
- **An item's `aria-label` is the text its label shows, never the raw `name`.** A `name` may hold markup (`<b>Bold</b>`), which an `aria-label` would carry as literal tags; the renderer reads the wrapper's text after `fastInnerHTML` and before the check mark goes in. An explicit `ariaLabel` of a checkable item still wins. A custom `renderer` item keeps its `name` as the name, so a renderer that shows other text leaves a name and label mismatch (axe `label-content-name-mismatch`) that only its author can fix. Pinned by `menu/__tests__/menuItemRenderer.unit.js`.
- **A menu is named through the `ariaLabel` option** (a string, or a function called on each open so the name follows the language). ContextMenu and DropdownMenu pass `CONTEXTMENU_LABEL` and `DROPDOWNMENU_LABEL`; a submenu is named by the item that opens it. The name is the text the item's element shows (`textContent`), not the item's `name`: a `name` may hold markup, which is rendered through `fastInnerHTML`, and the raw string would be announced with its tags. With no name the menu writes no `aria-label`, so a caller that labels the container itself keeps its label (the sheets bar menus do).

Pinned by `menu/__tests__/menuItemRenderer.unit.js`, `menu/__tests__/menuRoles.unit.js`, and `tests/e2e/menu-roles.spec.ts` (keyboard only, every theme).

## Hovering a sub-menu is a timer, and both directions use it

Opening a sub-menu on hover was always debounced 300ms. Closing one was instant, and that asymmetry
was the bug in DEV-66: the sub-menu is drawn beside the parent, so reaching any item except the
first means moving right AND down, across the parent rows below the anchor. Every crossed row hit
the hover handler, which called `openSubMenu(row)` — and that closes every open sub-menu **before**
it checks whether the new row even has one, so the sub-menu died mid-move and nothing replaced it.
Six of the seven alignment options could not be pointed at directly.

Closing now waits the same `SUB_MENU_HOVER_DELAY` (300ms). Five things hold that together, and each
of them has a measured failure behind it.

- **The delay lives in the hover handler (`#onItemPointerEnter()`, the list view's `onPointerEnter`), never
  inside `openSubMenu()`.** `defaultShortcutsList`
  calls `openSubMenu()` directly for ArrowRight and Enter, and the keyboard must stay instant.
- **`mouseleave` on the menu container is the load-bearing cancel, not the arrival at the sub-menu.**
  The sub-menu box is TALLER than the parent menu, so its lower items hang below it over the grid;
  the reported path leaves the menu, crosses ~150px of grid and enters the sub-menu from below. The
  switch armed by the last crossed parent row fires out there, so a fix that only cancels on arrival
  still loses the sub-menu. It is also what cancels a pending *open* when the pointer brushes an
  anchor row and leaves — that debounce was never cancelled at all before.
- **`mouseleave`, never `mouseout`.** `mouseout` fires when moving between rows *inside* the menu,
  which is exactly when the timers must survive. The handler carries the `#suppressHoverSubMenuToggle`
  guard for the same reason the two hover guards do: a scroll that repositions the menu under a
  stationary cursor makes the browser recompute `:hover` and dispatch pointer events with no real
  movement (#12719), and that must not cancel a sub-menu the user is still waiting for.
- **A sub-menu container is a SIBLING of its parent's container in the portal, not a descendant.**
  So the parent's own `mouseleave` already fires when the pointer moves into the sub-menu; a
  `mouseenter` listener on the sub-menu is redundant, and registering one per open leaks an entry on
  the parent's `eventManager` for the life of the menu.
- **"Is this row's sub-menu open" is asked of the sub-menu, never of a remembered row index.**
  Escape and ArrowLeft call `close()` on the *sub-menu itself*, never the parent's
  `closeSubMenu()`, so the entry in `subMenus` outlives the closing — by design; the next
  `openSubMenu()` is what destroys it. A remembered index therefore goes on naming a row whose
  sub-menu is already gone, the handler's "already open on this row" branch returns early forever,
  and **the anchor row stops responding to the mouse for the life of the menu**. The old code
  self-healed by accident, because its unconditional `openSubMenu()` cleared the stale entry on the
  way through. `#isSubMenuOpenAtRow()` reads `subMenus[key]?.isOpened()` instead, which is false
  after such a close, so the hover falls through to the switch and reopens.
  `isAllSubMenusClosed()` asks the same question of every entry (`isOpened()`), so a stale entry does not keep
  `onDocumentMouseDown` from closing the menu on a press outside it, nor the focus and click listeners from giving
  the open menu its keys back (pinned by `menu/__tests__/keyboardOwnership.unit.js`).
  Do **not** "fix" this by deleting the entry in an `afterClose` hook: nothing else destroys that
  sub-menu, so its `eventManager` listeners leak and `test/e2e/MemoryLeakTest.js` goes red with a
  non-zero listener count — measured, 24 of them.

- **`closeAllSubMenus()` clears both hover timers too.** A switch armed under 300ms before a Tab into the sections, a scroll of a capped menu, or `close()` would otherwise reopen a submenu after the keyboard or the rows moved on.

- **`openSubMenu()` clears both hover timers on the way in.** Opening settles what they were still
  deciding, so neither may outlive it. The case that bites is the keyboard: hovering moves the page
  cursor but never the menu selection, so the pointer can rest on one row while ArrowRight or Enter
  opens the selected row's sub-menu. The route is real — open with ArrowRight, close with ArrowLeft
  (focus returns to the parent, and the `subMenus` entry stays), rest the pointer on another row
  so a switch is armed, then press ArrowRight again. Without the clear, that switch fires 300ms
  later and tears down what the key just opened.

- **A sub-menu a hover opens takes neither the focus nor the keys** (`openSubMenu(row, { focus: false })` from both
  hover timers; `#focusOnOpen` makes `open()` skip `focus()` and the shortcut context). A screen reader can move the
  mouse pointer after its cursor (VoiceOver does, measured with trusted `mouseover` events on every item it reached),
  so the pointer lands on each item the keyboard reaches. When the hover-opened sub-menu took the focus, a keyboard
  user who reached "Alignment" was pulled into its container, and ArrowLeft and Escape reopened it at once under the
  resting pointer. Now the focus stays on the item, and the sub-menu is shown with `aria-expanded="true"`. ArrowRight
  and Enter enter it through `openSubMenu(row)`, which reuses the open sub-menu instead of building it again: built
  again, the focus moved to a node VoiceOver had not seen, and it announced the parent item. Escape on the parent
  closes an open sub-menu first and the menu on the next press, asked of the sub-menus themselves (`isOpened()`),
  because one closed from inside keeps its `subMenus` entry. Pinned by
  `tests/e2e/submenu-hover-delay.spec.ts` ("a submenu a hover opens leaves the keyboard on its parent") and
  `tests/e2e/filters-menu-focus-order.spec.ts`.

- **The keys reach a sub-menu a hover opened, and walk away from it.** ArrowRight with no current item (the pointer opened the menu) enters the sub-menu a hover opened (`defaultShortcutsList.ts`, through `getItemPositionByKey()`). A key that makes another item current closes it (`#setCurrentItem()`), so the highlight and the open sub-menu never belong to two different items. Pinned by `tests/e2e/submenu-hover-delay.spec.ts` ("enters the submenu a hover opened on ArrowRight…", "closes the submenu a hover opened when the keys move…").
- **A click on an item that opens a sub-menu opens it at once and gives it the keys** (`#onItemRelease()` calls `openSubMenu(row, { deferFocus: true })`, the path Enter takes). A click is an activation, a hover is not. Without it the sub-menu opened only when the hover timer fired, took no keys, and the arrow keys after the click walked the parent menu while the sub-menu stayed open beside it; 19.x gave a clicked sub-menu the keys, and the visual specs of the open Alignment sub-menu click and then press ArrowDown. A sub-menu a hover opened first is reused, not built again. Pinned by `tests/e2e/submenu-hover-delay.spec.ts` ("gives the submenu the keys when its item is clicked").

Resting on a plain row for longer than the delay still closes the sub-menu — the delay is a delay,
not a block. Coverage is `tests/e2e/submenu-hover-delay.spec.ts`; it must move the pointer with
`steps` and settle past 300ms before asserting survival, or it passes on a build with the cancels
removed. The legacy Jasmine suite dispatches one synthetic `mouseover` per element and cannot
express a pointer path at all.

## `isOpened()` means "can be driven", `isClosed()` means "nothing in play" — they are not opposites

`Menu` walks one lifecycle, held in `#lifecycle`: `closed` → `opening` → `opened` → `closing` →
`closed`. Two questions sit on top of it, and while the menu is opening or closing **both are false**:

| Question | True when | Ask it before |
|---|---|---|
| `isOpened()` | the menu is fully built — its list, navigator, keyboard controller and focus scope all exist — and `close()` has not started | driving the menu: `close()`, `focus()`, `executeCommand()`, a navigator or shortcut call |
| `isClosed()` | nothing of the menu is in play at all | starting another menu: the plugins' `open()` guards, `DropdownMenu#executeCommand`'s item rebuild |

The window between them is the point. Building the menu paints its items, and painting calls each
item's `name()`, `disabled()`, `checked()` and `ariaLabel()` — public, documented callbacks — so
application code runs while the menu is half built.

`isOpened()` used to be `this.hotMenu !== null` (the 19.x menu grid), and `open()` assigned `hotMenu`
before it built the grid, so it said "open" through that whole window. That was DEV-41, and it was page-wide rather than
menu-wide: one throw from `name()` left the menu "open" for good; `onDocumentMouseDown`, bound to
`document`, sent **every click anywhere** into `close()` on a menu with no navigator;
`DropdownMenu#open()` early-returned forever; and `hot.destroy()` threw too, which skipped
`eventManager.destroy()` and leaked the document listener past an SPA route change — which is why it
read as flaky. A throw is only one way in. A callback that asks `isOpened()`, calls `close()`, or
calls `open()` again reached the same half-built menu without throwing.

Rules for anyone touching this:

- **Never derive "open" from a field such as `#list`.** It is assigned partway through `opening`
  (`#buildList()`) and cleared partway through `closing`. Deriving it from `hotMenu`, which behaved
  the same way, was the whole bug.
- **Pick the question by what you are about to do.** Driving the menu → `isOpened()`. Starting one →
  `isClosed()`. A plugin's `open()` guard that asked `isOpened()` would let a nested `open()` from an
  item callback announce the menu a second time — the 19.x code early-returned there only because
  `hotMenu` happened to be set already. The keyboard `runOnlyIf` guards still ask `!isOpened()`: a
  key event cannot land mid-transition, so both answers are equal there.
- **The reset is structural — keep it that way.** `open()` sets `opening` and runs `#open()` inside a
  `finally` that returns the menu to `closed` unless `#open()` reached its single commit point.
  Do not move the commit point, and do not add a second place that sets `opened`.
- **An application error during teardown propagates, and the menu's own state still resets.**
  `close()` tears down inside a `try` and resets in the `finally`; `destroy()` releases the theme
  hook, the event manager and the container in its own `finally`. Every teardown line runs
  application code — clearing the navigator runs the menu's selection hooks, a section's cleanup is
  the owner's code, `afterClose` reaches the plugins' `after*Hide` — and when that code throws, the
  error reaches the caller, exactly as it does everywhere else in the grid (`runHooks` has no
  `try` anywhere, and `hot.destroy()` stops at the first plugin that throws). What the menu
  guarantees is narrower and is the DEV-41 fix itself: it is never left mid-transition. An earlier
  round wrapped every teardown step, and every caller, so that no step could be skipped; each
  rethrow then made the next caller up the stack look unguarded, which is how the wrapping spread
  to `destroy()`, `disablePlugin()` and `updatePlugin()` in three plugins. Do not reintroduce that.
  A resource a throw can strand is best handled by making the next `open()` cope: `#resetToClosed()`
  empties the container, so a list whose `destroy()` never ran cannot leave DOM for the next open to
  build on top of.
- **Re-entry is a no-op in both transitions.** `open()` does nothing unless `isClosed()`, and
  `close()` does nothing unless `isOpened()`. So a `close()` from an item callback mid-build is
  ignored and the open in progress wins — tearing the menu down under its own build is what
  broke the page before — and a `close()` or `open()` re-entered from a teardown hook does nothing.
- **`#rollbackFailedOpen()` is resource cleanup, not the guarantee.** It resets the state first, and
  `#resetToClosed()` must stay throw-free for that to work: it runs outside the `catch`, so a throw
  there skips the release below it AND escapes as the caller's error. That is why its last line
  guards the host with `!this.hot.isDestroyed`. An item callback that calls `hot.destroy()` reaches
  exactly this path — the renderer then reads the destroyed grid and throws — and writing
  `outsideClickDeselects` back to a destroyed host threw on the way out, so the half-built 19.x menu
  grid was never destroyed: **79 document listeners survived the host's teardown** (measured; 0 with
  the guard). Touch the host from a teardown path only behind that check. The rollback then unmounts
  the sections, destroys the half-built list and fires `afterClose`, all inside its one `catch`. It
  still releases what `#open()` acquired — the list and its listeners, the focus scope, the menu's
  shortcuts, the follower's scroll listeners, the visible container, the HOST grid's
  `outsideClickDeselects` — so mirror every new side effect of `#open()` in it. A miss now leaks
  instead of breaking the page. The scroll listeners were missed exactly this way on the first
  attempt. `open()` rethrows the original error, so the application's own bug still reaches it and
  Sentry — which is why the rollback DROPS its own failures instead of rethrowing them: a section
  cleanup that throws, or a throwing `after*Hide` listener, would otherwise replace the real cause. `openSubMenu()` guards its `subMenu.destroy()` the same way.
- **Anything that mutates the HOST grid belongs inside the guard.** `outsideClickDeselects` is set
  to `false` on `this.hot`; a throw before it is restored pins it off for the life of the page.
- **Acquire nothing above the `try`.** The visible container, the document scroll listeners, the host
  grid's `outsideClickDeselects`, the list, the focus scope and the shortcuts are all taken inside it, because the rollback is
  the only thing that releases them — `close()` bails unless the menu is open. The container is
  still shown only once the item list is settled: above that point `open()` can bail, through the
  empty-items return or a throw from an item's own `hidden()`, and an earlier flip left an empty
  themed box over the page. It must also stay before the list is built, because
  `updateMenuDimensions()` measures the rendered items and a `display: none` container measures as zero.
- **The rollback fires `afterClose` even though `afterOpen` never fired, and marks the menu `closed`
  first.** The callers announce the menu before opening it (`beforeDropdownMenuShow` /
  `beforeContextMenuShow`), so staying silent strands an application that tracks the documented
  before/after pair. Every listener on that hook only restores focus and emits the matching
  `*Hide`, and each finds the menu closed, exactly as after `close()`.
- **No public hook sees a different answer.** `before*Show` runs before `open()` and reads `false`;
  `after*Show` runs after the commit point and reads `true`; `after*Hide` runs after the reset and
  reads `false` — all as before the lifecycle existed. That, plus `Menu` being `@private`, is why
  the lifecycle is not a breaking change. The spec below pins all three.
- **`openSubMenu()` registers into `subMenus` only after `subMenu.open()` returns.** A sub-menu
  that throws while opening is therefore unreachable from `closeAllSubMenus()` and `destroy()`, so
  it is destroyed in a `catch` before the rethrow. Every hover that reaches the row tries again, and
  without that `catch` each attempt leaks another set of the sub-menu's document listeners. It is
  the listeners that pile up, not containers: `createContainer()` finds an existing sub-menu
  container by its `...Sub_<name>` class and reuses it. That `<name>` is the item's display LABEL
  with every character outside A-Z, a-z, and 0-9 turned into `_`, so it changes with the language:
  under `ar-AR` the Alignment submenu's class is all underscores and `.htContextMenuSub_Alignment`
  matches nothing. A test that opens a submenu in a translated grid finds it by
  `[class*="htContextMenuSub_"]` (or `htDropdownMenuSub_`), as the RTL menu specs under
  `visual-tests/tests/js-only/` do; the visual suite's `waitFor*SubmenuToAppear()` helpers apply the
  same mapping to the label they are given. `closeSubMenu()` does the parent's
  bookkeeping — the `subMenus` entry, `aria-expanded` — BEFORE destroying the sub-menu, so a
  throwing teardown cannot leave a destroyed menu registered.
- **`destroy()` while `opening` stops the build, through `#isDestroyed`.** `close()` cannot do it —
  it is a no-op mid-build — so `destroy()` marks the menu and `#open()` checks the mark twice: after
  the item list is filtered (nothing acquired yet, so it just returns) and again before the commit
  point (rollback, then return). Without that, a build carried on into a menu that reports itself
  open, holds the keyboard, and keeps the host grid's `outsideClickDeselects` switched
  off, with nothing left that could close it. Both halves are reachable from application code that
  is doing nothing exotic: an item's `hidden()` or `name()` calling `updateSettings()` or
  `disablePlugin()` on the plugin being painted. A `hot.destroy()` from an item callback is the one
  case that cleaned itself up before the mark existed, and only by accident: the renderer reads the
  destroyed host grid's settings, that throws, and the rollback runs. `destroy()` fires `afterClose`
  itself when it finds the menu `opening`, because the rollback that ends that build fires into the
  list `clearLocalHooks()` has already emptied — without it the callers keep their `before*Show`
  with no hide hook to match, exactly what the rollback's own hook call exists to prevent.
- **Every `Menu` adds an `afterSetTheme` hook to the HOST grid, and `destroy()` takes it off again.**
  A sub-menu is built and destroyed on every hover, so a missed `removeHook` collects one dead menu
  per hover for the grid's lifetime. `Handsontable._getListenersCounter()` cannot see it — grid
  hooks are not DOM listeners — so the spec counts the hook list instead.

Coverage is `tests/e2e/menu-open-failure.spec.ts`: the throw path, and — for both plugins — a probe
that fails if `isOpened()` ever reports a menu without a navigator, a `close()` and a nested `open()`
fired mid-build, the three public hooks, a throwing hide listener during the rollback, a throwing
sub-menu item, and a throwing sub-menu teardown (the fixture makes the sub-menu's
`closeAllSubMenus()` throw once). It also covers, for both plugins: a settings change from an item's
`name()` and from its `hidden()`, a `close()` that was ignored mid-build followed by a command, and
the `afterSetTheme` hook a sub-menu adds to the host grid. The
sub-menu teardown test pins the contract above — the error reaches the page, and the menu is still
closed with an empty container that the next open builds into.
Every "no page error" read there goes through the page object's `settle()` first: a web-first poll
cannot prove a negative, because `expect.poll(...).toEqual([])` passes on its first read and waits
for nothing. Note what that spec cannot do by watching for errors:
a leaked `mousedown` listener early-returns once the menu reports itself closed, so "no page error"
is green whether or not the listener is still attached. The leak assertion reads
`Handsontable._getListenersCounter()` instead (`handsontable/src/index.ts`, exposed for the
memory-leak tests). Any new assertion there needs the same care.

## Closing a menu returns the browser focus to the grid, and the owner does it (DEV-3604)

`close()` destroys the list and empties the container, together with the `li` that held the browser focus, and the browser drops the focus to `document.body`. (Until 20.0 it destroyed the menu grid and its focused cell, with the same result.) `hot.listen()` only sets the keyboard flag, so it does not help: a screen reader announced the page after Escape, and a keyboard user lost their place until the next key.

- **The owner of the top-level menu refocuses, not `Menu`.** `ContextMenu` and `DropdownMenu` call `returnFocusToGrid(this.hot)` (`menu/utils.ts`) in their `afterClose` listener, after `hot.listen()` and **before** the `afterContextMenuHide` or `afterDropdownMenuHide` hook, so a listener of that hook reads `document.activeElement` as the cell, not the body. A listener that moves the focus elsewhere wins either way, because the helper never takes the focus from a real element. `Menu` has other owners with other return targets: the filters select (a menu inside the column menu) and the sheets bar (its anchor tab or button, restored by its own `afterClose` listener). Never make `Menu#close()` focus the host grid.
- **The helper moves the focus only when it fell to the document or sits on the closed menu's container.** A menu opened with the mouse leaves the focus on its container (`div.ht-menu`), not on a cell, and that container is hidden and emptied on close but stays in the document, so the owner passes `this.menu?.container` and a focus inside it counts as fallen. Otherwise, if the active element is `document.body`, it calls `getFocusManager().focusOnHighlightedCell()`. A command or a click that put the focus on a real element (the comment editor's textarea, a field outside the grid) is never overridden. An outside click needs no special case: the browser applies the click's own focus change after the `mousedown` that closed the menu. It also does nothing for a grid that is being destroyed (`isDestroyed` turns true only at the end of `destroy()`, so the helper also checks that the root element is still connected) and for a menu closed while its highlighted cell is not rendered: it then leaves the focus on the document, because `focusOnHighlightedCell()` without a cell waits for the next `afterScroll` and does not re-check the active element, so a click on an outside field made in between would lose the focus once the cell scrolls back.
- **A sub-menu hands the focus to its anchor item, and makes it current.** `Menu#returnToParentMenu()` calls the parent's `listen()` and then makes the anchor `li` the current item through the parent's navigator, which focuses and marks it (`data-ht-active`), unless a command moved the focus to an element outside the sub-menu, so ArrowLeft and Escape on a sub-menu leave the focus on the anchor item, and the next Escape closes the parent. Without it, ArrowLeft dropped the focus to the document while the parent menu stayed open. A bare `focus()` was not enough: a submenu a hover opened while no item was current left the anchor focused with no mark, because the styles draw it for `[data-ht-active]` only (pinned by `menu/__tests__/menuRoles.unit.js`).
- **The focus follows the selection, not the opener.** Opening the column menu selects the whole column, so the highlighted cell after Escape is the first cell of that column (or its header, on a grid with `navigableHeaders`), not the cell the shortcut was pressed on. The keyboard walker expects exactly that on the column menu pages (`escapeExpectedCell()` in `tests/lib/keyboard-walker.mjs`), and the opener on every other popup.
- Covered by `tests/e2e/menu-focus-return.spec.ts`.

## Tab from the menu must mark Tab navigation (DEV-102)

`menu/defaultShortcutsList.ts` handles Tab / Shift+Tab by calling `hot.selection.transformStart`
with the same `(0, ±1)` delta as an arrow key, then closing the menu. MergeCells snaps a non-Tab
horizontal `transformStart` to the merge's top row, so this path has to call
`selection.markTabNavigation()` (and `markEndSource()` after the transform) or Tab from an open
menu would leave a merged cell on the top row instead of the row it cycles along. It does not go
through `inlineStart`/`inlineEnd`, so the grid Tab commands cannot cover it. Pinned by
`tests/e2e/merge-cells-horizontal-exit.spec.ts`.

## `checkSelectionConsistency()` abandoned the search after the FIRST empty range (FIXED, DEV-136)

`arrayEach()` stops iterating the moment a callback returns exactly `false`. The per-range callback
used to `return result` — `false` while nothing had matched yet — so a range with no match stopped
the whole walk right there, and a match sitting in a LATER range (a multi-layer selection, e.g. a
Ctrl+click adding a second block) was never found. `predefinedItems/readOnly.ts` and `plugins/comments/contextMenuItem/readOnlyComment.ts` (relative to `src/`) both decide
their toggle from this helper, so a selection shaped that way toggled the wrong way — and, since
DEV-136, corrupted the read-only toggle's undo snapshot too (its "no match found" fast path trusts
this helper's `false` to mean every visited cell was proven writable, which a truncated search cannot
guarantee). Fixed by returning `!result` instead: continue while no match has been found yet, stop
once it has. Pinned by `__tests__/utils.unit.js`.

## The positioner clamps to the viewport AFTER it picks a side (DEV-3623)

**The arithmetic below lives in the placement engine now.** `Positioner` is an adapter: it reads the
DOM, calls the engine (`../ui/popup/placement/compute.ts`), and writes `style.top` and `style.left`, in
the order it always did: the top first, then the clamp, then the inline side and its clamp, reading the
viewport again before each (a menu that is not placed yet can give the document scrollbars, which narrow
the viewport; `../ui/AGENTS.md` has the measurement). Its public methods and the `Cursor` class keep their
names (both are reachable through the legacy paths under `plugins/contextMenu/menu/`), but `Positioner`
no longer uses `Cursor`: the engine reads the point itself. One thing differs for a caller that places
with a stale style: when a computed position is not a number (a parent menu with no computed border),
nothing is written, where the old clamp could still move the value a previous placement left. What this section says about the order (pick a side, then clamp) and
about the frames still holds, for the engine's functions of the same names in spirit: `pickInlineSide()`,
`clampTopToViewport()`, `clampLeftToViewport()`. Change a rule there, and prove it with the fixture
replay and `utils/ui/popup/placement/__tests__/menuPositioner.unit.ts`.

`Positioner` chooses a side from the room around the cursor: below or above it (`Cursor#fitsBelow()`,
`fitsAbove()`), then to the right or left (`fitsOnRight()`, `fitsOnLeft()`, mirrored in RTL). When the
first side does not fit, it falls back to the other. It never asked whether the fallback fits, so a menu
that fits on neither side of its point went past the viewport's edge. A 218px column dropdown on a 390px
phone started 26px left of the screen, and its first controls were clipped (issue #14048, reported on
16.2.0 and still present in 18.1.2). A 372px context menu on a 390px-tall window opened below its point
and ran 105px past the bottom. `#clampHorizontally()` and `#clampVertically()` now run last and hold
`style.left` and `style.top` inside the viewport.

- **Clamp, never add a predicate.** The `fits*` checks do not describe the placement they gate.
  `fitsOnLeft()` ignores `#offset.left`, which the dropdown sets to the button width. `fitsOnRight()`
  always adds `cellWidth`, while `setPositionOnRightOfCursor()` adds it for submenus only. Another
  predicate inherits the same drift. The clamps read what the `setPositionOn*()` methods wrote, so they
  hold whatever those did.
- **The edges are in the frame `style.left` and `style.top` are written in: the window's page
  coordinates.** Horizontally they are the window's `scrollX`, and that offset plus
  `documentElement.clientWidth`. Vertically they are `scrollY`, and that offset plus
  `documentElement.clientHeight`. Both client sizes leave the scrollbar out. `innerHeight`, which
  `fitsBelow()` uses to pick the side, counts a horizontal scrollbar, so a menu pinned to the bottom with
  it would end under the bar on a classic-scrollbar platform (headless Chromium hides scrollbars, so no
  spec shows it). A clamp against `0` passes at rest and
  breaks on a scrolled window. In an RTL document `scrollX` is `0` at rest and goes negative as the
  window scrolls toward the inline end. The positioner computes and clamps in page coordinates, and writes
  `style.left` and `style.top` relative to the container's containing block: `updatePosition()` reads the
  container's box, adds the window's scroll, subtracts the container's own margins and the pixel position
  it holds, and keeps that point as the origin every write subtracts (`#readOrigin()`, `#writeLeft()`,
  `#writeTop()`). Only a container with no pixel position yet is moved to `0px, 0px` first. Do not probe a
  placed menu that way: the scroll is read before the origin, and a menu that makes the page scrollable
  can clamp the window's scroll when it jumps to `0, 0`, which shifts the origin by the clamp. The
  horizontal origin is counted from the viewport box less that same scroll, never from `ViewportBox#originX`:
  the cursor becomes a page coordinate with that scroll, and the two must match, or a transformed root
  element moves the menu by its offset (`tests/e2e/popup-viewport-gutter.spec.ts`). With the default portal on the body the origin is `0, 0`. A custom `uiContainer` inside a
  positioned, transformed or scrolled ancestor gets that ancestor's padding box as the origin, so the menu
  still lands at the page coordinate. A scaled transform is not handled. `getDocumentOffsetByElement()`
  does the same job across frames: it sums every frame's box and border between the grid's window and the
  menu's, so a grid two frames deep or in a bordered frame opens its menu against its anchor
  (`tests/e2e/menu-ui-container-placement.spec.ts`). The walk goes through `getFrameElement()`, which
  tests the frame element by its node name, never with `instanceof`: an iframe one document created and
  another holds keeps the first document's prototype (the legacy `contextMenu/__tests__/positioning.spec.js`
  builds its inner frame that way), and a realm check stopped the walk at it. **An anchor rect a caller
  hands `setPosition()` through its provider is in the menu document's viewport too**, never the grid's:
  scroll follow (`#captureScrollFollowBaseline()`, `#followAnchor()`) and the re-placement (`#placeAgain()`)
  compare it with `this.container.getBoundingClientRect()`. The callers measure through
  `getRectInViewportOf(anchor, menu.container)`, which adds the frame offset read on that call: a box that
  holds both the grid's frame and the `uiContainer` scrolls the frame in the menu's viewport while the cell
  stays put in its own, and a provider returning the raw cell rect cancelled that scroll (the menu stayed
  40px off its anchor after a 40px scroll). A submenu's anchor and the Filters select are already in the
  menu's document, so their providers stay as they are.
- **A menu larger than the viewport keeps the edge the window cannot scroll to.** That is the top edge,
  and the left edge in an LTR document or the right edge in an RTL one, so the menu overflows the way the
  page can still scroll. The edge comes from the DOCUMENT's computed `direction`, not from the menu's
  `dir`, which follows the grid: an RTL grid in an LTR page keeps its left edge, because an LTR page has
  no negative `scrollX` to reach a strip cut off on the left. `clampIntoRange()` takes the edge to keep
  as `preferMin`, and an RTL document passes it `false`, so do not merge the two directions.
- **`keepInViewport: true` reaches it, and so does the vertical-only mode.** A menu with
  `keepInViewport: false` and `scrollInViewport: true` takes the other branch of `updatePosition()`
  and then runs only this clamp (no flip, no horizontal fit). No menu sets that pair since 20.0: the Filters
  condition list, its one user, is a list select that places itself through `new Positioner(false, true)`. The menus that do reach it are the context menu, the dropdown
  menu, their submenus, and the sheets bar menus. The sheets bar already lifts its upward menu by hand
  and pins it to the top in a squeeze, which the clamp agrees with.
- **It moves a menu only when the menu would leave the viewport**, so every placement that was inside
  it stays where it was. A menu that fits neither below nor above its point now covers the point
  instead of leaving the screen, and a submenu that fits on neither side of its parent overlaps the
  parent menu. The legacy specs that pinned such a menu outside the viewport changed with it: the RTL
  dropdown keyboard specs (the last column's button at x = -27) and the RTL `open()` specs of both menus
  expect the viewport's left edge, and the iframe context menu spec gives its outer frame room for the
  whole menu. Several of these pass on `main` and fail on `horizon`, whose menus are wider and taller
  and whose grid overflows the page by more, so run a spec of this kind on all three themes
  (`npm run test:e2e -- --theme=horizon`).
- **Pinned by** `menu/__tests__/positioner.unit.ts` (both axes and directions, a menu larger than the
  viewport, and scroll offsets) and `tests/e2e/menu-viewport-clamp.spec.ts` (the issue's menus on a 320px
  viewport, a short viewport, a window scrolled on both axes in both document directions with the grid inset
  from the viewport's edge, and a submenu).

## On a touch device a menu taller than the viewport is capped and scrolls in itself (DEV-996)

**Since 20.0 no menu sets `scrollInViewport`.** The Filters condition list, the option's one user, is a list
select of the shared UI layer now: it places itself through `new Positioner(false, true)` and caps its own popup
(`../../plugins/filters/AGENTS.md`). The option and the vertical-only mode stay, and what this section says about
the Filters list describes that mode, not a `Menu`.

The clamp above keeps the menu's top edge visible, but a menu taller than the viewport still ran past its bottom edge, and nothing inside it could scroll: in 19.x `updateMenuDimensions()` sized the menu grid's holder to the summed row heights, and the holder was `overflow: visible`. Only a window scroll reached the lower items, which a page that does not scroll (an app shell, a frame sized to its content) never offers. On a phone held sideways that is every filter menu.

`#capHeightToViewport()` (called by `updateMenuDimensions()`) caps the list (`ul.ht-menu__list`) with `max-height` at `documentElement.clientHeight` minus the chrome around it, and gives it `overflow-y: auto`, `overflow-x: hidden` and `overscroll-behavior: contain`. A menu with sections caps the container instead ("Sections" below). Rules to keep:

- **Only a touch device is capped (`isMobileOrIpadOS()`), plus a menu that opts in with `scrollInViewport` (below).** A desktop browser keeps the old behavior for every other menu: the window scrolls to the rest of a tall menu, and the keyboard shortcuts of both menus depend on it. Fourteen legacy specs pin it (`contextMenu` and `dropdownMenu` `keyboardShortcuts`: PageUp, PageDown, Home and ArrowDown on 200-item menus, and Ctrl+Enter placement), and the cap broke each of them when it was applied everywhere. Widening the cap to desktop is a visible change of how a very tall menu behaves, not a bug fix.
- **The list draws every item**, so its `scrollHeight` is the full content height the cap is compared with, and a capped list's scroll range covers every item. Do not window the list without changing that measure.
- **`updateMenuDimensions()` runs more than once per open.** The first call is in `onAfterInit()`, at the end of `#buildList()`, before `setPosition()`. The Filters plugin calls it again after the dropdown shows (`#onAfterDropdownMenuShow`) and on every condition change, so the content can grow or shrink after the menu was placed. Each call starts by dropping the previous cap (the height, and the overflow styles of a menu that WAS capped), so a menu that fits again carries no cap style. When the cap changed and the menu is already placed, the menu is placed again from its last `setPosition()` (`#lastPosition`, through `#placeAgain()`), because the vertical clamp keeps the top edge and a menu that grew would otherwise run past the bottom. A menu whose cap did not change is not moved. Both fields reset in `#resetToClosed()`. **The replay moves a literal position by the distance its anchor travelled** (the anchor's rectangle is recorded with the arguments): a literal is viewport-relative and `Cursor` adds the window's scroll offset when it reads one, so replaying it unchanged after the window scrolled put the menu that many pixels below its anchor. An event is read at its `clientX` and `clientY`, viewport-relative too, so the replay turns it into a literal (the point, and its target's size) and moves it the same way; with no anchor to measure (an event or a literal passed without a provider, or an anchor that is gone), it moves the point by the distance the window scrolled since, which keeps the menu where it was on the page (`LastMenuPosition.scroll`). Replaying an event as is put the menu one window scroll off.
- **A menu that fits gets no cap style.** The reset runs only for a menu that was capped (`#cappedHolderHeight`), and clears the inline styles the cap wrote, so a stylesheet cap (the sheets bar's `max-height` on its list) is left alone. A viewport that reports `clientHeight` 0 (a hidden frame) skips the cap.
- **A `keepInViewport` menu is capped on a touch device; a menu with `scrollInViewport` is capped on every device.** The Filters condition list (`keepInViewport: false`) opened under its select until 20.0, and a viewport-sized cap alone would still leave its end outside, because nothing moves its top. Its menu therefore set the internal option `scrollInViewport: true` (DEV-3994); since 20.0 the list is a list select that caps its own popup, and no menu sets the option: the cap applies on desktop too, and `Positioner` gets a vertical-only mode (`keepVerticallyInViewport`) that keeps the below-and-right placement and then runs `#clampVertically()`. A list that fits the viewport shifts up to end inside it and carries no cap style; a taller one is capped and scrolls in itself. **Do not give that menu `keepInViewport: true` instead:** that also turns on flip-above and the horizontal fit test, whose `Cursor#fitsOnRight` adds the select's width to the menu's, so a list under a select in the last column would open to the left of the select, and the RTL offset in `select.ts` runs through the same path. The context, dropdown and sheets bar menus never set the option, so the legacy keyboard specs above stay out of reach. The move happens once, when the list opens: scroll-follow keeps the offset it measured after the clamp and does not run the clamp or the cap again, and the placement is replayed only when the cap changes. On a touch device the list is moved and capped as well (it was neither before). Pinned by `tests/e2e/filters-condition-list-viewport.spec.ts` (desktop, `?page=locked`, wheel and keyboard reach the last item).
- **The chrome is measured, never hard-coded** (`container.offsetHeight` minus the list's `offsetHeight`), because border and padding are theme tokens.
- **The list is widened by its scrollbar** (`offsetWidth - clientWidth`) so a classic scrollbar does not clip the items' right edge. Overlay scrollbars (iOS, macOS) measure 0.
- **A swipe on the capped menu scrolls it and runs no item** (the spec's swipe case). `onDocumentScroll` ignores scrolls inside `.ht-menu`, so scrolling inside the menu neither repositions nor closes it. An item that becomes current below the fold (the keyboard) is scrolled into view by `#revealCurrentItem()`. **Two exceptions to "ignores scrolls inside the menu":** a scroll of a menu's own list closes that menu's open submenus (the items move under a submenu that would stay where it was), and the capped list carries `overscroll-behavior: contain`, so a swipe that reaches the end of the menu is not handed on to a scrollable page, which would move the open menu off its anchor.
- **The cap is measured against the layout viewport** (`documentElement.clientHeight`, the same measure as the positioner), so the iOS soft keyboard does not shrink it, and a menu left open across an orientation change or a window resize keeps the height it opened with.

Pinned by `tests/e2e/menu-viewport-cap.spec.ts`, which runs as an iPhone on a `?page=locked` fixture: a fixed, clipping `body` that nothing scrolls, not even `scrollIntoView()`, which still moves an `overflow: hidden` window. On a scrollable page a tall menu is reached by scrolling the window, so the cap tests would pass without the cap. The tests size the viewport from the measured menu, because a menu's height is a theme token. The page object's `refreshMenuDimensions()` stands in for the Filters plugin's second measurement, and `selectFilterCondition()` runs the real chain from the condition select's `select` hook (the list has its own spec and page object, `filters-condition-list-viewport.spec.ts`). The sheets bar's `max-height` case has no spec.

## An open menu follows its anchor through the popup follower

`Menu` keeps an open menu at its anchor through `createPopupFollower()` (`../ui/popup/follower.ts`), the follower every popup around the grid shares. The menu asks for its own sources: a capture-phase `scroll` listener on the grid's document and on the document of every parent frame (`frames: 'ancestors'`), and on every shadow root around the grid and around each of those frames' `<iframe>` elements (a `scroll` does not leave a shadow root), every scroll reported to `onDocumentScroll`, also one inside the grid (`scrollInsideGrid: 'report'`), and **no resize listener**. `open()` starts the follower and `#resetToClosed()` stops it, so the listeners fire in menu open order (a menu anchored inside another menu moves after its anchor). `onDocumentScroll` keeps the menu's own rules: a scroll inside `.ht-menu` is ignored (its own list closes its submenus), a scroll inside the grid closes the menu unless it has an anchor rect provider, a scroll of the page itself (a document target) is ignored, because the menu's page coordinates already track it, and a scroll of any other element moves it by the distance its anchor moved. **A top-level menu still follows a resize or a page scroll that moves the grid on the page**: the anchor observer on the grid's root (`onAnchorMove`, `../ui/AGENTS.md`) sees the root move and calls `onAnchorMoved()`. So a window resize that moves the grid (an RTL page, a centered box) moves an open menu with it, and a scroll of the window under a grid in a `position: fixed` box keeps the menu at the grid, where 19.0 left it in both cases. A resize or a page scroll that leaves the grid where it was on the page moves nothing. Pinned by the resize and fixed-box cases of `tests/e2e/popup-follow-reflow.spec.ts`. Two cases do not follow. **A top-level menu opened at a point with no anchor rect provider stays where it was put** (`onAnchorMoved()` returns): an `open()` through the API with a literal, or with an event from outside the grid, names a point of the page, not a cell, and 19.0 left it there. Its submenus and a menu anchored in it stay with it. **A menu whose grid has no layout box closes** (`isVisible()`, so a grid detached from the document or under `display: none`, such as a closed tab or accordion panel): its cells then measure as empty boxes at the page's corner, and the follower cannot re-arm on a box with no area, so a menu moved there would never come back. Pinned by `menu/__tests__/anchorFollow.unit.js`.

**A menu anchored inside another menu watches no reflow of its own** (the internal `anchoredInMenu` option, which the Filters condition list set until 20.0). Its anchor is the select in the column menu, and both menus watching the same grid root had their observers deliver in no set order: when the list's ran first it read the select before the column menu moved, and stayed behind. So its follower has no anchor (like a submenu's), the menu registers itself on open in a per-grid set (`OPEN_MENUS_ANCHORED_IN_MENUS`) and leaves it in `#resetToClosed()`, and the top-level menu's `onAnchorMoved()` calls `onAnchorMoved()` of every menu in that set after it moved itself and its submenus. Pinned by `menu/__tests__/anchorFollow.unit.js` and the condition list case of `tests/e2e/popup-follow-reflow.spec.ts`. Since A13 the Filters condition list is no `Menu`: it is a list select that watches its own button (`../ui/AGENTS.md`, `select/`), so no menu sets `anchoredInMenu` today. The option and `OPEN_MENUS_ANCHORED_IN_MENUS` stay for a menu that opens from a control of another menu.

## A press on a focused control the grid built runs no command

In 19.x Walkontable dropped a `mousedown` whose target was the focused element when that element was no
cell (#3555), so a press on a focused control inside a menu row never moved the menu's selection, while
the release still ran the command of the item the keyboard had left highlighted: with the column menu
opened by keyboard, a click on the Filters condition select ran "Clear column" and closed the menu.
`#isPressOnFocusedControl()` keeps the guard on the list: when the focused element carries
`data-hot-input`, the mark of a control the grid built, and holds the event's target, the press does not
make the item current (`#onItemPress()`) and the release runs nothing and closes nothing
(`#onItemRelease()`). A control a custom item renders (`name: '<input>'`) carries no such mark, so a press
on it runs the item's command and closes the menu, as in 19.x. `#onItemRelease()` resets
`#shouldAutoCloseMenu` on every release, so a value left by an earlier one cannot close the menu.
**Since the Filters panel is a section, no control the grid builds sits in a menu item**, so no
in-tree press reaches this guard: a press in the panel is outside the list, whose listeners run the
commands. The guard stays for a control an application marks with `data-hot-input` in an item of its own.
Pinned by `tests/e2e/filters-condition-select.spec.ts` ("a press on the select of a menu opened by keyboard",
and the custom item with an input).

## A tapped menu item runs on `touchend`, and the menu cancels that `touchend`

On a touch screen the release that runs an item's command is the list's `touchend` (`#onItemRelease()`), so the command runs before the
browser synthesizes the tap's compatibility `mousedown`, `mouseup` and `click`. Those events used to
land after the command, on whatever the command had shown: the sheets bar's Rename opens an input,
the compat `mousedown` focused the menu's current item (in 19.x its `td.current`), the input blurred, the blur committed an
empty rename and the repaint removed the input. `Menu#endTapBeforeCommand()` therefore calls
`preventDefault()` on a cancelable touch `touchend` before `executeCommand()`, which tells the
browser to send none of them. A command never needs them: it ran already. Keep it before the
command, because a command that throws must not leave the compat events armed. **Only an item that
runs a command and closes the menu is ended this way** (`#shouldAutoCloseMenu`, the negation of
`isCommandPassive()`). A passive item needs the tap's mouse events: an `isCommand: false` item may hold
controls that answer the `click` and take the focus from it (the Filters controls did until they became a
section), and a submenu parent opens its submenu from the tap's `mouseover`. Ending every tap broke both on
touch screens: the filter search took no focus, checkboxes and OK did nothing, and no submenu opened. A tap on a link or a form control that an item renderer puts in an item (`TAP_ACTIVATED_CONTROLS`: `a[href]`, `button`, `input`, `select`, `textarea`, `label`) is left alone too: the browser follows the link or toggles the control from the tap's `click`. A test that counts
`click`s after a menu tap reads 0 for the tap (`tests/e2e/touch-tap-to-edit.spec.ts`, #12803);
pinned by `tests/e2e/sheets-bar-touch-menus.spec.ts`, which also taps the Filters controls and a submenu parent.

## Forced colors: the highlighted and the hovered item are an outline (DEV-4003)

Forced colors (a Windows contrast theme) repaints every `background-color` with a system color and
drops `box-shadow`. A menu marked its highlighted item with an inset `box-shadow` and its hovered item
with a background, so in forced colors both looked like every other item.

- **The mark is the `forced-colors-item-mark` mixin** (`src/styles/utils/_mixins.scss`): `outline: 2px
  solid Highlight; outline-offset: -2px` inside `@media (forced-colors: active)`. An outline survives
  there. Do not move the mark to a background: the browser repaints it with the canvas color.
- **Every list of items uses it, on the hover and the highlight rule alike:** the menus
  (`_dropdown-menu.scss`), the `handsontable` editor's list grid (`_dropdown-editor.scss`), the list of the shared UI layer that the autocomplete and dropdown editors use (`ui/_list.scss`), and the
  sheets bar's menus, whose rows are custom-rendered (`_sheets-bar.scss`). A new list that marks an item
  with a shadow or a background includes the mixin next to that rule.
- **An item whose submenu is open stays unmarked**, as outside forced colors, where the inset shadow
  skips `[aria-expanded="true"]` too. The parent row under the pointer is marked by the hover rule; a
  hovered plain item takes the highlight class anyway, so only the submenu parent shows the hover rule
  on its own.

Mask icons in forced colors (the header menu button, the submenu arrow, a checked box's mark) are a
core rule, not a menu one: `handsontable/AGENTS.md`, Accessibility. Both apply in forced colors only, so
the three themes look as before outside it. Pinned by `tests/e2e/forced-colors-icons-menu.spec.ts`,
which compares captures: the computed style keeps the author's value in forced colors and cannot show
the defect.

## Sections: controls beside the items, never inside `role="menu"`

The `sections` option of `Menu` (a function returning `MenuSection[]`, resolved on each `open()`) draws groups of controls below the items, in the same popup. `DropdownMenu` passes the section entries of its public list through it (`../../plugins/dropdownMenu/AGENTS.md`). The code is `menu/sections.ts` and the `#mountSections()` family in `menu/menu.ts`. A menu with no sections renders as the first section of this file says: the container carries `role="menu"`.

- **With sections the roles move.** The container gets `role="group"` with the menu's name (`ariaLabel`), `role="menu"` and `itemsAriaLabel` ("Column actions") go on the `ul.ht-menu__list` (`#getItemsElement()`), and the panel `div.ht-menu__sections` is appended to the container after the list. A panel inside the list would sit inside `role="menu"`, where a `fieldset` is not an allowed child. The state is the `data-ht-sections` attribute on the container, never a class.
- **The menu box moves to the container.** The theme draws the box on `.ht-menu--column > .ht-menu__list`; under `[data-ht-sections]` it is drawn on the container and stripped from the list (border, shadow, padding, outline) in `_dropdown-menu.scss`. The panel takes the width of the items (the list's `offsetWidth`), so a control never widens the menu.
- **A menu with no items and a section hides the items element** (`hidden`, no role) and `focus()` enters the sections.
- **Tab inside the sections is the menu's, never the browser's.** The sections have their own shortcut context (`menu:sections`). Tab and Shift+Tab move the focus through `getTabbableSectionElements()` in document order (a named radio group is one stop) and leave the sections at either end. A Shift+Tab before the first control goes back to the item the keyboard left (`#lastItemRow`, restored with `navigator.setCurrentPage()`), or to the last control in a menu with no items. A row the keyboard cannot stop on (a separator or a disabled item the pointer moved over) selects nothing there, so the first item takes the highlight instead. A Tab past the last control leaves the menu: `closeByTab()` closes it and moves the selection by `tabMoves`, the same call a Tab on an item makes in a menu without sections. Do not turn that into a cycle back to the items: Tab must be able to leave every surface it can enter, and only a modal dialog holds the focus (the `handsontable-a11y` skill). Leaving it to the browser broke on WebKit: Safari's default Tab skips buttons, so a Tab from a field before a button left the menu for the page. Escape closes the menu. The items' Tab enters the sections first (`enterSections()` at the top of the Tab callback in `defaultShortcutsList.ts`).
- **An owner can keep its own controls in the Tab order around the sections.** `setSectionsExitHandler()` is asked before a Tab past either end of the sections leaves them; a handler that moved the focus returns `true`, and the menu then forgets that the keyboard was in the sections. No in-tree owner sets one since the Filters panel became a section itself. `hasFocusableSections()` tells whether there is anything to enter.
- **A Tab from an element that is no Tab stop starts from its place in the document.** The focus can sit on a value of the Filters list, which the arrow keys move in and Tab does not stop at: `#onSectionsTab()` then goes to the first control after that element, or the last one before it.
- **A Tab in a submenu closes it and enters the sections of the root menu** (`defaultShortcutsList.ts` walks `parentMenu`), so the keyboard does not leave the popup from a submenu.
- **The item a Shift+Tab returns to follows the pointer, and only a pointer that moved.** A hover over an item while the keyboard is in the sections makes that item the one the Shift+Tab before the first control returns to (#10603). `#onItemPointerEnter()` only keeps the item (`#rowUnderPointer`); the container's `mousemove` listener promotes it (`#hoveredRowInSections`), because the `mouseover` of a real move comes before its `mousemove`, and a `mouseover` with no move is not the user: WebKit under load dispatched one on the first item with a pointer that never entered the page, and the return then landed on the first item in 1 of 15 runs. Do not read the navigator's page cursor for this, and do not count the `mouseover` alone. The kept row is dropped by a `mouseout` from an item to something that is no item (inside the list or outside the menu) and on close (`#resetToClosed()`), so a move over a part of the list that is no item never promotes a row the pointer left earlier.
- **A section can hide its title and take a class** (`isTitleHidden`, `className` on `MenuSection`): the `legend` stays as the group's name. Only a plugin's section sets them.
- **A press in the sections runs no menu command**: the panel is outside the list, whose `mouseup` and `touchend` listeners run the commands. `focusin` on the panel moves the keyboard there, and `mouseenter` closes an open submenu after `SUB_MENU_HOVER_DELAY`.
- **Every acquisition is released on close and on a failed open.** `#unmountSections()` runs every cleanup a `render()` returned (and the panel's own listener removers), all of them, then rethrows the first error. `close()` catches its error, destroys the list and runs the rest of the teardown and `afterClose`, then rethrows, so a throwing cleanup cannot strand the list or skip the hand-back of the keyboard. `#rollbackFailedOpen()` takes `#mountedSections` BEFORE `#resetToClosed()`, which forgets them, and passes them in: read after the reset, the sections drawn before a `render()` threw never ran their cleanups. `#resetToClosed()` also gives the container back the `role` and the `aria-label` it had before `#mountSections()` wrote the group's (`#containerAriaBeforeSections`). It restores, never removes blindly: with `ariaTags` off the sections write neither, and a container its owner named (the sheets bar menus) keeps that name, also while a menu with no `ariaLabel` of its own shows sections.
- **Who has the keys follows the focus and the selection, never a flag alone.** `focusin` on the panel takes the shortcut context on every event, also while `#keyboardInSections` is already set: the Filters panel may have taken the context in between, and skipping then left Tab to Filters. An item made current while the flag is set (a press on an item, `#setCurrentItem()`) gives the keys back to the items; without it the arrow keys stayed dead after a press on a submenu parent. `focus()` blurs a section control that still holds the focus when the items element cannot take it (`ariaTags: false` gives it no `tabindex`).
- **The touch cap caps the container, not the list** (`#capContainerToViewport()`): capping the list alone counts the sections as the menu's frame and leaves them unscrollable. `max-height` sizes a `content-box` container's content box, so its padding and border are taken from the viewport first, or the box hangs past the bottom edge (18px on `main`).
- Pinned by `menu/__tests__/sections.unit.js`, `../../plugins/dropdownMenu/__tests__/sections.unit.js`, `tests/e2e/dropdown-menu-sections.spec.ts` (Chromium themes and WebKit) and `tests/e2e/dropdown-menu-sections-touch.spec.ts`.

## An item object with a known `key` changes that item

In the array form, `{ key: 'col_left', name: 'Add before' }` used to draw an item that ran nothing: `getItems()` looked the entry up by the object itself, found no known item, and built a bare one from the user's properties. The array branch now looks the entry's `key` up and starts from a COPY of the known item (prototype kept), then merges the user's properties over it, so the callback, `disabled`, `hidden` and a submenu stay unless the entry sets them. The object form of `items` always worked this way. The entry is merged into a copy so the factory's own definition is not rewritten in place. Every build makes a new factory with fresh predefined items, so nothing leaks from one build to the next either way. A key listed twice in one list is still one definition: `setPredefinedItems()` merges entries that share a key, so the later entry's properties reach both rows. A plugin's key (`freeze_column`) resolves through the same path on the second pass, after `setPredefinedItems()` merged the plugin's entry into the first-pass placeholder. This is a behavior change for an array entry that reuses a known key for an unrelated item: it now inherits what it does not set. Pinned by `../../plugins/dropdownMenu/__tests__/sections.unit.js`.
