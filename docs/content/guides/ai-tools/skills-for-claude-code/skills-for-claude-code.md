---
type: explanation
title: Skills for Claude Code
metaTitle: Skills for Claude Code | Handsontable DataGrid for JavaScript
description: Reusable instructions that teach the Claude coding agent how to work with Handsontable DataGrid, covering plugin development, cell editors, tests, and documentation examples.
permalink: /skills-for-claude-code
react:
  metaTitle: Skills for Claude Code | Handsontable DataGrid for React
angular:
  metaTitle: Skills for Claude Code | Handsontable DataGrid for Angular
vue:
  metaTitle: Skills for Claude Code | Handsontable DataGrid for Vue
searchCategory: Guides
category: AI Tools
---
Skills for Claude Code are bundled instructions that give Claude deep knowledge of Handsontable DataGrid and HyperFormula. Install them, then ask Claude to build, configure, or debug -- it pulls from the same product docs you're reading right now, so the code it writes matches current APIs instead of guessing from outdated training data.

## Two skills, one install

The <a href="https://github.com/handsontable/handsontable-skills" target="_blank" rel="noopener noreferrer">repo</a> ships two skills:

- **handsontable** -- the core Handsontable DataGrid skill. Covers React, Angular, Vue, and vanilla JS setup, configuration, theming, cell types, sorting, filtering, formulas, hooks, performance, version migration, and [migration from AG Grid](@/guides/upgrade-and-migration/migrating-from-ag-grid/migrating-from-ag-grid.md).
- **hyperformula** -- the headless calculation engine. Covers instance creation, CRUD, custom functions, named expressions, error handling, batch operations, and Node.js usage.

Use **handsontable** when you're building a visible grid in a web app. Use **hyperformula** when you're evaluating formulas programmatically without a UI -- server-side calculations, pricing engines, what-if analysis. Claude loads whichever is relevant based on what you ask.

## Install the skills

Install the skills in your project to keep them in your repository, next to your code. To use them in every project on your machine, install them at user scope instead.

### Claude Code, project scope (recommended)

From your project's root, run these commands in a terminal:

```bash
claude plugin marketplace add handsontable/handsontable-skills --scope project
claude plugin install handsontable-skills@handsontable-skills --scope project
```

Both commands write to `.claude/settings.json`. Commit that file, so your repository declares the plugin.

### Claude Code, user scope

To use the skills in every project on your machine, run these prompts in Claude Code. They are not terminal commands.

```text
/plugin marketplace add handsontable/handsontable-skills
/plugin install handsontable-skills@handsontable-skills
```

Then restart Claude Code, or run `/reload-plugins`.

### Codex and other agents

The community `skills` CLI installs the skills into agents that support Agent Skills, including Codex. By default, it installs them into the current project. From your project's root, run:

```bash
npx skills add handsontable/handsontable-skills \
  --agent codex claude-code \
  --skill '*' \
  --copy \
  --yes
```

The command writes the skills to `.agents/skills/` (Codex) and `.claude/skills/` (Claude Code), and records the installed commit in `skills-lock.json`. Commit the skill folders and `skills-lock.json`.

To find out whether a newer version of the skills is available, run `npx skills check`. To install it, run `npx skills update -p`.

To install the skills for another agent, replace `codex` and `claude-code` with its id from the [agent list of the `skills` CLI](https://github.com/vercel-labs/skills#supported-agents). To install them for your user instead of one project, add `--global`.

### Cowork, Claude.ai, and the Claude API

For Cowork or Claude.ai web, download the zip from the latest GitHub release and drag it into chat. For the Claude API, upload the skill folder directly. Full instructions live in the [Installation section of the repo README](https://github.com/handsontable/handsontable-skills#installation).

## Versions and releases

Each skill is tagged in the repository for the product release it targets: `handsontable/v*` tags for Handsontable DataGrid, and `hyperformula/v*` tags for HyperFormula. The Claude Code plugin and the `skills` CLI install the skills from the repository's `main` branch. The `handsontable` skill states the version it covers near the top of its `SKILL.md`.

<a href="https://github.com/handsontable/handsontable-skills" target="_blank" rel="noopener noreferrer">Browse the Skills for Claude Code</a>
