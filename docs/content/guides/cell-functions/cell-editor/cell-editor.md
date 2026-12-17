---
type: how-to
title: Cell editor
metaTitle: Cell editor | Handsontable DataGrid for JavaScript
description: Create a custom cell editor function, to have full control over how editing works in the cells of your data grid.
permalink: /cell-editor
canonicalUrl: /cell-editor
react:
  metaTitle: Cell editor | Handsontable DataGrid for React
angular:
  metaTitle: Cell editor | Handsontable DataGrid for Angular
vue:
  metaTitle: Cell editor | Handsontable DataGrid for Vue
searchCategory: Guides
category: Cell functions
---

Create custom cell editors to fully control how values are entered in your data grid.

Each cell can have one editor — a class that manages the editor's DOM element, its value, and the lifecycle from opening to saving. In Handsontable DataGrid, the [`EditorManager`](@/api/baseEditor.md) selects and drives the editor automatically. You create editors by extending [`BaseEditor`](@/api/baseEditor.md) or any of the [built-in editor classes](#built-in-editors).

[[toc]]

::: only-for react

## Component-based editors

Use React components as editors with the `useHotEditor` hook. The hook returns `value`, `setValue`, and `finishEditing`. It accepts callbacks for the editor lifecycle (`onOpen`, `onClose`, `onPrepare`, `onFocus`). `onOpen` receives the DOM event that opened the editor. It is `undefined` when you call `beginEditing()`.

The wrapper mounts the editor in the grid portal, so a click on the editor does not deselect the cell. Form controls in the editor inherit the grid theme `color-scheme`. The `value` from `useHotEditor` updates in the same render as `setValue`. Still call `event.stopPropagation()` on the `mousedown` event of the editor's root element as a backup.

With `useHotEditor`, you position the editor element yourself. The example below places it in `onPrepare`, when a cell is selected, so the editor stays where it was when the grid scrolls or changes size while it is open. To keep the editor on its cell, use [`EditorComponent`](@/guides/cell-functions/custom-cells/custom-cells.md#react). It moves the editor onto the edited cell when the grid scrolls and after the grid changes size.

::: example #example1 :react --js 1 --ts 2

@[code](@/content/guides/cell-functions/cell-editor/react/example1.jsx)
@[code](@/content/guides/cell-functions/cell-editor/react/example1.tsx)

:::

## Class-based editors

Declare the editor as a class that extends a built-in editor (e.g., `TextEditor`) and pass it to the `editor` option in column configuration.

::: example #example2 :react --js 1 --ts 2

@[code](@/content/guides/cell-functions/cell-editor/react/example2.jsx)
@[code](@/content/guides/cell-functions/cell-editor/react/example2.tsx)

:::

The `editor` prop of `HotTable` and `HotColumn` is for components built with `useHotEditor`. To set a class-based editor, or the name of a registered editor, on those components, use the `hotEditor` prop. On `HotColumn`, it sets the editor of that column:

```jsx
<HotColumn hotEditor={CustomEditor} />
```

On `HotTable`, it sets the editor for every column that does not set its own editor or `type`:

```jsx
<HotTable hotEditor="myEditor" />
```

For the `myEditor` alias, see [Registering an editor](#registering-an-editor). The `editor` key of an entry in the `columns` array is a core setting, so it takes a class or a name, as in the example above.

To pick the editor for each column, use one of these:

| Editor | Where to set it |
| --- | --- |
| A component built with `useHotEditor` | The `editor` prop |
| A class that extends a built-in editor or `BaseEditor` | The `hotEditor` prop |
| A built-in or registered editor name, such as `numeric` | The `hotEditor` prop |

A `type` such as `numeric` sets the editor, the renderer, and the validator together. It accepts cell type names only, not the names of editors you registered.

A `type` set on `HotTable` applies to every column that does not set its own `type`.

If you pass a class or an editor name to the `editor` prop, the wrapper uses it as `hotEditor` and logs a warning in the console. Move it to `hotEditor` to remove the warning. When a column also sets `hotEditor`, `hotEditor` wins over that class or name.

To fall back to the editor of the column `type`, leave `editor` out. Passing `editor={undefined}` as a prop has the same effect. An `editor: undefined` key inside a `columns` entry does not: it gives the text editor, so omit the key.

To customize the editor of an autocomplete column, keep `type="autocomplete"` and pass a class that extends `AutocompleteEditor` to `hotEditor`:

```jsx
import { AutocompleteEditor } from 'handsontable/editors/autocompleteEditor';

class CustomAutocompleteEditor extends AutocompleteEditor {}

<HotColumn type="autocomplete" hotEditor={CustomAutocompleteEditor} />
```

To render cells with a component, see the `renderer` prop in the [cell renderer](@/guides/cell-functions/cell-renderer/cell-renderer.md) guide. A function renderer goes in the `hotRenderer` prop.

::: tip

The sections below describe the class-based editor API. All of it applies to React when using the class-based approach.

:::

:::

::: only-for angular

## Component-based editors

Create an Angular component that extends `HotCellEditorComponent<T>` (where `T` is `string`, `number`, or `boolean`). The only method you must implement is `onFocus()`. Use the `finishEdit` and `cancelEdit` outputs to trigger editing completion.

```ts
@Component({
  selector: 'app-custom-editor',
  imports: [FormsModule],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div>
      <input #inputElement type="text" aria-label="Cell value" [value]="getValue()" (keydown)="onKeyDown($event)" />
    </div>
  `,
})
export class CustomEditorComponent extends HotCellEditorComponent<string> {
  @ViewChild('inputElement') inputElement!: ElementRef;

  onFocus(): void {
    this.inputElement.nativeElement.select();
  }
}
```

Pass the component as the `editor` property in column configuration:

```ts
settings = {
  columns: [{ editor: CustomEditorComponent }],
};
```

::: example #example1 :angular --ts 1 --html 2

@[code](@/content/guides/cell-functions/cell-editor/angular/example1.ts)
@[code](@/content/guides/cell-functions/cell-editor/angular/example1.html)

:::

## Class-based editors

Declare the editor as a class that extends a built-in editor (e.g., `TextEditor`) and pass it to the `editor` option in column configuration.

::: example #example2 :angular --ts 1 --html 2

@[code](@/content/guides/cell-functions/cell-editor/angular/example2.ts)
@[code](@/content/guides/cell-functions/cell-editor/angular/example2.html)

:::

::: tip

The sections below describe the class-based editor API. All of it applies to Angular when using the class-based approach.

:::

:::

## How editing works

Handsontable separates rendering (displaying cell values) from editing (changing them). Renderers are stateless functions; editors are stateful classes that own a DOM element and manage the full editing flow.

### EditorManager lifecycle

`EditorManager` orchestrates all editors. For each cell interaction it runs four steps in order:

| Step | When it runs | What it does |
| --- | --- | --- |
| **Select editor** | Cell is selected | Looks up the editor class from the `editor` config option |
| **Prepare** | Cell is selected | Calls `prepare()` to configure the editor for the selected cell |
| **Open** | User triggers editing | Fires `beforeBeginEditing` (return `false` to cancel), then calls `beginEditing()` → `open()` |
| **Close** | User confirms or cancels | Calls `finishEditing()` → `close()` or `focus()` |

**Editing opens on:** <kbd>**Enter**</kbd>, <kbd>**Shift**</kbd>+<kbd>**Enter**</kbd>, <kbd>**F2**</kbd>, double-click.

**Preventing the editor from opening:** Use the [`beforeBeginEditing`](@/api/hooks.md#beforebeginediting) hook to conditionally cancel editor opening. Return `false` from the hook callback to prevent the editor from opening. Returning `undefined` (or any non-boolean value) applies the default behavior, which disallows opening for non-contiguous selections (Ctrl/Cmd+click) and multi-cell selections (Shift+click). Returning `true` removes those restrictions.

**Editing closes on:**

| Key / action | Result |
| --- | --- |
| Click another cell | Saves changes |
| <kbd>**Enter**</kbd> / <kbd>**Shift**</kbd>+<kbd>**Enter**</kbd> | Saves and moves selection down / up |
| <kbd>**Tab**</kbd> / <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd> | Saves and moves selection right / left |
| <kbd>**Ctrl**</kbd>/<kbd>⌘</kbd>+<kbd>**Enter**</kbd> or <kbd>**Alt**</kbd>/<kbd>⌥</kbd>+<kbd>**Enter**</kbd> | Inserts a line break |
| <kbd>**Page Up**</kbd> / <kbd>**Page Down**</kbd> | Saves and scrolls one screen |
| <kbd>**Escape**</kbd> | Cancels without saving |

::: tip

**IME support:** For Chinese, Japanese, or Korean input, enable [`imeFastEdit`](@/api/options.md#imefastedit) to let users start typing immediately without pressing <kbd>Enter</kbd> or <kbd>F2</kbd>. See the [IME support](@/guides/internationalization/ime-support/ime-support.md) guide.

:::

**Overriding keyboard behavior:** Register a [`beforeKeyDown`](@/api/hooks.md#beforekeydown) hook listener and return `false` to prevent `EditorManager` from processing a specific key. The native `event.stopImmediatePropagation()` does not stop Handsontable's internal key pipeline - you must [block the keyboard shortcut's actions](@/guides/navigation/custom-shortcuts/custom-shortcuts.md#block-a-keyboard-shortcuts-actions) by returning `false` from the hook's callback. Register the listener in `open()` and remove it in `close()` so it only intercepts events while your editor is active.

While an editor built on `BaseEditor` is open, the `editor` [shortcut context](@/guides/navigation/custom-shortcuts/custom-shortcuts.md) is active. It saves on <kbd>**Enter**</kbd>, <kbd>**Shift**</kbd>+<kbd>**Enter**</kbd>, <kbd>**Tab**</kbd>, <kbd>**Page Up**</kbd>, and <kbd>**Page Down**</kbd>, saves in every selected cell on <kbd>**Ctrl**</kbd>/<kbd>⌘</kbd>+<kbd>**Enter**</kbd>, and cancels on <kbd>**Escape**</kbd>. The arrow keys stay in your editor when it was opened with <kbd>**Enter**</kbd>, <kbd>**F2**</kbd>, or a double-click, and save and move the selection when it was opened by typing. Every other key reaches your editor's element. The line breaks in the table above come from the built-in text editor. The `grid` context comes back when editing finishes, so end the edit with `finishEditing()` or `cancelChanges()` rather than by calling `close()` yourself: after a bare `close()` the editor counts as open. If it was opened with <kbd>**Enter**</kbd>, <kbd>**F2**</kbd>, or a double-click, the arrow keys then do nothing, and only <kbd>**Enter**</kbd>, <kbd>**Tab**</kbd>, <kbd>**Escape**</kbd>, or a click on a cell brings the grid's keys back. If it was opened by typing, an arrow key saves what the hidden field holds and moves the selection. An <kbd>**Enter**</kbd> listener of your own that calls `finishEditing()` runs beside the built-in one, which then opens the editor again, or validates a rejected value a second time, so call `event.stopPropagation()` in it. <kbd>**Enter**</kbd>, <kbd>**Tab**</kbd>, and <kbd>**Escape**</kbd> pressed on a control inside your editor, such as a button or a list, also save or cancel the edit, and their default action does not run. If the control needs one of these keys, call `event.stopPropagation()` in its `keydown` listener, or return `false` from a [`beforeKeyDown`](@/api/hooks.md#beforekeydown) callback. Keep your editor's element inside `hot.rootElement` or `hot.rootPortalElement`: the grid stops listening to the keyboard when the focus moves outside them. To keep the grid's shortcuts while a class-based editor is open, call `this.hot.getShortcutManager().setActiveContextName('grid')` at the end of `open()`. In React, `EditorComponent` activates the `editor` context after your `onOpen` callback runs, so this opt-out does not work there. A `useHotEditor` editor can call it in `onOpen`, on the instance from your `HotTable` ref.

**Editor singleton:** Each editor class has exactly one instance per table. The constructor and `init()` run once per table; `prepare()` runs every time you select a cell that uses that editor.

## BaseEditor API

All custom editors extend `Handsontable.editors.BaseEditor`. In an ESM project, import it from `handsontable/editors/baseEditor`. In a script-tag (UMD) project, access it as `Handsontable.editors.BaseEditor`.

### Common methods

These methods are already implemented in `BaseEditor`. Override them only when necessary — always call `super.method()` first when you do.

| Method | Description |
| --- | --- |
| `prepare()` | Configures the editor for the selected cell. Sets `this.row`, `this.col`, `this.prop`, `this.TD`, and `this.cellProperties`. Parameters: `(row, col, prop, td, originalValue, cellProperties)`. |
| `beginEditing()` | Sets the initial editor value, activates the `editor` [shortcut context](@/guides/navigation/custom-shortcuts/custom-shortcuts.md), and calls `open()`. Passes `newInitialValue` to `setValue()` when it is a string. Otherwise passes the cell value after the value getter. Parameters: `(newInitialValue, event)`. |
| `finishEditing()` | Validates and saves the value, or restores the original when `restoreOriginalValue` is `true`. When `ctrlDown` is `true`, applies the value to all selected cells. Calls `close()` on success or `focus()` when validation fails. Parameters: `(restoreOriginalValue?, ctrlDown?, callback?)`. |
| `discardEditor()` | Called after validation. If valid, calls `close()`; if invalid, calls `focus()` to keep the editor open. A value rejected under `allowInvalid: false` is also announced to screen readers, and the element `getInvalidStateElement()` returns gets `aria-invalid="true"` until the user enters a value the validator accepts, presses <kbd>**Escape**</kbd>, or scrolls the cell out of view. Parameter: `(result)`. |
| `saveValue()` | Validates and saves `value`. Applies to all selected cells when `ctrlDown` is `true`. Parameters: `(value, ctrlDown)`. |
| `isOpened()` | Returns `true` if the editor is currently open. |
| `getInvalidStateElement()` | Returns the element that holds the value. Under `allowInvalid: false` it gets `aria-invalid="true"` when the validator rejects the value, until the user enters a value the validator accepts, presses <kbd>**Escape**</kbd>, or scrolls the cell out of view. Returns `null` by default, so the rejection is only announced. Override it to return your editor's input. An `aria-invalid` of `"false"` or `""` that you set is replaced during the rejection and put back after it. Any other value you set stays, and nothing is written when `ariaTags` is `false`. |
| `extend()` | Returns a new subclass of the current editor. Overriding methods on the returned class does not affect the original. Useful for ES5 environments; in ES6+ prefer `class MyEditor extends BaseEditor {}`. |

### Abstract methods

You must implement all of these in your custom editor class.

| Method | Description |
| --- | --- |
| `init()` | Called once when the editor object is created. Build the editor's DOM here. |
| `getValue()` | Returns the current editor value to be saved as the new cell value. |
| `setValue()` | Updates the editor to display the new value. `beginEditing()` passes the cell value after the value getter, or the string you passed to `beginEditing()`. When the editor needs a string, use `value == null ? '' : String(value)`. Parameter: `(value)`. |
| `open()` | Shows the editor. Runs with the `editor` shortcut context active, so <kbd>**Enter**</kbd> saves and <kbd>**Escape**</kbd> cancels without code of your own. |
| `close()` | Hides the editor after editing ends. |
| `focus()` | Focuses the editor input. Called when validation fails and the editor must stay open, after the rejection is announced and the field is marked invalid. |

### Editor instance properties

Available as `this.property` inside any editor method.

| Property | Type | Description |
| --- | --- | --- |
| `hot` | `Handsontable.Core` | The Handsontable instance this editor belongs to. Set once in the constructor; never changes. |
| `row` | `number` | Visual row index of the active cell. Updated by `prepare()`. |
| `col` | `number` | Visual column index of the active cell. Updated by `prepare()`. |
| `prop` | `string` | Data property name for the active cell (for object data sources). Updated by `prepare()`. |
| `TD` | `HTMLTableCellElement` | DOM node of the active cell. Updated by `prepare()`. |
| `cellProperties` | `object` | Configuration of the active cell. Updated by `prepare()`. Includes all standard cell options and any custom properties (e.g., `selectOptions`). |

## Built-in editors

| Alias | Editor class |
| --- | --- |
| `autocomplete` | `Handsontable.editors.AutocompleteEditor` |
| `checkbox` | `Handsontable.editors.CheckboxEditor` |
| `date` | `Handsontable.editors.DateEditor` |
| `dropdown` | `Handsontable.editors.DropdownEditor` |
| `handsontable` | `Handsontable.editors.HandsontableEditor` |
| `numeric` | `Handsontable.editors.NumericEditor` |
| `password` | `Handsontable.editors.PasswordEditor` |
| `select` | `Handsontable.editors.SelectEditor` |
| `text` | `Handsontable.editors.TextEditor` |
| `time` | `Handsontable.editors.TimeEditor` |

## Creating a custom editor

Two approaches are available:

- **Extend an existing editor** when you want most of its behavior and only need to change a few details (e.g., swap the input element type).
- **Extend `BaseEditor` directly** when you need an entirely different UI (e.g., a dropdown list, a date picker, a color picker).

### Extending an existing editor

Override only the methods you need. The `PasswordEditor` below extends `TextEditor` and replaces the `<textarea>` with `<input type="password">`. Since both elements share the same DOM API, only `createElements()` needs to change.

To style single options of a `dropdown` or `autocomplete` column, set [`allowHtml`](@/api/options.md#allowhtml) and wrap each label in an element with your class. [Style a single option](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md#style-a-single-option) shows the steps.

Not every built-in editor edits in a `<textarea>`. The `autocomplete`, `dropdown`, and `handsontable` editors edit in an `<input type="text">`: their `TEXTAREA` property keeps its name and holds an `HTMLInputElement`. A class that extends one of them gets that input.

The `autocomplete` and `dropdown` editors extend `TextEditor`. Their list of choices is not a nested grid. It is a `div.ht-popup.ht-editor__list` in the editor's holder, which holds a `ul.ht-list.ht-listbox` of `li.ht-listbox__option` items. The `handsontable` editor still shows its list in a nested grid.

::: only-for javascript

::: example #example1 --js 1 --ts 2

@[code](@/content/guides/cell-functions/cell-editor/javascript/example1.js)
@[code](@/content/guides/cell-functions/cell-editor/javascript/example1.ts)

:::

:::

::: only-for react

::: example #example3 :react --js 1 --ts 2

@[code](@/content/guides/cell-functions/cell-editor/react/example3.jsx)
@[code](@/content/guides/cell-functions/cell-editor/react/example3.tsx)

:::

:::

::: only-for angular

::: example #example3 :angular --ts 1 --html 2

@[code](@/content/guides/cell-functions/cell-editor/angular/example3.ts)
@[code](@/content/guides/cell-functions/cell-editor/angular/example3.html)

:::

:::

::: only-for vue

::: example #example1 :vue3

@[code](@/content/guides/cell-functions/cell-editor/vue/example1.vue)

:::

:::

### Building an editor from scratch

Extend `BaseEditor` directly for full control. The `SelectEditor` below renders a `<select>` dropdown. It also overrides keyboard behavior so <kbd>**Arrow Up**</kbd> / <kbd>**Arrow Down**</kbd> cycle through options rather than closing the editor.

Key implementation decisions:
- **`init()`** - DOM is created here (runs once), not in `prepare()` or `open()`.
- **`data-hot-input="true"`** - Required on the editor element. Without it, Handsontable treats clicks on the editor as clicks outside it and closes the editor immediately.
- **`prepare()`** - Options are populated here so each cell can have its own list via `selectOptions`.
- **`open()` / `close()`** - The `beforeKeyDown` hook is registered when opening and cleared when closing, scoping key interception to this editor only.

::: only-for javascript

::: example #example2 --js 1 --ts 2 --css 3

@[code](@/content/guides/cell-functions/cell-editor/javascript/example2.js)
@[code](@/content/guides/cell-functions/cell-editor/javascript/example2.ts)
@[code](@/content/guides/cell-functions/cell-editor/javascript/example2.css)

:::

:::

::: only-for react

To use a class-based editor from scratch in React, pass the editor class as the `editor` key of an entry in the `columns` array, or as the `hotEditor` prop of `HotTable` or `HotColumn`. See the [class-based editors](#class-based-editors) section for an example.

:::

::: only-for angular

To use a class-based editor from scratch in Angular, pass the editor class as the `editor` property in a column configuration object. See the [class-based editors](#class-based-editors) section for an example.

:::

::: only-for vue

::: example #example2 :vue3

@[code](@/content/guides/cell-functions/cell-editor/vue/example2.vue)

:::

:::

## Registering an editor

Register your editor under a string alias so it can be referenced by name in configuration instead of passing the class directly:

```js
Handsontable.editors.registerEditor('myEditor', MyEditor);
```

After registration, use the alias in column configuration:

::: only-for javascript

```js
new Handsontable(container, {
  columns: [
    { editor: 'myEditor' },
  ],
});
```

:::

::: only-for react

```jsx
<HotTable columns={[{ editor: 'myEditor' }]} />
```

To set the alias on `HotTable` or `HotColumn`, use the `hotEditor` prop:

```jsx
<HotTable hotEditor="myEditor" />
```

::: tip

Registering an editor with `registerEditor` and referencing it by a string alias works for class-based editors only. Component-based editors (those using `useHotEditor`) cannot be registered this way, because they depend on React's rendering lifecycle to function.

For component-based editors, pass the component directly to the `editor` prop of `HotTable` or `HotColumn` - no registration step is needed. For a class-based editor or a registered alias, use the `hotEditor` prop.

:::

To reuse the same editor component across multiple columns, import and pass it wherever it is needed:

```jsx
import { MySelectEditor } from './MySelectEditor';

<HotTable>
  <HotColumn editor={MySelectEditor} />
  <HotColumn editor={MySelectEditor} />
</HotTable>
```

:::

::: only-for angular

```ts
settings = { columns: [{ editor: 'myEditor' }] };
```

```html
<hot-table [settings]="settings" />
```

:::

::: only-for vue

```html
<HotTable :settings="{ columns: [{ editor: 'myEditor' }] }" />
```

:::

Handsontable defines these aliases by default: `autocomplete`, `base`, `checkbox`, `date`, `dropdown`, `handsontable`, `numeric`, `password`, `select`, `text`, `time`.

Choose a unique alias (e.g., `'myorg.select'`) to avoid overwriting built-in editors. Registering under an existing alias silently overwrites the previous mapping.

## Publishing a custom editor

If you intend to distribute your editor as a library, two extra steps make it easy for others to discover and extend it.

**Step 1: Register the alias** (covered above) so users can reference the editor by name:

```js
Handsontable.editors.registerEditor('myorg.select', MySelectEditor);
```

**Step 2: Expose the class on `Handsontable.editors`** so users can retrieve and extend it without importing from your source module:

```js
Handsontable.editors.MySelectEditor = MySelectEditor;
```

To extend a published editor, retrieve it with `getEditor()`:

```js
const MySelectEditor = Handsontable.editors.getEditor('myorg.select');

class ExtendedSelectEditor extends MySelectEditor {
  // override methods as needed
}
```

::: tip

`getEditor('alias')` returns the class itself, not an instance. It is the recommended way to retrieve a class by alias because it works regardless of whether the class is accessible in the current module scope.

:::

## Result

You now have a custom cell editor that controls how values are entered in your data grid. You can extend a built-in editor for small changes, or build from `BaseEditor` for a completely custom editing experience.

## Related keyboard shortcuts

| Windows | macOS | Action | Excel | Sheets |
| --- | --- | --- | :---: | :---: |
| Arrow keys | Arrow keys | Move the cursor through the text | &check; | &check; |
| Alphanumeric keys | Alphanumeric keys | Enter the pressed key's value into the cell | &check; | &check; |
| <kbd>**Enter**</kbd> | <kbd>**Enter**</kbd> | Complete the cell entry and move to the cell below | &check; | &check; |
| <kbd>**Shift**</kbd>+<kbd>**Enter**</kbd> | <kbd>⇧</kbd>+<kbd>**Enter**</kbd> | Complete the cell entry and move to the cell above | &check; | &check; |
| <kbd>**Tab**</kbd> | <kbd>**Tab**</kbd> | Complete the cell entry and move to the next cell<sup>\*</sup> | &check; | &check; |
| <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd> | <kbd>⇧</kbd>+<kbd>**Tab**</kbd> | Complete the cell entry and move to the previous cell<sup>\*</sup> | &check; | &check; |
| <kbd>**Delete**</kbd> | <kbd>**Delete**</kbd> | Delete one character after the cursor<sup>\*</sup> | &check; | &check; |
| <kbd>**Backspace**</kbd> | <kbd>**Backspace**</kbd> | Delete one character before the cursor<sup>\*</sup> | &check; | &check; |
| <kbd>**Home**</kbd> | <kbd>**Home**</kbd> | Move the cursor to the beginning of the text<sup>\*</sup> | &check; | &check; |
| <kbd>**End**</kbd> | <kbd>**End**</kbd> | Move the cursor to the end of the text<sup>\*</sup> | &check; | &check; |
| <kbd>**Ctrl**</kbd> + Arrow keys | <kbd>⌘</kbd> + Arrow keys | Move the cursor to the beginning or to the end of the text | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Shift**</kbd> + Arrow keys | <kbd>⌘</kbd>+<kbd>⇧</kbd> + Arrow keys | Extend the selection to the beginning or to the end of the text | &check; | &check; |
| <kbd>**Page Up**</kbd> | <kbd>**Page Up**</kbd> | Complete the cell entry and move one screen up | &check; | &check; |
| <kbd>**Page Down**</kbd> | <kbd>**Page Down**</kbd> | Complete the cell entry and move one screen down | &check; | &check; |
| <kbd>**Alt**</kbd>+<kbd>**Enter**</kbd> | <kbd>⌥</kbd>+<kbd>**Enter**</kbd> | Insert a line break | &cross; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Enter**</kbd> | <kbd>⌃</kbd>/<kbd>⌘</kbd>+<kbd>**Enter**</kbd> | Insert a line break | &cross; | &check; |
| <kbd>**Escape**</kbd> | <kbd>**Escape**</kbd> | Cancel the cell entry and exit the editing mode | &check; | &check; |

<sup>\*</sup> This action depends on your [layout direction](@/guides/internationalization/layout-direction/layout-direction.md).

::: only-for javascript

## Related articles

**Related guides**

<div class="boxes-list">

- [Custom editor in React](@/react/guides/cell-functions/cell-editor/cell-editor.md)
- [Custom editor in Angular](@/angular/guides/cell-functions/cell-editor/cell-editor.md)
- [Custom editor in Vue 3](@/vue/guides/cell-functions/cell-editor/cell-editor.md)

</div>

:::

::: only-for react

## Related API reference

:::

::: only-for angular

## Related API reference

:::

**APIs**

<div class="boxes-list">

- [BasePlugin](@/api/basePlugin.md)

</div>

**Configuration options**

<div class="boxes-list">

- [editor](@/api/options.md#editor)
- [enterBeginsEditing](@/api/options.md#enterbeginsediting)
- [imeFastEdit](@/api/options.md#imefastedit)

</div>

**Core methods**

<div class="boxes-list">

- [destroyEditor()](@/api/core.md#destroyeditor)
- [getActiveEditor()](@/api/core.md#getactiveeditor)
- [getCellEditor()](@/api/core.md#getcelleditor)
- [getCellMeta()](@/api/core.md#getcellmeta)
- [getCellMetaAtRow()](@/api/core.md#getcellmetaatrow)
- [getCellsMeta()](@/api/core.md#getcellsmeta)
- [setCellMeta()](@/api/core.md#setcellmeta)
- [setCellMetaObject()](@/api/core.md#setcellmetaobject)
- [removeCellMeta()](@/api/core.md#removecellmeta)

</div>

**Hooks**

<div class="boxes-list">

- [beforeBeginEditing](@/api/hooks.md#beforebeginediting)
- [afterBeginEditing](@/api/hooks.md#afterbeginediting)
- [afterGetCellMeta](@/api/hooks.md#aftergetcellmeta)
- [beforeGetCellMeta](@/api/hooks.md#beforegetcellmeta)

</div>
