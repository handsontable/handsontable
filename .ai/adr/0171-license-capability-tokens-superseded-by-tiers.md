# 0171. License features are gated by capability tokens, which tiers replaced, and then one tier remained

- Status: Superseded (reconstructed from history)
- Date: 2026-11-03
- Evidence:
  - 3c9eb01569 "DEV-3649: Gate the XLSX engine on license capability tokens (#14098)" (2026-11-03)
  - f863bad0df "DEV-4024: Gate features by the tier a license key names (#14284)" (2026-11-13)
  - 5494780846 "DEV-4198: Handsontable has a single license tier, Professional; the Standard tier is removed (#14445)" (2026-11-24)
  - 79de05304f same subject (#14453) (2026-11-25)
  - PRs #14098, #14284, #14445, #14453

## Context

The feature manifest (2026-11-02) gave features names. The first gate used those names as capability tokens in the key: the XLSX engine needed its token (#14098).

## Decision

The first decision (2026-11-03) gates the XLSX engine on capability tokens in the key. Ten days later the key names a tier, and the tier decides which features work (#14284), with `standard` and `professional` tiers. On 2026-11-24 only `professional` remained (#14445). The token model is the part of this record that is superseded.

## How it works (as built then)

- `dist/manifest.json` has `schemaVersion` 2 and maps features to tiers. `tiers.json` lists the tiers.
- The `standard` tier is dropped through a `REMOVED_TIERS` list, so keys naming it are still read.
- The change was cherry-picked before the 19.0.0 general availability, so the pull request treats it as not breaking.

## Alternatives considered

The token model was replaced. The pull request text of #14284 states the reason only briefly; the details were not read for this record. Not recorded further here.

## Consequences

- Tiers replaced the token model. One tier replaced the two-tier model.
- Every licensed key now unlocks the same feature set, so the tier mechanism remains as a gate with one value.

## Open questions / not recorded

- Why the second tier was removed is not recorded in the commits read.
