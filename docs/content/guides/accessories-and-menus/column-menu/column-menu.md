---
type: how-to
title: Column menu
metaTitle: Column menu | Handsontable DataGrid for JavaScript
description: Display a configurable dropdown menu, triggered by clicking on a button in a column header.
permalink: /column-menu
canonicalUrl: /column-menu
tags:
  - dropdown menu
react:
  metaTitle: Column menu | Handsontable DataGrid for React
angular:
  metaTitle: Column menu | Handsontable DataGrid for Angular
vue:
  metaTitle: Column menu | Handsontable DataGrid for Vue
searchCategory: Guides
category: Accessories and menus
menuTag: updated
---
Display a configurable dropdown menu, triggered by clicking on a button in a column header.

[[toc]]

## Overview

The [`DropdownMenu`](@/api/dropdownMenu.md) plugin enables you to add a configurable dropdown menu to the table's column headers.
The dropdown menu and the [context menu](@/guides/accessories-and-menus/context-menu/context-menu.md) are two independent plugins, each with its own configuration key (`dropdownMenu` and `contextMenu`). The dropdown menu is triggered by clicking the button in the column header, instead of right-clicking.

::: warning `dropdownMenu` and `contextMenu` are configured separately
Setting one option does not affect the other, even though both accept items in the same format.
:::

## Quick setup

To enable the plugin, set the [`dropdownMenu`](@/api/options.md#dropdownmenu) configuration option to `true` when initializing Handsontable DataGrid.

::: only-for javascript

::: example #example1 --js 1 --ts 2

@[code](@/content/guides/accessories-and-menus/column-menu/javascript/example1.js)
@[code](@/content/guides/accessories-and-menus/column-menu/javascript/example1.ts)

:::

:::

::: only-for react

::: example #example1 :react --js 1 --ts 2

@[code](@/content/guides/accessories-and-menus/column-menu/react/example1.jsx)
@[code](@/content/guides/accessories-and-menus/column-menu/react/example1.tsx)

:::

:::

::: only-for angular

::: example #example1 :angular --ts 1 --html 2

@[code](@/content/guides/accessories-and-menus/column-menu/angular/example1.ts)
@[code](@/content/guides/accessories-and-menus/column-menu/angular/example1.html)

:::

:::

::: only-for vue

::: example #example1 :vue3

@[code](@/content/guides/accessories-and-menus/column-menu/vue/example1.vue)

:::

:::

## Plugin configuration

To use the default dropdown contents, set it to `true`, or to customize it by setting it to use a custom list of actions. For the full list of entry options, see [Context menu with selected options](@/guides/accessories-and-menus/context-menu/context-menu.md#context-menu-with-selected-options).

With no other plugin adding its own entries, setting [`dropdownMenu`](@/api/options.md#dropdownmenu) to `true` shows the following items, in this order -- this is also the value of [`DropdownMenu.DEFAULT_ITEMS`](@/api/dropdownMenu.md#default_items):

```javascript
['col_left', 'col_right', '---------', 'remove_col', '---------', 'clear_column', '---------', 'make_read_only', '---------', 'alignment']
```

| Key                                          | Action                                          |
| --------------------------------------------- | ------------------------------------------------ |
| [`col_left`](@/api/dropdownMenu.md)           | Insert a column to the left                      |
| [`col_right`](@/api/dropdownMenu.md)          | Insert a column to the right                     |
| [`---------`](@/api/dropdownMenu.md)          | Add a separator to the items in the menu         |
| [`remove_col`](@/api/dropdownMenu.md)         | Remove the selected column                       |
| [`clear_column`](@/api/dropdownMenu.md)       | Delete the data of the selected column            |
| [`make_read_only`](@/api/dropdownMenu.md)     | Make the selected column read-only                |
| [`alignment`](@/api/dropdownMenu.md)          | Align the text in the column                     |

The [`Filters`](@/api/filters.md) and [`ManualColumnFreeze`](@/api/manualColumnFreeze.md) plugins (see below) each append their own entries after this list when enabled -- they don't replace it. `Filters` appends its entries first, and `ManualColumnFreeze` appends after them. See [Filter menu items](#filter-menu-items) for what `Filters` adds.

Some entries come from other plugins, and work only when their plugin is enabled. The `freeze_column` and `unfreeze_column` entries require the [`ManualColumnFreeze`](@/api/manualColumnFreeze.md) plugin. When you enable it, both entries join the default dropdown contents. Each one shows only when it applies: `freeze_column` on a column that is not frozen, and `unfreeze_column` on a column that is.

The `move_column_left` and `move_column_right` entries require the [`ManualColumnMove`](@/api/manualColumnMove.md) plugin. They don't join the default dropdown contents, so list their keys to show them. Each one moves the selected columns one place, and is disabled when the columns can't move that way. The default [context menu](@/guides/accessories-and-menus/context-menu/context-menu.md) shows them without a listing.

The `hidden_columns_hide` and `hidden_columns_show` entries require the [`HiddenColumns`](@/api/hiddenColumns.md) plugin. They don't join the default dropdown contents, so list their keys to show them. Each one shows only when it applies, the same way it does in the [context menu](@/guides/accessories-and-menus/context-menu/context-menu.md). An item you define under one of these keys in the object form of `items` keeps that rule unless you give it your own `hidden`.

Other plugin entries of the context menu, such as `mergeCells`, `borders`, or `commentsAddEdit`, are not available in the column menu. A key in the array form that the column menu can't resolve is skipped, and Handsontable logs a console warning naming it.

The menu builds its item list every time it opens, so entries follow the current configuration. To leave a plugin's entries out, list the items you want instead of setting the option to `true`. To change the list on each open, use the [`beforeDropdownMenuSetItems`](@/api/hooks.md#beforedropdownmenusetitems) hook.

::: only-for javascript

::: example #example2 --js 1 --ts 2

@[code](@/content/guides/accessories-and-menus/column-menu/javascript/example2.js)
@[code](@/content/guides/accessories-and-menus/column-menu/javascript/example2.ts)

:::

:::

::: only-for react

::: example #example2 :react --js 1 --ts 2

@[code](@/content/guides/accessories-and-menus/column-menu/react/example2.jsx)
@[code](@/content/guides/accessories-and-menus/column-menu/react/example2.tsx)

:::

:::

::: only-for angular

::: example #example2 :angular --ts 1 --html 2

@[code](@/content/guides/accessories-and-menus/column-menu/angular/example2.ts)
@[code](@/content/guides/accessories-and-menus/column-menu/angular/example2.html)

:::

:::

::: only-for vue

::: example #example2 :vue3

@[code](@/content/guides/accessories-and-menus/column-menu/vue/example2.vue)

:::

:::

## Add your own controls to the column menu

A menu item runs one command. To put a form in the column menu -- a field, a select, a button -- add a section to the [`dropdownMenu`](@/api/options.md#dropdownmenu) list. An entry with a `render` function is a section. The menu draws the sections below its items, in the same popup, each as a named group: a `fieldset` whose `legend` is the section's title. Screen readers announce the items as the "Column actions" menu and each section as a group with its title.

| Property | Type | Description |
| --- | --- | --- |
| `key` | `string` | Identifies the section. Written to the section's element as `data-key`. Required. |
| `title` | `string` or a function returning a string | The section's title, shown as its `legend` and announced as the group's name. A function is called each time the menu is built, so the title can follow the language. Required: a section with no title is left out, with a console warning. |
| `render` | `(element, context) => void` or a function returning a cleanup function | Draws the section's controls into `element`. Called each time the menu opens. A function it returns runs when the menu closes. Required. |

The `context` argument of `render` holds `hot` (the Handsontable instance), `column` (the visual index of the column the menu opened for), and `close()`, which closes the menu and returns the focus to the grid. Build the controls with `element.ownerDocument`, so they belong to the document the menu renders in, also when you set the menu's `uiContainer` to an element of another document.

List the sections after the items. A section listed before an item is still drawn below the items, and Handsontable logs a console warning about the order.

The example below adds a **Rename column** section. Open the column menu, change the header, and click **Apply**.

::: only-for javascript

::: example #example3 --js 1 --ts 2

@[code](@/content/guides/accessories-and-menus/column-menu/javascript/example3.js)
@[code](@/content/guides/accessories-and-menus/column-menu/javascript/example3.ts)

:::

:::

::: only-for react

::: example #example3 :react --js 1 --ts 2

@[code](@/content/guides/accessories-and-menus/column-menu/react/example3.jsx)
@[code](@/content/guides/accessories-and-menus/column-menu/react/example3.tsx)

:::

:::

::: only-for angular

::: example #example3 :angular --ts 1 --html 2

@[code](@/content/guides/accessories-and-menus/column-menu/angular/example3.ts)
@[code](@/content/guides/accessories-and-menus/column-menu/angular/example3.html)

:::

:::

::: only-for vue

::: example #example3 :vue3

@[code](@/content/guides/accessories-and-menus/column-menu/vue/example3.vue)

:::

:::

A key or a click inside a section never runs a menu item. A list that holds sections only shows them alone, and opening the menu moves the focus to the first control of the first section.

::: only-for react

Define the list, its sections, and a list function outside your component, or memoize them with `useMemo` and `useCallback`. The wrapper compares functions by reference, so a section or a list function created inside the component reads as a new `dropdownMenu` value on every render. The menu is then rebuilt, which closes it. For example, a section whose input updates React state would close its own menu on the first keystroke.

:::

::: only-for vue

The wrapper compares the old and the new `dropdownMenu` value as text, and that text leaves out the functions inside a list. A change to only a section's `render` function, or to a `title` given as a function, is not sent to the grid. To apply such a change, call `updateSettings()` on the Handsontable instance.

:::

::: only-for angular

A section's `render` function and the listeners it adds run outside the Angular zone. When a listener writes to state that a template reads, wrap the write in `NgZone.run()`, so Angular runs change detection after it.

:::

## Build the column menu for each column

To change the menu from column to column, set [`dropdownMenu`](@/api/options.md#dropdownmenu) to a function. Handsontable calls it each time it builds the menu, with `hot` (the Handsontable instance) and `column` (the visual index of the column the menu opens for), and uses the list it returns. When the menu is built with no column selected -- for example, by a command you run with `executeCommand()` -- `column` is `-1`. Handsontable does not call the function while the grid is being created.

```js
dropdownMenu: ({ column }) => [
  'col_left',
  'col_right',
  // no "Remove column" in the first column
  ...(column === 0 ? [] : ['---------', 'remove_col']),
  '---------',
  'alignment',
],
```

The function takes the place of a `hidden` function on each item: an entry you leave out of the list is not in the menu. To keep other settings next to the list, pass the function as `items`: `dropdownMenu: { items: ({ column }) => [...], uiContainer }`.

## Change a predefined item

To change one property of a predefined item, list an object with the item's `key` and the properties to change. The properties you leave out -- the item's action, its `disabled` rule, its submenu -- stay as they are.

```js
dropdownMenu: [
  { key: 'col_left', name: 'Add a column before' },
  'col_right',
],
```

## Filter menu items

When the [`Filters`](@/api/filters.md) plugin is enabled, it adds the following items to the
dropdown menu. These items build the filtering interface and work only in the dropdown menu, not in
the [context menu](@/guides/accessories-and-menus/context-menu/context-menu.md).

<span class="img-light">

![The filter menu with each part labeled, from top to bottom: the first condition select (filter_by_condition), the And and Or operators (filter_operators), the second condition select (filter_by_condition2), the value search and list (filter_by_value), and the action bar with OK and Cancel (filter_action_bar)](/img/pages/column-menu/filters-menu-light.svg)

</span>

<span class="img-dark">

![The filter menu with each part labeled, from top to bottom: the first condition select (filter_by_condition), the And and Or operators (filter_operators), the second condition select (filter_by_condition2), the value search and list (filter_by_value), and the action bar with OK and Cancel (filter_action_bar)](/img/pages/column-menu/filters-menu-dark.svg)

</span>

| Key                                            | Action                                                                                       |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [`filter_by_condition`](@/api/filters.md)      | Add the first filter condition.                                                              |
| [`filter_by_condition2`](@/api/filters.md)     | Add the second filter condition. Required for the second condition's select element.         |
| [`filter_operators`](@/api/filters.md)         | Select the operator (**And** or **Or**) that joins the two conditions.                       |
| [`filter_by_value`](@/api/filters.md)          | Select the values to keep.                                                                   |
| [`filter_action_bar`](@/api/filters.md)        | Apply or cancel the filter with the **OK** and **Cancel** buttons.                           |

For a complete filtering guide, see [Column filter](@/guides/columns/column-filter/column-filter.md).
For filter-menu keyboard and pointer behavior, see [Navigate the filter menu](@/guides/columns/column-filter/column-filter.md#navigate-the-filter-menu).

## Navigate the column menu

Use keyboard shortcuts to navigate the column menu after you open it:

- Press **Arrow up** and **Arrow down** to move between menu items.
- Press **Arrow right** to open a submenu in left-to-right layouts. Press **Arrow left** to close it and return to the parent menu.
- Press **Arrow left** to open a submenu in right-to-left layouts. Press **Arrow right** to close it and return to the parent menu.
- Press **Home**, **Ctrl**+**Arrow up** on Windows, or **Cmd**+**Arrow up** on macOS to move to the first available item.
- Press **End**, **Ctrl**+**Arrow down** on Windows, or **Cmd**+**Arrow down** on macOS to move to the last available item.
- Press **Page Up** and **Page Down** to move by one visible menu page.
- Press **Enter** or **Space** to run the selected menu item or open its submenu.
- Press **Escape** to close the column menu or active submenu.

When the column menu has [sections](#add-your-own-controls-to-the-column-menu):

- Press **Tab** to move from the menu items to the first control of the sections, and on through the controls. **Tab** on the last control closes the menu and moves the selection to the next column.
- Press **Shift**+**Tab** to move backward through the controls. **Shift**+**Tab** on the first control returns to the menu item you left.
- Press **Escape** in a section to close the column menu.

Filter controls inside the column menu use additional navigation rules. For filter-menu keyboard and pointer behavior, see [Navigate the filter menu](@/guides/columns/column-filter/column-filter.md#navigate-the-filter-menu).

## Related keyboard shortcuts

The <kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**↓**</kbd> shortcut works from a data cell. The <kbd>**Ctrl**</kbd>/<kbd>⌘</kbd>+<kbd>**Enter**</kbd> shortcut works only when a column header is focused. Enable [`navigableHeaders: true`](@/api/options.md#navigableheaders) to move focus onto headers with the arrow keys, as the example in [Quick setup](#quick-setup) does. For more details, see [Keyboard navigation](@/guides/accessibility/accessibility/accessibility.md#keyboard-navigation).

| Windows                                                  | macOS                                                       | Action                                                                                                       |  Excel  | Sheets  |
| -------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | :-----: | :-----: |
| <kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**↓**</kbd> | <kbd>⇧</kbd>+<kbd>⌥</kbd>+<kbd>**↓**</kbd> | Open the column menu. Works in any cell, if the respective column header displays the menu button.           | &cross; | &cross; |
| <kbd>**Ctrl**</kbd>+<kbd>**Enter**</kbd>                 | <kbd>⌘</kbd>+<kbd>**Enter**</kbd>                           | Open the column menu. Works only when a column header with the column menu button is focused.                | &cross; | &cross; |

## Related articles

**Related guides**

<div class="boxes-list">

- [Context menu](@/guides/accessories-and-menus/context-menu/context-menu.md)

</div>

**Configuration options**

<div class="boxes-list">

- [dropdownMenu](@/api/options.md#dropdownmenu)

</div>

**Hooks**

<div class="boxes-list">

- [afterDropdownMenuDefaultOptions](@/api/hooks.md#afterdropdownmenudefaultoptions)
- [afterDropdownMenuHide](@/api/hooks.md#afterdropdownmenuhide)
- [afterDropdownMenuShow](@/api/hooks.md#afterdropdownmenushow)
- [beforeDropdownMenuSetItems](@/api/hooks.md#beforedropdownmenusetitems)
- [beforeDropdownMenuShow](@/api/hooks.md#beforedropdownmenushow)

</div>

**Plugins**

<div class="boxes-list">

- [DropdownMenu](@/api/dropdownMenu.md)

</div>
