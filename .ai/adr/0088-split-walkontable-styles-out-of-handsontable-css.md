# 0088. Keep Walkontable's styles in walkontable.css and test Walkontable with them

- Status: Accepted (reconstructed from history)
- Date: 2019-10-29
- Evidence:
  - 9113f3d31f "Move common stylesheets from `handsontable.css` to `walkontable…` (#6378)" (2019-10-29)
  - ad92de095a "Add CSS linter (stylelint) (#6388)" (2019-10-29)
  - #6378
  - First tagged in 8.0.0-beta.1

## Context

Pull request #6378 explains. Walkontable "had a separate stylesheet that was only used in Walkontable tests". That led to "significant differences between HOT and WOT stylesheets due to cumbersome maintenance", to Walkontable tests that "were not testing exactly how HOT is rendered", and to Walkontable tests that "were generally neglected": opened in a browser they "often looked visually broken because of missing classes".

## Decision

Split `src/css/handsontable.css` into `handsontable.css` and a new `src/3rdparty/walkontable/css/walkontable.css`. The styles that directly affect Walkontable live next to its source, and the Walkontable tests load that file plus a small test-only file.

## How it works (as built then)

- `walkontable.css` grows by about 250 lines; `handsontable.css` loses about 370 lines. `walkontable/css/bootstrap.css` (148 lines) is deleted, and `walkontable.test.css` is added with test-only rules.
- `src/index.js` imports the Walkontable stylesheet so that the main bundle still ships it. `.config/test-walkontable.js` is adjusted.
- The same day `ad92de095a` adds a stylelint run for CSS files.

## Alternatives considered

Not recorded in the history. The pull request says the change was discussed in an internal chat, which is not part of the public record.

## Consequences

- The pull request warns of "a significant chance of a regression, because now some style rules are loaded in a different order than before" and asks that it go into the next major release (it shipped with 8.0.0-beta.1).
- Walkontable's own tests render with the production styles, which the pull request names as the aim.
- The change is marked as breaking in the pull request template (the order of rules in the bundled CSS).

## Open questions / not recorded

- Which regressions were found after release.
