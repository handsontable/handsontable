# 0146. Build with Rspack and SWC instead of webpack and Babel

- Status: Accepted (reconstructed from history)
- Date: 2026-04-17
- Evidence:
  - cff3eba153 "DEV-1418 Migrate build system from webpack to rspack" (2026-04-17)
  - 18e73ccca1 "TypeScript initial conversion" (2026-05-25; extends `swc-transpile.mjs` to `.ts`)
  - 6476f2db8c "DEV-1630: Unify handsontable/scripts into a single dispatcher with tasks.json" (2026-05-12)
  - #12368, #12011, #12511

## Context

The `handsontable` package built its bundles (UMD, themes, languages, Walkontable, E2E bundles) with webpack and `babel-loader`. CJS and ES outputs came from the Babel CLI.

## Decision

Move all 14 build configurations to Rspack, the Rust-based bundler, with `builtin:swc-loader` in place of `babel-loader`. Keep the Babel CLI for the CommonJS and ES transpilation at first.

## How it works (as built then)

- The commit changes `.config/*.js` only; the commit message says there are no changes in `src/`.
- Minified bundles are 17 to 23 percent smaller than the webpack and Terser output (commit message).
- `scripts/parallel-build.mjs` runs build steps concurrently along the dependency graph. The commit message gives about 14 s for the old sequential build and about 4.5 s for the parallel one. The sequential pipeline remains as `build:sequential`.
- Shared license-banner code was extracted to `.config/helper/license.js`. The banner is applied only to Handsontable's own output files after it was found to prefix vendor files.
- About five weeks later the TypeScript migration replaced the Babel CLI step with `scripts/swc-transpile.mjs`, which transpiles `.ts` and `.tsx` too (#12011).

## Alternatives considered

- Not recorded in the history. The commit gives faster builds as the stated aim.

## Consequences

- Bundles, the language files and the E2E bundles share one bundler.
- The migration surfaced a hidden dependency: a CSS outline on `.htFocusCatcher` that Chrome applied once the element became a `div` (fix in the same PR).

## Open questions / not recorded

- Whether other bundlers were measured. Not recorded in the history.
