---
type: how-to
title: Migrating from 10.0 to 11.0
metaTitle: Migrate from 10.0 to 11.0 - JavaScript Data Grid | Handsontable
description: Migrate from Handsontable 10.0 to Handsontable 11.0, released on November 17, 2021.
permalink: /migration-from-10.0-to-11.0
canonicalUrl: /migration-from-10.0-to-11.0
pageClass: migration-guide
react:
  metaTitle: Migrate from 10.0 to 11.0 - React Data Grid | Handsontable
angular:
  metaTitle: Migrate from 10.0 to 11.0 - Angular Data Grid | Handsontable
vue:
  metaTitle: Migrate from 10.0 to 11.0 - Vue Data Grid | Handsontable
searchCategory: Guides
category: Upgrade and migration
---
Migrate from Handsontable 10.0 to Handsontable 11.0, released on November 17, 2021.

The migration codemod automates part of this migration. It raises the version ranges in `package.json` and reports the other changes. To run it, see:

- [How to run the migration codemod](@/guides/upgrade-and-migration/migration-codemod/migration-codemod.md)

More information about this release can be found in the [`11.0.0` release blog post](https://handsontable.com/blog/handsontable-11.0.0-modularization-for-react-angular-and-vue).<br/>
For a detailed list of changes in this release, see the [Changelog](@/guides/upgrade-and-migration/changelog/changelog.md#_11-0-0).

[[toc]]

::: only-for javascript

## Step 1: React, Angular, Vue – register your modules

Starting with Handsontable 11.0.0, the [React wrapper](@/react/guides/getting-started/introduction/introduction.md), the [Angular wrapper](@/angular/guides/getting-started/introduction/introduction.md), and the [Vue wrapper](@/vue/guides/getting-started/installation/installation.md) support [modularization](@/guides/tools-and-building/modules/modules.md).

If you don't use any of the wrappers, you don't need to change anything.

### Using all modules

To continue using all Handsontable modules with your wrapper, register them with the new `registerAllModules()` method.

In the entry point file of your application, add the following code:
```js
// import the registerAllModules() method
import { registerAllModules } from 'handsontable/registry';

// register all Handsontable modules
registerAllModules();
```

### Using individual modules

To start using individual Handsontable modules with your wrapper, see the following guides:
- [Using modules with React](@/react/guides/tools-and-building/modules/modules.md)
- [Using modules with Angular](@/angular/guides/tools-and-building/modules/modules.md)
- [Using modules with Vue](@/vue/guides/tools-and-building/modules/modules.md)

:::

::: only-for react

## Step 1: Register your modules

Starting with version 11.0.0, Handsontable's React wrapper supports [modularization](@/guides/tools-and-building/modules/modules.md).

### Using all modules

To continue using all Handsontable modules, register them with the new `registerAllModules()` method.

In the entry point file of your application, add the following code:
```js
// import the registerAllModules() method
import { registerAllModules } from 'handsontable/registry';

// register all Handsontable modules
registerAllModules();
```

### Using individual modules

To see how to benefit from using individual Handsontable modules, see the [Modules](@/guides/tools-and-building/modules/modules.md) guide.

:::

## Step 2: Adapt to the type definition changes

In Handsontable 11.0.0, Handsontable reorganizes the TypeScript definitions files and improves the overall consistency of the types.

For more details, see [this pull request](https://github.com/handsontable/handsontable/pull/8875).

### TypeScript definitions files

#### Before

Before, all TypeScript definitions were kept in one file in the root directory: `/handsontable.d.ts`.

The only way to import types was to get all of them by importing the `Handsontable` package:

```ts
import Handsontable from 'handsontable';
```

#### Now

Now, each module has its own TypeScript definitions file. They're all kept in a new directory called `types`: `/handsontable/types`.

You can still import all of Handsontable's type definitions in the same as way as before. Additionally, you can also import individual modules from within the Handsontable package, with correct types:

```ts
import Handsontable from 'handsontable/base';
import { registerPlugin, HiddenRows } from 'handsontable/plugins';
```

### Editors' interfaces

Handsontable 11.0.0 changes the editors' interfaces to improve type consistency.

#### Before

```ts
class CustomEditor extends Handsontable.editors.BaseEditor implements Handsontable._editors.Base ()
```

#### Now

```ts
class CustomEditor extends Handsontable.editors.BaseEditor implements Handsontable.editors.BaseEditor ()
```

## Step 3: Adapt to the `populateFromArray()` method's changes

The [`populateFromArray()`](@/api/core.md#populatefromarray) method works differently now, when its `method` argument is set to `shift_down` or `shift_right`.

For more details, see [this pull request](https://github.com/handsontable/handsontable/pull/8867).

### Before

- [`populateFromArray()`](@/api/core.md#populatefromarray) performed a separate [`spliceRow`](@/api/options.md#splicerow) action for each populated row, and a separate `spliceColumn` action for each populated column.
- The [`beforeChange`](@/api/hooks.md#beforechange) and [`afterChange`](@/api/hooks.md#afterchange) hooks trigger multiple times, separately for each populated row and column.
- The [`beforeChange`](@/api/hooks.md#beforechange) and [`afterChange`](@/api/hooks.md#afterchange) hooks trigger for each [`spliceRow`](@/api/options.md#splicerow) and `spliceColumn` action, with the `source` argument defined as [`spliceRow`](@/api/options.md#splicerow) or [`spliceCol`](@/api/core.md#splicecol).

::: only-for javascript

```js
new Handsontable(element, {
  afterChange: (changes, source) => {
    if (source === 'spliceRow' || source === 'spliceCol') {
      handleChange(changes[0]);
    }
  }
});
```

:::

::: only-for react

```jsx
<HotTable
  afterChange={(changes, source) => {
    if (source === 'spliceRow' || source === 'spliceCol') {
      handleChange(changes[0]);
    }
  }}
/>
```

:::

### Now

- [`populateFromArray()`](@/api/core.md#populatefromarray) populates rows and columns with one large operation.
- The [`beforeChange`](@/api/hooks.md#beforechange) and [`afterChange`](@/api/hooks.md#afterchange) hooks are triggered only once, for all populated rows and columns.
- The [`beforeChange`](@/api/hooks.md#beforechange) and [`afterChange`](@/api/hooks.md#afterchange) hooks are triggered directly by the [`populateFromArray()`](@/api/core.md#populatefromarray) method, with the `source` argument defined as `populateFromArray`.

::: only-for javascript

```js
new Handsontable(element, {
  afterChange: (changes, source) => {
    if (source === 'populateFromArray') {
      changes.forEach(change =>  handleChange(change))
    }
  }
});
```

:::

::: only-for react

```jsx
<HotTable
  afterChange={(changes, source) => {
    if (source === 'populateFromArray') {
      changes.forEach(change =>  handleChange(change))
    }
  }}
/>
```

:::

## Result

Your application now runs on Handsontable 11.0.
