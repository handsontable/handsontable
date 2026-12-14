---
menuTagVersion: "19.0"
type: tutorial
title: Binding to data
metaTitle: Binding to data | Handsontable DataGrid for JavaScript
description: Use Handsontable DataGrid's configuration options or API methods to fill your data grid with various data structures, including an array of arrays or an array of objects.
permalink: /binding-to-data
canonicalUrl: /binding-to-data
tags:
  - data binding
  - data connect
  - data sources
react:
  metaTitle: Binding to data | Handsontable DataGrid for React
angular:
  metaTitle: Binding to data | Handsontable DataGrid for Angular
vue:
  metaTitle: Binding to data | Handsontable DataGrid for Vue
searchCategory: Guides
category: Getting started
menuTag: updated
---
Fill your data grid with various data structures, including an array of arrays or an array of objects.

[[toc]]

## Compatible data types

### Array of arrays

Array of arrays is a good choice for the more grid-like scenarios where you need to provide the end user with permission to manipulate the grid, e.g., insert columns, delete rows, decorate cells, etc.

::: only-for javascript

::: example #example1 --js 1 --ts 2

@[code collapse={9-13}](@/content/guides/getting-started/binding-to-data/javascript/example1.js)
@[code collapse={9-13}](@/content/guides/getting-started/binding-to-data/javascript/example1.ts)

:::

:::

::: only-for react

::: example #example1 :react --js 1 --ts 2

@[code](@/content/guides/getting-started/binding-to-data/react/example1.jsx)
@[code](@/content/guides/getting-started/binding-to-data/react/example1.tsx)

:::

<!--  -->
[//]: # (The empty HTML comment above is a workaround for the `example` container error.)
[//]: # (DON'T REMOVE IT!)

:::

::: only-for angular

::: example #example1 :angular --ts 1 --html 2

@[code](@/content/guides/getting-started/binding-to-data/angular/example1.ts)
@[code](@/content/guides/getting-started/binding-to-data/angular/example1.html)

:::

:::

::: only-for vue

::: example #example1 :vue --js 1

@[code](@/content/guides/getting-started/binding-to-data/vue/example1.vue)

:::

:::

### Array of arrays with a selective display of columns

The following example shows how you would use the array of arrays with a selective display of columns. This scenario uses the same data source as in the previous example, this time omitting the `Supplier` column from the grid.

::: only-for javascript

::: example #example2 --js 1 --ts 2

@[code collapse={9-13}](@/content/guides/getting-started/binding-to-data/javascript/example2.js)
@[code collapse={9-13}](@/content/guides/getting-started/binding-to-data/javascript/example2.ts)

:::

:::

::: only-for react

::: example #example2 :react --js 1 --ts 2

@[code](@/content/guides/getting-started/binding-to-data/react/example2.jsx)
@[code](@/content/guides/getting-started/binding-to-data/react/example2.tsx)

:::

:::

::: only-for angular

::: example #example2 :angular --ts 1 --html 2

@[code](@/content/guides/getting-started/binding-to-data/angular/example2.ts)
@[code](@/content/guides/getting-started/binding-to-data/angular/example2.html)

:::

:::

::: only-for vue

::: example #example2 :vue --js 1

@[code](@/content/guides/getting-started/binding-to-data/vue/example2.vue)

:::

:::

### Array of objects

An array of objects can be used as a data source as follows:

::: only-for javascript

::: example #example3 --js 1 --ts 2

@[code collapse={9-13}](@/content/guides/getting-started/binding-to-data/javascript/example3.js)
@[code collapse={16-20}](@/content/guides/getting-started/binding-to-data/javascript/example3.ts)

:::

:::

::: only-for react

::: example #example3 :react --js 1 --ts 2

@[code](@/content/guides/getting-started/binding-to-data/react/example3.jsx)
@[code](@/content/guides/getting-started/binding-to-data/react/example3.tsx)

:::

:::

::: only-for angular

::: example #example3 :angular --ts 1 --html 2

@[code](@/content/guides/getting-started/binding-to-data/angular/example3.ts)
@[code](@/content/guides/getting-started/binding-to-data/angular/example3.html)

:::

:::

::: only-for vue

::: example #example3 :vue --js 1

@[code](@/content/guides/getting-started/binding-to-data/vue/example3.vue)

:::

:::

If your data arrives as a JSON string (for example, from an API response), parse it with `JSON.parse()` into an array of objects before passing it to Handsontable DataGrid -- the resulting structure matches the array of objects shown above.

To combine an array-of-objects data source with a custom cell renderer, a checkbox cell type, and currency-formatted numeric columns, see the [built-in cell types example](@/guides/cell-types/cell-type/cell-type.md#built-in-cell-types-example) and [format numbers](@/guides/cell-types/numeric-cell-type/numeric-cell-type.md#format-numbers) sections.

### Array of objects with column as a function

You can set the [`columns`](@/api/options.md#columns) configuration option to a function. This is good practice when you want to bind data more dynamically.

::: only-for javascript

::: example #example4 .custom-class --js 1 --ts 2

@[code](@/content/guides/getting-started/binding-to-data/javascript/example4.js)
@[code](@/content/guides/getting-started/binding-to-data/javascript/example4.ts)

:::

:::

::: only-for react

::: example #example4 .custom-class :react --js 1 --ts 2

@[code](@/content/guides/getting-started/binding-to-data/react/example4.jsx)
@[code](@/content/guides/getting-started/binding-to-data/react/example4.tsx)

:::

:::

::: only-for angular

::: example #example4 :angular --ts 1 --html 2

@[code](@/content/guides/getting-started/binding-to-data/angular/example4.ts)
@[code](@/content/guides/getting-started/binding-to-data/angular/example4.html)

:::

:::

::: only-for vue

::: example #example4 .custom-class :vue --js 1

@[code](@/content/guides/getting-started/binding-to-data/vue/example4.vue)

:::

:::

### Array of objects with column mapping

In a scenario where you have nested objects, you can use them as the data source by mapping the columns using the [`columns`](@/api/options.md#columns) option.

::: only-for javascript

::: example #example5 --js 1 --ts 2

@[code](@/content/guides/getting-started/binding-to-data/javascript/example5.js)
@[code](@/content/guides/getting-started/binding-to-data/javascript/example5.ts)

:::

:::

::: only-for react

::: example #example5 :react --js 1 --ts 2

@[code](@/content/guides/getting-started/binding-to-data/react/example5.jsx)
@[code](@/content/guides/getting-started/binding-to-data/react/example5.tsx)

:::

:::

::: only-for angular

::: example #example5 :angular --ts 1 --html 2

@[code](@/content/guides/getting-started/binding-to-data/angular/example5.ts)
@[code](@/content/guides/getting-started/binding-to-data/angular/example5.html)

:::

:::

::: only-for vue

::: example #example5 :vue --js 1

@[code](@/content/guides/getting-started/binding-to-data/vue/example5.vue)

:::

:::

### Array of objects with custom data schema

When using object data binding, Handsontable needs to know what data structure to create when adding a new row. If your data source contains at least one row, Handsontable will figure out the data structure based on the first row.

In a scenario where you start with an empty data source, you will need to provide the [`dataSchema`](@/api/options.md#dataschema) option containing the data structure for any new row added to the grid. The example below shows a custom data schema with an empty data source:

::: only-for javascript

::: example #example6 --js 1 --ts 2

@[code](@/content/guides/getting-started/binding-to-data/javascript/example6.js)
@[code](@/content/guides/getting-started/binding-to-data/javascript/example6.ts)

:::

:::

::: only-for react

::: example #example6 :react --js 1 --ts 2

@[code](@/content/guides/getting-started/binding-to-data/react/example6.jsx)
@[code](@/content/guides/getting-started/binding-to-data/react/example6.tsx)

:::

:::

::: only-for angular

::: example #example6 :angular --ts 1 --html 2

@[code](@/content/guides/getting-started/binding-to-data/angular/example6.ts)
@[code](@/content/guides/getting-started/binding-to-data/angular/example6.html)

:::

:::

::: only-for vue

::: example #example6 :vue --js 1

@[code](@/content/guides/getting-started/binding-to-data/vue/example6.vue)

:::

:::

### Function data source and schema

If your [`dataSchema`](@/api/options.md#dataschema) is a constructor of an object that doesn't directly expose its members, you can specify functions for the [`data`](@/api/options.md#data) member of each [`columns`](@/api/options.md#columns) item.

The example below shows how to use such objects:

::: only-for javascript

::: example #example7 --js 1 --ts 2

@[code collapse={11-15}](@/content/guides/getting-started/binding-to-data/javascript/example7.js)
@[code collapse={18-22}](@/content/guides/getting-started/binding-to-data/javascript/example7.ts)

:::

:::

::: only-for react

::: example #example7 :react --js 1 --ts 2

@[code](@/content/guides/getting-started/binding-to-data/react/example7.jsx)
@[code](@/content/guides/getting-started/binding-to-data/react/example7.tsx)

:::

:::

::: only-for angular

::: example #example7 :angular --ts 1 --html 2

@[code](@/content/guides/getting-started/binding-to-data/angular/example7.ts)
@[code](@/content/guides/getting-started/binding-to-data/angular/example7.html)

:::

:::

::: only-for vue

::: example #example7 :vue --js 1

@[code](@/content/guides/getting-started/binding-to-data/vue/example7.vue)

:::

:::

### Column-oriented data source

Handsontable reads its data row by row. If your data arrives as one array per column, you don't have to keep a transposed copy in sync -- point each column's [`data`](@/api/options.md#data) option at the array it belongs to.

Handsontable can't tell the two orientations apart on its own. `[['a', 'b'], ['c', 'd']]` is the same value whether you mean it as two rows or as two columns, so you state which one you mean through [`columns`](@/api/options.md#columns).

The [`data`](@/api/options.md#data) option still needs one entry per row. Use a small object per row that records its own index, and mint new ones through [`dataSchema`](@/api/options.md#dataschema):

```javascript
const source = [
  ['a', 'b'],      // column A
  ['c', 'd', 'e'], // column B
];

const rowCount = source.reduce((max, column) => Math.max(max, column.length), 0);
const restamp = rows => {
  rows.forEach((row, index) => {
    row.index = index;
  });

  return rows;
};

// Handsontable splices this array in place, so it stays a live view of the row order.
const rows = restamp(Array.from({ length: rowCount }, () => ({ index: 0 })));

// A regular function, not an arrow function: `arguments.length` tells a read from a write.
const accessor = columnIndex => function(row, value) {
  if (arguments.length === 1) {
    // The row can be missing while the grid measures sizes or replays an undo step.
    return row ? source[columnIndex][row.index] ?? null : null;
  }

  if (row) {
    source[columnIndex][row.index] = value;
  }
};

const settings = {
  data: rows,
  columns: source.map((column, columnIndex) => ({ data: accessor(columnIndex) })),
  dataSchema: () => ({ index: -1 }),
};
```

Pass `settings` to Handsontable the way your framework does -- as the second argument to the constructor, or as the component's settings.

The grid now renders one row per position across the columns. Columns of unequal length leave empty cells at the bottom of the shorter ones. An edit writes straight into `source`, so no copy can fall behind.

That is the whole setup for reading and writing existing cells. Adding and removing rows needs two more hooks.

A row the grid creates has no slot in your column arrays yet. Its row object still holds the [`dataSchema`](@/api/options.md#dataschema) marker `-1`, so the accessor writes a value typed into that row to `source[columnIndex][-1]` -- a property on the array object, not one of its elements. The grid displays the value, because the accessor reads the same slot back, but the value never joins your data, and every row the grid creates shares that one slot. So if anything can create a row -- the context menu, [`minSpareRows`](@/api/options.md#minsparerows), or [`alter()`](@/api/core.md#alter) -- keep the column arrays in step through [`afterCreateRow`](@/api/hooks.md#aftercreaterow) and [`afterRemoveRow`](@/api/hooks.md#afterremoverow).

Both hooks report a **visual** row index, while the column arrays are physical, so translate before you splice. For an insert, the new row object still carries the [`dataSchema`](@/api/options.md#dataschema) marker, and its position in `rows` is the physical index. For a removal, use the hook's `physicalRows` argument and splice the highest index first:

```javascript
const settings = {
  // ... the options above
  afterCreateRow(index, amount) {
    const at = rows.findIndex(row => row.index === -1);

    source.forEach(column => {
      column.splice(at === -1 ? index : at, 0, ...new Array(amount).fill(null));
    });
    restamp(rows);
    // Call `this.render()`, not a variable holding the instance: with `minSpareRows` this hook
    // runs while Handsontable is still starting up, before that variable holds anything.
    this.render();
  },
  afterRemoveRow(index, amount, physicalRows) {
    [...physicalRows].sort((a, b) => b - a).forEach(row => {
      source.forEach(column => column.splice(row, 1));
    });
    restamp(rows);
    this.render();
  },
};
```

Three more things to know about this setup:

- [`getSourceData()`](@/api/core.md#getsourcedata) returns copies of the row objects, so you can't re-stamp the row indexes through it. Hold on to the array you passed as [`data`](@/api/options.md#data).
- Undo of a row removal restores the removed cell values through your column accessors, so you don't have to record them yourself. The values are written after the row is back in the grid, so the [`afterCreateRow`](@/api/hooks.md#aftercreaterow) hook above has to give the restored row its slot in the column arrays first.
- [`columns`](@/api/options.md#columns) fixes the number of columns, so [`alter()`](@/api/core.md#alter) can't insert one. To add a column, push a new array onto your source and call [`updateSettings()`](@/api/core.md#updatesettings) with a new [`columns`](@/api/options.md#columns) array.

### Identify changed columns in hooks

When you use a [function data source](#function-data-source-and-schema), each column's [`data`](@/api/options.md#data) option is a getter/setter function. In [`beforeChange`](@/api/hooks.md#beforechange) and [`afterChange`](@/api/hooks.md#afterchange), the second element of each change tuple is `prop`. With function-based columns, `prop` is that accessor function -- not a property name or a column index. In TypeScript, the accessor's type is exported as `ColumnDataGetterSetterFunction` (see [TypeScript types](@/guides/tools-and-building/typescript-types/typescript-types.md#data-types)).

To find which column changed, call [`propToCol()`](@/api/core.md#proptocol) on the `prop` value:

```javascript
afterChange(changes, source) {
  if (source === 'loadData' || !changes) {
    return;
  }

  changes.forEach(([row, prop, oldValue, newValue]) => {
    const column = this.propToCol(prop);

    // `column` is the visual column index, or `null` if the property names no column.
  });
}
```

You can also compare `prop` to the accessor function you defined in `columns`, if you keep a reference to it.

Unlike [`beforeValidate`](@/api/hooks.md#beforevalidate) and [`afterValidate`](@/api/hooks.md#aftervalidate), change hooks pass the accessor function as `prop`. The grid needs that reference to write values back to your data model.

For more on change hooks, see [Events and hooks](@/guides/getting-started/events-and-hooks/events-and-hooks.md).

### No data

By default, if you don't provide any data, Handsontable renders as an empty 5x5 grid.

::: only-for javascript

::: example #example9 --js 1 --ts 2

@[code](@/content/guides/getting-started/binding-to-data/javascript/example9.js)
@[code](@/content/guides/getting-started/binding-to-data/javascript/example9.ts)

:::

:::

::: only-for react

::: example #example9 :react --js 1 --ts 2

@[code](@/content/guides/getting-started/binding-to-data/react/example9.jsx)
@[code](@/content/guides/getting-started/binding-to-data/react/example9.tsx)

:::

:::

::: only-for angular

::: example #example9 :angular --ts 1 --html 2

@[code](@/content/guides/getting-started/binding-to-data/angular/example9.ts)
@[code](@/content/guides/getting-started/binding-to-data/angular/example9.html)

:::

:::

::: only-for vue

::: example #example9 :vue --js 1

@[code](@/content/guides/getting-started/binding-to-data/vue/example9.vue)

:::

:::

To change the number of rows or columns rendered by default, use the [`startRows`](@/api/options.md#startrows) and [`startCols`](@/api/options.md#startcols) options.

### Data with an empty first row

Without the [`columns`](@/api/options.md#columns) or [`dataSchema`](@/api/options.md#dataschema) option, Handsontable reads the number of columns from the first row of your data. If that row has no fields -- for example `[{}]`, `[null]`, or `[[], [1, 2]]` -- the grid displays rows with no cells, and values in later rows are not displayed. Handsontable logs a console warning for such data.

Two cases log no warning:
- An empty `data: []`.
- An array of empty arrays (`[[]]`) while [`allowInsertColumn`](@/api/options.md#allowinsertcolumn) is on, because writing to it creates the columns.

To define the columns, set the [`columns`](@/api/options.md#columns) or [`dataSchema`](@/api/options.md#dataschema) option. The check runs when the data loads, so set `columns` together with `data`. A `columns` option that arrives in a later update, for example from a column component rendered after the grid, can come too late to stop the warning.

## Data-manipulating API methods

### Understand binding as a reference

Handsontable binds to your data source by reference, not by values. We don't copy the input dataset, and we rely on
JavaScript to handle the objects. Any data entered into the grid will alter the original data source.

This applies to cell value edits. Structural changes such as moving, sorting, or filtering rows do not reorder the
source array - Handsontable stores that order as index metadata instead. For details, see [Row moving](@/guides/rows/row-moving/row-moving.md#data-model-behavior).

::: tip

Handsontable initializes the source data for the table using a reference, but you shouldn't rely on it. For
example, you shouldn't change values in the source data using the reference to the input dataset. Some mechanisms for
handling data aren't prepared for external changes that are made in this way.

:::

To avoid this scenario, copy the data before you pass it to the grid. To change the data from outside Handsontable, you
can use our API methods. For example, a change being made will be displayed immediately on the screen after calling
the [`setDataAtCell()`](@/api/core.md#setdataatcell) method.

::: only-for vue

Pass a new array to replace the data. Assigning `data.value = newArray`, passing a new `data` prop, or setting a new
`settings.data` loads the new array into the grid, as the [`updateData()`](@/api/core.md#updatedata) method does.
The grid keeps the sorted row order, the trimmed rows, and the cell and column states. It places the new values
through the row order of the sort and doesn't sort them again. When you also change the
[`columns`](@/api/options.md#columns) in the same update and the column layout changes, the grid clears the sort and
the filters and starts the column state over.

Each replacement fires the [`afterChange`](@/api/hooks.md#afterchange) hook with `null` as `changes` and
`"updateData"` as `source`. If an `afterChange` handler writes the grid's data back to your ref, check `source`
first, or the replacement triggers another one. A handler that reads `changes` needs to skip a `null` value.

After you replace the array, edits of the new array (`push()`, `splice()`, or a cell write) show up in the grid
without another replacement. To change values from outside the grid, use the API methods below.

Don't build the array in the template (`:data="rows.map(...)"`, or a literal that holds reactive values). Vue builds
a new array on every render of the parent component, so the grid reloads its data each time, and edits made in the
grid are lost. Keep the array in a `ref()`, or in a constant.

:::

::: only-for javascript

::: example #example10 --js 1 --ts 2

@[code collapse={9-13}](@/content/guides/getting-started/binding-to-data/javascript/example10.js)
@[code collapse={9-13}](@/content/guides/getting-started/binding-to-data/javascript/example10.ts)

:::

:::

::: only-for react

::: example #example10 :react --js 1 --ts 2

@[code](@/content/guides/getting-started/binding-to-data/react/example10.jsx)
@[code](@/content/guides/getting-started/binding-to-data/react/example10.tsx)

:::

:::

::: only-for angular

::: example #example10 :angular --ts 1 --html 2

@[code](@/content/guides/getting-started/binding-to-data/angular/example10.ts)
@[code](@/content/guides/getting-started/binding-to-data/angular/example10.html)

:::

:::

::: only-for vue

::: example #example10 :vue --js 1

@[code](@/content/guides/getting-started/binding-to-data/vue/example10.vue)

:::

:::

There are multiple ways you can insert your data into Handsontable. Let's go through the most useful ones:

### The [`data`](@/api/options.md#data) configuration option

::: only-for javascript

You will probably want to initialize the table with some data (if you don't, the table will render an empty 5x5 grid for you). The easiest way to do it is passing your data array as [`data`](@/api/options.md#data) option in the initial config object:

```js
const hot = new Handsontable(container, {
  data: newDataset,
  // ... other config options
});
```

:::

::: only-for react

You will probably want to initialize the table with some data (if you don't, the table will render an empty 5x5 grid for
you). The easiest way to do it is by passing your data array as the value of `HotTable`'s [`data`](@/api/options.md#data) prop:

```jsx
<HotTable data={newDataset} />
```

:::

::: only-for angular
You will probably want to initialize the table with some data (if you don't, the table will render an empty 5x5 grid for
you). The easiest way to do it is by passing your data array as the value of `HotTable`'s [`data`](@/api/options.md#data) `@Input()`:

```ts
import { GridSettings } from "@handsontable/angular-wrapper";

data = newDataset,
gridSettings: GridSettings = {};
```

```html
<hot-table [data]="data" [settings]="gridSettings" />
```

:::

::: only-for vue

You will probably want to initialize the table with some data (if you don't, the table will render an empty 5x5 grid for you). The easiest way to do it is by passing your data array inside the `hotSettings` ref bound to `HotTable`:

```vue
<script setup>
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';

const hotSettings = ref({
  data: newDataset,
  // ... other config options
});
</script>

<template>
  <HotTable :settings="hotSettings" />
</template>
```

:::

### The data-loading API methods

::: only-for react

::: tip

To use the Handsontable API, you'll need access to the Handsontable instance. You can do that by utilizing a reference
to the `HotTable` component, and reading its `hotInstance` property.

For more information, see the [Instance methods](@/guides/getting-started/react-methods/react-methods.md) page.
:::

:::

::: only-for angular

::: tip

To use the Handsontable API, you'll need access to the Handsontable instance. You can do that by utilizing a reference
to the `HotTableComponent`, and reading its `hotInstance` property.

For more information, see the [Instance access](@/guides/getting-started/angular-hot-instance/angular-hot-instance.md) page.
:::

:::

::: only-for vue

::: tip

To use the Handsontable API, you'll need access to the Handsontable instance. You can do that by adding a template `ref` to the `HotTable` component and reading its `hotInstance` property.

:::

:::

To replace the entire data in an already-initialized Handsontable instance, you can use one of the data-loading API methods:

<ol class="sl-steps">
<li>

**[`loadData()`](@/api/core.md#loaddata)**

Replaces the data used in Handsontable with the dataset provided as the method argument. **Note:** This method also resets the state of rows, columns, and cells -- for example sorting, moved and hidden rows and columns, filters, cell metadata, and the undo history -- so some of the work done on the table since its initialization might be lost. It keeps your settings, except the cell metadata from the `cell` option. For the full list, see [What the data-loading methods reset and keep](#what-the-data-loading-methods-reset-and-keep).

```js
hot.loadData(newDataset);
```

</li>
<li>

**[`updateData()`](@/api/core.md#updatedata)**

Replaces the data used in Handsontable with the dataset provided as the method argument. Unlike [`loadData()`](@/api/core.md#loaddata), [`updateData()`](@/api/core.md#updatedata) keeps the state of rows, columns, and cells -- for example row order, moved and hidden rows and columns, filters, and cell metadata -- so you can use it to replace just the data and leave the rest of the table intact. It clears the undo and redo history, unless the new data is what the grid shows already: the same array, a copy of it, or rows that hold the same values.

```js
hot.updateData(newDataset);
```

</li>
<li>

**[`updateSettings()`](@/api/core.md#updatesettings)**

Updates the configuration of the table, [`updateSettings()`](@/api/core.md#updatesettings) can be also used to replace the data being used. Since version `12.0.0`, under the hood it utilizes the [`updateData()`](@/api/core.md#updatedata) method to perform the data replacement (apart from the one automatic call done during the initialization, where it uses [`loadData()`](@/api/core.md#loaddata)).

```js
hot.updateSettings({
  data: newDataset,
  // ... other config options
});
```

</li>
</ol>

::: only-for angular

You can also use the built-in mechanism of the Angular wrapper to update data. When a change in the `@Input data` is detected by `ngOnChanges`, the wrapper will call `hot.updateData(newDataset);` with the data provided in the `@Input`.

:::

::: only-for react

The React wrapper sends the `data` prop to the grid through [`updateSettings()`](@/api/core.md#updatesettings) on every render. Pass `data` as a stable reference: a constant declared outside the component, a `useState` value, or a `useMemo` result. If you write the array inline in JSX, every render creates a new array, and the grid replaces its data with it. Any change the user made to the previous array is lost, and so is the undo and redo history. A copy of the array, such as `rows.slice()` in a state update, keeps the history. So does a new object for the edited row, as an immutable row update gives, because its values equal what the grid shows. Data with other values replaces the grid's data and clears the history.

```jsx
// Replaces the data on every render
<HotTable data={[['Rent', 1200]]} />

// Keeps the user's edits
const data = [['Rent', 1200]];

<HotTable data={data} />
```

To replace the data on purpose, pass a new array, for example through a `useState` setter.

The same re-render applies your other props as well. To see which ones, and how to keep user changes such as merged cells, read [Pass props from state](@/guides/getting-started/react-redux/react-redux.md#pass-props-from-state).

:::

#### What the data-loading methods reset and keep

The table lists what happens to each kind of state when you replace a dataset of the same size. Both methods keep your settings (`columns`, `colHeaders`, plugin options, and hooks) and the selection. The one exception is the `cell` option: `loadData()` drops its cell metadata, although `getSettings().cell` still lists it. If the new dataset has fewer rows or columns, the selection shrinks to fit.

| State | [`loadData()`](@/api/core.md#loaddata) | [`updateData()`](@/api/core.md#updatedata) |
|---|---|---|
| Sorting, set through the UI, the API, or `initialConfig` | Cleared -- rows show in source order | Kept -- the rows keep their sorted order and are not sorted again by value. The sort state stays (`getSortConfig()` still returns it), so the column looks sorted when the new values are not. Sort again to order them. |
| Rows and columns moved at runtime | Reset | Kept |
| Moves, hidden rows or columns, and trimmed rows declared in the configuration, such as `manualColumnMove: [2, 0, 1]`, `hiddenRows: { rows: [2] }`, or `trimRows: [1]` | Applied again from the configuration | Kept |
| Rows and columns hidden or trimmed through a plugin API | Shown again | Kept |
| Row heights and column widths set by the user | Reset to the default size, or to the sizes in a `manualRowResize` or `manualColumnResize` array | Kept |
| Filter conditions and the rows they trim | Cleared | Kept -- the same rows stay trimmed, and the filters do not run again on the new values. Call `filter()` to apply them. |
| Cell metadata set with [`setCellMeta()`](@/api/core.md#setcellmeta), such as `readOnly` and `className`, and comments | Cleared | Kept |
| Cell metadata from the `cell` option | Cleared, although `getSettings().cell` still lists it. Metadata from `columns` stays. | Kept |
| Validation results | Cleared | Kept -- a cell can still be marked invalid for a value that is gone |
| Merged cells | Kept | Kept |
| Undo and redo history | Cleared | Cleared -- except when the new data is what the grid shows already (the same array, a copy of it, or rows that hold the same values). Then it is kept. |

After `updateData()`, call [`validateCells()`](@/api/core.md#validatecells) if you need the validation results to match the new data.

### The data-modifying API methods

To modify just a subset of data passed to Handsontable, these are the methods you might want to check out:

Every accepted change -- even a single cell -- makes Handsontable re-render all visible cells. When you call several of these methods one after another, wrap them in [`batch()`](@/guides/optimization/batch-operations/batch-operations.md) so the grid renders only once.

<ol class="sl-steps">
<li>

**[`setDataAtCell()`](@/api/core.md#setdataatcell)**

Replaces data in a single cell or to perform a series of single-cell data replacements:

```js
// Replaces the cell contents at the (0, 2) visual coordinates (0
// being the visual row index, 2 - the visual column index) with the
// supplied value.
hot.setDataAtCell(0, 2, 'New Value');

// Replaces the cells at `(0,2)`, `(1,2)` and `(2,2)` with the
// provided values.
const changes = [
  [0, 2, 'New Value'],
  [1, 2, 'Different Value'],
  [2, 2, 'Third Replaced Value'],
];
hot.setDataAtCell(changes);
```

</li>
<li>

**[`setDataAtRowProp()`](@/api/core.md#setdataatrowprop)**

Replaces data in a single cell or to perform a series of single-cell data replacements, analogously to `setDataAtCell()`, but allows targeting the cells by the visual row index and data row *property*. Useful for the [Array of objects data type](#array-of-objects).

```js
// Replaces the cell contents at the (0, 'title') coordinates (0
// being the visual row index, 'title' - the data row object
// property) with the supplied value.
hot.setDataAtRowProp(0, 'title', 'New Value');

// Replaces the cells with the props of 'id', 'firstName' and
// 'lastName' in the first row with the provided values.
const changes = [
  [0, 'id', '22'],
  [0, 'firstName', 'John'],
  [0, 'lastName', 'Doe'],
];
hot.setDataAtRowProp(changes);
```

</li>
<li>

**[`setSourceDataAtCell()`](@/api/core.md#setsourcedataatcell)**

As the displayed data coordinates can differ from the way it's stored internally, sometimes you might need to target the cells more directly - that's when [`setSourceDataAtCell()`](@/api/core.md#setsourcedataatcell) comes in handy. The `row` and `columns`/`prop` arguments represent the *physical* indexes. To learn how physical and visual indexes relate, see [Understanding data and indexes](@/guides/getting-started/understanding-data-and-indexes/understanding-data-and-indexes.md).

```js
// Replaces the cell contents at the (0, 2) coordinates (0 being the
// physical row index, 2 - the physical column index) with the
// supplied value.
hot.setSourceDataAtCell(0, 2, 'New Value');

// Replaces the cell contents at the (0, 'title') coordinates (0
// being the physical row index, 'title' - the data row property)
// with the supplied value.
hot.setSourceDataAtCell(0, 'title', 'New Value');

// Replaces the cells with the props of 'id', 'firstName' and
// 'lastName' in the first physical row with the provided values.
const changes = [
  [0, 'id', '22'],
  [0, 'firstName', 'John'],
  [0, 'lastName', 'Doe'],
];
hot.setSourceDataAtCell(changes);
```

</li>
<li>

**[`populateFromArray()`](@/api/core.md#populatefromarray)**

Replaces a chunk of the dataset by provided the start (and optionally end) coordinates and a two-dimensional data array of new values.

<div role="note" class="starlight-aside starlight-aside--tip" aria-label="Tip"><p class="starlight-aside__content">The <code>populateFromArray()</code> method can't change <a href="/docs/javascript-data-grid/read-only-cells/">read-only</a> cells.</p></div>

```js
const newValues = [
  ['A', 'B', 'C'],
  ['D', 'E', 'F']
];

// Replaces the values from (1, 1) to (2, 3) visual cell coordinates
// with the values from the `newValues` array.
hot.populateFromArray(1, 1, newValues);

// Replaces the values from (1, 1) to (2, 2) visual cell coordinates
// with the values from the `newValues` array, ommiting the values
// that would fall outside of the defined range.
hot.populateFromArray(1, 1, newValues, 2, 2);
```

</li>
</ol>

## Empty cell values

An empty cell can hold either `null` or an empty string (`''`). The two look the same in the grid,
but they are different values in your data source, and the difference matters as soon as the data
leaves the grid. An empty string in a `numeric`, `date` or `time` column is a string where a number
or a date is expected, and `''` is not the same value as `NULL` to a database.

By default, the way a cell is emptied decides which value it gets:

| How the cell is emptied                                     | Stored value |
| ----------------------------------------------------------- | ------------ |
| Pressing <kbd>**Delete**</kbd> or <kbd>**Backspace**</kbd>   | `null`       |
| [`setDataAtCell()`](@/api/core.md#setdataatcell) with `null` | `null`       |
| Filling a blank cell across a range                          | `null`       |
| Merging cells over data                                      | `null`       |
| Clearing the cell editor and confirming                      | `''`         |
| Pasting a blank cell                                         | `''`         |

Set [`emptyValue`](@/api/options.md#emptyvalue) to `null` to make every one of those paths store
`null`:

```js
const hot = new Handsontable(container, {
  data: getData(),
  emptyValue: null,
});
```

You can set it for the whole grid, or only for the columns whose type makes an empty string wrong:

```js
const hot = new Handsontable(container, {
  data: getData(),
  columns: [
    // a text column keeps storing an empty string
    { data: 'name' },
    // these store `null` when emptied
    { data: 'amount', type: 'numeric', emptyValue: null },
    { data: 'due', type: 'date', emptyValue: null },
  ],
});
```

The option changes only what an emptied cell stores. A `0` or a `false` is a real value, not an empty
cell, and is never affected.

A column whose configuration already gives `''` a meaning keeps it. In a
[`checkbox`](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md) column, an `''` used as
[`checkedTemplate`](@/api/options.md#checkedtemplate) or
[`uncheckedTemplate`](@/api/options.md#uncheckedtemplate) is one of the two states the column defines,
not an empty cell. In an
[`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md) or
[`dropdown`](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md) column, an `''` listed in
[`source`](@/api/options.md#source) is an option you can pick. Both keep storing `''`.

::: tip

Only an array [`source`](@/api/options.md#source) is checked this way. A function `source` answers
through a callback, and the value is stored before that callback runs, so a blank option it returns
goes unnoticed and `emptyValue` applies to the column like any other.

:::

::: tip

Opening a cell editor and confirming it without typing anything never changes the cell, whatever
`emptyValue` is set to.

Nothing is written, and no [`afterChange`](@/api/hooks.md#afterchange) hook fires. That holds whether
or not the cell has a [`validator`](@/api/options.md#validator). Because there is no change,
[`beforeChange`](@/api/hooks.md#beforechange) does not run either, so a handler that cancels changes
has nothing to cancel on such a confirm.

A validated cell is still validated on that confirm, so
[`allowInvalid`](@/api/options.md#allowinvalid) keeps behaving as it always has and an invalid value
still holds the editor open. The validator runs against the cell's stored value directly, which is
why no write is needed to trigger it.

:::

::: tip

Pasting from outside the grid cannot preserve the difference between `null` and `''`. A clipboard
holds text or HTML, and neither can mark a cell as `null`, so a blank pasted cell follows the
`emptyValue` setting like any other emptied cell.

:::

## Working with a copy of data

When working with a copy of data for Handsontable, it is best practice is to clone the data source before loading it into Handsontable. This can be done with `structuredClone(data)` or legacy `JSON.parse(JSON.stringify(data))` or another deep-cloning function.

::: only-for javascript

::: example #example11 --js 1 --ts 2

@[code collapse={9-13}](@/content/guides/getting-started/binding-to-data/javascript/example11.js)
@[code collapse={9-13}](@/content/guides/getting-started/binding-to-data/javascript/example11.ts)

:::

:::

::: only-for react
::: example #example11 :react --js 1 --ts 2

@[code](@/content/guides/getting-started/binding-to-data/react/example11.jsx)
@[code](@/content/guides/getting-started/binding-to-data/react/example11.tsx)

:::

:::

::: only-for angular

::: example #example11 :angular --ts 1 --html 2

@[code](@/content/guides/getting-started/binding-to-data/angular/example11.ts)
@[code](@/content/guides/getting-started/binding-to-data/angular/example11.html)

:::

:::

::: only-for vue

::: example #example11 :vue --js 1

@[code](@/content/guides/getting-started/binding-to-data/vue/example11.vue)

:::

:::

## Server-side loading

When the full dataset lives on a server, use [`dataProvider`](@/api/options.md#dataprovider) instead of binding a large local array. See [Server-side data](@/guides/getting-started/server-side-data/server-side-data.md).

## Related API reference

**Configuration options**

<div class="boxes-list">

- [data](@/api/options.md#data)
- [dataProvider](@/api/options.md#dataprovider)
- [dataSchema](@/api/options.md#dataschema)
- [emptyValue](@/api/options.md#emptyvalue)

</div>

**Core methods**

<div class="boxes-list">

- [alter()](@/api/core.md#alter)
- [clear()](@/api/core.md#clear)
- [getData()](@/api/core.md#getdata)
- [getDataAtCell()](@/api/core.md#getdataatcell)
- [getDataAtCol()](@/api/core.md#getdataatcol)
- [getDataAtProp()](@/api/core.md#getdataatprop)
- [getDataAtRow()](@/api/core.md#getdataatrow)
- [getDataAtRowProp()](@/api/core.md#getdataatrowprop)
- [getSchema()](@/api/core.md#getschema)
- [getSourceData()](@/api/core.md#getsourcedata)
- [getSourceDataArray()](@/api/core.md#getsourcedataarray)
- [getSourceDataAtCell()](@/api/core.md#getsourcedataatcell)
- [getSourceDataAtCol()](@/api/core.md#getsourcedataatcol)
- [getSourceDataAtRow()](@/api/core.md#getsourcedataatrow)
- [loadData()](@/api/core.md#loaddata)
- [populateFromArray()](@/api/core.md#populatefromarray)
- [setDataAtCell()](@/api/core.md#setdataatcell)
- [setDataAtRowProp()](@/api/core.md#setdataatrowprop)
- [setSourceDataAtCell()](@/api/core.md#setsourcedataatcell)
- [updateData()](@/api/core.md#updatedata)
- [updateSettings()](@/api/core.md#updatesettings)

</div>

**Hooks**

<div class="boxes-list">

- [afterCellMetaReset](@/api/hooks.md#aftercellmetareset)
- [afterChange](@/api/hooks.md#afterchange)
- [afterLoadData](@/api/hooks.md#afterloaddata)
- [afterSetDataAtCell](@/api/hooks.md#aftersetdataatcell)
- [afterSetDataAtRowProp](@/api/hooks.md#aftersetdataatrowprop)
- [afterSetSourceDataAtCell](@/api/hooks.md#aftersetsourcedataatcell)
- [afterUpdateData](@/api/hooks.md#afterupdatedata)
- [afterUpdateSettings](@/api/hooks.md#afterupdatesettings)
- [beforeLoadData](@/api/hooks.md#beforeloaddata)
- [beforeUpdateData](@/api/hooks.md#beforeupdatedata)
- [modifyData](@/api/hooks.md#modifydata)
- [modifyRowData](@/api/hooks.md#modifyrowdata)
- [modifySourceData](@/api/hooks.md#modifysourcedata)

</div>

## What you learned

- Handsontable accepts three main data structures: arrays of arrays, arrays of objects, and function-based data sources.
- You can pass an initial dataset through the `data` option or via the `HotTable` component's props.
- Use `loadData()` to replace data and reset the state of rows, columns, and cells, `updateData()` to replace data and keep that state, and `updateSettings({ data })` to update data alongside other options.
- Handsontable binds to your data by reference. Copy the dataset before passing it in to avoid unintended mutations.
- For large datasets that live on a server, use `dataProvider` instead of a local array.

## Next steps

- [Setting options](@/guides/configuration/configuration-options/configuration-options.md) -- learn how to configure every aspect of your grid.
- [Saving data](@/guides/getting-started/saving-data/saving-data.md) -- persist changes to a backend or local storage.
