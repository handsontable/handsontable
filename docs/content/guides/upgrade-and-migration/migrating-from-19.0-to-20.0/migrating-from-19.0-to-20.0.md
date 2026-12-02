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

Each change lists who it affects and what to do. Edge cases sit in a collapsed **Details** block.

For a full list of changes in this release, see the [Changelog](@/guides/upgrade-and-migration/changelog/changelog.md).

[[toc]]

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
