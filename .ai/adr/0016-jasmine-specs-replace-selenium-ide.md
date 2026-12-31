# 0016. Jasmine specs replace Selenium IDE tests

- Status: Accepted (reconstructed from history)
- Date: 2012-09-17
- Evidence:
  - fc53e33148 "bugfix: F2 did not cancel editing (issue #95); Selenium test added" (2012-08-03)
  - 14f52e49e8 "bugfix: rowHeaders/colHeaders false should not init row/col headers (issue #141)" (2012-09-17)
  - 49c1f86a30 "bugfix: make TextEditor respect option enterBeginsEditing; develop small DSL (SpecHelper) for tests" (2012-10-04)
  - 58d1a44aee "tests: delete Selenium tests because they were outdated since Jasmine tests are introduced" (2012-11-14)
  - 8605776521 "update tests for Walkontable; remove irrelevant tests" (2012-12-14)
  - CHANGELOG: 0.5.0 (tests)

## Context

For the first 14 months of history the tree has no test files (checked at the parent of fc53e33148). On 2012-08-03 fc53e33148 adds a Selenium IDE test next to a bug fix for issue #95. The 0.5.0 CHANGELOG entry says four Selenium IDE tests were added "to automate testing of bugfixes" and that this "is a start".

## Decision

Write tests as Jasmine specs that run in a browser page. Move the Selenium files to `test/seleniumide` and stop adding to them.

## How it works (as built then)

- 14f52e49e8 adds `test/jasmine` with Jasmine 1.2.0 and a `SpecRunner.html`. Opening the page in a browser runs the specs. The commit also moves the Selenium files.
- The first specs are `ColHeaderSpec.js` and `RowHeaderSpec.js`. `SpecHelper.js` starts as a 9-line file.
- 49c1f86a30 adds a helper object, `SpecHelper`, as "a small DSL" so specs read shorter.
- 58d1a44aee deletes the Selenium tests, giving "outdated since Jasmine tests are introduced" as the reason.
- 8605776521 rewrites specs after the Walkontable switch and drops specs that no longer apply.

## Alternatives considered

- Selenium IDE. It was in the repository from 2012-08-03 to 2012-11-14. The reason given for deleting it is only that it was outdated.
- No other test tool appears in the period.

## Consequences

- Specs are plain JavaScript in version control, so they change with the code.
- They run by opening a page by hand. A search of the tree at the end of 2012 found no CI configuration. This is an inference from the absence of such files, not a statement in the history.
- 14f52e49e8 ships specs together with a bug fix (issue #141), so a fix can come with a regression test from this commit on.

## Open questions / not recorded

- Why Jasmine was chosen over other browser test frameworks.
- Whether the specs were run before each release. Not recorded in the history.
