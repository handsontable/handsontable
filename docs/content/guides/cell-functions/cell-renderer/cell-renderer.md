---
type: how-to
title: Cell renderer
metaTitle: Cell renderer | Handsontable DataGrid for JavaScript
description: Create a custom cell renderer function, to have full control over how a cell looks.
permalink: /cell-renderer
canonicalUrl: /cell-renderer
react:
  metaTitle: Cell renderer | Handsontable DataGrid for React
angular:
  metaTitle: Cell renderer | Handsontable DataGrid for Angular
vue:
  metaTitle: Cell renderer | Handsontable DataGrid for Vue
searchCategory: Guides
category: Cell functions
---

A cell renderer is a function that controls how Handsontable DataGrid displays cell content in the DOM. Override a built-in renderer or write your own to customize the visual output.

[[toc]]

## Use a cell renderer

You can use any of the built-in renderers by specifying their alias name in your column configuration. The example below shows how to use the `numeric` renderer, which formats numeric values according to the cell's formatting options:

::: only-for javascript

```js
const container = document.querySelector("#container");
const hot = new Handsontable(container, {
  data: someData,
  columns: [
    {
      renderer: "numeric",
    },
  ],
});
```

:::

::: only-for react

```jsx
<HotTable
  data={someData}
  columns={[
    {
      renderer: "numeric",
    },
  ]}
/>
```

:::

::: only-for angular

```ts
settings = {
  columns: [
    {
      renderer: "numeric",
    },
  ]
};
```

:::

::: only-for vue

```html
<HotTable :settings="{ columns: [{ renderer: 'numeric' }] }" />
```

:::

::: only-for react

## Declare a custom renderer as a component

Handsontable's React wrapper lets you create custom cell renderers using React components.

To use your component as a Handsontable renderer, pass it in the `renderer` prop if either `HotTable` or `HotColumn` components, as you would with any other config option.

::: tip

Handsontable's [`autoRowSize`](@/api/options.md#autorowsize) and [`autoColumnSize`](@/api/options.md#autocolumnsize) options require calculating the widths/heights of some of the cells before rendering them into the table. For this reason, it's not currently possible to use them alongside component-based renderers, as they're created after the table's initialization.

Be sure to turn those options off in your Handsontable configuration, as keeping them enabled may cause unexpected results. Please note that [`autoColumnSize`](@/api/options.md#autocolumnsize) is enabled by default.

:::

::: example #example1 :react --js 1 --ts 2

@[code](@/content/guides/cell-functions/cell-renderer/react/example1.jsx)
@[code](@/content/guides/cell-functions/cell-renderer/react/example1.tsx)

:::

A component in a cell is reused for another record after a sort, a filter, or a scroll. State from `useState` stays with the cell position, not with the record, so a value you set on one record can show on another. Keep state outside the component, keyed by the record. Resetting the state with a `key` or a `useEffect` clears it, but doesn't move it to the record.

## Use the renderer component within React's context

In this example, React's `Context` passes information available in the main app component to the renderer. In this case, we're using just the renderer, but the same principle works with [editors](@/guides/cell-functions/cell-editor/cell-editor.md) as well.

::: example #example2 :react --css 1 --js 2 --ts 3

@[code](@/content/guides/cell-functions/cell-renderer/react/example2.css)
@[code](@/content/guides/cell-functions/cell-renderer/react/example2.jsx)
@[code](@/content/guides/cell-functions/cell-renderer/react/example2.tsx)

:::

## Declare a custom renderer as a function

You can also declare a custom renderer for the `HotTable` component by declaring it as a function. In the simplest scenario, you can pass the rendering function as the `hotRenderer` prop into `HotTable` or `HotColumn`.
If you need the renderer to be a part of a `columns` config array, declare it under the `renderer` key.

The following example implements `@handsontable/react-wrapper` with a custom renderer added to one of the columns. It takes an image URL as the input and renders the image in the edited cell.

::: example #example3 :react --js 1 --ts 2

@[code](@/content/guides/cell-functions/cell-renderer/react/example3.jsx)
@[code](@/content/guides/cell-functions/cell-renderer/react/example3.tsx)

:::

:::

::: only-for angular

## Declare a custom renderer as a component

Handsontable's Angular wrapper lets you create custom cell renderers using Angular components. To do so, create a component that extends the base renderer class `HotCellRendererComponent`.

In the Angular wrapper for Handsontable, a renderer can be provided either as an Angular component or as a function. To use your component as a Handsontable renderer, pass it in the `renderer` prop to the `HotTableComponent`, as you would with any other config option.

::: tip

Handsontable's [`autoRowSize`](@/api/options.md#autorowsize) and [`autoColumnSize`](@/api/options.md#autocolumnsize) options require calculating the widths/heights of some of the cells before rendering them into the table. For this reason, it's not currently possible to use them alongside component-based renderers, as they're created after the table's initialization.

Be sure to turn those options off in your Handsontable configuration, as keeping them enabled may cause unexpected results. Please note that [`autoColumnSize`](@/api/options.md#autocolumnsize) is enabled by default.

:::

::: example #example1 :angular --ts 1 --html 2

@[code](@/content/guides/cell-functions/cell-renderer/angular/example1.ts)
@[code](@/content/guides/cell-functions/cell-renderer/angular/example1.html)

:::

You can create and use a custom cell renderer component that utilizes the `rendererProps` property and use them inside the renderer component.

::: example #example3 :angular --ts 1 --html 2

@[code](@/content/guides/cell-functions/cell-renderer/angular/example3.ts)
@[code](@/content/guides/cell-functions/cell-renderer/angular/example3.html)

:::

## Declare a custom renderer as an Angular template

The Angular wrapper supports using an Angular `TemplateRef` as a renderer. This is particularly useful if you want to leverage the power of Angular templates directly, without creating a full component.

::: example #example2 :angular --ts 1 --html 2

@[code](@/content/guides/cell-functions/cell-renderer/angular/example2.ts)
@[code](@/content/guides/cell-functions/cell-renderer/angular/example2.html)

:::

## Declare a custom renderer as a function

You can also declare a custom renderer for the `HotTable` component by declaring it as a function. In the simplest scenario, you can pass the rendering function as the `renderer` prop into `HotTableComponent`.

The following example implements `@handsontable/angular-wrapper` with a custom renderer added to one of the columns. It takes an image URL as the input and renders the image in the edited cell.

::: example #example4 :angular --ts 1 --html 2

@[code](@/content/guides/cell-functions/cell-renderer/angular/example4.ts)
@[code](@/content/guides/cell-functions/cell-renderer/angular/example4.html)

:::

:::

::: only-for vue

## Declare a custom renderer as a component

Handsontable's Vue wrapper lets you create custom cell renderers using Vue components.

To use a Vue component as a renderer, define the component with `defineComponent`. Then write a renderer function that mounts it into a container element inside the cell, with Vue's `render` and `h` helpers. Store a reference to the container in a property of the `td` element, and reuse the container on each render call. Vue then patches the existing component instead of mounting a new one. To pass static props alongside the cell data, merge them into the second argument of `h()`.

Don't mount the component into the `td` element itself. The grid reuses `td` elements, so the same element can show a component column now and a text column after a scroll or a column move. Vue's `render` doesn't clear what another renderer left in the cell, and it keeps updating its own nodes after another renderer removes them. In both cases, the cell shows another column's text. To prevent this, check on each render call that the container is still inside the cell, and put it back if it isn't.

The grid doesn't unmount the component. If the component uses a timer, a subscription, or shared state, keep a list of the containers, and call `render(null, container)` for each one when you destroy the grid.

::: tip

Handsontable's [`autoRowSize`](@/api/options.md#autorowsize) and [`autoColumnSize`](@/api/options.md#autocolumnsize) options require calculating the widths/heights of some of the cells before rendering them into the table. For this reason, it's not currently possible to use them alongside component-based renderers, as they're created after the table's initialization.

Be sure to turn those options off in your Handsontable configuration, as keeping them enabled may cause unexpected results. Please note that [`autoColumnSize`](@/api/options.md#autocolumnsize) is enabled by default.

:::

::: example #example1 :vue3

@[code](@/content/guides/cell-functions/cell-renderer/vue/example1.vue)

:::

If your component needs access to a Vue application context -- for example, global components, plugins, or `provide` / `inject` -- use `createApp(Component, props).mount(td)` instead of `render()`. Store a reference to the mounted app on the `td` element and call `app.unmount()` at the start of each render call to avoid leaking app instances. You don't need a container here, because `mount()` clears the cell first. The following example injects a currency formatter into the cell component:

::: example #example2 :vue3

@[code](@/content/guides/cell-functions/cell-renderer/vue/example2.vue)

:::

:::

::: only-for react angular

::: tip

All the sections below describe how to utilize the features available for the Handsontable function-based renderers.

:::

:::

## Register custom cell renderer

To register your own alias use `registerRenderer()` function from the `handsontable/renderers` module. It takes two arguments:

- `rendererName` - a string representing a renderer function
- `renderer` - a renderer function that will be represented by `rendererName`

If you'd like to register `asteriskDecoratorRenderer` under alias `asterisk` you have to call:

```js
import { registerRenderer } from "handsontable/renderers";

registerRenderer("asterisk", asteriskDecoratorRenderer);
```

::: only-for angular

::: tip

When using `registerRenderer()`, remember to call it at startup (e.g. in `main.ts` or `AppModule`), not in the component constructor. This ensures the renderer is registered before the table is initialized.

:::

:::

Choose aliases wisely. If you register your renderer under name that is already registered, the target function will be overwritten:

```js
import { registerRenderer } from "handsontable/renderers";

registerRenderer("text", asteriskDecoratorRenderer);
```

Now `"text"` alias points to `asteriskDecoratorRenderer` function, not the built-in `textRenderer`.

So, unless you intentionally want to overwrite an existing alias, try to choose a unique name. A good practice is prefixing your aliases with some custom name (for example your GitHub username) to minimize the possibility of name collisions. This is especially important if you want to publish your renderer, because you never know aliases has been registered by the user who uses your renderer.

```js
import { registerRenderer } from "handsontable/renderers";

registerRenderer("asterisk", asteriskDecoratorRenderer);
```

Someone might already registered such alias

```js
import { registerRenderer } from "handsontable/renderers";

registerRenderer("my.asterisk", asteriskDecoratorRenderer);
```

That's better.

## Use an alias

The final touch is to use registered aliases. That way users can easily refer to an alias without the need to know the name of the function.

To sum up, a well prepared renderer function should look like this:

```js
import { registerRenderer } from "handsontable/renderers";

function customRenderer(
  hotInstance,
  td,
  row,
  column,
  prop,
  value,
  cellProperties
) {
  // ...your custom logic of the renderer
}

// Register an alias
registerRenderer("my.custom", customRenderer);
```

From now on, you can use `customRenderer` like so:

::: only-for javascript

```js
const container = document.querySelector("#container");
const hot = new Handsontable(container, {
  data: someData,
  columns: [
    {
      renderer: "my.custom",
    },
  ],
});
```

:::

::: only-for react

```jsx
<HotTable
  data={someData}
  columns={[
    {
      renderer: "my.custom",
    },
  ]}
/>
```

:::

::: only-for angular

```ts
settings = {
  columns: [
    {
      renderer: "my.custom",
    },
  ]
};
```

:::

::: only-for vue

```html
<HotTable :settings="{ columns: [{ renderer: 'my.custom' }] }" />
```

:::

When your custom renderer should preserve the default text output, call the built-in `textRenderer()` first. See [Extend a built-in renderer](#extend-a-built-in-renderer).

## Extend a built-in renderer

When you build on top of a built-in renderer such as `textRenderer` or `htmlRenderer`, Handsontable doesn't call it for you. You call it inside your custom renderer, before your extra logic.

Use `textRenderer` when you want plain-text output and then apply styling or additional DOM changes.

Use `htmlRenderer` when your output is trusted HTML and you intentionally render with `innerHTML`.

Skip the built-in renderer when your renderer fully controls cell output from scratch, for example the image-based `coverRenderer` in [Render custom HTML in cells](#render-custom-html-in-cells).

The simplest way to write such a renderer is [`rendererFactory()`](@/guides/cell-functions/custom-cells/custom-cells.md#rendererfactory). It passes all the cell arguments to your callback as a single object, so the callback receives everything by name. Write the callback as a regular function or an arrow function:

```js
import { rendererFactory, textRenderer } from "handsontable/renderers";

const customRenderer = rendererFactory(
  ({ instance, td, row, column, prop, value, cellProperties }) => {
    textRenderer(instance, td, row, column, prop, value, cellProperties);

    td.style.fontWeight = "bold";
  }
);
```

If you write a plain renderer function instead, you can call the built-in renderer in one of two ways:

```js
// Direct invocation style, common in ESM and TypeScript examples.
// Works in a `function` declaration and in an arrow function.
textRenderer(instance, td, row, column, prop, value, cellProperties);

// Legacy style, common in classic JavaScript examples.
// Use it inside a `function` declaration or a `function` expression.
textRenderer.apply(this, arguments);
```

::: warning

Use `textRenderer.apply(this, arguments)` only inside a `function` declaration or a `function` expression. An arrow function takes `this` and `arguments` from the code around it, so the call can throw a `ReferenceError` or pass the wrong values to the built-in renderer. In an arrow function, call the built-in renderer directly or use [`rendererFactory()`](@/guides/cell-functions/custom-cells/custom-cells.md#rendererfactory).

:::

### Handsontable runs `baseRenderer` for you

`baseRenderer` is a separate renderer, and it isn't one of the renderers described above. It adds the cell's class names and ARIA attributes, including [`className`](@/api/options.md#classname), [`readOnly`](@/api/options.md#readonly), and the invalid-cell class.

Since version 17.0.0, Handsontable runs `baseRenderer` for you. It runs after your custom renderer, whenever your renderer didn't run it. Your cells keep their class names even when your renderer calls no built-in renderer at all. Before version 17.0.0, such cells received no class names.

Call `baseRenderer` yourself when you need it to run before your changes -- for example, when your renderer sets a class that `baseRenderer` also manages, such as the invalid-cell class. A `baseRenderer` that runs last removes that class.

## Render custom HTML in cells

This example shows how to use custom cell renderers to display HTML content in a cell. This is a very powerful feature. Just remember to escape any HTML code that could be used for XSS attacks.

::: warning Security
Handsontable does not include a built-in HTML sanitizer. When rendering untrusted user HTML, you must supply your own sanitizer via the [`sanitizer`](@/api/options.md#sanitizer) option. Without it, rendering untrusted HTML creates XSS vulnerabilities. See [Security](@/guides/security/security/security.md) for details.
:::

In the below configuration:

- **Title** column uses built-in HTML renderer that allows any HTML. This is unsafe if your data comes from an untrusted source. A Handsontable user can enter `<script>` or other potentially malicious tags using the cell editor.
- **Description** column also uses HTML renderer (same as above)
- **Comments** column uses a custom renderer (`safeHtmlRenderer`). This should be safe for user input, because only certain tags are allowed
- **Cover** column accepts image URL as a string and converts it to a `<img>` in the renderer

::: only-for javascript
::: example #example4 --js 1 --ts 2

@[code](@/content/guides/cell-functions/cell-renderer/javascript/example4.js)
@[code](@/content/guides/cell-functions/cell-renderer/javascript/example4.ts)

:::
:::

::: only-for react
::: example #example4 :react --js 1 --ts 2

@[code](@/content/guides/cell-functions/cell-renderer/react/example4.jsx)
@[code](@/content/guides/cell-functions/cell-renderer/react/example4.tsx)

:::
:::

::: only-for angular
::: example #example5 :angular --ts 1 --html 2

@[code](@/content/guides/cell-functions/cell-renderer/angular/example5.ts)
@[code](@/content/guides/cell-functions/cell-renderer/angular/example5.html)

:::
:::

::: only-for vue

::: example #example4 :vue3

@[code](@/content/guides/cell-functions/cell-renderer/vue/example4.vue)

:::

:::

## Render hyperlinks in cells

::: tip Built-in option
To link the URLs in cell values without a custom renderer, use the [`autoLink`](@/guides/cell-features/clickable-links/clickable-links.md) option. It validates every URL against a fixed scheme allowlist for you.
:::

A common use of a custom renderer is to turn a cell value into a clickable hyperlink. The renderer reads the cell value, builds an anchor (`<a>`) element, and appends it to the cell's DOM node.

```js
function hyperlinkRenderer(instance, td, row, column, prop, value, cellProperties) {
  Handsontable.dom.empty(td);

  const link = document.createElement('a');

  link.href = value;
  link.textContent = value;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';

  td.appendChild(link);

  return td;
}
```

Assign the renderer to a column through the [`renderer`](@/api/options.md#renderer) option, or register it by alias with `registerRenderer()` as shown in [Register custom cell renderer](#register-custom-cell-renderer).

::: warning Security
When the link comes from untrusted input, validate the URL before rendering it. An unchecked `href` lets an attacker inject a `javascript:` link or other XSS vector. See [Security](@/guides/security/security/security.md) for details.
:::

## Render custom HTML in header

You can also put HTML into row and column headers. If you need to attach events to DOM elements like the checkbox below, just remember to identify the element by class name, not by id. This is because row and column headers are duplicated in the DOM tree and id attribute must be unique.

If your goal is to extend a built-in renderer before adding custom logic, see [Extend a built-in renderer](#extend-a-built-in-renderer).

::: warning Security
Handsontable does not include a built-in HTML sanitizer. When header content comes from untrusted sources, supply a [`sanitizer`](@/api/options.md#sanitizer) function to prevent XSS.
:::

::: only-for javascript
::: example #example5 --js 2 --ts 3 --html 1

@[code](@/content/guides/cell-functions/cell-renderer/javascript/example5.html)
@[code](@/content/guides/cell-functions/cell-renderer/javascript/example5.js)
@[code](@/content/guides/cell-functions/cell-renderer/javascript/example5.ts)

:::
:::

::: only-for react
::: example #example5 :react --js 1 --ts 2

@[code](@/content/guides/cell-functions/cell-renderer/react/example5.jsx)
@[code](@/content/guides/cell-functions/cell-renderer/react/example5.tsx)

:::
:::

::: only-for angular
::: example #example6 :angular --ts 1 --html 2

@[code](@/content/guides/cell-functions/cell-renderer/angular/example6.ts)
@[code](@/content/guides/cell-functions/cell-renderer/angular/example6.html)

:::
:::

::: only-for vue

::: example #example5 :vue3

@[code](@/content/guides/cell-functions/cell-renderer/vue/example5.vue)

:::

:::

## Add event listeners in cell renderer function

If you are writing an advanced cell renderer, and you want to add some custom behavior after a certain user action (i.e. after user hover a mouse pointer over a cell) you might be tempted to add an event listener directly to table cell node passed as an argument to the `renderer` function. Unfortunately, this will almost always cause you trouble and you will end up with either performance issues or having the listeners attached to the wrong cell.

This is because Handsontable:

- Calls `renderer` functions multiple times per cell - this can lead to having multiple copies of the same event listener attached to a cell
- Reuses table cell nodes during table scrolling and adding/removing new rows/columns - this can lead to having event listeners attached to the wrong cell

Before deciding to attach an event listener in cell renderer make sure, that there is no [Handsontable event](@/guides/getting-started/events-and-hooks/events-and-hooks.md) that suits your needs. Using _Handsontable events_ system is the safest way to respond to user actions.

If you did't find a suitable _Handsontable event_ put the cell content into a wrapping `<div>`, attach the event listener to the wrapper and then put it into the table cell.

## Changes made outside a renderer do not survive

Handsontable reuses `td` elements as you scroll, sort, filter, and load data. Before it paints a cell with a renderer, it resets only part of the element:

- **Cleared before each repaint:** the `class` attribute, the inline `style`, the `dir` attribute, and the accessibility attributes. The reset removes every attribute whose name contains `role` or `aria-`, so it also removes `data-role` and `data-aria-label`. With [`ariaTags`](@/api/options.md#ariatags) enabled, it then sets the cell's own `role="gridcell"`, `tabindex`, `aria-colindex`, and `aria-describedby` (when the grid has column headers), so your renderer starts from those on every cell, new or reused. On Windows, a cell gets the column header in `aria-describedby` only when another table's row takes it, such as a cell of a frozen column; every other cell starts without it. A renderer that reads `role` or `aria-describedby` before it writes sees Handsontable's value, so set the attribute without checking it first. On a cell that the previous paint [described](@/guides/accessibility/accessibility/accessibility.md#cell-descriptions-for-screen-readers) (a read-only cell, a link, a merged block), the `aria-describedby` value also holds the reference to that description after the column header. A `role` that your renderer sets replaces Handsontable's. So does an `aria-describedby`, except that a cell with a description keeps your value and gets the reference to its description added to it. A renderer-set `aria-colindex` or `tabindex` does not: Handsontable writes its own value back after the renderer runs. One accessibility attribute is not cleared: the `aria-hidden="true"` that Handsontable sets on a copy of a cell that another table draws on top, such as the main table's copy of a cell in a frozen row. Don't set or remove `aria-hidden` on the `td` in a renderer. To hide part of a cell from screen readers, set it on an element inside the cell.
- **Kept on the reused cell:** other `data-*` attributes, the `title` attribute, child nodes, event listeners (see [Add event listeners in cell renderer function](#add-event-listeners-in-cell-renderer-function)), and properties that your code assigns to the element.

What a renderer leaves behind in the second group shows up on whichever record the cell displays next. A stale tag, tooltip, or `data-*` attribute then appears on the wrong row. [Understanding rendering](@/guides/optimization/rendering/rendering.md#why-direct-dom-changes-disappear) explains when a render happens.

To keep a reused cell correct, follow this rule: on every render, empty the cell, and set or remove every attribute your renderer uses. Don't write an attribute only when a condition is true.

```js
// Do not do this. The cell keeps the attribute after it shows another record.
if (value === 'Blocked') {
  td.setAttribute('data-status', 'blocked');
}

// Do this instead. The attribute matches the current value on every render.
if (value === 'Blocked') {
  td.setAttribute('data-status', 'blocked');
} else {
  td.removeAttribute('data-status');
}
```

Built-in content renderers, such as `textRenderer`, replace the cell's content. A custom renderer that calls one first, as the [Extend a built-in renderer](#extend-a-built-in-renderer) section shows, starts from clean content. A renderer that builds its own nodes empties the cell itself, for example with `td.textContent = ''`, before it appends them.

The [`afterRenderer`](@/api/hooks.md#afterrenderer) hook runs on the same reused `td`, after the renderer. Don't empty the cell there, because that removes the value the renderer just wrote. Remove any node you added on an earlier call, then set or remove every attribute you use, on every call.

::: warning

A class, style, or accessibility attribute you write straight onto a cell's DOM node disappears at the next render:

```js
// Do not do this. The next render removes the class.
hot.getCell(0, 0).classList.add('my-highlight');
```

:::

You have two supported ways to make a visual change stick:

- Store it in the cell's metadata, so that a built-in renderer reapplies it on every render. Because [`setCellMeta()`](@/api/core.md#setcellmeta) does not repaint the grid, follow it with [`render()`](@/api/core.md#render):

  ```js
  hot.setCellMeta(0, 0, 'className', 'my-highlight');
  hot.render();
  ```

- Write a custom renderer. A renderer runs on every render, so what it writes is always reapplied. If your renderer reads state outside the grid and the grid uses [`renderMode: 'onChange'`](@/api/options.md#rendermode), set `renderMode: 'always'` on its cells, or call [`markCellChanged()`](@/api/core.md#markcellchanged) after that state changes.

For the full picture of when a render happens and what it covers, see [Understanding rendering](@/guides/optimization/rendering/rendering.md).

## Add a tooltip to a cell

To show a description when users hover over a cell, set the HTML `title` attribute of the cell's `td` element in a custom renderer. The browser displays the attribute's value as a native tooltip. Browsers show a `title` tooltip only on mouse hover, so keyboard and touch users usually don't see it, and screen readers can ignore it on a grid cell. Don't put information that users need only in the tooltip.

Setting `title` in a cell's configuration does not work. The [`title`](@/api/options.md#title) option sets a column header's label, so `cells: () => ({ title: 'Description' })` adds no `title` attribute to the `td`. Set the attribute on the element in the renderer.

Because Handsontable reuses cells, a `td` can still hold the `title` of a record that was rendered in it earlier. To avoid showing the wrong tooltip, set the attribute when a cell has a description and remove it when it doesn't, on every call of the renderer.

If the renderer reads state from outside the grid, as the `descriptions` lookup below does, and the grid uses [`renderMode: 'onChange'`](@/api/options.md#rendermode), see [Changes made outside a renderer do not survive](#changes-made-outside-a-renderer-do-not-survive).

The renderer below calls the built-in text renderer first, then sets or removes `title` based on the cell's value. Assign it to the `renderer` option of the column that shows the description:

::: only-for javascript

```js
import { textRenderer } from 'handsontable/renderers/textRenderer';

const descriptions = new Map([
  ['SKU-4821', 'Back in stock on 2025-07-14.'],
  ['SKU-0093', 'Discontinued by the supplier.'],
]);

const tooltipRenderer = (hot, td, row, column, prop, value, cellProperties) => {
  textRenderer(hot, td, row, column, prop, value, cellProperties);

  const description = descriptions.get(value);

  if (description) {
    td.title = description;
  } else {
    td.removeAttribute('title');
  }

  return td;
};

// In the grid settings:
const columns = [{ renderer: tooltipRenderer }, {}];
```

:::

::: only-for react

```jsx
import { textRenderer } from 'handsontable/renderers/textRenderer';

const descriptions = new Map([
  ['SKU-4821', 'Back in stock on 2025-07-14.'],
  ['SKU-0093', 'Discontinued by the supplier.'],
]);

const tooltipRenderer = (hot, td, row, column, prop, value, cellProperties) => {
  textRenderer(hot, td, row, column, prop, value, cellProperties);

  const description = descriptions.get(value);

  if (description) {
    td.title = description;
  } else {
    td.removeAttribute('title');
  }

  return td;
};

// Pass it to <HotTable columns={columns} />:
const columns = [{ renderer: tooltipRenderer }, {}];
```

:::

::: only-for angular

```ts
import Handsontable from 'handsontable/base';
import { GridSettings } from '@handsontable/angular-wrapper';
import { textRenderer } from 'handsontable/renderers/textRenderer';

const descriptions = new Map<string, string>([
  ['SKU-4821', 'Back in stock on 2025-07-14.'],
  ['SKU-0093', 'Discontinued by the supplier.'],
]);

const tooltipRenderer = (
  hot: Handsontable,
  td: HTMLTableCellElement,
  row: number,
  column: number,
  prop: string | number,
  value: unknown,
  cellProperties: Handsontable.CellProperties
) => {
  textRenderer(hot, td, row, column, prop, value, cellProperties);

  const description = descriptions.get(String(value));

  if (description) {
    td.title = description;
  } else {
    td.removeAttribute('title');
  }

  return td;
};

// In the component class. Pass the rows through the `[data]` input.
readonly hotSettings: GridSettings = {
  columns: [{ renderer: tooltipRenderer }, {}],
};
```

:::

::: only-for vue

```vue
<script setup lang="ts">
import type { BaseRenderer } from 'handsontable/renderers';
import { textRenderer } from 'handsontable/renderers/textRenderer';

const descriptions = new Map<string, string>([
  ['SKU-4821', 'Back in stock on 2025-07-14.'],
  ['SKU-0093', 'Discontinued by the supplier.'],
]);

const tooltipRenderer: BaseRenderer = (hot, td, row, column, prop, value, cellProperties) => {
  textRenderer(hot, td, row, column, prop, value, cellProperties);

  const description = descriptions.get(String(value));

  if (description) {
    td.title = description;
  } else {
    td.removeAttribute('title');
  }

  return td;
};

// Pass it to <HotTable :columns="columns" />:
const columns = [{ renderer: tooltipRenderer }, {}];
</script>
```

:::

If you need a tooltip that keyboard users can reach, or one with your own markup, render your own element instead of `title`. Show it from [`afterOnCellMouseOver`](@/api/hooks.md#afteroncellmouseover) and hide it in [`afterOnCellMouseOut`](@/api/hooks.md#afteroncellmouseout). Also show it from [`afterSelectionEnd`](@/api/hooks.md#afterselectionend) and hide it in [`afterDeselect`](@/api/hooks.md#afterdeselect), so that moving the selection with the arrow keys shows it too. In `afterOnCellMouseOut`, show the tip of the selected cell again instead of hiding it, so that a mouse pass doesn't hide the tip of a cell the keyboard has selected.

To attach a note that users can add, edit, and delete, use the [`comments`](@/guides/cell-features/comments/comments.md) plugin instead of a tooltip.

## Get ideas from the recipes

A renderer can draw anything that fits in a cell: a chart, a rating, a color, or a set of buttons. These recipes build complete renderers that you can copy and adapt:

<div class="boxes-list">

- [Sparkline cell renderer](@/recipes/rendering-styling/sparkline-cell-renderer/sparkline-cell-renderer.md)
- [Conditional row coloring](@/recipes/rendering-styling/conditional-row-coloring/conditional-row-coloring.md)
- [Star rating](@/recipes/cell-types/rating/rating.md)
- [Radio buttons](@/recipes/cell-types/radio/radio.md)
- [Feedback](@/recipes/cell-types/feedback/feedback.md)
- [Color picker](@/recipes/cell-types/color-picker/color-picker.md)

</div>

## Performance considerations

Cell renderers are called separately for every displayed cell, during every table render. Table can be rendered multiple times during its lifetime (after table scroll, after table sorting, after cell edit etc.), therefore you should keep your `renderer` functions as simple and fast as possible or you might experience a performance drop, especially when dealing with large sets of data.

If you only need to format the displayed value (e.g., add units, format dates, or apply text transformations), consider using the [`valueFormatter`](@/api/options.md#valueformatter) option instead of a custom renderer. The `valueFormatter` is called before the renderer and focuses solely on value transformation, making it more performant for simple formatting tasks. Use a renderer when you need to modify the DOM structure, add custom HTML elements, or handle complex visual layouts.

When a renderer computes something slow from the cell's data -- a chart, a parsed document, a formatted summary -- compute it once and reuse it. Key that cache by the data record or by the cell coordinates, never by the `td` element: the grid reuses each `td` for a different record as you scroll, so a `td`-keyed cache misses on almost every call. The [Cache the output of an expensive cell renderer](@/recipes/performance/expensive-cell-renderer/expensive-cell-renderer.md) recipe walks through the pattern, including how to invalidate the cache when the data changes.

## Result

You now have a custom cell renderer that controls how cell content appears in the DOM. You can use a built-in renderer by alias, register and reuse your own with `registerRenderer()`, or write inline renderer functions for full control over the cell's HTML structure.

## Related blog articles

<div class="boxes-list gray">

- [Getting started with cell renderers](https://handsontable.com/blog/getting-started-with-cell-renderers)

</div>

## Related API

### Overview

A renderer is a function that determines how a cell looks. It's responsible for the complete cell rendering process, including DOM structure creation, content insertion, applying CSS classes, setting accessibility attributes, and managing all visual aspects of the cell.

::: tip

If you only need to format the displayed value (e.g., add units, format dates, or apply text transformations), consider using the [`valueFormatter`](@/api/options.md#valueformatter) option instead. It's more performant and simpler for value-only transformations. Use a renderer when you need to modify the DOM structure, add custom HTML elements, or handle complex visual layouts. See the [`renderer` vs `valueFormatter`](#renderer-vs-valueformatter) section for a detailed comparison.

:::

### Built-in renderers

Handsontable provides 10 built-in renderers that you can use by their alias names. Each renderer is designed for a specific use case:

| Alias | What the renderer does |
|-------|------------------------|
| `autocomplete` | Renders autocomplete cells with suggestions |
| `checkbox` | Renders checkbox cells for boolean values or values defined by [`checkedTemplate`](@/api/options.md#checkedtemplate) and [`uncheckedTemplate`](@/api/options.md#uncheckedtemplate) options |
| `date` | Renders date values with date formatting |
| `dropdown` | Renders dropdown cells with select options |
| `html` | Renders HTML content in cells (allows raw HTML) |
| `numeric` | Renders numeric values with number formatting |
| `password` | Renders password fields (masks the displayed value) |
| `text` | Renders plain text (default renderer) |
| `time` | Renders time values with time formatting |

Using aliases provides a convenient way to specify which renderer should be used without needing to reference the full renderer function. You can change the renderer function associated with an alias without modifying the code that uses it.

### `renderer` vs `valueFormatter`

Handsontable provides two distinct options for controlling how cell values are displayed: [`valueFormatter`](@/api/options.md#valueformatter) and [`renderer`](@/api/options.md#renderer). This section provides a detailed comparison to help you choose the right tool for your use case.

#### What is `renderer`?

The `renderer` option is a function responsible for the complete cell rendering process. It handles DOM structure creation, content insertion (via `innerText` or `innerHTML`), applying CSS classes, setting accessibility attributes, and managing all visual aspects of the cell.

**Function signature:**
```js
renderer(hotInstance, td, row, col, prop, value, cellProperties)
```

**When to use `renderer`:**
- Modify DOM structure (add icons, custom HTML elements, complex layouts)
- Apply custom styling or CSS classes dynamically
- Handle accessibility attributes
- Create interactive elements within cells
- When you need full control over the cell's HTML structure

**Example:**

```js
function customRenderer(hotInstance, td, row, col, prop, value, cellProperties) {
  // Create custom DOM structure
  td.innerHTML = `
    <div class="custom-wrapper">
      <span class="icon">📊</span>
      <span class="value">${value}</span>
    </div>
  `;
}
```

#### What is `valueFormatter`?

The `valueFormatter` option (available since v17.0.0) is a function that transforms cell values before they are displayed. It focuses solely on value transformation and is called by the rendering engine right before the renderer function executes.

**Function signature:**
```js
valueFormatter(value, cellProperties) => formattedValue
```

**When to use `valueFormatter`:**
- Transform displayed values (add prefix, suffix, units)
- Format dates, numbers, or text in a custom way
- Apply simple text transformations
- When you only need to change what is displayed, not how it's rendered

**Example:**

::: only-for javascript

```js
columns: [
  {
    data: 'price',
    valueFormatter(value) {
      return value ? `$${value.toFixed(2)}` : '';
    }
  },
  {
    data: 'weight',
    valueFormatter(value) {
      return value ? `${value} kg` : '';
    }
  }
]
```

:::

::: only-for react

```jsx
columns={[{
  data: 'price',
  valueFormatter(value) {
    return value ? `$${value.toFixed(2)}` : '';
  }
}]}
```

:::

::: only-for angular

```ts
settings = {
  columns: [
    {
      data: 'price',
      valueFormatter(value) {
        return value ? `$${value.toFixed(2)}` : '';
      }
    }
  ]
};
```

:::

::: only-for vue

```html
<HotTable :settings="{
  columns: [{
    data: 'price',
    valueFormatter(value) {
      return value ? `$${value.toFixed(2)}` : '';
    }
  }]
}" />
```

:::

#### Key differences

| Aspect | `valueFormatter` | `renderer` |
|--------|------------------|------------|
| **Purpose** | Transform the value | Complete cell rendering |
| **Scope** | Value transformation only | DOM structure, styling, accessibility |
| **Performance** | Faster (called before renderer) | More overhead (full DOM manipulation) |
| **Use case** | Simple formatting (units, prefixes) | Complex layouts, custom HTML |
| **Returns** | Formatted value | Nothing (modifies DOM directly) |

#### Using `renderer` and `valueFormatter` together

Using both `renderer` and `valueFormatter` together is recommended when you need both value formatting and custom DOM structure. This approach separates concerns: `valueFormatter` handles value transformation, while `renderer` focuses on DOM manipulation. This separation improves maintainability and code clarity. The `valueFormatter` executes first, transforming the value, and then the `renderer` receives the formatted value:

::: only-for javascript

```js
columns: [
  {
    data: 'amount',
    // First, format the value
    valueFormatter(value) {
      return `$${value.toFixed(2)}`;
    },
    // Then, render it with custom DOM structure
    renderer(hotInstance, td, row, col, prop, value, cellProperties) {
      TD.innerHTML = `<div class="amount-cell"><span class="currency">${value}</span></div>`;
    }
  }
]
```

:::

::: only-for react

```jsx
columns={[{
  data: 'amount',
  valueFormatter(value) {
    return `$${value.toFixed(2)}`;
  },
  renderer(hotInstance, TD, row, col, prop, value, cellProperties) {
    TD.innerHTML = `<div class="amount-cell"><span class="currency">${value}</span></div>`;
  }
}]}
```

:::

::: only-for angular

```ts
settings = {
  columns: [
    {
      data: 'amount',
      valueFormatter(value) {
        return `$${value.toFixed(2)}`;
      },
      renderer(hotInstance, td, row, col, prop, value, cellProperties) {
        TD.innerHTML = `<div class="amount-cell"><span class="currency">${value}</span></div>`;
      }
    }
  ]
};
```

:::

::: only-for vue

```html
<HotTable :settings="{
  columns: [{
    data: 'amount',
    valueFormatter(value) {
      return `$${value.toFixed(2)}`;
    },
    renderer(hotInstance, td, row, col, prop, value, cellProperties) {
      td.innerHTML = `<div class='amount-cell'><span class='currency'>${value}</span></div>`;
    }
  }]
}" />
```

:::

In this example, `valueFormatter` adds the currency symbol and formatting, while `renderer` wraps it in a custom DOM structure with additional styling.

#### Format symbols outside the `Intl` standard

The `numeric` renderer's `numericFormat` option formats numbers through `Intl.NumberFormat`, which only recognizes ISO 4217 currency codes and a fixed list of ECMA-402 sanctioned units. Symbols outside that list, such as the Bitcoin symbol (₿) or per mille (‰), aren't available through `numericFormat`. Attach them with `valueFormatter` instead:

::: only-for javascript

::: example #example6 --js 1 --ts 2

@[code](@/content/guides/cell-functions/cell-renderer/javascript/example6.js)
@[code](@/content/guides/cell-functions/cell-renderer/javascript/example6.ts)

:::

:::

::: only-for react

::: example #example6 :react --js 1 --ts 2

@[code](@/content/guides/cell-functions/cell-renderer/react/example6.jsx)
@[code](@/content/guides/cell-functions/cell-renderer/react/example6.tsx)

:::

:::

::: only-for angular

::: example #example7 :angular --ts 1 --html 2

@[code](@/content/guides/cell-functions/cell-renderer/angular/example7.ts)
@[code](@/content/guides/cell-functions/cell-renderer/angular/example7.html)

:::

:::

::: only-for vue

::: example #example6 :vue3

@[code](@/content/guides/cell-functions/cell-renderer/vue/example6.vue)

:::

:::

### Configuration options and API

::: only-for javascript

**Related guides**

<div class="boxes-list">

- [Custom renderer in React](@/react/guides/cell-functions/cell-renderer/cell-renderer.md)
- [Custom renderer in Angular](@/angular/guides/cell-functions/cell-renderer/cell-renderer.md)
- [Custom renderer in Vue 3](@/vue/guides/cell-functions/cell-renderer/cell-renderer.md)

</div>

:::

**APIs**

<div class="boxes-list">

- [BasePlugin](@/api/basePlugin.md)

</div>

**Configuration options**

<div class="boxes-list">

- [renderer](@/api/options.md#renderer)
- [valueFormatter](@/api/options.md#valueformatter)
- [sanitizer](@/api/options.md#sanitizer)

</div>

**Core methods**

<div class="boxes-list">

- [getCellMeta()](@/api/core.md#getcellmeta)
- [getCellMetaAtRow()](@/api/core.md#getcellmetaatrow)
- [getCellsMeta()](@/api/core.md#getcellsmeta)
- [getCellRenderer()](@/api/core.md#getcellrenderer)
- [setCellMeta()](@/api/core.md#setcellmeta)
- [setCellMetaObject()](@/api/core.md#setcellmetaobject)
- [removeCellMeta()](@/api/core.md#removecellmeta)

</div>

**Hooks**

<div class="boxes-list">

- [afterGetCellMeta](@/api/hooks.md#aftergetcellmeta)
- [afterGetColumnHeaderRenderers](@/api/hooks.md#aftergetcolumnheaderrenderers)
- [afterGetRowHeaderRenderers](@/api/hooks.md#aftergetrowheaderrenderers)
- [afterRenderer](@/api/hooks.md#afterrenderer)
- [beforeGetCellMeta](@/api/hooks.md#beforegetcellmeta)
- [beforeRenderer](@/api/hooks.md#beforerenderer)

</div>
