# 0061. The npm package ships the prebuilt UMD bundle as its entry point

- Status: Superseded by [0068](0068-build-moves-to-babel-webpack-and-eslint.md) (reconstructed from history)
- Date: 2016-03-11
- Evidence: baffae25a2 "Support for NPM. #2980" (2016-03-11); ea0312648b "Add .npmignore file. #2980" (2016-03-14); 137b7c82f9 "Upgrade hot-builder to 0.5.0" (2016-03-21); c90a6c3632 "Add tests for handsontable standalone file and full min. #2980" (2016-03-21); issue #2980

## Context

- Before this change the package was built with Grunt tasks from the `hot-builder` tool (`build`, `build-dev`, `build-custom`), with `builderDependencies` listed in `package.json`.
- Issue #2980 reports that a user could not use the package with browserify. A maintainer answered that npm support was on the to-do list.
- The package had a `"browser": "./src/browser.js"` field that pointed at source files.

## Decision

- The npm package points at the prebuilt, committed bundle: `"main": "./dist/handsontable.js"`.
- The `browser` field is removed.
- `src/browser.js` exports the global: it gains `module.exports = Handsontable`.

## How it works (as built then)

- `require('handsontable')` loads `dist/handsontable.js`, which is the same file used by script-tag users.
- `.npmignore` (added 2016-03-14) controls which repository files are published.
- `hot-builder` 0.5.0 is the build tool for that bundle (2016-03-21).
- Tests were added for the standalone file and for the full minified file, so both bundles are loaded in a CommonJS-style check.
- Inferred from the code: the repository stayed a script-tag-first project, and npm was treated as another way to deliver the same bundle.

## Alternatives considered

- Pointing `main` at source modules. Not recorded in the history. The source at that time was transpiled by the builder, so it could not be loaded directly. This is inferred from the build setup, not stated.

## Consequences

- Consumers get one pre-bundled file and cannot tree-shake or pick ES modules.
- Dependencies such as Pikaday, Moment, and Numbro stay outside the bundle. The full bundle includes them.
- The Babel migration in 2017 (#4070) replaced this layout with `main: commonjs/index.js`, `module: es/index.js`, and `browser: dist/handsontable.js`.

## Open questions / not recorded

- Why the bundle was committed to the repository instead of being built at publish time.
- Whether browserify users confirmed the fix on #2980.
- Scope note: later releases changed the files in `dist/`. Only the entry point decision is recorded here.
- Which release first carried this change is not checked here.
