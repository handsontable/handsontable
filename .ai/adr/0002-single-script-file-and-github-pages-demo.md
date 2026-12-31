# 0002. Ship the plugin as one hand-edited script file, with the demo page on GitHub Pages

- Status: Superseded by [0013](0013-split-source-into-components-and-build-with-grunt.md) (reconstructed from history)
- Date: 2011-05-24
- Evidence:
  - 46b9c29ff0 "initial commit just not to loose the code. not usable yet" (2011-05-24; `handsontable.js`, `index.html`, `lib/jquery.min.js`)
  - 37d342dd81 "filename change" (2011-05-25; `handsontable.js` becomes `jquery.handsontable.js`)
  - a96afeb181 "move CSS to separate file" (2011-10-07)
  - f657810fa7 "github generated gh-pages branch" (2011-06-15; adds `index.html` on the `gh-pages` branch)
  - ab8542df74 "Add configuration options" (2012-05-21; README becomes the option reference)

## Context

The first commit contains the plugin, one demo page, and a copy of jQuery in `lib/`. There is no package manifest and no build step.

## Decision

Distribute the plugin as a single script file, `jquery.handsontable.js`, which is edited by hand. Rename it after the jQuery plugin naming convention on the second day. Add a stylesheet file, `jquery.handsontable.css`, from 2011-10-07. Publish the demo and documentation as a GitHub Pages site, and use `README.md` as the option and method reference.

## How it works (as built then)

- Users include jQuery, `jquery.handsontable.js`, and the CSS file with `<script>` and `<link>` tags. Optional libraries sit next to them in `lib/` (see the record on optional third-party libraries).
- `index.html` is the demo and the documentation. After 2011-06-15 it is served from the `gh-pages` branch, and the history shows merges between `master` and `gh-pages`.
- The README table of options (added 2012-05-21) is the only API reference in this period.

## Alternatives considered

Not recorded in the history.

## Consequences

- Hand-editing one file grew to about 2,700 lines by July 2012. 7bdcdfd97d (2012-07-06, "refactor: build with Grunt") split the source into `src/` and generated the single file (see the record on source components and Grunt).
- The single-file, committed-build shape stayed: `jquery.handsontable.js` is still a committed artifact at the end of 2012.

## Open questions / not recorded

- Whether the team considered publishing to a package registry. The history of this period contains a `package.json` only from 2012-11-07, and it lists development dependencies only.
