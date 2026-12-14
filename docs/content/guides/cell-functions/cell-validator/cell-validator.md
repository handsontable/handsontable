---
type: how-to
title: Cell validator
metaTitle: Cell validator | Handsontable DataGrid for JavaScript
description: Validate data added or changed by the user, with predefined or custom rules. Validation helps you make sure that the data matches the expected format.
permalink: /cell-validator
canonicalUrl: /cell-validator
react:
  metaTitle: Cell validator | Handsontable DataGrid for React
angular:
  metaTitle: Cell validator | Handsontable DataGrid for Angular
vue:
  metaTitle: Cell validator | Handsontable DataGrid for Vue
searchCategory: Guides
category: Cell functions
menuTag: updated
---

Cell validators run whenever a cell's value changes, whether a user edits, pastes, or autofills it, or your code writes it. Use them to enforce data rules such as required fields, numeric ranges, or pattern matching.

[[toc]]

## Overview

When you create a validator, assign it an alias so you can reference it by name in column configuration. Handsontable DataGrid defines 10 aliases by default:

- `autocomplete` for `Handsontable.validators.AutocompleteValidator`
- `checkbox` for `Handsontable.validators.CheckboxValidator`
- `date` for `Handsontable.validators.DateValidator`
- `dropdown` for `Handsontable.validators.DropdownValidator`
- `intl-date` for the `intlDateValidator` function
- `intl-datetime` for the `intlDatetimeValidator` function
- `intl-time` for the `intlTimeValidator` function
- `multiselect` for `Handsontable.validators.MultiselectValidator`
- `numeric` for `Handsontable.validators.NumericValidator`
- `time` for `Handsontable.validators.TimeValidator`

Aliases give you a convenient way to specify which validator runs when table validation triggers. You don't need to reference the validator function directly, and you can swap the function behind an alias without changing your column configuration.

### Invalid cell commit semantics vs. visual marking

When a validator returns `false`, Handsontable independently controls two separate outcomes:

- **Commit behavior** — controlled by [`allowInvalid`](@/api/options.md#allowinvalid). When `true` (the default), the invalid value is written to the data source and the editor closes. When `false`, the editor stays open and the value is rejected until the user enters something that passes validation. A screen reader announces each rejection, and the editor's field gets `aria-invalid="true"` while the rejection stands (see [Accessibility](@/guides/accessibility/accessibility/accessibility.md#values-the-validator-rejects)).
- **Visual marking** — controlled by [`invalidCellClassName`](@/api/options.md#invalidcellclassname). Regardless of [`allowInvalid`], Handsontable applies a CSS class to every cell whose validator returned `false`. The default class is htInvalid; you can replace it per-column or table-wide using [`invalidCellClassName`].

The following snippet shows both options used together on a single column:

::: only-for javascript

```js
columns: [
  {
    data: 'ip',
    validator: ipValidatorRegexp,
    allowInvalid: true,          // keep the value even when invalid
    invalidCellClassName: 'my-invalid-cell' // apply a custom CSS class
  }
]
```

:::

These two options work independently. You can configure [`allowInvalid`] and [`invalidCellClassName`] together without one affecting the other.

::: only-for react

```jsx
columns={[
  {
    data: 'ip',
    validator: ipValidatorRegexp,
    allowInvalid: true,
    invalidCellClassName: 'my-invalid-cell'
  }
]}
```

:::

::: only-for angular

```ts
columns: [
  {
    data: 'ip',
    validator: ipValidatorRegexp,
    allowInvalid: true,
    invalidCellClassName: 'my-invalid-cell'
  }
]
```

:::

::: only-for vue

```html
<HotTable :settings="{
  columns: [
    {
      data: 'ip',
      validator: ipValidatorRegexp,
      allowInvalid: true,
      invalidCellClassName: 'my-invalid-cell'
    }
  ]
}" />
```

:::

## When validation runs

Handsontable validates a cell every time its value changes through the grid. It doesn't matter what made the change. Validation runs for each of these operations:

| Operation | `source` in [`afterChange`](@/api/hooks.md#afterchange) |
|---|---|
| Typing in a cell and confirming the edit | `edit` |
| Pressing <kbd>Delete</kbd> or <kbd>Backspace</kbd> on selected cells | `edit` |
| Filling a selection with <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Enter</kbd> | `edit` |
| Pasting | `CopyPaste.paste` |
| Cutting | `CopyPaste.cut` |
| Dragging or double-clicking the fill handle | `Autofill.fill` |
| Selecting **Clear column** in the context menu | `ContextMenu.clearColumn` |
| Undoing or redoing a change | `UndoRedo.undo`, `UndoRedo.redo` |
| Calling [`setDataAtCell()`](@/api/core.md#setdataatcell) or [`setDataAtRowProp()`](@/api/core.md#setdataatrowprop) | `edit`, or the source you pass |
| Calling [`populateFromArray()`](@/api/core.md#populatefromarray) | `populateFromArray`, or the source you pass |

Undo and redo validate the cells they restore again, so a restored value gets the same valid or invalid state it had before.

These operations don't run validators:

- Loading data with the [`data`](@/api/options.md#data) option, [`loadData()`](@/api/core.md#loaddata), or [`updateData()`](@/api/core.md#updatedata).
- Writing source data with [`setSourceDataAtCell()`](@/api/core.md#setsourcedataatcell).
- Inserting or removing rows and columns.

To validate data you loaded, call [`validateCells()`](@/api/core.md#validatecells), [`validateRows()`](@/api/core.md#validaterows), or [`validateColumns()`](@/api/core.md#validatecolumns).

### If a validator seems not to run

Check these settings first:

- **[`allowInvalid`](@/api/options.md#allowinvalid)** -- With the default `true`, Handsontable saves an invalid value and only marks the cell with the `htInvalid` class. The change isn't rejected. Set `allowInvalid` to `false` to reject invalid values.
- **Type conversion** -- A `numeric` cell converts the string `'12'` to the number `12` before your validator runs. A validator that checks for a string never matches.
- **Asynchronous validators** -- Your validator must call `callback(true)` or `callback(false)` on every code path. If it never calls the callback, Handsontable never saves the change, and [`afterChange`](@/api/hooks.md#afterchange) doesn't fire.
- **[`beforeValidate`](@/api/hooks.md#beforevalidate) return values** -- A `beforeValidate` listener that returns a value replaces the value your validator receives. To only observe validation, don't return anything from the listener.

## Limit the text length without a validator

To limit the number of characters in a cell, set the [`maxLength`](@/api/options.md#maxlength) option. You don't need to write a validator. Handsontable validates the length for you, and the text cell editor stops the user from typing more characters than the limit allows.

`maxLength` counts the characters a reader sees, so a flag or an emoji with a skin tone counts as one character. A value that is too long is invalid. Like any other invalid value, [`allowInvalid`](@/api/options.md#allowinvalid) decides whether the grid keeps it, and [`invalidCellClassName`](@/api/options.md#invalidcellclassname) sets the class that marks the cell.

If a cell has both `maxLength` and a `validator`, the value must pass both checks. Handsontable checks the length first, and doesn't call your validator for a value that is too long.

For a full description and examples, see [Limiting the text length](@/guides/cell-types/text-cell-type/text-cell-type.md#limiting-the-text-length) in the text cell type guide.

## Register custom cell validator

To register your own alias use `Handsontable.validators.registerValidator()` function. It takes two arguments:

- `validatorName` - a string representing a validator function
- `validator` - a validator function that will be represented by `validatorName`

If you'd like to register `creditCardValidator` under alias `credit-card` you have to call:

```js
Handsontable.validators.registerValidator('credit-card', creditCardValidator);
```

Choose aliases wisely. If you register your validator under name that is already registered, the target function will be overwritten:

```js
Handsontable.validators.registerValidator('date', creditCardValidator);
```
Now 'date' alias points to `creditCardValidator` function, not `Handsontable.validators.DateValidator`.



So, unless you intentionally want to overwrite an existing alias, try to choose a unique name. A good practice is prefixing your aliases with some custom name (for example your GitHub username) to minimize the possibility of name collisions. This is especially important if you want to publish your validator, because you never know aliases has been registered by the user who uses your validator.

```js
Handsontable.validators.registerValidator('credit-card', creditCardValidator);
```

Someone might already registered such alias.

```js
Handsontable.validators.registerValidator('my.credit-card', creditCardValidator);
```

That's better.

## Using an alias

The final touch is to use the registered aliases, so that you can easily refer to them without knowing the actual validator function.

To sum up, a well prepared validator function should look like this:

```js
(Handsontable => {
  function customValidator(query, callback) {
    // ...your custom logic of the validator

    callback(/* Pass `true` or `false` based on your logic */);
  }

  // Register an alias
  Handsontable.validators.registerValidator('my.custom', customValidator);

})(Handsontable);
```

From now on, you can use `customValidator` like so:

::: only-for javascript

```js
const container = document.querySelector('#container')
const hot = new Handsontable(container, {
  columns: [{
    validator: 'my.custom'
  }]
});
```

:::

::: only-for react

```jsx
<HotTable
  columns={[{
    validator: 'my.custom'
  } ]}
/>
```

:::

::: only-for angular

```html
<hot-table [settings]="{
    columns: [{
        validator: 'my.custom'
    }]
  }">
</hot-table>
```

:::

::: only-for vue

```html
<HotTable :settings="{ columns: [{ validator: 'my.custom' }] }" />
```

:::

## Show why a value is invalid

A validator can say why a value is invalid. Pass the message as the second argument of the validator's callback:

```js
const quantityValidator = (value, callback) => {
  const number = Number(value);

  callback(number >= 1 && number <= 100, 'Enter a number from 1 to 100');
};
```

When a validator gives no message, Handsontable reads the [`validationMessage`](@/api/options.md#validationmessage) option of the cell. Set it on the whole grid, a column, or a single cell. It can be:

- A string: the message.
- An object `{ title, description }`: the message, with a title of its own.
- A function `(value, cellProperties)` that returns one of the two above.

The validator's message wins over the option. To read the current message of a cell, use its cell meta: `invalidReason` holds the message, and `invalidReasonTitle` holds the title.

To show the message, turn on the [`validationMessages`](@/api/options.md#validationmessages) option. It is off by default.

```js
const hot = new Handsontable(container, {
  validationMessages: true,
  columns: [
    { validator: quantityValidator },
    {
      validator: /^[a-z]{3}$/i,
      validationMessage: { title: 'Code', description: 'Use three letters' },
    },
  ],
});
```

With the option on, Handsontable shows the message in a popup:

- Next to an invalid cell, when the user hovers over the cell, or at once when the user moves to the cell with the keyboard. A click on the cell opens the popup after the same delay as a hover. Selecting the cell with [`selectCell()`](@/api/core.md#selectcell) opens no popup.
- Next to the editor, when [`allowInvalid`](@/api/options.md#allowinvalid) is `false` and Handsontable rejects the value.

The popup moves with its cell when you scroll the page. The popup's title is the message's own `title`, or a translated "Error". In a short window, the popup gets smaller, down to its title and two lines of the message, and the message scrolls under the title. <kbd>Escape</kbd> hides the popup. A screen reader reads the message together with the invalid cell.

When the invalid cell also has a [comment](@/guides/cell-features/comments/comments.md), the comment shows under the popup, and the two open and close together. On hover, they open after the comments' [`displayDelay`](@/api/options.md#comments). When you scroll, the popups scroll with the selected cell and slide under the headers and frozen rows or columns, as the cell does. When the cell leaves the grid's view, the popups hide, and they come back with the cell while it stays selected, whatever the mouse pointer does. When you hide the cell's row or column, the error popup closes, and the comment moves to the nearest visible cell before it; when the cell shows again, both come back while the cell stays selected. A click on another cell, or a selection made with [`selectCell()`](@/api/core.md#selectcell), closes both. Both hide while you edit the cell's value, except the error popup of a value the validator rejected, which stays next to the editor.

## Validate decimal numbers with dot or comma separators

Use a custom validator when a column must accept decimal values with either `.` or `,` as the decimal separator. The following example validates campaign conversion rates. It accepts values such as `3.4` and `8,1`, and rejects values that do not match the decimal format.

:::: only-for javascript

::: example #example2 --js 1 --ts 2

@[code](@/content/guides/cell-functions/cell-validator/javascript/example2.js)
@[code](@/content/guides/cell-functions/cell-validator/javascript/example2.ts)

:::

::::

:::: only-for react

::: example #example2 :react --js 1 --ts 2

@[code](@/content/guides/cell-functions/cell-validator/react/example2.jsx)
@[code](@/content/guides/cell-functions/cell-validator/react/example2.tsx)

:::

::::

:::: only-for angular

::: example #example2 :angular --ts 1 --html 2

@[code](@/content/guides/cell-functions/cell-validator/angular/example2.ts)
@[code](@/content/guides/cell-functions/cell-validator/angular/example2.html)

:::

::::

:::: only-for vue

::: example #example2 :vue3

@[code](@/content/guides/cell-functions/cell-validator/vue/example2.vue)

:::

::::

## Full featured example

Use the validator method to easily validate synchronous or asynchronous changes to a cell. If you need more control, [`beforeValidate`](@/api/hooks.md#beforevalidate) and [`afterValidate`](@/api/hooks.md#aftervalidate) hooks are available. In the below example, `email_validator_fn` is an async validator that resolves after 1000 ms.

Use the [`allowInvalid`](@/api/options.md#allowinvalid) option to define if the grid should accept input that does not validate. If you need to modify the input (e.g., censor bad words, uppercase first letter), use the plugin hook [`beforeChange`](@/api/hooks.md#beforechange).

By default, all invalid cells are marked by the <code>htInvalid</code> CSS class. If you want to use a different class name, set <code>invalidCellClassName</code> — this replaces <code>htInvalid</code> for the affected cells. Add a CSS rule in your stylesheet for the chosen class. To apply a custom class name, add the <code>invalidCellClassName</code> option to your Handsontable settings. For example:

For the entire table

::: only-for javascript

```js
invalidCellClassName: 'myInvalidClass'
```

:::

::: only-for react

```jsx
invalidCellClassName="myInvalidClass"
```

:::

::: only-for angular

```ts
invalidCellClassName: 'myInvalidClass'
```

:::

::: only-for vue

```html
<HotTable :settings="{ invalidCellClassName: 'myInvalidClass' }" />
```

:::

For specific columns

::: only-for javascript

```js
columns: [
  { data: 'firstName', invalidCellClassName: 'myInvalidClass' },
  { data: 'lastName', invalidCellClassName: 'myInvalidSecondClass' },
  { data: 'address' }
]
```

:::

::: only-for react

```jsx
columns=[
  { data: 'firstName', invalidCellClassName: 'myInvalidClass' },
  { data: 'lastName', invalidCellClassName: 'myInvalidSecondClass' },
  { data: 'address' }
]
```

:::

::: only-for angular

```ts
columns: [
  { data: 'firstName', invalidCellClassName: 'myInvalidClass' },
  { data: 'lastName', invalidCellClassName: 'myInvalidSecondClass' },
  { data: 'address' }
]
```

:::

::: only-for vue

```html
<HotTable :settings="{
  columns: [
    { data: 'firstName', invalidCellClassName: 'myInvalidClass' },
    { data: 'lastName', invalidCellClassName: 'myInvalidSecondClass' },
    { data: 'address' }
  ]
}" />
```

:::

Callback console log:

::: only-for javascript

::: example #example1 --js 2 --ts 3 --html 1

@[code](@/content/guides/cell-functions/cell-validator/javascript/example1.html)
@[code collapse={24-89}](@/content/guides/cell-functions/cell-validator/javascript/example1.js)
@[code collapse={25-90}](@/content/guides/cell-functions/cell-validator/javascript/example1.ts)

:::

:::

::: only-for react

::: example #example1 :react --js 1 --ts 2

@[code collapse={32-97}](@/content/guides/cell-functions/cell-validator/react/example1.jsx)
@[code collapse={34-99}](@/content/guides/cell-functions/cell-validator/react/example1.tsx)

:::

:::

::: only-for angular

::: example #example1 :angular --ts 1 --html 2

@[code collapse={33-98}](@/content/guides/cell-functions/cell-validator/angular/example1.ts)
@[code](@/content/guides/cell-functions/cell-validator/angular/example1.html)

:::

:::

::: only-for vue

::: example #example1 :vue3

@[code](@/content/guides/cell-functions/cell-validator/vue/example1.vue)

:::

:::

Edit the above grid to see the `changes` argument from the callback.

Mind that changes in table are applied after running all validators (both synchronous and and asynchronous) from every changed cell.

When you write to the same cell twice while an asynchronous validator is still running, the last write wins. If the validator of the newer write answers first, Handsontable applies the newer value and drops the older one, and the cell keeps the validity of the newer value. The dropped write fires [`beforeChange`](@/api/hooks.md#beforechange) but not [`afterChange`](@/api/hooks.md#afterchange). If the newer write is rejected because [`allowInvalid`](@/api/options.md#allowinvalid) is `false`, the older write still applies.

The order holds only among writes that wait on a validator. A [`setSourceDataAtCell()`](@/api/core.md#setsourcedataatcell) call is not tracked, and neither is a correction that a validator writes late with a `setDataAtCell()` source ending in `Validator`, so an older validated write can still land on top of either.

If you call [`loadData()`](@/api/core.md#loaddata) while a cell's validator hasn't answered yet, Handsontable drops the write: the new data doesn't get the value. This applies to every validator, including a synchronous one, a cell type's own validator (such as `numeric` or `date`), and [`maxLength`](@/api/options.md#maxlength), because Handsontable always runs validators after the call that made the change returns. So `setDataAtCell()` followed by `loadData()` in the same function drops the value too. The dropped write fires [`beforeChange`](@/api/hooks.md#beforechange) and the validation hooks, but not [`afterChange`](@/api/hooks.md#afterchange), and the row and column the validation hooks report refer to the data before the load. An editor that waits for that validator closes without saving.

[`updateData()`](@/api/core.md#updatedata) doesn't drop the write, because it's meant for the same records in a new array. If the new array holds other records, the value is written into the record at the same row and column. To replace the records and drop the write, use `loadData()`.

### Validators and formulas

With the [Formulas](@/guides/formulas/formula-calculation/formula-calculation.md) plugin, a cell that can reject a change (it has a validator and `allowInvalid: false`) reaches HyperFormula only after validation. Until then, formulas that depend on the cell keep their old values, so a rejected value never shows through them. A validator of another cell that reads such a dependent formula while it waits gets the result from before the change.

The validator of a formula cell gets the formula's result, not its text. When a change writes a formula that reads another changed cell, the validator gets the result for that cell's new value. If a validation rejects that other cell, the formula is validated again with the result for the other cell's old value. This needs your engine's `undoLimit` to be 2 or more, and its evaluation not to be suspended. Otherwise, the validator gets the result for the other cell's old value first, and the formula is validated again when the change is applied. A validator that answers in its own call keeps what it writes in the edit's undo step in that case. A validator that answers later does not.

### FAQ: Does the invalid CSS class still apply when <code>allowInvalid</code> is <code>true</code>?

**Yes.** When <code>allowInvalid</code> is and a validator returns <code>false</code>, the value is written to the data source (the editor closes normally), but Handsontable still applies the invalid CSS class to the cell. By default that class is <code>htInvalid</code>; you can change it per-column or globally with the [`invalidCellClassName`](/docs/javascript-data-grid/api/options/#invalidcellclassname) option. The two concerns — whether to accept the value and how to mark the cell — are fully independent. See also the [`allowInvalid`](/docs/javascript-data-grid/api/options/#allowinvalid) option for details.

## Result

You now have a cell validator that enforces data rules when a user finishes editing. Register it under an alias to reference it by name across your column configuration. Use <code>allowInvalid</code> set to false to keep the editor open until the user enters a valid value, or <code>allowInvalid</code> set to true to accept the value while still visually flagging the cell. Use <code>invalidCellClassName</code> to customize the CSS class applied to cells that fail validation — the default is <code>htInvalid</code>.

## Related API reference

**APIs**

<div class="boxes-list">

- [BasePlugin](@/api/basePlugin.md)

</div>

**Configuration options**

<div class="boxes-list">

- [allowEmpty](@/api/options.md#allowempty)
- <code>allowInvalid</code> (@/api/options.md#allowinvalid) — controls whether an invalid value is committed to the data source
- <code>invalidCellClassName</code> (@/api/options.md#invalidcellclassname) — sets the CSS class applied to cells that fail validation (default: <code>htInvalid</code>)
- [maxLength](@/api/options.md#maxlength)
- [validator](@/api/options.md#validator)

</div>

**Core methods**

<div class="boxes-list">

- [getCellMeta()](@/api/core.md#getcellmeta)
- [getCellMetaAtRow()](@/api/core.md#getcellmetaatrow)
- [getCellsMeta()](@/api/core.md#getcellsmeta)
- [getCellValidator()](@/api/core.md#getcellvalidator)
- [setCellMeta()](@/api/core.md#setcellmeta)
- [setCellMetaObject()](@/api/core.md#setcellmetaobject)
- [removeCellMeta()](@/api/core.md#removecellmeta)
- [validateCell()](@/api/core.md#validatecell)
- [validateCells()](@/api/core.md#validatecells)
- [validateColumns()](@/api/core.md#validatecolumns)
- [validateRows()](@/api/core.md#validaterows)

</div>

**Hooks**

<div class="boxes-list">

- [afterGetCellMeta](@/api/hooks.md#aftergetcellmeta)
- [afterValidate](@/api/hooks.md#aftervalidate)
- [beforeGetCellMeta](@/api/hooks.md#beforegetcellmeta)
- [beforeValidate](@/api/hooks.md#beforevalidate)

</div>
