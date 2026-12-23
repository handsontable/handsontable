# 0004. License the plugin under MIT or GPL version 2

- Status: Superseded by [0010](0010-mit-only-license.md) (reconstructed from history)
- Date: 2011-10-08
- Evidence:
  - 1bc510c6e7 "add license text" (2011-10-08; header of `jquery.handsontable.js`)
  - e0aa6ae61a "license update" (2011-11-08; `index.html` changes from "MIT" to "Dual licensed under the MIT or GPL Version 2 licenses.")

## Context

For the first four and a half months the repository had no license text in the code. The demo page in the first commit listed the license as "MIT" in a section titled "License".

## Decision

Add a header to `jquery.handsontable.js` stating "Dual licensed under the MIT or GPL Version 2 licenses." and a copyright year and name. A month later, change the demo page to say the same instead of "MIT".

## How it works (as built then)

- The statement is a comment at the top of `jquery.handsontable.js`, followed by the project URL.
- There is no `LICENSE` file at this point. The statement appears only in the script header and the demo page.

## Alternatives considered

Not recorded in the history. The wording "Dual licensed under the MIT or GPL Version 2 licenses" is the same phrasing jQuery used for its own releases at that time. That is an inference from the wording. The commits do not say it was copied.

## Consequences

- The dual license lasted until 2012-05-22. 2d3a39b3c4 changed the header to MIT only (see the record on the MIT-only license).

## Open questions / not recorded

- Why the demo page said "MIT" first, and why the GPL option was added, are not recorded in the history.
