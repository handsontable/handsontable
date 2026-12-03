# Shared UI layer — controls, select, list, listbox, popup

This is **not a plugin**. It is the layer the surfaces around the grid are built from: the menus, the filter panel, the editor lists, and the controls in the bars and dialogs. A surface built here is plain semantic DOM (`button`, `input`, `label`, `ul`, `li`), not a nested grid.

**Status: `controls/`, the native select, `list/`, and the listbox are built, and `popup/` holds the placement engine (`popup/placement/`); the rest is interface only.** The rest of `popup/`, the list select, and the combobox wiring of `listbox/` hold types only: the types are the contract the later pull requests of the Semantic DOM series fill in. No plugin imports the layer yet; the editors import the placement readers, and nothing calls the placement engine yet. The button classes (`ht-button`, `ht-button--primary`, `ht-button--secondary`) are styled already (`styles/components/form-elements/_button.scss`); the other new classes are not yet: `ht-field*`, `ht-input`, `ht-input--search`, `ht-textarea`, `ht-select`, `ht-checkbox*`, `ht-radio*`, `ht-radio-group*`, `ht-button__label`, `ht-button__icon`, and `ht-button--icon-only`. Until they land, `ht-field__label--hidden` and `ht-radio-group__legend--hidden` do not hide anything, so a `hideLabel` label shows. When you add the code of a module, update its section here in the same change.

## Why the layer exists

The popups around the grid are nested Handsontable instances today: a menu is a grid of one column, and so are the Filters value list and the editor lists. A nested grid costs 9 or 18 tables and 141 to 281 elements for one popup, exposes table markup that every role has to be painted over, and cannot hold a form control in a valid way (a control inside `role="menu"` has no valid shape). The layer replaces that markup. Markup comes first, ARIA second: a native element that already has the role gets no `role` attribute.

The data grid itself is out of scope. Nothing here renders cells.

## Rules for every module

- **Factories, not classes with a lifecycle.** A factory takes an options object and returns a handle: `{ element, control, ...methods }`. The caller inserts `element` and keeps the handle. Type shapes: `controls/types.ts` (`ControlOptions`, `ControlHandle`).
- **Every factory takes a `UiContext`** (`types.ts`): `rootDocument`, the owner's `eventManager`, the grid's `ariaTags`, and an optional `iconHost`. Build it once per owner from the instance. No factory reaches for the global `document` or `window`, so a grid in an iframe or a shadow root works.
- **No HTML strings.** Build nodes with `createElement` or `buildTemplate()` (`helpers/dom/template.ts`). `innerHTML` is a Trusted Types sink.
- **Text arrives translated.** A factory never reads a language constant. The caller passes `label`, `legend`, `placeholder`, and so on, already resolved through `hot.getTranslatedPhrase()`.
- **Listeners go through the context's `eventManager`.** A handle never calls `addEventListener` itself, so the owner's teardown removes everything. A handle with a `destroy()` removes its own listeners early through the function `EventManager#addEventListener()` returns.
- **`ariaTags: false` keeps its meaning.** With it off, a factory writes no `role` and no ARIA state (the full list is on `UiContext#ariaTags`). Names stay: a visible `label` or `legend`, and the `aria-label` of a control with no visible text, as the sheets bar does today (`plugins/sheetsBar/ui/bar.ts`). Native semantics are not affected. A state that behavior depends on is never kept only in ARIA: a focusable disabled button keeps it in `data-ht-disabled`, and `aria-disabled` mirrors it while `ariaTags` is on.
- **Every control has a name.** A field takes a required `label` and renders a real `label` element; `hideLabel` hides it visually and keeps it in the accessibility tree. A placeholder is never the name. An icon-only button takes the same required `label` as its accessible name.
- **State lives in attributes, not in classes.** `disabled`, `data-ht-disabled`, and the ARIA states above. Styles select on the attribute; a style that must hold with `ariaTags: false` selects on the native or `data-` attribute, not on the ARIA one. No `--disabled` or `--open` modifier class.
- **One activation path.** A click, a tap, Enter, and Space all reach the same callback. On a `button` the browser turns all four into a `click` (`ButtonHandle#onActivate`). In a list the view handles the pointer, and the owner's Enter and Space shortcuts call `ListView#activate()`, which runs the same `ListViewOptions#onActivate`.
- **One definition per value set.** `ButtonType` lives in `helpers/uiButton.ts`; `CheckedState` lives in `controls/types.ts` and the menu library re-exports it as `MenuItemCheckedState`. Do not declare either set again.
- **No `:has()` in the styles** (`handsontable/no-has-selector`). Drive the style from an attribute the code sets.
- **No direct imports from plugins.** The dependency points one way: plugins and editors import this layer.

## The keyboard and the focus are the grid's own

The layer adds **no** second shortcut system and **no** second focus system.

- Keys go through the host grid's shortcut manager. A popup that holds the keyboard names a shortcuts context (`PopupFocusOptions#shortcutsContextName`), and its owner registers the shortcuts there.
- Focus goes through the focus scope manager. A popup with a focus layer registers one scope whose id is the popup's `id`. Whether that scope inherits the grid's shortcuts follows the rule in `handsontable/AGENTS.md`: a surface that sits over the grid sets `PopupFocusOptions#fallbackShortcutsContextName` to `'grid'`, or undo, redo, and select all die while it is open (the `emptyDataState` defect); a modal one leaves it unset.
- **Two core checks read the `htMenu` class, and a popup that takes the focus keeps it until they move.** The grid scope's `contains()` (`focusManager/scopes/grid.ts`) answers `false` for a target inside `.htMenu` and `true` for anything else in `rootPortalElement`, so a popup without the class would count as part of the grid scope and compete with its own. `updateScopesFocusVisibilityState()` (`focusManager/scopeManager.ts`) disarms the focus catchers only while the focus sits inside `.htMenu`. The popup layer's pull request moves both checks to a marker this layer owns, in the same change; until then a focusable popup passes `htMenu` in `PopupOptions#className`.
- **The focus goes back only if nothing else took it.** On close, `PopupFocusOptions#returnFocus` runs only when the focus is still inside the popup or fell to the document body: a command that moved it to a real element (the comment editor's field, an input outside the grid) keeps it, as `returnFocusToGrid()` does for the menus today (`../menu/AGENTS.md`). `highlighted-cell` goes through the focus manager, which waits for an unrendered cell.
- "Is the focus inside" is answered by `getDeepActiveElement()` and the scope manager, never by `document.activeElement`.
- A listbox never takes the focus. The focus stays on its owner (an input, or the button of a list select), which names the current option through `aria-activedescendant`.

`popup/focusLayer.ts` (planned) is the only focus code here, and it is a thin adapter over those two managers.

## Modules

| Module | Holds | Contract |
|---|---|---|
| `controls/` | Button, field, text input, search input, textarea, checkbox, radio group | `controls/types.ts` |
| `select/` | One select with two variants behind one handle: a styled native `select`, and a `button` with a listbox popup | `select/types.ts` |
| `list/` | The active item model (no DOM), the `ul`/`li` view with keyed reconciliation, windowing for long lists | `list/types.ts` |
| `listbox/` | `ul role="listbox"` with `li role="option"`, and the wiring between a combobox owner and its list | `listbox/types.ts` |
| `popup/` | The element that opens over the grid: placement, outside press, close reasons, the focus layer | `popup/types.ts` |

Dependencies between modules: `controls` and `list` depend on nothing here. `popup` depends on nothing here. `listbox` uses `list` and `popup`. `select` uses `controls`, and its list variant uses `listbox`.

### `controls/`

- One button covers a text button, an icon button, and a button with both. `variant` reuses `ButtonType` from `helpers/uiButton.ts` and resolves through `resolveButtonType()`; do not declare the set again.
- A disabled button has two models. The default uses the native `disabled` attribute. `keepFocusable` keeps the button in the Tab order, keeps the state in `data-ht-disabled`, and mirrors it in `aria-disabled` while `ariaTags` is on; the activation callback does not run in either model.
- A checkbox state is `boolean | 'mixed'`. `'mixed'` is the native `indeterminate` property.
- A radio group is a `fieldset` with a `legend`. The inputs share one `name`, which is what makes the arrow keys move inside the group, so the name must be unique in the document for one grid instance.
- Ids (`FieldOptions#id`, `RadioGroupOptions#name`) are the caller's job, and must be unique in the document for one grid instance. Get them from `createControlId(hot, prefix)` (`controls/ids.ts`).
- A checkbox is named by `label` or by `ariaLabel`, exactly one (`CheckboxName`), so a checkbox without a name does not type-check.
- A radio group's `control` is its `fieldset`, which takes no focus; `focus()` moves it to the checked choice, or to the first one.
- **Every handle has `destroy()`**: it removes the listeners the handle added through the context's event manager, and the element. A surface that rebuilds its controls (a re-rendered toolbar, the pagination bar) calls it for each control it drops, or the owner's event manager keeps the detached ones until the owner's teardown. `ButtonHandle#onActivate()` adds one more listener on each call.
- Files: `button.ts` (`createButton`), `field.ts` (`createField`), `textInput.ts` (`createTextInput`, `createSearchInput`, `createTextarea`), `checkbox.ts` (`createCheckbox`), `radioGroup.ts` (`createRadioGroup`), the helpers in `state.ts`, and `../context.ts` (`createUiContext(hot, eventManager)`, which builds the context from the instance).
- **An icon needs the instance to follow the theme.** A control with an icon (a button with `icon`, the search input, the checkbox, the radio) reads `iconHost` from the context. Without it the icon is the theme's plain glyph class, which ignores a custom icon mapping (`themes/engine/icons.ts`). `createUiContext()` sets it to the instance, and reads `ariaTags` as truthy, the way core does (`TableView`), so a grid with `ariaTags: null` writes ARIA in neither place.
- **A button's label moves when it gains an icon.** A text button holds its text directly; with an icon the text sits in `.ht-button__label`. `setIcon()` on a text button moves the text into that element, so read the text through the button's `textContent`, never through its first child.
- **`setInvalid(message)` owns one `-error` element and `aria-invalid`.** It adds the element's id to `aria-describedby` after the hint's and removes only its own id on `null` or `''`, so a description a caller added stays. The message and the description are written with `ariaTags` off too; `aria-invalid` is not. A screen reader does not read a changed description again while the focus stays in the field, so the owner announces the message itself (`announce()`, assertive for an error). `FieldHandle` is declared in `controls/types.ts` with the other handles.
- **A radio group is disabled on the `fieldset`.** The inputs then match `:disabled` while their own `disabled` property stays `false`; style and test with `:disabled`.
- **A checkbox reports `'mixed'` from the `indeterminate` property**, which the browser clears on a user's click; `getChecked()` then answers `true` or `false`.

### `select/`

Both variants take `SelectOptions` and return `SelectHandle`, so a caller moves from one to the other without a change. `onChange` runs for a choice the user made, never for `setValue()`.

`nativeSelect.ts` (`createNativeSelect`) is built; the list variant is not. The native select adds its one `change` listener through the context's `eventManager`, and `destroy()` removes it with the element. Both variants must pass `select/__tests__/selectContract.ts`: a variant's unit file calls `describeSelectContract()` with its factory and a way to choose an option as a user does. That harness follows the browser: it picks no disabled option and fires no change for the option already chosen. The contract pins the cases where two variants drift: no `value` (the first enabled option), `setOptions()` that drops the value (the first enabled option, no `onChange`), `setValue()` outside the options (`''`), `focus()`, `ariaTags: false`, and `destroy()` removing the listener from the event manager.

### `list/`

Code: `activeItem.ts` (`createActiveItemModel`), `typeahead.ts` (`createTypeahead`), `listView.ts` (`createListView`), `windowing.ts` (`createWindowing`).

- `ActiveItemModel` holds an index and no DOM. `-1` stands for no current item. Every move returns `true` when the current item changed, and `onChange` runs then, `clear()` included. Whether a list wraps is an option: a menu wraps, a listbox does not. A page move never wraps: it lands on the reachable item nearest its target on the way back to the current one, and only past the target when none is there, so Page Up in `i---i` from the last item reaches the first.
- The typeahead matches the start of a label, case-insensitively through `localeLowerCase()`. Characters within `timeout` (500 ms) build one search, which starts at the current item, so typing more letters keeps it while it matches; the same character typed again moves to the next match. It owns no keys and no focus: the owner calls `search()` from its shortcut and moves the model.
- `ListView#render()` never moves the `li` that holds the focus (`getDeepActiveElement()`): removing a focused element from the DOM and inserting it again drops its focus in every engine, so the other elements are placed around it. Do not "simplify" the reconciliation into one `insertBefore` per index.
- The model does not watch the items. After they change, the owner calls `setActive()` or `clear()`; a move made before that treats an index past the end as no current item.
- `renderItem` runs for a new element and again when the item object or its index changed. An owner that changes an item in place without a new object must give it a new object, or the element keeps its old content. It updates the content in place: rebuilding the children of a focused item drops the focus that the reconciliation kept.
- The view toggles only its own two classes, so a class `renderItem` adds (a legacy name such as `htDisabled`) survives every later render.
- `onPointerEnter` and `onActivate` never run for a separator.
- The view's `click`, `mouseover`, and `mouseleave` listeners sit on the `ul` and go through the context's `eventManager`; `destroy()` removes all three.
- A separator is drawn and is never reachable. A disabled menu item **is** reachable: it stays in the keyboard path and says it is disabled.
- `ListView#render()` matches elements by `ListItem#key` and updates them in place, so a re-render keeps the focus on the item that had it. The key must be stable across renders; an index is not a key.
- `createWindowing()` only does the arithmetic: it reads the scroller's `scrollTop` and `clientHeight`, reports the range to draw (the visible rows plus `overscan`, 5 by default; `getViewportHeight` replaces `clientHeight` for a scroller that is not shown yet), and calls `onRangeChange` only when the range changed. It draws nothing and adds no spacer; the owner draws the range and keeps the scroll height of the whole list. Rows are one height. The range is worked out from the scroll position clamped to the list's own end, so a list that got shorter while scrolled deep draws the rows the browser's clamp is about to show, without waiting for the scroll event. A row height that is not a positive number (a hidden list measures 0) cannot be windowed and yields every row, so an owner that may be hidden checks the height first, as the listbox does.
- `ListViewOptions#getSetSize` returns `null` while the whole list is drawn, and the view then writes neither `aria-setsize` nor `aria-posinset`. The index `renderItem`, `onActivate`, and `getPositionInSet` receive is the index in the drawn items, not in the whole list: an owner that draws a range adds the range's first index.
- `Windowing` draws a range. `reveal(index)` reports the new range and the row is drawn before it returns; the focus, or an owner's `aria-activedescendant`, is written after it, never before, or it names an element that is not in the DOM.
- A windowed list reports its whole length: with `ListViewOptions#getSetSize` the view writes `aria-setsize` and `aria-posinset` on every drawn item (while `ariaTags` is on), so a screen reader counts the list, not the drawn part.

### `listbox/`

Code: `listbox.ts` (`createListbox`). The combobox wiring (`ComboboxConnection`) is still a type only: it needs the popup layer.

- The listbox is the list view plus the active item model plus the windowing. `model` does not wrap. A disabled option is reachable, says it is disabled, and is never chosen, by a click or by `choose()`.
- **It never takes the focus.** No option is focusable, and a `mousedown` on the list is prevented: without that a press on an option moves the focus to the document body and the owner loses it before the click arrives.
- The current option is `data-ht-active`, mirrored as `aria-selected` on every drawn option while `ariaTags` is on. A disabled option is `data-ht-disabled`, mirrored as `aria-disabled`. Styles select on the `data-` attributes. A pointer over an option does not make it current: the hover look is CSS, and the current option moves only through `model`. `aria-selected` means "current" here, which fits an editable combobox; the list select has to decide how it marks the chosen value before it lands, or every arrow press reads as "selected".
- An option's id is `<list id>-option-<index>`, the index in the whole list. Ids, the current-option state, and the windowing space are written after every draw, not in `renderItem`, because an option keeps its element while its index changes.
- A label is text. `matches` wraps ranges of it in `strong.ht-listbox__match`, built with `createElement`; ranges are sorted, cut to the label, and cut where they overlap.
- **Windowing.** With `visibleRows`, a longer list gets `max-height` (`visibleRows` times the row height), is windowed, and writes `aria-setsize` and `aria-posinset`. The row height is measured from the first drawn option. A list that was never shown measures 0: it draws its first rows only (`visibleRows` + 5) and windows once `render()` runs with the list shown, so the owner calls `render()` after it opens the popup, then `reveal()`. A list shown without that render is measured by the owner's next `reveal()`; it cannot measure itself on a scroll, because an unmeasured list is as tall as its rows and does not scroll. A list that was measured once and renders hidden again keeps its row height and draws a full viewport of rows.
- **What the stylesheet owes a windowed listbox:** `.ht-listbox` gets `overflow-y: auto` and no block padding (the windowing counts rows from the top of the scroll content; padding belongs on the popup); every option gets one equal height that an empty label keeps (a `min-height`, or the first option measures 0 and the list never windows), and no margin of its own.
- **The row height is read in the units of `scrollTop`.** The option's rectangle keeps the fraction of a pixel, but an ancestor's `transform` or `zoom` scales it while `scrollTop` stays unscaled, so when the rectangle and `offsetHeight` differ by a pixel or more the layout height wins. A popup that opens with a scale animation is the everyday case.
- **The current option is always drawn, also outside the range.** A wheel or a scrollbar moves the range without telling the owner, and the owner's `aria-activedescendant` must never name an element that is gone. `draw()` adds the current option before or after the range, with the rows between them as margin, so the scroll height does not change. The position of a drawn `li` is therefore not `range.first + position`: go through `toIndex()` and `toPosition()` in `listbox.ts`.
- **Only a measured, windowed list follows the windowing's scroll.** A scroll event that arrives after the list got short (the browser clamps the scroll position and reports it) would draw the windowing's empty range, and one that arrives before the row height is known would draw every option; `onRangeChange` checks both.
- **The space for the rows not drawn is a margin** (above each drawn option for the rows left out before it, below the last one for the rest), never padding on the list: padding adds to the height of a scroll container's own box, so the list would grow as tall as the rows it leaves out. Lengths are written with `style.setProperty()` and cleared with `removeProperty()`; assigning `''` to `style.marginBottom` does not clear it in the jsdom the unit tests run on.
- `reveal(index)` draws the option before it returns; the owner writes `aria-activedescendant` after it.

`Listbox#getOptionId(index)` is the value of the owner's `aria-activedescendant`. While `ariaTags` is on, `ComboboxConnection` writes on the owner `role="combobox"`, `aria-haspopup="listbox"`, `aria-expanded`, `aria-controls`, `aria-autocomplete` for an `input` owner (`list` for an editor that filters as the user types, as the autocomplete and dropdown editors write today), and `aria-activedescendant`, only after `Listbox#reveal()` has drawn the option. It moves no focus. The owner is a single-line `input` or a `button`: a `textarea` cannot carry the combobox role, which is why the list editors moved to an `input`.

### `popup/`

- A popup renders into the grid's portal element by default. `PopupOptions#container` takes another element: the `uiContainer` of a host that sets one, or `hot.rootElement` for a surface that renders inside the grid today (the editor lists and the multi-select list, which leave the grid through `position: fixed`). Moving a surface between the two changes its stacking, its DOM order, and the grid scope's answer, so a pull request keeps the container the surface has today.
- **The placement readers live in `popup/placement/geometry.ts`**, the first file of the placement engine: `getFixedContainingBlockRect()` (declared in `helpers/dom/element.ts`, because the full build exposes that module as `Handsontable.dom`, and re-exported), `getVisibleVerticalRange()`, `getVerticalRoom()`, and `getWindowScrollInlineMetrics()`. A popup measures through these, never with its own copy. The old paths `editors/utils/visibleVerticalRange.ts` and `editors/utils/windowScrollInlineMetrics.ts` are legacy re-exports kept with no warning (their declaration files ship), pinned by `editors/utils/__tests__/legacyGeometryPaths.unit.ts` (the functions) and `legacyGeometryPaths.types.ts` (the `VisibleVerticalRange` and `WindowScrollInlineMetrics` types, compiled by `test:types` against the emitted declarations); add code to `geometry.ts`, never there. The tests under `popup/placement/__tests__/` import nothing from editors or plugins; a case that checks an editor's own decision lives with that editor.
- **The placement engine is pure functions in `popup/placement/`**: they take the numbers a surface read and return the numbers it writes. No function there reads the DOM, an instance, or a setting, so a recorded placement can be replayed through them. The owner reads, calls, and writes.
  - `compute.ts`, `computeMenuPosition()`: a page-absolute popup placed against a point, the port of the menu library's `Positioner` and `Cursor` (`../menu/`). Mode `fit` picks the side with room on each axis and clamps to the viewport (context menu, column menu, submenu, sheets bar menus); mode `below` does not flip and clamps vertically only (the Filters condition list); mode `free` does neither (`keepInViewport: false`). The owner prepares what the positioner prepared: the cursor as a literal in viewport coordinates or as an event's page coordinates (`PlacementCursor#coordinates`; the two differ when the scroll offset has a fraction), all four offsets on every call, and a parent menu's insets through `parseInt()`.
  - `editorList.ts`: a `fixed` list anchored at an editor's holder, the port of `HandsontableEditor`'s flip and write methods. `decideEditorListSides()` picks the sides, a cap gives the height for the room of the chosen side, and `computeEditorListPosition()` gives `top` and `left` or `right` against the containing block. There are two caps, as there are two today: `capEditorListHeight()` (the `handsontable` editor) and `capEditorListHeightToRows()` (the autocomplete and dropdown editors, which show whole rows and stop one row short). **The order is the editor's: decide with the height the list has, apply the cap, read the list's height again, then position with that height.** The height read back is not the height the cap wrote: the rendered box adds its borders (29px written, 31px rendered on the main theme), and positioning with the written one puts a capped list 2px off.
  - `rules/overflow.ts`: the clamps both share.
  - `types.ts`: the value types (`PlacementRect`, `PlacementViewport`, and the rest).
- **The two axes of an editor's list measure different boxes, on purpose.** The vertical room is the visible part of the containing block; the horizontal room is the grid's workspace, or the viewport when the window scrolls the columns. `../../../AGENTS.md` (the `fixed` dropdown lists bullet) has the reasons; the engine keeps both.
- **The engine is pinned by a replay of the recorded placements** (`tests/placement-fixtures/<theme>/<popup>.json`, recorded by `tests/e2e/popup-placement.spec.ts`): `__tests__/menuReplay.unit.ts` and `__tests__/editorListReplay.unit.ts` run every scenario of 13 surfaces in three themes and must write exactly what today's code wrote (the tolerance is 0: at 1px a missing `+ 1` and a cell read in place of the holder both pass). `__tests__/menuPositioner.unit.ts` runs the menu library's `Positioner` and the engine on the same grid of inputs and expects the same pixels, for what no recording holds: a menu larger than its viewport, a parent menu with inline borders, a `right` offset, an event cursor, the fit boundaries. Three limits of the fixtures, so do not read a green replay as more than it is:
  - The keyboard context menu is replayed on the vertical axis only: its `reads` are taken after a window scroll that the placement did not see.
  - A list that the editor caps (`cramped` spot) is positioned with the height of the recorded box, because the fixture does not record what the cap reads (the row height). The cap functions are therefore not replayed; `__tests__/editorList.unit.ts` covers them.
  - No editor-list scenario has the window scroll the columns or sits in a transformed ancestor (240 of the 360 do open toward the inline start). Those two branches are covered by `__tests__/editorList.unit.ts` with values worked out by hand from the editor's formulas, not by a recording.
- The multi-select list and the comment editor have fixtures and no engine function yet; they move with their own pull request.
- `PopupOptions#profile` names a placement profile. Each surface gets its own profile, so the position a surface has today is kept. The profile type is **not declared yet**: it arrives when the menu and the editor list are moved onto the engine, and names the function and the inputs a surface uses. Do not invent profile names ahead of it.
- `close(reason)` passes the reason to `onClose`. With a focus layer, the focus goes where `returnFocus` says (`opener` by default, `highlighted-cell` for a popup opened from a cell), under the rule above.

## Class names

New markup uses `ht-<block>__<element>--<modifier>`: lowercase, hyphens inside a part. A modifier is for a variant that never changes at runtime (`ht-button--primary`). State is an attribute (see above).

| Block | Element examples |
|---|---|
| `ht-button` | `ht-button__icon`, `ht-button__label` |
| `ht-field` | `ht-field__label`, `ht-field__hint`, `ht-field__error` |
| `ht-input`, `ht-textarea`, `ht-select` | – |
| `ht-checkbox`, `ht-radio` | `ht-checkbox__input`, `ht-checkbox__label` |
| `ht-radio-group` | `ht-radio-group__legend` |
| `ht-list` | `ht-list__item`, `ht-list__separator` |
| `ht-listbox` | `ht-listbox__option`, `ht-listbox__match` |
| `ht-popup` | – (plus `htMenu` on a focusable popup, see above) |

A class name a customer may target today is public API. A surface that moves onto this layer keeps its old names working (legacy, no warning) through `className`, or documents the change as a step of the 20.0 migration guide in the same pull request. The CSS variables of a surface (`--ht-menu-*` and the others) keep their names.

## Relation to `utils/menu`

`../menu/` is the menu library the ContextMenu and DropdownMenu plugins share, and it still builds a nested grid. It is not part of this layer and does not import it yet. `ItemsFactory`, `CommandExecutor`, `registerMenuEntries()`, and the item types stay there whatever renders the items. Read `../menu/AGENTS.md` before touching a menu.

## Tests and docs for a change here

- A factory gets a Jest unit test (`*.unit.ts`) in the `__tests__/` folder of its module, for its DOM, its attributes with `ariaTags` on and off, and its handle. Never beside the source file: the type build and the transpile exclude only `__tests__/` (`tsconfig.build-types.json`, `scripts/swc-transpile.mjs`), so a test there would be published in `tmp/`.
- A surface that moves onto the layer proves its keyboard path and its accessible names in a Playwright spec (`tests/e2e/`), and follows the `handsontable-a11y` skill.
- A Jasmine spec that reads the old nested-grid markup is migrated to Playwright in the same series, not patched.
- A change a customer can see (markup, class names, focus order) adds its step to the 20.0 migration guide in the same pull request.
