# AGENTS.md: migration codemod (`codemod/`)

`@handsontable/codemod` is a private CLI, `handsontable-codemod migrate`, that applies the mechanical part of a
Handsontable upgrade to a customer project and reports what it cannot do. Behavior comes from data: one
`versions/<semver>/manifest.json` per release, consumed by generic transforms. Usage and flags are in
[`README.md`](./README.md).

Plain `.mjs`, no build step, no `workspace:*`, no lifecycle scripts. The package is in `pnpm-workspace.yaml` only.
It is deliberately not in the root `package.json` `workspaces`, and not in the `all` list of
`scripts/translate-to-native-npm.mjs`, so version bumps and publish packing never touch it. Follow the
`node-scripts-dev` skill.

## Commands

- Lint: `npm run lint --prefix codemod` (also part of the root `npm run lint`).
- Test: `npm run test --prefix codemod`. CI runs it in the `Codemod tests` step of `lint.yml`, job `core`, and only when
  the codemod scope changed or on a run-all (`inputs.run-codemod`): the suite takes about a minute of CPU and that job is
  on the critical path of every pull request. The `codemod` job of the same file adds Node 20 and 24 on Linux and Node 22
  on Windows, and `checks.yml` includes `pnpm-lock.yaml` and the migration guides (`docs/content/guides/upgrade-and-migration/`)
  in the scope, so a Dependabot bump or a renamed guide heading runs the matrix. `lint.yml` runs only on a pull request, so
  `develop.yml` has its own `codemod` job (the same legs plus the Linux leg on the Node of `.nvmrc`), gated on the
  `test-codemod` flag or a manual dispatch and not on run-all. The job is advisory (`continue-on-error`, plus a warning annotation and a job summary on failure): a red
  run does not fail the Develop run, so it cannot hold the `experimental` publish. On a pull request the suite is a real
  gate. `codemod/test/workflow-gates.test.mjs` and `.github/scripts/__tests__/codemod-workflow.test.mjs` pin it. Only
  the second runs in every pull request (the root `test:tooling`), so it holds the gates of `lint.yml` (the gated
  `Codemod tests` step and its prefix, the `codemod` job, its `if`, its three legs, `fail-fast`, the install filter),
  the `run-codemod` input, and the `test-codemod` filter, and for `develop.yml` the legs (the legs of `lint.yml` plus the
  Linux leg of `.nvmrc`), the frozen-lockfile install, and the advisory flag; a pull request that edits only a workflow is
  checked by it, which is why the workflow files are not in the filter. `.ai/CI.md` states the whole wiring.
  The filter also names the core sources that a codemod test reads (`hooks/constants.ts`, `metaSchema.ts`,
  `numericRenderer/utils.ts`, `exportFile.ts`) and the root `LICENSE.txt`: add a path there when a test reads a new one.
- `test/option-object-gate.test.mjs` pins `requires: "option-object"`: for every `detect` rule that sets it (a table
  with one entry per rule, checked against the shipped manifests in both directions) a grid object that sets the key is
  reported, and a plain object of the project that sets the same key in a file that also creates a grid is not. A new
  rule with the gate adds a sample there.
- `test/other-receivers.test.mjs` pins the claimed objects (every report path ignores an object that `updateSettings()`,
  `setCellMeta()`, or `setCellMetaObject()` of another receiver takes, and keeps an unresolved receiver) and the
  `receiver: "grid"` call matcher of `19.0.0/update-settings-data-provider`.
- The `test` script lists its files literally. `test/test-list.test.mjs` fails until the list and the `test/`
  directory name the same `*.test.mjs` files, so a new test file must be added to the script.
- `test/json-output.test.mjs` pins `--json`: standard output is the one document and nothing else for a run, a dry run, a
  write, `--list`, `--report`, the executable, and every exit path (a usage error, a refusal, a parse error, an unknown
  rule id, a missing command, Ctrl-C), the counts equal the summary line of the text report, `cleanDeep()` hides a
  credential and spells out a control character in every string, and `--help` and `--version` ignore the flag.
  `test/review-class.test.mjs` pins the classification table of the report rules (`REVIEW`: every id in it and no other
  report rule is `review`, in both directions, drafts included), the `severity` field of a rule, a `review` entry from a
  rule that only reports, the lines after a run, the notes of a run (`scope: 'run'`, counted as `notes` in the summary line,
  the `Next:` lines, the Markdown report, and the JSON `counts`, and never as `review`), and the exit code of
  `--fail-on-manual` (0 with only entries to review, 0 with only a note, 3 with a manual step, not with a warning, 1 and 2
  and 130 win, `--list` ignores it).
  `test/browserslist.test.mjs` pins `judgeQueries()` (every form, whole-number comparison of `>`, `>=`, and a range, `<` always, other browsers,
  `and`), the table of `not` queries that cancel and that do not (the boundaries of `<` and `<=`, the float reading of
  `18.10`), `judgeScopes()` and the environments of both files (sections, a header with several names, `defaults`), the readers of both configuration files, `findBrowserslistFiles()` (a link, a directory, a size, not UTF-8, no permission, and a byte order mark, the extensionless file, the walk up, and the `package.json` key that ends it; each unusable file is a
  `skipped-file` warning in a run), the messages (a query once, at most 10 listed), the quoting of the user's query in the
  Markdown report, the
  validation of the `browserslist` field, the `onlyIfDependsOn` gate, and a monorepo run.
- Smoke test: `node codemod/bin/handsontable-codemod.mjs migrate --list --from 17 --to 18.1`. The last line counts the
  rules that rewrite and the rules that only report.
- `test/cli.e2e.test.mjs` spawns the real bin on a temp git project built by `test/helpers/sample-project.mjs`
  (`SAMPLE_FILES`, `createSampleProject()`). Add a file kind there when a transform starts to handle one.
  A test removes its project with `removeSampleProject()` in a `finally`, and the process removes what a test forgot when it
  ends. `CODEMOD_KEEP_PROJECTS=1` keeps every sample project and prints the paths, for a look at a failing test.
- `test/runner.test.mjs` holds the clean-tree guard to every way a tracked project can be dirty (an edited file, a staged
  edit, a staged new file, `git mv`, a deleted file, an untracked file, each with exit code 2 and no byte changed), the
  exit code 1 of a parse, transform, and read error with the good files still migrated, and `KIND_ORDER` as the docs
  give it (with a detect rule that must see what a rewrite of the same version wrote). `test/cli.test.mjs` holds the
  crash path of `main()` (a throw that is not a `UsageError` exits 1 and prints the stack, also after files were written).
- `test/readme.test.mjs` compares the rule counts in the README tables with `describeRules()`. A change to a rule's
  `safe`, or a new rule, changes a count, so update the two tables in `README.md`.
- `test/safety.test.mjs` pins the `safe` contract: the runner guard, the shipped data, one case per kind that flips
  its rules to `safe: false`, and a sweep that flips every rule of a manifest for every fixture input. Both expect
  reports and TODO comments only, and no `transform-error`.
- `test/idempotency.test.mjs` runs one-line shapes of every TODO-emitting kind three times. A new kind that leaves a
  TODO adds a one-line case there. Its last block sweeps every fixture input of every manifest, drafts included, twice
  (with the rules of the fixture, and with every rule of the manifest): run 1 of the fixture's rules gives the committed
  output, run 2 changes no file, no rule reports more in run 2 than in run 1 (a rule that reads its own marker as a
  second spot), and a `detect` rule reports exactly as many in every run. A `changed` entry is left out of the counts,
  and a rewrite can drop the note about its own spot, so only a `detect` rule is held to equality. A run that changed
  nothing hands the same text to the next one, and `transformFile()` is a pure function, so the sweep does not repeat
  it: run 3 is run only where run 2 changed the text. Keep it that way, because this file was the longest in the suite.
- `test/idempotency-nested.test.mjs` is the three-run matrix for a call that shares its line with other code: wrappers
  (function, method, arrow with a block, object method, Vue options object, `if` block, callback argument, immediately
  invoked function, nested twice, arrow in a property, a block that is a statement of its own (alone, nested, in a function,
  in a `switch` case), and the statements without braces: `for`, `while`, `do`, `if`, `else`, a label) times the kinds of TODO (a method call, a removed option in a one-line array element, an option kept
  next to a custom reader, a JSX element) times the neighbor layouts (statements before and after, a one-line object
  that the run edits before and after). Every shape runs three times and must change nothing in runs 2 and 3. A new
  kind that leaves a TODO adds a body there, with a plan of its own rule and the rule that edits the object
  (`planFor()`), which keeps each run cheap. A body that is a declaration says `declaration: true`, because a
  statement without braces cannot hold one.
  The bodies `methodRemove kept: the result is used` and `methodRemove: a bare call` reach the statement carriers: the
  first leaves a TODO on a statement, the second is kept with a TODO by a wrapper without braces and cut out of the text
  by a block (`removedInBlocks`).
- `test/statement-carriers.test.mjs` pins a TODO on a statement of one line: the exact output for every statement kind
  (js, ts, tsx, and a js shape in a ts and a tsx file), inside a function indented with spaces and with tabs, in CRLF,
  mixed endings, a file with no line break at its end, after a shebang, a directive prologue, a license comment, and a byte
  order mark, in a Vue `<script setup>` and `<script>`, with a trailing comment, below a next-line directive, two TODOs,
  a later rule that rewrites the statement, a TODO that moves with an import, a twin chain, and the shapes that stay with
  the printer. Each runs three times. It runs fake rules through `createRegistry()` (the texts never say Handsontable,
  so the fake transform has a `rescue()`), and the failure paths through `hooks.afterCommit`.
  `test/statement-removal.test.mjs` pins the cut of a removed statement, with the whole output text, and
  `test/import-removal.test.mjs` the cut of an import that was merged into another (one-line neighbors, blank lines,
  comments, CRLF, a byte order mark, a license comment, a shebang, three runs each).
- `test/grid-this.test.mjs` is the table of the positions of a bare `this` (rewritten, reported, ignored), each run with a
  moved method, a plugin method, and two calls that are only reported. A new position adds a row there.
- `test/receiver-history.test.mjs` is the table behind the receiver rule (see Traps): for every rule that rewrites on a
  receiver (a method move on an instance, a method removal on a plugin, an option rename in the argument of a plugin call,
  an option removal in the object of `setCellMetaObject`, a theme token rename) it runs the same histories of the name
  (`const`, a later assignment in a branch or a closure, a destructuring target, a `for` head, a parameter, a shadowing
  `var` in a namespace or a static block, a `this` member set in a nested object, a nested function, or a getter) and
  expects a rewrite for a name whose every value qualifies and none for any other. A rule on a plugin also gets the
  histories of a name that holds two plugin keys (`otherPlugin`), because every value must be the plugin the rule
  needs, not only a plugin. It also runs the writes of a `this`
  member from outside its class (`a.r = v`, `a['r'] = v`, `Object.assign(a, { r })`, a subclass, a field of another
  class, `defineProperty`), and has a block for `.hotInstance` (the wrapper shapes that must still rewrite, and the
  definitions that end the trust) and one for the host of `getPlugin()` (an instance, a name like a grid, a global, a
  local object, an import).
  `test/numeric-format-culture.test.mjs` pins the levels of the `numeric-format-culture` move and its note,
  `test/shared-objects.test.mjs` the uses of a variable that hold an object and the spreads, and
  `test/custom-reader.test.mjs` pins the custom reader check, `test/jsx-todo.test.mjs` the JSX text guard, and
  `test/scope.test.mjs` `referenceSpace()` and the hoisting of `var`.
- `test/leading-trivia.test.mjs` pins the start of a printed file (see Traps, "What stands before the first statement"):
  a shebang, a byte order mark, a license comment, `// @ts-check`, and a directive prologue come out of a rule that merges or
  removes the first statement as they went in, in LF and CRLF, and a lost comment or directive fails the file.
- `test/encoding.test.mjs` (a non-UTF-8 file of every kind is skipped with its bytes kept, a byte order mark stays in a
  script, a stylesheet, and a `package.json`, a file that cannot be written is a `write-error`),
  `test/redaction.test.mjs` (a token in a dependency spec never reaches the console, the report file, `--dry-run`,
  or standard error), `test/report-target.test.mjs` (a `--report` target is checked before any file changes, and a
  report that fails after the run does not hide the summary), `test/git-config.test.mjs` (a repository whose
  configuration names a program for `core.fsmonitor` or a pager runs none, a `post-index-change` hook does not run (git runs with `--no-optional-locks`, so `git status` does not refresh a stale index), and `GIT_DIR`, `GIT_WORK_TREE`, and
  `GIT_INDEX_FILE` in the environment of the run, as a git hook sets them, do not point the guard at another repository;
  `GIT_PREFIX` has no effect on the commands the tool runs that a test can see), and `test/scan-complexity.test.mjs` (the
  `<script>` scanner and `blankToolComments()` return what the expressions they replaced returned, on random text, and
  four times the adversarial text is four times the work, counted and not timed: see below) are the CLI-level pins. They spawn the real bin through
  `test/helpers/plain-project.mjs` (`inPlainProject()`, `migrate()`).
- `test/scan-complexity.test.mjs` counts, it never times. `test/helpers/work-meter.mjs` (`measureWork()`,
  `measureGrowth()`) wraps the methods of `String.prototype` and `RegExp.prototype` and adds up what each call reads or
  copies, so a scan that starts again for each item grows with the square of the input and a linear one with the input
  (four times the text must cost at most five times the work). It cannot see a loop that indexes a string or a
  catastrophic pattern, so `scanScripts(source, stats)` also reports its own steps, and a pattern that backtracks is
  held by the comparison with the expression it replaced. A new scanner adds its adversarial shapes there, at the
  small sizes the counts need (a quadratic scan must fail the count and not read a megabyte first). A wall-clock limit
  fails a loaded runner and passes a regression that is only a few times slower, so none belongs in this suite.
  A walk of the syntax tree is counted too (`countTraversals()` wraps `PathVisitor#visit` of ast-types), because the work
  meter cannot see it: the tests compare a part with 2 and with 20 copies of each detect matcher, and a file with 10 and
  with 80 grids that each spread a different constant. A test of a very long line proves the file was not read by a
  syntax error that would show as a `parse-error`, never by a clock.
- `test/interrupt.test.mjs` pins Ctrl-C (see Run model, step 6): `run()` with a `signal` finishes the file it is on and
  starts no other (the signal is raised from `hooks.beforeRename`), skips the `package.json` pass, and leaves no temporary
  file; `main()` prints one line on standard error and exits 130; `interruptedLine()` gives the undo advice for git, a dirty
  start (`--allow-dirty`), and no git; and a child process of the real bin gets a real SIGINT (skipped on Windows, where
  `kill('SIGINT')` ends a process without a handler). `test/helpers/slow-rename.mjs` is the `--import` preload that makes
  every `rename` wait, so the run cannot finish before the signal. `test/broken-pipe.test.mjs` closes the read end of the
  standard output of the real bin: a dry run and a run that wrote every file end with no stack trace and the exit code of the run.
- `test/write-safety.test.mjs` pins the write: `writeFileSafely()` (temporary file and rename, the mode kept exactly under a
  umask that would cut it, a file
  that changed after the read refused, a link or a read-only file refused, no temporary file left), a failed or refused
  write not counted as a rewrite, the `resolvesInside()` check at its call site in `run()` (an injected
  `hooks.discover` list that holds a link to a file or directory outside the project, and a file that becomes a link
  between the read and the write), and the `--report` target as the file system sees it (hard link, letter case, an
  existing file of a handled type, a link on the path), and a project reached through another spelling of its path (a link).
  `test/report-target.test.mjs` also holds that a file git tracks, in any directory and spelling, is never the report. `hooks.discover` and `hooks.beforeRename(file)` of `run()` are
  the injection points of these tests and exist for nothing else.
  `test/discovery-guards.test.mjs` pins `findExecutable()` with an injected `PATH`, `PATHEXT`, and file system (an entry
  inside the project, a link to one, and any `node_modules` directory is skipped, and a file system root as the project
  excludes nothing), git started from `PATH` and never from the project or an absolute entry of `PATH` inside it, the clean-tree guard under `status.showUntrackedFiles=no`, the ignore
  rules of git as the file list (the global file included), the "No files to migrate." note and its reasons, a project
  that an outer repository ignores, submodules and embedded repositories, the walk's skipped directories outside git,
  and that discovery drops a link on its own. `test/report-text.test.mjs` pins `src/lib/markdown.mjs` and the report
  as text (see Traps). `test/line-endings.test.mjs` pins `src/lib/line-endings.mjs`.
- Every test that spawns git, or runs the tool in a repository, imports `test/helpers/git-env.mjs`, which sets
  `GIT_CONFIG_GLOBAL` to an empty file, `GIT_CONFIG_NOSYSTEM=1`, and `HOME`, `XDG_CONFIG_HOME`, and `USERPROFILE` to a
  directory with nothing in it, for the test process and its children (`isolatedGitEnv()` for an explicit `env`). A
  developer's `core.excludesFile` or `status.showUntrackedFiles` otherwise fails ten tests. A test in
  `discovery-guards.test.mjs` fails for a file that spawns git without it (`exec`, `execSync`, `execFile`, `execFileSync`,
  `spawn`, or `spawnSync` of `'git'`, in any quote style).
- A test that reads a file of the monorepo (a guide, a core source) calls `skipWithoutFile()` or `skipWithoutGuides()` of
  `test/helpers/guide-source.mjs`: it skips outside the monorepo and **fails** inside it, where `IN_MONOREPO` is the
  presence of the root `pnpm-workspace.yaml`. A moved guide must never turn its anchor checks into skips.
  `test/helpers/code-text.mjs` (`withoutComments()`) reads comments the way the language does (the parser of the tool,
  postcss, and the SFC blocks), and `safety.test.mjs` and the fixture sweep for a license key or a sanitizer use it.
- `test/docs-structure.test.mjs` fails on a repeated `# ` title or a repeated `## ` heading in `AGENTS.md` and
  `README.md` (the file was once spliced into itself); it reads fenced blocks as CommonMark does, so a shorter fence, or one with an info string, inside a block does not end it.
  `test/docs-page-guard.test.mjs` ties the guide page of the
  codemod to `package.json`: while `private` is `true` the page must open with the "not on npm yet" warning and the
  command that works from the repository, and once `private` is gone the warning must be gone. **Publishing the package
  means removing that warning from `docs/content/guides/upgrade-and-migration/migration-codemod/migration-codemod.md`.**
  `test/workflow-gates.test.mjs` pins what `checks.yml` and `lint.yml` do for the codemod: the lockfile is in the
  `test-codemod` filter, and the `Codemod tests` step of the `core` job runs only on `inputs.run-codemod`.
- `test/detect-comments.test.mjs` pins the comments the tool writes (never matched by a `regex` or an
  `unlessFileMatches`), the `regex` modifiers `in: "strings"` and `code: true`, and the license key rule on every
  shape. `test/draft19-rules.test.mjs` pins the rule-level behavior of the 19.0 migration that a fixture cannot show in
  three runs: variables passed to an export call, aliases of `helper.sanitize`, imports of `Loading` and `Dialog` (with
  `registerAll*` calls, `require()`, comments, and nested blocks), the menu item places, template attributes, and the names
  in a TODO.
- `test/literals.test.mjs` pins the literal invariant (see Traps): a matrix of literal shapes in files indented with
  spaces, tabs, and CRLF, the deliberate-edit cases, `guardLiterals()` itself, and a sweep that compares the template
  literals and multi-line strings of every fixture input with its output. It reads literals through
  `test/helpers/literals.mjs`, a plain parser walk that does not use `src/lib/literals.mjs`.
- `test/indirect-sites.test.mjs` pins the code that holds options without showing it: the one-hop resolver, the custom renderer and file-read guards of `numericFormat.culture`, references and spreads as the value, the unrecognized-holder reports, wrapped selectors, indirect column-move hooks, dates from variables, and the marker of an entry inside a template literal.
- A rule for a change that the migration guide does not describe sets `"inGuide": false`. Its entries and TODO comments then carry no guide link (`18.0.0/core-undo-methods`, `18.0.0/export-column-headers`). A rule with neither `guide` nor `inGuide: false` links the guide page without an anchor. A rule that sets both is a manifest error (`validateRule()`).
- `test/suggest.test.mjs` pins each suggester of `src/lib/suggest/` by table (the exact code per input, and `null` for
  every input outside the table), the registry, and `suggestionProblems()`. Its last block parses every suggestion in
  the place it is meant for (between two keys of an object, between two JSX attributes with the tsx parser, as an object
  alone, CSS with postcss), checks that `Intl` resolves each option as written, and prints only the numeric dates, whose
  order and separators every ICU version writes the same way; any other formatted output differs between Node versions
  and platforms, so no test reads it. `test/report-suggestion.test.mjs` pins the `suggestions` of an entry in the console and
  Markdown reports, in `--json`, through the command line and the real executable, that a suggestion never reaches the
  file, the `suggest` field of a rule (unknown name, a suggester of another kind, a rule that rewrites, the schema enum
  against `SUGGESTERS`), and the list of shipped rules that carry one. The `suggest-*` fixtures of 18.0.0 match
  `suggestions` in `report.json` (`fieldMatches()` in `test/helpers/fixtures.mjs` compares a list by content, and
  `"suggestions": []` says that a spot gets none).
- `test/rule-example.test.mjs` pins the `example` field of a rule: `exampleProblems()` (valid, wrong type, empty, missing
  `after`, unknown key, and the parity with the schema), the runner passing it to every entry of the rule, the console and
  Markdown reports (once per group, also when the group is cut at the limit, a fence that no line of the example can close,
  a rule without an example unchanged), the `--json` entry (present with `before` and `after`, `before` left out when
  absent, no key without an example, `SCHEMA_VERSION` still 1), the content of every shipped example (no `sanitize(`,
  `licenseKey`, evaluation key, or Browserslist; none on a never-insert rule; none on a rule that rewrites), and the
  command line (console, `--report`, `--json`, the real executable).
- `test/manifest.test.mjs` checks every rule's `guide` anchor against the headings of the guide page with
  `checkAnchors()` in `test/helpers/guide-anchors.mjs`, which owns the one slug function of the tests (`anchorsOf()`,
  `anchorListOf()`), and checks the `notAutomated` entries too. `slugOf()` strips inline tags and turns a double hyphen
  into a dash outside a code span, as the site does, and `test/guide-anchors.test.mjs` holds it to the heading ids of
  the built site, kept in `test/helpers/site-anchors/*.json` (one file per migration guide, read from the rendered page,
  never from the Markdown). When a guide gains headings, fetch the built page, extract the ids of its `h2` to `h6`, and
  refresh the file (the 19.0 file was made from the released guide, which was not on the site yet, by rendering the
  Markdown with the Astro processor and the rehype plugins of `docs/astro.config.mjs`, and the same ids came out of
  `slugOf()`; refresh it from the live page once that is published). The test also checks every manifest anchor against
  these ids (a diagnostic for a draft).
  A missing anchor fails for a `released` manifest. For a `draft` one it is a test diagnostic (a line in the test
  output), because the guide of a draft is still edited by other people and a renamed heading there must not fail this
  package's CI. `test/draft-manifest.test.mjs` pins both halves with a temporary manifest and guide, and also pins
  that a draft stays out of a default run and of the default `--to`, and that an empty one is never the end of a run (temporary manifests), that the shipped 20.0.0 is the end of a run with `--include-draft`, that every change of every released guide, and of the 20.0 draft, has a
  rule or a `notAutomated` entry and no entry names a section the guide lacks (a change is a numbered `h2` of a flat
  guide, or a numbered `h3` under an unnumbered `h2` group of a grouped one, never one under "Also new", unless the
  snapshot lists the changes itself in `changes`: `changesOf()` in `test/helpers/guide-anchors.mjs`; read from the snapshot of the headings in
  `test/helpers/site-anchors/`, not from the live guide, which other people edit: refreshing the snapshot is what makes a
  new section need a rule or an entry, and the test prints the live guide's distance from the snapshot as a diagnostic), (`fixtures.test.mjs` holds every rule of every manifest, drafts included, to the `report.json` of some fixture).
  `type-rules.test.mjs` reads one guide of its own (the first
  manifest with type rules), so it does not cover a draft. It also holds every module that a type rule writes an import
  from to an entry point the exports diff found a replacement in, and runs each `namespaceType` rule once per `to.source`.
- A test that checks the behavior of a released range builds its plan from `loadReleasedManifests()`
  (`test/helpers/manifests.mjs`), not from `loadManifests()`: the latter includes every draft, and a draft's rules
  would join the run. `idempotency.test.mjs` keeps the draft rules in a plan of their own (`draftPlan`).

## Layout

| Path | Role |
|---|---|
| `bin/handsontable-codemod.mjs` | Entry. Sets `process.exitCode` from `main()`. |
| `src/cli.mjs` | Argument parsing, `--list`, rendering, exit codes. |
| `src/runner.mjs` | `run()` (disk), `transformFile()` (pure), `resolvePlan()`, `describeRules()`. |
| `src/versions.mjs` | Version parsing, range selection, `--from` auto-detect. |
| `src/manifest.mjs`, `src/manifest.schema.json` | Manifest loading and validation, `RULE_KINDS`. `loadManifests()` also fails for a directory of the versions directory that is not named for a full semver version (a dot-directory is ignored) and for a `twins` id that is no rule of any manifest. |
| `src/types.mjs` | JSDoc typedefs for the contracts below. No runtime code. |
| `src/transforms/index.mjs` | The registry: `KIND_ORDER`, `PHASE_TWO_KINDS`, the module list. |
| `src/adapters/*.mjs` | File type to parts and back (`css.mjs` also exports `CSS_PRECHECK` and `COMMON_NAME_PRECHECK`). `js.mjs` also gives a read-only `template` part to each inline Angular template (see Traps). `template.mjs` gives an `.html` or `.htm` file one read-only `template` part. `vue.mjs` splits a `.vue` file (see Traps; a script block of a Handsontable component, `hotComponent`, is always parsed and marked `setup` for `<script setup>`, see "A template binds the columns of the script"). |
| `src/transforms/detect.mjs` | The `detect` kind: report-only matchers (vocabulary in Traps). `validateDetectRule()` checks a rule. |
| `versions/18.1.0/custom/sanitizer-source.mjs` | Two `custom` rules for the `sanitizer` option, picked by the rule's `mode` (see Traps). |
| `src/transforms/css-variables.mjs`, `theme-tokens.mjs` | `cssVariable` (css, js strings, template report) and `themeToken` kinds. |
| `src/lib/string-literal.mjs` | `replaceStringLiteral()`: edit a string literal and keep its quote style. |
| `src/lib/literals.mjs` | The literal guard of `printJsPart()`: `intendedLiterals()` (what the final tree holds, JSX texts included), `keepJsxEntities()` (the raw spelling of an unedited JSX text, before printing), `guardLiterals()` (compare with the printed text, repair or throw), `linesInsideLiterals()` (for `restoreTabs()`), and `templateRaw()` / `stringRaw()`, which a transform uses to read the text of a literal it edits (see Traps). |
| `src/lib/tool-comments.mjs` | `blankHtmlComments()` (the `<!-- -->` comments of a template, as spaces, for a `regex` with `code: true`) and `blankToolComments()` (the `TODO(handsontable-codemod ...)` comments of the tool, as spaces, line breaks kept) and `blankCodeComments()` (every comment of a js part, read with the parser on the original text, so the offsets are real in a tab-indented file). |
| `src/lib/todo.mjs` | The writer of TODO comments in the AST, and the only source of their text (`formatTodo()`; `carrier.mjs` places the same text after printing): `shortenAdvice()`, `formatTodo()`, `addJsTodo()` (a `//` comment, or a JSX comment for a `JSXElement` path), `addCssTodo()`, and `collectComments()` for the dedupe. |
| `src/lib/text-file.mjs` | `readUtf8()`, `decodeUtf8()`, `stripBom()`, and `formatSize()` (`runner.mjs` re-exports it): every file the tool reads as text goes through the strict decoder, which throws `NotUtf8Error` (the runner turns it into a `skipped-file` warning) and keeps a leading byte order mark as `U+FEFF`. |
| `src/lib/regexp.mjs` | `escapeRegExp()`. |
| `src/lib/redact.mjs` | `redact()`: `scheme://user:TOKEN@` becomes `scheme://***@` (a scheme is required, so `//@ts-ignore` and `//@flow` stay, and a protocol-relative `//user:TOKEN@host` is not read), and the value of a query or fragment parameter whose name holds `token`, `key`, `secret`, `pass`, `auth`, `sig`, or `pwd` (`?token=`, `&npm_token=`, `#accesskey=`) becomes `***`. A secret in a URL path cannot be told from a path segment, so `unifiedDiff()` (`diff.mjs`) shows the value of every `package.json` pair that holds a URL or repository address (`isLocationSpec()`) as `***` in each line it prints, and a message about a Handsontable dependency still names the spec as written. Applied where a dependency spec is named in a message, and again to everything `cli.mjs` writes and to both renderers, so a new message cannot leak. |
| `src/lib/inline-script.mjs` | `scanScripts()` (the `<script>` elements of an HTML text, found with indexes and a memo, not a backtracking expression, and `scanStyles()`, the `<style>` elements, one left-to-right pass; an optional `stats` object counts its steps for `scan-complexity.test.mjs`) and `createLineCounter()` (lines for offsets that grow, one read of the text). Used by `adapters/template.mjs` and the `missingOption` check of `detect.mjs`. |
| `src/lib/anchor.mjs` | Where a comment about a property can go: `enclosingAnchor()`, `hasOwnLines()`, `anchorForProperty()`. |
| `src/lib/option-sites.mjs` | `templateOptionSites()` (wrapper tag attributes in template text) and `dynamicOptionSites()` (assignments and `setCellMeta()`), shared by `options.mjs` and the `detect` `property` matcher. |
| `src/adapters/unsupported-style.mjs`, `unsupported-markup.mjs` | `.less`, `.styl`, `.stylus`, `.sass`, `.pcss`, `.postcss`, and `.svelte`, `.astro`, `.mdx`: never parsed, only reported through `skipReason` when the text names Handsontable or a theme variable. |
| `src/lib/spots.mjs` | The places one report entry is about: `spotsOf()`, `withSpots()` (a collapsed entry cut down to some of its lines), and `withMatchCount()` (the "This part has N matches." sentence). Used by the twin merge of `runner.mjs` and the collapse of `detect.mjs`. |
| `src/lib/safety.mjs` | The meaning of `safe`: `rewrites(rule)`, `modeOf(rule)`, `requiresSafe(kind)`, `reportInstead()`. |
| `src/lib/json-edit.mjs` | `JsonDocument`: edits a `package.json` by offset (`setString()`, `addMember()`, `renameMember()`, `removeMember()`), `scanJson()`, `memberPosition()`. Every edit is verified against the parsed model. |
| `src/lib/css-edit.mjs` | `CssDocument`: edits a stylesheet by offset (`replaceInDeclaration()`, `replaceInAtRule()`, `insertCommentBefore()`) and prints the original text with the edits spliced in. `print()` parses the result again and compares it with the postcss model. |
| `src/lib/validate.mjs` | `problemsOf()` and `assertRenameOrRemoval()`, the helpers behind the `validate(rule)` hook of a transform. |
| `src/lib/rename-key.mjs` | `renameKey()` and `removalAdvice()`, shared by the option, theme token, and CSS transforms. |
| `src/lib/resolve.mjs` | `createHop()`: the one-hop resolver of a file. `hop()` follows an identifier or a member read (`PRESET.chf`) to the value a `const` of the same file holds, through `as const`; `stringOf()` reads the string behind it; `spreadsOf()` resolves the spreads of an object, and `{ exact: true }` answers `null` for an object the file changes. `createHop(j, root, { stable: true })` is for a caller that never edits the tree (`detect`): the identifiers are then indexed by name once (`identifierIndex()` in `scope.mjs`), so asking about many bindings costs one walk. Leave it off in a transform that edits, because the index holds the paths as they were. Nothing else is followed (see Traps). |
| `src/lib/hot-bindings.mjs` | What a file binds to Handsontable: `collectHotBindings()` (`isInstance()`, `isPluginReceiver()`, `isPlugin()`, `valuesOf()`, ...), `isUnresolvedReceiver()`, and `receiverOfGrid()` (`instance`, `other`, or `unknown`, for a call that only the grid answers to). Every question about a name is answered from its whole history (see Traps). |
| `src/lib/grid-this.mjs` | `createGridThis()`: the functions that get the grid as `this` (hooks and the functions of a menu item), used by `collectHotBindings()` only (see Traps, "A bare `this` is the grid in a hook"). |
| `src/lib/holders.mjs` | `createHolders()`: `heldBy(objectPath)`, the other uses of the variable, member, or export that holds an options object, and the objects that spread it (see Traps). |
| `src/lib/custom-reader.mjs` | `createReaderFinder()`: the one check "could custom code read this option of this object or element" behind `readerAdvice` (see Traps). |
| `src/lib/facts.mjs` | `addFact(ctx, name, line)`, `hasFactFor(ctx, name)`, and `factSite(ctx, name)`: facts keyed by name and directory, with the file and line of the first sighting (see Traps). |
| `src/lib/marker.mjs` | Where a generic TODO marker goes: `createMarkerIndex()` (a report line to its anchor and the nodes above it, `anchorsAbove()`), `markerTargets()` (the climb from a node to a property, array element, statement, or JSX element), and `cssTargetAt()`. |
| `src/lib/carrier.mjs` | `MarkerCarriers` and `spliceCarriers()`: the edits that recast would lay out again are made as text after printing. A marker on an untouched one-line array element, a marker on an untouched one-line statement, and the removal of an expression statement (see "TODO comments"). |
| `src/lib/dependency-range.mjs` | `planRange(spec, target)`: rewrite, keep, skip, or report a `package.json` range. `isSourceSpec()` (a path, URL, git, `workspace:`, `catalog:` spec: no version in it), `parseCatalogSpec()`, and `aliasRange()` are shared with `versions.mjs`. |
| `src/lib/pnpm-catalog.mjs` | `parseCatalogs()` (a line scan of the `catalog:` and `catalogs:` blocks of a `pnpm-workspace.yaml`, no YAML dependency) and `findCatalog()` (the nearest workspace file between a `package.json` and the project directory). |
| `src/transforms/package-rename.mjs` | `packageRename`: the module names of a renamed package in scripts and stylesheets, and a report for every other place. It runs first (see "The 6.2 to 7.0 migration"). |
| `src/transforms/import-source.mjs`, `export-rename.mjs`, `namespace-type.mjs`, `export-removed.mjs` | `importSource`, `exportRename`, `namespaceType`, and `exportRemoved` (rule shapes in Traps). |
| `src/lib/type-rules.mjs` | Shared by those four: `*` module and path patterns, option keys and advice placeholders, `chooseSource()` (which candidate module a name is imported from), `reportOpaqueReferences()`. |
| `src/transforms/methods.mjs`, `call-unwrap.mjs` | `methodRemove` and `methodMove` (receiver rule, see Traps), and `callUnwrap`. |
| `src/transforms/options.mjs` | `optionRename`, `optionMove`, `optionRemove` on option objects, wrapper attributes, and `context.callArg` arguments (see Traps). |
| `src/transforms/dependencies.mjs` | The `dependency` kind: range bumps, `add`, `reportMissing`, `reportPresent`, `replaced`, and `facts` (item fields in "Rule fields by kind"). `matchesWhen(j, root, when)` is the fact matcher. |
| `src/json-output.mjs` | `--json`: `wantsJson()` and `wantsList()` (the token `--json` or `--list`, bare or with a value (`--json=1`), before a `--`, in the raw arguments, so a `parseArgs` error honors it and gets the document of its mode: `--json=1` is a usage error that says the flag takes no value, and it comes as the document), `runDocument()` (its `error` says how many files could not be read or written), `listDocument()`, `errorDocument()` (one shape per mode, nothing found for an error), `cleanDeep()` and `serialize()` (entries and diffs are ordered by code unit, `byCodeUnit()`, never by `localeCompare()`: the locale of the machine must not change a document; every string through `redact()` and `plainText()`, then `JSON.stringify`). File names in the document (`file`, `files`, `changedFiles`, `skipped[].file`, `changes[].file`) go through `plainName()` first, so a name reads `a\x0ab.js` in every output (the console, the Markdown report, JSON). The diff keeps the quoting of git, which `git apply` reads. Fields are documented in the README. |
| `src/lib/browserslist.mjs` | The `browserslist` check of `dependencies.mjs`: `queriesOfRc()`, `queriesOfPackage()`, `scopesOfRc()`, `scopesOfPackage()` (the queries by environment), `splitQueries()`, `judgeQueries()`, `judgeScopes()`, and `findBrowserslistFiles()` (the runner's read of the files that apply to a `package.json`, as Browserslist looks for them: `.browserslistrc` and `browserslist` in the nearest directory from the package up to the project directory that has one, or none when a `package.json` with a `browserslist` key stands first; no link followed; a file it cannot use comes back with `skipped`, the reason, and the transform reports it as a `skipped-file` warning). |
| `src/report.mjs` | `noRuleLine()` and the closing "Changes with no rule" section of `renderMarkdown()` (from `notAutomated`). `Report` (dedupe, `scope: 'run'` entries kept once with their `files`, ordering by version then rule id, `notes` for the top of the report), `renderConsole()`, `renderMarkdown()` (title with the versions and the date), `summaryLine()` (both renderers print it), `clusterByMessage()` (a message that several locations share is printed once, then the locations), `SKIPPED_RULE_ID`, `BELOW_FROM_RULE_ID`, `REVIEW_NOTE`, `compareRuleIds()`, and `counts()` (`changed`, `manual`, `review`, `warning`, `notes`, `marked`, `markedReview`: an entry with `scope: 'run'` is a note and is counted as one, whatever its severity, in none of the others). `byRule(select)` makes the groups of the console and Markdown reports (each group carries the `example` of its rule, printed once under the guide link by `consoleExample()` and `markdownExample()`, never once per entry): the entries that are not `review` first, then a group "To review"; the notes are not in a group, they stand under "Read once". `failedFiles()` names the files with a read, parse, or transform failure and the files with a `write-error`. |
| `src/discover.mjs`, `git.mjs`, `diff.mjs` | Support modules. `git.mjs` resolves git once per `PATH` through `gitExecutable()`, lists the dirty paths with `--untracked-files=all`, and answers `isIgnored()`. |
| `src/lib/find-executable.mjs` | `findExecutable(name, { env, platform, isFile })`: the first match in the absolute entries of `PATH` (an empty or relative entry and the current directory are never searched; on Windows only `.exe` and `.com`, `Path` in any case). |
| `src/lib/safe-write.mjs` | `writeFileSafely(path, expected, output)`: temporary file, a last read of the target against `expected`, `rename`, the mode kept. `StaleFileError`. `writeReportFile(path, output)` writes the `--report` file the same way (a new file through a temporary file and a `rename`, an existing one through `writeFileSafely()`). |
| `src/lib/suggest/*.mjs` | The suggesters behind the `suggest` field of a rule: pure functions from plain values (no AST) to a code string or `null`. `index.mjs` holds the registry (`SUGGESTERS`, each with the rule kinds it serves), `suggestionProblems()` (the check of `validateRule()`), and `suggestFor()`; `numbro.mjs`, `moment.mjs`, and `wrapper-border.mjs` hold the tables, `format.mjs` prints the code for its place (`printSuggestion()`: object keys, JSX attributes, or a bare object). |
| `src/lib/markdown.mjs` | `codeSpan()` (a fence that fits the text), `codeBlock()` (a fenced block for the `example` of a rule: at least three backticks and one more than the longest run in the text, so no line can close it), `collapseBlankLines()` (the one blank line of the Markdown report, cut as CommonMark reads fences: nothing inside a fenced block changes), `markdownText(text, quoted)` (the message of an entry as Markdown that renders as text), and `plainText()` / `plainName()` (every Cc, Cf, Zl, and Zp character, and a lone CR, as `\x1b`, `\u202e`, or `\u{e0041}`: one rule for every output; `plainName()` also spells the line feed and the tab). A user-typed value that a message quotes (a path argument, an option, a command, a `--report` path, an unknown rule id, a version) goes through `plainName()` first, so a line break in it never reaches a message raw. |
| `src/lib/line-map.mjs` | `createLineMap(before, after)`: a line of the text a run read to its line in the text it wrote, for `lineAfter` and `linesAfter` of a `--json` entry (see "The transform contract"). |
| `src/lib/line-endings.mjs` | `restoreLineEndings(source, printed, working)`, `dominantBreak()`, `splitLines()`: the line endings of a printed js part (see Traps). |
| `src/lib/leading-trivia.mjs` | `splitBom()`, `maskShebang()` and `unmaskShebang()`, and `assertLeadingTrivia()`: what stands before the first statement of a printed js part (see Traps). |
| `src/lib/unreached-package.mjs` | `unreachedPackageNotes()`: the note for the `package.json` above a folder of the run, which phase 2 never reads. |
| `versions/<semver>/` | `manifest.json`, optional `custom/*.mjs`, optional extra rule files, `__fixtures__/`. |
| `tools/derive-type-map.mjs`, `tools/derive-css-variables.mjs` | Dev-only. They read two extracted `npm pack` packages as data and write the exports diff of a version and the `cssVariable` removal rules of 17.0 (`versions/17.0.0/rules/css-variables.json`). Not part of the package. |
| `test/*.test.mjs`, `test/helpers/` | Tests (`node:test`). Helpers are not listed in the test script. |

## Run model

1. `resolvePlan()` loads every manifest, resolves `--from` and `--to`, and selects manifests with
   `from < version <= to`. A partial `--from` stands for the end of its line (`17` means "any 17.x"), a partial
   `--to` for the highest known manifest of that line (`18` means the latest 18.x). `--from` falls back to
   `node_modules/handsontable/package.json` (or `handsontable-pro`, see "The 6.2 to 7.0 migration"; searched up to the project directory only, never above it), then the
   `package.json` range minimum. When both name a version and the range does not admit the installed one, it is a usage
   error that asks for `--from`. `--to` defaults to the latest
   `released` manifest, or to the latest manifest of any status with `--include-draft` (`defaultTo()`), and a manifest
   with no rules never counts: an empty draft is not the default target (the shipped 20.0.0 has rules, so it is; a
   temporary manifest in `draft-manifest.test.mjs` keeps the empty case covered). The run says it ends at `endsAt` of
   `resolvePlan()`, the newest selected manifest that has rules (the `to` of the report, of the JSON document, and the
   version in "Migrated up to"); an explicit `--to` of its line with `--include-draft` may still select an empty draft, and the notes
   say that it has no rules yet. `draft` manifests need `--include-draft`.
   `--only` takes a full rule id or a prefix that ends in `*`. A pattern that selects no rule in range is a usage error,
   and when it selects a rule of a draft manifest that the run leaves out, the error names the draft and `--include-draft`,
   also when the range is empty (`--from 19.0` with the pattern of a draft that has rules: `draftsOfOnly()`; the pattern of a draft with no rules is an unknown id).
   A range with no manifest (`--from` not below `--to`) is a usage error that lists the known migrations. The
   auto-detect (`detectProjectVersion()`) runs once per path argument, from the path up to `cwd`, and paths that
   resolve to different versions are a usage error that asks for `--from`.
   The `from` of every manifest says which line it migrates from, and the lowest one is the oldest covered version
   (`oldestCovered()`). A `--from` below it is a usage error that says that no guide covers the versions below it, unless `--allow-uncovered` turns the same text into a note at the top of the
   report. A `--to` on a later minor line than the newest migration in range (`isNewerLine()`) runs up to that
   migration and says so, in the notes and at the top of the report. When the line `--to` names holds a draft that was
   left out, the note says that the draft was skipped and where the run stops, not that no migration is known. An empty range explains itself through
   `nothingToMigrate()`: a version that came from `package.json` or `node_modules` gets "already names", and a
   partial `--from` gets the `--from <minor>` hint taken from the `from` of a manifest. A `handsontable` range that
   names no version (`latest`) is a usage error that asks for `--from`. With no `--from` and no range at the path or above
   it (a monorepo root), `scanPackageVersions()` reads the `package.json` files below the path arguments: different
   versions are a usage error that lists the packages, equal ones become the `--from` and the note names the files.
   `minimumOfRange()` takes the lowest bound over every `||` alternative (`^18 || ^17` is 17, the highest bound inside
   one: `>=17 >=17.2` is 17.2) and returns `null` when an alternative has no lower bound (`<18`, `*`, `x`), uses `>`, or
   holds a token that is no comparator (`latest`), via `rangeFloor()` in `lib/dependency-range.mjs`.
   A spec that points at a source is not a version: `minimumOfRange()` returns `null` for `file:`, `link:`, `portal:`,
   `workspace:`, `catalog:`, git, `github:`, URL, path, and `owner/repo` specs (`isSourceSpec()`), so detection says
   "... is not a version. Pass --from." and `scanPackageVersions()` skips them, and names the first one when no
   package names a version. An `npm:` alias reads the range after its last `@`.
   `plan.fromText` carries the resolved `--from` to the transforms as `ctx.fromText`.
   A `dependency` range below `--from` (`lineBelowFrom()`: an earlier line that does not admit the `--from` version)
   is never bumped. `dependencies.mjs` reports one `below-from` warning per `package.json` (`reportBelowFrom()`), the CLI
   repeats it on stderr after the report, and the exit code stays 0. A CDN URL below `--from` gets a sentence in its own
   entry. A `peerDependencies` range below the target is never rewritten: it gets a `manual` entry that says how to widen it
   (`reportPeerBelow()`), and none when it already admits the target.
2. The git guard refuses a dirty tree (exit 2) unless `--allow-dirty`. `status` lists untracked files one by one,
   whatever `status.showUntrackedFiles` says. It does not apply to `--dry-run`,
   `--list`, `write: false`, or a directory outside a git repository, where `onWarning` gets a one-line notice before
   the first write. An untracked file at the `--report` path (`reportPath`) is not a change. After the status check,
   `hiddenPaths()` (`git ls-files -v`: a lowercase tag or `S`) refuses a tracked file under the directory that is flagged
   `assume-unchanged` or `skip-worktree` and exists on disk, because `git status` never lists an edit to it (a flagged
   path that is not on disk, as a sparse checkout leaves, is no risk); `--allow-dirty` overrides it. `isGitRepo()` answers `false`
   for git's "not a git repository", for a git that cannot start, and for no git program, each only when no `.git` entry
   (a directory, or the file of a linked work tree or a submodule) stands at or above the directory (`directoryWithGitEntry()`:
   git also says "not a git repository" for a corrupt `.git/HEAD` or a `GIT_COMMON_DIR` that does not exist). It throws
   `GitNotFoundError` (a `GitError`) for no git program with such an entry, and `GitError` for a git that cannot start
   or says "not a git repository" with such an entry, and for any other failure of `rev-parse` (git's own message): `run()` then
   refuses a write unless `--allow-dirty` (exit 2, the message says that git was not found, or what git said), and
   otherwise reads the files without git and adds a note. Git runs with `LC_ALL=C`, because that one message is matched
   as text.
3. `discover()` lists files (`git ls-files -z --cached --others --exclude-standard`, or an fs walk). "Ignored" is what
   git says, so the global ignore file counts and the file list agrees with `git status`. A project directory that an
   outer repository ignores gets an empty list, and `git check-ignore` confirms it, so the directory is walked and a note
   says so (`git diff` will not show the changes). A git entry that no adapter handles and that is a directory is a
   submodule or an embedded repository: it goes to `skipped` with `kind: 'repository'`. Outside git the walk also skips
   every dot-directory and `BUILD_OUTPUT_DIRECTORIES`, and reports a skipped directory that holds a readable file
   (`kind: 'directory'`, found by `holdsCandidate()`). A directory the walk cannot read (below the start: `EACCES`, a race
   with a removal) goes to `skipped` with `kind: 'unreadable'` and the error code as `reason`, and the walk goes on; the
   directory the walk starts from rethrows, and `discover()` turns that into a `UsageError` (exit 2) that names the path and
   the reason (`readFailure()`). A path argument is read in the letter case the file system stores
   (`realpathNative()`), with a note. `discover()` fills `notes` and `reasons`: when no file is found at all, `run()`
   adds "No files to migrate." and the reasons to `result.notes` and `report.notes` (exit code 0, justified in the
   README). It drops
   `node_modules`, `dist`, `build`, `coverage`, `.git`, `*.min.*`, `*.d.ts`, files deleted on disk, and any
   extension no adapter handles. JSON is limited to `package.json`. A file named on the command line bypasses the
   generated-output filter (`dist`, `*.min.*`, `*.d.ts`), but not the two rules of the directory form: a file below
   `node_modules`, and a file that git ignores in a repository (`isIgnored()`), is never read, and the reason goes to
   `reasons` as for a directory. It never follows a symbolic link: a link to a file or a directory, a path argument that
   is one or sits below one, goes to its `skipped` list and the report shows it under "Skipped files". Git lists a
   link to a directory as one entry without a handled extension, so `directoryLinks()` checks the entries of the git
   list that no adapter handles with `lstat`, and the fs walk checks every entry. A path
   check uses `leavesDirectory()`, so a directory named `..odd` is inside the project. Before a write, `run()` asks
   `resolvesInside()`: the real path of the file must be inside the real project directory. `--report` is refused
   (exit 2) when its target is a symbolic link or sits below one (`linkOnReportPath()`: a link at or below the project
   directory, the target itself, or a link outside the project that makes the directory of a path spelled outside land
   inside it; a link on the part outside the project, `/tmp` on macOS, is the system's business and never refused; the
   message names the link as typed, absolute for an absolute path), a file git tracks, a file the run migrates, an existing file of a
   type the tool handles, a path with a `.git` component, a directory, an existing file that cannot be written, an
   existing file that is not empty and whose first line is not the report title (`REPORT_TITLE` in `report.mjs`,
   `isPreviousReport()`: only the file of an earlier run is replaced, inside the project or outside it), or a file in a
   directory that does not exist or cannot be written (`assertReportTarget()`, before any file changes). The same file is decided by
   `isSameFile()`: the real path as the file system stores it (`realpathNative()`) or the same device and inode, so
   another letter case and a hard link do not get past `files.includes()` or `git ls-files`, which compare strings. Every git
   command goes through `git()` in `git.mjs`, which adds `--no-pager` and `-c core.fsmonitor=false`: a repository can
   set `core.fsmonitor` to a program that `ls-files` and `status` run. A clean filter still runs in `status`, and
   cannot be turned off without marking every Git LFS file as modified, so the README says to run the tool only in a
   repository you trust. The skipped entry of a link says where it points when the target is inside the project
   (`linkMessage()`), and whether the run migrates it.
4. Phase 1 visits every file through `transformFile()`: adapter by extension, skip when no selected rule has a
   registered transform for the adapter's kinds, skip when the adapter's cheap `precheck` regex does not match,
   parse once, run versions ascending and kinds in `KIND_ORDER`, print only parts that called `markChanged()`.
   Parse and transform failures become `parse-error` and `transform-error` warning entries, the file is left
   byte for byte alone, and the run ends with exit code 1. A file above `MAX_FILE_BYTES` (1 MB, `--max-file-size`) is
   not read and becomes a `skipped-file` warning, as does a file with a line of more than `MAX_LINE_LENGTH` (20,000)
   characters (`hasVeryLongLine()`, phase 1, a `package.json` exempt), because the size cap does not bound the cost of
   a one-line bundle, and as does a file that is not valid UTF-8 (`readUtf8()` in
   `lib/text-file.mjs`, phase 1 only). A write goes through `writeFileSafely()`: a temporary file in the directory, a last read of the target that must still
   be the text the tool started from (else a `write-error` that says the file changed while the tool ran), `rename`,
   the mode kept. A write that fails or is refused is a `write-error` warning, the file is not counted as changed, its
   `changed` entries are dropped from the report (`withoutApplied()`, which also clears `marked`), and the run ends
   with exit code 1. `transformFile()` also turns what an adapter cannot read into
   `skipped-file` warnings: `skipReason` (whole file), `handle.skippedBlocks` entries with `relevant: true` (Vue), and
   `skipNotes(source)` (inline scripts of an HTML page). The report lists them under "Skipped files".
5. Phase 2 visits only `package.json` files and runs the kinds in `PHASE_TWO_KINDS` (`dependency`) after phase 1
   has filled `ctx.facts`. Before phase 1 the runner records the directory of every discovered `package.json`
   (`registerPackageDir`), so a fact is credited to the nearest `package.json` above the file it came from.
   A phase 2 module that needs facts declares `scan: { fileKinds, precheck? }` on the transform: phase 1 then also
   calls its `apply`, with its rules, on parts of those kinds, using `scan.precheck` instead of the adapter's.
   That call collects facts and never edits. The `dependency` module is the only user.

6. Ctrl-C. `bin/handsontable-codemod.mjs` aborts an `AbortController` on the first SIGINT (`process.once`, so a second one
   ends the process) and gives its signal to `main()`, which gives it to `run()`. `run()` reads `signal.aborted` only
   between files, in both phases, so the file in progress is written whole (one `rename`) or left alone, and a run that
   was interrupted skips phase 2. It returns `interrupted: true` and `inGit`, `main()` prints `interruptedLine()` on
   standard error and nothing else (no report, no next steps, no `--report` file) and returns 130. The undo advice is
   `git checkout -- .` only for a clean start in git: after `--allow-dirty` it would discard the user's edits and
   outside git there is nothing to restore from. The same bin sets an `error` listener on `process.stdout` and
   `process.stderr` that ignores `EPIPE` (a reader such as `head -1` that closed early) and rethrows anything else, so
   a closed pipe never turns the exit code of a finished run into 1. `main()` stays free of both: it never calls
   `process.exit` and tests inject the writers.

7. Output and exit code, in `cli.mjs`. `run()` returns `exitCode` 0, 1, or 2, and `main()` adds the rest: 130 for an interrupted
   run, and 3 for `--fail-on-manual`. The flag turns a code 0 into 3 when `counts().manual` is above 0 (after the report
   file was written, because a write that fails sets 1), so the precedence is 2 and 130 (they return before the check), then
   1, then 3. A dry run counts. `review` entries, warnings, and `scope: 'run'` notes never count (`counts().notes` is
   their own number: the summary line says `, 1 note to read once`, a `Next:` line points at "Read once", and the JSON
   `counts` has `notes`). A file that could not be written (`write-error`) prints its warning and `N files could not be written`
   on standard error and sets 1, and a file that could not be read, parsed, or transformed does the same (`Warning: file: message`, then
   `N files could not be read, parsed, or transformed`), so a piped run or a `--json` run says on standard error what code 1 is about. A
   `--report` file that cannot be written sets 1 and, with `--json`, the `error` of the document (`reportError`). `--report ''` is a usage error, like `--from ''`. A crash after `run()` ended (an output that throws) exits 1 and, with `--json`, the document
   holds what was written (`changedFiles`) and the message of what was thrown, as a string whatever was thrown; a throw inside
   the visit of the files carries the result so far as `error.partial`. With `--json`, `main()`
   writes the document last, through `emit()`, once per command: the console report, the diff, the summary, and the
   `Next:` lines are not printed, and the `Report written` line goes to standard error. A document is written for every
   way out of `main()` except `--help` and `--version`.

A transform may export `rescue(rules, source, fileKinds)`: the rules that may still run on a file the adapter's `precheck` rejected (`fileKinds` are the part kinds of that adapter).
The runner calls it only for such a file and then runs the module with the returned rules alone, so every other rule
keeps the guard. `detect` is the only user (see the `precheck` field).

`transformFile({ filePath, source, plan, options, facts, registry, phase })` reads and writes nothing. The run
loop and the fixture tests both call it, so a fixture needs no temp directory, no git, and no discovery. Its `hooks`
argument has one injection point, `afterCommit(part)`, which runs for each `js` part after its carriers committed and
before it is printed: a test uses it to break a sentinel and to see the file stay as it was. It exists for nothing else,
like the `hooks` of `run()`.

## The transform contract

Every file in `src/transforms/` default-exports a `Transform` (typedefs in `src/types.mjs`):

```js
export default {
  kinds: ['cssVariable'],     // rule kinds the module handles
  fileKinds: ['css'],         // part kinds it may edit: js, css, vue, json, template
  apply(ctx, rules) {},       // sync or async
};
```

`apply` runs once per part whose kind is in `fileKinds`, once per selected version, with that version's rules of
the module's own `kinds` in manifest order. A module serving several kinds runs once per version, at the position
of its earliest kind in `KIND_ORDER`.

`ctx`:

| Field | Meaning |
|---|---|
| `filePath` | Project-relative path, forward slashes. For extension checks and messages only. |
| `fileKind` | `js`, `css`, `vue`, `json`, or `template`. Always one of the module's `fileKinds`. |
| `source` | Original text of this part. |
| `parser` | `ts`, `tsx`, or `babylon` for a `js` part, `null` for any other kind. |
| `j` | jscodeshift API bound to the right parser. `null` unless `fileKind` is `js`. |
| `root` | Parsed form, edited in place. `js`: a jscodeshift Collection. `css`: a postcss Root. `json`: the parsed value. |
| `report(entry)` | Add `{ ruleId, severity: 'changed' or 'manual' or 'review' or 'warning', line?, message, lines?, scope?, mergeKey?, file?, quoted?, suggestions? }`. `suggestions` is a list of `{ line, code }` (see "Add a suggestion to a report rule"): the runner adds `lineOffset` to each `line`, and a `line` of `null` stays `null`. `manual` entries of a rule whose manifest says `severity: "review"` become `review` in the runner (see Traps, "Two classes of work left to the user"); a transform can also say `review` for one entry of a rule that reports both (the browser check). `file` names a file other than the part's (the `.browserslistrc` of a `package.json`); the runner adds `lineOffset` to `line` as before. `quoted` is kept on the entry, for the Markdown report. The runner fills `file`, `guideUrl`, and adds the part's `lineOffset` to `line` and `lines`. Identical entries collapse. `lines` lists every match of a collapsed group, and the renderers print them. `scope: 'run'` marks a note that is the same in every file (a rule's `note`): the `Report` keeps it once with the list of files, under "Read once", and counts it as a note (`counts().notes`), never as `manual` or `review`. A later entry with the same `mergeKey` in the same part replaces the earlier one, so two migration steps that touch one spot report the net result once. `merge: 'earliest'` keeps the first entry instead: two merge policies exist. `latest` (the default, used by `dependency` bumps) reports the net change with the latest target. `earliest` (used by `detect` rules that share a `mergeKey`) lets the rule of the earliest migration own the id, the message, and the guide link. `todo: false` keeps one `manual` entry out of the code. `markLine` is the line the generic marker is placed from when `line` names a spot inside a literal that cannot hold a comment (a line of a multi-line template literal, a key of a Sass map): the report keeps `line`. |
| `todo(target, ruleId, text, comment?, extra?)` | Leave `TODO(handsontable-codemod <ruleId>): <first sentence of text> See <guide link>` before a js node or path or a postcss node, once, and add a `manual` entry with the whole `text`. `comment` replaces `text` as the source of the comment when the caller has a better short form. The link is added only for a rule with a `guide` anchor. Returns whether a comment was inserted. It calls `markChanged()` itself. `json` gets the entry only. A NodePath of a `JSXElement` or `JSXOpeningElement` gets a JSX comment `{/* ... */}` before the element (or before the expression that holds it) when the element is a child of another element, else a `//` comment on the enclosing statement when it starts at most 3 lines above, else on the element's first attribute. `extra` is `{ suggestions }`: they go on the entry, never in the comment. |
| `comment(target, ruleId, text)` | The comment half of `todo()`: the same TODO comment, no report entry. A removal uses it, so its one `changed` entry carries the advice, and that entry says `commented: true`, so the runner sets its `marked` (the JSON `marker`) under the condition `todo()` uses (a js or css part, markers not off). `counts().marked` stays a count of `manual` entries. |
| `removeStatement(path)` | Remove the expression statement, or the import declaration that `removeNamedImport()` emptied (its `cut` option), at a NodePath of a statement list, and return `true`. The statement is cut out of the printed text, so the statements around it keep their layout (see "TODO comments"). It returns `false` and does nothing for a statement that is not an expression statement of the parsed text, that a rule gave a comment, or that is not an item of a list: the caller then removes it from the tree and moves its comments. `false` for a part that is not `js`. |
| `json` | For a `json` part, the `JsonDocument` that edits the text by offset: `setString(section, name, value)` and `addMember(section, name, value)` return `false` and change nothing when the scan of the text and the parsed file disagree, and the transform then reports `manual`. `null` for every other kind. A transform never prints a `package.json` with `JSON.stringify`. |
| `css` | For a `css` part (a stylesheet or a Vue `<style>` block), the `CssDocument` that edits the text by offset and keeps `root` in step. A transform reads the postcss `root` and edits only through `replaceInDeclaration(declaration, pattern, replacement)`, `replaceInAtRule()`, and `todo()`/`comment()`. Each replace returns `null` (no match), `true`, or `false` (the text at the node's offsets is not what the model says, or the value holds a comment): on `false` the transform reports `manual` and edits nothing. A transform never assigns `decl.prop`, `decl.value`, or `params` itself and never stringifies `root`. `null` for every other kind. |
| `fileSource` | The text of the whole file. A part of a Vue file shares its names with the other blocks and the template, and a rule that adds a name reads them here. |
| `componentTemplates` | For a `js` part, the templates of the same file as `{ source, owner, scriptSetup }` (`ComponentTemplate` in `types.mjs`): the `<template>` of a Vue file (`owner: null`, the whole script is the component; `scriptSetup` says whether the file has a `<script setup>`) and each inline template of an Angular component (`owner` is the class its `@Component` decorates; a template whose decorator decorates no class is left out). Empty for every other part. `analyzeOptionObjects()` reads it (see Traps, "A template binds the columns of the script"). |
| `hotComponent` | `true` for every part of a Vue file whose `<template>` uses a wrapper element or whose `<script>` names `handsontable`, else `false`: every `<style>` block of such a file is a Handsontable stylesheet for a rule with `unmarked`. |
| `projectUsesHandsontable` | For an HTML page, in phase 1 of a plan with a rule that has `unmarked`: `true` when a `package.json` in the page's directory or above it (among the ones the run found) declares `handsontable`, `handsontable-pro`, or a wrapper of either, `false` when they all do not, `null` when none is known or one cannot be read. A page with no mark of its own gets the `unmarked` report only when it is not `false`. |
| `endsAt` | The version the run ends at, as text (`plan.endsAt`), or `''` in a fixture. |
| `cssScope`, `lineOffset`, `fromText` | `'scoped'`, `'module'`, or `null` for the Vue `<style>` block of a `css` part; the part's zero-based line offset (add it by hand when a line is stored outside `report()`); the run's `--from` as text. |
| `catalog` | For a `package.json` in phase 2 that holds a `catalog:` spec: `{ file, catalogs }` of the nearest `pnpm-workspace.yaml` (`catalogs` maps a catalog name, `''` for the default, to package ranges), else `null`. The runner reads it, so a transform stays free of file reads. |
| `browserslistrc` | For a `package.json` in phase 2 of a run whose plan has a rule with a `browserslist` field: a list of `{ file, text }` for the Browserslist files that apply to it (`.browserslistrc` and `browserslist`, in the nearest directory from the package up that has one; the runner reads them, no link followed), `{ file, skipped }` with the reason for one it cannot use (a link, a directory named `.browserslistrc`, above the size limit, outside UTF-8, unreadable: the `dependency` transform turns it into a `skipped-file` warning for a package that depends on Handsontable), else `null` or an empty list. A `package.json` with a `browserslist` key above the package is read from `ancestors`. A fixture supplies it with a file named `browserslistrc` in its directory (one object is the same as a list of one). |
| `ancestors` | For a `package.json` in phase 2: the `package.json` files of the project above it, nearest first, parsed (`[{ file, manifest }]`, `manifest` is `null` for a file that cannot be read as JSON). A fixture has none. |
| `facts` | A `Set` shared across the run. Add `uses-formulas` style keys in phase 1, read them in phase 2. |
| `options` | `{ aggressive, dryRun, todo }`. `todo: false` (`--no-todo`) makes `todo()` and `comment()` write nothing and switches the generic markers off. `markers: false` (tests use it) switches off only the generic markers. Never write to disk from a transform. |
| `derived(key, compute)` | What a transform reads from the tree, kept for the next transform and the next version until `markChanged()` ran: it returns `compute()` for a key, and calls it again only after an edit. `compute()` must be a pure function of the tree, and the caller must not change the value (see Traps). |
| `markChanged()` | Call after every edit of `root`. An untouched part is never printed, so the file keeps its exact bytes. |

Report line numbers are one-based and relative to the part's own source, as the run read it (the runner adds the offset of the part, so a stored `line` is a line of the file before the run). For a file the run changes, `run({ linesAfter: true })` adds `lineAfter` and `linesAfter`, the same spots in the written text (`withLinesAfter()` with `createLineMap()` in `src/lib/line-map.mjs`: a line diff of the two texts, bounded by `MAX_EDIT_LENGTH`, after which `createLineMap()` returns `null` and every entry gets `lineAfter: null` and `linesAfter: []`, and for a rewritten block the order-keeping pairing of its lines with the most words in common (`matchBlock()`, a dynamic programme bounded by `MAX_PAIRS`; a line of code holds a word outside its comments, read with `codeOfLines()`, and is no TODO of the tool; an unpaired line takes the next pair, and a deleted line with none after it the next line of code)). A lone CR, U+2028, and U+2029 count as breaks, as the parser counts them. Only `--json` prints them, so only `main()` with `--json` turns the map on: it costs a diff per changed file. They equal `line` and `lines` in a file left alone, and a note for the whole run (`scope: 'run'`) gets none. `test/line-map.test.mjs` pins the map, `json-output.test.mjs` the field against the written file. The `todo` entry is reported on every
run, while the comment is inserted only once: idempotency means zero changed files, not zero entries. A line number that a
**message** names (`(line N)`, "It is on line N") is the line of the file: add `ctx.lineOffset`, as the runner does for
`line` (a Vue `<script>` block starts below line 1). `test/shared-objects.test.mjs` pins it for the held object, the spread,
and the custom reader.

Rules for transforms:

- Rewrite only what is certain. When there is no type information, report instead of guessing.
- Never insert a sanitizer, and never insert or invent a license key.
- Do not mention tickets, tasks, or reviews in comments. Cite code by a greppable symbol, not by a line number.
- Edit `root` in place, report every edit as `changed`, and leave every other byte alone. In a `css` part edit through
  `ctx.css`, which splices the original text (see the `css` row above).

## Rule kinds and manifest fields

`RULE_KINDS` in `src/manifest.mjs` is the validator's table: required and optional fields per kind, on top of
the common fields (`id`, `kind`, optional `guide`, `safe`, `minConfidence`, `message`, `advice`, `twins`, `twinText`, `severity`, `example`, `suggest`). `safe` is
required for every kind except `detect` and `exportRemoved` (see "The `safe` contract"). The field sets
are provisional. The author of a kind's transform owns its row: add the fields the transform reads and mirror the
change in `src/manifest.schema.json`. Extra properties on a rule are allowed. `test/manifest.test.mjs` pins the
kind list and each required list against the schema, and `KIND_ORDER` against both. It also fails when the schema lists
a field of a kind that the kind's row does not know, so a field added to one copy cannot be left out of the other.
`FIELD_TYPES` has an `index` type (a non-negative integer) for `callUnwrap` `arg`.

`include` files (`{ "rules": [...] }`, relative to the version directory) are appended after the inline rules.
`custom` rules name a module, relative to the version directory, that default-exports
`{ fileKinds, apply(ctx, rule) }`; `src/transforms/custom.mjs` runs it with the same `ctx`.

A transform may export `validate(rule)`: it returns the problems of one rule that the table cannot express (a
`cssVariable` with neither `to` nor `removed`, a `methodMove` with a bad `via`, a `detect` without `message`). The
registry exposes it as `registry.validate(rule)` and `loadManifest()` calls it for every rule that passed the shape
check, so a malformed rule fails `--list` and `manifest.test.mjs` with the rule id and the field, and never shows up
as a per-file `transform-error`. Write the check as a function that throws, use it in `apply`, and wrap it with
`problemsOf()`.

### Rule fields by kind

Fields differ between kinds on purpose (`from` is an option name, a module, or a CSS variable): do not rename a field
across kinds. Every kind also takes the common fields, and `safe` is required except for `detect` and
`exportRemoved`. `*` marks a required field.

| Kind | Fields |
|---|---|
| `packageRename` | `packages*` (old package name to new one) |
| `importSource` | `from*` module, `exports*` (name to `{ to, note }` or `{ removed, advice }`), `fallback`, `moduleRemoved`, `todo` |
| `exportRename` | `source*` (module or list), `from*`, `to*`, `toSource`, `note`, `todo` |
| `namespaceType` | `from*` (path or list), `to: { name?, source }` or `removed` + `advice`, `except`, `positions`, `optionKeys`, `noKeyAdvice`, `note`, `todo` |
| `exportRemoved` | `source*` (module, list, or `handsontable/plugins/*`), `name*`, `advice*`, `except`, `optionKeys`, `noKeyAdvice`, `message` (replaces the lead sentence "is no longer exported from"; same placeholders as `advice`) |
| `optionRename` | `from*`, `to*`, `context: { callArg: [methods], receiver?: { plugin } }` |
| `optionMove` | `from*` (`<option>.<key>`), `to*` (a sibling), `report`, `reportWithout`, `readerAdvice`, `levels`, `levelAdvice` |
| `optionRemove` | `name*`, `todo`, `advice` |
| `optionValue` | `name*`, `from*` (`null`), `to*` (a scalar), `levels`, `unlessFileMentions` (a regular expression on the text of the part: a file that matches keeps its values and the rule reports them, `col-widths-null` says `modifyColWidth|getColWidth`, because 18.1.3 passed `null` to that hook and returned it from `getColWidth()`; a hook written in another file, or under a key built at run time, is not seen, and the changed message says so), `changedMessage`, `leftover` (`manual` or `review`, the class of the entries for the spots the rule leaves), `match`, `files`, `requires`, `unlessFileMatches`, `variableMessage` (the last four go with `match`) |
| `methodRemove` | `methods*`, `receiver*` (`"any"`, `"instance"`, or `{ plugin: key or keys }`), `advice` |
| `methodMove` | `methods*` (old to new name), `via*` (`{ method, args }`), `receiver*` (`"instance"` or `{ plugin }`), `properties`, `undefinedWhen` (when the old member was undefined, for the entry of a guarded or stored member and of an `in` test; default: on 17.x) |
| `callUnwrap` | `callee*` (dotted path), `arg` |
| `cssVariable`, `themeToken` | `from*`, then `to` or `removed` + `advice`; `themeToken` also `callees` |
| `dependency` | `bump`, `rename` (old package name to a name in `bump`), `replaced`, `add`, `reportMissing`, `reportPresent`, `facts`, `browserslist` (item fields below) |
| `detect` | `match*`, `files`, `message`, `severity`, `requires`, `precheck` (regex source, tested without case, only with `requires: "none"` or with `unmarked`: a file the adapter's precheck rejects still runs this rule when it matches), `unmarked` (`{ severity: "review" | "warning", message }`, a stylesheet only: see the traps of the 19.0 migration), `emitsFact`, `unlessFileMatches` (regex on the part text: the rule skips a part that matches), `mergeKey` (rules of other versions with the same key report a spot once, the earliest one wins, up to five matches in a file: use `twins` instead), `todo` (`false` leaves no marker for the rule) |
| `custom` | `module*`, plus whatever the module reads (`mode`, `match`, `files`, `requires`) |

`dependency` item fields: `bump` maps a package name to a target version. `replaced` maps a package name to the
manual text that names its replacement. `add` items take `name*`, `range*`, `onlyIfDependsOn*` (a package
name or a non-empty list; the item applies when the `package.json` declares one of them, and the section it adds to
is the one that holds the first of them), `whenFact`. `reportMissing` items (the package
is not declared) take `name*`, `range` (named in the message as a safe start), `shippedIn` (the release that shipped
`range`, 17.1.0 when left out), `whenFact`, `onlyIfDependsOn`, `message`, `aboveMessage` (the text when a `package.json` above declares the package). `reportPresent` items (the package is
declared) take `name*`, `message*`, `unlessRange` (no report when every section that declares the package gives a range
that can resolve to this one; a spec with no version in it is still reported), `whenFact`, `unlessFact` (no report when phase 1 found the fact),
`mergeKey` (items of several versions with the same key report once, and the latest text wins), `onlyIfDependsOn`. `whenFact` names a fact that phase 1 found for the
project (`imports-numbro`). `facts` items are `{ name, when }` where `when` is `{ import: "<module>" }` or
`{ property: "<key>", withKey?: "<key>" }` or `{ registersAllModules: true }` (a `registerAllModules()` call or a value
load of the full `handsontable` package; no other `register*` call counts, and neither does a test or a story), and phase 1 adds the fact when a js part matches. `browserslist` is one object, not a list: `minimums*` (Browserslist name of a browser to its lowest version), `release*` (the name a message uses, `Handsontable 19.0`), `onlyIfDependsOn*` (a package name or a list: a `package.json` that declares none of them is not checked), `names` (display name per browser), and `aliases` (other Browserslist names of a browser in `minimums`: `ios`, `ff`, `fx`). `assertBrowserslist()` checks it when the manifest loads. The rule that holds it is `safe: false` and never edits.

## How to add a version

1. Create `versions/<major.minor.patch>/manifest.json` with `version` (equal to the directory name), `from` (the
   version line it migrates from: `"17"` for 18.0.0, `"18.0"` for 18.1.0; it must be below `version`), `status`
   (`released` or `draft`), `guide: { url, source }`, and `rules`. A `draft` may leave `guide` out until the guide
   page exists (the next version is one: see "The next version (20.0.0 draft)"); a `released` manifest always has it. A
   manifest with no `guide` has nothing for an anchor to point into, so no rule and no `notAutomated` item may carry a
   `guide` anchor (the loader rejects it). `guide.source` is the repository path of the migration guide page. `guide.url` is `https://handsontable.com/docs/javascript-data-grid/<permalink>`
   without a trailing slash, with the permalink read from the guide's frontmatter. Put the rules in
   `rules/*.json` files and list them in `include`. A draft whose packages are already on npm sets `published: true`,
   which switches off the "Next:" advice about release candidates for its range (see "The 19.0 migration"); a released
   manifest must not set it, and the flip drops it.
2. Generate the exports diff when the release changed the typings: run `tools/derive-type-map.mjs` on the two
   packed releases and save the result as `versions/<version>/exports-diff.generated.json`.
   `test/type-rules.test.mjs` loops over every diff file and fails until every removed export and every removed
   `Handsontable` namespace member has a rule. A draft with no type rule and no diff file is skipped (the 20.0 draft has report rules only), and a released manifest without the file fails.
3. Give each rule an id `<version>/<slug>`, a `guide` anchor that exists on the page (leave it out when the page
   has no section for the rule), and `safe` (a boolean, except on `detect` and `exportRemoved` rules). Pick the kind
   and its fields from "Rule fields by kind". A malformed rule fails when the manifests load.
4. Add fixtures (below), one per rule at least, with a negative case next to each positive one. `test/fixtures.test.mjs`
   fails until the `report.json` of some fixture names every rule of every manifest, released or draft. One fixture may
   name several rules (the type rules are grouped that way), but each rule id must appear in its report.
5. For a released migration, add a row to the "Supported migrations" table of `README.md` and update the kind table. The first column is
   `<from line> to <major.minor>`, for example `18.0 to 18.1`. `test/readme.test.mjs` requires one row per released
   manifest and compares the counts with `--list`.
6. Decide `status`. A `draft` manifest runs only with `--include-draft`, and `--to` defaults to the latest
   `released` one, so a migration under work stays `draft` until its guide is final. A draft has no row in the
   README table (`readme.test.mjs` counts the released ones only) and is named in the "Draft migrations" section
   of the README instead.
   **Flipping a draft to `released` makes the anchors binding**: every `guide` anchor of a rule and every `notAutomated`
   anchor must then be a heading of the guide, or the manifest test fails. The flip is these changes (19.0.0 went through
   them, and the "The 19.0 migration" section keeps what it left behind):
   - `status: "released"` in the manifest, and no `published` (the loader rejects it on a released manifest).
   - The anchors checked against the guide file in the repository, and the snapshot in `test/helpers/site-anchors/` checked
     against the live page: take the `h2` to `h6` ids of the rendered page and compare them with the `id` and `level` of
     the snapshot (the page adds one `h2`, `starlight__on-this-page`, for its table of contents). Rewrite the
     snapshot only when they differ, and update its `note`.
   - The "Supported migrations" row of the README and its kind table counts (`readme.test.mjs` says which), the
     "Draft migrations" section, and any text that calls the migration a draft or asks for `--include-draft`.
   - A fresh `exports-diff.generated.json` made from the released tarballs when the draft's diff was made from a release
     candidate.
   - The draft-only tests of that manifest deleted (a test that reads the shipped manifest as a draft), and the tests
     about the behavior of the previous release pinned with `to`, because a default run now carries past it (see the
     `to: '18.1'` and `--to 18.1` cases in `test/`). A draft mechanic that those tests covered stays covered by a
     temporary manifest (`draft-manifest.test.mjs`), also the empty draft, which no shipped manifest is any more.
   - A changelog entry.
   - The next version's draft manifest (`"status": "draft"`, with its `from`), in the same pull request or right after
     it. The `codemod rule` gate of `checks.yml` judges a pull request against a draft only: with none, it lets every
     breaking pull request through (`.ai/BREAKING-CHANGES.md` → Codemod rule).
   `notAutomated` (optional, top level) lists the guide sections that no rule covers, as `{ guide, heading, kind, reason }`,
   or `{ title, kind, reason }` for a change the guide has no section for (a row of the deprecation table). `heading` is
   the guide heading as plain text (no number, code span, bold, or tag), the name the Markdown report prints;
   `draft-manifest.test.mjs` holds it to the snapshot in `test/helpers/site-anchors/`. `partial: true` (with `guide`
   only) says a rule covers part of the section and the entry lists the rest. `kind` is
   required, one of `NOT_AUTOMATED_KINDS` in `manifest.mjs` (`behavior`, `compiler`, `default`, `deprecation`,
   `not-breaking`), mirrored in the schema enum (`manifest.test.mjs` holds the two together): pick the one a reader
   would act on, a bug fix is `not-breaking`, something that still works with a warning is `deprecation`. It changes
   no file. `--list` prints how many there are, on the line before the counts, so the last line is always the counts
   (`noRuleLine()` in `report.mjs`); the console report prints the same line above the summary line, the Markdown
   report lists every entry in a closing section "Changes with no rule" (by version, then by `kind`), and `--json`
   lists them in `notAutomated`. All three read `result.notAutomated`, so they agree; a run with `--only` leaves the
   console line and the Markdown section out (`main()` passes an empty list), and `--json` keeps them. Write one sentence of reason per
   entry, and drop an entry when a rule starts to cover its section.
7. Run the package tests, the lint, and the smoke test. `manifest.test.mjs` checks that every manifest loads, ids
   are unique and prefixed, `from` is valid, and the guide source file and anchors exist.

### The 17.0 migration

`versions/17.0.0/` is released (`status: "released"`, `from: "16.1"`). It follows the guide `migrating-from-16.2-to-17.0`
(eight numbered `##` changes, a flat guide). `from` is `16.1` and not `16`: the guide `migrating-from-16.0-to-16.1` has a
breaking section, so it is a migration of its own (`versions/16.1.0/`). `--from 16.0` runs it first, while `--from 16`
(any 16.x), `--from 16.1`, and `--from 16.2` start here. No guide covers 16.1 to 16.2. The snapshot
`test/helpers/site-anchors/migration-from-16.2-to-17.0.json` holds the 57 heading ids of the published JavaScript page (a
heading inside an `only-for` block of another framework, `Global theme management in Angular`, is not on it). The
exports diff compares `handsontable` 16.2.0 with 17.0.0 and the three wrappers at the same versions; only `PersistentState`
went away.

What the release changed, and what the tool does with it:

- **No theme variable was renamed.** The stylesheets of 16.2.0 and 17.0.0 differ by 45 removed variables, all
  `--ht-color-*` (the palette) and `--ht-common-*` (the semantic colors), which the 16.2 theme customization page
  documented. 17.0 reads a `light-dark()` palette of its own (`--ht-colors-palette-*`, `--ht-colors-primary-*`), and no
  17.0 variable holds the value of a removed one in every theme, so a rename would guess. Each removed variable is a
  `cssVariable` rule with `removed: true` and `inGuide: false` (the guide does not list them). The rules are generated:
  `tools/derive-css-variables.mjs --old <16.2.0 package> --new <17.0.0 package> --version 17.0.0 --out
  versions/17.0.0/rules/css-variables.json`, and the advice of each names the 16.2 variables that read it (through other
  removed variables too) and that 17.0 still declares. Regenerate the file, never edit a rule of it by hand. The prefix of
  a removed variable never matches a 17.0 name (`--ht-color-` is not `--ht-colors-`), and `css-var-negative` pins it. No
  `themeToken` rule exists: the Theme API is new in 17.0, so 16.2 has no token to rename.
- **Changes the guide does not describe** carry `inGuide: false`: the package bump with `replaced` for the legacy wrappers
  (`17.0.0/dependencies`), their imports (`17.0.0/legacy-wrapper-imports`), the core undo methods
  (`17.0.0/core-undo-methods`, the same rule as `18.0.0/core-undo-methods` under its own id, see "The 19.0 migration"
  for rules that exist in two migrations), and the `PersistentState` plugin (two `exportRemoved` rules, one
  `namespaceType` rule, and `17.0.0/persistent-state`). The deprecation policy page lists the plugin and the undo methods
  under "Removed in version 17.0".
- **`17.0.0/persistent-state` does not use the `hook` matcher.** The three hooks are not in `src/lib/hook-names.json` (a
  copy of `REGISTERED_HOOKS`; the core lists them in `REMOVED_HOOKS`), and `detect.test.mjs` fails for a rule that
  names a hook the list lacks. The rule reads the keys with `property` and the names passed to `addHook()` with a `regex`
  over strings.
- **`17.0.0/dependency-core-js`** reports a `core-js` import that `package.json` does not declare (16.2.0 depended on
  `core-js ^3.37.0`). The phase 1 precheck of `dependencies.mjs` is built from the plan (`scanPrecheck()`: the base
  names plus every module a fact of the rules imports), so a file that imports `core-js` and nothing of Handsontable is
  scanned when 17.0 runs, and a run from 17.x parses no more files than before. The item sets `shippedIn: "16.2.0"`, so the message names the release that shipped the range.
- **A run from 16.x reports a 17.0 removal once.** `18.0.0/core-undo-methods` lists `17.0.0/core-undo-methods` in
  `twins` (the 17.0 rule moves the calls, so the 18.0 one finds only a read of `undoRedo`, which both report), and
  `twin-rules.test.mjs` derives a `methodMove` signature, so the pair cannot lose the link. On 16.x the members existed
  while the plugin was on (it deleted them from the core when it was disabled), so the 17.0 rule sets `undefinedWhen`
  and its entry for a guarded or stored member, or for an `in` test, names 16.x, not 17.x. A run that holds both rules
  always starts on 16.x, so `18.0.0/core-undo-methods` sets `twinText: "earliest"`: the kept entry keeps the 17.0 text
  instead of taking the 18.0 one, which speaks of a start on 17.x.
- **`17.0.0/persistent-state-template`** reads the option as a template binding (Angular `[persistentState]`, Vue
  `:persistent-state`), which the js rule cannot reach. The wildcard plugin `Settings`
  rules of 18.0 (`18.0.0/type-plugin-settings`, `18.0.0/ns-plugin-settings`) list `persistentState` in `except`: their
  advice, `GridSettings['persistentState']`, names an option 17.0 removed, and the 17.0 rules already say to remove the
  type. On 17.x that module and path no longer exist, so a leftover import was already a compile error there; a run
  from 17.x now leaves it to the compiler instead of giving the wrong advice. `test/migration-17.test.mjs` runs the
  17.0 to 19.0 chain over both spots.
- **`notAutomated`:** the CSS-based themes (optional), the numbro.js and Moment.js formats, DOMPurify, and HyperFormula
  (deprecated in 17.0 and still working; the 18.0 rules report them in a run that goes past 17.0), and the base cell
  classes of custom renderers (no pattern).

Traps of this migration:

- A chained run from 16.2 moves `hot.undo()` with the 17.0 rule, and the 18.0 rule then finds a `getPlugin('undoRedo')`
  receiver and leaves it.
- The legacy stylesheet rule matches the `dist/` files only. `handsontable/styles/handsontable.min.css` exists in both
  releases and stays silent (`detect-legacy-stylesheet-negative`).

### The 19.0 migration

`versions/19.0.0/` is released (`status: "released"`, `from: "18.1"`). Handsontable 19.0.0 is released, its packages are
on npm, and the migration guide (`migrating-from-18.1-to-19.0`, six unnumbered `##` groups with numbered `###` changes
under them) is in the repository and on the site. The exports diff compares the published 18.1.3 with 19.0.0 (the three
wrappers are packed from the same two releases; the difference from the diff of `19.0.0-rc1` is the version labels only,
so the removed names did not change). The `guide` anchors of the rules and the `notAutomated` entries are headings of the
guide, and the snapshot in `test/helpers/site-anchors/migration-from-18.1-to-19.0.json` holds the same 69 ids and levels
as the rendered live page (the Markdown text of each heading comes from the guide file). The id of change 36, added after
the release, was checked against a docs preview build.

The 19.0 scope is frozen, so a new change in the guide is a fix and not new scope. The rules:

- **Rewrites (`safe: true`):** the four package ranges, `columnHeaders` to `colHeaders` in the export calls, the four
  resize-state methods (removed in 19.0), the two `Formulas` shortcut methods (no-ops), and the two type aliases
  `Settings` of `handsontable/plugins/exportFile` and `DataProviderOptions` of `handsontable/plugins/dataProvider`. Two
  more rules rewrite where the change is certain and report every other spot of the same rule (see "A rule that rewrites
  and reports" below): `19.0.0/col-widths-null` (`optionValue`) and `19.0.0/loading-without-dialog` (`custom`).
  `--list --from 18.1` counts 8 rewrites.
- **Reports:** one `detect` rule per change that has a pattern in user code (a hook set to `null`, the frozen column
  drag and the unfreeze hooks, an `updateSettings()` call on a grid (`receiver: "grid"`) in a file with a `dataProvider` or a `dataSchema` among them; the matcher does not read the arguments, so every
  `updateSettings()` call of a grid in such a file is reported), and
  `19.0.0/helper-sanitize`. The latter
  is a `callUnwrap` with `safe: false` on purpose. The guide says to remove the call, and from 18.1 that is right,
  because the helper returned its input unchanged. In a chained run from 17.x the 18.0 rule has already left the
  call, because 17.x sanitized, and a rewriting 19.0 rule would delete it.
- **`notAutomated`:** the sections with no pattern (a behavior change, a compiler error, a default). A reason says what
  is true of the tool. Drop an entry when a rule starts to cover its whole section (`19.0.0/sizes-physical-index` covers
  the physical-index sizes), and keep it with `partial: true` when the rule covers one case of it and the entry lists
  the rest: `19.0.0/browserslist-targets` reads a Browserslist configuration, so its entry lists a project with none and
  a bundler target, and `19.0.0/undo-false` reports `undo: false`, so its entry lists every grid with `UndoRedo` on.

Traps of this migration:

- The `dependency` rule writes `^19.0.0`, which matches the published 19.0.0. The "Next:" advice about release
  candidates (a range without a prerelease tag never matches one) is printed only for a selected draft that is not
  `published` and whose `dependency` rules bump or add a package (`draftRangeVersion` of the result of `run()`), so a
  released manifest never prints it, and a draft with no such rule (20.0.0) does not either. While 19.0 was a draft that
  was not yet on npm, the same range matched no version, because the wrappers of the candidate declared
  `handsontable: ^19.0.0` and a range without a prerelease tag skips every prerelease. The `draft-manifest` and `cli` tests
  pin the advice with temporary draft manifests and `nextSteps()`.
- A rule that exists in two migrations (`resize-state-methods`, `export-column-headers`, `helper-sanitize`) is repeated
  with its own id, because a run from 18.1 never loads the 18.0 manifest. A chained run from 17.x therefore leaves one
  TODO per version on a call that stays (the first sentence names the version of the rule).
- A `detect` matcher that reads raw text never sees the comments the tool wrote: `regex`, `selector` in a template, and
  `unlessFileMatches` (of the rule and of `missingOption`) read the part through `blankToolComments()`. The marker
  repeats the guide link and the first sentence of its rule, and the anchor of a guide section can name what the rule looks
  for (the license key section does), so before this guard the second run reported every marker as a new match. The
  idempotency sweep in `test/idempotency.test.mjs` is what catches a new rule of this kind. `regex` reads the comments of
  the project too, unless the matcher says `code: true` (a js part: every comment is blanked, using the parser on the
  original text; a template or a page: the HTML comments `<!-- -->` are blanked, `env.markup()`, so a tag that is commented
  out is not read; with `in: "strings"` too). A matcher for a value says `in: "strings"`: in js it tests each string literal and template text, in a
  template or a stylesheet each quoted value (overlapping candidates, on one line for `'` and `"`), so a docs URL or a
  sentence that holds the text is not the value. Anchor the pattern (`^\\s*key\\s*$`) for the whole value.
- `19.0.0/non-commercial-license-key` has `requires: "none"` and a `precheck` of the two key texts, so a file that never
  says Handsontable (a shared `license.ts`) is read. `rescue()` keeps only that rule alive for such a file, so nothing
  else runs there. The Angular constant `NON_COMMERCIAL_LICENSE` is still found as a word in the raw text. A Vue block or a
  page that never says Handsontable is not rescued by the adapters that parse blocks (their script precheck is their own).
- `19.0.0/custom-borders-menu-color` reports a `getBorders()` call on a `customBorders` plugin receiver
  (`receiver: { plugin: "customBorders" }`) and nothing else. The guide section is about the color a menu border stores,
  and a comparison with `'#000'` has no precise pattern (the string is a common color). So the rule asks the reader of
  the borders to check whether the code reads `color` as a hex string.
- `19.0.0/update-settings-data-provider` and `19.0.0/update-settings-data-schema` match an `updateSettings()` call on a grid
  (`receiver: "grid"`) in a file that sets the option, and narrow it with `argHasKey` on the `call` matcher
  (`argumentMayHaveKey()`): the call is kept when its first argument is an object literal that names one of the keys the
  guide says 19.0 reacts to (`data`, `dataProvider`, `pagination`, `columnSorting`, `filters`, `columns`; `dataSchema` for
  the schema rule), or any argument the tool cannot read as an object literal with plain keys (a name, which is never
  followed because passing it to the call may change it; a call result; a spread; a computed key). So
  `hot.updateSettings({ colHeaders: true })` gets no entry. A call with no argument gets none either.
- `19.0.0/auto-row-size-use-headers` links the guide's section "The `AutoRowSize` plugin's settings no longer
  include `useHeaders`". It reports
  `getSetting('useHeaders')` on an `autoRowSize` plugin receiver (`argMatches: "^useHeaders$"`), and never the same read
  on `autoColumnSize`, which keeps the key.
- `19.0.0/loading-without-dialog` is a `custom` rule (`custom/loading-dialog.mjs`). Its `match` is the
  `pluginRegistration` matcher: the `registerPlugin()` calls (any callee named `registerPlugin`, or a local name of that
  import or of a destructured `require()`) with an argument that is `Loading` imported or required from
  `handsontable/plugins` or `handsontable/plugins/loading` under any local name, a member of a namespace import or of a
  `require()` of either, or `require('handsontable/plugins').Loading` written inline, and no such call for `Dialog` in the
  part (`withoutPlugin`). Any argument counts, so the legacy `registerPlugin('loading', Loading)` is a registration. A
  dynamic import is not followed. The matcher goes quiet for the whole part when `registersEverything()` of
  `transforms/detect.mjs` says so: a call of `registerAllPlugins()` or `registerAllModules()` that is Handsontable's (a
  named import or a destructured `require()` of a Handsontable module, under any local name, or a member of a namespace or
  default import of one; verified at the 19.0.0 tag: `registerAllPlugins()` registers `Dialog` and `Loading`,
  `registerAllModules()` calls it, and `src/index.ts` calls `registerAllModules()` when the entry runs), a `require` or a
  bare `import` of `handsontable`, or a value import of `handsontable` whose name the code reads (found with
  `findReferences()` and `referenceSpace()`). An import of the full package that no code reads is `importsFullPackage()`:
  a bundler may drop it (the package `sideEffects` list does not name the entry), so the rule reports and never rewrites
  there. The rewrite adds `Dialog` where the file
  imports `Loading` (the same declaration for `handsontable/plugins`, a declaration for `handsontable/plugins/dialog` for
  the own entry, `ns.Dialog` for a namespace of `handsontable/plugins`) and a `registerPlugin(Dialog)` statement before
  the `Loading` one, only when the call is a whole statement of a statement list, has one argument, has a plain
  identifier callee that is the import of `registerPlugin` from a Handsontable module or a global (a `registerPlugin` of
  another module, a function, or a parameter is reported, `calleeIsHandsontable()`), is a `Loading` from an `import` (a
  `require()` is reported, never rewritten, because `loadingOrigin()` reads import bindings only), and has no comment
  that the rewrite would lose (`hasLooseComment()`: one after the statement, one between the call and its semicolon, or
  one among the callee and the parentheses. A comment above the statement, and one the parser attaches to the argument,
  move with the new nodes; any other is reported and the statement stays, so the tool never drops a comment). The name
  `Dialog` is free
  (or already imports the plugin: then only the call is added). In a Vue file the name is free only when no other block
  mentions `Dialog` and the template uses no `<Dialog>` or `<dialog>` element (`ctx.fileSource` holds the whole file).
  Every placeable registration gets its own pair, unless a `Dialog` registration is certain to run whenever it does
  (`covers()`): the `Dialog` statement stands in a statement list that is the list of the `Loading` statement or a block
  around it, in the same function (`enclosingLists()` stops at a function and at a static block, so a top-level `Dialog`
  covers no `Loading` inside a function), and either stands before the statement of that list that holds the `Loading`
  call (it has run when control gets there), or stands after it and the `Loading` call is a whole statement of that very list
  (`listOf()`; not inside a braceless `if` or `do`, which has code after the call) with only inert statements between (`isInertStatement()`: `registerPlugin(value)` calls under the callee name of the two
  registrations, which must be the `registerPlugin` of Handsontable or the global (`calleeIsHandsontable()`), with a literal or a
  plain name as each argument (a member read may run a getter), variable declarations with literal values, function and type declarations).
  A `Dialog` call counts as a registration only when its callee can be attributed to Handsontable
  (`registrarIsHandsontable()`: the import or the global, the `registerPlugin` key destructured from a `require()` of a
  Handsontable module, or the `registerPlugin` member of a name that holds a Handsontable module, as in
  `plugins.registerPlugin(plugins.Dialog)`); `registry.registerPlugin(Dialog)`
  covers nothing.
  A `return`, `throw`, `break`, `await`, an `if`, any other call, or a `Loading` nested in a block of the list could
  skip the later `Dialog`, so it covers nothing and the `Loading` gets its own pair, which is harmless when `Dialog` is
  registered already. The same rule applies at the top of the module: `registerPlugin(Loading); if (x) { throw e; }
  registerPlugin(Dialog)` is rewritten. A `Dialog` the pass adds (`added: true` site, standing in front of the `Loading`
  statement it was added for) covers like a real one, so a second run stays quiet and the later `Loading` registrations
  of a list get no second `Dialog`. A registration skipped on the strength of an added `Dialog` is kept in `dependents`
  and reported `manual` when every edit it relied on failed (`addNamedImport()` says `collision`). The collision is
  checked before an edit is accepted (`importWouldCollide()`: another module declares `Dialog`, which `isShadowed()`
  does not see below the module, or an earlier edit of the pass took the name for the import of another module), so
  every `Loading` registration of such a file that no real `Dialog` covers is reported. **Order does
  not matter between two registrations that nothing separates:** `new Handsontable()` throws when a grid is created
  (`initializePlugins()` in `plugins/base/base.ts` checks `PLUGIN_DEPS`; `registerPlugin()` in `plugins/registry.ts` only
  stores the class), so `Dialog` covers `Loading` when both run before the first grid, whatever their order. The tool
  cannot see the first grid, so `registerPlugin(Loading); new Handsontable(...); registerPlugin(Dialog)` is rewritten
  (a call stands between), and a registration in another file is not known. A call is not
  placed where another scope binds the name it would use (`isShadowed()`: a local, a parameter, a catch parameter, a
  function, or a class below the module, found with `lookup()` from `lib/scope.mjs`; also the namespace name of
  `ns.Dialog`), and is reported instead. Known gaps, both pre-existing: `Loading` imported from a module of the project
  that re-exports it (`import { Loading } from './plugins'`), and a registration through an array
  (`[Loading].forEach(p => registerPlugin(p))`), get no entry. A
  registration that is not placeable and not covered is reported by the rule itself, because the `pluginRegistration`
  matcher goes quiet for the whole part once any `Dialog` registration stands in it.
  **Scope choice:** a file that registers `Dialog` elsewhere cannot be known, and the rule does not try: `registerPlugin()`
  ignores a plugin that is registered already (`if (getPlugin(name) === undefined)` in `plugins/registry.ts`), and 19.0
  throws without `Dialog`, so an extra call is the only risk. The two calls are new statements in the place of the old
  one: recast keeps the blank line that stood around an old statement wherever it moves, so an old `registerPlugin(Loading)`
  that stayed would take its blank line between the two calls. A comment above the statement stays above the pair, and
  the pair then has a blank line between its calls (a new node with a comment is laid out as a block).
- `19.0.0/checked-menu-item-property` uses `property` with `in: "menu-item"` (js only): the object is an element of the
  `contextMenu` or `dropdownMenu` array, a value or element of `items` of that option (also in JSX), the same inside the
  `submenu` of an item, or it has the shape of an item (`name` and one of `callback`, `submenu`, `hidden`, `disabled`,
  `renderer`, `isCommand`). Assignments are not read. The rule keeps its file gate (a `contextMenu` or `dropdownMenu` key).
- `valueIs` and `import` read js only, except that `valueIs` of `true`, `false`, or `null` also reads the wrapper
  attributes of a template, when the attribute is bound (`:strict`, `v-bind:`, `[strict]`, `bind-`) and its text is that
  word, and `valueIs` of `"array"` or `"function"` reads a bound attribute that is an array literal or an arrow or
  `function` expression (`expressionIs()`). A bound attribute that is one string literal (`:height="'auto'"`) is tested by
  `valueMatches` through the text of the literal too (`literalOfExpression()`), and a `settings` binding is read key by key
  (`valueOfKey()`). A rule that uses a js-only form lists `files: ["js"]`, never `template`. `property` with `valueMatches` and
  `regex` also read templates. `19.0.0/dropdown-strict-false` gates on a quoted `dropdown` anywhere in the part, as it did
  in js, so a template with a dropdown column reports the bound `strict=false` of any column in it.
- Every fixture of this migration has `options.json` with `only`, so a rule that matches a common input (the license
  regex, `rowHeights`) cannot change the exact `report.json` of another rule's fixture.
- **A stylesheet is "hot" when `CSS_PRECHECK` matches its text (`adapters/css.mjs`).** `requires: "hot-file"` gates a js
  part only (`isHotFile`). A css or template part has no such gate in `applyRule()`, so what keeps a rule off a stylesheet
  is the adapter's precheck, which rejects the file before the rule is read. `CSS_PRECHECK` holds `--ht-`, `ht-`, `htX`,
  `ht_`, the four hidden row and column indicators, the word, and `.pika-`. A rule whose selector is only a common word
  (`.changeType`, `.collapsibleIndicator`, `.columnSorting.sortAction`) can say `unmarked: { severity, message }`, with
  `requires: "hot-file"`, `css` in `files`, and a `precheck` that lets such a stylesheet through (`rescue()` keeps the rule
  alive for an adapter that reads css or templates). In a stylesheet whose text, read without the comments of the tool, has no
  `CSS_PRECHECK` match, the rule reports with that severity and message (`19.0.0/icon-pseudo-element-selectors`: `review`,
  "check that this selector targets the grid"); in any other stylesheet it reports as it always did (`manual`). The comments
  of the tool must not count as a mark, or the marker of the first run would turn a `review` entry into a `manual` one in
  the second (`env.clean()`), and `loadManifest()` checks the field (`validateUnmarked()`). A class that only the grid uses
  must stay in `CSS_PRECHECK`: it is what makes a stylesheet hot, and the rule has no `unmarked` text for it. A Vue file
  is judged as a component: when its `<template>` uses a wrapper element (`<hot-table>`, `<HotTable>`, `<hot-column>`,
  `<HotColumn>`) or a `<script>` names `handsontable` (the package or a wrapper package), every `<style>` block of it counts
  as marked (`ctx.hotComponent`, set on every part of the file by the adapter), so a rule says `manual` there. Any other
  Vue file applies the `unmarked` logic per block: a block that names a mark is marked, and a block with only a common name
  is read anyway (`COMMON_NAME_PRECHECK` in `adapters/css.mjs` is the `precheck` of the rule, and `draft19-rules.test.mjs`
  pins the two together) and says `review`. An HTML page follows the same logic with its marks (`TEMPLATE_PRECHECK` or
  `CSS_PRECHECK` over the whole page, `isMarked()` in `detect.mjs`), and only when a `package.json` of the project declares
  Handsontable or a wrapper (`ctx.projectUsesHandsontable`, read by the runner: `false` skips the page, `null` for a part that
  is not a page, or no known `package.json`, keeps the report). A stylesheet has no such check: the run is the statement
  that the project uses Handsontable. The rules of the 18.0 and 18.1 manifests (`.ht-grid`,
  `htDatepickerHolder`, `pika-`) name a mark in their own selector and never had the gap.
- `19.0.0/sr-sp-language-code` matches the file of the language by the exact module names the 18.1.3 and 19.0.0 packages
  publish: `handsontable/i18n/languages/sr-SP`, `handsontable/languages/sr-SP`, each also with `.js` and `.mjs`, and
  `handsontable/dist/languages/sr-SP.js` and `.min.js`. The `import` matcher compares the module name as written, equal to a
  listed name or below it (`name/...`), and does no extension handling, so every spelling is a name of the list. The
  matcher is js only, so the `<script src>` of a page is its own rule, `19.0.0/sr-sp-language-script` (`files: ["template"]`,
  a `regex` over quoted values that names `handsontable`, the optional `i18n/` or `dist/`, `languages/sr-SP`, `.min`, and
  `.js` or `.mjs`, then an optional query or fragment, anchored at the end, and `code: true`, so a `<script>` inside an HTML
  comment is not reported) and a second `regex` for an unquoted `src=` attribute. The attribute `language="sr-SP"` on a wrapper
  element is `19.0.0/sr-sp-language-attribute` (`property` of `language`, templates only, also the bound forms
  `:language="'sr-SP'"` and `[language]="'sr-SP'"`). `export ... from` of a module of the package and a TypeScript
  `import x = require()` count as a use of it (`collectHotBindings()` notes the re-export, `matchImport()` reads the
  `TSImportEqualsDeclaration`), so a file that only re-exports the language file is read.
- **The sr-SP rules stay report-only:** the language code is a plain string, the registration and the selection can sit
  in different files, config or templates, and a half-moved project falls back to English with no error. A rewrite was
  tried and dropped for that reason, so nobody should retry it blindly. The `sr-Latn-RS` file also ships only from 19.0
  (18.1.3 has none), `sr-SP` and `sr-Latn-RS` are not aliases at run time (`getValidLanguageCode()` falls back to `en-US`
  for a code nobody registered), and a rule that moves one half needs to know every use in the project, which a tool that
  reads one file at a time and sees no configuration file cannot. The bare `srSP` matcher of `19.0.0/sr-sp-language-code`
  covers `srSP` imported from `handsontable/i18n` and a destructured `require()`, and `draft19-rules.test.mjs` pins both.
- A wrapper whose major differs from `handsontable`'s has no rule of its own. The `dependency` bump raises
  `handsontable` and the wrappers of one `package.json` to `^19.0.0` together, and each spot it skips (a catalog, a peer
  range, a remote source, a range below `--from`) already has its own entry that says what to set. A check on the majors
  before the run would flag an open range (`>=17 <20`) that admits both.
- `19.0.0/height-auto`, `19.0.0/sizes-physical-index`, and `19.0.0/get-copyable-source-data` are `review` rules: the guide
  says to do nothing for the common case, so a spot is reported for a look. `sizes-physical-index` reads an array or a
  function written in the option (`valueIs`), in a template too (an array literal or a function in a bound attribute, or
  the key of the object literal of a `:settings` or `[settings]` binding), and follows a name one hop to a `const` of the
  same file or a function declaration (`viaReference` with `valueIs`). A name it cannot follow matches with the rule's
  `variableMessage`, which says the tool could not see what it holds. A bound name in a template is never followed. The
  global `undefined` is a literal, not a name (`isUndefinedName()`): `colWidths: undefined` is no variable, unless a
  declaration of the file binds the name `undefined`.
- `19.0.0/col-widths-null` reports through an `anyOf`: `colWidths` set to `null` (with `viaReference`, so a `const` that
  holds `null` or a conditional or `?? null` that can be `null` matches with the main message, and a name the tool cannot
  follow matches with `variableMessage`) and a column `width` set to `null`. The second uses `in: "column"` (an object
  whose `role` is `column` in `findOptionObjects`, `<HotColumn>`, `<hot-column>`; `roleOfOrigin()`), because the `width:
  null` of the grid is another change of the guide and must stay silent. The rule needs no new id, so the `--list` counts
  stay. `applyValueRules()` reads a part that names any option of the `match` (`matchedOptions()`), not only `colWidths`,
  so a file with `width: null` and no `colWidths` is read. The first sentence of `message` is the text of every TODO:
  keep it when you reword the rest.
- `19.0.0/cell-change-listener` (`review`) is one `regex` with `code: true`: the name `afterChange` or
  `beforeChangeRender` (a key, a method, a JSX prop, or the quoted name of `addHook()` and `hooks.add()`), then the
  parameter list of the listener written right there (an arrow, a `function`, a method), which must name `CellChange`.
  So a helper typed `CellChange`, an untyped listener, and a `beforeChange` listener (which still gets `CellChange[]`) in
  the same file stay silent, and the fixed listener is silent on the next run. Not seen, by design: a listener passed by
  name, typed in another file or through an alias, or bound in a template (`@after-change`). The rule anchors the
  section "A change that waits for its validator stays on its record", and its `notAutomated` entry says `partial: true`
  and lists what the rule cannot see and the sort and move race (`draft-manifest.test.mjs` allows a section with a rule
  only for a partial entry, and a partial entry only for a section with a rule).
- `19.0.0/helper-sanitize` has no `namespaceType` rule for `Handsontable.helper.sanitize`. `type-rules.test.mjs`
  counts a `callUnwrap` rule whose `callee` equals the removed member as its cover.

### The next version (20.0.0 draft)

`versions/20.0.0/` is the place for the rules of changes that ship after 19.0. It is a draft (`from: "19.0"`): the next
release from `develop` is 20.0. Its migration guide page exists
(`docs/content/guides/upgrade-and-migration/migrating-from-19.0-to-20.0/`, numbered changes under "Changes in specific
features" and "TypeScript-only changes"), so the manifest has its `guide`, the rule files in `include` (the `detect`
rules in `rules/detect.json`), and one `notAutomated` entry for each other section (each with the reason the tool has no
rule for it), plus a `partial: true` entry for a section that rules cover in part. The draft grows with every pull request that changes what users of 20.0 have to do: the `codemod rule` job
of `checks.yml` asks each one for a rule or an entry here, or for `[no codemod rule: <reason>]` in its description
(`.ai/BREAKING-CHANGES.md` → Codemod rule, and the `codemod-rule` skill for the recipe). So the tests of the shipped
draft pin no count: `draft-manifest.test.mjs` holds the rules that shipped first, the shape of every entry, and the
`--list` counts against the manifest, and a new rule or entry needs no edit there. The guide is still edited by other
people. The snapshot `test/helpers/site-anchors/migration-from-19.0-to-20.0.json` was made from the Markdown with
`slugOf()` (every `h2` to `h6` outside a code fence; the page is not published, so there is no rendered page to read the
ids from): refresh it from the rendered page once the guide is published, and cover each new section with a rule or an
entry (`draft-manifest.test.mjs` holds the map of every guide, this draft included, to its snapshot, and its `changes`
count for `20.0.0` is a floor: the number of numbered changes the snapshot had when the map was written). A new section
of the guide is one heading object in the snapshot (`level`, the Markdown text with its number, and the `id` that
`slugOf()` of `test/helpers/guide-anchors.mjs` gives the heading), and the rule or entry that covers it. Add the rule
files to the `include` list of `manifest.json` like any version, with a `guide` anchor on each rule (or `inGuide: false`
for a change the guide does not describe), and drop the `notAutomated` entry of a section when a rule covers it. The id
prefix of every rule is `20.0.0/` (`validateRule()` requires the prefix to equal the version). If the version of the
release changes, rename the directory, the `version`, and the id prefix of every rule (also in `REVIEW` of
`review-class.test.mjs` and in `draft-manifest.test.mjs`); the `from` line stays `19.0`. To flip it, follow step 6 of
"How to add a version". No changelog entry is needed for a rule of a draft: the entry is part of the flip.

The rules:

- `20.0.0/list-editor-textarea-selector` (`review`, because a selector meant for a `text` or `numeric` cell still works): `selector` of `textarea.handsontableInput` in a stylesheet, a js
  string, and a template, in any letter case (`flags: "i"`, as CSS reads a tag), and not after `.`, `#`, or `/` (a class
  named `textarea`, a docs URL). `requires: "none"` with a `precheck` of the selector, so a test helper that never says
  Handsontable is read. The `text` and `numeric` editors keep their `<textarea>` (the date, time, and password editors
  already used an `<input>` in 19.0), so the message says the selector still matches there.
  A `TEXTAREA` subclass and the `HTMLTextAreaElement` typing of the field are left to the compiler.
- `20.0.0/multi-select-search-field-id` (`manual`): the old fixed `id` as a selector (`#...`, `[id=...]`, `[id^=...]`,
  the Playwright `id=...` locator) and in `getElementById('...')` (`code: true`, so a comment is not read). `requires: "none"` with a `precheck` of the
  id. The class has the same name, so a plain string compare is not matched, and neither is the new per-grid id
  (`${hot.guid}-...`), which ends with the old text: the selector needs the `#` or `id=` right before it.
- `20.0.0/type-under-higher-type` (`review`): `property` of `type` with `in: "column"` or `in: "cell"` and
  `above: "type"` (see the `detect` extensions trap). A column or cell type equal to the one above changes nothing, so
  a string literal equal to every value above is not reported; a value the tool cannot read is.
- `20.0.0/editor-shortcut-context` (`review`): a custom editor that extends `BaseEditor` (`extends` with any namespace in front, `code: true`, so a comment is not read, and a string is, as
  for `19.0.0/editor-set-value`). In 20.0 `BaseEditor#beginEditing()` activates the `editor` shortcut context before it
  calls `open()`, so such an editor gets the keys of the built-in editors and a handler of its own for Enter or Escape runs
  beside them. It carries an `example` with the opt-out (`setActiveContextName('grid')` at the end of `open()`). It matches
  `extends BaseEditor` only. `editorFactory()`, `EditorComponent`, and an Angular component editor already used the editor
  context, so none of them is a pattern. A React editor built with `useHotEditor` alone did not: the guide lists it as
  affected, but it has no class to find, so the rule does not see it. The regex reads the text of one file, so it also
  misses these shapes, all known gaps rather than bugs: a renamed import (`import { BaseEditor as Base }`, then
  `extends Base`), a local alias (`const Base = Handsontable.editors.BaseEditor`, then `extends Base`), a mixin
  (`extends withLogging(BaseEditor)`), and a class that extends a project's own subclass of `BaseEditor` in another file
  (the file of that subclass is reported). Each needs a binding-aware matcher instead of the regex, and a new matcher
  needs a round in the codemod QA repository. The two fixtures of the rule are `detect-editor-shortcut-context` and
  `detect-editor-shortcut-context-negative`.

`20.0.0/page-size-select-field`, `20.0.0/sheets-bar-tab-button`, `20.0.0/filters-value-list-checkboxes`,
`20.0.0/multi-select-editor-shared-controls`, and `20.0.0/comment-textarea-field` report a selector that stops matching
after a DOM change. All five are `selector` matchers over stylesheets, js strings, and templates, with
`severity: "manual"`. All five say `requires: "none"` with a `precheck` of the class root (`ht-page-size-section`,
`ht-sheets-bar__tab`, `htUI`, `ht-multi-select-editor`, `htComment`), as
`19.0.0/non-commercial-license-key` does, because the
guide's "Affects" line names tests, and a spec or a selectors module of a project often never names `handsontable`: the
`hot-file` gate and the js precheck would skip it. The class names are Handsontable's own (`ht-` names, and `htComment`),
so the gate adds no safety, and a stylesheet needs no `unmarked` (`CSS_PRECHECK` counts an `ht-` or `ht[A-Z]` name as a
mark of the grid).

- `20.0.0/page-size-select-field` (guide section 10) reports a child combinator from `.ht-page-size-section` to
  `.ht-page-size-section__select-wrapper`, and a `select[aria-label]` selector that follows the section or its box in the
  same selector, or has `[name=pageSize]` in its own compound. A descendant selector, `select[name="pageSize"]`, an
  `aria-label` on another control of the bar (`button[aria-label]`), and two unrelated queries on one page stay silent,
  because they still match (the aria-label branch reads no quote, comma, brace, or semicolon between the section and
  the `select`, so it never joins two strings of an inline script). A read of `getAttribute('aria-label')` has no
  pattern of its own, so the rule covers selectors only.
- `20.0.0/overlay-close-shared-button` (guide section 16) reads stylesheets and the `<style>` of a template. It reports
  `.ht-notification__close` in a compound without `.ht-button` (the ghost button's rules outweigh it: a selector of the
  class alone, under `.ht-notification`, or under `.handsontable`), and `::before` or `::after` (or the one-colon form)
  of `.ht-license-popover__close`, which draws its glyph as an `.ht-icon` element now.
  `.ht-button.ht-notification__close` in either order, `.ht-notification__close-icon`, the license close's `.ht-icon`,
  and the license class alone stay silent. A js selector for either button still finds it, so the rule leaves js alone.
  Each item of the selector is anchored (it starts at the start of the text or a comma and ends at the end or a comma,
  with no quote, `<`, brace, or semicolon in it outside an attribute selector `[...]`, a pair of parentheses read one
  level deep, or a Sass `#{...}`, so `.ht-notification__close[data-x="a"]`, `[x="a]"] .ht-notification__close`, and
  `[title="a,b"] .ht-notification__close` are items, `detect-overlay-close-shared-button-attributes`, and so are
  `.ht-notification__close:lang("en")` and `.#{$p}-x .ht-license-popover__close::before`, `-parens` and `-scss`), and no
  quote may follow it outside `[...]` (a lookahead to the end of the text). `.ht-button` in the compound of the close
  class keeps it silent, also with an attribute or a pseudo-class function between, but not inside parentheses:
  `:not(.ht-button)` and `:has(.ht-button)` never match the 20.0 button, which always has the class, so they are
  reported. In a stylesheet a selector holds a quote only in an attribute selector, and in the raw text of a page the
  quote that closes a string always follows, so an attribute value or an inline script query stays silent, a comma list
  in it too (`detect-overlay-close-shared-button-html`). Known gaps of the raw text of a page (the `<style>` blocks are
  read with postcss): a selector list that stands in the text of the page with no quote after it in the page
  (`<body>\n.a, .ht-notification__close`) is reported, and so is a `<style>` inside an HTML comment, which the scanner
  reads as live CSS.
- `20.0.0/filters-condition-select-list` (the guide section on the Filter by condition select) reports the
  `.htUISelectCaption`, `.htUISelectCaptionLabel`, and `.htUISelectDropdown` classes, `.htMenu` in the compound of
  `.htFiltersConditionsMenu`, and a `table`, `tbody`, `tr`, `td`, `.htCore`, `.ht_master`, `.wtHolder`, or `.htItemWrapper`
  below `.htFiltersConditionsMenu` in the same selector. `requires: "none"` with a `precheck` of the three class roots.
  `.htUISelect` and `.htFiltersConditionsMenu` alone stay silent (both survive), and so does a selector list whose `td`
  belongs to another item (the branch reads no comma, brace, or quote between the class and the element).
- `20.0.0/sheets-bar-tab-button` (guide section 11) reports `div.ht-sheets-bar__tab` (a `div` compound with the class,
  also with attributes or other classes between), `[role="button"]` in the compound of `.ht-sheets-bar__tab` on either
  side, the quoted, unquoted, and single-quoted `role` forms, and the same with a state modifier of the class
  (`--active`, `--dragging`). The class alone, `button.ht-sheets-bar__tab`, a modifier alone, `div.ht-sheets-bar__tab-label`,
  `div.ht-sheets-bar__tabs`, and a `[role="button"]` of another element stay silent.
- `20.0.0/filters-value-list-checkboxes` (guide section 12) reports `.htUIMultipleSelectHot`, an `a` under
  `.htUISelectAll` or `.htUIClearAll` (descendant or child), and, in a selector that starts at `.htUIMultipleSelect`,
  `.htCheckboxRendererLabel`, `.htCheckboxRendererInput`, or a `table`, `tbody`, `tr`, or `td` element. The 20.0
  classes (`.ht-filters-value-list__item`, and `.htUISelectAll` on the button itself), `.htUIMultipleSelectSearch`, and the renderer's
  classes outside the list (a checkbox cell keeps them) stay silent. The selector may wrap over lines between the two parts.
- `20.0.0/multi-select-editor-shared-controls` (guide section 14) reports a `div` or a `label` in an `li` that follows
  `.ht-multi-select-editor` in the same selector (`li div input`, `li > div > input`, `li label`, `li label[for]`), and
  `[aria-label]` in the compound of `.ht-multi-select-editor-search-input` on either side. `li label` still matches in
  20.0, but it now wraps the whole option, so it is reported too. `li .ht-checkbox__input`, `li .ht-checkbox__label`,
  `li label.ht-checkbox`, a `div` of the search wrapper, the search input class alone, `[aria-labelledby]`, the same shapes under another
  list, and two strings of an array (`'.ht-multi-select-editor'`, `'li label'`) stay silent. The `textbox` role of a
  test's locator has no pattern of its own.
- `20.0.0/comment-textarea-field` (guide section 15) reports a child combinator from `.htComments` to `textarea` or to
  `.htCommentTextArea`, and `[aria-label]` in the compound of `.htCommentTextArea` on either side. A descendant selector,
  `.htCommentsContainer > .htComments`, `.htComments > .ht-field`, `.htCommentCell`, `[aria-labelledby]`, and an unrelated `[aria-label]`
  stay silent. A read of `parentNode` has no pattern, so the rule covers selectors only.

`20.0.0/broad-ht-button-selector` and `20.0.0/bar-button-shared-rules` cover guide section 18 (the pagination and
sheets bar buttons are shared buttons) and share its anchor. Both are `review`, not `manual` like step 16's
`20.0.0/overlay-close-shared-button`: the matcher reads selectors, never declarations, and most properties a matched rule
sets (a color, a background, a border) behave as in 19.0, so a match is a rule to check, not a selector that broke.
Both say `requires: "none"` with a `precheck`, like the selector rules above. A `notAutomated` entry with
`partial: true` lists what neither rule sees.

- `20.0.0/broad-ht-button-selector` (stylesheets, js strings, templates) reports a selector item whose last compound has
  `.ht-button` as its only class (an optional `button` tag, then pseudo-classes, pseudo-elements, or attributes), under
  any ancestor that is not a surface of its own (`.ht-dialog`, `.ht-empty-data-state`, `.ht-notification`, each with its
  `__` and `--` classes, and `.ht-license-*`, written as a class of an ancestor compound, not inside a pseudo-class
  function): `.handsontable .ht-button`, `#grid .ht-button:not(.ht-button--primary)`, a theme class or a wrapper of the
  grid as the ancestor, `button.ht-button::before`, a `querySelectorAll('.ht-button')`, and CSS in a js string, a rule
  nested in a block too (`@media`, or `.handsontable { .ht-button {} }`). An `anyOf` adds
  `getElementsByClassName('ht-button')` (a `regex` with `code: true`). The item starts at the start of the text, a comma
  that is not inside parentheses, a quote, `{`, or `}`, and ends at the end, a comma, a quote, or `{`, so a quoted value
  of a template and a rule in a CSS-in-JS string are items too. A surface inside `:not()` or `:is()` is no scope:
  `.handsontable .ht-button:not(.ht-dialog)`, `.ht-button:not(.ht-notification__close)`, `.handsontable :not(.ht-dialog)
  .ht-button`, and `:is(.ht-dialog, .my-panel) .ht-button` still reach the bars and are reported
  (`detect-broad-ht-button-selector-scopes`). Parentheses are read one level deep inside another pair
  (`:not(:nth-child(2n))`, `:is(:not(.a), .b)`); a third level is not, so a surface or a comma behind one can be
  misread. The check that a comma stands inside parentheses looks back at most 200 characters (a group inside at most
  100), so a comma-heavy text costs time in line with its length (a 100 KB string of numbers takes about 40 ms, where an
  unbounded look took about 9 s), and an argument list longer than that is read as two items. Silent: the guide's own
  fix (`:not()` of both `ht-page-navigation-section__button` and `ht-sheets-bar__button`, chained or as one list, in
  either order; one of them alone still leaves the other bar), any second class in the compound (step 16's
  `.ht-button.ht-notification__close`, `.ht-button.ht-button--primary`,
  `.ht-button.ht-button--ghost.ht-button--icon-only:focus-visible`), a surface ancestor, a child combinator right after
  a compound with `.handsontable` or an id (`.handsontable > .ht-button`, `.handsontable.ht-theme-main > .ht-button`,
  `#grid > .ht-button`: each bar button sits three levels below its bar's `.handsontable` element, under
  `nav.ht-page-navigation-section`, `.ht-sheets-bar__controls`, or `.ht-sheets-bar__paging`, and further below the
  container), `.ht-button__icon`, the modifiers alone, and `classList.contains('ht-button')`. None of the 20.0 modifier
  classes exists in 19.0.
- `20.0.0/bar-button-shared-rules` (stylesheets and the `<style>` of a template, not js: a js query of a 19.0 class
  still finds the button; its items are anchored as in the step 16 rule, with the same lookahead for a quote, so an
  attribute or an inline script query is not reported, a comma list in it too, `detect-bar-button-shared-rules-html`)
  reads the ten 19.0 class names (`ht-page-navigation-section__button`, `ht-page-first`, `-prev`, `-next`, `-last`,
  `ht-sheets-bar__button`, `__add`, `__all`, `__page-prev`, `__page-next`; the fixtures `detect-bar-button-shared-rules`
  and `detect-bar-button-shared-rules-names` hold five each). It reports a selector item that is one of them alone (an
  optional `button` tag and simple pseudo-classes, without parentheses), whose font, line height, `box-sizing`, and
  `transition` `.handsontable .ht-button` now sets with more weight (with one pseudo-class, the same weight, so the
  stylesheet loaded last wins), and a last compound with one of them and `:focus` or `:focus-visible` (neither inside
  `:not()`) and no `.ht-button` (outside parentheses, as in the step 16 rule: `:not(.ht-button).ht-page-first:focus` is
  reported), under any ancestor, whose outline the bars now take off with `outline: none !important`. A class-alone rule
  that sets only a color is reported too; the message names the five properties to check. Silent: a compound with
  `.ht-button`, a scoped rule that is not about focus (`.ht-pagination .ht-page-prev`), a pseudo-element (`::before`,
  and the one-colon `:before`, `:after`, `:first-line`, `:first-letter`), `:not(:focus)`, a descendant of the focused
  button (`.ht-page-next:focus .ht-icon`), `.ht-sheets-bar__tab`, `.ht-sheets-bar__button--disabled`, and longer names.
  A functional pseudo-class (`.ht-page-prev:hover:not(:disabled)`) is not read, and `button.ht-page-prev:hover` (more
  weight than the shared rule) is reported anyway: the rule is `review`.
- Known false positive of both rules: `matchStylesheetRules()` tests a nested Sass or CSS rule by its own selector
  before the resolved one, so `.ht-dialog { .ht-button {} }` and `.ht-pagination { .ht-page-prev {} }` are reported,
  although their flat forms stay silent. Judging a nested rule by its resolved selectors alone is an engine change for
  every `selector` rule, with a round in the codemod QA repository. A template literal whose text after an interpolation
  starts the item (`` `${scope} .ht-button` ``) is reported whatever `scope` holds, and a quote inside an attribute
  value starts a new item (`.ht-dialog[data-x="a"] .ht-button` is reported). A rule nested in a CSS-in-JS block is read
  by its own selector, as a nested rule of a stylesheet: `.ht-dialog { .ht-button {} }` in a js string is reported too.
- Known gaps (in the `partial` entry): a page-wide focus outline (`button:focus-visible { outline: ... !important }`,
  the guide's second Before block) no longer shows on these buttons either, but a selector of `button` alone fires on
  almost every stylesheet; and a query of `.ht-button` whose selector is built at run time.

The guide section 19 ("The `autocomplete` and `dropdown` lists are a listbox") has three rules, all `manual`, all with the
anchor `the-autocomplete-and-dropdown-lists-are-a-listbox`:

- `20.0.0/autocomplete-list-selector` is a `selector` matcher over stylesheets, js strings, and templates
  (`requires: "none"` with a `precheck` of `.autocompleteEditor` or `.listbox`, because a stylesheet of a project has
  no mark of the grid; the precheck is the bare word `autocompleteEditor`, because the `classList` form has no dot before
  it). It reports the class selector `.autocompleteEditor`, and `.handsontable.listbox` or
  `.listbox.handsontable`, and, in a second `anyOf` matcher (`regex`, `code: true`, so a comment is not read),
  `classList.contains('autocompleteEditor')` and a `getElementsByClassName()` whose string holds the class as a whole
  word (`'ht-listbox my-autocompleteEditor'` stays silent, and so does `contains('autocompleteEditorExtra')`).
  `.handsontable.listbox` still matches the list of the `handsontable` cell type, which keeps the `listbox` class
  (`handsontableEditor.ts`) and its styles, so the message says that the selector matches nothing for the autocomplete and
  dropdown lists and keeps matching for that one; the rule cannot tell which list a stylesheet means. Known gaps: other
  readers of the class (`className.includes()`, `classList.add()` and `.toggle()`, a jQuery `hasClass()`), which also name
  the class of an element the project makes. The `autocompleteEditor` of a property access (`Handsontable.editors.autocompleteEditor`), of a
  module path (`handsontable/editors/autocompleteEditor`, `./autocompleteEditor`), and `AutocompleteEditor` stay silent,
  because the class needs the `.` right before the name, and a string `'editors.autocompleteEditor'` is excluded by a
  lookbehind. `.ht-listbox`, `.listbox` alone, `.handsontable .listbox`, and the new `.ht-editor__list` markup stay
  silent. The guide also lists `td.current`, `.htCore`, and the `table`, `tr`, and `td` of the list: they have no pattern
  of their own, because they also name the cells of any grid, and the old list almost always carries one of the two
  classes above in the same selector.
- `20.0.0/multi-select-editor-holder-class` is a `selector` matcher (`precheck`: `ht-multi-select-editor`). The multi-select
  editor's container and dropdown element both lost the `handsontableEditor` class (now `.ht-multi-select-editor__holder`
  and `.ht-multi-select-editor`). It reports `.handsontableEditor` followed in the same selector by any
  `.ht-multi-select-editor*` class (compound or descendant, so `.handsontableEditor .ht-multi-select-editor-search-input`
  too), and `.ht-multi-select-editor.handsontableEditor` (a compound only: a `.handsontableEditor` below the multi-select
  class is a different element, so a descendant selector in that order stays silent). `.handsontableEditor` alone and a selector list that holds the two in different
  items stay silent.
- `20.0.0/list-editor-nested-grid-members` is a `regex` matcher (`code: true`) over js (`requires: "hot-file"`) for a read of
  `.htEditor`, `.htContainer`, or `.htOptions`, `this['htEditor']`, or a destructuring of any of the three from a variable
  (`const { htOptions } = this`, `const { htEditor } = editor`, `const { htEditor } = hot.getActiveEditor()`: the
  right side is any name). The members stay on the `handsontable` editor (`HandsontableEditor`), and a regex reads one
  file, so the rule runs only in a file that names `AutocompleteEditor` or `DropdownEditor`, or gets a list editor with
  `getEditor('autocomplete')` or `getEditor('dropdown')` (`unlessFileMatches` of
  `^(?![\s\S]*(?:\b(?:AutocompleteEditor|DropdownEditor)\b|\bgetEditor\s*\(\s*['"`](?:autocomplete|dropdown)['"`]))`,
  which matches only at the start of a file that holds neither; the rule-level field is compiled with no flags, so `^`
  is the start of the text and the lookahead runs once). A `HandsontableEditor` subclass in a file that does not name them
  stays silent, and so does a file that gets `getEditor('handsontable')` or `getEditor('text')`. Known gaps: a custom editor
  that extends a project's own subclass of `AutocompleteEditor` in another file, a test that reads
  `getActiveEditor().htEditor` or `getCellEditor()` with no mention of either editor (a `type: 'autocomplete'` or
  `'dropdown'` in a settings object is not a gate either, because a file with a `handsontable` cell next to it would
  report that cell's reads), and a file that holds a subclass of
  both a list editor and `HandsontableEditor`, or that gets both by name (it reports the reads of both, and the message
  says to leave the second alone). Closing those needs a binding-aware matcher.

Their fixtures are `detect-autocomplete-list-selector` (css), `-js`, `-class-api` (`classList.contains()` and
`getElementsByClassName()`, a file of its own because `-js` holds five matches), `-template` (vue), `-negative`,
`-negative-js` (which also holds the class API forms that must stay silent);
`detect-multi-select-editor-holder-class` (css), `-js`, `-template`, `-negative`; and
`detect-list-editor-nested-grid-members`, `-get-editor` (a file with `getEditor('dropdown')` and destructuring from a
variable, naming neither class), `-negative` (a `HandsontableEditor` subclass, and `getEditor('handsontable')`),
`-negative-names` (a list editor that names the members only in a comment and in longer names).

The guide section 24 ("Menus are lists, and `hotMenu` is removed") has four rules, with the anchor
`menus-are-lists-and-hotmenu-is-removed`:

- `20.0.0/menu-list-markup` is a `selector` matcher over stylesheets, js strings, and templates (`requires: "none"` with
  a `precheck` of the four menu classes). It reports a `table`, `tbody`, `tr`, or `td` element, or `.htCore`,
  `.ht_master`, `.wtHolder`, `.wtHider`, or `.wtSpreader`, that follows `.htContextMenu`, `.htDropdownMenu` (each also
  with a `Sub_<name>` suffix), `.htMenu`, or `.htSheetsBarMenu` in the same selector. `.ht-menu__list > li`, `.htItemWrapper`,
  a `td` of the grid, and a selector list whose `td` belongs to another item stay silent (the branch reads no comma,
  brace, quote, or semicolon between the class and the element). `.htFiltersConditionsMenu` has a rule of its own. A
  submenu class built with a template literal (`` `.htContextMenuSub_${name} td` ``) is a known gap.
- `20.0.0/menu-hot-menu` is a `regex` matcher (`code: true`) over js (`requires: "hot-file"`) for a read of `.hotMenu`,
  `['hotMenu']`, or a destructuring of `hotMenu` from a variable. A longer name (`hotMenuItems`) stays silent.
- `20.0.0/menu-table-border-width` is the same kind of rule for a read of `.tableBorderWidth`, `['tableBorderWidth']`, or a
  destructuring of it. A longer name (`tableBorderWidthPx`) stays silent.

- `20.0.0/menu-legacy-class-names` (`review`, because the legacy names keep working) is a `selector`
  matcher over stylesheets, js strings, and templates (`requires: "none"` with a `precheck` of the class roots). It reports
  a 19.x class name of the menus and of the Filters panel that 20.0 keeps as a legacy name: `.htMenu`, `.htContextMenu`,
  `.htDropdownMenu` (each also with a `Sub_<name>` suffix), `.htSheetsBarMenu`, `.htItemWrapper`, `.htSubmenuIcon`,
  `.htCustomMenuRenderer`, `.htSelectionDisabled`, the five `.htFiltersMenu*` part classes, `.htFiltersConditionsMenu`,
  `.htSelectUI`, and the `.htUI*` control classes of the panel. Generic names (`.htSeparator`, `.htDisabled`,
  `.htSubmenu`, `.current`, `.selected`, `.htMixed`) are left out on purpose: they name other elements too, and a selector
  for a menu item almost always also names the menu container, which the rule reports. A longer name
  (`.htUISelectCaption`, `.htMenuBar`) stays silent. The `.htUI*` names may also be a project's own markup, which the
  theme keeps styling, so the message says such a selector keeps working.

Their fixtures are `detect-menu-list-markup` (css), `-js`, `-negative`, `detect-menu-hot-menu`, `-negative`,
`detect-menu-table-border-width`, `-negative`, and `detect-menu-legacy-class-names`, `-negative`.

Match only the forms the guide says break, and add the new form to the fixtures of the rule (a positive and a negative
case) when a section grows. Each fixture has a `report.json` in exact mode. Keep a rule to five matches per fixture file,
because a sixth collapses the entries into one (`COLLAPSE_AFTER`).

`--list --from 19.0 --to 20 --include-draft` prints the rules of the draft, the line "Changes with no rule, to read in the
guide: N in 20.0.0." (N is the number of `notAutomated` entries), and the counts. A run that includes it with no `--to` selects it: `defaultTo()` takes the
newest manifest that has rules, so from 19.0 the run goes to 20.0.0, and without `--include-draft` it is "Nothing to
migrate" that lists `20.0.0 (draft)`. Without the flag, `--to 20` leaves it out and says so ("20 is a draft migration
(20.0.0) and was skipped. The run stops at 19.0.0."), and `--only 20.0.0/editor-shortcut-context` is the usage error
that names the draft and `--include-draft`. A `--to 19.1` or `--to 19.2` names a version with no migration of its own: from
19.0 the range is empty (the draft is above it), and from an earlier line the run stops at 19.0.0 with "No migration for
19.1 is known." The draft writes no range, and prints no "Next:" advice about release candidates, because it has no
`dependency` rule. The empty-draft behavior (`defaultTo()` skips a manifest with no rules, the run ends at the newest
migration that has rules, `--to` selects it and says "has no rules yet") is pinned with temporary manifests in
`draft-manifest.test.mjs`, because the shipped draft is not empty.

### The 14.x to 16.1 migrations

`versions/15.0.0/` (`from: "14"`), `versions/16.0.0/` (`from: "15"`), and `versions/16.1.0/` (`from: "16.0"`) are released.
The exports diffs end at the last release each manifest covers (14.6.2 to 15.3.0, 15.3.0 to 16.0.1, 16.0.1 to 16.2.0), and
the only removed name in the three is `Handsontable.dom.getComputedStyle`.

- **One manifest per major.** A removal of 15.2 (`rendererTemplate`) and the HyperFormula 3 bump of 15.1 sit in 15.0.0, so
  a project on 15.x does not get them, nor the details of the React rules. The README says so, with the `--only` run that
  shows them.
- **The old wrappers are reported, never rewritten.** The new ones have another API, and the old ones have releases up to
  16.2, so the `dependency` rules raise their range with the core and the run leaves it at `^16.1.0`. The React and Vue ones
  accept any later core (`>=16.0.0`), but `@handsontable/angular` asks for `handsontable ^16.0.0`, so its install fails next
  to 17.0 or later, and both `replaced` texts say so. Do not drop the bump instead: a run that ends at 15.x or 16.x needs it.
- **A React rule needs an import of `@handsontable/react` in the same file** (`allOf` with `import`): `settings`,
  `renderer`, and `editor` are valid props of the other wrappers. `react-renderer-editor-props` is a `regex`, because
  `property` with `in: "column"` also reads plain column objects, where `renderer` is right. It reads five levels of
  braces before the prop and stops at a `<`, so a prop of an element nested in an attribute is not the grid's. The look back
  is bounded, because an unbounded one costs time with the square of a text full of `editor=`.
- **Never advise `hotEditor={false}`.** The new wrapper reads `else if (props.hotEditor)` up to 18.x, so `false` is dropped
  and the column becomes editable. `editor={false}` on `<HotColumn>` reaches the core as it is, so the rule leaves it alone.
  On `<HotTable>` neither form works before 19.0 and both do from 19.0 on (`resolveEditorSetting()`), so that spot has a
  `review` rule of its own, `15.0.0/react-table-editor-false`. `19.0.0/editor-false` lists it in `twins`, so a run that ends
  at 19.0 reports the spot once, with the text of 19.0.
- **The `angular-component-inputs` rule reads Angular bindings only** (`[name]`, `*ngFor`, `hotId`). An unbound
  `<hot-column data="x">` looks the same in Vue, and the `partial` entry says so.
- **`container-selectors` was measured, not read from the guide.** Each form was counted with `querySelectorAll()` on
  15.3.0 and 16.0.1. The host compound is any one with a class or an id and no class of the grid, because
  `.htContextMenu > .ht_master`, `.htMenu > .handsontable`, and `.handsontableInputHolder > .handsontable` still match.
  Keep them in the negative fixture. An `#id.ht-theme-*` selector still matches when the container has the class itself, so
  it is a `review` rule of its own. `.my-grid.handsontable` is one too (`container-class-selector`): it breaks for a class
  of the container, and still matches a class that the `className` option sets. That rule skips the classes the grid puts
  there itself (`mobile`, `listbox`, `autocompleteEditor`, and the `ht` names) and a name that starts with a word
  (`orders.handsontable.title`, a translation key). The advice names `.ht-wrapper.handsontable`, which also holds after the
  18.0 change of the wrapper levels, and not a child path.
- **The `--ht-icon-active-button-*` rename is safe for another reason than it seems.** 16.0 reads
  `var(--new, var(--old))`, but its themes declare the new name, so the old one is never reached. Do not write that the old
  name is not read, or that the defaults are equal: some changed.
- **`16.1.0/legacy-stylesheet` reports and does not rewrite.** On 16.1.1 a rewritten import without `themeName` gives rows
  of 30 px instead of 24 px, and columns of 100 px instead of 52 px, and the option often stands in another file. A
  rewrite would also hide the spot from the 17.0 rule. The rule has no `example`: a twin takes over the message of the 17.0
  rule and not its example, so an example of 16.1 would stand under the text of 17.0.
- **`17.0.0/legacy-wrapper-imports` sets `twinText: "earliest"`.** Its own text names all three wrappers, and the earlier
  ones name the package the file imports and what it needs (Angular 16, Vue 3). The other 17.0 twins keep the latest text,
  because their 16.1 advice does not hold from 17.0 on.
- **PersistentState types have no 16.1 rule**, because they still exist there. The 17.0 rules report them.
- `16.0.0/modify-data-visual-row` and `19.0.0/col-to-prop-null` can report the same hook. They are not twins: each gives
  its own advice.

### The 10.0 to 14.0 migrations

`versions/11.0.0/` (`from: "10"`), `12.0.0/` (`"11"`), `13.0.0/` (`"12"`), and `14.0.0/` (`"13"`) are released. Their
exports diffs end at the last release each covers (11.1.0, 12.4.0, 13.1.0, 14.6.2).

- **`alter('insert_row')` has two successors.** Without an index 12.4 appends, and `insert_row_above` without one inserts at
  the top. `custom/removed-arguments.mjs` of 13.0.0 picks the name by the index and reports an index it cannot prove (a
  plain variable). Do not turn that into a rename.
- **The fourth argument of `getFirstNotHiddenIndex()` moved the start of the reverse search**, so dropping it is not neutral.
  The module drops it only where both versions agree (`false` in third place, `from - step`, or from 0 with step 1).
  The third argument must be missing or a boolean literal: 12.4 compared it with `true`, and 13.0 takes any truthy value.
- The calls in the 13.0 fixtures were run on the published 12.4.0 (before) and 13.1.0 (after): the data and the hook calls
  were the same. A new shape that the module rewrites needs the same check.
- **11.0 missing registration** needs the whole project, so it is a `dependency` rule with `unlessFact`. Only
  `registerAllModules()` or the full package silences it: 10.0 already had `registerPlugin()` and
  `registerLanguageDictionary()`, so a project with one of them would lose the report.
- **Type advice of 11.0 must hold at 19.0**, where every run ends. It says `GridSettings['<option>']` and not
  `Settings`, which 18.0 removed. Typecheck a new name against both packages. `{optionKey}` is filled from a wildcard
  only, so a rule that lists its names writes the key out (`type-rules.test.mjs`).
- **14.x removed 95 entry points, all `.d.ts` paths.** One `detect` rule reports them, and `isDeclarationPath()` in
  `type-rules.test.mjs` accepts them for a manifest that has it.
- `@handsontable/vue3` is not in the 11.0.0 bump: its first release is 11.1.0, so `^11.0.0` would still resolve, but no
  project on 10.x has it.
- The HyperFormula rules of 12.0 and 15.0 share a `mergeKey`, so a run to 15.0 or later shows the 15.0 text, which also
  names the 1.x guide.

### The 7.0 to 10.0 migrations

`versions/8.0.0/` (`from: "7"`), `9.0.0/` (`"8"`), and `10.0.0/` (`"9"`) are released. They rewrite the package ranges and
nothing else. Their exports diffs end at the last release each covers (8.4.0, 9.0.2, 10.0.0). Every behavior a message
names was run in a browser on the published 7.4.2, 8.0.0, 8.4.0, 9.0.2, 10.0.0, and 19.0.0. Do the same before you
change one, because the guides are not always exact.

- **The wrappers had version numbers of their own before 8.4.0** (react 3 to 5, angular 3 to 7, vue 3 to 6), so
  `hasOwnWrapperNumbers()` in `versions.mjs` marks such a range, and it does not count as below `--from` by itself while
  `--from` is below 10.0 (`isBeforeSharedNumbers()`).
  `belowLineOf()` in `dependencies.mjs` asks the `handsontable` range of the same `package.json` (the section of the wrapper
  first, a peer range last), so the "Run the tool with --from" hint never names 3.1, in a run from any version. A wrapper
  alone, or next to a grid that is not below `--from`, gets `oldestLineOfWrapper()`: 7.0 from the release that came with 7.0, else 6. No wrapper has an 8.0.0, so the 8.0 bump sets them to 8.4.0.
- **The typings before 11.0 have no `exports` map.** `derive-type-map.mjs` reads them. Its `spaceChanged` list holds the
  one removal it does not call a removal: `Handsontable.DefaultSettings` stayed a value and lost its type
  (`8.0.0/ns-default-settings`).
- **`collapsibleColumns` has no reliance rule.** The guide says it turned `hiddenColumns` on. On 7.4.2 the plugin is off
  with `collapsibleColumns: true` alone, so nobody relied on it.
- **`8.0.0/custom-editor-input` reads the `handsontableInput` class only.** An input with neither the class nor
  `data-hot-input` lost the keyboard after a click on 7.4.2 already. One with the class alone works on 7.4.2 and loses the
  keyboard from 8.0 on.
- **`setDataAtRowProp()` throws for a new property from 8.0 to 14.0, and works again in 16.0.** The advice,
  `setSourceDataAtCell()`, works in all of them.
- **`beforeRender` and `afterRender` are never renamed.** The names exist in 10.0 with another meaning, and a second run
  could not tell an old listener from a new one.
- **`uses-legacy-formulas` is not `uses-formulas`.** `18.0.0/dependency-hyperformula` adds a package for the second one, and
  code with `formulas: true` needs an engine first. The detect rule sets the fact with `emitsFact`.
- **`10.0.0/cell-mouse-hooks` needs a write to `cells`** (`controller.cells = `, `controller['cells'] = `), because setting it
  is the only use that blocked a selection. A read or a destructured `cells` is mostly the `cells` option or a DOM row.
- **The two formula rules skip quoted text and are linear**: each part of the pattern is `[^"]*(?:"[^"]*"[^"]*)*`, which has
  one way to match. They run in a file that uses Handsontable only, and the `notAutomated` entry says so. `UNIQUE` and
  `XIRR` stay out of the list, because HyperFormula 3.4 added them and the advice of a full run admits it.
- **The removed index hooks and `formulas: true` need an option object** (`requires: "option-object"`), because `hiddenRow`
  and `formulas` are common names of a project's own objects.
- The HyperFormula rule of 10.0 shares the `mergeKey` of 12.0 and 15.0, whose texts name the 0.6 guide too, because a
  longer run shows only the last text.

### The 6.2 to 7.0 migration

`versions/7.0.0/` (`from: "6"`) is released, and 6 is the oldest line the tool migrates from. No guide
covers the versions below it. The exports diff compares 6.2.2 with 7.4.2.

- **The rename runs before every other kind.** The matchers of all the others know only `handsontable` and `@handsontable/*`
  (`CORE_SOURCES` in `hot-bindings.mjs`), so a file that still imports a Pro package is no Handsontable file to them. Do not
  teach them the Pro names. `markChanged()` drops `ctx.derived()`, so the rules after the rename read the new import.
- **A `regex`, `selector`, or `unlessFileMatches` reads the original text**, where the Pro name still stands. A rule of any
  version that names the package in such a field accepts `-pro` (`legacy-stylesheet` of 16.1 and 17.0,
  `license-key-missing` of 18.1). The parity test in `migration-below-7.test.mjs` runs one project under both names to 19.0
  and fails for a rule that finds a spot under only one. Add the pattern of such a rule to its project.
- **`handsontable-pro` 6.2.3 depends on `handsontable` 6.2.2**, which `^6.2.3` does not admit. `detectInstalledVersion()`
  compares an installed package only with the range of the same package, and the nearest `package.json` that declares either
  one says which to read.
- **The `rename` map of a `dependency` rule needs a range it can raise** (`renameObstacle()`). `handsontable` at `6.x` would
  install the community package without the Pro plugins.
- **No later migration names a Pro package**, so the entries of the rename say `ctx.endsAt`, the version the run ends at.
- **The `selectCellByProp()` typing stayed in 7.0**, so TypeScript does not report a call.
- **The typings of 6.2 say `export =`.** `derive-type-map.mjs` reads that as the default export. `Handsontable.Hooks` is not in
  its diff: it was an interface and is only a namespace from 7.0 on (`7.0.0/ns-hooks-type`).
- **A JavaScript import needs no change**: both versions set `exports.default`, so `typings-default-export` reads `.ts` and
  `.tsx` files and a Vue block in TypeScript only (`ctx.parser`).
- **A run that starts above 6 selects no rule that knows a Pro name**, so `reportOldBelowFrom()` runs with the `dependency`
  rules of every version and gives the `below-from` warning. A Pro range that cannot be raised stays in the file, and
  `hostsOf()` counts it as `handsontable`, so the rules that ask for a package still find their host. A Pro range below
  `--from` does not count: a 6.x package must not get what 18.0 needs.

### A step below another one

A pull request that adds a manifest below an existing one follows "How to add a version" and also does this:

- **`from` is the line the step below ends at, not the start in the name of the guide.** 15.0.0 takes `"14"` (its guide is
  14.6 to 15.0), 16.0.0 takes `"15"`, and 16.1.0 takes `"16.0"`, as 17.0.0 takes `"16.1"`. With `"14.6"` a project on 14.0
  would be refused with no guide to follow. `versions.test.mjs` (`chainProblems()`) fails for a gap.
- **Leave no hole between two steps.** The same test fails for a manifest that leaves one out. Never ship an empty `released` manifest or a
  `draft` for such a step: `oldestCovered()` counts both, so the tool would accept the project and check nothing.
- **Link the later rules to the new ones.** A rule of an older version that reports the same spot as a later rule goes into
  `twins` of the later one and has its `kind`. The 17.0 rules for the legacy wrapper imports, the legacy stylesheet, and
  PersistentState link to 15.0, 16.0, and 16.1 this way. `replaced` of a `dependency` rule merges by package name and needs
  no link. No signature finds a
  missing link between two `detect` rules with no `mergeKey`, so the last block of `below-17.test.mjs` runs the shipped
  manifests from the `from` of each and fails when one of these spots is reported twice.
- **The snapshot of the guide exists** (`test/helpers/site-anchors/`). Add its row to
  `GUIDES` in `draft-manifest.test.mjs`. An older guide can have a change whose heading carries no number, and its snapshot
  then lists every change in `changes` (`changesOf()`). One section can hold several changes (the removals of 8.0): the
  test asks for one rule or entry per heading, so cover the rest with a `partial: true` entry.
- **Generate the exports diff** with `tools/derive-type-map.mjs`, also for a step that only reports: a released
  manifest without one fails `type-rules.test.mjs`. The tool was checked on the typings from 6.2 on.
- The README and the docs page (`docs/content/guides/upgrade-and-migration/migration-codemod/`) say which version is the
  oldest one, in the text and in the "Supported migrations" list.

## How to add a rule

Add an object to `rules`, pick an existing `kind`, fill its required fields, and add a fixture. A rule of a kind
with no registered transform is listed as "not implemented" by `--list` and skipped silently by a normal run.

A pull request that is breaking, deprecates something, or adds a section to the draft guide needs a rule or a
`notAutomated` entry in the draft, or `[no codemod rule: <reason>]` in its description: the `codemod rule` job of
`checks.yml` blocks it otherwise (`.ai/BREAKING-CHANGES.md` → Codemod rule). The `codemod-rule` skill is the recipe: which
of the four answers fits, the files each one touches, how to get the `output` and `report.json` of a fixture from a run of
the tool, and the tests to run.

### Add an example to a report rule

A rule that only reports can say what the code should look like. Add `"example": { "before": "<code>", "after": "<code>" }`
to the rule, next to `guide`. `after` is required and `before` is optional (leave it out when only the target shape
matters). Both are non-empty strings that may hold line breaks (`\n` in the JSON), and the object takes no other key
(`exampleProblems()` in `manifest.mjs`, mirrored in `manifest.schema.json`). Take the code from the matching step of the
migration guide, so the report and the guide agree, and keep the rule's `message` readable: where the message already
holds a short snippet, do not repeat a long one in the example.

- **Where it renders.** The runner copies it from the rule to every entry, like `guideUrl`. The console and Markdown
  reports print it once per rule group, below the `Guide:` line, so the collapse of many matches is unaffected (the console
  indents it, the Markdown report uses `codeBlock()`). `--json` puts it on each entry of the rule as `example`
  (`{ before?, after }`, no key for a rule without one). `--list` and the TODO comment in the code do not carry it. Adding
  the field is not a `schemaVersion` bump, because the document grows and no field changes its meaning.
- **What it must never hold.** No sanitizer call (`DOMPurify.sanitize(...)`, `Handsontable.helper.sanitize(...)`), no
  license key value or `licenseKey` option, no `non-commercial-and-evaluation` key, and no edit to a Browserslist target.
  The tool never inserts these, and an example is advice a reader copies. The seven rules that never insert code carry no
  example (`helper-sanitize`, `html-without-sanitizer`, `license-key-missing`, `non-commercial-license-key`,
  `sanitizer-source`, `sanitizer-new-sources`, `browserslist-targets`). `test/rule-example.test.mjs` fails on a match in the
  shipped manifests and on an example in a rule that rewrites.
- **Plain text.** `renderMarkdown()` cuts a run of blank lines to one (`collapseBlankLines()` in `lib/markdown.mjs`),
  except inside a fenced block, so the blank lines of an example reach the report as written, also in a fence longer than
  three backticks. Keep the example short anyway: it is advice a reader copies.
- **Only on a rule that reports.** An example shows a target shape the tool did not write. A rule with `safe: true` has
  nothing to show.

### Add a suggestion to a report rule

Where the replacement depends on the value at the spot (a Numbro pattern, a Moment format, the width and color of a
removed variable), a rule that only reports can compute it per spot. Name a suggester in the rule's `suggest` field
(`SUGGESTERS` in `src/lib/suggest/index.mjs`, mirrored in the `enum` of `manifest.schema.json`). `validateRule()` rejects
an unknown name, a suggester that does not serve the rule's kind, and a rule that rewrites.

- **A suggester is a table, not a parser.** It takes plain values and returns the code, or `null` for anything outside a
  finite table it can prove: `numbro.mjs` accepts one restricted grammar, `moment.mjs` only exact formats whose order
  and separators a known locale writes (checked with the ICU of Node 22), and the currency of a culture comes from the
  language files of Numbro 2.5, keyed by its full tag, minus the four cultures whose Numbro currency is not the one of
  their region. Return `null` rather than a guess, because a reader copies the code. `test/suggest.test.mjs` pins the
  exact output of every grammar branch and every date and time format, a sample of the culture currency table, and the
  out-of-table inputs with `null`; a new grammar branch or format adds its row there. Check a new row against the old
  library itself, the versions 17.1.0 shipped (numbro 2.5.0, which the root `pnpm-lock.yaml` also holds, and moment
  2.30.1, where the lockfile holds 2.31.0: install both from npm in a scratch directory): the digits must be equal for
  random values, ties and negative values included, and only what the locale decides (spaces, the side of a sign) may
  differ. The comparison is a one-off script, not a test, because the suite does not install either library.
- **What it reads.** `detect` (`suggestionInputOf()` in `transforms/detect.mjs`): `value` (the string at the matched
  key, a literal or a `const` one hop away), `siblings` (the string keys of the object or JSX element that holds it),
  and `outer` (the keys one level up, the column of a `numericFormat`), `opaque` (the levels whose object has a spread,
  a computed key, a method, or an accessor, or that a write through the variable holding it may change
  (`writtenLater()`: `col.locale = 'fr-FR'`, `Object.assign(col.numericFormat, ...)`, or a replacement of the object or
  one above it; a write elsewhere in the variable, `settings.data = rows`, does not count, and a write through another
  name is not seen), so a key may be set where the tool cannot see it: the numbro and date suggesters then give none
  where they read that level), `added` (the keys of `outer` this run wrote: a node with no `loc`, as `optionMove`
  builds), `place` (`property` or `jsx`), and `holder` (the key that holds the object of the match, and its place), so
  the code is printed for the spot by `printSuggestion()` in `format.mjs`. An `annotatedObject` match passes its
  object's literal keys and the place `object`. A template part and a dynamic site (an assignment, `setCellMeta()`) have
  no path, so they get no suggestion. `cssVariable` (`suggestionFor()` in `css-variables.mjs`): the selector and the
  custom properties of a rule at the top of the stylesheet, the names of the custom properties other rules set
  (`elsewhere`), the names other rules with the same selector set to another value (`sameSelector`; another `<style>`
  block of a Vue file counts as one, because the tool does not read its selectors; a selector list counts when it shares
  one member with this rule's list, in any order), and `scoped` for a Vue `<style scoped>` or `module`, an Angular
  component stylesheet, and a CSS Modules stylesheet (`*.module.css`; only for the suggestion, the `scopedAdvice` of the
  rule does not change). `themeToken` (`handle()` in `theme-tokens.mjs`): the theme name of `registerTheme()` and the
  values of the `tokens` object (`null`, so no suggestion, for one with a spread, a computed key, a method, or an
  accessor).
- **Order matters.** `optionMove` runs before `detect` (`KIND_ORDER`), so in a default run `18.0.0/numeric-format-culture`
  has already moved `culture` to the column's `locale` when `18.0.0/numbro-pattern` reads it. The suggester reads both,
  and trusts the outer `locale` for the currency of `$` only when this run wrote it (`added`) or it is `en-US`: Numbro
  ignored the `locale` of 17.x, so a `locale` the code already had says nothing about what `$` showed.
- **Where it goes.** The entry gets `suggestions: [{ line, code }]` (only when non-empty), and a collapsed entry gets
  one per match that has one; the renderers print one block per distinct code with every line that has it
  (`suggestionGroups()` in `report.mjs`), and `--json` lists each match and writes every line break as `\n`. `ctx.todo()` takes it as `{ suggestions }` in its fifth argument. `store()` in
  `runner.mjs` adds the part's `lineOffset` to each `line`, as for `line` and `lines`. The console and Markdown reports
  print it under its location, through `plainText()`; `--json` puts it on the entry. It never reaches the TODO comment
  or the file, and the `Report` dedupe key leaves it out. The report names a suggestion by its line (one entry stands
  for every match of a line, and a collapsed entry labels each suggestion with the line), so the matches of one line
  keep their suggestion only when they all have the same code (`suggestionsOf()` in `detect.mjs`, which also gives no
  suggestion to an `annotatedObject` match whose object another match reads, and `Report.add()`, which drops the
  suggestion of a merged entry whose code differs). An entry that
  a twin takes over (`ctx.todo()` returns early for the twin) drops its suggestion with it.
- **One spot, one suggestion.** Where two rules report one block (`css-wrapper-border-width` and `-color`), only one
  carries the suggester, or the reader sees the same code twice.

## How to add a rule kind or a transform

1. Add the kind to `RULE_KINDS` and `src/manifest.schema.json` (the `enum` and an `allOf` branch), and, if it is
   new, to `KIND_ORDER`. Decide its phase (`PHASE_TWO_KINDS`).
2. Write `src/transforms/<name>.mjs` against the contract above and list it in `TRANSFORMS` in
   `src/transforms/index.mjs`. Two modules cannot claim one kind.
3. If the transform needs a new file type, add an adapter that follows the `Adapter` typedef and register it in
   `src/adapters/index.mjs`. An adapter with `implemented: false` is skipped by the runner.
4. Set the adapter's `precheck` so the file is parsed only when it can matter. The CSS precheck does not require
   the word "handsontable".

## Fixtures

`versions/<version>/__fixtures__/<case>/` holds `input.<ext>`, `output.<ext>`, and optionally `report.json` and
`options.json`. `test/fixtures.test.mjs` finds every fixture by itself and, per fixture:

- transforms the input with only that version's manifest and asserts the output equals `output.<ext>`;
- asserts that no entry is a `parse-error` or a `transform-error`;
- compares `report.json`, an array of `{ ruleId, severity, line? }`: every expected entry must match a distinct
  actual entry on the fields it names, and extra actual entries are allowed. `report.json` may also be
  `{ "exact": true, "entries": [...] }`: the actual report must then have exactly that many entries, each matched on
  the fields it names. Every `detect-*` fixture and every negative fixture uses exact mode (an empty list for a
  negative fixture that reports nothing), and a fixture whose run reports anything has a `report.json`;
- transforms the output again and asserts zero changes (idempotency);
- treats a fixture whose output equals its input as a negative fixture that must stay byte-identical.

`options.json` may set `aggressive` (boolean), `only` (array of rule ids), `phase` (`2` for a `package.json`
fixture), and `facts` (keys present before the run, such as `["uses-formulas@."]`). Put the non-match in the fixture of
the rule, for example a longer name that shares a prefix. Fixture directories are excluded from lint by
`.eslintignore`.

## The `safe` contract

`src/lib/safety.mjs` is the one definition. Every rewriting transform asks `rewrites(rule)`.

- `safe: true`: the tool applies the rewrite by default.
- `safe: false`: the tool never edits code for the rule. It reports `manual` entries. It may leave a
  `TODO(handsontable-codemod ...)` comment, which is not a code change, when the rule says `todo: true` or the rule
  only says that something was removed (`removed: true`, `exportRemoved`, an `optionRemove` that is not safe).
- `detect` and `exportRemoved` rules only report. The manifest loader gives them `safe: false`, and a `safe: true`
  on them is a validation error. Every other kind must state `safe`: an omitted value is a validation error, so
  nothing defaults.
- `createContext` in `runner.mjs` enforces it: a `changed` entry from a rule that does not rewrite throws, and the
  file ends as a `transform-error`. `ctx.todo()` and `manual` entries stay legal.
- A rule that is not safe still tells the user what to do: `reportInstead()` writes the `manual` entry (the rule's
  `note` or `message` follows the instruction) and, for `todo: true`, the TODO comment. A removal advisory
  (`removed: true` on `cssVariable`, `themeToken`, `namespaceType`) never deletes, so its `safe` is `false`.
- Use `safe: false` for a change that is not behavior-preserving. `18.0.0/helper-sanitize` ran DOMPurify in 17.1 and
  is a pass-through in 18.0, so unwrapping it would drop sanitization the project relies on. A rename to the
  documented successor type is not that case, even when the successor is looser: `type-multicolumnsorting-config`,
  `type-columnsummary-endpoint`, `type-columnsummary-detailedsettings`, `type-undoredo-action`,
  `type-customborders-borderoptions`, and `ns-customborders-borderoptions` are `safe: true`, and a one-sentence `note`
  says what changed in the shape. The note is a `review` entry with `scope: 'run'` (the rename is applied), so it shows once per run under
  "Read once" and counts as a note, not as a spot to review and never for `--fail-on-manual`. Keep a type rename report-only (`safe: false`, `todo: true`) only when the successor is not the same
  concept.
- `optionRemove` is `safe: true` only when the removed option is ignored at runtime in the target version.
  `correctFormat` (no built-in code reads it in 18.0.0, 18.1 warns) and `datePickerConfig` (`DateEditor#prepare` warns
  and ignores it) qualify, but only for the built-in cell types: a custom editor, renderer, or validator can still read
  them. So both rules carry `readerAdvice`, which asks for the custom reader check (see Traps) and keeps the option
  when it cannot rule a reader out. Its comment says `Deleted <name> here.` only on a deletion.

## TODO comments

Two writers leave a marker. A transform that knows the exact node calls `ctx.todo()` or `ctx.comment()`. Every other
`manual` or `review` entry of a js or css part gets a generic marker (`wantsMarker()`) at its `line` (and at each of `lines` for a collapsed
entry): `createContext()` collects them and `applyMarkers()` places them after all transforms ran, so a line still
names the node it was taken from. The anchor is the outermost node that starts on the line (a function body on the line
of its signature never takes it), then `markerTargets()` climbs to a property, array element, or statement on lines of
its own, a JSX element, or a declaration; a `BlockStatement` is never an anchor. A block that opens the line has no
statement above it to take the marker when it stands among the statements of a program or another block (`{ a();
hot.undo(); }`), so `createMarkerIndex()` falls back to the outermost node of that line that is not a block, the first
statement inside it, and the marker lands in front of that statement. A shape with no anchor at all stays report-only,
and `marked` and the summary count say so. A run is idempotent because
`hasJsTodo()` looks for the same comment on every place of that chain (an earlier run, or a rewrite of the element,
can have spread a one-line object over lines, which turns a property into one with its own line), and `addCssTodo()`
looks through the run of comments before the node. The same spreading moves the code after the object to a line of its
own, so the second run anchors a call on an inner statement while the first run commented the enclosing one (the
outermost node of the shared line, first in document order, so also an earlier statement of the same line). `anchorsAbove()`
in `marker.mjs` lists every statement, member, and array element up to the root, plus the earlier siblings of each that end
on the line it starts on, and `hasEarlierTodo()` in `todo.mjs` counts a comment of the original source in front of any of
them. `sitsBefore()` reads the text between the comment and the node from recast's `Lines` object (`node.loc.lines`), not
from `source.slice()` with parser offsets: the offsets count the text recast hands to the parser, with `os.EOL` line breaks
and leading tabs as spaces, so on Windows or in a tab-indented file they are not offsets of the part's text.
It reads the original source only, so a marker this run writes for one spot never stands in for another. The cost: a
call added later, deep inside a function whose enclosing statement already carries the same comment, gets none, and
stays in the report (`marked` is then true for it). `idempotency-nested.test.mjs` is the guard. The default is on for a `manual` or `review` entry in a js or css part. It is
off for a `scope: 'run'` note, an entry with `todo: false`, a rule with `todo: false` (`18.1.0/license-key-missing`, whose advice holds for every environment, and
`18.1.0/synthetic-header-mousedown`, which flags test code, and `18.1.0/column-move-hooks`, which matters only to code that
detects a header click), and any part that cannot hold comments (templates, HTML,
`package.json`). `stored.marked` says a marker is in the code, `counts().marked` totals them, and the CLI prints
"N of M are marked in the code" from it. The first sentence of every advice or message starts with an action verb:
`test/advice.test.mjs` checks the rule files, and the TODO text of every fixture output.
A SCSS file that already has `//` comments gets a `//` marker on a line of its own (`CssDocument` `lineComments`).

A comment on a node makes recast print that node again, and recast prints an object it prints again over several
lines, so a marker on the `{ ... }` of a one-line array element would spread it although no key changed. A node of a
different type is patched on its own range, with no layout, so `applyMarkers()` hands such an element to
`MarkerCarriers` (`src/lib/carrier.mjs`) instead of `addJsTodo()`. After the last mark, `commit()` swaps the element
for an identifier named by a sentinel and the exact text of the element, and `printJsPart()` calls `spliceCarriers()`,
which turns each sentinel into the `//` lines, in the indentation and line terminator of the line it stands on. Only
the text of the part is touched after printing, so tabs and CRLF stay as they were. The swap is checked, and fails
closed: an element is carried only when it is an expression on lines of its own, a single line, not in parentheses,
has the comments the parser found, and prints (`printWithoutComments()`, recast's own printer on a copy without
comments) as its original text, so a carrier can never undo a rewrite. Any other element goes through the AST as
before and is reprinted. A sentinel that is missing or stands twice throws, and `transformFile()` turns that into a
`transform-error` that leaves the file alone. When only white space and single-line block comments precede the sentinel on its line (`/* fx */ { ... },`), the
comment lines go above that line, at its indentation, so the element keeps the comments it had; anything else before
the sentinel keeps the older placement. The second run finds the marker because the parser attaches both comments to
the element. A property keeps its children's text when it is printed again, so its comment never moves anything and
takes no carrier, with one exception: recast prints a trailing line comment of a node it prints again in front of the
node, so a property on a line of its own with a line comment after it (`rowHeights: 28, // eslint-disable-line x`) lost
that comment to the line above, and the directive no longer covered the code. Such a property (`isTrailedProperty()`:
a plain `key: value`, not computed, shorthand, a method, or an accessor, whose comments hold a trailing `//` comment
of the file, on its line or, for the last property, on the line below) takes the statement carrier below: `scanTree()` collects it, `statementText()` accepts it, and
`swapSite()` swaps its key. Any other property keeps its TODO in the tree. `statement-carriers.test.mjs` pins it (the
last block). Known gap: `removeProperty()` in `options.mjs` splices the list of properties, so recast prints the whole
object again, and every line comment that trails a property of that object moves to the line above, carrier or not
(also with `--no-todo`, so it is not about the `Deleted <name> here.` comment); cutting the removed property out of the text, as `removeStatement()` cuts a statement, would
close it.

**A statement takes its comment as text too, through the tree first.** A comment on the `if` statement of a kept call
that is the whole body of a statement without braces (`if (c) call();`, from `ctx.todo()` in `methods.mjs`) made recast
print `if (c)` and the call indented on the next line, a label lost the indent of its statement, and `for (;;)` came
out as `for (; ; )`. recast patches a node of another type that is an expression into the range of the old one, but a
statement of another type it cannot patch, so it prints the whole list of statements again. A swap of the statement
itself is therefore no carrier, and the TODO is not queued either: `ctx.todo()`, `ctx.comment()`, and `applyMarkers()`
write the comment into the tree as before (`addJsTodo()`), so every later rule sees it (`hasJsTodo()`, the twin check)
and a rule that removes a declaration moves it with the declaration's other comments. The comment objects of
`insertLineComment()` are remembered (`isToolComment()`). After the last rule, `MarkerCarriers.commit()` reads the
tree once (`scanTree()`), and for every statement that holds such a comment, wherever it ended up, it takes the comments
of the tool off and tries to carry them. A statement is carried when it is a `Statement` or `Declaration` of the parse
(it has an `original`), has the comments the parser found (once the tool's own are off) and none of them turned into
a trailing one, stands on one line, starts its line (white space, or a byte order mark, before it), and prints as its
original text (`statementText()`). Then the first expression of the statement in the text, the one with the smallest
start column (the outermost where two start together), outside any JSX element, on one line, with no parentheses of its
own, is swapped for an identifier named by a sentinel and the text of that expression (`swapSite()`,
`carryStatement()`). That swap is a patch of the range of the expression alone, so the statement prints as it was with
the sentinel in it, and the printed copy of the statement is compared with `prefix + sentinel + the rest of the text`
before the swap is kept. A statement that fails any step keeps the comments in the tree and prints as before. After
printing, `spliceCarriers()` finds the sentinel, checks that the text from `sentinel - prefix` has the statement
exactly, removes the sentinel, and puts the comment lines above the line, above a run of next-line directives, at the
indentation of the line. So a later rule that rewrites the statement wins on its own (the print check fails and the
comment stays in the tree), a second TODO of another rule lands in the same place, and a twin chain leaves one comment.
Shapes that stay with the printer: a statement that shares its line with other code (`{ call(); }`, `function f() {
call(); }`, `a(); call();`), a brace-less `if` with an `else`, or a label, that spans lines (a multi-line statement
whose layout the printer keeps otherwise: a block, a call with its arguments on lines, an object, a template literal), a
statement with no expression in it (`debugger;`), and a JSX statement. Reading the multi-line claim: a comment on a
multi-line statement keeps the layout, except where a clause stands on the line of its keyword inside it
(`if (a) b();` then `else c();`, `label:` then its loop).

**A removed expression statement is cut out of the text.** `ctx.removeStatement(path)` (`methods.mjs`,
`pruneKeepingComments()` is the fallback) swaps the statement in its list for another expression statement whose
expression is a sentinel identifier. recast patches a statement of the same type into the range of the old one (the
statement's own `;` included) and leaves the list the same length, so the statements around it are neither reprinted nor
joined. The comments of the statement go onto the stand-in as the same objects, so they print where they stood, and
`removeStatement()` refuses a statement whose comments a rule changed. After printing, `cutRemoved()` removes the
sentinel with its `;`: the whole line with its break when nothing else stands on it (the break before it when it is the
last line and has none), else the statement and one run of spaces, the one after it, or the one before it when nothing
follows. A file without semicolons would run the line before into a line that starts with `(`, `[`, a template, or an
operator, so a `;` stays in that case (`startsWithContinuation()`, `endsUnterminated()`; a run of removed statements is one
gap, the stand-ins are skipped to reach the statements that stay). A previous statement that ends in `}` counts as ended,
so `const o = {}` before a removed call and a line that starts with `(` is still joined, as it was on the old path: the
guard does not cover it. `commit()` drops a stand-in that
left the tree with its container. When another rule changed the length of the same list the printer lays the list out
again, and the stand-in prints on a line of its own (no `loc`), so the cut still holds and a shared line is split. The
removal of an import declaration (`removeNamedImport()` with `cut: ctx.removeStatement`) is cut as text too: the specifier
is edited first, its comments move to another declaration, and the declaration is swapped for `import "sentinel";`, an
`ImportDeclaration` with no specifier (same type as the old node, so recast patches it into the old range), which
`cutRemoved()` takes out with its keyword and quote. A byte order mark that stands alone on the line goes with it. The
comments of the declaration are not kept on the stand-in when they moved (`keepComments: false`). `spliceCarriers()` reads the printed text once as lines (`sentinelLines()`) and edits the line a
sentinel is on, and `intendedLiterals()` finds the record of a carrier identifier through `recordOf()`, a map: a file with
thousands of sentinels (a removal of every call of a generated file) costs a few times the print and not its square, as
a search of the whole text and a scan of all carriers for each identifier did. The comment text always comes from
`formatTodo()`, and `hasJsTodo()` and `MarkerCarriers.has()` are the two dedupes of one run.

A TODO comment is `TODO(handsontable-codemod <ruleId>): <first sentence of the advice> See <guide link>`. The advice
is cut to about 100 characters by `shortenAdvice()`: the first sentence, plus the next one while the first is under
40 characters. The full advice stays in the report entry. Write the advice of a rule so that its first sentence says
what to do. A caller with a better short form passes it as the fourth argument of `ctx.todo()`. Dedupe compares the
whole comment, and the text is a pure function of the rule, so a second run adds nothing. The parser attaches a
comment on a one-line object to the property before it or after it, so `addJsTodo()` does not trust the attachment:
it takes the comment list of the whole part (`collectComments()`) and counts a comment with the same text that has
nothing but white space, commas, and `}` between it and the target (`sitsBefore()`). A node the run built has no
offsets, so only its own comments count. recast prints a trailing line comment before its node, never after it, so
a comment cannot trail the last property of an object. A TODO about a property that stays goes on the property
when it has lines of its own, else on the enclosing statement (`anchorForProperty()`).

## Traps

- **What stands before the first statement stays (`lib/leading-trivia.mjs`).** recast prints a shebang through the
  `interpreter` node of the parser, and when the first statement is printed again it can swallow the line break of the
  shebang, put the shebang after the directives, drop a byte order mark, or lose a comment. `printJsPart()` therefore works
  on a text with no byte order mark (`splitBom()`) and with the shebang line turned into a `//` comment of the same length
  (`maskShebang()`), so recast treats it as any comment, and writes `#!` back after printing (`unmaskShebang()`, which throws
  when the line is not the first one any more). `assertLeadingTrivia()` then parses the source and the printed text with the
  plain parser and checks that the directives are equal and that the comments before the first statement of the source
  are still in the printed text, in order (more are allowed: a TODO, a comment moved from a removed statement). A throw is a
  `transform-error`. A `.ts` file that starts with a byte order mark and a shebang is parsed as the shebang being a comment.
- **A TODO goes above a directive for the next line.** `insertionIndex()` in `todo.mjs` puts a comment above the run of
  `NEXT_LINE_DIRECTIVE` comments (`eslint-disable-next-line`, `@ts-expect-error`, `@ts-ignore`, `prettier-ignore`, a coverage
  ignore, ...) that ends the leading comments of a node, `addCssTodo()` does the same for the comment nodes before a rule, and
  `spliceCarriers()` for an array element (`aboveDirectives()`). `eslint-disable-line` and a plain note are not directives. A
  second run finds the TODO through the directive, because `sitsBefore()` looks through other comments.
- **The comments of a removed import go to the import that took its name.** `removeNamedImport(j, root, declaration, specifier,
  { commentsTo })` appends them (as leading comments, after the target's own) to `commentsTo`, which `moveNamedImport()` sets to
  the declaration that now holds the specifier. A removed first statement still gives its comments to the next statement,
  before the ones that statement had, so a license header stays on top. The declaration itself is cut out of the printed
  text (`options.cut`, see "TODO comments"), so its neighbors keep their bytes. The one case left with the printer is a
  list that another rule also changed in length (README, Limitations).
- **Line endings.** The printer writes one terminator for a part (`workingTerminator()`: `\r\n` when CRLF is at least as
  common as bare LF, else `\n`). `printJsPart()` then calls `restoreLineEndings()`. A source with one kind of break gets
  it back everywhere (a lone `\r` too). A source that mixes kinds is aligned with the printed text by the longest
  common subsequence of its lines, computed twice (earliest and latest match, the second on the reversed arrays): a
  line that both alignments pair with the same source line takes that line's ending, a line that neither pairs takes the
  dominant ending, and a line that they pair differently, or pair in one and not in the other, is fine only when every
  line it could be ends the same way. Otherwise it **throws**, and `transformFile()` leaves the file alone as a
  `transform-error`: no heuristic may put a wrong ending on a line the tool did not touch. The README says the same.
- **A path comparison on a case-insensitive file system uses the file system, not strings.** `realpathNative()` returns
  the stored case, and `stat(..., { bigint: true })` the inode. `git ls-files --error-unmatch src/A.JS` does not match
  `src/a.js` even with `core.ignorecase`.
- **The Markdown report escapes what it did not author** (`markdownText()`). A message may hold a literal tag the tool
  names (`<style lang="less">`), a name from the project, or a source line. An entry can carry `quoted: [...]`, the
  fragments of its message that are the user's text (the parse-error entry quotes its line), and each becomes a code
  span with a fence one backtick longer than its longest run. Locations and file names are code spans. Everything else
  outside a code span has `\ & < > * _ [ ] | ~` and a leading `#`, `-`, `+`, or `1.` escaped. A transform that quotes
  user text in a message sets `quoted` rather than writing backticks. `plainText()` runs over the console report and
  every byte the CLI writes (a diff line included), so an escape sequence from a file name or a source line is printed
  as `\x1b`.
- **A regular expression with `$` on a growing slice, or a `slice` and `+` of the whole text per edit, is quadratic.**
  Read a run of white space with `trimStart()`/`trimEnd()`, test the text before an offset by walking backward from it,
  and build the edited text from pieces in one pass (`CssDocument.print()`, `isReference()` in `css-variables.mjs`). Add
  the input to `test/scan-complexity.test.mjs`.
- **Windows.** The suite runs on Windows in CI. Three rules keep it green. (1) recast ends a printed line with `os.EOL`
  (`\r\n` there) unless it gets `lineTerminator`: product code prints through `printTree()` (`src/lib/print.mjs`) or
  passes the terminator itself (`printJsPart()`), and tests print through `print()` in `test/helpers/parse.mjs`.
  `test/windows.test.mjs` fails on any `.toSource(` in `src/` without `lineTerminator`. To reproduce a Windows
  failure on another host, preload a module that sets `os.EOL` to `\r\n` (`node --import <file> --test ...`).
  (2) A path decision goes through `src/lib/paths.mjs` (`leavesDirectory()`, `insideRelative()`, `toPosix()`), which
  takes the `path` flavor, so the tests run the `path.win32` cases anywhere. Never test a path that was already turned
  into forward slashes with the platform `sep`, and compare `realpath()` results only (a temp path may be a short
  `RUNNER~1` name). (3) Reported paths are project-relative with forward slashes on every platform.
- ESLint runs with the root config through `.eslintrc.cjs` and needs `--ext .mjs,.cjs`. `space-before-function-paren`
  is `never`, so write `async() =>`, and `arrow-parens` wants parentheses around a parameter of a block-bodied
  arrow. `npx eslint --fix` fixes both.
- The tests build temp projects under `os.tmpdir()` and run `git` with an explicit identity. Never create a test
  project inside the monorepo, or git sees the monorepo.
- `jscodeshift` parsers: `ts` for `.ts`, `.mts`, `.cts`; `tsx` for `.tsx`; `babylon` for everything else, because it
  parses JSX, Flow-style annotations, and top-level await in a `.js` file.
- A recast reprint changes only the nodes a transform touched. The tool writes only changed files and tells users to
  run their formatter.
- recast prints a `StringLiteral` with the file-wide quote style and ignores its raw text, so editing `value` flips
  the quotes of that one string. Use `replaceStringLiteral()` from `src/lib/string-literal.mjs`: it swaps the node
  for a `Literal` that carries the raw text, which recast prints as is.
- The `vue` adapter returns parts in source order: a `js` part per `<script>` and `<script setup>` (parser by
  `lang`), a `css` part per `<style>` (`css`, `postcss`, `scss`) that carries `scoped` and `module` (read as `ctx.cssScope`), and a `template` part with `root = { content }`.
  `lineOffset` is the zero-based line of the block content start, which is the tag's line, so part line 1 is the tag
  line. Parts carry `start` and `end`, and `print` splices changed parts back last to first. A script or style block
  without a match for the `js` or `css` precheck gets no part, and `less`, `stylus`, `sass`, and `src=` blocks are
  listed in `handle.skippedBlocks`. A transform edits a template by assigning `root.content` and calling
  `markChanged()`. The adapter's `precheck` lets a file through when it names `handsontable` or a `--ht-` variable,
  or opens a `<hot-table>`, `<hot-column>`, `<HotTable>`, or `<HotColumn>` tag, so a template-only component with a
  globally registered wrapper still gets its template reports. The `.html` adapter's `TEMPLATE_PRECHECK` has matched
  those tags from the start.
- `cssVariable` and `themeToken` rules are a rename (`from`, `to`) or a removal (`from`, `removed: true`, `advice`).
  `RULE_KINDS` cannot express "`to` or `removed`", so the transforms throw on a rule with neither and
  `validate(rule)` of both kinds checks it at load. `themeToken` rewrites keys only inside the arguments of
  `registerTheme`, `reinitTheme`, and `.params()` (a rule can set `callees`); `createTheme` is not public API. A
  `.params()` call needs a theme receiver (`isThemeReceiver()`): a call chain rooted at a binding of
  `handsontable/themes` (import, namespace import, or `require`), or a variable that holds one (`addThemeVariables()`,
  one hop). `axios.get(url).params({ ... })` stays untouched. A token is a key of the `tokens` object of the config
  (`tokenProperties()`: the argument, or a branch of a conditional or logical expression, then its `tokens` property).
  The theme API takes `{ name, sizing, density, icons, colors, tokens, colorScheme }` and holds every token in `tokens`
  (`ThemeParams` in `handsontable/src/themes/types.ts`; any other top-level key only gets a warning from
  `validateKeys()`), so a key of `colors`, `icons`, `sizing`, or `density` that is spelled like a token is a palette entry,
  an icon slot, or a size. The generic note for a file that imports `handsontable/themes` skips those sections too
  (`inNonTokenSection()`).
- A `cssVariable` rule edits a `--ht-` string in a js part without the `isHotFile` guard on purpose: `--ht-` is
  Handsontable's own namespace, so a file that names such a variable uses Handsontable styling, like a `.css` file with
  no imports. That is the only exception. Every other rule kind needs a Handsontable import or global, and
  `test/styles.test.mjs` pins both halves on a file with no imports (the `--ht-` string is renamed, `culture`,
  `correctFormat`, and `.saveManualColumnWidths()` stay untouched and unreported). Do not add a guard to `css-variables.mjs`.
- A guide anchor on the docs site drops the list number: `## 6. Update theme wrapper border variables` is
  `#update-theme-wrapper-border-variables`, not the old `#_6-...` form.
- Option rules (`options.mjs`): a rule rewrites an object when its confidence from `findOptionObjects` reaches the
  rule's `minConfidence` (default `high`, `--aggressive` lowers every rule to `medium`); below the bar the key is
  only reported. No shipped rule sets `minConfidence`, so a heuristic object is reported until `--aggressive`.
  `optionRemove` keeps every comment of the removed property (`carryComments()` moves them in front of the next
  property, else the previous one, else the enclosing anchor). It deletes the property only when its value is
  inert (`isInertValue()`: a literal, an identifier, a member read, a function expression, or an operator, object,
  array, or template over those). A value with a call, `new`, or `await` keeps the property, leaves a TODO, and
  reports `manual`. A deletion makes one `changed` entry that carries the advice, and the comment comes from
  `ctx.comment()`. `optionMove` moves nothing into an object that has a spread (or a JSX element with a spread
  attribute), because the spread may already set the destination. `optionRename` with `context.callArg` and
  `context.receiver: { plugin }` rewrites only calls on `x.getPlugin('<key>')` or a variable the file sets from it, and
  reports a `manual` entry for a call on another unresolved receiver in a hot file that sets the key. On a confirmed
  receiver, an argument that is a variable (or a member of one) holding an object literal of the file that sets the key
  gets one `manual` entry at the call that names the variable (`reportHeldObject()`), and the object is not renamed,
  because it may be used elsewhere. An argument the tool cannot resolve, and an object without the key, are silent. `medium` objects exist only in a file that imports or uses Handsontable (`isHotFile`), so a file with
  none is never edited, even under `--aggressive`. A `heuristic` object also needs `corroborated()`: at least two known
  option names besides the key the rule acts on (`ownKey()`), one of them outside `GENERIC_OPTIONS`. So
  `{ locale, numericFormat: {...} }` and `{ correctFormat, datePickerConfig }` stay reports in a hot file. A
  template part and the assignment forms are only reported (`reportTemplateOptions()`, `reportDynamicOptions()`,
  both fed by `lib/option-sites.mjs`). The object argument of `setCellMetaObject(row, col, {...})` is the exception:
  on a receiver `isInstance()` confirms, `findOptionObjects` returns it as a high `cell` object (origin
  `setCellMetaObject`) and `reportDynamicOptions()` skips it, so the rules rewrite it like a `cells()` return. On any
  other receiver the object is `claimed`, so the key heuristic never reports it, and the dynamic site is the one entry
  (its message names the method that makes the call). The `columns`, `cell`, and `cells` JSX attributes of a wrapper
  component go through the same `expandOption()` as the keys of a settings object. A removed JSX attribute puts its TODO next to the element (see `todo()`). Rule shapes: `optionRename` `{ from, to, context?: { callArg: [method names] } }` (with `callArg` it
  acts on object-literal arguments of member calls, whatever the finder says); `optionMove` `{ from: "<option>.<key>",
  to, report? }` (`to` is a sibling of `<option>`, the key lands before `<option>`); `optionRemove` `{ name, todo?,
  advice }` (`todo` defaults to true). Edits that change the length of `properties` make recast reprint the whole
  object: expect a blank line before a commented or multi-line property, a dropped trailing comma, and an expanded
  one-line object. A same-length edit would patch only the replaced element, but no move can use that: the emptied
  `numericFormat: {}` must stay. The 18.x `intlFormatter()` in `renderers/numericRenderer/utils.ts` reads
  `numericFormat ?? DEFAULT_INTL_FORMAT`, so a nullish value gives no grouping and up to 20 fraction digits, while
  `{}` gives the `Intl.NumberFormat` defaults. Deleting the empty object would change what the grid shows, and
  `test/options.test.mjs` pins the assumption against that source. Replacing an object's text from its source (a
  parsed node that recast prints verbatim) was left out too: a later rule would hold stale paths, and a TODO an
  earlier rule attached to a child would be lost. Anchor a TODO only on a property,
  statement, declaration, or array element, never on an object after `return`, where `return // c` ends the
  statement. Removing the property that carries a TODO moves the TODO on, so rules sharing an object lose none.
  The `advice` never says the property was deleted, because the rule may not be safe. The comment of a deletion starts
  with `Deleted <name> here.`. A rule that is not safe leaves the property and puts the TODO before it (before the
  enclosing property, statement, or array element when the object is on one line).
- **A `cells` option can name its function** (`resolveFunction()` in `lib/option-objects.mjs`, used by `expandOption()` for
  a settings key and a JSX attribute): an inline function, a `useCallback(fn, deps)` or `React.useCallback` callback, or
  one identifier hop in the same file to a `const` initializer or a function declaration. A `const` and a declaration
  that nothing assigns to are certain, so the returned objects keep the confidence of the option. A `let`, a `var`, and
  a declaration that is assigned to (`findReferences()` finds a write) are `medium`: reported, rewritten only under
  `--aggressive`. An import, a parameter, and a destructured name are never resolved, and there is no object to report
  for them, so they stay silent. A function that is not passed as `cells` is never an option object, even when it
  returns `{ correctFormat: true }`. `resolveObjects()` also reads both branches of a conditional, for every option
  position. `columns` as a function still needs the function written there.
- **Indentation.** `printJsPart()` passes `useTabs` to recast for a file that `usesTabs()` (more lines start with a tab
  than with a space, ` * ` comment lines left out), and `restoreTabs()` fixes what recast still prints with spaces: the
  first statement of a block it reprints. A line the source already had is never changed, so a file that mixes styles
  keeps its minority lines. The width of a space indent is recast's own guess from the source (`guessTabWidth`), and
  `test/indentation.test.mjs` pins two spaces, four spaces, and tabs in `.js`, `.ts`, and a Vue `<script>`.
- **The invariant: the tool never changes the bytes of a string or template literal it did not deliberately edit.**
  recast keeps the text of an untouched node, but not for a literal that spans lines inside a node it prints again.
  It copies the original lines into the new layout and indents them with the line they now stand in, and neither
  of its two protections applies: the generic printer locks the indentation of a template literal's own lines
  (`lockIndentTail()`) only for a template it prints itself, and a slice of the original lines (the reprinter cuts the
  node out of its line) always drops the lock. So a one-line object that gets a key moved gains indentation in a
  multi-line template inside it, and the string changes. The same goes for a string with a line continuation, a JSX
  attribute string, a tagged template (`String.raw` shows it), and a template nested in a `${}`. Fixing recast was
  not an option, so `printJsPart()` enforces the invariant for every printed part (plain js, ts, jsx, tsx, and a Vue
  script block) with `guardLiterals()` from `src/lib/literals.mjs`:
  1. Before printing, `intendedLiterals()` reads the literals that span lines from the final tree. An element nobody
     edited is read from the original source, an edited one is read from the tree, so a deliberate edit is the
     intended text.
  2. After printing and `spliceCarriers()`, a plain `@babel/parser` parse of the printed text (no recast, so offsets
     are real) lists the same literals with their ranges. The two lists are matched by content apart from white space,
     in any order. A count that differs, or characters that differ, throw. A white-space difference is repaired by
     splicing the intended text back by range, last to first, and the text is parsed and compared once more.
  3. Only then does `restoreTabs()` run, with `linesInsideLiterals()` telling it which lines begin inside a literal
     (it skips them), and the result is checked again when the tab fix changed anything.
  The order matters: the sentinels of the carriers are not code, so the parse must follow `spliceCarriers()`;
  and the tab fix needs the literal ranges, so it must follow the guard. A throw becomes a `transform-error` and
  the file is left alone. A source with a line terminator that a `Lines` slice cannot return (a lone `\r`, `U+2028`,
  `U+2029`) is never repaired, only checked. A literal on one line cannot be re-indented, so it is not compared, which
  also keeps the elements a carrier holds out of the lists. The guard parses only a part that changed.
- **A transform that edits a literal reads it with `templateRaw()` or `stringRaw()`.** recast parses a copy of the
  source with the leading tabs of every line turned into spaces, so the `raw` of a template literal does not hold the
  tab of a continuation line, and an edit of that `raw` would write spaces. Both helpers return the original text of a
  node nobody edited (from the `Lines` of the parse, with tabs) and the current `raw` of an edited one. A new test for
  a literal edit uses a continuation line that starts with a tab.
- **`catalog:` specs.** `bump()` in `dependencies.mjs` never plans a range for them (`reportCatalog()`): the entry says
  to set the range in the `catalog` or `catalogs.<name>` section of `pnpm-workspace.yaml`, names the current value
  when `ctx.catalog` has it, and is dropped when `planRange()` keeps it or `rangeAdmits()` is true. It keeps the
  `range:<section>:<name>` merge key, so a chained run reports one entry per spot. The parser reads block style only. A
  quoted key, a quoted value, a trailing comment, and CRLF work, and flow style, an anchor, and a nested value give no
  entry, so the generic text stays. The tool never writes the workspace file.
- The `css` adapter never prints the postcss root. postcss 8's stringifier escapes `<style` and `</style` in comments
  and strings (`\3c style`), so printing the root changes bytes no transform touched. `printCssPart()` asks the part's
  `CssDocument` for the text: the original with each recorded edit spliced in by offset (a renamed property or value,
  renamed at-rule parameters, an inserted `/* TODO(...) */` that copies the node's indentation and the file's line
  ending, or sits inline in a one-line file). Offsets count from after a byte order mark, which postcss strips. A value
  or property that holds a comment is not edited (`replaceInDeclaration()` returns `false`). `print()` throws when the
  edited text does not parse to the model, and `transformFile()` turns that into a `transform-error` that leaves the
  file alone. `test/fixtures.test.mjs` holds every css, scss, and vue fixture to "a changed line is a line a report
  entry names, an added line is a TODO comment".
- The `json` adapter does not print the parsed value. A `package.json` is edited by offset through
  `JsonDocument` (`ctx.json`), so every byte outside the edited value stays: escapes (`é`, `\/`), number
  spelling (`1.0`, `1e3`), key order, tabs, CRLF, a minified file. An added dependency is one new line (or one new
  member in a minified file) that copies the indentation, separators, and key order of its neighbors. The edited text
  is parsed again and must equal the intended model, else nothing changes and the transform reports `manual`.
  A repeated key in a section also gives `manual`.
- Adding the package changed `pnpm-lock.yaml`, and it must change nothing else. The root `pnpm.overrides` pins
  `postcss` to `^8.5.23`, so a new importer that asks for `postcss` re-resolves the existing consumers to the newest
  match (css-loader and others moved from 8.5.23 to 8.5.31, with vue and nanoid moving along). The importer therefore
  names `postcss` 8.5.23 and `@vue/compiler-sfc` 3.5.43, versions the lockfile already holds. After a change, restore
  the lockfile of the merge base, add the importer by hand if needed, run `pnpm install --lockfile-only`, and check
  that `git diff <merge base> -- pnpm-lock.yaml` has no removed line. jscodeshift is a new dependency the team agreed to.
- `package.json` `files` limits the package to `bin`, `src`, the manifests, `rules/**`, and `custom/**` of every version,
  and the README, the CHANGELOG, and `LICENSE.txt` (a copy of the root file, pinned by `test/package-license.test.mjs`). Tests, fixtures, tools, and the generated diffs stay out. After a change to it, run `npm pack
  --dry-run --json` in a copy of the package outside the monorepo.
- **Method rules have no type information, so the receiver is the safety story.** `methodMove` rules use
  `receiver: "instance"`: a call is rewritten only on a receiver that `isInstance()` confirms. An unconfirmed receiver
  gets a `manual` entry only when its name is on a short grid-name list (`GRID_NAME` in `lib/hot-bindings.mjs`: `hot`, `grid`,
  `table`, ...). A generic receiver (`editor.undo()`) stays silent, because `undo` and `redo` are common names. A
  receiver that is already a `via` call (`x.getPlugin('undoRedo')`) is never rewritten, which keeps the rule
  idempotent. A rule has no list of names that rewrite on any receiver: `isUndoAvailable()` is a valid call on the
  plugin, so such a rewrite would break working code.
- **`receiver: { plugin }`** (`methodRemove` and `methodMove`, and `context.receiver` of `optionRename`) names the
  plugin key or keys the receiver must be. `isPluginReceiver(path, keys)` in `lib/hot-bindings.mjs` says yes for
  `<x>.getPlugin('<key>')` (optional chaining included) when `<x>` is an instance, and for a variable or `this` member
  that the file sets from such a call, one hop, when every value of the name is a listed plugin on an instance (see "A
  name is a receiver only when every value it can hold qualifies" below). `<x>` is an instance when `receiverOfGrid()`
  says `instance`: the same rule as `updateSettings()` and `hot.undo()`. `pluginCallOf()` returns the key and that host
  (`instance`, `unknown`, `other`). A host the file shows to be something else (`other`: a local object, an instance of
  a local class in a variable, an import, a function) gives no plugin and no report, so
  `fake.getPlugin('manualColumnResize').saveManualColumnWidths()` stays; `unknown` (a global, a parameter, `this.hot`
  that the class never sets, a call result) is a `manual` entry through `isPartlyPlugin()`. `isPlugin()` stays
  syntactic (any `getPlugin()` call is a plugin and not the grid), `pluginKeyOf()` in `lib/ast.mjs` stays syntactic
  too, and `isSimpleReceiver()` of `methods.mjs` depends on that. `--aggressive` does not apply: the method rules have
  no medium tier and the `callArg` path is always high. A looser rule would take an `unknown` receiver named like a
  grid (`isGridNamed()`, the `GRID_NAME` list: `hot`, `grid`, `table`, `this.hot`) for the grid: `confirmsHost()` in
  `collectHotBindings()` is the one place to make it. Measured on the shipped fixtures and the 2116 docs examples
  that name Handsontable, the strict rule loses no rewrite of a released fixture and none of the docs, and one of the
  19.0 rule (its fixture declares the grid now); a function parameter named `hot` is reported, as for `hot.undo()`.
  `getPlugin()` upper-cases the first
  letter of its argument, so `'exportFile'` and `'ExportFile'` are the same key here too (`registryName()`). Anything else is never edited. A
  report `manual` happens only when the receiver is unresolved (`isUnresolvedReceiver()`: a global, a parameter, or the
  result of another call) and is not `this`, `super`, a member chain rooted at one, a local object or class, an import,
  or the plugin of another key (a bare `this` that may be the grid counts as unresolved).
  `18.0.0/resize-state-methods` uses it, so `storage.saveManualColumnWidths()` and
  `super.loadManualRowHeights()` stay untouched. `receiver: "any"` remains for a `methodRemove` rule whose names are
  unique to Handsontable, and it skips a name the file declares itself. A name that is a listed plugin on one path and
  something else on another (`isPartlyPlugin()`) is reported, like an unresolved receiver. The same holds for an
  instance: `decide()` of `transforms/methods.mjs` reports a name or `this` member that holds a grid on some path and not
  on every path (`isPartlyInstance()`: `valuesOf()` with a value that `isInstance()` confirms) whatever it is called, where
  only a name on the `GRID_NAME` list was reported before (`let hot2 = new Handsontable(); hot2 = mock; hot2.undo()`).
- **A bare `this` is the grid in a hook (`lib/grid-this.mjs`).** `createGridThis()` starts at the places that hand options
  or a callback to a grid (`collectSinks()`) and walks down to the functions, so the default is "not the grid". Never turn
  it around and judge a function by its own name: a Vue method can be named `afterChange`. Confirmed functions join the
  fixpoint of `settle()`, because a receiver can be a `this` or a name set from one. An object held by a name confirms its
  hooks only when every use of the name hands it to a grid, sets a member, or reads one that leads to no function of the
  grid (`ownValueOf()`; `settings.data` is fine, `settings.afterChange` is not), and a function handed over by its name or
  through a call (`debounce(fn)`) never does, because other code may call it. Those, and a registered hook name in an object the file
  hands to nothing, are `isPossibleGrid()`: every rule on an instance reports them (`decide()` in `methods.mjs`, the
  `receiver: "instance"` matcher of `detect`, `isUnresolvedReceiver()`). `isPossibleGrid()` asks `receiverOfGrid()`, which
  asks it again, so its set is assigned before it is filled and only grows. A menu function counts only when every covered
  release calls it with the grid: check the oldest one before you add to `MENU_ITEM_FUNCTIONS`. Known gaps: the README
  lists the calls that stay silent, and a settings object of a Vue `<script setup>` that a grid of the script and another
  component of the template both get is rewritten, because the finder reads the script only.
- **A name is a receiver only when every value it can hold qualifies (`lib/hot-bindings.mjs`).** `isInstance()`,
  `isPluginReceiver()`, and the holders of a `useRef` read the whole history of a name: the initializer and every
  later write anywhere in the file, in any scope (`valuesOf()` gives it). A plain, `||=`, `&&=`, or `??=` assignment adds
  a value, unless the value is `null`, `undefined`, or `void 0`: a method call on those throws before and after a rewrite,
  so such a write (`this.hot = null` in a teardown, `let hot = null`) is neutral. A name with only neutral writes has no
  value and is no receiver. Any other write makes the history opaque: a compound or update operator, a destructuring target, a `for`
  head, a parameter, a catch parameter, a name that a function or a class also declares, and a `var` declared twice
  with another kind of declaration. An opaque name, a name with no value, and a name with one foreign value are not a
  receiver. A declaration with no initializer and one qualifying assignment is. A type annotation (`Handsontable`,
  `Core`, `HotInstance`) is the other way in, because the compiler holds every value to it. A type of the project is the
  other way out (`isForeignType()`: an annotation of a name or a class field, or a cast with `as` or `<T>`, to a type
  that is not a grid instance type, a ref holder, `any`, `unknown`, `never`, or `const`): `new Handsontable(el) as MyUndo`
  is not an instance, and a name declared `hot: MyUndo` is never one (`History.foreign` blocks the fixpoint, and
  `valuesOf()` still answers, so a settings object typed that way is still found). `satisfies` does not change the type
  of the value and is passed. Instances are settled by a
  least fixpoint, so a name set from another name counts once that one does, and a cycle never does. A `this.x` member
  is the same, keyed by class and by `static`: `this` must be the instance of the class, so the walk up from it stops at
  a function, an object method, a getter or setter of an object literal, and a nested class, and passes an arrow
  function; a static method, property, and block read the static members. A class that assigns `this[key]`, passes
  `this` to `Object.assign`/`defineProperty`/`defineProperties`/`setPrototypeOf`/`Reflect.set`, or has a computed
  member has unreadable members, and none of its members counts. A method or accessor of the same name makes the member
  opaque. **A `this.x` member is also judged by every write of the name `x` in the file, on any object** (`NameWrites`
  in `collectHotBindings()`): `y.x = v` and `y['x'] = v` (any `y`), a key `x:` of any object literal (so
  `Object.assign(y, { x: v })` too, and an `ObjectMethod`), a field, accessor, method, or parameter property of that
  name in any class (a subclass that sets it included), and `Object.defineProperty(y, 'x', ...)`. A value that is not
  neutral and is neither a grid nor a read of a member of the same name (a copy of what the name already holds)
  blocks the name (`blockedNames`, found by `settleAll()`: settle, judge the names, settle again without the blocked
  ones, until no name is added). The same union is part of `valuesOf()`, so the option resolver (`hop()`) and
  `receiverOfGrid()` see an outside write too, and of `keysAt()`, which answers for the plugin keys of a name. A typed
  seed (`x: Handsontable` on a field) still wins: the compiler holds every value to it. A class whose base class the
  file does not show counts through what the class itself assigns or declares, as before. Not seen: a write through a
  computed key on another object (`y[k] = v`), and `Object.assign(y, source)` with a source that is not an object
  literal. **`.hotInstance` counts as the grid by its name** (`classify()`) only while `hotInstanceTrusted()`: no write
  of the name is a value that is not a grid, `null`, or `undefined`, and no method or accessor has the name. A
  declaration with no value or a neutral one (`data() { return { hotInstance: null } }`, a class field) is neutral,
  like a variable's. In a Vue options object `this` is not the class, so `this.hotInstance` rewrites through this name
  trust only; a `this.hot` there never resolved. A `ref(null)` holder (`hotInstance.value.undo()`) never rewrote
  either: only a typed `ref<Handsontable>(null)` is a holder. A copy (`this.hotInstance = this.$refs.hot.hotInstance`) is not a foreign
  value, or the trust would end on a cycle. When the name is not trusted, `this.hotInstance` still resolves through its
  class history or a type. `var` is hoisted to a namespace body and a class static block too (`declarationsOf()`), and bindings carry
  the node of their scope. The histories are keyed by the declaring identifier node, because a rebuilt scope cache
  hands out new binding objects. The same history decides `isUnresolvedReceiver(path, bindings)`, the option object
  that a variable stands for (`createResolver()` in `lib/option-objects.mjs` follows a name only when it holds one
  value), and the theme variables of `theme-tokens.mjs` (every value a theme, and a `require` binding that the file
  sets again stops counting). The first argument of `updateSettings()` is judged by its receiver (`receiverOfGrid()` in
  `lib/hot-bindings.mjs`): a receiver `isInstance()` confirms gives a high grid object, a receiver the file does not
  show (a global, a parameter, a call result, a `this` member the class never sets or sets from a call) gives a medium
  one in a hot file (reported, rewritten under `--aggressive`), and a receiver the file shows to be something else (a
  local object, class, or import, a plugin from `getPlugin()`, a bare `this` that `isPossibleGrid()` does not name, a
  `this` member that holds only local values) gives none and `claimed`, so the key heuristic does not take the object either. `analyzeOptionObjects()` returns the
  claimed object literals next to the option objects (those that no grid takes too), and `isClaimed(path, claimed)` is
  true for a node in one, at any depth. Every path that reports on an object honors it: `reportUnrecognized()` in
  `options.mjs`, the `property` matcher of `detect` (with or without `in`; `hook` goes through it), and the method
  sites of `reportDynamicOptions()` and the dynamic `property` matcher (`setCellMeta()` and `setCellMetaObject()` on a
  receiver `receiverOfGrid()` calls `other`). An assignment (`x.numericFormat = ...`) is kept, because a local object
  literal is often a column that the file builds. A new reporting path needs the same check.
- A `methodRemove` rule's `advice` may use `{name}` too, so the TODO of a call that was not confirmed (the receiver may be
  another object) names the method in its first sentence: `19.0.0/resize-state-methods` starts with "Replace {name} with
  your own store". `18.0.0/resize-state-methods` does not, so its TODO text is unchanged. A `methodRemove` rule's
  `message` may use `{name}` for the method (`name()`). The report entry and the TODO then lead
  with it instead of "`name()` is removed", which is wrong for a deprecated no-op (`18.0.0/resize-state-methods`).
  Keep that lead under 40 characters, so the TODO still gets the next sentence that says why the call was kept.
- `methodRemove` deletes a call only when it is a whole expression statement (`await` and `void` allowed), the call
  has no arguments, and the receiver chain is made of identifiers, `this`, member reads, and `getPlugin('<literal>')`
  (`isSimpleReceiver()`): `createGrid().getPlugin(...)` and `(await init()).getPlugin(...)` keep the call, because the
  statement has effects of its own. The statement is cut out of the printed text (`ctx.removeStatement()`), so its comments
  stay where they stood, a license header on the first statement survives, and a block that held only the call keeps its
  braces on lines of their own. The comments of a removed statement are never dropped when the cut is refused
  (`pruneKeepingComments()`, the fallback): they move to the next statement, else the previous one, else the enclosing
  statement. A used result, an arrow expression body, and the body of a braceless `if` or loop keep the call and get a
  TODO on the enclosing statement. A removal can leave an empty block, which stays.
- `methodMove` rule shape: `methods` maps the old name to the new one, `via` is the call that reaches the new home,
  `properties` lists names that become the `via` call (`undoRedo: null`). Optional chaining is kept by building the
  new links as optional-chain nodes: the first link takes over the `?.`. Computed access (`hot['undo']()`),
  assignment targets, references without a call, and destructuring are reported, never rewritten.
- `callUnwrap` resolves the callee through `resolveNamespaceMember`, a `const` alias (`const { sanitize } =
  Handsontable.helper`), or a destructured member of the namespace (`const { helper } = Handsontable`, also
  `{ helper: tools }`), which only this transform follows (`memberOf()`; `resolveNamespaceMember` stays as it was for the
  other rules). An alias that is exported (`export const clean = Handsontable.helper.sanitize`) is a `manual` entry,
  because its uses are in other files; an alias that is only declared is silent. The 17.1 exports map has no `handsontable/helpers/*` entry, so a named import of the helper
  never existed and is not handled. The alias declaration is left in place.
- Import and type rule shapes (`rules/imports.json`, `rules/types.json`). `importSource`: `from`, `exports` (name to
  `{ to, note }` or `{ removed: true, advice }`; `to` is a module or a list of candidates), optional `fallback` entry
  for unlisted names, and `moduleRemoved` (report every namespace import, `export *`, dynamic import, and `require`
  of the module, not only the ones that name an entry of `exports`). `exportRename`: `source` (module or list), `from`,
  `to`, optional `toSource` (module or candidates) and `note`. `namespaceType`: `from` (path or list, `*` is one
  segment), `to: { name?, source }` or `removed: true` with `advice`, `positions` `type` (default) or `any`, optional
  `except` (exact `Handsontable.<path>` paths that never match). `exportRemoved`: `source` (module, list, or `handsontable/plugins/*`), optional `except`, `name` (or list), `advice`.
  Advice placeholders: `{plugin}`, `{optionKey}`, `{name}`, `{source}`. `optionKeys` maps a plugin to its option key
  (default: the plugin name with a lower-case first letter, `null` for a plugin with no option, which then uses
  `noKeyAdvice`, which `validateRule()` requires when the advice uses `{optionKey}`; it replaces the advice only, and `export-removed.mjs` expands a `message` with the message itself in that place, so `validateRule()` rejects `{optionKey}` in a `message` when `optionKeys` has a `null`, whatever `noKeyAdvice` says). Within one run the first matching rule wins for `exportRemoved` and `namespaceType`, so a specific
  rule goes before the wildcard, or the wildcard lists it in `except`.
- `reportOpaqueReferences()` (without `all`) also reads a runtime `import()` of a module that survives: a member read of
  it (`import('m').Name`, `(await import('m')).Name`), a destructuring of the awaited module, a name that holds it and is
  read as `ns.Name`, and a `.then()` callback that destructures the name or reads it from its parameter. A bare
  `import('m')` and a read of other names stay quiet.
- **A wildcard re-export is a reference to every name of its module.** `reportOpaqueReferences()` reports an `export * from`
  and an `export * as ns from` of a source whose names a rule renames or moves (`isWildcardReExport()`), once per rule, and
  `export-removed.mjs` leaves one TODO per rule on it, worded "may pass on" and naming every name of the rule: a rule can cover
  several modules or names, and one module holds only some of them. The text of the file never spells the names, so both transforms also run
  on a file that matches `WILDCARD_EXPORT` (`export *`) when none of the names appears in it. `export-rename.mjs` reports the
  JSDoc types that still say the old local name after it renamed an import (`reportStaleJsdocTypes()`): one entry per
  comment line, `@tag {...Name...}`, never an edit.
- **`namespaceType` checks the scope at the reference.** `capturedBy()` in `namespace-type.mjs` looks up the local name the
  new reference would get (the existing import's local name, else the imported name) from the reference, and a binding that
  is not at the top level (`binding.scope.type !== 'Program'`: a type parameter, a block-scoped type, a namespace member)
  would capture it, so the reference is reported and left. A top-level binding is `addNamedImport()`'s business.
- **`cssVariable` does not make a name point at itself.** `applyToDeclaration()` leaves a declaration alone, and reports, when
  its container defined the new name when the run began (`declaredAtStart()`: a name that an earlier rename of this run gave
  to a declaration does not count): `--new: var(--old, 4px)` would become a reference to itself, and `var(--old)` next to
  `--new: 1px` would read the new value. Only the same container counts: another rule that defines the new name may match
  other elements, so the tool cannot call it a conflict, and the guide asks for the rename anyway. A name in a string or
  `url()` of an at-rule is reported and not renamed, as in a declaration value.
- **A match whose node has no `loc` gets the line of its first child.** recast takes the location off the expression right
  after `export default`. `lineOfNode()` returns the line of the first descendant that starts at the same offset, so the
  entry has a line and a marker. `markerTargets()` sends a JSX child that is an expression container (`{ok && <X />}`) to the
  element inside it, so the marker is a JSX comment in front of that child and not a comment on the enclosing statement.
- **Phase 2 reads only the `package.json` files the run discovered.** `migrate src` leaves the one above `src` alone, so
  `run()` names it in a note (`unreachedPackageNotes()`): the nearest `package.json` of each path argument that the run did
  not discover, when it asks for an older range of a package a `dependency` rule bumps.
- The four transforms never delete a name they cannot replace. `importSource` leaves a removed name in a residual
  import from the old module with one TODO per declaration, `exportRemoved` keeps the import and adds a TODO, and a
  removed `namespaceType` member gets a TODO on the enclosing statement or member. A name collision, a global
  `Handsontable`, a re-export, a namespace import, and a destructured `require` are reported `manual` and left alone.
  A `namespaceType` rewrite adds only `import type` for a type position and a value import for an `any` position, and
  it does so before type-only ones, so a value use does not collide with an earlier type import of the same name.
- `test/type-rules.test.mjs` checks the 18.0.0 rules against `versions/18.0.0/exports-diff.generated.json`: every
  removed export and every removed type member of the `Handsontable` namespace must be matched by a rule, or sit in
  the commented allowlist of that test. Regenerate the diff with `tools/derive-type-map.mjs` before a new major.
- A `.d.ts` module exports every top-level declaration unless it has an `export {}`, so the 17.x typings leaked names
  such as `_OperationType`, `PageSizeOption`, and `NumbroFormatOptions`. They count as removed exports in the diff and
  have rules. The 17.1.0 typings also declared the theme registry (`registerTheme`, `mainTheme`, ...) on the `handsontable`
  and `handsontable/base` entry points although the runtime exported them only from `handsontable/themes`.
- Rules whose guide has no section (`18.0.0/core-undo-methods`, `18.0.0/export-column-headers`) omit `guide`: the
  anchor must exist on the page of the manifest. Neither is a change of 18.0, which is why the page has no section: the
  core undo methods never existed in 17.x or 18.x, and the export option `columnHeaders` was renamed in 17.1 (deprecated
  since then, removed in 19.0). Their entries still link the page itself, because a rule with no `guide` gets the
  page URL. The theme registry import rules (`theme-registry-imports-main` and `-base`) do have a section, "Import the
  theme functions from the themes entry point", because the 18.0 typings did drop those names. The core undo methods were already gone from runtime and typings in
  17.0 (`hot.undo`, `hot.undoRedo`, `clearUndo`, `isUndoAvailable`, `isRedoAvailable` are in none of `core.js`,
  `core.d.ts`, or the undo plugin of the 17.0.0 and 17.1.0 packages, and the plugin never sets them on the
  instance; 16.2.0 had `isUndoAvailable` and `undoRedo` on `core.js`). So a call on 17.x threw a `TypeError`, and the
  rule is not a cleanup of working code: it makes a call work that never did, and its message and advice say so. A
  read in a test position never passed, so `methods.mjs` reports it and what it guards instead of moving it
  (`isTestRead()`: the test of an `if`, a loop, or a conditional, the left operand of `&&`, `||`, `??`, `!`, `typeof`, a
  comparison whose answer changes when the read stops being `undefined` (`== null`, `!= null`, every comparison with
  `undefined`; `=== null` and a comparison with a string give the same answer before and after, so they are no test),
  `Boolean()`, `'x' in hot`, and the root of an optional chain). The entry says that the member was `undefined` on 17.x
  and a rewrite would change what the test answers: it never claims that the test never passed, which `!x` falsifies. A
  test guards every use of the same receiver text and name in the same function or in a function nested in it
  (`enclosingFunctions()`), also after the use, because an early return is a guard too. The root of an optional chain
  is reported and guards nothing else. `methods-undo-guarded` and the `methodMove: a member that code tests` block of
  `methods.test.mjs` pin it. The `columnHeaders` export
  option is deprecated in 17.1 and removed in 19.0, and only the 19.0 guide has a section for it.
- **`detect` reads each node type once per part.** `createEnv()` hands every matcher `env.find(type)`, a cache of
  `root.find(type)`, and `env.dynamicSites()`, the assignments and `setCellMeta()` calls. A `detect` rule never edits the
  tree, so nothing makes an entry stale. A matcher that needs a node type calls `env.find(type)`, never
  `root.find(type)`. `test/scan-complexity.test.mjs` counts the walks (`countTraversals()`) for 2 and for 20 copies of
  each matcher, and for the same rules in one migration and in three.
- **What a transform derives from the tree is kept between transforms and versions while no edit is recorded
  (`ctx.derived(key, compute)`).** `markChanged()` is the one place that records an edit: it counts a revision on the
  part, and a value of an older revision is dropped on the next call (`ctx.removeStatement()` counts one too). The
  bindings of a file (`hotBindingsOf(ctx)`, which every transform that reads them uses), the option analysis, the
  resolver, the dynamic sites, and `findOf(ctx)` (the Collection of one node type) of `detect`, and the fact scan of the
  `dependency` module go through it, so a file is read once for them and not once per version. A caller never changes
  what it gets. A transform that edits the tree calls `ctx.markChanged()` after the edit, as the contract says, or a
  later reader sees the old tree. `matchImport()` of `detect` reads through `rootFrom(env.find)`, which answers
  `find(type, filter)` from the cached Collection. What is left (the import scans of the transforms that edit, one set
  of walks per rule) would need an index that every transform keeps in step, and was left alone.
- **Two flagged JSX elements on one line get a marker each.** A `detect` match for a JSX attribute carries the column of
  the attribute and its element (`matchAt()`), and `uniqueByLine()` keeps one match per line and element. The report
  input has `markColumn` (and `markColumns` for a collapsed group), the mark keeps `sites` of line and column, and the
  marker index answers `find(line, column)` with the outermost node that starts there, so `markerTargets()` climbs from
  the attribute to its own element. A column no node starts at falls back to the line.
- **A factory is held by the uses of the factory (`factoryHeld()` in `lib/holders.mjs`).** An object that a function
  returns (an arrow body, a `return`, not a `useMemo`/`useCallback` callback, which stays the object's own) is held by
  the uses of the function: `cells: make` and `{ cells() {} }` of an options object (held only when that object is held),
  and calls whose result goes to the grid or to a name whose uses are all the grid's, are the grid's own. An export of the
  function, a method of an exported class or object (`isExposed()`: `export`, `module.exports = ...`, an export list), a
  call result or the function handed to another call, an alias, and a return keep the object and name the use. A
  `map()` callback follows the array it answers with, the other iteration callbacks drop the answer, and an immediately
  invoked function follows its call.
- **`detect` rule shape:** `{ id, kind: "detect", severity?: "manual" | "review" | "warning", files: ["js" | "css" | "template"],
  requires?: "hot-file" | "option-object" | "none", emitsFact?, unlessFileMatches?, mergeKey?, match, message, guide }`.
  `message` and `files` are required by `validateDetectRule()`, which runs when the manifests load, and which rejects an
  empty list, an empty name, and a non-string in every list-valued matcher field (`import`, `call`, `hook`, `property`,
  `annotatedObject`, `namespaceMember`, `whenAnyKey`): an empty list passes `every()` and would match nothing (the shape check
  only requires `match`). `unlessFileMatches` is a regex on the part text, and `mergeKey` makes the reports of two
  rules on one line collapse into the earliest one (use `twins` instead, see "Twin rules report one spot once"). `requires` defaults to
  `hot-file`: a js part must import or use Handsontable. `option-object` makes `property` and `hook` matchers sit in
  an object `findOptionObjects` finds, or on a wrapper element. It never applies to css or template parts.
  `match` is one matcher object, `{ anyOf: [...] }`, or `{ allOf: [first, ...gates] }` (the first reports, the others
  must match somewhere in the part).
- **`detect` matchers** (js only unless noted): `import` (module or `module/...`, import, re-export, `require`,
  `import()`), `property` (dotted path; `withKey`, `valueMatches` on literal strings only, `valueIs` for the other
  values: `true`, `false`, `null`, `"array"`, `"function"`, `"object"`, `in: "option-object"`),
  `call` (`argMatches` reads every string inside the arguments, or inside the one at `argIndex`, `argSetsKey` wants a first argument that is an object literal
  with one of the keys, `argIsCall` one that is the result of the named function (both also through a `const` of the file),
  `minArgs` and `maxArgs` count the arguments, and a spread counts as any number, `receiver` is `"instance"`, `"grid"` (a confirmed instance or
  a receiver the file does not show, never one it shows to be another object), `{ plugin: key }` (`x.getPlugin('<key>')`, or
  a name or `this` member set from it, also when it is the plugin on some paths only: `18.1.0/loading-markup` uses it so a
  `show()` of another object in a file that uses the loading plugin stays quiet), or the receiver text),
  `hook` (option key, JSX prop, `addHook`, `addHookOnce`, `Handsontable.hooks.add`/`once`), `string`, `selector` and
  `regex` (also css and template; modifiers `in: "strings"` and `code: true`, see the traps of the 19.0 migration),
  `pluginRegistration` (`withoutPlugin`), `missingOption` (`whenAnyKey`, `whenValueMatches`, `unlessFileMatches`). `selector`
  tests stylesheet rule selectors, js strings, and the raw text of a template. A nested rule (SCSS, or native CSS nesting) is
  tested as written and as resolved against its parents (`resolvedSelectors()`: `&` is replaced, a nested selector with no
  `&` is a descendant, every comma-separated parent gives its own selector, an at-rule between two rules adds nothing), at the
  line of the nested rule, unless a rule above it matched already. The `<style>` elements of an `.html` file and of a template
  part are read as stylesheets (`scanStyles()`, postcss), each rule at its own line of the page, and only the rest of the text
  is searched raw; a style element that does not parse stays in the raw text.
- **`missingOption` looks only at configurations the file builds:** `new Handsontable(el, {...})` (also through one
  variable) and `<HotTable>` elements with their `settings`. Not `updateSettings()` (the license key is read once),
  not annotated or spread objects, and nothing hidden behind a spread, a computed key, or an unresolved `settings`.
- `namespaceMember` matches a read of `Handsontable.<path>` (called or not) through the file's own binding. It does not follow
  a destructured alias. `18.0.0/helper-typings-only` uses it: the ten `Handsontable.helper` functions that the 17.1
  typings declared (`error`, `hasCaptionProblem`, `info`, `isIE`, `isIE9`, `isMSBrowser`, `isValidDate`, `log`,
  `toSingleLine`, `warn`) were never set on the runtime object in 17.1.0 or 18.0.0, because `index.js` fills
  `Handsontable.helper` from a fixed module list that leaves out `helpers/console` and `helpers/templateLiteralTag`.
- A `detect` rule reports up to `COLLAPSE_AFTER` (5) matches per part, then one entry that carries the count and
  every line in `lines` (the renderers print `Lines: 3, 9-11`). A Vue file has several parts, so the limit is per
  part. The Vue adapter's `skippedBlocks` do not reach `ctx`: the runner turns the `relevant` ones into
  `skipped-file` warnings itself. The js precheck also skips a test file that never says `handsontable`, and an
  inline `<script>` of an `.html` file is raw text for `selector` and `regex` only, and its `<style>` elements are read as
  stylesheets by `selector`.
- The `property` matcher also reads a `template` part (list `template` in the rule's `files`): attributes of
  `<hot-table>`, `<hot-column>`, `<HotTable>`, and `<HotColumn>` whose name binds the first segment of the path, in
  either case style, and `settings` or `v-bind` bindings that name it as a word. In js it also matches assignments and
  `setCellMeta()`/`setCellMetaObject()` in a hot file. `siblingKey` (one-segment path) wants the object or element
  to set another key too (`pattern` beside `culture`), and `annotatedObject` finds an object literal that a type
  annotation, `as`, or `satisfies` names. Neither reads templates.
- A `handsontable` or wrapper dependency whose spec installs from a repository or a URL (`isRemoteSource()`: `git:`,
  `git+...:`, `github:`, `gitlab:`, `bitbucket:`, `http(s):`, `ssh:`, scp-style `git@host:org/repo.git`, `owner/repo`)
  is never bumped, but it is one `manual` entry that
  says the tool cannot tell its version (`planRange()` still returns `skip`). `workspace:`, `file:`, `link:`, `portal:`,
  `patch:`, a path (`./x`, `../x`, `.\\x`, `/x`, `C:\\x`, `\\\\server\\x`), and a dist-tag stay silent. `isSourceSpec()` is the one
  predicate of `planRange()` and `minimumOfRange()`, so a port or a tag of such a spec is never read as a version. The note about a pin of `overrides`, `resolutions`, or `pnpm.overrides`
  names its own section. An entry of those sections with such a spec gets the same entry (`reportPins()`), and a
  `peerDependencies` range is never edited (see "Run model").
- Dependency ranges (`planRange()`, `rangeAdmits()`): a compound or open range that already allows the target
  (`>=17.1.0 <19`, `*`, `18`, an `npm:` alias to a new enough version) is `keep` and produces no entry. A simple caret,
  tilde, or exact range whose lowest version is below the target is raised to the target, even when it admits it
  (`^18.0.0` becomes `^18.1.0`), because the user asked to migrate to that version. A range is never lowered. `dependencies.mjs` also reports, never
  edits, `overrides`, `resolutions`, `pnpm.overrides`, `npm:` aliases under another name, and pinned CDN URLs in
  `.html` pages (a `template` scan of the `dependency` module) that sit below the target. Every entry carries a
  `mergeKey`, so a chain 17 to 18.1 reports one net entry per spot.
- **The `18.1.0/sanitizer-*` custom rules are report-only and find the sanitizer by function, not by name:** a
  `sanitizer` property of an option object or a `<HotTable>` prop, whose value is a function written there or a
  same-file function the option names. `Handsontable.dom.fastInnerHTML()` still defaults its `context` to
  `'innerHTML'` in 18.1 (and did in 18.0), so a sanitizer the project also passes there without a context still
  receives it, and the guide's "delete the `'innerHTML'` branch" would change that call. The rules never edit. They
  report each test of the source argument against `'innerHTML'`, with a "delete it" wording when the function
  already handles `'header'` in the same `||` chain or fall-through group, and once per function that reads its source
  argument (dialog content is now `'dialog'`, not `undefined`). `sanitizer-new-sources` reports a function that reads
  its source or looks like it escapes HTML.
- `18.1.0/pikaday-theme-leftovers` reads `css` and `template` parts, so the inline `<style>` of an HTML page is
  covered (class attributes are not: the rule looks for `.pika-single`, `.pika-next`, and `.pika-prev` selectors).
  `unlessFileMatches: "pikaday"` skips a stylesheet or a page that mentions `pikaday`, such as a `<link>` or `<script
  src>` that loads Pikaday itself. It lists `18.0.0/pikaday-leftovers` in `twins` with `twinText: "earliest"`, so a chained
  run reports one entry per spot, with the 18.0 text.
- **Facts carry a location.** `addFact(ctx, name, line)` also adds `site:<name>@<dir>=<file>:<line>` for the first sighting
  in a directory, and `factSite()` reads it by the nearest-package rule of `hasFactFor()`. The set stays a set of strings.
  `reportMissing` items take `range` (what 17.1.0 shipped: `numbro` 2.5.0, `moment` 2.30.1, `@handsontable/pikaday` ^1.0.0,
  `dompurify` ^3.1.7); the message names the importing file and line and suggests the range, and the tool never adds it.
- `importSource` rule fields beyond the table: `runtimeAdvice` (what to say about a dynamic `import()` or `require()` of a
  module that had no runtime code), `reason` (appended to each move; `{name}` and `{from}` expand), and per export
  `neverExported: true` (kept so a broken named import is still redirected, left out of messages). `exportRename` and
  `namespaceType` take `reason` too. `cssVariable` takes `zeroAdvice` (value `0`, `0px`, or `none`) and `scopedAdvice` (a
  Vue `<style scoped>` or `<style module>` block, or `*.component.css|scss`). A manifest takes `inlineScriptChecks`, short
  phrases that the note about an inline `<script>` lists after "Check by hand:". The `missingOption` matcher also reads the
  inline scripts of an HTML page by raw text (`matchInlineMissingOption()`): a `new Handsontable(` call that holds an object
  literal and never names the key.
- **The sanitizer facts, from the 18.0.0 and 18.1.2 tarballs.** 18.0 sent the rendered header to the sanitizer as `'header'`
  (`tableView.js`) and the offscreen pass that measured nested header widths as `'innerHTML'` (`ghostTable.js`), and dialog
  content with no source (`(html, ctx) => sanitizer(html)`). 18.1 sends `'header'` from both header paths, `'dialog'` for
  dialogs, and adds `'password'`, `'CopyPaste.paste.sourceData'`, and `'CopyPaste.paste'`. `fastInnerHTML()` still defaults
  its context to `'innerHTML'`. So an `'innerHTML'` branch is dead for the grid in 18.1, and moving its body to a `'header'`
  branch would change what rendered headers show against 18.0. The `sanitizer-source` entry has three shapes (`same-place`,
  `elsewhere`, `none`). `sanitizer-new-sources` stays quiet for a function that returns one sanitizing call on its content
  argument and for one whose default path returns the content unchanged (`passesOtherSourcesThrough()`).
- **One hop, same file, is the resolution limit (`lib/resolve.mjs`).** `hop()` follows an identifier to its `const`
  initializer and `X.key` to a property of a `const` object literal, through `as const` and `satisfies`. A `let`, a `var`, an
  import, a parameter, a destructured name, and a second hop are `null`, and each caller treats `null` as "unknown", never
  as "absent". The `options` and `detect` transforms share it. `cells` functions keep their own resolver in
  `lib/option-objects.mjs`, which also reads `this.x` and `useMemo`. `const` fixes the binding, not what the object
  holds: a caller that concludes from what the object lacks asks `hop(path, { exact: true })` (and `spreadsOf()` the
  same), which answers `null` when the file writes to a member of the object (assignment, update, `delete`, a
  destructuring or `for` target, at any depth) or passes it to a call that may change it (`Object.assign(fmt, x)`,
  `configure(fmt)`; `new X(fmt)`, `Object.keys`, `Object.freeze`, `JSON.stringify`, `console.*`, and `Object.assign`
  as a source do not count). A caller that reports what it finds does not ask. `reportNestedHolder()`,
  `nestedKeyState()`, the `missingOption` merge, `withoutSiblingKey`, and the custom reader check ask.
- **`optionMove` and the value of the parent option.** When `numericFormat` is not an object literal that sets `culture`,
  `reportNestedHolder()` decides: a reference or a spread that resolves to an object that sets the key gets "... comes from
  a variable that sets culture"; one that resolves to an object that certainly lacks it (no spread of its own) is silent;
  one that does not resolve gets "... by hand if it sets culture", at any confidence of the object, because nothing is
  rewritten. The whole rule is skipped for a file that never writes `culture` (`mentions()`), so the cross-file case
  stays a documented limitation. A literal with its own `culture` moves, unless a spread follows the key in the same
  object (`spreadFollows()`): the spread can set `culture` again and win, so the move is reported. A spread before the
  key moves as before. `optionRename` does the same for a later spread in the object or among the attributes of an
  element (`{ columnHeaders: false, ...opts }` is reported), and for an earlier spread that can set the new name or the old
  one (`spreadBeforeMaySet()`: a spread the tool cannot read, or an object literal that has either key, a computed key, or a
  spread of its own that can). In 17.1, 18.x, and 19.0 an explicit `colHeaders` wins over `columnHeaders` in the export
  options (`normalizeExportOptions()`), so `{ ...opts, columnHeaders: false }` reads `opts.colHeaders` today, and the renamed
  key would win over it. A move whose value `canBeEmpty()` (`undefined`, `null`, `void 0`, a conditional with such a branch, a
  `??` or `||` whose right side is one, any `&&`) is reported: an own `locale: undefined` overrides the grid locale.
- **An object that something else holds is edited only when every use of its holder is the grid's own
  (`lib/holders.mjs`, `reportSharedObject()` in `options.mjs`).** `heldBy(objectPath)` climbs from the literal through a
  type assertion, an array, a property of another object, a conditional, and a `useMemo`/`useCallback` callback to the
  declarator, class field, assignment, or export that names it. A variable is judged by `findReferences()`, a class
  field or `this` assignment by every member read of the name in the file. Each reference is `fine` (`new Handsontable()`
  of an instance, `updateSettings()` of an `instance` receiver, or of an `unknown` one under `--aggressive`, a wrapper
  prop or spread attribute, a spread or a property in an object that is itself an option object, a member read, a
  destructuring, `typeof`, `!x`, `void x`, a comparison (`x == null`, `'k' in x`), the left of `&&`, a `while`, `do`, or `for`
  test, `Boolean(x)`, a write) or `other` (any other call argument, an alias, a return, an `export`, a component that
  is not a wrapper), and the first `other` makes the rule report with its text ("also passed to `x.configure()` (line
  6)"). Not every shape is named: an unknown parent says "used here". **A type names the holder:** an object found
  through `annotated` (an annotation, `as`, or `satisfies` of `GridSettings` and the like, whichever pass found it
  first), and everything inside it, is never held, because the compiler holds every other consumer to that type
  (`isAnnotated`). **A type of the project holds it** (`isForeignType()`: an annotation, `as`, or `satisfies` to a type that
  Handsontable does not export, `MyOptions`, `MyOptions[]`, `Partial<MyOptions>`, an inline object type; `any`, `unknown`,
  and `as const` do not count): any reader of that type sees the keys, so `heldBy()` answers "typed as `MyOptions`".
  **A part of the object that goes to other code holds the object too.** A member read (`cfg.columns`, `cfg.columns[0]`),
  a destructured name, an alias of a member, and the element parameter of an inline callback of `forEach`, `map`,
  `filter`, `find`, `some`, `every`, or a `for...of` loop are followed to their own uses (`classify(reference, true)`,
  `followNames()`). A member that only ends in an expression (`cfg.title + '!'`, `cfg.columns.length`, a template
  literal, a comparison, a write, `console.log()`, `Number()`) gives no object to anyone. `find`, `filter`, `map`,
  `slice`, `at`, and the like answer with the elements, so their result is followed on. A callback that is not written
  inline, an element returned from a callback that is not an iteration callback, and a method of the object that is not
  in the lists are `other`. A spread into another object is `spreadInto`, with the names the receiver set **before any rule edited
  it** (`around`, taken when the analysis is built): the answer must not depend on which object a rule reaches first.
  A move (`optionMove`) always conflicts, a rename when the receiver sets the new name or the old one after the spread,
  and a removal never does, because the removed option does nothing in the target version, and a check on the
  receiver would make run 2 differ from run 1 (run 1 deletes the receiver's own key).
- **`optionMove` takes `levels` and `reportWithout`.** `levels` (`grid`, `column`, `cell`) lists where the key may move;
  `Target.level` is the role of the object (`item.role` of `findOptionObjects`) or the component of the element
  (`HotTable` is `grid`, `HotColumn` is `column`). At any other level `reportWrongLevel()` reports `levelAdvice` and
  moves nothing. `onlyTypes` (a list of cell types) and `typeAdvice` do the same for the cell type: `moveInObject()` and
  `moveOnElement()` read the cell type of the object or element (`objectCellType()`, `elementCellType()`: its own `type`
  or `renderer` string, else the `type` of the settings object or `HotTable` element it sits in, through the array of
  `columns` or `cell` and a type assertion), and move only for a listed type. A `renderer` that is a listed name makes
  the column one too, because the numeric renderer formats with `numericFormat` whatever the type. A type that is not a
  string the file shows, a spread that can set it, an object that sits in no object the tool can see, and a column with
  no type anywhere are `unknown` and report `typeAdvice`. `numericFormat` is ignored in a text column and `locale` is
  not (it sets the collation of sorting and filtering), so `18.0.0/numeric-format-culture` lists `numeric`. The shared
  object check comes first. `18.0.0/numeric-format-culture` lists `column` and `cell`: a grid-level `locale` is read by the
  date, time, `intl-date`, `intl-time`, `intl-datetime`, and checkbox renderers, the autocomplete and multiselect
  editors, the text sort, the filter conditions, `search`, and the xlsx export (the `locale` readers of the 18.1.2
  package), so it would change every other column. `reportWithout` names a key of the holder that makes the `report`
  text unnecessary: the `report` of that rule says what 17.1 showed for a culture with no pattern (`isNumbroScheme()`
  in the 17.1.0 `numericRenderer/utils` was true for any `culture`, and `numbroFormatter()` formatted with
  `pattern || '0'`; `intlFormatter()` of 18.x gives `Intl.NumberFormat(locale, {})` for an empty object). **Do not
  write "1235" in that text:** numbro 2.5.0 formats `1234.56` with `'0'` as `1234.56` (`1234,56` with the de-DE
  language), every decimal and no grouping, while `Intl.NumberFormat('de-DE', {})` gives `1.234,56` and rounds
  `1234.5678` to `1.234,568`. `{ useGrouping: false, maximumFractionDigits: 20 }` matches numbro for every value
  tried, and is `DEFAULT_INTL_FORMAT` of the renderer; `maximumFractionDigits: 0` would round. The note stays out when
  the holder keeps a `pattern`, because the `numbro-pattern` rule speaks about it.
- **An option that custom code may read is neither moved nor deleted (`readerAdvice`, `lib/custom-reader.mjs`).** A rule
  with `readerAdvice` (the `optionMove` `18.0.0/numeric-format-culture`, the `optionRemove` rules
  `18.0.0/correct-format-removed` and `18.0.0/date-picker-config-removed`) reports instead of editing when
  `createReaderFinder()` cannot rule a reader out, at every confidence and under `--aggressive`. A reader is: a `cells`,
  `cell`, `afterGetCellMeta`, or `beforeGetCellMeta` key of the object, an enclosing one, or a wrapper element that sets or
  may set a custom editor, renderer, validator, or type (`mayAssignReader()`: a key of an object or an assignment to the
  meta inside the function or literal, a `cells` function whose returned value the tool cannot see or that spreads, and any
  function or object the file does not show, an import included); an
  `editor`, `renderer`, `validator`, or `hotEditor`/`hotRenderer` prop that is anything but a built-in name (a function, an
  identifier, a string that is not in `BUILT_IN_EDITORS`, `BUILT_IN_RENDERERS`, or `BUILT_IN_VALIDATORS`; `undefined`,
  `null`, `false`, and a regular expression validator are not), or a `type` that is not in `BUILT_IN_CELL_TYPES`, on the
  object or element or on an enclosing option object or element (merged settings reach every cell below them); a
  spread of the object itself that does not resolve (one hop, `exact`) or resolves to an object that holds a reader, and
  a computed key in it (an unreadable spread or key on an enclosing settings object says nothing, because
  `{ columns: [...], ...extra }` is too common); a built-in name that the file registers again with
  `registerCellType`, `registerEditor`, `registerRenderer`, or `registerValidator`; and a read of the option anywhere in
  the file (`.correctFormat`, `['datePickerConfig']`, a destructuring, an optional read, `'key' in object`; for
  `numericFormat.culture` also `as`, parentheses, the left side of `??`/`||`, and a nested destructuring). Only a read
  counts: `isWriteOnly()` in `lib/ast.mjs` is `true` for the target of a plain `=`, the operand of `delete`, and a
  destructuring or `for` head target (through parentheses and `as`), and such a member is skipped. A compound
  assignment (`+=`, `||=`) and `++` read the value too, so they count, and an object literal key is no member at all. The four name lists come from the
  `*_TYPE` constants of the 17.1.0 and 18.1.2 packages and of `develop` (`handsontable/src/editors`, `renderers`,
  `validators`, `cellTypes`): re-derive them when a release adds a name. The TODO names the reader without a line
  number (a comment is compared as text on the next run, and the layout moves a line), and the report entry adds the
  line. A reader in another file is out of reach, so a cell type that another module registers under its own name is
  custom, but a reader attached to the grid elsewhere is not seen. Per rule: `numeric-format-culture`,
  `correct-format-removed`, and `date-picker-config-removed` use the check. `export-column-headers` (both
  versions) does not: it renames a key in the literal argument of an export call on the plugin, an object that nothing
  but the plugin reads. The theme token and CSS variable rules do not either: a token is a key of the object passed to
  the theme API, and a variable name in a string is renamed together with the stylesheet (a key of an object that is not
  a style is reported, see below).
- **Option rules report code they cannot place (`reportUnrecognized()`), and never rewrite it.** In a file that uses
  Handsontable: an `optionMove` rule reports `<option>: { <key> }` in an object literal that `findOptionObjects` did not
  return, and on a component element that is not a known wrapper (the pair is distinctive on its own); `optionRename` and
  `optionRemove` report an attribute of such an element only when it passes `corroborated()` (two other known options, one
  not generic). A lowercase JSX tag never counts. A re-exported `HotTable` therefore gets entries and no edit. Do not
  extend this to other keys without a corroboration bar: it is the only thing keeping a look-alike element silent.
- **Arrays annotated with an element type** (`ColumnSettings[]`, `readonly ColumnSettings[]`, `Array<ColumnSettings>`,
  `ReadonlyArray<>`, `satisfies` one of them, also `Handsontable.ColumnSettings`): `addAnnotated()` in
  `findOptionObjects` adds the array's object elements at high confidence, with the role of the element type. An object
  annotated `Events` (also `Partial<Events>`) has the role `hooks`. `Events` is the exported hook map in 17.1 and 18.x;
  `Hooks` is the registry class and is not a map.
- **`detect` extensions.** `property` takes `in: "column"` (js and template; see `19.0.0/col-widths-null`), `in: "grid"`
  (an object whose `role` is `grid`, `<HotTable>`, and a `hot-table` tag), and `in: "cell"` (role `cell`: a `cell` entry,
  a `cells()` return, a `setCellMeta()` or `setCellMetaObject()` call; never a template, which has no cell level).
  `roleOfOrigin()` reads the role. With `in: "column"` or `in: "cell"`, `above: "<key>"` keeps a match only when a level
  above sets the key to another value (`valuesAbove()`, then `differsAbove()`). `valuesAbove()` collects the values the
  level above gives the key, and `UNKNOWN_VALUE` for one it cannot read: the holder of the column or cell object (the
  `columns`, `cell`, or `cells` key of a settings object, the attribute of a `<HotTable>`, the `<HotTable>` around a
  `<HotColumn>`), through its spreads (`objectValues()` reads a spread of an object literal of the file that nothing
  changes through `resolver().spreadsOf()`, to any depth) and its `settings` prop (a literal, or a name that holds one,
  one hop; `elementValues()`), and, for a cell, the columns of that holder (an element of its `columns` array, also of a
  `columns` prop or of the `columns` of a `settings` prop, and a `<HotColumn>` child; `columnValues()`). A grid that
  `new Handsontable(element, { ... })` makes (the settings written there, or held by a name, one hop; two grids made
  from one settings object share it) also counts the object of each `updateSettings()` call on a name that holds
  it (`gridsOfPart()`, read once per part), because each call merges into its settings; so does an `updateSettings()`
  object of such a grid, and a `setCellMeta()` call on such a name reads only that grid (`gridOfReceiver()`). When the
  holder is not in sight (a column array in a variable the tool does not follow, a `<HotColumn>` in a fragment), or is
  the object of an `updateSettings()` call on a receiver the tool cannot follow, the part decides (`higherLevelValues()`,
  read once per part, role, and key, so a file of thousands of `<HotColumn>` elements stays linear): the own values of
  any object of a higher level that the finder is sure of (`confidence: "high"`, so a column preset built with
  `Object.assign()` that only looks like a grid does not count), and of any wrapper element. `differsAbove()` drops a
  match whose own value is a string literal equal to every value above (`{ type: 'text', columns: [{ type: 'text' }] }`).
  An assignment is a cell only on the object a `cells` function returns (`cellOfAssignment()`: a `const`, `let`, or
  `var` of that function that holds an object literal, as in `cellProperties.type = 'text'`), never in a renderer
  (`input.type = 'checkbox'`), so with `above` a column reads no dynamic site and a cell reads that assignment,
  `setCellMeta()`, and `setCellMetaObject()`. In a template, `above` needs the key, or a `settings` binding that is not an object literal, on any `hot-table`
  tag of the part (a template has no nesting the tool reads). `20.0.0/type-under-higher-type` is the user. It also takes `viaReference` (with `valueMatches`, or `valueIs` `array`, `function`, or `null`): a reference is resolved one hop and tested
  as the string it holds, an unresolved one (or one that resolves to another reference or a call) matches with
  `variable: true`, and `applyRule()` then uses the rule's `variableMessage`. An object or a non-matching string is not a
  match. `annotatedObject` takes `recordEntries` with `withKey`: each entry of an object annotated `Record<K, Type>` that
  sets the key matches, at the key (so the line is the same as the sibling-`culture` match and `uniqueByLine` merges them).
  `hook` resolves the name through `stringOf()`, accepts `add()`/`once()` on a `const` alias of `Handsontable.hooks`
  (`isHooksRegistry()`; `new Set().add()` stays out), and matches a prop of a component that is not a known wrapper
  when it passes the corroboration bar (`matchHookOnElements()`). `missingOption` merges a spread of a same-file object
  literal (`resolveSpread()`), and the spreads of that literal the same way, to any depth (`readKeys()` keeps the
  objects it is reading, so objects that spread each other end); a spread of anything else, a prop included, makes the
  configuration unknown, and an unknown configuration is silent. The exception is a matcher with `reportUnresolved`
  (needs `whenAnyKey`): when the markup is visible in the keys the tool read, no visible key sets the option, and a source is
  unread, `applyRule()` reports the rule's `unresolvedMessage` with the unread sources named (`markUnknown()` collects
  them: a spread, the `settings` prop, a computed key). Only `18.0.0/html-without-sanitizer` sets it. `18.1.0/license-key-missing`
  has no markup to see, so it stays silent for an unknown configuration.
  `selector` tests `normalizeSelector()` of the text, so the scoping wrappers of component styles never hide a selector.
- **`cssVariable` and names built at compile time.** A stylesheet part whose code (comments blanked by
  `blankComments()`) holds `--ht-#{` gets a report for each quoted or unquoted map key or string equal to the name of any
  `cssVariable` rule without `--ht-`, in a `decl` or a leaf at-rule. The rule's own scan would skip the file, because the
  name never appears whole. It reports only. The entry names the key's line and sets `markLine` to the line the
  declaration starts on, which is where `cssTargetAt()` finds a node. A text match in a template literal reports the
  line of the match (quasi start plus the line breaks before it) and sets `markLine` to the quasi start.
- **`themeToken` knows `Handsontable.themes`.** The namespace member `themes` (`resolveNamespaceMember()`) is a theme receiver
  like a binding of `handsontable/themes`, because 17.1 and 18.x set `Handsontable.themes` (with `registerTheme`,
  `getTheme`, `reinitTheme`) on the namespace at run time. A chain from another object (`kit.themes.registerTheme()`) is not.
- **Several TODO markers on one JSX element are deduplicated across the whole run of comments before it.**
  `hasJsTodo()` and `addJsxTodo()` walk the same run of comment containers (`commentRunBefore()`), not only the nearest,
  or a second run would add the first marker again. `sitsBefore()` looks through other comments between a comment and
  the node, so several markers in a row in front of one node all count.
- **`ctx.todo()` and `ctx.comment()` look above the target too.** A transform picks the node by the layout it sees, and a
  comment on a one-line array element or object spreads it over lines, which gives a property a line of its own in the
  next run. So `comment()` in `runner.mjs` asks `anchorsAbove()` for every anchor above the target (a node target gets
  its path from a lazy index of the part) and treats a comment of an earlier run in front of any of them as the
  comment. The cost is the one of the generic markers: a spot deep in a statement that already carries the same comment
  gets none.
- **Twin rules report one spot once (`twins`).** A rule of a later migration that repeats a rule of an earlier one
  (`19.0.0/resize-state-methods`, `helper-sanitize`, `export-column-headers`) lists the earlier ids in `twins`, which
  `test/twin-rules.test.mjs` checks (an earlier rule of the same kind). `createContext()` in `runner.mjs` then gives the
  entries of the pair one spot: it keeps every spot that a rule left to the user by line (`reported`), with the rules
  that reported it, and a later rule takes a spot of any of its twins that it has not taken yet (the one in its own column,
  else the first when either column is unknown), so two spots on one line stay two entries. Only `manual` and `review`
  entries count, because a later twin never sees a spot the earlier one rewrote. So in a run that holds
  both the earliest rule owns the entry, and a later rule's `ctx.todo()` and generic marker are skipped. A later rule may
  repeat several earlier ones that each see a part of its spots (the three packages of `17.0.0/legacy-wrapper-imports`,
  one per migration below 17.0). A collapsed group (`lines`) is split spot by spot (`splitByTwins()`, `lib/spots.mjs`): the
  spots an earlier twin owns go to that entry, with the text of one match (`spotMessage`) and the count of that entry, and
  the later rule keeps an entry for the rest. List every earlier rule in `twins`, the twins of a twin too, oldest first: a
  stepwise run looks for the marker of each id of the list, and `twin-rules.test.mjs` fails for a list with a hole. Limits: an entry has one text, so a collapsed group takes the one of
  the last match that joined it; the `import` matcher reads one match per line, so two imports on one line can share an
  entry; and a rule with a `mergeKey` pairs by that key alone, which a collapsed group does not have, so link
  rules with `twins` and not with a `mergeKey` (no shipped `detect` rule has one). When only the
  later migration runs, over code the earlier one marked, `ctx.comment()` and `applyMarkers()` look for a comment that
  starts `TODO(handsontable-codemod <twin id>)` on the target and the anchors above it (`hasTwinTodo()`) and leave
  none, while the later rule still reports its entry. A rule that repeats an older one adds the id to `twins`. A
  stylesheet marker is found the same way (`addCssTodo()` takes the twin ids and looks through the run of comments before the
  node), so the Pikaday rules of 18.0 and 18.1 leave one marker in a stepwise run.
  `test/twin-rules.test.mjs` derives a signature for every kind (`exportRename`: source, from, to; `detect`: `mergeKey`) and
  fails for a rule that repeats an earlier signature without listing it, so the next pair cannot be missed. **The kept
  entry says what the latest twin of the plan says.** When a later twin reports the spot the earlier one already owns
  (`adopt()` in `createContext()`), a `manual` entry from a twin path (a `mergeKey` is not one, and a later rule with
  `twinText: "earliest"`, as the Pikaday rule of 18.1, keeps the earlier text on purpose) takes the later message, the pending marker takes it too (`mark.text`), and a comment that
  `ctx.todo()` wrote into the tree in this run is restated (`restateTodo()`, from the `sink` of `addJsTodo()`). Id, guide
  link, and anchor stay those of the earlier rule. A CSS comment and a comment of an earlier run keep their words, so the
  entry and a marker of an earlier run can differ in the first sentence. Every rule finds its own marker of an
  earlier run whatever words follow the id (`hasEarlierRuleTodo()`, source comments only, so two spots of one rule on one
  statement keep a comment each). That keeps a second run quiet when the first restated the text of a chain, and when
  the first run's own edit made the same site read another way: under `--aggressive` run 1 deleted `correctFormat` and
  `datePickerConfig` from `{ correctFormat, datePickerConfig, columns: [...] }`, the object then no longer looked like a
  settings object, and run 2 reached `numericFormat.culture` through the "unrecognized holder" report, with its own words
  and its own anchor, so it added a second `numeric-format-culture` comment. `test/idempotency.test.mjs` (three runs under
  `aggressive`) and the fixture `18.0.0/options-aggressive-culture-site-after-delete` pin it. The cost is the one of the
  exact-words check: a spot added later under a statement that already carries a comment of the rule gets none, and stays
  in the report. The 18.0 rule says nothing
  about 19.0 where the 19.0 twin says it (`helper-sanitize`).
- **A template binds the columns of the script.** A Vue or Angular component keeps `columns` or `settings` in its
  script and binds it in the template (`:columns="columns"`, `[settings]="settings"`), and the js part never reads the
  template. So the runner hands every `js` part the templates of its file (`ctx.componentTemplates`: the Vue
  `<template>`, and each inline Angular template with `owner`, the class its `@Component` decorates), and
  `analyzeOptionObjects()` reads them: the template goes through `blankHtmlComments()` (a tag in a comment binds
  nothing), `boundOptionSites()` (`option-sites.mjs`) lists the `settings`, `columns`, `cell`, and `cells` bindings of a
  `<hot-table>` or `<HotTable>` to one plain name (also the Vue shorthand `:columns` with no value), and
  `createComponentReader()` (`option-objects.mjs`, built once per part, so a template of many grids costs no extra walk:
  `scan-complexity.test.mjs` counts it) finds what the name holds. A `settings` binding makes the objects grid objects
  (origin `settings-binding`); the others make them objects of their level.
  - **What a name is.** An Angular template reads the members of its own class (`memberValues()` of
    `hot-bindings.mjs`, `own` values only). A Vue template reads the key of what `data()` or `setup()` of the exported
    component returns (`export default { ... }`, `export default defineComponent({ ... })`, or a name of the script that
    holds one of them; an inline child component is not the one), and, only when the file has a `<script setup>`
    (`scriptSetup`, from the `setup` flag the Vue adapter sets on the part), a `const`, `let`, `var`, or function
    declaration at the top of the script (also inside `ref()`, `shallowRef()`, `reactive()`, or `shallowReactive()` of
    `vue`, at the top or in a `setup()` return). A plain `<script>` alone exposes only what the component returns, so its
    top-level names are not read.
  - **When it is `high`.** `options.mjs` rewrites in a `high` object only, so an object is `high` only when the name
    holds that one value for its whole life: the history of `valuesOf()` and `memberValues()`, no `<name>.value = ...`
    for a holder, and for a key of `data()` or `setup()` (a member of the instance) no member write of that name
    anywhere in the part (an assignment, a destructuring, an update, a `for` head), and nothing that writes a key the
    tool cannot name (`this[key] =`, `$set()`, `Vue.set(this)`, `$data`, `Object.assign(this)`,
    `Object.defineProperty(this)`). An Angular input is `medium` (the parent sets it: `@Input()` or the `inputs` list of
    `@Component`), and so is a binding on a tag that also has a bare `v-bind="object"`, which may override it. A name
    the template writes (`templateWrittenNames()`: an assignment or a destructuring in an event binding, `v-model` with
    any argument or modifier, `[(x)]`, a Vue 2 `.sync`) is `medium`, and a name the template declares
    (`templateDeclaredNames()`: `v-for`, a slot, `let-`, `let`, `as`, `@for`, an Angular `#ref`) hides the script name
    and is not read. `correct-format-vue-bound-columns` and its `-reassigned`, `-template-write`,
    `-plain-script-top-level`, and `-commented-tag` neighbors pin the line.
  - **The level above.** Each bound object of a lower level carries `boundBy`, the tags that bind it (`BoundTag`: the
    attributes, and the objects of a `settings` binding the reader resolved). The `above` modifier reads those tags
    (`tagValues()` in `detect.mjs`: a plain value or a bound string literal is the string, the resolved `settings`
    objects give their values, an object literal in the attribute its key, any other `settings` or `v-bind` value is
    unknown; for a cell, the columns of the same tag too) and adds what the script shows (`scriptValuesAbove()`, so an
    `updateSettings()` of the instance still counts), leaving out the objects of other grids (the `settings` other tags
    bind, `new Handsontable()`, JSX wrappers).
  - A script block of a Vue file with a Handsontable component (`hotComponent`) is parsed even when it never says
    Handsontable (a wrapper registered for the whole app), as its style blocks are; such a block that does not parse is
    skipped quietly, as before.
  - Not read: a `templateUrl` template (another file, and the tool reads one file at a time), a member or an expression
    as the bound value (`state.columns`), `v-bind="object"`, a name a `computed()` or getter returns, and a `props` value.
    In a file with two Angular components, a member of the same name in the other class makes both `medium`.
  - Known gaps that can still give a wrong `high` (each needs more than one part or an alias analysis): a write from
    the other script block of a file with both `<script>` and `<script setup>` (each block is its own part), a
    `.value =` write through an alias of a `ref()` or a function parameter, a reassigned `export default` name, and a
    spread after `data()` in the component object. A wrong `high` there is still a column of the grid, so the harm is a
    rewrite of an object the grid may not keep.
- **An inline Angular template is a `template` part.** `adapters/js.mjs` (`inlineTemplateParts()`) adds one read-only
  part for the `template` property of the object passed to `Component(...)` (a decorator or a call), when the file
  names `@angular/core`, as a string or a template literal (an expression `${}` becomes a space plus the line breaks it spans, so the lines
  after it stay the lines of the file, and the expression is never read). Its `lineOffset` is the line of the opening quote, so every rule that reads
  templates (`optionRename`, `optionMove`, `optionRemove` in `reportTemplateOptions()`, the `detect` matchers that list
  `template`, the report-only `cssVariable` branch) reports on it with the lines of the `.ts` file. It is report only
  and has no marker. The adapter's precheck also lets a file through that opens `<hot-table>`, `<hot-column>`,
  `<HotTable>`, or `<HotColumn>` and never names Handsontable.
- **`cssVariable` rewrites a custom property reference in a stylesheet, not any text that holds the name.** In a
  declaration value the name counts only as the first argument of `var()`, outside every quoted string and `url()`
  (`isReference()`), and the property of a declaration is the variable itself. Any other occurrence (`url(--ht-x.png)`,
  `content: "--ht-x"`, `transition-property: --ht-x`) gets a `manual` entry and no edit. `CssDocument` takes a
  replacer function as well as a string, so the check runs per match.
- **A TODO never changes what JSX renders.** recast prints the children of a JSX element it prints again with every text
  trimmed and every entity decoded (`&lt;` becomes `<`, which is not valid JSX). `printJsPart()` calls
  `intendedLiterals()`, which lists every JSX text that is not blank (a text of white space and a line break is layout,
  and JSX drops it) from the final tree, reading an unedited one from the original source, then `keepJsxEntities()`, which
  gives a text with an entity its raw spelling as the value, and `guardLiterals()` puts back the bytes recast trimmed.
  The texts are matched by what they say apart from white space (the decoded value), in groups, and a lost or added
  text throws, so `transformFile()` leaves the file alone. The carriers of marker comments keep the texts of the
  element they take out of the tree (`jsxTextsOf()`). A CRLF source compares with the line breaks normalized.
- **`referenceSpace()` knows what is not a reference:** the qualifier of `import('./mine').Config`, a Flow object type key
  and function type parameter name, and the pattern of a parameter of a function type, a construct or call signature, a
  method signature, and a declared function (`{ Config }: any` in `type G = ({ Config }: any) => void`). A rename never
  touches them.
- **A package add reads the `package.json` files above it (`ctx.ancestors`).** `18.0.0/dependency-hyperformula` does not add
  `hyperformula` to a package when a `package.json` above it declares it at a range whose lowest version the new range
  does not allow (or at a spec with no version: `catalog:`, `workspace:`): it reports `Update hyperformula in <file> to
  <range>`, and names the nearest such file. A declaration above that allows it still gets the add. The runner reads the
  files above (`packageFilesAbove()` in `lib/facts.mjs`) once per run, past a leading byte order mark (`stripBom()`:
  npm accepts one and `JSON.parse` does not). A file above that cannot be read (invalid JSON, not UTF-8, not an
  object) stays in `ctx.ancestors` with `manifest: null`: the add is a guess then, so the rule reports `Check
  <package> in <file>` and adds nothing below it, unless a readable file above declares the package compatibly. Every
  other `JSON.parse` of a user file in `src/` goes through `stripBom()` already (`versions.mjs`, the `runner.mjs` read
  of the package being edited, `adapters/json.mjs`); the ones left read the package's own files.
- **`cssVariable` renames the strings of a style, not the keys of the project's own maps.** A string that is the key of an
  object literal, or a computed member key, is renamed only when the object is a style: a `style` prop or key, a variable
  or key with `style` in its name, a `CSSProperties`-typed or `as`/`satisfies` object, `Object.assign(<style>, {...})`,
  `.css({...})`, and `el.style[...]`, `getComputedStyle(el)[...]`. Any other key gets a `manual` entry, because the code
  that reads the map is not in sight. A string that is not a key (`style.setProperty('--ht-x')`, `var(--ht-x)`, a
  template literal of CSS-in-JS) is renamed as before.
- **`methodMove` does not rewrite an optional call.** `hot.undo?.()` is reported: the plugin method always exists, so the
  rewritten call would run where the old one did nothing (`hot.undo?.() ?? hot.getPlugin('undoRedo').undo()` would undo
  twice). `hot?.undo()` still moves, because the optional link is the member.
- **`detect` vocabulary added with the 19.0 rules.** `property` takes `<hook>` for every hook the core registers
  (`lib/hook-names.json`, a copy of the `REGISTERED_HOOKS` of `handsontable/src/core/hooks/constants.ts`; only `19.0.0/hook-set-to-null` uses it, and the test that compares the copy with the core prints a diagnostic and never fails, because another team changes that list: it fails only for a hook that a rule names and the copy lacks), and
  `valueIs: null` also matches a conditional with a `null` branch and `a ?? null`. `siblingValueIsNot` (`false`, `null`, or a list of them; needs `siblingKey`) skips an object or element whose last
  member of that key is set to one of them, so `contextMenu: true` beside `manualColumnMove: false` is not reported
  (`20.0.0/move-menu-items-in-defaults`). `withoutSiblingKey` (one-segment path,
  not with `siblingKey`) wants an object or element that certainly lacks a key: no such key, no computed key, no spread
  that does not resolve (`exact`) or that holds it. It reads js and JSX, not templates and not assignments.
  `18.0.0/date-default-format` and `time-default-format` use it: 17.1.0 defaults `dateFormat` to `'DD/MM/YYYY'` and
  `timeFormat` to `'h:mm:ss a'` (`metaSchema.js` of the 17.1.0 package), and 18.0 reads ISO 8601 only, so a column
  with `type: 'date'` or `'time'` and no format key needs its data checked.
- Detect negative fixtures must pass the adapter precheck, or they prove nothing: put the word Handsontable in a
  comment. `report.json` is matched as a subset, so `test/detect.test.mjs` asserts the empty reports.

- **A rule that rewrites and reports keeps its id, and the report is the `detect` matcher run after the edit.** Two rules
  of 19.0 (`col-widths-null`, `loading-without-dialog`) keep the `match`, `files`, `requires`, and `message` of the
  `detect` rule they were, and are `safe: true` of the kind `optionValue` or `custom`. Each edits the tree where the
  change is certain (`ctx.markChanged()`, a `changed` entry), then calls `reportMatches(ctx, rule, { severity })` of
  `transforms/detect.mjs`, which runs the rule as a `detect` rule on the tree as it is now: a spot that was rewritten no
  longer matches, and a spot that was left alone gets the entry it always had, with its marker. A rule that is
  `safe: false` (the flip of `safety.test.mjs`) edits nothing, and the same call reports every spot. The class of the
  entries is the argument (`leftover: "review"` for `optionValue`; a rule that says `safe: true` may not carry
  `severity`, so `col-widths-null` passes `review` itself). `col-widths-null` has `requires: "option-object"`, so its report part skips an object of another library or of the project in a file that has a grid (`option-object-gate.test.mjs` pins it). `--list` counts the rule as `rewrite` (`modeOf()`), and
  `review-class.test.mjs` lists only the rules that do not rewrite. `custom` runs after `detect` in `KIND_ORDER`, so
  another `detect` rule sees the code before the edit of `loading-without-dialog` (none of 19.0 reads what it writes);
  `optionValue` runs before it.
- **`optionValue` (`transforms/options.mjs`).** `from` is `null`, `to` a scalar. It acts on an option object
  of `findOptionObjects` that clears the bar (`--aggressive` lowers it), a wrapper element, and nothing else: the key must
  be set once with a plain literal (no wrapper such as `as`), not shorthand, not computed, at one of `levels` when the
  rule lists them (`colWidths` is grid level: the same key in a column object stays), in an object that no other consumer
  holds (`heldBy()` with `other`; a spread into another options object does not stop it, because the grid gets the same
  value either way), and the file must not read the option (`readers.reads()`, which sees `getSettings().colWidths`).
  A template attribute, an assignment, and `setCellMeta()` are never edited. `colWidths: null` to `colWidths: 50` is
  what the guide says, and the 18.1.3 source agrees: `getColWidth()` replaced only `undefined` by
  `DEFAULT_COLUMN_WIDTH` (50), so a `null` width reached Walkontable, which drew its own `defaultColumnWidth: 50`
  (`walkontable/src/settings/defaults.js`), and `colWidths: 50` draws the same 50px. A difference that no pixel shows:
  `50` turns AutoColumnSize off, as any `colWidths` value does, where the plugin was enabled but ignored for `null`. The same
  applies to `updateSettings({ colWidths: null })`, which 18.1 handled like the option: the guide does not say its
  meaning differs, so it is rewritten.
- **Two classes of work left to the user: `manual` and `review`.** `manual` is code that stops working, throws, is
  removed, or is deprecated, so the user must change it. `review` is a spot where the behavior changed and the code may
  already be right, so the user must look and may change nothing. When in doubt a rule is `manual`: a wrong `review` hides a
  step from `--fail-on-manual`. The class is the field `severity` of a rule that only reports (`"review"`; `manual` is the
  default), and `store()` in `createContext()` is the one place that applies it: a `manual` entry of a rule that does not
  rewrite and says `review` becomes `review`, so every transform keeps saying `manual` and the field is the whole
  decision. `validateRule()` refuses a `severity` on a rule with `safe: true` (its entries are the work it could not do) and
  any value but `manual` or `review` (a `detect` rule also takes `warning`). The TODO marker reads the same for both
  classes (`hasEarlierRuleTodo()` and the twin check key on `TODO(handsontable-codemod <id>)`, and projects that already ran
  carry that text), so only the report tells them apart. A twin pair and rules that share a `mergeKey` must be one class:
  `adopt()` keeps the earliest entry, and `review-class.test.mjs` checks it. The note of a type rename that changes the
  shape (`scope: 'run'`, from `importSource`, `exportRename`, and `namespaceType`) is `review` by its transform, because the
  rename is applied, and `Report#counts()` counts every `scope: 'run'` entry as a note (`notes`) and not as `review`, so the
  summary, the "To review" group, the `Next:` lines, and the JSON counts agree. `REVIEW` in `review-class.test.mjs` is the classification table: a new report rule is `manual` unless
  the table says otherwise, and the table must list every `review` rule.
- **`--json` strings go through `cleanDeep()`, and the finished text bypasses the `stdout` wrapper.** `plainText()` writes
  a bidirectional override or a C1 character as `\x..` text, and `JSON.stringify` leaves those characters raw, so running
  the serialized document through the wrapper would break it. The strings are made safe one by one, then stringified, and
  written with the raw writer. A new field with text from the project must go through the same function (it does, as
  `serialize()` cleans the whole document). `wantsJson()` reads the raw arguments, because `parseArgs` throws before any
  value exists, and `main()` reads `packageInfo()` only when `--json` is on.
- **The `browserslist` check keeps what it can judge small, and the minimums are data.** `judgeQueries()` reads one
  form: a browser name, an optional comparison, a version or a range. Numbers are compared as integers, never as floats
  (`selectsBelow()`). A browser whose minimum has no minor (Chrome 130) has whole versions: `> n` starts at `floor(n) + 1`
  and `>= n` rounds up. A browser whose minimum has a minor (Safari 18.2) has minors: `> n` is below the minimum when `n` is
  lower than the last minor before it (`> 18` and `> 18.0` select 18.1, `> 18.1` does not), `<` and `<=` always take in older
  versions, a range counts from its low end, `not ...`, a browser with no minimum, and a query that can only name such
  browsers (`op_mini all`, `dead`, `maintained node versions`, `current node`, `last 2 ie versions`: `neverCovered()`)
  are left out, and anything else is `unchecked` (a `review` entry, never a guess), a query with
  `and` included. A word that is no browser (`since 2020`, `last`, `cover`) must stay `unchecked`: `OTHER_BROWSERS` names the
  browsers Browserslist knows that the minimums do not cover. The JSON adapter's precheck is `/handsontable/i`, so a
  `package.json` that never says it is not read, and `onlyIfDependsOn` then keeps a package that only mentions it out.
  The messages name each query once and at most 10 (`MAX_QUERIES_LISTED`, then "and N more"). The Markdown quote of a
  query is the first whole-word occurrence in the message, never a prefix inside the minimums (`quotedAt()`). The runner reads
  the Browserslist files (a transform reads no file), from the directory of the package up to the project directory,
  stopping at the first directory that has a `.browserslistrc`, a `browserslist` file, or a `package.json` with the key
  (`keyDirsOf()` in `runner.mjs`), and only when a rule of the plan has the
  `browserslist` field. A later `not` query moves a below-minimum query of the same browser to `unchecked`, with itself,
  only when it provably removes every version below the minimum (`removalOf()`, `removesAllBelow()`: `not <browser> < V`
  with `V` at the minimum or above, `not <browser> <= V` with `V` at the last version below it; Chrome, Edge, and Firefox
  have whole versions, so `< 129.5` also covers and `< 129` does not). The proof needs the number comparison and the float
  one of Browserslist (`parseFloat()`) to agree, so `not safari < 18.10`, which leaves Safari 18.1 in, is never proven.
  Every other `not` (a single version, `>`, `<=` below the last one, a range, `not last 2 chrome versions`) proves nothing,
  and the query stays `manual`: when in doubt it does. Browserslist evaluates one environment at a time (the section
  of the environment, else `defaults`: it does not merge them), so `judgeScopes()` takes one list per environment
  (`scopesOfRc()`: the queries before a header are `defaults`, a header with several names gives each its queries, a comma
  ends a line; `scopesOfPackage()`: a string or a list is `defaults`, each key of an object is one) and a `not` reaches
  only its own list. A query that stands in several lists is below unless every list cancels it. A file that exists and cannot be used (a link, a directory, above `--max-file-size`, not UTF-8,
  unreadable) is reported as a `skipped-file` warning for a package that depends on Handsontable, and never a crash. Its entries carry `file` (store() uses it over the part's) and no marker (`todo: false`), because
  the configuration is no code the tool can comment.
