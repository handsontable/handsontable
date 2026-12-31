# 0048. Drop jQuery as a core dependency and add an internal event manager

- Status: Accepted (reconstructed from history)
- Date: 2014-09-25
- Evidence:
  - c9ee568cc4 (2014-09-25; refs HOT-42; adds `src/eventManager.js`)
  - b58ee7339a, 19d32004fe "simplify eventManager", 6c1afd0ac2, f517cc2d51, 74ad8685d2
  - a45228d873, 33b4f6c4f5 (tests and demos use `new Handsontable()`)
  - 5e8fd0c534, 54f5081379 "shims for IE8" (2014-11-03)
  - 666b86176a "jqueryHandsontable as plugin and part of handsontable.js only if window.jQuery exists" (2014-11-04)
  - a7295130ef "Merged feature/HOT-42 + fixes" (2014-11-04)
  - ab71720a73 "0.12.0" (2014-11-27)
  - 4c828edc78 (README update, 2015-09-09)
  - First contained in tag 0.12.0

## Context

Handsontable started in 2011 as a jQuery plugin. The 0.11.4 README lists "IE 8–11 with jQuery 1.9+". The ticket HOT-42 started a branch to remove jQuery from the core.

## Decision

Write an `eventManager` in `src/eventManager.js` and use it for all DOM events. Keep the jQuery wrapper (`$.fn.handsontable`) as an optional plugin that is added only if `window.jQuery` exists. Use `new Handsontable(element, settings)` as the main entry point.

## How it works (as built then)

- Core code adds and removes listeners through the event manager, not through `$(...).on`.
- The jQuery plugin is bundled in `handsontable.js` but is created only when jQuery is on the page (666b86176a).
- File names lost the prefix: `jquery.handsontable.*` became `handsontable.*` in 0.12.0. `bower.json` main moved to `dist/handsontable.full.js`.
- Shims were added for IE8 during the work.
- The README support line moved from IE 8–11 (0.11.4) to IE 10+ (0.12.0), and later to IE 9+ (0.20.x).

## Alternatives considered

- Stay on jQuery. This was the state until September 2014. Not recorded as a rejected option.

## Consequences

- Users can load Handsontable without jQuery.
- Several tests and demos were rewritten to the constructor call.

## Open questions / not recorded

- The reasons for the removal. Not recorded in the history.
- The reasons for dropping and then restoring IE support levels. Not recorded in the history.
