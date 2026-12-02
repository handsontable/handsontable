# Shared UI layer — controls, select, list, listbox, popup

This is **not a plugin**. It is the layer the surfaces around the grid are built from: the menus, the filter panel, the editor lists, and the controls in the bars and dialogs. A surface built here is plain semantic DOM (`button`, `input`, `label`, `ul`, `li`), not a nested grid.

**Status: `controls/` and the native select are built; the rest is interface only.** `list/`, `listbox/`, and `popup/` hold a `types.ts` and nothing else: the types are the contract the later pull requests of the Semantic DOM series fill in. No plugin imports the layer yet, and the styles for the new class names are not written yet, so a control built here is unstyled until they land. When you add the code of a module, update its section here in the same change.

## Why the layer exists

The popups around the grid are nested Handsontable instances today: a menu is a grid of one column, and so are the Filters value list and the editor lists. A nested grid costs 9 or 18 tables and 141 to 281 elements for one popup, exposes table markup that every role has to be painted over, and cannot hold a form control in a valid way (a control inside `role="menu"` has no valid shape). The layer replaces that markup. Markup comes first, ARIA second: a native element that already has the role gets no `role` attribute.

The data grid itself is out of scope. Nothing here renders cells.

## Rules for every module

- **Factories, not classes with a lifecycle.** A factory takes an options object and returns a handle: `{ element, control, ...methods }`. The caller inserts `element` and keeps the handle. Type shapes: `controls/types.ts` (`ControlOptions`, `ControlHandle`).
- **No global `document` or `window`.** Every factory takes `rootDocument` and builds its nodes there, so a grid in an iframe or a shadow root works.
- **No HTML strings.** Build nodes with `createElement` or `buildTemplate()` (`helpers/dom/template.ts`). `innerHTML` is a Trusted Types sink.
- **Text arrives translated.** A factory never reads a language constant. The caller passes `label`, `legend`, `placeholder`, and so on, already resolved through `hot.getTranslatedPhrase()`.
- **Listeners go through the owner's `EventManager`.** A handle never calls `addEventListener` itself, so the owner's teardown removes everything.
- **Every control has a name.** A field takes a required `label` and renders a real `label` element; `hideLabel` hides it visually and keeps it in the accessibility tree. A placeholder is never the name. An icon-only button takes the same required `label` as its accessible name.
- **State lives in attributes, not in classes.** `disabled`, `aria-disabled`, `aria-expanded`, `aria-pressed`, `aria-checked`, `aria-invalid`, `aria-selected`. Styles select on the attribute. No `--disabled` or `--open` modifier class.
- **One activation path.** A click, a tap, Enter, and Space all reach the same callback (`ButtonHandle#onActivate`, `ListViewOptions#onActivate`).
- **No `:has()` in the styles** (`handsontable/no-has-selector`). Drive the style from an attribute the code sets.
- **No direct imports from plugins.** The dependency points one way: plugins and editors import this layer.

## The keyboard and the focus are the grid's own

The layer adds **no** second shortcut system and **no** second focus system.

- Keys go through the host grid's shortcut manager. A popup that holds the keyboard names a shortcuts context (`PopupFocusOptions#shortcutsContextName`), and its owner registers the shortcuts there.
- Focus goes through the focus scope manager. A popup with a focus layer registers one scope whose id is the popup's `id`. Whether that scope inherits the grid's shortcuts follows the rule in `handsontable/AGENTS.md`: a surface that covers the grid may set `fallbackShortcutsContextName: 'grid'`; a modal one must not.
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
- A disabled button has two models. The default uses the native `disabled` attribute. `keepFocusable` keeps the button in the Tab order and says it is disabled through `aria-disabled`; the activation callback does not run in either model.
- A checkbox state is `boolean | 'mixed'`. `'mixed'` is the native `indeterminate` property.
- A radio group is a `fieldset` with a `legend`. The inputs share one `name`, which is what makes the arrow keys move inside the group, so the name must be unique in the document for one grid instance.
- Ids (`FieldOptions#id`, `RadioGroupOptions#name`) are the caller's job, and must be unique in the document for one grid instance. Get them from `createControlId(hot, prefix)` (`controls/ids.ts`).
- Files: `button.ts` (`createButton`), `field.ts` (`createField`), `textInput.ts` (`createTextInput`, `createSearchInput`, `createTextarea`), `checkbox.ts` (`createCheckbox`), `radioGroup.ts` (`createRadioGroup`), and the helpers in `state.ts`.
- **An icon needs the instance to follow the theme.** A control with an icon (a button with `icon`, the search input, the checkbox, the radio) takes `iconHost`, the Handsontable instance whose theme draws it. Without it the icon is the theme's plain glyph class, which ignores a custom icon mapping (`themes/engine/icons.ts`). Pass `iconHost: hot` from a plugin.
- **A button's label moves when it gains an icon.** A text button holds its text directly; with an icon the text sits in `.ht-button__label`. `setIcon()` on a text button moves the text into that element, so read the text through the button's `textContent`, never through its first child.
- **`setInvalid(message)` owns `aria-invalid` and one `-error` element.** It adds the element's id to `aria-describedby` after the hint's and removes only its own id on `null`, so a description a caller added stays.
- **A radio group is disabled on the `fieldset`.** The inputs then match `:disabled` while their own `disabled` property stays `false`; style and test with `:disabled`.
- **A checkbox reports `'mixed'` from the `indeterminate` property**, which the browser clears on a user's click; `getChecked()` then answers `true` or `false`.

### `select/`

Both variants take `SelectOptions` and return `SelectHandle`, so a caller moves from one to the other without a change. `onChange` runs for a choice the user made, never for `setValue()`.

`nativeSelect.ts` (`createNativeSelect`) is built; the list variant is not. The native select takes the owner's `eventManager` for its one `change` listener. Both variants must pass `select/__tests__/selectContract.ts`: a variant's unit file calls `describeSelectContract()` with its factory and a way to choose an option as a user does.

### `list/`

- `ActiveItemModel` holds an index and no DOM. `-1` stands for no current item. Every move returns `true` when the current item changed. Whether a list wraps is an option: a menu wraps, a listbox does not.
- A separator is drawn and is never reachable. A disabled menu item **is** reachable: it stays in the keyboard path and says it is disabled.
- `ListView#render()` matches elements by `ListItem#key` and updates them in place, so a re-render keeps the focus on the item that had it. The key must be stable across renders; an index is not a key.
- `Windowing` draws a range. `reveal(index)` reports the new range before the caller focuses the row, so the row exists when the focus moves.

### `listbox/`

`Listbox#getOptionId(index)` is the value of the owner's `aria-activedescendant`. `ComboboxConnection` writes the combobox role, `aria-expanded`, `aria-controls`, and `aria-activedescendant` on the owner. It moves no focus.

### `popup/`

- A popup renders into the grid's portal element, or into `PopupOptions#container` for a host that sets `uiContainer`.
- `PopupOptions#profile` names a placement profile. Each surface gets its own profile, so the position a surface has today is kept. The profile and rule types are **not declared yet**: they arrive with the placement engine, which is extracted from the positioning code the menu and the editor list already have. Do not invent rule names ahead of it.
- `close(reason)` passes the reason to `onClose`. With a focus layer, the focus returns to the opener, or to the highlighted cell for a popup opened from a cell.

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
| `ht-listbox` | `ht-listbox__option` |
| `ht-popup` | – |

A class name a customer may target today is public API. A surface that moves onto this layer keeps its old names working (legacy, no warning) through `className`, or documents the change as a step of the 20.0 migration guide in the same pull request. The CSS variables of a surface (`--ht-menu-*` and the others) keep their names.

## Relation to `utils/menu`

`../menu/` is the menu library the ContextMenu and DropdownMenu plugins share, and it still builds a nested grid. It is not part of this layer and does not import it yet. `ItemsFactory`, `CommandExecutor`, `registerMenuEntries()`, and the item types stay there whatever renders the items. Read `../menu/AGENTS.md` before touching a menu.

## Tests and docs for a change here

- A factory gets a Jest unit test (`*.unit.ts`) next to it for its DOM, its attributes, and its handle.
- A surface that moves onto the layer proves its keyboard path and its accessible names in a Playwright spec (`tests/e2e/`), and follows the `handsontable-a11y` skill.
- A Jasmine spec that reads the old nested-grid markup is migrated to Playwright in the same series, not patched.
- A change a customer can see (markup, class names, focus order) adds its step to the 20.0 migration guide in the same pull request.
