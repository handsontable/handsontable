# 0173. The non-commercial-and-evaluation key reads as invalid in 19.0

- Status: Accepted (reconstructed from history)
- Date: 2026-11-05
- Evidence:
  - fd83be86bd "PRO-1356: Read the non-commercial license key as invalid (#14144)" (2026-11-05)
  - PR #14144

## Context

The key `non-commercial-and-evaluation` was a literal string accepted by the reader. A string cannot say who uses the grid.

## Decision

From 19.0 the reader treats `non-commercial-and-evaluation` as invalid. A sponsored license replaces it for non-commercial use.

## How it works (as built then)

- The entitlement reader (`handsontable/src/utils/entitlementLicenseKey/`) rejects the string, so the lock screen shows.
- The Angular wrapper's `NON_COMMERCIAL_LICENSE` export was removed. The 19.0 guide says deprecated and 20.0 removes it (reading of the migration guide; the two are not the same in the history).
- The 19.0 migration guide lists the change in its first section.

## Alternatives considered

Not recorded in the history.

## Consequences

- Existing users of the string must get a key.
- The Angular export is a second breaking surface of the same decision.

## Open questions / not recorded

- The inconsistency between "removed" in the commit and "deprecated" in the guide is not resolved in the history.
