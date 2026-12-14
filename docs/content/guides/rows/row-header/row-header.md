---
menuTagVersion: "19.0"
type: how-to
title: Row headers
metaTitle: Row headers | Handsontable DataGrid for JavaScript
description: Use default row headers (1, 2, 3), or set them to custom values provided by an array or a function.
permalink: /row-header
canonicalUrl: /row-header
tags:
  - custom headers
  - bind rows with headers
  - row id
react:
  metaTitle: Row headers | Handsontable DataGrid for React
angular:
  metaTitle: Row headers | Handsontable DataGrid for Angular
vue:
  metaTitle: Row headers | Handsontable DataGrid for Vue
searchCategory: Guides
category: Rows
menuTag: updated
---
Use default row headers (1, 2, 3), or set them to custom values provided by an array or a function.

[[toc]]

## Overview

Row headers are gray-colored columns that are used to label each row. By default, these headers are filled with numbers displayed in ascending order.

To turn the headers on, set the option [`rowHeaders`](@/api/options.md#rowheaders) to `true`.

## Row headers as an array

An array of labels can be used to set the [`rowHeaders`](@/api/options.md#rowheaders) as shown in the example below:

::: only-for javascript

::: example #example2 --js 1 --ts 2

@[code](@/content/guides/rows/row-header/javascript/example2.js)
@[code](@/content/guides/rows/row-header/javascript/example2.ts)

:::

:::

::: only-for react

::: example #example2 :react --js 1 --ts 2

@[code](@/content/guides/rows/row-header/react/example2.jsx)
@[code](@/content/guides/rows/row-header/react/example2.tsx)

:::

:::

::: only-for angular

::: example #example2 :angular --ts 1 --html 2

@[code](@/content/guides/rows/row-header/angular/example2.ts)
@[code](@/content/guides/rows/row-header/angular/example2.html)

:::

:::

::: only-for vue

::: example #example2 :vue3

@[code](@/content/guides/rows/row-header/vue/example2.vue)

:::

:::

## Row headers as a function

The [`rowHeaders`](@/api/options.md#rowheaders) can also be populated using a function as shown in the example below:

::: only-for javascript

::: example #example3 --js 1 --ts 2

@[code](@/content/guides/rows/row-header/javascript/example3.js)
@[code](@/content/guides/rows/row-header/javascript/example3.ts)

:::

:::

::: only-for react

::: example #example3 :react --js 1 --ts 2

@[code](@/content/guides/rows/row-header/react/example3.jsx)
@[code](@/content/guides/rows/row-header/react/example3.tsx)

:::

:::

::: only-for angular

::: example #example3 :angular --ts 1 --html 2

@[code](@/content/guides/rows/row-header/angular/example3.ts)
@[code](@/content/guides/rows/row-header/angular/example3.html)

:::

:::

::: only-for vue

::: example #example3 :vue3

@[code](@/content/guides/rows/row-header/vue/example3.vue)

:::

:::

## Row header width

Row headers have a fixed width. When you use custom row labels, a label longer than that width is
clipped, and the header does not grow to fit it the way a column does.

You have two ways to deal with this: set the width yourself, or let Handsontable DataGrid measure it.

### Set the width yourself

To control the header size, set [`rowHeaderWidth`](@/api/options.md#rowheaderwidth) to one of the following:

- A number - set the same width for every row header.
- A string - set the same width, written as a pixel size: `'80'` or `'80px'`.
- An array - set different widths for individual row header levels.

The width is a number of pixels. A string that states a pixel size works too, so a value coming from
an attribute, a JSON config, or a framework template still applies. You can mix both forms inside the
array. A value that states no pixel count, such as `'50%'` or `'20em'`, is ignored - the header keeps
its default width, and Handsontable reports the value once in the browser console. Inside an array
this applies per level, so one unreadable entry does not disturb the levels around it.

A negative number is kept as it is, because numbers behave exactly as they did before this option
read strings. A negative string is rejected, so a typo cannot collapse the header.

The [Row headers as an array](#row-headers-as-an-array) example uses custom labels together with `rowHeaderWidth: 80`.

### Size the header to its content

To size the row header column to its longest label, enable the
[`AutoRowHeaderSize`](@/api/autoRowHeaderSize.md) plugin by setting
[`autoRowHeaderSize`](@/api/options.md#autorowheadersize) to `true`. That is all you need: the plugin
takes the header's width over, so any `rowHeaderWidth` you already set is ignored while it is enabled.

In the example below, the row labels are too long for the default header width. Turning the plugin on
is enough to make every label fit.

::: only-for javascript

::: example #example4 --js 1 --ts 2

@[code](@/content/guides/rows/row-header/javascript/example4.js)
@[code](@/content/guides/rows/row-header/javascript/example4.ts)

:::

:::

::: only-for react

::: example #example4 :react --js 1 --ts 2

@[code](@/content/guides/rows/row-header/react/example4.jsx)
@[code](@/content/guides/rows/row-header/react/example4.tsx)

:::

:::

::: only-for angular

::: example #example4 :angular --ts 1 --html 2

@[code](@/content/guides/rows/row-header/angular/example4.ts)
@[code](@/content/guides/rows/row-header/angular/example4.html)

:::

:::

::: only-for vue

::: example #example4 :vue3

@[code](@/content/guides/rows/row-header/vue/example4.vue)

:::

:::

The plugin is off by default, because turning it on would change the row header width of every grid
that uses custom labels. This mirrors [`AutoRowSize`](@/api/autoRowSize.md), which is also opt-in,
while [`AutoColumnSize`](@/api/autoColumnSize.md) - bounded by the number of columns - is on by
default.

The plugin never makes a header narrower than the default width, so a grid of short labels looks the
same as it does without the plugin. It also leaves a little room around the longest label, so the
text never sits flush against the cell border. That matters most for a row header you draw
yourself: the grid's own renderer wraps its label in a padded element, but a renderer pushed through
[`afterGetRowHeaderRenderers`](@/api/hooks.md#aftergetrowheaderrenderers) writes straight into the
cell and has no padding of its own.

#### Tuning the measurement

Instead of `true`, you can pass an object to change how the measurement runs. All three properties
are optional, and the defaults suit most grids:

| Property                | Possible values              | Description                                                                                      |
| ----------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------ |
| `samplingRatio`         | A number                     | How many labels of the same length get rendered and measured. Default: `3`.                      |
| `allowSampleDuplicates` | `true` \| `false`            | Whether two rows carrying the same label are both measured. Default: `false`.                    |
| `syncLimit`             | A number \| a percent string | How many rows are read before the first paint. Default: `500`.                                   |

```js
autoRowHeaderSize: {
  samplingRatio: 5,
  allowSampleDuplicates: true,
  syncLimit: 1000,
},
```

**`samplingRatio`** exists because reading a label is cheap but laying one out is not. The plugin
groups the labels by how many characters they have and renders only a few from each group. Raising
the number measures more of them, which is slightly slower but harder to fool: in a proportional
font `WWW` is wider than `iii`, so measuring more same-length labels makes it less likely that the
widest one is missed. Lower it to do less work.

**`allowSampleDuplicates`** decides what happens when two rows carry the same label. By default the
label is measured once, because the same text normally renders to the same width. Set it to `true`
when that is not true of your grid - a row header that is indented per row, as
[`nestedRows`](@/api/options.md#nestedrows) does, draws the same label at a different width
depending on how deep the row sits, so measuring only the first one would come out too narrow.

Raise `samplingRatio` along with it. Labels are grouped by length and only `samplingRatio` of each
group get measured, so at the default of `3` a fourth row carrying the same label is still left out
- which on a deep tree can be the widest one of them.

**`syncLimit`** decides how much of the work happens before the grid first appears. Finding the
longest label means reading every row header once, which on a large grid takes long enough to be
felt. So the first `syncLimit` rows are read straight away, and the rest are read in the browser's
idle time, in short bursts of a few milliseconds each - however many rows fit, which depends on how
many row header columns the grid draws. A header can therefore widen a moment after the grid
appears. While that is running a header only ever widens, so its width never jumps back and forth.
Raise the limit to have more of it settled before the first paint, or pass a percent string such as
`'40%'` to scale it with the number of rows.

Editing a cell does not start that work again. Only the rows that changed are read, because a row
header label can be built from cell values - a data column used as the label, for instance. That
reading also waits for an idle moment, so a header widened by an edit grows a moment after the edit
rather than during it.

An edit can make a header wider, but never narrower. Working out that a header should shrink means
finding the new longest label, which no shortcut avoids, so it waits for the next full pass. Loading
or replacing the data starts one, as does adding or removing a row, sorting, hiding or showing a row,
switching the theme, and a recalculation by the [`Formulas`](@/api/formulas.md) plugin.

Setting `autoRowHeaderSize` to `false`, or leaving it out, keeps the fixed-width headers.

### Add more row header columns

A grid can render more than one row header. The
[`afterGetRowHeaderRenderers`](@/api/hooks.md#aftergetrowheaderrenderers) hook hands you the array of
renderers that draw them, one renderer per column. Push your own renderer onto that array, and it
draws one more row header column to the right of the previous one.

The example below pushes two renderers next to the default numbering, so the grid gets three row
header columns. Each column holds labels of a different length, and `autoRowHeaderSize` measures
every column on its own: the numbering column stays narrow, while each label column gets the width
its own text needs. Turn the plugin off and all three columns fall back to the same fixed width,
which clips the longer labels.

::: only-for javascript

::: example #example5 --js 1 --ts 2

@[code](@/content/guides/rows/row-header/javascript/example5.js)
@[code](@/content/guides/rows/row-header/javascript/example5.ts)

:::

:::

::: only-for react

::: example #example5 :react --js 1 --ts 2

@[code](@/content/guides/rows/row-header/react/example5.jsx)
@[code](@/content/guides/rows/row-header/react/example5.tsx)

:::

:::

::: only-for angular

::: example #example5 :angular --ts 1 --html 2

@[code](@/content/guides/rows/row-header/angular/example5.ts)
@[code](@/content/guides/rows/row-header/angular/example5.html)

:::

:::

::: only-for vue

::: example #example5 :vue3

@[code](@/content/guides/rows/row-header/vue/example5.vue)

:::

:::

Each renderer is called with the row's renderable index - the index Handsontable renders by. It is
the same as the [visual index](@/guides/getting-started/understanding-data-and-indexes/understanding-data-and-indexes.md)
until rows are hidden. If your grid hides rows, translate the index with
[`getVisualFromRenderableIndex()`](@/api/indexMapper.md#getvisualfromrenderableindex) before you look
a label up by it.

## Bind rows with headers

You can bind row numbers with row headers. This is used mostly to differentiate two business cases in which Handsontable is most often used.

1. When moving a row in a typical grid-like application, the numbers in the row headers remain intact. Only the content is moved.

2. In a data grid, each row has its unique ID. Therefore, the column header should follow its row whenever it changes its position in the grid.

### Basic example

To enable the plugin, set the [`bindRowsWithHeaders`](@/api/options.md#bindrowswithheaders) property to `true`. Move the rows in the example below to see what this plugin does.

Possible values:

- `true` - Enables the plugin.
- `strict` - Enables the plugin and the order of indexes is not reorganized after the operation such as hiding or moving rows.
- `loose` -  Enables the plugin and the order of indexes is re-organized after the operation such as hiding or moving rows.


::: only-for javascript

::: example #example1 --js 1 --ts 2

@[code](@/content/guides/rows/row-header/javascript/example1.js)
@[code](@/content/guides/rows/row-header/javascript/example1.ts)

:::

:::

::: only-for react

::: example #example1 :react --js 1 --ts 2

@[code](@/content/guides/rows/row-header/react/example1.jsx)
@[code](@/content/guides/rows/row-header/react/example1.tsx)

:::

:::

::: only-for angular

::: example #example1 :angular --ts 1 --html 2

@[code](@/content/guides/rows/row-header/angular/example1.ts)
@[code](@/content/guides/rows/row-header/angular/example1.html)

:::

:::

::: only-for vue

::: example #example1 :vue3

@[code](@/content/guides/rows/row-header/vue/example1.vue)

:::

:::

## Keyboard navigation

By default, the arrow keys move focus between cells only. To let users move focus onto the row headers, set [`navigableHeaders`](@/api/options.md#navigableheaders) to `true`. Then press <kbd>**←**</kbd> in the first column to focus a row header, and <kbd>**→**</kbd> to go back to the cells. In a right-to-left layout ([`layoutDirection: 'rtl'`](@/api/options.md#layoutdirection)), the row headers are on the right, so the two keys swap.

The example in [Row headers as an array](#row-headers-as-an-array) sets `navigableHeaders` to `true`.

To choose between header navigation and <kbd>**Tab**</kbd> navigation, see [Keyboard navigation](@/guides/accessibility/accessibility/accessibility.md#keyboard-navigation).

## Tree grid

A tree grid enables you to represent the nested data structures within the data grid. To learn more about this feature, see the [Row parent-child](@/guides/rows/row-parent-child/row-parent-child.md) page.

## Related articles

**Related guides**

<div class="boxes-list">

- [Row parent-child](@/guides/rows/row-parent-child/row-parent-child.md)

</div>

**Configuration options**

<div class="boxes-list">

- [activeHeaderClassName](@/api/options.md#activeheaderclassname)
- [autoRowHeaderSize](@/api/options.md#autorowheadersize)
- [currentHeaderClassName](@/api/options.md#currentheaderclassname)
- [bindRowsWithHeaders](@/api/options.md#bindrowswithheaders)
- [rowHeaders](@/api/options.md#rowheaders)
- [rowHeaderWidth](@/api/options.md#rowheaderwidth)

</div>

**Core methods**

<div class="boxes-list">

- [getRowHeader()](@/api/core.md#getrowheader)
- [hasRowHeaders()](@/api/core.md#hasrowheaders)

</div>

**Hooks**

<div class="boxes-list">

- [afterGetRowHeader](@/api/hooks.md#aftergetrowheader)
- [afterGetRowHeaderRenderers](@/api/hooks.md#aftergetrowheaderrenderers)
- [beforeHighlightingRowHeader](@/api/hooks.md#beforehighlightingrowheader)
- [modifyRowHeader](@/api/hooks.md#modifyrowheader)
- [modifyRowHeaderWidth](@/api/hooks.md#modifyrowheaderwidth)

</div>

**Plugins**

<div class="boxes-list">

- [AutoRowHeaderSize](@/api/autoRowHeaderSize.md)
- [BindRowsWithHeaders](@/api/bindRowsWithHeaders.md)

</div>
