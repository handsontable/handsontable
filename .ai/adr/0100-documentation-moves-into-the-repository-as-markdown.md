# 0100. Documentation moves into the main repository as Markdown built with VuePress

- Status: Accepted (reconstructed from history)
- Date: 2021-07-08
- Evidence:
  - f513f882c0 "Issue 7624: New Documentation (#7626)" (2021-07-08)
  - 746a232072 "Add script for generating legacy docs versions (#8497)" (2021-08-05)
  - 5c392c3ec1 "Issue 8338: Split documentation build process to separate build per version (#8684)" (2021-09-29)
  - #7626, issue #7624
  - CHANGELOG 9.0.2: "Added new documentation engine #7624"

## Context

Documentation lived in a separate repository (`handsontable/docs`) as HTML. Search covered only sidebar labels. Docs changes and code changes could not ship in the same pull request.
Issue #7624 lists the goals: Markdown sources, better search, docs inside the code repository, automated deployment with GitHub Actions, and support for older versions.

## Decision

Move the docs into `docs/` as Markdown, build them with VuePress 1.8, and deploy with GitHub Actions and Docker.

## How it works (as built then)

- VuePress with a search plugin that indexes page content.
- `docker/Dockerfile` packages a built version.
- Workflows `documentation.yml`, `documentation-prod.yml`, and `documentation-linter.yml`.
- Scripts: `docs:version` (freeze a copy of the current docs as a version), `docs:api` (generate the API reference from JSDoc with jsdoc-to-markdown), `docs:check-links`.
- A script generates legacy versions from old releases (August 2021), and the build was split into one build per version (September 2021).

## Alternatives considered

Not recorded in the history.

## Consequences

- Code and docs changes review together. Later records (docs versioning by branches, multi-framework docs) build on this layout.
- Each released version needs its own docs build, so build time grew. A later change addressed it (2022-07).

## Open questions / not recorded

- Why VuePress was chosen over other static site tools. Not recorded in the history.
