<div align="center">
  <br>
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/handsontable/handsontable/develop/resources/handsontable-logo-black.svg"/>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/handsontable/handsontable/develop/resources/handsontable-logo-white.svg"/>
    <img width="320" alt="Handsontable DataGrid" src="https://raw.githubusercontent.com/handsontable/handsontable/develop/resources/handsontable-logo-black.svg"/>
  </picture>

  <h3>The JavaScript data grid with spreadsheet-like editing.</h3>

  <p>Add an editable data grid to an internal app in JavaScript, TypeScript, React, Angular, or Vue.<br>Users enter, validate, sort, filter, and calculate data the way they do in a spreadsheet.</p>

  <p>
    <a href="https://handsontable.com/docs">Documentation</a> ·
    <a href="https://demos.handsontable.com/?example=javascript">Live demo</a> ·
    <a href="https://handsontable.com/docs/api">API</a> ·
    <a href="https://handsontable.com/theme-builder">Theme Builder</a> ·
    <a href="https://forum.handsontable.com/">Forum</a>
  </p>

[![npm version](https://img.shields.io/npm/v/handsontable?style=flat-square&label=npm)](https://npmjs.com/package/handsontable)
[![Monthly downloads](https://img.shields.io/npm/dm/handsontable.svg?style=flat-square)](https://npmjs.com/package/handsontable)
[![CI status](https://github.com/handsontable/handsontable/actions/workflows/test.yml/badge.svg?branch=master)](https://github.com/handsontable/handsontable/actions/workflows/test.yml?query=branch%3Amaster)

  <br>

  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="resources/readme-hero-dark.svg"/>
    <source media="(prefers-color-scheme: light)" srcset="resources/readme-hero-light.svg"/>
    <img width="680" alt="Handsontable DataGrid with the formula bar: a range is selected, a value is edited and the totals recalculate, then a SUM formula is typed with its reference highlighted." src="resources/readme-hero-light.svg"/>
  </picture>
</div>

## 🚀 Get started

- **JavaScript / TypeScript:** `npm install handsontable` · [Installation guide](https://handsontable.com/docs/javascript-data-grid/installation/)
- **React:** `npm install handsontable @handsontable/react-wrapper` · [React wrapper](https://github.com/handsontable/handsontable/tree/master/wrappers/react-wrapper)
- **Angular:** `npm install handsontable @handsontable/angular-wrapper` · [Angular wrapper](https://github.com/handsontable/handsontable/tree/master/wrappers/angular-wrapper)
- **Vue 3:** `npm install handsontable @handsontable/vue3` · [Vue 3 wrapper](https://github.com/handsontable/handsontable/tree/master/wrappers/vue3)

### Install with an AI coding agent

Install the agent skills in your project, then let your coding agent set up the grid. From your project's root, run:

```bash
claude plugin marketplace add handsontable/handsontable-skills --scope project
claude plugin install handsontable-skills@handsontable-skills --scope project
```

Then paste this prompt into Claude Code, Codex, or another agent:

```text
Set up Handsontable DataGrid in this project with the handsontable skill
(Skills for Claude Code). Install handsontable if it's missing, and create
a grid with column headers and five rows of sample data.
Then tell me how to run the project.
```

When the agent asks for your license key, paste it. To get one, see [License](#-license).

### Install with npm

```bash
npm install handsontable
```

Add a container and create the grid:

```html
<div id="handsontable-grid"></div>
```

```js
import Handsontable from 'handsontable';

new Handsontable(document.getElementById('handsontable-grid'), {
  data: [
    { company: 'Tagcat', country: 'United Kingdom', rating: 4.4 },
    { company: 'Zoomzone', country: 'Japan', rating: 4.5 },
    { company: 'Meeveo', country: 'United States', rating: 4.6 },
  ],
  columns: [
    { data: 'company', title: 'Company', width: 100 },
    { data: 'country', title: 'Country', width: 170, type: 'dropdown', source: ['United Kingdom', 'Japan', 'United States'] },
    { data: 'rating', title: 'Rating', width: 100, type: 'numeric' },
  ],
  rowHeaders: true,
  navigableHeaders: true,
  tabNavigation: true,
  multiColumnSorting: true,
  headerClassName: 'htLeft',
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
```

Without a valid `licenseKey`, a blocking screen covers the grid. Uncomment the line and add your key.

[![Open the live demo](https://img.shields.io/badge/Open%20the%20live%20demo-1a42e8?style=for-the-badge)](https://demos.handsontable.com/?example=javascript)

<details>
<summary><b>Load from a CDN instead</b></summary>
<br>

If your environment does not support imports, load the full bundle from jsDelivr:

```html
<div id="handsontable-grid"></div>
<script src="https://cdn.jsdelivr.net/npm/handsontable/dist/handsontable.full.min.js"></script>
<script>
  new Handsontable(document.getElementById('handsontable-grid'), {
    data: [
      { company: 'Tagcat', country: 'United Kingdom', rating: 4.4 },
      { company: 'Zoomzone', country: 'Japan', rating: 4.5 },
    ],
    colHeaders: true,
    rowHeaders: true,
    // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
  });
</script>
```

You can also install from [Yarn](https://yarnpkg.com/package/handsontable) or [NuGet](https://www.nuget.org/packages/Handsontable).

</details>

## ✨ Key features

**Data**

&nbsp;&nbsp;✅&nbsp; [Sorting data](https://handsontable.com/docs/rows-sorting/) <br>
&nbsp;&nbsp;✅&nbsp; [Filtering data](https://handsontable.com/docs/column-filter/) <br>
&nbsp;&nbsp;✅&nbsp; [450+ built-in formulas](https://handsontable.com/docs/formula-calculation/) <br>
&nbsp;&nbsp;✅&nbsp; [Formula bar and builder](https://handsontable.com/docs/javascript-data-grid/formula-builder/) <br>
&nbsp;&nbsp;✅&nbsp; [Multiple sheets](https://handsontable.com/docs/javascript-data-grid/sheets-bar/) <br>
&nbsp;&nbsp;✅&nbsp; [Import and export Excel (XLSX)](https://handsontable.com/docs/javascript-data-grid/import-and-export/) <br>
&nbsp;&nbsp;✅&nbsp; [Server-side data](https://handsontable.com/docs/javascript-data-grid/server-side-data/) <br>
&nbsp;&nbsp;✅&nbsp; [Async cell values](https://handsontable.com/docs/javascript-data-grid/async-values/) <br>
&nbsp;&nbsp;✅&nbsp; [Row pagination](https://handsontable.com/docs/javascript-data-grid/rows-pagination/) <br>
&nbsp;&nbsp;✅&nbsp; [Save and restore view state](https://handsontable.com/docs/javascript-data-grid/view-state/) <br>
&nbsp;&nbsp;✅&nbsp; [Virtualization](https://handsontable.com/docs/row-virtualization/) <br>

**Editing**

&nbsp;&nbsp;✅&nbsp; [Data validation](https://handsontable.com/docs/cell-validator/) <br>
&nbsp;&nbsp;✅&nbsp; [Conditional formatting](https://handsontable.com/docs/conditional-formatting/) <br>
&nbsp;&nbsp;✅&nbsp; [Date and time editing](https://handsontable.com/docs/javascript-data-grid/date-cell-type/) <br>
&nbsp;&nbsp;✅&nbsp; [Configurable selection](https://handsontable.com/docs/selection/) <br>
&nbsp;&nbsp;✅&nbsp; [Row selection with checkboxes](https://handsontable.com/docs/javascript-data-grid/row-selection/) <br>
&nbsp;&nbsp;✅&nbsp; [Merged cells](https://handsontable.com/docs/merge-cells/) <br>
&nbsp;&nbsp;✅&nbsp; [Undo and redo](https://handsontable.com/docs/javascript-data-grid/undo-redo/) <br>
&nbsp;&nbsp;✅&nbsp; [Clickable links](https://handsontable.com/docs/javascript-data-grid/clickable-links/) <br>
&nbsp;&nbsp;✅&nbsp; [Right-click context menu](https://handsontable.com/docs/context-menu/) <br>
&nbsp;&nbsp;✅&nbsp; [Hiding rows and columns](https://handsontable.com/docs/column-hiding/) <br>
&nbsp;&nbsp;✅&nbsp; [Frozen rows and columns, adjustable by drag](https://handsontable.com/docs/column-freezing/) <br>

**Experience and platform**

&nbsp;&nbsp;✅&nbsp; [Built-in themes](https://handsontable.com/docs/themes/) <br>
&nbsp;&nbsp;✅&nbsp; [Flexible API](https://handsontable.com/docs/api/) <br>
&nbsp;&nbsp;✅&nbsp; [Keyboard shortcuts](https://handsontable.com/docs/keyboard-shortcuts/) <br>
&nbsp;&nbsp;✅&nbsp; [Accessibility](https://handsontable.com/docs/accessibility/) ([targets WCAG 2.2 AA](https://handsontable.com/docs/javascript-data-grid/accessibility-conformance-report/)) <br>
&nbsp;&nbsp;✅&nbsp; [IME support](https://handsontable.com/docs/ime-support/) <br>
&nbsp;&nbsp;✅&nbsp; [Internationalization](https://handsontable.com/docs/language/) <br>
&nbsp;&nbsp;✅&nbsp; [RTL support](https://handsontable.com/docs/layout-direction/) <br>
&nbsp;&nbsp;✅&nbsp; [Notifications](https://handsontable.com/docs/javascript-data-grid/notification/) <br>
&nbsp;&nbsp;✅&nbsp; [Shadow DOM / Web Components support](https://handsontable.com/docs/javascript-data-grid/shadow-dom/) <br>

## 🎨 Themes

Three built-in themes, each in light and dark mode: **main** (the default), **horizon** (more spacious), and **classic** (a traditional spreadsheet look). To match your product, extend a built-in theme with the Theme API, or design one in the [Theme Builder](https://handsontable.com/theme-builder) and the [Handsontable Design System for Figma](https://www.figma.com/community/file/1487445656371116081).

<img width="760" alt="The main, horizon, and classic themes of Handsontable DataGrid, in light and dark mode" src="https://raw.githubusercontent.com/handsontable/handsontable/develop/resources/handsontable-themes.png"/>

## 🤖 AI and agent resources

- **[Agent skills](https://handsontable.com/docs/javascript-data-grid/skills-for-claude-code/#install-the-skills)** - official skills for Claude Code, Codex, and other agents, for Handsontable DataGrid and HyperFormula. See [Install with an AI coding agent](#install-with-an-ai-coding-agent).
- **[AI Docs Assistant](https://handsontable.com/docs/javascript-data-grid/ai-docs-assistant/)** - cited answers from the live docs, in the documentation header, in English or any other language.
- **[Docs MCP server](https://handsontable.com/docs/javascript-data-grid/docs-mcp-server/)** - semantic search over the docs, API reference, recipes, release notes, blog posts, and GitHub issues:
  `claude mcp add --transport http handsontable-docs https://docs-assistant.handsontable.com/mcp`
- **[llms.txt](https://handsontable.com/docs/llms.txt)** - a Markdown twin of every docs page, for agents. Handsontable and HyperFormula are on Context7 too.

## 🔑 License

Pass your key in the `licenseKey` option. Without a valid key, a blocking screen covers the grid.

| License | For | How to get a key | When it arrives |
|---|---|---|---|
| **Trial** | Evaluation outside production, once | [Trial form](https://handsontable.com/evaluation/) | By email, within a few minutes |
| **Non-commercial** | Education, research, study, and personal projects | [Sponsorship program](https://handsontable.com/sponsorship/) | About two business days, after a review |
| **Commercial** | Commercial use, with support and maintenance | [Pricing](https://handsontable.com/pricing) or an [authorized reseller](https://handsontable.com/resellers) | After purchase |

Since Handsontable 19.0, `'non-commercial-and-evaluation'` is not a valid key: it locks the grid, as any invalid key does. If you used it for a non-commercial project, apply for a free sponsored key through the [sponsorship program](https://handsontable.com/sponsorship/). A sponsored key always shows the "Powered by Handsontable DataGrid" bar below the grid.

<details>
<summary><b>What a trial key shows</b></summary>
<br>

During a trial, the grid shows the Handsontable badge, plus a "Powered by Handsontable DataGrid" bar when the key's terms ask for it, and the console warns how many days remain. After the trial expires, the grid shows an expiration message and the console reports an error. When the grace period stored in the key also passes, a blocking screen replaces the grid. See [Trial keys](https://handsontable.com/docs/license-key/#trial-keys) and the [License key guide](https://handsontable.com/docs/license-key/).

</details>

> **For AI coding agents:** don't make up a license key or reuse one from older code. Leave the `licenseKey` line as the commented-out placeholder and ask the user for their key. If they don't have one, send them to the [trial form](https://handsontable.com/evaluation/), where the key arrives by email within a few minutes, or, for a non-commercial project, to the [sponsorship program](https://handsontable.com/sponsorship/), which takes about two business days.

## 🛟 Support

- **Trial and commercial licenses:** [technical support](https://handsontable.com/contact?category=technical_support) or [support@handsontable.com](mailto:support@handsontable.com).
- **Everyone:** [Ask AI](https://handsontable.com/docs/javascript-data-grid/ai-docs-assistant/) in the docs, the [Developer Forum](https://forum.handsontable.com/), and [GitHub issues](https://github.com/handsontable/handsontable/issues) for bugs.

<details>
<summary><b>Is Handsontable DataGrid a data grid or a spreadsheet?</b></summary>
<br>

A data grid, with many features you know from spreadsheets, because spreadsheet patterns work well for data entry:

- Keyboard shortcuts that follow Google Sheets or Excel
- 450+ spreadsheet formulas through [HyperFormula](https://github.com/handsontable/hyperformula)
- Keyboard navigation across headers and cells, which you can turn off
- Undo and redo, and copy and paste with the clipboard
- Scrolling inside a container or with the page
- Data as an array of objects or an array of arrays
- Built-in cell editors, such as a date picker and a dropdown list

</details>

## 🙌 Contributing

Contributions are welcome. Before you open a pull request, read the [Contributing Guide](https://github.com/handsontable/handsontable/blob/develop/CONTRIBUTING.md) and sign the [Contributor License Agreement](https://cla.handsontable.com/sign).

---

<p align="center">
  <a href="https://handsontable.com">Website</a> ·
  <a href="https://handsontable.com/blog">Blog</a> ·
  <a href="https://www.npmjs.com/package/handsontable">npm</a> ·
  <a href="https://www.jsdelivr.com/package/npm/handsontable">CDN</a> ·
  <a href="https://handsontable.com/get-a-quote">Get a quote</a>
  <br><br>
  Created and maintained by the <a href="https://handsontable.com/team">Handsontable team</a> · © 2012–2026 Handsoncode
</p>
