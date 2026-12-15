---
type: reference
title: Pivot table
metaTitle: Pivot table | Handsontable DataGrid for JavaScript
description: Summarize the rows of the grid in a pivot table with row groups, column groups, aggregated values, subtotals, and grand totals.
permalink: /pivot-table
canonicalUrl: /pivot-table
tags:
  - pivot
  - pivot table
  - aggregation
  - group rows
  - subtotals
  - grand total
  - summarize data
  - drill-through
react:
  metaTitle: Pivot table | Handsontable DataGrid for React
angular:
  metaTitle: Pivot table | Handsontable DataGrid for Angular
vue:
  metaTitle: Pivot table | Handsontable DataGrid for Vue
searchCategory: Guides
category: Data management
menuTag: new
addedIn: "20.0.0"
---

Summarize the rows of the grid in a pivot table with row groups, column groups, aggregated values, subtotals, and grand totals.

[[toc]]

## Overview

The [`Pivot`](@/api/pivot.md) plugin of Handsontable DataGrid reads the rows of the grid and shows a summary of them: a pivot table. You pick which fields group the rows, which fields group the columns, and which values the plugin aggregates for each group.

The pivot table takes the place of the source rows inside the same grid. A switch in the fields UI brings the source rows back. The plugin doesn't change your data.

The example below groups 14 orders by region and country in rows, and by product category in columns. Each cell is the sum of the revenue.

::: only-for javascript

::: example #example1 --js 1 --ts 2

@[code](@/content/guides/data-management/pivot-table/javascript/example1.js)
@[code](@/content/guides/data-management/pivot-table/javascript/example1.ts)

:::

:::

::: only-for react

::: example #example1 :react --js 1 --ts 2

@[code](@/content/guides/data-management/pivot-table/react/example1.jsx)
@[code](@/content/guides/data-management/pivot-table/react/example1.tsx)

:::

:::

::: only-for angular

::: example #example1 :angular --ts 1 --html 2

@[code](@/content/guides/data-management/pivot-table/angular/example1.ts)
@[code](@/content/guides/data-management/pivot-table/angular/example1.html)

:::

:::

::: only-for vue

::: example #example1 :vue3

@[code](@/content/guides/data-management/pivot-table/vue/example1.vue)

:::

:::

## Enable the plugin

Set the [`pivot`](@/api/options.md#pivot) option to `true`, or to an object with the options of the plugin.

```js
// show the fields UI, with a layout the plugin picks from your data
pivot: true,
```

```js
// declare the layout, and show the pivot table from the start
pivot: {
  rows: ['region'],
  columns: ['category'],
  values: [{ field: 'revenue', aggregation: 'sum' }],
  enabled: true,
},
```

The `pivot` option works at the grid level only. You can't set it for a column or a cell.

### Source fields

A field is one column of your data. The plugin reads the fields from the [`columns`](@/api/options.md#columns) option: each column whose `data` is a property name becomes a field. The column's `title` is the field's label, and the column's `type` sets the kind of the field:

| Column `type` | Field kind | What you can do with the field |
| --- | --- | --- |
| `numeric` | `number` | Group by it, or aggregate it with any aggregation |
| `date`, `intl-date` | `date` | Group by it, [group it by date units](#group-dates), or aggregate it (earliest, latest, number of days) |
| Any other type | `string` | Group by it, or count its values |

To name the fields yourself, pass them in the `fields` option:

```js
pivot: {
  fields: [
    { key: 'region', label: 'Region', kind: 'string' },
    { key: 'orderDate', label: 'Order date', kind: 'date' },
    { key: 'revenue', label: 'Revenue', kind: 'number' },
  ],
},
```

### The layout at start

The layout is the set of fields in rows, columns, and values. At start, the plugin uses the first of these that applies:

1. The `rows`, `columns`, and `values` options, when at least one of them holds a field.
2. The `defaults` option: an object with `rows`, `columns`, `values`, and `dateGroups`.
3. A layout the plugin picks from your data, when you leave `defaults` out.

Set `defaults` to `false` to start with an empty layout.

The `enabled` option decides what the grid shows at start: the pivot table (`true`) or the source rows (`false`, the default).

## The fields UI

The fields UI is where users build the layout. It has four zones: **Filters**, **Columns**, **Rows**, and **Values**. The `fieldsUi` option picks one of two forms:

| `fieldsUi` | Form | Where it renders |
| --- | --- | --- |
| `'sidebar'` (default) | A field pane: a searchable list of every field with a checkbox, and the four zones below it | Beside the grid, in the `end` [layout slot](@/guides/accessories-and-menus/layout-slots/layout-slots.md) |
| `'toolbar'` | A zone bar: the four zones in a row, each with an add button that opens a list of fields | Above the grid, in the `top` layout slot |

Both forms have the same controls:

- The **Pivot** switch shows the pivot table or the source rows.
- A field in a zone is a pill. Click the pill to open its menu. Click its remove button to take the field out of the zone.
- Drag a pill to reorder it or to move it to another zone. Each pill menu also has a **Move** submenu that does the same without a drag.
- **Swap rows and columns** exchanges the fields of the two zones.
- **Reset** clears the layout.
- **More options** sets where [totals](#totals-and-subtotals) show.

In the field pane, check a field to add it to the zone the plugin suggests, or press <kbd>**Enter**</kbd> on a field to open its **Add to** menu. You can collapse the pane with the button in its header.

The example below uses the zone bar. It groups the order dates by years and quarters, and shows the revenue twice: as a sum and as a percentage of the row total.

::: only-for javascript

::: example #example2 --js 1 --ts 2

@[code](@/content/guides/data-management/pivot-table/javascript/example2.js)
@[code](@/content/guides/data-management/pivot-table/javascript/example2.ts)

:::

:::

::: only-for react

::: example #example2 :react --js 1 --ts 2

@[code](@/content/guides/data-management/pivot-table/react/example2.jsx)
@[code](@/content/guides/data-management/pivot-table/react/example2.tsx)

:::

:::

::: only-for angular

::: example #example2 :angular --ts 1 --html 2

@[code](@/content/guides/data-management/pivot-table/angular/example2.ts)
@[code](@/content/guides/data-management/pivot-table/angular/example2.html)

:::

:::

::: only-for vue

::: example #example2 :vue3

@[code](@/content/guides/data-management/pivot-table/vue/example2.vue)

:::

:::

## Build a layout

### Rows and columns

`rows` and `columns` are arrays of field keys, outermost first. Each field adds one level of groups.

```js
pivot: {
  // a group for each region, and inside it a group for each country
  rows: ['region', 'country'],
  // a column group for each category
  columns: ['category'],
},
```

### Values and aggregations

`values` is an array of objects. Each one names a field and the aggregation that summarizes it. You can use the same field more than once.

```js
pivot: {
  values: [
    { field: 'revenue', aggregation: 'sum' },
    { field: 'revenue', aggregation: 'avg' },
    { field: 'units', aggregation: 'max' },
  ],
},
```

| `aggregation` | Name in the UI | Result |
| --- | --- | --- |
| `'sum'` | Sum | The sum of the numbers |
| `'count'` | Count | The number of values |
| `'distinctCount'` | Distinct Count | The number of different values |
| `'avg'` | Average | The mean of the numbers |
| `'median'` | Median | The median of the numbers |
| `'min'` | Min | The lowest number |
| `'max'` | Max | The highest number |
| `'product'` | Product | The product of the numbers |
| `'countNumbers'` | Count Numbers | The number of numeric values |
| `'stdDev'` | StdDev | The sample standard deviation |
| `'stdDevP'` | StdDevp | The population standard deviation |
| `'var'` | Var | The sample variance |
| `'varP'` | Varp | The population variance |

The kind of the field limits the aggregations:

- A `number` field takes every aggregation.
- A `date` field takes `'max'` (**Latest**), `'min'` (**Earliest**), `'distinctCount'` (**Number of days**), and `'count'`. The menus don't list `'count'`.
- A `string` field takes `'count'` and `'distinctCount'`.

### Show values as

A value can show a calculation on top of its aggregation. Set it in the `showAs` key of the value, or in the **Show values as** submenu of the value's pill.

```js
pivot: {
  rows: ['region'],
  values: [
    // the share of each region in the grand total
    { field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } },
    // the running total along the regions
    { field: 'revenue', aggregation: 'sum', showAs: { type: 'runningTotalIn', field: 'region' } },
  ],
},
```

| `type` | Name in the UI | Other keys |
| --- | --- | --- |
| `'percentOfGrandTotal'` | % of Grand Total | - |
| `'percentOfColumnTotal'` | % of Column Total | - |
| `'percentOfRowTotal'` | % of Row Total | - |
| `'percentOfParentRowTotal'` | % of Parent Row Total | - |
| `'percentOfParentColumnTotal'` | % of Parent Column Total | - |
| `'percentOfParentTotal'` | % of Parent Total | `field` |
| `'percentOf'` | % Of | `field`, `item` |
| `'differenceFrom'` | Difference From | `field`, `item` |
| `'percentDifferenceFrom'` | % Difference From | `field`, `item` |
| `'runningTotalIn'` | Running Total In | `field` |
| `'percentRunningTotalIn'` | % Running Total In | `field` |
| `'rankAscending'` | Rank Smallest to Largest | `field` |
| `'rankDescending'` | Rank Largest to Smallest | `field` |

- `field` is the key of the base field: a field in `rows` or `columns`.
- `item` is the base item to compare with: `{ kind: 'previous' }`, `{ kind: 'next' }`, or `{ kind: 'value', key }`, where `key` is one value of the base field.

### Group dates

A `date` field can be grouped by `'years'`, `'quarters'`, `'months'`, and `'days'`. Users pick the units in the **Group by** items of the field's pill menu. When a user adds a date field to **Rows** or **Columns**, the plugin picks the units from the range of the dates.

To group a date field in the configuration, list its units in `dateGroups`. The date field's own key stands for the finest unit. Each coarser unit is a field of its own, with the key `<field key>#<unit>`.

```js
pivot: {
  dateGroups: { orderDate: ['years', 'quarters'] },
  // years first, then quarters inside each year
  rows: ['orderDate#years', 'orderDate'],
  values: [{ field: 'revenue', aggregation: 'sum' }],
},
```

At runtime, call `setDateGroup()` of the [controller](#the-controller). It changes `dateGroups` and places the fields for you.

### Totals and subtotals

The `totals` option decides where totals show. Users change the same settings in **More options** of the fields UI, and the subtotals of one field in the **Subtotals** submenu of its pill.

| Key | Values | Default | Description |
| --- | --- | --- | --- |
| `grandRow` | `'off'`, `'top'`, `'bottom'` | `'bottom'` | The grand total row. A layout with no row field always shows it |
| `grandColumn` | `'off'`, `'start'`, `'end'` | `'end'` | The grand total column. A layout with no column field always shows it |
| `subtotals` | `'off'`, `'top'`, `'bottom'` | `'top'` | The subtotals of row groups: on the group row, or in a row below the group. `'off'` also hides the subtotals of an expanded column group |
| `includeFiltered` | Boolean | `false` | Compute subtotals and grand totals from every source row, including the rows the filters hide |
| `fieldSubtotals` | An object of field keys to `'auto'`, `'none'`, or an array of aggregations | `{}` | The subtotals of one row or column field. `'auto'` follows `subtotals`. An array shows one subtotal for each aggregation |

```js
pivot: {
  rows: ['region', 'country'],
  values: [{ field: 'revenue', aggregation: 'sum' }],
  totals: {
    grandRow: 'top',
    grandColumn: 'end',
    subtotals: 'bottom',
    includeFiltered: false,
    // show the sum and the average for each region
    fieldSubtotals: { region: ['sum', 'avg'] },
  },
},
```

### Sort the pivot table

By default, the pivot table sorts each level of rows by its labels, in ascending order. To sort, click a column header of the pivot table: the first column sorts by label, and a value column sorts each level of rows by that value.

In the configuration, set `sort`:

```js
// sort the row labels in descending order
pivot: {
  sort: { by: 'label', order: 'desc' },
},
```

To sort by a value column, pass the key of the column in `column`. Read the keys of the current columns from `getColumnKeys()` of the [controller](#the-controller).

### Filter the data

The pivot table summarizes the rows that pass the filters of the grid. Filtering is the job of the [`Filters`](@/api/filters.md) plugin, so set [`filters`](@/api/options.md#filters) to `true` to let users filter by a field. A field in the **Filters** zone, or the **Filter** item of a pill menu, opens a list of the field's values.

A filter that users set on the source rows applies to the pivot table too.

### Collapse and expand groups

Each row group and each column group has a button that collapses or expands it. A collapsed group shows its totals.

The pivot table keeps the collapsed column groups when the data, the sort, or a filter changes. A change of the row or column fields expands every group.

## The header menu

With the `headerMenu` option on (the default), the plugin adds two menus:

- **In the source rows:** a **Pivot** submenu at the end of the [column menu](@/guides/accessories-and-menus/column-menu/column-menu.md). It adds the column's field to **Rows**, **Columns**, or **Values**, or removes it. This submenu needs the [`dropdownMenu`](@/api/options.md#dropdownmenu) option. If you pass your own list of items in `dropdownMenu`, add the `'pivot'` key to it.
- **In the pivot table:** a menu button on each header that has commands. A row or column field header offers the filter, **Remove**, **Subtotals**, and **Group by** for a date field. A value header offers the aggregations, **Show values as**, and **Remove**.

Set `headerMenu` to `false` to remove both.

## The wizard

With the `wizard` option on (the default), an empty layout shows a start prompt in the fields UI, with two buttons: **Guide me** and **Start from scratch**. **Guide me** opens the **Create a pivot table** dialog, which asks what to list down the side, what to compare across the top, and which numbers to show. The pivot table changes only after the user clicks **Finish**.

The wizard needs the [`Dialog`](@/api/dialog.md) plugin, so set [`dialog`](@/api/options.md#dialog) to `true`. Without it, the start prompt shows only **Start from scratch**, and the plugin logs a console warning.

With the [`Notification`](@/api/notification.md) plugin on, the wizard shows a message after it creates a layout.

Set `wizard` to `false` to remove the start prompt and the wizard.

## Edit the source rows of a cell (drill-through)

With the `drillThrough` option on (the default), a double-click or <kbd>**Enter**</kbd> on a value cell or a row label of the pivot table opens a dialog with the source rows behind that cell. Users can edit the rows, add rows, and remove rows there. **Save** writes the changes to the source data and updates the pivot table. **Cancel** drops them.

Drill-through needs the [`Dialog`](@/api/dialog.md) plugin, so set [`dialog`](@/api/options.md#dialog) to `true`. Without it, a cell opens nothing, and the plugin logs a console warning.

```js
// the wizard and drill-through need the Dialog plugin
dialog: true,
pivot: true,
```

Set `drillThrough` to `false` to keep the pivot table read-only.

## The context menu entry

With the [`ContextMenu`](@/api/contextMenu.md) plugin on, the context menu of the source rows has a **Create pivot table** item. It shows the pivot table and opens the fields UI. The item is hidden while the pivot table is shown.

If you pass your own list of items in [`contextMenu`](@/api/options.md#contextmenu), add the `'pivot_create'` key to it.

## Pivot tables in sheet tabs

With the [`SheetsBar`](@/api/sheetsBar.md) plugin, each sheet tab has its own pivot table, and a pivot table can have a sheet tab of its own.

- **In the same sheet:** the pivot table takes the place of the rows of the active sheet, and the **Pivot** switch brings the rows back.
- **In a new sheet:** the plugin adds a sheet tab named **Pivot 1**, **Pivot 2**, and so on. The tab shows a pivot table of the rows of the sheet that was active. The source sheet keeps its rows, and the pivot tab has no switch.

With sheet tabs, **Create pivot table** in the context menu is a submenu with **In this sheet** and **In a new sheet**. From code, call [`showPivot()`](@/api/pivot.md#showpivot):

```js
const pivot = hot.getPlugin('pivot');

// a pivot table in a sheet tab of its own
pivot.showPivot({
  destination: 'newSheet',
  config: {
    rows: ['region'],
    values: [{ field: 'revenue', aggregation: 'sum' }],
  },
});

// every pivot table of the workbook
pivot.getPivots();
// [{ sheetId: 3, sourceSheetId: 1, destination: 'newSheet', isShown: true, config: { ... } }]
```

The layout keys and `enabled` of the grid-level `pivot` option apply to the sheet the grid opens with. A sheet's own `pivot` object, in `sheets[].settings.pivot`, sets only `fieldsUi`, `wizard`, `headerMenu`, and `drillThrough`.

A pivot tab is a sheet of the bar, so users rename, duplicate, move, and remove it as any other tab. Its tab shows a pivot icon before the name, so it stays recognizable after a rename; a sheet that shows a pivot table in place of its own rows keeps a plain tab. Assistive technology reads the tab's name and the description "Pivot". A copy of a tab that has a pivot table gets a copy of the pivot table.

### Limits with sheet tabs

- The sheet under a pivot tab holds no rows. A file export, and a formula that refers to the pivot sheet, see no values. Copy works from the pivot table only.
- You can't declare the layout of a sheet's pivot table in `sheets[].settings.pivot`. Call `showPivot()` with a `config`.
- A pivot tab filters by value only. Its filters combine with the filters the source sheet had the last time the user left that sheet.
- A change of the source sheet's filters reaches a pivot tab when the user leaves the source sheet.
- Saving the source rows of a cell from a pivot tab can't be undone, and it clears the undo history of the source sheet. To write the changes, the plugin switches to the source sheet and back, so the sheet hooks ([`beforeSheetTabChange`](@/api/hooks.md#beforesheettabchange), [`afterSheetTabChange`](@/api/hooks.md#aftersheettabchange)) and the data load hooks fire twice, with the source `Pivot.drillThrough`. A listener that cancels the switch cancels the save.
- When the source sheet of a pivot tab is removed, the pivot tab stays, with a message in place of the table.
- A source column removed or renamed after a pivot tab was created leaves its fields in that pivot table, with empty values. A pivot tab reads its fields once, when it is created.
- A change you make in place to the data array of a sheet that isn't shown doesn't update a pivot table until another change does.
- [`afterPivotToggle`](@/api/hooks.md#afterpivottoggle) doesn't fire on a tab change. Read [`isPivotShown()`](@/api/pivot.md#ispivotshown) in [`afterSheetTabChange`](@/api/hooks.md#aftersheettabchange).
- [`getController()`](@/api/pivot.md#getcontroller) returns the controller of the active tab. Call it again after a tab change.

## API

Get the plugin instance with [`getPlugin()`](@/api/core.md#getplugin).

```js
const pivot = hot.getPlugin('pivot');

// show the pivot table, with the fields UI open
pivot.showPivot();

// show the pivot table with a new layout
pivot.showPivot({
  config: {
    rows: ['category'],
    values: [{ field: 'units', aggregation: 'sum' }],
  },
});

// tell whether the pivot table is shown
pivot.isPivotShown();

// show the source rows again
pivot.hidePivot();
```

| Method | Description |
| --- | --- |
| [`showPivot(options)`](@/api/pivot.md#showpivot) | Shows a pivot table. `options.destination` is `'current'` (default) or `'newSheet'`. `options.config` sets the layout |
| [`hidePivot()`](@/api/pivot.md#hidepivot) | Shows the source rows again |
| [`isPivotShown()`](@/api/pivot.md#ispivotshown) | Returns `true` when the pivot table is shown |
| [`getPivots()`](@/api/pivot.md#getpivots) | Returns the pivot tables of the grid, each with `sheetId`, `sourceSheetId`, `destination`, `isShown`, and `config` |
| [`getController()`](@/api/pivot.md#getcontroller) | Returns the controller, which reads and changes the layout |

### The controller

The controller is the object that holds the layout. The fields UI uses it for every change, and your code can do the same.

```js
const controller = hot.getPlugin('pivot').getController();

// read the layout: rows, columns, values, sort, totals, and dateGroups
controller.getConfig();

// change parts of the layout; the keys you leave out stay as they are
controller.setConfig({
  rows: ['category'],
  columns: [],
});

// group a date field, and place its fields in Columns
controller.setDateGroup('orderDate', ['years', 'months'], 'columns');

// clear the layout
controller.reset();
```

| Method | Description |
| --- | --- |
| `getConfig()` | Returns a copy of the layout |
| `setConfig(partial)` | Changes the keys of the layout that `partial` holds |
| `reset()` | Clears the layout and restores the default totals |
| `getFields()` | Returns the fields, each with `key`, `label`, and `kind`, including the fields that date grouping adds |
| `setDateGroup(field, units, zone)` | Groups a date field by `units`. `null` removes the grouping |
| `getColumnKeys()` | Returns the keys of the columns of the pivot table, for `sort` |
| `getCellSource(row, column)` | Returns what a cell of the pivot table stands for: its title, its row and column paths, and the indexes of its source rows |
| `on(event, callback)`, `off(event, callback)` | Adds or removes a listener of `configChange`, `toggle`, or `filterChange` |

The controller throws an error while the plugin is disabled.

### Hooks

```js
const hot = new Handsontable(container, {
  pivot: true,
  afterPivotConfigChange(config) {
    // save the layout, for example to restore it on the next visit
    localStorage.setItem('pivotLayout', JSON.stringify(config));
  },
  afterPivotToggle(isShown) {
    console.log(isShown ? 'The pivot table is shown' : 'The source rows are shown');
  },
});
```

| Hook | Fires |
| --- | --- |
| [`afterPivotConfigChange(config)`](@/api/hooks.md#afterpivotconfigchange) | After the layout changed: a field was added, moved, or removed, or an aggregation, the sort, the totals, or the date grouping changed |
| [`afterPivotToggle(isShown)`](@/api/hooks.md#afterpivottoggle) | After the pivot table was shown, or the source rows were shown again |

### Change the options at runtime

Pass a `pivot` object to [`updateSettings()`](@/api/core.md#updatesettings). The layout and the shown table stay as they are, unless the object names them.

```js
// swap the field pane for the zone bar, and keep the layout
hot.updateSettings({
  pivot: { fieldsUi: 'toolbar' },
});
```

## Configuration options

| Option | Possible settings | Default | Description |
| --- | --- | --- | --- |
| `rows` | An array of field keys | `[]` | The fields grouped in rows, outermost first |
| `columns` | An array of field keys | `[]` | The fields grouped in columns, outermost first |
| `values` | An array of `{ field, aggregation, showAs }` objects | `[]` | The summarized values. See [Values and aggregations](#values-and-aggregations) |
| `sort` | `{ by: 'label', order }`, `{ by: 'value', column, order }`, or `null` | `null` | The sort of the pivot table. `order` is `'asc'` or `'desc'`. `null` sorts the rows by label, in ascending order |
| `totals` | An object | See [Totals and subtotals](#totals-and-subtotals) | Where grand totals and subtotals show |
| `dateGroups` | An object of date field keys to arrays of `'years'`, `'quarters'`, `'months'`, `'days'` | None | The date grouping of each date field |
| `defaults` | An object with `rows`, `columns`, `values`, and `dateGroups`, or `false` | A layout picked from the data | The layout used at start when `rows`, `columns`, and `values` are empty. `false` starts with an empty layout |
| `fields` | An array of `{ key, label, kind }` objects | Read from [`columns`](@/api/options.md#columns) | The source fields. `kind` is `'string'`, `'number'`, or `'date'` |
| `enabled` | Boolean | `false` | Shows the pivot table from the start |
| `fieldsUi` | `'sidebar'`, `'toolbar'` | `'sidebar'` | The form of the fields UI |
| `wizard` | Boolean | `true` | Shows the start prompt and the wizard for an empty layout |
| `headerMenu` | Boolean | `true` | Adds the **Pivot** submenu to the column menu, and a menu to the headers of the pivot table |
| `drillThrough` | Boolean | `true` | Opens the source rows of a pivot cell for editing |

The plugin turns on the plugins it builds the pivot table with: [`NestedRows`](@/api/nestedRows.md), [`NestedHeaders`](@/api/nestedHeaders.md), [`CollapsibleColumns`](@/api/collapsibleColumns.md), and [`ColumnSorting`](@/api/columnSorting.md) must be part of your build. If you [import modules](@/guides/tools-and-building/modules/modules.md) one by one, register them together with `Pivot`.

## Known limitations

- The pivot table is read-only. To change the data, edit the source rows, or use [drill-through](#edit-the-source-rows-of-a-cell-drill-through).
- The plugin reads fields only from columns whose `data` is a property name, so your rows must be objects. For rows that are arrays, the plugin finds no fields unless you pass `fields`.
- A layout with many column groups renders slowly. The plugin sets no limit on the number of columns.
- The labels of aggregations in headers (for example, **Sum of Revenue**), the names of date groups, and the summaries of filters are in English in every [language](@/guides/internationalization/language/language.md). The fields UI, the menus, the wizard, and the dialogs are translated.
- The short numbers in the preview of the wizard use the `en-US` format, not the grid's [locale](@/guides/internationalization/locale/locale.md).
- Users can't drag a column header of the source rows onto a zone. Use the field pane, the zone bar, or the column menu.
- The plugin works only in the main grid instance, not in a grid nested in another one.
- The wizard and drill-through need the [`Dialog`](@/api/dialog.md) plugin. One dialog shows at a time, so the wizard doesn't open while the source rows of a cell are open.
- Drill-through skips a removal of a row that a filter hides, with a console warning.
- With the [`SheetsBar`](@/api/sheetsBar.md) plugin, see [Limits with sheet tabs](#limits-with-sheet-tabs).

## Related keyboard shortcuts

The fields UI, its menus, and the dialogs work with the keyboard. <kbd>**Tab**</kbd> moves between the grid and the fields UI.

| Windows | macOS | Action |
| --- | --- | --- |
| <kbd>**Enter**</kbd> / <kbd>**Space**</kbd> | <kbd>**Enter**</kbd> / <kbd>**Space**</kbd> | On a pill: open its menu. On the **Pivot** switch: show the pivot table or the source rows |
| <kbd>**Space**</kbd> | <kbd>**Space**</kbd> | On a field of the field pane: add the field to the layout, or remove it |
| <kbd>**Enter**</kbd> | <kbd>**Enter**</kbd> | On a field of the field pane: open its **Add to** menu. On a value cell or a row label of the pivot table: open its source rows |
| <kbd>**↑**</kbd> / <kbd>**↓**</kbd> / <kbd>**Home**</kbd> / <kbd>**End**</kbd> | <kbd>**↑**</kbd> / <kbd>**↓**</kbd> / <kbd>**Home**</kbd> / <kbd>**End**</kbd> | Move between the fields of the field pane |
| <kbd>**Delete**</kbd> | <kbd>**Delete**</kbd> | On a pill of the zone bar: remove the field |
| <kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**↓**</kbd> | <kbd>**Shift**</kbd>+<kbd>**Option**</kbd>+<kbd>**↓**</kbd> | Open the column menu of the selected cell's column |
| <kbd>**Escape**</kbd> | <kbd>**Escape**</kbd> | Close the open menu or dialog |

## Related API reference

**Configuration options**

<div class="boxes-list">

- [pivot](@/api/options.md#pivot)
- [dialog](@/api/options.md#dialog)
- [filters](@/api/options.md#filters)
- [sheetsBar](@/api/options.md#sheetsbar)

</div>

**Core methods**

<div class="boxes-list">

- [getPlugin](@/api/core.md#getplugin)
- [updateSettings](@/api/core.md#updatesettings)

</div>

**Hooks**

<div class="boxes-list">

- [afterPivotConfigChange](@/api/hooks.md#afterpivotconfigchange)
- [afterPivotToggle](@/api/hooks.md#afterpivottoggle)

</div>

**Plugins**

<div class="boxes-list">

- [Pivot](@/api/pivot.md)
- [Dialog](@/api/dialog.md)
- [Filters](@/api/filters.md)
- [SheetsBar](@/api/sheetsBar.md)

</div>
