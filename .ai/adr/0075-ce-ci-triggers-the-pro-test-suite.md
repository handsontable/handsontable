# 0075. CI of the free edition triggers the Pro test suite

- Status: Accepted (reconstructed from history)
- Date: 2017-09-22
- Evidence: 4e5f0714d2 "Added bash script for triggering test requests from Handsontable CE changes." (2017-09-22); d41e8675a7 "Added trigger script for automatically run Handsontable PRO tests after changes made into CE version. #4534" (2017-10-06); 7b2138804f "Changed testing branch of the hot-builder project. #4372" (2017-07-06); 49ce855d2e "Added slack integration" (2017-07-19); issue #4534

## Context

- The commercial package depends on the free edition and is developed in a separate repository.
- Issue #4534 states the goal: make sure new commits are compatible with the commercial version, by triggering tests in the Pro repository after every passed test run of the free edition.
- The `hot-builder` project was already tested from CI (7b2138804f, #4372).

## Decision

- After a successful Travis build of the free edition, a script requests a Travis build of the Pro repository on its `develop` branch.
- The Pro build installs the free edition at the commit or branch under test.

## How it works (as built then)

- 4e5f0714d2 is a Pro-side commit (it appears in this history). Pro's `.travis.yml` runs `test/scripts/run-customized-tests.sh` when `HOT_FOREIGN_TRIGGER=true`. The script runs `yarn add handsontable/handsontable#${HOT_BRANCH}` and then `npm run test`.
- d41e8675a7 adds `test/scripts/trigger-pro-tests.sh`, a Node script run from the Travis `after_success` step.
- The script posts to the Travis API v3 `requests` endpoint of `handsontable/handsontable-pro`. The request carries the branch `develop`, and the environment variables `HOT_BRANCH=$TRAVIS_BRANCH` and `HOT_FOREIGN_TRIGGER=true`, plus a message that names the branch of the free edition.
- The token comes from the CI environment variable `TCI_TOKEN`.
- A similar script, `trigger-hot-builder-tests.sh`, exists for the builder repository by October 2017.
- 49ce855d2e adds a chat notification for CI in July 2017. Its link to this decision is not recorded.

## Alternatives considered

Not recorded in the history.

## Consequences

- A change in the free edition can fail the Pro tests, and the failure shows in the Pro repository, not in the pull request that caused it. This follows from the setup described above.
- CI depends on a Travis token and on the Pro repository branch name `develop`.

## Open questions / not recorded

- Whether the result was reported back to the free-edition pull request.
- How the two repositories handle a breaking change that needs coordinated merges.
