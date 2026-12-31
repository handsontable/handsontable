# 0005. Support Internet Explorer 7 to 9 with targeted workarounds, and keep it as a release requirement

- Status: Accepted (reconstructed from history)
- Date: 2012-04-17
- Evidence:
  - 9ff1d85224 "IE6 basic compatibility for index.html and CSS" (2012-04-17)
  - 7a4ce23994 "position textarea in IE7" (2012-04-18)
  - 509934dfd7 "bugfix: no CSS3 in IE8-; rename minWidthProblemFix to minWidthFix; fillHandle did not appear" (2012-07-11)
  - d8023194d0 "make Border work without z-index becaue it has bug in IE7" (2012-05-21)
  - 334a056e99 "docs: add info about browser compatibility" (2012-07-14)
  - d4dea7eac3 "experimental support for touch devices" (2011-11-17)
  - a6927c0419 "docs: say about required jQuery version and supported browsers" (2012-07-14; README: "Requires jQuery 1.7+. Runs in IE7, IE8, IE9, Firefox, Chrome, Safari and Opera.")
  - 8bf5a9a8a0 "add info about IE support" (2012-12-11; CHANGELOG 0.8.0-beta1: "this version does not work in IE7-8 (but will work in final 0.8.0)")
  - CHANGELOG 0.8.0-beta2: "now works in IE8, still not yet in IE7"; 0.8.0-beta3: "now works in IE7"

## Context

By April 2012 the grid was an HTML table with an absolutely positioned textarea and border elements. Old Internet Explorer versions lay out such elements differently, and several bug fixes in the history are about IE only (positioning, minimum width of cells, window scroll jumps, missing `z-index` support).

## Decision

Treat IE7, IE8, and IE9 as supported browsers and fix IE-specific problems with browser sniffing, separate CSS rules, and helper elements. Do not use CSS3 in styles that must render in IE8 and earlier. Keep the support statement in the README. The first commit in this series aimed at IE6 for the demo page, and the README statement of 2012-07-14 starts at IE7.

## How it works (as built then)

- `jquery.handsontable.js` detects old IE through `$.browser.msie` and the version number. 509934dfd7 changed the test for the minimum-width problem from "version 7 or 6" to "version up to 7" and renamed the helper to `minWidthFix`.
- `index.html` loads a JSON library only for old IE (`json3.min.js`, later `json2.min.js`); the comment in the page says it is needed by the demo and not by the plugin.
- Rendering code avoided `z-index` on borders in IE7 (d8023194d0 "make Border work without z-index becaue it has bug in IE7").
- During the Walkontable rewrite (see that record), the beta changelogs list IE7 and IE8 as broken, then fixed again by beta3. The final 0.8.0 target was IE7 and later.

## Alternatives considered

Not recorded in the history. The demo page of 2012-07-14 also states "Not compatible with iOS and Android. Can you help with that?" in the demo page (334a056e99). That shows touch devices were known as unsupported. An earlier experiment, d4dea7eac3, added touch device support.

## Consequences

- Old-IE branches sit throughout the core and the CSS.
- The sniffing depends on `$.browser`. The history of this period does not show how that was handled later.

## Open questions / not recorded

- Why IE6 was dropped as a target between April and July 2012 is not recorded.
- Whether a browser test matrix existed. The test records show only Jasmine specs run by hand in a browser page (see the record on Jasmine specs).
