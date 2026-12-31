# 0103. Wrappers depend on the base module and register modules through a registry entry

- Status: Accepted (reconstructed from history)
- Date: 2021-11-04
- Evidence:
  - 026d2c81fe "Add `registerAll*` functions to the Base module (#8846)" (2021-11-04)
  - 500168a69d "Docs: Adding wrapper modularization docs (#8816)" (2021-11-05)
  - d6316ff23b "Mark \"main\" Handsontable package as external dependency (#8946)" (2021-11-17)
  - #8846, #8875, issues 7489, 8816, 8818, 8819, 8820
  - CHANGELOG 11.0.0 (breaking changes); migration guide 10.0 to 11.0, step 1

## Context

The core had entry points for modular imports since 8.3.0, but the React, Angular, and Vue wrappers still pulled in the full bundle. Applications using a wrapper could not reduce size.

## Decision

Make the wrappers import `handsontable/base`. Add a `handsontable/registry` entry with `registerAllEditors`, `registerAllRenderers`, `registerAllValidators`, `registerAllCellTypes`, `registerAllPlugins`, and `registerAllModules`. Split the TypeScript definitions per module under `handsontable/types`.

## How it works (as built then)

- Applications that want the old behavior call `registerAllModules()` once. Others register single modules.
- `handsontable.d.ts` was removed and replaced by per-module files (#8875).
- The main package is marked as external in the wrappers' builds, so a wrapper bundle does not include a second copy.
- The migration guide tells React, Angular, and Vue users to register modules in step 1.

## Alternatives considered

Not recorded in the history.

## Consequences

- Breaking for wrapper users in 11.0.0: without a registration call, plugins and cell types are missing.
- Docs gained a wrapper modularization page (2021-11-05).
- This extends the entry-point split recorded for 2021-01-20.

## Open questions / not recorded

- Why registration is explicit and not triggered by a default import in the wrappers. Not recorded in the history.
