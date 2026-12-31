# 0028. Vendor Walkontable as source files and build it with the core

- Status: Accepted (reconstructed from history)
- Date: 2013-03-26
- Evidence:
  - 78ade95622 "rebuild walkontable from upstream" (2013-03-18)
  - fcdff70185 "checkout walkontable (178d87b7b8ff50f543bd5704d58217604c58da28) to a subdir" (2013-03-26)
  - f9501df6f0 "build Walkontable from source files" (2013-03-26)
  - 032dbc2277 "integrate Walkontable in Handsontable build process; create new tasks `grunt test:handsontable` and `grunt test:walkontable`" (2013-03-26)
  - 5fc3167272 "refactor: move legacy $.browser support from Handsontable to Walkontable" (2013-03-26)
  - 729409a14a "Handsontable 0.8.17" (2013-03-31)

## Context

Walkontable is the rendering and virtualization engine used by Handsontable. Until March 2013 the repository held one built file, `src/3rdparty/walkontable.js` (2708 lines), refreshed with commits such as 78ade95622 "rebuild walkontable from upstream". The repository has no `.gitmodules`.

## Decision

Check Walkontable's source files into `src/3rdparty/walkontable/` at a named upstream commit and have the Handsontable Grunt build assemble them.

## How it works (as built then)

- Sources in `src/3rdparty/walkontable/src/`: `core.js`, `table.js`, `scroll.js`, `scrollbar.js`, `selection.js`, `settings.js`, `border.js`, `dom.js`, `event.js`, `wheel.js`, `polyfill.js`.
- Third-party code in `src/3rdparty/walkontable/3rdparty/`: `dragdealer.js`, `jquery.mousewheel.js`, `jquery.browser.js`.
- Walkontable keeps its own Jasmine specs. `grunt test:walkontable` runs them (032dbc2277).
- The checkout commit records the upstream hash in its subject.

## Alternatives considered

Not recorded in the history. The commits show a git submodule was not used.

## Consequences

- Changes to Walkontable can be made in the Handsontable repository and tested in one build. Inferred from the build integration.
- Most 2013 rendering records (strategies, native scrollbars, fixed rows) describe code in this directory.

## Open questions / not recorded

- Why the team changed from a built file to sources. Not recorded in the history.
- How changes flowed back to the upstream Walkontable repository. Not recorded in the history.
