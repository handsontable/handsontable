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

The [`Filters`](@/api/filters.md) plugin and the [`ManualColumnFreeze`](@/api/manualColumnFreeze.md) plugin (see below) each append their own entries after this list when enabled -- they don't replace it. `Filters` appends its entries first, and `ManualColumnFreeze` appends after them. See [Filter menu items](#filter-menu-items) for what `Filters` adds.

Some entries come from other plugins, and work only when their plugin is enabled. The `freeze_column` and `unfreeze_column` entries require the [`ManualColumnFreeze`](@/api/manualColumnFreeze.md) plugin. When you enable it, both entries join the default dropdown contents. Each one shows only when it applies: `freeze_column` on a column that is not frozen, and `unfreeze_column` on a column that is.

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

Filter controls inside the column menu use additional navigation rules. For filter-menu keyboard and pointer behavior, see [Navigate the filter menu](@/guides/columns/column-filter/column-filter.md#navigate-the-filter-menu).

## Related keyboard shortcuts

The <kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**↓**</kbd> shortcut works from a data cell. The <kbd>**Ctrl**</kbd>/<kbd>⌘</kbd>+<kbd>**Enter**</kbd> shortcut works only when a column header is focused. Enable [`navigableHeaders: true`](@/api/options.md#navigableheaders) to move focus onto headers with the arrow keys. For more details, see [Keyboard navigation](@/guides/accessibility/accessibility/accessibility.md#keyboard-navigation).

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
