# 0094. Remove the GanttChart plugin from the code base

- Status: Accepted (reconstructed from history)
- Date: 2020-06-23
- Evidence:
  - e5201d989c "Remove the GanttChart plugin from the codebase (#7042)" (2020-06-23)
  - #7042; issue #7022 "Remove GanttChart plugin"
  - Issue #6465 (earlier task: "Deprecate `ganttChart` plugin. Add a console warning when the plugin is enabled", in #6541, and removing its "experimental" tag)
  - `CHANGELOG.md` 8.0.0

## Context

GanttChart was a plugin marked experimental in 7.x. Before 8.0.0 the plan in issue #6465 was to deprecate it with a console warning. Issue #7022 (opened for 8.0.0) later asks to remove it from the main bundles, the docs, and the website. One checkbox, "We can keep the plugin code in the repository for now", is left unchecked.

## Decision

Delete the plugin source, its tests, its type definitions, and its entries from the build.

## How it works (as built then)

- The commit deletes 3,283 lines in 14 files: `src/plugins/ganttChart/` with its tests, its entries in `handsontable.d.ts` and `test/types`, and related references.
- The pull request states the author's reason: "to make sure that no one will make changes to the codebase which wasn't any effect to the final build". Docs entries were removed in the docs repository, and "didn't found any mentions about the plugin" on the website.
- The pull request is marked as a breaking change.

## Alternatives considered

Keeping the code in the repository but out of the bundles; this is the unchecked item in #7022. The pull request does not say why the author chose full deletion beyond the sentence above.

## Consequences

- Users who enabled `ganttChart` lose it in 8.0.0.
- A deprecation warning, which the issue asked for, is not shown by this commit, because the plugin is gone (inference from the diff; not stated).
- The same release deprecated HeaderTooltips and IE support (see the deprecation record).

## Open questions / not recorded

- Why the plugin was dropped; the history says nothing about usage or maintenance cost.
