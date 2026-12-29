---
type: how-to
title: Migrating from AG Grid
metaTitle: Migrating from AG Grid | Handsontable DataGrid for JavaScript
description: Move a grid from AG Grid to Handsontable DataGrid. Find the matching options, the callbacks that behave differently, and the features that have no direct match.
permalink: /migration-from-ag-grid
canonicalUrl: /migration-from-ag-grid
tags:
  - ag-grid
  - migration
react:
  metaTitle: Migrating from AG Grid | Handsontable DataGrid for React
angular:
  metaTitle: Migrating from AG Grid | Handsontable DataGrid for Angular
vue:
  metaTitle: Migrating from AG Grid | Handsontable DataGrid for Vue
searchCategory: Guides
category: Upgrade and migration
---
Move a grid from AG Grid to Handsontable DataGrid: find the matching option for each part of your configuration, port your callbacks, and check which features need a different approach.

This guide covers AG Grid 37 and needs Handsontable 19.0 or later. Names can differ in older versions of AG Grid.

[[toc]]

## Migrate with an AI agent

The `handsontable` skill for coding agents covers this migration. With the skill installed, an agent can port your grid and list the features that need your decision.

1. Install the skill. See [Skills for Claude Code](@/guides/ai-tools/skills-for-claude-code/skills-for-claude-code.md).
2. Give your agent this prompt:

   ```text
   Migrate the AG Grid tables in this project to Handsontable.
   Use the handsontable skill.

   1. List every AG Grid option, column property, event,
      API call, and custom component in use.
   2. Tell me which of them have no match in Handsontable,
      and wait for my decision.
   3. Port the options, then the callbacks.
      Don't paste an AG Grid callback unchanged.
   4. Set a type on every number, date, and boolean column.
      Convert dates to YYYY-MM-DD strings in the data first.
      Only then set allowInvalid to false.
   5. Validate the settings. Then test editing, sorting,
      filtering, pasting, and saving in the running app.
   6. Remove the ag-grid packages once nothing imports them.
   ```

3. Review the result against [Same name, different behavior](#same-name-different-behavior). Most of those mistakes give no error message.

To migrate by hand, follow the rest of this guide.

## Prerequisites

- A list of the AG Grid options, column properties, events, `api` calls, and custom components that your project uses.
- A Handsontable license key. AG Grid Community is free and needs no key. Handsontable needs a commercial license for commercial use. A trial key and a free key for non-commercial projects are available. See [License key](@/guides/getting-started/license-key/license-key.md).

## Steps

1. Compare your list with [Features without a direct match](#features-without-a-direct-match). Decide how to replace each missing feature before you write code.
2. Install Handsontable and register its modules. See [Installation](@/guides/getting-started/installation/installation.md).
3. Port the options with the [option mapping](#option-mapping).
4. Set a `type` on every column that holds numbers, dates, or booleans. Handsontable doesn't infer it from the data. Convert dates to `YYYY-MM-DD` strings first.
5. Port the callbacks. Check each one against [Same name, different behavior](#same-name-different-behavior).
6. Check the new configuration for misspelled options and wrong values. See [Validate settings](@/guides/configuration/validate-settings/validate-settings.md).
7. Test in the running app: which cells you can edit, sorting, filtering, pasting, and what your app saves after an edit.
8. Remove the `ag-grid-*` packages, their styles, and their module registration.

## Before and after

This AG Grid table shows products. The product name, price, and quantity are editable, the SKU column is pinned, and the total is computed. An edit reports the SKU of the changed row.

::: only-for javascript

```js
import { AllCommunityModule, ModuleRegistry, createGrid } from 'ag-grid-community';

ModuleRegistry.registerModules([AllCommunityModule]);

const columnDefs = [
  { field: 'sku', headerName: 'SKU', pinned: 'left' },
  { field: 'name', headerName: 'Product', editable: true },
  { field: 'price', headerName: 'Price', editable: true, valueFormatter: (params) => (params.value == null ? '' : `$${params.value.toFixed(2)}`) },
  { field: 'quantity', headerName: 'Quantity', editable: true },
  { headerName: 'Total', valueGetter: (params) => params.data.price * params.data.quantity },
];

createGrid(document.querySelector('#products'), {
  rowData: products,
  columnDefs,
  getRowId: (params) => params.data.sku,
  onCellValueChanged: (event) => {
    output.innerText = `Saved ${event.data.sku}: ${event.colDef.field} = ${event.newValue}`;
  },
});
```

:::

::: only-for react

```jsx
import { useState } from 'react';
import { AgGridReact } from 'ag-grid-react';
import { AllCommunityModule, ModuleRegistry } from 'ag-grid-community';

ModuleRegistry.registerModules([AllCommunityModule]);

const columnDefs = [
  { field: 'sku', headerName: 'SKU', pinned: 'left' },
  { field: 'name', headerName: 'Product', editable: true },
  { field: 'price', headerName: 'Price', editable: true, valueFormatter: (params) => (params.value == null ? '' : `$${params.value.toFixed(2)}`) },
  { field: 'quantity', headerName: 'Quantity', editable: true },
  { headerName: 'Total', valueGetter: (params) => params.data.price * params.data.quantity },
];

const getRowId = (params) => params.data.sku;

const Products = () => {
  const [output, setOutput] = useState('');

  return (
    <>
      <div style={{ height: 400 }}>
        <AgGridReact
          rowData={products}
          columnDefs={columnDefs}
          getRowId={getRowId}
          onCellValueChanged={(event) => setOutput(`Saved ${event.data.sku}: ${event.colDef.field} = ${event.newValue}`)}
        />
      </div>
      <output>{output}</output>
    </>
  );
};
```

:::

::: only-for angular

```ts
import { Component } from '@angular/core';
import { AgGridAngular } from 'ag-grid-angular';
import { AllCommunityModule, CellValueChangedEvent, ColDef, GetRowIdParams, ModuleRegistry } from 'ag-grid-community';

ModuleRegistry.registerModules([AllCommunityModule]);

@Component({
  selector: 'app-products',
  template: `
    <ag-grid-angular
      style="height: 400px"
      [rowData]="products"
      [columnDefs]="columnDefs"
      [getRowId]="getRowId"
      (cellValueChanged)="onCellValueChanged($event)"
    />
    <output>{{ output }}</output>
  `,
  standalone: true,
  imports: [AgGridAngular],
})
export class ProductsComponent {
  output = '';

  readonly products: Product[] = products;

  readonly columnDefs: ColDef<Product>[] = [
    { field: 'sku', headerName: 'SKU', pinned: 'left' },
    { field: 'name', headerName: 'Product', editable: true },
    { field: 'price', headerName: 'Price', editable: true, valueFormatter: ({ value }) => (value == null ? '' : `$${value.toFixed(2)}`) },
    { field: 'quantity', headerName: 'Quantity', editable: true },
    { headerName: 'Total', valueGetter: ({ data }) => data!.price * data!.quantity },
  ];

  readonly getRowId = (params: GetRowIdParams<Product>) => params.data.sku;

  onCellValueChanged(event: CellValueChangedEvent<Product>) {
    this.output = `Saved ${event.data.sku}: ${event.colDef.field} = ${event.newValue}`;
  }
}
```

:::

::: only-for vue

```html
<script setup>
import { ref } from 'vue';
import { AgGridVue } from 'ag-grid-vue3';
import { AllCommunityModule, ModuleRegistry } from 'ag-grid-community';

ModuleRegistry.registerModules([AllCommunityModule]);

const columnDefs = [
  { field: 'sku', headerName: 'SKU', pinned: 'left' },
  { field: 'name', headerName: 'Product', editable: true },
  { field: 'price', headerName: 'Price', editable: true, valueFormatter: (params) => (params.value == null ? '' : `$${params.value.toFixed(2)}`) },
  { field: 'quantity', headerName: 'Quantity', editable: true },
  { headerName: 'Total', valueGetter: (params) => params.data.price * params.data.quantity },
];

const output = ref('');
const getRowId = (params) => params.data.sku;
const onCellValueChanged = (event) => {
  output.value = `Saved ${event.data.sku}: ${event.colDef.field} = ${event.newValue}`;
};
</script>

<template>
  <AgGridVue
    style="height: 400px"
    :rowData="products"
    :columnDefs="columnDefs"
    :getRowId="getRowId"
    @cell-value-changed="onCellValueChanged"
  />
  <output>{{ output }}</output>
</template>
```

:::

This is the same table in Handsontable. Edit a cell to see which row the grid reports. Then sort the table and edit again.

::: only-for javascript

::: example #example1 --js 2 --ts 3 --html 1

@[code](@/content/guides/upgrade-and-migration/migrating-from-ag-grid/javascript/example1.html)
@[code](@/content/guides/upgrade-and-migration/migrating-from-ag-grid/javascript/example1.js)
@[code](@/content/guides/upgrade-and-migration/migrating-from-ag-grid/javascript/example1.ts)

:::

:::

::: only-for react

::: example #example1 :react --js 1 --ts 2

@[code](@/content/guides/upgrade-and-migration/migrating-from-ag-grid/react/example1.jsx)
@[code](@/content/guides/upgrade-and-migration/migrating-from-ag-grid/react/example1.tsx)

:::

:::

::: only-for angular

::: example #example1 :angular --ts 1 --html 2

@[code](@/content/guides/upgrade-and-migration/migrating-from-ag-grid/angular/example1.ts)
@[code](@/content/guides/upgrade-and-migration/migrating-from-ag-grid/angular/example1.html)

:::

:::

::: only-for vue

::: example #example1 :vue3

@[code](@/content/guides/upgrade-and-migration/migrating-from-ag-grid/vue/example1.vue)

:::

:::

## Same name, different behavior

These parts have a similar name in both grids but work differently. Most of them give no error message.

| Feature | AG Grid | Handsontable |
| --- | --- | --- |
| Editing | Off, unless the column sets `editable` | On, unless [`readOnly`](@/api/options.md#readonly) is set. Set `readOnly: true` on the grid and `readOnly: false` on the editable columns |
| Cell data type | Inferred from the data: numbers stay numbers, and booleans get a checkbox | Text, unless the column sets [`type`](@/api/options.md#type). Without `type: 'numeric'`, an edit saves `100` as the string `'100'` |
| Invalid values | The number editor accepts only numbers | A `numeric` or `date` column marks an invalid value but still saves it. Set [`allowInvalid`](@/api/options.md#allowinvalid) to `false` to reject it, but convert your dates first |
| Sorting, column resizing, and column moving | On | Off. Set [`multiColumnSorting`](@/api/options.md#multicolumnsorting) (or [`columnSorting`](@/api/options.md#columnsorting) to sort by one column at a time), [`manualColumnResize`](@/api/options.md#manualcolumnresize), and [`manualColumnMove`](@/api/options.md#manualcolumnmove) |
| Pasting past the last row | Drops the extra rows | Adds rows. Set [`allowInsertRow`](@/api/options.md#allowinsertrow) to `false` to drop them. If you set [`fillHandle`](@/api/options.md#fillhandle), also set its `autoInsertRow` to `false` |
| [`valueGetter`](@/api/options.md#valuegetter) | `(params)`: reads any field of the row | `(value, visualRow, visualColumn, cellMeta)`: gets the value of its own cell. To read other fields, see [Port a getter and setter pair](#port-a-getter-and-setter-pair) |
| [`valueSetter`](@/api/options.md#valuesetter) | `(params)`: changes `params.data` and returns `true` or `false` | `(value, visualRow, visualColumn, cellMeta)`: returns the value to store |
| [`valueFormatter`](@/api/options.md#valueformatter) | `(params)`: also runs on copy, fill, and export | `(value, cellProperties)`: changes the display. Copying and CSV export use the raw value |
| [`valueParser`](@/api/options.md#valueparser) | `(params)`: also runs on paste and fill | `(value, cellProperties)`: runs only for a value from the cell editor |
| Sort comparator | `comparator(valueA, valueB, ...)`: the grid inverts the result for descending order | `compareFunctionFactory(sortOrder, columnMeta)` returns the comparator: you invert the result |
| Row address | A row node, or the ID from `getRowId` | A visual index in most methods and hooks, a physical index in the source data, or the ID from [`rowId`](@/api/options.md#rowid) |

::: warning
Don't paste an AG Grid `valueSetter` into Handsontable. Handsontable stores what the function returns, so a setter that returns `true` writes `true` into your data.
:::

::: warning
Convert dates to `YYYY-MM-DD` strings before you set `allowInvalid: false` on a `date` column. When the grid loads, it replaces any other date value, such as a `Date` object or `'01/02/2025'`, with `null` in your source data.
:::

### Reject an edit

An AG Grid `valueSetter` returns `false` to reject a value. In Handsontable, use a [`validator`](@/api/options.md#validator) with [`allowInvalid`](@/api/options.md#allowinvalid) set to `false`, or set the change to `null` in the [`beforeChange`](@/api/hooks.md#beforechange) hook.

### Parse pasted values

To parse pasted and filled values as well as typed ones, use `valueSetter`. It runs for the editor, paste, fill, and API calls.

### Port a sort comparator

Wrap your comparator and invert its result for descending order. Without `sortOrder`, both directions give the same order.

```js
const compareNames = (a, b) => (a ?? '').localeCompare(b ?? '');

const nameColumn = {
  data: 'name',
  multiColumnSorting: {
    compareFunctionFactory: (sortOrder) => (a, b) => (sortOrder === 'asc' ? 1 : -1) * compareNames(a, b),
  },
};
```

The comparator gets the two values only, with no row nodes. Set it under the key of the sorting plugin that is on: `multiColumnSorting` or `columnSorting`. Handsontable ignores the other key without an error.

### Port a getter and setter pair

When an AG Grid column reads or writes other fields of the row, with a `valueGetter` alone or with a `valueSetter` too, use a function as the column's [`data`](@/api/options.md#data). Handsontable calls it with the row to read, and with the row and a value to write.

Before:

```js
const nameColumn = {
  headerName: 'Name',
  editable: true,
  valueGetter: (params) => `${params.data.first} ${params.data.last}`,
  valueSetter: (params) => {
    const [first, ...rest] = params.newValue.split(' ');

    params.data.first = first;
    params.data.last = rest.join(' ');

    return true;
  },
};
```

After:

```js
const nameColumn = {
  title: 'Name',
  readOnly: false,
  // a regular function, because an arrow function has no `arguments`
  data: function(row, value) {
    if (arguments.length === 1) {
      return row ? `${row.first} ${row.last}` : null;
    }

    if (row) {
      const [first, ...rest] = String(value ?? '').split(' ');

      row.first = first;
      row.last = rest.join(' ');
    }
  },
};
```

The row can be missing, so check it before you read from it. In `beforeChange` and `afterChange`, the `prop` of such a column is the function, not a string.

## Option mapping

These tables list common options, not all of them. For an option that is not here, search the [configuration options](@/api/options.md) before you treat it as missing.

### Data and rows

| AG Grid | Handsontable | Difference |
| --- | --- | --- |
| `rowData` | [`data`](@/api/options.md#data) | Both grids write edits into the objects you pass |
| `getRowId` | [`rowId`](@/api/options.md#rowid) | The name of the ID property, or a function that gets the row |
| `api.getRowNode(id)` | [`getVisualRowById()`](@/api/core.md#getvisualrowbyid), [`getPhysicalRowById()`](@/api/core.md#getphysicalrowbyid) | Returns a row index, not a node |
| `api.applyTransaction()` | [`alter()`](@/api/core.md#alter), [`setDataAtRowIdProp()`](@/api/core.md#setdataatrowidprop), or [`updateData()`](@/api/core.md#updatedata) | No single call. Wrap several calls in [`batch()`](@/api/core.md#batch) |
| `api.setGridOption('rowData', rows)` | [`updateData()`](@/api/core.md#updatedata) or [`loadData()`](@/api/core.md#loaddata) | `updateData()` keeps the row order and other states, but doesn't sort or filter the new values. `loadData()` resets the states |
| `rowSelection: { mode: 'multiRow' }` | [`rowSelection`](@/api/options.md#rowselection): `true` | `getPlugin('rowSelection').getSelectedRowsData()` replaces `api.getSelectedRows()`. See [Row selection](@/guides/rows/row-selection/row-selection.md) |
| `pagination`, `paginationPageSize` | [`pagination`](@/api/options.md#pagination): `{ pageSize: 100 }` | One option. Doesn't start while `fixedRowsTop`, `fixedRowsBottom`, `nestedRows`, or `mergeCells` is on. See [Rows pagination](@/guides/rows/rows-pagination/rows-pagination.md) |
| `pinnedTopRowData`, `pinnedBottomRowData` | [`fixedRowsTop`](@/api/options.md#fixedrowstop), [`fixedRowsBottom`](@/api/options.md#fixedrowsbottom) | Freezes the first or last rows of your data, not separate rows. To keep a filter from hiding them, set [`filters`](@/api/options.md#filters) to `{ filterFixedRows: false }` |
| `rowHeight` | [`rowHeights`](@/api/options.md#rowheights) | |
| Container height, `domLayout: 'autoHeight'` | [`height`](@/api/options.md#height) | A number or a CSS value. `'auto'` shows every row |
| `rowDrag`, `rowDragManaged` | [`manualRowMove`](@/api/options.md#manualrowmove) and [`rowHeaders`](@/api/options.md#rowheaders) | You drag the row header |
| `rowModelType: 'infinite'` with `datasource`, or `serverSideDatasource` (Enterprise) | [`dataProvider`](@/api/options.md#dataprovider) | Loads pages, not blocks on scroll. It doesn't start while `multiColumnSorting`, `manualColumnMove`, `manualRowMove`, or `trimRows` is on. See [Server-side data](@/guides/getting-started/server-side-data/server-side-data.md) |

### Columns

| AG Grid | Handsontable | Difference |
| --- | --- | --- |
| `columnDefs` | [`columns`](@/api/options.md#columns) | |
| `cellDataType` | [`type`](@/api/options.md#type) | Never inferred. Set it on each column |
| `defaultColDef` | The same option on the grid | A column option overrides a grid option |
| `field` | [`data`](@/api/options.md#data) | Both accept a path, such as `'supplier.name'` |
| `headerName` | [`title`](@/api/options.md#title) | |
| `width` | [`width`](@/api/options.md#width) on the column, or [`colWidths`](@/api/options.md#colwidths) on the grid | |
| `flex` | [`stretchH`](@/api/options.md#stretchh): `'all'` | Fills the grid's width, with no proportions per column |
| `hide` | [`hiddenColumns`](@/api/options.md#hiddencolumns): `{ columns: [2] }` | Set on the grid, by column index |
| `pinned: 'left'`, `pinned: 'right'` | [`fixedColumnsStart`](@/api/options.md#fixedcolumnsstart), [`fixedColumnsEnd`](@/api/options.md#fixedcolumnsend) | A number of columns. Move the pinned columns to the start or the end of `columns` |
| `children` (column groups) | [`nestedHeaders`](@/api/options.md#nestedheaders) | Header rows with `colspan`, separate from `columns` |
| Sorting by many columns with <kbd>**Shift**</kbd>+click | [`multiColumnSorting`](@/api/options.md#multicolumnsorting) | <kbd>**Ctrl**</kbd>/<kbd>**Cmd**</kbd>+click |
| `sortable: false` | `multiColumnSorting: { headerAction: false }` on the column | |
| `filter: true` | [`filters`](@/api/options.md#filters) and [`dropdownMenu`](@/api/options.md#dropdownmenu) | Set both on the grid. The default column menu also lets users make read-only cells editable. See [Show only the filters](#show-only-the-filters) |

#### Show only the filters

To keep the editing commands out of the column menu, list the filter items:

```js
const settings = {
  filters: true,
  dropdownMenu: [
    'filter_by_condition',
    'filter_operators',
    'filter_by_condition2',
    'filter_by_value',
    'filter_action_bar',
  ],
};
```

### Editing and display

| AG Grid | Handsontable | Difference |
| --- | --- | --- |
| `editable: (params) => boolean` | [`cells`](@/api/options.md#cells) that returns `{ readOnly }` | The `row` argument is a physical index. Return the key on every call: a key you leave out keeps its last value |
| `cellEditor` | [`type`](@/api/options.md#type) or [`editor`](@/api/options.md#editor) | A `type` such as `'numeric'` or `'dropdown'` sets the editor, the renderer, and the validator |
| `cellRenderer` | [`renderer`](@/api/options.md#renderer) | See [Custom cell components](#custom-cell-components) |
| `cellClass`, `cellClassRules`, `rowClassRules` | [`className`](@/api/options.md#classname), or `cells` that returns `{ className }` | Return `className: ''` when no rule matches, or the old class stays |
| `valueFormatter` for money or dates | [`numericFormat`](@/api/options.md#numericformat), [`dateFormat`](@/api/options.md#dateformat) | `Intl` options instead of a function. Set `type: 'numeric'` or `type: 'date'` too. Dates must be `YYYY-MM-DD` strings, not `Date` objects |
| `colSpan`, `rowSpan` | [`mergeCells`](@/api/options.md#mergecells) | Set on the grid, by cell position |
| `localeText` | [`language`](@/api/options.md#language) | A registered language pack |
| `theme` | [`themeName`](@/api/options.md#themename) or [`theme`](@/api/options.md#theme) | The CSS variables differ. See [Themes](@/guides/styling/themes/themes.md) |

### Events, state, and export

| AG Grid | Handsontable | Difference |
| --- | --- | --- |
| `onCellValueChanged` | [`afterChange`](@/api/hooks.md#afterchange) | One call can hold many changes. `changes` is `null` when data loads, and can include writes that didn't change the value. See [Find the changed record](#find-the-changed-record) |
| `onCellClicked` | [`afterOnCellMouseDown`](@/api/hooks.md#afteroncellmousedown) | Headers also trigger it, with a negative row or column |
| `api.refreshCells()` | [`render()`](@/api/core.md#render) | Renders the whole grid |
| `onGridReady` | [`afterInit`](@/api/hooks.md#afterinit) | |
| `onSelectionChanged` | [`afterRowSelectionChange`](@/api/hooks.md#afterrowselectionchange) | Needs `rowSelection` |
| `onSortChanged`, `onFilterChanged` | [`afterColumnSort`](@/api/hooks.md#aftercolumnsort), [`afterFilter`](@/api/hooks.md#afterfilter) | |
| `api.getState()`, `api.setState()` | `getPlugin('viewState').getViewState()`, `.setViewState()` | You can't load a state saved by AG Grid. See [View state](@/guides/getting-started/view-state/view-state.md) |
| `api.exportDataAsCsv()` | `getPlugin('exportFile').downloadFile('csv')` | See [Export to CSV](@/guides/accessories-and-menus/export-to-csv/export-to-csv.md) |
| `api.exportDataAsExcel()` | `getPlugin('exportFile').downloadFileAsync('xlsx')` | See [Export to Excel](@/guides/accessories-and-menus/export-to-excel/export-to-excel.md) |
| `api.undoCellEditing()` | `getPlugin('undoRedo').undo()` | On by default |

#### Find the changed record

AG Grid passes the changed row in `event.data`. Handsontable passes a list of changes, each one `[visualRow, prop, oldValue, newValue]`. The visual row changes when the user sorts, filters, or moves rows, so don't use it as an index into your data:

```js
const settings = {
  rowId: 'sku',
  afterChange(changes) {
    changes?.forEach((change) => {
      const physicalRow = this.getPhysicalRowOfChange(change);

      if (physicalRow !== null) {
        const id = this.getRowIdAtPhysicalRow(physicalRow);
        const record = this.getSourceDataAtRow(physicalRow);

        console.log(id, record);
      }
    });
  },
};
```

## Custom cell components

An AG Grid cell renderer gets one `params` object. A Handsontable renderer gets the cell element, its position, its value, and its options.

::: only-for javascript

Write a function that fills the cell element:

```js
const stockRenderer = (instance, td, row, column, prop, value, cellProperties) => {
  td.innerText = value > 0 ? `${value} in stock` : 'Sold out';
};
```

:::

::: only-for react

Pass the component to the `renderer` prop of `HotColumn` or `HotTable`. Don't put it in the `columns` array, where it renders an empty cell.

```jsx
const StockCell = ({ value }) => <strong>{value > 0 ? `${value} in stock` : 'Sold out'}</strong>;

<HotTable data={products} autoRowSize={false} autoColumnSize={false}>
  <HotColumn data="name" title="Product" />
  <HotColumn data="quantity" title="Quantity" renderer={StockCell} />
</HotTable>
```

The component gets the `instance`, `value`, `row`, `col`, `prop`, `TD`, and `cellProperties` props. Use `instance` where you used `params.api`.

The grid reuses a component for another record after a sort, a filter, or a scroll. Keep state outside the component, keyed by the record.

:::

::: only-for angular

Pass an Angular component that extends `HotCellRendererComponent`, a `TemplateRef`, or a function as the `renderer` of the column:

```ts
@Component({
  selector: 'app-stock-cell',
  standalone: true,
  template: `<strong>{{ value > 0 ? value + ' in stock' : 'Sold out' }}</strong>`,
})
export class StockCellComponent extends HotCellRendererComponent<number> {}

const gridSettings: GridSettings = {
  autoRowSize: false,
  autoColumnSize: false,
  columns: [
    { data: 'name', title: 'Product' },
    { data: 'quantity', title: 'Quantity', renderer: StockCellComponent },
  ],
};
```

The component has the `instance`, `value`, `row`, `col`, `prop`, `td`, and `cellProperties` properties. Use `instance` where you used `params.api`.

:::

::: only-for vue

Write a renderer function that mounts your component into a container inside the cell element:

```js
import { h, render } from 'vue';
import StockCell from './StockCell.vue';

const stockRenderer = (instance, td, row, column, prop, value) => {
  // the grid reuses cell elements, so keep the component in its own container
  td.stockHost ??= document.createElement('div');

  if (!td.contains(td.stockHost)) {
    td.replaceChildren(td.stockHost);
  }

  render(h(StockCell, { value }), td.stockHost);
};
```

The grid doesn't unmount the component. If the component uses a timer, a subscription, or shared state, keep a list of the containers, and call `render(null, container)` for each one when you destroy the grid.

:::

Turn off `autoRowSize` and `autoColumnSize` when you use a framework component. The grid can't measure a component before it renders.

For complete examples, see [Cell renderer](@/guides/cell-functions/cell-renderer/cell-renderer.md).

## Features without a direct match

| AG Grid feature | What you can do |
| --- | --- |
| Pivoting (Enterprise) | Pivot the data before you pass it to the grid |
| Integrated charts (Enterprise) | Draw the chart next to the grid with a chart library, and update it in `afterChange` |
| Master/detail with a grid in the detail row (Enterprise) | Show the detail grid next to or below the main grid |
| Side bar with tool panels (Enterprise) | Build the panel next to the grid, and call the grid's API from it |
| Quick filter (`quickFilterText`) | Filter the data in your code. The [search plugin](@/guides/navigation/searching-values/searching-values.md) highlights matches but doesn't hide the other rows |
| Row grouping with aggregation (Enterprise) | Build the groups in your code. See [Group rows](#group-rows) |

### Group rows

Handsontable doesn't group rows by a column. Build the groups from your data, show them with [`nestedRows`](@/api/options.md#nestedrows), and add a subtotal to each group with [`columnSummary`](@/api/options.md#columnsummary):

```js
// rows such as { category: 'Drinkware', name: 'Ceramic Mug Set', quantity: 40 }
const groups = new Map();

rows.forEach((row) => {
  if (!groups.has(row.category)) {
    groups.set(row.category, { category: row.category, name: null, quantity: null, __children: [] });
  }

  groups.get(row.category).__children.push({ ...row });
});

const data = [...groups.values()];

// one subtotal per group: in the data, each parent row is followed by its children
const columnSummary = () => {
  let nextRow = 0;

  return data.map((group) => {
    const parentRow = nextRow;

    nextRow += group.__children.length + 1;

    return {
      type: 'sum',
      sourceColumn: 2,
      destinationColumn: 2,
      destinationRow: parentRow,
      ranges: [[parentRow + 1, nextRow - 1]],
    };
  });
};

const settings = {
  data,
  columns: [{ data: 'category' }, { data: 'name' }, { data: 'quantity', type: 'numeric' }],
  columnSummary,
  nestedRows: true,
  rowHeaders: true, // holds the expand and collapse buttons
};
```

This approach has four limits:

- Sorting doesn't work with `nestedRows`. Sort the rows before you build the groups.
- `pagination` doesn't start while `nestedRows` is on.
- You can't regroup the rows by dragging a column.
- The grid writes the subtotal into the parent row's data. Leave the parent rows out when you save.

See [Row parent-child](@/guides/rows/row-parent-child/row-parent-child.md) and [Column summary](@/guides/columns/column-summary/column-summary.md).

## AG Grid Enterprise features that Handsontable includes

These features need AG Grid Enterprise. Every Handsontable license includes them:

| Feature | Handsontable |
| --- | --- |
| Cell range selection | On by default. See [Selection](@/guides/cell-features/selection/selection.md) |
| Copying and pasting ranges | On by default. See [Clipboard](@/guides/cell-features/clipboard/clipboard.md) |
| Context menu | [`contextMenu`](@/api/options.md#contextmenu). The default menu can add and remove rows and change cells to editable. To limit it, list the items you want |
| Column menu | [`dropdownMenu`](@/api/options.md#dropdownmenu) |
| Excel export | [Export to Excel](@/guides/accessories-and-menus/export-to-excel/export-to-excel.md) |
| Formulas | [`formulas`](@/api/options.md#formulas), which runs on HyperFormula. See [Formula calculation](@/guides/formulas/formula-calculation/formula-calculation.md) |

## Result

Your grid runs on Handsontable, with the same editable cells, sorting, and save logic as before, and no `ag-grid-*` package in your project.

## Related

<div class="boxes-list">

- [Installation](@/guides/getting-started/installation/installation.md)
- [Skills for Claude Code](@/guides/ai-tools/skills-for-claude-code/skills-for-claude-code.md)
- [Setting options](@/guides/configuration/configuration-options/configuration-options.md)
- [Events and hooks](@/guides/getting-started/events-and-hooks/events-and-hooks.md)
- [Saving data](@/guides/getting-started/saving-data/saving-data.md)

</div>

Handsontable is not affiliated with AG Grid Ltd. Microsoft and Excel are registered trademarks of Microsoft Corporation.
