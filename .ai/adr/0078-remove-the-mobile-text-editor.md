# 0078. Remove the mobile text editor and use the regular text editor on touch devices

- Status: Accepted (reconstructed from history)
- Date: 2018-03-07
- Evidence:
  - 2c6e00f395 "Removed mobile editor #4911 (#4914)" (2018-03-07)
  - 434019f5f6 "Tests for mobile (#4885)" (2018-03-02)
  - #4914 "Removed mobile editor #4911"
  - #4911 "Remove the mobile editor"
  - Release notes 2.0.0 (first tag containing the commit)

## Context

Issue #4911 says: "Mobile editor which was introduced with Handsontable `1.12.0` will be removed." It gives no reason. Pull request #4914 says only: "The mobile editor should be totally removed." A few days earlier, `434019f5f6` added a separate test run for mobile (`test:mobile.dump`, `test/e2e/mobile/`), so touch behavior was under test at the time.

## Decision

Delete `MobileTextEditor` and make `textType` use the regular `TextEditor` on all devices. Pull request #4914 is marked as a breaking change.

## How it works (as built then)

- `src/editors/mobileTextEditor.js` (329 lines) is deleted. The registration in `src/editors/index.js` and the e2e specs that listed it (`baseEditor.spec.js`, `index.spec.js`, `publicAPI.spec.js`) are updated.
- `src/cellTypes/textType.js` no longer picks the mobile editor.
- The pull request says it was checked "on iPad with cells containing more data and set/unset `colWidth`". Touch selection handles stayed (separate fixes on 2018-03-20: `593a543aa9`, `c277cf52bf`).

## Alternatives considered

Not recorded in the history.

## Consequences

- Applications that selected the mobile editor by name lost it. The 2.0.0 release notes do not list this removal under breaking changes; they list the Search and Custom Borders rewrites. The history does not show why it was omitted.
- Mobile support continued through the regular editor and the mobile test suite; later mobile fixes (for example `cf661570cb`, 2020-02-13, "Fix dbl click events on mobile devices") assume this.

## Open questions / not recorded

- The reason for removal.
- Whether users of the mobile editor were given a migration path.
