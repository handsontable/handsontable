---
type: how-to
title: Installation
metaTitle: Installation | Handsontable DataGrid for JavaScript
description: Install Handsontable DataGrid through your preferred package manager, or import Handsontable's assets directly from a CDN.
permalink: /installation
canonicalUrl: /installation
tags:
  - quick start
react:
  metaTitle: Installation | Handsontable DataGrid for React
angular:
  metaTitle: Installation | Handsontable DataGrid for Angular
vue:
  metaTitle: Installation | Handsontable DataGrid for Vue
searchCategory: Guides
category: Getting started
---
::: only-for angular

Install Handsontable DataGrid through your preferred package manager, and control your grid through the `HotTableComponent` props.

:::

::: only-for javascript

Install Handsontable DataGrid through your preferred package manager, or import Handsontable's assets directly from a CDN.

:::

::: only-for react

Install Handsontable DataGrid through your preferred package manager, and control your grid through the `HotTable` component's props.

:::

::: only-for vue

Install Handsontable DataGrid through your preferred package manager, and control your grid through the `HotTable` component's props.

:::

[[toc]]

::: tip

Do you want to use formulas? The `Formulas` plugin runs on HyperFormula, a separate package with its own license. If you install Handsontable through a package manager, add HyperFormula yourself (the `handsontable.full.min.js` bundle already includes it). See [Formulas: Installation](@/guides/formulas/installation/installation.md).

:::

<div class="instalationPage">

::: only-for angular

## Prerequisites

- [Node.js](https://nodejs.org/) version 18 or newer
- Angular CLI version 16 or newer: `npm install -g @angular/cli`

## Get a license key

**[Get a free trial key](https://handsontable.com/evaluation/)** before you install Handsontable. You add the key to your grid in the steps below, and a grid without a valid key opens locked.

For a non-commercial project, [apply for a sponsored license](https://handsontable.com/sponsorship/). To compare all license types, see [License key](@/guides/getting-started/license-key/license-key.md#get-a-license-key).

## Install Handsontable

To install Handsontable locally using a package manager, run one of these commands:

<code-group>
  <code-block title="npm">

```bash
npm install handsontable @handsontable/angular-wrapper
```

  </code-block>
  <code-block title="Yarn">

```bash
yarn add handsontable @handsontable/angular-wrapper
```

  </code-block>
  <code-block title="pnpm">

```bash
pnpm add handsontable @handsontable/angular-wrapper
```

  </code-block>
</code-group>

## Install Skills for Claude Code

Skills for Claude Code give Claude AI deep knowledge of Handsontable's APIs, so it can build, configure, and debug your grid accurately. We recommend installing them alongside Handsontable.

In Claude Code, run:

```bash
/plugin marketplace add handsontable/handsontable-skills
/plugin install handsontable-skills@handsontable-skills
```

For more details, see [Skills for Claude Code](@/guides/ai-tools/skills-for-claude-code/skills-for-claude-code.md).

### Ask your agent to install Handsontable DataGrid

With the skills installed, you can ask your coding agent to do the setup. Paste this prompt into Claude Code, Codex, or another agent, from your project's root:

```text wrap
Set up Handsontable DataGrid in this Angular project with the handsontable skill.
Install handsontable and @handsontable/angular-wrapper if they're missing, and add a <hot-table> with column headers and five rows of sample data.
Then tell me how to run the project.
```

Check what the agent changed before you commit it, as with any generated code. The grid opens locked until you add a license key. See [License key](@/guides/getting-started/license-key/license-key.md#get-a-license-key). If the agent says the skill covers an older Handsontable version than the one you installed, install the skills again to get the latest version.

### Ask your agent to install Handsontable DataGrid

With the skills installed, you can ask your coding agent to do the setup. Paste this prompt into Claude Code, Codex, or another agent, from your project's root:

```text wrap
Set up Handsontable DataGrid in this Angular project with the handsontable skill.
Install handsontable and @handsontable/angular-wrapper if they're missing, and add a <hot-table> with column headers and five rows of sample data.
Then tell me how to run the project.
```

Check what the agent changed before you commit it, as with any generated code. The grid opens locked until you add a license key. See [License key](@/guides/getting-started/license-key/license-key.md#get-a-license-key). If the agent says the skill covers an older Handsontable version than the one you installed, install the skills again to get the latest version.

## Configure `app.config.ts`

In `app.config.ts`, register Handsontable's modules and set global configuration values via the `HOT_GLOBAL_CONFIG` token. You can modify these values at any time using `HotGlobalConfigService`, or override them per table. All properties of `HotGlobalConfig` are optional.

```ts
import { ApplicationConfig, provideZoneChangeDetection } from "@angular/core";
import {
  HOT_GLOBAL_CONFIG,
  HotGlobalConfig,
} from "@handsontable/angular-wrapper";
import { registerAllModules } from "handsontable/registry";
import { registerLanguageDictionary, enUS } from "handsontable/i18n";

registerAllModules();
registerLanguageDictionary(enUS);

const globalHotConfig: HotGlobalConfig = {
  // license: 'your-license-key', // get a key at https://handsontable.com/pricing/
  layoutDirection: "ltr",
  language: enUS.languageCode,
};

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    { provide: HOT_GLOBAL_CONFIG, useValue: globalHotConfig },
  ],
};
```

::: tip

Handsontable needs a license key. The `license` line is commented out, and a grid without a valid key opens locked. Uncomment it and add your key. To get a trial key, see [License key](@/guides/getting-started/license-key/license-key.md#get-a-license-key).

:::

To reduce the size of your JavaScript bundle, [import only the modules that you need](@/guides/tools-and-building/modules/modules.md) instead of calling `registerAllModules()`.

## Styles

Handsontable injects its core styles and the default `main` theme, so a grid renders styled without a stylesheet import. To use another theme, or to load a theme as a CSS file, see [Themes](@/guides/styling/themes/themes.md).

::: tip

Handsontable 17.0 and newer ships no stylesheets in `dist/`. Don't import `handsontable/dist/handsontable.full.min.css`: the file doesn't exist, and your build fails. For the removed legacy file, see [Legacy style](@/guides/styling/legacy-style/legacy-style.md).

:::

## Use the `HotTable` component

The main Handsontable component is called `HotTableComponent`. Import `HotTableModule` in your component and pass configuration via a `GridSettings` object:

```ts
import { Component } from "@angular/core";
import {
  GridSettings,
  HotTableModule,
} from "@handsontable/angular-wrapper";

@Component({
  standalone: true,
  imports: [HotTableModule],
  template: ` <div>
    <hot-table [data]="data" [settings]="gridSettings"></hot-table>
  </div>`,
})
export class HotTableWrapperComponent {
  readonly data = [
    ["SKU-4821", "Stainless Steel Water Bottle", "Harbor Goods", "Drinkware", "Seattle"],
    ["SKU-0093", "Wireless Mouse", "Alpine Supply Co.", "Electronics", "Denver"],
    ["SKU-1170", "Ergonomic Office Chair", "Cascade Distributors", "Furniture", "Portland"],
    ["SKU-2208", "USB-C Charging Cable", "Summit Trading", "Electronics", "Austin"],
    ["SKU-3341", "Aluminum Water Filter", "Northgate Wholesale", "Drinkware", "Minneapolis"],
  ];
  readonly gridSettings: GridSettings = {
    rowHeaders: true,
    colHeaders: ["SKU", "Product", "Supplier", "Category", "Warehouse"],
    height: "auto",
    autoWrapRow: true,
    autoWrapCol: true,
  };
}
```

### Preview the result

::: example #example1 :angular --ts 1 --html 2

@[code](@/content/guides/getting-started/installation/angular/example1.ts)
@[code](@/content/guides/getting-started/installation/angular/example1.html)

:::

## Supported versions of Angular

`@handsontable/angular-wrapper` requires at least Angular 16. If you use a lower version of Angular, you can use the `@handsontable/angular` package instead.

For more information on `@handsontable/angular`, see the [15.3 documentation](https://handsontable.com/docs/15.3/javascript-data-grid/angular-installation/).

| Angular version | Handsontable wrapper                              |
| ---------------- | ------------------------------------------------ |
| Older than 16   | [@handsontable/angular](https://www.npmjs.com/package/@handsontable/angular) (deprecated)   |
| 16 and newer    | [@handsontable/angular-wrapper](https://www.npmjs.com/package/@handsontable/angular-wrapper)        |

### Troubleshooting

If you're using Angular 21 or newer, please note that older versions of `@handsontable/angular-wrapper` are incompatible due to recent breaking changes in Angular. To ensure smooth integration, upgrade to `@handsontable/angular-wrapper@16.2` or later.

## Server-side rendering (SSR)

You can include `<hot-table>` in a template that Angular renders on the server, and the server render doesn't throw. On the server, `HotTableComponent` doesn't create a grid, so `hotInstance` stays `null` and the server HTML contains no Handsontable grid. In the browser, the component creates the grid in `ngAfterViewInit`.

While Angular's event dispatch contract is active, `stopImmediatePropagation()` inside a Handsontable hook does not stop Handsontable listeners above `body`. A shortcut or a selection can still run. The contract is active before `ApplicationRef.whenStable()`. With `withIncrementalHydration()`, it stays active for the whole app lifetime. [Return `false` from `beforeKeyDown`](@/guides/navigation/custom-shortcuts/custom-shortcuts.md#block-a-keyboard-shortcuts-actions) to block the key.

## Result

Handsontable is installed and running in your Angular application. You can now [configure options](@/guides/configuration/configuration-options/configuration-options.md) or [import only the modules you need](@/guides/tools-and-building/modules/modules.md) to reduce your bundle size.

:::

::: only-for javascript

## Overview

To start using Handsontable, follow these steps:

## Get a license key

**[Get a free trial key](https://handsontable.com/evaluation/)** before you install Handsontable. You add the key to your grid in the steps below, and a grid without a valid key opens locked.

For a non-commercial project, [apply for a sponsored license](https://handsontable.com/sponsorship/). To compare all license types, see [License key](@/guides/getting-started/license-key/license-key.md#get-a-license-key).

## Install Handsontable

Get Handsontable's files in your preferred way.

### Using a package manager

To install Handsontable locally using a package manager, run one of these commands:

<code-group>
  <code-block title="npm">

  ```bash
  npm install handsontable
  ```

  </code-block>
  <code-block title="Yarn">

  ```bash
  yarn add handsontable
  ```

  </code-block>
  <code-block title="pnpm">

  ```bash
  pnpm add handsontable
  ```

  </code-block>
</code-group>

### Install Skills for Claude Code

Skills for Claude Code give Claude AI deep knowledge of Handsontable's APIs, so it can build, configure, and debug your grid accurately. We recommend installing them alongside Handsontable.

In Claude Code, run:

```bash
/plugin marketplace add handsontable/handsontable-skills
/plugin install handsontable-skills@handsontable-skills
```

For more details, see [Skills for Claude Code](@/guides/ai-tools/skills-for-claude-code/skills-for-claude-code.md).

#### Ask your agent to install Handsontable DataGrid

With the skills installed, you can ask your coding agent to do the setup. Paste this prompt into Claude Code, Codex, or another agent, from your project's root:

```text wrap
Set up Handsontable DataGrid in this project with the handsontable skill.
Install handsontable if it's missing, and create a grid with column headers and five rows of sample data.
Then tell me how to run the project.
```

Check what the agent changed before you commit it, as with any generated code. The grid opens locked until you add a license key. See [License key](@/guides/getting-started/license-key/license-key.md#get-a-license-key). If the agent says the skill covers an older Handsontable version than the one you installed, install the skills again to get the latest version.

#### Ask your agent to install Handsontable DataGrid

With the skills installed, you can ask your coding agent to do the setup. Paste this prompt into Claude Code, Codex, or another agent, from your project's root:

```text wrap
Set up Handsontable DataGrid in this project with the handsontable skill.
Install handsontable if it's missing, and create a grid with column headers and five rows of sample data.
Then tell me how to run the project.
```

Check what the agent changed before you commit it, as with any generated code. The grid opens locked until you add a license key. See [License key](@/guides/getting-started/license-key/license-key.md#get-a-license-key). If the agent says the skill covers an older Handsontable version than the one you installed, install the skills again to get the latest version.

### Using a CDN

To get Handsontable's files from a CDN, use the following locations:

- [https://cdn.jsdelivr.net/npm/handsontable/dist/handsontable.full.min.js](https://cdn.jsdelivr.net/npm/handsontable/dist/handsontable.full.min.js)

## Import Handsontable's JavaScript

Import Handsontable's JavaScript into your application.

::: tip
For a more optimized build, import individual parts of Handsontable's JavaScript, using [modules](@/guides/tools-and-building/modules/modules.md).
:::

### Using CommonJS or a package manager

If you're using Handsontable as a CommonJS package, or as an ECMAScript module (using a package manager), import the full distribution of Handsontable as a JavaScript file.

Use your bundler's preferred method of importing files. For example:

```js
import Handsontable from 'handsontable';
```

### Using the `script` tag

If you're using Handsontable as a traditional UMD package, import the full distribution of Handsontable as a minified JavaScript file.

Use the `script` tag. For example, if you're loading Handsontable's JavaScript from a CDN:

```html
<script type="text/javascript" src="https://cdn.jsdelivr.net/npm/handsontable/dist/handsontable.full.min.js"></script>
```

## Styles

Handsontable injects its core styles and the default `main` theme, so a grid renders styled without a stylesheet import. To use another theme, or to load a theme as a CSS file, see [Themes](@/guides/styling/themes/themes.md).

::: tip

Handsontable 17.0 and newer ships no stylesheets in `dist/`. Don't import `handsontable/dist/handsontable.full.min.css`: the file doesn't exist, and your build fails. For the removed legacy file, see [Legacy style](@/guides/styling/legacy-style/legacy-style.md).

:::

## Create a container

In your HTML, add an empty `div`, which serves as a container for your Handsontable instance.

```html
<div id="example1"></div>
```

## Initialize your grid

Now turn your container into a data grid with sample data.

```js
const container = document.querySelector('#example1');

const hot = new Handsontable(container, {
  data: [
    ['SKU-4821', 'Stainless Steel Water Bottle', 'Harbor Goods', 'Drinkware', 'Seattle'],
    ['SKU-0093', 'Wireless Mouse', 'Alpine Supply Co.', 'Electronics', 'Denver'],
    ['SKU-1170', 'Ergonomic Office Chair', 'Cascade Distributors', 'Furniture', 'Portland'],
    ['SKU-2208', 'USB-C Charging Cable', 'Summit Trading', 'Electronics', 'Austin'],
    ['SKU-3341', 'Aluminum Water Filter', 'Northgate Wholesale', 'Drinkware', 'Minneapolis']
  ],
  rowHeaders: true,
  colHeaders: ['SKU', 'Product', 'Supplier', 'Category', 'Warehouse'],
  height: 'auto',
  autoWrapRow: true,
  autoWrapCol: true,
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
```

::: tip

Handsontable needs a license key. The `licenseKey` line is commented out, and a grid without a valid key opens locked. Uncomment it and add your key. To get a trial key, see [License key](@/guides/getting-started/license-key/license-key.md#get-a-license-key).

:::

### Preview the result

::: example #example1 --js 1 --ts 2

@[code](@/content/guides/getting-started/installation/javascript/example1.js)
@[code](@/content/guides/getting-started/installation/javascript/example1.ts)

:::

:::

::: only-for react

## Get a license key

**[Get a free trial key](https://handsontable.com/evaluation/)** before you install Handsontable. You add the key to your grid in the steps below, and a grid without a valid key opens locked.

For a non-commercial project, [apply for a sponsored license](https://handsontable.com/sponsorship/). To compare all license types, see [License key](@/guides/getting-started/license-key/license-key.md#get-a-license-key).

## Install Handsontable

To install Handsontable locally using a package manager, run one of these commands:

<code-group>
  <code-block title="npm">

  ```bash
  npm install handsontable @handsontable/react-wrapper
  ```

  </code-block>
  <code-block title="Yarn">

  ```bash
  yarn add handsontable @handsontable/react-wrapper
  ```

  </code-block>
  <code-block title="pnpm">

  ```bash
  pnpm add handsontable @handsontable/react-wrapper
  ```

  </code-block>
</code-group>

## Install Skills for Claude Code

Skills for Claude Code give Claude AI deep knowledge of Handsontable's APIs, so it can build, configure, and debug your grid accurately. We recommend installing them alongside Handsontable.

In Claude Code, run:

```bash
/plugin marketplace add handsontable/handsontable-skills
/plugin install handsontable-skills@handsontable-skills
```

For more details, see [Skills for Claude Code](@/guides/ai-tools/skills-for-claude-code/skills-for-claude-code.md).

### Ask your agent to install Handsontable DataGrid

With the skills installed, you can ask your coding agent to do the setup. Paste this prompt into Claude Code, Codex, or another agent, from your project's root:

```text wrap
Set up Handsontable DataGrid in this React project with the handsontable skill.
Install handsontable and @handsontable/react-wrapper if they're missing, and render a HotTable with column headers and five rows of sample data.
Then tell me how to run the project.
```

Check what the agent changed before you commit it, as with any generated code. The grid opens locked until you add a license key. See [License key](@/guides/getting-started/license-key/license-key.md#get-a-license-key). If the agent says the skill covers an older Handsontable version than the one you installed, install the skills again to get the latest version.

### Ask your agent to install Handsontable DataGrid

With the skills installed, you can ask your coding agent to do the setup. Paste this prompt into Claude Code, Codex, or another agent, from your project's root:

```text wrap
Set up Handsontable DataGrid in this React project with the handsontable skill.
Install handsontable and @handsontable/react-wrapper if they're missing, and render a HotTable with column headers and five rows of sample data.
Then tell me how to run the project.
```

Check what the agent changed before you commit it, as with any generated code. The grid opens locked until you add a license key. See [License key](@/guides/getting-started/license-key/license-key.md#get-a-license-key). If the agent says the skill covers an older Handsontable version than the one you installed, install the skills again to get the latest version.

## Register Handsontable's modules

Import and register all of Handsontable's modules with a single function call:

```jsx
import Handsontable from 'handsontable/base';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();
```

Or, to reduce the size of your JavaScript bundle, [import only the modules that you need](@/guides/tools-and-building/modules/modules.md).

## Styles

Handsontable injects its core styles and the default `main` theme, so a grid renders styled without a stylesheet import. To use another theme, or to load a theme as a CSS file, see [Themes](@/guides/styling/themes/themes.md).

::: tip

Handsontable 17.0 and newer ships no stylesheets in `dist/`. Don't import `handsontable/dist/handsontable.full.min.css`: the file doesn't exist, and your build fails. For the removed legacy file, see [Legacy style](@/guides/styling/legacy-style/legacy-style.md).

:::

## Use the `HotTable` component

The main Handsontable component is called `HotTable`.

```jsx
import { HotTable } from '@handsontable/react-wrapper';
```

To set Handsontable's [configuration options](@/guides/configuration/configuration-options/configuration-options.md), use `HotTable`'s props. For example:

```jsx
<HotTable
  // licenseKey="your-license-key" // get a key at https://handsontable.com/pricing/
  data={[
    ['SKU-4821', 'Stainless Steel Water Bottle', 'Harbor Goods', 'Drinkware', 'Seattle'],
    ['SKU-0093', 'Wireless Mouse', 'Alpine Supply Co.', 'Electronics', 'Denver'],
    ['SKU-1170', 'Ergonomic Office Chair', 'Cascade Distributors', 'Furniture', 'Portland'],
    ['SKU-2208', 'USB-C Charging Cable', 'Summit Trading', 'Electronics', 'Austin'],
    ['SKU-3341', 'Aluminum Water Filter', 'Northgate Wholesale', 'Drinkware', 'Minneapolis']
  ]}
  rowHeaders={true}
  colHeaders={['SKU', 'Product', 'Supplier', 'Category', 'Warehouse']}
  height="auto"
  autoWrapRow={true}
  autoWrapCol={true}
/>
```

::: tip

`@handsontable/react-wrapper` requires at least React@18 and is built with functional editors and renderers components in mind.

:::

::: tip

Handsontable needs a license key. The `licenseKey` prop is commented out, and a grid without a valid key opens locked. Uncomment it and add your key. To get a trial key, see [License key](@/guides/getting-started/license-key/license-key.md#get-a-license-key).

:::

### Preview the result

::: example #example1 :react --js 1 --ts 2

@[code](@/content/guides/getting-started/installation/react/example1.jsx)
@[code](@/content/guides/getting-started/installation/react/example1.tsx)

:::

:::

::: only-for vue

## Get a license key

**[Get a free trial key](https://handsontable.com/evaluation/)** before you install Handsontable. You add the key to your grid in the steps below, and a grid without a valid key opens locked.

For a non-commercial project, [apply for a sponsored license](https://handsontable.com/sponsorship/). To compare all license types, see [License key](@/guides/getting-started/license-key/license-key.md#get-a-license-key).

## Install Handsontable

To install Handsontable locally using a package manager, run one of these commands:

<code-group>
  <code-block title="npm">

  ```bash
  npm install handsontable @handsontable/vue3
  ```

  </code-block>
  <code-block title="Yarn">

  ```bash
  yarn add handsontable @handsontable/vue3
  ```

  </code-block>
  <code-block title="pnpm">

  ```bash
  pnpm add handsontable @handsontable/vue3
  ```

  </code-block>
</code-group>

## Install Skills for Claude Code

Skills for Claude Code give Claude AI deep knowledge of Handsontable's APIs, so it can build, configure, and debug your grid accurately. We recommend installing them alongside Handsontable.

In Claude Code, run:

```bash
/plugin marketplace add handsontable/handsontable-skills
/plugin install handsontable-skills@handsontable-skills
```

For more details, see [Skills for Claude Code](@/guides/ai-tools/skills-for-claude-code/skills-for-claude-code.md).

### Ask your agent to install Handsontable DataGrid

With the skills installed, you can ask your coding agent to do the setup. Paste this prompt into Claude Code, Codex, or another agent, from your project's root:

```text wrap
Set up Handsontable DataGrid in this Vue 3 project with the handsontable skill.
Install handsontable and @handsontable/vue3 if they're missing, and render a HotTable with column headers and five rows of sample data.
Then tell me how to run the project.
```

Check what the agent changed before you commit it, as with any generated code. The grid opens locked until you add a license key. See [License key](@/guides/getting-started/license-key/license-key.md#get-a-license-key). If the agent says the skill covers an older Handsontable version than the one you installed, install the skills again to get the latest version.

### Ask your agent to install Handsontable DataGrid

With the skills installed, you can ask your coding agent to do the setup. Paste this prompt into Claude Code, Codex, or another agent, from your project's root:

```text wrap
Set up Handsontable DataGrid in this Vue 3 project with the handsontable skill.
Install handsontable and @handsontable/vue3 if they're missing, and render a HotTable with column headers and five rows of sample data.
Then tell me how to run the project.
```

Check what the agent changed before you commit it, as with any generated code. The grid opens locked until you add a license key. See [License key](@/guides/getting-started/license-key/license-key.md#get-a-license-key). If the agent says the skill covers an older Handsontable version than the one you installed, install the skills again to get the latest version.

## Register Handsontable's modules

Import and register all of Handsontable's modules with a single function call:

```js
import { registerAllModules } from 'handsontable/registry';

registerAllModules();
```

Or, to reduce the size of your JavaScript bundle, [import only the modules that you need](@/guides/tools-and-building/modules/modules.md).

## Styles

Handsontable injects its core styles and the default `main` theme, so a grid renders styled without a stylesheet import. To use another theme, or to load a theme as a CSS file, see [Themes](@/guides/styling/themes/themes.md).

::: tip

Handsontable 17.0 and newer ships no stylesheets in `dist/`. Don't import `handsontable/dist/handsontable.full.min.css`: the file doesn't exist, and your build fails. For the removed legacy file, see [Legacy style](@/guides/styling/legacy-style/legacy-style.md).

:::

## Use the `HotTable` component

The main Handsontable component is called `HotTable`.

```js
import { HotTable } from '@handsontable/vue3';
```

To set Handsontable's [configuration options](@/guides/configuration/configuration-options/configuration-options.md), use `HotTable`'s props. For example:

```html
<!-- license-key="your-license-key" (get a key at https://handsontable.com/pricing/) -->
<HotTable
  :data="data"
  :row-headers="true"
  :col-headers="['SKU', 'Product', 'Supplier', 'Category', 'Warehouse']"
  height="auto"
  :auto-wrap-row="true"
  :auto-wrap-col="true"
/>
```

::: tip

Handsontable needs a license key. The `license-key` attribute sits in a comment above the tag, and a grid without a valid key opens locked. Move the attribute into the `<HotTable>` tag and add your key. To get a trial key, see [License key](@/guides/getting-started/license-key/license-key.md#get-a-license-key).

:::

### Preview the result

::: example #example1 :vue3

@[code](@/content/guides/getting-started/installation/vue/example1.vue)

:::

## Supported versions of Vue

`@handsontable/vue3` requires Vue 3. Vue 2 is not supported -- use [Handsontable 16.2.0](https://handsontable.com/docs/16.2/javascript-data-grid/vue-installation/) if you need Vue 2.

| Handsontable version | Vue 3 version      |
| -------------------- | ------------------ |
| `11.0.0` and lower   | No Vue 3 support   |
| `11.1.0` and higher  | `3.2.0` and higher |

:::

</div>

## Result

Handsontable is installed and ready to use in your project. Import it and create your first grid instance.

## Related articles

**Related guides**

<div class="boxes-list">

- [Skills for Claude Code](@/guides/ai-tools/skills-for-claude-code/skills-for-claude-code.md)
- [Modules](@/guides/tools-and-building/modules/modules.md)

</div>

**Configuration options**

<div class="boxes-list">

- [maxCols](@/api/options.md#maxcols)
- [maxRows](@/api/options.md#maxrows)
- [minCols](@/api/options.md#mincols)
- [minRows](@/api/options.md#minrows)
- [minSpareCols](@/api/options.md#minsparecols)
- [minSpareRows](@/api/options.md#minsparerows)
- [startCols](@/api/options.md#startcols)
- [startRows](@/api/options.md#startrows)

</div>

**Hooks**

<div class="boxes-list">

- [afterInit](@/api/hooks.md#afterinit)
- [beforeInit](@/api/hooks.md#beforeinit)
- [beforeInitWalkontable](@/api/hooks.md#beforeinitwalkontable)
- [construct](@/api/hooks.md#construct)

</div>
