# 0068. The build moves from Traceur and hot-builder to Babel, webpack, and ESLint

- Status: Accepted (reconstructed from history)
- Date: 2017-02-27
- Evidence: 72ddbb946e "WIP. #4070" (2017-02-27); 2f3197e5e2 "WIP: initial changes. #4070" (2017-03-01); 226ce27d59 "Added tests for walkontable and removed jscs and jslint in favor of eslint. #4070" (2017-03-07); 0f129461e6 "Added comments to the config files describing roles of specified environments. #4070" (2017-03-07); e3da92902a "Added syntax checking about using import/require expressions (which is forbidden) in e2e test. #4070" (2017-03-21); 3c22b59f54 "Increased minimal node version to 6. #4070" (2017-04-04); d1028336a7 "Moved babel-plugin-forbidden-import to separate repository. #4070" (2017-04-04); 6a9f71713d "Removed webpack node polyfill from generated bundles. #4070" (2017-04-12); 0377d90521 "Updated eslint to v4 and added new rules. #4366" (2017-07-04); 7b2138804f "Changed testing branch of the hot-builder project. #4372" (2017-07-06); issue #4070; GitHub release 0.32.0 (the changelog CHANGELOG.md points to)

## Context

- This replaces the 2016 build (Grunt tasks from `hot-builder`, Traceur, and a committed `dist/`). See the record on the npm entry point.
- Issue #4070 says the project was modularized with Traceur two years earlier. Traceur was chosen after tests of transpile time and size. The modules were bundled by a tool called `hot-builder`.
- The issue lists goals: remove the `hot-builder` dependency, which it calls hard to maintain; use Babel, "the most popular transpiler"; allow ES6 in tests; compare bundle size, transpile time, and performance.

## Decision

- Source is transpiled by Babel and bundled by webpack.
- JSHint and JSCS are replaced by ESLint.
- `Gruntfile.js` is removed from the build path. npm scripts (`build:commonjs`, `build:es`, `build:umd`, `build:umd.min`) run the build.
- The package exposes three outputs: `main: commonjs/index.js`, `module: es/index.js`, and `browser: dist/handsontable.js`.

## How it works (as built then)

- 72ddbb946e adds `.babelrc` and the `.config/*` webpack files and deletes the old Gruntfile.
- The issue comments describe staged merges "part1" to "part4": remove the `plugins/` directory, include the jQuery wrapper and `bootstrap.css` in the source, add a dot reporter and watch tasks, fix the PhantomJS exit code, and drop webpack's Node polyfills.
- The Node minimum becomes 6 (3c22b59f54).
- A custom Babel plugin that forbids `import` and `require` in e2e test files (e3da92902a) moved to its own repository (d1028336a7).
- 0.32.0 (2017-05-31) lists the breaking effects: Bootstrap CSS merged into the default CSS, the `/plugins` directory deleted, globals regrouped under `Handsontable.validators`, `.renderers`, `.cellTypes`, `.plugins`, `.dom`, and `.EventManager`, and some internals no longer exposed.
- `hot-builder` stays as a separate project. A test branch of it is triggered from CI (7b2138804f, #4372).
- ESLint was upgraded to version 4 with new rules in July 2017 (0377d90521, #4366).

## Alternatives considered

- Keep Traceur and `hot-builder`. The issue rejects this because of maintenance cost.
- Other bundlers. Not recorded in the history.

## Consequences

- The 2016 UMD-only layout ends. ES module consumers get `es/`, and CommonJS consumers get `commonjs/`.
- The test runner layout changed with this build (see the record on the test strategy).
- Global names moved, so code that used old globals had to be updated at 0.32.0.
- Later build changes (webpack and Babel upgrades) belong to other periods.

## Open questions / not recorded

- The measured comparison of bundle size and transpile time that #4070 asked for.
- Why webpack was chosen over other bundlers.
- The rule set that ESLint replaced from JSHint and JSCS.
