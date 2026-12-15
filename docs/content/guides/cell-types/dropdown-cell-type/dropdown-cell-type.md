---
menuTagVersion: "19.0"
type: how-to
title: Dropdown cell type
metaTitle: Dropdown cell type | Handsontable DataGrid for JavaScript
description: Collect user input with a searchable list of choices, by using the dropdown cell type.
permalink: /dropdown-cell-type
canonicalUrl: /dropdown-cell-type
tags:
  - dropdown
  - select
  - autocomplete
  - key value
react:
  metaTitle: Dropdown cell type | Handsontable DataGrid for React
angular:
  metaTitle: Dropdown cell type | Handsontable DataGrid for Angular
vue:
  metaTitle: Dropdown cell type | Handsontable DataGrid for Vue
searchCategory: Guides
category: Cell types
menuTag: updated
---
Collect user input with a searchable list of choices, by using the dropdown cell type.

The dropdown cell type lets users select a value from a predefined list. It is a simplified version of autocomplete with strict mode always on.

[[toc]]

## Overview

The dropdown cell type is based on an autocomplete cell type and can also be searchable.

The editor's text field is a single-line `<input type="text">`, so it holds one line of text. A stored value with a line break opens without it. If you confirm such a value without typing, the cell keeps it, line break included. If you edit the text, the saved value has no line break. Keep the `source` labels on one line, and use the [`text`](@/guides/cell-types/text-cell-type/text-cell-type.md) cell type for values that need line breaks. Before 20.0 the field was a `<textarea>`; see the [migration guide](@/guides/upgrade-and-migration/migrating-from-19.0-to-20.0/migrating-from-19.0-to-20.0.md#the-list-editors-edit-in-a-single-line-input).

## Usage

This example shows the usage of the dropdown feature. Dropdown is based on [Autocomplete](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md) cell type. All options used by `autocomplete` cell type apply to `dropdown` as well.

::: only-for javascript

Internally, cell `{type: 'dropdown'}` is equivalent to cell `{type: 'autocomplete', strict: true, filter: false}`. Therefore you can think of `dropdown` as a searchable `<select>`. Strict mode cannot be turned off here: a dropdown cell ignores `strict: false`. See [Validate dropdown values](#validate-dropdown-values).

:::

::: only-for react

Internally, cell `type="dropdown"` is equivalent to cell `type="autocomplete" strict={true} filter={false}`. Therefore you can think of `dropdown` as a searchable `<select>`. Strict mode cannot be turned off here: a dropdown cell ignores `strict={false}`. See [Validate dropdown values](#validate-dropdown-values).

:::

::: only-for angular

Internally, cell `{ type: 'dropdown' }` is equivalent to cell `{ type:'autocomplete', strict: true, filter: false }`. Therefore you can think of `dropdown` as a searchable `<select>`. Strict mode cannot be turned off here: a dropdown cell ignores `strict: false`. See [Validate dropdown values](#validate-dropdown-values).

:::

::: only-for vue

Internally, cell `{ type: 'dropdown' }` is equivalent to cell `{ type:'autocomplete', strict: true, filter: false }`. Therefore you can think of `dropdown` as a searchable `<select>`. Strict mode cannot be turned off here: a dropdown cell ignores `strict: false`. See [Validate dropdown values](#validate-dropdown-values).

:::

::: only-for javascript

::: example #example1 .docs-height-small --js 1 --ts 2

@[code](@/content/guides/cell-types/dropdown-cell-type/javascript/example1.js)
@[code](@/content/guides/cell-types/dropdown-cell-type/javascript/example1.ts)

:::

:::

::: only-for react

::: example #example1 .docs-height-small :react --js 1 --ts 2

@[code](@/content/guides/cell-types/dropdown-cell-type/react/example1.jsx)
@[code](@/content/guides/cell-types/dropdown-cell-type/react/example1.tsx)

:::

:::

::: only-for angular

::: example #example1 .docs-height-small :angular --ts 1 --html 2

@[code](@/content/guides/cell-types/dropdown-cell-type/angular/example1.ts)
@[code](@/content/guides/cell-types/dropdown-cell-type/angular/example1.html)

:::

:::

::: only-for vue

::: example #example1 .docs-height-small :vue3

@[code](@/content/guides/cell-types/dropdown-cell-type/vue/example1.vue)

:::

:::

## The `source` option

The `source` option can be provided in two formats:

You can also assign a function to load the options from a remote source, as described in [Autocomplete strict mode with asynchronous data](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md#autocomplete-strict-mode-with-asynchronous-data). Handsontable DataGrid ignores a response that arrives after the editor closed - including a close you may not notice, such as scrolling the edited cell out of view - and it ignores a response that a newer query has superseded, which happens as you type. Call the callback whenever the request completes, even late.

### Array of values

You can provide the `source` option as an array of values that will be used as the dropdown options.

::: only-for javascript

::: example #example2 .docs-height-small --js 1 --ts 2


@[code](@/content/guides/cell-types/dropdown-cell-type/javascript/example2.js)

@[code](@/content/guides/cell-types/dropdown-cell-type/javascript/example2.ts)


:::

:::


::: only-for react

::: example #example2 .docs-height-small :react --js 1 --ts 2


@[code](@/content/guides/cell-types/dropdown-cell-type/react/example2.jsx)

@[code](@/content/guides/cell-types/dropdown-cell-type/react/example2.tsx)


:::

:::


::: only-for angular

::: example #example2 .docs-height-small :angular --ts 1 --html 2


@[code](@/content/guides/cell-types/dropdown-cell-type/angular/example2.ts)

@[code](@/content/guides/cell-types/dropdown-cell-type/angular/example2.html)


:::

:::

::: only-for vue

::: example #example2 .docs-height-small :vue3

@[code](@/content/guides/cell-types/dropdown-cell-type/vue/example2.vue)

:::

:::

### Array of objects

You can provide the `source` option as an array of objects with `key` and `value` properties. The `value` property will be used as the dropdown option, while the entire object will be used as the value of the cell.

To show a label and keep a short code, put the label in `value` and the code in `key`. The cell shows `value` and stores the whole object, so [`getSourceDataAtCell()`](@/api/core.md#getsourcedataatcell) returns that object, with the code in its `key` property.

::: only-for javascript

::: example #example3 .docs-height-small --js 1 --ts 2


@[code](@/content/guides/cell-types/dropdown-cell-type/javascript/example3.js)

@[code](@/content/guides/cell-types/dropdown-cell-type/javascript/example3.ts)


:::

:::


::: only-for react

::: example #example3 .docs-height-small :react --js 1 --ts 2


@[code](@/content/guides/cell-types/dropdown-cell-type/react/example3.jsx)

@[code](@/content/guides/cell-types/dropdown-cell-type/react/example3.tsx)


:::

:::


::: only-for angular

::: example #example3 .docs-height-small :angular --ts 1 --html 2


@[code](@/content/guides/cell-types/dropdown-cell-type/angular/example3.ts)

@[code](@/content/guides/cell-types/dropdown-cell-type/angular/example3.html)


:::

:::

::: only-for vue

::: example #example3 .docs-height-small :vue3

@[code](@/content/guides/cell-types/dropdown-cell-type/vue/example3.vue)

:::

:::


#### API methods

When working with object-based dropdown data, you can use methods like [`getSourceData()`](@/api/core.md#getsourcedata), [`getSourceDataAtCell()`](@/api/core.md#getsourcedataatcell), [`getSourceDataAtRow()`](@/api/core.md#getsourcedataatrow) etc., to get the data in its original object format with both `key` and `value` properties. The [`getData()`](@/api/core.md#getdata) method will return only the `value` property's content.


::: tip

**Note:** When the `source` option is declared as an array of `key` + `value` objects, the data in the edited cell should also be an object with `key` + `value` properties.

:::

#### Writing a plain value

You don't have to build the object yourself. When you write a plain value into the cell, Handsontable looks it up among the `value` properties of the `source` array. On a match, the cell stores the whole matching object, with its `key`.

This applies to every way a value reaches the cell:

- picking an option in the editor
- typing an option's text and pressing <kbd>**Enter**</kbd>
- pasting text, including a paste from another application and a paste as plain text (<kbd>**Ctrl**</kbd>/<kbd>**Cmd**</kbd> + <kbd>**Shift**</kbd> + <kbd>**V**</kbd>)
- calling [`setDataAtCell()`](@/api/core.md#setdataatcell) or [`populateFromArray()`](@/api/core.md#populatefromarray)

A value that matches no option is stored as you wrote it. The `dropdown` cell type is strict, so such a value fails validation and the cell is marked as invalid.

The lookup compares the text the cell displays, so a numeric `value` matches its string form. It's skipped when `source` is a function, because the options aren't known until the function answers.

#### Object values

The `value` property can be an object, for example a record from your API. Use the [`sourceLabel`](@/api/options.md#sourcelabel) option to tell the cell which text to display for it:

- A string reads a property of the object. Use dot notation for a nested property or an array item, for example `'address.city'` or `'aliases.0'`.
- A function receives the object and returns the text.

In the example below, the `name` property of each airport is displayed.

```js
columns: [{
  type: 'dropdown',
  source: [
    { key: 'LHR', value: { name: 'London Heathrow Airport', city: 'London' } },
    { key: 'CDG', value: { name: 'Charles de Gaulle Airport', city: 'Paris' } },
  ],
  sourceLabel: 'name',
}],
```

The cell, the list of options, the filter of typed text, and pasted text all use that label. The cell itself stores the whole `source` entry, so [`getSourceDataAtCell()`](@/api/core.md#getsourcedataatcell) returns the object with every property.

To change an entry, replace it in `source` and in the cells that hold it. Don't change the entry object in place. Depending on how the value was written, a cell holds either the `source` entry itself or a copy of it: picking an option for an empty cell and pasting store the entry, while picking an option for a cell that already holds a value, undo, and redo store a copy. A copy is a plain object, even when the entry is an instance of a class.

Each entry needs a unique label. If two entries display the same label, picking or pasting that label stores the first of them. An entry whose label resolves to nothing, for example a missing property, isn't listed as an option.

The `sourceLabel` option changes only how an object `value` is displayed. A string or number `value` is displayed as it is, and a `source` without the option works exactly as before.

::: only-for javascript
::: example #example6 .docs-height-small --js 1 --ts 2

@[code](@/content/guides/cell-types/dropdown-cell-type/javascript/example6.js)
@[code](@/content/guides/cell-types/dropdown-cell-type/javascript/example6.ts)

:::
:::
::: only-for react
::: example #example6 .docs-height-small :react --js 1 --ts 2

@[code](@/content/guides/cell-types/dropdown-cell-type/react/example6.jsx)
@[code](@/content/guides/cell-types/dropdown-cell-type/react/example6.tsx)

:::
:::
::: only-for angular
::: example #example6 .docs-height-small :angular --ts 1 --html 2

@[code](@/content/guides/cell-types/dropdown-cell-type/angular/example6.ts)
@[code](@/content/guides/cell-types/dropdown-cell-type/angular/example6.html)

:::
:::
::: only-for vue
::: example #example6 .docs-height-small :vue3

@[code](@/content/guides/cell-types/dropdown-cell-type/vue/example6.vue)

:::
:::

::: tip

You can also keep a string `value` and add your own properties next to `key` and `value`, for example `{ key: 'LHR', value: 'London Heathrow Airport', city: 'London' }`. The cell stores the whole entry, including those properties.

:::

## Set the dropdown width

By default, the dropdown list matches the width of the edited cell, so long options can be truncated. To let the list expand to fit its longest option, set [`trimDropdown`](@/api/options.md#trimdropdown) to `false`.

| Setting          | Description                                                                      |
| ---------------- | -------------------------------------------------------------------------------- |
| `true` (default) | Match the dropdown list's width to the edited cell.                              |
| `false`          | Expand the list to its content, but keep it at least as wide as the edited cell. |

In the example below, the **Department (default)** column trims the list to the cell, while the **Department (full width)** column expands it. Open a cell in each column to compare.

::: only-for javascript

::: example #example4 .docs-height-small --js 1 --ts 2

@[code](@/content/guides/cell-types/dropdown-cell-type/javascript/example4.js)
@[code](@/content/guides/cell-types/dropdown-cell-type/javascript/example4.ts)

:::

:::

::: only-for react

::: example #example4 .docs-height-small :react --js 1 --ts 2

@[code](@/content/guides/cell-types/dropdown-cell-type/react/example4.jsx)
@[code](@/content/guides/cell-types/dropdown-cell-type/react/example4.tsx)

:::

:::

::: only-for angular

::: example #example4 .docs-height-small :angular --ts 1 --html 2

@[code](@/content/guides/cell-types/dropdown-cell-type/angular/example4.ts)
@[code](@/content/guides/cell-types/dropdown-cell-type/angular/example4.html)

:::

:::

::: only-for vue

::: example #example4 .docs-height-small :vue3

@[code](@/content/guides/cell-types/dropdown-cell-type/vue/example4.vue)

:::

:::

## Set the dropdown height

By default, the dropdown list shows up to 10 options before a scrollbar appears. To change how many options are visible at once, set [`visibleRows`](@/api/options.md#visiblerows) to the number of options you want to show.

::: tip

If the grid has a fixed [`height`](@/api/options.md#height) set, the dropdown list can be constrained by the available space and show fewer rows than the `visibleRows` value.

:::

In the example below, the **Job title (default)** column uses the default height, while the **Job title (compact)** column shows three options at a time. Open a cell in each column to compare.

::: only-for javascript

::: example #example5 .docs-height-small --js 1 --ts 2

@[code](@/content/guides/cell-types/dropdown-cell-type/javascript/example5.js)
@[code](@/content/guides/cell-types/dropdown-cell-type/javascript/example5.ts)

:::

:::

::: only-for react

::: example #example5 .docs-height-small :react --js 1 --ts 2

@[code](@/content/guides/cell-types/dropdown-cell-type/react/example5.jsx)
@[code](@/content/guides/cell-types/dropdown-cell-type/react/example5.tsx)

:::

:::

::: only-for angular

::: example #example5 .docs-height-small :angular --ts 1 --html 2

@[code](@/content/guides/cell-types/dropdown-cell-type/angular/example5.ts)
@[code](@/content/guides/cell-types/dropdown-cell-type/angular/example5.html)

:::

:::

::: only-for vue

::: example #example5 .docs-height-small :vue3

@[code](@/content/guides/cell-types/dropdown-cell-type/vue/example5.vue)

:::

:::

## Add an empty option

To offer an option that stands for "no value", use a [key/value entry](#array-of-objects) whose `key` is `null`:

```js
columns: [{
  type: 'dropdown',
  source: [
    { key: null, value: '(none)' },
    { key: 'todo', value: 'To do' },
    { key: 'done', value: 'Done' },
  ],
}],
```

The list and the cell show `(none)`. Picking it stores the whole entry, so [`getSourceDataAtCell()`](@/api/core.md#getsourcedataatcell) returns `{ key: null, value: '(none)' }`, and the cell stays valid.

A bare `null` in the `source` array behaves differently. The list shows the word "null", and picking it stores the text "null", which the dropdown marks as invalid.

To control what a cell stores when a user empties it, see [Empty cell values](@/guides/getting-started/binding-to-data/binding-to-data.md#empty-cell-values).

## Style a single option

By default, the list shows each option as plain text. To style one option, set [`allowHtml`](@/api/options.md#allowhtml) to `true`, and wrap the option's label in an element that has your class:

```js
columns: [{
  type: 'dropdown',
  allowHtml: true,
  source: [
    { key: 'todo', value: 'To do' },
    { key: 'urgent', value: '<span class="option-urgent">Urgent</span>' },
    { key: 'done', value: 'Done' },
  ],
}],
```

Then define the class in your stylesheet:

```css
.option-urgent {
  color: #b00020;
  font-weight: bold;
}
```

The class applies to the element inside the option, in the list and in the cell after the user picks the option.

With a key/value entry, the cell stores the entry, so you can read the short `key` (`'urgent'`) with [`getSourceDataAtCell()`](@/api/core.md#getsourcedataatcell). With a plain string in `source`, the cell stores the whole HTML string.

::: warning Security

The `allowHtml` option renders HTML exactly as written. Use it only with static, trusted `source` data. For details, see [The `allowHtml` option](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md#the-allowhtml-option).

:::

::: only-for angular

::: tip

By default, Angular applies a component's styles only to the elements in its own template. To style the markup that Handsontable inserts, define the class in a global stylesheet, or set `encapsulation: ViewEncapsulation.None` on the component.

:::

:::

## Validate dropdown values

The dropdown validator always runs in strict mode. A value that is not in the `source` list is marked invalid, whether it is typed, pasted, or set with [`setDataAtCell()`](@/api/core.md#setdataatcell). The [`strict`](@/api/options.md#strict) option has no effect on dropdown cells.

The [`allowInvalid`](@/api/options.md#allowinvalid) option decides what happens to an invalid value, the same as in [Autocomplete strict mode](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md#autocomplete-strict-mode).

Validation runs when a value is written to a cell. Values that are already in the data source when the grid loads are not validated. To check and mark them, call [`validateCells()`](@/api/core.md#validatecells) after the grid is created.

## Result

After configuring the dropdown cell type, cells display a button that opens a dropdown list of options. Users can search the list by typing. Only values from the source list are accepted. The selected value is stored in the data source.

## Keyboard shortcuts

The dropdown cell editor is an [autocomplete](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md) editor with strict mode always on, so it uses the same keyboard shortcuts as [Autocomplete strict mode](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md#autocomplete-strict-mode). See the [keyboard shortcuts](@/guides/navigation/keyboard-shortcuts/keyboard-shortcuts.md#dropdown-editor-keyboard-shortcuts) reference for details.

When <kbd>**Enter**</kbd> confirms a choice, the selection moves to the next cell, as it does after any edit. [`enterMoves`](@/api/options.md#entermoves) decides where it moves, for every cell of the grid: set it to `{ row: 0, col: 0 }` to keep the selection on the edited cell after any edit, a choice included.

## Related articles

**Related guides**

<div class="boxes-list">

- [Autocomplete cell type](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
- [Cell type](@/guides/cell-types/cell-type/cell-type.md)
- [Select cell type](@/guides/cell-types/select-cell-type/select-cell-type.md)

</div>

**Configuration options**

<div class="boxes-list">

- [allowHtml](@/api/options.md#allowhtml)
- [source](@/api/options.md#source)
- [trimDropdown](@/api/options.md#trimdropdown)
- [type](@/api/options.md#type)
- [valueGetter](@/api/options.md#valuegetter)
- [valueSetter](@/api/options.md#valuesetter)
- [visibleRows](@/api/options.md#visiblerows)

</div>

**Core methods**

<div class="boxes-list">

- [getCellMeta()](@/api/core.md#getcellmeta)
- [getCellMetaAtRow()](@/api/core.md#getcellmetaatrow)
- [getCellsMeta()](@/api/core.md#getcellsmeta)
- [getDataType()](@/api/core.md#getdatatype)
- [setCellMeta()](@/api/core.md#setcellmeta)
- [setCellMetaObject()](@/api/core.md#setcellmetaobject)
- [removeCellMeta()](@/api/core.md#removecellmeta)

</div>

**Hooks**

<div class="boxes-list">

- [afterGetCellMeta](@/api/hooks.md#aftergetcellmeta)
- [afterSetCellMeta](@/api/hooks.md#aftersetcellmeta)
- [beforeGetCellMeta](@/api/hooks.md#beforegetcellmeta)
- [beforeSetCellMeta](@/api/hooks.md#beforesetcellmeta)

</div>
