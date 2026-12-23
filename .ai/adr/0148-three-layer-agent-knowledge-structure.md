# 0148. Split agent knowledge into three layers: scoped AGENTS.md, per-package .ai/ references, and skills

- Status: Accepted (reconstructed from history)
- Date: 2026-04-22
- Evidence:
  - 1be418c0a4 "DEV-1480: Reorganize AGENTS.md -- shrink root, distribute to subpackages" (2026-04-22)
  - 06e1efd1e5 "Add skills for working with monorepo" (2026-04-03)
  - 4bc06c1054 "DEV-1818: Restructure AGENTS.md and split .ai/ knowledge per package" (2026-06-03)
  - 51e114a4d3 "docs(agents): add coding discipline section with LLM behavioral guidelines" (2026-04-16)
  - 4f628da1cd "DEV-1931: Add JSDoc multiline format rule to AGENTS.md" (2026-06-23)
  - 6a6c8d4591 "DEV-2049: Improve code-review-graph discoverability for AI agents, bump to 2.3.6" (2026-07-13)
  - #12431, #12252, #12676, #12822, #13056

## Context

The previous record put agent guidance in one root `AGENTS.md` plus `.ai/`. #12431 says the root file "was growing unboundedly as a single catch-all for monorepo-wide and package-specific knowledge" (446 lines).

## Decision

Place each fact at the lowest scope where it applies, and keep the always-loaded surface small. #12676 states the model:

1. `AGENTS.md` (with a `CLAUDE.md` symlink in each directory): lean, always loaded, directory-scoped rules and a "Where to look" map.
2. `.ai/`: deep reference loaded on demand, split by package (`.ai/` for the monorepo, `handsontable/.ai/` for the core, `handsontable/src/3rdparty/walkontable/.ai/` for the rendering engine).
3. `.claude/skills/`: task workflows.

## How it works (as built then)

- Stage 1 (#12431): root file cut to about 375 lines; `handsontable/AGENTS.md` took the key file locations, build outputs and package pitfalls; each wrapper got its own pitfalls and a "Feature parity" rule; a skill-discovery table was added.
- Stage 2 (#12676): plugin-level `AGENTS.md` files (`filters/`, `dataProvider/`, `stretchColumns/`, `contextMenu/` and others); skills consolidated (four `code-graph-*` skills merged into one). Facts from DeepWiki repository structure were copied in as diagrams "reconciled against the repo", with "repo facts win on conflicts".
- `.claude/skills/` at the end of the period includes `handsontable-plugin-dev`, `handsontable-celltype-dev`, `handsontable-e2e-testing`, `handsontable-playwright-e2e`, `test-writing-discipline`, `performance-testing`, `changelog-creation`, `walkontable-dev` and `pr-creation`, among others.
- `AGENTS.md` carries rules about behavior such as a "coding discipline" section (#12347) and a JSDoc multiline format rule (#12822).

## Alternatives considered

- Not recorded in the history.

## Consequences

- Plugin contracts such as the Filters physical-versus-visual index boundary are documented where the code is.
- Skills and `.ai/` files can drift from code; #12676 says it "removes drift", which is a one-time cleanup, not a mechanism.

## Open questions / not recorded

- How agent files are checked for accuracy over time. Not verified whether any automated check covers these files; the test enforcement record covers tests only.
