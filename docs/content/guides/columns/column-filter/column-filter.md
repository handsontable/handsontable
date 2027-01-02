---
menuTagVersion: "19.0"
type: how-to
title: Column filter
metaTitle: Column filter | Handsontable DataGrid for JavaScript
description: Filter your data by values or by a set of conditions.
permalink: /column-filter
canonicalUrl: /column-filter
tags:
  - filter
  - filtering
  - data filtering
  - dynamic filter
  - operator
  - criteria
  - conditions
  - expression
  - subset of data
  - excel filter
  - advanced filter
  - dropdown
react:
  metaTitle: Column filter | Handsontable DataGrid for React
angular:
  metaTitle: Column filter | Handsontable DataGrid for Angular
vue:
  metaTitle: Column filter | Handsontable DataGrid for Vue
searchCategory: Guides
category: Columns
menuTag: updated
---
Filter data by values or by a set of conditions, using Handsontable DataGrid's intuitive user interface or
flexible API.

[[toc]]

## Overview

Filtering lets you quickly find the information that you're looking for, based on specific criteria.
This makes data analysis easier and faster, especially with large data sets.

Handsontable's built-in filtering interface resembles Excel's, so it's intuitive even to
non-technical users. And if you want to implement your own interface, you can easily filter data
programmatically, using Handsontable's API.

You can filter data by value, or use the built-in conditions, which are different for each of the
available column types. You can also choose which conditions the menu offers, for the whole grid,
per data type, or per column. See
[Choose the conditions the filter menu offers](#choose-the-conditions-the-filter-menu-offers).

## Filtering demo

Click on one of the column menu buttons (▼) and play around with filtering by selecting values or
conditions-based criteria.

After filtering, the column readjusts its width to the longest value displayed on screen. To disable
this behavior, set
[fixed column widths](@/guides/columns/column-width/column-width.md#set-the-column-width-as-a-constant).

::: only-for javascript

::: example #exampleFilterBasicDemo --html 1 --js 2 --ts 3

@[code](@/content/guides/columns/column-filter/javascript/exampleFilterBasicDemo.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleFilterBasicDemo.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleFilterBasicDemo.ts)

:::

:::

::: only-for react

::: example #exampleFilterBasicDemo :react --js 1 --ts 2

@[code](@/content/guides/columns/column-filter/react/exampleFilterBasicDemo.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleFilterBasicDemo.tsx)

:::

:::

::: only-for angular

::: example #example1 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example1.ts)
@[code](@/content/guides/columns/column-filter/angular/example1.html)

:::

:::

::: only-for vue

::: example #exampleFilterBasicDemo :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleFilterBasicDemo.vue)

:::

:::

## Enable filtering

To enable the filtering interface for all columns, you need to do two things:

1. Set the `filters` option to `true`.
2. Enable the interface by setting the `dropdownMenu` option to `true`.

Enabling the `filters` option without the interface can be useful if you plan to create your own
custom interface for filtering by using the API.

::: only-for javascript

```js
const configurationOptions = {
  // enable filtering
  filters: true,
  // enable the column menu
  dropdownMenu: true,
};
```

:::

::: only-for react

```jsx
<HotTable
  // enable filtering
  filters={true}
  // enable the column menu
  dropdownMenu={true}
/>
```

:::

::: only-for angular

```ts
const configurationOptions = {
  // enable filtering
  filters: true,
  // enable the column menu
  dropdownMenu: true,
};
```

```html
<hot-table [settings]="configurationOptions"></hot-table>
```

:::

::: only-for vue

```js
const hotSettings = {
  // enable filtering
  filters: true,
  // enable the column menu
  dropdownMenu: true,
};
```

```html
<HotTable :settings="hotSettings" />
```

:::

<span style="display: none;"></span>

By default, the column menu presents the filtering interface along with other default items such as
**Insert column left**. To display only the filtering interface, pass an array of filter items in
the configuration.

::: only-for javascript

::: example #exampleShowFilterItemsOnly --html 1 --js 2 --ts 3

@[code](@/content/guides/columns/column-filter/javascript/exampleShowFilterItemsOnly.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleShowFilterItemsOnly.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleShowFilterItemsOnly.ts)

:::

:::

::: only-for react

::: example #exampleShowFilterItemsOnly :react --js 1 --ts 2

@[code](@/content/guides/columns/column-filter/react/exampleShowFilterItemsOnly.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleShowFilterItemsOnly.tsx)

:::

:::


::: only-for angular

::: example #example2 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example2.ts)
@[code](@/content/guides/columns/column-filter/angular/example2.html)

:::

:::

::: only-for vue

::: example #exampleShowFilterItemsOnly :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleShowFilterItemsOnly.vue)

:::

:::

### Enable filtering for individual columns

To turn filtering off for one column, set `filters` to `false` for that column in the
[`columns`](@/api/options.md#columns) option:

```js
filters: true,
dropdownMenu: true,
columns: [
  { data: 'brand' },
  // no filter controls in this column's menu
  { data: 'model', filters: false },
],
```

The column's dropdown menu still opens, so items such as **Clear column** stay available -- only the
filter controls are gone. Filtering that column through the API still works:
[`addCondition()`](@/api/filters.md#addcondition) does not consult this option.

`filters` takes different values at the two levels it works at:

| Level | Accepted values | What it does |
| ----- | --------------- | ------------ |
| Grid | `true`, `false`, or an object | Switches the plugin on or off, and carries its settings |
| Inside [`columns`](@/api/options.md#columns) | `false` | Hides the filter controls in that column's dropdown menu |
| Inside [`columns`](@/api/options.md#columns) | `{ availableConditions: ... }` | Chooses the operators that column's **Filter by condition** lists offer. See [Choose the conditions the filter menu offers](#choose-the-conditions-the-filter-menu-offers). |

At the column level, an object is read for `availableConditions` only. The other sub-options --
`searchMode` and `filterFixedRows` -- are read once for the whole grid, so inside `columns` they are
ignored and log a warning:

```js
// WRONG -- `filterFixedRows` is ignored here, and warns once
columns: [{ filters: { filterFixedRows: false } }],
```

TypeScript rejects that too: inside `columns`, `filters` is typed as a boolean or an object that
holds only `availableConditions`.

To change the *order* of the values in a column's **Filter by value** list, use the
[`filterValueComparator`](@/api/options.md#filtervaluecomparator) option, which does work inside
`columns`. See [Change the order of values in the filter list](#change-the-order-of-values-in-the-filter-list).

Turning a column off hides its filter controls; it does not clear a filter the column already has.
A condition added through the API keeps filtering, and the menu can no longer show it, so clear it
with [`clearConditions()`](@/api/filters.md#clearconditions) rather than from the menu.

In the following demo, every column is filterable except **Model**. Open that column's menu and the
filter controls are gone, while the rest of the menu still works.

::: only-for javascript

::: example #exampleDisableFilterForColumn --html 1 --js 2 --ts 3

@[code](@/content/guides/columns/column-filter/javascript/exampleDisableFilterForColumn.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleDisableFilterForColumn.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleDisableFilterForColumn.ts)

:::

:::

::: only-for react

::: example #exampleDisableFilterForColumn :react --js 1 --ts 2

@[code](@/content/guides/columns/column-filter/react/exampleDisableFilterForColumn.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleDisableFilterForColumn.tsx)

:::

:::

::: only-for angular

::: example #example15 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example15.ts)
@[code](@/content/guides/columns/column-filter/angular/example15.html)

:::

:::

::: only-for vue

::: example #exampleDisableFilterForColumn :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleDisableFilterForColumn.vue)

:::

:::

For finer control, you can hide individual menu items instead. In the following demo, only the
**Brand** column is filterable, while the other columns are not. However, the **Model** column still
has the column menu available in case you want to have some useful items in the menu such as
**Clear column**.

::: only-for javascript

::: example #exampleEnableFilterInColumns --html 1 --js 2 --ts 3

@[code](@/content/guides/columns/column-filter/javascript/exampleEnableFilterInColumns.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleEnableFilterInColumns.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleEnableFilterInColumns.ts)

:::

:::

::: only-for react

::: example #exampleEnableFilterInColumns :react --js 1 --ts 2

@[code](@/content/guides/columns/column-filter/react/exampleEnableFilterInColumns.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleEnableFilterInColumns.tsx)

:::

:::

::: only-for angular

::: example #example3 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example3.ts)
@[code](@/content/guides/columns/column-filter/angular/example3.html)

:::

:::

::: only-for vue

::: example #exampleEnableFilterInColumns :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleEnableFilterInColumns.vue)

:::

:::

### Enable filtering within already filtered results

To apply filters based on the search input, set `searchMode` to `'apply'`. You can then apply the filter by either pressing the <kbd>**Enter**</kbd> key while the search input is focused or by clicking the `OK` button.

::: only-for javascript

```js
const configurationOptions = {
  // enable filtering
  filters: {
    searchMode: 'apply'
  },
  // enable the column menu
  dropdownMenu: true,
};
```

:::

::: only-for react

```jsx
<HotTable
  // enable filtering
  filters={{
    searchMode: 'apply'
  }}
  // enable the column menu
  dropdownMenu={true}
/>
```

:::

::: only-for angular

```ts
const configurationOptions = {
  // enable filtering
  filters: {
    searchMode: 'apply'
  },
  // enable the column menu
  dropdownMenu: true,
};
```

```html
<hot-table [settings]="configurationOptions"></hot-table>
```

:::

::: only-for vue

```js
const hotSettings = {
  // enable filtering
  filters: {
    searchMode: 'apply'
  },
  // enable the column menu
  dropdownMenu: true,
};
```

```html
<HotTable :settings="hotSettings" />
```

:::

::: only-for javascript

::: example #exampleSearchMode --html 1 --js 2 --ts 3

@[code](@/content/guides/columns/column-filter/javascript/exampleSearchMode.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleSearchMode.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleSearchMode.ts)

:::

:::

::: only-for react

::: example #exampleSearchMode :react --js 1 --ts 2

@[code](@/content/guides/columns/column-filter/react/exampleSearchMode.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleSearchMode.tsx)

:::

:::

::: only-for angular

::: example #example12 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example12.ts)
@[code](@/content/guides/columns/column-filter/angular/example12.html)

:::

:::

::: only-for vue

::: example #exampleSearchMode :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleSearchMode.vue)

:::

:::

## Filter different types of data

With its built-in cell types, Handsontable makes it easy to handle common data types like text,
numbers, and dates by providing numerous configuration options. In addition, the filtering feature
is designed to understand the underlying data and provides an adaptive interface that is tailored to
each data type.

::: only-for javascript

::: example #exampleFilterDifferentTypes --html 1 --js 2 --ts 3

@[code](@/content/guides/columns/column-filter/javascript/exampleFilterDifferentTypes.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleFilterDifferentTypes.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleFilterDifferentTypes.ts)

:::

:::

::: only-for react

::: example #exampleFilterDifferentTypes :react --js 1 --ts 2

@[code](@/content/guides/columns/column-filter/react/exampleFilterDifferentTypes.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleFilterDifferentTypes.tsx)

:::

:::

::: only-for angular

::: example #example4 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example4.ts)
@[code](@/content/guides/columns/column-filter/angular/example4.html)

:::

:::

::: only-for vue

::: example #exampleFilterDifferentTypes :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleFilterDifferentTypes.vue)

:::

:::


The following table contains all available filter operators for each built-in data type.

| Cell type                                                        | Available filter operators                                                                                                                    |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| All cell types                                                   | Default operators:<br><br>None<br>Is empty<br>Is not empty<br>Is equal to<br>Is not equal to                                                  |
| text<br>time<br>checkbox<br>dropdown<br>autocomplete<br>password | Default operators plus:<br><br>Begins with<br>Ends with<br>Contains<br>Does not contain                                                       |
| checkbox                                                         | The text operators above plus:<br><br>Is checked<br>Is unchecked                                                                              |
| numeric                                                          | Default operators plus:<br><br>Greater than<br>Greater than or equal to<br>Less than<br>Less than or equal to<br>Is between<br>Is not between |
| date                                                             | Default operators plus:<br><br>Before (exclusive -- boundary date excluded)<br>Before or equal to (boundary date included)<br>After (exclusive -- boundary date excluded)<br>After or equal to (boundary date included)<br>Is between<br>Tomorrow<br>Today<br>Yesterday                                                |
| intl-date                                                        | Default operators plus:<br><br>Before (exclusive -- boundary date excluded)<br>Before or equal to (boundary date included)<br>After (exclusive -- boundary date excluded)<br>After or equal to (boundary date included)<br>Is between<br>Tomorrow<br>Today<br>Yesterday                                                |
| intl-time                                                        | Default operators plus:<br><br>Begins with<br>Ends with<br>Contains<br>Does not contain<br>Before (exclusive -- boundary time excluded)<br>Before or equal to (boundary time included)<br>After (exclusive -- boundary time excluded)<br>After or equal to (boundary time included)<br>Is between                      |

An empty cell never matches **Greater than**, **Greater than or equal to**, **Less than**,
**Less than or equal to**, or **Is between**, and it always matches **Is not between**. This applies to
every column type: on a numeric column, for example, an empty cell doesn't count as `0`. To find empty
cells, use **Is empty**.

On a checkbox column, **Is checked** keeps the cells whose value matches the column's
[`checkedTemplate`](@/api/options.md#checkedtemplate), and **Is unchecked** keeps the cells whose value
matches its [`uncheckedTemplate`](@/api/options.md#uncheckedtemplate). Letter case is ignored, as the
checkbox does when it draws the value. An empty cell matches neither operator, even though the checkbox
draws it unchecked, unless the template itself is empty. To find empty cells, use **Is empty**.

When a [`dataProvider`](@/api/options.md#dataprovider) backs the grid, your server evaluates the
conditions, so a checkbox column offers the text operators only, without **Is checked** and
**Is unchecked**.

To offer only some of these operators, or to change their order, see
[Choose the conditions the filter menu offers](#choose-the-conditions-the-filter-menu-offers).

The **None** operator clears the column's filter. Its programmatic equivalent is
[`filters.removeConditions(column)`](@/api/filters.md#removeconditions). For more on clearing
filters with the API, see [Clear a column filter](#clear-a-column-filter).

For the **Before**, **After**, **Before or equal to**, **After or equal to**, and **Is between**
operators on `date`, `intl-date`, and `intl-time` columns, the filter menu shows a native date or
time input. On `date` and `intl-date` columns, the **Is equal to** and **Is not equal to**
operators show a native date input as well. Pick the value from the browser's picker or type it in
your locale's format. When you set the condition through the API instead, pass the value as an
ISO 8601 string (`YYYY-MM-DD` for dates, `HH:mm` for times).

## Filtering with nested headers

The [`Filters`](@/api/filters.md) plugin works together with
[nested headers](@/guides/columns/column-groups/column-groups.md). When you group columns with the
[`nestedHeaders`](@/api/options.md#nestedheaders) option, the column menu button (▼) and the
filtering interface attach only to the lowest level of the header structure. The group headers on
the levels above don't get a filter menu of their own.

::: only-for javascript

::: example #exampleFilterNestedHeaders --html 1 --js 2 --ts 3

@[code](@/content/guides/columns/column-filter/javascript/exampleFilterNestedHeaders.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleFilterNestedHeaders.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleFilterNestedHeaders.ts)

:::

:::

::: only-for react

::: example #exampleFilterNestedHeaders :react --js 1 --ts 2

@[code](@/content/guides/columns/column-filter/react/exampleFilterNestedHeaders.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleFilterNestedHeaders.tsx)

:::

:::

::: only-for angular

::: example #example18 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example18.ts)
@[code](@/content/guides/columns/column-filter/angular/example18.html)

:::

:::

::: only-for vue

::: example #exampleFilterNestedHeaders :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleFilterNestedHeaders.vue)

:::

:::

## Filtering with parent-child rows

The [`Filters`](@/api/filters.md) plugin works together with the [`NestedRows`](@/api/nestedRows.md) plugin. A row that matches the filter stays visible with all its parent rows, and a parent row that matches stays visible with all its child rows. The **Filter by value** list shows the values of every row that the other columns' filters keep, including rows inside collapsed parents. For details, see [Filtering](@/guides/rows/row-parent-child/row-parent-child.md#filtering) in the parent-child rows guide.

## Choose the conditions the filter menu offers

To change which operators the **Filter by condition** lists offer, use the `availableConditions`
setting of the [`filters`](@/api/options.md#filters) option. You can set it for the whole grid, per
data type, or for one column inside [`columns`](@/api/options.md#columns).

`availableConditions` takes one of three shapes:

```js
// offer only these conditions, in this order ('---------' adds a separator)
availableConditions: ['eq', 'gt', '---------', 'between'],

// offer the default list for the column's data type, minus these conditions
availableConditions: { exclude: ['not_between'] },

// one of the two shapes above per data type
availableConditions: {
  numeric: { exclude: ['not_between'] },
  text: ['contains', 'begins_with'],
},
```

The data type keys are `text`, `numeric`, `date`, `intl-date`, `intl-time`, and `intl-datetime`. A
column whose cell type has no list of its own, such as `dropdown`, uses the `text` list. A
`checkbox` column uses the `text` list with **Is checked** and **Is unchecked** added after
**Is not empty**, and follows the `text` key.

To offer only the operators that suit a checkbox column, give the column its own list:

```js
columns: [
  {
    type: 'checkbox',
    filters: { availableConditions: ['empty', 'not_empty', 'checked', 'unchecked'] },
  },
],
```

A column's own `availableConditions` replaces the grid-level one for that column. The two are not
merged:

```js
filters: {
  // every numeric column drops "Is not between"
  availableConditions: {
    numeric: { exclude: ['not_between'] },
  },
},
columns: [
  // this column offers only its own list
  { type: 'numeric', filters: { availableConditions: ['gt', 'lt'] } },
  // this column follows the grid-level rule
  { type: 'numeric' },
],
```

The names are the ones [`addCondition()`](@/api/filters.md#addcondition) takes:

| Name | Operator in the menu |
| ---- | -------------------- |
| `empty`, `not_empty` | Is empty, Is not empty |
| `checked`, `unchecked` | Is checked, Is unchecked (`checkbox` columns) |
| `eq`, `neq` | Is equal to, Is not equal to |
| `begins_with`, `ends_with` | Begins with, Ends with |
| `contains`, `not_contains` | Contains, Does not contain |
| `gt`, `gte`, `lt`, `lte` | Greater than, Greater than or equal to, Less than, Less than or equal to |
| `between`, `not_between` | Is between, Is not between |
| `date_before`, `date_before_or_equal`, `date_after`, `date_after_or_equal`, `date_tomorrow`, `date_today`, `date_yesterday` | The `date` operators |
| `intl_date_before`, `intl_date_before_or_equal`, `intl_date_after`, `intl_date_after_or_equal`, `intl_date_between`, `intl_date_tomorrow`, `intl_date_today`, `intl_date_yesterday` | The `intl-date` operators |
| `intl_time_before`, `intl_time_before_or_equal`, `intl_time_after`, `intl_time_after_or_equal`, `intl_time_between` | The `intl-time` operators |
| `intl_datetime_before`, `intl_datetime_before_or_equal`, `intl_datetime_after`, `intl_datetime_after_or_equal`, `intl_datetime_between`, `intl_datetime_tomorrow`, `intl_datetime_today`, `intl_datetime_yesterday` | The `intl-datetime` operators |

A few rules apply to every shape:

- **None** always stays first, so you do not need to list it.
- A list can only pick operators that the column's data type offers by default. Any other name is
  left out.
- Separators left at the start, at the end, or side by side are removed.
- The setting changes the lists only. A condition you add with
  [`addCondition()`](@/api/filters.md#addcondition) still filters, even if the list does not offer
  it, and the column's menu still shows it as the selected condition.
  A [view state](@/guides/getting-started/view-state/view-state.md) that carries such a condition
  restores the other columns' filters but leaves out that column's filter, because the restore checks
  each built-in condition against the lists that the column's cell types offer.
- A column whose own `availableConditions` is `undefined` uses the grid-level value.

Handsontable logs a console warning when the grid is created, and when you change the setting, for
each of these mistakes:

- A name that no data type offers, for example a typo in `exclude`.
- A name in a column's list that the column's data type does not offer.
- A data type key without a list of its own, such as `dropdown`. That entry is ignored, and the
  other entries still apply.

To change the setting at runtime, pass the whole `filters` object to
[`updateSettings()`](@/api/core.md#updatesettings). Two things to know:

- Updating the `filters` option clears the filters that are applied. Save them with
  [`exportConditions()`](@/api/filters.md#exportconditions) first, and restore them with
  [`importConditions()`](@/api/filters.md#importconditions).
- A `filters` object that leaves out `availableConditions` keeps the previous value. Setting
  `filters` to `false` does not clear it either. To go back to the default lists, pass
  `availableConditions: undefined` or `filters: true`.

To hide every filter control in a column's menu, set `filters` to `false` for that column. See
[Enable filtering for individual columns](#enable-filtering-for-individual-columns). To hide only
the **Filter by condition** section, leave `filter_by_condition` out of the
[`dropdownMenu`](@/api/options.md#dropdownmenu) items.

`availableConditions` changes what the condition lists contain, not which parts the menu shows. The
[`dropdownMenu`](@/api/options.md#dropdownmenu) option decides that, through the filter item keys
listed in [Column menu](@/guides/accessories-and-menus/column-menu/column-menu.md#filter-menu-items).
If your `dropdownMenu` configuration leaves out or hides `filter_by_condition`, the setting has
nothing to act on.

In the following demo, the **Price** column follows a grid-level rule that removes **Is not
between** from numeric columns. The **Brand** column offers a short list of its own, and the
**Date** column drops **Today**, **Tomorrow**, and **Yesterday**.

::: only-for javascript

::: example #exampleAvailableConditions --html 1 --js 2 --ts 3

@[code](@/content/guides/columns/column-filter/javascript/exampleAvailableConditions.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleAvailableConditions.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleAvailableConditions.ts)

:::

:::

::: only-for react

::: example #exampleAvailableConditions :react --js 1 --ts 2

@[code](@/content/guides/columns/column-filter/react/exampleAvailableConditions.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleAvailableConditions.tsx)

:::

:::

::: only-for angular

::: example #example17 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example17.ts)
@[code](@/content/guides/columns/column-filter/angular/example17.html)

:::

:::

::: only-for vue

::: example #exampleAvailableConditions :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleAvailableConditions.vue)

:::

:::

### List the conditions a column offers

To build valid conditions in your own code, for example in a custom filter form or a prompt for an AI
assistant, call [`getAvailableConditions()`](@/api/filters.md#getavailableconditions). It returns the
conditions that the column's **Filter by condition** list offers, in the same order, with the number
of arguments each one takes:

```js
const filters = hot.getPlugin('filters');

// column 1 is a numeric column
filters.getAvailableConditions(1);
// [
//   { name: 'empty', inputsCount: 0 },
//   { name: 'not_empty', inputsCount: 0 },
//   { name: 'eq', inputsCount: 1 },
//   { name: 'neq', inputsCount: 1 },
//   { name: 'gt', inputsCount: 1 },
//   { name: 'gte', inputsCount: 1 },
//   { name: 'lt', inputsCount: 1 },
//   { name: 'lte', inputsCount: 1 },
//   { name: 'between', inputsCount: 2 },
//   { name: 'not_between', inputsCount: 2 },
// ]
```

The method takes a visual column index, like [`addCondition()`](@/api/filters.md#addcondition). It
follows the column's data type and the `availableConditions` setting that applies to the column. The
list leaves out **None** and the separators, and it does not include the **Filter by value**
condition (`by_value`).

Like the menu, the method reads the data type from the rows that no filter hides. In a column whose
cells have different types, the list can change when a filter hides rows.

## Change the order of values in the filter list

By default, the **Filter by value** list places blank cells first and then sorts the values: numbers
by value, text by character code, and dates chronologically. To set your own order for a column, pass a
comparator function to the [`filterValueComparator`](@/api/options.md#filtervaluecomparator) option.
The function takes two cell values and returns a negative number, zero, or a positive number, the
same way as the callback of `Array.prototype.sort()`.

The option cascades like any other configuration option. Set it inside
[`columns`](@/api/options.md#columns) to order one column, or at the grid level to order every
column's list the same way. A column value overrides the grid value.

In the example below, the Priority column lists values by severity and the Size column by garment
size, instead of alphabetically:

::: only-for javascript

::: example #exampleFilterValueOrder --html 1 --js 2 --ts 3

@[code](@/content/guides/columns/column-filter/javascript/exampleFilterValueOrder.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleFilterValueOrder.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleFilterValueOrder.ts)

:::

:::

::: only-for react

::: example #exampleFilterValueOrder :react --js 1 --ts 2

@[code](@/content/guides/columns/column-filter/react/exampleFilterValueOrder.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleFilterValueOrder.tsx)

:::

:::

::: only-for angular

::: example #example16 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example16.ts)
@[code](@/content/guides/columns/column-filter/angular/example16.html)

:::

:::

::: only-for vue

::: example #exampleFilterValueOrder :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleFilterValueOrder.vue)

:::

:::

Two details to keep in mind when you write the comparator:

- A blank cell (`null`, `undefined`, or an empty string) reaches the function as an empty string
  `''`. Decide where blanks go by handling `''` explicitly.
- The comparator only orders the list. It cannot add, hide, or remove a value, so it never changes
  which rows the filter keeps.

A custom comparator also replaces the built-in order of `date`, `intl-date`, and `intl-datetime`
columns. A value that is not a function is ignored, and the default order applies.

To change what a value *looks like* in the list rather than where it sits, use the
[`modifyFiltersMultiSelectValue`](@/api/hooks.md#modifyfiltersmultiselectvalue) hook instead.

## Filter data on initialization

You can filter data on Handsontable's initialization. This lets you apply pre-defined filters every
time you launch your grid.

::: only-for javascript

To do this, you can use Handsontable's [`afterInit()`](@/api/hooks.md#afterinit) hook, along with
the API provided by the Filters plugin. For instance, the demo below demonstrates how you can start
with a pre-applied filter to display only items priced less than $200.

::: example #exampleFilterOnInitialization --html 1 --js 2 --ts 3

@[code](@/content/guides/columns/column-filter/javascript/exampleFilterOnInitialization.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleFilterOnInitialization.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleFilterOnInitialization.ts)

:::

:::

::: only-for react

To do this, use the API provided by the [`Filters`](@/api/filters.md) plugin. For instance, the demo
below demonstrates how you can start with a pre-applied filter to display only items priced less
than $200.

::: example #exampleFilterOnInitialization :react --js 1 --ts 2

@[code](@/content/guides/columns/column-filter/react/exampleFilterOnInitialization.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleFilterOnInitialization.tsx)

:::

:::

::: only-for angular

To do this, you can use Handsontable's [`afterInit()`](@/api/hooks.md#afterinit) hook, along with
the API provided by the Filters plugin. For instance, the demo below demonstrates how you can start
with a pre-applied filter to display only items priced less than $200.

::: example #example5 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example5.ts)
@[code](@/content/guides/columns/column-filter/angular/example5.html)

:::

:::

::: only-for vue

To do this, use the API provided by the [`Filters`](@/api/filters.md) plugin. For instance, the demo
below demonstrates how you can start with a pre-applied filter to display only items priced less
than $200.

::: example #exampleFilterOnInitialization :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleFilterOnInitialization.vue)

:::

:::


## External quick filter

Handsontable's quick filter feature lets you search for a particular phrase in a specific column. To
accomplish this, use methods [`filters.addCondition()`](@/api/filters.md#addcondition) and
[`filters.filter()`](@/api/filters.md#filter).

::: only-for javascript

::: example #exampleQuickFilter --html 1 --js 2 --ts 3 --css 4

@[code](@/content/guides/columns/column-filter/javascript/exampleQuickFilter.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleQuickFilter.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleQuickFilter.ts)
@[code](@/content/guides/columns/column-filter/javascript/exampleQuickFilter.css)

:::

:::

::: only-for react

::: example #exampleQuickFilter :react --js 1 --css 2 --ts 3

@[code](@/content/guides/columns/column-filter/react/exampleQuickFilter.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleQuickFilter.css)
@[code](@/content/guides/columns/column-filter/react/exampleQuickFilter.tsx)

:::

:::

::: only-for angular

::: example #example6 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example6.ts)
@[code](@/content/guides/columns/column-filter/angular/example6.html)

:::

:::

::: only-for vue

::: example #exampleQuickFilter :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleQuickFilter.vue)

:::

:::

## Customize the filter button

The default button that opens the column menu, `button.changeType`, can be styled with its own CSS variables, such as `--ht-icon-button-background-color`. Its glyph is a `<i class="ht-icon ht-icon-menu">` element, colored and masked from the `--ht-icon-menu` CSS variable. Override that variable to swap in a custom icon.

::: only-for javascript

::: example #exampleCustomFilterButton --html 1 --js 2 --ts 3 --css 4

@[code](@/content/guides/columns/column-filter/javascript/exampleCustomFilterButton.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleCustomFilterButton.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleCustomFilterButton.ts)
@[code](@/content/guides/columns/column-filter/javascript/exampleCustomFilterButton.css)

:::

:::

::: only-for react

::: example #exampleCustomFilterButton :react --js 1 --css 2 --ts 3

@[code](@/content/guides/columns/column-filter/react/exampleCustomFilterButton.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleCustomFilterButton.css)
@[code](@/content/guides/columns/column-filter/react/exampleCustomFilterButton.tsx)

:::

:::

::: only-for angular

::: example #example7 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example7.ts)
@[code](@/content/guides/columns/column-filter/angular/example7.html)

:::

:::

::: only-for vue

::: example #exampleCustomFilterButton :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleCustomFilterButton.vue)

:::

:::

The column menu button is always visible, but if you want it to appear only when the mouse cursor is
over the header, apply additional styling to `th .relative:hover .changeType`.

::: only-for javascript

::: example #exampleCustomFilterButton2 --html 1 --js 2 --ts 3 --css 4

@[code](@/content/guides/columns/column-filter/javascript/exampleCustomFilterButton2.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleCustomFilterButton2.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleCustomFilterButton2.ts)
@[code](@/content/guides/columns/column-filter/javascript/exampleCustomFilterButton2.css)

:::

:::

::: only-for react

::: example #exampleCustomFilterButton2 :react --js 1 --css 2 --ts 3

@[code](@/content/guides/columns/column-filter/react/exampleCustomFilterButton2.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleCustomFilterButton2.css)
@[code](@/content/guides/columns/column-filter/react/exampleCustomFilterButton2.tsx)

:::

:::

::: only-for angular

::: example #example8 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example8.ts)
@[code](@/content/guides/columns/column-filter/angular/example8.html)

:::

:::

::: only-for vue

::: example #exampleCustomFilterButton2 :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleCustomFilterButton2.vue)

:::

:::

## Change the width of the filter menu

If the text data in your columns is too long to fit in the filters container, you can adjust the
column menu's width for better user experience. You can achieve this with by styling
`.htDropdownMenu table.htCore`.

```css
.handsontable .htDropdownMenu table.htCore {
  width: 300px !important;
}
```

## Edit cells in a filtered column

Editing a cell doesn't change the column's filter conditions, and doesn't re-run the filter.

If you type a value that the active filter excludes, the row stays in view until the filter runs
again. The new value joins the **Filter by value** list as an unchecked item, so editing a cell never
selects a value on your behalf. To apply the filter to the edited data, call
[`filter()`](@/api/filters.md#filter).

To re-run the filter on every edit, call [`filter()`](@/api/filters.md#filter) from an
[`afterChange`](@/api/hooks.md#afterchange) hook:

::: only-for javascript

```js
const hot = new Handsontable(container, {
  dropdownMenu: true,
  filters: true,
  afterChange(changes, source) {
    if (source === 'loadData' || !changes) {
      return;
    }

    hot.getPlugin('filters').filter();
  },
});
```

:::

::: only-for react

```jsx
const hotRef = useRef(null);

<HotTable
  ref={hotRef}
  dropdownMenu={true}
  filters={true}
  afterChange={(changes, source) => {
    if (source === 'loadData' || !changes) {
      return;
    }

    hotRef.current?.hotInstance?.getPlugin('filters').filter();
  }}
/>
```

:::

::: only-for angular

```ts
@ViewChild(HotTableComponent, { static: false })
hotTable!: HotTableComponent;

settings: GridSettings = {
  dropdownMenu: true,
  filters: true,
  afterChange: (changes, source) => {
    if (source === 'loadData' || !changes) {
      return;
    }

    this.hotTable.hotInstance?.getPlugin('filters').filter();
  },
};
```

```html
<hot-table [settings]="settings"></hot-table>
```

:::

::: only-for vue

```vue
<template>
  <hot-table ref="hotTableRef" :settings="settings"></hot-table>
</template>

<script setup>
import { ref } from 'vue';

const hotTableRef = ref(null);

const settings = {
  dropdownMenu: true,
  filters: true,
  afterChange: (changes, source) => {
    if (source === 'loadData' || !changes) {
      return;
    }

    hotTableRef.value?.hotInstance?.getPlugin('filters').filter();
  },
};
</script>
```

:::

::: tip

The **Filter by value** list of a column only holds the values present in the rows that pass the
*other* columns' filters, so a value can drop off the list while it's still selected. Those values
stay selected: confirming the menu keeps them, and they apply again as soon as their rows come back
into scope. **Select all** and **Select none** both act on them along with everything else.

While a search term narrows the list, **Select all** and **Select none** act on the values the list
shows. The values the search hides keep their state.

A value that leaves the data entirely is a different case. Once no row holds it, it drops out of the
filter as well, so a column whose values you edit away stops filtering instead of holding on to a
value that can never match again.

:::

## Exclude rows from filtering

[Frozen rows](@/guides/rows/row-freezing/row-freezing.md) often hold totals or headings rather than
data. To keep them out of filtering, set the `filterFixedRows` option to `false`:

```js
fixedRowsTop: 1,
fixedRowsBottom: 1,
filters: {
  // the frozen rows take no part in filtering
  filterFixedRows: false,
},
```

Those rows are then never hidden by a filter, and their values are not offered in the **Filter by
value** list. This works for any number of rows frozen at either end.

`filterFixedRows` is `true` by default, which means frozen rows are filtered like any other row. It
is a grid-level option, because [`fixedRowsTop`](@/api/options.md#fixedrowstop) and
[`fixedRowsBottom`](@/api/options.md#fixedrowsbottom) freeze rows for the whole table.

Which rows are exempt follows the rows on screen, so it keeps up as the grid changes. After you add
or remove a row, the grid works out the exempt rows again on the next render. After you move rows,
sort, or change `fixedRowsTop` or `fixedRowsBottom`, it does so only when a different row ends up
frozen. The conditions stay the same, so this is not a new filter: the
[`beforeFilter`](@/api/hooks.md#beforefilter) and [`afterFilter`](@/api/hooks.md#afterfilter) hooks
don't fire, and the selection doesn't move. The option has no effect while the [`DataProvider`](@/api/dataProvider.md) plugin is active,
because filtering then happens on the server, which knows nothing about frozen rows.

In the following demo, the first and the last row are frozen, and filtering doesn't affect them.

::: only-for javascript

::: example #exampleExcludeRowsFromFiltering --html 1 --js 2 --ts 3

@[code](@/content/guides/columns/column-filter/javascript/exampleExcludeRowsFromFiltering.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleExcludeRowsFromFiltering.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleExcludeRowsFromFiltering.ts)

:::

:::

::: only-for react

::: example #exampleExcludeRowsFromFiltering :react --js 1 --ts 2

@[code](@/content/guides/columns/column-filter/react/exampleExcludeRowsFromFiltering.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleExcludeRowsFromFiltering.tsx)

:::

:::

::: only-for angular

::: example #example9 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example9.ts)
@[code](@/content/guides/columns/column-filter/angular/example9.html)

:::

:::

::: only-for vue

::: example #exampleExcludeRowsFromFiltering :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleExcludeRowsFromFiltering.vue)

:::

:::

If you use [`bindRowsWithHeaders`](@/guides/rows/row-header/row-header.md#bind-rows-with-headers) to
keep row headers tied to a row's position in the source data, filtering doesn't affect that binding.
Filtering removes non-matching rows from view instead of renumbering the rows that remain, so bound
row headers keep pointing to the same row after you filter or clear a filter.

## Server-side filtering

You can decide to use Handsontable as an intuitive filtering interface, but perform the actual
filtering on the server.

To help you with that, Handsontable's [`beforeFilter()`](@/api/hooks.md#beforefilter) hook allows
you to:

- Gather information about the filters that the user wants to apply, to send it to the server.
- Disable filtering on the front end, so it doesn't interfere with filtering on the server.

In the following demo, click on one of the column menu buttons (▼) and play around with filtering by
selecting values or conditions-based criteria. After you click **OK**, the ▼ button turns green to
indicate filtering, but the data is not filtered. Instead, the information about the specified
filters is logged to the console.

::: only-for javascript

::: example #exampleServerSideFilter --html 1 --js 2 --ts 3

@[code](@/content/guides/columns/column-filter/javascript/exampleServerSideFilter.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleServerSideFilter.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleServerSideFilter.ts)

:::

:::

::: only-for react

::: example #exampleServerSideFilter :react --js 1 --ts 2

@[code](@/content/guides/columns/column-filter/react/exampleServerSideFilter.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleServerSideFilter.tsx)

:::

:::

::: only-for angular

::: example #example10 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example10.ts)
@[code](@/content/guides/columns/column-filter/angular/example10.html)

:::

:::

::: only-for vue

::: example #exampleServerSideFilter :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleServerSideFilter.vue)

:::

:::

## Control filtering programmatically

You can control filtering at the grid's runtime by using Handsontable's
[hooks](@/guides/getting-started/events-and-hooks/events-and-hooks.md) and [API methods](@/api/filters.md#methods).
This allows you to enable or disable filtering based on specific conditions. For example, you may
create a user interface outside of the grid to manage Handsontable's filtering behavior.

### Enable or disable filtering programmatically

To enable or disable filtering programmatically, use the
[`updateSettings()`](@/api/core.md#updatesettings) method.

::: only-for javascript

```js
handsontableInstance.updateSettings({
  // enable filtering
  filters: true,
  // enable the column menu
  dropdownMenu: true,
});

handsontableInstance.updateSettings({
  // disable filtering
  filters: false,
});
```

:::

::: only-for react

```jsx
const hotTableComponentRef = useRef(null);

hotTableComponentRef.current.hotInstance.updateSettings({
  // enable filtering
  filters: true,
  // enable the column menu
  dropdownMenu: true,
});

hotTableComponentRef.current.hotInstance.updateSettings({
  // disable filtering
  filters: false,
});
```

:::

::: only-for angular

```ts
@ViewChild(HotTableComponent, {static: false}) hotTable!: HotTableComponent;

this.hotTable.hotInstance!.updateSettings({
  // enable filtering
  filters: true,
  // enable the column menu
  dropdownMenu: true,
});

this.hotTable.hotInstance!.updateSettings({
  // disable filtering
  filters: false,
});
```

:::

::: only-for vue

```js
const hotTableRef = useTemplateRef<InstanceType<typeof HotTable>>('hotTableRef');

hotTableRef.value.hotInstance.updateSettings({
  // enable filtering
  filters: true,
  // enable the column menu
  dropdownMenu: true,
});

hotTableRef.value.hotInstance.updateSettings({
  // disable filtering
  filters: false,
});
```

:::

You can also enable or disable filtering for specific columns. For example, to enable filtering only
for the first column:

::: only-for javascript

```js
handsontableInstance.updateSettings({
  // enable filtering, for all columns
  filters: true,
  // enable the column menu, for all columns
  // but display only the 'Filter by value' list and the 'OK' and
  // 'Cancel' buttons
  dropdownMenu: {
    items: {
      filter_by_value: {
        // hide the 'Filter by value' list from all columns but the
        // first one
        hidden() {
          return this.getSelectedRangeLast().to.col > 0;
        },
      },
      filter_action_bar: {
        // hide the 'OK' and 'Cancel' buttons from all columns but the
        // first one
        hidden() {
          return this.getSelectedRangeLast().to.col > 0;
        },
      },
    },
  },
});
```

:::

::: only-for react

```jsx
const hotTableComponentRef = useRef(null);

hotTableComponentRef.current.hotInstance.updateSettings({
  // enable filtering for all columns
  filters: true,
  // enable the column menu for all columns
  // but display only the 'Filter by value' list and the 'OK' and
  // 'Cancel' buttons
  dropdownMenu: {
    items: {
      filter_by_value: {
        // hide the 'Filter by value' list from all columns but the
        // first one
        hidden() {
          return this.getSelectedRangeLast().to.col > 0;
        },
      },
      filter_action_bar: {
        // hide the 'OK' and 'Cancel' buttons from all columns but the
        // first one
        hidden() {
          return this.getSelectedRangeLast().to.col > 0;
        },
      },
    },
  },
});
```

:::

::: only-for angular

```ts
@ViewChild(HotTableComponent, {static: false}) hotTable!: HotTableComponent;

this.hotTable.hotInstance!.updateSettings({
  // enable filtering, for all columns
  filters: true,
  // enable the column menu, for all columns
  // but display only the 'Filter by value' list and the 'OK' and 'Cancel' buttons
  dropdownMenu: {
    items: {
      filter_by_value: {
        // hide the 'Filter by value' list from all columns but the first one
        hidden() {
          return this.getSelectedRangeLast().to.col > 0;
        },
      },
      filter_action_bar: {
        // hide the 'OK' and 'Cancel' buttons from all columns but the first one
        hidden() {
          return this.getSelectedRangeLast().to.col > 0;
        },
      },
    },
  },
});
```

:::

::: only-for vue

```js
const hotTableRef = useTemplateRef<InstanceType<typeof HotTable>>('hotTableRef');

hotTableRef.value.hotInstance.updateSettings({
  // enable filtering for all columns
  filters: true,
  // enable the column menu for all columns
  // but display only the 'Filter by value' list and the 'OK' and
  // 'Cancel' buttons
  dropdownMenu: {
    items: {
      filter_by_value: {
        // hide the 'Filter by value' list from all columns but the
        // first one
        hidden() {
          return this.getSelectedRangeLast().to.col > 0;
        },
      },
      filter_action_bar: {
        // hide the 'OK' and 'Cancel' buttons from all columns but the
        // first one
        hidden() {
          return this.getSelectedRangeLast().to.col > 0;
        },
      },
    },
  },
});
```

:::


### Filter data programmatically

To filter data programmatically, use the [`Filters`](@/api/filters.md) plugin's API. Remember to
[enable filtering](#enable-filtering) first.

Mind that before you apply new filter conditions, you need to clear the previous ones with
[`filters.clearConditions()`](@/api/filters.md#clearconditions).

::: only-for javascript

::: example #exampleFilterThroughAPI1 --html 1 --js 2 --ts 3

@[code](@/content/guides/columns/column-filter/javascript/exampleFilterThroughAPI1.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleFilterThroughAPI1.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleFilterThroughAPI1.ts)

:::

:::

::: only-for react

::: example #exampleFilterThroughAPI1 :react --js 1 --ts 2

@[code](@/content/guides/columns/column-filter/react/exampleFilterThroughAPI1.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleFilterThroughAPI1.tsx)

:::

:::

::: only-for angular

::: example #example11 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example11.ts)
@[code](@/content/guides/columns/column-filter/angular/example11.html)

:::

:::

::: only-for vue

::: example #exampleFilterThroughAPI1 :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleFilterThroughAPI1.vue)

:::

:::

### Combine multiple filter conditions

A column can hold more than one condition. The fourth argument of
[`filters.addCondition()`](@/api/filters.md#addcondition) sets the logical operation that joins the
conditions for that column:

- `'conjunction'` -- AND logic. Every condition must match. This is the default, so you can omit the
  argument.
- `'disjunction'` -- OR logic. At least one condition must match.

Apply the same operation to all conditions in a column. Don't mix `'conjunction'` and
`'disjunction'` for a single column.

The following snippet keeps the rows where the price (column index `2`) is less than `200` **or**
greater than `400`.

::: only-for javascript

```js
const filters = handsontableInstance.getPlugin('filters');

// clear the column's existing conditions first
filters.clearConditions(2);

// match rows where the price is less than 200 OR greater than 400
filters.addCondition(2, 'lt', [200], 'disjunction');
filters.addCondition(2, 'gt', [400], 'disjunction');
filters.filter();
```

:::

::: only-for react

```jsx
const filters = hotTableComponentRef.current.hotInstance.getPlugin('filters');

// clear the column's existing conditions first
filters.clearConditions(2);

// match rows where the price is less than 200 OR greater than 400
filters.addCondition(2, 'lt', [200], 'disjunction');
filters.addCondition(2, 'gt', [400], 'disjunction');
filters.filter();
```

:::

::: only-for angular

```ts
const filters = this.hotTable.hotInstance!.getPlugin('filters');

// clear the column's existing conditions first
filters.clearConditions(2);

// match rows where the price is less than 200 OR greater than 400
filters.addCondition(2, 'lt', [200], 'disjunction');
filters.addCondition(2, 'gt', [400], 'disjunction');
filters.filter();
```

:::

::: only-for vue

```js
const filters = hotTableRef.value.hotInstance.getPlugin('filters');

// clear the column's existing conditions first
filters.clearConditions(2);

// match rows where the price is less than 200 OR greater than 400
filters.addCondition(2, 'lt', [200], 'disjunction');
filters.addCondition(2, 'gt', [400], 'disjunction');
filters.filter();
```

:::

The dropdown menu shows at most two conditions plus one **Filter by value** condition per column.
If you add more conditions than that, they still filter the data but don't appear in the menu. See
[Known limitations](#known-limitations).

### Clear a column filter

To clear the conditions for a single column, call
[`filters.removeConditions(column)`](@/api/filters.md#removeconditions). This is the programmatic
equivalent of selecting the **None** operator in the column menu.

```js
const filters = handsontableInstance.getPlugin('filters');

// clear the filter for the column at index 2
filters.removeConditions(2);
filters.filter();
```

To clear the conditions for every column at once, call
[`filters.clearConditions()`](@/api/filters.md#clearconditions) without an argument.

Adding the `'none'` condition with [`addCondition()`](@/api/filters.md#addcondition) has no
filtering effect, because `'none'` matches every row:

```js
// matches all rows -- the column stays unfiltered
filters.addCondition(2, 'none', []);
filters.filter();
```

### Save and restore filter settings

To persist a user's filter selections (for example, across page reloads or between sessions), export
the current conditions with [`filters.exportConditions()`](@/api/filters.md#exportconditions), and
store the result. To reapply them later, pass the stored array to
[`filters.importConditions()`](@/api/filters.md#importconditions), then call
[`filters.filter()`](@/api/filters.md#filter) to apply the change.

Unlike [`addCondition()`](@/api/filters.md#addcondition), which takes a visual column index, the
`column` property in each exported condition is a physical column index.

::: only-for javascript

::: example #exampleSaveRestoreFilters --html 1 --js 2 --ts 3

@[code](@/content/guides/columns/column-filter/javascript/exampleSaveRestoreFilters.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleSaveRestoreFilters.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleSaveRestoreFilters.ts)

:::

:::

::: only-for react

::: example #exampleSaveRestoreFilters :react --js 1 --ts 2

@[code](@/content/guides/columns/column-filter/react/exampleSaveRestoreFilters.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleSaveRestoreFilters.tsx)

:::

:::

::: only-for angular

::: example #example13 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example13.ts)
@[code](@/content/guides/columns/column-filter/angular/example13.html)

:::

:::

::: only-for vue

::: example #exampleSaveRestoreFilters :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleSaveRestoreFilters.vue)

:::

:::

### Get filtered data

After filtering, [`getData()`](@/api/core.md#getdata) returns only the rows that pass the current
filters, because filtering removes non-matching rows from the grid's data map instead of merely
hiding them. To read every row regardless of the active filters, use
[`getSourceData()`](@/api/core.md#getsourcedata).

The following demo uses the [`afterFilter()`](@/api/hooks.md#afterfilter) hook to compare the two
methods every time the filters change.

::: only-for javascript

::: example #exampleGetFilteredData --html 1 --js 2 --ts 3

@[code](@/content/guides/columns/column-filter/javascript/exampleGetFilteredData.html)
@[code](@/content/guides/columns/column-filter/javascript/exampleGetFilteredData.js)
@[code](@/content/guides/columns/column-filter/javascript/exampleGetFilteredData.ts)

:::

:::

::: only-for react

::: example #exampleGetFilteredData :react --js 1 --ts 2

@[code](@/content/guides/columns/column-filter/react/exampleGetFilteredData.jsx)
@[code](@/content/guides/columns/column-filter/react/exampleGetFilteredData.tsx)

:::

:::

::: only-for angular

::: example #example14 :angular --ts 1 --html 2

@[code](@/content/guides/columns/column-filter/angular/example14.ts)
@[code](@/content/guides/columns/column-filter/angular/example14.html)

:::

:::

::: only-for vue

::: example #exampleGetFilteredData :vue3

@[code](@/content/guides/columns/column-filter/vue/exampleGetFilteredData.vue)

:::

:::

## Import the filtering module

You can reduce the size of your bundle by importing and registering only the
[modules](@/guides/tools-and-building/modules/modules.md) that you need.

To use filtering, you need only the following modules:

- The [base module](@/guides/tools-and-building/modules/modules.md#import-the-base-module)
- The [`Filters`](@/api/filters.md) module
- The [`DropdownMenu`](@/api/dropdownMenu.md) module
- The [`HiddenRows`](@/api/hiddenRows.md) module
- The [`CheckboxCellType`](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md) module

```js
// import the base module
import Handsontable from 'handsontable/base';

// import the filtering plugins
import {
  registerPlugin,
  Filters,
  DropdownMenu,
  HiddenRows,
} from 'handsontable/plugins';

// import the checkbox cell type
import { registerCellType, CheckboxCellType } from 'handsontable/cellTypes';

// register the filtering plugins
registerPlugin(Filters);
registerPlugin(DropdownMenu);
registerPlugin(HiddenRows);

// register the checkbox cell type
registerCellType(CheckboxCellType);
```

The order of the `registerPlugin()` calls doesn't matter. Handsontable checks the required modules
when you create a Handsontable instance. If a required module isn't registered by then, Handsontable
throws an error that lists the missing modules.

## Known limitations

At the moment, filtering comes with the following limitations:

- There is no easy way to add custom filter operators to the user interface. You can choose which
  built-in operators appear, and in what order, with
  [`availableConditions`](#choose-the-conditions-the-filter-menu-offers), but not add new ones.
- The list of values that you can filter by is generated automatically and there's no supported way
  of modifying it.
- The filter's dropdown menu has a limited capacity per column: at most 2 regular conditions and 1
  "filter by value" condition. If you add more conditions programmatically via
  [`addCondition()`](@/api/filters.md), the extra conditions are applied to the data but are not
  visible or editable in the dropdown menu.

## Navigate the filter menu

Use keyboard and pointer interactions together to control the filtering UI:

- Press <kbd>**Tab**</kbd> and <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd> to move between filtering components, such as the search input, **Select all**, **Select none**, condition controls, and action bar controls.
- When the search input is focused, press <kbd>**Arrow up**</kbd> and <kbd>**Arrow down**</kbd> to move through the **Filter by value** list.
- When **Select all** or **Select none** is focused, press <kbd>**Enter**</kbd> or <kbd>**Space**</kbd> to run the action.
- If you hover a non-filter menu item (for example, **Clear column**), the filter-components focus order resets. The next <kbd>**Tab**</kbd> focuses the first filter component.
- When the column menu holds [sections](@/guides/accessories-and-menus/column-menu/column-menu.md#add-your-own-controls-to-the-column-menu), <kbd>**Tab**</kbd> moves from the last filtering component to the first control of the sections, and <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd> moves back.

For a reference list of filter-related shortcuts, see [Keyboard shortcuts](@/guides/navigation/keyboard-shortcuts/keyboard-shortcuts.md#column-filter-keyboard-shortcuts).

## Related keyboard shortcuts

The filters are part of the [column menu](@/guides/accessories-and-menus/column-menu/column-menu.md). To open it, press <kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**↓**</kbd> from a data cell, or <kbd>**Ctrl**</kbd>/<kbd>⌘</kbd>+<kbd>**Enter**</kbd> from a focused column header. To let users move focus onto the headers with the arrow keys, set [`navigableHeaders: true`](@/api/options.md#navigableheaders), as the [Filtering demo](#filtering-demo) does. For more details, see [Keyboard navigation](@/guides/accessibility/accessibility/accessibility.md#keyboard-navigation).

| Windows                             | macOS                                  | Action            |  Excel  | Sheets  |
| ----------------------------------- | -------------------------------------- | ----------------- | :-----: | :-----: |
| <kbd>**Alt**</kbd>+<kbd>**A**</kbd> | <kbd>⌥</kbd>+<kbd>**A**</kbd> | Clear all filters | &cross; | &cross; |

## API reference

For the list of [options](@/guides/configuration/configuration-options/configuration-options.md), methods, and
[Handsontable hooks](@/guides/getting-started/events-and-hooks/events-and-hooks.md) related to filtering, see the
following API reference pages:

**Plugins**

<div class="boxes-list">

- [Filters](@/api/filters.md)
- [DropdownMenu](@/api/dropdownMenu.md)

</div>

## Troubleshooting

Didn't find what you need? Try this:

<div class="boxes-list">

- [View related topics](https://github.com/handsontable/handsontable/labels/Filtering) on GitHub
- [Report an issue](https://github.com/handsontable/handsontable/issues/new/choose) on GitHub
- [Start a discussion](https://forum.handsontable.com/c/questions/12) on Handsontable's forum
- [Contact our technical support](https://handsontable.com/contact?category=technical_support) to get help

</div>
