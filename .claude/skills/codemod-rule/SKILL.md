---
name: codemod-rule
description: 'Use when a change in the Handsontable monorepo is breaking, deprecates something, renames a public name, or adds or rewords a section of the draft migration guide, and whenever the `Checks / codemod rule` job is red ("codemod rule gate", "no codemod rule", "add a codemod rule", "notAutomated entry", "[no codemod rule: ...]"). Decides between a rewrite rule, a report rule, a `notAutomated` entry, and the description marker, and gives the tested recipe for each in `codemod/versions/<draft>/`.'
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

A rename that keeps the old name working is in the convention too (`.ai/BREAKING-CHANGES.md` → Codemod rule). The gate
sees one only when its changelog entry says `deprecated` or `breaking`, or the guide gets a section for it. Give it a rule
anyway.

Run it before you push:

```bash
git fetch origin develop && GATE_BASE=origin/develop node .github/scripts/codemod-rule-gate.mjs
```

It diffs commits, so commit first: an uncommitted rule file does not count. It passes on a rule or entry the PR adds or
changes, not on a touched file: a reformat or a removed rule answers nothing. It reads the label and the marker of the
branch's PR through `gh`, so before the PR exists it judges without them and says so.

## 2. Pick one answer

| The change | Answer | Where |
|---|---|---|
| Old and new forms behave the same (a rename, a moved option) | **rewrite rule**, `safe: true` | `rules/*.json` |
| A pattern in user code finds the affected spot, but a person decides the fix (a selector, a removed option, a custom editor) | **report rule** (`detect`, or a kind with `safe: false`) | `rules/*.json` |
| A guide section with no pattern in user code (behavior, timing, focus, pixels) | **`notAutomated` entry**: `{ guide, heading, kind, reason }` | `manifest.json` |
| A deprecation with no guide section of its own (a row of the deprecation table) | **`notAutomated` entry**: `{ title, kind, reason }` | `manifest.json` |
| Users have nothing to find in their code and the guide has no section for it (a fix of a change that has not shipped yet), or a rule or entry of an earlier PR already covers it | **marker** `[no codemod rule: <reason>]` in the PR description; name the earlier PR when there is one | PR body |

Prefer a rule to an entry and an entry to the marker. A change with a guide section never takes the marker: its section
takes an entry, and the gate refuses the marker when the PR adds or rewords a heading. The brackets are part of the
marker: `No codemod rule: ...` in prose does not count. The gate only checks that the reason has three words of two letters or more (`a b c` and numbers do not count) and is not the `<reason>` placeholder; the
reviewer judges whether it is true.

## 3. Do it

The recipe, with the files each answer touches and how to make a fixture from a real run: [references/recipe.md](references/recipe.md).
For the rule kinds and their fields, see `codemod/AGENTS.md` → "Rule kinds and manifest fields". For the shipped 20.0 rules
and their traps, see "The next version (20.0.0 draft)".

## 4. Order of work in the PR flow

`pr-creation` writes the changelog entry after the PR exists, so `"breaking": true` arrives on the second push. Put the
rule or entry in the first push, or write the marker in the first description, and pass the label to `gh pr create
--label "Breaking change"` so the first run sees it. The job does not run on a description or label change: re-run the
Checks run (**Re-run all jobs** when it was green, **Re-run failed jobs** when it was red), not a push. The job reads both
live.
