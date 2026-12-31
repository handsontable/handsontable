# 0097. The core is split into entry points so applications import only what they use

- Status: Accepted (reconstructed from history)
- Date: 2021-01-20
- Evidence:
  - 7730d1086b "The first part of changes to prepare new modularization approach (#7403)" (2021-01-20)
  - f8082e5b92 "Mark the CSS files as importable (#7485)" (2021-01-21)
  - 850c40ded5 "Mark CSS files as non side-effect modules (#7518)" (2021-02-09)
  - 9368c30213 "Add custom ESLint rule for restricted module (#7506)" (2021-02-09)
  - #7403, issue #7402
  - CHANGELOG 8.3.0: entry for the modularization changes

## Context

The package exported one bundle that contained every plugin, cell type, editor, renderer, validator, and language. Applications could not drop what they did not use.
Issue #7402 describes the goal as modular imports with tree-shaking support.

## Decision

Publish additional entry points in the same package:

- `handsontable/base` – the core without plugins and cell types (the PR reports about half the size of the full build).
- `handsontable/plugins`, `cellTypes`, `editors`, `renderers`, `validators` – groups of modules.
- Per-module paths for environments without tree-shaking.

The default `handsontable` entry still registers everything, so existing code works.

## How it works (as built then)

- `src/base.js` is the new entry. `src/index.js` imports it and registers all modules.
- Plugins register in a fixed order from a hardcoded priority list, because plugin order affects behavior.
- Two Babel plugins (`add-import-extension.js`, `add-language-registration.js`) rewrite imports in the built output.
- `scripts/prepare-package-for-publish.js` shapes the published package.
- `lib/` moved to `src/3rdparty/`.
- CSS files are marked importable and free of side effects, so bundlers keep or drop them correctly.
- An ESLint rule restricts imports of internal modules.

## Alternatives considered

Not recorded in the history.

## Consequences

- Wrappers later depend on `handsontable/base` and a registry (see the record on `registerAll*` and split type definitions, 2021-11-04).
- The fixed plugin order is a hidden contract. Inferred from the code: a new plugin must be placed in that list by hand.
- Types had to be split to match (done in 11.0.0).

## Open questions / not recorded

- The measured size savings beyond the one figure in the PR. Not recorded in the history.
