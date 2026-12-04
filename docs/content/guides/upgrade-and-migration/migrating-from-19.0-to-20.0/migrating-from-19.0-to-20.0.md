---
type: how-to
title: Migrating from 19.0 to 20.0
metaTitle: Migrating from 19.0 to 20.0 - JavaScript Data Grid | Handsontable
description: Migrate from Handsontable 19.0 to Handsontable 20.0.
permalink: /migration-from-19.0-to-20.0
canonicalUrl: /migration-from-19.0-to-20.0
pageClass: migration-guide
react:
  metaTitle: Migrate from 19.0 to 20.0 - React Data Grid | Handsontable
angular:
  metaTitle: Migrate from 19.0 to 20.0 - Angular Data Grid | Handsontable
vue:
  metaTitle: Migrate from 19.0 to 20.0 - Vue Data Grid | Handsontable
searchCategory: Guides
category: Upgrade and migration
---
Migrate from Handsontable 19.0 to Handsontable 20.0.

The changes are grouped by how many apps they reach, from the ones that apply to every grid to the ones that affect
type checking only. Scan each group's table and open only the changes that match your setup. Each change lists who it
affects and what to do. Edge cases sit in a collapsed **Details** block.

For a full list of changes in this release, see the [Changelog](@/guides/upgrade-and-migration/changelog/changelog.md).

[[toc]]

## Changes in every grid

These changes apply under the default settings. They change the grid's DOM, not its API or its look, so they affect
code, styles, and tests that select the grid's elements.

| Change | Affects | Do |
| --- | --- | --- |
| [Top overlays stand before the main table](#the-top-overlays-stand-before-the-main-table-in-the-dom) | Code, styles, and tests that take the first `.wtHolder`, `.htCore`, `thead`, `.wtBorder`, or body row of the grid | Select through `.ht_master`, or call `getCell()` |
| [One row and one cell per grid row and cell for screen readers](#each-grid-row-and-each-cell-is-exposed-to-screen-readers-once) | Code and tests that select rows by `role` or `aria-rowindex`, or read `aria-hidden` on cells | Read the row that has `role="row"`, and call `getCell()` with `topmost` |
| [`aria-rowcount` states the number of rows](#aria-rowcount-states-the-number-of-rows) | Code and tests that read `aria-rowcount` as `-1`, or select `[aria-rowcount="-1"]` | Remove the `-1` check, and get the root element from `hot.rootElement` |
| [The grid root is the tab stop above the rows](#the-grid-root-is-the-tab-stop-above-the-rows) | Code and tests that select `.htFocusCatcher[tabindex="0"]`, or focus the top focus catcher | Select `[data-ht-focus-source="tab_from_above"][tabindex="0"]`, and call `selectCell()` to select a cell |

### 1. The top overlays stand before the main table in the DOM

Headers and frozen rows and columns are drawn as separate tables (overlays) over the main table. In 19.0, the main
table (`.ht_master`) was the first child of the grid's root element, and every overlay followed it. In 20.0, the
three overlays of the top band stand before it, so screen readers meet the column headers before the data. The order
is now:

1. `.ht_clone_top_inline_start_corner`
2. `.ht_clone_top`
3. `.ht_clone_top_inline_end_corner`
4. `.ht_master`
5. The other overlays, in the order they had in 19.0

Every grid has these elements, whatever its settings. So the first `.wtHolder`, `.htCore`, `thead`, and `.wtBorder`
under the root element now belong to an overlay, not to the main table. With
[`fixedRowsTop`](@/api/options.md#fixedrowstop), the first `tbody tr` and `td` do too. A lookup that takes the first
match returns an overlay's element without any error.

**Affects:** Code, styles, and tests that:

- Take the first match of `.wtHolder`, `.htCore`, `thead`, `.wtBorder`, `tbody tr`, or `td` under the grid's root
  element, for example to listen to the grid's scroll.
- Use a sibling selector from the main table to a top overlay, such as `.ht_master ~ .ht_clone_top`.
- Rely on the main table being the first child of the root element.

**Do:**

1. To get the main table's scroll container, select it through `.ht_master`.

   ```js
   // Before
   const holder = hot.rootElement.querySelector('.wtHolder');

   // After
   const holder = hot.rootElement.querySelector('.ht_master > .wtHolder');
   ```

2. To get a cell or a header, call [`getCell()`](@/api/core.md#getcell). Pass `true` as the third argument to get
   the copy the user sees.

   ```js
   // Before
   const cell = hot.rootElement.querySelector('tbody tr td');

   // After
   const cell = hot.getCell(0, 0, true);
   ```

3. To get the main table's own `table`, `thead`, or selection borders, start the selector at `.ht_master`, for
   example `.ht_master .htCore` or `.ht_master .wtBorder`.
4. Replace a sibling selector from `.ht_master` to a top overlay with a selector that names the overlay, such as
   `.handsontable.ht_clone_top`.

::: details Details: The top overlays stand before the main table in the DOM
- **jQuery and test helpers.** `find('.wtHolder').eq(0)`, `find('tbody tr:eq(0) td:eq(0)')`, and Playwright's
  `locator('.htCore').first()` take the first match, so they are affected the same way.
- **The other overlays.** `.ht_clone_bottom`, `.ht_clone_inline_start`, `.ht_clone_inline_end`, and the two bottom
  corners still follow the main table, in the order they had in 19.0.
- **A grid the window scrolls.** An overlay pinned to the viewport stands inside a `div.htOverlayRail` element, as
  in 19.0. The rail takes the overlay's place in the order above.
- **Layout and stacking.** The overlays are positioned and stacked with `z-index`, so the new order changes nothing
  on screen.
- **The `emptyColumns` class.** A grid with no columns has it on `.ht_master`, as before, and now on the three top
  overlays too.
:::

### 2. Each grid row and each cell is exposed to screen readers once

One cell can be drawn up to four times: by the main table and by the overlays over it. In 19.0, screen readers read
every copy: the row headers apart from their rows, and the cells of frozen rows and columns more than once. In 20.0,
the grid exposes each row and each cell once, with its row header and all of its cells in column order. The table
markup that carries the ARIA attributes changes for that.

**Affects:** Code, styles, and tests that:

- Select rows of the main table by `role` or `aria-rowindex`, such as `.ht_master tr[role="row"]`, on a grid with
  row headers, frozen start columns, or frozen top or bottom rows.
- Read `aria-level`, `aria-posinset`, or `aria-setsize` from the main table's rows with the
  [`NestedRows`](@/api/nestedRows.md) plugin.
- Read `aria-hidden="true"` on a cell as "the user doesn't see this cell".
- Expect every `tr` to carry `role="row"`, every `thead` and `tbody` to carry `role="rowgroup"`, or no cell to
  carry an `id`.
- Query the grid by role in tests, for example Playwright's `getByRole('row')` or Testing Library's
  `getAllByRole('gridcell')`, and expect a fixed number of matches or a fixed order.

**Do:**

1. To read a row's index or its tree attributes, read them from the row that has `role="row"`, wherever it is in
   the grid.

   ```js
   // Before
   const row = hot.rootElement.querySelector('.ht_master tr[aria-rowindex="3"]');

   // After
   const row = hot.rootElement.querySelector('tr[role="row"][aria-rowindex="3"]');
   ```

2. To get the copy of a cell the user sees, call `getCell(row, column, true)`. Do not filter the cells by
   `aria-hidden`.
3. To count the grid's rows in a test, count `tr[role="row"]`, not every `tr`.
4. Update tests that query by role. A role query now finds each row and each cell once, with the header rows
   first. Remove a `.first()` or an index that picked one of several copies.

::: details Details: Each grid row and each cell is exposed to screen readers once
- **One `tr` per grid row carries `role="row"` and `aria-rowindex`.** It is the `tr` of the table that draws the
  row's band (the frozen top rows, the frozen bottom rows, or the rows between them) and holds the row's first
  cells. With row headers or frozen start columns, that is a `tr` of the inline-start overlay
  (`.ht_clone_inline_start`) or of one of its corners. Without them, and without frozen rows, the main table's rows
  keep their `role` and `aria-rowindex`.
- **The other copies of the row get `role="presentation"`** and no `aria-rowindex`.
- **Header rows follow the same rule.** The `tr` of a column header row with `role="row"` is in the top overlay
  (`.ht_clone_top`), or in its inline-start corner when the grid has row headers or frozen start columns.
- **`role="rowgroup"`.** A `thead` or `tbody` carries it only when its rows carry `role="row"`. A section whose
  rows are copies has no `role`.
- **`aria-owns` on the row.** The `tr` with `role="row"` lists all of the row's cells in `aria-owns`, in column
  order, when some of them are drawn by another table. A listed cell gets an `id` when it has none.
- **`aria-hidden="true"` on covered copies.** Every copy of a cell that another table draws on top gets it. The copy
  the user sees, which is the one that takes the focus, is never hidden.
- **`NestedRows`.** `aria-level`, `aria-posinset`, and `aria-setsize` are on the `tr` that has `role="row"`.
  `aria-expanded` stays on the row header.
- **Screen readers.** A reader counts each grid row once, with the header rows first, so the row count and the row
  numbers it says can differ from 19.0, where the copies were counted too.
- **Focus after a layout change.** When a change of [`fixedRowsTop`](@/api/options.md#fixedrowstop),
  [`fixedRowsBottom`](@/api/options.md#fixedrowsbottom),
  [`fixedColumnsStart`](@/api/options.md#fixedcolumnsstart), or
  [`fixedColumnsEnd`](@/api/options.md#fixedcolumnsend) moves the focused cell to another table, the focus moves
  to the copy the user sees. A cell that holds the focus with no selection, for example after
  [`deselectCell()`](@/api/core.md#deselectcell), loses the focus instead.
- **`ariaTags: false`.** A grid that writes no ARIA attributes gets none of the above. The order of the overlays in
  the DOM still changes.
:::

### 3. `aria-rowcount` states the number of rows

In 19.0, the grid's root element always had `aria-rowcount="-1"`, which tells assistive technology that the number
of rows is unknown. In 20.0, the attribute holds the number of rows the grid can show: the column header rows plus
the data rows. The value updates when the grid renders. `aria-colcount` and `aria-rowindex` do not change.

**Affects:** Code, styles, and tests that:

- Read `aria-rowcount` from the grid's root element and expect `-1`.
- Select the grid's root element with `[aria-rowcount="-1"]`.

**Do:**

1. Remove a check that compares the attribute with `-1`. In a test, expect the number of rows. The example is for a
   grid with one column header row and 100 data rows.

   ```js
   // Before
   expect(hot.rootElement.getAttribute('aria-rowcount')).toBe('-1');

   // After
   expect(hot.rootElement.getAttribute('aria-rowcount')).toBe('101');
   ```

2. To get the grid's root element, read `hot.rootElement`.

   ```js
   // Before
   const root = document.querySelector('[aria-rowcount="-1"]');

   // After
   const root = hot.rootElement;
   ```

::: details Details: `aria-rowcount` states the number of rows
- **Rows that do not count.** Hidden, trimmed, filtered-out, and collapsed rows are not in the number.
  [`maxRows`](@/api/options.md#maxrows) caps it.
- **Pagination and server-side data.** With pagination or a server-side data provider, the attribute counts the rows
  of the current page.
- **Before the first render.** The attribute is `-1` until the grid renders for the first time.
- **`ariaTags: false`.** A grid that writes no ARIA attributes has no `aria-rowcount`.
:::

### 4. The grid root is the tab stop above the rows

The grid has a tab stop above its rows and one below them. In 19.0, both were `.htFocusCatcher` elements, and the one
above the rows was an empty focusable element that assistive technology met before the grid. In 20.0, the grid's root
element is the tab stop above the rows, and the top `.htFocusCatcher` has no `tabindex`. The root element has
`tabindex="0"` and `data-ht-focus-source="tab_from_above"` in three cases: when the grid is created with the focus
outside it, from a <kbd>**Tab**</kbd> or <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd> key down outside the grid, and from
the moment the browser window loses the focus while the focus is outside the grid. While the focus is inside the
grid, and after the focus leaves the grid until one of those events, the root element has no `tabindex` and no
`data-ht-focus-source`. A <kbd>**Tab**</kbd> key press that brings the focus to the grid selects a cell, as in 19.0.

**Affects:** Code and tests that:

- Select `.htFocusCatcher[tabindex="0"]` and expect two matches, or take the first match as the tab stop above the
  rows. The selector now matches only the bottom focus catcher.
- Call `focus()` on the top focus catcher to move into the grid.
- Expect the grid's root element to never have a `tabindex`.

**Do:**

1. To find the tab stop above the rows, use the grid's root element. It matches
   `[data-ht-focus-source="tab_from_above"][tabindex="0"]` only while it is in the tab order.

   ```js
   // Before
   const topStop = document.querySelector('.htFocusCatcher[tabindex="0"]');

   // After
   const topStop = hot.rootElement;
   const isInTabOrder = topStop.matches('[data-ht-focus-source="tab_from_above"][tabindex="0"]');
   ```

2. To select a cell from your code, call [`selectCell()`](@/api/core.md#selectcell). Do not focus the tab stop.

   ```js
   // Before
   document.querySelector('.htFocusCatcher').focus();

   // After
   hot.selectCell(0, 0);
   ```

::: details Details: The grid root is the tab stop above the rows
- **A focus that no Tab key press brings.** When assistive technology moves the focus to the root element, or a
  script calls `focus()` on it, the focus stays on the root element and the grid selects no cell. Then
  <kbd>**Tab**</kbd>, <kbd>**Enter**</kbd>, or an arrow key selects a cell, and
  <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd> leaves the grid.
- **Focus ring.** The root element shows a focus ring while it holds the focus.
- **The bottom focus catcher.** The tab stop below the rows is a `.htFocusCatcher` element with `tabindex="0"`, as in
  19.0.
- **The top focus catcher.** The element stays in the DOM with its `htFocusCatcher` class.
:::

## Changes in specific features

These changes apply only if you use the feature, option, or API the change names.

| Change | Affects | Do |
| --- | --- | --- |
| [The multi-select search field has an `id` per grid](#the-multi-select-editors-search-field-has-an-id-per-grid) | CSS, code, or tests that select the `multiselect` editor's search field by its `id` | Select the field by its `.ht-multi-select-editor-search-input` class, in a selector more specific than the Handsontable stylesheet's |

### 1. The multi-select editor's search field has an `id` per grid

In 19.0, the search field of the `multiselect` editor had the same `id`, `ht-multi-select-editor-search-input`, in
every grid. A page with two grids that use the editor had two elements with one `id`, which HTML does not allow, and
`document.getElementById()` found only the first. In 20.0, the `id` starts with the grid's own id (`hot.guid`), for
example `ht_1a2b3c4d5e6f7a8b-ht-multi-select-editor-search-input`, so it is unique on the page. The field keeps its
`ht-multi-select-editor-search-input` class.

**Affects:** Stylesheets, scripts, and tests that find the `multiselect` editor's search field with
`#ht-multi-select-editor-search-input` or `getElementById('ht-multi-select-editor-search-input')`. Such a selector
now matches nothing.

**Do:** Select the field by its class. The `id` selector outranked every rule in the Handsontable stylesheet, and the
class alone does not: the stylesheet styles the field with
`.handsontableEditor .ht-multi-select-editor input.ht-multi-select-editor-search-input`, and again for `:hover` and
`:focus`, so a `color` or `border-color` rule on the class alone changes nothing. Put `.handsontable`, the class of the
grid's root element, in front of that selector, and repeat it for each state you style. In a script, query the grid's
root element, so a page with more than one grid finds the right field.

Before:

```css
#ht-multi-select-editor-search-input {
  color: #1a42e8;
}
```

```js
const searchField = document.getElementById('ht-multi-select-editor-search-input');
```

After:

```css
.handsontable .handsontableEditor .ht-multi-select-editor input.ht-multi-select-editor-search-input,
.handsontable .handsontableEditor .ht-multi-select-editor input.ht-multi-select-editor-search-input:hover,
.handsontable .handsontableEditor .ht-multi-select-editor input.ht-multi-select-editor-search-input:focus {
  color: #1a42e8;
}
```

```js
const searchField = hot.rootElement.querySelector('.ht-multi-select-editor-search-input');
```

## TypeScript-only changes

These changes affect type checking only. Your app runs the same.

| Change | Affects | Do |
| --- | --- | --- |
| [A validator function gets `this: CellProperties`](#a-validator-function-gets-this-typed-as-cellproperties) | TypeScript code that declares another `this` on a validator, or calls a validator it reads back from the settings | Accept `CellProperties` as `this`; call the validator with the cell properties |
| [A `cells` or `source` function gets `this: CellProperties`](#a-cells-or-source-function-gets-this-typed-as-cellproperties) | TypeScript code that declares another `this` on a `cells` or `source` function, calls one it reads back from the settings, or relied on `this` being `any` there | Accept `CellProperties` as `this`; call the function with the cell properties; fix the code the stricter `this` now checks |

### 1. A validator function gets `this` typed as `CellProperties`

Handsontable calls a [`validator`](@/api/options.md#validator) function with the cell properties object as `this`. In
19.0, the option type did not say so: inside a typed settings object, `this` in a validator was not checked, and
TypeScript offered no autocomplete for it. The function form of `validator` now declares `this: CellProperties`, so
`this.row`, `this.visualRow`, `this.visualCol`, and `this.instance` are typed. Nothing changes at runtime.

**Affects:** You use TypeScript, and your code stops compiling in one of these cases:

- your validator declares a `this` type that the cell properties object does not satisfy (`TS2322`);
- your code reads a validator back from the settings, the column settings, or a value typed `CellMeta`, and calls it
  without the cell properties as `this` (`TS2684`). `CellMeta` has no `row` or `instance`, so it does not count as the
  cell properties.

**Do:** Type `this` as `CellProperties`, or leave it out and let TypeScript infer it. Call a validator you read back
with `call()` and the cell properties object. For more on typing `this`, see
[Type `this` in a TypeScript validator](@/guides/cell-functions/cell-function/cell-function.md#type-this-in-a-typescript-validator).

Before, a validator could declare a `this` that Handsontable never passes, such as the Handsontable instance. It
compiled, and failed at runtime:

```ts
const columns: ColumnSettings[] = [{
  validator(this: Handsontable, value: unknown, callback: (valid: boolean) => void) {
    callback(this.countRows() > 0);
  },
}];
```

After:

```ts
const columns: ColumnSettings[] = [{
  validator(value, callback) {
    callback(this.instance.countRows() > 0);
  },
}];
```

Before, a validator read back from a column object was called as a method of that object:

```ts
const column = columns[0];

if (typeof column.validator === 'function') {
  column.validator(value, callback);
}
```

After:

```ts
const column = columns[0];

if (typeof column.validator === 'function') {
  column.validator.call(hot.getCellMeta(row, 0), value, callback);
}
```

::: details Details: A validator function gets `this` typed as `CellProperties`
- A validator read back from [`getCellMeta()`](@/api/core.md#getcellmeta) and called as its method still compiles,
  because `getCellMeta()` returns `CellProperties`.
- A hand-typed `this` must accept every value of `CellProperties`. For example,
  `this: { visualRow: number; prop: string }` fails with `TS2322`, because `prop` in `CellProperties` is
  `string | number`. Declare `this: CellProperties`, or widen `prop` to `string | number`.
- [`getCellValidator()`](@/api/core.md#getcellvalidator) keeps its 19.0 type: the function it returns declares no
  `this`, so calling it directly still compiles. A validator that reads `this` then gets no cell properties at runtime.
  When the result is a function, call it with `call()` and the cell properties object from
  `hot.getCellMeta(row, column)`.
- A column object defined without a type still infers `this` from the object literal, so `this.row` fails with
  `TS2339` there, as in 19.0. Annotate the array as `ColumnSettings[]`, check it with `satisfies ColumnSettings[]`, or
  declare `this: CellProperties`. See
  [Type `this` in a TypeScript validator](@/guides/cell-functions/cell-function/cell-function.md#type-this-in-a-typescript-validator).
- An arrow function has no `this`, so an arrow validator is not affected.
- `CellProperties` keeps its index signature, so a property name the type does not list still compiles.
- The registries are not affected: `getValidator()`, and the `validator` of a cell type passed to `registerCellType()`,
  keep the types they had in 19.0.

:::

### 2. A `cells` or `source` function gets `this` typed as `CellProperties`

Handsontable calls a [`cells`](@/api/options.md#cells) function and a [`source`](@/api/options.md#source) function with
the cell properties object as `this`. In 19.0, the option types did not say so: inside a typed settings object, `this`
in these functions fell back to the settings type, whose index signature made `this.instance`, `this.row`, and every
other property `any`. The function forms of `cells` and `source` now declare `this: CellProperties`, so
`this.instance`, `this.row`, `this.col`, `this.visualRow`, `this.visualCol`, and `this.prop` are typed. Nothing changes
at runtime.

**Affects:** You use TypeScript, and your code stops compiling in one of these cases:

- your `cells` or `source` function declares a `this` type that the cell properties object does not satisfy (`TS2322`);
- your code reads a `cells` or `source` function back from the settings, the column settings,
  [`getSettings()`](@/api/core.md#getsettings), or a value typed `CellMeta`, and calls it without the cell properties
  as `this` (`TS2684`);
- your code used `this` in one of these functions as `any`, for example passing `this.prop` (`string | number`) where a
  `string` is expected, or calling a method that `Handsontable` does not have on `this.instance`.

**Do:** Type `this` as `CellProperties`, or leave it out and let TypeScript infer it. Call a function you read back with
`call()` and the cell properties object. Fix the code that the typed `this` now checks.

Before, a `cells` function could declare a `this` that Handsontable never passes, such as the Handsontable instance. It
compiled, and failed at runtime:

```ts
const settings: GridSettings = {
  cells(this: Handsontable, row: number) {
    return { readOnly: row >= this.countRows() - 1 };
  },
};
```

After:

```ts
const settings: GridSettings = {
  cells(row) {
    return { readOnly: row >= this.instance.countRows() - 1 };
  },
};
```

Before, a `cells` function read back from `getSettings()` was called as a method of the settings:

```ts
const settings = hot.getSettings();

if (typeof settings.cells === 'function') {
  settings.cells(row, column, prop);
}
```

After:

```ts
const settings = hot.getSettings();

if (typeof settings.cells === 'function') {
  settings.cells.call(hot.getCellMeta(visualRow, visualColumn), row, column, prop);
}
```

::: details Details: A `cells` or `source` function gets `this` typed as `CellProperties`
- A `cells` or `source` function read back from [`getCellMeta()`](@/api/core.md#getcellmeta) and called as its method
  still compiles, because `getCellMeta()` returns `CellProperties`.
- A hand-typed `this` must accept every value of `CellProperties`. For example,
  `this: { visualRow: number; prop: string }` fails with `TS2322`, because `prop` in `CellProperties` is
  `string | number`. Declare `this: CellProperties`, or widen `prop` to `string | number`.
- `this.row` and `this.col` are physical indexes, and `this.visualRow` and `this.visualCol` are visual indexes, as they
  were at runtime in 19.0.
- A settings or column object defined without a type still infers `this` from the object literal, so `this.row` fails
  with `TS2339` there, as in 19.0. Annotate the object, check it with `satisfies`, or declare `this: CellProperties`.
- An arrow function has no `this`, so an arrow `cells` or `source` function is not affected.
- An array `source` is not affected.
- `CellProperties` keeps its index signature, so a property name the type does not list still compiles.

:::
