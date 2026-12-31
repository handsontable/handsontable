# 0052. Write the source as ES6 modules and offer custom builds through hot-builder

- Status: Accepted (reconstructed from history)
- Date: 2015-01-28
- Evidence:
  - e85b8d8a01 "Added proof-of-concept code modularization (es6 to es5). #2072" (2015-01-28; adds load-grunt-tasks, browserify, es6ify)
  - 17b6d92340 "Next iteration of Modularization. #2072" (2015-02-09; adds `src/plugins.js` and `BasePlugin`)
  - d5e4ecd08b "Added hot-builder, new CLI tool for building custom HOT package" (2015-02-16; adds `bin/hot-builder`, `bin/lib/*`)
  - 0c1bb03db0, 89f678333f, 3dbd9d8b33 "Added modularization by hot-builder. #2072" (2015-04-10), 5e460f47a1 (merge)
  - 64f4a79b3e "Update grunt-hot-builder to 0.1.4" (2015-05-25)
  - e72e052e89 (2015-11-03; npm dependencies and license injection, #2950)
  - 579f0dc8c4 and 667c33324d (hot-builder integrity work)
  - Issue #2072 "Plugin modularity"
  - First contained in tag 0.15.0-beta1

## Context

Issue #2072 (January 2015, target Q1 2015) lists what users wanted: plugins in separate repositories, separate script tags, builds from a GUI or a CLI, and a dependency tree between plugins. It names candidate bases: ES6 modules through Traceur, 6to5, or TypeScript; npm with browserify; bower with bowcat; and webpack.

## Decision

Convert the source to ES6 modules, transpile with es6ify through browserify, and ship `hot-builder`, a CLI that builds a package with only the chosen plugins.

## How it works (as built then)

- Sources use `import ... from './../../dom.js'`. `src/browser.js` is the entry that sets `window.Handsontable`.
- `hot-builder` is a devDependency: `^0.2.2` at 0.15.0 and `^0.4.0` at 0.20.2. The transpiler constant is `ES6_TRANSPILER = 'es6ify'`.
- The `dist/` folder stays committed. The full build is still published.

## Alternatives considered

- The issue lists Traceur, 6to5, TypeScript, bowcat, and webpack. The history shows browserify with es6ify was chosen. The reason is not recorded.

## Consequences

- Plugins can move one by one to ES6 (see the plugin class record).
- A second toolchain (hot-builder) had to be kept in step with the Grunt build.
- Later periods replaced this stack. Not part of this record.

## Open questions / not recorded

- Why browserify and es6ify were chosen over the other options in #2072. Not recorded in the history.
- Whether the plugin-per-repository goal was met. Not recorded in the history.
