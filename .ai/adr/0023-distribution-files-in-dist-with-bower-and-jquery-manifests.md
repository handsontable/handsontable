# 0023. Publish built files from `dist/` with Bower and jQuery registry manifests

- Status: Accepted (reconstructed from history)
- Date: 2013-02-17
- Evidence:
  - abd4c5c341 "add jQuery Plugins Registry manifest file" (2013-02-17; `handsontable.jquery.json`)
  - 460b9f442d "Handsontable 0.8.4" (2013-02-17)
  - b452fbb800 "move `jquery.handsontable.js` and `jquery.handsontable.css` to `dist/`" (2013-05-07)
  - 2855dd9879 "create Bower package definition" (2013-06-12; `bower.json`)
  - CHANGELOG 0.9.0-beta1: "move ... to `dist/`"
  - CHANGELOG 0.9.5: Bower package

## Context

Handsontable was a jQuery plugin built with Grunt. Before 2013-05 the built files sat next to the sources. The history does not show why the registry manifest came first.

## Decision

Ship the built files from a `dist/` directory and describe the package for two registries: the jQuery plugin registry (`handsontable.jquery.json`) and Bower (`bower.json`).

## How it works (as built then)

- `dist/jquery.handsontable.js` and `dist/jquery.handsontable.css` hold the core build.
- `dist/README.md` describes two distributions: the full one with all dependencies and the bare one with the core only.
- `bower.json` points `main` to `dist/jquery.handsontable.full.js` and the matching CSS.
- The release commits "Handsontable 0.x.y" include the rebuilt `dist/` files. Inferred from the commit titles and the diff of 460b9f442d.

## Alternatives considered

Not recorded in the history.

## Consequences

- Consumers get files without running Grunt.
- Every release commit carries generated files. Inferred from the layout.
- A third distribution, the Web Component in `dist_wc/`, was added in the same year (see the Web Component record).

## Open questions / not recorded

- Why Bower and the jQuery registry were chosen over other package channels. Not recorded in the history.
- Whether npm publishing existed in 2013. Not checked.
