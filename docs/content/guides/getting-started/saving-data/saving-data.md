---
type: how-to
title: Saving data
metaTitle: Saving data | Handsontable DataGrid for JavaScript
description: Saving data after each change to the data set, using Handsontable DataGrid's API hooks. Preserve the table's state by saving data to the local storage.
permalink: /saving-data
canonicalUrl: /saving-data
tags:
  - load and save
  - server
  - ajax
react:
  metaTitle: Saving data | Handsontable DataGrid for React
angular:
  metaTitle: Saving data | Handsontable DataGrid for Angular
vue:
  metaTitle: Saving data | Handsontable DataGrid for Vue
searchCategory: Guides
category: Getting started
---
Save data after each change to the data set, using Handsontable DataGrid's API hooks. Preserve the table's state by saving data to the local storage.

[[toc]]

## Save changes using a callback

To track changes made in your data grid, use Handsontable's [`afterChange`](@/api/hooks.md#afterchange) hook.

To save only when the user confirms, hold the edits as [pending changes](@/guides/data-management/pending-changes/pending-changes.md) and save them all at once.

The example below handles data by using `fetch`. Note that this is just a mockup, and nothing is actually saved. You need to implement the server-side part by yourself.

::: only-for javascript

::: example #example1 --html 1 --css 2 --js 3 --ts 4

@[code](@/content/guides/getting-started/saving-data/javascript/example1.html)
@[code](@/content/guides/getting-started/saving-data/javascript/example1.css)
@[code](@/content/guides/getting-started/saving-data/javascript/example1.js)
@[code](@/content/guides/getting-started/saving-data/javascript/example1.ts)

:::

:::

::: only-for react

::: example #example1 :react --css 1 --js 2 --ts 3

@[code](@/content/guides/getting-started/saving-data/react/example1.css)
@[code](@/content/guides/getting-started/saving-data/react/example1.jsx)
@[code](@/content/guides/getting-started/saving-data/react/example1.tsx)

:::

:::

::: only-for angular

::: example #example1 :angular --ts 1 --html 2

@[code](@/content/guides/getting-started/saving-data/angular/example1.ts)
@[code](@/content/guides/getting-started/saving-data/angular/example1.html)

:::

:::

::: only-for vue

::: example #example1 :vue --js 1

@[code](@/content/guides/getting-started/saving-data/vue/example1.vue)

:::

:::

::: warning

Do not call data-writing methods, such as [`setDataAtCell()`](@/api/core.md#setdataatcell), from inside a `renderer` function. A renderer controls how a cell looks. It must not change the cell's data.

A data write re-renders the grid. A write from a renderer can therefore run the same renderer again. Without a guard, the recursion never ends and fails with a stack overflow error.

To react to changes and save them, use the [`afterChange`](@/api/hooks.md#afterchange) hook. To learn how renderers work, see the [Cell renderer](@/guides/cell-functions/cell-renderer/cell-renderer.md) guide.

:::

## Save data locally

To persist table state (e.g. column order, column widths, row order) across page reloads, use the browser's [`localStorage`](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage) API or [`sessionStorage`](https://developer.mozilla.org/en-US/docs/Web/API/Window/sessionStorage) in your application. Listen to the appropriate hooks (e.g. [`afterColumnMove`](@/api/hooks.md#aftercolumnmove), [`afterRowMove`](@/api/hooks.md#afterrowmove), [`afterColumnResize`](@/api/hooks.md#aftercolumnresize)) and save or restore state as needed.

The [`afterChange`](@/api/hooks.md#afterchange) hook does not fire for structural changes such as row moves. To save a new row order, listen to [`afterRowMove`](@/api/hooks.md#afterrowmove) and read the current order with [`getData()`](@/api/core.md#getdata). For more on how moves affect the data model, see [Row moving](@/guides/rows/row-moving/row-moving.md#data-model-behavior).

If your save logic writes several confirmed values back to the grid at once (for example, after a batch save completes), wrap those writes in [`batch()`](@/guides/optimization/batch-operations/batch-operations.md) so the grid re-renders only once.

## Result

Changes made in the grid are now persisted to your backend or local state on every edit.

## Related API reference

**Core methods**

<div class="boxes-list">

- [updateSettings()](@/api/core.md#updatesettings)
- [batch()](@/api/core.md#batch)

</div>

**Hooks**

<div class="boxes-list">

- [afterCellMetaReset](@/api/hooks.md#aftercellmetareset)
- [afterChange](@/api/hooks.md#afterchange)

</div>
