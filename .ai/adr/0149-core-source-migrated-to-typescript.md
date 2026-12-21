# 0149. Migrate the core source to TypeScript, generate the type declarations, and tighten strictness step by step

- Status: Accepted (reconstructed from history)
- Date: 2026-05-25
- Evidence:
  - 18e73ccca1 "TypeScript initial conversion" (2026-05-25)
  - 925ba7e7e6 "DEV-1800: Downlevel published .d.ts to TS 5.1+" (2026-05-29)
  - 0ad65f0d27 "DEV-1810: Upgrade ESLint 7→8.57 and @typescript-eslint 4→8; enable type-aware lint rules" (2026-06-03)
  - c78aa8c58a "DEV-1840: Strengthen cell metadata typing across renderers, editors, validators" (2026-06-08)
  - d787382667 "DEV-1839: Remove stale type-cast interfaces in filters.ts" (2026-06-08)
  - 2a2f365ff3 "DEV-1573: Re-export public types as named top-level imports (#11240)" (2026-04-30)
  - #12011, #12658, #12664, #12726
  - CHANGELOG 18.0.0: "**Breaking change**: Migrated Handsontable core source from JavaScript to TypeScript"

## Context

`handsontable/src/` was JavaScript. The public types were 235 hand-written `.d.ts` files in `handsontable/types/`, checked by a `type-lint` job. #12011 says hand-written declarations "diverge from implementation over time" and that the compiler "became an API audit": several declared types did not match the real behavior.

## Decision

Convert `handsontable/src/` from `.js` to `.ts` (1,489 files changed in the one commit). Generate `handsontable/types/` with `tsc --emitDeclarationOnly` instead of writing it by hand. Raise strictness in steps. The E2E specs must stay byte-identical to `develop` ("If the tests need changing, the migration is wrong", #12011).

## How it works (as built then)

- Strictness: `strict: false`, `noImplicitAny: true`. Targets listed in the PR: `noImplicitThis`, `strictNullChecks`, `strictFunctionTypes`, `strictPropertyInitialization`.
- TypeScript went from 3.8.2 to 5.9.3; 393 type errors in 61 files were fixed (#12011).
- Walkontable (`src/3rdparty/**`) was first excluded from `tsconfig.json`; the 18.0.0 changelog says it was later included, with `as unknown` casts cut from 68 to 10.
- The build uses `scripts/swc-transpile.mjs` for CJS and ES output, with per-file SWC options for TypeScript and JavaScript (see the Rspack record).
- DEV-1800 downlevels the published `.d.ts` files so that consumers on TypeScript 5.1 or later can read them.
- ESLint went from 7 to 8.57 and `@typescript-eslint` from 4 to 8; rules `no-explicit-any`, `consistent-type-imports`, `no-floating-promises` and `no-misused-promises` became errors. `no-unsafe-assignment` and `no-unsafe-return` have a separate, limited status in the changelog entry.
- The PR found one regression class: spreading a cell meta object (`{ ...cellMeta }`) loses its prototype chain (`CellMeta`, `ColumnMeta`, `GlobalMeta`), which broke date filters. The port used `_getMetaManager().getCellMeta()` directly.

## Alternatives considered

- Keeping hand-written types and adding JSDoc checking: not discussed in the history.

## Consequences

- The 18.0.0 changelog marks the change as breaking. The PR names the reason as the TypeScript peer-dependency version and changed type declarations.
- Follow-ups listed in the PR: `strictNullChecks` and the other strict flags, about 138 remaining `any` and about 2,088 `unknown` casts.

## Open questions / not recorded

- How the long-lived migration branch was coordinated with ongoing work on `develop`. The PR says 50 `develop` commits and 127 conflict resolutions were merged; the process is not recorded.
