---
type: how-to
title: Comments
metaTitle: Comments | Handsontable DataGrid for JavaScript
description: Add a comment (a note) to a cell, using the context menu, just like in Excel. Edit and delete comments. Make comments read-only.
permalink: /comments
canonicalUrl: /comments
tags:
  - notes
react:
  metaTitle: Comments | Handsontable DataGrid for React
angular:
  metaTitle: Comments | Handsontable DataGrid for Angular
vue:
  metaTitle: Comments | Handsontable DataGrid for Vue
searchCategory: Guides
category: Cell features
---
Add a comment (a note) to a cell, using the context menu, just like in Excel. Edit and delete comments. Make comments read-only.

[[toc]]

The Comments plugin lets users attach text notes to individual cells. Use it when reviewers need to annotate data without changing cell values.

The plugin shows and edits a comment in a text field, so it doesn't parse the comment as HTML. If you use the comment text elsewhere, for example in your own interface, escape or sanitize it first.

For a plain-text note that users can't edit, use a [read-only comment](#make-a-comment-read-only). For a native hover hint, see [Add a tooltip to a cell](@/guides/cell-functions/cell-renderer/cell-renderer.md#add-a-tooltip-to-a-cell).

## Enable the plugin

Set the [`comments`](@/api/options.md#comments) configuration option to `true` to enable the feature and add all the needed context menu items. For example:

::: only-for javascript

```js
const hot = new Handsontable(container, {
  data: [
    ['Update API docs', 'Ana García', 'In progress'],
    ['Deploy hotfix', 'James Okafor', 'Blocked'],
  ],
  comments: true,
  autoWrapRow: true,
  autoWrapCol: true
});
```

:::

::: only-for react

```jsx
<HotTable
  data={[
    ['Update API docs', 'Ana García', 'In progress'],
    ['Deploy hotfix', 'James Okafor', 'Blocked'],
  ]}
  comments={true}
/>
```

:::

::: only-for angular

```ts
data = [
  ["Update API docs", "Ana García", "In progress"],
  ["Deploy hotfix", "James Okafor", "Blocked"],
];
settings = {
  comments: true,
};
```

```html
<hot-table [data]="data" [settings]="settings" />
```

:::

::: only-for vue

```js
const hotSettings = {
  data: [
    ['Update API docs', 'Ana García', 'In progress'],
    ['Deploy hotfix', 'James Okafor', 'Blocked'],
  ],
  comments: true,
  autoWrapRow: true,
  autoWrapCol: true,
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
};
```

:::

## Add comments via the context menu

After you've enabled the plugin, the [Context Menu](@/guides/accessories-and-menus/context-menu/context-menu.md) gains a few new items:

- Add/Edit comment
- Delete comment
- Read-only comment

## Show comments from the keyboard

When you move to a cell with a comment with the keyboard, the comment opens next to the cell at once, read only. A click on the cell opens it after the same delay as a hover ([`displayDelay`](@/api/options.md#comments)), and selecting the cell with [`selectCell()`](@/api/core.md#selectcell) opens no comment. When you scroll the page, the comment moves with its cell. It closes when you select another cell, and hides while you edit the cell's value. Press <kbd>**Escape**</kbd> to hide it until you select another cell. To edit the comment, press <kbd>**Ctrl**</kbd>+<kbd>**Alt**</kbd>+<kbd>**M**</kbd> or select **Edit comment** in the context menu.

When a cell has both a validation error message and a comment, the comment shows under the error message, and the two open and close together. The two never overlap: in a short window the comment gets smaller first, down to two lines, and its text scrolls; only then does the error message get smaller, down to its title and two lines, and its message scrolls under the title. In a window too short for even that, both keep their smallest size, and the window cuts off the bottom of the comment. When you scroll, a comment opened from the keyboard scrolls with its cell and slides under the headers and frozen rows or columns, as the cell does. When the cell leaves the grid's view, the popups hide, and they come back with the cell while it stays selected, whatever the mouse pointer does. When you hide the cell's row or column, the error message closes and the comment moves to the nearest visible cell before it, or to the first visible cell when none is before it; when the cell shows again, both come back while the cell stays selected. A click on another cell closes both, and both hide while you edit the cell's value. While a comment is shown, a screen reader reads it together with its cell, after the cell's error message.

## Set up pre-set comments

You can also pre-define comments for your table. Comments are stored in the table's/column's/cell's metadata object and you can declare as any value of the respective type. For example:

::: only-for javascript

```js
cell: [
  { row: 1, col: 1, comment: { value: 'Hello world!' } }
]
```

:::

::: only-for react

```jsx
cell={[
  { row: 1, col: 1, comment: { value: 'Hello world!' } }
]}
```

:::

::: only-for angular

```ts
settings = {
  cell: [{ row: 1, col: 1, comment: { value: "Hello world!" } }],
};
```

:::

::: only-for vue

```js
const hotSettings = {
  cell: [
    { row: 1, col: 1, comment: { value: 'Hello world!' } },
  ],
};
```

:::

In this example, the comment "Hello world!" is added to the cell at `(1,1)`.

## Basic example

::: only-for javascript

::: example #example1 --js 1 --ts 2

@[code](@/content/guides/cell-features/comments/javascript/example1.js)
@[code](@/content/guides/cell-features/comments/javascript/example1.ts)

:::

:::

::: only-for react

::: example #example1 :react --js 1 --ts 2

@[code](@/content/guides/cell-features/comments/react/example1.jsx)
@[code](@/content/guides/cell-features/comments/react/example1.tsx)

:::

:::

::: only-for angular

::: example #example1 :angular --ts 1 --html 2

@[code](@/content/guides/cell-features/comments/angular/example1.ts)
@[code](@/content/guides/cell-features/comments/angular/example1.html)

:::

:::

::: only-for vue

::: example #example1 :vue3

@[code](@/content/guides/cell-features/comments/vue/example1.vue)

:::

:::

## Make a comment read-only

By default, all comments are editable. To change this, set the [`readOnly`](@/api/options.md#readonly) configuration option to `true` when adding a comment. This example makes the "Hydrogen" comment attached to a cell read-only, whereas the "Helium" comment attached to another cell is editable.

::: only-for javascript

::: example #example2 --js 1 --ts 2

@[code](@/content/guides/cell-features/comments/javascript/example2.js)
@[code](@/content/guides/cell-features/comments/javascript/example2.ts)

:::

:::

::: only-for react

::: example #example2 :react --js 1 --ts 2

@[code](@/content/guides/cell-features/comments/react/example2.jsx)
@[code](@/content/guides/cell-features/comments/react/example2.tsx)

:::

:::

::: only-for angular

::: example #example2 :angular --ts 1 --html 2

@[code](@/content/guides/cell-features/comments/angular/example2.ts)
@[code](@/content/guides/cell-features/comments/angular/example2.html)

:::

:::

::: only-for vue

::: example #example2 :vue3

@[code](@/content/guides/cell-features/comments/vue/example2.vue)

:::

:::

## Set a comment box's size

To set the width and height of a comment box, use the [`style`](@/api/options.md#comments) parameter.

Without `style`, a comment box is 240 pixels wide and 88 pixels tall. The box of a comment on a merged cell that spans more than one row takes the height of the merged range instead. A size you set, or one the user drags, takes precedence.

Users can also resize a comment box without dragging its corner:

- Click the corner of the box, then click the grid. The corner of the box moves to the point you click. Press <kbd>**Escape**</kbd> to cancel.
- While the box has the focus, press <kbd>**Ctrl**</kbd>/<kbd>⌘</kbd>+<kbd>**Alt**</kbd>+<kbd>**R**</kbd>. The arrow keys change the width and the height by 10 pixels, or by 1 pixel with <kbd>**Shift**</kbd>. <kbd>**Enter**</kbd> keeps the size and <kbd>**Escape**</kbd> puts the old size back, and neither closes the box.

::: only-for javascript

::: example #example3 --js 1 --ts 2

@[code](@/content/guides/cell-features/comments/javascript/example3.js)
@[code](@/content/guides/cell-features/comments/javascript/example3.ts)

:::

:::

::: only-for react

::: example #example3 :react --js 1 --ts 2

@[code](@/content/guides/cell-features/comments/react/example3.jsx)
@[code](@/content/guides/cell-features/comments/react/example3.tsx)

:::

:::

::: only-for angular

::: example #example3 :angular --ts 1 --html 2

@[code](@/content/guides/cell-features/comments/angular/example3.ts)
@[code](@/content/guides/cell-features/comments/angular/example3.html)

:::

:::

::: only-for vue

::: example #example3 :vue3

@[code](@/content/guides/cell-features/comments/vue/example3.vue)

:::

:::

## Set a delay for displaying comments

To display comments after a pre-configured time delay, use the [`displayDelay`](@/api/options.md#comments) parameter. On a cell that also has a validation error message, the error message waits for the same delay, so both open together.

::: only-for javascript

::: example #example4 --js 1 --ts 2

@[code](@/content/guides/cell-features/comments/javascript/example4.js)
@[code](@/content/guides/cell-features/comments/javascript/example4.ts)

:::

:::

::: only-for react

::: example #example4 :react --js 1 --ts 2

@[code](@/content/guides/cell-features/comments/react/example4.jsx)
@[code](@/content/guides/cell-features/comments/react/example4.tsx)

:::

:::

::: only-for angular

::: example #example4 :angular --ts 1 --html 2

@[code](@/content/guides/cell-features/comments/angular/example4.ts)
@[code](@/content/guides/cell-features/comments/angular/example4.html)

:::

:::

::: only-for vue

::: example #example4 :vue3

@[code](@/content/guides/cell-features/comments/vue/example4.vue)

:::

:::

## Flag invalid cells with a comment

Combine comments with validation to explain data-entry errors. This example adds a comment to a cell when it fails validation and removes the comment once the value is valid. The [`afterValidate`](@/api/hooks.md#aftervalidate) hook drives the change, and [`setCommentAtCell()`](@/api/comments.md#setcommentatcell) writes the message. The grid validates on load, so the **Mechanical keyboard** row starts with an invalid stock value and shows its comment right away. Edit any **Stock** cell and enter a negative number or text to flag it, or enter a valid whole number to clear the flag.

::: only-for javascript

::: example #example5 --js 1 --ts 2

@[code](@/content/guides/cell-features/comments/javascript/example5.js)
@[code](@/content/guides/cell-features/comments/javascript/example5.ts)

:::

:::

::: only-for react

::: example #example5 :react --js 1 --ts 2

@[code](@/content/guides/cell-features/comments/react/example5.jsx)
@[code](@/content/guides/cell-features/comments/react/example5.tsx)

:::

:::

::: only-for angular

::: example #example5 :angular --ts 1 --html 2

@[code](@/content/guides/cell-features/comments/angular/example5.ts)
@[code](@/content/guides/cell-features/comments/angular/example5.html)

:::

:::

::: only-for vue

::: example #example5 :vue3

@[code](@/content/guides/cell-features/comments/vue/example5.vue)

:::

:::

## Read all comments programmatically

To collect every comment in the grid, loop through the rows and read each cell's metadata with [`getCellMetaAtRow()`](@/api/core.md#getcellmetaatrow). Each returned cell-meta object stores its comment under the `comment` key. Click **List all comments** to print all comments below the grid.

::: only-for javascript

::: example #example6 --html 1 --js 2 --ts 3

@[code](@/content/guides/cell-features/comments/javascript/example6.html)
@[code](@/content/guides/cell-features/comments/javascript/example6.js)
@[code](@/content/guides/cell-features/comments/javascript/example6.ts)

:::

:::

::: only-for react

::: example #example6 :react --js 1 --ts 2

@[code](@/content/guides/cell-features/comments/react/example6.jsx)
@[code](@/content/guides/cell-features/comments/react/example6.tsx)

:::

:::

::: only-for angular

::: example #example6 :angular --ts 1 --html 2

@[code](@/content/guides/cell-features/comments/angular/example6.ts)
@[code](@/content/guides/cell-features/comments/angular/example6.html)

:::

:::

::: only-for vue

::: example #example6 :vue3

@[code](@/content/guides/cell-features/comments/vue/example6.vue)

:::

:::

## Result

Cells with comments display a small indicator in the corner. Users can view, edit, or delete comments through the context menu, and pre-configured comments appear when the table loads.

## Related keyboard shortcuts

| Windows                                                 | macOS                                                      | Action                                  |  Excel  | Sheets  |
| ------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------- | :-----: | :-----: |
| <kbd>**Ctrl**</kbd>+<kbd>**Alt**</kbd>+<kbd>**M**</kbd> | <kbd>⌃</kbd>+<kbd>⌥</kbd>+<kbd>**M**</kbd> | Add or edit a comment                   | &cross; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Alt**</kbd>+<kbd>**R**</kbd> | <kbd>⌘</kbd>+<kbd>⌥</kbd>+<kbd>**R**</kbd> | Resize the comment box with the arrow keys | &cross; | &cross; |
| <kbd>**Ctrl**</kbd>+<kbd>**Enter**</kbd>                | <kbd>⌘</kbd>+<kbd>**Enter**</kbd>                    | Save and exit the current comment, and return the focus to the cell | &cross; | &check; |
| <kbd>**Escape**</kbd>                                   | <kbd>**Escape**</kbd>                                      | Exit the current comment without saving and return the focus to the cell. Also hides a comment shown on hover, wherever the focus is, and a comment the cell selection opened. The page still receives the key | &cross; | &cross; |

## Related API reference

**Configuration options**

<div class="boxes-list">

- [commentedCellClassName](@/api/options.md#commentedcellclassname)
- [comments](@/api/options.md#comments)

</div>

**Hooks**

<div class="boxes-list">

- [afterRemoveCellMeta](@/api/hooks.md#afterremovecellmeta)
- [afterSetCellMeta](@/api/hooks.md#aftersetcellmeta)
- [beforeRemoveCellMeta](@/api/hooks.md#beforeremovecellmeta)
- [beforeSetCellMeta](@/api/hooks.md#beforesetcellmeta)

</div>

**Plugins**

<div class="boxes-list">

- [Comments](@/api/comments.md)

</div>
