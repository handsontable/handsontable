# 0014. Global `Handsontable` namespace, strict mode, and jQuery noConflict support

- Status: Accepted (reconstructed from history)
- Date: 2012-08-06
- Evidence:
  - 20ffe5098e "refactor: change namespace to 'Handsontable', because 'handsontable' was too easy to overwrite (issue #101, #104); use strict mode for all plugin…" (2012-08-06)
  - 4f49574a19 "bugfix: allow to run in jQuery noConflict mode (issue #108 ?)" (2012-08-06)
  - 26d41a60c6 "refactor: move "use strict" declaration inside function calls to increase compatibility (as Mozilla suggests)" (2012-08-07)
  - f74f881387 "refactor: add intro.js/outro.js; move all the code into single unnamed function wrapper" (2012-10-01)
  - Issues: #101, #104, #108 (handsontable/handsontable)

## Context

The library kept its helpers and classes on one global object, written in lower case as `handsontable`. Issues #101 and #104 report that the name collided with other code on a page. One of them shows the error `window.handsontable.isPrintableChar is not a function`. The commit message gives the reason in its own words: the name "was too easy to overwrite".

## Decision

Rename the global object to `Handsontable`. Turn on strict mode for the plugin code. Make the library work when a page calls `jQuery.noConflict()`.

## How it works (as built then)

- The diff of 20ffe5098e replaces `var handsontable = {}` with `var Handsontable = {…}` in the source files, the built file, and the bundled extension.
- The diff of 4f49574a19 wraps the RemoveRow extension in `(function ($) { … })`. Inferred: the wrapper receives jQuery as `$`, so the code does not depend on the page's global `$`.
- 26d41a60c6 puts `"use strict"` inside each function instead of at the top of the file. The message says this is for compatibility, "as Mozilla suggests". Inferred: a file-level directive would also apply to other scripts when files are concatenated.
- On 2012-10-01 f74f881387 wraps the whole build in one unnamed function. Only the public objects stay global.

## Alternatives considered

Not recorded in the history. Only the rename appears in the commit.

## Consequences

- Code that used `handsontable` on the global object had to change. The 0.5.0 CHANGELOG entry says the namespace "was changed from `handsontable` to `Handsontable` to avoid var name conflicts that people were having by accident". Whether the old name was kept as an alias is not verified.
- Later records build on the capital-H object: the cell types, the plugin hooks, and the Walkontable integration all attach to `Handsontable`.
- The function wrapper reduced the number of names exposed to the page.

## Open questions / not recorded

- Whether the old name was kept as an alias.
- Why the plugin code, and not the whole file, got strict mode first.
