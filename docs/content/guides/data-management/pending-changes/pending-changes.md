---
type: how-to
title: Pending changes
metaTitle: Pending changes | Handsontable DataGrid for JavaScript
description: Hold edits, new rows, and removed rows as pending changes in Handsontable DataGrid, review them, and save or discard them all at once.
permalink: /pending-changes
canonicalUrl: /pending-changes
tags:
  - pending changes
  - batch editing
  - save
  - discard
  - unsaved changes
  - commit
react:
  metaTitle: Pending changes | Handsontable DataGrid for React
angular:
  metaTitle: Pending changes | Handsontable DataGrid for Angular
vue:
  metaTitle: Pending changes | Handsontable DataGrid for Vue
searchCategory: Guides
category: Data management
menuTag: new
addedIn: "20.0.0"
---

Hold edits as pending changes, review what changed, and save or discard everything at once.

[[toc]]

## Overview

With the [`PendingChanges`](@/api/pendingChanges.md) plugin, Handsontable DataGrid shows each edit right away, but your data changes only when you commit. Until then, the edits are pending: the user can review them, and you can save them all at once or throw them away. This is what other data grids call batch editing.

While changes are pending:

- The grid shows the new values, and your data array keeps the saved ones.
- The [`afterChange`](@/api/hooks.md#afterchange) hook waits. It fires once on commit, with every change and the source `'pendingChanges.commit'`, and never on discard. It fires before the commit filters and sorts the rows again, so it also names a row that the commit then filters out.
- [`beforeChange`](@/api/hooks.md#beforechange) and validators run on every edit, as usual, so you can still reject a single edit.
- Rows and columns that the user inserts or removes are part of the pending changes too.
- With `showImpact: true`, the cells that follow from a change (formulas and computed columns) show what the change does to them.

The plugin stays off, with a warning, while the [`dataProvider`](@/api/options.md#dataprovider) option is set. To save to a server, call your own API in the [`afterCommitChanges`](@/api/hooks.md#aftercommitchanges) hook instead (see [Server-side data](@/guides/getting-started/server-side-data/server-side-data.md)).


## Enable pending changes

Set the [`pendingChanges`](@/api/options.md#pendingchanges) option to `true`:

::: only-for javascript

```js
const hot = new Handsontable(container, {
  data,
  pendingChanges: true,
});
```

:::

::: only-for react

```jsx
<HotTable
  data={data}
  pendingChanges={true}
/>
```

:::

::: only-for angular

```ts
gridSettings: GridSettings = {
  pendingChanges: true,
};
```

```html
<hot-table [data]="data" [settings]="gridSettings"></hot-table>
```

:::

::: only-for vue

```vue
<HotTable :data="data" :pendingChanges="true" />
```

:::

To configure the plugin, pass an object instead. A key you leave out keeps its default.

| Option | Default | What it does |
| --- | --- | --- |
| `autoStart` | `true` | `true`: every edit is pending from the start. `false`: edits are pending only after you call [`start()`](@/api/pendingChanges.md#start). |
| `showPrevious` | `false` | `true`: a changed cell shows its saved value, crossed out, before the new one. See [Show the previous value](#show-the-previous-value). |
| `showImpact` | `false` | `true`: a cell whose value follows from a pending change shows what the change does to it. See [Show the impact of a change](#show-the-impact-of-a-change). |
| `reapplyViewOnCommit` | `true` | `true`: a commit filters and sorts the rows again, where it is needed. `false`: the rows stay where they are. See [Sort and filter with pending changes](#sort-and-filter-with-pending-changes). |
| `removed` | `'strike'` | How a row or column removed during a session looks until the commit: `'strike'` (struck through) or `'hide'` (hidden). |
| `blockCommitOnInvalid` | `true` | `true`: a commit is refused while a pending cell is invalid. See [Validate before saving](#validate-before-saving). |

```js
pendingChanges: {
  autoStart: false,
  showPrevious: true,
  removed: 'hide',
},
```

A session is the time between the first pending change and the next commit or discard. With `autoStart: true`, a new session opens right after each commit and discard, so every edit is pending. With `autoStart: false`, edits go straight to your data until you call `start()`, and [`isActive()`](@/api/pendingChanges.md#isactive) tells you whether a session is open.

When you change the option with [`updateSettings()`](@/api/core.md#updatesettings), an object merges into the current settings, and `pendingChanges: true` brings every key back to its default. Only `pendingChanges: false` drops the pending changes.

## Save and discard changes

Get the plugin instance with [`getPlugin('pendingChanges')`](@/api/core.md#getplugin), then:

- Call [`commit()`](@/api/pendingChanges.md#commit) to write every pending change to your data. It returns `true` when the data changed.
- Call [`discard()`](@/api/pendingChanges.md#discard) to throw every pending change away. It returns `true` when there was something to discard.
- Call [`hasChanges()`](@/api/pendingChanges.md#haschanges) to check whether anything is pending.

A commit saves an open editor first, as <kbd>Enter</kbd> does. A discard closes it without saving.

Both methods return `false`, and change nothing, while an edit still waits for its validator. For a **Save** button, call [`commitAsync()`](@/api/pendingChanges.md#commitasync) instead, which waits for the validators and then commits. See [Validate before saving](#validate-before-saving).

The plugin fires six hooks:

| Hook | When it fires | Cancel by returning `false` |
| --- | --- | --- |
| [`afterStartChanges`](@/api/hooks.md#afterstartchanges) | The first change of a session becomes pending. | No |
| [`afterUpdateChanges`](@/api/hooks.md#afterupdatechanges) | Once per action that changed what is pending. | No |
| [`beforeCommitChanges`](@/api/hooks.md#beforecommitchanges) | Before a commit writes your data. | Yes |
| [`afterCommitChanges`](@/api/hooks.md#aftercommitchanges) | After a commit wrote your data and fired `afterChange`. | No |
| [`beforeDiscardChanges`](@/api/hooks.md#beforediscardchanges) | Before a discard throws the changes away. | Yes |
| [`afterDiscardChanges`](@/api/hooks.md#afterdiscardchanges) | After a discard. | No |

Each of the four commit and discard hooks gets the change set that [`getChanges()`](@/api/pendingChanges.md#getchanges) returns. The best place to send the changes to your server is `afterCommitChanges`.

Use `beforeCommitChanges` to decide whether the commit goes ahead, not to change what is pending. A `commit()` or a `discard()` called from that hook does nothing, logs a warning, and returns `false`. If a listener changes the pending changes another way, for example by writing a cell, the commit is checked again: it carries what is pending after the listeners, and it returns `false` when nothing is left, when a change waits for its validator, or when a pending cell is invalid.

### Revert single cells

To take back the change of one cell and keep the rest pending, right-click the cell and choose **Revert change**. With several cells selected, the item reads **Revert changes** and reverts every changed cell of the selection. The item shows only while the selection touches a changed cell. In code, call [`discardCells()`](@/api/pendingChanges.md#discardcells) with the cells as `getChanges().cells` lists them, by physical row and column property:

```js
const pendingChanges = hot.getPlugin('pendingChanges');

// revert every pending change of the `price` column
pendingChanges.discardCells(
  pendingChanges.getChanges().cells.filter(({ prop }) => prop === 'price')
);
```

A reverted cell shows its saved value again. Your data is not written, so `afterChange` does not fire, and each call is one undo step: <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>Z</kbd> makes the values pending again. A cell of a row or column inserted or removed during the session is part of that row or column, so `discardCells()` skips it: use `discard()`, a removal, or **Restore row**.

### Show how many changes are unsaved

`afterUpdateChanges` fires once for every action that changed what is pending: an edit, a value typed back to its saved value, a reverted cell, an undo or a redo, an inserted, removed, or restored row or column, a server update, a commit, a discard, and a session that ends because the data was replaced or the plugin was turned off. A paste of many cells, or the edits of one [`batch()`](@/api/core.md#batch), fire it once. It never fires while the pending changes stay the same, so use it to keep a **Save** button and an "N unsaved changes" label up to date.

The hook fires synchronously, at the end of the action, after the action is recorded for undo. A listener that edits a cell or calls `commit()` adds an undo step of its own, after the action's step.

The hook gets counts, not the changes, because building the change set on every edit is slow on a large session:

| Key | What it holds |
| --- | --- |
| `hasChanges` | What [`hasChanges()`](@/api/pendingChanges.md#haschanges) returns. |
| `total` | The changes a commit would save: the changed cells plus the inserted and removed rows and columns. |
| `cells`, `insertedCells`, `insertedRows`, `removedRows`, `insertedColumns`, `removedColumns` | The length of each list of `getChanges()`. |

To read the changes themselves, call `getChanges()`. A cell whose value only becomes valid or invalid does not fire the hook.

In the following example, edit a few cells, then click **Save** or **Discard**. An `afterUpdateChanges` listener enables the buttons only while something is pending, and counts the unsaved changes.

::: only-for javascript

::: example #example1 --html 1 --js 2 --ts 3

@[code](@/content/guides/data-management/pending-changes/javascript/example1.html)
@[code](@/content/guides/data-management/pending-changes/javascript/example1.js)
@[code](@/content/guides/data-management/pending-changes/javascript/example1.ts)

:::

:::

::: only-for react

::: example #example1 :react --tsx 1 --jsx 2

@[code](@/content/guides/data-management/pending-changes/react/example1.tsx)
@[code](@/content/guides/data-management/pending-changes/react/example1.jsx)

:::

The `data` array is declared outside the component. The wrapper passes `data` to the grid on every render, and a different array ends the session: a `data` array built during render would discard the pending changes on each render. Keep it in a constant, `useState`, or `useMemo`.

:::

::: only-for angular

::: example #example1 :angular --ts 1 --html 2

@[code](@/content/guides/data-management/pending-changes/angular/example1.ts)
@[code](@/content/guides/data-management/pending-changes/angular/example1.html)

:::

The hooks write template-bound state outside an Angular event, so the component calls `markForCheck()` after each write. Keep the array you bind to `[data]` the same: a different array ends the session.

:::

::: only-for vue

::: example #example1 :vue3

@[code](@/content/guides/data-management/pending-changes/vue/example1.vue)

:::

Keep the `data` array in a `ref()` or a constant. A different array ends the session, and an array built in the template is new on every render.

:::

## Read the pending changes

To read what is pending, use these methods:

| Method | Returns |
| --- | --- |
| [`hasChanges()`](@/api/pendingChanges.md#haschanges) | `true` when anything is pending. |
| [`isCellChanged(row, column)`](@/api/pendingChanges.md#iscellchanged) | `true` when the cell holds a pending value. Takes visual indexes. |
| [`getCommittedDataAtCell(row, column)`](@/api/pendingChanges.md#getcommitteddataatcell) | The saved value of a cell, whatever is pending. Takes visual indexes. |
| [`getChanges()`](@/api/pendingChanges.md#getchanges) | Every pending change, as an object described below. |
| [`hasChangesOnAnySheet()`](@/api/pendingChanges.md#haschangesonanysheet) | `true` when anything is pending on any sheet of the [sheets bar](#use-the-sheets-bar). |

`getChanges()` returns a copy of the pending changes:

| Key | Type | What it holds |
| --- | --- | --- |
| `cells` | `object[]` | One entry per changed cell of a row and column that existed before the session: `physicalRow`, `prop`, `oldValue`, `newValue`, and `valid`. |
| `insertedCells` | `object[]` | The values entered into the rows and columns inserted during the session, in the same shape. |
| `insertedRows` | `number[]` | The rows inserted during the session. |
| `removedRows` | `number[]` | The rows removed during the session. |
| `insertedColumns` | `number[]` | The columns inserted during the session. |
| `removedColumns` | `number[]` | The columns removed during the session. |
| `affected` | `object[]` | With `showImpact: true`, the cells whose value follows from the pending changes and differs from the saved one: `physicalRow`, `prop`, `oldValue`, and `newValue`. Always present, and empty with `showImpact: false`. See [Show the impact of a change](#show-the-impact-of-a-change). |
| `insertedRowIds` | `Array` | With the [`rowId`](@/api/options.md#rowid) option, the ids of `insertedRows`, in the same order. |
| `removedRowIds` | `Array` | With the [`rowId`](@/api/options.md#rowid) option, the ids of `removedRows`, in the same order. |

`cells` means "update an existing record", and `insertedRows` with `insertedCells` means "create a record". A cell that the user types back to its saved value drops out of `cells`.

The spare rows that [`minSpareRows`](@/api/options.md#minsparerows) and [`minRows`](@/api/options.md#minrows) add are not inserted rows: the grid creates them itself, and they are already in your data array. A value typed into one is listed in `cells`, with an `oldValue` of `null` and, with the `rowId` option, a `rowId` of `null`. If your server creates a record per row, treat a `cells` entry whose row has no id yet as "create a record".

### Name the rows by their ids

A physical row index names a row in your data array. To name a record on a server, set the [`rowId`](@/api/options.md#rowid) option. Every entry of `cells` and `insertedCells` then has a `rowId`, and `removedRowIds` and `insertedRowIds` list the ids of the removed and the inserted rows. Without the option, the change set has none of these keys.

```js
const { cells, removedRowIds } = hot.getPlugin('pendingChanges').getChanges();

// one update per record: { id, changes: { [prop]: newValue } }
const updates = Object.values(cells.reduce((byId, { rowId, prop, newValue }) => {
  byId[rowId] = byId[rowId] ?? { id: rowId, changes: {} };
  byId[rowId].changes[prop] = newValue;

  return byId;
}, {}));
```

The id is read from the saved data. An inserted row has the id `null` until the commit, also when the user already typed its key.

### What the data methods return

While changes are pending, the methods that read the grid return what the grid shows, pending values included: [`getData()`](@/api/core.md#getdata), [`getDataAtCell()`](@/api/core.md#getdataatcell), [`getSourceData()`](@/api/core.md#getsourcedata), [`getSourceDataAtCell()`](@/api/core.md#getsourcedataatcell), and [`getCopyableData()`](@/api/core.md#getcopyabledata). So do copy and cut, the Search plugin, and a file export. A row marked for removal is read and exported like any other row until the commit.

To read the saved values, read your `data` array, or call `getCommittedDataAtCell()`. Don't save the result of `getSourceData()` as the saved state before a commit.

One exception: a column whose [`data`](@/api/options.md#data) option is a function has no property name. When your rows are objects, `getSourceData()` and `getSourceDataAtRow()` return such a row without the pending value of that column. Read it with `getSourceDataAtCell()` or `getDataAtCell()`.

With the sheets bar, [`getSheetData()`](@/api/sheetsBar.md#getsheetdata) returns a sheet's data array, so it returns the saved values, with the rows inserted during that sheet's session in it.

Every row and column index in the change set is a physical index, and it names the row or column as it is before the commit. A sort or a filter doesn't change it. To find where a row is on screen, use [`toVisualRow()`](@/api/core.md#tovisualrow). For more on the two kinds of indexes, see [Row and column indexes](@/guides/getting-started/understanding-data-and-indexes/understanding-data-and-indexes.md).

## Show the previous value

With `showPrevious: true`, a changed cell shows its saved value, crossed out, before the new value. When the cell is too narrow, the saved value is shortened first, and the new value stays whole. When the saved value reads the same as the new one in the cell's format (`1.001` and `1.004` with two decimal places), the cell shows the highlight only.

The saved value is shown in cells of the `text`, `numeric`, `date`, `time`, `intl-date`, `intl-time`, and `intl-datetime` types. Other cells, such as checkbox, dropdown, password, and cells with a custom renderer, get the highlight only.

In the following example, two cells are already changed. Edit a few more, then click **Show changes** to list what [`getChanges()`](@/api/pendingChanges.md#getchanges) returns.

::: only-for javascript

::: example #example2 --html 1 --js 2 --ts 3

@[code](@/content/guides/data-management/pending-changes/javascript/example2.html)
@[code](@/content/guides/data-management/pending-changes/javascript/example2.js)
@[code](@/content/guides/data-management/pending-changes/javascript/example2.ts)

:::

:::

::: only-for react

::: example #example2 :react --tsx 1 --jsx 2

@[code](@/content/guides/data-management/pending-changes/react/example2.tsx)
@[code](@/content/guides/data-management/pending-changes/react/example2.jsx)

:::

:::

::: only-for angular

::: example #example2 :angular --ts 1 --html 2

@[code](@/content/guides/data-management/pending-changes/angular/example2.ts)
@[code](@/content/guides/data-management/pending-changes/angular/example2.html)

:::

:::

::: only-for vue

::: example #example2 :vue3

@[code](@/content/guides/data-management/pending-changes/vue/example2.vue)

:::

:::

## Show the impact of a change

With `showImpact: true`, a cell whose value follows from a pending change shows what the change does to it, before the user saves:

- A number shows the difference before its new value, with an arrow, so the new value stays in line with the unchanged values of the column: `↑ $200.00` or `↓ $60.00`, in the cell's own number format. A difference that the format rounds to zero shows the saved value, crossed out, instead.
- Any other value shows its saved value, crossed out, before the new one.
- Every such cell gets the class `htPendingImpact`, with no background, so it reads differently from a cell the user changed.

Two kinds of cell follow from a pending change:

- A formula cell that depends, directly or through other formulas, on a changed cell. This needs the [`Formulas`](@/api/formulas.md) plugin.
- A cell of a column that declares the columns its values are computed from with the [`dependsOn`](@/api/options.md#dependson) option, in a row where one of those cells is changed. Use it for a column whose values come from a [`valueGetter`](@/api/options.md#valuegetter) or a renderer.

```js
columns: [
  { data: 'quantity', type: 'numeric' },
  { data: 'price', type: 'numeric' },
  {
    data: 'total',
    type: 'numeric',
    readOnly: true,
    // the total follows the quantity and the price of its row
    dependsOn: ['quantity', 'price'],
    valueGetter: (value, row, column, cellMeta) => (
      cellMeta.instance.getDataAtRowProp(row, 'quantity') * cellMeta.instance.getDataAtRowProp(row, 'price')
    ),
  },
],
```

Each `dependsOn` entry is a column's `data` property, of the same row: a string, or a number. A number names the column whose `data` is that number, such as `{ data: 2 }`. With rows as arrays and no `columns` option, a column's `data` property is its index, so a number names the column at that index. An entry that names no column, or the column itself, is ignored with one warning.

Set `dependsOn` on the columns that need it. Like any column option, a `dependsOn` set for the whole grid applies to every column.

[`getChanges()`](@/api/pendingChanges.md#getchanges)`.affected` lists those cells, by physical row and then by column, with the value each had before the changes and the value it shows now. They are reported, never written: a commit writes the values the user changed, and the affected cells recalculate by themselves. The commit and discard hooks get `affected` with the rest of the change set.

In the following example, the quantity of the first order is already changed. Its order value, the total, and its status show the impact. Change a quantity or a unit price, then save or discard.

::: only-for javascript

::: example #example5 --html 1 --js 2 --ts 3

@[code](@/content/guides/data-management/pending-changes/javascript/example5.html)
@[code](@/content/guides/data-management/pending-changes/javascript/example5.js)
@[code](@/content/guides/data-management/pending-changes/javascript/example5.ts)

:::

:::

::: only-for react

::: example #example5 :react --tsx 1 --jsx 2

@[code](@/content/guides/data-management/pending-changes/react/example5.tsx)
@[code](@/content/guides/data-management/pending-changes/react/example5.jsx)

:::

:::

::: only-for angular

::: example #example5 :angular --ts 1 --html 2

@[code](@/content/guides/data-management/pending-changes/angular/example5.ts)
@[code](@/content/guides/data-management/pending-changes/angular/example5.html)

:::

:::

::: only-for vue

::: example #example5 :vue3

@[code](@/content/guides/data-management/pending-changes/vue/example5.vue)

:::

:::

A cell that the user changed is never also shown as affected. With the [sheets bar](#use-the-sheets-bar), a formula on another sheet that reads a changed cell shows the impact when its sheet is shown, and `affected` lists the cells of the sheet shown. [`hasChanges()`](@/api/pendingChanges.md#haschanges) and `afterUpdateChanges` count the pending changes only, never the affected cells.

## Validate before saving

By default, a commit is refused while any pending cell is invalid: [`commit()`](@/api/pendingChanges.md#commit) returns `false`, nothing changes, and no hook fires. To find the invalid cells, read `valid` in [`getChanges()`](@/api/pendingChanges.md#getchanges)`.cells` and `insertedCells`. To commit invalid values anyway, set `blockCommitOnInvalid: false`.

A cell with a validator, which includes every `numeric` cell, reaches the pending changes when its validator answers, a moment after the edit. Until then:

- [`hasPendingValidations()`](@/api/pendingChanges.md#haspendingvalidations) returns `true`.
- `commit()` and [`discard()`](@/api/pendingChanges.md#discard) return `false` and change nothing, so that no part of an edit is left behind.
- [`commitAsync()`](@/api/pendingChanges.md#commitasync) waits for the validators, then commits. The promise resolves to `true` when the changes were saved, and to `false` when the commit was refused.

In the following example, type `0` into a **Unit price** cell, then click **Save**. The commit is refused until you fix the price.

::: only-for javascript

::: example #example3 --html 1 --js 2 --ts 3

@[code](@/content/guides/data-management/pending-changes/javascript/example3.html)
@[code](@/content/guides/data-management/pending-changes/javascript/example3.js)
@[code](@/content/guides/data-management/pending-changes/javascript/example3.ts)

:::

:::

::: only-for react

::: example #example3 :react --tsx 1 --jsx 2

@[code](@/content/guides/data-management/pending-changes/react/example3.tsx)
@[code](@/content/guides/data-management/pending-changes/react/example3.jsx)

:::

:::

::: only-for angular

::: example #example3 :angular --ts 1 --html 2

@[code](@/content/guides/data-management/pending-changes/angular/example3.ts)
@[code](@/content/guides/data-management/pending-changes/angular/example3.html)

:::

:::

::: only-for vue

::: example #example3 :vue3

@[code](@/content/guides/data-management/pending-changes/vue/example3.vue)

:::

:::

## Apply server updates during a session

A value can arrive from your server while the user is editing. To write it to your data right away, past the pending changes, use the change source `'pendingChanges.bypass'`:

```js
// a value your server pushed while the user edits
hot.setDataAtCell(row, column, serverValue, 'pendingChanges.bypass');
```

The write goes to your data at once and fires `afterChange` at once. When the user has a pending value in that cell:

- The grid keeps showing the user's value.
- The server value becomes the new saved value: a discard goes back to it, a commit replaces it with the user's value, and `getChanges()` reports it as `oldValue`.
- When the server value equals the user's value, the cell is no longer pending.

A bypass write is never an undo step. Inserting or removing rows with the `'pendingChanges.bypass'` source changes your data right away too.

## Sort and filter with pending changes

While changes are pending, sorting, filters, the **Filter by value** list, and [column summaries](@/guides/columns/column-summary/column-summary.md) read the saved values. An edited row keeps its place and stays visible until you commit. A column of formulas is the exception: see [Use formulas](#use-formulas). A row inserted during the session stays where the user put it, as it has no saved values to sort or filter by.

::: tip

A filter or a sort that you apply during a session also works on the saved values. It can hide a row whose new value passes the filter, and keep a row whose new value fails it.

:::

With `reapplyViewOnCommit: true` (the default), a commit filters, then sorts the rows again, once, and only where it's needed:

- It filters again when a committed cell is in a column with an applied filter condition.
- It sorts again when a committed cell is in a sorted column, or when it filtered again.

The selection stays on the same records, and the viewport and the focus stay where they are. When the selected record is hidden by the filter, the selection is cleared.

With `reapplyViewOnCommit: false`, the rows stay where they are after a commit, as after a plain edit.

## Add and remove rows and columns

Inserting and removing rows and columns, from the context menu or with [`alter()`](@/api/core.md#alter), is part of the session:

- A row or column inserted during a session is in the grid and in your data at once, and is marked as new. A discard removes it again.
- A row or column removed during a session stays in your data until the commit. It is marked: struck through with `removed: 'strike'`, or hidden with `removed: 'hide'`. Its cells are read-only.
- A commit removes the marked rows and columns. A discard removes the inserted ones and unmarks the rest.

To take back a removal before you commit, right-click a cell of the marked row or column and choose **Restore row** or **Restore column**. The items show only while the selection touches a marked row or column. In code, call [`restoreRows()`](@/api/pendingChanges.md#restorerows) or [`restoreColumns()`](@/api/pendingChanges.md#restorecolumns) with physical indexes, as `getChanges()` lists them:

```js
const pendingChanges = hot.getPlugin('pendingChanges');

// bring back every row marked for removal
pendingChanges.restoreRows(pendingChanges.getChanges().removedRows);
```

A restored row or column keeps the edits it held before it was removed, and each restore is one undo step. With `removed: 'hide'`, a marked row or column is hidden, so it can't be selected: restore it with `restoreRows()` or `restoreColumns()`. Undo (<kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>Z</kbd>) takes back the last removal too.

The row and column hooks fire at different times:

| Hooks | When they fire |
| --- | --- |
| [`afterCreateRow`](@/api/hooks.md#aftercreaterow), [`afterCreateCol`](@/api/hooks.md#aftercreatecol) | At once, when the row or column is inserted. |
| [`afterRemoveRow`](@/api/hooks.md#afterremoverow), [`afterRemoveCol`](@/api/hooks.md#afterremovecol) | On commit, when the marked rows and columns are removed. |

A removed row that a filter hides when you commit, or whose removal a [`beforeRemoveRow`](@/api/hooks.md#beforeremoverow) listener refuses then, stays in your data, still marked, and a warning is logged. Clear the filter and commit again, or restore the row.

In the following example, right-click a cell to insert or remove rows and columns, and right-click a removed one to restore it. Switch **Removed rows and columns** to see both looks, then click **Save** or **Discard**.

::: only-for javascript

::: example #example4 --html 1 --js 2 --ts 3

@[code](@/content/guides/data-management/pending-changes/javascript/example4.html)
@[code](@/content/guides/data-management/pending-changes/javascript/example4.js)
@[code](@/content/guides/data-management/pending-changes/javascript/example4.ts)

:::

:::

::: only-for react

::: example #example4 :react --tsx 1 --jsx 2

@[code](@/content/guides/data-management/pending-changes/react/example4.tsx)
@[code](@/content/guides/data-management/pending-changes/react/example4.jsx)

:::

:::

::: only-for angular

::: example #example4 :angular --ts 1 --html 2

@[code](@/content/guides/data-management/pending-changes/angular/example4.ts)
@[code](@/content/guides/data-management/pending-changes/angular/example4.html)

:::

:::

::: only-for vue

::: example #example4 :vue3

@[code](@/content/guides/data-management/pending-changes/vue/example4.vue)

:::

:::

## Undo and redo

With the [`UndoRedo`](@/api/undoRedo.md) plugin, undo and redo work with pending changes:

- Inside a session, each action is its own undo step. Undoing a pending edit takes the pending value back. Your data was never written, so `afterChange` does not fire.
- After a commit, <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>Z</kbd> undoes the whole save in one step: your data goes back to what it was before the session, with nothing pending. Changed cells get their saved values back, removed rows and columns come back, and inserted ones go. Redo commits again.
- A discard cannot be undone. It removes the session's undo steps.
- A write with the `'pendingChanges.bypass'` source is never an undo step.

Undoing or redoing a commit does not fire `beforeCommitChanges` or `afterCommitChanges`. It fires `afterChange` with the source `'UndoRedo.undo'` or `'UndoRedo.redo'`. If you save to a server in `afterCommitChanges`, save in [`afterUndo`](@/api/hooks.md#afterundo) and [`afterRedo`](@/api/hooks.md#afterredo) too.

Call `discard()` after an action has finished, for example from a button's click handler. Inside [`batch()`](@/api/core.md#batch) or a hook listener, it does nothing, logs a warning, and returns `false`.

## Use formulas

With the [`Formulas`](@/api/formulas.md) plugin, formulas recalculate from the pending values right away, so the user sees the effect of an edit before saving it. A discard puts the results back as they were, and a commit keeps them.

- Computed values are never pending changes. A formula cell whose result changed is not listed in `getChanges()`, and a commit writes the values the user typed, never a calculated result.
- A formula typed into a cell is a pending change like any other value: `getChanges()` reports its text, and a commit writes the text.
- A row or column removed during a session still counts in every formula until you commit.
- Other grids, sheets, and named expressions that share the formula engine see the pending values too, until you commit or discard them.

Sorting, filters, and column summaries read the saved values during a session, with one exception: in a column of formulas, they use the results calculated from the pending values. A sort or a filter applied before the edit does not run again while the user types, so rows keep their places. A commit sorts and filters again when a committed cell changes a formula in a sorted or filtered column. See [Formula calculation](@/guides/formulas/formula-calculation/formula-calculation.md).

## Use the sheets bar

With the [`SheetsBar`](@/api/sheetsBar.md) plugin, each sheet keeps its own pending changes. When the user switches to another sheet, the pending changes of the sheet they leave are kept, and come back when they return. Switching sheets never drops or saves them.

- [`commit()`](@/api/pendingChanges.md#commit), [`discard()`](@/api/pendingChanges.md#discard), [`getChanges()`](@/api/pendingChanges.md#getchanges), [`hasChanges()`](@/api/pendingChanges.md#haschanges), and the hooks act on the sheet shown.
- [`hasChangesOnAnySheet()`](@/api/pendingChanges.md#haschangesonanysheet) tells you whether any sheet holds pending changes, for example to warn the user before the page closes.
- A switch to a sheet with other pending changes fires `afterUpdateChanges`, with the counts of the sheet shown.
- With formulas, a sheet that isn't shown keeps its pending values in the formula engine, so formulas on other sheets read them until that sheet commits or discards.
- Switching sheets clears the undo history, as it always does. The pending changes stay.
- Removing a sheet drops its pending changes, with a warning. A duplicated sheet starts with a copy of the original's pending changes. `pendingChanges: false` drops the pending changes of every sheet.

```js
window.addEventListener('beforeunload', (event) => {
  if (hot.getPlugin('pendingChanges').hasChangesOnAnySheet()) {
    event.preventDefault();
  }
});
```

## Style pending cells

The plugin adds these classes:

| Class | Where |
| --- | --- |
| `htPendingCell` | A cell that holds a pending value. |
| `htPendingRow` | A cell of a row or column inserted during the session. |
| `htPendingRemoved` | A cell of a row or column marked for removal. |
| `htPendingMarker` | The bar at the start of a pending cell, or on the header of an inserted row or column. |
| `htPendingPrevious` | The crossed-out saved value, with `showPrevious: true` and in an affected cell that holds no number. |
| `htPendingImpact` | A cell whose value follows from a pending change, with `showImpact: true`. Its bar is `htPendingMarker htPendingMarkerImpact` (dotted). |
| `htPendingImpactDelta` | The difference shown before the new value of an affected number, with `htPendingImpactUp` or `htPendingImpactDown` to color a rise and a fall apart. |

The colors come from five theme tokens. The default colors may change before the feature's final release.

| Token | CSS variable | What it colors |
| --- | --- | --- |
| `pendingCellBackgroundColor` | `--ht-pending-cell-background-color` | The background of a pending cell and of an inserted row or column. |
| `pendingCellForegroundColor` | `--ht-pending-cell-foreground-color` | The text of a pending cell. |
| `pendingCellMarkerColor` | `--ht-pending-cell-marker-color` | The bar at the start of a pending cell, and on the header of an inserted row or column. |
| `pendingRemovedForegroundColor` | `--ht-pending-removed-foreground-color` | The text of a row or column marked for removal. |
| `pendingImpactForegroundColor` | `--ht-pending-impact-foreground-color` | The difference shown in an affected cell. One color for a rise and a fall. |

To change a color, set the variable on the element with your theme class:

```css
.ht-theme-main {
  --ht-pending-cell-background-color: #e8f1ff;
}
```

For more on tokens, see [Theme customization](@/guides/styling/theme-customization/theme-customization.md).

## Accessibility

The plugin does not rely on color alone:

- A changed cell is described as "unsaved change".
- With `showPrevious: true`, the cell's accessible name ends with "changed from" and the saved value.
- With `showImpact: true`, an affected cell is described as "affected by unsaved changes", and its accessible name ends with "increased by", "decreased by", or "changed from" and the value. The arrow is not read out.
- A cell of an inserted row or column is described as "new row" or "new column".
- A cell of a removed row or column is described as "marked for removal" and is read-only. **Restore row** and **Restore column** are ordinary context menu items, reached with the menu's own keys.
- **Revert change** is an ordinary context menu item, reached with the menu's own keys. A reverted cell is no longer described as "unsaved change".
- A commit announces how many changes were saved, a discard announces "Changes discarded", a revert announces how many changes were reverted, and a refused commit announces how many cells are invalid. The announcements are polite, and need the [`ariaTags`](@/api/options.md#ariatags) option (on by default).
- Besides the background, a pending cell shows a bar at its start, an affected cell a dotted bar, an inserted row or column a bar on its header, and a removed row its strike line. They are borders, so they stay in forced colors mode, where the browser drops the background.

The plugin adds no keyboard shortcuts. For more, see [Accessibility](@/guides/accessibility/accessibility/accessibility.md).

## Use with asynchronous values

A value the [AsyncValues](@/api/asyncValues.md) plugin resolves during a session is a pending change like a typed one. It appears in `getChanges()`, it is highlighted, and your data array keeps the saved value until the commit. That gives you a review step for values a server or an AI model proposes: the user reverts the ones to reject, with **Revert change** or `discardCells()`, and commits the rest.

- Editing a cell cancels the request that waits for it, and editing an input of a request (`dependsOn`) cancels that request, as without pending changes.
- A call with `undo: 'record'` records one undo step, and the undo takes the pending values back.
- `commit()`, `commitAsync()`, and `discard()` do not wait for a request and do not cancel it. A value that resolves later becomes a change of the next session. With `autoStart: false` and no session open, it is written to your data. Before you save, check [`countPending()`](@/api/asyncValues.md#countpending) of the AsyncValues plugin, or call its [`cancelAll()`](@/api/asyncValues.md#cancelall).
- A request also writes into a row marked for removal. The commit removes the row with the value.

## Conflicts

- The plugin does not work with [`nestedRows`](@/api/options.md#nestedrows). It stays disabled, with a warning, while that option is on.
- The plugin does not work with [`dataProvider`](@/api/options.md#dataprovider). It stays disabled, with a warning, while that option is set, and setting `dataProvider` later turns it off and drops the pending changes.
- Replacing the `data` array ends the session: [`updateData()`](@/api/core.md#updatedata) or `updateSettings({ data })` with a different array drops the pending changes, with a warning, and [`loadData()`](@/api/core.md#loaddata) drops them too. The same array passed again keeps them, unless its rows moved: if you splice rows off ahead of a changed row or reorder the array, the pending changes are dropped too, because they would land on other records. Replacing the row object of a changed row in place keeps them only when the [`rowId`](@/api/options.md#rowid) option reads the same id from the new object (a property name or a function); without such an id, Handsontable cannot tell the replaced record from another one, and drops them. If your app keeps its state immutable (for example, with Redux), keep one `data` array for the grid while changes are pending, and write the committed changes to your store in `afterCommitChanges`.
- A [`columns[].data`](@/api/options.md#data) function names its column by identity. If you pass `columns` again with new functions in the same order (a framework wrapper does on every render), the pending changes follow their columns. If the new functions come in another order, or a column is added or removed ahead of them, Handsontable cannot tell which function replaced which: reordered columns move a pending change to the column that took its place, with no warning. Commit or discard before you reorder such columns, or keep the same function instances.

## Known limitations

- There is no built-in bar that counts the unsaved changes. Build one with `afterUpdateChanges`, as in the first example.
- A filter or a sort applied during a session uses the saved values, except in a formula column. See [Sort and filter with pending changes](#sort-and-filter-with-pending-changes).
- `afterChange` names rows by their visual index, so it leaves out a committed change in a row that a filter already hides when you commit (for example, a filter applied after the edit). [`afterCommitChanges`](@/api/hooks.md#aftercommitchanges) gets every change, by physical row.
- A removed row that a filter hides when you commit stays in your data, marked for removal.
- When two columns read the same `data` property, a commit may not filter or sort again.
- [`getDataMapAtColumn()`](@/api/filters.md#getdatamapatcolumn) of the Filters plugin returns the saved values while changes are pending.
- A row inserted during a session has no saved values, so the **Filter by value** list counts its cells as blank cells. The row stays visible whatever you choose there, until the commit.
- With [`autoColumnSize`](@/api/options.md#autocolumnsize), the crossed-out saved value does not widen its column.
- Committing or discarding many scattered inserted or removed rows takes longer than removing them without the plugin. Contiguous rows are fast.
- [`removeSelectedRows()`](@/api/rowSelection.md#removeselectedrows) returns `true` when the rows were only marked for removal.
- A `'pendingChanges.bypass'` write cannot be undone, and an undo of the user's edit of that cell shows the server's value.
- With formulas, a grid that reads its data from a formula engine sheet, with no `data` option, is not supported: a settings update ends the session.
- With formulas, call `discard()` before `destroy()` when the formula engine is shared: otherwise the pending values stay in it.
- With formulas, a formula cell edited and then discarded while the rows are sorted or moved gets its original text back, which can then read other cells.
- With formulas, when the user changed a cell that holds a formula, its saved formula follows inserted and removed rows and columns, except while the rows or columns are sorted or moved: then a warning is logged, and a discard puts back the formula as it was before the change.
- With the sheets bar, `pendingChanges: false` leaves the inserted rows and columns of a sheet that isn't shown in its data.
- With the sheets bar, passing the `sheets` option again with `updateSettings()` rebuilds the workbook: the pending changes of the sheets that aren't shown are dropped, with a warning.
- With the sheets bar and formulas, inserting or removing rows or columns on one sheet does not update the pending formulas of the other sheets, or the saved formula under a pending value there. Commit or discard the other sheets first.
- A cell of a column with `data: null` is never pending: its edit is written at once, and `afterChange` fires for it at once.
- A merge that a paste overwrites is split at once, as without pending changes. A discard puts the values back, not the merge. Use undo to get both back.
- With the [ViewState](@/api/viewState.md) plugin, a view state captured during a session lists the inserted rows in its row order, so restoring it after a discard skips the row order.
- With `showImpact: true`, a formula cell is tracked from the first change that reaches it after the option is on. Turning the option on during a session shows nothing for the changes made before.
- With `showImpact: true`, an affected cell in a row a filter hides is not listed in `affected`, and shows the impact again when the row is shown.
- With `showImpact: true`, a column summary shows no impact: it is calculated from the saved values. For a total that follows pending changes, use a formula such as `=SUM(D1:D10)`.
- With `showImpact: true`, a commit does not sort or filter again because an affected cell is in a sorted or filtered column.
- With `showImpact: true`, a row marked for removal changes no formula until the commit, so it shows no impact.
- With `showImpact: true`, at most 50,000 formula cells are tracked; past that, a warning is logged and the rest show no impact. A `'pendingChanges.bypass'` write to a cell that a formula reads stops that formula's impact until the session ends: its saved value changed, and the new one cannot be read while the pending changes are in the formula engine. A column with `dependsOn` keeps showing the impact. Once nothing is pending (for example, after an undo), no cell shows an impact.
- With `showImpact: true`, a cell with a renderer other than `text`, `numeric`, `date`, `time`, `intl-date`, `intl-time`, or `intl-datetime` gets the class, the bar, and the description, without the difference. With [`autoColumnSize`](@/api/options.md#autocolumnsize), the difference does not widen its column.
- With `showImpact: true` and the sheets bar, a duplicated sheet shows no impact for the pending changes it copied.

## Migrate from AG Grid batch editing

If you use batch editing in AG Grid, here is how its API maps to Handsontable's. The AG Grid names come from its [Batch Editing](https://www.ag-grid.com/javascript-data-grid/cell-editing-batch/) page (version 37). AG Grid starts a batch with an API call, while Handsontable holds every edit by default (`autoStart: true`). Handsontable also holds inserted and removed rows and columns. In both, sorting, filtering, and summaries use the saved values until the commit.

| AG Grid | Handsontable | Notes |
| --- | --- | --- |
| `api.startBatchEdit()` | [`start()`](@/api/pendingChanges.md#start) | Needed only with `autoStart: false`. |
| `api.commitBatchEdit()` | [`commit()`](@/api/pendingChanges.md#commit) or [`commitAsync()`](@/api/pendingChanges.md#commitasync) | Returns `false` when the commit is refused. |
| `api.cancelBatchEdit()` | [`discard()`](@/api/pendingChanges.md#discard) | |
| `api.isBatchEditing()` | [`isActive()`](@/api/pendingChanges.md#isactive) | [`hasChanges()`](@/api/pendingChanges.md#haschanges) tells you whether anything is pending. |
| `batchEditingStarted` event | [`afterStartChanges`](@/api/hooks.md#afterstartchanges) hook | Fires on the first change of a session. |
| `batchEditingStopped` event | [`afterCommitChanges`](@/api/hooks.md#aftercommitchanges) and [`afterDiscardChanges`](@/api/hooks.md#afterdiscardchanges) hooks | Two hooks, so you know which one happened. |
| `cellValueChanged` event, deferred until the commit | [`afterChange`](@/api/hooks.md#afterchange) hook, deferred until the commit | Fires once, with every change, and the source `'pendingChanges.commit'`. |
| `.ag-cell-batch-edit` class | `.htPendingCell` class | |
| `.ag-row-batch-edit` class | `.htPendingRow` class | Not a 1:1 match: `.htPendingRow` marks the cells of an inserted row or column, not a row with edited cells. |
| `rowNode.getDataValue(colKey, 'data')` | [`getCommittedDataAtCell()`](@/api/pendingChanges.md#getcommitteddataatcell) | Reads the saved value. |
| `rowNode.setDataValue(colKey, value, 'data')` | `setDataAtCell(row, column, value, 'pendingChanges.bypass')` | Writes past the pending changes. See [Apply server updates during a session](#apply-server-updates-during-a-session). |

## Related API reference

**Configuration options**

<div class="boxes-list">

- [pendingChanges](@/api/options.md#pendingchanges)
- [dependsOn](@/api/options.md#dependson)

</div>

**Plugins**

<div class="boxes-list">

- [PendingChanges](@/api/pendingChanges.md)

</div>

**Hooks**

<div class="boxes-list">

- [afterChange](@/api/hooks.md#afterchange)
- [afterCommitChanges](@/api/hooks.md#aftercommitchanges)
- [afterDiscardChanges](@/api/hooks.md#afterdiscardchanges)
- [afterStartChanges](@/api/hooks.md#afterstartchanges)
- [afterUpdateChanges](@/api/hooks.md#afterupdatechanges)
- [beforeCommitChanges](@/api/hooks.md#beforecommitchanges)
- [beforeDiscardChanges](@/api/hooks.md#beforediscardchanges)

</div>
