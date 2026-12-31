---
menuTagVersion: "19.0"
type: how-to
title: License key
metaTitle: License key | Handsontable DataGrid for JavaScript
description: Activate Handsontable DataGrid by passing your license key in the configuration object. Get a trial key, a free license for non-commercial projects, or a commercial license.
permalink: /license-key
canonicalUrl: /license-key
react:
  metaTitle: License key | Handsontable DataGrid for React
angular:
  metaTitle: License key | Handsontable DataGrid for Angular
vue:
  metaTitle: License key | Handsontable DataGrid for Vue
searchCategory: Guides
category: Getting started
menuTag: updated
---
Activate Handsontable DataGrid by passing your license key in the configuration object. Get a trial key, a free license for non-commercial projects, or a commercial license.

[[toc]]

## Overview

Handsontable needs a license key. The key you need depends on how you use the grid: evaluation, non-commercial use, or commercial use.

We require you to specify which terms apply to your usage, by passing a license key in Handsontable's [`licenseKey`](@/api/options.md#licensekey) configuration option.

## Commercial license

If you use the paid version of Handsontable, pass the license key delivered to you after the purchase in the [`licenseKey`](@/api/options.md#licensekey) option. Pass the whole key, exactly as you received it.

A key is text that can span several lines and contain quotes, so don't paste it into a quoted string. Store it in an environment variable, on one line, and read it from there. The examples below use a [Vite](https://vite.dev/guide/env-and-mode) variable named `VITE_HANDSONTABLE_LICENSE_KEY`. See [License key format](#license-key-format) for how to store a key in a `.env` file.

::: only-for javascript

```js
const settings = {
  licenseKey: import.meta.env.VITE_HANDSONTABLE_LICENSE_KEY,
  //... other options
}
```

:::

::: only-for react

```jsx
<HotTable licenseKey={import.meta.env.VITE_HANDSONTABLE_LICENSE_KEY} />
```

:::

::: only-for angular

Keep the key in your environment file and pass it through `GridSettings` in your component:

```ts
import { GridSettings } from "@handsontable/angular-wrapper";
import { environment } from "../environments/environment";

readonly gridSettings: GridSettings = {
  licenseKey: environment.handsontableLicenseKey,
};
```

```html
<hot-table [settings]="gridSettings"></hot-table>
```

Or set the key once for every grid in your app with `HOT_GLOBAL_CONFIG`:

```ts
import { ApplicationConfig, provideZoneChangeDetection } from "@angular/core";
import { HOT_GLOBAL_CONFIG, HotGlobalConfig } from "@handsontable/angular-wrapper";
import { environment } from "../environments/environment";

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    {
      provide: HOT_GLOBAL_CONFIG,
      useValue: { license: environment.handsontableLicenseKey } as HotGlobalConfig,
    },
  ],
};
```

:::

::: only-for vue

Pass the license key as a prop:

```vue
<script setup>
const licenseKey = import.meta.env.VITE_HANDSONTABLE_LICENSE_KEY;
</script>

<template>
  <HotTable :licenseKey="licenseKey" />
</template>
```

Or include it in the settings object passed to `:settings`:

```vue
<script setup>
  const hotSettings = ref({
    licenseKey: import.meta.env.VITE_HANDSONTABLE_LICENSE_KEY,
    // ... other options
  });
</script>

<template>
  <HotTable :settings="hotSettings" />
</template>
```

:::

## Placeholder in code examples

The code examples in this documentation carry no license key. A commented-out line marks where the key goes:

::: only-for javascript

```js
const settings = {
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
  //... other options
}
```

:::

::: only-for react

```jsx
<HotTable
  // licenseKey="your-license-key" // get a key at https://handsontable.com/pricing/
  autoWrapRow={true}
  autoWrapCol={true}
/>
```

:::

::: only-for angular

```ts
readonly gridSettings: GridSettings = {
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
};
```

:::

::: only-for vue

```html
<!-- license-key="your-license-key" (get a key at https://handsontable.com/pricing/) -->
<HotTable />
```

:::

To use an example in your own project, uncomment the line and replace `your-license-key` with your key. Without a key, the grid shows a [blocking screen](#notifications).

The live examples on handsontable.com run without a key, so the commented-out line changes nothing there.

## License key format

A license key is plain-English text that states what you licensed, followed by a bracketed block that the grid reads:

```text
This is a Handsontable license key for Acme Corp, issued on 2026-08-12 for the "Acme Portal"
project. It includes 1 license:

> 1. Subscription license under Handsontable Subscription License Agreement 2.0 of 2022-05-21, for
     Handsontable on the Enterprise package, for internal use, valid until 2027-08-12 (UTC). Use
     after that date is not permitted. To renew, contact sales@handsontable.com.

[eyJwcm9kdWN0cyI6eyJoYW5kc29udGFibGUi...3a4f8361]
```

Pass the whole key, exactly as you received it:

- Spaces and line breaks don't matter, so you can put the key on one line.
- Don't edit or remove the text, and don't pass the bracketed block alone. The key becomes invalid.
- Don't paste the key into a quoted string. It contains double quotes and can contain apostrophes. Read it from an environment variable instead, as in [Commercial license](#commercial-license).
- In a `.env` file, put the key on one line and wrap it in single quotes (`'...'`), or in backticks if the key text contains an apostrophe. Don't escape the quotes inside the key (`\"`).

In Handsontable 18.1, also keep the bracketed block on one line, with no spaces in it.

Keys in the 25-character format keep working without any change.

## License types

### Trial

A trial key turns on every feature of Handsontable, including Excel import and export. During the trial, the grid shows the Handsontable badge in its top-left corner. Hover over the badge to see how many days remain. The console shows the same countdown.

After the trial ends, a message appears next to the badge and below the grid. Once the grace period also passes, a blocking screen replaces the grid. To keep using Handsontable, contact our [Sales Team](https://handsontable.com/get-a-quote).

### Subscription

A subscription key works until the end of its expiration date, in UTC. The console warns you before that date and reports an error after it. The grid itself shows no message. To renew, contact our [Sales Team](https://handsontable.com/get-a-quote).

### Perpetual

A perpetual key works with every Handsontable version released on or before its maintenance end date, with no time limit and offline. A newer version shows an error in the console and a notice below the table.

### Powered by Handsontable DataGrid bar

A key whose license terms ask for it shows a bar below the table that reads
"Powered by Handsontable DataGrid" next to the Handsontable logo. The bar links to
[handsontable.com](https://handsontable.com) and sits below any license message.

The bar is not a warning, and no option turns it off. A key issued through the
[sponsorship program](https://handsontable.com/sponsorship/) carries this term, so it shows the bar.
The grid keeps the height you set: the bar takes its room from the grid, as the pagination bar does.

<div class="hot-license-preview" data-state="powered-by"></div>

::: only-for hidden

<!-- Hidden: Handsontable sells one tier and no add-ons today. The tier matrix generator still
     writes between the license-tiers markers below, so the block stays in the source. -->

## Keys that name a tier

An entitlement key can name a tier. Handsontable has one tier, Professional, and it includes every
feature. The grid turns on the features of the tiers the key names and keeps every other feature off. A key that names no tier turns on every feature, as every key did
before 19.0. The 25-character keys also turn on every feature.

The table lists the tier that includes each feature. For prices, see the
[pricing page](https://handsontable.com/pricing).

<!-- license-tiers:start -->

| Feature | Professional |
| --- | :---: |
| Data grid | Yes |
| Async values | Yes |
| Auto column size | Yes |
| Auto link | Yes |
| Auto row header size | Yes |
| Auto row size | Yes |
| Autofill | Yes |
| Bind rows with headers | Yes |
| Checkbox header | Yes |
| Collapsible columns | Yes |
| Column freezing | Yes |
| Column menu | Yes |
| Column moving | Yes |
| Column resizing | Yes |
| Column sorting | Yes |
| Column stretching | Yes |
| Column summary | Yes |
| Comments | Yes |
| Context menu | Yes |
| Copy and paste | Yes |
| Custom borders | Yes |
| Data provider | Yes |
| Dialog | Yes |
| Drag to scroll | Yes |
| Editable headers | Yes |
| Empty data state | Yes |
| Export to file | Yes |
| Filters | Yes |
| Formula builder | Yes |
| Formulas | Yes |
| Freeze bar | Yes |
| Hidden columns | Yes |
| Hidden rows | Yes |
| Import from file | Yes |
| Loading | Yes |
| Merge cells | Yes |
| Move cells | Yes |
| Multi-column sorting | Yes |
| Nested headers | Yes |
| Nested rows | Yes |
| Notifications | Yes |
| Pagination | Yes |
| Pending changes | Yes |
| Row moving | Yes |
| Row resizing | Yes |
| Row selection | Yes |
| Search | Yes |
| Selection handles | Yes |
| Sheets bar | Yes |
| Trim rows | Yes |
| Undo and redo | Yes |
| View state | Yes |
| Cell type: Autocomplete | Yes |
| Cell type: Checkbox | Yes |
| Cell type: Date | Yes |
| Cell type: Date (Intl) | Yes |
| Cell type: Date and time (Intl) | Yes |
| Cell type: Dropdown | Yes |
| Cell type: Handsontable | Yes |
| Cell type: Multiselect | Yes |
| Cell type: Numeric | Yes |
| Cell type: Password | Yes |
| Cell type: Select | Yes |
| Cell type: Text | Yes |
| Cell type: Time | Yes |
| Cell type: Time (Intl) | Yes |
| XLSX export | Yes |
| XLSX import | Yes |
| XLSX: Cell styles | Yes |
| XLSX: Comments | Yes |
| XLSX: Conditional formatting | Yes |
| XLSX: Data validation | Yes |
| XLSX: Formulas | Yes |
| XLSX: Import report | Yes |
| XLSX: Number formats | Yes |
| XLSX: Sheet layout | Yes |
| XLSX: Sheet protection | Yes |

<!-- license-tiers:end -->

When your key names a tier and your grid turns on a plugin that tier does not include:

- The plugin stays off. The rest of the grid works, and the grid is not locked.
- The console shows one error, and the same message appears below the grid. See
  [Feature not included in the license key](#feature-not-included-in-the-license-key).
- The option keeps the value you set, so `getSettings()` still returns it. Pass a key whose tier
  includes the feature through [`updateSettings()`](@/api/core.md#updatesettings), and the plugin
  turns on.
- The plugin's methods work as they do for a plugin whose option is off. Some of them throw, because
  the plugin never started, so do not call the methods of a plugin your tier does not include.

This applies to the plugins that are on by default too: [`CopyPaste`](@/api/copyPaste.md),
[`UndoRedo`](@/api/undoRedo.md), [`Autofill`](@/api/autofill.md),
[`AutoColumnSize`](@/api/autoColumnSize.md), and [`DragToScroll`](@/api/dragToScroll.md).

Four plugins are on in every grid: [`ExportFile`](@/api/exportFile.md),
[`ImportFile`](@/api/importFile.md), [`ViewState`](@/api/viewState.md), and
[`CheckboxHeader`](@/api/checkboxHeader.md). They check the key when you use them. A method of
`ExportFile`, `ImportFile`, or `ViewState` that your tier does not cover throws an error with the
same message, and a header checkbox your tier does not cover is not drawn.

A key issued for use in an application for external users silences the console and the bar, so on
such a key a missing feature is off with no message.

Tiers can be added after your version of Handsontable is released. Your version does not know such
a tier, so a key that names only that tier turns off the plugins and the parts of the XLSX add-on in
the table, and reports them as missing. The grid itself keeps working. To use the key, upgrade to a
Handsontable version released after the tier was added.

A key that names only a tier that was removed, such as `standard`, unlocks nothing in any version.
Reissue the key with `tier:professional`.

The `handsontable` package lists every feature with the tiers that include it in
`dist/manifest.json`.

## XLSX add-on

An additional add-on extends Excel import and export. Available as a bundle, it carries formulas,
styles, layout (column widths, row heights, merged cells, and frozen panes), number formats,
comments, conditional formatting, data validation, and sheet protection into and out of `.xlsx`
files. The Professional tier includes the whole add-on. The table in
[Keys that name a tier](#keys-that-name-a-tier) lists it in the rows that start with `XLSX`. See the
[pricing page](https://handsontable.com/pricing) for prices.

A key that names no tier includes the whole add-on, so keys issued before 19.0 work as before. When
your key names only a tier that your version does not know, the add-on is off: the import and
export methods throw, and `supportsImportFormat('xlsx')` and `supportsExportFormat('xlsx')` return
`false`.

:::

## Result

Your grid is now licensed. A valid commercial key shows no license lock and no expiry notice.

## The validation process

Handsontable checks the key in the browser and never connects to a server. A trial or subscription key is checked against the current date, in UTC. A perpetual key and a key in the 25-character format are checked against the release date of your Handsontable version.

## Notifications

When your license key is missing, invalid, or expired, Handsontable shows a notice:

- **Missing or invalid key:** a modal that can't be closed covers the grid, and the console prints a warning. The rest of your page keeps working. Pass a valid key to remove the modal.
- **Expired perpetual key or 25-character key:** a notice below the table and a message in the console. Every feature keeps working.
- **Expired trial key:** a notice next to the badge and below the grid, and an error in the console. After the grace period, a blocking screen replaces the grid.
- **Lapsed subscription:** an error in the console only.

This site never locks its own grids, so the previews below draw each notice with the same code that Handsontable runs.

### Missing license key

<div class="hot-license-message">
<p class="hot-license-message__label">Blocking modal</p>

The license key for Handsontable DataGrid is missing. Use your purchased key to activate the product. Read more about it in the documentation, or contact us at support@handsontable.com.

</div>

<div class="hot-license-message hot-license-message--console">
<p class="hot-license-message__label">Console warning</p>

The license key for Handsontable DataGrid is missing. Use your purchased key to activate the product.<br>
To set up your license key, see https://handsontable.com/docs/javascript-data-grid/license-key/.<br>
To get a free trial key, go to https://handsontable.com/evaluation/.<br>
For a non-commercial project, apply for a sponsored license at https://handsontable.com/sponsorship/.<br>
If you need any help, contact us at support@handsontable.com.

</div>

<div class="hot-license-preview" data-state="missing"></div>

### Invalid license key

<div class="hot-license-message">
<p class="hot-license-message__label">Blocking modal</p>

The license key for Handsontable DataGrid is invalid. Read more in the documentation on how to install it properly, or contact us at support@handsontable.com.

</div>

<div class="hot-license-message hot-license-message--console">
<p class="hot-license-message__label">Console warning</p>

The license key for Handsontable DataGrid is invalid.<br>
To set up your license key, see https://handsontable.com/docs/javascript-data-grid/license-key/.<br>
To get a free trial key, go to https://handsontable.com/evaluation/.<br>
For a non-commercial project, apply for a sponsored license at https://handsontable.com/sponsorship/.<br>
If you need any help, contact us at support@handsontable.com.

</div>

<div class="hot-license-preview" data-state="invalid"></div>

Since Handsontable 19.0, the `non-commercial-and-evaluation` key shows this message too. To keep using Handsontable, pass a key from
[Get a license key](#get-a-license-key).

### Expired license key

A key in the 25-character format says:

<div class="hot-license-message">
<p class="hot-license-message__label">Below the grid</p>

The license key for Handsontable DataGrid expired on `[expiration_date]`, and is not valid for the installed version `[handsontable_version]`. Renew your license key or downgrade to a version released prior to `[expiration_date]`. If you need any help, contact us at `[email]`.

</div>

<div class="hot-license-message hot-license-message--console">
<p class="hot-license-message__label">Console warning</p>

The license key for Handsontable DataGrid expired on `[expiration_date]`, and is not valid for the installed version `[handsontable_version]`. Renew your license key at handsontable.com or downgrade to a version released prior to `[expiration_date]`. If you need any help, contact us at `[email]`.

</div>

A perpetual key says:

<div class="hot-license-message">
<p class="hot-license-message__label">Below the grid and in the console</p>

The license key for Handsontable DataGrid expired on `[expiration_date]`, and is not valid for the installed version `[handsontable_version]`. Renew your license key or downgrade to a version released on or before `[expiration_date]`. If you need any help, contact us at `[email]`.

</div>

A lapsed subscription says:

<div class="hot-license-message hot-license-message--console">
<p class="hot-license-message__label">Console error</p>

Your Handsontable DataGrid subscription license expired on `[expiration_date]` (UTC). To continue using the software, contact sales@handsontable.com to purchase a valid license key.

</div>

::: only-for hidden

<!-- Hidden: no key names a tier today, so no grid shows this message. -->

### Feature not included in the license key

<div class="hot-license-message">
<p class="hot-license-message__label">Below the grid and in the console</p>

The license key for Handsontable DataGrid does not include these features: `[features]`. They are turned off. To add them, contact `[email]`.

</div>

In the console, `[features]` lists each missing feature as its name and token, for example
`Filters (feat:filters)`. Below the table, it lists the names only, for example `Filters`.

The documentation page shows both in a live preview, for a key without the `Filters` plugin:

<div class="hot-license-preview" data-state="missing-feature"></div>

:::

## Get a license key

- **Evaluation:** start a free trial. Fill in the [trial form](https://handsontable.com/evaluation/). The key is issued automatically and arrives by email, usually within a few minutes. A trial key turns on every feature. The trial covers internal evaluation outside production, runs once, and can't be renewed. During the trial, you can contact our technical support team. When it ends, you need a commercial license to keep using Handsontable.
- **Commercial use:** buy a commercial license. Contact our [Sales Team](https://handsontable.com/get-a-quote).
- **Non-commercial projects:** education, research, study, and personal projects with no commercial purpose may qualify for a free license. Apply through the [sponsorship program](https://handsontable.com/sponsorship/): tell us what the project does and how you use Handsontable. We review each application by hand, which usually takes two business days, and send the key with a License Confirmation by email. The key is valid for one year. 60 days before the year ends, we check that the project is still non-commercial, and you can renew it. The key carries the term for the [Powered by Handsontable DataGrid bar](#powered-by-handsontable-datagrid-bar), so a grid with it shows the bar.

## FAQ

### How do I update the license key in many tables at once?

There's no built-in method to update all existing instances automatically. You have two options.

**Before creating any instances:** keep the key in one place, so every new instance picks it up. A grid created without a key shows the license lock.

::: only-for javascript

Handsontable has no global default for `licenseKey`. Store the key in a constant and pass it to every grid:

```js
const LICENSE_KEY = 'your-new-key';

let hot1 = new Handsontable(container1, { ...settings1, licenseKey: LICENSE_KEY });
let hot2 = new Handsontable(container2, { ...settings2, licenseKey: LICENSE_KEY });
```

:::

::: only-for react

Handsontable has no global default for `licenseKey`. Store the key in a constant and pass it to every `HotTable`:

```jsx
const LICENSE_KEY = 'your-new-key';

<>
  <HotTable {...settings1} licenseKey={LICENSE_KEY} />
  <HotTable {...settings2} licenseKey={LICENSE_KEY} />
</>
```

:::

::: only-for angular

Pass the key as `license` in the `HOT_GLOBAL_CONFIG` provider. Every `hot-table` in the application picks it up, except a table that sets its own `licenseKey` in its `settings`:

```ts
import { ApplicationConfig } from '@angular/core';
import { HOT_GLOBAL_CONFIG } from '@handsontable/angular-wrapper';

export const appConfig: ApplicationConfig = {
  providers: [{ provide: HOT_GLOBAL_CONFIG, useValue: { license: 'your-new-key' } }],
};
```

:::

::: only-for vue

Handsontable has no global default for `licenseKey`. Store the key in a constant and pass it to every `HotTable`:

```html
<script setup>
const LICENSE_KEY = 'your-new-key';
</script>

<template>
  <hot-table :settings="settings1" :license-key="LICENSE_KEY" />
  <hot-table :settings="settings2" :license-key="LICENSE_KEY" />
</template>
```

:::

**For instances that already exist:** Handsontable checks the license key once, when it creates an instance, so [`updateSettings()`](@/api/core.md#updatesettings) does not change the license status, the notices, or the console messages of a running grid. To apply a new key, destroy each instance and create it again with the new key, looping through them manually. Re-creating an instance resets its UI state, such as sorting, filters, selection, and undo history.

::: only-for javascript

To re-create an instance, destroy it and construct it again with the new key:

```js
hot1.destroy();
hot1 = new Handsontable(container1, { ...settings1, licenseKey: 'your-new-key' });

hot2.destroy();
hot2 = new Handsontable(container2, { ...settings2, licenseKey: 'your-new-key' });
```

:::

::: only-for react angular vue

The wrapper component creates its instance once, when it mounts. A later change to its `licenseKey` goes through `updateSettings()`, so it doesn't change the license status. Remount the component instead, for example by changing its `key` in React, toggling `*ngIf` in Angular, or toggling `v-if` in Vue.

:::

### What happens if I keep using a stale (expired) license key?

What you can do depends on your license type:

- **Subscription license:** once your subscription expires, you can no longer use Handsontable. Renew your subscription to keep using the grid.
- **Perpetual license:** you can keep using any version of Handsontable that was released on or before the day your license expired. You won't be able to upgrade to versions released after that date.

If you load a version that your license doesn't cover, what you see depends on your license type. A perpetual license shows a console error and a [notice bar](#expired-license-key) below the grid. A key in the 25-character format shows a console warning and the same notice bar. A lapsed subscription shows a console error only. To keep support and access to updates, keep your license up to date.

### What will I see if I update to a newer version with a stale key?

If your perpetual license key, or your key in the 25-character format, is expired and you update to a version of Handsontable released after it expired, you'll see:

- A message in the browser console (see [Expired license key](#expired-license-key)): an error for a perpetual key, a warning for a 25-character key.
- A notice bar below the table saying the license key expired.

A lapsed subscription works differently: see the previous question.

All features still work, but you're not entitled to use that version under an expired license. To remove the message and the notice bar, either downgrade to the last version released while your license was still active, or renew the license.

## Related articles

### Related guides

<div class="boxes-list gray">

- [Software license](@/guides/technical-specification/software-license/software-license.md)
- [Export to Excel](@/guides/accessories-and-menus/export-to-excel/export-to-excel.md)
- [Import from Excel](@/guides/accessories-and-menus/import-from-excel/import-from-excel.md)

</div>

### Related API reference

<div class="boxes-list gray">

- Configuration options:
  - [`licenseKey`](@/api/options.md#licensekey)

</div>

---

::: tip Trademark notice
Microsoft® and Excel® are registered trademarks of Microsoft Corporation.
:::
