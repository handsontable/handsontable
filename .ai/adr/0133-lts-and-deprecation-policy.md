# 0133. Publish an LTS schedule and a deprecation policy

- Status: Accepted (reconstructed from history)
- Date: 2025-09-12
- Evidence:
  - 5f5a244295 "LTS Page (#11822)" (2025-09-12)
  - b00dd7bae4 "Add deprecation warnings for the PersistentState plugin. (#11835)" (2025-09-12)
  - 0dd6768fba "Deperaction policy page (#11831)" (2025-09-15)
  - b7bec62bf2 "Add the deprecation information in the @handsontable/vue readme. (#11839)" (2025-09-15)
  - 75cea3df02 "Extend the changelog file and the Changelog page in the documentation with the addition of LTS and Deprecation Policies. (#11870)" (2025-10-01)
  - #11822, #11835, #11831, #11839, #11870
  - CHANGELOG 16.1.0

## Context

Deprecations had been announced one by one. The 16.1 release marks the legacy style and the PersistentState plugin for removal in 17.0.0. The old wrappers also carry deprecation notices.

## Decision

Document two policies in the docs: a long-term support (LTS) schedule and a deprecation policy. Link them from the changelog.

## How it works (as built then)

- A deprecated feature has a grace period of at least 3 months.
- A major release comes every 6 months.
- Even majors (16, 18, and so on) are LTS: 6 months Current, then 10 months Active LTS, then 14 months Maintenance LTS, about 30 months in total.
- Odd majors are Current for 6 months, then End-of-Life.
- Deprecations are announced through release notes, console warnings in development builds, and migration guides.
- #11835 adds console warnings for PersistentState, with removal planned in 17.0.0. #11839 marks `@handsontable/vue` as deprecated.

## Alternatives considered

Not recorded in the history.

## Consequences

- Users on odd majors have a short support window.
- The release cadence is stated as a policy, not only as practice.

## Open questions / not recorded

- Whether the schedule held after 2025. This record cannot show it.
- Which versions are LTS today. The 17.0 timeline is in the next period.
