---
type: reference
title: TypeScript types
metaTitle: TypeScript types | Handsontable DataGrid for JavaScript
description: A complete reference of the TypeScript types and interfaces that Handsontable DataGrid exports, with usage examples for settings, hook callbacks, custom renderers, and editors.
permalink: /typescript-types
canonicalUrl: /typescript-types
tags:
  - typescript
  - types
  - interfaces
  - type safety
react:
  metaTitle: TypeScript types | Handsontable DataGrid for React
angular:
  metaTitle: TypeScript types | Handsontable DataGrid for Angular
vue:
  metaTitle: TypeScript types | Handsontable DataGrid for Vue
searchCategory: Guides
category: Tools and building
menuTag: updated
---

Handsontable DataGrid ships TypeScript declarations for its entire public API. This page lists every type you can import and shows how to use them in common scenarios.

[[toc]]

## Supported TypeScript versions

The published `.d.ts` files require **TypeScript 5.1 or later**.

Handsontable is built with the latest TypeScript release for the strictest internal type checks and the newest language features. The published declarations are then downleveled to TS 5.1 compatibility by replacing types that only exist in TS 5.2 or later (`WeakKey`, `Disposable`) and TS 5.6 or later (`ArrayIterator`, `IteratorObject`) with their TS 5.1 equivalents.

If you use TypeScript older than 5.1, upgrade your TypeScript version before using these declarations.

Raising the minimum supported TypeScript version in a future major release is a breaking change for consumers. Any such change will be called out in the migration guide for that release.

## Entry points

Handsontable exposes types from two entry points. Both give you the same types, so pick the one that matches how you import the library.

**Full package** -- all modules pre-registered, no tree shaking:

```typescript
import Handsontable, { GridSettings, HotInstance } from 'handsontable';
```

**Base package** -- use when you import only the [modules](@/guides/tools-and-building/modules/modules.md) you need:

```typescript
import Handsontable, { GridSettings, HotInstance } from 'handsontable/base';
```

TypeScript `import type` also works for any of the types below, and produces no runtime output:

```typescript
import type { GridSettings, HotInstance } from 'handsontable';
```

## Type reference

### Configuration types

These types describe the settings object you pass to `new Handsontable()` or `updateSettings()`.

| Type | Description |
| --- | --- |
| `GridSettings` | All Handsontable configuration options. Use for the top-level settings object. |
| `ColumnSettings` | Per-column overrides. Each entry in the `columns` array uses this type. |
| `CellProperties` | Merged cell-level settings after cascading from global → column → cell. Read-only at render time. |
| `CellMeta` | Mutable per-cell metadata stored in `hot.getCellMeta()`. Extends `CellProperties`. |
| `Events` | All hook callback signatures, keyed by hook name. Use to type individual hook functions. |
| `SanitizerContext` | The write surfaces the grid passes to the [`sanitizer`](@/api/options.md#sanitizer) option. Annotate the option's second parameter with it to get completion on those values. |
| `TextExtractorContext` | The consumer surfaces the grid passes to the [`textExtractor`](@/api/options.md#textextractor) option. Annotate the option's second parameter with it to get completion on those values. |
| `MenuItemConfig` | A custom item in the object form of the [`contextMenu`](@/api/options.md#contextmenu) and [`dropdownMenu`](@/api/options.md#dropdownmenu) options. |
| `PredefinedMenuItemKey` | A built-in menu item key, such as `'row_above'` or `'hidden_columns_hide'`, for the array form of the same options. |
| `DropdownMenuSection` | A section of the [`dropdownMenu`](@/api/options.md#dropdownmenu) list: a group of your own controls below the menu items. Import it from `handsontable/plugins/dropdownMenu`. |
| `DropdownMenuList` | The `dropdownMenu` list: an array of entries, or a function that returns one. `DropdownMenuEntry` is one entry, and `DropdownMenuContext` is what the function receives. Import them from `handsontable/plugins/dropdownMenu`. |

`MenuItemConfig` and `PredefinedMenuItemKey` are also exported from `handsontable/plugins/contextMenu`, and that import keeps working.

```typescript
import type { GridSettings, ColumnSettings } from 'handsontable';

const columns: ColumnSettings[] = [
  { data: 'name', type: 'text' },
  { data: 'revenue', type: 'numeric', numericFormat: { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 } },
];

const settings: GridSettings = {
  data: myData,
  columns,
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
};
```

### Data types

These types describe the values that move in and out of the grid.

| Type | Description |
| --- | --- |
| `CellValue` | A single cell value: `string \| number \| boolean \| null \| undefined`. |
| `CellChange` | A single change tuple: `[row, column, oldValue, newValue]`. Passed to `beforeChange`. |
| `AppliedCellChange` | A change tuple that was applied: `[row, column, oldValue, newValue]`. The row is `null` when a change that waited for its validator landed on a record that a filter or a trim took out of the visual space. Passed to `afterChange` and `beforeChangeRender`. |
| `RowObject` | A data row as a plain object, used when `data` is an array of objects. |
| `ChangeSource` | A string union of all built-in change source identifiers (e.g. `'edit'`, `'loadData'`, `'UndoRedo.undo'`). |
| `SourceRowData` | A row from the original source data before any index translation. |
| `ColumnDataGetterSetterFunction` | A column's [`data`](@/api/options.md#data) option as a getter/setter function. Change hooks pass it as `prop` when you use a [function data source](@/guides/getting-started/binding-to-data/binding-to-data.md#function-data-source-and-schema). |
| `SelectOptionsObject` | An option entry for the `select` and `autocomplete` cell types: `{ value, label }`. |
| `RangeType` | A cell range descriptor: `{ from: CellCoords, to: CellCoords }`. |

```typescript
import type { AppliedCellChange, ChangeSource } from 'handsontable';

function onAfterChange(changes: AppliedCellChange[] | null, source: ChangeSource): void {
  if (!changes || source === 'loadData') return;

  for (const [row, col, , newValue] of changes) {
    console.log(`Cell [${row}, ${col}] changed to`, newValue);
  }
}
```

### Instance type

| Type | Description |
| --- | --- |
| `HotInstance` | The Handsontable instance returned by `new Handsontable()`. Use to type refs and parameters that accept a live instance. |

```typescript
import Handsontable from 'handsontable';
import type { HotInstance } from 'handsontable';

let hot: HotInstance;

hot = new Handsontable(document.querySelector('#grid')!, {
  data: myData,
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
```

### Geometry classes

`CellCoords` and `CellRange` are runtime classes (not type-only) that you can also use as type annotations.

| Export | Kind | Description |
| --- | --- | --- |
| `CellCoords` | Class | A `{ row, col }` coordinate pair. Returned by selection and navigation APIs. |
| `CellRange` | Class | A `{ from: CellCoords, to: CellCoords }` range. Returned by `getSelectedRange()`. |
| `IndexMapper` | Class | The row or column index translator. Typed access to `hot.rowIndexMapper` and `hot.columnIndexMapper`. |
| `RangeType` | Type | A plain-object range descriptor accepted by APIs that don't require a `CellRange` instance. |

```typescript
import { CellRange } from 'handsontable';

function logSelection(ranges: CellRange[]): void {
  for (const range of ranges) {
    console.log(`from [${range.from.row}, ${range.from.col}] to [${range.to.row}, ${range.to.col}]`);
  }
}
```

### Cell function registry types

Use these string-union types to constrain `type`, `renderer`, `editor`, and `validator` settings to registered names only.

| Type | Description |
| --- | --- |
| `CellType` | Union of all registered cell type aliases: `'text' \| 'numeric' \| 'checkbox' \| ...`. |
| `EditorType` | Union of all registered editor aliases. |
| `RendererType` | Union of all registered renderer aliases. |
| `ValidatorType` | Union of all registered validator aliases. |

```typescript
import type { ColumnSettings, CellType } from 'handsontable';

function buildColumn(type: CellType): ColumnSettings {
  return { type };
}
```

### Editor base type

| Type | Description |
| --- | --- |
| `BaseEditorInstance` | The `BaseEditor` class type. Use to type parameters and return values in custom editor code. |

### Hooks registry type

| Type | Description |
| --- | --- |
| `HooksRegistry` | Describes the static `Handsontable.hooks` object (e.g. `.getRegistered()`). Useful when passing the hooks registry as a typed parameter. |

```typescript
import type { HooksRegistry } from 'handsontable';

function listHooks(hooks: HooksRegistry): string[] {
  return hooks.getRegistered();
}
```

### Theme types

These types are relevant when you use the [theming API](@/api/options.md#themename) or build a custom theme.

| Type | Description |
| --- | --- |
| `ThemeConfig` | The full configuration object for `registerTheme()`. |
| `ThemeParams` | Constructor parameters for creating a theme instance. |
| `ThemeBuilder` | The builder object returned by the theme factory. |
| `ThemeColorScheme` | `'light' \| 'dark' \| 'auto'`. |
| `ThemeColorsConfig` | Color token overrides within a theme config. |
| `ThemeDensityConfig` | Row height and cell padding token overrides. |
| `ThemeDensitySizes` | Numeric sizes within a density config entry. |
| `ThemeIconsConfig` | Icon token overrides. |
| `ThemeLightDarkValue` | A token value with separate light and dark variants. |
| `ThemeSizingConfig` | Font and spacing token overrides. |
| `ThemeTokenValue` | A single design token value. |
| `ThemeTokensConfig` | The full token map used inside a `ThemeConfig`. |
| `BaseTheme` | The base theme object extended by all built-in themes. |

#### Re-export a theme preset

If you publish a theme library, you may re-export a preset from `handsontable/themes/static/variables` as is:

```typescript
import tokensMain from 'handsontable/themes/static/variables/tokens/main';

export const tokens = tokensMain;
```

With `declaration: true`, TypeScript writes the type of `tokens` into your declaration file, so it has to name types such as `ThemeTokensConfig`, `TokenKey`, and `ThemeTokenValue`. Those types live in the `handsontable/themes/types` subpath. Before 19.0, that subpath wasn't importable, and the build failed with `TS2742` on TypeScript 5.1, or with `TS2883` on TypeScript 5.9 and later. From 19.0, the build works without a type annotation.

You can import the same types from `handsontable/themes/types` when you annotate your own theme objects. `handsontable/themes` exports them too.

### Overlay type

| Type | Description |
| --- | --- |
| `OverlayType` | A string union of all Walkontable overlay identifiers: `'top' \| 'bottom' \| 'left' \| 'right' \| ...`. Useful in advanced rendering customizations. |

## Implicit typing of the public API

The types listed above are the ones you need to **import explicitly** when you want to annotate your own variables, parameters, or return values.

The rest of the public API -- plugins, editors, renderers, validators, cell types, and the `Handsontable` class itself -- carries its own TypeScript declarations automatically. You get full type safety and IDE autocomplete for these as a side-effect of importing the value, with no additional type import required.

```typescript
// No type import needed -- ContextMenu is already fully typed.
import { ContextMenu } from 'handsontable/plugins';

// No type import needed -- AutocompleteEditor is already fully typed.
import { AutocompleteEditor } from 'handsontable/editors';

// No type import needed -- numericRenderer is already fully typed.
import { numericRenderer } from 'handsontable/renderers';

// No type import needed -- the Handsontable class and its instance methods are already fully typed.
import Handsontable from 'handsontable';

const hot = new Handsontable(container, {
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
hot.loadData(myData); // IDE autocomplete and type checking work here.
```

The explicit `import type { ... }` pattern from the [type reference](#type-reference) section is only necessary when you need a type as an annotation outside of where the value is already in scope.

## Common patterns

### Type the settings object

Annotate settings directly so TypeScript validates every option:

```typescript
import type { GridSettings } from 'handsontable';

const settings: GridSettings = {
  data: employees,
  colHeaders: ['Name', 'Department', 'Hire date'],
  columns: [
    { data: 'name' },
    { data: 'department' },
    { data: 'hireDate', type: 'date', dateFormat: { year: 'numeric', month: '2-digit', day: '2-digit' } },
  ],
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
};
```

### Type hook callbacks using `Events`

`Events` maps every hook name to its callback signature. Extract a specific callback type with `Events[hookName]`:

```typescript
import type { Events, AppliedCellChange, ChangeSource } from 'handsontable';

const onAfterChange: Events['afterChange'] = (changes: AppliedCellChange[] | null, source: ChangeSource) => {
  if (!changes) return;
  console.log(source, changes);
};

hot.addHook('afterChange', onAfterChange);
```

### Type a custom renderer

Custom renderers receive a typed `CellProperties` argument:

```typescript
import Handsontable from 'handsontable';
import type { CellProperties, HotInstance, GridSettings } from 'handsontable';

function statusRenderer(
  hotInstance: HotInstance,
  TD: HTMLTableCellElement,
  row: number,
  col: number,
  prop: string | number,
  value: string,
  cellProperties: CellProperties
): void {
  Handsontable.renderers.TextRenderer(hotInstance, TD, row, col, prop, value, cellProperties);
  TD.style.color = value === 'Active' ? 'green' : 'red';
}
```

### Type a custom editor

Extend `BaseEditorInstance` for full IDE support when writing custom editors:

```typescript
import { TextEditor } from 'handsontable/editors';
import type { GridSettings } from 'handsontable';

class RatingEditor extends TextEditor {
  override getValue(): string {
    return this.TEXTAREA?.value ?? '';
  }

  override setValue(newValue: string): void {
    if (this.TEXTAREA) {
      this.TEXTAREA.value = newValue;
    }
  }
}

const settings: GridSettings = {
  columns: [{ editor: RatingEditor as unknown as string }],
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
};
```

::: only-for react

### Type the HOT instance in a React ref

`HotTable` exposes its ref as `HotTableRef`, not `HotInstance` -- read the Handsontable instance through `hotRef.current?.hotInstance`. The wrapper takes grid options as individual props, so there's no `settings` prop -- type a reusable settings object as `HotTableProps` and spread it onto `<HotTable>`. See [React methods](@/guides/getting-started/react-methods/react-methods.md) for more on working with the instance ref.

```tsx
import { useRef } from 'react';
import { HotTable } from '@handsontable/react-wrapper';
import type { HotTableRef, HotTableProps } from '@handsontable/react-wrapper';

export function Grid() {
  const hotRef = useRef<HotTableRef>(null);

  const settings: HotTableProps = {
    data: myData,
    // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
  };

  const selectFirstCell = () => {
    hotRef.current?.hotInstance?.selectCell(0, 0);
  };

  return (
    <HotTable
      ref={hotRef}
      {...settings}
    />
  );
}
```

:::

::: only-for angular

### Type the HOT instance in Angular

```typescript
import { Component, ViewChild } from '@angular/core';
import { HotTableComponent, HotTableModule, GridSettings } from '@handsontable/angular-wrapper';

@Component({
  standalone: true,
  imports: [HotTableModule],
  template: `<hot-table [settings]="gridSettings" />`,
})
export class GridComponent {
  @ViewChild(HotTableComponent) hotTable!: HotTableComponent;

  readonly gridSettings: GridSettings = {
    data: myData,
    // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
  };
}
```

Read the Handsontable instance through `hotTable.hotInstance`.

:::

::: only-for vue

### Type the HOT instance in a Vue ref

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';
import type { GridSettings } from 'handsontable';

const hotRef = ref<InstanceType<typeof HotTable> | null>(null);

const settings: GridSettings = {
  data: myData,
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
};
</script>

<template>
  <HotTable ref="hotRef" :settings="settings" />
</template>
```

The ref is typed as the `HotTable` component; read the `HotInstance` through `hotRef.value?.hotInstance`.

:::

## Related articles

**Related guides**

<div class="boxes-list">

- [Modules](@/guides/tools-and-building/modules/modules.md)
- [Custom plugins](@/guides/tools-and-building/custom-plugins/custom-plugins.md)
- [Cell editor](@/guides/cell-functions/cell-editor/cell-editor.md)
- [Cell renderer](@/guides/cell-functions/cell-renderer/cell-renderer.md)

</div>

**Related API reference**

<div class="boxes-list">

- [Configuration options](@/api/options.md)
- [Hooks](@/api/hooks.md)
- [Core](@/api/core.md)

</div>
