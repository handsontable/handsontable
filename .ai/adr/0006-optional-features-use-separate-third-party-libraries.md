# 0006. Build optional features on separate third-party libraries that pages include only when they use the feature

- Status: Accepted (reconstructed from history)
- Date: 2012-04-26
- Evidence:
  - d70669022f "add autosuggest feature" (2012-04-26; adds `lib/bootstrap-typeahead.js`; the demo page says "To keep this plugin lightweight, autocomplete feature relies on bootstrap-typeahead")
  - 7fbb283675 "feature: use jQuery.fn.autoresize for edit field expansion (optional) - jquery.autoresize.js comes from fork https://github.com/warpech/jQuery.fn.autoResize" (2012-05-18)
  - eb7e0b1649 "feature: context menu to add rows/columns" (2012-05-25; `lib/jQuery-contextMenu/`, README: "jquery.contextMenu.js - is required only if you need the context menu feature")
  - aaaff1cdb8 "cosmetic: simplify documentation and license" (2012-05-21; script tags in `index.html` annotated "only if you need the autocomplete feature")
  - 837f11f751 "cleanup typeahead hacks from core.js; bootstrap-typeahead.js is hacked a lot and far from original file. It will evolve towards Handsontable plugin" (2012-08-02)
  - c1e994bca1 "build: use grunt to build full distribution that includes dependencies" (2012-11-12)

## Context

The core was a single plugin file. In April and May 2012 three features arrived that need substantial UI code: autocomplete suggestions, an auto-growing edit field, and a right-click menu.

## Decision

Do not write these features from scratch. Add them on top of existing libraries, each in its own file under `lib/`, and make each library optional. A page that does not use autocomplete, the context menu, or auto-resize does not load the library, and the core guards its use of the library (shown in the code for auto-resize). Autocomplete uses the Bootstrap typeahead script, the context menu uses jQuery-contextMenu (with `jquery.ui.position.js`), and edit field growth uses a fork of jQuery autoResize.

## How it works (as built then)

- The README at the time lists each library next to the feature that requires it. The `index.html` script tags are annotated "only if you need ...".
- The core guards each use. Example from 7fbb283675: the code runs `priv.editProxy.autoResize(...)` only `if (priv.editProxy.autoResize)`.
- The libraries were modified in the repository. 837f11f751 says the typeahead file "is hacked a lot and far from original file", and moves the hacks out of `core.js`. cb78ecee14 (2012-04-27, "temporary custom fix (see https://github.com/twitter/bootstrap/issues/2954)") shows an earlier local patch for a Bootstrap issue.
- On 2012-11-12, c1e994bca1 added a "full" build, `dist/jquery.handsontable.full.js`, that concatenates the plugin with the typeahead and contextMenu scripts (see the record on version stamping and the dist build). Pages could then load one file.

## Alternatives considered

- Writing the features inside the core. The stated reason against it, from the demo page: to keep the plugin lightweight. Nothing further is recorded.
- 837f11f751 states an intention to turn the typeahead copy into a Handsontable plugin. The history of this period shows that autocomplete moved to its own editor and renderer (see the record on cell types) but keeps using the typeahead copy.

## Consequences

- The libraries bring their own CSS. One conflict is recorded: 237e9630bd, "bugfix: class name "hidden" was conflicting with bootstrap-responsive.css…" (2012-06-06).
- Inferred from 837f11f751: a heavily modified copy cannot be replaced by an upstream release without redoing the patches.
- Dropping the `jquery.ui.position.js` file from the full bundle (2012-12-15, 607f3cc96d) rests on a comment in `demo/contextmenu.html` that it has "no effect". The history does not show a test of that claim beyond the demo.

## Open questions / not recorded

- Why these specific libraries were chosen over alternatives is not recorded.
- Licenses of the vendored copies are not discussed in the commits.
