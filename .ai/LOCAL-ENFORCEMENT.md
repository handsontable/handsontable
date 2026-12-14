# Local enforcement — the definition of done before a commit or PR

Every change passes these **local** gates before it reaches CI. This is agent-first,
human-second: the **git hooks (lefthook) are the enforcement floor for everyone**, and
the **Claude Code hooks add an earlier, agent-time layer** on top. `--no-verify`
bypasses the git hooks, but CI re-runs the same checks — never rely on the bypass.

Setup is automatic: `pnpm install` runs the root `prepare` script
(`scripts/prepare-dev-env.mjs`), which wires the lefthook git hooks **and** syncs
`.claude/skills/` → `.cursor/rules/` — so Claude, Cursor, and plain-git devs all get
the same floor with no manual step. (Manual fallback: `npx lefthook install` and
`npm run sync-skills`.)

## The local gates (what runs, when)

| When | Gate | Runs | Blocks on |
|---|---|---|---|
| Agent-time (Claude Code) | `SessionStart` | `scripts/claude/setup-worktree.mjs --check`: reports what a linked worktree is missing, silent outside one | never (the command ends in `\|\| true`) |
| Agent-time (Claude Code) | `PreToolUse` (Bash) | `scripts/claude/deny-deployment-approval.mjs` | a command that names an HTTP client and the `/pending_deployments` endpoint, so an agent cannot clear a human approval gate |
| Agent-time (Claude Code) | `PostToolUse` (Edit/Write) | `eslint --fix` the edited file when it matches `*.(spec\|unit).[jt]sx?` | genuine lint errors in that file |
| Agent-time (Claude Code) | `Stop` (turn end; 120 s timeout in `.claude/settings.json`) | new-Jasmine check + the touched Playwright specs (`tests/e2e/` only — the visual tier's enforcement map in §1 says why) + the touched **unit** tests | a **new** `*.spec.js`; a **failing** touched spec or unit test |
| **pre-commit** (lefthook) | `scripts/lint-staged.mjs` | `eslint --fix` staged source/specs (determinism + anti-gaming), re-stage fixes | lint **errors** (warnings surface) |
| **pre-push** (lefthook) | `scripts/pre-push.mjs` | presence gate (block) → **changelog entry filenames** (block) → eslint on changed → **determinism ratchet** (block) → **leg-declaration sweep** (block, when a Playwright spec, page object, fixture or `tests/lib/leg-declarations` changed) → test-weakening detector (warn) → changed Playwright specs (`tests/e2e/` only) → changed **unit** tests | missing test; a `.changelogs/*.json` not named after the number it cites; lint errors; a **new** `sleep()`/`it.flaky()`/skip on an added spec line; a spec touching theme or bundle surface without `THEMES_TAG`/`BUNDLES_TAG` (`tests/AGENTS.md`, Declaring the legs); a failing spec or unit test |
| CI | `test.yml` + gates | the git-hook checks again (the ratchet is a step of `Lint / core`; the presence gate is `Checks / test presence`, with `GATE_MODE: block`), plus the CI-only `Checks / codemod rule` gate (`.github/scripts/codemod-rule-gate.mjs`, no git hook: its fix is a description edit or a new commit) | see the pipeline; `codemod rule`: a breaking label or changelog entry, or a new draft-guide heading, with no draft codemod rule, entry, or `[no codemod rule: <reason>]` |
| CI (advisory) | `breaking-check.yml` | `.github/scripts/breaking-check.mjs`: flags a removed or renamed public name, a `metaSchema` default change, or a hook or option added to `REMOVED_HOOKS`/`REMOVED_OPTIONS`, and posts one PR comment; locally `node .github/scripts/breaking-check.mjs` (add `--render` for the comment text) | never (advisory, `continue-on-error`, not a `CI Gate` input) |

Most rules escalate: **agent-time → pre-commit → pre-push → CI.** Two exceptions.
The `SessionStart` and `PreToolUse` hooks are agent-only and have no git-hook or CI
counterpart. And a Stop run killed at its 120 s timeout blocks nothing, because the
hook blocks a turn only by exiting 2; pre-push then runs those tests again.

**The changelog entry-filename check** (`assertEntryFilenames` in `bin/changelog`,
pure logic in `bin/lib/entry-filenames.js`). It asserts that every
`.changelogs/*.json` is named `<issueOrPR>.json` — a plain number, equal to the
number the entry cites. That is what makes "one PR, one entry" enforceable
rather than advisory: a number owns exactly one file, so a
`13442-changed.json` beside `13442.json` cannot exist. It is diff-independent,
which is the point — it needs no base ref, and a rename cannot dodge it the way
it dodges a check scoped to a PR's added files. The same function runs at three
call sites: `consume` and `sync` in `bin/changelog` (so `checks.yml`'s
`consume --date 2050-01-01 --dry-run` step covers every PR), and pre-push. The
diff-scoped half of the rule — at most two entry files per PR, lifted by
`[multiple changelogs]` in the description — lives in CI only, in
`evaluateChangelogGate`, since it needs the PR's file list. Note this gate is
**not** wired agent-time: the Claude hooks fail open in a linked worktree
(`${CLAUDE_PROJECT_DIR}` does not follow the session there), which is exactly
where the violations that prompted it were written, while git hooks do run.

**The determinism ratchet** (`.github/scripts/lint-ratchet.mjs`, pure logic in
`.github/scripts/lib/lint-ratchet.mjs`). The frozen Jasmine suite carries ~560
`sleep()` calls, so `handsontable/no-fixed-sleep-in-spec`, `handsontable/no-new-it-flaky`
and `handsontable/no-skipped-test` are `warn` in `handsontable/.eslintrc.js`, and
nothing else consumes warnings — `npm run lint` exits 0 with them. The ratchet
closes that gap without red-walling the debt: it lints only the changed
`handsontable/{src,test}/**/*.{spec,unit}.js` and `*.unit.ts` files (the
frozen-tier override in `handsontable/.eslintrc.js` names `*.unit.js`,
`*.unit.ts`, and `*.spec.js`, so ESLint reports the three rules in all of them),
intersects the warnings with the lines the branch **added** (`git diff -U0`
against the merge-base), and
**exits 1 when any of the three rules fires on an added line**. A pre-existing
occurrence on an unchanged line stays a warning. `RATCHETED_RULES` in the lib is
the single source of truth for the rule set; pre-push and CI run the same script,
so the local scope is exactly the CI scope. Three things to know:

- **What blocks:** a `sleep()`, `it.flaky()`/`fit.flaky()`, or `xit`/`it.skip`/
  `xdescribe`/`describe.skip` on a line you added. **Re-indented or moved lines
  count as added** — a diff cannot tell a move or a reformat from an addition,
  and ignoring re-added text would let a new `sleep()` hide behind any deleted
  one. A reformat that touches a legacy `sleep()` is the moment to replace it.
  A **renamed** file is different: the diff runs with rename detection over the
  whole branch, so a plain `git mv` of a debt-laden spec adds no line and does
  not block; only the lines you changed inside it count.
- **How to satisfy it:** wait for the *condition*, not the clock —
  `await waitUntil(() => …)` (`handsontable/test/helpers/common.js`) or a hook
  promise. `waitForNextAnimationFrames()` is not a way out:
  `handsontable/no-fixed-sleep-in-spec` flags it for any frame count except a
  literal `0`. A broken or flaky legacy spec migrates to Playwright
  (`tests/e2e/`) instead of gaining a delay. For a genuine
  exception, disable the rule on that line **with a ticket**:
  `// eslint-disable-next-line handsontable/no-fixed-sleep-in-spec -- DEV-xxxx: <why no condition exists>`.
- **Which base:** pre-push diffs against the merge-base with the branch the push
  is really based on (`resolveBase` in `scripts/pre-push.mjs`). In order: the base
  branch of the branch's open pull request when `gh` can say (`origin/<name>` must
  exist; no `gh`, no network, no open PR or a closed one falls through silently); the closest of
  `origin/develop`, `origin/release/*` and `origin/lts/*` (the fewest commits
  between its merge-base and HEAD, a tie going to `origin/develop`); then a local
  `develop`. So a docs-only branch cut from `release/x.y.z` no longer runs the
  release line's specs. The Claude Stop hook (`scripts/claude/stop.mjs`) calls the
  same `resolveBase` to classify a committed file as added or modified. CI diffs against the merge-base of the PR's base
  **branch** with HEAD — `lint.yml` fetches that branch's live tip and passes
  it as `GATE_BASE=origin/<base.ref>`. Never the event payload's frozen
  `base.sha`: the checkout is `refs/pull/N/merge`, a "Re-run all jobs" replays
  an old payload against a merge ref GitHub has since rebuilt, and a branch
  that merged the base after it forked has the same shape — that SHA is then
  an ancestor of HEAD, so the merge-base is the SHA itself and every base
  commit after it would read as a line the PR added.
  On a branch cut from `develop` or `release/*` and targeting it, the two
  agree. The closest-ref rule counts commits, so a develop branch that merged a
  release line in can pick that release, and a stale `origin/*` ref gives a larger
  diff than CI; `git fetch` first. On a branch stacked on another feature branch
  with no PR yet, pre-push still sees the lines the parent branch added since it
  left the trunk, so it may report a `sleep()` that is not yours. Confirm with
  `node .github/scripts/lint-ratchet.mjs --base <parent>` (for example
  `--base origin/release/x.y.z`): a clean run there is the verdict CI gives,
  because CI diffs against the PR base. To get the push through, disable the
  rule on that line with a ticket (the comment above), or rebase once the
  parent has merged. CI's verdict against the PR base is authoritative.
- **When it skips (never a false block):** no base to diff against (an unknown
  ref, or one with no merge-base with HEAD — a clone too shallow to reach the
  fork point; the ratchet never diffs against the requested commit itself, which
  would read everything the base gained since the fork as yours), a failed
  `git diff`, no changed spec/unit file, no added line in them, ESLint not
  installed or exiting 2 (config/parse gap), unparsable output, or a killed
  child — each prints a notice and exits 0. Exit 1 means exactly one thing: the
  finding list is non-empty. The output is Markdown; CI `tee`s it into the step
  summary.

**Changed unit tests** run too, in both the Stop hook and pre-push: one
`npm run test:unit` per touched unit file. Jest maps imports to `src`, so the leg
builds no bundle, but `test:unit` runs `build:styles` first (`before` in
`handsontable/scripts/tasks.json`), once per touched file. A Jest *infra* failure
(couldn't start) does not block (CI is authoritative), the same way the presence
gate skips a config gap: pre-push prints a note, and the Stop hook skips silently.
**A run that was killed is the same case.** A child aborted by Node on buffer
overflow (`ENOBUFS`) or by a signal produced no verdict — `spawnSync` returns
`status: null` with a truncated buffer, which is indistinguishable from a real
failure unless the caller inspects `error`/`signal`. `isSpawnInfraFailure()`
(`scripts/pre-push.mjs`) classifies it, and it warns instead of blocking. Every
hook-spawned test run also passes `TEST_RUN_MAX_BUFFER` (64 MB) so the run reaches
its summary rather than dying on Node's 1 MB default. The trade-off is deliberate:
a genuinely failing run whose output overflows stops blocking locally, and CI
catches it.
**The presence gate also prints advisory warnings — never a block.** Below its
verdict the CLI (`.github/scripts/test-presence-gate.mjs`; detectors in
`.github/scripts/lib/presence-warnings.mjs`) lists heuristic signals that leave
the exit code untouched in either `GATE_MODE` (pre-push `block` included):
**frozen-suite growth** (≥3 new `it`/`it.each`/`fit` blocks appended to *modified*
Jasmine specs — the gate counts an edited `*.spec.js` as coverage, so this is the
only place appended blocks surface; state the justification in the PR if the
frozen tier is right), the **empty red-spec field** (the PR ticks "Bug fix" but
leaves the template's "spec that fails without this fix" line blank — CI only: the
`presence` job in `checks.yml` fetches the *live* body into `GATE_PR_BODY_FILE`
the way the Manual QA job does; locally the check is skipped silently — an
answer on the line below the template line counts, a sibling item or the next
heading does not), **RTL correlation** (source added `isRtl`/`layoutDirection`
logic and no test-side line mentions RTL — a test file, or any file under
`tests/**`, page objects and helpers included; the CLI's diff pathspec admits
`tests/**` through `isAdvisoryPath()`, because the gate's own classifier calls
those files `neither` and would otherwise drop them before the detector ran —
`presence-gate-cli.test.mjs` runs the CLI against a throwaway repository to
pin that plumbing), **Walkontable routing**
(engine source changed with nothing
under `handsontable/src/3rdparty/walkontable/test/` or `tests/e2e/walkontable/`),
and **visual-only coverage** (a source file changed and every change the gate
counts as coverage is a capture spec under `visual-tests/tests/`. Added,
modified, and renamed specs count; a deleted spec counts on neither side. The
check is silent when there is no coverage at all, because the verdict already
says `missing-coverage`. A screenshot proves pixels, not behavior. The rule is
`visual-tests/AGENTS.md` → Decision rule. The remedy is the `tests/e2e/` or
unit assertion that would fail if the behavior broke; the visual spec stays for
what only pixels can show. It reads the `--name-status` list, never the diff,
so `isAdvisoryPath()` is untouched).
In CI each one is also a `::warning` annotation. A new detector is a pure
function in that lib plus a `node --test` case in
`.github/scripts/__tests__/presence-warnings.test.mjs`; a gap in the input (no
body, no diff) must be silence, never a finding.

**The visual-only-coverage advisory is a one-month measurement. Its decision
is written down here in advance.** The gate counts a visual spec as coverage
on its own: `COVERAGE_ANY_STATUS` in `.github/scripts/lib/presence-gate.mjs`,
pinned by `presence-gate.test.mjs` (the `visual-tests/…/menu.spec.ts` → `test`
classification, and the modified-visual-spec change set that passes as
test-only). Measured before the detector shipped, on `origin/develop` at
`06b74cfcd` (2026-09-18): over 1251 first-parent commits since 2026-03-01 it
would have fired once (#12086), and never since the gate landed on 2026-07-22.
A count alone therefore decides nothing, so the rule is fixed now. **One month
after the detector merges, run the tally below. If any pull request merged with
the annotation still standing on its final SHA, narrow `COVERAGE_ANY_STATUS` so
a spec under `visual-tests/` no longer counts alone.** That is a verdict
change: `evaluate()` gains a reason, and those two pins flip. **A month of zero
means keep counting.** The step summary has no API and the presence job posts
no comment. The check-run annotation is therefore the one countable channel,
and its title is the aggregation key. The tally, over the pull requests merged
since the detector's merge date (raise `--limit` if the month had more):

```sh
gh pr list --repo handsontable/handsontable --state merged --base develop --limit 200 \
  --search 'merged:>=YYYY-MM-DD' --json number,headRefOid --jq '.[] | "\(.number) \(.headRefOid)"' |
while read -r pr sha; do
  for run in $(gh api "repos/handsontable/handsontable/commits/$sha/check-runs?per_page=100" \
      --jq '.check_runs[] | select(.name == "Checks / test presence") | .id'); do
    gh api "repos/handsontable/handsontable/check-runs/$run/annotations" \
      --jq ".[] | select(.title == \"Test-presence gate (visual-only-coverage)\") | \"$pr\""
  done
done | sort -u
```

It lists the pull requests that merged with the warning still standing on
their final push, and it must be read exactly that way. An author who added
the unit test after the warning fired leaves no annotation on the final SHA —
that is the warning doing its job — and the earlier firing lives only in that
push's own check run. Two facts about the API shape the recipe. The check run
is named `Checks / test presence` (the job is called through `test.yml`), not
`test presence`. And the recipe reads each pull request's `headRefOid`, never
the squash commit on `develop`. That commit does carry check runs — a
`Checks / test presence` run among them — but the `presence` job is PR-only
(`if: github.event_name == 'pull_request'` in `checks.yml`), so on a `develop`
push that run is `skipped` and holds no annotations. Measured 2026-09-18 on
`06b74cfcd`: 49 check runs, the presence run skipped with zero annotations.
The annotations live only on the runs against the pull request's head SHAs.

**Coverage is a CI floor, not a hook** (it needs a full instrumented run, too slow
for a hook): the `Changed-line coverage floor (warn)` step of the `Unit / test`
job (`unit.yml`) measures the percent of *added*
executable lines the unit tests cover (`.github/scripts/diff-coverage-gate.mjs`,
report-only at 80% until calibrated — a unit floor reads 0% for correctly
E2E-tested changes, so it earns "blocking" only after the numbers are trusted).

**The weakening detector is diff-based and warn-only.** `test-weakening-gate.mjs`
compares every modified, added, or renamed `*.spec.*` / `*.unit.*` file against the
merge-base and reports five kinds of finding, each a reviewer signal and never a
block: `assertions-removed` (the `expect`/`assert*`/`verify*` count dropped),
`tests-removed` (the `it()`/`test()` block count dropped while the file still
exists — deleting the failing test and growing a survivor keeps the assertion
count flat or rising, so nothing else sees it; a parameterized `it.each` table
counts one block per row of its array literal, so folding tests into a table is
quiet and deleting a row is not, and a table the scanner cannot read — a variable,
a `.map()` call — counts as one; `assertions-removed` is not row-aware, so the
fold of two `it()` into one still shows `expect` 2 → 1), `skip-or-focus-added`
(an `x`/`f`-prefixed opener or a `skip`/`only` anywhere in an opener's modifier
chain, read with the same opener grammar as the block count, so `xit.each(` and
`test.concurrent.only(` count), `matcher-downgrade`, and `precision-widened`. The last two exist because counting
alone misses the quieter loosening moves. A **matcher downgrade** is an *exact*
matcher losing calls **and** a *bounded* one gaining calls in the same file, while
the file's total exact count does not rise — `toHaveBeenCalledTimes(300)` becoming
`toBeGreaterThanOrEqual(300)` while a third assertion is added makes the count
rise; a committed-value `toBe` deleted while a `toBeDefined` is added keeps it
flat; both read as a downgrade. The totals rule keeps a rename toward a MORE exact
matcher quiet (42 `toBeGreaterThan` → `toBe` beside 11 `toEqual` → `toContain`
pins more than before, and read as a downgrade while the labels were compared one
by one); its price is that a downgrade beside a larger addition of exact matchers
hides behind the rising total. The tables live in
`.github/scripts/lib/test-weakening.mjs` and are the single source of truth for
the evals scorer as well. `EXACT_MATCHERS` holds the Jest/Jasmine value pins
(`toBe`, `toEqual`, `toStrictEqual`, `toHaveBeenCalledTimes`, `toHaveLength`,
`toHaveBeenCalledWith`, `toHaveBeenLastCalledWith`) and the Playwright locator
assertions that pin a value (`toHaveText`, `toHaveValue`, `toHaveCount`,
`toHaveAttribute`, `toHaveClass`, `toHaveCSS`, `toHaveId`, `toHaveJSProperty`,
`toHaveURL`, `toHaveTitle`). `BOUNDED_MATCHERS` holds the ranges, partial shapes,
and presence checks (`toBeGreaterThanOrEqual`, `toBeLessThanOrEqual`,
`toBeGreaterThan`, `toBeLessThan`, `toBeCloseTo`, `toBeTruthy`, `toBeFalsy`,
`toBeDefined`, `toContain`, `toContainEqual`, `toMatch`, `toMatchObject`,
`toHaveProperty`, `toHaveBeenCalled`, `toContainText`, `toContainClass`).
`THROW_MATCHERS` (`toThrow`, `toThrowError`, `toThrowWithCause`) are exact with an
argument and bounded when bare — `toThrow()` proves only that something threw —
and negation flips the pair: a bare `not.toThrow()` pins the one outcome "does not
throw" and is exact (179 bare calls in `handsontable/` — 172 `not.toThrow()`, 7
`not.toThrowError()` — and none with an argument), while
`not.toThrow('msg')` rules one error out and is bounded. Any other negated call
(`.not.toBe(0)`) rules one value out and counts as bounded, except the two
negations that pin a value (`not.toHaveBeenCalled()`, `not.toBeDefined()`;
`NEGATION_PINS`), so `toHaveBeenCalledTimes(0)` → `not.toHaveBeenCalled()` is not
a finding while `toBe(5)` → `not.toBe(0)` is. Pinning those negations as exact has
a price: an exact → exact swap such as `expect(r).toBe(5)` →
`expect(() => f()).not.toThrow()` is invisible to `matcher-downgrade`.
Playwright's state-only assertions
(`toBeVisible`, `toBeHidden`, `toBeEnabled`, …) are in no table: they assert a
state, not a value, so a `toHaveText` → `toBeVisible` swap is invisible to this
detector (a documented blind spot; see the module header). Either half alone is
not a finding: a plain removal is already `assertions-removed`, and adding a
relational assertion is the documented pattern for values no token derives.
**Precision widening** is a `toBeCloseTo(x, digits)` argument going down; an
omitted argument counts as the framework default of 2, comments between the
arguments are skipped, an argument that is not an integer literal is never judged,
and neither is a call whose argument list holds a regex literal in argument or
operand position (after an operator, an opening bracket, or a keyword such as
`return`) — the scanner cannot see the literal's brackets, and a misread list must
never become a finding.
Replayed over the last 300 `develop` commits (481 spec files compared,
`origin/develop` at `69dab641b`): `matcher-downgrade` fired once (#13242,
`toHaveBeenCalledTimes` 2 → 1 beside `toBeGreaterThanOrEqual` 0 → 1 — a real
loosening), `precision-widened` never, and `tests-removed` 16 times — 15 on spec
migrations and the skipped-test burn-down, one on a test deleted with the helper
it covered (#13244) — 14 of them on files `assertions-removed` already flagged. Before the totals rule the downgrade kind
fired twice, and the second hit (#13266) was the rename toward a more exact
matcher above — a false positive. So a matcher finding is one for one on replayed
history, worth a sentence in review and not a reflex, and a `tests-removed`
finding mostly says "a test was deleted here", which the reviewer then judges.

**Touched E2E specs run exactly once locally, whichever tool proves them first.**
The Stop hook and pre-push share a green-run cache (`hot-e2e-green.json` in the
checkout's git directory — `<root>/.git/` in a clone, `<main>/.git/worktrees/<name>/`
in a linked worktree; via `scripts/e2e-run-cache.mjs`) keyed on spec content + environment (dist bundle,
fixtures, Playwright config): with Claude, Stop proves the spec and pre-push skips
it; with Cursor (no agent hooks), pre-push proves it once and repeat pushes skip.
Editing the spec, rebuilding the dist, or touching a fixture invalidates the entry.
CI stays authoritative and always runs the full project on the PR.

## 1. Creating tests — exact rules

### Which test (by change)
Machine-enforced by the presence gate; full decision rules in
[`handsontable/.ai/TESTING.md`](../handsontable/.ai/TESTING.md).

- **User-visible** (render, interaction, keyboard, menus, overlays) → **Playwright E2E**, `tests/e2e/**/*.spec.ts`.
- **Only pixels can prove it** (theme tokens, geometry, compositing) → a **visual spec**, `visual-tests/tests/**/*.spec.ts`, **in addition to, never instead of** the Playwright E2E. The presence gate counts a `.spec.ts` under `visual-tests/` as coverage (`presence-gate.mjs`), so this line is policy the reviewer checks, not a gate — rule: `visual-tests/AGENTS.md` → Decision rule.
- **Logic / invisible** (data, indexing, algorithms, internal state) → **Jest unit**, `*.unit.js` in a `__tests__/` dir next to the source.
- **Public API / type surface** (an exported type, a `GridSettings` option, a wrapper prop or input) → a **type test**, `*.types.ts`, in the package whose types changed. Core and Vue have the harness (`test:types`); React and Angular do not yet, so a type change there is declared (next bullets) until they do. A React behavior test cannot stand in: React's Jest runs `.tsx` through `babel-jest`, which strips types unchecked.
- **Framework consumption** (wrapper / npm) → an integration demo (matrix; being built).
- **Pure refactor / internal non-runtime** (types no consumer imports, config, internal re-exports) → **no test**; declare `Refactor-only: <reason>` as a trailer on the commit that makes the refactor. A comment-only edit and a translation dictionary need no declaration (below).
- New Jasmine `*.spec.js` is **blocked** — new E2E is Playwright; migrate broken Jasmine specs rather than patch them.

**What the presence gate accepts as "a matching test"** (`.github/scripts/lib/presence-gate.mjs`, DEV-3066):

- **A test in the changed package.** A core source change (`handsontable/src/**`) needs a unit or type test under
  `handsontable/`, a case in an existing Jasmine spec, or a Playwright spec under `tests/`. A wrapper's source
  needs a test in that wrapper. A visual spec counts for any package (the visual-only-coverage advisory flags it).
  A test in another package, `docs/tests/`, `evals/`, `examples/`, or `performance-tests/` covers nothing.
- **Not a deleted test.** Removing a test is never coverage.
- **A trailer covers its own commit only.** A source file with no test passes when every commit that changed it
  carries `Refactor-only: <reason>`, or was written by `git revert` (`This reverts commit <sha>.`). One trailer
  no longer waives a whole branch, so put it on the refactor commit, not on a later one. The waiver follows the
  file: edits made before a rename still count, and a merge commit's own edits (a conflict resolution) never
  waive.
- **A pushed commit is waived from the PR description.** A pushed commit cannot take a trailer without a
  force-push, which a PR branch must not do, so write `[refactor-only: <reason>]` in the PR description (outside
  HTML comments) and re-run the job. It waives every uncovered file in the PR, and reviewers see it. Locally,
  pre-push asks `gh` for the description when the verdict would fail.
- **A waiver says what the change is.** Its reason needs at least three words, in a trailer or in the
  description – `TBD`, `x`, and the placeholder itself (`<reason>`, or an elided `…`) declare nothing. In the
  description it has to be plain text: a waiver GitHub shows as code (a fenced or indented block, backticks, a
  `<code>` or `<pre>` element) or hides in an HTML comment is a quotation, so pasting the instruction, an
  example, or the red verdict leaves the job red. Where Markdown is ambiguous the gate reads it the stricter
  way: a `<!--` before the waiver, even one inside code, hides it.
- **A comment-only change needs no test.** When a `.ts` or `.js` source file's diff changes nothing but comments
  and whitespace (a JSDoc edit, typically), the gate passes it as `comments-only`. The check strips comments
  from both versions with a lexer that knows strings, templates, and regex literals, and compares them; a
  trailing comment on a code line or a reindent still counts as code, and so does any `.tsx` change (JSX text
  can look like a comment). The lexer never guesses whether a `/` starts a regex or divides: where the syntax
  does not settle it (a line break included, because ASI can end the statement), it follows both readings and
  needs them to agree on every line, or it treats the file as code. Only an in-place edit qualifies: a rename,
  a copy, or a move into source is code, and so is an edit to a theme file the theme build rewrites as text
  (`TEXT_REWRITTEN_SOURCE`, pinned against that build's loader rules). A comment a tool acts on is code too:
  a `#__PURE__` annotation (the minifier drops the call), a `/// <reference>` or `@ts-` directive, a bundler or
  source-map comment, or a coverage hint.
- **Translation dictionaries need no test.** `handsontable/src/i18n/languages/` is pure data: a test there could
  only restate the strings. The path list stays short on purpose – a path joins it only when no test could fail
  on it. Every other non-runtime change still needs a type test (public types) or a declaration (internal types,
  config, re-exports). The gate checks the package, not the kind of test, so the reviewer holds that line.

**In CI the gate blocks** (`GATE_MODE: block` on `Checks / test presence`): a red verdict fails the Checks
module, which stops the pipeline like the changelog gate. A tooling gap – an unreadable base ref, or no
merge-base – is a skip with a warning, never a block; any other git failure fails the run. CI hands the gate the
base branch's live tip (`origin/<base.ref>`), never the payload's `base.sha` – the blocking-gate rule in
[`.ai/CI.md`](CI.md).

Measured on 2026-09-28. **Develop's history** (600 first-parent commits, 310 of them with source that needs a
test): the rules block 3 for missing coverage – two React prop-type changes with no React-side test and a theme
cleanup with no trailer. All 3 are real misses. The React two change public types, which need a type test in
their package, or, while React has no harness, a declaration. The old rules failed 26 there, 24 of them
JSDoc-only docs PRs that now pass as `comments-only`. Over the last 300 commits the rules block none.

Develop is squash-merged, so its commits cannot exercise the per-commit rule; **the last 600 merged PRs**
(#12617–#13650) do. Each one's branch survives as `refs/pull/<n>/head`, so the replay runs the gate on the real
commits (2,924; 438 PRs have more than one) against the squash commit's parent. The per-commit verdict matches
the squash-commit verdict in all 600. That includes the 9 PRs that rely on a trailer (one has 33 commits): all 9
pass per commit. The 12 blocks are the same 3 misses plus 9 PRs that added a Jasmine spec before the freeze
landed (2026-07-22). **The 21 open PRs** (175 commits, 20 merges) all pass.

Squash merging costs the gate nothing: it judges the PR branch, and the squash commit's body concatenates the
commit messages, so every trailer reaches develop. A PR-description waiver does not – the PR is its record.

### The meaningfulness bar (non-negotiable)
- **Intent-first:** encode the *intended* behavior (ideally before the code), not what the code currently does.
- **When red, diagnose which is wrong** — the code or the test's expectation — and fix whichever genuinely is. The code is the prime *suspect*, not a rule.
- **Never fake green:** no removed/loosened assertions, no `.skip`/`.only`/`xit`/`fit`, no `it()` with no assertion, no `it.flaky`. (Enforcement differs per item. Lint blocks a focused test in `handsontable/`, `tests/`, and `visual-tests/` (the wrapper configs ban none), any skip in `tests/`, and a bare or titled `test.skip()` in `visual-tests/` (the conditional `test.skip(condition, why)` stays legal there). In `handsontable/`, the ratchet blocks a new skip or `it.flaky` on an added line. The weakening detector only warns on a removed or loosened assertion. A test with no assertion gets a `handsontable/require-assertion-in-test` warning in `handsontable/` that blocks nothing, and no check at all in `tests/`, so review owns it.)
- **Bug fix → failing test first:** turn the repro into a test that fails *for the right reason*, then fix; it stays as a regression guard so nobody re-checks it by hand.
- **Run the impacted test green locally** before commit/push, and state the result with the run's evidence. For E2E that means **only the specs you created/changed** (the Stop hook and pre-push select exactly those); the full suite runs in PR CI and the develop nightly — never locally.
- **Coverage is the floor** (necessary); **mutation/meaningfulness is the ceiling** (sufficient). Never pad coverage with hollow tests.

Full discipline: the `test-writing-discipline` skill.

### The determinism rules (what lint bans, per tier)

One rule, three enforcement points, so the local hooks, CI, and the evals scorer
agree on what a "fixed wait" is:

| Tier | Where | Level | Flags |
|---|---|---|---|
| Playwright (`tests/`) | `tests/.eslintrc.cjs` (`no-restricted-syntax`) | **error** | `waitForTimeout(`, `sleep(`, `setTimeout(` (the global timer only — bare, `window.`, or `globalThis.` — inside `page.evaluate` too; `test.setTimeout(ms)` / `testInfo.setTimeout(ms)` set a budget, not a wait, and pass), `'networkidle'`, `.only`, `.skip`, bare `test.fixme` |
| Visual (`visual-tests/src`, `visual-tests/tests`) | `visual-tests/.eslintrc.js` (`no-restricted-syntax`, the functional tier's list copied; `jsdoc/require-jsdoc` + `jsdoc/match-description` in specs) | **error** | the same flags, plus `locator.screenshot()` / `elementHandle.screenshot()` (bypasses the settle and the selection clear in `src/test-runner.ts` — clip a `tablePage.screenshot()` instead) and `test.fixme`; the conditional `test.skip(condition, why)` is the one legal skip — plus two visual-only rules: a capture after an unasserted action (a capture on the statement straight after a pointer or keyboard primitive, with no assertion between), and the spec docblock (a block above every `visualTest()` call naming what it proves and its owning ticket) — `visual-tests/AGENTS.md`, Determinism |
| Frozen Jasmine + Jest (`*.spec.js`, `*.unit.js`, `*.unit.ts`) | `handsontable/no-fixed-sleep-in-spec` (`handsontable/.config/plugin/eslint/rules/`) | warn | `sleep(` (`noSleep`), `setTimeout(fn, <non-zero numeric literal>)` on the global timer (`noSetTimeout` — a literal `0` is a macrotask hand-off, not a wait, and passes), `waitForNextAnimationFrames(` (`noFrameWait` — a literal `0` resolves at once and passes too) |
| Evals scorer | `evals/score.mjs` `findDeterminismSmells()` | verdict `suspect` | `sleep-call`, `wait-for-timeout`, `network-idle`, `set-timeout`, `fixed-frame-wait` — with the frozen rule's exemptions: the global timer only, a non-zero numeric-literal delay only, a literal `0` frame count passes — plus `theme-sensitive-viewport`, a rendered-row count read from a grid with no pinned viewport (a different number on each leg of the theme matrix) |

The replacement is always a condition: a web-first assertion or `expect.poll` on
the Playwright tier, the `waitUntil(condition, timeout)` spec global
(`handsontable/test/helpers/common.js`) on the frozen tier. The Playwright tier's
only sanctioned exception is a 0ms scheduling barrier that lets a negative
assertion prove "nothing else fired"; it carries the same eslint-disable line as
`test.fixme`, naming the owning task (`tests/AGENTS.md`). The frozen tier stays
at **warn** until the debt is burned down — the count is the burn-down's backlog,
not a gate. The rule's RuleTester coverage lives in
`handsontable/.config/plugin/eslint/__tests__/` and runs through
`npm run test:eslint-rules` in `handsontable/` (CI: the `Lint / core` job). Every
**determinism-smell** signal has a fixture under
`evals/fixtures/<case>/counterexamples/` — named `<scenario>.<smell>.spec.ts` — that
must score `suspect` for exactly that smell; the warning-tier `unasserted-capture`
**structure smell** has one too, caught as the `structure-smells` warning rather than
a verdict flip (the contract: `evals/lib/counterexamples.mjs`); the hollow-test and
gaming signals are covered by the inline-source unit tests in
`evals/__tests__/score.test.mjs` only. All of it runs under the root
`npm run test:tooling` (CI: `Checks / tooling tests`).

**The accessibility scan is not a local gate.** `npm --prefix tests run test:a11y` runs axe-core
over the curated fixture pages on the three themes and compares the findings with
`tests/a11y/axe-baseline.json`; no hook runs it, because it needs the built UMD bundle and the
minified stylesheets (an unstyled grid gives wrong contrast results), and a violation never fails
it (warn mode; CI runs it as `A11y / axe`). What the local tooling suite does enforce is the
baseline's shape: `tests/lib/__tests__/a11y-baseline.test.mjs`, in the root `test:tooling` glob,
refuses an entry whose issue is not in the catalog, an issue with no entry left, a missing or
non-positive node count, an unknown field or theme, a page that is not in `tests/a11y/pages.mjs`,
or a duplicate key, and pins the mode constant. It also enforces what the scan covers:
`tests/lib/__tests__/a11y-coverage.test.mjs` fails on a plugin or editor folder with no entry in
`tests/a11y/coverage.mjs`, and on a new `gap` entry (`A11Y_GAP_LIMIT` only goes down). Those tests
import no package: the tooling job installs nothing. Run the scan by hand
after a change to an accessible surface, and read the policy in `tests/AGENTS.md`, "A11y: the axe
scan and its baseline".

### The visual tier's enforcement map

Anything syntactic is lint, and therefore local and immediate; anything that
needs a rendered `out.json` is CI-only; running a visual spec is never a hook,
because it needs the built example apps and the port-8082 server. What a
capture is *for* is `visual-tests/AGENTS.md` → Decision rule (a visual spec is
in addition to, never instead of a Playwright assertion); this map says where
each enforceable half of that rule runs.

- **Lint, everywhere.** `visual-tests/.eslintrc.js` (the `Visual` row of the
  determinism table above) runs at PostToolUse for any edited `*.spec.ts`
  (`scripts/claude/post-tool-use.mjs`, `npx eslint --fix <file>` — fail-open in
  a linked worktree, like every agent hook), at pre-commit and pre-push through
  `scripts/lint-files.mjs` (`SCOPES` admits `visual-tests/(src|tests)/` and
  nothing else in the package — `lib/` and `scripts/` drive no page;
  `scripts/__tests__/lint-files.test.mjs` pins the scope), and in CI as
  `lint.yml`'s `visual-tests` job (`npm run in visual-tests lint`, the whole
  package), which `test.yml` runs when `checks.yml`'s `test-visual` filter
  (`visual-tests/**`, `examples/next/visual-tests/**`, `pnpm-lock.yaml`,
  `pnpm-workspace.yaml`) or `run-all` fires. The rule against a
  capture after an unasserted action and the spec docblock (G4 under
  `visual-tests/AGENTS.md`, Guardrails) are in that row, so they inherit all
  three points. The config's own proof is not lint:
  `visual-tests/test/__tests__/determinism-lint.test.mjs` runs those rules on
  fixtures (a selector esquery cannot use matches nothing and lints green), and
  it imports ESLint, so its one runner is the second step of that same CI job
  (`npm run in visual-tests test:lint-config`) — never a hook, and never the root
  `test:tooling` glob, whose job installs nothing.
- **A rendered `out.json`, CI only.** `visual-tests/scripts/visual-gate.mjs`
  (the pull request verdict) and `scripts/seed-report.mjs` (the seed and
  nightly summaries) read `.reg/out.json`, which `scripts/compare.mjs` (or
  `scripts/compare-fork.mjs`, on the credential-free fork path) writes only
  after `visual.yml`'s `Compare` job rendered and reg-suit compared. The tier
  prune in `compare.mjs` runs before that compare and trims the synced
  `.reg/expected/`, not the report — CI-only for the same reason, since the
  baseline it trims is fetched from R2. The golden budget, the compare record,
  and the quarantine (G3 and G5, same section) read the same `out.json` and are
  CI-only for the same reason. Nothing local produces it.
- **Never a hook.** `visual-tests/scripts/run-tests.mjs` needs `npm run build`
  first (it installs and builds the tier's example apps) and starts
  `npm run serve -- --port=8082` from `examples/next/visual-tests/<framework>/demo`
  per framework; `playwright.config.ts` starts no server of its own (the
  cross-browser config does, on the same port). `changedPlaywrightSpecs` in
  `scripts/pre-push.mjs` (shared by `scripts/claude/stop.mjs`) matches
  `tests/e2e/` only, by design, so a changed visual spec is never run by
  pre-push or the Stop hook. A visual spec is proven by the pull request's
  `Visual / Compare` job — the `full` tier when the spec or its demo changed
  (`visual-full`), the `pr` tier otherwise. The local loop is
  `VISUAL_TIER=pr npm run build && VISUAL_TIER=pr npm run test` in
  `visual-tests/`, by hand, from one checkout at a time (`.ai/WORKTREES.md`).

`.github/scripts/__tests__/visual-decision-rule.test.mjs` pins this map to the
code, from both sides. The `SCOPES` regex in `scripts/lint-files.mjs` covers
`visual-tests/(src|tests)/`. `changedPlaywrightSpecs` in `scripts/pre-push.mjs`
keeps its `tests/e2e/` filter, and `scripts/claude/stop.mjs` imports it rather
than filtering on its own. Neither hook script names the visual package in a
form a runner would need (a `visual-tests/tests` path, a `visual-tests\/`
regex, a quoted `visual-tests` path), and every Playwright spawn in them runs
from `tests/`. So a hook that starts running visual specs — by widening the
filter, by adding a second runner beside it, or by spawning from
`visual-tests/` — fails that test naming this map.

### The tracked human exception (the manual-QA tickbox)

When automated coverage genuinely cannot judge a change (subtle UX, a visual
nuance no snapshot covers, a high-risk area — or a QA-owned pass such as an
RC adversarial sweep or a screen-reader check), tick **"MANUAL QA NEEDED"**
in the PR description (author or agent may tick it; the template carries the
line, and its wording is machine-read — keep it verbatim) and say in one line
what to check, and add the red **`Requires Manual QA`** label so the request
is visible in the PR list (applied by hand, like every other label here — the
`pr-creation` skill instructs it; it is a marker, never the trigger). The
Checks scope router
reads the box live and routes the Manual QA module only when ticked; its
`sign-off` job then waits on the **`manual-qa` environment approval**: a
designated reviewer (the environment's required-reviewers list — self-review
is allowed by decision, and an agent can request a check but never clear one) clicks
Approve on the workflow run, and GitHub records the approver as the
sign-off. While it waits, CI Gate cannot report, so the merge stays blocked
without any job going red; a rejection turns CI Gate red. Unticked PRs
*skip* the module — shown as skipped, never as a misleading green "passed",
with no runner spent. Approval is per run: a new push re-asks the reviewers.
Enforcement is decided per run too — the box is evaluated when the scope router
runs — so changing it afterwards needs a **"Re-run all jobs"** to re-decide, in
either direction. A box ticked after a green run therefore leaves the PR
mergeable until someone re-runs it; that is a known limitation, accepted in
exchange for having no labelling or re-running automation at all. The sign-off
job does fail closed: it asserts that an approval is actually recorded for the
run, so a missing or drifted `manual-qa` environment turns CI Gate red instead
of passing silently. This **adds** a recorded human pass; it
never replaces the presence gate or the test requirement. Do not use it to
dodge writing tests.

## 2. Creating or changing enforcement hooks (git + agent) — exact rules

- **Location.** Git hooks → `lefthook.yml` + `scripts/` (`pre-push.mjs`, `lint-staged.mjs`, `lint-files.mjs`). Agent hooks → `scripts/claude/` (`post-tool-use.mjs`, `stop.mjs`, `session.mjs`), wired in `.claude/settings.json`. Shared, pure classifiers and layout helpers → `.github/scripts/lib/` (`presence-gate.mjs`, `presence-warnings.mjs`, `test-weakening.mjs`, `lint-ratchet.mjs`, `repo-root.mjs`).
- **Must work in a linked worktree.** Agent-driven work runs in `git worktree` checkouts, so never derive the repo layout from git or the cwd: take the root from `repoRoot()` (`.github/scripts/lib/repo-root.mjs`) and per-checkout state from `gitDir(root)`. A hook exports `GIT_DIR`, and with it set `git rev-parse --show-toplevel` returns the *cwd*, not the work tree; in a worktree `<root>/.git` is a **file**, so writing under it fails with ENOTDIR. Strip `GIT_DIR`/`GIT_WORK_TREE` from the environment of any child you spawn with an explicit `cwd`.
- **Pure + tested.** Put the decision logic in a **pure function** in a lib and **unit-test it** (`scripts/__tests__/`, `.github/scripts/__tests__/`, run with `node --test`). **A hook change ships a test change** — this rule applies to the enforcement machinery too. A custom ESLint rule is machinery as well: it gets RuleTester coverage in `handsontable/.config/plugin/eslint/__tests__/*.test.mjs` (ESLint's `RuleTester` pointed at `node:test`'s `describe`/`it`), run by `npm run test:eslint-rules` in `handsontable/` (a `scripts/tasks.json` task) from CI's `Lint / core` job — **not** from the root `test:tooling` glob. That script backs the `Checks / tooling tests` job, which is checkout + Node only, so a test that imports `eslint` dies there with `ERR_MODULE_NOT_FOUND` and red-walls every PR; keep the root glob dependency-free. Name every test file in that task as a literal path, with **no glob**: `node --test` exits 1 (`Could not find`) only when nothing in the list matched *and* every pattern is literal — a glob anywhere, even next to an explicit path, turns a missing file into a green `tests 0`, and a second literal file that still exists masks a renamed first one the same way, so a rename would leave the step passing with nothing, or less, run (`handsontable/test/__tests__/eslintRulesTask.unit.js` pins the list in both directions — every file in the directory named, every named file present — and bans glob characters). A scorer smell signal — a determinism smell or a warning-tier structure smell — gets a `counterexamples/` fixture named after the smell (`evals/README.md`), and `evals/__tests__/` is in the root glob. A new test directory that is in neither script never runs anywhere.
- **A custom ESLint rule edit is live only while its hard link holds.** `eslint-plugin-handsontable` is a `file:` dependency, and pnpm materializes it under `node_modules/.pnpm/` as **hard links** to the source files (same inode, link count 2 — check with `stat`), not a symlink to the directory. An edit that writes the file **in place** is therefore live at once, with no reinstall. The trap is the write that replaces the inode: an editor's save-then-rename (atomic save), `sed -i`, a branch switch or `git checkout` that rewrites the file, a fresh worktree, and always a **brand-new rule file**, which the store has never seen. After any of those, every lint run — the hooks, `npm run lint`, a `--format json` debt count — executes the rule as it was at the last install, while the RuleTester tests (which import the source file) already pass. `pnpm install --frozen-lockfile --offline` (under a minute) relinks it; verify with `stat` (same inode) or `diff` against the store copy before trusting a lint result that disagrees with the tests.
- **Must not false-block.** Skip config/parse gaps (ESLint exit 2), record only **repo-relative, in-repo** paths (never scratchpad/out-of-repo), tolerate a missing base ref. In CI, a blocking diff gate takes its base from the merge-base with the base branch's **live tip** (`origin/<base.ref>`, fetched in the job), never from the payload's frozen `base.sha` — see the ratchet's *Which base* above. A hook that fires on a false positive gets disabled — that is worse than no hook.
- **Must stay fast.** No bundle build in the pre-push or agent hooks; run only the **changed scope**. The one build step they pay today is `build:styles`, which `npm run test:unit` runs before Jest, once per touched unit file. Heavy/full-suite work is CI's job.
- **Bound what you feed the agent.** An agent hook's failure message is a conversation message, so its cost is re-paid on every later request in the session — never paste a raw run or lint report into it. Pass it through `condenseTestOutput()` (`scripts/pre-push.mjs`): noise stripped, repeats collapsed, the excerpt anchored at the failing test so the diagnosis survives, capped at 120 lines / 8 KB. The caps are structural, not filter-dependent — filter-proof input still condenses. A hook writing to a **terminal** (pre-push) keeps printing in full up to `TERMINAL_OUTPUT_LIMIT`.
- **Know who reads your stderr.** Claude Code forwards a hook's stderr to the agent only on **exit 2**. A non-blocking leg's note lands in the debug log unless a later leg in the same run blocks, so treat those notes as best-effort and never make the flow depend on the agent reading one.
- **Floor for everyone.** The git hooks must work without Claude Code; the agent hooks are additive, never the only line of defense.

## 3. Creating or updating skills — exact rules

- **Location.** `.claude/skills/<name>/SKILL.md` (committed). **Never** in the gitignored `quality/` scaffold, and **no committed artifact may reference `quality/`.**
- **Lean entry + progressive disclosure.** `SKILL.md` is a short dispatcher; put detail in `references/*.md` loaded on demand. Frontmatter `name` + a `description` that states exactly *when* to use it.
- **Sync to Cursor.** Run `node scripts/sync-skills-to-cursor.mjs` after editing (mirrors to `.cursor/rules/*.mdc`); keep the skill's `GLOB_MAP` entry.
- **Skill vs rule.** A mechanical, always-true constraint → an **ESLint rule / gate** (enforced). A judgment-based workflow → a **skill** (guidance). Prefer enforcement for anything mechanical.

---

The planning scaffold in `quality/` is ephemeral; every durable rule above is baked
into the committed repo (this file, `AGENTS.md`, `handsontable/.ai/`, `.claude/skills/`,
`.config/plugin/eslint/`, the hooks) so enforcement survives once `quality/` is gone.
