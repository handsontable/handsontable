# 0062. Numbro replaces Numeral as the number formatting library

- Status: Accepted (reconstructed from history)
- Date: 2016-06-21
- Evidence: 1d193b31ff "Replace Numeral into Numbro as a main library for numbers formatting. #3487" (2016-06-21); 4a973fa753 (2016-06-22, docs); 1406f63c30 (2016-06-24, demos and bower); 0dc093258e "Remove numeralJS. #3620" (2016-06-29); d11d40c51f (2016-06-29); bac97a7757 "Prevent adding languages.js module into build package (full.js). #3620" (2016-06-30); issues #3487, #3620; GitHub release 0.26.0 (the changelog CHANGELOG.md points to)

## Context

- The numeric cell type, the numeric renderer, and the numeric editor formatted values with Numeral.js.
- Issue #3487 asked for a change. The request says Numeral is unmaintained and limited, for example it cannot make decimals optional.
- Another comment on the issue suggested the Google Closure `numberformat.js` library.

## Decision

- Handsontable uses Numbro instead of Numeral for number formatting.
- Numeral is removed from the build in a follow-up (#3620).

## How it works (as built then)

- 1d193b31ff changes `numericEditor.js`, `numericRenderer.js`, `core.js`, `src/browser.js`, `Gruntfile.js`, `package.json`, and the numeric editor spec. Docs, demos, and the bower file follow over the next days.
- Numeral language files are no longer part of the package. Numbro's `languages.js` is excluded from `handsontable.full.js` and is shipped separately as `dist/numbro/languages.js` (#3620, `hot-builder` ^0.5.2).
- The team replied on #3487 on 2016-06-21 that custom changes made earlier to Numeral did not exist in Numbro. It said it would open pull requests to Numbro (numbro issues #182 and #183 are named in the comment) and add workarounds on the Handsontable side where needed.
- The 0.26.0 release lists the switch as a breaking change: "Changed one of our core dependencies" to Numbro.

## Alternatives considered

- Keep Numeral. Not chosen, because it was reported as unmaintained (issue text).
- Google Closure `numberformat.js`. Suggested in a comment on #3487. No reply recorded in the history.

## Consequences

- Format strings and culture data follow Numbro, so users who relied on Numeral behavior may see differences. Which differences is not recorded.
- The bundle layout gained a separate languages file for numbers.
- In 2017 the `format` and `language` settings were reorganized under `numericFormat` (see that record).

## Open questions / not recorded

- Whether the upstream pull requests were merged.
- Bundle size before and after.
