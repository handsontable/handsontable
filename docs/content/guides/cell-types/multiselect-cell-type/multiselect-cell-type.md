---
type: how-to
title: MultiSelect cell type
metaTitle: MultiSelect cell type | Handsontable DataGrid for JavaScript
description: Collect user input with a list of multiple-selection entries, by using the MultiSelect cell type.
permalink: /multiselect-cell-type
canonicalUrl: /multiselect-cell-type
react:
  metaTitle: MultiSelect cell type | Handsontable DataGrid for React
angular:
  metaTitle: MultiSelect cell type | Handsontable DataGrid for Angular
vue:
  metaTitle: MultiSelect cell type | Handsontable DataGrid for Vue
searchCategory: Guides
category: Cell types
menuTag: updated
addedIn: "17.0.0"
---
Collect user input with a list of multiple-selection choices, by using the MultiSelect cell type.

The multiselect cell type lets users pick multiple values from a dropdown list. Values are stored in the source data as an array.

[[toc]]

## Overview
The MultiSelect cell type is designed for scenarios where you need to save and manage a list of values within a single cell. With this cell type, users can open a dropdown menu containing all available options and select any number of values, rather than being limited to just one.

Once selections are made, the values are stored in the table's source data as an array associated with that particular cell. This approach provides both flexibility and clarity when working with datasets that require multiple values per field. If you set a plain string as the cell value, the renderer shows the whole string as one item. It doesn't split the string at commas.

For a clear visual representation, the MultiSelect renderer displays each selected value as an individual, removable chip within the cell. This makes it easy for users to see exactly which values are selected at a glance and to remove any item with a single action if needed.

The list of selectable options (`source` property) can be provided in two formats:

- An array of values
- An array of objects with `key` and `value` properties

## Integration with formulas

When you use the MultiSelect cell type together with the [Formulas](@/api/options.md#formulas) plugin, Handsontable DataGrid keeps MultiSelect values in source data as arrays.

HyperFormula doesn't accept arrays as direct cell values. Because of that, Handsontable converts MultiSelect arrays to comma-separated strings before passing values to HyperFormula. This behavior keeps the original array format in source data, and allows formula cells to reference MultiSelect values as text (for example, `"Frontend, Backend"`).

## The `source` option

The `source` option can be provided in two formats:

### Array of values

You can provide the `source` option as an array of values that will be used as the MultiSelect options.

::: only-for javascript
::: example #example1 --js 1 --ts 2

@[code](@/content/guides/cell-types/multiselect-cell-type/javascript/example1.js)

@[code](@/content/guides/cell-types/multiselect-cell-type/javascript/example1.ts)

:::
:::

::: only-for react
::: example #example1 :react --js 1 --ts 2

@[code](@/content/guides/cell-types/multiselect-cell-type/react/example1.jsx)

@[code](@/content/guides/cell-types/multiselect-cell-type/react/example1.tsx)

:::
:::

::: only-for angular
::: example #example1 :angular --ts 1 --html 2

@[code](@/content/guides/cell-types/multiselect-cell-type/angular/example1.ts)

@[code](@/content/guides/cell-types/multiselect-cell-type/angular/example1.html)

:::
:::

::: only-for vue

::: example #example1 :vue3

@[code](@/content/guides/cell-types/multiselect-cell-type/vue/example1.vue)

:::

:::

### Array of objects

You can provide the `source` option as an array of objects with `key` and `value` properties. The `value` property will be used as the MultiSelect's option label, while the entire object will be used as the value saved to the cell's source data.

::: only-for javascript
::: example #example2 --js 1 --ts 2

@[code](@/content/guides/cell-types/multiselect-cell-type/javascript/example2.js)

@[code](@/content/guides/cell-types/multiselect-cell-type/javascript/example2.ts)

:::
:::

::: only-for react
::: example #example2 :react --js 1 --ts 2

@[code](@/content/guides/cell-types/multiselect-cell-type/react/example2.jsx)

@[code](@/content/guides/cell-types/multiselect-cell-type/react/example2.tsx)

:::
:::


::: only-for angular
::: example #example2 :angular --ts 1 --html 2

@[code](@/content/guides/cell-types/multiselect-cell-type/angular/example2.ts)

@[code](@/content/guides/cell-types/multiselect-cell-type/angular/example2.html)

:::
:::

::: only-for vue

::: example #example2 :vue3

@[code](@/content/guides/cell-types/multiselect-cell-type/vue/example2.vue)

:::

:::

## Opening the dropdown

Every MultiSelect cell shows a dropdown indicator at its trailing edge, matching the one you see on [autocomplete](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md) and [dropdown](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md) cells, so a MultiSelect cell reads as a list cell at a glance. The indicator stays visible when the cell holds no values.

The two look alike but are separate elements. If you target the indicator from CSS or a test, MultiSelect uses the class `ht-multi-select-arrow`, while autocomplete and dropdown cells use `htAutocompleteArrow`.

You can open the dropdown in three ways:

- Click the indicator once.
- Double-click anywhere in the cell.
- Select the cell and press <kbd>**Enter**</kbd>.

A single click anywhere else in the cell selects the cell without opening the dropdown. That keeps range selection and drag-to-select available.

## Keyboard navigation

The MultiSelect editor is a dropdown with selectable items. You can select items by clicking them or by using the keyboard:

When the dropdown opens, the initial focus depends on the [**`searchInput`**](@/api/options.md#searchinput) option: if filtering is enabled, the search input is focused by default; if filtering is disabled, the first item in the list is focused.

When a keystroke in the search input changes the list, a screen reader announces how many items are left and reads the first one. A search that matches no item shows a "No results found" message below the input, and a screen reader announces it once. Both messages use the grid's [`language`](@/api/options.md#language). With [`ariaTags`](@/api/options.md#ariatags) set to `false`, the editor announces nothing, but still shows the message.

- <kbd>**↑**</kbd><kbd>**↓**</kbd> – Move the focus between items in the dropdown list. When the search input is visible, use <kbd>**↓**</kbd> to move focus from the search input into the list, and <kbd>**↑**</kbd> to move focus back into the search input.
- <kbd>**Space**</kbd> or <kbd>**Enter**</kbd> – Toggle the selection of the focused item. The behavior depends on the [**`enterCommits`**](@/api/options.md#entercommits) option:
  - When `enterCommits` is `true` (default): <kbd>**Enter**</kbd> closes the editor and commits the selection; <kbd>**Space**</kbd> toggles the focused item's selection.
  - When `enterCommits` is `false`: <kbd>**Enter**</kbd> toggles the focused item's selection; <kbd>**Space**</kbd> has no effect.

Each selection (or deselection) immediately updates the underlying cell data.

When the number of selected items reaches [`maxSelections`](@/api/options.md#maxselections), the editor blocks the unselected items. They stay in the list, and you can still move the focus to them. They look dimmed, and a click, <kbd>**Space**</kbd>, or <kbd>**Enter**</kbd> with `enterCommits: false` doesn't select them. A screen reader reads them as unavailable, and announces once, in the grid's [`language`](@/api/options.md#language), that the limit is reached. An editor that opens with the limit already reached announces nothing. Deselect an item to unblock the rest. With [`ariaTags`](@/api/options.md#ariatags) set to `false`, the items are still blocked and dimmed, but the editor announces nothing. In a [custom language pack](@/guides/internationalization/language/language.md#create-custom-languages), the message is the `Editor:announcement.multiSelectLimitReached` phrase, and `[count]` in it stands for the limit.

With a [validator](@/guides/cell-functions/cell-validator/cell-validator.md) and [`allowInvalid: false`](@/api/options.md#allowinvalid), the cell doesn't store a selection the validator rejects. The item stays selected in the list. With [`ariaTags`](@/api/options.md#ariatags) set to `true` (default), a screen reader announces the rejection, and the search input, when shown, gets `aria-invalid="true"`. <kbd>**Enter**</kbd>, <kbd>**Tab**</kbd>, and a click outside the list validate the selection again and keep the list open while the validator rejects it. Change the selection until the validator accepts it, or press <kbd>**Escape**</kbd> to close the list. The cell keeps the last selection the validator accepted, and its chips show that selection, with no sign of the rejection.

For the full list of default keyboard shortcuts, see [keyboard shortcuts](@/guides/navigation/keyboard-shortcuts/keyboard-shortcuts.md#multiselect-editor-keyboard-shortcuts).

## Other options

The MultiSelect cell type provides several configuration options to tailor its behavior:

- [**`allowEmpty`**](@/api/options.md#allowempty) – Allows empty cell value to pass validation. This is set to `true` by default.
- [**`placeholder`**](@/api/options.md#placeholder) – Sets placeholder text that's rendered in the cell when the cell is empty.
- [**`visibleRows`**](@/api/options.md#visiblerows) – Defines the maximum number of visible rows in the dropdown menu.
- [**`maxSelections`**](@/api/options.md#maxselections) – Determines the maximum number of items that can be selected.
- [**`sourceSortFunction`**](@/api/options.md#sourcesortfunction) – A custom sort function to order the dropdown entries.
- [**`enterCommits`**](@/api/options.md#entercommits) – Controls whether pressing the <kbd>**Enter**</kbd> key closes the editor and commits the selection.
- [**`searchInput`**](@/api/options.md#searchinput) – Toggles the visibility of the search input inside the dropdown.
- [**`filteringCaseSensitive`**](@/api/options.md#filteringcasesensitive) – When set to `true`, the dropdown's search filtering is case sensitive.

These options allow you to modify the MultiSelect cell type's appearance, usability, and behavior to better fit your specific needs.

The demo below showcases some the options in an interactive example.

::: only-for javascript
::: example #example3 --js 1 --ts 2

@[code](@/content/guides/cell-types/multiselect-cell-type/javascript/example3.js)

@[code](@/content/guides/cell-types/multiselect-cell-type/javascript/example3.ts)

:::
:::

::: only-for react
::: example #example3 :react --js 1 --ts 2

@[code](@/content/guides/cell-types/multiselect-cell-type/react/example3.jsx)

@[code](@/content/guides/cell-types/multiselect-cell-type/react/example3.tsx)

:::
:::

::: only-for angular
::: example #example3 :angular --ts 1 --html 2

@[code](@/content/guides/cell-types/multiselect-cell-type/angular/example3.ts)

@[code](@/content/guides/cell-types/multiselect-cell-type/angular/example3.html)

:::
:::

::: only-for vue

::: example #example3 :vue3

@[code](@/content/guides/cell-types/multiselect-cell-type/vue/example3.vue)

:::

:::

### API methods

When working with object-based MultiSelect data, you can use methods like [`getSourceData()`](@/api/core.md#getsourcedata), [`getSourceDataAtCell()`](@/api/core.md#getsourcedataatcell), [`getSourceDataAtRow()`](@/api/core.md#getsourcedataatrow) etc., to get the data array in its original object format with both `key` and `value` properties. The [`getData()`](@/api/core.md#getdata) method will return only the `value` property's value in the array.


::: tip

**Note:** When the `source` option is declared as an array of `key` + `value` objects, the data in the edited cell should also be an array with `key` + `value` objects.

:::


## Result

After configuring the multiselect cell type, cells display a dropdown that allows selecting multiple items. Each selected value appears as a removable chip inside the cell. A read-only cell ([`readOnly`](@/api/options.md#readonly) set to `true`) and a cell with [`editor`](@/api/options.md#editor) set to `false` show their chips without the remove button. With [`readOnlyStyling`](@/api/options.md#readonlystyling) set to `false`, the button stays visible, but clicking it doesn't change the value. The underlying data source stores the selections as an array. This also applies when you use the Formulas plugin: only the copy passed to HyperFormula is a comma-separated string.

## Related articles

**Related guides**

<div class="boxes-list">

- [Cell type](@/guides/cell-types/cell-type/cell-type.md)
- [Autocomplete cell type](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
- [Dropdown cell type](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md)
- [Select cell type](@/guides/cell-types/select-cell-type/select-cell-type.md)

</div>

**Related blog articles**

<div class="boxes-list gray">

- [Handsontable 17.0.0: Multiselect Cell Type, Simpler Custom Cells, and a New Themes API](https://handsontable.com/blog/handsontable-17.0.0-multiselect-cell-type-simpler-custom-cells-and-a-new-themes-api)

</div>

**Configuration options**

<div class="boxes-list">

- [allowEmpty](@/api/options.md#allowempty)
- [placeholder](@/api/options.md#placeholder)
- [visibleRows](@/api/options.md#visiblerows)
- [maxSelections](@/api/options.md#maxselections)
- [sourceSortFunction](@/api/options.md#sourcesortfunction)
- [enterCommits](@/api/options.md#entercommits)
- [searchInput](@/api/options.md#searchinput)
- [filteringCaseSensitive](@/api/options.md#filteringcasesensitive)

</div>

**Core methods**

<div class="boxes-list">

- [getData()](@/api/core.md#getdata)
- [getSourceData()](@/api/core.md#getsourcedata)
- [getDataAtCell()](@/api/core.md#getdataatcell)
- [getSourceDataAtCell()](@/api/core.md#getsourcedataatcell)
- [getCellMetaAtRow()](@/api/core.md#getcellmetaatrow)
- [getCellsMeta()](@/api/core.md#getcellsmeta)
- [getDataType()](@/api/core.md#getdatatype)

</div>

**Hooks**

<div class="boxes-list">

- [afterGetCellMeta](@/api/hooks.md#aftergetcellmeta)
- [afterSetCellMeta](@/api/hooks.md#aftersetcellmeta)
- [beforeGetCellMeta](@/api/hooks.md#beforegetcellmeta)
- [beforeSetCellMeta](@/api/hooks.md#beforesetcellmeta)

</div>
