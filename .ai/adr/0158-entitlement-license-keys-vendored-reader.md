# 0158. License keys are entitlement keys read by a vendored reader, and a missing or invalid key blocks the grid

- Status: Accepted (reconstructed from history)
- Date: 2026-08-20
- Evidence:
  - 3314aeba80 "DEV-2562: Add entitlement license keys support (#13106)" (2026-08-20)
  - 0dc9927132 "DEV-2709: Keep the trial hard-stop block under the no-ui-warns flag (#13312)" (2026-08-31)
  - 3d5d92f0c9 and 68b5e970f9 "DEV-3289: Read version 2 entitlement license keys, keep 4.x keys valid (#13760)" (2026-10-06)
  - 0107ccd27f "DEV-4142: Sync the key reader port with license-key 6.4.0 (#14403)" (2026-11-23)
  - PRs #13106, #13312, #13760, #14403

## Context

The key reader before this change (DEV-2086) understood a typed key. The separate license-key repository moved to a new format at version 4.0.0. Handsontable needed to read it in the browser.

## Decision

Handsontable reads the entitlement key format: prose followed by a `[payload+checksum]` block. The reader is vendored into the package, not added as a dependency. A missing or invalid key blocks the grid behind a lock screen.

## How it works (as built then)

- The reader lives in `handsontable/src/utils/entitlementLicenseKey/`. It is a port of the license-key repository.
- There is no contract type in the payload. The `usage_until` and `release_until` fields decide how the license is measured. The `trial` flag changes the wording only.
- The `no-console-warns` and `no-ui-warns` flags silence the console and UI notices. The trial hard stop stays under `no-ui-warns` (#13312).
- Legacy 25-character keys stay valid.
- Later pull requests track the upstream repository: version 2 keys and line-wrapped keys (license-key 5.1.0, #13760) and a sync with 6.4.0 (#14403).

## Alternatives considered

Not recorded in the history for the reason to vendor instead of depend on a package.

## Consequences

- Each upstream format change needs a manual port, and three of them landed within three months.
- Keys without a valid payload no longer yield a working grid. Record "Handsontable has a single license tier" and the feature manifest record build on this reader.

## Open questions / not recorded

- Why the reader is vendored is not recorded in the history.
- How the lock screen text was chosen is not recorded.
