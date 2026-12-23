---
type: explanation
title: Row virtualization
metaTitle: Row virtualization | Handsontable DataGrid for JavaScript
description: Render thousands of rows without freezing the browser, using row virtualization.
permalink: /row-virtualization
canonicalUrl: /row-virtualization
tags:
  - dom
  - render all rows
  - offset
react:
  metaTitle: Row virtualization | Handsontable DataGrid for React
angular:
  metaTitle: Row virtualization | Handsontable DataGrid for Angular
vue:
  metaTitle: Row virtualization | Handsontable DataGrid for Vue
searchCategory: Guides
category: Rows
---
Render thousands of rows without freezing the browser, using row virtualization.

[[toc]]

## Overview

Virtualization allows Handsontable DataGrid to process hundreds of thousands of records without causing the browser to hang. This feature draws only the visible part of the grid, displaying the minimum items physically rendered in the DOM. The elements outside the viewport are rendered when you scroll across the grid. Depending on your configuration, there might be a small offset of columns or rows rendered outside the viewport to make the scrolling performance smoother.

<span class="img-light">

<video autoplay muted loop playsinline controls preload="metadata" aria-label="A grid with 1,000 rows next to a live view of its DOM. Only 9 table rows exist in the DOM. As the cursor scrolls, the same rows show the next records, and the DOM holds about 14 rows." src="/docs/img/pages/row-virtualization/row-virtualization-light.mp4" width="100%"></video>

</span>

<span class="img-dark">

<video autoplay muted loop playsinline controls preload="metadata" aria-label="A grid with 1,000 rows next to a live view of its DOM. Only 9 table rows exist in the DOM. As the cursor scrolls, the same rows show the next records, and the DOM holds about 14 rows." src="/docs/img/pages/row-virtualization/row-virtualization-dark.mp4" width="100%"></video>

</span>

This feature is enabled by default and can be turned off by setting the [`renderAllRows`](@/api/options.md#renderallrows) option to `true`.

## Configuring row virtualization

You can experiment with the [`viewportRowRenderingOffset`](@/api/options.md#viewportrowrenderingoffset) configuration option, which determines the number of rows displayed outside the visible viewport. If the number passed to that option is greater than the total columns in your data set, then the virtualization will be practically turned off.

To make the grid scrollable, set the constant width and height to the same as the container holding Handsontable and set the `overflow` property to `hidden` in the container's stylesheet. If the table contains enough rows or columns, it will be scrollable.

The scrolling performance depends mainly on four factors:

- Number of cells - number of rows multiplied by the number of columns
- Amount and complexity of custom renderers in cells
- Number of options enabled in the configuration
- Performance of your setup - physical machine and a browser

The example below presents a data grid displaying 1 million cells (1000 rows x 1000 columns):

::: only-for javascript

::: example #example1 --js 1 --ts 2

@[code](@/content/guides/rows/row-virtualization/javascript/example1.js)
@[code](@/content/guides/rows/row-virtualization/javascript/example1.ts)

:::

:::

::: only-for react

::: example #example1 :react --js 1 --ts 2

@[code](@/content/guides/rows/row-virtualization/react/example1.jsx)
@[code](@/content/guides/rows/row-virtualization/react/example1.tsx)

:::

:::

::: only-for angular

::: example #example1 :angular --ts 1 --html 2

@[code](@/content/guides/rows/row-virtualization/angular/example1.ts)
@[code](@/content/guides/rows/row-virtualization/angular/example1.html)

:::

:::

::: only-for vue

::: example #example1 :vue3

@[code](@/content/guides/rows/row-virtualization/vue/example1.vue)

:::

:::

## Known limitations

Using row virtualization has the following side effects:

- The browser's native search will work only for the visible part of the grid.
- Screen readers may announce the wrong total number of rows. Read more in the
  [Accessibility](@/guides/accessibility/accessibility/accessibility.md#disabling-dom-virtualization-for-improved-accessibility) guide.
- Browsers limit the height of an element. When all rows together are taller than that limit, the mouse wheel, touch, and
  the scrollbar move the grid by more than the distance you scroll. The limit is about 33.5 million pixels in Chrome and
  Safari, and about 8.9 million pixels in Firefox. In Chrome, it gets lower on high-density screens and at a higher
  browser zoom. For example, 1,000,000 rows of 29 pixels scroll about 1.75 times faster in Chrome on a screen with a
  device pixel ratio of 2, and about 3.3 times faster in Firefox. The keyboard and the API still scroll to the exact
  row.

## Related articles

**Related guides**

<div class="boxes-list">

- [Column virtualization](@/guides/columns/column-virtualization/column-virtualization.md)
- [Performance](@/guides/optimization/performance/performance.md)

</div>

**Configuration options**

<div class="boxes-list">

- [renderAllRows](@/api/options.md#renderallrows)
- [viewportRowRenderingOffset](@/api/options.md#viewportrowrenderingoffset)

</div>

## Related

<div class="boxes-list">

- [Performance](@/guides/optimization/performance/performance.md) -- tips for optimizing grid rendering speed with large data sets
- [Row height](@/guides/rows/row-height/row-height.md) -- configure fixed or dynamic row heights, which affects viewport calculations during virtualization

</div>
