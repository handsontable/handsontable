---
type: how-to
title: Selection
metaTitle: Selection | Handsontable DataGrid for JavaScript
description: Select a single cell, a range of adjacent cells, or multiple non-adjacent ranges of cells.
permalink: /selection
canonicalUrl: /selection
tags:
  - selecting ranges
  - cell selection
react:
  metaTitle: Selection | Handsontable DataGrid for React
angular:
  metaTitle: Selection | Handsontable DataGrid for Angular
vue:
  metaTitle: Selection | Handsontable DataGrid for Vue
searchCategory: Guides
category: Cell features
---
Select a single cell, a range of adjacent cells, or multiple non-adjacent ranges of cells.

[[toc]]

Use the selection API to control how users select cells -- single cells, ranges, columns, or rows -- and to read or set selections programmatically.

## Overview

Selection enables you to select a single cell or ranges of cells within Handsontable DataGrid. Once selected, you can retrieve data from the cell, edit the cell's contents, or change the style of the cell.

## Basic configuration

With this feature, you can select single cells or ranges of cells across a grid. Easily retrieve the coordinates of the selected cells to clear or change the cells' content.

Use <kbd>⌘</kbd> on Mac or <kbd>**Ctrl**</kbd> on Windows to select non-adjacent ranges of cells.

Click a column header to select all cells in that column. Click a row header to select all cells in that row. Both require [`colHeaders`](@/api/options.md#colheaders) or [`rowHeaders`](@/api/options.md#rowheaders) to be enabled.

## Select ranges

There are different modes in which you can use this plugin. Choose between selecting a single cell, a range of adjacent cells, and multiple ranges of non-contiguous cells.

Possible values of [`selectionMode`](@/api/options.md#selectionmode):

- [`single`](@/api/options.md#selectionmode) - You can select a single cell.
- [`range`](@/api/options.md#selectionmode) - You can select multiple cells within a single rangeselected.
- [`multiple`](@/api/options.md#selectionmode) - Multiple non-contiguous ranges of cells can be selected.

### Ctrl+click in `multiple` mode

In [`multiple`](@/api/options.md#selectionmode) mode, <kbd>**Cmd**</kbd>/<kbd>**Ctrl**</kbd> + click adds
a cell to the selection. Clicking a cell that is already selected does one of two things, depending on
where the highlight is:

- The cell does not hold the highlight: the highlight moves to it. The cell stays selected, and so does
  every other selected cell. Use this to move the highlight around inside a selection without losing it.
- The cell already holds the highlight: the cell is deselected. Clicking the last remaining cell this way
  clears the selection.

Two <kbd>**Cmd**</kbd>/<kbd>**Ctrl**</kbd> + clicks on the same cell therefore still deselect it: the
first click moves the highlight there, and the second removes it. How quickly you click makes no
difference, so a <kbd>**Cmd**</kbd>/<kbd>**Ctrl**</kbd> + double-click has the same effect as those
two clicks.

The rule reads where the highlight is, not whether you can see it, so it works the same way when
[`disableVisualSelection`](@/api/options.md#disablevisualselection) hides the highlight.

::: only-for javascript

::: example #example1 --html 1 --js 2 --ts 3 --css 4

@[code](@/content/guides/cell-features/selection/javascript/example1.html)
@[code](@/content/guides/cell-features/selection/javascript/example1.js)
@[code](@/content/guides/cell-features/selection/javascript/example1.ts)
@[code](@/content/guides/cell-features/selection/javascript/example1.css)

:::

:::

::: only-for react

::: example #example1 :react --js 1 --ts 2

@[code](@/content/guides/cell-features/selection/react/example1.jsx)
@[code](@/content/guides/cell-features/selection/react/example1.tsx)

:::

:::

::: only-for angular

::: example #example1 :angular --ts 1 --html 2

@[code](@/content/guides/cell-features/selection/angular/example1.ts)
@[code](@/content/guides/cell-features/selection/angular/example1.html)

:::

:::

::: only-for vue

::: example #example1 :vue3

@[code](@/content/guides/cell-features/selection/vue/example1.vue)

:::

:::

## Get data from the selected ranges

To retrieve the selected cells as an array of arrays, you use the [`getSelected()`](@/api/core.md#getselected) or [`getSelectedRange()`](@/api/core.md#getselectedrange) methods.

::: only-for javascript

::: example #example2 --html 1 --js 2 --ts 3

@[code](@/content/guides/cell-features/selection/javascript/example2.html)
@[code](@/content/guides/cell-features/selection/javascript/example2.js)
@[code](@/content/guides/cell-features/selection/javascript/example2.ts)

:::

:::

::: only-for react

::: example #example2 :react --js 1 --ts 2

@[code](@/content/guides/cell-features/selection/react/example2.jsx)
@[code](@/content/guides/cell-features/selection/react/example2.tsx)

:::

:::

::: only-for angular

::: example #example2 :angular --ts 1 --html 2

@[code](@/content/guides/cell-features/selection/angular/example2.ts)
@[code](@/content/guides/cell-features/selection/angular/example2.html)

:::

:::

::: only-for vue

::: example #example2 :vue3

@[code](@/content/guides/cell-features/selection/vue/example2.vue)

:::

:::

## Modify the selected cells

You may want to delete, format, or otherwise change the selected cells. For example, you can change a value or add CSS classes to the selected cells using the demo below.

::: only-for javascript

::: example #example3 --html 1 --css 2 --js 3 --ts 4

@[code](@/content/guides/cell-features/selection/javascript/example3.html)
@[code](@/content/guides/cell-features/selection/javascript/example3.css)
@[code](@/content/guides/cell-features/selection/javascript/example3.js)
@[code](@/content/guides/cell-features/selection/javascript/example3.ts)

:::

:::

::: only-for react

::: example #example3 :react --css 1 --js 2 --ts 3

@[code](@/content/guides/cell-features/selection/react/example3.css)
@[code](@/content/guides/cell-features/selection/react/example3.jsx)
@[code](@/content/guides/cell-features/selection/react/example3.tsx)

:::

:::

::: only-for angular

::: example #example3 :angular --ts 1 --html 2

@[code](@/content/guides/cell-features/selection/angular/example3.ts)
@[code](@/content/guides/cell-features/selection/angular/example3.html)

:::

:::

::: only-for vue

::: example #example3 :vue3

@[code](@/content/guides/cell-features/selection/vue/example3.vue)

:::

:::

## Style the selection area

You can change the background color of selected cells using CSS. The base selection color is defined in the `.area` class.

When using multiple non-adjacent selections (<kbd>**Cmd**</kbd>/<kbd>**Ctrl**</kbd> + click), each additional selection layer receives a numbered class: `area-1` for the second layer, `area-2` for the third, and so on. Each class is cumulative — a cell in the second layer has both `area` and `area-1`.

The example below customizes the color of each selection layer using these CSS classes.

On print, Handsontable hides the selection outline, the fill handle, and the `.area` cell highlight, so a printout shows a clean grid. Styles you set on the `.area` classes apply on screen only.

::: only-for javascript

::: example #example4 --html 1 --css 2 --js 3 --ts 4

@[code](@/content/guides/cell-features/selection/javascript/example4.html)
@[code](@/content/guides/cell-features/selection/javascript/example4.css)
@[code](@/content/guides/cell-features/selection/javascript/example4.js)
@[code](@/content/guides/cell-features/selection/javascript/example4.ts)

:::

:::

::: only-for react

::: example #example4 :react --css 1 --js 2 --ts 3

@[code](@/content/guides/cell-features/selection/react/example4.css)
@[code](@/content/guides/cell-features/selection/react/example4.jsx)
@[code](@/content/guides/cell-features/selection/react/example4.tsx)

:::

:::

::: only-for angular

::: example #example4 :angular --ts 1 --html 2

@[code](@/content/guides/cell-features/selection/angular/example4.ts)
@[code](@/content/guides/cell-features/selection/angular/example4.html)

:::

:::

::: only-for vue

::: example #example4 :vue3

@[code](@/content/guides/cell-features/selection/vue/example4.vue)

:::

:::

Unfortunately, there is no easy way to change the border color of the selection.

### Add a class name to selected cells

Use the [`afterDrawSelection`](@/api/hooks.md#afterdrawselection) hook to give selected cells your own class name. Handsontable calls the hook for each cell of the selection area while it draws the selection. If the hook returns a string, Handsontable adds that string as a class name to the cell. If the hook returns anything else, the cell gets no extra class.

The hook receives the visual row and column index of the cell, the corners of the current selection layer, and the number of the layer being drawn.

## Resize a selection with handles

When you set [`selectionHandles`](@/api/options.md#selectionhandles) to `true`, hovering over a selected range shows a pill-shaped handle at the midpoint of each edge. Drag a handle to move that edge and resize the selection. The handles adjust the selected area only -- they do not move, fill, or change any cell data.

To enable selection handles:

```javascript
selectionHandles: true,
```

This option applies at the grid level and defaults to `false`.

**Limitations:**

- Handles appear on desktop only. Touch devices keep their existing native selection handles and are not affected by this option.
- To resize without dragging, click a handle, then click the cell where the edge goes. The next click doesn't select that cell. The handle stays visible while you move to the cell. Click the handle again or press <kbd>**Escape**</kbd> to cancel. A click outside the grid cancels it too and goes to the page, and so does any change of the selection, such as a key press that moves it. A screen reader announces that the handle waits for a click and that you canceled it. On a touchscreen, the round handles on the corners of the selection work the same way: tap a handle, then tap the cell.
- The option has no effect when [`selectionMode`](@/api/options.md#selectionmode) is `'single'`.
- Handles are not shown for full-row, full-column, or select-all selections.
- A handle is not shown on an edge that is flush with the grid boundary or that lands on a frozen-pane line ([`fixedRowsTop`](@/api/options.md#fixedrowstop), [`fixedRowsBottom`](@/api/options.md#fixedrowsbottom), [`fixedColumnsStart`](@/api/options.md#fixedcolumnsstart)).
- The handles are pointer-only -- there is no keyboard equivalent. To resize a selection with the keyboard, use Shift+Arrow.

::: only-for javascript

::: example #example7 --html 1 --js 2 --ts 3

@[code](@/content/guides/cell-features/selection/javascript/example7.html)
@[code](@/content/guides/cell-features/selection/javascript/example7.js)
@[code](@/content/guides/cell-features/selection/javascript/example7.ts)

:::

:::

::: only-for react

::: example #example7 :react --js 1 --ts 2

@[code](@/content/guides/cell-features/selection/react/example7.jsx)
@[code](@/content/guides/cell-features/selection/react/example7.tsx)

:::

:::

::: only-for angular

::: example #example7 :angular --ts 1 --html 2

@[code](@/content/guides/cell-features/selection/angular/example7.ts)
@[code](@/content/guides/cell-features/selection/angular/example7.html)

:::

:::

::: only-for vue

::: example #example7 :vue3

@[code](@/content/guides/cell-features/selection/vue/example7.vue)

:::

:::

## Move a selection by dragging

When you set [`moveCells`](@/api/options.md#movecells) to `true`, you can drag the border of a selected cell range to move or copy the range's data to a new location. For configuration details, limitations, hooks, and a live demo, see the [Move cells](@/guides/cell-features/move-cells/move-cells.md) guide. To move whole rows or columns instead, see the [Row moving](@/guides/rows/row-moving/row-moving.md) and [Column moving](@/guides/columns/column-moving/column-moving.md) guides.

## Select cells programmatically

Use [`selectCell()`](@/api/core.md#selectcell) to select a single cell or a range of cells from code. Pass the start and end row/column indices to define a range. Use [`deselectCell()`](@/api/core.md#deselectcell) to clear the selection.

::: only-for javascript

::: example #example5 --html 1 --js 2 --ts 3

@[code](@/content/guides/cell-features/selection/javascript/example5.html)
@[code](@/content/guides/cell-features/selection/javascript/example5.js)
@[code](@/content/guides/cell-features/selection/javascript/example5.ts)

:::

:::

::: only-for react

::: example #example5 :react --js 1 --ts 2

@[code](@/content/guides/cell-features/selection/react/example5.jsx)
@[code](@/content/guides/cell-features/selection/react/example5.tsx)

:::

:::

::: only-for angular

::: example #example5 :angular --ts 1 --html 2

@[code](@/content/guides/cell-features/selection/angular/example5.ts)
@[code](@/content/guides/cell-features/selection/angular/example5.html)

:::

:::

::: only-for vue

::: example #example5 :vue3

@[code](@/content/guides/cell-features/selection/vue/example5.vue)

:::

:::

## React to a click outside the grid

By default, a mouse click outside the grid clears the selection. Handsontable then runs the [`afterDeselect`](@/api/hooks.md#afterdeselect) hook, so you can use it to run your code when the user clicks away:

```js
afterDeselect() {
  console.log('The selection was cleared');
},
```

Add the hook to the grid options. In React, pass it as a prop of the component.

The hook runs whenever the selection is cleared, for example when you call [`deselectCell()`](@/api/core.md#deselectcell).

To keep the selection when the user clicks outside the grid, set [`outsideClickDeselects`](@/api/options.md#outsideclickdeselects) to `false`. The selection stays, and `afterDeselect` runs only when something else clears it. To decide per click, pass a function that receives the click target and returns `true` to clear the selection or `false` to keep it.

## Jump across the grid's edges

When you use keyboard navigation to cross an edge of the grid, you can set cell selection to jump to the opposite edge.

### Jump across vertical edges

To enable jumping across the left and right edges:

- Set the [`autoWrapRow`](@/api/options.md#autowraprow) configuration option to `true`.

To jump across a vertical edge:

- When cell selection is on a row's first cell, press <kbd>**←**</kbd>.
- When cell selection is on a row's last cell, press <kbd>**→**</kbd>, or press <kbd>**Tab**</kbd>.

### Jump across horizontal edges

To enable jumping across the top and bottom edges:

- Set the [`autoWrapCol`](@/api/options.md#autowrapcol) configuration option to `true`.

To jump across a horizontal edge:

- When cell selection is on a column's first cell, press <kbd>**↑**</kbd>.
- When cell selection is on a column's last cell, press <kbd>**↓**</kbd>, or press <kbd>**Enter**</kbd>.

Use the checkboxes in the demo below to toggle `autoWrapRow` and `autoWrapCol`, then select a cell and use the keyboard to test the wrap-around behavior at the grid's edges.

::: only-for javascript

::: example #example6 --html 1 --js 2 --ts 3

@[code](@/content/guides/cell-features/selection/javascript/example6.html)
@[code](@/content/guides/cell-features/selection/javascript/example6.js)
@[code](@/content/guides/cell-features/selection/javascript/example6.ts)

:::

:::

::: only-for react

::: example #example6 :react --js 1 --ts 2

@[code](@/content/guides/cell-features/selection/react/example6.jsx)
@[code](@/content/guides/cell-features/selection/react/example6.tsx)

:::

:::

::: only-for angular

::: example #example6 :angular --ts 1 --html 2

@[code](@/content/guides/cell-features/selection/angular/example6.ts)
@[code](@/content/guides/cell-features/selection/angular/example6.html)

:::

:::

::: only-for vue

::: example #example6 :vue3

@[code](@/content/guides/cell-features/selection/vue/example6.vue)

:::

:::

## Result

Users can select cells using the configured mode -- single cell, range, or multiple ranges. Programmatic selections take effect immediately and fire the relevant selection hooks.

## Related keyboard shortcuts

| Windows                                                       | macOS                                                        | Action                                                                           |  Excel  | Sheets  |
| ------------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------- | :-----: | :-----: |
| <kbd>**Ctrl**</kbd>+<kbd>**A**</kbd>                        | <kbd>⌘</kbd>+<kbd>**A**</kbd>                        | Select all cells | &check; | &check; |
|<kbd>**Ctrl**</kbd>+<kbd>**Shift**</kbd>+<kbd>**Space**</kbd> |<kbd>⌘</kbd>+<kbd>⇧</kbd>+<kbd>**Space**</kbd> | Select all cells and headers                                                      | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Space**</kbd>                    | <kbd>⌃</kbd>+<kbd>**Space**</kbd>                   | Select the entire column                                                         | &check; | &check; |
| <kbd>**Shift**</kbd>+<kbd>**Space**</kbd>                   | <kbd>⇧</kbd>+<kbd>**Space**</kbd>                  | Select the entire row                                                            | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Shift**</kbd>+<kbd>**↑**</kbd> | <kbd>⌘</kbd>+<kbd>⇧</kbd>+<kbd>**↑**</kbd> | Extend the selection to the first cell of the current column<sup>**</sup>        | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Shift**</kbd>+<kbd>**↓**</kbd> | <kbd>⌘</kbd>+<kbd>⇧</kbd>+<kbd>**↓**</kbd> | Extend the selection to the last cell of the current column<sup>**</sup>         | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Shift**</kbd>+<kbd>**←**</kbd> | <kbd>⌘</kbd>+<kbd>⇧</kbd>+<kbd>**←**</kbd> | Extend the selection to the leftmost cell of the current row<sup>**</sup>        | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Shift**</kbd>+<kbd>**→**</kbd> | <kbd>⌘</kbd>+<kbd>⇧</kbd>+<kbd>**→**</kbd> | Extend the selection to the rightmost cell of the current row<sup>**</sup>       | &check; | &check; |
| <kbd>**Shift**</kbd> + Arrow keys                             | <kbd>⇧</kbd> + Arrow keys                            | Extend the selection by one cell                                                 | &check; | &check; |
| <kbd>**Shift**</kbd>+<kbd>**Home**</kbd>                    | <kbd>⇧</kbd>+<kbd>**Home**</kbd>                   | Extend the selection to the first non-frozen cell of the current row<sup>*</sup> | &check; | &cross; |
| <kbd>**Shift**</kbd>+<kbd>**End**</kbd>                     | <kbd>⇧</kbd>+<kbd>**End**</kbd>                    | Extend the selection to the last non-frozen cell of the current row<sup>*</sup>  | &cross; | &cross; |
| <kbd>**Shift**</kbd>+<kbd>**Page Up**</kbd>                 | <kbd>⇧</kbd>+<kbd>**Page Up**</kbd>                | Extend the selection by one screen up                                            | &check; | &check; |
| <kbd>**Shift**</kbd>+<kbd>**Page Down**</kbd>               | <kbd>⇧</kbd>+<kbd>**Page Down**</kbd>              | Extend the selection by one screen down                                          | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Enter**</kbd>                    | <kbd>⌘</kbd>+<kbd>**Enter**</kbd>                    | Fill the selected range of cells with the value of the active cell               | &cross; | &check; |
| <kbd>**Delete**</kbd>                                         | <kbd>**Delete**</kbd>                                        | Clear the contents of the selected cells                                         | &check; | &check; |
| <kbd>**Backspace**</kbd>                                      | <kbd>**Backspace**</kbd>                                     | Clear the contents of the selected cells                                         | &check; | &check; |

<sup>*</sup> This action depends on your [layout direction](@/guides/internationalization/layout-direction/layout-direction.md).<br>
<sup>**</sup> In case of multiple selection layers, only the last selection layer gets extended.

## Related API reference

**Configuration options**

<div class="boxes-list">

- [autoWrapCol](@/api/options.md#autowrapcol)
- [autoWrapRow](@/api/options.md#autowraprow)
- [fragmentSelection](@/api/options.md#fragmentselection)
- [disableVisualSelection](@/api/options.md#disablevisualselection)
- [dragToScroll](@/api/options.md#dragtoscroll)
- [moveCells](@/api/options.md#movecells)
- [selectionHandles](@/api/options.md#selectionhandles)
- [selectionMode](@/api/options.md#selectionmode)
- [outsideClickDeselects](@/api/options.md#outsideclickdeselects)

</div>

**Core methods**

<div class="boxes-list">

- [deselectCell()](@/api/core.md#deselectcell)
- [getSelected()](@/api/core.md#getselected)
- [getSelectedLast()](@/api/core.md#getselectedlast)
- [getSelectedRange()](@/api/core.md#getselectedrange)
- [getSelectedRangeLast()](@/api/core.md#getselectedrangelast)
- [selectAll()](@/api/core.md#selectall)
- [selectCell()](@/api/core.md#selectcell)
- [selectCells()](@/api/core.md#selectcells)
- [selectColumns()](@/api/core.md#selectcolumns)
- [selectRows()](@/api/core.md#selectrows)

</div>

**Hooks**

<div class="boxes-list">

- [afterMoveCells](@/api/hooks.md#aftermovecells)
- [afterDeselect](@/api/hooks.md#afterdeselect)
- [afterDrawSelection](@/api/hooks.md#afterdrawselection)
- [afterModifyTransformEnd](@/api/hooks.md#aftermodifytransformend)
- [afterModifyTransformStart](@/api/hooks.md#aftermodifytransformstart)
- [afterSelection](@/api/hooks.md#afterselection)
- [afterSelectionByProp](@/api/hooks.md#afterselectionbyprop)
- [afterSelectionEnd](@/api/hooks.md#afterselectionend)
- [afterSelectionEndByProp](@/api/hooks.md#afterselectionendbyprop)
- [beforeMoveCells](@/api/hooks.md#beforemovecells)
- [afterOnSelectionHandleMouseDown](@/api/hooks.md#afteronselectionhandlemousedown)
- [modifyTransformStart](@/api/hooks.md#modifytransformstart)

</div>

**Plugins**

<div class="boxes-list">

- [DragToScroll](@/api/dragToScroll.md)

</div>

Microsoft and Excel are registered trademarks of Microsoft Corporation. Google Sheets is a trademark of Google LLC.
