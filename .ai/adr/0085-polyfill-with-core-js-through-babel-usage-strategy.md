# 0085. Polyfill with core-js injected by Babel's usage strategy, and build with webpack 4

- Status: Accepted (reconstructed from history)
- Date: 2019-03-28
- Evidence:
  - 67f181b7f0 "Update Babel to version 7.x (#5584)" (2018-11-19)
  - 6d73009f91 "Add core-js to prod dependencies (#5908)" (2019-03-28)
  - 1f68e76cc6 "Upgrade to webpack@4 (#5912)" (2019-03-28)
  - f6de65726b "Add 3 proposals to babel config (#6335)" (2020-01-15)
  - #5908, #5912, issues #5888 and #5790
  - Release notes 7.4.0: "Extended the Babel config with the possibility to use private methods, optional chaining and nullish coalescing operator."

## Context

After the move to Babel 7 (November 2018) the build used `@babel/polyfill` imported by hand in the entry files (`src/index.js`, `src/3rdparty/walkontable/src/index.js`, `test/e2e/index.js`). Pull request #5912 gives a separate reason for the webpack change: "To resolve problems with vulnerabilities with `optimize-css-assets-webpack-plugin` and `css-loader` we have to upgrade webpack."

## Decision

Add `core-js` 3 to the production dependencies and let Babel (`@babel/preset-env`) choose the polyfills it needs with the `usage` strategy, driven by the minimum browser support in `babel.config.js`. Remove the explicit polyfill imports. Upgrade to webpack 4 in the same week, replacing `ExtractTextPlugin` with `MiniCssExtractPlugin`.

## How it works (as built then)

- `babel.config.js` gains about 40 lines of `useBuiltIns: 'usage'` configuration; `core-js` appears under `dependencies` in `package.json`; the explicit imports are deleted from the three entry files.
- The pull request tested the result with webpack 3, TypeScript with webpack 4, and the React, Vue, and Angular wrappers (including an Angular CLI build with AOT and `--prod`) in the newest Chrome, Firefox, and Safari and in IE9.
- Bundle size: the pull request reports `.full.js` files smaller by about 100 kB after the webpack 4 upgrade and minified files about 14 kB larger. The webpack 4 pull request compares `handsontable.js` at 2.47 MB (7.0.0) with 2.36 MiB.
- `numbro` is pinned to 2.1.1 because of problems with the minifier (`TerserPlugin`), described in issue #5790.
- In January 2020 `f6de65726b` adds three Babel proposals (private methods, optional chaining, nullish coalescing) to the config.

## Alternatives considered

Not recorded in the history beyond the previous approach (importing the whole `@babel/polyfill`). The size numbers in the pull request show why the usage strategy was acceptable, but the history does not say that size was the reason.

## Consequences

- Applications that bundle `handsontable` through their own toolchain receive `core-js` as a dependency.
- Source code may use newer syntax as long as Babel and the browser targets allow it.
- IE9 is still tested in 2019; the deprecation of IE support is a later decision (see the record on deprecations in 8.0.0).

## Open questions / not recorded

- The exact browser list in the 2019 `babel.config.js` targets; the pull request says "our minimal browser support" without listing it.
