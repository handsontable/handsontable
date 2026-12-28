---
type: how-to
title: Migrating from 6.2 to 7.0
metaTitle: Migrating from 6.2 to 7.0 - JavaScript Data Grid | Handsontable
description: Migrate from Handsontable 6.2, the last MIT-licensed version, to Handsontable 7.0, released on March 6, 2019.
permalink: /migration-from-6.2-to-7.0
canonicalUrl: /migration-from-6.2-to-7.0
pageClass: migration-guide
react:
  metaTitle: Migrate from 6.2 to 7.0 - React Data Grid | Handsontable
angular:
  metaTitle: Migrate from 6.2 to 7.0 - Angular Data Grid | Handsontable
vue:
  metaTitle: Migrate from 6.2 to 7.0 - Vue Data Grid | Handsontable
searchCategory: Guides
category: Upgrade and migration
---
Migrate from Handsontable 6.2, the last MIT-licensed version, to Handsontable 7.0, released on March 6, 2019.

Version 7.0 merges Handsontable Pro into Handsontable. It also replaces the MIT license with a custom,
source-available license that is free for non-commercial use, and asks every app for a license key. Read
[Before you upgrade](#before-you-upgrade) first. The code changes are small, and each one lists who it affects and
what to do.

For a full list of changes in this release, see the [Changelog](@/guides/upgrade-and-migration/changelog-7/changelog-7.md#_7-0-0).

[[toc]]

## Before you upgrade

| Change | Affects | Do |
| --- | --- | --- |
| [A license key is required](#a-license-key-is-required) | Apps that use the MIT-licensed `handsontable` package. Handsontable Pro already had `licenseKey` | Check the new license terms, get a license key, and pass it in `licenseKey` |
| [Handsontable Pro is merged into Handsontable](#handsontable-pro-is-merged-into-handsontable) | Apps that install `handsontable-pro` or a `@handsontable-pro/*` wrapper | Install `handsontable` and the `@handsontable/*` wrapper instead |
| [`selectCellByProp()` is removed](#selectcellbyprop-is-removed) | Calls to `selectCellByProp()` | Call `selectCell()` with the same arguments |
| [TypeScript typings use a default export](#typescript-typings-use-a-default-export) | TypeScript projects | Import Handsontable as a default import |
| [Trim Rows and Hidden Rows/Columns hooks changed](#trim-rows-and-hidden-rows-and-columns-hooks-changed) | Apps that listen to `afterTrimRow` or `afterUntrimRow`, or hide rows or columns by index | Update the hook callbacks and check the indexes you pass |
| [Bower is no longer supported](#bower-is-no-longer-supported) | Apps that install Handsontable with Bower | Install with npm or load it from a CDN |

### 1. A license key is required

The `handsontable` package is MIT-licensed in 6.2 and does not check for a license key. From 7.0, two things change:

- **The license:** Handsontable is source-available instead of open source. A custom license, free for non-commercial
  use, replaces the MIT license. Commercial use needs a commercial license.
- **The key:** Handsontable needs a license key in the [`licenseKey`](@/api/options.md#licensekey) option. In 7.0, a
  grid without a key still works, but it shows a notice under the table and logs a warning in the console.

Handsontable Pro 6.2 already had the `licenseKey` option, so a Pro app keeps passing its key there.

```js
const hot = new Handsontable(container, {
  // ...your options
  licenseKey: 'your-license-key',
});
```

::: tip Community users: check the key you plan to use

The `'non-commercial-and-evaluation'` key works in 7.0, but not in every later version. Since
[18.1](@/guides/upgrade-and-migration/migrating-from-18.0-to-18.1/migrating-from-18.0-to-18.1.md), a missing or
invalid key blocks the grid. [19.0](@/guides/upgrade-and-migration/migrating-from-18.1-to-19.0/migrating-from-18.1-to-19.0.md#the-non-commercial-and-evaluation-license-key-no-longer-works)
no longer accepts `'non-commercial-and-evaluation'`. If you plan to upgrade past 18.0, get a trial key, a free
license for non-commercial projects, or a commercial license. See
[License key](@/guides/getting-started/license-key/license-key.md).

:::

### 2. Handsontable Pro is merged into Handsontable

From 7.0, there is one package: `handsontable`. It includes the features that were only in Handsontable Pro, such as
filters, nested headers, and hidden rows. The `handsontable-pro` package and its wrappers get no new versions.

Replace the packages, and install the major version listed here:

| 6.2 | 7.0 |
| --- | --- |
| `handsontable-pro` | `handsontable@7` |
| `@handsontable-pro/react` | `@handsontable/react@3` |
| `@handsontable-pro/angular` | `@handsontable/angular@4` |
| `@handsontable-pro/vue` | `@handsontable/vue@4` |

For example, for React:

```bash
npm uninstall handsontable-pro @handsontable-pro/react
npm install handsontable@7 @handsontable/react@3
```

Without a version, npm installs the latest wrapper, which does not support Handsontable 7. If you already use a
`@handsontable/*` wrapper with 6.2, update it to the version in the table.

Then update every import and file path that names `handsontable-pro`:

```js
// Before
import Handsontable from 'handsontable-pro';
import 'handsontable-pro/dist/handsontable.full.css';

// After
import Handsontable from 'handsontable';
import 'handsontable/dist/handsontable.full.css';
```

Paths to `<script>` and `<link>` files on a CDN change the same way.

### 3. `selectCellByProp()` is removed

The `selectCellByProp()` method was deprecated in 6.2 and is removed in 7.0.
[`selectCell()`](@/api/core.md#selectcell) takes a property name as the column argument, so pass it the same
arguments:

```js
// Before
hot.selectCellByProp(0, 'name');

// After
hot.selectCell(0, 'name');
```

### 4. TypeScript typings use a default export

The typings in `handsontable.d.ts` changed from `export = Handsontable` to `export default Handsontable`. Replace
imports that rely on `export =`:

```ts
// Before
import Handsontable = require('handsontable');
import * as Handsontable from 'handsontable';

// After
import Handsontable from 'handsontable';
```

### 5. Trim Rows and Hidden Rows and Columns hooks changed

These changes affect the Trim Rows, Hidden Rows, and Hidden Columns plugins, which were part of Handsontable Pro.

- The [`afterTrimRow`](@/api/hooks.md#aftertrimrow) and [`afterUntrimRow`](@/api/hooks.md#afteruntrimrow) hooks get
  new arguments: the current and destination trim configurations, whether the action is possible, and whether it
  changed anything. The new [`beforeTrimRow`](@/api/hooks.md#beforetrimrow) and
  [`beforeUntrimRow`](@/api/hooks.md#beforeuntrimrow) hooks run before the action.
- The Hidden Rows and Hidden Columns plugins get `before` and `after` hooks for hiding and unhiding, such as
  [`beforeHideRows`](@/api/hooks.md#beforehiderows) and [`afterHideColumns`](@/api/hooks.md#afterhidecolumns).
- The Hidden Rows and Hidden Columns plugins check the indexes you pass. In 6.2, a list with an invalid index, such
  as `[-1, 0, 1]`, still hid the valid rows. In 7.0, it hides nothing.

### 6. Bower is no longer supported

Handsontable 7.0 is not published to Bower. Install it with npm, or load it from a CDN. See
[Installation](@/guides/getting-started/installation/installation.md).

## Next steps

The next guide starts from 7.4, the last 7.x version. `handsontable@7` installs it. If you pinned an earlier 7.x version,
update to 7.4 first, and check the [7.x changelog](@/guides/upgrade-and-migration/changelog-7/changelog-7.md) for the
changes in between. Then continue with
[Migrating from 7.4 to 8.0](@/guides/upgrade-and-migration/migrating-from-7.4-to-8.0/migrating-from-7.4-to-8.0.md).
Upgrade one major version at a time, and run your app and tests after each step.
