# Recipe: a rule or an entry in the draft codemod

Paths in prose are relative to `codemod/`. Each command block says where it runs: A and D from the repository root, C3
from `codemod/`. The draft is the manifest with `"status": "draft"` (today `versions/20.0.0/`). Its rule
ids start with `20.0.0/`. Each recipe below was run on develop, and the suite stayed green with the files listed, plus the
test tables of C4 for a `review` or `option-object` rule. The snapshot can lag the guide (a section merged without its heading); the map test then names the missing anchor once you
add it.

## A. New section in the draft guide

A heading the PR adds to the guide also goes into the snapshot that the codemod tests read. Insert one object, in
document order, in `test/helpers/site-anchors/migration-from-19.0-to-20.0.json`:

```json
{ "level": 3, "markdown": "<n>. The fooBar option is renamed to bazQux", "id": "the-foobar-option-is-renamed-to-bazqux" }
```

`markdown` is the heading text as written, with the number the guide gives the change (`<n>`: the next number after the
last change in the snapshot). Get `id` from the slug function of the tests (from the
repository root):

```bash
node -e "import('./codemod/test/helpers/guide-anchors.mjs').then(m => console.log(m.slugOf('The fooBar option is renamed to bazQux')))"
```

Check that the output matches the anchor the docs build gives the heading: no number, lowercase, and a dash for each space.
Then cover the section with B or C. When you only reword a heading, change its `markdown` and `id` in the snapshot, and change
the `guide` anchor of the rule or entry that names it.

## B. `notAutomated` entry

Append to `notAutomated` in `versions/<draft>/manifest.json`:

```json
{
  "guide": "the-foobar-option-is-renamed-to-bazqux",
  "heading": "The fooBar option is renamed to bazQux",
  "kind": "behavior",
  "reason": "It changes when the grid fires the hook, and no pattern in your code shows who relies on the old order."
}
```

- `heading` is plain text: no number, no code span, no bold.
- `kind` is one of `behavior`, `compiler`, `default`, `deprecation`, or `not-breaking`. Pick the one a reader acts on.
- `reason` is one sentence that says why the tool cannot find the spot.
- For a change with no guide section (a row of the deprecation table), use `{ "title", "kind", "reason" }` instead of
  `guide` and `heading`. This is the answer for a deprecation, never the marker.
- When a rule covers part of a section, the entry lists the rest and adds `"partial": true`.

Files touched: the manifest, plus the snapshot when the section is new (A). No test file changes.

## C. Rule

1. Add the rule object to a file listed in `include` of the draft manifest (today `rules/detect.json`). A new rules file
   must be added to `include` too: the loader reads only the files listed there, and drops any other without an error. Give it
   `"id": "20.0.0/<slug>"` and `"guide": "<anchor>"` (or `"inGuide": false` when the guide has no section). Fill the
   fields of its kind (`codemod/AGENTS.md` → "Rule fields by kind"). A `detect` rule needs `match`, `files` (a non-empty list of
   `js`, `css`, `template`), and `message` (start it with an action verb, and the first sentence becomes the TODO). Set
   `severity` to `review` when the old form may still be right; left out, it is `manual`. Add `requires` and `precheck`
   as the shipped rule of the same shape does. Copy a shipped rule of the same shape: a `selector` tests
   stylesheet selectors, js strings, and template text, so it never finds a js identifier (an option or a method name);
   for that, use a `property`, `hook`, or `call` matcher, or a `regex` with `"code": true` (comments blanked).
2. Remove the `notAutomated` entry of the section when the rule now covers all of it. When it was the last entry, remove
   the `notAutomated` key too: the schema wants at least one item.
3. Add two fixtures under `versions/<draft>/__fixtures__/`: `detect-<slug>/` with matches, and `detect-<slug>-negative/`
   with near misses (a longer name that shares a prefix, the new form). Each holds `input.<ext>`, `output.<ext>`,
   `options.json` (`{"only":["20.0.0/<slug>"]}`), and `report.json` in exact mode. Get the output and the report from a real
   run, not by hand, because a report rule writes a TODO line in js and css, and the report line numbers count the input.
   The positive fixture must report at least one entry, and the negative one none (`draft-manifest.test.mjs` checks both
   per rule): a run that reports nothing on the positive input means the matcher is wrong, not the fixture. From
   `codemod/`:

   ```bash
   EXT=js   # the extension of the fixture's input: js, ts, jsx, tsx, css, ...
   F=versions/20.0.0/__fixtures__/detect-<slug>
   P=$(mktemp -d); OUT=$(mktemp -d); cp "$F/input.$EXT" "$P/"
   (cd "$P" && git init -q && git add -A && git -c user.name=x -c user.email=x@x commit -qm i \
     && node "$OLDPWD/bin/handsontable-codemod.mjs" migrate --from 19.0 --include-draft --only 20.0.0/<slug> --json > "$OUT/run.json") \
     && cp "$P/input.$EXT" "$F/output.$EXT" \
     && node -e "const r=require(process.argv[1]);console.log(JSON.stringify({exact:true,entries:r.entries.map(({ruleId,severity,line})=>({ruleId,severity,line}))},null,2))" "$OUT/run.json"
   ```

   The run edits `input.<ext>` in place, so the copy back is the output. Write the JSON report outside the project: a file
   inside it makes the tree dirty, and the tool refuses to run. A fresh `$OUT` per run means a failed run prints nothing
   instead of an earlier run's report. Read the
   output and check that each TODO stands on a spot the guide says breaks. A negative fixture keeps `output` equal to
   `input`, with `{"exact":true,"entries":[]}`.
4. A `review` rule also goes into `REVIEW` of `test/review-class.test.mjs`. A rule with `requires: "option-object"` adds a
   sample to `test/option-object-gate.test.mjs`. A released manifest also updates the README tables (`test/readme.test.mjs`);
   a draft does not.

Files touched: a rule file, two fixture directories, the manifest when an entry goes away or a rules file is new, the
snapshot when the section is new (A), and the test table of step 4 for a `review` or `option-object` rule.

## D. Check

From the repository root:

```bash
npm run test --prefix codemod          # a few minutes; every fixture, the draft map, idempotency
npm run lint --prefix codemod
node codemod/bin/handsontable-codemod.mjs migrate --list --from 19.0 --to 20 --include-draft
git fetch origin develop && GATE_BASE=origin/develop node .github/scripts/codemod-rule-gate.mjs
```

Tests that fail and what each one means:

- `draft-manifest.test.mjs`, "names no section that the guide does not have": an anchor is missing from the snapshot (A).
- "has a rule or a notAutomated entry for every change of the guide": a snapshot heading has no rule or entry (B or C).
- "has, for every rule of the 20.0.0 draft, a fixture it reports in and a negative fixture": a fixture is missing, or the
  positive one reports nothing (C1 and C3).
- `fixtures.test.mjs`, "names every rule of every manifest": the new rule has no fixture whose `report.json` names it.
- "produces the expected output and report": the `output` or the line numbers were written by hand. Regenerate them (C3).
- `idempotency.test.mjs`: the rule reads its own TODO on the second run. Read the part through `blankToolComments()`,
  which a `regex` or `selector` matcher already does, or use `code: true`.
