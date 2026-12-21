# 0107. Right-to-left layouts are supported through a layout direction option and logical naming

- Status: Accepted (reconstructed from history)
- Date: 2022-02-28
- Evidence:
  - 217086a2f0 "[RTL] Fix keyboard navigation for RTL (#8868)" (2021-10-20)
  - bb5a7f44dd "Added support for .scss (Sass) with RTL features (#8881)" (2021-11-08)
  - 67546648ae "[RTL] Add right-to-left support (#8997)" (2022-02-28)
  - 9b37778802 "Docs: Adding layout direction docs (#9150)" (2022-03-04)
  - #8997, issue #8760
  - CHANGELOG 11.0.0 (direction helpers) and 12.0.0 (`layoutDirection`, `fixedColumnsStart`, Arabic translation)

## Context

Handsontable assumed left-to-right layout. Issue #8760 plans RTL support in three areas: Walkontable overlays, cell types, and plugins.
Preparation started in 11.0.0 with direction helpers (`isLtr`, `isRtl`, `getDirectionFactor`) used for keyboard navigation.

## Decision

Add a `layoutDirection` option (`ltr`, `rtl`, or `inherit`, the default; it can be set only at initialization). Use logical names where the issue plans them: add `fixedColumnsStart` next to `fixedColumnsLeft`. Support Sass sources with RTL features (#8881).

## How it works (as built then)

- Walkontable overlays, selection, scrolling, and the built-in cell types and plugins read the direction.
- The commit for #8881 adds support for `.scss` files with RTL features. Its details are not summarized here.
- The 12.0.0 changelog also lists an Arabic translation (#9208), a separate issue.
- Issue #8760 plans visual tests because the DOM does not change in RTL, only the rendering. The visual-testing record (2023-02-02) came after this feature.
- The summary pull request #8997 merged the work of several branches in one change.

## Alternatives considered

Not recorded in the history. The issue chooses logical terms (`Start`) over mirroring `Left` and `Right`.

## Consequences

- `fixedColumnsStart` is new in 12.0.0. Whether `fixedColumnsLeft` was deprecated is not shown in the sources read here.
- Inferred from the code: logical names were applied only to some options and hooks; others keep physical names.

## Open questions / not recorded

- Why logical naming applies only to part of the API. Not recorded in the history.
