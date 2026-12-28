---
type: how-to
title: How to run the migration codemod
metaTitle: How to run the migration codemod | Handsontable DataGrid for JavaScript
description: Run the migration codemod to apply the mechanical part of a Handsontable DataGrid upgrade from 6.0 or later to any version up to 19.0, and get a report of the steps it leaves to you.
permalink: /migration-codemod
canonicalUrl: /migration-codemod
tags:
  - codemod
  - migration
  - upgrade
react:
  metaTitle: How to run the migration codemod | Handsontable DataGrid for React
angular:
  metaTitle: How to run the migration codemod | Handsontable DataGrid for Angular
vue:
  metaTitle: How to run the migration codemod | Handsontable DataGrid for Vue
searchCategory: Guides
category: Upgrade and migration
---

::: warning
The `@handsontable/codemod` package is not on npm yet, so `npx @handsontable/codemod` does not work today. npm cannot install the package from the repository either, so `pnpm dlx` is the only way until the package is published. Replace `npx @handsontable/codemod` in the commands on this page with `pnpm dlx "github:handsontable/handsontable#develop&path:/codemod"`.
:::

The migration codemod is a command-line tool that applies the mechanical part of a Handsontable DataGrid upgrade to your project. It reports every change that needs your decision.

[[toc]]

## What the codemod does

The codemod reads the files of your project and finds the places an upgrade changes. It handles each place in one of two ways:

- **Rewrite.** When the change is certain, the codemod edits the file. For example, it renames an option, moves an import, or raises a version range in `package.json`.
- **Report.** When the change needs a decision, the codemod leaves the code alone. It adds a line to the report. In some cases it also adds a `TODO(handsontable-codemod <rule>)` comment next to the code.

The report tells two kinds of work apart:

- **Manual step.** The code stops working, throws, is removed, or is deprecated. You must change it.
- **To review.** The behavior changed in the new version. Your code may already be right, so you look at the spot and change it only if it needs it.

The codemod has no type information. It reports a spot it cannot confirm instead of rewriting it. A JavaScript file needs a Handsontable import or global before the codemod edits it. The one exception is a file that names a `--ht-` CSS variable. Those names belong to Handsontable, so the CSS variable rules also edit such a file, for example a `'--ht-wrapper-border-radius'` string.

### What the codemod does not do

- It never inserts a sanitizer. Handsontable 18.0 stopped sanitizing HTML. The codemod reports the grids that pass markup to a surface that used to be sanitized, and you choose the sanitizer.
- It never inserts or invents a license key. It reports a grid that sets none.
- It does not rewrite templates or inline scripts. Vue, Angular, and HTML templates, and the inline `<script>` elements of an HTML page, are report-only. The codemod also reads the inline `template` of an Angular `@Component` and reports it, but edits nothing in it.
- It does not rewrite Numbro.js patterns or Moment.js date and time formats. It reports each one that no longer works, because the replacement depends on what the pattern meant. For a common pattern or format, the report suggests the replacement code, which you copy yourself.
- It does not format code or install packages. Run your formatter and your package manager afterward.

### What the codemod does on your machine

The codemod makes no network request and sends no telemetry. The only program it starts is `git`, to list your files and to check for uncommitted changes. It never starts a `git` from the directory you run it in or below it, or from a `node_modules` directory, even when `PATH` names one. It runs git with `--no-optional-locks`, so git writes nothing under `.git` and runs no hook of your repository. It writes only the files it migrates and the `--report` file you name, and `--dry-run` changes no project file. It installs no lifecycle script and never runs code from your project. Git applies the filters your repository configures, so run the codemod only in a repository you trust. The [codemod README](https://github.com/handsontable/handsontable/tree/develop/codemod) lists the details for a security review.

## Supported migrations and file types

The codemod covers these migrations:

- 6.x to 7.0, `handsontable-pro` included
- 7.x to 8.0
- 8.x to 9.0
- 9.x to 10.0
- 10.x to 11.0
- 11.x to 12.0
- 12.x to 13.0
- 13.x to 14.0
- 14.x to 15.0
- 15.x to 16.0
- 16.0 to 16.1
- 16.1 and 16.2 to 17.0
- 17.x to 18.0
- 18.0 to 18.1
- 18.1 to 19.0

Each migration follows one page of the migration guide: [Migrating from 6.2 to 7.0](@/guides/upgrade-and-migration/migrating-from-6.2-to-7.0/migrating-from-6.2-to-7.0.md), [Migrating from 7.4 to 8.0](@/guides/upgrade-and-migration/migrating-from-7.4-to-8.0/migrating-from-7.4-to-8.0.md), [Migrating from 8.4 to 9.0](@/guides/upgrade-and-migration/migrating-from-8.4-to-9.0/migrating-from-8.4-to-9.0.md), [Migrating from 9.0 to 10.0](@/guides/upgrade-and-migration/migrating-from-9.0-to-10.0/migrating-from-9.0-to-10.0.md), [Migrating from 10.0 to 11.0](@/guides/upgrade-and-migration/migrating-from-10.0-to-11.0/migrating-from-10.0-to-11.0.md), [Migrating from 11.1 to 12.0](@/guides/upgrade-and-migration/migrating-from-11.1-to-12.0/migrating-from-11.1-to-12.0.md), [Migrating from 12.4 to 13.0](@/guides/upgrade-and-migration/migrating-from-12.4-to-13.0/migrating-from-12.4-to-13.0.md), [Migrating from 13.1 to 14.0](@/guides/upgrade-and-migration/migrating-from-13.1-to-14.0/migrating-from-13.1-to-14.0.md), [Migrating from 14.6 to 15.0](@/guides/upgrade-and-migration/migrating-from-14.6-to-15.0/migrating-from-14.6-to-15.0.md), [Migrating from 15.3 to 16.0](@/guides/upgrade-and-migration/migrating-from-15.3-to-16.0/migrating-from-15.3-to-16.0.md), [Migrating from 16.0 to 16.1](@/guides/upgrade-and-migration/migrating-from-16.0-to-16.1/migrating-from-16.0-to-16.1.md), [Migrating from 16.2 to 17.0](@/guides/upgrade-and-migration/migrating-from-16.2-to-17.0/migrating-from-16.2-to-17.0.md), [Migrating from 17.1 to 18.0](@/guides/upgrade-and-migration/migrating-from-17.1-to-18.0/migrating-from-17.1-to-18.0.md), [Migrating from 18.0 to 18.1](@/guides/upgrade-and-migration/migrating-from-18.0-to-18.1/migrating-from-18.0-to-18.1.md), and [Migrating from 18.1 to 19.0](@/guides/upgrade-and-migration/migrating-from-18.1-to-19.0/migrating-from-18.1-to-19.0.md). An entry in the report links to its guide section. A change that the guide does not describe has no link.

A project on a version older than 6.0 stops with exit code 2, because no migration guide covers it. Upgrade to 6.2 first, or pass `--allow-uncovered` to run the covered migrations anyway.

The codemod handles these files:

- JavaScript and TypeScript: `.js`, `.jsx`, `.mjs`, `.cjs`, `.ts`, `.tsx`, `.mts`, and `.cts`.
- Vue single-file components: `.vue`.
- Stylesheets: `.css` and `.scss`.
- HTML pages: `.html` and `.htm` (report only).
- `package.json`.

It skips `node_modules`, `dist`, `build`, `coverage`, `.git`, minified files, and `.d.ts` files.

## Requirements

- Node.js 20 or later.
- A clean git tree. The codemod refuses to run when `git status` shows uncommitted changes, so the migration is one diff that you can review and revert. Pass `--allow-dirty` to run anyway.

## Run the codemod

Run the codemod from the root of your project.

### Preview the changes

A dry run prints a unified diff and the report, and writes no project files:

```bash
npx @handsontable/codemod migrate --from 18.1 --to 19.0 --dry-run
```

`--from` is optional. Without it, the codemod reads the installed version from the nearest `node_modules/handsontable`. If that is missing, it reads the `handsontable` range in the nearest `package.json`. In a project on `handsontable-pro`, it reads that package instead. When it cannot find a version, or paths resolve to different versions, it asks for `--from`.

`--to` defaults to the latest migration the codemod knows, so a run without `--to` ends at 19.0. A partial version such as `18` means the highest known release of that line.

### Apply the changes

Run the same command without `--dry-run`. Add `--report` to keep the full report in a file:

```bash
npx @handsontable/codemod migrate --from 18.1 --to 19.0 --report migration-report.md
```

Keep the report file out of the git tree, or delete it when you are done.

### Read the report

The console report groups the entries by rule and lists each location as `file:line`. The manual steps come first. The group "To review" follows, with a line that says the code may already be right. The last line sums up the run: files changed, rewrites applied, manual steps, spots to review, warnings, and the notes to read once. The report also contains these sections:

- **Read once.** Notes that hold for every file appear one time, with the files they apply to. A note says what a rewrite changed. It is counted apart from the spots to review and never causes exit code `3`.
- **Skipped files.** Files and blocks the codemod did not analyze, such as Less, Stylus, Sass, PostCSS, Svelte, Astro, and MDX files, and files with a very long line. Check them by hand.

Above the last line, the console counts the changes of the migration guides that no rule covers, per version. The file from `--report` lists each of them in its last section, "Changes with no rule", with the heading and link of its guide section, the kind of change, and the reason the codemod has no rule for it. A run with `--only` leaves them out.

The file from `--report` is a Markdown checklist with one checkbox per entry. The spots to review are in their own section, "To review".

Where a rule cannot rewrite your code, its group can show a short example: the code before the change and the code after it. The console and the report file print the example once per rule, next to the guide link. In the `--json` document, every entry of the rule carries it as `example`. It shows the shape to aim for, so adapt it to your code.

For a few rules, the report also computes the replacement from the value it found at each spot: the `Intl.NumberFormat` options for a Numbro.js pattern, the `Intl.DateTimeFormat` options for a Moment.js format, and the `box-shadow` rule for a wrapper border width. The console and the report file print it under the location, labeled `Suggested:`. In the `--json` document, the entry carries it as `suggestions`. The codemod never writes a suggestion into your file, and a spot gets one only when the codemod reads its value with certainty. Check the code before you paste it.

### Use the codemod in a script

Pass `--json` to print one JSON document on standard output and nothing else. It holds the counts, the changed files, every report entry, the changes the guides list that no rule covers, and, with `--dry-run`, the diff of each file. The notes and warnings stay on standard error. The exit codes do not change.

```bash
npx @handsontable/codemod migrate --from 18.1 --to 19.0 --dry-run --json > codemod.json
```

To fail a CI job when manual steps are left, add `--fail-on-manual`. The run then exits with code 3 when at least one manual step remains. A spot to review, a warning, and a note to read once never cause it. The [codemod README](https://github.com/handsontable/handsontable/tree/develop/codemod) lists every field of the document.

## What the codemod rewrites

For the 6.x to 7.0 migration, the codemod rewrites:

- `handsontable-pro` to `handsontable`, and the `@handsontable-pro` wrappers to the `@handsontable` ones, in imports, `require()`, stylesheet imports, and `package.json`. It reports a version range it cannot raise, a peer range, an override, and any other string that holds the name or a path of a Pro package.
- The `handsontable` and wrapper ranges in `package.json`.
- `selectCellByProp()` to `selectCell()`, when the receiver is a grid instance the codemod can confirm.

For the 12.x to 13.0 migration, the codemod rewrites:

- The `handsontable` and wrapper ranges in `package.json`.
- The `insert_row` and `insert_col` actions of `alter()`. Without an index, they become `insert_row_below` and `insert_col_end`, because they added at the end. With an index that is certain to be set, they become `insert_row_above` and `insert_col_start`. The codemod reports an index in a plain variable, because an empty one would move the new row to the top.
- `getFirstNotHiddenIndex()` on an index mapper, which is now `getNearestNotHiddenIndex()`. The codemod reports a call whose fourth argument changes the result.
- The last two arguments of `populateFromArray()`, which 13.0 removed.

For the 7.x to 8.0, 8.x to 9.0, 9.x to 10.0, 10.x to 11.0, 11.x to 12.0, 13.x to 14.0, 14.x to 15.0, and 16.0 to 16.1 migrations, the codemod raises the `handsontable` and wrapper ranges in `package.json`.

For the 15.x to 16.0 migration, the codemod rewrites:

- The `handsontable` and wrapper ranges in `package.json`.
- The six `--ht-icon-active-button-*` CSS variables, which are now `--ht-icon-button-active-*`.

For the 16.1 to 17.0 migration, the codemod rewrites:

- The `handsontable` and wrapper ranges in `package.json`, which it raises to `^17.0.0`.
- Calls to `undo()`, `redo()`, `clearUndo()`, `isUndoAvailable()`, and `isRedoAvailable()` on a grid instance, which move to the `UndoRedo` plugin: `hot.getPlugin('undoRedo').undo()`.

For the 17.x to 18.0 migration, the codemod rewrites:

- Imports from `handsontable/common`, and the theme registry names, to the entry points that export them now.
- Renamed plugin types, and `Handsontable.X` namespace types that became named imports.
- `numericFormat.culture` to the `locale` option.
- The removed `correctFormat` and `datePickerConfig` options. The built-in cell types of Handsontable 18.0 ignore both, so deleting them keeps the behavior. A TODO comment stays where the option was. The codemod keeps the option and reports it when custom code may read it: a custom editor, renderer, or validator, or a read of the option in the same file.
- `columnHeaders` to `colHeaders` in the arguments of the export methods.
- The `--ht-wrapper-border-radius` CSS custom property and the `wrapperBorderRadius` theme token. In a stylesheet, the codemod renames the variable definition and every `var()` reference. It reports any other use of the name, such as one inside `url()`, a quoted string, or `transition-property`, and leaves it as it is.
- Calls to the deprecated resize-state methods, when the call is a whole statement and the receiver is a grid instance or plugin the codemod can confirm. A call on a variable that can hold something other than the grid is reported, not rewritten.
- The `handsontable` and wrapper ranges in `package.json`.

For the 18.0 to 18.1 migration, the codemod raises the `handsontable` and wrapper ranges in `package.json`.

For the 18.1 to 19.0 migration, the codemod rewrites these kinds of change:

- The `handsontable` and wrapper ranges in `package.json`, which it raises to `^19.0.0`.
- The `Settings` type of `handsontable/plugins/exportFile`, which is now `ExportFileSettings`, and the `DataProviderOptions` type of `handsontable/plugins/dataProvider`, which is now `DataProviderFetchOptions`.
- `columnHeaders` to `colHeaders` in the arguments of the export methods.
- Calls to the four resize-state methods (`saveManualColumnWidths()`, `loadManualColumnWidths()`, `saveManualRowHeights()`, and `loadManualRowHeights()`) that do nothing now. The codemod removes a call that is a whole statement on a receiver it can confirm.
- Calls to the `registerShortcuts()` and `unregisterShortcuts()` methods of the `Formulas` plugin, which do nothing now.
- `colWidths: null` to `colWidths: 50`. In 18.1, `null` drew 50px columns, and 19.0 treats it like `undefined`, so `50` keeps the width. The codemod changes the value in a grid settings object and on a wrapper element. It leaves a value that can be `null` (a conditional, or a name that holds `null` or that the codemod cannot follow), a template binding, and every value in a file that mentions `modifyColWidth` or `getColWidth`, and reports them. It also reports a column `width: null`, which falls back to `colWidths` now. A `modifyColWidth` hook or a `getColWidth()` read in another file got `null` in 18.1 and gets `50` now, so check them.
- The `Loading` plugin without the `Dialog` plugin. When you register `Loading` with `registerPlugin(Loading)` as a whole statement, the codemod adds `Dialog` to the import and a `registerPlugin(Dialog)` call before it. It reports a registration it cannot place, for example one inside an `if` without braces, one that `require()` takes, one with a comment between the call and its end or after it, and a place where the name `Dialog` already means something else, such as a local variable or a parameter. A file that calls `registerAllPlugins()` or `registerAllModules()`, or that runs the full `handsontable` package, registers `Dialog` too and gets no entry. The order of the two registrations does not matter, because 19.0 throws when a grid is created.

## What the codemod only reports

For the 6.x to 7.0 migration, the codemod reports:

- A grid with no `licenseKey`.
- `import * as Handsontable` and `import Handsontable = require()` in TypeScript code, and the types that 7.0 removed.
- Package files that 7.0 no longer has, such as `handsontable/dist/pikaday/pikaday.css`, and the script and stylesheet addresses of `handsontable-pro` in a page.
- Places to review: the `afterTrimRow` and `afterUntrimRow` hooks, which get other arguments.

For the 7.x to 8.0 migration, the codemod reports:

- What 8.0 removed: the hooks that translated indexes (`modifyRow`, `hiddenRow`, and others), `skipLengthCache`, `rowOffset()` and `colOffset()`, the Gantt Chart, `RecordTranslator`, and their types.
- A single object passed to `toggleCollapsibleSection()`, `DefaultSettings` used as a class, and import paths below `handsontable/es`, `handsontable/commonjs`, and `handsontable/lib`.
- Places to review: the `moveRows()` and `moveColumns()` methods, hooks whose parameters changed, plugins that another plugin no longer turns on, custom editor inputs, `minSpareRows` next to `trimRows`, index translations that can return `null`, writes into the result of `getSourceData()`, and selections that can start at `-1`.

For the 8.x to 9.0 migration, the codemod reports:

- A `formulas` option with no HyperFormula engine, a missing `hyperformula` package, and the methods that 9.0 removed from the `Formulas` plugin.
- Formulas in strings that HyperFormula does not accept. The codemod never changes a formula, and it does not see the ones in a file that does not use Handsontable, or the ones you load from a server or a database.
- The `headerTooltips` and `observeChanges` options, and the `afterChangesObserved` hook.
- Places to review: the `beforeAutofill` and `afterAutofill` hooks, whose parameters changed.

For the 9.x to 10.0 migration, the codemod reports the `cells` property in a `beforeOnCellMouseDown` or `beforeOnCellMouseOver` hook, which is now `cell`. It also lists places to review: the `beforeRender` and `afterRender` hooks, whose names have a new meaning, and a `hyperformula` range that admits only versions below 1.0.

For the 10.x to 11.0 migration, the codemod reports:

- A `package.json` with a wrapper when no file of that package registers all modules. Ignore the entry if you register the modules you use one by one, or in another package.
- Places to review: a `populateFromArray()` call with `shift_down` or `shift_right`, and change hooks in a file that names the source `spliceRow` or `spliceCol`.
- The types that left the `Handsontable` namespace.

For the 11.x to 12.0 migration, the codemod reports:

- Places to review: an `updateSettings()` call that sets `data`, a custom plugin with no `SETTING_KEYS`, an `afterDocumentKeyDown` hook, and a `hyperformula` range that admits only versions below 2.0.
- Reads of `view.wt`, and the removed `cellMethodLookupFactory()` and `translateRowsToColumns()` helpers.

For the 12.x to 13.0 migration, the codemod reports the `beforeAutofillInsidePopulate` hook, Angular below 12, removed helper types, and the calls it cannot rewrite with certainty. It also lists `afterSetDataAtCell` and `afterSetDataAtRowProp` next to `beforeChange` to review, because their order changed.

For the 13.x to 14.0 migration, the codemod reports `open()` calls of the context menu and the dropdown menu whose position works differently, import paths that end in `.d.ts`, and two removed types.

For the 14.x to 15.0 migration, the codemod reports:

- The `@handsontable/react` package, which `@handsontable/react-wrapper` replaces, and the code that the new wrapper reads another way: the `settings` prop, components marked with `hot-renderer` or `hot-editor`, classes that extend `BaseEditorComponent`, and the `renderer` and `editor` props. It does not report `editor={false}` on `<HotColumn>`, which keeps working.
- The `rendererTemplate` option and `Handsontable.dom.getComputedStyle()`, which 15.x removed.
- A `pikaday` import that `package.json` does not declare, and a `hyperformula` range that admits only versions below 3.0, to review. Handsontable 15.0 no longer installs Pikaday, and 15.1 moved to HyperFormula 3.

A project that is on 15.x already starts at the next migration, so it gets no details about the new React wrapper. To see them, run the codemod with `--from 14.6 --only "15.0.0/react-*" --dry-run`.

For the 15.x to 16.0 migration, the codemod reports:

- The `@handsontable/angular` package, which `@handsontable/angular-wrapper` replaces, and the component inputs and the created or injected `HotTableRegisterer` that the new wrapper does not have. The old package accepts only `handsontable` 16.x, so from 17.0 on the install fails until you remove it.
- CSS selectors and DOM queries that stop matching, because the grid is now an element inside your container.
- Places to review: reads of `rootElement`, rules for the `htDimmed` class, selectors that combine a class or an ID of your own with the grid class or a theme class, and `modifyData` hooks, which now get a visual row index.
- Overrides of `--ht-checkbox-checked-focus-ring-color`, which 16.0 does not read. Use `--ht-checkbox-focus-ring-color` instead.

For the 16.0 to 16.1 migration, the codemod reports what 16.1 deprecated: the legacy stylesheet, the `PersistentState` plugin, and the `@handsontable/vue` package. When you replace the stylesheet, also set `themeName: 'ht-theme-classic'`. Without it, the row height, the column widths, and the font change.

For the 16.1 to 17.0 migration, the codemod reports:

- The legacy stylesheet (`dist/handsontable.css`, `dist/handsontable.full.css`, and their `.min.css` files), which 17.0 removed. The codemod does not read `angular.json`, so remove a legacy stylesheet from its `styles` array yourself.
- The `@handsontable/react`, `@handsontable/angular`, and `@handsontable/vue` packages, which 17.0 removed.
- The `PersistentState` plugin, its `persistentState` option (also as a template binding), its hooks, and its types, which 17.0 removed.
- Overrides of the theme variables that 17.0 removed (`--ht-color-*` and `--ht-common-*`). Each entry names the variables that read the removed one, so you know which ones to set instead.
- A `core-js` import that `package.json` does not declare. Handsontable 17.0 no longer installs `core-js`.

The numbro.js and Moment.js formats, the built-in DOMPurify, and the bundled HyperFormula still work in 17.0. The 18.0 migration reports them.

For the 17.x to 18.0 migration, the codemod reports:

- Numbro.js patterns, Moment.js date and time formats, and the packages behind them.
- Grids that pass HTML to a surface that used to be sanitized, and `Handsontable.helper.sanitize()` calls.
- CSS selectors and DOM queries that depend on the old wrapper structure.
- Pikaday leftovers.
- Removed exports and removed namespace types.
- Functions that the 17.x typings declared on `Handsontable.helper` and the runtime never set.

For the 18.0 to 18.1 migration, the codemod reports:

- A grid with no `licenseKey`.
- Sanitizer functions that test the source against `'innerHTML'`.
- Synthetic header events and column move hooks.
- Loading markup.
- Pikaday styles that are left in a theme, a stylesheet, or an HTML page.

For the 18.1 to 19.0 migration, the codemod reports 37 rules. They fall into these groups:

- The license key. 19.0 rejects the `non-commercial-and-evaluation` key. The codemod reports it and never inserts or changes a key.
- Sizes. This covers CSS keywords in `width` and `height`, `height: 'auto'`, a `colWidths: null` that the codemod does not change, exact `rowHeights`, arrays or functions that size columns and rows by physical index, and the `useHeaders` key of `autoRowSize`.
- Editors, the clipboard, and shortcuts. This covers `editor: false`, the `setValue()` method of a custom editor, the result of `getCopyableData()` and `getCopyableSourceData()`, and shortcuts that your code removes by their keys.
- Settings and hooks. This covers a hook set to `null`, an `afterChange` or `beforeChangeRender` listener whose parameters are typed `CellChange`, a `beforeInit` callback, `updateSettings()` calls that pass `data`, `pagination`, `columns`, or another key that 19.0 reads on a grid with a `dataProvider`, or that pass a `dataSchema`, a `dataSchema` with no `columns`, a `rowId` with a dot in it, and `undo: false`.
- Deprecated and removed APIs. This covers `spliceCol()` and `spliceRow()`, the methods of the merged cells collection, the `sr-SP` language code, the `iconsMap()` helper, icon pseudo-element selectors, `colToProp()` and `propToCol()` results that can be `null`, and `Handsontable.helper.sanitize()` calls.
- Other behavior changes. This covers a `Loading` plugin without the `Dialog` plugin that the codemod does not fix, the frozen column drag and unfreeze hooks, a `checked` menu item property, the color of custom borders, and the `handsontable` and `getValue` props of the Vue 3 wrapper.
- Browser targets. The codemod compares the Browserslist configuration of your project with the minimum versions of 19.0: Chrome 130, Edge 130, Firefox 132, Safari 18.2, and iOS Safari 18.2. It reads the `browserslist` key of `package.json` and the `.browserslistrc` and `browserslist` files, from the package up to the directory you run it in, the way Browserslist finds them. A query below the minimum is a spot to review, not a manual step, only when a later `not` query in the same environment takes out every version below the minimum, such as `not chrome < 130`. After any other `not`, the query stays a manual step. A project with no Browserslist configuration, or with its targets set only in a bundler, gets no report from this check, so the section is also listed with the changes that have no rule.

The codemod reports the `sr-SP` language code and never rewrites it. The registration and the selection of a language can sit in different files, in a configuration file, or in a template, and a project with only one of them moved shows English with no error.

Most of these reports are manual steps, for example a CSS keyword in `width` or a `Loading` plugin without `Dialog` in a place the codemod cannot edit. The others are spots to review, for example a `colWidths: null` that can come from a variable, or the result of `getCopyableData()`.

The guide lists 31 more changes, or parts of changes, that no pattern in your code shows, so no rule of the codemod covers them. `migrate --list` and the console report print how many there are. The `--report` file and the `--json` document list each one with the reason it has no rule and a link to its guide section. Read the guide for these changes.

To list every rule that applies to your migration, run `migrate --list` with the same `--from` and `--to`. The [codemod README](https://github.com/handsontable/handsontable/tree/develop/codemod) explains how the rules work.

## After the run

1. Run your formatter and your linter on the changed files.
2. Run `tsc` and your tests.
3. Work through the report. Search the code for the markers the codemod left:

   ```bash
   git grep -n "TODO(handsontable-codemod"
   ```

   Each marker names its rule and links to the matching guide section. A step in an HTML page, a template, or `package.json` has no marker, and neither do the three rules that leave none on purpose (a missing license key, a synthetic header event in test code, and a column move hook), so the report is the only record of those.

4. Delete each comment when you have done what it says. The codemod does not add it again, and a second run changes nothing.

To run the codemod without markers in the code, pass `--no-todo`. The report is then the only record of the manual steps.

To run the migration again, for example after a `git reset`, pass `--from` with your previous version. The codemod raised the `handsontable` range in `package.json`, so without `--from` it reads the new version and finds nothing to migrate.

## Options

| Flag | Meaning |
| --- | --- |
| `--from <version>` | The version your project is on, such as `17`, `17.1`, or `18.0.0`. A partial version means any version of that line. |
| `--to <version>` | The version to migrate to. Defaults to the latest migration the codemod knows. |
| `--dry-run` | Print a unified diff and write no project files. A file named by `--report` is still written. |
| `--report <file>` | Write the full report to `<file>` as a Markdown checklist. The path can be outside the project. The codemod refuses a path it must not overwrite, such as a file it migrates or a file git tracks, before it changes any file. |
| `--only <ruleId>` | Run only this rule. Repeat the flag for several rules. A trailing `*` matches a prefix. |
| `--list` | List the rules in the version range and exit. |
| `--json` | Print one JSON document on standard output and nothing else. |
| `--fail-on-manual` | Exit with code 3 when the run leaves at least one manual step. |
| `--aggressive` | Also rewrite settings objects the codemod found with medium confidence. |
| `--no-todo` | Leave no `TODO(handsontable-codemod ...)` comments in the code. |
| `--allow-dirty` | Run even when the git tree has uncommitted changes. |
| `--allow-uncovered` | Run although the project is older than the oldest version the codemod migrates from. |
| `--max-file-size <bytes>` | Skip files larger than this and list them under "Skipped files". The default is 1048576 (1 MB). |

Pass `--help` to see the full list.

## Limitations

- The codemod reads one file at a time. It does not follow a settings object across files.
- It recognizes a settings object by what the file shows. An object it recognizes with high confidence is rewritten. An object it recognizes with medium confidence is reported, and the codemod rewrites it only with `--aggressive`. Read the report of a normal run before you use `--aggressive`.
- It does not rewrite a receiver it cannot confirm as a grid instance or a plugin. It reports or skips the call. A call on a variable that can hold something other than the grid, for example one that is also assigned another object, is reported, not rewritten.
- It reports template code, the inline `template` of an Angular component, and the inline scripts of an HTML page, and does not rewrite them.
- It does not edit `catalog:` specs, `overrides`, `resolutions`, `pnpm.overrides`, or CDN URLs. It reports the ones that hold Handsontable or a wrapper below the target version.
- It does not edit `peerDependencies`. Raising a peer range drops the older versions for every consumer of your package, so the codemod reports the range and you widen it by hand.
- A file that does not parse is skipped and reported, and the run exits with code 1. So does a file that cannot be written, and so does a `--report` file that cannot be written.
- When a rewrite adds or removes a key, the codemod reprints that object. A one-line object can spread over several lines, and a trailing comma can go. Run your formatter afterward.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Done. |
| `1` | A file could not be read, parsed, transformed, or written, or the `--report` file could not be written. The codemod still migrates the other files. |
| `2` | Usage error or refusal: unknown flag or command, an empty flag value, dirty git tree, no version to start from, nothing to migrate, unknown rule id, or a `--report` path that cannot be written. |
| `3` | Only with `--fail-on-manual`: the run finished and at least one manual step is left. Codes `1`, `2`, and `130` win over it. |
| `130` | You stopped the run with Ctrl-C. The codemod finishes the file it is on, writes no report, and says on standard error how many files it had written and how to undo them. |
