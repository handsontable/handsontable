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

## Changes in specific features

These changes apply only if you use the feature, option, or API the change names.

| Change | Affects | Do |
| --- | --- | --- |
| [List editors use an `<input>`](#the-list-editors-edit-in-a-single-line-input) | CSS, code, or tests that treat the `autocomplete`, `dropdown`, or `handsontable` editor field as a `<textarea>`; values with line breaks | Target `.handsontableInput`; keep values on one line |
| [The multi-select search field has an `id` per grid](#the-multi-select-editors-search-field-has-an-id-per-grid) | CSS, code, or tests that select the `multiselect` editor's search field by its `id` | Select the field by its `.ht-multi-select-editor-search-input` class, in a selector more specific than the Handsontable stylesheet's |
| [<kbd>**←**</kbd> <kbd>**→**</kbd> move across `handsontable` list columns](#left-and-right-arrow-keys-move-across-the-columns-of-the-handsontable-editor-list) | `handsontable` editors with a multi-column list | Press <kbd>**↑**</kbd> to clear the highlight, or set `ariaTags: false` in `handsontable` |

### 1. The list editors edit in a single-line input

The [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md),
[`dropdown`](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md), and
[`handsontable`](@/guides/cell-types/handsontable-cell-type/handsontable-cell-type.md) cell editors used to edit in a
`<textarea>`. In 20.0 they edit in an `<input type="text">`, the element the combobox pattern is defined for (ARIA in
HTML doesn't allow `role="combobox"` on a `<textarea>`). The [`text`](@/guides/cell-types/text-cell-type/text-cell-type.md)
editor and the editors built on it keep the `<textarea>`.

The field keeps its class, `handsontableInput`, its `data-hot-input` and `tabindex="-1"` attributes, and its place in
the `handsontableInputHolder` element. It covers the edited cell as before, and the editor's `TEXTAREA` property keeps
its name, but holds an `HTMLInputElement`.

**Affects:** CSS that targets `textarea.handsontableInput`; code or tests that read the field of an open
`autocomplete`, `dropdown`, or `handsontable` editor as a `<textarea>`; subclasses of `AutocompleteEditor`,
`DropdownEditor`, or `HandsontableEditor` that assign a `<textarea>` to `TEXTAREA`; and cells or `source` labels whose
values hold line breaks.

**Do:** Target the field by its class, not by its tag. In TypeScript, type it as `HTMLInputElement`. Keep the values
of these cells on one line, or use a [`text`](@/guides/cell-types/text-cell-type/text-cell-type.md) cell, whose editor
keeps line breaks.

Before:

```css
.handsontable textarea.handsontableInput {
  font-weight: 600;
}
```

After:

```css
.handsontable .handsontableInput {
  font-weight: 600;
}
```

::: details Details: The list editors edit in a single-line input
- The field grows with long text in width only, up to the same limit as before. It stays as tall as the cell, and
  text longer than that width scrolls on one line instead of wrapping into a taller box.
- Queries in code and tests work the same way: `.handsontableInput`, or `input.handsontableInput` for these three
  editors only.
- Both elements have `value`, `selectionStart`, `selectionEnd`, `select()`, and `setSelectionRange()`, so code that
  uses only those works unchanged. Textarea properties such as `rows`, `cols`, or `wrap` are gone.
- A stored value with a line break opens without the line break. If you confirm it without typing, nothing is
  written, the value keeps its line break, and no undo step is recorded. If you edit the text, the saved value has no
  line break.
- <kbd>**Alt**</kbd> + <kbd>**Enter**</kbd>, and <kbd>**Ctrl**</kbd>/<kbd>**Cmd**</kbd> + <kbd>**Enter**</kbd> on a
  single cell, no longer add a line break in these editors. The editor stays open, as before.
  <kbd>**Ctrl**</kbd>/<kbd>**Cmd**</kbd> + <kbd>**Enter**</kbd> on a selection of several cells still fills them.

:::

### 2. The multi-select editor's search field has an `id` per grid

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

### 3. Left and right arrow keys move across the columns of the `handsontable` editor list

In the [`handsontable`](@/guides/cell-types/handsontable-cell-type/handsontable-cell-type.md) cell editor,
<kbd>**←**</kbd> and <kbd>**→**</kbd> used to move the caret in the editor's input, or close the editor when you
opened it by typing. In 20.0, after you highlight a row of the list with <kbd>**↓**</kbd> or <kbd>**↑**</kbd>, and
while the list is shown and has more than one column, they move the highlight to the previous or next column. The
highlight stops at the first and the last column. In a right-to-left layout, <kbd>**←**</kbd> moves to the next column
and <kbd>**→**</kbd> to the previous one. The focus and the caret stay in the input.

With [`ariaTags`](@/api/options.md#ariatags) on, the editor's input is also a combobox with a grid popup now: the
list is a `grid` named after the edited cell, and the input names the highlighted cell through
`aria-activedescendant`. The list follows the main grid's `ariaTags` setting, where it used to be built with
`ariaTags: false`. Its root has the role `grid`, not `treegrid`, and its cells and scroll holders carry no `tabindex`,
because the focus stays in the input.

**Affects:** Users who press <kbd>**←**</kbd> or <kbd>**→**</kbd> in a `handsontable` editor with a multi-column list
after highlighting a row; `beforeKeyDown` hooks or custom shortcuts that expect those keys to reach the grid then;
code or CSS that relies on the nested grid having no ARIA roles, or queries `[role="treegrid"]` or `td[tabindex]` in
it; and subclasses of `HandsontableEditor`, which inherit the combobox role, the grid popup, and the two keys.

**Do:** To move the caret or leave the cell with <kbd>**←**</kbd> and <kbd>**→**</kbd>, press <kbd>**↑**</kbd> above
the first row to clear the highlight first, or use a list of one column. To build the nested grid without ARIA roles,
as before, set `ariaTags: false` in the cell's `handsontable` option. The input stays a combobox, and it no longer
points at the list.

```js
columns: [{
  type: 'handsontable',
  handsontable: {
    data: products,
    ariaTags: false,
  },
}],
```

::: details Details: Left and right arrow keys move across the columns of the handsontable editor list
- With no row highlighted, or in a list of one column, <kbd>**←**</kbd> and <kbd>**→**</kbd> work as before.
- A row the editor highlights by itself doesn't count: with [`strict`](@/api/options.md#strict) on, the list opens
  with its first row highlighted, and <kbd>**←**</kbd> and <kbd>**→**</kbd> work as before until you press
  <kbd>**↓**</kbd> or <kbd>**↑**</kbd>.
- The [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md) and
  [`dropdown`](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md) editors keep the caret keys.
- <kbd>**↑**</kbd> and <kbd>**↓**</kbd> keep the highlighted column instead of going back to the first one.
- <kbd>**Enter**</kbd> and <kbd>**Tab**</kbd> write the value of the highlighted cell, as a click on that cell always
  did. With a cell of the first column highlighted, they write what they wrote before.

:::

## TypeScript-only changes

These changes affect type checking only. Your app runs the same. The table also links the type change that comes with
a change in another group.

| Change | Affects | Do |
| --- | --- | --- |
| [A validator function gets `this: CellProperties`](#a-validator-function-gets-this-typed-as-cellproperties) | TypeScript code that declares another `this` on a validator, or calls a validator it reads back from the settings | Accept `CellProperties` as `this`; call the validator with the cell properties |
| [A `cells` or `source` function gets `this: CellProperties`](#a-cells-or-source-function-gets-this-typed-as-cellproperties) | TypeScript code that declares another `this` on a `cells` or `source` function, calls one it reads back from the settings, or relied on `this` being `any` there | Accept `CellProperties` as `this`; call the function with the cell properties; fix the code the stricter `this` now checks |
| [List editors' `TEXTAREA` is an `HTMLInputElement`](#the-list-editors-edit-in-a-single-line-input) | TypeScript subclasses of `AutocompleteEditor`, `DropdownEditor`, or `HandsontableEditor` that type or assign `TEXTAREA` as an `HTMLTextAreaElement` | Type it as `HTMLInputElement` |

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
