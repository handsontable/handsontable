---
menuTagVersion: "19.0"
type: how-to
title: Themes
metaTitle: Themes | Handsontable DataGrid for JavaScript
description: Apply themes using the Theme API or CSS files. Built-in themes include main, horizon, and classic with automatic light and dark modes.
permalink: /themes
canonicalUrl: /themes
tags:
  - styling
  - theming
  - themes
  - Theme API
  - registerTheme
  - figma
  - UI kit
  - CSS variables
  - light theme
  - dark theme
  - colors
  - palette
  - appearance
  - visual tokens
  - design system
react:
  metaTitle: Themes | Handsontable DataGrid for React
angular:
  metaTitle: Themes | Handsontable DataGrid for Angular
vue:
  metaTitle: Themes | Handsontable DataGrid for Vue
searchCategory: Guides
category: Styling
menuTag: updated
addedIn: "15.0.0"
---
Use Handsontable DataGrid's built-in themes or customize its look using the Theme API or CSS variables.

[[toc]]

## Overview

Handsontable themes manage most visual elements of the data grid. Three built-in themes are available: `main`, `horizon`, and `classic`. All themes include dark and light modes.

The recommended way to apply themes is using the **Theme API**, which allows you to register and configure themes programmatically with runtime features like density modes and color schemes. Alternatively, you can use **CSS files** and pass the theme name as a string for a simpler setup.

## Built-in themes

The `main` theme offers a spreadsheet-like interface, perfect for batch-editing tasks and providing users with a familiar experience, similar to other popular spreadsheet software on the market.

The `horizon` theme, on the other hand, is better suited for data display and analysis. It hides the vertical lines between columns, giving it a cleaner and more lightweight feel.

The `classic` theme is a replacement for the old legacy style. It retains the familiar look and feel of the original legacy styles, but has been updated to allow customization with CSS variables. This theme is ideal for users who prefer the traditional appearance of Handsontable but want to benefit from the theming system. The `classic` theme supports both light and dark modes, ensuring a seamless integration with your application's color scheme preferences.

::: warning The classic theme is not fully accessible

The `classic` theme is a legacy theme. It keeps the colors and sizes of the old styles, so it is not fully accessible: some text is below a 4.5:1 contrast ratio, and some icons, checkbox edges, and focus rings are below 3:1. Accessibility fixes go to the `main` and `horizon` themes, which are the maintained themes. See the [Known limitations](@/guides/accessibility/accessibility/accessibility.md#known-limitations) of the accessibility guide.

:::

Keep in mind that starting from version `15.0`, importing a theme is required.

::: tip Default theme

If you want to use the `main` theme without any modifications, you don't need to configure anything. Handsontable will automatically use the `main` theme with default settings.

The default color scheme is `'auto'`, so the grid follows the color scheme set in the operating system or browser. On a system set to dark mode, the grid renders dark. To always render the light color scheme, set the [`colorScheme`](@/api/options.md#colorscheme) option to `'light'`. See [Set the color scheme or density without a theme](#set-the-color-scheme-or-density-without-a-theme). A grid that takes its theme from a CSS class name, such as `ht-theme-main`, does not use the theme engine, so the class name sets its color scheme and the `colorScheme` option has no effect.

:::

::: only-for javascript

::: example #exampleTheme --html 1 --js 2 --ts 3 --css 4
@[code](@/content/guides/styling/themes/javascript/exampleTheme.html)
@[code collapse={9-110}](@/content/guides/styling/themes/javascript/exampleTheme.js)
@[code collapse={9-111}](@/content/guides/styling/themes/javascript/exampleTheme.ts)
@[code](@/content/guides/styling/themes/javascript/exampleTheme.css)
:::

:::

::: only-for react

::: example #exampleTheme .disable-auto-theme :react --js 1 --ts 2 --css 3
@[code collapse={13-114}](@/content/guides/styling/themes/react/exampleTheme.jsx)
@[code collapse={14-115}](@/content/guides/styling/themes/react/exampleTheme.tsx)
@[code](@/content/guides/styling/themes/react/exampleTheme.css)
:::

:::


::: only-for angular

::: example #example1 :angular --css 1 --ts 2 --html 3
@[code](@/content/guides/styling/themes/angular/exampleTheme.css)
@[code](@/content/guides/styling/themes/angular/example1.ts)
@[code](@/content/guides/styling/themes/angular/example1.html)
:::

:::

::: only-for vue

::: example #exampleTheme .disable-auto-theme :vue3 --css 1

@[code](@/content/guides/styling/themes/vue/exampleTheme.css)
@[code collapse={14-116,221-233}](@/content/guides/styling/themes/vue/exampleTheme.vue)

:::

:::

## Light and dark modes

Each theme comes with three modes:

- Light mode
- Dark mode
- Auto mode

When using the Theme API, you can configure the color scheme using `setColorScheme()` with `'light'`, `'dark'`, or `'auto'` values. The `'auto'` option allows programmatic control over light/dark switching based on your application's logic.

When using CSS files, color scheme switching is controlled through CSS class names. Use `ht-theme-{name}` for light mode, `ht-theme-{name}-dark` for dark mode, or `ht-theme-{name}-dark-auto` for automatic switching based on system preferences (e.g., `ht-theme-main`, `ht-theme-main-dark`, `ht-theme-main-dark-auto`).

If you don't want to declare a theme at all, set the [`colorScheme`](@/api/options.md#colorscheme) option instead. See [Set the color scheme or density without a theme](#set-the-color-scheme-or-density-without-a-theme).


## Use a theme

There are two ways to apply a theme. The recommended approach is to use the Theme API with a theme object, which provides full access to runtime configuration features like density modes and color schemes.

### Option 1: Using the Theme API (recommended)

The Theme API allows you to import and register themes programmatically. This approach provides runtime access to theme customization features.

#### Step 1. Import a theme

::: only-for javascript

```js
import Handsontable from 'handsontable';
import { classicTheme } from 'handsontable/themes';

const hot = new Handsontable(container, {
  theme: classicTheme,
  // ... other options
});
```

:::

::: only-for react

```jsx
import { HotTable } from '@handsontable/react-wrapper';
import { mainTheme, registerTheme } from 'handsontable/themes';

function App() {
  return (
    <HotTable
      theme={mainTheme}
      // ... other options
    />
  );
}
```

:::

::: only-for angular

```ts
import { mainTheme, registerTheme } from 'handsontable/themes';

// In your component
@Component({
  template: `<hot-table [settings]="hotSettings"></hot-table>`
})
export class AppComponent {
  hotSettings = {
    theme: mainTheme,
    // ... other options
  };
}
```

:::

::: only-for vue

```ts
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';
import { mainTheme } from 'handsontable/themes';

registerAllModules();

const hotSettings = ref({
  theme: mainTheme,
  // ... other options
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
```

```html
<HotTable :settings="hotSettings" />
```

:::

#### Step 2. Configure the theme

You can configure the theme before creating the instance using the builder pattern:

::: only-for javascript

```js
import { mainTheme, registerTheme } from 'handsontable/themes';

const theme = registerTheme(mainTheme)
  .setColorScheme('auto')   // 'light', 'dark', or 'auto'
  .setDensityType('comfortable');  // 'default', 'compact', or 'comfortable'

const hot = new Handsontable(container, {
  theme,
});
```

Or configure it after init by retrieving the registered theme with `getTheme()` (the theme is registered when you pass it to the config):

```js
import { mainTheme, getTheme } from 'handsontable/themes';

const hot = new Handsontable(container, {
  theme: mainTheme,
});

getTheme('main')
  ?.setColorScheme('auto')
  ?.setDensityType('comfortable');
```

**UMD build (script tags)**

When using Handsontable via CDN or script tags, load the theme script after the main Handsontable script. The theme auto-registers itself, and you can retrieve it using `getTheme()`:

```html
<script src="https://cdn.jsdelivr.net/npm/handsontable/dist/handsontable.full.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/handsontable/dist/themes/main.min.js"></script>

<script>
  // The theme is auto-registered when the script loads
  // Retrieve it using getTheme()
  const theme = Handsontable.themes.getTheme('main')
    .setColorScheme('auto')
    .setDensityType('default');

  const hot = new Handsontable(document.getElementById('container'), {
    theme: theme,
    // ... other options
  });
</script>
```

:::

::: only-for react

```jsx
import { HotTable } from '@handsontable/react-wrapper';
import { mainTheme, registerTheme } from 'handsontable/themes';

const theme = registerTheme(mainTheme)
  .setColorScheme('auto')
  .setDensityType('comfortable');

function App() {
  return (
    <HotTable
      theme={theme}
      // ... other options
    />
  );
}
```

:::

::: only-for angular

```ts
import { mainTheme, registerTheme } from 'handsontable/themes';

const theme = registerTheme(mainTheme)
  .setColorScheme('auto')
  .setDensityType('comfortable');

// In your component
@Component({
  template: `<hot-table [settings]="hotSettings"></hot-table>`
})
export class AppComponent {
  hotSettings = {
    theme: theme,
    // ... other options
  };
}
```

:::

::: only-for vue

```ts
import { markRaw, ref } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { mainTheme, registerTheme } from 'handsontable/themes';

const theme = markRaw(
  registerTheme(mainTheme)
    .setColorScheme('auto')
    .setDensityType('comfortable')
);

const hotSettings = ref({
  theme: theme,
  // ... other options
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
```

```html
<HotTable :settings="hotSettings" />
```

`markRaw()` is required here. Without it, Vue wraps the `ThemeBuilder` in a reactive proxy that can't reach the builder's private fields, and the grid throws `TypeError: attempted to get private field on non-instance` when it mounts.

:::

### Option 2: Using CSS files

Alternatively, you can load theme CSS files and pass the theme name as a string to the `theme` option.

#### Step 1. Load CSS files

To ensure Handsontable renders correctly, load the theme CSS file. The theme file includes colors, sizes, and other variables needed for the grid. Without it, Handsontable logs a warning that the theme stylesheets are missing, and the grid renders without the theme.

Handsontable injects the base styles, which hold the structure of the grid, by default. Load the base file yourself only when you set [`injectCoreCss`](@/api/options.md#injectcorecss) to `false`. For details, see [CSS files](#css-files).

```js
// ESM (ECMAScript modules)
import 'handsontable/styles/ht-theme-main.min.css';

// CommonJS
require('handsontable/styles/ht-theme-main.min.css');
```

::: only-for angular

The recommended approach for applying global styles is to include them in the `styles` array defined in the `angular.json` configuration file.

```json5
{
  // ...
  "styles": [
    "src/styles.css",
    "node_modules/handsontable/styles/ht-theme-main.min.css"
  ],
  // ...
}
```

:::

Alternatively, you can import the necessary files from the recommended CDN such as [JSDelivr](https://jsdelivr.com/package/npm/handsontable) or [cdnjs](https://cdnjs.com/libraries/handsontable).

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/handsontable/styles/ht-theme-main.min.css" />
```

#### Step 2. Pass a theme name

To use a theme, specify the theme name in the data grid's global settings object:

::: only-for javascript

```js
const container = document.querySelector('#handsontable-example');

const hot = new Handsontable(container, {
  // theme name with obligatory `ht-theme-*` prefix
  theme: 'ht-theme-main',
  // other options
});
```

:::

::: only-for react

```jsx
<HotTable
  theme="ht-theme-main"
/>
```

:::

::: only-for angular

```html
<hot-table [settings]="{
  theme: 'ht-theme-main'
}">
</hot-table>
```

:::

::: only-for vue

```ts
const hotSettings = ref({
  theme: 'ht-theme-main',
  // ... other options
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
```

```html
<HotTable :settings="hotSettings" />
```

:::

## Create your own theme

Create your own theme when the built-in `main`, `classic`, and `horizon` themes do not match your design system. A custom theme starts from a built-in preset, so you override only the values that differ.

If you used the `--ht-wrapper-border-width` and `--ht-wrapper-border-color` variables, note that Handsontable 18.0 removed them, together with the `wrapperBorderWidth` and `wrapperBorderColor` tokens. The grid no longer reads them, and a custom token with the same name has no effect. To keep a wrapper border, draw it in your own CSS. For details, see [Update theme wrapper border variables](@/guides/upgrade-and-migration/migrating-from-17.1-to-18.0/migrating-from-17.1-to-18.0.md#update-theme-wrapper-border-variables).

### Start from a preset

Pass a built-in theme object to `registerTheme()` with a name for your theme. `registerTheme()` clones the preset and renames it, so the built-in theme stays unchanged:

```js
import { mainTheme, registerTheme } from 'handsontable/themes';

const customTheme = registerTheme('custom-theme', mainTheme);
```

To start from another preset, import `classicTheme` or `horizonTheme` instead. Your theme keeps the density and icons of the preset: `main` uses the `'default'` density, `classic` uses `'compact'`, and `horizon` uses `'comfortable'`.

If you publish a theme library that re-exports a preset and generates declaration files, see [Re-export a theme preset](@/guides/tools-and-building/typescript-types/typescript-types.md#re-export-a-theme-preset).

### Override values with `params()`

Call `params()` to override only the colors and tokens you need. The values you pass are merged into your theme. `params()` returns the theme, so you can chain `setColorScheme()` and `setDensityType()` after it:

```js
customTheme
  .params({
    colors: {
      primary: {
        500: '#9333ea',
        600: '#7e22ce',
      },
    },
    tokens: {
      fontSize: '13px',
      borderRadius: 'sizing.size_2',
    },
  })
  .setColorScheme('light')
  .setDensityType('compact');
```

### Take full control with the static variables

To mix parts of different presets, for example the `horizon` tokens with the `main` icons, import the `tokens`, `colors`, and `icons` files from `handsontable/themes/static/variables`. Then pass them to `registerTheme()`:

```js
import tokens from 'handsontable/themes/static/variables/tokens/horizon';
import colors from 'handsontable/themes/static/variables/colors/horizon';
import icons from 'handsontable/themes/static/variables/icons/main';
import { registerTheme } from 'handsontable/themes';

const customTheme = registerTheme('custom-theme', {
  tokens,
  colors,
  icons,
  density: 'comfortable',
  colorScheme: 'auto',
});
```

These files hold only `tokens`, `colors`, and `icons`, so set `density` yourself. If you leave it out, your theme uses the `'default'` density, even when the files come from `classic` or `horizon`. The `classic` preset has `tokens` and `colors` files, and it uses the `main` icons.

### Config keys

A theme configuration object uses these keys. The built-in theme objects already contain all the required ones:

| Key           | Required | Description                                                                                                  |
| ------------- | -------- | ------------------------------------------------------------------------------------------------------------ |
| `tokens`      | Yes      | Design tokens for visual properties.                                                                         |
| `colors`      | Yes      | Color palette with nested color values.                                                                      |
| `icons`       | Yes      | Icon definitions.                                                                                            |
| `sizing`      | No       | Size scale values (`size_0` through `size_10`).                                                              |
| `density`     | No       | `'default'`, `'compact'`, `'comfortable'`, or a density configuration object. The default is `'default'`.   |
| `colorScheme` | No       | `'light'`, `'dark'`, or `'auto'`. The default is `'auto'`.                                                   |

The `name` is required too. When you call `registerTheme('custom-theme', config)`, the first argument sets it. You can set the name only at registration, not with `params()`. If you omit `tokens`, `colors`, or `icons`, `registerTheme()` throws a validation error. If a theme with the same name is already registered, `registerTheme()` logs a warning and returns the existing theme.

For all keys, see [Theme API parameters](#theme-api-parameters). To reference other values in a token, see [Token value references](#token-value-references).

### Generate a starting point

Instead of writing the configuration by hand, you can design a theme in the [Theme Builder](https://handsontable.com/theme-builder). Choose your values, then copy the code from **Generated code**, in the **JavaScript** tab, into your project.

To learn more about registering and tuning a theme, see [Register a custom theme](@/guides/styling/theme-customization/theme-customization.md#register-a-custom-theme).

::: only-for javascript react angular

For a full integration with a design system, see the [Handsontable DataGrid with shadcn/ui](@/recipes/themes/custom-theme/custom-theme.md) recipe.

:::

### Use your registered theme

Pass the theme that `registerTheme()` returns to the `theme` option. The registration step is the same in every framework. Only the way you pass the theme differs. For the full setup, see [Step 2. Configure the theme](#configure-the-theme).

::: only-for javascript

```js
const hot = new Handsontable(container, {
  theme: customTheme,
  // ... other options
});
```

:::

::: only-for react

```jsx
<HotTable
  theme={customTheme}
  // ... other options
/>
```

:::

::: only-for angular

```ts
hotSettings = {
  theme: customTheme,
  // ... other options
};
```

:::

::: only-for vue

Wrap the theme in `markRaw()` before you pass it to the settings:

```ts
import { markRaw, ref } from 'vue';

const hotSettings = ref({
  theme: markRaw(customTheme),
  // ... other options
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
```

:::

## Switch between CSS-file themes at runtime

Switch a grid to another CSS-file theme by giving it a different theme class name, either through [`useTheme()`](@/api/core.md#usetheme) or through the `theme` option. Both take a class name string such as `ht-theme-main-dark`, never a theme config object or a `ThemeBuilder` instance.

In the framework wrappers, prefer changing the value your component binds over calling the instance directly. A wrapper re-asserts its bound settings as the component re-renders, which can undo an imperative call.

::: only-for javascript

```js
import Handsontable from 'handsontable';
import 'handsontable/styles/ht-theme-main.min.css';

const hot = new Handsontable(container, {
  theme: 'ht-theme-main',
  // ... other options
});

function toggleTheme(isDarkMode) {
  hot.useTheme(isDarkMode ? 'ht-theme-main-dark' : 'ht-theme-main');
}
```

:::

::: only-for react

```jsx
import { useState } from 'react';
import { HotTable } from '@handsontable/react-wrapper';
import 'handsontable/styles/ht-theme-main.min.css';

const App = () => {
  const [theme, setTheme] = useState('ht-theme-main');

  const toggleTheme = (isDarkMode) => {
    setTheme(isDarkMode ? 'ht-theme-main-dark' : 'ht-theme-main');
  };

  return (
    <HotTable
      theme={theme}
    />
  );
};
```

Keep the theme in React state and pass it through the `theme` prop. The React wrapper re-sends the `theme` prop on every render, so a `useTheme()` call made through the instance ref is undone by the next render.

:::

::: only-for angular

```typescript
import { Component } from '@angular/core';
import { GridSettings, HotTableModule } from '@handsontable/angular-wrapper';
import 'handsontable/styles/ht-theme-main.min.css';

@Component({
  standalone: true,
  imports: [HotTableModule],
  template: `<hot-table [settings]="hotSettings" />`,
})
export class AppComponent {
  hotSettings: GridSettings = { theme: 'ht-theme-main' };

  toggleTheme(isDarkMode: boolean) {
    this.hotSettings = {
      ...this.hotSettings,
      theme: isDarkMode ? 'ht-theme-main-dark' : 'ht-theme-main',
    };
  }
}
```

:::

::: only-for vue

```ts
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';
import 'handsontable/styles/ht-theme-main.min.css';

const hotSettings = ref({
  theme: 'ht-theme-main',
});

function toggleTheme(isDarkMode) {
  hotSettings.value.theme = isDarkMode ? 'ht-theme-main-dark' : 'ht-theme-main';
}
```

```html
<HotTable :settings="hotSettings" />
```

:::

Load the matching static stylesheet for every class name you switch to. Light and dark modes of a theme live in the same file: `ht-theme-main.min.css` defines `ht-theme-main`, `ht-theme-main-dark`, and `ht-theme-main-dark-auto` (see [Step 1. Load CSS files](#load-css-files)). Without the file, the grid logs a warning that the theme's stylesheets are missing and loses its styling.

`useTheme()` validates the format of the name, not whether a stylesheet for it exists. The two cases behave differently:

| Value | Result |
| --- | --- |
| `useTheme('dark')` | Rejected. The grid keeps its current theme and logs `dark isn't a valid theme name. Please ensure it follows the format ht-theme-<theme-name>.` |
| `useTheme('ht-theme-doesnotexist')` | Applied. The grid switches to a class that no stylesheet defines, loses its styling, and logs the missing-stylesheets warning. |

## Switch the color scheme at runtime with the Theme API

When a grid uses the Theme API, call `setColorScheme()` directly on the `ThemeBuilder` instance returned by `registerTheme()`. The builder notifies the grid on its own -- no `updateSettings()` call is needed.

::: only-for javascript

```js
import Handsontable from 'handsontable';
import { mainTheme, registerTheme } from 'handsontable/themes';

const theme = registerTheme(mainTheme);

const hot = new Handsontable(container, {
  theme,
  // ... other options
});

function toggleTheme(isDarkMode) {
  theme.setColorScheme(isDarkMode ? 'dark' : 'light');
}
```

:::

::: only-for react

```jsx
import { HotTable } from '@handsontable/react-wrapper';
import { mainTheme, registerTheme } from 'handsontable/themes';

const theme = registerTheme(mainTheme);

const App = () => {
  const toggleTheme = (isDarkMode) => {
    theme.setColorScheme(isDarkMode ? 'dark' : 'light');
  };

  return (
    <HotTable
      theme={theme}
    />
  );
};
```

:::

::: only-for angular

```typescript
import { Component } from '@angular/core';
import { GridSettings, HotTableModule } from '@handsontable/angular-wrapper';
import { mainTheme, registerTheme } from 'handsontable/themes';

const mainThemeBuilder = registerTheme(mainTheme);

@Component({
  standalone: true,
  imports: [HotTableModule],
  template: `<hot-table [settings]="hotSettings" />`,
})
export class AppComponent {
  theme = mainThemeBuilder;
  hotSettings: GridSettings = { theme: this.theme };

  toggleTheme(isDarkMode: boolean) {
    this.theme.setColorScheme(isDarkMode ? 'dark' : 'light');
  }
}
```

An Angular template resolves names against the component instance, so the builder has to reach it as a class field. A module-level `const` alone leaves the `theme` option `undefined`, and the grid silently falls back to the registered `main` theme. The settings object stays untouched when the color scheme changes: the builder notifies the grid by itself.

:::

::: only-for vue

```ts
import { HotTable } from '@handsontable/vue3';
import { mainTheme, registerTheme } from 'handsontable/themes';

const theme = registerTheme(mainTheme);

function toggleTheme(isDarkMode) {
  theme.setColorScheme(isDarkMode ? 'dark' : 'light');
}
```

```html
<HotTable :settings="{ theme: theme }" />
```

:::

Don't mix this with [`useTheme()`](#switch-between-css-file-themes-at-runtime): the Theme API only ever generates styles under the plain `ht-theme-{name}` class, never a `-dark` variant of it, so switching to `ht-theme-{name}-dark` on a Theme API grid loses the theme instead of applying its dark mode. A `useTheme()` call with a different valid class name drops the theme object, including its `icons` mapping, the same way passing a class name to `updateSettings({ theme })` does. A rejected value, such as `dark`, keeps both the current theme and the theme object.

`setColorScheme()` changes the `ThemeBuilder` itself, so every grid that shares that builder switches with it. To change one grid only, leave the builder alone and set the per-instance [`colorScheme`](@/api/options.md#colorscheme) option, as described in [Switch the color scheme or density at runtime](#switch-the-color-scheme-or-density-at-runtime).

## Switch between two registered themes at runtime

To swap the grid's theme for a genuinely different one -- not a light/dark variant of the same theme -- hand the target theme to the grid through the `theme` option: with [`updateSettings()`](@/api/core.md#updatesettings) on a plain instance, or by changing the value your component binds, so that the new theme survives the next render.

::: only-for javascript

```js
import Handsontable from 'handsontable';
import { mainTheme, horizonTheme, registerTheme } from 'handsontable/themes';

const themeA = registerTheme(mainTheme);
const themeB = registerTheme(horizonTheme);

const hot = new Handsontable(container, {
  theme: themeA,
  // ... other options
});

function switchTheme(useHorizon) {
  hot.updateSettings({ theme: useHorizon ? themeB : themeA });
}
```

:::

::: only-for react

```jsx
import { useState } from 'react';
import { HotTable } from '@handsontable/react-wrapper';
import { mainTheme, horizonTheme, registerTheme } from 'handsontable/themes';

const themeA = registerTheme(mainTheme);
const themeB = registerTheme(horizonTheme);

const App = () => {
  const [theme, setTheme] = useState(themeA);

  const switchTheme = (useHorizon) => {
    setTheme(useHorizon ? themeB : themeA);
  };

  return (
    <HotTable
      theme={theme}
    />
  );
};
```

:::

::: only-for angular

```typescript
import { Component } from '@angular/core';
import { GridSettings, HotTableModule } from '@handsontable/angular-wrapper';
import { mainTheme, horizonTheme, registerTheme } from 'handsontable/themes';

const themeA = registerTheme(mainTheme);
const themeB = registerTheme(horizonTheme);

@Component({
  standalone: true,
  imports: [HotTableModule],
  template: `<hot-table [settings]="hotSettings" />`,
})
export class AppComponent {
  hotSettings: GridSettings = { theme: themeA };

  switchTheme(useHorizon: boolean) {
    this.hotSettings = { ...this.hotSettings, theme: useHorizon ? themeB : themeA };
  }
}
```

Bind a settings field and replace it, rather than calling `updateSettings()` on the instance. An object literal written straight into `[settings]="{ ... }"` is restated whenever anything else inside it changes, which undoes the imperative call.

:::

::: only-for vue

```ts
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { mainTheme, horizonTheme } from 'handsontable/themes';

const hotSettings = ref({
  theme: mainTheme,
});

function switchTheme(useHorizon) {
  hotSettings.value.theme = useHorizon ? horizonTheme : mainTheme;
}
```

```html
<HotTable :settings="hotSettings" />
```

Pass the plain theme config objects here, not the `ThemeBuilder` instances that `registerTheme()` returns, and never put a `ThemeBuilder` inside `ref()` or `reactive()`. Vue wraps such an object in a reactive proxy, and the builder keeps its state in private class fields that a proxy can't reach, so the grid throws `TypeError: attempted to get private field on non-instance` when it mounts. Wrapping the builder in `markRaw()` stops the error but doesn't make the swap work: the Vue wrapper compares settings with `JSON.stringify()`, and because a builder exposes no public fields, every builder serializes to `{}` and the change looks like no change at all.

The grid registers the config you pass, so re-applying a config whose theme is already registered logs `Theme "main" is already registered. Registration skipped.` and reuses the theme that is already there.

:::

Passing a theme object works only when no `ht-theme-*` class is set on the grid's container element or on any of its ancestors. If one is, the grid stays on that CSS-file theme, and the passed theme object is ignored without a warning. Remove the class from your own markup before switching themes this way.

## Set the color scheme or density without a theme

If the only thing you want to change is the color scheme or the amount of white space, you don't have to import, register, and configure a theme. Set the [`colorScheme`](@/api/options.md#colorscheme) or [`density`](@/api/options.md#density) option directly, and the grid applies it on top of the theme it already uses.

| Option        | Allowed values                            | Default                        |
| ------------- | ----------------------------------------- | ------------------------------ |
| `colorScheme` | `'light'`, `'dark'`, `'auto'`             | the color scheme of your theme |
| `density`     | `'default'`, `'compact'`, `'comfortable'` | the density of your theme      |

Both options are per-instance overrides. The theme itself stays unchanged, so other grids that use the same theme keep their own color scheme and density.

::: only-for javascript

```js
const container = document.querySelector('#handsontable-example');

const hot = new Handsontable(container, {
  colorScheme: 'dark',
  density: 'compact',
  // other options
});
```

:::

::: only-for react

```jsx
<HotTable
  colorScheme="dark"
  density="compact"
/>
```

:::

::: only-for angular

```html
<hot-table [settings]="{
  colorScheme: 'dark',
  density: 'compact'
}">
</hot-table>
```

:::

::: only-for vue

```ts
const hotSettings = ref({
  colorScheme: 'dark',
  density: 'compact',
  // ... other options
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
```

```html
<HotTable :settings="hotSettings" />
```

:::

### Switch the color scheme or density at runtime

Pass either option to [`updateSettings()`](@/api/core.md#updatesettings). This is all you need for a dark mode toggle:

```js
hot.updateSettings({
  colorScheme: 'dark',
});
```

An unsupported value is ignored, and the grid logs a warning naming the option. It does not throw, so one bad value does not break the rest of the update.

To drop an override and go back to the value your theme defines, set the option to `undefined`:

```js
hot.updateSettings({
  colorScheme: undefined,
  density: undefined,
});
```

### When these options apply

Both options are features of the Theme API, so they need the theme engine to be active. The engine is active when you leave the [`theme`](@/api/options.md#theme) option out, or when you pass a theme config object or a `ThemeBuilder` instance to it. It is not active when the theme comes from a CSS class name — either the `theme` option set to a string such as `'ht-theme-main'`, or an `ht-theme-*` class on the container element. In that case the grid logs a warning and the options have no effect.

Apart from that, it doesn't matter which stylesheets you load. Both options work with the base stylesheet alone and with a theme stylesheet on top of it, minified or not.

::: only-for angular

## Global theme management

In addition to passing a theme via the settings object for individual Handsontable instances, you can set a global default theme that applies to all instances. This can be accomplished in two ways:

### Using ApplicationConfig

You can use `ApplicationConfig` to provide a global configuration via the `HOT_GLOBAL_CONFIG` injection token.

```ts
import { bootstrapApplication } from '@angular/platform-browser';
import { ApplicationConfig } from '@angular/core';
import { HOT_GLOBAL_CONFIG, HotGlobalConfig } from '@handsontable/angular-wrapper';
import { mainTheme, registerTheme } from 'handsontable/themes';
import { AppComponent } from './app/app.component';

const theme = registerTheme(mainTheme).setColorScheme('auto');

export const appConfig: ApplicationConfig = {
  providers: [{
    provide: HOT_GLOBAL_CONFIG,
    useValue: { theme: theme } as HotGlobalConfig
  }],
};

bootstrapApplication(AppComponent, appConfig);
```
This global configuration is then merged with local settings when initializing each Handsontable instance.

### Using HotGlobalConfigService

You can manage the global theme at runtime using the `HotGlobalConfigService`.

```ts
import { horizonTheme, registerTheme } from 'handsontable/themes';

const theme = registerTheme(horizonTheme).setColorScheme('dark');

hotConfigService.setConfig({ theme: theme });
```
When the configuration changes, all Handsontable instances will automatically update their settings.

### Theme settings hierarchy

When both a global theme and a local theme are defined, the local setting takes precedence. This means:
- Local Setting: If a `<hot-table>` component is provided with a `theme` via its `settings` input, that value overrides the global default.
- Global Setting: If no local theme is specified, the component falls back to the global configuration provided via the injection token or the configuration service.

This hierarchy ensures that you can define a consistent default theme for your entire application while still allowing individual components to customize their appearance when needed.

:::

## Theme reference

### Theme API parameters

When registering a theme with `registerTheme()` or updating it using the `params()` method, you can configure the following keys:

| Key           | Description                                                                                    |
| ------------- | ---------------------------------------------------------------------------------------------- |
| `name`        | Theme name string (can only be set during `registerTheme()`, cannot be updated via `params()`) |
| `sizing`      | Size scale values (`size_0` through `size_10`)                                                 |
| `density`     | Density type (`'default'`, `'compact'`, `'comfortable'`) or density configuration object       |
| `icons`       | Icon definitions per slot: a glyph, a class list, or a renderer callback. See [Icons](#icons)  |
| `colors`      | Color palette with nested color values                                                         |
| `tokens`      | Design tokens for visual properties                                                            |
| `colorScheme` | Color scheme (`'light'`, `'dark'`, or `'auto'`)                                                |

#### Token value references

Token values support a powerful reference system using dot notation. Instead of hardcoding values, you can reference values from other configuration namespaces:

| Reference pattern | Example                    | Description                        |
| ----------------- | -------------------------- | ---------------------------------- |
| Direct value      | `'14px'`                   | Use a literal CSS value            |
| `tokens.*`        | `'tokens.foregroundColor'` | Reference another token value      |
| `sizing.*`        | `'sizing.size_4'`          | Reference a sizing scale value     |
| `colors.*`        | `'colors.primary.500'`     | Reference a color from the palette |
| `density.*`       | `'density.gap'`            | Reference a density-specific value |

##### Sizing references

The sizing scale provides consistent spacing values:

```js
myTheme.params({
  tokens: {
    iconSize: 'sizing.size_5',             // References e.g. 20px
    borderRadius: 'sizing.size_2',  // References e.g. 8px
  },
});
```

##### Color references

Colors use a hierarchical structure with dot notation for nested values:

```js
myTheme.params({
  tokens: {
    accentColor: 'colors.primary.500',      // References primary color
    borderColor: 'colors.palette.200',      // References palette color
    backgroundColor: 'colors.white',        // References base white color
  },
});
```

##### Density references

Density values adjust spacing based on the selected density type:

```js
myTheme.params({
  tokens: {
    cellHorizontalPadding: 'density.cellHorizontal',
    buttonVerticalPadding: 'density.buttonVertical',
    gapSize: 'density.gap',
  },
});
```

##### Token cross-references

Tokens can reference other tokens for consistent styling:

```js
myTheme.params({
  tokens: {
    barForegroundColor: 'tokens.foregroundColor',
    cellEditorBackgroundColor: 'tokens.backgroundColor',
  },
});
```

#### Light and dark mode values

For tokens that should have different values in light and dark modes, use an array with two values where the first value is for light mode and the second is for dark mode:

```js
myTheme.params({
  tokens: {
    // [lightModeValue, darkModeValue]
    borderColor: ['colors.palette.100', 'colors.palette.700'],
    foregroundColor: ['colors.palette.800', 'colors.palette.200'],
    backgroundColor: ['colors.white', 'colors.palette.950'],
  },
});
```

### CSS files

Handsontable provides CSS files needed to style your data grid. Here's an overview of what's available:

#### Base CSS file

- **`handsontable.css`** / **`handsontable.min.css`** - The base stylesheet containing all structural styles, layout rules, and core functionality. This file is auto-injected by default. You can inject it manually instead, but you must set [`injectCoreCss`](@/api/options.md#injectcorecss) to `false` first. It includes border styles, cell rendering rules, and other fundamental grid components.

#### Theme files

All themes are available in two variants:

- **`ht-theme-{name}.css`** / **`ht-theme-{name}.min.css`** - Complete theme with icons included (where `{name}` is `main`, `horizon`, or `classic`).
- **`ht-theme-{name}-no-icons.css`** / **`ht-theme-{name}-no-icons.min.css`** - Theme without icon styles.

#### Icon files

A `-no-icons` bundle (`ht-theme-{name}-no-icons.css`) ships no `--ht-icon-<name>` variables and no glyph rules, so its icons render as empty boxes. The checkbox is a partial exception: its `appearance: none` now lives in the base stylesheet rather than the icon-specific rules, so a `-no-icons` bundle still renders the checkbox's styled box with no tick, instead of falling back to a native checkbox the way earlier versions did -- the radio has worked this way for a long time, so this brings the checkbox in line rather than changing its own behavior. Load a separate icon file to restore the built-in glyphs:

- **`ht-icons-{name}.css`** / **`ht-icons-{name}.min.css`** - Icon styles for the theme (where `{name}` is `main` or `horizon`).

See [Icons](#icons) for the icon element contract, the CSS variables behind each glyph, and how to map icons to your own icon set through the Theme API.

#### Recommended usage

For production, use the minified versions (`.min.css`) to reduce file size and improve load times. For development, you may prefer the unminified versions (`.css`) for easier debugging.

## Icons

Every built-in icon (menu arrows, the sort indicator, the checkbox glyph, the search icon, and so on) renders as a real DOM element:

```html
<i class="ht-icon ht-icon-search" aria-hidden="true"></i>
```

Each icon slot has a camelCase name, such as `search` or `arrowRight`, and its CSS class is the kebab-case form prefixed with `ht-icon-`: `search` becomes `ht-icon-search`, `arrowRight` becomes `ht-icon-arrow-right`. The `aria-hidden="true"` attribute keeps the element out of the accessibility tree -- Handsontable exposes the underlying action (a button, a menu item) through its own accessible name, not through the icon.

### Icon CSS variables

A built-in glyph comes from a `--ht-icon-<name>` CSS custom property, declared on the theme root and applied through the matching `.ht-icon-<name>` rule. The rule masks the variable's value and paints it with `currentColor`, so an icon always matches the surrounding text color.

Override a variable the same way you override any other theme variable, scoped to the theme class:

```css
.ht-theme-main {
  --ht-icon-search: url("/icons/search.svg");
}
```

Scope the override to the theme class itself, not to a selector that goes through your grid's container, such as `#my-grid .ht-theme-main`. Dropdown menus, the Filters menu, and other popups mount in a separate `.ht-portal` element at the end of `<body>`, which carries the theme class but sits outside your container, so an override scoped to the container misses every icon they show.

The same rule works with a theme stylesheet and with a theme object passed to the `theme` option:

- A theme stylesheet declares the icon variables with a selector of the same specificity as a bare `.ht-theme-main` rule, so load your stylesheet after the theme stylesheet.
- A theme object emits the icon variables, like every other theme variable, under `:where(.ht-theme-<name>)`. That selector has zero specificity, so your `.ht-theme-<name>` rule wins wherever your stylesheet loads.

A relative `url()` in a custom property resolves against the stylesheet that reads it through `var()`, not the one that declares it. With class-name theming, that is Handsontable's theme stylesheet, so `url("icons/search.svg")` in your own stylesheet resolves against the URL the theme stylesheet is served from, not against your stylesheet's URL. If your bundler inlines the theme stylesheet into a `<style>` element, the value resolves against the page URL instead. With a theme object, Handsontable reads the icon variables in a `<style>` element it adds to the page, so the same value resolves against the page URL, as does a relative value passed through the Theme API's `icons` parameter. Prefer root-relative (`/icons/search.svg`) or absolute URLs, which resolve the same way in every case.

### Map icons through the Theme API

To replace icons with your own icon set, pass an `icons` object to `params()` on a registered theme. Each key is an icon slot name, and the value can be one of four kinds:

```js
import { mainTheme, registerTheme } from 'handsontable/themes';

const myTheme = registerTheme(mainTheme);

myTheme.params({
  icons: {
    // SVG markup
    search: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M10 2a8 8 0 105.3 14.3l4.2 4.2 1.4-1.4-4.2-4.2A8 8 0 0010 2z"/></svg>',

    // A `data:` URI, or a path wrapped in `url(...)`
    plus: 'url(/icons/plus.svg)',

    // A class list -- for an icon font such as Tabler Icons
    selectArrow: 'ti ti-chevron-down',

    // A renderer callback -- for an icon font that needs text content, such as Material Symbols ligatures
    check: (element) => {
      element.classList.add('material-symbols-outlined');
      element.textContent = 'check';
    },
  },
});

const hot = new Handsontable(container, {
  theme: myTheme,
  // other options
});
```

A class list or a callback adds the `ht-icon--external` class to the element, which turns off the built-in mask so your class or callback controls how the icon paints.

A renderer callback runs every time Handsontable creates an icon element, including on each render of a checkbox or dropdown cell. Keep it cheap and free of side effects.

Each `params()` call starts from the configuration the theme was registered with, not from the previous `params()` call. Pass every icon override in one call: a second call with only `{ icons: { check: ... } }` drops the overrides the first call set.

::: warning Requires a theme object

The Theme API mapping only works when the grid receives its theme as a configuration object through the `theme` option, as in the example above. If you apply a theme by putting a class such as `ht-theme-main` directly on the container element, Handsontable never creates a theme manager for that instance, so a class-list or callback icon mapping does nothing, silently. Built-in glyphs and CSS variable overrides still work in that setup, because they come from the stylesheet, not from JavaScript.

With a theme object, a runtime theme change -- switching `icons` at runtime, or switching to a different registered theme -- reaches every icon the grid renders, including the ones a plugin builds once and keeps around. Pagination, the sheets bar, and notifications update their icons in place on the change, so an open sheet rename or a tab drag is not interrupted. The dropdown menu button refreshes its icon on the next header render, the Filters plugin's condition-select arrow and radio dot on the next menu open, and the select editor's arrow on the next editor open.

:::

Loading a built-in theme over a `<script>` tag and then deriving a custom theme from it works the same way as any other Theme API customization, but the theme's own script must load first. See [UMD build (script tags)](#configure-the-theme) in [Use a theme](#use-a-theme).

#### How a string value is read

A string value is treated as a glyph when it is one of the following:

- Markup: any value that starts with `<`, such as `<svg ...>` or an SVG with an XML prolog (`<?xml ...?><svg ...>`). If the root `<svg>` has no `xmlns` attribute, Handsontable adds `xmlns="http://www.w3.org/2000/svg"`, without which a browser paints nothing.
- A URL or a path: a value that starts with `data:`, `blob:`, `http://`, `https://`, `//`, `/`, `./`, `../`, or `url(`.
- A value that names an image file (`.svg`, `.svgz`, `.png`, `.apng`, `.gif`, `.jpg`, `.jpeg`, `.jfif`, `.webp`, `.avif`, `.jxl`, `.bmp`, `.ico`, `.tif`, or `.tiff`), with an optional query string or fragment, such as `icons/check.svg?v=2`. The path can contain spaces, such as `icons/my star.svg`.
- A single token (no spaces) that contains both a `/` and a `?`, such as `api/icon?name=check`.

Any other string is treated as a class list.

In version 18.1, every string value was a glyph. The one form that changes meaning in 19.0 is a relative path with no file extension and no query string, such as `icons/check`, which is now read as a class list. Wrap such a path in `url(...)`, or start it with `./`, so it is recognized as a glyph:

```js
icons: {
  check: './icons/check',
}
```

### Selectors that changed

Icons used to be CSS `::before`/`::after` pseudo-elements. Rendering them as real elements can collide with a selector that assumed no extra child existed -- see [Icons are rendered as `<i>` elements](@/guides/upgrade-and-migration/migrating-from-18.1-to-19.0/migrating-from-18.1-to-19.0.md#icons-are-rendered-as-i-elements) in the migration guide for the full old-to-new selector list and how to migrate.

## The legacy theme

The legacy CSS file ([`handsontable.full.min.css`](https://github.com/handsontable/handsontable/blob/master/handsontable/dist/handsontable.full.min.css)) was the default styles up until `version 15` (released in December 2024). These styles are legacy and are removed in version 17.0.0.
  
## Known limitations

In some cases, global styles enforced by the browser or operating system can impact the appearance of the data grid. This is a common challenge faced by all websites, not just Handsontable. Here are two specific scenarios and how to handle them:

- **High contrast mode in Windows**: To style the component when Windows' high contrast mode is active, use the `forced-colors` media query. This allows you to detect and adapt to forced color settings. See [Styling for Windows high contrast with new standards for forced colors](https://blogs.windows.com/msedgedev/2020/09/17/styling-for-windows-high-contrast-with-new-standards-for-forced-colors/).
- **Auto dark theme in Google Chrome**: Chrome automatically applies a dark theme in some scenarios. To detect and manage this behavior, refer to the official [Chrome guide](https://developer.chrome.com/blog/auto-dark-theme)

## Result

Your grid now renders with the theme you configured. You can switch color schemes and density modes at runtime using the Theme API.

## Related blog articles

<div class="boxes-list gray">

- [From components to tables: Designing a data table component in your design system](https://handsontable.com/blog/from-components-to-tables-designing-a-data-table-component-in-your-design-system)
- [Handsontable 15.0.0: Introducing Themes and Functional React Wrapper](https://handsontable.com/blog/handsontable-15.0.0-introducing-themes-and-functional-react-wrapper)
- [Handsontable 16.2.0: Simplified Theming and Advanced User Notifications](https://handsontable.com/blog/handsontable-16.2.0-simplified-theming-and-advanced-user-notifications)

</div>

## Troubleshooting

Didn't find what you need? Try this:

<div class="boxes-list">

- [View related topics](https://github.com/handsontable/handsontable/issues/) on GitHub
- [Report an issue](https://github.com/handsontable/handsontable/issues/new/choose) on GitHub
- [Start a discussion](https://forum.handsontable.com/c/questions/12) on Handsontable's forum
- [Contact our technical support](https://handsontable.com/contact?category=technical_support) to get help

</div>
