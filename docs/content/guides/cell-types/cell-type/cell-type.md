---
menuTagVersion: "19.0"
type: explanation
title: Cell type
metaTitle: Cell type | Handsontable DataGrid for JavaScript
description: Use Handsontable DataGrid's built-in cell types such as autocomplete, date, time, and more, for consistent UI across cell renderer, editor, and validator.
permalink: /cell-type
canonicalUrl: /cell-type
react:
  metaTitle: Cell type | Handsontable DataGrid for React
angular:
  metaTitle: Cell type | Handsontable DataGrid for Angular
vue:
  metaTitle: Cell type | Handsontable DataGrid for Vue
searchCategory: Guides
category: Cell types
menuTag: updated
---
Use Handsontable DataGrid's built-in cell types such as autocomplete, date, time, and more, for consistent UI across cell renderer, editor, and validator.

[[toc]]

## Overview

<span class="img-light">

![Examples of built-in cell types as they look in a grid: text, numeric, password, checkbox, multiselect, date, time, date-time, dropdown and autocomplete, and a custom color picker cell](/img/pages/cell-type/cell-types-light.svg)

</span>

<span class="img-dark">

![Examples of built-in cell types as they look in a grid: text, numeric, password, checkbox, multiselect, date, time, date-time, dropdown and autocomplete, and a custom color picker cell](/img/pages/cell-type/cell-types-dark.svg)

</span>

There are three functions associated with every table cell: [`renderer`](@/api/options.md#renderer), [`editor`](@/api/options.md#editor), and optionally [`validator`](@/api/options.md#validator). These functions are mostly used all together as they are strongly connected.

Example scenario - To store a date in a cell, you would:

- Use a [`renderer`](@/api/options.md#renderer) to display the date using appropriate formatting `dd/mm/yyyy`, `yyyy-mm-dd`, etc.
- Use an [`editor`](@/api/options.md#editor) that displays a calendar instead of the default text input, allowing the user to easily pick the right date.
- Use a [`validator`](@/api/options.md#validator) to check if the value entered by a user is valid.

Cell type is represented by a string i.e. `"text"`, `"numeric"`, `"date"`. Each string is internally mapped to functions associated with this type e.g., `"numeric"` type is associated with the following functions:

- `Handsontable.renderers.NumericRenderer`
- `Handsontable.editors.TextEditor`
- `Handsontable.validators.NumericValidator`

When Handsontable encounters a cell with the [`type`](@/api/options.md#type) option defined, it checks which cell functions this type refers to and uses them. For example, when setting the column type to `'password'`:

::: only-for javascript

```js
columns: [{
  type: 'password'
}]
```

:::

::: only-for react

```jsx
columns={[{
  type: 'password'
}]}
```

:::

::: only-for angular

```ts
settings = {
  columns: [
    {
      type: "password",
    },
  ],
};
```

:::

::: only-for vue

```vue
<script setup>
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

const hotSettings = ref({
  columns: [{ type: 'password' }],
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
</script>

<template>
  <HotTable :settings="hotSettings" />
</template>
```

:::

the functions [`editor`](@/api/options.md#editor), [`renderer`](@/api/options.md#renderer), and [`copyable`](@/api/options.md#copyable) are automatically set as follows:

::: only-for javascript

```js
columns: [{
  editor: Handsontable.editors.PasswordEditor
  renderer: Handsontable.renderers.PasswordRenderer,
  copyable: false,
}]
```

:::

::: only-for react

```jsx
columns={[{
  editor: Handsontable.editors.PasswordEditor
  renderer: Handsontable.renderers.PasswordRenderer,
  copyable: false,
}]}
```

:::

::: only-for angular

```ts
settings = {
  columns: [
    {
      editor: Handsontable.editors.PasswordEditor
      renderer: Handsontable.renderers.PasswordRenderer,
      copyable: false,
    },
  ],
};
```

:::

::: only-for vue

```vue
<script setup>
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

const hotSettings = ref({
  columns: [{
    editor: Handsontable.editors.PasswordEditor,
    renderer: Handsontable.renderers.PasswordRenderer,
    copyable: false,
  }],
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
</script>

<template>
  <HotTable :settings="hotSettings" />
</template>
```

:::

Is an equivalent to defining them all:

::: only-for javascript

```js
columns: [
  {
    editor: false,
    renderer: Handsontable.renderers.TextRenderer,
    className: "my-cell",
    readOnly: true,
    myCustomProperty: "foo",
  },
];
```

:::

::: only-for react

```jsx
columns={[{
  editor: false,
  renderer: Handsontable.renderers.TextRenderer,
  className: 'my-cell',
  readOnly: true,
  myCustomProperty: 'foo',
}]}
```

:::

::: only-for angular

```ts
settings = {
  columns: [
    {
      editor: false,
      renderer: Handsontable.renderers.TextRenderer,
      className: "my-cell",
      readOnly: true,
      myCustomProperty: "foo",
    },
  ],
};
```

:::

::: only-for vue

```vue
<script setup>
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

const hotSettings = ref({
  columns: [{
    editor: false,
    renderer: Handsontable.renderers.TextRenderer,
    className: 'my-cell',
    readOnly: true,
    myCustomProperty: 'foo',
  }],
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
</script>

<template>
  <HotTable :settings="hotSettings" />
</template>
```

:::

## Register custom cell type

When you create a custom cell type, best practice is to assign it as an alias that will refer to this particular type definition.

This gives users a convenient way of defining which cell type should be used for describing cell properties. The user doesn't need to know which part of the code is responsible for rendering, validating, or editing the cell value. They do not even need to know that there are any functions at all. You can change the cell behavior associated with an alias without changing the code that defines a cell's properties.

To register your own alias use `Handsontable.cellTypes.registerCellType()` function. It takes two arguments:

- `cellTypeName` - a string representing the cell type object
- [`type`](@/api/options.md#type) - an object represented by `cellTypeName`. It can include cell behavior callbacks, such as [`editor`](@/api/options.md#editor), [`renderer`](@/api/options.md#renderer), and [`validator`](@/api/options.md#validator). It can also include Handsontable settings, such as [`readOnly`](@/api/options.md#readonly), [`className`](@/api/options.md#classname), and [`allowInvalid`](@/api/options.md#allowinvalid), or custom properties, such as `myCustomCellState`, available through `cellProperties`.

If you'd like to register `copyablePasswordType` under alias `copyable-password`, you need to call:

```js
Handsontable.cellTypes.registerCellType('copyable-password', {
  editor: copyablePasswordEditor,
  renderer: copyablePasswordRenderer,
});
```

Choose aliases wisely. If you register your cell type under name that is already registered, the target function will be overwritten:

```js
Handsontable.cellTypes.registerCellType('password', {
  editor: copyablePasswordEditor,
  renderer: copyablePasswordRenderer,
});

// Now 'password' alias points to the newly created
// object, not Handsontable.cellTypes.password
```

Unless you intentionally want to overwrite an existing alias, try to choose a unique name. Best practice is to prefix your aliases with a custom name to minimize the possibility of name collisions. This is especially important if you want to publish your cell type as you never know what aliases have been registered by a user who uses your cell type.

```js
Handsontable.cellTypes.registerCellType('copyable-password', {
  editor: copyablePasswordEditor,
  renderer: copyablePasswordRenderer,
});
```

Someone might already registered such alias. It would be better use a unique prefix:

```js
Handsontable.cellTypes.registerCellType('my.copyable-password', {
  editor: copyablePasswordEditor,
  renderer: copyablePasswordRenderer,
});
```

To sum up, a well-prepared cell type object should look like this:

```js
class MyEditor extends Handsontable.editors.TextEditor {}

function customRenderer(instance, td, row, column, prop, value, cellProperties) {
  // ...renderer logic
}

function customValidator(query, callback) {
  // ...validator logic
  callback(/* Pass `true` or `false` */);
}

// Register an alias
Handsontable.cellTypes.registerCellType('my.custom', {
  editor: MyEditor,
  renderer: customRenderer,
  validator: customValidator,
  // You can add additional options to the cell type
  // based on Handsontable settings
  className: 'my-cell',
  allowInvalid: true,
  // Or you can add custom properties which
  // will be accessible in `cellProperties`
  myCustomCellState: 'complete',
});
```

## Using an alias

The next step is to use the registered aliases to enable users to easily refer to them without the need to know what the actual cell type object is. Here's an example of how you would use your cell definition:

::: only-for javascript

```js
const hot = new Handsontable(container, {
  columns: [{
    type: 'my.custom'
  }]
});
```

:::

::: only-for react

```jsx
<HotTable
  ccolumns={[{
    type: 'my.custom'
  }]}
/>
```

:::

::: only-for angular

```ts
settings = {
  columns: [
    {
      type: "my.custom",
    },
  ],
};
```

```html
<hot-table [settings]="settings" />
```

:::

::: only-for vue

```vue
<script setup>
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

const hotSettings = ref({
  columns: [{ type: 'my.custom' }],
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
</script>

<template>
  <HotTable :settings="hotSettings" />
</template>
```

:::

## Precedence

It is possible to define the [`type`](@/api/options.md#type) option together with options such as [`renderer`](@/api/options.md#renderer), [`editor`](@/api/options.md#editor) or [`validator`](@/api/options.md#validator). For example:

::: only-for javascript

```js
const hot = new Handsontable(container, {
  columns: [{
    type: 'numeric',
    // validator function defined elsewhere
    validator: customValidator
  }]
});
```

:::

::: only-for react

```jsx
<HotTable
  columns={[{
    type: 'numeric',
    // validator function defined elsewhere
    validator: customValidator
  }]}
/>
```

:::

::: only-for angular

```ts
settings = {
  columns: [
    {
      type: "numeric",
      // validator function defined elsewhere
      validator: customValidator,
    },
  ],
};
```

```html
<hot-table [settings]="settings" />
```

:::

::: only-for vue

```vue
<script setup>
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

const hotSettings = ref({
  columns: [{
    type: 'numeric',
    // validator function defined elsewhere
    validator: customValidator,
  }],
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
</script>

<template>
  <HotTable :settings="hotSettings" />
</template>
```

:::

We defined the[`type`](@/api/options.md#type) for all cells in a column to be `numeric`. We also defined a validator function directly. In Handsontable, cell functions that are defined directly always take precedence over functions associated with cell type, so the above configuration is equivalent to:

::: only-for javascript

```js
const hot = new Handsontable(container, {
  columns: [{
    renderer: Handsontable.renderers.TextRenderer,
    editor: Handsontable.editors.TextEditor,
    validator: customValidator
  }]
});
```

:::

::: only-for react

```jsx
<HotTable
  columns={[{
    renderer: Handsontable.renderers.TextRenderer,
    editor: Handsontable.editors.TextEditor,
    validator: customValidator
  }]}
/>
```

:::

::: only-for angular

```ts
settings = {
  columns: [
    {
      renderer: Handsontable.renderers.TextRenderer,
      editor: Handsontable.editors.TextEditor,
      validator: customValidator,
    },
  ],
};
```

```html
<hot-table [settings]="settings" />
```

:::

::: only-for vue

```vue
<script setup>
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

const hotSettings = ref({
  columns: [{
    renderer: Handsontable.renderers.TextRenderer,
    editor: Handsontable.editors.TextEditor,
    validator: customValidator,
  }],
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
</script>

<template>
  <HotTable :settings="hotSettings" />
</template>
```

:::

There is one more way you can define the configuration using types:

::: only-for javascript

```js
const hot = new Handsontable(container, {
  // validator function defined elsewhere
  validator: customValidator,
  columns: [{
    type: 'my.custom'
  }]
});
```

:::

::: only-for react

```jsx
<HotTable
  validator={customValidator}
  columns={[{
    type: 'my.custom'
  }]}
/>
```

:::

::: only-for angular

```ts
settings = {
  validator: customValidator,
  columns: [
    {
      renderer: Handsontable.renderers.TextRenderer,
      editor: Handsontable.editors.TextEditor,
      validator: customValidator,
    },
  ],
};
```

```html
<hot-table [settings]="settings" />
```

:::

::: only-for vue

```vue
<script setup>
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

const hotSettings = ref({
  validator: customValidator,
  columns: [{ type: 'my.custom' }],
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
</script>

<template>
  <HotTable :settings="hotSettings" />
</template>
```

:::

Using [cascade configuration](@/guides/configuration/configuration-options/configuration-options.md#cascading-configuration) we define a table with two columns, with [`validator`](@/api/options.md#validator) set to `customValidator` function. The s[`type`](@/api/options.md#type) of the first column is set to `password`. The `Password` cell type does not define a validator function:

```js
{
  renderer: Handsontable.renderers.PasswordRenderer,
  editor: Handsontable.editors.PasswordEditor,
  validator: undefined
}
```

Because `type: 'password'` is a more specific configuration for the cells in the first column than the `validator: customValidator`, cell functions associated with the `password` type take precedence over the functions defined on the higher level of configuration. Therefore, the equivalent configuration is:

::: only-for javascript

```js
function customValidator(query, callback) {
  // ...validator logic
  callback(/* Pass `true` or `false` */);
}

const hot = new Handsontable(container, {
  columns: [{
    renderer: Handsontable.renderers.PasswordRenderer,
    editor: Handsontable.editors.PasswordEditor,
    validator: undefined
  }, {
    renderer: Handsontable.renderers.TextRenderer,
    editor: Handsontable.editors.TextEditor,
    validator: customValidator
  }]
});
```

:::

::: only-for react

```jsx
function customValidator(query, callback) {
  // ...validator logic
  callback(/* Pass `true` or `false` */);
}

<HotTable
  columns={[{
    renderer: Handsontable.renderers.PasswordRenderer,
    editor: Handsontable.editors.PasswordEditor,
    validator: undefined
  }, {
    renderer: Handsontable.renderers.TextRenderer,
    editor: Handsontable.editors.TextEditor,
    validator: customValidator
  },
/>;
```

:::

::: only-for angular

```ts
function customValidator(query, callback) {
  // ...validator logic
  callback(/* Pass `true` or `false` */);
}

settings = {
  validator: customValidator,
  columns: [
    {
      renderer: Handsontable.renderers.TextRenderer,
      editor: Handsontable.editors.TextEditor,
      validator: customValidator,
    },
  ],
};
```

```html
<hot-table [settings]="settings" />
```

:::

::: only-for vue

```vue
<script setup>
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

function customValidator(query, callback) {
  // ...validator logic
  callback(/* Pass `true` or `false` */);
}

const hotSettings = ref({
  columns: [{
    renderer: Handsontable.renderers.PasswordRenderer,
    editor: Handsontable.editors.PasswordEditor,
    validator: undefined,
  }, {
    renderer: Handsontable.renderers.TextRenderer,
    editor: Handsontable.editors.TextEditor,
    validator: customValidator,
  }],
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
</script>

<template>
  <HotTable :settings="hotSettings" />
</template>
```

:::

### Exception: `editor: false`

The [`editor`](@/api/options.md#editor) option set to `false` is the one exception to this rule. `editor: false` doesn't name an editor. It switches editing off, so a [`type`](@/api/options.md#type) set on a more specific level doesn't re-enable editing. The type still applies its other functions, such as the [`renderer`](@/api/options.md#renderer) and the [`validator`](@/api/options.md#validator):

```js
editor: false,
columns: [
  // non-editable, but still rendered and validated as numeric
  { type: 'numeric' },
  // editable: an `editor` set on the same level as the `type` opts the column back in
  { type: 'numeric', editor: 'numeric' }
]
```

A named editor isn't an exception. For example, a grid-level `editor: 'password'` is still replaced by the editor of a column's `type`.

### Change the grid-level type at runtime

When you change the grid-level [`type`](@/api/options.md#type) with [`updateSettings()`](@/api/core.md#updatesettings), the grid applies the new type's editor, renderer, and validator, the same as a grid created with that `type`. The options of the previous type that the new type doesn't set go back to their defaults. Cells that were already drawn also lose what the previous type's renderer stored on them, such as the alignment class of the [`numeric`](@/guides/cell-types/numeric-cell-type/numeric-cell-type.md) type. The reset keeps the meta you set with [`setCellMeta()`](@/api/core.md#setcellmeta) or the [`cell`](@/api/options.md#cell) option. A `className` you set that way loses the classes the renderer added to it, such as `htRight` and `htNumeric`. It keeps the classes you chose. That includes an alignment you picked from the [context menu](@/guides/accessories-and-menus/context-menu/context-menu.md) or set yourself. If you read the rendered `className` with [`getCellMeta()`](@/api/core.md#getcellmeta) and write it back, with or without an extra class, the renderer classes in it count as yours, and the cell keeps them. A property you write straight onto the object that [`getCellMeta()`](@/api/core.md#getcellmeta) returns doesn't survive the reset. The same goes for the [Search](@/guides/navigation/searching-values/searching-values.md) results, so call [`query()`](@/api/search.md#query) again after the type change.

Any grid-level option you set earlier, or in the same call, keeps winning over the type. That includes an [`editor`](@/api/options.md#editor), a [`renderer`](@/api/options.md#renderer), and a [`validator`](@/api/options.md#validator). An `editor` set to `false` keeps editing switched off, while the new type still supplies its renderer and validator. To let the type supply an option again, pass `undefined` for it (an option the grid was created with as `undefined` stays unset), or pass `editor: true` next to the new `type`. A column or cell with its own `type` isn't affected. A `type` name that no cell type is registered under is ignored.

## Built-in cell types

Set the [`type`](@/api/options.md#type) option to one of the names in the first column. Each row links to the guide that covers the type.

| `type` value | Use it for | Guide |
| --- | --- | --- |
| `text` | Plain text. This is the default cell type. | [Text cell type](@/guides/cell-types/text-cell-type/text-cell-type.md) |
| `numeric` | Numbers. | [Numeric cell type](@/guides/cell-types/numeric-cell-type/numeric-cell-type.md) |
| `date` | Dates. | [Date cell type](@/guides/cell-types/date-cell-type/date-cell-type.md) |
| `intl-date` | Dates. | [Date cell type](@/guides/cell-types/date-cell-type/date-cell-type.md) |
| `time` | Time values. | [Time cell type](@/guides/cell-types/time-cell-type/time-cell-type.md) |
| `intl-time` | Time values. | [Time cell type](@/guides/cell-types/time-cell-type/time-cell-type.md) |
| `intl-datetime` | Combined date and time values, edited with a native date-time picker. | [Date-time cell type](@/guides/cell-types/datetime-cell-type/datetime-cell-type.md) |
| `checkbox` | Values that users check or uncheck. | [Checkbox cell type](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md) |
| `autocomplete` | A list of choices. | [Autocomplete cell type](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md) |
| `dropdown` | A searchable list of choices. | [Dropdown cell type](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md) |
| `multiselect` | A list of choices that lets users select more than one. | [MultiSelect cell type](@/guides/cell-types/multiselect-cell-type/multiselect-cell-type.md) |
| `select` | A list of choices in an HTML `<select>` element. | [Select cell type](@/guides/cell-types/select-cell-type/select-cell-type.md) |
| `handsontable` | A spreadsheet editor in a popup. | [Handsontable cell type](@/guides/cell-types/handsontable-cell-type/handsontable-cell-type.md) |
| `password` | Confidential values, shown as symbols. | [Password cell type](@/guides/cell-types/password-cell-type/password-cell-type.md) |

The Date and Time cell type guides each cover both of their names. To build a type of your own, see [Custom cells](@/guides/cell-functions/custom-cells/custom-cells.md) and [Register custom cell type](#register-custom-cell-type). The [cell type recipes](@/recipes/cell-types/cell-types.md) show finished examples, such as radio buttons, a star rating, a color picker, and a feedback cell.

## Built-in cell types example

The example below shows some of the built-in cell types, i.e. combinations of cell renderers and editors available in Handsontable. The example also shows the declaration of custom cell renderers, namely `yellowRenderer` and `greenRenderer`.

::: only-for javascript

::: example #example1 --js 1 --ts 2

@[code](@/content/guides/cell-types/cell-type/javascript/example1.js)
@[code](@/content/guides/cell-types/cell-type/javascript/example1.ts)

:::

:::

::: only-for react

::: example #example1 :react --js 1 --ts 2

@[code](@/content/guides/cell-types/cell-type/react/example1.jsx)
@[code](@/content/guides/cell-types/cell-type/react/example1.tsx)

:::

:::

::: only-for angular

::: example #example1 :angular --ts 1 --html 2

@[code](@/content/guides/cell-types/cell-type/angular/example1.ts)
@[code](@/content/guides/cell-types/cell-type/angular/example1.html)

:::

:::

::: only-for vue

::: example #example1 :vue3

@[code](@/content/guides/cell-types/cell-type/vue/example1.vue)

:::

:::

## Empty cells

It's worth to mention that values such as `''` (empty string), `null` and `undefined` are considered empty values. Cells with empty values are displayed in a similar way for most of the data types (see below).

The value of a cleared cell depends on how you cleared it. For every case, see [Empty cell values](@/guides/getting-started/binding-to-data/binding-to-data.md#empty-cell-values).

A cell that you never filled in keeps the value it was loaded with, so it can differ from a cell you filled in and then cleared. To store one kind of empty value for every way of clearing a cell, set the [`emptyValue`](@/api/options.md#emptyvalue) option.

::: only-for javascript

::: example #example2 --js 1 --ts 2

@[code](@/content/guides/cell-types/cell-type/javascript/example2.js)
@[code](@/content/guides/cell-types/cell-type/javascript/example2.ts)

:::

:::

::: only-for react

::: example #example2 :react --js 1 --ts 2

@[code](@/content/guides/cell-types/cell-type/react/example2.jsx)
@[code](@/content/guides/cell-types/cell-type/react/example2.tsx)

:::

:::

::: only-for angular

::: example #example2 :angular --ts 1 --html 2

@[code](@/content/guides/cell-types/cell-type/angular/example2.ts)
@[code](@/content/guides/cell-types/cell-type/angular/example2.html)

:::

:::

::: only-for vue

::: example #example2 :vue3

@[code](@/content/guides/cell-types/cell-type/vue/example2.vue)

:::

:::

Empty cells may be treated differently in different contexts, for example, the [`ColumnSorting`](@/api/columnSorting.md) plugin has `sortEmptyCells` option which is responsible for establishing whether empty cells should be sorted like non-empty cells.

## Set different cell types in one column

Use the [`cells`](@/api/options.md#cells) option to assign a different cell type to each row in a column. The following example creates a project settings form with `dropdown`, `numeric`, `intl-date`, `checkbox`, `text`, `handsontable`, and `password` cell types.

:::: only-for javascript

::: example #example3 --js 1 --ts 2

@[code](@/content/guides/cell-types/cell-type/javascript/example3.js)
@[code](@/content/guides/cell-types/cell-type/javascript/example3.ts)

:::

::::

:::: only-for react

::: example #example3 :react --js 1 --ts 2

@[code](@/content/guides/cell-types/cell-type/react/example3.jsx)
@[code](@/content/guides/cell-types/cell-type/react/example3.tsx)

:::

::::

:::: only-for angular

::: example #example3 :angular --ts 1 --html 2

@[code](@/content/guides/cell-types/cell-type/angular/example3.ts)
@[code](@/content/guides/cell-types/cell-type/angular/example3.html)

:::

::::

:::: only-for vue

::: example #example3 :vue3

@[code](@/content/guides/cell-types/cell-type/vue/example3.vue)

:::

::::

## Related

<div class="boxes-list">

- [Autocomplete cell type](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md)
- [Checkbox cell type](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md)
- [Date cell type](@/guides/cell-types/date-cell-type/date-cell-type.md)
- [Date-time cell type](@/guides/cell-types/datetime-cell-type/datetime-cell-type.md)
- [Dropdown cell type](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md)
- [Handsontable cell type](@/guides/cell-types/handsontable-cell-type/handsontable-cell-type.md)
- [MultiSelect cell type](@/guides/cell-types/multiselect-cell-type/multiselect-cell-type.md)
- [Numeric cell type](@/guides/cell-types/numeric-cell-type/numeric-cell-type.md)
- [Password cell type](@/guides/cell-types/password-cell-type/password-cell-type.md)
- [Select cell type](@/guides/cell-types/select-cell-type/select-cell-type.md)
- [Text cell type](@/guides/cell-types/text-cell-type/text-cell-type.md)
- [Time cell type](@/guides/cell-types/time-cell-type/time-cell-type.md)

</div>

## Related articles

**Related guides**

<div class="boxes-list">

- [Cell function](@/guides/cell-functions/cell-function/cell-function.md)
- [Cell editor](@/guides/cell-functions/cell-editor/cell-editor.md)
- [Cell renderer](@/guides/cell-functions/cell-renderer/cell-renderer.md)
- [Cell validator](@/guides/cell-functions/cell-validator/cell-validator.md)
- [Custom cells](@/guides/cell-functions/custom-cells/custom-cells.md)
- [Cell type recipes](@/recipes/cell-types/cell-types.md)

</div>

**Configuration options**

<div class="boxes-list">

- [editor](@/api/options.md#editor)
- [renderer](@/api/options.md#renderer)
- [type](@/api/options.md#type)
- [validator](@/api/options.md#validator)

</div>

**Core methods**

<div class="boxes-list">

- [getCellEditor()](@/api/core.md#getcelleditor)
- [getCellMeta()](@/api/core.md#getcellmeta)
- [getCellMetaAtRow()](@/api/core.md#getcellmetaatrow)
- [getCellsMeta()](@/api/core.md#getcellsmeta)
- [getCellRenderer()](@/api/core.md#getcellrenderer)
- [getCellValidator()](@/api/core.md#getcellvalidator)
- [getDataType()](@/api/core.md#getdatatype)
- [setCellMeta()](@/api/core.md#setcellmeta)
- [setCellMetaObject()](@/api/core.md#setcellmetaobject)
- [removeCellMeta()](@/api/core.md#removecellmeta)

</div>

**Hooks**

<div class="boxes-list">

- [afterBeginEditing](@/api/hooks.md#afterbeginediting)
- [afterGetCellMeta](@/api/hooks.md#aftergetcellmeta)
- [afterGetColumnHeaderRenderers](@/api/hooks.md#aftergetcolumnheaderrenderers)
- [afterGetRowHeaderRenderers](@/api/hooks.md#aftergetrowheaderrenderers)
- [afterSetCellMeta](@/api/hooks.md#aftersetcellmeta)
- [afterValidate](@/api/hooks.md#aftervalidate)
- [afterRenderer](@/api/hooks.md#afterrenderer)
- [beforeGetCellMeta](@/api/hooks.md#beforegetcellmeta)
- [beforeRenderer](@/api/hooks.md#beforerenderer)
- [beforeSetCellMeta](@/api/hooks.md#beforesetcellmeta)
- [beforeValidate](@/api/hooks.md#beforevalidate)

</div>
