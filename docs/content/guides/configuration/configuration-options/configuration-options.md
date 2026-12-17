---
type: how-to
title: Setting options
metaTitle: Setting options | Handsontable DataGrid for JavaScript
description: Configure the data grid down to each column, row, and cell, using various built-in options that control Handsontable DataGrid's behavior and user interface.
permalink: /configuration-options
canonicalUrl: /configuration-options
tags:
  - properties
  - config
  - options
react:
  metaTitle: Setting options | Handsontable DataGrid for React
angular:
  metaTitle: Setting options | Handsontable DataGrid for Angular
vue:
  metaTitle: Setting options | Handsontable DataGrid for Vue
searchCategory: Guides
category: Configuration
---
Configure your grid down to each column, row, and cell, using various built-in options that control Handsontable DataGrid's behavior and user interface.

[[toc]]

## Overview

::: only-for javascript

To apply configuration options, pass them as a second argument of the Handsontable constructor, using the object literal notation:

```js
import Handsontable from "handsontable";

const container = document.querySelector('#example');
const hot = new Handsontable(container, {
  // configuration options, in the object literal notation
  // licenseKey: "your-license-key", // get a key at https://handsontable.com/pricing/
  data: [
    ['A1', 'B1', 'C1', 'D1'],
    ['A2', 'B2', 'C2', 'D2'],
    ['A3', 'B3', 'C3', 'D3'],
  ],
  width: 400,
  height: 300,
  colHeaders: true,
  rowHeaders: true,
  customBorders: true,
  dropdownMenu: true,
  multiColumnSorting: true,
  filters: true,
  manualRowMove: true,
});
```

:::

::: only-for react

To apply configuration options, pass them as individual props of the [`HotTable`](@/guides/getting-started/installation/installation.md#_4-use-the-hottable-component) or [`HotColumn`](@/guides/columns/react-hot-column/react-hot-column.md) components.

```jsx
<HotTable
  // licenseKey="your-license-key" // get a key at https://handsontable.com/pricing/
  autoWrapRow={true}
  autoWrapCol={true}
  data={[
    ['A1', 'B1', 'C1', 'D1'],
    ['A2', 'B2', 'C2', 'D2'],
    ['A3', 'B3', 'C3', 'D3'],
  ]}
  width={400}
  height={300}
  colHeaders={true}
  rowHeaders={true}
  customBorders={true}
  dropdownMenu={true}
  multiColumnSorting={true}
  filters={true}
  manualRowMove={true}
/>
```

:::

::: only-for angular

To apply configuration options, pass them as `GridSettings` object to [`HotTableComponent`](@/guides/getting-started/installation/installation.md#use-the-hottable-component).

```ts
import { GridSettings } from "@handsontable/angular-wrapper";

data = [
  ["A1", "B1", "C1", "D1"],
  ["A2", "B2", "C2", "D2"],
  ["A3", "B3", "C3", "D3"],
];
gridSettings: GridSettings = {
  autoWrapRow: true,
  autoWrapCol: true,
  width: 400,
  height: 300,
  colHeaders: true,
  rowHeaders: true,
  customBorders: true,
  dropdownMenu: true,
  multiColumnSorting: true,
  filters: true,
  manualRowMove: true,
};
```

```html
<hot-table [data]="data" [settings]="gridSettings" />
```

:::

::: only-for vue

To apply configuration options in Vue 3, pass them inside a `hotSettings` ref bound to the `HotTable` component with the `:settings` prop:

```vue
<script setup>
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

const hotSettings = ref({
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
  data: [
    ['A1', 'B1', 'C1', 'D1'],
    ['A2', 'B2', 'C2', 'D2'],
    ['A3', 'B3', 'C3', 'D3'],
  ],
  width: 400,
  height: 300,
  colHeaders: true,
  rowHeaders: true,
  customBorders: true,
  dropdownMenu: true,
  multiColumnSorting: true,
  filters: true,
  manualRowMove: true,
});
</script>

<template>
  <HotTable :settings="hotSettings" />
</template>
```

:::

Depending on your needs, you can apply configuration options to different elements of your grid, such as:

- [The entire grid](#set-grid-options)
- [Individual columns](#set-column-options)
- [Individual rows](#set-row-options)
- [Individual cells](#set-cell-options)
- [Individual grid elements, based on any logic you implement](#implement-custom-logic)

For the full list of available configuration options, see the [configuration options' API reference](@/api/options.md).

### Cascading configuration

Handsontable's configuration cascades down:

- From the top-level grid options ([`GlobalMeta`](https://github.com/handsontable/handsontable/blob/master/handsontable/src/dataMap/metaManager/metaLayers/globalMeta.js))
- Through the mid-level column options ([`ColumnMeta`](https://github.com/handsontable/handsontable/blob/master/handsontable/src/dataMap/metaManager/metaLayers/columnMeta.js))
- To the bottom-level cell options ([`CellMeta`](https://github.com/handsontable/handsontable/blob/master/handsontable/src/dataMap/metaManager/metaLayers/cellMeta.js))

<span class="img-light">

![The same placeholder option set at three levels: the grid level in the configuration root, the column level in the columns option, and the cell level in the cell and cells options](/img/pages/configuration-options/config-levels-light.png)

</span>

<span class="img-dark">

![The same placeholder option set at three levels: the grid level in the configuration root, the column level in the columns option, and the cell level in the cell and cells options](/img/pages/configuration-options/config-levels-dark.png)

</span>

When you modify the mid-level column options (using the [`columns`](@/api/options.md#columns) option):

- The options that you change overwrite the top-level grid options.
- The options that you change cascade down to the bottom-level cell options.
- Any unchanged options are inherited from the top-level grid options.

When you modify the bottom-level cell options (using the [`cell`](@/api/options.md#cell) option):

- The options that you change overwrite the top-level grid options.
- The options that you change overwrite the mid-level column options.
- Any unchanged options are inherited from the mid-level column options or the top-level grid options.

When you modify any options with the [`cells`](@/api/options.md#cells) function, the changes overwrite all other options.

Not every option takes effect at every level. Most work at all of them, but some are read only from the grid settings, so setting them per column or per cell has no effect. Each option's [reference entry](@/api/options.md) states the levels it can be set at, and [Option levels](@/guides/configuration/configuration-option-levels/configuration-option-levels.md) lists them all in one searchable table.

::: tip

The [`cells`](@/api/options.md#cells) option is a function invoked before Handsontable's [rendering cycle](@/guides/optimization/batch-operations/batch-operations.md). Implemented incorrectly, it can slow Handsontable down. Use the [`cells`](@/api/options.md#cells) option only if the [`cell`](@/api/options.md#cell) option, the [`columns`](@/api/options.md#columns) option, and the [`setCellMeta()`](#change-cell-options) method don't meet your needs.

:::

For how a cell inherits values from the levels above it, and where each value comes from, see [Understanding metadata and inheritance](@/guides/configuration/understanding-metadata/understanding-metadata.md). For the implementation, see the [MetaManager class](https://github.com/handsontable/handsontable/blob/{{$currentMinorVersion}}/handsontable/src/dataMap/metaManager/index.ts).

To read configuration at runtime, use the method that matches the level you need:

- [`getSettings()`](@/api/core.md#getsettings) returns global grid settings only.
- [`getColumnMeta()`](@/api/core.md#getcolumnmeta) returns column-level meta for a given column.
- [`getCellMeta()`](@/api/core.md#getcellmeta) returns the effective merged meta for a given cell.

### Plugin options

Configuration options come from:

<div class="boxes-list">

- [Core](@/api/core.md)
- [Plugins](@/api/plugins.md)
- [Hooks](@/api/hooks.md)

</div>

If you use Handsontable through [modules](@/guides/tools-and-building/modules/modules.md): to use an option that comes from a Handsontable plugin, you need to import and register that plugin when initializing your Handsontable instance.

To find out if an option comes from a plugin, check the `Category` label in the [configuration options' API reference](@/api/options.md).

## Set grid options

::: only-for javascript

To apply configuration options to the entire grid, pass your options as a second argument of the Handsontable constructor, using the object literal notation.

:::

::: only-for react

To apply configuration options to the entire grid, pass your options as individual props of the [`HotTable`](@/guides/getting-started/installation/installation.md#_4-use-the-hottable-component) or [`HotColumn`](@/guides/columns/react-hot-column/react-hot-column.md) components.

A prop set to `undefined` counts as a prop you did not pass, so the option keeps its default value. If a prop that had a value changes to `undefined`, the option returns to its default.

:::

::: only-for angular

To apply configuration options to the entire grid, pass your options as `GridSettings` object to [`HotTableComponent`](@/guides/getting-started/installation/installation.md#use-the-hottable-component).

:::

For example, to set the entire grid's [width](@/api/options.md#width) and [height](@/api/options.md#height):

::: only-for javascript

```js
const hot = new Handsontable(container, {
  // top-level grid options that apply to the entire grid
  width: 400,
  height: 300
});
```

:::

::: only-for react

```jsx
<HotTable width={400} height={300} />
```

:::

::: only-for angular

```ts
import { GridSettings } from "@handsontable/angular-wrapper";

gridSettings: GridSettings = {
  width: 400,
  height: 300,
};
```

```html
<hot-table [settings]="gridSettings" />
```

:::

::: only-for vue

```ts
const hotSettings = ref({
  // top-level grid options that apply to the entire grid
  width: 400,
  height: 300,
});
```

```html
<HotTable :settings="hotSettings" />
```

:::

### Example

To configure each cell in the grid as read-only, apply the [`readOnly`](@/api/options.md#readonly) option as a top-level grid option.

The top-level grid options cascade down:

- To the mid-level column options
- To the bottom-level cell options

As a result, each cell in the grid is read-only:

::: only-for javascript

::: example #example1 --js 1 --ts 2

@[code](@/content/guides/configuration/configuration-options/javascript/example1.js)
@[code](@/content/guides/configuration/configuration-options/javascript/example1.ts)

:::

:::

::: only-for react

::: example #example1 :react --js 1 --ts 2

@[code](@/content/guides/configuration/configuration-options/react/example1.jsx)
@[code](@/content/guides/configuration/configuration-options/react/example1.tsx)

:::

:::

::: only-for angular

::: example #example1 :angular --ts 1 --html 2

@[code](@/content/guides/configuration/configuration-options/angular/example1.ts)
@[code](@/content/guides/configuration/configuration-options/angular/example1.html)

:::

:::

::: only-for vue

::: example #example1 :vue --js 1

@[code](@/content/guides/configuration/configuration-options/vue/example1.vue)

:::

:::

## Set column options

To apply configuration options to an individual column (or a range of columns), use the [`columns`](@/api/options.md#columns) option.

::: only-for javascript

  ```js
  const hot = new Handsontable(container, {
    columns: [
      {},
      {},
      // column options, apply to each cell of the third (by physical index) column
      {
        readOnly: true,
      },
    ],
  });
```

:::

::: only-for react

```jsx
<HotTable
  columns={[
    {width: 100}, // column options for the first (by physical index) column
    {width: 100}, // column options for the second (by physical index) column
    {width: 100}, // column options for the third (by physical index) column
  ]}
/>
```

Alternatively, you can use the [`HotColumn`](@/guides/columns/react-hot-column/react-hot-column.md) component to configure columns declaratively:

```jsx
<HotTable>
  <HotColumn width={100}/>
  <HotColumn width={100}/>
  <HotColumn width={100}/>
</HotTable>
```

:::

::: only-for angular

```ts
import { GridSettings } from "@handsontable/angular-wrapper";

gridSettings: GridSettings = {
  columns: [
    { width: 100 }, // column options for the first (by physical index) column
    { width: 100 }, // column options for the second (by physical index) column
    { width: 100 }, // column options for the third (by physical index) column
  ],
};
```

```html
<hot-table [settings]="gridSettings" />
```

:::

::: only-for vue

```ts
const hotSettings = ref({
  columns: [
    { width: 100 }, // column options for the first (by physical index) column
    { width: 100 }, // column options for the second (by physical index) column
    { width: 100 }, // column options for the third (by physical index) column
  ],
});
```

```html
<HotTable :settings="hotSettings" />
```

:::

### Example

In the example below, the [`columns`](@/api/options.md#columns) option is set to a function.

The function applies the [`readOnly: true`](@/api/options.md#readonly) option to each column that has a physical index of either `2` or `8`.

The modified mid-level column options:

- Overwrite the top-level grid options
- Cascade down to the bottom-level cell options

As a result, each cell in the third and ninth columns is read-only:

::: only-for javascript

::: example #example2 --js 1 --ts 2

@[code](@/content/guides/configuration/configuration-options/javascript/example2.js)
@[code](@/content/guides/configuration/configuration-options/javascript/example2.ts)

:::

:::

::: only-for react

::: example #example2 :react --js 1 --ts 2

@[code](@/content/guides/configuration/configuration-options/react/example2.jsx)
@[code](@/content/guides/configuration/configuration-options/react/example2.tsx)

:::

:::

::: only-for angular

::: example #example2 :angular --ts 1 --html 2

@[code](@/content/guides/configuration/configuration-options/angular/example2.ts)
@[code](@/content/guides/configuration/configuration-options/angular/example2.html)

:::

:::

::: only-for vue

::: example #example2 :vue --js 1

@[code](@/content/guides/configuration/configuration-options/vue/example2.vue)

:::

:::

## Set row options

To apply configuration options to an individual row (or a range of rows), use the [`cells`](@/api/options.md#cells) option.

Any options modified through [`cells`](@/api/options.md#cells) overwrite all other options.

::: only-for javascript

 The function can take three arguments:<br>

- `row`: a row coordinate (a physical index)
- `col`: a column coordinate (a physical index)
- `prop`: if your [`data`](@/api/options.md#data) is an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects), `prop` is a property name for a column's data source object.<br>
If your [`data`](@/api/options.md#data) is an [array of arrays](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-arrays), `prop` is the same as `col`.

Inside the `cells` function, `this` is the cell meta object, and `this.instance` is the Handsontable instance. Use `this.instance` to call core API methods -- for example, `this.instance.toVisualRow(row)`.

```js
const hot = new Handsontable(container, {
  // the `cells` options overwrite all other options
  cells(row, col, prop) {
    if (row === 1 || row === 4) {
      return {
        // row options, which apply to each cell of the second row
        // and to each cell of the fifth row
        readOnly: true,
      };
    }
  }
});
```

:::

::: only-for react

The function can take three arguments:<br>

- `row`: a row coordinate (a physical index)
- `col`: a column coordinate (a physical index)
- `prop`: if your [`data`](@/api/options.md#data) is
  an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects), `prop` is a property name for a
  column's data source object.<br>
  If your [`data`](@/api/options.md#data) is
  an [array of arrays](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-arrays), `prop` is the same as `col`.

```jsx
<HotTable cells={(row, col, prop) => {
  if (row === 1 || row === 4) {
    return {
      // row options, which apply to each cell of the second row
      // and to each cell of the fifth row
      readOnly: true,
    };
  }
}}/>
```

The arrow function passed to `cells` does not bind `this`, so `this.instance` is not available inside it. To access the Handsontable instance, use the component's ref: `hotTableRef.current.hotInstance`.

:::

::: only-for angular

The function can take three arguments:<br>

- `row`: a row coordinate (a physical index)
- `col`: a column coordinate (a physical index)
- `prop`: if your [`data`](@/api/options.md#data) is
  an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects), `prop` is a property name for a
  column's data source object.<br>
  If your [`data`](@/api/options.md#data) is
  an [array of arrays](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-arrays), `prop` is the same as `col`.

```ts
import { GridSettings } from "@handsontable/angular-wrapper";

gridSettings: GridSettings = {
  cells: (row, col, prop) => {
    if (row === 1 || row === 4) {
      return {
        // row options, which apply to each cell of the second row
        // and to each cell of the fifth row
        readOnly: true,
      };
    }
  },
};
```

```html
<hot-table [settings]="gridSettings" />
```

The arrow function passed to `cells` does not bind `this`, so `this.instance` is not available inside it. To access the Handsontable instance, use the component's ref: `hotTable.hotInstance`.

:::

::: only-for vue

```ts
const hotSettings = ref({
  cells(row, col, prop) {
    if (row === 1 || row === 4) {
      return {
        // row options, which apply to each cell of the second row
        // and to each cell of the fifth row
        readOnly: true,
      };
    }
  },
});
```

```html
<HotTable :settings="hotSettings" />
```

Because the `cells` function above is a shorthand method, `this` is the cell meta object and `this.instance` is the Handsontable instance -- for example, `this.instance.toVisualRow(row)`. An arrow function (`cells: () => {}`) does not bind `this`; in that case, access the instance via the component's ref: `hotRef.value?.hotInstance`.

:::

### Example

In the example below, the [`cells`](@/api/options.md#cells) option sets each cell in the first and fourth row as [`readOnly`](@/api/options.md#readonly).

Options modified through [`cells`](@/api/options.md#cells) overwrite all other options.

::: only-for javascript

::: example #example3 --js 1 --ts 2

@[code](@/content/guides/configuration/configuration-options/javascript/example3.js)
@[code](@/content/guides/configuration/configuration-options/javascript/example3.ts)

:::

:::

::: only-for react

::: example #example3 :react --js 1 --ts 2

@[code](@/content/guides/configuration/configuration-options/react/example3.jsx)
@[code](@/content/guides/configuration/configuration-options/react/example3.tsx)

:::

:::

::: only-for angular

::: example #example3 :angular --ts 1 --html 2

@[code](@/content/guides/configuration/configuration-options/angular/example3.ts)
@[code](@/content/guides/configuration/configuration-options/angular/example3.html)

:::

:::

::: only-for vue

::: example #example3 :vue --js 1

@[code](@/content/guides/configuration/configuration-options/vue/example3.vue)

:::

:::

## Set cell options

To apply configuration options to individual cells, use the [`cell`](@/api/options.md#cell) option.

Each entry's `row` and `col` are visual indexes (unlike the [`cells`](@/api/options.md#cells) option, whose `row` and `column` are physical indexes).

::: only-for javascript

```js
const hot = new Handsontable(container, {
  cell: [
    {
      // cell options, apply only to a cell with coordinates (0, 0)
      row: 0,
      col: 0,
      readOnly: true,
    },
    {
      // cell options, apply only to a cell with coordinates (1, 1)
      row: 1,
      col: 1,
      readOnly: true,
    }
  ],
  autoWrapRow: true,
  autoWrapCol: true,
});
```

:::

::: only-for react

```jsx
<HotTable cell={[
  { // bottom-level cell options overwrite the top-level grid options
    // apply only to a cell with coordinates (0, 0)
    row: 0,
    col: 0,
  },
  {
    // bottom-level cell options overwrite the top-level grid options
    // apply only to a cell with coordinates (1, 1)
    row: 1,
    col: 1,
  }
]}/>
```

:::

::: only-for angular

```ts
import { GridSettings } from "@handsontable/angular-wrapper";

gridSettings: GridSettings = {
  cell: [
    {
      // bottom-level cell options overwrite the top-level grid options
      // apply only to a cell with coordinates (0, 0)
      row: 0,
      col: 0,
    },
    {
      // bottom-level cell options overwrite the top-level grid options
      // apply only to a cell with coordinates (1, 1)
      row: 1,
      col: 1,
    },
  ],
};
```

```html
<hot-table [settings]="gridSettings" />
```

:::

::: only-for vue

```ts
const hotSettings = ref({
  cell: [
    {
      // cell options, apply only to a cell with coordinates (0, 0)
      row: 0,
      col: 0,
      readOnly: true,
    },
    {
      // cell options, apply only to a cell with coordinates (1, 1)
      row: 1,
      col: 1,
      readOnly: true,
    },
  ],
  autoWrapRow: true,
  autoWrapCol: true,
});
```

```html
<HotTable :settings="hotSettings" />
```

:::

### Example

In the example below, the [`cell`](@/api/options.md#cell) option sets cell `A1`(`0, 0`) and cell `B2`(`1, 1`) as [`readOnly`](@/api/options.md#readonly).

The modified [`cell`](@/api/options.md#cell) options:

- Overwrite the top-level grid options
- Overwrite mid-level column options

::: only-for javascript

::: example #example4 --js 1 --ts 2

@[code](@/content/guides/configuration/configuration-options/javascript/example4.js)
@[code](@/content/guides/configuration/configuration-options/javascript/example4.ts)

:::

:::

::: only-for react

::: example #example4 :react --js 1 --ts 2

@[code](@/content/guides/configuration/configuration-options/react/example4.jsx)
@[code](@/content/guides/configuration/configuration-options/react/example4.tsx)

:::

:::

::: only-for angular

::: example #example4 :angular --ts 1 --html 2

@[code](@/content/guides/configuration/configuration-options/angular/example4.ts)
@[code](@/content/guides/configuration/configuration-options/angular/example4.html)

:::

:::

::: only-for vue

::: example #example4 :vue --js 1

@[code](@/content/guides/configuration/configuration-options/vue/example4.vue)

:::

:::

### Read cell options

When Handsontable is running, you can check a cell's current options, using the [`getCellMeta()`](@/api/core.md#getcellmeta) method.

The [`getCellMeta()`](@/api/core.md#getcellmeta) method returns an object with:

- All built-in options (stored in the [`CellMeta`](https://github.com/handsontable/handsontable/blob/master/handsontable/src/dataMap/metaManager/metaLayers/cellMeta.js) [prototype](https://developer.mozilla.org/en-US/docs/Learn/JavaScript/Objects/Object_prototypes))
- Any options you add

For example:

::: only-for javascript

```js
import Handsontable from 'handsontable';

const container = document.querySelector('#example');
const hot = new Handsontable(container, {
  // top-level grid options that apply to the entire grid
  data: [
    ['A1', 'B1', 'C1', 'D1'],
    ['A2', 'B2', 'C2', 'D2'],
    ['A3', 'B3', 'C3', 'D3'],
  ],
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
  width: 'auto',
  height: 'auto',
  rowHeaders: true,
  colHeaders: true,
  // in the top-level grid options, all cells are read-only
  readOnly: false,
  cell: [
    {
      // bottom-level cell options overwrite the top-level grid options
      // apply only to a cell with coordinates (1, 1)
      row: 1,
      col: 1,
      readOnly: true,
    }
  ]
});

// for cell (0, 0), the `readOnly` option is the default (`false`)
// returns `false`
hot.getCellMeta(0, 0).readOnly;

// for cell (1, 1), the `cell` option overwrote the default `readOnly` value
// returns `true`
hot.getCellMeta(1, 1).readOnly;
```

:::

::: only-for react

```jsx
// Consider the HotTable component with the `cell` option declared:
<HotTable
  cell={[
    {
      row: 1,
      col: 1,
      readOnly: true,
    }
  ]}
/>;

// for cell (0, 0), the `readOnly` option is the default (`false`)
// returns `false`
hot.getCellMeta(0, 0).readOnly;

// for cell (1, 1), the `cell` option overwrote the default `readOnly` value
// returns `true`
hot.getCellMeta(1, 1).readOnly;
```

:::

::: only-for angular

```ts
@ViewChild(HotTableComponent, { static: false }) readonly hotTable!: HotTableComponent;

import { GridSettings } from "@handsontable/angular-wrapper";

// Consider the HotTable component with the `cell` option declared:
gridSettings: GridSettings = {
  cell: [
    {
      row: 1,
      col: 1,
      readOnly: true,
    },
  ]
};

// for cell (0, 0), the `readOnly` option is the default (`false`)
// returns `false`
hotTable.hotInstance.getCellMeta(0, 0).readOnly;

// for cell (1, 1), the `cell` option overwrote the default `readOnly` value
// returns `true`
hotTable.hotInstance.getCellMeta(1, 1).readOnly;
```

```html
<hot-table [settings]="gridSettings" />
```

:::

::: only-for vue

```ts
// Access the Handsontable instance via the template ref:
const hot = hotRef.value?.hotInstance;

// for cell (0, 0), the `readOnly` option is the default (`false`)
// returns `false`
hot?.getCellMeta(0, 0).readOnly;

// for cell (1, 1), the `cell` option overwrote the default `readOnly` value
// returns `true`
hot?.getCellMeta(1, 1).readOnly;
```

:::

### Change cell options

When Handsontable is running, you can change the initial cell options, using the [`setCellMeta()`](@/api/core.md#setcellmeta) method.

For example:

::: only-for javascript

```js
import Handsontable from 'handsontable';

const container = document.querySelector('#example');
const hot = new Handsontable(container, {
  // top-level grid options that apply to the entire grid
  data: [
    ['A1', 'B1', 'C1', 'D1'],
    ['A2', 'B2', 'C2', 'D2'],
    ['A3', 'B3', 'C3', 'D3'],
  ],
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
  width: 'auto',
  height: 'auto',
  rowHeaders: true,
  colHeaders: true,
});

// changes the `readOnly` option of cell (1, 1) back to `false`
hot.setCellMeta(1, 1, 'readOnly', false);

// returns `false`
hot.getCellMeta(1, 1).readOnly;
```

:::

::: only-for react

```jsx
// changes the `readOnly` option of cell (1, 1) back to `false`
hot.setCellMeta(1, 1, 'readOnly', false);

// returns `false`
hot.getCellMeta(1, 1).readOnly;
```

:::

::: only-for angular

```ts
@ViewChild(HotTableComponent, { static: false }) readonly hotTable!: HotTableComponent;

import { GridSettings } from "@handsontable/angular-wrapper";

// Consider the HotTable component with the `cell` option declared:
gridSettings: GridSettings = {
  cell: [
    {
      row: 1,
      col: 1,
      readOnly: true,
    },
  ]
};

// changes the `readOnly` option of cell (1, 1) back to `false`
hotTable.hotInstance.setCellMeta(1, 1, "readOnly", false);

// returns `false`
hotTable.hotInstance.getCellMeta(1, 1).readOnly;
```

```html
<hot-table [settings]="gridSettings" />
```

:::

::: only-for vue

```ts
const hot = hotRef.value?.hotInstance;

// changes the `readOnly` option of cell (1, 1) back to `false`
hot?.setCellMeta(1, 1, 'readOnly', false);

// returns `false`
hot?.getCellMeta(1, 1).readOnly;
```

:::

[`setCellMeta()`](@/api/core.md#setcellmeta) updates a cell's metadata but doesn't repaint the grid on its own. To make a visual change appear -- such as a new `className`, `type`, or `readOnly` state -- call [`render()`](@/api/core.md#render) afterward. If you change several cells at once, wrap the calls in [`batch()`](@/api/core.md#batch) so the grid renders only once.

## Implement custom logic

You can apply configuration options to individual grid elements (columns, rows, cells), based on any logic you implement, using the [`cells`](@/api/options.md#cells) option.

The [`cells`](@/api/options.md#cells) option overwrites all other options.

Handsontable merges the object that `cells` returns into the cell's meta. It doesn't replace the meta. A key that the function returned before and doesn't return now keeps its last value. For example, a cell stays `readOnly: true` after `cells` returns `{}`.

To avoid this, do one of the following:

- Return the value for every key on every call. For example, return `readOnly: false` in the branch where the cell is editable.
- Outside the `cells` function, call [`removeCellMeta()`](@/api/core.md#removecellmeta) with the cell's visual coordinates to remove the key. The key comes back if `cells` returns it again.

The meta resets in three cases:

- Any [`updateSettings()`](@/api/core.md#updatesettings) call that carries `cells`, `cell`, or `columns` resets it. In React, that happens when you pass `cells` as a new function.
- A [`loadData()`](@/api/core.md#loaddata) call resets it. [`updateData()`](@/api/core.md#updatedata) and `updateSettings({ data })` don't.
- A row that scrolls more than one viewport out of view and back resets it, unless it is the row of the selected cell. Cells with meta you set with [`setCellMeta()`](@/api/core.md#setcellmeta) or the [`cell`](@/api/options.md#cell) option, and cells marked invalid, keep their meta. Horizontal scrolling doesn't reset it.

For how `cells` merges its result, see [The `cells` function](@/guides/configuration/understanding-metadata/understanding-metadata.md#the-cells-function).

::: only-for javascript

The function can take three arguments:<br>
   - `row`: a row coordinate (a physical index)
   - `col`: a column coordinate (a physical index)
   - `prop`: if your [`data`](@/api/options.md#data) is an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects), `prop` is a property name for a column's data source object.<br>
   If your [`data`](@/api/options.md#data) is an [array of arrays](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-arrays), `prop` is the same as `col`.

Inside the `cells` function, `this` is the cell meta object, and `this.instance` is the Handsontable instance. Use `this.instance` to call core API methods -- for example, `this.instance.toVisualRow(row)`.

```js
const hot = new Handsontable(container, {
  cells(row, col) {
    if ((row === 1 || row === 5) && col === 1) {
      return {
        readOnly: true,
      };
    }
  }
});
```

:::

::: only-for react

The function can take three arguments:<br>

- `row`: a row coordinate (a physical index)
- `col`: a column coordinate (a physical index)
- `prop`: if your [`data`](@/api/options.md#data) is
  an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects), `prop` is a property name for a
  column's data source object.<br>
  If your [`data`](@/api/options.md#data) is
  an [array of arrays](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-arrays), `prop` is the same as `col`.

```jsx
<HotTable
  cells={(row, col) => {
    if ((row === 1 || row === 5) && col === 1) {
      return {
        readOnly: true,
      };
    }
  }}
/>
```

The arrow function passed to `cells` does not bind `this`, so `this.instance` is not available inside it. To access the Handsontable instance, use the component's ref: `hotTableRef.current.hotInstance`.

:::

::: only-for angular

The function can take three arguments:<br>

- `row`: a row coordinate (a physical index)
- `col`: a column coordinate (a physical index)
- `prop`: if your [`data`](@/api/options.md#data) is
  an [array of objects](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-objects), `prop` is a property name for a
  column's data source object.<br>
  If your [`data`](@/api/options.md#data) is
  an [array of arrays](@/guides/getting-started/binding-to-data/binding-to-data.md#array-of-arrays), `prop` is the same as `col`.

```ts
import { GridSettings } from "@handsontable/angular-wrapper";

gridSettings: GridSettings = {
  cells: (row, col) => {
    if ((row === 1 || row === 5) && col === 1) {
      return {
        readOnly: true,
      };
    }
  },
};
```

```html
<hot-table [settings]="gridSettings" />
```

The arrow function passed to `cells` does not bind `this`, so `this.instance` is not available inside it. To access the Handsontable instance, use the component's ref: `hotTable.hotInstance`.

:::

::: only-for vue

```ts
const hotSettings = ref({
  cells(row, col) {
    if ((row === 1 || row === 5) && col === 1) {
      return {
        readOnly: true,
      };
    }
  },
});
```

```html
<HotTable :settings="hotSettings" />
```

Because the `cells` function above is a shorthand method, `this` is the cell meta object and `this.instance` is the Handsontable instance -- for example, `this.instance.toVisualRow(row)`. An arrow function (`cells: () => {}`) does not bind `this`; in that case, access the instance via the component's ref: `hotRef.value?.hotInstance`.

:::

### Example

In the example below, the modified [`cells`](@/api/options.md#cells) options overwrite the top-level grid options.

::: only-for javascript

::: example #example5 --js 1 --ts 2

@[code](@/content/guides/configuration/configuration-options/javascript/example5.js)
@[code](@/content/guides/configuration/configuration-options/javascript/example5.ts)

:::

:::

::: only-for react

```jsx
// for cell (0, 0), the `readOnly` option is the default (`false`)
// returns `false`
hot.getCellMeta(0, 0).readOnly;

// for cell (1, 1), the `cell` option overwrote the default `readOnly` value
// returns `true`
hot.getCellMeta(1, 1).readOnly;

// changes the `readOnly` option of cell (1, 1) back to `false`
hot.setCellMeta(1, 1, 'readOnly', false);

// returns `false`
hot.getCellMeta(1, 1).readOnly;
```

:::

::: only-for angular

```ts
// for cell (0, 0), the `readOnly` option is the default (`false`)
// returns `false`
hot.getCellMeta(0, 0).readOnly;

// for cell (1, 1), the `cell` option overwrote the default `readOnly` value
// returns `true`
hot.getCellMeta(1, 1).readOnly;

// changes the `readOnly` option of cell (1, 1) back to `false`
hot.setCellMeta(1, 1, 'readOnly', false);

// returns `false`
hot.getCellMeta(1, 1).readOnly;
```

:::

::: only-for vue

```ts
const hot = hotRef.value?.hotInstance;

// for cell (0, 0), the `readOnly` option is the default (`false`)
// returns `false`
hot?.getCellMeta(0, 0).readOnly;

// for cell (1, 1), the `cell` option overwrote the default `readOnly` value
// returns `true`
hot?.getCellMeta(1, 1).readOnly;

// changes the `readOnly` option of cell (1, 1) back to `false`
hot?.setCellMeta(1, 1, 'readOnly', false);

// returns `false`
hot?.getCellMeta(1, 1).readOnly;
```

:::

## Configuration example

In the example below, some cells are read-only, and some cells are editable:

- By default, all cells are read-only (as set in the top-level grid options).
- For the first column, the mid-level column options overwrite the top-level grid options.<br>
  As a result, the first column cells are editable.
- For cell `A1` (`0, 0`), the bottom-level cell options overwrite both the mid-level column options, and the top-level grid options.<br>
  As a result, cell `A1` (`0, 0`) is read-only, despite being part of the editable first column.
- For cell `C3` (`3, 3`), the [`cells`](@/api/options.md#cells) option overwrites all other options.<br>
  As a result, cell `C3` (`3, 3`) is editable, despite not being part of the editable first column.

::: only-for javascript

::: example #example6 --js 1 --ts 2

@[code](@/content/guides/configuration/configuration-options/javascript/example6.js)
@[code](@/content/guides/configuration/configuration-options/javascript/example6.ts)

:::

:::

::: only-for react

::: example #example6 :react --js 1 --ts 2

@[code](@/content/guides/configuration/configuration-options/react/example6.jsx)
@[code](@/content/guides/configuration/configuration-options/react/example6.tsx)

:::

:::

::: only-for react

## Non-idempotent options

A non-idempotent option is one that produces different results when applied multiple times. In the context of Handsontable and `<HotTable/>` component, options like `manualColumnMove=[1, 0]` will swap columns every time they're applied - first application swaps columns, second application swaps them back, third swaps again, and so on.

### Problem

Non-idempotent options like `manualColumnMove` and `manualRowMove` cause unwanted visual changes on every React re-render because they operate on visual indexes.

```jsx
// Problem: Columns swap on EVERY re-render
const ExampleComponent = () => {
  const [state, setState] = React.useState(0);
  return (
    <>
      <button onClick={() => setState(state + 1)}>{state}</button>
      <HotTable
        // licenseKey="your-license-key" // get a key at https://handsontable.com/pricing/
        manualColumnMove={[1, 0]}  // Columns keep swapping!
        data={[['A', 'B'], [0, 1]]}
      />
    </>
  );
};
```

### Solution

Use [`initialState`](@/api/options.md#initialstate) to apply these options only during initialization:

```jsx
<HotTable
  // licenseKey="your-license-key" // get a key at https://handsontable.com/pricing/
  initialState={{
    manualColumnMove: [1, 0]  // Applied only once
  }}
  data={[['A', 'B'], [0, 1]]}
  rowHeaders={true}
  colHeaders={true}
/>
```

:::


::: only-for angular

::: example #example6 :angular --ts 1 --html 2

@[code](@/content/guides/configuration/configuration-options/angular/example6.ts)
@[code](@/content/guides/configuration/configuration-options/angular/example6.html)

:::

:::

::: only-for vue

::: example #example6 :vue3

@[code](@/content/guides/configuration/configuration-options/vue/example6.vue)

:::

:::

## Result

Your grid now applies configuration options at the scope you specified -- grid-wide, per column, per row, or per individual cell -- using Handsontable's cascading configuration system.

## Related API reference

**Configuration options**

<div class="boxes-list">

- [List of all options](@/api/options.md)
- [cell](@/api/options.md#cell)
- [cells](@/api/options.md#cells)
- [columns](@/api/options.md#columns)

</div>

**Core methods**

<div class="boxes-list">

- [getCellMeta()](@/api/core.md#getcellmeta)
- [getCellMetaAtRow()](@/api/core.md#getcellmetaatrow)
- [getCellsMeta()](@/api/core.md#getcellsmeta)
- [setCellMeta()](@/api/core.md#setcellmeta)
- [setCellMetaObject()](@/api/core.md#setcellmetaobject)
- [removeCellMeta()](@/api/core.md#removecellmeta)
- [getSettings()](@/api/core.md#getsettings)
- [removeCellMeta()](@/api/core.md#removecellmeta)
- [updateSettings()](@/api/core.md#updatesettings)
- [spliceCellsMeta()](@/api/core.md#splicecellsmeta)

</div>

**Hooks**

<div class="boxes-list">

- [afterCellMetaReset](@/api/hooks.md#aftercellmetareset)
- [afterUpdateSettings](@/api/hooks.md#afterupdatesettings)

</div>
