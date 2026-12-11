---
type: how-to
title: Accessibility
metaTitle: Accessibility | Handsontable DataGrid for JavaScript
description: Learn about Handsontable DataGrid's accessibility features.
permalink: /accessibility
canonicalUrl: /accessibility
tags:
  - accessibility
  - a11y
  - aria
  - nvda
  - voiceover
  - wcag
  - wcag 2.2
  - section 508
  - ada
  - vpat
  - conformance report
react:
  metaTitle: Accessibility | Handsontable DataGrid for React
angular:
  metaTitle: Accessibility | Handsontable DataGrid for Angular
vue:
  metaTitle: Accessibility | Handsontable DataGrid for Vue
searchCategory: Guides
category: Accessibility
menuTag: updated
addedIn: "14.0.0"
---
Handsontable DataGrid supports keyboard navigation, screen readers, and ARIA roles. Use these steps to configure accessible behavior for your users.

Handsontable {{$a11y.target.long}}. The {{$a11y.report.link}} states how far the grid conforms today, per success criterion.

[[toc]]

## Overview

Accessibility features of Handsontable include:

- Keyboard navigation that lets you use the grid without a mouse.
- Support for screen readers, tested with {{$a11y.matrix.sentence}}.
- Flexible API to configure keyboard shortcuts and navigation methods.
- A published {{$a11y.report.link}}, version {{$a11y.report.version}} ({{$a11y.report.date}}), with the result per success criterion and the known gaps.

## Standards built on WCAG

Most local standards and regulations build on the Web Content Accessibility Guidelines ([WCAG]({{$a11y.target.url}})).
Handsontable {{$a11y.target.long}}. The {{$a11y.report.link}}, version {{$a11y.report.version}} ({{$a11y.report.date}}), states, for each success criterion, the conformance level or that it was not evaluated, and lists the known gaps.
The standards that build on WCAG include:

**USA**

<div class="boxes-list">

- [Section 508 of the US Rehabilitation Act](https://www.section508.gov/){target="_blank"}
- [Americans with Disabilities Act (ADA)](https://www.ada.gov/resources/web-guidance/){target="_blank"}

</div>

**Europe**

<div class="boxes-list">

- [European Accessibility Act (EAA)](https://ec.europa.eu/social/main.jsp?catId=1202){target="_blank"}
- [Web Accessibility Directive (WAD)](https://eur-lex.europa.eu/legal-content/EN/LSU/?uri=CELEX:32016L2102){target="_blank"}

</div>

**Canada**

<div class="boxes-list">

- [Standard on Web Accessibility](https://www.tbs-sct.canada.ca/pol/doc-eng.aspx?id=23601){target="_blank"}

</div>

## Keyboard navigation

Handsontable doesn't require a mouse to navigate across the grid's elements. This is an important feature for those users with temporary or permanent motor impairments for whom following the mouse cursor is difficult. Keyboard navigation is also a great way to improve productivity, which is why many users choose the keyboard over the mouse regardless of their accessibility needs.

Our experience with hundreds of implementations shows that Handsontable tends to be used either as a **spreadsheet application** or a **data grid component**. While at first the difference seems subtle, it significantly impacts user expectations regarding navigation.

In a typical spreadsheet application (think of Microsoft Excel or Google Sheets), you can't move the focus onto headers. This makes it difficult to sort or filter data without knowing complex [keyboard shortcuts](@/guides/navigation/keyboard-shortcuts/keyboard-shortcuts.md). Additionally, opening a [column menu](@/guides/accessories-and-menus/column-menu/column-menu.md) is not trivial.
Handsontable offers flexibility in this regard, letting you switch between data grid and spreadsheet "modes". To do that switch, you can use a combination of two options: [`navigableHeaders`](@/api/options.md#navigableheaders) to enable or disable moving focus onto headers, and [`tabNavigation`](@/api/options.md#tabnavigation) to decide if the <kbd>**Tab**</kbd> key can be used to navigate across cells and headers.

To control arrow-key wrapping at grid boundaries, use [`autoWrapRow`](@/api/options.md#autowraprow) and [`autoWrapCol`](@/api/options.md#autowrapcol). `autoWrapRow` wraps focus to the adjacent row when you move right or left past a row edge. `autoWrapCol` wraps focus to the adjacent column when you move up or down past a column edge.

The following table provides more details about these two scenarios:
 
| Aspect                    | Data grid mode                                                                                                                                                                                                                                          | Spreadsheet mode (default)                                                                                                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Configuration             | [`navigableHeaders: true`](@/api/options.md#navigableheaders) <br>  [`tabNavigation: false`](@/api/options.md#tabnavigation)                                                                                                                            | [`navigableHeaders: false`](@/api/options.md#navigableheaders) <br> [`tabNavigation: true`](@/api/options.md#tabnavigation)                                                                             |
| Primary navigation method | Arrow keys                                                                                                                                                                                                                                              | <kbd>**Tab**</kbd> / <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd>                                                                                                                                            |
| Navigable headers         | Yes                                                                                                                                                                                                                                                     | No                                                                                                                                                                                                      |
| Navigation                | Use the arrow keys navigate across the grid. Use simple shortcuts such as <kbd>**Enter**</kbd> or <kbd>**Space**</kbd> to open menus or interact with headers, cells, or cell editors. <br><br>You can't use the <kbd>**Tab**</kbd> key for navigation. | Use <kbd>**Tab**</kbd> / <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd> to navigate across the grid.<br>This behavior is similar to Excel or Google Sheets. <br><br>To open menus, use more complex shortcuts. |
| Focus behavior            | One tab stop. The grid is included in the page tab sequence only once.                                                                                                                                                                                  | Multiple tab stops. All tabbable elements of the grid, such as cells, are included in the page tab sequence.                                                                                            |

### Move the focus into the grid

The grid's `treegrid` element is the tab stop above the rows. It is the element that wraps the grid's tables inside the root element. While the focus is outside the grid, it has `tabindex="0"`.

- A <kbd>**Tab**</kbd> key press that brings the focus to the grid selects a cell.
- A focus that arrives another way stays on the `treegrid` element and selects no cell. Assistive technology can move the focus this way, and so can a script that calls `focus()` on that element. The element shows a focus ring while it holds the focus. Press <kbd>**Tab**</kbd>, <kbd>**Enter**</kbd>, or an arrow key to select a cell. Press <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd> to leave the grid.

## Navigation shortcuts

Handsontable provides a wide range of [keyboard shortcuts](@/guides/navigation/keyboard-shortcuts/keyboard-shortcuts.md), but some of them are particularly important for users who navigate the grid with the keyboard only. For example, actions triggered while navigating across headers involve simple key combinations, making them intuitive and useful. For more complex scenarios, you can [customize the shortcuts keys](@/guides/navigation/custom-shortcuts/custom-shortcuts.md) through the API.

| Windows                                                                                                 | macOS                                                                                                  | Action              | Focused element |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------- | --------------- |
| <kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**↓**</kbd>                                                | <kbd>⇧</kbd>+<kbd>⌥</kbd>+<kbd>**↓**</kbd>                                            | Open a column menu  | Any cell        |
| <kbd>**Ctrl**</kbd>+<kbd>**Enter**</kbd>                                                                | <kbd>⌘</kbd>+<kbd>**Enter**</kbd>                                                                | Open a column menu  | Column header   |
| <kbd>**Enter**</kbd>                                                                                    | <kbd>**Enter**</kbd>                                                                                   | Sort data           | Column header   |
| <kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**↑**</kbd>                                                | <kbd>⇧</kbd>+<kbd>⌥</kbd>+<kbd>**↑**</kbd>                                            | Collapse or expand a column group | Any cell, column header |
| <kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**→**</kbd> <br> <kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**←**</kbd> | <kbd>⇧</kbd>+<kbd>⌥</kbd>+<kbd>**→**</kbd> <br> <kbd>⇧</kbd>+<kbd>⌥</kbd>+<kbd>**←**</kbd> | Expand or collapse a parent row; <kbd>**←**</kbd> also moves to the parent row | Any cell, row header |
| <kbd>**Alt**</kbd>+<kbd>**A**</kbd>                                                                     | <kbd>⌥</kbd>+<kbd>**A**</kbd>                                                                 | Clear filters       | Any cell        |
| <kbd>**Ctrl**</kbd>+<kbd>**Space**</kbd>                                                                | <kbd>⌃</kbd>+<kbd>**Space**</kbd>*                                                              | Select a column     | Any cell        |
| <kbd>**Shift**</kbd>+<kbd>**Space**</kbd>                                                               | <kbd>⇧</kbd>+<kbd>**Space**</kbd>                                                              | Select a row        | Any cell        |
| <kbd>**Ctrl**</kbd>+<kbd>**Shift**</kbd>+<kbd>**\\**</kbd> <br> <kbd>**Shift**</kbd>+<kbd>**F10**</kbd> | <kbd>⌘</kbd>+<kbd>⇧</kbd>+<kbd>**\\**</kbd> <br> <kbd>⇧</kbd>+<kbd>**F10**</kbd> | Open a context menu | Any cell        |

*To use this shortcut, disable the default macOS behavior for the <kbd>**Ctrl**</kbd>+<kbd>**Space**</kbd> key combination, under **System Settings** > **Keyboard** > **Keyboard Shortcuts** > **Input Sources**.

For filter-menu-specific navigation details, including <kbd>**Tab**</kbd> traversal and hover behavior, see [Column filter](@/guides/columns/column-filter/column-filter.md#navigate-the-filter-menu).

## Support for screen readers

Although semantic HTML doesn't need any additional attributes to be properly interpreted by assistive technologies, some of Handsontable's complex features are not fully covered by the HTML specification. That's why Handsontable provides support for screen readers with ARIA attributes (Accessible Rich Internet Applications) applied to its HTML markup.

Handsontable is tested with the screen readers below: the ones the audit behind the {{$a11y.report.link}} covered, and the ones an automated run checks. The list changes only when an audit or an automated run adds to it.

{{$a11y.matrix.list}}

Browsers in the last audit: {{$a11y.browsers.sentence}}.

{{$a11y.notes.mobile}}

{{$a11y.notes.automation}}

## Name and describe the grid

A screen reader reads the name of the grid when the focus enters it. Without a name, it reads only the role, so give each grid a name that says what data it holds. Pick one of these options:

- [`ariaLabelledby`](@/api/options.md#arialabelledby): the `id` of a visible heading or another element that names the grid. Use it when the page already shows a title for the grid.
- [`ariaLabel`](@/api/options.md#arialabel): the name as text. Use it when the page shows no title for the grid.

To add a longer description, such as instructions or a note about the data, set [`ariaDescribedby`](@/api/options.md#ariadescribedby) to the `id` of the element that holds it. A screen reader reads the description after the name.

::: only-for javascript

```html
<h2 id="sales-title">Quarterly sales</h2>
<p id="sales-help">Amounts in US dollars. Press Enter to edit a cell.</p>
<div id="example"></div>
```

```js
const hot = new Handsontable(container, {
  ariaLabelledby: 'sales-title',
  ariaDescribedby: 'sales-help',
});
```

:::

::: only-for react

```jsx
<h2 id="sales-title">Quarterly sales</h2>
<p id="sales-help">Amounts in US dollars. Press Enter to edit a cell.</p>
<HotTable
  ariaLabelledby="sales-title"
  ariaDescribedby="sales-help"
/>
```

:::

::: only-for angular

```ts
import {GridSettings, HotTableModule} from '@handsontable/angular-wrapper';

const configurationOptions: GridSettings = {
  ariaLabelledby: 'sales-title',
  ariaDescribedby: 'sales-help',
};
```

```html
<h2 id="sales-title">Quarterly sales</h2>
<p id="sales-help">Amounts in US dollars. Press Enter to edit a cell.</p>
<hot-table [settings]="configurationOptions"></hot-table>
```

:::

::: only-for vue

```ts
const hotSettings = ref({
  ariaLabelledby: 'sales-title',
  ariaDescribedby: 'sales-help',
});
```

```html
<h2 id="sales-title">Quarterly sales</h2>
<p id="sales-help">Amounts in US dollars. Press Enter to edit a cell.</p>
<HotTable :settings="hotSettings" />
```

:::

- Handsontable writes the options to the `aria-label`, `aria-labelledby`, and `aria-describedby` attributes of the grid's `treegrid` element, which wraps the grid's tables inside the root element.
- The options work only while the [`ariaTags`](@/api/options.md#ariatags) option is `true`, which is its default.
- You can change them with [`updateSettings()`](@/api/core.md#updatesettings). An empty string removes the attribute.
- Handsontable removes only an attribute it wrote. An attribute that your own code wrote on that element stays.

## Cell descriptions for screen readers

A screen reader reads the value of the cell it moves onto. Some cells hold more than a value, and the focus stays on the cell, so Handsontable gives the cell an accessible description that a screen reader reads together with the value and the column header. Where the description falls in the announcement depends on the screen reader:

| The cell is | Its description reads |
| --- | --- |
| [Read-only](@/guides/cell-features/read-only-cells/read-only-cells.md) | `read only` |
| A link, made by `autoLink` or a `HYPERLINK` formula (see [Clickable links](@/guides/cell-features/clickable-links/clickable-links.md)) | `link` |
| A [merged](@/guides/cell-features/merge-cells/merge-cells.md) block | `merged through row 4 column 3` |

A cell that has several of these reads them in the order of the table, separated by commas. A [formula cell](@/guides/formulas/formula-calculation/formula-calculation.md#formula-cells-and-screen-readers) adds its formula to its name, so a read-only formula reads `3 Formula: =SUM(A1:B1)` and is described as `read only`.

- The description appears only while the [`ariaTags`](@/api/options.md#ariatags) option is `true`, which is its default.
- The description is not part of the cell's accessible name, its text, or its box. `textContent`, `innerText`, the copied text, and the cell's styles do not change. Handsontable adds a hidden element for each distinct description to the grid's root element, and the cell points at it with `aria-describedby`, after the reference to its column header.
- A merged block names the row and column of its last cell the way the grid numbers them for a screen reader (`aria-rowindex` and `aria-colindex`): the header rows and the row header columns count, and hidden rows and columns do not. The example above is for a grid with one header row and one row header column.
- A screen reader that already says `link` for an anchor in the cell says it twice.
- Each phrase is translated with the grid [language](@/guides/internationalization/language/language.md). To change one, register a dictionary with the `CellDescription:readOnly`, `CellDescription:link`, or `CellDescription:merged` key. The `CellDescription:merged` phrase uses the `[row]` and `[column]` placeholders.

## Values the validator rejects

With [`allowInvalid: false`](@/api/options.md#allowinvalid), a value the [validator](@/guides/cell-functions/cell-validator/cell-validator.md) rejects keeps the editor open. Handsontable then tells a screen reader user that the value is invalid:

- The screen reader announces `Invalid value. Correct it, or press Escape to cancel.` It announces it again on each rejected confirm.
- The editor's field gets `aria-invalid="true"` until the user enters a value the validator accepts, presses <kbd>**Escape**</kbd>, or scrolls the cell out of view.

Both need the [`ariaTags`](@/api/options.md#ariatags) option set to `true`, which is its default. To change the message, register a dictionary with the `Editor:announcement.valueRejected` key in the grid [language](@/guides/internationalization/language/language.md). A custom editor gets the announcement without any code. To mark its field too, override [`getInvalidStateElement()`](@/guides/cell-functions/cell-editor/cell-editor.md) in a class that extends `BaseEditor`. A React or Angular component editor gets the announcement only. The grid shows no visible message next to the cell.

A [multiselect](@/guides/cell-types/multiselect-cell-type/multiselect-cell-type.md) cell saves each selection right away. Handsontable announces a selection the validator rejects as soon as the user makes it, without a confirm, and marks the search input when the editor shows one. The selection stays in the list.

## Incomplete dates

A native date input can hold a date the user did not finish typing, for example only the month. When the user leaves the [`date`](@/guides/cell-types/date-cell-type/date-cell-type.md) or `intl-date` editor with <kbd>**Enter**</kbd>, <kbd>**Tab**</kbd>, <kbd>**Ctrl**</kbd>+<kbd>**Enter**</kbd>, or a click on another cell, the editor closes without saving the incomplete date. A cell with a date keeps it, and an empty cell stays empty. Once the screen reader has read the cell, it announces `Incomplete date discarded. Nothing was changed.` <kbd>**Escape**</kbd> cancels the edit without the announcement.

<kbd>**Ctrl**</kbd>+<kbd>**Enter**</kbd> from a cell with a date fills nothing. From an empty cell, it fills nothing only when the browser reports the date as incomplete. Otherwise, for example in Firefox or when the user typed only the key that opened the editor, it writes the empty value to the selected cells and announces nothing.

When the validator rejects the empty value and `allowInvalid` is `false`, for example in a column with both `allowEmpty: false` and `allowInvalid: false`, the editor stays open with the typed date instead. The screen reader then announces that the value is invalid, and not that the date was discarded (see [Values the validator rejects](#values-the-validator-rejects)).

The announcement is made only when the cell still holds the value it had. An edit that changes the stored value announces nothing, for example when an empty cell that held `null` is saved as an empty string, or when a custom validator accepts the empty value in a column with `allowEmpty: false` and `allowInvalid: false`.

The announcement needs the [`ariaTags`](@/api/options.md#ariatags) option set to `true`, which is its default. To change the message, register a dictionary with the `Editor:announcement.incompleteDateDiscarded` key in the grid [language](@/guides/internationalization/language/language.md).

## Work with many cells at once

A user selects a range with <kbd>**Shift**</kbd> and the arrow keys, and a screen reader announces it, for example `Selection from column A, row 1 to column C, row 3`. Reading, comparing, or checking many values one cell at a time still takes a long time with a screen reader. For these tasks, let your users export the data to CSV. They can open the file in a tool they already use with their assistive technology, such as a spreadsheet application or a text editor.

You can offer the export in two ways:

- To export the whole grid, add a native `<button>` with a visible label, such as **Download CSV**, outside the grid, so users reach it with <kbd>**Tab**</kbd>. Its click handler calls the `downloadFile('csv', options)` method of the [`ExportFile`](@/api/exportFile.md) plugin. Do not read the selection in that handler: the grid clears it when the focus leaves the grid. See [Export to CSV](@/guides/accessories-and-menus/export-to-csv/export-to-csv.md) for examples and every option.
- To export the selected cells, turn on the [context menu](@/guides/accessories-and-menus/context-menu/context-menu.md) and set `exportFile: true` to add the **Export** item. With a custom `contextMenu` item list, include `'export_file'`. A user selects a range, opens the context menu (see [Context menu keyboard shortcuts](@/guides/navigation/keyboard-shortcuts/keyboard-shortcuts.md#context-menu-keyboard-shortcuts)), and chooses **Export** > **To CSV**. The export covers the selected range, or the last one when there are several, or the whole grid when a single cell is selected. See [Export to Excel](@/guides/accessories-and-menus/export-to-excel/export-to-excel.md#context-menu). Some screen readers announce the context menu as a table (see [Known limitations](#known-limitations)), so offer the button as well.

A spreadsheet application can run a value that starts with `=`, `+`, `-`, or `@` as a formula. If the data comes from other people, see [Prevent CSV injection](@/guides/accessories-and-menus/export-to-csv/export-to-csv.md#prevent-csv-injection).

## Accessible data grid demo

Check out the interactive demo below to see how various Handsontable settings impact its accessibility level and affect the user experience.

::: only-for javascript

::: example #example1 --html 1 --css 2 --js 3 --ts 4

@[code](@/content/guides/accessibility/accessibility/javascript/example1.html)
@[code](@/content/guides/accessibility/accessibility/javascript/example1.css)
@[code collapse={8-468}](@/content/guides/accessibility/accessibility/javascript/example1.js)
@[code collapse={19-479}](@/content/guides/accessibility/accessibility/javascript/example1.ts)

:::

:::

::: only-for react

::: example #example2 :react --css 1 --js 2 --ts 3

@[code](@/content/guides/accessibility/accessibility/react/example2.css)
@[code collapse={8-468}](@/content/guides/accessibility/accessibility/react/example2.jsx)
@[code collapse={30-490}](@/content/guides/accessibility/accessibility/react/example2.tsx)

:::

:::

::: only-for angular

::: example #example1 :angular --ts 1 --html 2

@[code collapse={22-482}](@/content/guides/accessibility/accessibility/angular/example1.ts)
@[code](@/content/guides/accessibility/accessibility/angular/example1.html)

:::

:::

::: only-for vue

::: example #example2 :vue3 --css 1

@[code](@/content/guides/accessibility/accessibility/vue/example2.css)
@[code](@/content/guides/accessibility/accessibility/vue/example2.vue)

:::

:::

## Screen readers and row virtualization

With [row virtualization](@/guides/rows/row-virtualization/row-virtualization.md), the DOM holds only the rows near the viewport. This section describes what a screen reader gets when it reads past them.

### Row count

The grid's `treegrid` element holds the number of rows the grid can show in the `aria-rowcount` attribute: the column header rows plus the data rows.

- Hidden, trimmed, filtered-out, and collapsed rows do not count.
- [`maxRows`](@/api/options.md#maxrows) caps the number.
- The value updates when the grid renders. It is `-1` only before the first render.
- With [pagination](@/guides/rows/rows-pagination/rows-pagination.md) or a [server-side data provider](@/guides/getting-started/server-side-data/server-side-data.md), the attribute counts the rows of the current page.
- With [`ariaTags`](@/api/options.md#ariatags) set to `false`, the grid does not write the attribute.

### Rows that a screen reader already read

A screen reader in reading mode moves its own cursor from cell to cell, and the browser scrolls the grid to follow it. No keyboard, pointer, wheel, or touch input explains that scroll. After such a scroll, the rows that leave the rendered range stay in the DOM as empty row elements. When the screen reader moves back, the grid fills the same row elements again. The rows stay until you scroll with the keyboard, a pointer, the wheel, or touch, or until the grid redraws its rows. A script that writes `scrollTop` in small steps gets the same behavior.

In the automated runs, NVDA with Chromium and Firefox, and VoiceOver with Chromium, read the row virtualization scenarios in order, with no skipped or repeated cell.

### The row of the focused cell

The grid does not reuse the row that holds the cell with the browser focus. That row stays in the DOM after it scrolls out of the viewport, at a size of 1 px by 1 px. The grid removes it when the focus leaves it and the rows redraw.

### Limits

- While a screen reader reads continuously down a long grid, each row it passed stays in memory. In headless Chromium with the accessibility tree turned on, 1,000 passed rows take about 27 MB. About one step in ten pauses, and the pause grows by about 27 ms per 1,000 passed rows (about 0.5 s at 20,000 passed rows). A scroll with the wheel, a key, a pointer, or touch frees the rows. Without assistive technology, the cost of a step does not grow with the number of passed rows.
- A grid whose container has no height scrolls with the window. Such a grid does not keep the rows that a screen reader already read.
- One scroll by a script that moves the grid far from the rendered rows does not keep them.

To put every row in the DOM, turn off virtualization, as described in the next section.

## Disabling DOM virtualization for improved accessibility

By default, Handsontable uses DOM virtualization to display only the [rows](@/guides/rows/row-virtualization/row-virtualization.md)
and [columns](@/guides/columns/column-virtualization/column-virtualization.md) that are currently visible on the screen,
plus a few extra cells outside the visible area to ensure a seamless scrolling experience.

However, assistive technologies rely on the elements within the DOM appearing in the correct order.
Otherwise, they require the use of [additional ARIA attributes](https://www.w3.org/WAI/ARIA/apg/practices/grid-and-table-properties),
such as `row-colindex` or `aria-rowindex`, to understand the grid's structure and accurately announce (read) it to the user.

Handsontable describes hidden columns or rows, merged cells, and the sort order of a column (`aria-sort`) with ARIA attributes.
Screen readers do not always read them, and in some scenarios a screen reader announces incorrect indices or omits the attributes. See [Known limitations](#known-limitations).
To address this issue, we recommend disabling DOM virtualization, which entails loading all grid elements into the browser.
This action creates a complete [Accessibility tree](https://developer.mozilla.org/en-US/docs/Glossary/Accessibility_tree) that can be easily parsed
and interpreted by assistive technology.

::: only-for javascript

```js
const hot = new Handsontable(container, {
  // disable column virtualization
  renderAllColumns: true,
  // disable row virtualization
  renderAllRows: true,
});
```

:::

::: only-for react

```js
<HotTable
  // disable column virtualization
  renderAllColumns={true}
  // disable row virtualization
  renderAllRows={true}
/>
```

:::

::: only-for angular

```ts
import {GridSettings, HotTableModule} from '@handsontable/angular-wrapper';

const configurationOptions: GridSettings = {
  // disable column virtualization
  renderAllColumns: true,
  // disable row virtualization
  renderAllRows: true,
};
```

```html
<hot-table [settings]="configurationOptions"></hot-table>
```

:::

::: only-for vue

```ts
const hotSettings = ref({
  // disable column virtualization
  renderAllColumns: true,
  // disable row virtualization
  renderAllRows: true,
});
```

```html
<HotTable :settings="hotSettings" />
```

:::

## High-contrast theme

The recommended [minimum contrast ratio](https://www.w3.org/WAI/WCAG22/quickref/#contrast-minimum) for text against images or backgrounds is 4.5:1. To achieve this level of contrast with Handsontable's default theme, you can:

- Override the grid's CSS with your own styles.
- Use third-party software, such as the [High Contrast](https://chrome.google.com/webstore/detail/high-contrast/djcfdncoelnlbldjfhinnjlhdjlikmph) extension for Chrome, supported by Google.

## Requirements for developers

When you customize Handsontable, it's you who's responsible for ensuring the accessibility of your solution. Especially when you create a [custom cell type](@/guides/cell-types/cell-type/cell-type.md) or a [custom plugin](@/guides/tools-and-building/custom-plugins/custom-plugins.md), remember to make them accessible to everyone.

Our recommendations for custom development:

- Test your code against the [{{$a11y.target.name}}]({{$a11y.target.url}}) {{$a11y.target.level}} success criteria frequently.
- Use proper color contrast, font size, and semantic HTML.
- If needed, implement additional WAI-ARIA attributes.
- Avoid flashing or blinking content.
- Test your customizations with real users who have different types of disabilities. If you don’t have access to real users, try [Funkify](https://www.funkify.org/), a disability simulator, which can help you look at your application from the perspective of users with different disabilities.

::: tip

The quality of custom Handsontable modifications can impact your application's accessibility level. Make sure to actively check how your changes influence the overall accessibility of your application, using tools like [Lighthouse](https://developers.google.com/web/tools/lighthouse).

:::

## Maintaining accessibility

Handsontable keeps the grid accessible with the following measures:

- An automated [axe-core](https://github.com/dequelabs/axe-core) scan with the WCAG 2.2 Level A and AA rule tags runs in CI on every change to the grid, on the three built-in themes, and reports every new finding. The `classic` theme is a legacy theme that is not fully accessible (see [Known limitations](#known-limitations)).
- Keyboard-only end-to-end tests cover the keyboard path of the grid's controls, and every change to a control adds one that also checks its accessible name.
- The {{$a11y.report.link}} states the result per success criterion. {{$a11y.report.next.sentence}}
- Screen-reader testing with the matrix listed under [Support for screen readers](#support-for-screen-readers).

## Known limitations

The {{$a11y.report.link}} lists the ones that carry a reference and a success criterion; the rest come from Handsontable's own testing.

{{$a11y.knownLimitations.list}}

## Result

Your grid now supports keyboard navigation and carries ARIA attributes on its interactive elements. Screen readers announce the focused cell, a sort that a user makes, and a range, whole columns or rows, or every cell that a user selects. For tasks that span many cells, you can let your users export the data to CSV. Some screen readers announce the menus as a table (see [Known limitations](#known-limitations)).

## API reference

For the list of [options](@/guides/configuration/configuration-options/configuration-options.md), methods, and [Handsontable hooks](@/guides/getting-started/events-and-hooks/events-and-hooks.md) related to accessibility, see the following API reference pages:

**Configuration options**

<div class="boxes-list">

- [`ariaDescribedby`](@/api/options.md#ariadescribedby)
- [`ariaLabel`](@/api/options.md#arialabel)
- [`ariaLabelledby`](@/api/options.md#arialabelledby)
- [`ariaTags`](@/api/options.md#ariatags)
- [`autoWrapCol`](@/api/options.md#autowrapcol)
- [`autoWrapRow`](@/api/options.md#autowraprow)
- [`enterBeginsEditing`](@/api/options.md#enterbeginsediting)
- [`enterMoves`](@/api/options.md#entermoves)
- [`navigableHeaders`](@/api/options.md#navigableheaders)
- [`renderAllColumns`](@/api/options.md#renderallcolumns)
- [`renderAllRows`](@/api/options.md#renderallrows)
- [`tabNavigation`](@/api/options.md#tabnavigation)
- [`viewportColumnRenderingOffset`](@/api/options.md#viewportcolumnrenderingoffset)
- [`viewportRowRenderingOffset`](@/api/options.md#viewportrowrenderingoffset)

</div>

## Related blog articles

<div class="boxes-list gray">

- [Handsontable 15.3.0: CSV sanitization, accessibility updates, and 30+ fixes](https://handsontable.com/blog/handsontable-15.3.0-csv-sanitization-accessibility-updates-and-30-fixes)
- [What's new in Handsontable 14: Improvements to accessibility](https://handsontable.com/blog/whats-new-in-handsontable-14-improvements-to-accessibility)

</div>

## Troubleshooting

Didn't find what you need? Try this:

<div class="boxes-list">

- [View related topics](https://github.com/handsontable/handsontable/labels/Accessibility) on GitHub
- [Report an issue](https://github.com/handsontable/handsontable/issues/new/choose) on GitHub
- [Start a discussion](https://forum.handsontable.com/c/questions/12) on Handsontable's forum
- [Contact our technical support](https://handsontable.com/contact?category=technical_support) to get help

</div>

Microsoft and Excel are registered trademarks of Microsoft Corporation. Google Sheets is a trademark of Google LLC.
