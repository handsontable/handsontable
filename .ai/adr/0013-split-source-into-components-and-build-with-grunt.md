# 0013. Split the source into components and build with Grunt

- Status: Accepted (reconstructed from history)
- Date: 2012-07-05
- Evidence:
  - 870ac27b43 "refactor: create colHeader extension" (2012-07-05)
  - 7bdcdfd97d "refactor: build with Grunt" (2012-07-06)
  - e53aa21923 "refactor: separate undoRedo, blockedRows, blockedCols into separate files" (2012-07-09)
  - 589c5d9ac4 "initial RemoveRow extension release" (2012-07-09)
  - f74f881387 "refactor: add intro.js/outro.js; move all the code into single unnamed function wrapper" (2012-10-01)
  - 6368ccebba "refactor: move table view to separate file (initial version)" (2012-10-20)
  - CHANGELOG: 0.5.0 ("now code is divided into components and built with Grunt")

## Context

From the first commit the library was one script file, `jquery.handsontable.js`, edited by hand (see the record on the single script file; this record replaces that one). By July 2012 the file held the core, the headers, undo and redo, and more. Features such as headers and undo and redo were being added as separate concerns.

## Decision

Keep the source as small files under `src/` and join them with a Grunt `concat` task into the one distributed file. Commit the built file next to the sources.

## How it works (as built then)

- 870ac27b43 and e53aa21923 move code out of the main file, one concern per file.
- 7bdcdfd97d adds `grunt.js`. The concat list is an ordered list of files. Order matters, because files share one scope.
- f74f881387 adds `intro.js` and `outro.js` so all files sit inside a single function wrapper and nothing leaks to the page.
- The list at the end of 2012 (950ed6b047) is: intro, core, tableView, helpers, fillHandle, undoRedo, selectionPoint, renderers, editors, cellTypes, pluginHooks, plugins/contextMenu, plugins/legacy, third-party autoresize, sheetclip, walkontable, outro.
- Files that are not part of the core are optional extensions in `extensions/`. 589c5d9ac4 adds the first one, for removing rows.

## Alternatives considered

Not recorded in the history. Inferred from the commits: the earlier single-file layout is the only other option that appears.

## Consequences

- Contributors edit `src/`. The built `jquery.handsontable.js` is still committed, so a change to a source file produces a diff in two places.
- Because the files share one scope, load order in the Grunt list is part of the design.
- Splitting the code made the later extension points possible: see the records on plugin hooks and the Walkontable engine.

## Open questions / not recorded

- Whether any other build tool was considered.
- Why the built file is committed. Inferred: the demo pages load it directly from the repository. This is not stated.
