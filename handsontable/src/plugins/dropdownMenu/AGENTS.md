# DropdownMenu plugin — column header menu

`DropdownMenu` (`'dropdownMenu'`) provides the column-header dropdown menu. It is **built on the shared `Menu` class from `utils/menu`** (the same one `ContextMenu` uses) but configured and triggered independently — do not duplicate that Menu logic here.

## Specifics

- **Trigger**: the column header button (or `Shift+Alt+ArrowDown`). Not right-click — that is `ContextMenu`.
- **Scope**: column-specific operations only (not cells or row headers).
- **Hook prefix**: `beforeDropdownMenu*`, `afterDropdownMenu*`.

## The keyboard-triggered menu positions itself off the button's ICON, and that measurement must read the real element

`registerShortcuts()`'s `Control/Meta`+`Enter` and `Shift`+`Alt/Option`+`ArrowDown` handlers open the menu
anchored to the change-type button's glyph, not its full hit-area box (`#getButtonRect()`). Before icons became
elements that method read `getComputedStyle(button, '::before').width` — sizing itself off the LEGACY
`iconsMap()`-generated pseudo-element rule, entirely separate from the real `<i class="ht-icon
ht-icon-menu">` child `syncIcon(this.hot, button, BUTTON_ICON_CLASS_NAME, 'menu')` already appends. Removing that
generated CSS made `beforeStyle.width` resolve to `auto` (unparseable → `NaN`), which silently tripped the
function's own fallback branch and returned the WHOLE button rect instead of throwing — so the menu still
opened, just several pixels off from where the icon actually is. Nothing but a geometry assertion catches
that class of drift: `#getButtonRect()` now measures the real `.ht-icon` child directly
(`button.querySelector('.ht-icon').getBoundingClientRect()`), falling back to the button's own rect only
when no icon exists at all (an external theme mapping that clears the slot). If this method's fallback ever
fires in a real grid, the icon and the button rect have diverged again — treat that as a bug, not a
tolerance to widen. `__tests__/helpers/helpers.js`'s `getDropdownMenuButtonIconOffset`/
`getDropdownMenuButtonIconWidth` mirror the same fix and must stay in sync with this method's approach.

## The enable-time build is quiet: it never reports an unresolved key

`DropdownMenu` (priority 230) enables before `Filters` (250), and `Filters` registers `afterDropdownMenuDefaultOptions` in its own `enablePlugin()`. The list built inside `DropdownMenu#enablePlugin()` therefore cannot resolve a Filters key, and the unresolved-key warning (`ItemsFactory#getItems()`, second pass) fired once per key of an explicit `dropdownMenu` list that named Filters items, although `filters` was on and the menu rendered every item. `callOnPluginsReady()` does not help: by the time a plugin's `enablePlugin()` runs, every plugin is already marked ready, so the callback runs at once.

- **The enable-time build calls `prepareMenuItems(false)`.** The key is still skipped, because a placeholder would register a dead command under the raw key and make `executeCommand()` think the key is known, but it is not reported. The build made by `open()`, or by `executeCommand()` for a name the executor does not know yet, reports it. So a misspelled key, or a key whose plugin is off, warns on the first open (or that `executeCommand()`), not while the grid is built, and a grid whose menu is never opened never warns. `getItems(pattern, false)` passes a no-op reporter, never `null`: `null` means "first pass" and emits placeholders.
- **Keep the build at enable time, and keep it from running later.** It registers the commands, so `executeCommand()` works before the first open and still refuses a command of a plugin that was turned off. Moving it to `afterInit` runs the public `beforeDropdownMenuSetItems` and `afterDropdownMenuDefaultOptions` listeners passed in the grid settings with no menu open and no selection: those listeners are attached by the init-pass `updateSettings()` after the plugins enable, so the enable-time build never reached them, and one that reads `getSelectedLast()` would throw at init. Removing the build instead makes the first `executeCommand()` rebuild, and a command of a plugin turned off then throws as unknown instead of being refused. `tests/e2e/dropdown-menu-freeze-column.spec.ts` pins both.
- `ContextMenu` never built at enable time, which is why it did not have this bug.

Pinned by `tests/e2e/menu-unresolved-key-warning.spec.ts` and `utils/menu/__tests__/itemsFactory.unit.js`.

## After the menu closes, `#onMenuAfterClose` refocuses the highlighted cell

Opening the column menu selects the whole column, so the focus returns to the first cell of that column, not to the cell the shortcut was pressed on. The refocus runs before `afterDropdownMenuHide`, so a hook listener finds the focus on that cell. Rule and limits: `../../utils/menu/AGENTS.md`, "Closing a menu returns the browser focus to the grid".

## A press on the button blocks the selection's whole scroll, and only for the length of the press

The button opens the menu on `click`, but the `mousedown` before it selects the column, and the column
header scroll strategy then scrolls the grid AND the browser window to the header
(`scrollViewportThenWindow()` in `core/viewportScroll/utils.ts`). `#onBeforeViewportScrollHorizontally`
vetoes the grid step only (issue 10724); the window step (`scrollWindowToCell()`) runs outside that hook. On
a page the window scrolls, a header the viewport cut was scrolled into view before `mouseup`, the button
left the pointer, and the click landed on the header's wrapper, so `#onTableClick` found no button and the
first press opened nothing. `#onAfterSelection` therefore sets `preventScrolling.value` for the selection
that press makes, which skips the scroll strategy entirely. On a window-scrolled grid only the horizontal
cut is reachable: the column headers stick to the top of the viewport.

- **`#isButtonClicked` covers the `mousedown` handling only.** `#onBeforeOnCellMouseDown` sets it for a press
  on the button and clears it for any other; `#onAfterOnCellMouseDown` clears it once the press's selection is
  made. A drag that starts on the button therefore extends the selection and scrolls as usual.
- **The clear runs last among the `afterOnCellMouseDown` listeners (`PRESS_END_ORDER_INDEX`).** The press's
  selection is not always made before that hook: NestedHeaders selects the columns under a header in its own
  `afterOnCellMouseDown`, and DropdownMenu (priority 230) registers before it, so a clear with the default order
  index ran first and a window-cut header under a nested group still scrolled and missed the click. A
  `mouseup` listener on `rootDocument` (`#onDocumentMouseUp`, `registerEvents()`) and `disablePlugin()`
  clear it too, as a fallback for a press whose `afterOnCellMouseDown` never ran. Tied to
  `preventScrolling`, a flag left set would block the scroll of every later selection, keyboard included.
  `#onTableClick` never reads the flag, so clearing it before `click` is safe.
- **Do not move the fix into `scrollViewportThenWindow()`** by dropping the window step when the viewport
  hook vetoes: that changes what a `null` from `beforeViewportScrollHorizontally` means for every listener.
- Other header buttons (CollapsibleColumns, the checkbox header, row selection, NestedRows) claim the press
  (`isImmediatePropagationEnabled = false`, or `stopImmediatePropagation()` in NestedRows) and act on
  release through `armPressRelease()`, so they select nothing and never had this defect. DropdownMenu keeps its selecting `mousedown` because opening the menu selects the column.

Pinned by `tests/e2e/dropdown-menu-button-window-scroll.spec.ts` (real pointer presses on a header cut at
either edge, in both directions, with and without nested headers, the press released off the button, the drag
from the button, and a press a `beforeOnCellMouseDown` listener stopped, which only the `mouseup` clear ends).

## Where to look next

- Full ContextMenu vs Column Menu comparison: `handsontable/src/plugins/contextMenu/AGENTS.md`.
- The shared `Menu` class and `registerMenuEntries()`: `handsontable/src/utils/menu/AGENTS.md`.
- Plugin contract, hooks, settings validation, lifecycle: `handsontable-plugin-dev` skill.

## The button icon goes through `syncIcon()` on every header render, on purpose

The button survives header re-renders (`#onAfterGetColHeader` returns early on `existingButton`), so
an icon built once with `createIcon()` kept whichever `icons` mapping was active at first build for the
life of the element - a runtime `theme.params({ icons })` or theme switch never reached it. Both the create path and the reuse path now call `syncIcon(this.hot, button,
BUTTON_ICON_CLASS_NAME, 'menu')`. That is cheap by design: `syncIcon()` re-applies the mapping only when
`ThemeManager#getIconsRevision()` moved, which since the same review happens only when the icons mapping
really changed (not on a density or color-scheme override), so an ordinary redraw pays one class check
per header. The mousedown gate in `#onBeforeOnCellMouseDown` matches the button by ancestor
(`closest`), not by the target's own class - a renderer callback may put its own markup inside the icon.
Pinned by "a runtime icons remap reaches the reused header button, filters select, and select editor
icons" in `tests/e2e/icon-elements.spec.ts`.

## The button is removed from every header level it does not belong to

`#onAfterGetColHeader` is registered in the constructor, so it runs while the plugin is off too. The header
cell is reused between renders and `TableView#appendColHeader` keeps its children, so a button stays until
this hook removes it. A `nestedHeaders` change moves the previous bottom row up: the button that was on it is
now in a group header. The hook therefore creates and refreshes the button on the bottom level only, and
removes it on every other level and on every level while the plugin is off. Gating the whole hook on
`isBottomMostColumnHeader()`, as it was, left 8 dead buttons in the group row after
`updateSettings({ dropdownMenu: false, nestedHeaders })`, and a second set of buttons there after adding
`nestedHeaders` with the plugin on. Pinned by `tests/e2e/header-plugin-markup-all-rows.spec.ts`.

## `aria-haspopup` is set on every header render, not only with the button

Core strips every `aria-*` attribute off a column header cell on each render (`columnHeaders.ts`), and
the button survives, so the reuse path of `#onAfterGetColHeader` sets `aria-haspopup="menu"` on the cell
again (with `ariaTags` on). Set only where the button was created, it was gone after the first
`render()`, `updateSettings()`, `loadData()` or sheet switch. Pinned by
`tests/e2e/plugin-ui-teardown.spec.ts`.

## `DropdownMenuSettings` lists the keys `validateSettings()` accepts

`src/settingsSchema` reads the exported `DropdownMenuSettings` interface in `dropdownMenu.ts` as the full key list of
the `dropdownMenu` object, and reports any other key as `unknownOption`. The plugin types its `callback` and
`uiContainer` reads in `enablePlugin()` with it. `ItemsFactory` reads `items` untyped. A key the plugin starts to read
must be added there in the same change, with a type that accepts every value the plugin tolerates, or a valid
configuration is flagged.

## The `dropdownMenu` list is flat: items and sections in one array, or a function that returns it

`#readList()` reads the setting on every build (`prepareMenuItems()`): an array, a function, or the `items` of the object form. A function is called with `{ hot, column }`; `column` is `getSelectedRangeLast()?.highlight.col ?? -1`. **The quiet enable-time build never calls it** (`#readList()` reads such a list as empty then): plugins enable before the grid has its data, so a function that reads the instance (`hot.countCols()`) threw from the constructor. A function list therefore registers no command until the first open or the first `executeCommand()`, which rebuilds for a name it does not know. A result that is no array warns once and reads as an empty list. The entries are then split:

- **An entry with a `render` function is a section** (an item takes `renderer`, never `render`). It needs a non-empty string `key` and a `title` (a non-empty string or a function), or it is left out with one warning: an untitled `fieldset` is an unnamed group. The sections go to `Menu` through its `sections` option (`#sections`, set by the same build, so the user's function runs once per build), with `render(element)` wrapped to pass `{ hot, column, close }` and a function `title` called then.
- **Every other entry is the item pattern** handed to `ItemsFactory#getItems()`, so both menu hooks see items only. The object form of `items` (keys mapped to items) holds no section and is passed on untouched.
- **A section listed before an item warns once per section** (a separator, the `'---------'` string or an object with that `name`, does not count as an item there) and names the entry the list holds: a retired key (`filter_by_value`) is named as the entry that places the section and is still drawn below the items: the list order is meant to become the drawing order once the menu can interleave, so lists should already end with their sections.

Three things ride along. `registerMenuEntries()` with `inDefaults: false` reads a function list from what it built (`getBuiltKeys()` in `utils/menu/menuEntries.ts`), since the setting itself lists nothing. An item object with a known `key` starts from a copy of the known item (`ItemsFactory`, see `../../utils/menu/AGENTS.md`). And `DropdownMenuSettings` lists `items`, `callback` and `uiContainer` only: there is no `sections` key. The public option type is `boolean | object | string[] | DropdownMenuList` (`core/settings.ts`): the bare `object` stays because the settings schema generator requires it for a closed option, and `DropdownMenuList` was added because TypeScript accepts a function or a mixed array as `object` while `validateSettings()` reads the schema and rejected both (`Expected a string, got an object` on the documented example). Widening is not breaking for a configuration; a reader of `getSettings().dropdownMenu` sees one more member of the union. The roles, the keyboard and the cap are the menu library's: `../../utils/menu/AGENTS.md`, "Sections".

## A plugin adds a section through the default-options hook

A plugin adds a section the way it adds an item: it pushes an entry with a `render` function, a `key`, and a `title` to `options.items` in `afterDropdownMenuDefaultOptions`. `prepareMenuItems()` takes such entries out of the array after the hook, in place (a listener may add an item as a named property of that array, `items.myItem = {}`, which a copy would lose), and `#resolveList()` places them:

- With no list (`dropdownMenu: true`), every plugin section is shown.
- In a list, the section's key as a string places it (`'filters'`). The order rule is the same as for a section of the application: a key listed before an item warns once. The order is not judged on the build made while the plugin is enabled (`reportsOrder`): a plugin that enables later has not added its section yet, so its key reads as an item there, and `['col_left', section, 'filters']` warned that the section stood before an item.
- In the object form of `items`, a section is shown when the object has its key, or a string value equal to it.

Only an entry with a `render` function and no `name`, `callback`, or `renderer` is taken as a section (`#isPluginSectionEntry()`): until 20.0 a `render` property meant nothing on an item pushed there, so an item that has one stays an item. The narrower test applies to the hook alone; the user's list reads any entry with `render` as a section (migration step 21).

A plugin section may also carry `hidden()` (the section has nothing to show for this column, and its key still counts as resolved; it is called with the grid as `this`, as an item's `hidden` is), `isTitleHidden` (the `legend` names the group and is not drawn), `className`, and `retiredKeys` (keys that named menu items before the section replaced them: in a list the setting declares, each places the section, with no unknown-key warning, because the plugin warns; a list given as a function reports them as unknown keys). These are read only from an entry that came through the hook, never from the user's list. A section listed twice (by its key, or by a retired key and its key) is drawn once. An item of the object form of `items` stored under a section's key is not drawn, and warns once. An item stored under a retired key keeps only the placement: its own properties are ignored, which warns once per key too. Filters is the one plugin that adds a section (`../filters/AGENTS.md`). Pinned by `__tests__/sections.unit.js`.

