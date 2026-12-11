---
name: codemod-rule
description: Use when a change in the Handsontable monorepo is breaking, deprecates something, renames a public name, or adds or rewords a section of the draft migration guide, and whenever the `Checks / codemod rule` job is red ("codemod rule gate", "no codemod rule", "add a codemod rule", "notAutomated entry", "[no codemod rule: ...]"). Decides between a rewrite rule, a report rule, a `notAutomated` entry, and the description marker, and gives the tested recipe for each in `codemod/versions/<draft>/`.
---

# Codemod rule for a change users must react to

Users run `handsontable-codemod migrate` on their own code. It knows only what the manifests in `codemod/versions/` say. So
a change that users of the next release have to react to brings its codemod answer in the same pull request. The
`codemod rule` job of `checks.yml` blocks a pull request that has no answer.

## 1. Does the gate fire?

It fires on any of these (base `develop` or a feature branch; `master`, `release/*` and `prod-docs/*` are skipped):

- the `Breaking change` label;
- a `.changelogs/*.json` the pull request adds or edits with `"breaking": true` or `"type": "deprecated"`;
- a `##` or `###` heading (outside a code fence) added, removed, or reworded in the draft manifest's `guide.source`
  (today `docs/content/guides/upgrade-and-migration/migrating-from-19.0-to-20.0/…`).

A rename that keeps the old name working is in the convention too (`.ai/BREAKING-CHANGES.md` → Codemod rule), but no
signal marks one, so the gate cannot see it. Give it a rule anyway.

Run it before you push (it reads the body and labels of the current branch's PR through `gh`):

```bash
GATE_BASE=origin/develop node .github/scripts/codemod-rule-gate.mjs
```

## 2. Pick one answer

| The change | Answer | Where |
|---|---|---|
| Old and new forms behave the same (a rename, a moved option) | **rewrite rule**, `safe: true` | `rules/*.json` |
| A pattern in user code finds the affected spot, but a person decides the fix (a selector, a removed option, a custom editor) | **report rule** (`detect`, or a kind with `safe: false`) | `rules/*.json` |
| A guide section with no pattern in user code (behavior, timing, focus, pixels) | **`notAutomated` entry**: `{ guide, heading, kind, reason }` | `manifest.json` |
| Nothing for users to do, and no guide section (an internal deprecation the guide does not list, a fix reverted in the same release) | **marker** `[no codemod rule: <reason>]` in the PR description | PR body |

Prefer a rule to an entry and an entry to the marker. The marker passes the gate, and the reviewer judges the reason. A
reason that only says "not needed" does not count (the gate wants at least three words that say what the change is).

## 3. Do it

The recipe, with the files each answer touches and how to make a fixture from a real run: [references/recipe.md](references/recipe.md).
For the rule kinds and their fields, see `codemod/AGENTS.md` → "Rule kinds and manifest fields". For the shipped 20.0 rules
and their traps, see "The next version (20.0.0 draft)".

## 4. Order of work in the PR flow

`pr-creation` writes the changelog entry after the PR exists, so `"breaking": true` arrives on the second push. Put the
rule or entry in the first push, or write the marker in the first description. A red job after a description or label
change needs **Re-run failed jobs**, not a push. The job reads both live.
