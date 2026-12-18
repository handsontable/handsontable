---
type: how-to
title: Migrating from 19.0 to 20.0
metaTitle: Migrating from 19.0 to 20.0 - JavaScript Data Grid | Handsontable
description: Migrate from Handsontable 19.0 to Handsontable 20.0.
permalink: /migration-from-19.0-to-20.0
canonicalUrl: /migration-from-19.0-to-20.0
pageClass: migration-guide
react:
  metaTitle: Migrate from 19.0 to 20.0 - React Data Grid | Handsontable
angular:
  metaTitle: Migrate from 19.0 to 20.0 - Angular Data Grid | Handsontable
vue:
  metaTitle: Migrate from 19.0 to 20.0 - Vue Data Grid | Handsontable
searchCategory: Guides
category: Upgrade and migration
---
Migrate from Handsontable 19.0 to Handsontable 20.0.

Each change lists who it affects and what to do. Edge cases sit in a collapsed **Details** block.

For a full list of changes in this release, see the [Changelog](@/guides/upgrade-and-migration/changelog/changelog.md).

[[toc]]

## Changes in specific features

These changes apply only if you use the feature, option, or API the change names.

| Change | Affects | Do |
| --- | --- | --- |
| [List editors use an `<input>`](#the-list-editors-edit-in-a-single-line-input) | CSS, code, or tests that treat the `autocomplete`, `dropdown`, or `handsontable` editor field as a `<textarea>`; values with line breaks | Target `.handsontableInput`; keep values on one line |
| [The multi-select search field has an `id` per grid](#the-multi-select-editors-search-field-has-an-id-per-grid) | CSS, code, or tests that select the `multiselect` editor's search field by its `id` | Select the field by its `.ht-multi-select-editor-search-input` class, in a selector more specific than the Handsontable stylesheet's |
| [<kbd>**←**</kbd> <kbd>**→**</kbd> move across `handsontable` list columns](#left-and-right-arrow-keys-move-across-the-columns-of-the-handsontable-editor-list) | `handsontable` editors with a multi-column list | Press <kbd>**↑**</kbd> to clear the highlight, or set `ariaTags: false` in `handsontable` |
| [The column menu opens clear of its button](#the-column-menu-opens-clear-of-its-button-when-it-opens-above-it) | Visual tests, or code that reads the column menu's position, when the menu opens above its header button | Update the baseline screenshots |
| [A grid in an iframe listens to the parent page again](#a-grid-loaded-inside-an-iframe-listens-to-its-parent-page-again) | Pages that load Handsontable inside an iframe | Nothing, unless your code expects the grid to keep the keyboard after a press outside the iframe |
| [Menus in a `uiContainer` open at their anchor](#menus-in-a-uicontainer-open-at-their-anchor) | Grids in an iframe whose menus render in another document, `uiContainer` elements inside a positioned or transformed element, and pages whose `<body>` or `<html>` is positioned or transformed | Remove any offset your code or CSS adds to move the menus back to their anchor |
| [The comment editor follows its cell, and the multi-select list comes back after a scroll](#the-comment-editor-follows-its-cell-and-the-multi-select-list-comes-back-after-a-scroll) | Code or tests that measure where the comment editor sits after a scroll or a resize, or that reopen a `multiselect` editor after its cell scrolled away | Nothing, unless your code moved or reopened them to work around it |
| [A column or cell `type` drops the options of a higher-level type](#a-column-or-cell-type-drops-the-options-of-a-higher-level-type) | Columns or cells with a `type` under a grid or column with another `type` | Set the options you need next to the lower `type` |
| [A custom editor gets the editor's keyboard shortcuts](#a-custom-editor-built-on-baseeditor-gets-the-editors-keyboard-shortcuts) | Custom editors that extend `BaseEditor` and don't activate a shortcut context in `open()` | Remove your own <kbd>**Enter**</kbd> and <kbd>**Escape**</kbd> handling, or activate the `grid` context in `open()` |
| [The page size select is wrapped in a field](#the-pagination-page-size-select-is-wrapped-in-a-field) | CSS, code, or tests that select the pagination bar's page size select or its box through a child combinator, or that read its `aria-label` | Use descendant selectors; read the select's accessible name |
| [A sheet tab is a `<button>`](#a-sheet-tab-is-a-button-element) | CSS, code, or tests that select sheet tabs by `div.ht-sheets-bar__tab` or `[role="button"]` | Select tabs by the `.ht-sheets-bar__tab` class alone |
| [The **Filter by value** list is a list of checkboxes](#the-filter-by-value-list-is-a-list-of-checkboxes) | CSS, code, or tests that reach into the list of the column menu: `.htUIMultipleSelectHot`, its table cells, or the `<a>` of **Select all** and **Select none** | Target `.ht-filters-value-list`, its `li` items, and the two `button` elements |
| [Popups stay inside a reserved scrollbar gutter and follow their anchor when the page reflows](#popups-stay-inside-a-reserved-scrollbar-gutter-and-follow-their-anchor-when-the-page-reflows) | Pages with `scrollbar-gutter: stable both-edges` or a forced vertical scrollbar; code that moves the comment editor, a menu, or an editor list by hand after the page reflows; tests that assert where the `autocomplete`, `dropdown`, and `handsontable` lists flip; custom editors that override `getDropdownHeight()` | Remove the offsets and reposition code you added to work around it; override `getWantedDropdownHeight()` instead |
| [The multi-select search field and options are shared controls](#the-multi-select-editors-search-field-and-options-are-shared-controls) | CSS, code, or tests that reach a `multiselect` option through its `div` or its `label[for]`, that read the search field's `aria-label`, that find the field by the `textbox` role or by the name "Search options", or that reach it as a child of its wrapper | Select options by `.ht-checkbox__input` and `.ht-checkbox__label`; read the field's accessible name, which now names the cell; find it by the `searchbox` role, with a descendant selector |
| [The comment textarea sits in a field](#the-comment-editors-textarea-sits-in-a-field-named-by-a-hidden-label) | CSS, code, or tests that reach the comment textarea through a child combinator from `.htComments`, that use the textarea's `parentNode`, or that read its `aria-label` | Use descendant selectors and `closest('.htComments')`; read the textarea's accessible name |
| [The toast and license popover close buttons are shared buttons](#the-toast-and-license-popover-close-buttons-are-shared-buttons) | CSS that styles `.ht-notification__close` or `.ht-license-popover__close`, its `::before` or `::after`; visual tests of the trial license popover | Style the toast close through `.handsontable .ht-button.ht-notification__close`; style the license close's `.ht-icon` instead of its pseudo-elements; update the baseline screenshots |
| [The **Filter by condition** select is a combobox with a list](#the-filter-by-condition-select-is-a-combobox-with-a-list) | CSS, code, or tests that reach into the condition select of the column menu: `.htUISelectCaption`, `.htUISelectDropdown`, or the `table`, `tr`, and `td` elements of `.htFiltersConditionsMenu` | Select the combobox, its value, and the list's `li` options by the new markup |
| [The pagination and sheets bar buttons are shared buttons](#the-pagination-and-sheets-bar-buttons-are-shared-buttons) | CSS that styles `.ht-button` across the grid; a page-wide focus outline on buttons; CSS that sets the font of these buttons through one 19.0 class; code that counts `.ht-button` elements | Scope rules and queries on `.ht-button` to the surface they mean; restore a focus outline with `.handsontable .ht-button.ht-button--ghost.ht-button--icon-only:focus-visible` and `!important` |
| [The `autocomplete` and `dropdown` lists are a listbox](#the-autocomplete-and-dropdown-lists-are-a-listbox) | CSS, code, or tests that reach into the list of an `autocomplete` or `dropdown` editor: `.autocompleteEditor`, or `.handsontable.listbox` and table cells of these two lists (the `handsontable` cell type keeps them); custom editors that extend `AutocompleteEditor` or `DropdownEditor` and use `htEditor`, `htContainer`, or `htOptions`; cells that set the `handsontable` option; CSS on `.handsontableEditor` for the `multiselect` editor | Target `.ht-editor__list` and `.ht-listbox__option`; read choices from the editor, not from a nested grid |
| [A menu item object with a predefined key keeps that item's action](#a-menu-item-object-with-a-predefined-key-keeps-that-items-action) | `contextMenu` or `dropdownMenu` arrays that hold an object whose `key` is a predefined item key, such as `{ key: 'row_above', name: '...' }` | Nothing if you meant to change that item. Give an unrelated item a key of its own |
| [A `dropdownMenu` entry with a `render` function is a section](#a-dropdownmenu-entry-with-a-render-function-is-a-section) | `dropdownMenu` arrays that hold an object with a `render` function | Rename a `render` property that is your own. To draw an item, use `renderer` |
| [Moving columns and rows adds menu items and a keyboard shortcut](#moving-columns-and-rows-adds-menu-items-and-a-keyboard-shortcut) | Grids with `contextMenu: true` and `manualColumnMove` or `manualRowMove`; apps that use <kbd>**Ctrl**</kbd>/<kbd>**Cmd**</kbd>+<kbd>**Alt**</kbd>+<kbd>**G**</kbd> themselves | Nothing, unless you want the 19.x context menu: remove the move keys in an `afterContextMenuDefaultOptions` listener added with `addHook()` and order index `2`, or list the items you want |
| [The filter panel is a section of the column menu](#the-filter-panel-is-a-section-of-the-column-menu) | `dropdownMenu` settings that list `filter_by_condition`, `filter_operators`, `filter_by_condition2`, `filter_by_value`, or `filter_action_bar`; menu hooks that look for those keys; CSS, code, or tests that reach the filter controls as `td` cells of the menu, or through their 19.x inner `input` elements; keyboard tests of the menu | Nothing for the five keys until 21.0, where they are removed: list `'filters'` and pick the parts with `filters.panel` and `filters.conditions`; select the parts by their class names without `td` |
| [Menus are lists, and `hotMenu` is removed](#menus-are-lists-and-hotmenu-is-removed) | CSS, code, or tests that reach into a context menu, column menu, submenu, or sheets bar menu through `table`, `tbody`, `tr`, `td`, `.htCore`, `.ht_master`, or `.wtHolder`; CSS that uses the 19.x class names of the menus or the filter panel (legacy, kept); code that reads `menu.hotMenu`; custom item renderers that use their first argument; keyboard tests that expect the arrow keys to skip disabled items; code that listens to the grid's keyboard hooks while a menu is open | Select items as `.ht-menu__item`; move to the `ht-menu` and `ht-filters-panel` class names when you can; read the menu through `getSelectedItem()`, `getSelectedIndex()`, and `getItemElement()`; read the grid instance from the renderer's first argument |

### 1. The list editors edit in a single-line input

The [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md),
[`dropdown`](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md), and
[`handsontable`](@/guides/cell-types/handsontable-cell-type/handsontable-cell-type.md) cell editors used to edit in a
`<textarea>`. In 20.0 they edit in an `<input type="text">`, the element the combobox pattern is defined for (ARIA in
HTML doesn't allow `role="combobox"` on a `<textarea>`). The [`text`](@/guides/cell-types/text-cell-type/text-cell-type.md)
and [`numeric`](@/guides/cell-types/numeric-cell-type/numeric-cell-type.md) editors keep the `<textarea>`.

The field keeps its class, `handsontableInput`, its `data-hot-input` and `tabindex="-1"` attributes, and its place in
the `handsontableInputHolder` element. It covers the edited cell as before, and the editor's `TEXTAREA` property keeps
its name, but holds an `HTMLInputElement`.

**Affects:** CSS that targets `textarea.handsontableInput`; code or tests that read the field of an open
`autocomplete`, `dropdown`, or `handsontable` editor as a `<textarea>`; subclasses of `AutocompleteEditor`,
`DropdownEditor`, or `HandsontableEditor` that assign a `<textarea>` to `TEXTAREA`; and cells or `source` labels whose
values hold line breaks.

**Do:** Target the field by its class, not by its tag. Keep the selector at least as specific as Handsontable's own
rule for the field, `.handsontableInputHolder .handsontableInput`, or the order in which the stylesheets load decides
which rule wins. In TypeScript, type the field as `HTMLInputElement`. Keep the values
of these cells on one line, or use a [`text`](@/guides/cell-types/text-cell-type/text-cell-type.md) cell, whose editor
keeps line breaks.

Before:

```css
.handsontable textarea.handsontableInput {
  font-weight: 600;
}
```

After:

```css
.handsontable .handsontableInputHolder .handsontableInput {
  font-weight: 600;
}
```

::: details Details: The list editors edit in a single-line input
- The field grows with long text in width only, up to the same limit as before. It stays as tall as the cell, and
  text longer than that width scrolls on one line instead of wrapping into a taller box.
- Queries in code and tests work the same way: `.handsontableInput`, or `input.handsontableInput` for these three
  editors only.
- Both elements have `value`, `selectionStart`, `selectionEnd`, `select()`, and `setSelectionRange()`, so code that
  uses only those works unchanged. Textarea properties such as `rows`, `cols`, or `wrap` are gone.
- A stored value with a line break opens without the line break. If you confirm it without typing, nothing is
  written, the value keeps its line break, and no undo step is recorded. If you edit the text, the saved value has no
  line break.
- <kbd>**Alt**</kbd> + <kbd>**Enter**</kbd>, and <kbd>**Ctrl**</kbd>/<kbd>**Cmd**</kbd> + <kbd>**Enter**</kbd> on a
  single cell, no longer add a line break in these editors. The editor stays open, as before.
  <kbd>**Ctrl**</kbd>/<kbd>**Cmd**</kbd> + <kbd>**Enter**</kbd> on a selection of several cells still fills them.

:::

### 2. The multi-select editor's search field has an `id` per grid

In 19.0, the search field of the `multiselect` editor had the same `id`, `ht-multi-select-editor-search-input`, in
every grid. A page with two grids that use the editor had two elements with one `id`, which HTML does not allow, and
`document.getElementById()` found only the first. In 20.0, the `id` starts with the grid's own id (`hot.guid`), for
example `ht_1a2b3c4d5e6f7a8b-ht-multi-select-editor-search-input`, so it is unique on the page. The field keeps its
`ht-multi-select-editor-search-input` class.

**Affects:** Stylesheets, scripts, and tests that find the `multiselect` editor's search field with
`#ht-multi-select-editor-search-input` or `getElementById('ht-multi-select-editor-search-input')`. Such a selector
now matches nothing.

**Do:** Select the field by its class. The `id` selector outranked every rule in the Handsontable stylesheet, and the
class alone does not: the stylesheet styles the field with
`.ht-multi-select-editor__holder .ht-multi-select-editor input.ht-multi-select-editor-search-input`, and again for `:hover` and
`:focus`, so a `color` or `border-color` rule on the class alone changes nothing. Put `.handsontable`, the class of the
grid's root element, in front of that selector, and repeat it for each state you style. In a script, query the grid's
root element, so a page with more than one grid finds the right field.

Before:

```css
#ht-multi-select-editor-search-input {
  color: #1a42e8;
}
```

```js
const searchField = document.getElementById('ht-multi-select-editor-search-input');
```

After:

```css
.handsontable .ht-multi-select-editor__holder .ht-multi-select-editor input.ht-multi-select-editor-search-input,
.handsontable .ht-multi-select-editor__holder .ht-multi-select-editor input.ht-multi-select-editor-search-input:hover,
.handsontable .ht-multi-select-editor__holder .ht-multi-select-editor input.ht-multi-select-editor-search-input:focus {
  color: #1a42e8;
}
```

```js
const searchField = hot.rootElement.querySelector('.ht-multi-select-editor-search-input');
```

### 3. Left and right arrow keys move across the columns of the `handsontable` editor list

In the [`handsontable`](@/guides/cell-types/handsontable-cell-type/handsontable-cell-type.md) cell editor,
<kbd>**←**</kbd> and <kbd>**→**</kbd> used to move the caret in the editor's input, or close the editor when you
opened it by typing. In 20.0, after you highlight a row of the list with <kbd>**↓**</kbd> or <kbd>**↑**</kbd>, and
while the list is shown and has more than one column, they move the highlight to the previous or next column. The
highlight stops at the first and the last column. In a right-to-left layout, <kbd>**←**</kbd> moves to the next column
and <kbd>**→**</kbd> to the previous one. The focus and the caret stay in the input.

With [`ariaTags`](@/api/options.md#ariatags) on, the editor's input is also a combobox with a grid popup now: the
list is a `grid` named after the edited cell, and the input names the highlighted cell through
`aria-activedescendant`. The list follows the main grid's `ariaTags` setting, where it used to be built with
`ariaTags: false`. Its root has the role `grid`, not `treegrid`, and its cells and scroll holders carry no `tabindex`,
because the focus stays in the input.

**Affects:** Users who press <kbd>**←**</kbd> or <kbd>**→**</kbd> in a `handsontable` editor with a multi-column list
after highlighting a row; `beforeKeyDown` hooks or custom shortcuts that expect those keys to reach the grid then;
code or CSS that relies on the nested grid having no ARIA roles, or queries `[role="treegrid"]` or `td[tabindex]` in
it; and subclasses of `HandsontableEditor`, which inherit the combobox role, the grid popup, and the two keys.

**Do:** To move the caret or leave the cell with <kbd>**←**</kbd> and <kbd>**→**</kbd>, press <kbd>**↑**</kbd> above
the first row to clear the highlight first, or use a list of one column. To build the nested grid without ARIA roles,
as before, set `ariaTags: false` in the cell's `handsontable` option. The input stays a combobox, and it no longer
points at the list.

```js
columns: [{
  type: 'handsontable',
  handsontable: {
    data: products,
    ariaTags: false,
  },
}],
```

::: details Details: Left and right arrow keys move across the columns of the handsontable editor list
- With no row highlighted, or in a list of one column, <kbd>**←**</kbd> and <kbd>**→**</kbd> work as before.
- A row the editor highlights by itself doesn't count: with [`strict`](@/api/options.md#strict) on, the list opens
  with its first row highlighted, and <kbd>**←**</kbd> and <kbd>**→**</kbd> work as before until you press
  <kbd>**↓**</kbd> or <kbd>**↑**</kbd>.
- The [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md) and
  [`dropdown`](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md) editors keep the caret keys.
- <kbd>**↑**</kbd> and <kbd>**↓**</kbd> keep the highlighted column instead of going back to the first one.
- <kbd>**Enter**</kbd> and <kbd>**Tab**</kbd> write the value of the highlighted cell, as a click on that cell always
  did. With a cell of the first column highlighted, they write what they wrote before.

:::

### 4. The column menu opens clear of its button when it opens above it

When there is no room below a column header's menu button, the [column menu](@/guides/accessories-and-menus/column-menu/column-menu.md)
opens above the button. It used to end level with the bottom of the button's icon, so it covered the button, and a
second press on the button reached the menu instead. In 20.0, the menu ends 4px above the button's top edge, which is
the gap the sheets bar keeps around its menu buttons. That moves the menu up by the height of the button: 24px on the
`main` and `horizon` themes, 22px on `classic`. The menu opens the same way from the button and from
<kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**↓**</kbd>. When there is no room above the button
either, the menu keeps its top edge at the top of the viewport, as before. A menu that opens below the button does not move.

**Affects:** Visual tests that capture a column menu opened near the bottom of the viewport, and code that reads the
menu's position.

**Do:** Update the baseline screenshots of such tests. No API changed.

### 5. A grid loaded inside an iframe listens to its parent page again

Since 18.0, a grid whose page was loaded inside an iframe did not find the windows above it. A press in the
parent page did not close an open context menu or column menu, and the grid kept the keyboard. In 20.0 the
grid finds every parent window again, as it did before 18.0: a press in the parent page closes the open
menus, and the grid stops listening to the keyboard.

**Affects:** Pages that load Handsontable inside an iframe, and code that expects the grid to keep the
keyboard after a press outside the iframe.

**Do:** To give the keyboard back to the grid, call [`listen()`](@/api/core.md#listen) after the press.

### 6. Menus in a `uiContainer` open at their anchor

A context menu or column menu that renders in a [`uiContainer`](@/api/options.md#contextmenu) used to open away
from the cell or header button that opened it in three cases: the grid sat two or more iframes below the
`uiContainer`, the grid's iframe had a border, or the `uiContainer` sat inside a positioned, transformed, or
scrolled element. In 20.0 the menu opens next to its anchor in all three cases. Menus in the default container
don't move, unless `<body>` or `<html>` is positioned or transformed: there they now open at their anchor too.
For example, with `body { position: relative }` and the default 8px body margin, a context menu used to open
8px to the right of and below the pointer.

**Affects:** Code or CSS that moves these menus by hand to make up for the offset, pages whose `<body>` or
`<html>` is positioned or transformed, and tests that assert the old position.

**Do:** Remove the offset your code or CSS adds.

### 7. The comment editor follows its cell, and the multi-select list comes back after a scroll

The [comment](@/guides/cell-features/comments/comments.md) editor used to stay where it opened when an element that
contains the grid scrolled, or when the window was resized, so it no longer sat next to its cell. In 20.0 it moves
with its cell in both cases. It hides when its cell leaves the window, or when the scrolled element no longer shows
the cell, unless the user is typing in it. The grid's own scroll still hides the editor, except while the user types in
it: the editor then moves with its cell. It keeps the size the user gave it: a window too small for the editor
shrinks it on screen, and the saved size comes back when the window grows again. `showAtCell()` on a row the grid
has not rendered returns `false` and shows nothing; in 19.0 it threw an error.

The [`multiselect`](@/guides/cell-types/multiselect-cell-type/multiselect-cell-type.md) editor's list hides when the
edited cell scrolls out of view. In 19.0 the list never came back: the cell stayed in edit mode with no list. In
20.0 the list comes back when the cell scrolls into view again, with the picks, the search text, and its scroll
position, and the focus returns to the search field or option that had it. While the list is hidden, the arrow keys
do nothing, and the editor's `isOpened()` returns `false`, as it does for the other list editors.

**Affects:** Code or tests that read the comment editor's position after an ancestor scroll or a window resize; code
that repositions the comment editor, or hides it, to work around it staying behind; and code that closes or reopens a
`multiselect` editor after its cell scrolled out of view.

**Do:** Nothing, unless your code worked around the old behavior. Remove such a workaround: the editor and the list
now follow their cells themselves.

### 8. A column or cell `type` drops the options of a higher-level type

A cell type is a set of options: a `date` column gets a `valueFormatter`, a `validator`, and a `sourceDataValidator`
from it. In 19.0, a `type` set on a column or a cell wrote only the options its own cell type declares, and kept every
other option of the type set at a higher level. A `text` cell in a `date` column kept the date `valueFormatter` and
rendered `#bad-value#`, and a `text` column in a grid with `type: 'numeric'` kept the numeric `validator` and
`valueSetter`. In 20.0, the column or cell drops those options. Each option takes the value it would have without the
higher-level type: a value you set at a higher level, or its default. The `editor` and the `renderer` don't change.

**Affects:** Grids with a `type` on a column or a cell under a grid or a column with another `type`, which rely on an
option of the higher-level type that the lower `type` doesn't declare: for example, a `text` column that is still
validated by the grid's `numeric` validator, a `text` cell of a `dropdown` column that keeps `strict` and `filter`, or a
`text` column of a `password` grid that still blocks copying.

**Do:** Set the options you need next to the lower `type`.

Before:

```js
const hot = new Handsontable(container, {
  type: 'numeric',
  columns: [
    { type: 'text' },
  ],
});
```

After:

```js
const hot = new Handsontable(container, {
  type: 'numeric',
  columns: [
    {
      type: 'text',
      validator: 'numeric',
    },
  ],
});
```

::: details Details: A column or cell type drops the options of a higher-level type
- An option you set next to the higher-level `type` still applies: a `date` column with its own `valueFormatter` keeps
  it on a `text` cell.
- An option you set next to the higher-level `type` to the value that type already declares (the same function) counts
  as part of the type, and the lower `type` drops it. Set it next to the lower `type` instead.
- A custom cell type that declares no `editor` or `renderer` keeps the ones it inherits, as before.
- A `text` column in a `numeric` grid stores typed values as text, because it no longer gets the numeric `valueSetter`.

:::

### 9. A custom editor built on `BaseEditor` gets the editor's keyboard shortcuts

A custom editor that extends [`BaseEditor`](@/api/baseEditor.md) used to keep the grid's keyboard shortcuts
while it was open, unless its `open()` method activated the `editor` shortcut context itself, as every built-in
editor that opens a field does. <kbd>**Enter**</kbd> did not save the value, <kbd>**Escape**</kbd> did not cancel the edit,
<kbd>**Backspace**</kbd> and <kbd>**Delete**</kbd> emptied the selected cell instead of editing the field's text,
and <kbd>**Ctrl**</kbd>/<kbd>**⌘**</kbd>+<kbd>**A**</kbd> selected the grid instead of the field's text. In 20.0, `beginEditing()` activates the `editor` context before it
calls `open()`, so a custom editor gets the same keys as a built-in one:

- <kbd>**Enter**</kbd> saves the value and moves the selection, as set by [`enterMoves`](@/api/options.md#entermoves).
- <kbd>**Ctrl**</kbd>/<kbd>**⌘**</kbd>+<kbd>**Enter**</kbd> saves the value in every selected cell.
- <kbd>**Escape**</kbd> closes the editor without saving.
- <kbd>**Tab**</kbd>, <kbd>**Page Up**</kbd>, and <kbd>**Page Down**</kbd> save the value and move the selection.
- In an editor opened with <kbd>**Enter**</kbd>, <kbd>**F2**</kbd>, or a double-click, the arrow keys stay in the
  field. In an editor opened by typing, they save the value and move the selection.
- Other keys, such as <kbd>**Backspace**</kbd>, <kbd>**Delete**</kbd>, and <kbd>**Ctrl**</kbd>/<kbd>**⌘**</kbd>+<kbd>**A**</kbd>,
  reach the field.

The `grid` context comes back when editing finishes, as before. An `open()` that activates another context keeps
it, because `beginEditing()` switches the context before it calls `open()`.

**Affects:** Custom editors that extend `BaseEditor` and do not activate a shortcut context in `open()`, in
particular editors that save on <kbd>**Enter**</kbd> or cancel on <kbd>**Escape**</kbd> in a listener of their own,
or that rely on a grid shortcut while they are open. This includes Vue 3 editors, which are `BaseEditor` classes, and React
editors built with the `useHotEditor` hook alone, without the `EditorComponent` component. The built-in editors, `EditorComponent` editors in React, and
component editors in Angular already activate the `editor` context. An editor that overrides `beginEditing()`
without calling `super.beginEditing()` is not affected and keeps the context it had.
An editor that closes itself by calling `close()` now keeps the `editor` context, because the editor still counts as
open. If it was opened with <kbd>**Enter**</kbd>, <kbd>**F2**</kbd>, or a double-click, the arrow keys then do
nothing, and only <kbd>**Enter**</kbd>, <kbd>**Tab**</kbd>, <kbd>**Escape**</kbd>, or a click on a cell brings the
grid's keys back. If it was opened by typing, an arrow key saves what the hidden field holds and moves the selection.
End the edit with `finishEditing()` or `cancelChanges()` instead.

**Do:** Remove your own <kbd>**Enter**</kbd> and <kbd>**Escape**</kbd> handling, which now runs beside the built-in
one. After an <kbd>**Enter**</kbd> listener that calls `finishEditing()`, the built-in <kbd>**Enter**</kbd> still runs: the
editor opens again on the same cell, and when the validator rejects the value under `allowInvalid: false`,
`beforeChange` and the validator run twice. To keep such a listener, call `event.stopPropagation()` in it, or return
`false` from a [`beforeKeyDown`](@/api/hooks.md#beforekeydown) callback, so the built-in shortcut does not run.

The same goes for a control inside your editor, such as a button or a list. <kbd>**Enter**</kbd>,
<kbd>**Tab**</kbd>, and <kbd>**Escape**</kbd> pressed on it save or cancel the edit, and their default action does
not run, so <kbd>**Enter**</kbd> does not press a focused button. If the control needs one of these keys, call
`event.stopPropagation()` in its `keydown` listener, or return `false` from a `beforeKeyDown` callback.

Keep your editor's element inside `hot.rootElement` or `hot.rootPortalElement`. The grid stops listening to the
keyboard when the focus moves outside them, so an editor appended to `document.body` gets none of these keys.

To keep the grid's shortcuts while a class editor (JavaScript or Vue 3) is open, activate the `grid` context at the
end of `open()`:

```js
open() {
  // ...show the editor
  this.hot.getShortcutManager().setActiveContextName('grid');
}
```

In React, an editor built with `EditorComponent` cannot use this opt-out, because `EditorComponent` activates the
`editor` context after your `onOpen` callback runs. An editor built with the `useHotEditor` hook alone can: call
`setActiveContextName('grid')` in its `onOpen` callback, on the instance from your `HotTable` ref.

### 10. The pagination page size select is wrapped in a field

In 19.0, the pagination bar's page size select sat in a `div.ht-page-size-section__select-wrapper`, a direct child of
`.ht-page-size-section`, and was named by its `aria-label`. In 20.0, the select is the same control the rest of the
grid's UI uses:

- The box around the select is inside a new `div.ht-field`. The box keeps its `ht-page-size-section__select-wrapper`
  class and also carries `ht-field__control` and `ht-field__control--select`.
- The select has the `ht-select` class, keeps `name="pageSize"`, and is named by a visually hidden `<label>` instead of
  an `aria-label` attribute. A screen reader reads the same name.
- The arrow icon keeps its `ht-page-icon` class and also carries `ht-field__icon`.

The visible "Page size" text and the look of the bar don't change.

**Affects:** Stylesheets, scripts, and tests that reach the box with a child combinator from the section
(`.ht-page-size-section > .ht-page-size-section__select-wrapper`), or that read the select's `aria-label`.

**Do:** Use a descendant selector, and read the select's accessible name instead of its attribute.

Before:

```css
.ht-page-size-section > .ht-page-size-section__select-wrapper {
  outline: 1px solid #1a42e8;
}
```

After:

```css
.ht-page-size-section .ht-page-size-section__select-wrapper {
  outline: 1px solid #1a42e8;
}
```

### 11. A sheet tab is a `<button>` element

In 19.0, each tab of the sheets bar was a `div.ht-sheets-bar__tab` with `role="button"`. In 20.0, it is a
`<button type="button" class="ht-sheets-bar__tab">`, with no `role` attribute: the browser gives it the button role,
its name, and its keys. While you rename a tab, the tab is a `div.ht-sheets-bar__tab` that holds the name field,
because a field cannot sit inside a button. The tab is a `<button>` again when the rename ends. The look of the bar
doesn't change.

**Affects:** Stylesheets, scripts, and tests that select a tab by `div.ht-sheets-bar__tab` or by
`[role="button"].ht-sheets-bar__tab`, and code that keeps a reference to a tab element across a rename.

**Do:** Select tabs by their class alone, and find a tab again after a rename starts or ends.

Before:

```js
const tabs = document.querySelectorAll('div.ht-sheets-bar__tab[role="button"]');
```

After:

```js
const tabs = document.querySelectorAll('.ht-sheets-bar__tab');
```

### 12. The Filter by value list is a list of checkboxes

In 19.0, the **Filter by value** list of the [column filter](@/guides/columns/column-filter/column-filter.md) menu
was a Handsontable instance of its own, nested in the menu: a `div.htUIMultipleSelectHot` with a table whose cells
each held a checkbox. In 20.0, it is a `ul.ht-filters-value-list` with one `li.ht-filters-value-list__item` per
value, and each item holds a native checkbox in a `label`. The list draws only the items near its visible part, as
before. The elements around it keep their class names: `.htUIMultipleSelect`, `.htUIMultipleSelectSearch`,
`.htUISelectionControls`, `.htUISelectAll`, and `.htUIClearAll`.

Three more things change in the same section of the menu:

- **Select all** and **Select none** are `button` elements. In 19.0, each was an `a` with the `button` role.
- A value too long for the list is cut with an ellipsis, and its full text is in the `title` of the label. In 19.0,
  the list scrolled sideways.
- With [`ariaTags`](@/api/options.md#ariatags) on, the search field sits in an element with the `search` role, and
  after each search a screen reader hears how many values the list shows, for example "2 of 5 values shown".

**Affects:** Stylesheets, scripts, and tests that select `.htUIMultipleSelectHot`, the list's `table`, `tr`, or `td`
elements, the `.htCheckboxRendererLabel` and `.htCheckboxRendererInput` classes inside the list, or
`.htUISelectAll a` and `.htUIClearAll a`. Such a selector now matches nothing. Code that reads the list as a
Handsontable instance has nothing to read: the list fires no Handsontable hooks of its own.

**Do:** Select the list, its items, and the two buttons by the new markup.

Before:

```css
.htUIMultipleSelectHot td label {
  font-style: italic;
}

.htUISelectAll a,
.htUIClearAll a {
  text-decoration: underline;
}
```

```js
const firstValue = document.querySelector('.htUIMultipleSelectHot tr:first-child input[type="checkbox"]');
```

After:

```css
.handsontable .ht-filters-value-list__item .ht-checkbox__label {
  font-style: italic;
}

.handsontable .htUISelectAll,
.handsontable .htUIClearAll {
  text-decoration: underline;
}
```

```js
const firstValue = document.querySelector('.ht-filters-value-list li:first-child input[type="checkbox"]');
```

::: details Details: The Filter by value list is a list of checkboxes
- The keys you already use work as before: <kbd>**↓**</kbd> in the search field moves to the first value,
  <kbd>**↑**</kbd> on the first value moves back, <kbd>**Space**</kbd> and <kbd>**Enter**</kbd> check or uncheck a
  value, and <kbd>**Tab**</kbd> leaves the list.
- <kbd>**Home**</kbd>, <kbd>**End**</kbd>, <kbd>**Page Up**</kbd>, and <kbd>**Page Down**</kbd> now move through the
  list. In 19.0, they did nothing there.
- The room above the first value stays in place while the list scrolls. In 19.0, it scrolled away with the values.
- A hook added with `Handsontable.hooks.add()` runs for every Handsontable instance on the page. In 19.0, that
  included the list, so such a hook ran for it too, for example `modifyAutoColumnSizeSeed` once per listed value.
  In 20.0, it does not.
- The values, their order, the checked state, [`searchMode`](@/api/options.md#filters), and the
  [`modifyFiltersMultiSelectValue`](@/api/hooks.md#modifyfiltersmultiselectvalue) hook work as before.

:::

### 13. Popups stay inside a reserved scrollbar gutter and follow their anchor when the page reflows

Three changes make the popups around the grid place themselves against the page more exactly.

First, a popup now measures the room it has against the box a `position: fixed` element is laid out in. A page
with `scrollbar-gutter: stable both-edges` reserves a gutter on both edges of the window, even where the browser
draws no scrollbar, and a page with a forced vertical scrollbar reserves one on the inline-end edge. In 19.0 the
popups read the window's width instead. The comment editor opened 15px away from its cell on a page with a gutter,
the context menu could open in the gutter, an `autocomplete`, `dropdown`, or `handsontable` list in an RTL page
that the window scrolls could overhang it, and the comment editor could run under the scrollbar of a page too
short to scroll. In 20.0 each of them stays inside the box. A page with no reserved gutter and no scrollbar that takes room
sees no change from this part, but it gets the next two.

Second, a popup follows its anchor when the page reflows. Content inserted above the grid, an image that loads, or a
sibling that grows moves the grid without a `scroll` or `resize` event. In 19.0 the open comment editor, editor
lists, and menus stayed where they were, away from their cell. In 20.0 the comment editor, the `autocomplete`,
`dropdown`, `handsontable`, and `multiselect` lists, the context menu, and the column menu move with the grid.
The context menu and the column menu also follow two moves that 19.0 ignored: a window resize that moves the grid
on the page, and a scroll of the window under a grid in a `position: fixed` box. In 19.0 an open menu stayed where
it opened in both cases. A context menu or column menu closes when the grid leaves the document or something hides
it, such as a closed tab or accordion panel. A context menu that you open through the API at a point of your own, with
no cell or header as its anchor, stays where you put it. A browser without `IntersectionObserver` keeps the 19.0
behavior. A menu that you render in the parent document of a grid in an iframe (a `uiContainer` in the parent) does
not follow a reflow of the parent page that moves the iframe.

Third, the `autocomplete`, `dropdown`, and `handsontable` lists decide whether to open above their cell from the
height the list wants, not from the height the room around the cell trimmed it to. In 19.0 a trimmed list flipped up
to one row of scrolling later than a list that fit. In 20.0 a list opens above its cell when the room below cannot
hold the whole list and the room above is larger than the room below plus the cell's height. A custom editor that
overrides `getDropdownHeight()` no longer changes that decision: override `getWantedDropdownHeight()` instead.

**Affects:** Pages with `scrollbar-gutter: stable both-edges` or a forced vertical scrollbar, code or CSS that
moves a popup by hand to make up for the gutter or for a reflow, tests that assert the scroll position at which
an `autocomplete`, `dropdown`, or `handsontable` list flips, and custom editors that override `getDropdownHeight()`.

**Do:** Remove the offsets and the repositioning code you added to work around it. Update any test that pins the
scroll position of the flip. In a custom editor, move a `getDropdownHeight()` override that sizes the list for the
flip to `getWantedDropdownHeight()`.
### 14. The multi-select editor's search field and options are shared controls

In 19.0, the `multiselect` editor drew its search field and its options with its own markup. In 20.0, both are the
same controls the rest of the grid's UI uses. The options look the same. The search field takes the look of the
grid's other search fields.

The search field:

- The input is now `type="search"`, so its role is `searchbox` instead of `textbox`. It keeps its
  `ht-multi-select-editor-search-input` class and its `id`, and also carries `ht-input` and `ht-input--search`.
- The input sits in a new `div.ht-field`, inside a `div.ht-field__control` box. The field is inside the
  `.ht-multi-select-editor-search-input-wrapper` element, which stays.
- A visually hidden `<label>` names the input, instead of an `aria-label` attribute. The name now holds with
  `ariaTags: false` too.
- The search field and the list are named after the edited cell, as every other editor is: "Search options for
  Colors, row 2" and "Select options for Colors, row 2", instead of "Search options" and "Select options". A cell in a
  row with a custom row header reads that header, for example "Select options for Colors, Q2".
- The search icon keeps its `ht-multi-select-editor-search-icon` class and also carries `ht-field__icon`.
- The search field's border, paddings, placeholder color, and icon come from the shared search input. The icon is
  drawn at full opacity, at the theme's icon size (`--ht-icon-size`, 12px in the classic theme) instead of a fixed
  16px, and the text starts `--ht-input-horizontal-padding` plus the icon size from the field's edge instead of 32px.
- <kbd>**Escape**</kbd> closes the editor, as before. The browser does not clear the field first.

Each option:

- The `<li>` holds a `label.ht-checkbox`, which wraps the checkbox and the option's text. The `<div>` around the
  checkbox and the separate `label[for]` element are gone.
- The checkbox carries `ht-checkbox__input` and keeps its `id`, `data-value`, `data-index`, and `data-key`. The text
  sits in a `span.ht-checkbox__label`.
- The `<li>` keeps its `ht-multi-select-editor-item-selected` and `ht-multi-select-editor-item-disabled` classes.
- An option that the `maxSelections` limit blocks stays in the arrow key path. With `ariaTags` on, it says it is
  disabled.

With `ariaTags: false`, the editor's list container no longer gets `role="group"` or an `aria-label`. The rest of the
editor's ARIA was already off with that setting.

**Affects:** Stylesheets, scripts, and tests that reach an option through `li > div > input` or
`.ht-multi-select-editor li label`, that follow the label's `for` attribute, that read the search field's
`aria-label`, that find the search field by the `textbox` role, by `[type="text"]`, or as a child of
`.ht-multi-select-editor-search-input-wrapper` (`wrapper > input`, `wrapper > .ht-multi-select-editor-search-icon`),
or that find the search field or the list by the names "Search options" or "Select options".

**Do:** Select an option's checkbox by `.ht-checkbox__input` and its text by `.ht-checkbox__label`. Read the search
field's accessible name, not its attribute, and find it by the `searchbox` role. Reach the search field and its icon
from the wrapper with a descendant selector, not a child combinator. Find the search field and the list by the names
that include the cell. The four phrases of these names are new in 20.0 (`EDITOR_MULTISELECT_LIST_LABEL`,
`EDITOR_MULTISELECT_SEARCH_LABEL`, and their `_ROW_HEADER` forms for a row with a custom row header). A custom
language dictionary reads them in English until it translates them, with the `[column]` and `[row]` placeholders.

Before:

```css
.ht-multi-select-editor li div input {
  accent-color: #1a42e8;
}

.ht-multi-select-editor li label {
  font-weight: 600;
}
```

After:

```css
.ht-multi-select-editor li .ht-checkbox__input {
  accent-color: #1a42e8;
}

.ht-multi-select-editor li .ht-checkbox__label {
  font-weight: 600;
}
```

### 15. The comment editor's textarea sits in a field named by a hidden label

In 19.0, the comment editor's `textarea.htCommentTextArea` was a direct child of `div.htComments`, and an
`aria-label` attribute named it. In 20.0, the textarea is the same control the rest of the grid's UI uses:

- The textarea sits in a new `div.ht-field`, inside a `div.ht-field__control` box, in `div.htComments`.
- The textarea keeps its `htCommentTextArea` class, also carries `ht-textarea`, and gets an `id`.
- A visually hidden `<label>` names the textarea, for example "Comment for Note, row 2", instead of an `aria-label`
  attribute. A screen reader reads the same name, and the name now holds with `ariaTags: false` too.

The look of the editor, its size, and its resize grip don't change. Every class of the editor stays.

**Affects:** Stylesheets, scripts, and tests that reach the textarea with a child combinator
(`.htComments > .htCommentTextArea`), that use the textarea's `parentNode` as the `.htComments` element, or that read
its `aria-label`.

**Do:** Use a descendant selector, find the editor's box with `closest('.htComments')`, and read the textarea's
accessible name instead of its attribute.

Before:

```css
.htComments > .htCommentTextArea {
  font-family: Georgia, serif;
}
```

```js
const commentBox = document.querySelector('.htCommentTextArea').parentNode;
```

After:

```css
.htComments .htCommentTextArea {
  font-family: Georgia, serif;
}
```

```js
const commentBox = document.querySelector('.htCommentTextArea').closest('.htComments');
```

### 16. The toast and license popover close buttons are shared buttons

In 19.0, a notification toast (`button.ht-notification__close`) and the trial license popover
(`button.ht-license-popover__close`) each styled their close button with rules of their own. In 20.0, both close
buttons are the borderless icon button the rest of the grid's UI uses. The toast's close button takes its colors and
sizes from the theme variables (`--ht-icon-button-*`). The license popover's close button takes only its size and
corner radius from them, and follows the popover's text color, so a change to `--ht-icon-button-icon-color` does not
reach it:

- Each close button also carries `ht-button`, `ht-button--ghost`, and `ht-button--icon-only`. Its icon also carries
  `ht-button__icon`, and `ht-notification__close-icon` or `ht-license-popover__close-icon`.
- The toast's close button looks and sizes as before. The rules of `.handsontable .ht-button--ghost` now set its
  color, hover fill, corner radius, and focus outline. They are more specific than a rule on `.ht-notification__close`
  alone.
- The license popover's close button is now 24 by 24 px. In 19.0 it was 20 px, with a larger invisible pointer target
  around it. Its glyph is an `<i class="ht-icon ht-icon-chip-close">` element, not a "✕" character in its `::before`:
  the theme's close icon, or a close icon of the popover's own when you load a stylesheet without icons
  (`-no-icons`). A light fill shows under the pointer. Its center doesn't move.

**Affects:** Stylesheets that style `.ht-notification__close` with a selector of one class, stylesheets that style
`.ht-license-popover__close::before` or `::after`, and visual tests of the trial license popover.

**Do:** Style the toast's close button through `.handsontable .ht-button.ht-notification__close`. Style the license
close button's icon through its `.ht-icon` element, with a selector more specific than the Handsontable stylesheet's.
Update the baseline screenshots of the license popover.

Before:

```css
.ht-notification__close {
  color: #1a42e8;
}

.ht-license-popover__close::before {
  font-size: 16px;
}
```

After:

```css
.handsontable .ht-button.ht-notification__close {
  color: #1a42e8;
}

.ht-license-badge-wrapper .ht-license-popover .ht-license-popover__close .ht-icon:not(.ht-icon--external) {
  inline-size: 20px;
  block-size: 20px;
}
```

### 17. The Filter by condition select is a combobox with a list

In 19.0, the **Filter by condition** select of the [column filter](@/guides/columns/column-filter/column-filter.md)
menu was a `div.htUISelect` with a caption (`.htUISelectCaption`), and its list of conditions was a Handsontable
instance of its own: a menu, `.htFiltersConditionsMenu.htMenu`, with one table row per condition. In 20.0, the
`div.htUISelect` holds a `div.ht-select` with `role="combobox"` (a `button.ht-select` when `ariaTags` is `false`) whose `span.ht-select__value` shows the chosen condition, and the list
is a `ul.ht-listbox` with one `li.ht-listbox__option` per condition, inside `div.ht-popup.htFiltersConditionsMenu`.
The list keeps the `htSelectUI` and `htFiltersConditionsMenu` class names, its place under the select, and its look.

With [`ariaTags`](@/api/options.md#ariatags) on, the select is a `combobox` named "Filter by condition", the second
select is named "Second condition", and the list is a `listbox` of `option` elements. In 19.0, the select was a
`listbox` and each condition a `menuitem`.

**Affects:** Stylesheets, scripts, and tests that select `.htUISelectCaption`, `.htUISelectCaptionLabel`,
`.htUISelectDropdown`, `.htFiltersConditionsMenu.htMenu`, or the `table`, `tr`, and `td` elements of the list. Such a
selector now matches nothing. Code that reads the text of `.htUISelect` gets the select's name before the chosen
condition, because the element holds a visually hidden `label`.

**Do:** Select the combobox, its value, and the options by the new markup.

Before:

```css
.htFiltersConditionsMenu td {
  font-style: italic;
}
```

```js
const chosen = document.querySelector('.htFiltersMenuCondition .htUISelectCaption').textContent;
const options = document.querySelectorAll('.htFiltersConditionsMenu tbody td');
```

After:

```css
.handsontable.htFiltersConditionsMenu .ht-listbox__option {
  font-style: italic;
}
```

```js
const chosen = document.querySelector('.htFiltersMenuCondition .ht-select__value').textContent;
const options = document.querySelectorAll('.htFiltersConditionsMenu .ht-listbox__option');
```

::: details Details: The Filter by condition select is a combobox with a list
- <kbd>**Enter**</kbd> and <kbd>**Space**</kbd> open the list and choose a condition, and <kbd>**Escape**</kbd>
  closes the list and leaves the menu open, as before. <kbd>**↓**</kbd> and <kbd>**↑**</kbd> on the closed select now
  open the list. In 19.0, they did nothing there.
- The list opens with the chosen condition highlighted. In 19.0, it opened with the first condition highlighted.
- The `div.htUISelect` wrapper is no control any more: a click on it outside the combobox does not open the list, and it
  carries no `tabindex` and, with [`ariaTags`](@/api/options.md#ariatags) on, no `role="listbox"`. The combobox
  inside it takes the click, `tabindex="-1"`, and the `combobox` role.
- A typed character moves to the next condition that starts with it.
- Both lists stay in the document while closed, hidden, and an open list carries the `data-ht-open` attribute. In
  19.0, a closed list held no rows. When both lists were opened, the one opened last comes last in the document.
- A separator between two groups of conditions is a line above the first condition of the group
  (`.ht-listbox__option--separated`). In 19.0, it was a row of its own.
- A click on the select no longer selects the menu row around it, and opening the list no longer scrolls the window.
- A hook added with `Handsontable.hooks.add()` no longer runs for the list, which is no Handsontable instance.
- The conditions, their order, [`availableConditions`](@/api/options.md#filters), and the Filters API work as
  before.

:::

### 18. The pagination and sheets bar buttons are shared buttons

In 19.0, the four page buttons of the pagination bar (first, previous, next, last) and the four icon buttons of the
sheets bar (add sheet, all sheets, scroll backward, scroll forward) were plain `<button>` elements with classes of their
own. In 20.0, they are built as the borderless icon button the rest of the grid's UI uses. Their look and behavior
don't change, but more of the grid's button rules now reach them:

- Each button also carries `ht-button`, `ht-button--ghost`, and `ht-button--icon-only`. Its icon also carries
  `ht-button__icon`.
- The class names the buttons had in 19.0 stay: `ht-page-navigation-section__button` and `ht-page-first`,
  `ht-page-prev`, `ht-page-next`, or `ht-page-last` on the page buttons; `ht-sheets-bar__button` and
  `ht-sheets-bar__add`, `ht-sheets-bar__all`, `ht-sheets-bar__page-prev`, or `ht-sheets-bar__page-next` on the
  sheets bar buttons.
- The theme variables `--ht-pagination-button-*` still set their colors and borders. Their size, padding, corner
  radius, and focus border don't change.
- A rule your stylesheet sets on `.ht-button` (for example `.handsontable .ht-button`, which styled the dialog and
  empty data state buttons in 19.0) now reaches these buttons too, for every property the bars do not set themselves.
- A focus outline your stylesheet sets on buttons no longer shows on these buttons, even when it is marked
  `!important`. The bars mark the focus with a border and take every outline off with `outline: none !important`, in
  `.handsontable.ht-pagination .ht-page-navigation-section__button:focus` and
  `.handsontable.ht-sheets-bar .ht-sheets-bar__button:focus-visible`. Both rules are more specific than a rule on the
  element alone, such as `button:focus-visible`. To bring the outline back, set it on a more specific selector and
  mark it `!important`, for example `.handsontable .ht-button.ht-button--ghost.ht-button--icon-only:focus-visible`.
- A font, line height, `box-sizing`, or `transition` set on one 19.0 class name alone loses to the shared button's
  rules. Give such a rule a selector more specific than `.handsontable .ht-button`.

**Affects:** Stylesheets that style `.ht-button` for the whole grid; stylesheets that set a focus outline on buttons
for the whole page; stylesheets that set the font or the transition of these buttons through one 19.0 class name;
and code that queries `.ht-button` elements in the element that holds the grid, or in the `uiContainer` you set for a
bar, and counts or changes them. The bars are not inside `hot.rootElement`, so a query there does not return their
buttons.

**Do:** Scope a rule or query on `.ht-button` to the surface you mean, for example `.ht-dialog .ht-button`, or leave
the bars out with `:not(.ht-page-navigation-section__button):not(.ht-sheets-bar__button)`. Restore a page-wide focus
outline on these buttons with the selector above.

Before:

```css
.handsontable .ht-button {
  box-shadow: 0 1px 2px rgb(0 0 0 / 20%);
}

button:focus-visible {
  outline: 2px solid #1a42e8 !important;
}
```

After:

```css
.handsontable .ht-button:not(.ht-page-navigation-section__button):not(.ht-sheets-bar__button) {
  box-shadow: 0 1px 2px rgb(0 0 0 / 20%);
}

button:focus-visible,
.handsontable .ht-button.ht-button--ghost.ht-button--icon-only:focus-visible {
  outline: 2px solid #1a42e8 !important;
}
```

### 19. The `autocomplete` and `dropdown` lists are a listbox

In 19.0, the list of choices of an [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
or [`dropdown`](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md) editor was a Handsontable instance of its
own: `div.handsontableEditor.autocompleteEditor.listbox`, with one table row per choice. In 20.0, the list is a
`ul.ht-listbox` with one `li.ht-listbox__option` per choice, inside `div.ht-popup.ht-editor__list`. The list opens in
the same place, with the same size and the same look, and the keyboard works as before. The
[`handsontable`](@/guides/cell-types/handsontable-cell-type/handsontable-cell-type.md) editor keeps its nested grid.

`AutocompleteEditor` and `DropdownEditor` now extend `TextEditor`. In 19.0, they extended `HandsontableEditor`.

**Affects:**

- Stylesheets, scripts, and tests that select `.autocompleteEditor`, or that reach the list of an `autocomplete` or
  `dropdown` editor through `.handsontable.listbox`, `td.current`, `.htCore`, or the `table`, `tr`, and `td` elements.
  Such a selector no longer matches these two lists. The list of the `handsontable` cell type keeps this markup, so
  the same selector still matches there.
- Custom editors that extend `AutocompleteEditor` or `DropdownEditor` and use `this.htEditor`, `this.htContainer`, or
  `this.htOptions`. These members are gone from both editors.
- Cells of type `autocomplete` or `dropdown` that set the `handsontable` option. Both
  editors now ignore it.
- Stylesheets, scripts, and tests that reach the `multiselect` editor through `.handsontableEditor`. Its container no
  longer carries that class; it is `.ht-multi-select-editor__holder`.

**Do:** Select the list and its options by the new markup. In a custom editor, read the choices and the highlighted
choice from the editor, not from a nested grid.

Before:

```css
.handsontable.autocompleteEditor td.current {
  font-weight: bold;
}
```

```js
const options = document.querySelectorAll('.autocompleteEditor tbody td');
```

After:

```css
.handsontable.ht-editor__list .ht-listbox__option[data-ht-active] {
  font-weight: bold;
}
```

```js
const options = document.querySelectorAll('.ht-editor__list[data-ht-open] .ht-listbox__option');
```

Before, a custom editor read the highlighted choice from the nested grid:

```js
class CustomAutocompleteEditor extends Handsontable.editors.AutocompleteEditor {
  getHighlightedChoice() {
    const selected = this.htEditor.getSelectedLast();

    return selected ? this.htEditor.getDataAtCell(selected[0], 0) : null;
  }
}
```

After, it reads the list's current option:

```js
class CustomAutocompleteEditor extends Handsontable.editors.AutocompleteEditor {
  getHighlightedChoice() {
    const current = this.TEXTAREA_PARENT.querySelector('.ht-listbox__option[data-ht-active]');

    return current ? current.textContent : null;
  }
}
```

::: details Details: The `autocomplete` and `dropdown` lists are a listbox
- The editor's holder and field gain the `ht-editor` and `ht-editor__input` class names. The
  `handsontableInputHolder` and `handsontableInput` class names stay.
- The highlighted choice is the option with the `data-ht-active` attribute. A matched part of a choice is a
  `strong.ht-listbox__match` element. An open list carries the `data-ht-open` attribute, and a closed list stays in the
  document, hidden, with the options it showed last.
- With [`ariaTags`](@/api/options.md#ariatags) on, the list is a `listbox` of `option` elements, and the highlighted
  option carries `aria-selected="true"`. The list holds no table markup. With `ariaTags` off, the options carry no
  `aria-selected`.
- `aria-setsize` and `aria-posinset` are set on a list that shows fewer rows than it holds, for every form of
  [`source`](@/api/options.md#source). That is a list with more choices than
  [`visibleRows`](@/api/options.md#visiblerows), and a list that Handsontable trims to the room around the cell. A list
  that shows every choice sets neither.
- The `id` of the list ends with a counter, for example `ht_1a2b3c4d5e6f7a8b-autocomplete-listbox-1`. Read it from
  the field's `aria-controls` attribute.
- The field's `aria-activedescendant` attribute is set about 50 ms after the list opens. A move of the highlight in an
  open list sets it at once. A test that reads the attribute right after the open must wait for it.
- The highlighted option stays in the document while it is scrolled out of view.
- The text caret stays where it is after a scroll of the list.
- The size and flip methods of `AutocompleteEditor` keep their names: `getDropdownHeight()`, `getDropdownWidth()`,
  `flipDropdownVerticallyIfNeeded()`, `flipDropdownHorizontallyIfNeeded()`, `limitDropdownIfNeeded()`,
  `updateChoicesList()`, `highlightBestMatchingChoice()`, and `queryChoices()`.
- The shortcuts of `AutocompleteEditor` and `DropdownEditor` belong to the `autocompleteEditor` group of the `editor`
  shortcut context. In 19.0, they belonged to the `handsontableEditor` group, which they inherited. Code that calls
  `removeShortcutsByGroup('handsontableEditor')` on that context no longer removes the shortcuts of these two editors.
  Pass `'autocompleteEditor'` instead. The `handsontable` editor keeps the `handsontableEditor` group.
- A cell of type `autocomplete` or `dropdown` that sets the `handsontable` option logs a
  one-time warning to the console, because both editors ignore the option.
- A hook added with `Handsontable.hooks.add()` no longer runs for the list, which is no Handsontable instance.
- On Windows, at a display scale that is not a whole number, the list is 2 px shorter than in 19.0.
- A custom editor that extends `TextEditor` and puts a `.handsontableEditor` element in the holder works as before.
- The [`source`](@/api/options.md#source), [`strict`](@/api/options.md#strict),
  [`filter`](@/api/options.md#filter), [`trimDropdown`](@/api/options.md#trimdropdown),
  [`visibleRows`](@/api/options.md#visiblerows), [`allowHtml`](@/api/options.md#allowhtml), and
  [`sourceLabel`](@/api/options.md#sourcelabel) options work as before.

:::

### 20. A menu item object with a predefined key keeps that item's action

In the array form of [`contextMenu`](@/api/options.md#contextmenu) and [`dropdownMenu`](@/api/options.md#dropdownmenu), an entry can be an object. When that object's `key` names a predefined item, or an item a plugin adds, the object now changes that item: every property you leave out stays as the item has it. That includes the item's action (`callback`), its `hidden` and `disabled` rules, its check mark (`checkable`, `checked`), and its submenu. The object form of `items` already worked this way.

In 19.x, such an entry replaced the item. An object with only a `key` and a `name` drew a menu row that did nothing when you clicked it.

```js
// 19.x: the row is named "Add a column before", and a click does nothing
// 20.0: the row is named "Add a column before", and a click inserts a column
dropdownMenu: [{ key: 'col_left', name: 'Add a column before' }, 'col_right'],
```

The same applies when the menu has a `callback` of its own, in the object form of the option. In 19.x, a click on such an entry ran only the menu's `callback`. Now the predefined item's action runs first, and then the menu's `callback`.

```js
// 19.x: a click runs the menu's callback only
// 20.0: a click inserts a row, and then runs the menu's callback
contextMenu: {
  callback(key) { /* ... */ },
  items: [{ key: 'row_above', name: 'Insert' }],
},
```

**Do this:** if an entry reuses a predefined key for an item of your own, give that item a key of its own. Otherwise it now inherits every property of the predefined item that you don't set: its action, its `hidden` and `disabled` rules, its check mark, and, for `alignment`, its submenu.

```js
// Before: an unrelated item under the predefined `alignment` key
contextMenu: [{ key: 'alignment', name: 'Align to grid', callback() { /* ... */ } }],

// After: its own key
contextMenu: [{ key: 'align_to_grid', name: 'Align to grid', callback() { /* ... */ } }],
```

### 21. A `dropdownMenu` entry with a `render` function is a section

In the array form of [`dropdownMenu`](@/api/options.md#dropdownmenu), an entry with a `render` function is now a [section](@/guides/accessories-and-menus/column-menu/column-menu.md#add-your-own-controls-to-the-column-menu): a group of controls drawn below the menu items. A section needs a `key` and a `title`. An entry with a `render` function and no `title`, or no `key`, is left out of the menu, with a console warning.

In 19.x, the menu never read `render`, so an item that had this property was drawn as an item, also when it had no `key`.

```js
// 19.x: a menu item named "Note"; `render` is not called
// 20.0: no item; the entry is left out, because a section needs a `title`
dropdownMenu: [{ key: 'note', name: 'Note', render(element) { /* ... */ } }],
```

**Do this:** if `render` is a property of your own on a menu item, rename it. To draw the content of an item, use `renderer`. To add a section, give the entry a `key` and a `title`.

### 22. Moving columns and rows adds menu items and a keyboard shortcut

Moving a column or a row no longer needs a drag. While the [`ManualColumnMove`](@/api/manualColumnMove.md) plugin is enabled, the default [context menu](@/guides/accessories-and-menus/context-menu/context-menu.md) gains two items: **Move column left** (`move_column_left`) and **Move column right** (`move_column_right`). While the [`ManualRowMove`](@/api/manualRowMove.md) plugin is enabled, the default context menu gains **Move row up** (`move_row_up`) and **Move row down** (`move_row_down`). A separator comes before them. The [column menu](@/guides/accessories-and-menus/column-menu/column-menu.md) does not gain them by default. It offers `move_column_left` and `move_column_right` as keys you can list.

Both plugins also add a [keyboard shortcut](@/guides/navigation/keyboard-shortcuts/keyboard-shortcuts.md): <kbd>**Ctrl**</kbd>/<kbd>**Cmd**</kbd>+<kbd>**Alt**</kbd>+<kbd>**G**</kbd> starts a move of the selected columns or rows, the arrow keys move them, <kbd>**Enter**</kbd> ends the move, and <kbd>**Escape**</kbd> puts them back.

In 19.x, `contextMenu: true` showed none of these items, and the shortcut did nothing.

```js
// 19.x: the context menu has no move items
// 20.0: for a cell or a column selection, the context menu gains "Move column left" and
// "Move column right"; for a whole-row selection, it gains "Move row up" and "Move row down"
const hot = new Handsontable(container, {
  contextMenu: true,
  manualColumnMove: true,
  manualRowMove: true,
});
```

A menu you configure as a list of items shows only the items you list. If one of your entries uses one of the four move keys, that entry becomes the move item and keeps every property you don't set, as [step 20](#a-menu-item-object-with-a-predefined-key-keeps-that-items-action) describes. A `callback` you set replaces the move, but the item still follows the move item's hidden and disabled rules: a `move_row_up` entry shows only for a selection of whole rows, and is disabled at the first row. Give an item of your own a key of its own.

**Do this:** nothing, unless you want the context menu as it was in 19.x. Remove the move keys in an
[`afterContextMenuDefaultOptions`](@/api/hooks.md#aftercontextmenudefaultoptions) listener that you add with
[`addHook()`](@/api/core.md#addhook) and an order index of `2`. A listener with a higher order index runs after the
plugins' own listeners, also after a plugin restarts on [`updateSettings()`](@/api/core.md#updatesettings). A listener
in the settings object removes the items only until a plugin restarts, because the plugin adds its hooks again after
the settings listener. The context menu drops a separator that has no item after it.

```js
const moveKeys = ['move_column_left', 'move_column_right', 'move_row_up', 'move_row_down'];

const hot = new Handsontable(container, {
  contextMenu: true,
  manualColumnMove: true,
  manualRowMove: true,
});

hot.addHook('afterContextMenuDefaultOptions', (options) => {
  options.items = options.items.filter(item => !moveKeys.includes(item.key));
}, 2);
```

You can also list the items of a menu yourself, as an array.

If your app uses <kbd>**Ctrl**</kbd>/<kbd>**Cmd**</kbd>+<kbd>**Alt**</kbd>+<kbd>**G**</kbd> for an action of its own,
the grid now takes the key while it has the focus, a move plugin is enabled, and a move can start: for columns, with a cell or a column selected;
for rows, with whole rows or a row header selected. The key then no longer reaches your listener. Move your action to
another key.

### 23. The filter panel is a section of the column menu

In 19.x, the [column filter](@/guides/columns/column-filter/column-filter.md) controls were five items of the column menu, each drawn in a menu row: `filter_by_condition`, `filter_operators`, `filter_by_condition2`, `filter_by_value`, and `filter_action_bar`. In 20.0, they are one panel, drawn below the menu items as a [section](@/guides/accessories-and-menus/column-menu/column-menu.md#add-your-own-controls-to-the-column-menu): a `fieldset.ht-menu__section.ht-filters-panel` outside the element with the `menu` role. A form control inside a menu is invalid markup, and assistive technology did not announce these controls.

The five keys are deprecated and will be removed in 21.0. The [`dropdownMenu`](@/api/options.md#dropdownmenu) option places the panel with the `filters` key, and the [`filters`](@/api/options.md#filters) option picks its parts:

- `panel` lists the parts in the order they are drawn: `'byCondition'`, `'byValue'`, and `'buttons'`.
- `conditions` is `1` or `2`. With `2`, the **And** and **Or** operators and the second condition appear after you choose the first condition.

Both settings also work in a `filters` object inside [`columns`](@/api/options.md#columns).

```js
// Before
filters: true,
dropdownMenu: ['col_left', '---------', 'filter_by_condition', 'filter_action_bar'],

// After
filters: { panel: ['byCondition', 'buttons'], conditions: 1 },
dropdownMenu: ['col_left', '---------', 'filters'],
```

| 19.x keys in `dropdownMenu` | 20.0 |
| --- | --- |
| `filter_by_condition` | `'byCondition'` in `panel`, `conditions: 1` |
| `filter_by_condition`, `filter_operators`, `filter_by_condition2` | `'byCondition'` in `panel`, `conditions: 2` |
| `filter_by_value` | `'byValue'` in `panel` |
| `filter_action_bar` | `'buttons'` in `panel` |

A grid with `dropdownMenu: true` and `filters: true` needs no change: the menu shows the whole panel, as before. Until 21.0, a `dropdownMenu` list that names one of the five keys keeps working: the keys place the panel and pick the parts the table above lists, in the order of their first key, and a console warning is logged once. A `panel` or `conditions` value you set wins over the parts the keys pick. Three combinations have no exact 20.0 counterpart. `filter_operators` without `filter_by_condition2`, and `filter_by_condition2` without `filter_by_condition`, both show two conditions with the operators. `filter_by_condition` with `filter_by_condition2` and no `filter_operators` showed no **And** and **Or** choice in 19.x, and now maps to `conditions: 2`, which draws the radios. An array entry such as `{ key: 'filter_by_value', name: '…' }` was the filter item in 19.x, and is a plain menu item in 20.0. Properties set on an item stored under one of the keys, such as `hidden` and `name`, are ignored, and a console warning names the key: to show different parts in different columns, set `filters` in `columns`. A `dropdownMenu` list given as a function, new in 20.0, does not read the keys.

What else changed:

- **Order.** The panel is always drawn below the menu items. A `filters` key listed before an item logs a console warning.
- **Hooks and `hidden()`.** [`afterDropdownMenuDefaultOptions`](@/api/hooks.md#afterdropdownmenudefaultoptions) and [`beforeDropdownMenuSetItems`](@/api/hooks.md#beforedropdownmenusetitems) no longer receive the five items, and a `hidden()` function set on one of them has nothing to act on. `afterDropdownMenuDefaultOptions` receives the panel itself, as an entry with the `filters` key and a `render` function. To show different parts in different columns, set `filters` in `columns`, or pass `dropdownMenu` as a function that returns the list for a column.
- **Markup.** The parts are `div` elements, no longer `td` cells. They take the `ht-filters-panel__*` class names and keep their 19.x names (`htFiltersMenuCondition`, `htFiltersMenuOperators`, `htFiltersMenuValue`, `htFiltersMenuActionBar`) as legacy names; the [menu step](#menus-are-lists-and-hotmenu-is-removed) lists every name.
- **Controls.** The panel's controls are the shared controls of Handsontable DataGrid's other surfaces, with their markup and their look, and their 19.x class names sit on the controls themselves, with no element wrapped around them. **OK** and **Cancel** are `button.ht-button.ht-filters-panel__button--ok.htUIButtonOK` and `button.ht-button.ht-filters-panel__button--cancel.htUIButtonCancel` (with `ht-filters-panel__button` and `htUIButton`) (`ht-button--primary`, `ht-button--secondary`), no longer an `input type="button"` inside a `div.htUIInput.htUIButton`. **Select all** and **Select none** are `button.ht-button.ht-button--link.htUISelectAll` and `.htUIClearAll`. The search field and the two condition values are `div.ht-field.ht-filters-panel__input.htUIInput` (the search field also `htUIMultipleSelectSearch`, with the `search` role) holding a visually hidden `label` and an `input.ht-input`, so `.htUIInput input` still matches and `.htUIInput > input` does not; the search field shows a search icon. The condition select is `div.ht-field.ht-filters-panel__select.htUISelect`. The **And** and **Or** operators are one `fieldset.ht-radio-group` with a hidden legend, "Combine conditions", and a `label.ht-radio.ht-filters-panel__operator-option.htUIRadio` per choice that holds its `input`. The controls look slightly different: the search field shows a search icon, and the two links and the radios take the shared controls' spacing.
- **Keyboard.** <kbd>Tab</kbd> moves from the menu items through the panel's controls. The **Filter by value** list is one stop, as in 19.x. On the last control, <kbd>Tab</kbd> closes the menu and moves to the next cell; in 19.x, it returned to the menu items. <kbd>Shift</kbd>+<kbd>Tab</kbd> on the first control returns to the item you left. The **And** and **Or** operators are one <kbd>Tab</kbd> stop, and the arrow keys move between them. In the menu of a column with `filters: false`, <kbd>Tab</kbd> closes the menu and moves to the next cell, as in a grid without filtering.
- **TypeScript.** The `PredefinedMenuItemKey` type still includes the five keys, marked deprecated, until 21.0.

**Do this:** before 21.0, replace the deprecated keys with `'filters'`, and move the choice of parts to `filters.panel` and `filters.conditions`. Update selectors that start with `td.htFiltersMenu` to the `ht-filters-panel__*` class names, and selectors that reach a control through a 19.x element that is gone (`.htUIButtonOK input` is now `.htUIButtonOK`, the button itself; `.htUIInput > input` is now `.htUIInput input`).


### 24. Menus are lists, and `hotMenu` is removed

In 19.x, each menu was a Handsontable instance of its own: the [context menu](@/guides/accessories-and-menus/context-menu/context-menu.md), the [column menu](@/guides/accessories-and-menus/column-menu/column-menu.md), their submenus, and the sheets bar menus drew one table row per item. In 20.0, a menu draws its items as a `ul.ht-menu__list` with one `li.ht-menu__item` per item, inside a `div.ht-menu` container. The menus open in the same place, with the same size and the same look. The theme draws the menu box on `ul.ht-menu__list`, and a menu taller than the viewport scrolls inside that element.

The menus and the filter panel of the column menu take class names in one style, the block `ht-menu` and the block `ht-filters-panel`. Every element still carries its 19.x class name beside the new one. The 19.x names are legacy names: they stay, with no warning and no removal planned, so a selector that reads them keeps working. The theme stylesheets style the menus through the new names. For the filter panel (its parts, and form controls such as `htUIInput`, `htUIButton`, `htUIRadio`, and `htUISelect`), the theme styles both names, so markup you build with the 19.x names keeps its look. Use the new names in new code.

| 19.x class name (legacy) | 20.0 class name |
| --- | --- |
| `htMenu` | `ht-menu` |
| `htContextMenu`, `htDropdownMenu`, `htSheetsBarMenu` | `ht-menu--context`, `ht-menu--column`, `ht-menu--sheets` |
| `htContextMenuSub_<name>`, `htDropdownMenuSub_<name>` | `ht-menu--submenu` |
| `td` of the menu's table | `li.ht-menu__item`, in `ul.ht-menu__list` |
| `htSeparator`, `htDisabled`, `htSubmenu`, `htCustomMenuRenderer`, `htSelectionDisabled` | `ht-menu__item--separator`, `ht-menu__item--disabled`, `ht-menu__item--submenu`, `ht-menu__item--custom`, `ht-menu__item--unselectable` |
| – (an item that draws the check mark) | `ht-menu__item--checked` |
| `current` (the highlighted item) | the `data-ht-active` attribute |
| `htItemWrapper` | `ht-menu__label` (a separator item holds none) |
| `span.selected`, `span.htMixed` | `ht-menu__mark--checked`, `ht-menu__mark--mixed` (each with `ht-menu__mark`) |
| `htSubmenuIcon` | `ht-menu__submenu-icon` |
| `htFiltersMenuCondition`, `htFiltersMenuOperators`, `htFiltersMenuValue`, `htFiltersMenuActionBar`, `htFiltersMenuLabel` | `ht-filters-panel__condition`, `ht-filters-panel__operators`, `ht-filters-panel__values`, `ht-filters-panel__actions`, `ht-filters-panel__label` |
| `htUISelect`, `htUIInput`, `htUIInputIcon`, `htUIRadio`, `htUIRadioIcon` | `ht-filters-panel__select`, `ht-filters-panel__input`, `ht-filters-panel__input-icon`, `ht-filters-panel__operator-option`, `ht-filters-panel__operator-icon` |
| `htUIMultipleSelect`, `htUIMultipleSelectSearch`, `htUISelectionControls`, `htUISelectAll`, `htUIClearAll` | `ht-filters-panel__value-filter`, `ht-filters-panel__search`, `ht-filters-panel__selection`, `ht-filters-panel__select-all`, `ht-filters-panel__select-none` |
| `htUIButton`, `htUIButtonOK`, `htUIButtonCancel` (each with `htUIInput`) | `ht-filters-panel__button`, `ht-filters-panel__button--ok`, `ht-filters-panel__button--cancel` |
| `border` (on a condition that draws a line) | `ht-filters-panel__condition--bordered` |
| `htFiltersConditionsMenu`, `htSelectUI` (the list of conditions) | `ht-filters-condition-list` |

The filter panel itself is `fieldset.ht-menu__section.ht-filters-panel`.

What else changed:

- **`hotMenu` is removed.** A menu has no nested grid, so `getPlugin('contextMenu').menu.hotMenu` and `getPlugin('dropdownMenu').menu.hotMenu` are `undefined`. Read the menu through its own methods: `getSelectedItem()` returns the highlighted item, `getSelectedIndex()` its index (`-1` for none), `getItemElement(index)` the `li` of an item, and `getNavigator()` moves the highlight.
- **`Menu#tableBorderWidth` is removed.** The getter read the border width of the menu's table, which a list menu does not have, and it was not in the typings or the API reference. The theme draws the menu box on `ul.ht-menu__list`: to get the width, read `borderWidth` from the computed style of that element.
- **A custom item `renderer` gets the grid.** Its first argument was the menu's own grid. It is now the Handsontable instance the menu belongs to. The other arguments are unchanged.
- **Internal menu helpers.** `createMenuNavigator()` took the menu's grid (`hotMenu`) in 19.x and now takes an options object (`size`, `isReachable`, `onItemSelect`, `onClear`). The renderer that `createMenuItemRenderer()` returns takes the item's `li` element and index instead of a grid cell. Both are internal modules of the menu: if you import them from `handsontable/plugins/contextMenu/menu/*`, build on `Menu` and its methods instead.
- **Disabled items are reachable.** The arrow keys, <kbd>Home</kbd>, <kbd>End</kbd>, <kbd>Page Up</kbd>, and <kbd>Page Down</kbd> stop on a disabled item, and assistive technology announces it as disabled. <kbd>Enter</kbd> and <kbd>Space</kbd> on a disabled item do nothing. In 19.x, the keys skipped disabled items. Separators, and items that set `disableSelection`, are still skipped.
- **Keyboard shortcuts.** A menu's keys run in the grid's own shortcut manager, in a context named after the menu. A top-level menu has the context `menu:<n>`, where `<n>` is a number the menu takes when it opens, and its submenu has `menu:<n>:sub`. Read the name from `menu.shortcutsContextName`, as the number can change between menus. In 19.x, the context was named `menu`. A menu has no shortcut manager of its own. So, while a menu is open:
  - The grid's [`beforeKeyDown`](@/api/hooks.md#beforekeydown) and [`afterDocumentKeyDown`](@/api/hooks.md#afterdocumentkeydown) hooks run for the menu's keys, and a `beforeKeyDown` listener that returns `false` stops the menu's key.
  - [`isListening()`](@/api/core.md#islistening) returns `true`.
  - [`afterListen`](@/api/hooks.md#afterlisten) and [`afterUnlisten`](@/api/hooks.md#afterunlisten) no longer run when the menu opens and closes over a grid that already had the keyboard.
  - Global hooks added with `Handsontable.hooks.add()` no longer run for a menu, because a menu is no longer a grid instance.
- **A submenu opened by hover does not take the keyboard.** The focus and the arrow keys stay on the item under the pointer. <kbd>Arrow Right</kbd> (<kbd>Arrow Left</kbd> in a right-to-left grid) or <kbd>Enter</kbd> moves them into the submenu. In 19.x, a submenu took the focus as soon as it opened, which pulled a screen reader user into it when the pointer followed the reader's cursor.
- **A click on an item with a submenu opens the submenu and gives it the keys.** The click does what <kbd>Enter</kbd> does: the submenu opens at once, and the arrow keys move in it. A hover opens the submenu after a short delay and leaves the keys in the parent menu.
- **<kbd>Escape</kbd> closes an open submenu first.** With a submenu open and the focus on its parent item, the first <kbd>Escape</kbd> closes the submenu and the second one closes the menu.
- **The focus enters a submenu 150 ms after the key.** After <kbd>Arrow Right</kbd> or <kbd>Enter</kbd> on an item with a submenu, the submenu answers the keys at once, and its first item takes the browser focus 150 ms later, so screen readers announce it. A test that reads `document.activeElement` right after the key must wait for the focus.
- **The menu container loses the nested grid's classes and `id`.** The `div.ht-menu` container no longer carries `htVerticallyScrollableByWindow`, `htHorizontallyScrollableByWindow`, `htScrollbarHidden`, or an `ht_…` `id` of its own. A selector such as `.htContextMenu.htScrollbarHidden` matches nothing.
- **A sheets bar menu is as wide as its longest name, up to 32 characters.** A menu sizes itself to its content, and the sheets bar menus cut a sheet name with an ellipsis at `32ch`. In 19.x, those menus stayed about 217 px wide and cut a name at about 20 characters. With a long sheet name, the all-sheets menu is now up to about 344 px wide in the main theme. The context menu and the column menu measure as before.
- **ARIA.** An item that opens a submenu carries `aria-haspopup="menu"` beside `aria-expanded`. The `div.ht-menu__label` inside an item is `role="presentation"`. An item's `aria-label` is the text the item shows, without the markup its `name` may hold. A test that snapshots the menu's ARIA tree needs an update.

**Affects:** stylesheets, scripts, and tests that select a menu item through `table`, `tbody`, `tr`, `td`, `.htCore`, `.ht_master`, `.wtHolder`, or `.wtHider` inside a menu; stylesheets and selectors that use a 19.x class name from the table (they keep working); code that reads `hotMenu` or `tableBorderWidth`; custom item renderers that call methods on their first argument; code that listens to the grid's keyboard hooks or `afterListen` and `afterUnlisten` while a menu is open; keyboard tests that expect a click on an item with a submenu to open nothing, the arrow keys to skip a disabled item, a hovered submenu to take the focus, or the focus to move into a submenu in the same task as the key.

Before:

```css
.handsontable.htContextMenu table tbody tr td.current {
  font-weight: bold;
}
```

```js
const menu = hot.getPlugin('contextMenu').menu;
const [row] = menu.hotMenu.getSelectedLast();
const cell = menu.hotMenu.getCell(row, 0);
```

After:

```css
.handsontable.ht-menu--context .ht-menu__item[data-ht-active] {
  font-weight: bold;
}
```

```js
const menu = hot.getPlugin('contextMenu').menu;
const index = menu.getSelectedIndex();
const item = menu.getItemElement(index);
```

**Do this:** select menu items as `.ht-menu__item`, move selectors from the 19.x class names to the names in the table when you next change them, read the menu through its own methods, and use the first argument of a custom item `renderer` as the grid instance.

## TypeScript-only changes

These changes affect type checking only. Your app runs the same. The table also links the type change that comes with
a change in another group.

| Change | Affects | Do |
| --- | --- | --- |
| [A validator function gets `this: CellProperties`](#a-validator-function-gets-this-typed-as-cellproperties) | TypeScript code that declares another `this` on a validator, or calls a validator it reads back from the settings | Accept `CellProperties` as `this`; call the validator with the cell properties |
| [A `cells` or `source` function gets `this: CellProperties`](#a-cells-or-source-function-gets-this-typed-as-cellproperties) | TypeScript code that declares another `this` on a `cells` or `source` function, calls one it reads back from the settings, or relied on `this` being `any` there | Accept `CellProperties` as `this`; call the function with the cell properties; fix the code the stricter `this` now checks |
| [List editors' `TEXTAREA` is an `HTMLInputElement`](#the-list-editors-edit-in-a-single-line-input) | TypeScript subclasses of `AutocompleteEditor`, `DropdownEditor`, or `HandsontableEditor` that type or assign `TEXTAREA` as an `HTMLTextAreaElement` | Type it as `HTMLInputElement` |
| [`dropdownMenu` also takes a list function](#the-dropdownmenu-option-type-includes-the-list-forms) | TypeScript code that reads `getSettings().dropdownMenu` and handles each member of its type | Handle a function, and an array that holds objects |

### 1. A validator function gets `this` typed as `CellProperties`

Handsontable calls a [`validator`](@/api/options.md#validator) function with the cell properties object as `this`. In
19.0, the option type did not say so: inside a typed settings object, `this` in a validator was not checked, and
TypeScript offered no autocomplete for it. The function form of `validator` now declares `this: CellProperties`, so
`this.row`, `this.visualRow`, `this.visualCol`, and `this.instance` are typed. Nothing changes at runtime.

**Affects:** You use TypeScript, and your code stops compiling in one of these cases:

- your validator declares a `this` type that the cell properties object does not satisfy (`TS2322`);
- your code reads a validator back from the settings, the column settings, or a value typed `CellMeta`, and calls it
  without the cell properties as `this` (`TS2684`). `CellMeta` has no `row` or `instance`, so it does not count as the
  cell properties.

**Do:** Type `this` as `CellProperties`, or leave it out and let TypeScript infer it. Call a validator you read back
with `call()` and the cell properties object. For more on typing `this`, see
[Type `this` in a TypeScript validator](@/guides/cell-functions/cell-function/cell-function.md#type-this-in-a-typescript-validator).

Before, a validator could declare a `this` that Handsontable never passes, such as the Handsontable instance. It
compiled, and failed at runtime:

```ts
const columns: ColumnSettings[] = [{
  validator(this: Handsontable, value: unknown, callback: (valid: boolean) => void) {
    callback(this.countRows() > 0);
  },
}];
```

After:

```ts
const columns: ColumnSettings[] = [{
  validator(value, callback) {
    callback(this.instance.countRows() > 0);
  },
}];
```

Before, a validator read back from a column object was called as a method of that object:

```ts
const column = columns[0];

if (typeof column.validator === 'function') {
  column.validator(value, callback);
}
```

After:

```ts
const column = columns[0];

if (typeof column.validator === 'function') {
  column.validator.call(hot.getCellMeta(row, 0), value, callback);
}
```

::: details Details: A validator function gets `this` typed as `CellProperties`
- A validator read back from [`getCellMeta()`](@/api/core.md#getcellmeta) and called as its method still compiles,
  because `getCellMeta()` returns `CellProperties`.
- A hand-typed `this` must accept every value of `CellProperties`. For example,
  `this: { visualRow: number; prop: string }` fails with `TS2322`, because `prop` in `CellProperties` is
  `string | number`. Declare `this: CellProperties`, or widen `prop` to `string | number`.
- [`getCellValidator()`](@/api/core.md#getcellvalidator) keeps its 19.0 type: the function it returns declares no
  `this`, so calling it directly still compiles. A validator that reads `this` then gets no cell properties at runtime.
  When the result is a function, call it with `call()` and the cell properties object from
  `hot.getCellMeta(row, column)`.
- A column object defined without a type still infers `this` from the object literal, so `this.row` fails with
  `TS2339` there, as in 19.0. Annotate the array as `ColumnSettings[]`, check it with `satisfies ColumnSettings[]`, or
  declare `this: CellProperties`. See
  [Type `this` in a TypeScript validator](@/guides/cell-functions/cell-function/cell-function.md#type-this-in-a-typescript-validator).
- An arrow function has no `this`, so an arrow validator is not affected.
- `CellProperties` keeps its index signature, so a property name the type does not list still compiles.
- The registries are not affected: `getValidator()`, and the `validator` of a cell type passed to `registerCellType()`,
  keep the types they had in 19.0.

:::

### 2. A `cells` or `source` function gets `this` typed as `CellProperties`

Handsontable calls a [`cells`](@/api/options.md#cells) function and a [`source`](@/api/options.md#source) function with
the cell properties object as `this`. In 19.0, the option types did not say so: inside a typed settings object, `this`
in these functions fell back to the settings type, whose index signature made `this.instance`, `this.row`, and every
other property `any`. The function forms of `cells` and `source` now declare `this: CellProperties`, so
`this.instance`, `this.row`, `this.col`, `this.visualRow`, `this.visualCol`, and `this.prop` are typed. Nothing changes
at runtime.

**Affects:** You use TypeScript, and your code stops compiling in one of these cases:

- your `cells` or `source` function declares a `this` type that the cell properties object does not satisfy (`TS2322`);
- your code reads a `cells` or `source` function back from the settings, the column settings,
  [`getSettings()`](@/api/core.md#getsettings), or a value typed `CellMeta`, and calls it without the cell properties
  as `this` (`TS2684`);
- your code used `this` in one of these functions as `any`, for example passing `this.prop` (`string | number`) where a
  `string` is expected, or calling a method that `Handsontable` does not have on `this.instance`.

**Do:** Type `this` as `CellProperties`, or leave it out and let TypeScript infer it. Call a function you read back with
`call()` and the cell properties object. Fix the code that the typed `this` now checks.

Before, a `cells` function could declare a `this` that Handsontable never passes, such as the Handsontable instance. It
compiled, and failed at runtime:

```ts
const settings: GridSettings = {
  cells(this: Handsontable, row: number) {
    return { readOnly: row >= this.countRows() - 1 };
  },
};
```

After:

```ts
const settings: GridSettings = {
  cells(row) {
    return { readOnly: row >= this.instance.countRows() - 1 };
  },
};
```

Before, a `cells` function read back from `getSettings()` was called as a method of the settings:

```ts
const settings = hot.getSettings();

if (typeof settings.cells === 'function') {
  settings.cells(row, column, prop);
}
```

After:

```ts
const settings = hot.getSettings();

if (typeof settings.cells === 'function') {
  settings.cells.call(hot.getCellMeta(visualRow, visualColumn), row, column, prop);
}
```

::: details Details: A `cells` or `source` function gets `this` typed as `CellProperties`
- A `cells` or `source` function read back from [`getCellMeta()`](@/api/core.md#getcellmeta) and called as its method
  still compiles, because `getCellMeta()` returns `CellProperties`.
- A hand-typed `this` must accept every value of `CellProperties`. For example,
  `this: { visualRow: number; prop: string }` fails with `TS2322`, because `prop` in `CellProperties` is
  `string | number`. Declare `this: CellProperties`, or widen `prop` to `string | number`.
- `this.row` and `this.col` are physical indexes, and `this.visualRow` and `this.visualCol` are visual indexes, as they
  were at runtime in 19.0.
- A settings or column object defined without a type still infers `this` from the object literal, so `this.row` fails
  with `TS2339` there, as in 19.0. Annotate the object, check it with `satisfies`, or declare `this: CellProperties`.
- An arrow function has no `this`, so an arrow `cells` or `source` function is not affected.
- An array `source` is not affected.
- `CellProperties` keeps its index signature, so a property name the type does not list still compiles.

:::

### 3. The `dropdownMenu` option type includes the list forms

The [`dropdownMenu`](@/api/options.md#dropdownmenu) option now also takes a function that returns the list, and an array that mixes item keys, item objects, and sections. Its type changed from `boolean | object | string[]` to `boolean | object | string[] | DropdownMenuList | DropdownMenuSettings`. A configuration that compiled before still compiles. `DropdownMenuSettings` names the keys of the object form (`items`, `callback`, `uiContainer`), so a list function or a section written inline in `items` gets its parameter types.

**Do this:** if your code reads the option back, for example from `getSettings().dropdownMenu`, and narrows it member by member, handle the two new forms. `DropdownMenuList`, `DropdownMenuEntry`, `DropdownMenuSection`, and `DropdownMenuSettings` are exported from `handsontable/plugins/dropdownMenu`.
