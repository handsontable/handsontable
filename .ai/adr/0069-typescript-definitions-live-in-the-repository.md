# 0069. TypeScript definitions are kept in the Handsontable repository

- Status: Accepted (reconstructed from history)
- Date: 2017-04-03
- Evidence: 87550d0de7 "TS definition file in main Handsontable directory. #4112" (2017-04-03); a2f69c5959 and 9535a33c19 (2017-04-26, adjusting the definitions); 813e6a8828 "Updated definitions #4429" (2017-07-25); e66c0338d1 (2017-07-25); 4453826053 (2017-11-15, definitions for the language setting); issue #4112; GitHub release 0.32.0 (the changelog CHANGELOG.md points to)

## Context

- A basic definition file existed in the community DefinitelyTyped repository.
- Issue #4112 says: "In last year the basic definition file was added to DefinitelyTyped. Unfortunately it's not convenient solution. To improve support for TS users, we decided to keep definition file in our repository."
- A community member opened a DefinitelyTyped pull request (#15514) and asked how the module should be imported. The maintainers answered that `import Handsontable from 'handsontable'` should work.

## Decision

- The definitions ship with the package as `handsontable.d.ts`. `package.json` sets `"typings": "./handsontable.d.ts"`.
- A type check runs in the repository tests.

## How it works (as built then)

- 87550d0de7 adds `handsontable.d.ts` (1812 lines), `test/types/handsontable-tests.ts`, and `test/types/tsconfig.json`.
- The npm script `test:types` runs `tsc -p ./test/types`. Inferred from the file names: the test file exercises the definitions, so a mismatch fails the check.
- Changes to the API update the definitions by hand. Later commits adjust them for new settings and hooks (for example 813e6a8828, #4429, and 4453826053 for `language`).
- 0.32.0 lists: "Added the TypeScript definitions to the repository. (#4112)".
- The issue for the `numericFormat` rename (#4497) has a checklist item for TypeScript definitions, which shows the file was kept in step with settings.

## Alternatives considered

- Keep definitions only on DefinitelyTyped. Rejected in the issue text as not convenient.

## Consequences

- Definitions are versioned with the library, so consumers get matching types with each release.
- Every public API change needs an edit in `handsontable.d.ts`. The checklists in several 2017 issues include this step.
- What happened to the DefinitelyTyped file is not recorded.

## Open questions / not recorded

- Whether the definitions were hand-written or generated. The history shows manual edits.
- How the 1812-line file was derived from the earlier DefinitelyTyped version.
