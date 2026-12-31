# 0141. Configure AI coding agents in the repository: AGENTS.md, commands, MCP servers and review-bot rules

- Status: Accepted (reconstructed from history)
- Date: 2026-03-17
- Evidence:
  - 63f5b467cc "Development environment setup" (2026-03-10)
  - 1e6f24321c "docs: Update AGENTS.md with bug fix learnings and best practices" (2026-03-11)
  - e6eb168777 "Ai development setup" (2026-03-17)
  - d0168aa4ad "Update BUGBOT files" (2026-03-18)
  - ca37761998 "Sync the same review rules as for bugbot as the /review command" (2026-03-19)
  - d7dfac004c "docs: require red-green TDD for bug fixes and minor features" (2026-03-19)
  - 6345ff0779 "Refactor AI guidance: extract detailed docs into .ai/ directory" (2026-03-20)
  - 04bd19090f "Add code-review-graph MCP server with accurate usage guidance" (2026-04-21)
  - 44ceb5213c "Disable Cursor/Claude PR and commit attribution" (2026-04-17)
  - #12162, #12167, #12175, #12190, #12424, #12385

## Context

By March 2026 an `AGENTS.md` existed in the repository. The history of this period shows it growing with bug-fix lessons (1e6f24321c) and a Cursor review bot ("Bugbot") being configured. #12162 describes its own purpose as aligning AI configuration "with real Handsontable paths/workflows".

## Decision

Keep the instructions for AI coding agents in the repository, in files that more than one tool reads, and make the review rules for the bot and for the `/review` command the same text.

## How it works (as built then)

- `AGENTS.md` is canonical; `claude.md` is a symlink to it so that Claude Code and Cursor read one file (#12162). In #12431 every subpackage got `CLAUDE.md -> AGENTS.md` as well.
- `.claude/commands/` holds `new-feature.md`, `add-tests.md`, `update-docs.md`, `pr-review.md` and `review.md`.
- `.cursor/mcp.json` configures GitHub and local filesystem MCP servers. A ClickUp MCP setup and workflow rules (set the task to "in progress" on start) were added in April (66aec74bbe, 7d66873d01, b372e719bd).
- `.cursor/BUGBOT.md` and `handsontable/.cursor/BUGBOT.md` hold review rules; `/review` uses the same rules (ca37761998).
- `AGENTS.md` gained an accessibility section (#12162) and a rule requiring red-green test-first work for bug fixes and minor features (#12175).
- The long guidance moved to a `.ai/` directory (#12190). The `code-review-graph` MCP server was added for cross-file exploration (#12424), and its use was increased on 2026-04-29 (12699c8fe2).
- AI attribution in commits and PR text was turned off by configuration (#12385).

## Alternatives considered

- Not recorded in the history.

## Consequences

- Agent behavior becomes reviewable in pull requests like code.
- The file grew quickly, which led to the three-layer structure in the next record.

## Open questions / not recorded

- Why Bugbot rules and `/review` are kept as copies rather than generated from one source. Not recorded in the history.
