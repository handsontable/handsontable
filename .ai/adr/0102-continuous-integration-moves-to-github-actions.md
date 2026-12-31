# 0102. Continuous integration runs on GitHub Actions for the core and the wrappers

- Status: Accepted (reconstructed from history)
- Date: 2021-09-24
- Evidence:
  - 5e52e7a269 "Create an GH Actions workflow covering testing of Handsontable and the wrappers. (#8653)" (2021-09-24)
  - 7ec7735fce "Docs: Removing Codeship badges from wrapper READMEs (#9024)" (2021-12-15)
  - 1e080e8d5f "Add a 'push' and 'commit' options to the freeze and release script. (#8166)" (2021-06-10)
  - 820d8a2a3b "build prerelease package and publish in NPM (#10070)" (2022-11-22)
  - #8653, issue #8652
  - CHANGELOG 10.0.0 and 11.0.0: entries on the GitHub Actions workflow

## Context

Tests ran on Codeship. With the monorepo (2021-02), the core and three wrappers shared one repository, but the CI configuration did not cover them as one flow.
Issue #8652 asks for a GitHub Actions workflow.

## Decision

Run all tests in GitHub Actions and replace the Codeship badge with the Actions badge.

## How it works (as built then)

- One workflow runs end-to-end, Walkontable, unit, and type tests for the core, and the tests of all wrappers.
- Path filters start only the jobs for packages that a change touches.
- The Angular wrapper tests run in headless Chrome.
- A dependency audit workflow was limited to production dependencies (2021-09-28). SonarCloud badges followed in late 2021.
- Release scripts (freeze, release) came with the monorepo. Options `push` and `commit` were added to the release script in June 2021 (1e080e8d5f), and a prerelease publishing job in November 2022 (820d8a2a3b).

## Alternatives considered

Not recorded in the history. Codeship was the existing system.

## Consequences

- Later features hook into the same workflows: the visual tests (2023) run after the Tests workflow.
- The docs deployment also moved to Actions workflows (see the docs engine record).

## Open questions / not recorded

- The reason for leaving Codeship (cost, limits, or integration). Not recorded in the history.
