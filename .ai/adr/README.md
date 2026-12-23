# Architecture decision records

A record of each decision that shapes how Handsontable behaves or how the team works on it: what was decided, why, what else was considered, and what is still open. The other `.ai/` files and the `AGENTS.md` files say how the code works now; a record says why it works that way and what was weighed.

## What a record is

One file per decision, named `NNNN-kebab-title.md`, numbered in the order the decisions were made and never renumbered once merged. A record is not rewritten after it is accepted. When a decision changes, a new record is added and the old one is marked `Superseded by NNNN`; the old text stays, because the reasons in it are still the history.

A record describes the decision and the discussion, not the implementation. The implementation lives in the source and in the `.ai/` reference files; a record points to them and does not copy them. Where the source and a record disagree, the source is right, and the record is fixed or superseded.

## Status values

| Status | Meaning |
|---|---|
| Proposed | Written down; the pull request that carries it is not merged, or the decision waits for an answer |
| Accepted | The pull request is merged and the decision is in force |
| Superseded | Replaced by a later record, named in the status line |
| Abandoned | An experiment that was tried and removed |

## Reconstructed records

Records 0001 to 0178 were written in December 2026 from the git history of `develop` (11,666 commits since the first commit of 2011-05-24), the changelog, the migration guides, and the linked pull requests and issues. Their status carries `(reconstructed from history)`. They state only what that evidence shows: where the history does not say why something was chosen or what else was weighed, the record says "Not recorded in the history", and an inference from the code or from the order of commits is labelled as one. Each names its evidence. A person who worked on Handsontable at the time is welcome to fill in the reasons; corrections to the oldest periods are the most useful review.

Records after 0178 are written together with the work they describe.

## Template

```markdown
# NNNN. Title: the decision as a statement

- Status: Proposed | Accepted | Superseded by NNNN | Abandoned
- Date: YYYY-MM-DD
- Evidence:
  - <commit hash> "<subject>" (YYYY-MM-DD)
  - #<pull request> "<title>"

## Context

## Decision

## How it works

## Alternatives considered

## Consequences

## Open questions
```

`How it works` is short and concrete: file paths and one or two examples. `Evidence` lists commits, pull requests, and issues. Anything that was not verified is said to be not verified.

## When to write a record

A record is due for a decision that a later contributor would otherwise have to ask about:

- a new plugin, cell type, editor, renderer, or validator, or a change to how one of them works as a system,
- a new or changed public API, hook, or configuration option with a behavior choice in it,
- a breaking change or a deprecation,
- a new dependency, build output, or package,
- a new CI gate, test tier, or release step,
- a choice between alternatives that were really weighed, even when the code change is small.

A bug fix, a refactor without a decision in it, or a docs-only change needs none.

## How to write one

1. Take the next free number from the index below. If two open pull requests take the same number, the one merged second renumbers.
2. Fill in the template. Write `Status: Proposed` while the pull request is open; the author sets it to `Accepted` in the same pull request just before merging.
3. Add a row to the index.
4. If the decision replaces an older one, set the older record's status line to `Superseded by NNNN` and leave the rest of its text as it is.

## How to fill a gap in the history

When a decision from the past turns out to have no record, add it as a reconstructed record, the same way the first ones were made:

1. Find the commits that implement it: `git log origin/develop --format='%ad %h %s' --date=short -- <paths>`, then `git show --stat` on the first ones.
2. Read the changelog entry, the migration guide of that version, and the pull requests and issues the commits name (`gh pr view <n>`).
3. Write the record with `Status: Accepted (reconstructed from history)` and the date of the first implementing commit. Cite every source under `Evidence`. Where the history does not say why, write "Not recorded in the history"; label every inference.
4. Give it the next free number, not a number in date order: merged numbers never change. The index row shows the real date.

## Index

### Reconstructed from history (2011 to 2026)

| Record | Title | Date | Status |
|---|---|---|---|
| [0001](0001-jquery-plugin-on-html-table-with-hidden-textarea.md) | Build the grid as a jQuery plugin on an HTML table, with a hidden textarea for keyboard and clipboard input | 2011-05-24 | Accepted (reconstructed) |
| [0002](0002-single-script-file-and-github-pages-demo.md) | Ship the plugin as one hand-edited script file, with the demo page on GitHub Pages | 2011-05-24 | Superseded by [0013](0013-split-source-into-components-and-build-with-grunt.md) (reconstructed) |
| [0003](0003-change-tuples-and-change-callbacks.md) | Report edits as arrays of [row, col, old value, new value] through onBeforeChange and onChange callbacks | 2011-05-31 | Accepted (reconstructed) |
| [0004](0004-dual-mit-gpl2-license.md) | License the plugin under MIT or GPL version 2 | 2011-10-08 | Superseded by [0010](0010-mit-only-license.md) (reconstructed) |
| [0005](0005-support-ie7-to-ie9-with-workarounds.md) | Support Internet Explorer 7 to 9 with targeted workarounds, and keep it as a release requirement | 2012-04-17 | Accepted (reconstructed) |
| [0006](0006-optional-features-use-separate-third-party-libraries.md) | Build optional features on separate third-party libraries that pages include only when they use the feature | 2012-04-26 | Accepted (reconstructed) |
| [0007](0007-legend-rules-for-cell-styling.md) | Style and control cells through "legend" rules that match cells by a function | 2012-04-27 | Superseded by [0018](0018-renderers-editors-and-cell-types.md) (reconstructed) |
| [0008](0008-data-array-as-primary-source.md) | Keep cell values in a data array and use the DOM table only for presentation | 2012-05-13 | Accepted (reconstructed) |
| [0009](0009-reduce-per-cell-cost-and-benchmark.md) | Keep per-cell work low: delegated events, one border overlay for the selection, native DOM in hot paths, and a benchmark page | 2012-05-14 | Accepted (reconstructed) |
| [0010](0010-mit-only-license.md) | Relicense under the MIT license only, with a LICENSE file | 2012-05-21 | Accepted (reconstructed) |
| [0011](0011-undo-redo-from-change-events.md) | Undo and redo built on the change events | 2012-06-04 | Accepted (reconstructed) |
| [0012](0012-row-and-column-headers-as-separate-tables.md) | Row and column headers as separate blocked tables | 2012-06-18 | Superseded by [0021](0021-walkontable-rendering-engine.md) (reconstructed) |
| [0013](0013-split-source-into-components-and-build-with-grunt.md) | Split the source into components and build with Grunt | 2012-07-05 | Accepted (reconstructed) |
| [0014](0014-global-handsontable-namespace-and-no-conflict.md) | Global `Handsontable` namespace, strict mode, and jQuery noConflict support | 2012-08-06 | Accepted (reconstructed) |
| [0015](0015-breaking-changes-in-minor-versions-with-changelog.md) | Accept breaking changes in 0.x releases, announce them in a changelog, and soften them with a legacy plugin | 2012-09-09 | Accepted (reconstructed) |
| [0016](0016-jasmine-specs-replace-selenium-ide.md) | Jasmine specs replace Selenium IDE tests | 2012-09-17 | Accepted (reconstructed) |
| [0017](0017-data-bound-by-reference-and-object-data-sources.md) | Bind data by reference and accept object data sources | 2012-09-18 | Accepted (reconstructed) |
| [0018](0018-renderers-editors-and-cell-types.md) | Renderers, editors, and cell types | 2012-10-02 | Accepted (reconstructed) |
| [0019](0019-plugin-hooks.md) | Plugin hooks for extending the core | 2012-10-16 | Accepted (reconstructed) |
| [0020](0020-version-stamping-and-committed-dist-builds.md) | Stamp the version at build time and commit the built files | 2012-11-07 | Accepted (reconstructed) |
| [0021](0021-walkontable-rendering-engine.md) | Replace the table rendering with the Walkontable engine | 2012-11-27 | Accepted (reconstructed) |
| [0022](0022-optional-features-are-plugins-on-named-hooks.md) | Optional features are plugins that attach to named hooks | 2013-01-08 | Accepted (reconstructed) |
| [0023](0023-distribution-files-in-dist-with-bower-and-jquery-manifests.md) | Publish built files from `dist/` with Bower and jQuery registry manifests | 2013-02-17 | Accepted (reconstructed) |
| [0024](0024-web-component-distribution-with-polymer.md) | Distribute a Web Component build alongside the jQuery plugin | 2013-02-19 | Accepted (reconstructed) |
| [0025](0025-test-automation-with-grunt-jasmine-travis-and-sauce-labs.md) | Run the Jasmine suite from Grunt in PhantomJS, on Travis CI, and later on Sauce Labs | 2013-03-06 | Accepted (reconstructed) |
| [0026](0026-remove-jquery-from-rendering-and-share-dom-helpers.md) | Remove jQuery from the rendering path and share DOM helpers | 2013-03-19 | Accepted (reconstructed) |
| [0027](0027-handsontable-in-handsontable-editor.md) | Let an editor open a second Handsontable instance | 2013-03-20 | Accepted (reconstructed) |
| [0028](0028-walkontable-vendored-as-source-files.md) | Vendor Walkontable as source files and build it with the core | 2013-03-26 | Accepted (reconstructed) |
| [0029](0029-prototypal-settings.md) | Resolve global, column and cell settings through the prototype chain | 2013-04-09 | Accepted (reconstructed) |
| [0030](0030-walkontable-strategies-and-filters-for-the-rendered-range.md) | Compute the rendered range with strategy and filter classes in Walkontable | 2013-04-10 | Accepted (reconstructed) |
| [0031](0031-remove-async-rendering.md) | Remove the asynchronous rendering mode | 2013-04-15 | Accepted (reconstructed) |
| [0032](0032-one-hook-system-with-before-and-after-names.md) | Use one hook system for option callbacks and plugin hooks | 2013-04-17 | Accepted (reconstructed) |
| [0033](0033-renderers-editors-and-validators-by-string-alias.md) | Refer to renderers, editors and validators by string alias | 2013-05-18 | Accepted (reconstructed) |
| [0034](0034-native-scrollbars-through-overlay-clones.md) | Offer native browser scrollbars through overlay clones | 2013-05-23 | Accepted (reconstructed) |
| [0035](0035-observe-changes-plugin.md) | Add an observeChanges plugin that re-renders on data mutations | 2013-05-28 | Accepted (reconstructed) |
| [0036](0036-cell-validators-with-async-callbacks.md) | Validate cell values with validators that report through a callback | 2013-06-06 | Accepted (reconstructed) |
| [0037](0037-drop-ie7-keep-ie8.md) | Drop support for Internet Explorer 7 and keep Internet Explorer 8 | 2013-06-28 | Accepted (reconstructed) |
| [0038](0038-undo-redo-and-copy-paste-as-optional-plugins.md) | Move undo/redo and copy/paste out of the core into optional plugins | 2013-08-14 | Accepted (reconstructed) |
| [0039](0039-editors-are-classes-with-an-editor-manager.md) | Make editors classes managed by an EditorManager and a registry | 2013-09-02 | Accepted (reconstructed) |
| [0040](0040-replace-third-party-ui-with-handsontable.md) | Replace third-party UI dependencies with Handsontable itself | 2013-09-17 | Accepted (reconstructed) |
| [0041](0041-git-flow-release-process-with-committed-dist.md) | Release through Git-Flow release branches with a committed dist folder | 2014-01-12 | Accepted (reconstructed) |
| [0042](0042-global-hooks-registry.md) | Register hooks in a global `Handsontable.hooks` registry that plugins can extend | 2014-02-25 | Accepted (reconstructed) |
| [0043](0043-remove-dragdealer-native-scrollbars-only.md) | Remove DragDealer virtual scrollbars and use native scrollbars only | 2014-04-01 | Accepted (reconstructed) |
| [0044](0044-cell-comments-plugin.md) | Store cell comments in cell meta and render them through a plugin | 2014-06-26 | Accepted (reconstructed) |
| [0045](0045-move-web-components-wrapper-out-of-repo.md) | Move the Web Components wrapper out of the main repository | 2014-07-02 | Accepted (reconstructed) |
| [0046](0046-grouping-plugin-added-then-removed.md) | Add a rows and columns grouping plugin and later remove it | 2014-07-27 | Abandoned (reconstructed) |
| [0047](0047-context-menu-copy-paste-with-zeroclipboard.md) | Add context menu copy and paste through ZeroClipboard (Flash) | 2014-08-05 | Accepted (reconstructed) |
| [0048](0048-drop-jquery-as-core-dependency.md) | Drop jQuery as a core dependency and add an internal event manager | 2014-09-25 | Accepted (reconstructed) |
| [0049](0049-viewport-calculator-replaces-strategies.md) | Compute the rendered range with a viewport calculator instead of row and column strategies | 2014-10-14 | Accepted (reconstructed) |
| [0050](0050-mobile-and-touch-support.md) | Add touch and mobile support as separate editors, plugins, and a separate test runner | 2014-10-17 | Accepted (reconstructed) |
| [0051](0051-position-overlays-with-css-transform.md) | Position overlay tables with CSS3 transform | 2014-11-18 | Accepted (reconstructed) |
| [0052](0052-es6-modules-and-custom-builds-with-hot-builder.md) | Write the source as ES6 modules and offer custom builds through hot-builder | 2015-01-28 | Accepted (reconstructed) |
| [0053](0053-pikaday-replaces-jquery-ui-datepicker.md) | Replace the jQuery UI datepicker with Pikaday and moment.js | 2015-01-29 | Accepted (reconstructed) |
| [0054](0054-plugin-base-class-and-lifecycle.md) | Model plugins as classes with a base class, a registry, and an enable and disable lifecycle | 2015-02-09 | Accepted (reconstructed) |
| [0055](0055-separate-scroll-containers-for-overlays.md) | Sync overlay tables to the master table scroll with separate scroll containers | 2015-03-02 | Accepted (reconstructed) |
| [0056](0056-autorowsize-plugin-ghosttable-samplesgenerator.md) | Measure row heights and column widths with a ghost table and a samples generator | 2015-07-06 | Accepted (reconstructed) |
| [0057](0057-test-layout-colocated-specs-and-ci.md) | Co-locate plugin specs with sources and run Jasmine, JSHint, and mobile specs in CI | 2015-07-17 | Accepted (reconstructed) |
| [0058](0058-context-menu-split-into-classes.md) | Split the context menu plugin into command, cursor, items, and menu classes | 2015-07-31 | Accepted (reconstructed) |
| [0059](0059-remove-new-header-and-summary-features-from-public-repo.md) | Keep nested headers, hidden columns, collapsible columns, and column summary out of the public repository | 2015-08-17 | Accepted (reconstructed) |
| [0060](0060-public-api-and-hooks-use-visual-indexes.md) | The public API and hooks use visual indexes, with RecordTranslator for conversion | 2016-01-18 | Accepted (reconstructed) |
| [0061](0061-npm-package-ships-prebuilt-umd-bundle.md) | The npm package ships the prebuilt UMD bundle as its entry point | 2016-03-11 | Superseded by [0068](0068-build-moves-to-babel-webpack-and-eslint.md) (reconstructed) |
| [0062](0062-numbro-replaces-numeral-for-number-formatting.md) | Numbro replaces Numeral as the number formatting library | 2016-06-21 | Accepted (reconstructed) |
| [0063](0063-row-and-column-move-use-plugin-owned-index-maps.md) | Moving rows and columns is handled by plugins that own an index map | 2016-08-10 | Accepted (reconstructed) |
| [0064](0064-tests-run-as-jasmine-2-specs-in-phantomjs-with-separate-unit-tests.md) | Tests are bundled by webpack and run in PhantomJS, with Jest for unit tests | 2016-10-05 | Accepted (reconstructed) |
| [0065](0065-allowhtml-defaults-to-false-for-autocomplete-sources.md) | Autocomplete and dropdown sources are stripped of HTML unless allowHtml is true | 2016-10-18 | Accepted (reconstructed) |
| [0066](0066-hook-source-values-are-namespaced-as-plugin-action.md) | The source argument of data hooks is namespaced as Plugin.action | 2017-01-27 | Accepted (reconstructed) |
| [0067](0067-column-sorting-uses-a-stable-merge-sort.md) | ColumnSorting uses a stable merge sort instead of Array.sort | 2017-02-07 | Accepted (reconstructed) |
| [0068](0068-build-moves-to-babel-webpack-and-eslint.md) | The build moves from Traceur and hot-builder to Babel, webpack, and ESLint | 2017-02-27 | Accepted (reconstructed) |
| [0069](0069-typescript-definitions-live-in-the-repository.md) | TypeScript definitions are kept in the Handsontable repository | 2017-04-03 | Accepted (reconstructed) |
| [0070](0070-copypaste-plugin-rewritten-without-zeroclipboard.md) | The CopyPaste plugin is rewritten and drops ZeroClipboard | 2017-05-19 | Accepted (reconstructed) |
| [0071](0071-cell-types-are-registered-with-registercelltype.md) | Cell types, validators, and editors are registered through Handsontable.cellTypes | 2017-05-23 | Accepted (reconstructed) |
| [0072](0072-pro-license-key-check-lives-in-the-shared-codebase.md) | A license key and evaluation notice for the commercial build are part of the shared code | 2017-08-04 | Accepted (reconstructed) |
| [0073](0073-user-interface-text-is-translated-through-language-packages.md) | User interface text is translated through language packages selected by the language setting | 2017-08-11 | Accepted (reconstructed) |
| [0074](0074-numeric-format-setting-replaces-format-and-language.md) | The numericFormat setting replaces format and language for number cells | 2017-09-05 | Accepted (reconstructed) |
| [0075](0075-ce-ci-triggers-the-pro-test-suite.md) | CI of the free edition triggers the Pro test suite | 2017-09-22 | Accepted (reconstructed) |
| [0076](0076-rewrite-classes-and-plugins-as-es6-classes.md) | Rewrite core classes, editors, and plugins as ES6 classes based on BasePlugin | 2018-01-16 | Accepted (reconstructed) |
| [0077](0077-non-consecutive-selection-with-selectionmode.md) | Support non-consecutive selection through a separate selection module and the selectionMode option | 2018-02-15 | Accepted (reconstructed) |
| [0078](0078-remove-the-mobile-text-editor.md) | Remove the mobile text editor and use the regular text editor on touch devices | 2018-03-07 | Accepted (reconstructed) |
| [0079](0079-run-e2e-tests-in-headless-chrome-with-puppeteer.md) | Run end-to-end and Walkontable tests in headless Chrome through Puppeteer | 2018-04-09 | Accepted (reconstructed) |
| [0080](0080-columnsorting-owns-its-state-and-is-reusable-by-multicolumnsorting.md) | Move sorting state and API into the ColumnSorting plugin and make its parts reusable by MultiColumnSorting | 2018-04-30 | Accepted (reconstructed) |
| [0081](0081-copypaste-uses-html-clipboard-data.md) | Make the CopyPaste plugin read and write text/html clipboard data through a focusable element | 2018-10-04 | Accepted (reconstructed) |
| [0082](0082-merge-handsontable-pro-into-one-package.md) | Merge Handsontable Pro into the main package and publish one Handsontable | 2018-11-27 | Accepted (reconstructed) |
| [0083](0083-use-the-root-element-document-instead-of-globals.md) | Use the root element's document and window instead of global document and window | 2019-01-25 | Accepted (reconstructed) |
| [0084](0084-replace-mit-with-a-dual-license-and-license-keys.md) | Replace the MIT license with a dual license that requires a license key | 2019-02-20 | Accepted (reconstructed) |
| [0085](0085-polyfill-with-core-js-through-babel-usage-strategy.md) | Polyfill with core-js injected by Babel's usage strategy, and build with webpack 4 | 2019-03-28 | Accepted (reconstructed) |
| [0086](0086-render-walkontable-tables-with-one-renderer-per-section.md) | Render Walkontable tables with one renderer per table section | 2019-07-25 | Accepted (reconstructed) |
| [0087](0087-develop-the-next-major-with-labelled-breaking-changes-and-betas.md) | Collect 8.0.0 breaking changes on develop, ship betas, and test from a pre-release branch | 2019-10-29 | Accepted (reconstructed) |
| [0088](0088-split-walkontable-styles-out-of-handsontable-css.md) | Keep Walkontable's styles in walkontable.css and test Walkontable with them | 2019-10-29 | Accepted (reconstructed) |
| [0089](0089-global-index-mapper-replaces-modifyrow-hooks.md) | Replace per-plugin index translation hooks with a global index mapper | 2019-11-08 | Accepted (reconstructed) |
| [0090](0090-cell-meta-manager-with-four-layers.md) | Extract cell meta handling from Core into a manager with four prototype-linked layers | 2020-01-13 | Accepted (reconstructed) |
| [0091](0091-console-warnings-for-deprecated-and-removed-hooks.md) | Warn in the console about deprecated and removed plugin hooks | 2020-01-13 | Accepted (reconstructed) |
| [0092](0092-source-data-api-returns-copies.md) | Make the source data getters return copies and add the modifySourceData hook | 2020-03-10 | Accepted (reconstructed) |
| [0093](0093-do-not-render-hidden-indexes.md) | Do not render hidden rows and columns, with renderable indexes in the index mapper | 2020-05-06 | Accepted (reconstructed) |
| [0094](0094-remove-the-ganttchart-plugin.md) | Remove the GanttChart plugin from the code base | 2020-06-23 | Accepted (reconstructed) |
| [0095](0095-suspend-rendering-and-batch-operations.md) | Rendering can be suspended and operations can be batched | 2021-01-08 | Accepted (reconstructed) |
| [0096](0096-changelog-entries-as-per-pr-json-files.md) | Changelog entries are one JSON file per pull request | 2021-01-13 | Accepted (reconstructed) |
| [0097](0097-split-core-into-entry-points-for-modular-imports.md) | The core is split into entry points so applications import only what they use | 2021-01-20 | Accepted (reconstructed) |
| [0098](0098-single-repository-for-core-and-wrappers.md) | The core and the framework wrappers live in one monorepo with one version | 2021-02-18 | Accepted (reconstructed) |
| [0099](0099-formulas-plugin-rebuilt-on-hyperformula.md) | The Formulas plugin is rebuilt on HyperFormula | 2021-05-25 | Accepted (reconstructed) |
| [0100](0100-documentation-moves-into-the-repository-as-markdown.md) | Documentation moves into the main repository as Markdown built with VuePress | 2021-07-08 | Accepted (reconstructed) |
| [0101](0101-render-hooks-renamed-and-cell-meta-cached.md) | View-level render hooks are renamed and getCellMeta results are cached per render | 2021-08-24 | Accepted (reconstructed) |
| [0102](0102-continuous-integration-moves-to-github-actions.md) | Continuous integration runs on GitHub Actions for the core and the wrappers | 2021-09-24 | Accepted (reconstructed) |
| [0103](0103-wrappers-depend-on-base-and-register-modules-explicitly.md) | Wrappers depend on the base module and register modules through a registry entry | 2021-11-04 | Accepted (reconstructed) |
| [0104](0104-data-updates-keep-state-through-updatedata.md) | Data can be replaced without resetting the instance state | 2021-12-01 | Accepted (reconstructed) |
| [0105](0105-vue-3-wrapper-is-a-separate-package.md) | Vue 3 is supported by a separate wrapper package | 2021-12-06 | Accepted (reconstructed) |
| [0106](0106-walkontable-refactored-behind-a-facade-and-made-non-public.md) | Walkontable is refactored behind a facade and declared not part of the public API | 2022-01-10 | Accepted (reconstructed) |
| [0107](0107-right-to-left-layout-support.md) | Right-to-left layouts are supported through a layout direction option and logical naming | 2022-02-28 | Accepted (reconstructed) |
| [0108](0108-keyboard-shortcuts-go-through-a-shortcut-manager.md) | Keyboard shortcuts are registered in a ShortcutManager with contexts | 2022-03-03 | Accepted (reconstructed) |
| [0109](0109-docs-are-versioned-by-release-branches-and-docker-images.md) | Released docs are deployed from per-version branches as Docker images | 2022-07-14 | Accepted (reconstructed) |
| [0110](0110-docs-support-several-frameworks-from-one-source.md) | Documentation pages are written once and filtered by framework | 2022-09-29 | Accepted (reconstructed) |
| [0111](0111-visual-regression-tests-with-playwright-and-argos.md) | Visual regression tests compare screenshots on every pull request | 2023-02-02 | Accepted (reconstructed) |
| [0112](0112-wrappers-support-only-framework-versions-their-teams-support.md) | Wrappers support only the framework versions their own teams support | 2023-06-12 | Accepted (reconstructed) |
| [0113](0113-deprecated-api-removed-and-hook-order-swapped-in-13-0.md) | Deprecated hooks, methods, and options are removed in 13.0.0 | 2023-06-13 | Accepted (reconstructed) |
| [0114](0114-accessibility-moves-focus-to-cells-and-drops-the-hidden-textarea.md) | Browser focus moves to the cell, and clipboard access uses the Clipboard API | 2023-10-24 | Accepted (reconstructed) |
| [0115](0115-date-picker-from-handsontable-pikaday-fork.md) | Use the `@handsontable/pikaday` fork for the date picker, then drop `pikaday` from the dependencies | 2024-01-02 | Accepted (reconstructed) |
| [0116](0116-guard-browser-globals-for-server-side-rendering.md) | Guard browser-only code at import time so Handsontable loads in server-side rendering frameworks | 2024-01-02 | Accepted (reconstructed) |
| [0117](0117-visual-tests-for-docs-with-playwright.md) | Add visual regression tests for the documentation and the example apps with Playwright | 2024-03-22 | Accepted (reconstructed) |
| [0118](0118-ordered-hook-callbacks.md) | Let hook callbacks declare an order index | 2024-05-15 | Accepted (reconstructed) |
| [0119](0119-render-performance-in-walkontable.md) | Improve render speed in three steps: single-pass viewport calculators, cached cell nodes, cheaper CSS selectors | 2024-07-24 | Accepted (reconstructed) |
| [0120](0120-virtualize-merged-cells.md) | Virtualize very wide or tall merged cells, behind an opt-in `virtualized` option | 2024-10-03 | Accepted (reconstructed) |
| [0121](0121-column-stretching-as-plugin.md) | Move column stretching from Walkontable into a StretchColumns plugin | 2024-10-29 | Accepted (reconstructed) |
| [0122](0122-react-wrapper-with-functional-components.md) | Ship a new React wrapper package built on functional components next to the old one | 2024-10-30 | Accepted (reconstructed) |
| [0123](0123-docs-hosting-on-netlify.md) | Move documentation hosting from the OVH server to Netlify | 2024-11-18 | Accepted (reconstructed) |
| [0124](0124-css-variable-themes.md) | Build themes on CSS variables and add the main and horizon themes | 2024-12-03 | Accepted (reconstructed) |
| [0125](0125-root-wrapper-and-portal-dom-structure.md) | Wrap the grid in a root wrapper and render popups into a portal | 2025-05-09 | Accepted (reconstructed) |
| [0126](0126-angular-wrapper-for-angular-16.md) | Ship a new Angular wrapper for Angular 16 and later next to the old one | 2025-06-02 | Accepted (reconstructed) |
| [0127](0127-modifydata-uses-visual-indexes.md) | Pass visual row indexes to the modifyData hook | 2025-06-03 | Accepted (reconstructed) |
| [0128](0128-pnpm-replaces-npm-workspaces.md) | Replace npm workspaces with pnpm in the monorepo | 2025-07-01 | Accepted (reconstructed) |
| [0129](0129-client-side-pagination-plugin.md) | Add client-side row pagination as a plugin that leaves core data getters alone | 2025-07-29 | Accepted (reconstructed) |
| [0130](0130-initialstate-option.md) | Add an initialState option for settings that cannot be applied twice | 2025-08-13 | Accepted (reconstructed) |
| [0131](0131-dialog-plugin-as-shared-modal-system.md) | Add a Dialog plugin as the shared modal system for plugin UI | 2025-08-22 | Accepted (reconstructed) |
| [0132](0132-classic-modern-theme-deprecates-legacy-css.md) | Add a modern classic theme and deprecate the legacy stylesheet | 2025-09-03 | Accepted (reconstructed) |
| [0133](0133-lts-and-deprecation-policy.md) | Publish an LTS schedule and a deprecation policy | 2025-09-12 | Accepted (reconstructed) |
| [0134](0134-focus-scopes-for-plugin-ui.md) | Manage keyboard focus for plugin UI with focus scopes | 2025-10-20 | Accepted (reconstructed) |
| [0135](0135-npm-trusted-publishing-with-oidc.md) | Publish to npm with OIDC trusted publishing | 2025-10-29 | Accepted (reconstructed) |
| [0136](0136-editor-and-renderer-factories.md) | Add factory functions for defining editors and renderers | 2025-12-12 | Accepted (reconstructed) |
| [0137](0137-intl-formatting-options-and-intl-date-time-cell-types.md) | Format numbers, dates and times through the native Intl APIs, with new intl-date and intl-time cell types | 2026-01-30 | Accepted (reconstructed) |
| [0138](0138-theme-api-with-registerTheme-and-css-variables.md) | Provide a Theme API that builds themes from tokens and injects CSS variables per instance | 2026-02-10 | Accepted (reconstructed) |
| [0139](0139-remove-third-party-runtime-dependencies.md) | Remove core-js, DOMPurify, numbro, moment.js and Pikaday from the runtime dependencies | 2026-02-13 | Accepted (reconstructed) |
| [0140](0140-release-flow-in-github-actions-without-dist-in-git.md) | Run code freeze and release from GitHub Actions, and keep dist and languages out of git | 2026-02-20 | Accepted (reconstructed) |
| [0141](0141-ai-agent-development-setup-and-review-rules.md) | Configure AI coding agents in the repository: AGENTS.md, commands, MCP servers and review-bot rules | 2026-03-17 | Accepted (reconstructed) |
| [0142](0142-dataprovider-plugin-with-notification-errors.md) | Load and mutate rows on a server through a DataProvider plugin that reports errors with the Notification plugin | 2026-03-31 | Accepted (reconstructed) |
| [0143](0143-e2e-harness-isolation-flaky-retry-and-theme-derived-geometry.md) | Keep the Jasmine and Puppeteer E2E suite, and make it parallel, isolated and theme-agnostic | 2026-04-01 | Accepted (reconstructed) |
| [0144](0144-ci-performance-measurement-with-trace-scenarios.md) | Measure performance in CI with Playwright CDP traces, scenarios and a golden baseline | 2026-04-07 | Accepted (reconstructed) |
| [0145](0145-docs-move-from-vuepress-to-astro-starlight.md) | Build the documentation site with Astro Starlight instead of VuePress 1 | 2026-04-07 | Accepted (reconstructed) |
| [0146](0146-build-system-from-webpack-to-rspack.md) | Build with Rspack and SWC instead of webpack and Babel | 2026-04-17 | Accepted (reconstructed) |
| [0147](0147-docs-assistant-widget-and-endpoint-routing.md) | Add an AI assistant widget to the docs site, and route it through a same-origin proxy | 2026-04-17 | Accepted (reconstructed) |
| [0148](0148-three-layer-agent-knowledge-structure.md) | Split agent knowledge into three layers: scoped AGENTS.md, per-package .ai/ references, and skills | 2026-04-22 | Accepted (reconstructed) |
| [0149](0149-core-source-migrated-to-typescript.md) | Migrate the core source to TypeScript, generate the type declarations, and tighten strictness step by step | 2026-05-25 | Accepted (reconstructed) |
| [0150](0150-docs-hosting-on-cloudflare-pages-and-worker.md) | Host the documentation on Cloudflare Pages with a worker for routing and headers, and drop Netlify | 2026-05-27 | Accepted (reconstructed) |
| [0151](0151-walkontable-renders-directly-to-dom.md) | Render Walkontable directly to the DOM and remove the diffing renderer and node pool | 2026-06-25 | Accepted (reconstructed) |
| [0152](0152-walkontable-composition-root-and-geometry-reader.md) | Wire Walkontable through a dependency-injection composition root and route DOM geometry reads through a GeometryReader | 2026-07-03 | Accepted (reconstructed) |
| [0153](0153-walkontable-single-pass-layout-with-modifySinglePassLayout-hook.md) | Draw standard tables in one pass by predicting scrollbars, with a modifySinglePassLayout hook to opt out | 2026-07-08 | Accepted (reconstructed) |
| [0154](0154-stationary-dom-scroll-rendering-and-ban-on-has-selectors.md) | Keep scroll-time DOM nodes stationary and ban :has() selectors in theme CSS | 2026-07-13 | Accepted (reconstructed) |
| [0155](0155-dev-owned-test-enforcement-and-modular-pr-pipeline.md) | Enforce developer-owned tests in CI and split the PR pipeline into reusable workflows | 2026-07-22 | Accepted (reconstructed) |
| [0156](0156-develop-pipeline-chained-publish-and-path-aware-changelog-gate.md) | Chain the experimental npm publish to the develop pipeline and make the changelog gate path-aware | 2026-07-28 | Accepted (reconstructed) |
| [0157](0157-playwright-theme-by-bundle-matrix.md) | Playwright functional tests run on a six-leg theme-by-bundle matrix | 2026-08-13 | Accepted (reconstructed) |
| [0158](0158-entitlement-license-keys-vendored-reader.md) | License keys are entitlement keys read by a vendored reader, and a missing or invalid key blocks the grid | 2026-08-20 | Accepted (reconstructed) |
| [0159](0159-color-scheme-and-density-options.md) | `colorScheme` and `density` are per-instance options applied through a scope class | 2026-08-21 | Accepted (reconstructed) |
| [0160](0160-browser-floor-baseline-2024.md) | The browser floor is the Baseline 2024 set, with an ES2024 target | 2026-08-26 | Accepted (reconstructed) |
| [0161](0161-reg-suit-and-r2-replace-argos.md) | Visual regression tests use reg-suit and Cloudflare R2 instead of Argos | 2026-09-01 | Accepted (reconstructed) |
| [0162](0162-agent-knowledge-in-scoped-agents-md.md) | Agent knowledge lives in scoped AGENTS.md files and short skills | 2026-09-03 | Accepted (reconstructed) |
| [0163](0163-manual-qa-gate-tickbox-and-environment.md) | The manual-QA gate is a pull request tickbox plus an environment approval | 2026-09-03 | Accepted (reconstructed) |
| [0164](0164-test-weakening-and-presence-gates-block-in-ci.md) | Test weakening and presence gates are matcher-aware and block in CI | 2026-09-07 | Accepted (reconstructed) |
| [0165](0165-flake-ledger-and-expiring-quarantine.md) | Flaky Playwright specs go to an owned, expiring, capped quarantine, and a ledger tracks flakes | 2026-09-11 | Accepted (reconstructed) |
| [0166](0166-visual-differences-approved-through-environment.md) | Visual differences are approved through an environment, not a label | 2026-09-16 | Accepted (reconstructed) |
| [0167](0167-visual-tier-limited-to-pixels-with-golden-budget.md) | The visual tier is limited to pixel questions and has a golden budget | 2026-09-22 | Accepted (reconstructed) |
| [0168](0168-advisory-breaking-change-check.md) | The breaking-change check is advisory and covers only removed public names and changed defaults | 2026-09-29 | Accepted (reconstructed) |
| [0169](0169-axe-scan-in-warn-mode-with-committed-baseline.md) | Accessibility checks start with an axe scan in warn mode and a committed baseline, then go beyond axe | 2026-10-20 | Accepted (reconstructed) |
| [0170](0170-feature-manifest-and-generated-plugin-deps.md) | Features are declared in a manifest that generates plugin dependencies | 2026-11-02 | Accepted (reconstructed) |
| [0171](0171-license-capability-tokens-superseded-by-tiers.md) | License features are gated by capability tokens, which tiers replaced, and then one tier remained | 2026-11-03 | Superseded (reconstructed) |
| [0172](0172-a11y-findings-ledger-and-cluster-catalog.md) | Accessibility findings are tracked in a ledger with root-cause clusters, and the weekly audit goes red only on new findings | 2026-11-05 | Accepted (reconstructed) |
| [0173](0173-non-commercial-license-key-reads-as-invalid.md) | The non-commercial-and-evaluation key reads as invalid in 19.0 | 2026-11-05 | Accepted (reconstructed) |
| [0174](0174-release-candidates-cut-by-manual-dispatch.md) | Release candidates are cut by a manual run, not by every push | 2026-12-01 | Accepted (reconstructed) |
| [0175](0175-shared-ui-layer-replaces-nested-grid-popups.md) | A shared UI layer with a placement engine replaces nested-grid popups | 2026-12-03 | Accepted (reconstructed) |
| [0176](0176-migration-codemod-package.md) | A codemod package migrates user code between versions, with rules kept as data | 2026-12-07 | Accepted (reconstructed) |
| [0177](0177-codemod-rule-gate-for-breaking-prs.md) | A breaking pull request must carry a codemod rule or a stated reason | 2026-12-14 | Accepted (reconstructed) |
| [0178](0178-one-release-flow-for-current-line-and-lts-patches.md) | Patches of the current line and LTS use one release flow | 2026-12-15 | Accepted (reconstructed) |
