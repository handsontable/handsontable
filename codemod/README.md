# @handsontable/codemod

A migration CLI for Handsontable DataGrid. It applies the mechanical part of an upgrade to your project, and it
reports everything it cannot do for you. The package is private and not published yet.

## What it does

The tool reads the files of your project, finds the places a Handsontable upgrade changes, and handles each one in
one of two ways:

- **Rewrite.** When the change is certain, the tool edits the file. It renames an option, moves an import, or raises
  a version range in `package.json`.
- **Report.** When the change needs a decision, the tool leaves the code alone. It adds a line to the report, and in
  some cases a `TODO(handsontable-codemod <rule id>)` comment next to the code. The report tells two kinds of work
  apart. A **manual step** is code that stops working, throws, is removed, or is deprecated: you must change it. A spot
  **to review** is code whose behavior changed in the new version: it may already be right, so you look at it and
  change it only if it needs it.

The tool never guesses. It has no type information, so a spot it cannot confirm is reported, not rewritten. A
JavaScript file needs a Handsontable import or global before the tool edits it. The one exception is a file that names
a `--ht-` CSS variable, which counts as Handsontable usage for the CSS variable rules (see "How confidence works").

### What it does not do

- It never inserts a sanitizer. Handsontable 18.0 stopped sanitizing HTML. The tool reports the grids that pass
  markup to a surface that used to be sanitized, and you choose the sanitizer.
- It never inserts or invents a license key. It reports a grid that sets none.
- It does not rewrite templates or inline scripts. Vue, Angular, and HTML templates are read-only for the tool. It
  reports the `<hot-table>` and `<hot-column>` attributes that set an option a rule targets, and the inline
  `<script>` elements of an HTML page that use Handsontable, because it reads no JavaScript inside a page.
- It does not convert Numbro.js patterns or Moment.js date formats. It reports each `numericFormat.pattern`,
  `dateFormat`, and `timeFormat` that no longer works, because the replacement depends on what the pattern meant. For
  a common pattern or format, the report suggests the replacement (see "Suggested code" under "Output").
- It does not format code. A rewritten one-line object or JSX element can print on more lines than before (see
  "Limitations"). Run your formatter afterwards.

### What it does on your machine

This is the list for a security review. Each line holds in the code of this package.

- It makes no network request and sends no telemetry. The package imports no network module, and it has no code that
  contacts a host.
- The only program it starts is `git`, found in the directories of `PATH`, never in the directory you run the tool in or
  below it, and never in a `node_modules` directory. It runs `git rev-parse`, `git ls-files`,
  `git status`, and `git check-ignore` to list the files and to check for uncommitted changes. It runs them with
  `--no-optional-locks`, so `git status` does not refresh the index: it writes nothing under `.git`, and the
  `post-index-change` hook of your repository does not run. It turns `core.fsmonitor` and the pager off. Git itself still
  applies the clean filters that your repository configures, as for any git command there, so run the tool only in a
  repository you trust: see "Limitations". Without git, and with no `.git` entry at or above the directory, it reads the
  files by walking the directory and warns before it writes. With a `.git` entry and no git, it refuses to write unless you
  pass `--allow-dirty`.
- It writes only the files it migrates, which are under the paths you pass, and the `--report` file you name, which can
  be outside the project. Each write, the report included, goes through a temporary file next to the target and a rename. `--dry-run` changes no project file and prints the diff;
  it still writes the `--report` file when you ask for one. Without `--allow-dirty`, it refuses to write into a git tree
  that has uncommitted changes.
- It reads the files under the paths you pass, and, to find versions and dependencies, the `package.json` files above
  them up to the directory you run it in, the Browserslist files (`.browserslistrc` and `browserslist`) and the `pnpm-workspace.yaml` that apply to them, and
  `node_modules/handsontable/package.json` or `node_modules/handsontable-pro/package.json`.
- It parses your files as text. It never runs them, never loads them as modules, and never evaluates code from your
  project. The rules are data files in the package (`versions/<version>/manifest.json` and its `rules/*.json` files). The
  only modules it loads are the `custom/*.mjs` files that ship with the package.
- It installs no lifecycle script: the `package.json` has no `preinstall`, `install`, `postinstall`, or `prepare` script.
  Its five runtime dependencies are pinned to exact versions: `@vue/compiler-sfc` 3.5.43, `diff` 9.0.0, `jscodeshift`
  17.4.0, `postcss` 8.5.23, and `postcss-scss` 4.0.9.

## Requirements

- Node.js 20 or later.
- A clean git tree. The tool refuses to run when `git status` shows uncommitted changes, so the migration is one
  clean diff that you can review and revert. Untracked files count, whatever `status.showUntrackedFiles` says in your
  git configuration. A tracked file under the directory that is flagged `assume-unchanged` or `skip-worktree` also
  stops the run, because `git status` never shows an edit to it. Pass `--allow-dirty` to run anyway. An untracked file at the path of
  `--report` does not count, so a report from the previous run does not block the next one. Keep the report out
  of the tree, or delete it when you are done. A directory outside a git repository has no such check, and the tool
  warns before it writes there.

## Run it

Run the tool from the root of your project, and review the diff before you commit it.

```bash
# See what would change. Nothing is written.
handsontable-codemod migrate --from 17.1 --to 18.1 --dry-run

# Apply it, and keep the full report in a file.
handsontable-codemod migrate --from 17.1 --to 18.1 --report migration-report.md
```

`--from` is optional. For each path you name, the tool reads the installed version from the nearest
`node_modules/handsontable`, then the range of `handsontable` in the nearest `package.json`, searching from the
path up to the current directory and no further: a `node_modules` in a directory above the project is not read. When
both name a version and the range does not allow the installed one (`^17.1.0` against an installed 18.0.2), the project
is between two versions, and the tool asks for `--from` instead of picking one. Of a range with several alternatives
(`^18 || ^17`) it takes the lowest, and a range with no lower end (`<18.0.0`, `*`, `latest`) names no version, so it
asks for `--from`. Paths that resolve to different versions need `--from`. At a monorepo root where no
`package.json` names `handsontable`, the tool reads the ranges of the packages below it: when they agree it uses that
version and names the files, and when they differ it asks for `--from` and lists the packages. A spec that points at
a source is not a version: `file:`, `link:`, `workspace:`, `portal:`, a git or `github:` spec, a URL, a path, and
`catalog:` are skipped, so the digits in a file name never count. When no package names a version, the tool asks for
`--from`. An `npm:handsontable@^17.1.0` alias still counts. A project on `handsontable-pro` works the same way, with that
name: the nearest `package.json` that declares either package says which one to read, and one that declares both on
different major versions needs `--from`. `--to` defaults to the newest released migration, or to the newest draft that has rules with `--include-draft`.

### Which versions it covers

The tool migrates a project that is on Handsontable 6 or later, or on Handsontable Pro 6 (see "Supported migrations"). A
project on an older version stops with exit code 2 and a message that says so: no migration guide covers those versions.
Upgrade to 6.2 first. To run the covered migrations anyway, pass `--allow-uncovered`: the report then starts with a note
about the versions the tool does not cover.

`--to` above the newest migration the tool knows (`--to 21`, `--to 19.2`) is not an error when a migration is left to
run. The tool migrates up to the newest one, prints "No migration for 21 is known. Migrated up to 19.0.0.", and puts the
same line at the top of the report, with exit code 0. When none is left (`--from 19.0 --to 19.1`, a project that is on the
newest migration already), the run is a "Nothing to migrate" refusal with exit code 2, as it is for any `--to` that no
migration lies below. A job that passes a `--to` it never reaches gets 0 from an older project and 2 from a current one. The `handsontable` ranges in `package.json` go to that newest known version, never beyond it. When the
line `--to` names holds only a draft migration and you did not pass `--include-draft`, the line says so instead
("20 is a draft migration (20.0.0) and was skipped. The run stops at 19.0.0."). A draft with no rules changes and
reports nothing, so a run never ends at it: with `--include-draft` and no `--to` the run goes up to the newest migration
that has rules, the report and the JSON `to` say that version, and "Nothing to migrate" lists such a draft as
`(draft, no rules yet)`. Only an explicit `--to <version> --include-draft` selects it, and the run says that it has no
rules. A `--only` pattern that names a rule of a draft migration with rules, without the flag, is a
usage error that names the draft and `--include-draft`.

### Install from the repository

The package is not on npm yet. Run it from the repository with pnpm, which installs the `codemod` directory of a
branch on its own. Replace `<branch>` with the branch name. Both forms were checked with pnpm 10.33.

```bash
# Run once without installing
pnpm dlx "github:handsontable/handsontable#<branch>&path:/codemod" migrate --from 17.1 --dry-run

# Or add it to a project
pnpm add -D "github:handsontable/handsontable#<branch>&path:/codemod"
pnpm exec handsontable-codemod migrate --from 17.1 --dry-run
```

npm cannot install the package from the repository. `npm install "github:handsontable/handsontable#<branch>::path:codemod"`
prepares the repository root first and stops at the pnpm `catalog:` protocol (checked with npm 12.2). With npm, use a
tarball: run `npm pack` in the `codemod` directory of a clone, then install the file it prints.

```bash
npx --package ./handsontable-codemod-0.1.0.tgz handsontable-codemod migrate --from 17.1 --dry-run
```

A local clone also works:

```bash
git clone https://github.com/handsontable/handsontable.git
pnpm install --dir handsontable
node handsontable/codemod/bin/handsontable-codemod.mjs migrate --from 17.1 --dry-run
```

## Command reference

```bash
handsontable-codemod migrate [paths...] [options]
```

`paths` are files or directories, relative to the current directory. The default is the current directory. The tool
skips `node_modules`, `dist`, `build`, `coverage`, `.git`, minified files, and `.d.ts` files. A file you name on the
command line skips the generated-output filter, but not the other rules: a file below `node_modules`, and a file git
ignores, is left alone when you name it, as it is when you name its directory, and the "No files to migrate." note says
why.

Inside a git repository the tool reads the files git lists: tracked files, and untracked files that git does not
ignore. "Ignored" is what git says, so the `.gitignore` files above the project, `.git/info/exclude`, and your global
ignore file count, and the tool agrees with `git status` about which files exist. A submodule or an embedded
repository is listed under "Skipped files" with the advice to run the tool inside it. A project directory that an
outer repository ignores gets no file from git, so the tool walks it instead, says so, and warns that `git diff` will
not show the changes. Outside git the tool walks the directory and also skips every directory that starts with a dot
(`.next`, `.nuxt`, `.output`, `.svelte-kit`, `.angular`, `.cache`, `.turbo`, `.vercel`, `.storybook`) and `out`,
`storybook-static`, `bower_components`, `jspm_packages`, and `_site`, because without ignore rules it cannot tell build
output from source. A skipped directory that holds files the tool would read is listed under "Skipped files" with the
command that includes it (`migrate .storybook`). A directory it cannot read (permission denied) is skipped with
everything below it and listed there with the error code, and the walk goes on, so one locked directory does not stop
the run. The directory the run starts from (a path argument, or the project directory) is different: when it cannot be
read there is nothing to migrate, and the tool exits with code 2 and a sentence that names the path and the reason. A path argument is read in the letter case the file system stores.

A run that finds no file to read is not an error (exit code 0, so a loop over packages goes on), and it does not look
like a run that found nothing to change: the tool prints "No files to migrate." with the reason on standard error and
at the top of the report.

| Flag | Meaning |
|---|---|
| `--from <version>` | Version your project is on: `17`, `17.1`, or `18.0.0`. A partial version means any version of that line. Detected for each path argument from the nearest `node_modules/handsontable` (or `handsontable-pro`), then the nearest `package.json` range, up to the current directory, when omitted. Paths that differ need `--from`. |
| `--to <version>` | Version to migrate to. A partial version means the highest known release of that line. Defaults to the newest released migration, or to the newest draft that has rules with `--include-draft`. |
| `--dry-run` | Print a unified diff and write no project files. The git check does not apply. A file named by `--report` is still written, because you asked for it. |
| `--allow-dirty` | Run even when the git tree has uncommitted changes. |
| `--report <file>` | Also write the full report to `<file>` as a Markdown checklist. The path can be inside or outside the project, and an empty value is a usage error. The git check ignores an untracked file at this path and no other. File names, source lines, and the tags the tool names (`<style lang="less">`) are written as code, so they render as text. |
| `--only <ruleId>` | Run only this rule. Repeat the flag for several rules. A trailing `*` matches a prefix, for example `--only "18.0.0/type-*"`. |
| `--list` | List the rules in the version range and exit. `rewrite` rules edit code, `report` rules only report. |
| `--json` | Print one JSON document on standard output and nothing else: no diff, no summary, no `Next:` lines. It works with a run, `--dry-run`, `--list`, and `--report`, and for a usage error or a refusal. The exit codes do not change. See "JSON output". |
| `--fail-on-manual` | Exit with code 3 when the run leaves at least one manual step. A spot to review and a warning never cause it. Without the flag the exit codes are the ones in "Exit codes". See "Exit codes". |
| `--aggressive` | Also rewrite settings objects found with medium confidence. |
| `--no-todo` | Leave no `TODO(handsontable-codemod ...)` comments in the code, not for a manual step and not where an option was deleted. The report is then the only record of the manual steps. |
| `--include-draft` | Run migrations that are still drafts. Without `--to`, the run goes up to the newest draft that has rules. |
| `--allow-uncovered` | Run although the project is older than the oldest version the tool migrates from (see "Which versions it covers"). The report starts with a note that says so. |
| `--max-file-size <bytes>` | Skip files larger than this and list them under "Skipped files". The default is 1048576 (1 MB). |
| `--version` | Print the version of the tool. |
| `-h`, `--help` | Show the help. |

A migration for version `v` runs when `from < v <= to`. `--from 17` means any 17.x, so it runs every migration from
18.0 on.

### Exit codes

| Code | Meaning |
|---|---|
| 0 | Done. A run that finds no file to read is also 0, with "No files to migrate." and the reason. |
| 1 | A file could not be read, parsed, transformed, or written, or the report file could not be written. The other files are still migrated. |
| 2 | Usage error or refusal: unknown flag or command, an empty flag value, dirty git tree, no version to start from, nothing to migrate, unknown rule id, a `--report` path that cannot be written. |
| 3 | Only with `--fail-on-manual`: the run finished, no file failed, and at least one manual step is left. |
| 130 | Stopped with Ctrl-C (SIGINT). See "Stopping a run". |

Without `--fail-on-manual` the code is never 3, and a run that leaves manual steps exits with 0. With it, the codes
rank as follows: 2 and 130 end the run before the check, and 1 (a file that could not be read, parsed, transformed, or
written, or a report file that could not be written) wins over 3. Only a run that would exit with 0 can exit with 3. A
dry run counts, so a CI job can ask the question without writing a file. A manual step is an entry the report lists
under a rule and not under "To review", and it counts once whether or not it has a marker in the code. A spot to review,
a warning, and a note that holds for the whole run (a "Read once" note) never cause code 3. `--list` does not run a migration, so the flag
has no effect on it.

### Stopping a run

Press Ctrl-C once to stop a run. The tool finishes the file it is on, so no file is left half written, starts no other
file, skips the `package.json` pass, and prints one line on standard error: how many files it had written and how to
undo them. In a git repository that was clean when the run started, run `git checkout -- .` to restore them. After
`--allow-dirty` that command would also discard your own changes, so the line says to review the files with `git diff`
instead, and outside git it says to restore the files from a backup. A dry run writes nothing. The run prints no
report, because it would describe only a part of the project. Press Ctrl-C again to end the process at once.

A reader of standard output that closes early (`migrate --dry-run | head -1`) is not an error: the tool stops writing
output, finishes the run, and exits with the code of the run.

### Output

The console report groups the entries by rule, ordered by version and then by rule id. A message that several
locations share is printed once, and the locations follow it. Each rule lists up to 10 locations as `file:line`, then
the number of the others. A rule that matched many times in one file lists every line number in its one entry. Notes
about the run itself, such as a `--to` above every known migration, come first. The rules that need a manual step come
first, and then the group "To review", which opens with the line "The behavior changed at these spots, and your code
may already be right." and lists the rules whose entries you look at and may leave as they are. Three more sections follow
the rules:

- **Read once.** A note that holds for every file, such as "CellValue is now `unknown`", appears one time with the
  files it applies to, not once per file. The note of a type rename that changes the shape of the type is one of them.
  It says what the rename changed and the rename is applied, so it is a note and not a spot to review: it is counted
  apart (`1 note to read once` in the summary line), a `Next:` line points at it, and it never causes code 3.
- **Skipped files.** Files and blocks the tool did not analyze: Less, Stylus, Sass, and PostCSS (`.pcss`, `.postcss`)
  files, Svelte, Astro, and MDX files, Vue `<style>` blocks in those languages or with `src=`, HTML pages with inline
  scripts that use Handsontable, files that are not valid UTF-8 (the tool reads and writes UTF-8 only, so it leaves
  such a file as it is), files above `--max-file-size`, and files with a line of more than 20,000 characters (a minified
  or generated file costs a full parse and is no source to migrate; a `package.json` is exempt). Check them by hand.
- **Changes with no rule.** The changes of the migration guides in the range that no rule covers (a behavior change that
  no pattern in your code marks, a change the TypeScript compiler reports, a changed default, a deprecation, a bug fix).
  The console prints one line that counts them per version, above the summary line. The `--report` file lists each
  one in its last section, by the heading of its guide section, with the guide link, the kind of change, and the reason
  the tool has no rule for it. A run with `--only` leaves both out, because they belong to no rule it chose; `--json`
  still lists them.

A rule that only reports can carry an example: the code before the change and the code after it, taken from the
migration guide. Both renderers print it once per rule, below the guide link, and not once per location, so a rule that
matched a hundred times shows it once. The console indents it under "Example:", with "Before:" and "After:" labels
(a rule with only a target shape has just "After:"). The Markdown report writes each part as a fenced code block, with
a fence longer than any run of backticks in the code. The example shows the shape to aim for and is never a rewrite of
your code. It holds no sanitizer call, no license key, and no change to a Browserslist target. The `--list` output
does not print it.

**Suggested code.** For a few rules, the report also computes the replacement from the value at each spot it found: a
suggestion. It is printed under the location, labeled `Suggested:` (`Suggested for line N:` in an entry that stands for
several lines; lines with the same code share one, labeled `Suggested for lines 3, 9-11:`), and the Markdown report
writes it as a fenced block inside the list item. A suggestion is never written
into your file, and the TODO comment does not carry it: copy it, check it, and delete the old code yourself. A spot
gets one only when the tool reads its value with certainty, so a spot without one still needs the manual step. These
rules suggest code in the 18.0 migration:

- `18.0.0/numbro-pattern`: the `numericFormat` options for `Intl.NumberFormat`, from a pattern built of `0`, `0,0`,
  fixed (`.00`) or optional (`.[00]`) decimals, `%`, and `$` before or after the number. A pattern with no decimals
  gives `maximumFractionDigits: 20`, because Numbro did not round it. The currency of `$` is the one Numbro 2.5 showed
  for the culture: `culture` next to the pattern, the `locale` of the column that `18.0.0/numeric-format-culture` moved
  it to in the same run, or `en-US` when neither is set. A `locale` that the code had before says nothing about 17.x,
  where Numbro ignored it, so only an `en-US` one counts, and a second run, which finds the moved `locale` in the code,
  suggests no currency. A culture Numbro did not ship, one whose Numbro currency is not the currency of its region
  (`es-CO`, `fr-CA`, `ko-KR`, `es-SV`), a culture next to a different `locale` (or next to an equal one, which the move
  drops, so the run sees only a `locale` the code had), a culture that is no locale tag (`de_DE`), and a culture the
  tool cannot read get none, and so does a `numericFormat` object with a spread, a computed key, or a getter (it may set
  the culture), or a column with one when the code reads the column (a currency, a culture to move). When the culture is
  still inside `numericFormat`, the suggestion also sets `locale`. Abbreviations (`a`), ordinals (`o`), bytes (`b`),
  signs, parentheses, and times get none. The suggestion always sets `useGrouping` (`true` groups a four-digit number,
  as Numbro did, where some locales do not by default), and a pattern with decimals also sets `roundingMode: 'halfCeil'`
  and `signDisplay: 'negative'`, because Numbro rounded a negative tie toward zero (-1.005 as `-1.00`) and showed no sign
  on a number that rounds to zero. Compared with Numbro 2.5.0 on 20,000 random values, a decimal pattern then shows the
  same digits for each value; a percent pattern differs on a few ties that Numbro read after a floating-point
  multiplication (-0.3905 as `-39.1%`, where `Intl.NumberFormat` gives `-39.0%`). The spaces around `%` and the currency
  sign, the side of the sign, and the minus sign follow the locale, as everywhere in `Intl.NumberFormat`.
- `18.0.0/moment-date-format`: the `dateFormat` options for `Intl.DateTimeFormat`, for a format whose order and separators
  a known locale writes (`DD/MM/YYYY` is `en-GB`, `MM/DD/YYYY` is `en-US`, `DD.MM.YYYY` is `de-DE`, `YYYY-MM-DD` is
  `sv-SE`, plus their short-year and unpadded forms, `MMM D, YYYY`, `MMMM D, YYYY`, `D MMMM YYYY`, and the same with
  the weekday in front). The suggestion sets `locale` when the column has none, and says which locale writes the format
  when the column has another. Any other format gets none, because `Intl.DateTimeFormat` takes the order and the
  separators from the locale and not from the options. `L` and `LL` get none: they follow the global locale of Moment.
- `18.0.0/moment-time-format`: the `timeFormat` options for `HH:mm`, `HH:mm:ss`, and the 12-hour forms `h:mm`,
  `h:mm:ss`, `hh:mm`, and `hh:mm:ss` with `A` or `a`. The suggestion names no locale, and the locale spells the day
  period (`PM` in `en-US`, also for `a`, which showed `pm`: the suggestion says so in a comment). A date format in a
  column with a spread, a computed key, or a getter gets none, because it may set the `locale`. Fractions of a second get
  none, because their separator follows the locale.
- `18.0.0/css-wrapper-border-width` and `18.0.0/theme-token-wrapper-border-width`: the `box-shadow` rule that draws the
  border, built from the width and the color the rule or the theme sets (`var(--ht-border-color)`, the 17.x default,
  when no color is set). Only a selector that ends in one theme class gets one (`.ht-theme-main`, also below an
  ancestor: `.app .ht-theme-main`), with `.ht-root-wrapper` joined to the class. Every 17.x theme set the width to
  `0px` on its class, which sat on the root wrapper, so a value set on `:root`, `html`, or another ancestor never drew
  a border, and gets none; so does `.handsontable` and a theme class with another class. A width that is not one length
  (`thin`, `var(--a) var(--b)`, a light and dark pair), a width of zero, a nested rule, a rule inside an at-rule, a rule
  with no color of its own in a file where another rule (or another `<style>` block) sets the color, a rule whose
  selector, or one selector of its list, another rule repeats with another width or color (or a `<style>` block of a
  file whose other blocks set them: the tool does not read their selectors), a scoped stylesheet (a Vue
  `<style scoped>` or `module`, an Angular component stylesheet), a CSS Modules stylesheet (`*.module.css`,
  `*.module.scss`, which rename the class), a `tokens` object with a spread, a computed key, or a getter, and a theme
  whose name is not a string the tool can read get none. The entry of the color rule gets none: the width entry of the
  same rule carries it.

The code fits the place of the spot: the keys of an object literal (with a trailing comma, so it pastes between other
keys), the attributes of a JSX element (`locale="de-DE"` and `numericFormat={{ ... }}`), or, for a `NumericFormatOptions`
object that is not the value of `numericFormat`, the object itself with a comment that says where to set `locale`. Each
date or time suggestion starts with a comment on the data format that the 18.0 cell types read. The report names a
suggestion by its line, so the spots of one line get one only when their code is the same.

A package whose `handsontable` range is below `--from` is not raised, because the steps from its own version were not
selected. The tool warns once for that `package.json` (also on standard error, with exit code 0) and names the `--from`
to use on the package. Source files under it still get the selected rules.

The last line sums up the run: files changed, rewrites applied, manual steps, spots to review, warnings, and, when there
are any, the notes to read once. The file
from `--report` has a title with the versions and the date, then the same line, every location, one checkbox per entry,
and a link to the migration guide section of each rule. The entries to review are in their own section, "To review",
after the manual steps. The report file and the `TODO(handsontable-codemod <rule>)` markers in the code do not tell the
two kinds of work apart: the marker of a spot to review reads like any other, and the report says which kind it is. The tool refuses a `--report` path that is a symbolic link or sits below
one inside the project directory, one that is spelled outside the project and reaches it through a link, a file git
tracks, a file it migrates (found by what the file system says, so another letter case or a hard link
does not get past the check), an existing file of a type the tool migrates, a path inside a `.git` directory, a
directory, an existing file you cannot write, an existing file whose first line is not the report title
(`# Handsontable migration report`, so the file of a previous run is replaced and any other file is not, inside the
project or outside it), or a file in a directory that does not exist or cannot be written. A link on the part of the path outside the
project directory does not matter (`/tmp` is a link on macOS), and a refusal names the link as you typed it. It checks
the path before it changes any file.
Every character of the Unicode categories Cc, Cf, Zl, and Zp (the controls, the invisible format characters such as the
zero width space, the direction marks and overrides, and the byte order mark, and the line and paragraph separators
`U+2028` and `U+2029`) that a file name, a path you typed, or a source line holds is printed as an escape that cannot do
anything: `\x1b` below `U+0100`, `\u202e` above it, `\u{e0041}` above `U+FFFF`. It holds in the console, the report file, the diff, the
error messages, and every string of the JSON document (a name in a diff header keeps the quoting of git, which `git apply`
reads), so a project cannot rewrite your terminal. A line feed, a tab, and a CRLF pair stay in a diff and in a message
that runs over several lines, and not in a name. The tool hides a credential in the URL of a dependency spec as far as it can tell one from the rest of the address.
The user information after a scheme (`https://user:TOKEN@host`) is shown as `https://***@host`, and the value of a query
or fragment parameter whose name holds `token`, `key`, `secret`, `pass`, `auth`, `sig`, or `pwd` is shown as `***`
(`?npm_token=`, `?accesskey=`, `#api-key=`). That holds in the console, the report file, standard error, and the `--json`
document. In the `--dry-run` diff of a `package.json`, every string value that is a URL or a repository address (a dependency
spec, but also `homepage` or `repository.url`) is shown as `***`, because a secret in the path (`https://host/SECRET/x.tgz`) looks like any other path. A
message about a Handsontable package that installs from such a URL names the spec as you wrote it, with the two rules
above applied, so keep credentials out of the path. A diff line in which the tool hid something, or that holds one of the
characters above, is for reading, not for `git apply`. A rewrite is checked. A manual step is not. After the run the tool says how many manual steps have a marker in the code
and how many are in the report only. On a terminal, a long run prints a progress line to the
standard error stream every two seconds.

### JSON output

`--json` makes standard output one JSON document, indented with two spaces, with one line break at the end, and nothing
else: no diff, no summary, no `Next:` line. Everything meant for a person that goes to standard error without the flag
(the notes, the warnings, the error text, the "Report written" line) stays there. The exit codes do not change.

The flag works with a run, with `--dry-run`, with `--list`, and with `--report <file>` (the Markdown file is still
written). A usage error or a refusal prints a document too, with the `error` and the `exitCode`, and with every other
field empty, so a reader can always look up `counts`. The tool reads `--json` from the raw arguments, so a mistake that
stops it before it has read the other flags (an unknown flag, a flag with no value, a missing command) still gets a
document. The word `--json` counts, in any position before `--`, and so does `--list`, so a mistake in a `--list` command gets the document of `--list`. A flag that takes no value refuses one, and the person who typed `--json=1` or `--list=true` still gets the document: it is a usage error that says `--json` takes no value, with exit code 2. `--help` and
`--version` print their own text and ignore the flag. A string in the document is safe to print: the user information
of a URL is hidden and every character the paragraph above lists is written as an escape, as in every other output of the tool. A file name or a path you typed is spelled the same way in the console, the report, the error text, and every field of the document that holds one, so a line break in it reads `\x0a`, a tab `\x09`, a bidirectional override `\u202e`, and a line separator `\u2028`.
A file the run could not write prints its warning and `N files could not be written` on standard error and exits with 1, and the `error` field says so, as for a file it could not read. A crash that comes after files were written still prints a document, with the files written and the message.

A run (`mode: "run"`) prints these fields. A field never changes its meaning inside `schemaVersion` 1, and a new field
is not a new version.

| Field | Meaning |
|---|---|
| `schemaVersion` | `1`. |
| `tool` | `{ name, version }` of the codemod. |
| `mode` | `"run"`. |
| `from`, `to` | The version the run started from, and the newest version it migrated to. `null` when the run did not get that far. |
| `dryRun` | `true` when the run wrote no project file. |
| `exitCode` | The exit code of the command, `--fail-on-manual` included. |
| `interrupted` | `true` when Ctrl-C stopped the run. The entries then describe a part of the project. |
| `counts` | `changed`, `manual`, `review`, and `warning`: the number of entries of each severity, as the summary line counts them (a skipped file is a warning). `notes`: the notes for the whole run (`scope: "run"`), each counted once and in none of the other numbers. `marked` and `markedReview`: how many manual entries and how many entries to review have a marker in the code (in a dry run, a marker that the diff shows). A `changed` entry with `marker: true` (a deleted option) is in neither count. `filesChanged`: the number of files the run changed, or would change. |
| `changedFiles` | The files the run changed, or would change, relative to the project, with forward slashes, sorted. |
| `entries` | Every report entry, ordered by rule, file, and line. Fields: `ruleId`; `severity` (`changed`, `manual`, `review`, or `warning`); `file` (`null` for a note for the whole run); `line` (`null` when the entry has none); `lines` (every line of an entry that stands for several matches, else `[]`); `line` and `lines` are lines of the file as it was before the run, the lines of the console and the `--report` file too. `lineAfter` and `linesAfter`: the same spots in the file as the run wrote it, or as a dry run would write it, below the TODO comments and the reprinted code above them. A line the run rewrote maps to a line of code of the new block, never to a blank line, a comment line, or a TODO comment, in the order of the block (lines with words in common pair first); a line the run deleted maps to the code after it. They equal `line` and `lines` in a file the run left alone, and are `null` and `[]` for an entry with no line, for a note for the whole run, and for a file the run changed too much to compare line by line; `message`; `guideUrl` (`null` when the rule has no guide link); `marker` (`true` when the code has, or after this run would have, a `TODO(handsontable-codemod ...)` comment for the entry, also a `changed` entry of a deleted option, whose comment says `Deleted <option> here.`). `example` (`{ before, after }`, two strings that may hold line breaks, present only when the rule of the entry has an example; `before` is left out when the example shows only the target shape). Every entry of the rule carries the same `example`. `suggestions` (a list of `{ line, code }`, present only when the tool computed code for the spot: `line` is the line of the file the code is for, `null` for a spot the tool cannot place on a line, and `code` the suggested code, which may hold line breaks, always `\n`; see "Suggested code"). A note for the whole run has `scope: "run"` and `files`, the files it applies to. Its `severity` is the one its rule gives (`review` for a type rename), and `counts` counts it in `notes` whatever the severity, never in `review`. |
| `notAutomated` | The changes of the guides in the range that no rule covers: `version`, `guide` (the anchor, or `null`), `title` (for a change with no section, else `null`), `heading` (the text of the guide heading of `guide`, else `null`), `partial` (`true` when a rule covers part of the section and the entry lists the rest), `guideUrl`, `kind`, `reason`. `kind` is one of `behavior` (a behavior change that no pattern in your code marks), `compiler` (the TypeScript compiler reports it), `default` (a default value changed), `deprecation` (it still works in that version), and `not-breaking` (a bug fix, or a new way that is a choice), so a script can skip or group the entries without reading `reason`. |
| `skipped` | The files the run did not analyze: `file` and `reason`. They are warnings in `entries` too. |
| `notes` | The notes about the run, the same lines the tool prints on standard error. |
| `changes` | With `--dry-run`: `{ file, diff }` for each changed file, the unified diff as text. Empty otherwise. |
| `error` | The message of the refusal or the error, or `null`. A run that exits with 1 because files could not be read, parsed, transformed, or written says how many, in this field. A crash after files were written has the message of what was thrown, and `changedFiles` lists what was written. |

`--list --json` (`mode: "list"`) prints `schemaVersion`, `tool`, `mode`, `from`, `to`, `exitCode`, `notes`, `error`, and
`notAutomated` as above, and:

| Field | Meaning |
|---|---|
| `rules` | One object per rule in the range, in run order: `id`, `version`, `kind`, `action` (`"rewrite"` or `"report"`), `severity` (the class of what a report rule produces, `"manual"` or `"review"`, and `null` for a rule that rewrites), `guideUrl`, and `implemented` (`false` for a kind with no transform). |
| `counts` | `rules` (all), `rewrite`, `report`, `notImplemented`, and `notAutomated`, the numbers of the last line of `--list`. |

## Supported migrations

Each migration follows one page of the Handsontable migration guide, and each rule links to its section.

| Migration | Rules | Rewrite | Report |
|---|---|---|---|
| 6.x to 7.0 | 12 | 3 | 9 |
| 7.x to 8.0 | 34 | 1 | 33 |
| 8.x to 9.0 | 16 | 1 | 15 |
| 9.x to 10.0 | 5 | 1 | 4 |
| 10.x to 11.0 | 24 | 1 | 23 |
| 11.x to 12.0 | 8 | 1 | 7 |
| 12.x to 13.0 | 10 | 4 | 6 |
| 13.x to 14.0 | 6 | 1 | 5 |
| 14.x to 15.0 | 11 | 1 | 10 |
| 15.x to 16.0 | 17 | 7 | 10 |
| 16.0 to 16.1 | 5 | 1 | 4 |
| 16.1 to 17.0 | 55 | 2 | 53 |
| 17.x to 18.0 | 106 | 41 | 65 |
| 18.0 to 18.1 | 8 | 1 | 7 |
| 18.1 to 19.0 | 45 | 8 | 37 |

`npm run test --prefix codemod` fails when these numbers differ from the output of `--list`. A rule is a `rewrite`
rule when its manifest entry says `safe: true`, and a `report` rule otherwise.

| Rule kind | Rewrite | Report | What it covers |
|---|---|---|---|
| `packageRename` | 1 | 0 | A package that got a new name: `handsontable-pro` and its wrappers. The tool changes the module name in imports, `require()`, and stylesheet imports, and reports every other string and page that names it. In text with spaces it reports a path or a version, not a sentence about the package. |
| `importSource` | 3 | 0 | Named imports that moved to another entry point, such as `handsontable/common`. |
| `exportRename` | 15 | 0 | Type names that changed. A rename to a type of another shape is applied, and its rule reports one note that says what changed in the shape. |
| `namespaceType` | 15 | 46 | `Handsontable.X` types that became named imports, and the ones that were removed. |
| `exportRemoved` | 0 | 39 | Names that an entry point no longer exports. The import stays and gets a TODO. |
| `optionRename` | 2 | 0 | An option that changed its name. |
| `optionMove` | 1 | 0 | An option that moved, such as `numericFormat.culture` to `locale`. |
| `optionRemove` | 2 | 0 | An option that Handsontable ignores. The tool deletes it and leaves a TODO. |
| `optionValue` | 1 | 0 | A value of an option that means something else now, such as `colWidths: null`. The tool changes the value where it is certain, and reports the other spots. |
| `methodRemove` | 3 | 0 | Methods that do nothing now. |
| `methodMove` | 2 | 0 | Methods that moved to a plugin. |
| `callUnwrap` | 0 | 2 | A call that is a pass-through now. The 17.x call did work, so it is reported. |
| `cssVariable` | 7 | 48 | CSS custom properties that were renamed or removed. |
| `themeToken` | 1 | 2 | Theme tokens that were renamed or removed. |
| `detect` | 0 | 135 | Code that needs a decision. It only reports. |
| `dependency` | 16 | 13 | `package.json` ranges, packages to add, packages to replace or drop, and the browsers a project targets. |
| `custom` | 5 | 3 | Rules that a file implements in code. `19.0.0/loading-without-dialog`, the three rules of 13.0, and `7.0.0/select-cell-by-prop` rewrite where the change is certain and report the rest. The two sanitizer rules of 18.1 and `7.0.0/typings-default-export` only report. |

### Draft migrations

A draft migration is one that is not final yet. It is not in the table above, a normal run never selects it, and
`--to` defaults to the newest released migration, or to the newest draft that has rules with `--include-draft`. To run it, or to list
its rules, pass `--include-draft`. The rules and messages of a draft can change before its release.

One migration is a draft: the next release (20.0), held under `20.0.0`. It gains rules until the release, so
`--list --include-draft` shows the current set. Its first nineteen rules only report: a selector of the
list editors' field as a `textarea`, the old `id` of the multi-select editor's search field, a column or cell `type`
below a `type` set at a higher level (to review), a custom editor that extends `BaseEditor` (20.0 gives it the keyboard
shortcuts of the editor), selectors or queries that stop matching after the 20.0 markup changes (the pagination page
size select, a sheet tab of the sheets bar, the Filter by value list of the column menu, an option or the search field
of the multi-select editor, the comment editor's textarea, the Filter by condition select, the list of the
`autocomplete` and `dropdown` editors, which is a listbox now, and the container of the multi-select editor, which lost
the `handsontableEditor` class), reads of `htEditor`, `htContainer`, and `htOptions` in a file that names
`AutocompleteEditor` or `DropdownEditor` (both lost the nested grid), and stylesheets that restyle the toast or license
popover close button with a selector the shared button outweighs, a menu item object whose `key` is a predefined key,
a `render` function on a `dropdownMenu` entry, the deprecated Filters keys of the column menu and `td.htFiltersMenu`
selectors, a grid with `contextMenu: true` and a move plugin, whose default context menu gains the move items (20.0 also adds the Ctrl/Cmd+Alt+G keyboard shortcut), selectors that reach into a menu through its old table markup, reads of `hotMenu`, and the 19.x class names
of the menus and the filter panel, which 20.0 keeps as legacy names (to review). The pagination and sheets bar buttons carry `ht-button` in 20.0, and
two rules ask for a look at them. One reports a selector or query of `.ht-button` for the whole grid, which now reaches
these buttons. The other reports a stylesheet rule on one of their 19.0 class names alone, or on their focus, which the
shared button's rules now outweigh. With `--include-draft` and no `--to`, a run from 19.0 ends at the 20.0 draft.
`--list` also counts the sections of the 20.0 guide that no rule covers in full (for example, "Changes with no rule, to
read in the guide: 10 in 20.0.0.").

```bash
handsontable-codemod migrate --from 19.0 --to 20 --include-draft --dry-run
```

A run that includes a draft whose packages are not on npm yet, and that rewrites a `package.json`, prints a note under its
"Next:" lines: a range without a prerelease tag never matches a release candidate, so install the candidate with
`npm install handsontable@rc` until the release.

### 6.x to 7.0

The migration follows the guide `migration-from-6.2-to-7.0`, and runs for a project on `handsontable` or
`handsontable-pro` 6.x. 7.0 merged the Pro package into `handsontable`. The rewrites:

- **The names of the packages.** `handsontable-pro` becomes `handsontable`, and `@handsontable-pro/react`, `/angular`, and
  `/vue` become the `@handsontable` wrappers, in imports, `require()`, and stylesheet imports. The rules of every later
  migration then read those files.
- **`package.json`.** The same names, with the ranges raised to `handsontable` 7.0, `@handsontable/react` 3.0,
  `@handsontable/angular` 4.0, and `@handsontable/vue` 4.0. A Pro entry next to `handsontable` is removed. The tool leaves
  an entry and reports it when it cannot raise the range (`6.x`, `>=6.2.3 <7`, a tag, a catalog, a path), and for a peer
  range, an override, an alias, and the two packages in different sections. The report names the version the run ends at.
- **`selectCellByProp()`** to `selectCell()` on a grid the file shows.

It reports:

- A grid with no `licenseKey`. The tool never adds a key.
- `import * as Handsontable` and `import Handsontable = require()` in a TypeScript file or a Vue block in TypeScript, and the types that 7.0 removed.
- Paths that 7.0 no longer has: `src/`, the copies of Moment.js, numbro, Pikaday, and hot-formula-parser in `dist/`, and
  the `multiMap` module.
- Other strings that name a Pro package, such as `jest.mock()`, a bundler alias, or a URL, Pro files in a page, and the
  other parts of `package.json` that name it, such as `scripts`, `jest`, and `bundledDependencies`.
- To review: `afterTrimRow` and `afterUntrimRow` listeners, which get other arguments.

The tool does not read `angular.json`, `tsconfig.json`, or a private registry configuration, so search them for
`handsontable-pro`. It does not see a `selectCellByProp()` call in a template either. A run with `--from 7` or later
changes nothing in a Pro package, and warns that its version is below `--from`.

### 7.x to 8.0

The migration follows the guide `migration-from-7.4-to-8.0`. The tool raises the version ranges in `package.json`: `handsontable`
to 8.0, and the wrappers to 8.4, the first release with the version number of the grid. Before it, the wrappers had
numbers of their own (`@handsontable/react` 3 runs with Handsontable 7), so the tool does not compare such a range with
`--from`. When `handsontable` in the same `package.json` is below `--from`, the wrapper stays as it is too. Most of 8.0
changes behavior, so everything else is a report:

- What 8.0 removed: the `modifyRow`, `modifyCol`, `unmodifyRow`, `unmodifyCol`, `hiddenRow`, `hiddenColumn`, and
  `skipLengthCache` hooks, `rowOffset()` and `colOffset()`, the Gantt Chart, `RecordTranslator` and the `t` property of
  the plugins, and the types of all of them.
- A single object passed to `toggleCollapsibleSection()`, which does nothing now, and `DefaultSettings` used as a class.
- Import paths below `handsontable/es`, `handsontable/commonjs`, and `handsontable/lib`, which 8.3 removed.
- To review: `moveRows()` and its siblings (`dragRows()` keeps the old behavior), the hooks whose parameters changed (the
  move hooks, the resize hooks, and `afterLoadData`), a plugin that another plugin no longer turns on, `minSpareRows` or
  `minRows` next to `trimRows`, `unfreezeColumn()`, an editor input that only the `handsontableInput` class marks, index
  translations that can return `null`, `setDataAtRowProp()`, a write into the result of `getSourceData()`, and selections
  that can start at -1.

One migration covers all of 8.x, so a project that is on 8.0 to 8.2 starts at the next one and gets no report of the
import paths. To see them, run `--from 7.4 --only "8.0.0/deep-import-paths" --dry-run`.

### 8.x to 9.0

The migration follows the guide `migration-from-8.4-to-9.0`. The tool raises the version ranges in `package.json` to
9.0. It reports:

- `formulas: true` and `formulas.variables`, because the plugin needs a HyperFormula engine now, and a `package.json` with
  no `hyperformula` when the code uses one of them.
- The seven methods that left the `formulas` plugin, with the replacement of each.
- Formulas written as strings: a function that HyperFormula names in another way or does not have, a semicolon between
  arguments, and `CEILING()` with one argument. The tool never changes a formula, and it does not see one in a file that
  does not use Handsontable, or one that comes from a server or a database.
- The `headerTooltips` and `observeChanges` options, their plugins and types, and the `afterChangesObserved` hook.
- `hot-formula-parser` imported by your code and not declared in `package.json`.
- To review: `beforeAutofill` and `afterAutofill`, whose parameters changed.

### 9.x to 10.0

The migration follows the guide `migration-from-9.0-to-10.0`. The tool raises the version ranges in `package.json` to
10.0. It reports:

- To review: `beforeRender` and `afterRender`. The old hooks are `beforeViewRender` and `afterViewRender` now, and the old
  names have a new meaning, so the tool does not rename them. Also a `hyperformula` range that admits only versions below
  1.0. A run that goes on to 12.0 or 15.0 lists the range once, with the later text.
- `beforeOnCellMouseDown` and `beforeOnCellMouseOver` in a file that sets the `cells` property, which is `cell` now.

The new defaults of `autoWrapRow`, `autoWrapCol`, and the copy limits have no rule, because a rule would report almost
every grid. They are listed under "Changes with no rule".

### 10.x to 11.0

The migration follows the guide `migration-from-10.0-to-11.0`. The tool raises the version ranges in `package.json` to
11.0. `@handsontable/vue3` is not among them, because its first release is 11.1. It reports:

- A `package.json` with a wrapper when no file of that package calls `registerAllModules()` or loads the full
  `handsontable` package. From 11.0 on, a wrapper loads the grid without plugins, editors, renderers, and validators. The
  tool cannot tell whether you register every module you use one by one, or in another package, so ignore the entry then.
- To review: a `populateFromArray()` call with `shift_down` or `shift_right`, and a file that uses `beforeChange` or
  `afterChange` and names the source `spliceRow` or `spliceCol`. The method now makes one change with its own name as the source.
- The types that left the `Handsontable` namespace, such as `Handsontable.comments.Settings`. The advice names types that
  exist in every version from 11.1 to 19.0, or says from which version a name changed.

### 11.x to 12.0

The migration follows the guide `migration-from-11.1-to-12.0`. The tool raises the version ranges in `package.json` to
12.0. It reports:

- To review: an `updateSettings()` call that sets `data`, which no longer resets the state of the grid, a custom plugin with
  `updatePlugin()` and no `SETTING_KEYS`, an `afterDocumentKeyDown` hook, and a `hyperformula` range that admits only
  versions below 2.0. A run that goes on to 15.0 lists the HyperFormula range once, with the text of 15.0.
- Reads of `view.wt`, which is `view._wt` now, and two removed helpers.

### 12.x to 13.0

The migration follows the guide `migration-from-12.4-to-13.0`. Besides the version ranges, it rewrites three calls on a
grid the tool can confirm:

- `alter('insert_row')` and `alter('insert_col')`. Without an index they add at the end, so they become
  `insert_row_below` and `insert_col_end`. With an index that is certain to be set they become `insert_row_above` and
  `insert_col_start`. An index in a plain variable is reported: if it can be empty, the row would move to the top.
- `getFirstNotHiddenIndex()` on an index mapper becomes `getNearestNotHiddenIndex()`. The fourth argument is dropped only
  where that cannot change the result, and the call is reported otherwise.
- The last two arguments of `populateFromArray()`, which nothing reads, are removed.

It reports the `beforeAutofillInsidePopulate` hook, a project on Angular below 12, removed helper types, and, to review,
`afterSetDataAtCell` or `afterSetDataAtRowProp` next to `beforeChange`, because their order changed.

### 13.x to 14.0

The migration follows the guide `migration-from-13.1-to-14.0`. The tool raises the version ranges in `package.json` to
14.0. It reports `open()` of the context menu and the dropdown menu when it passes `pageX` and `pageY`, `open()` of the
dropdown menu that passes a width (to review), import paths that end in `.d.ts`, and two removed types.

### 14.x to 15.0

The migration follows the guide `migration-from-14.6-to-15.0`, which describes the new React wrapper. The other rules
come from the published packages and say so by having no guide link. The tool raises the version ranges in
`package.json` to 15.0, the old wrappers included, because they have releases up to 16.2. It reports:

- The `@handsontable/react` package, in `package.json` and in imports. `@handsontable/react-wrapper` replaces it.
- What the new React wrapper reads another way, in a file that imports `@handsontable/react`: the `settings` prop, the
  components marked with `hot-renderer` or `hot-editor`, a class that extends `BaseEditorComponent`, and the `renderer`
  and `editor` props of `<HotTable>` and `<HotColumn>`, which take components now (`hotRenderer` and `hotEditor` take the
  functions, classes, and registered names). `editor={false}` keeps its name. On `<HotColumn>` it keeps working
  and is not reported. On `<HotTable>` it is listed to review, because the new wrapper honors it only from 19.0 on. The
  rules read JSX and not `React.createElement()`, and a `renderer` or `editor` prop after an expression with more than
  five levels of braces is missed.
- The `rendererTemplate` option, which 15.2 removed, and `Handsontable.dom.getComputedStyle()`, which 15.0 removed.
- `pikaday` imported by your code and not declared in `package.json` (14.6 installed it, and 15.0 does not), and a
  declared `hyperformula` to review when its range admits only versions below 3.0, because 15.1 moved to HyperFormula 3.

One migration covers all of 15.x, so a project that is on 15.x already starts at the next one. It gets no report of
`rendererTemplate` or HyperFormula 3, and for `@handsontable/react` only the report of the package and its imports. To see
the React rules for such a project, run `--from 14.6 --only "15.0.0/react-*" --dry-run`. In the same way, a project on 16.x
gets the Angular rules with `--from 15.3 --only "16.0.0/angular-*" --dry-run`.

### 15.x to 16.0

The migration follows the guide `migration-from-15.3-to-16.0`. The tool raises the version ranges in `package.json` to
16.0 and renames the six `--ht-icon-active-button-*` theme variables to `--ht-icon-button-active-*`. The themes of 16.0
set the new names, so an override of an old name has no effect until it is renamed. Some default colors changed too. It
reports:

- The `@handsontable/angular` package, in `package.json` and in imports. `@handsontable/angular-wrapper` replaces it for
  Angular 16 and later, with another API, so the import is not rewritten. The report also lists `hotId` and the bound
  options on `<hot-table>`, a `<hot-column>` with an Angular binding, and a `HotTableRegisterer` that is created or
  injected. The last release of the old package, 16.2, accepts only `handsontable` 16.x, so in a run to 17.0 or later the
  install fails until you remove it.
- Selectors that no longer match, because the grid is an element inside your container now: the grid class or the theme
  class on the container, a child selector from the container to a part of the grid, and a child selector from `body` to a
  menu or the date picker. Each form was checked in a browser on 15.3 and 16.0.
- To review: a class of yours next to the grid class (`.my-grid.handsontable`), and an id or a class of yours next to the
  theme class. Both match nothing when they are on your container. Also a read of `rootElement`, a rule for `.htDimmed`,
  and a `modifyData` hook, which gets a visual row index now.
- The `--ht-checkbox-checked-focus-ring-color` variable, which 16.0 does not read. `--ht-checkbox-focus-ring-color` colors
  the ring of every checkbox now.

### 16.0 to 16.1

The migration follows the guide `migration-from-16.0-to-16.1`. The tool raises the version ranges in `package.json` to
16.1 and reports what 16.1 deprecated and 17.0 removed: the legacy stylesheet in `dist/`, the `PersistentState` plugin,
and the `@handsontable/vue` package.

The stylesheet import is not rewritten. Without the `themeName` option, the new files change the row height, the column
widths, and the font, and the option often stands in another file.

In a run that goes on to 17.0, each of these spots is reported once, under the rule of the earlier migration. The entry has
the text of 17.0, except for a wrapper import, which keeps the text about its own package.

### 16.1 to 17.0

The migration follows the guide `migration-from-16.2-to-17.0`, and runs for a project on 16.1 or 16.2 (no migration
guide covers 16.1 to 16.2). The tool raises the version ranges in `package.json` to 17.0 and moves the core undo calls
(`hot.undo()`, `hot.redo()`, `hot.clearUndo()`, `hot.isUndoAvailable()`, `hot.isRedoAvailable()`, and a call through
`hot.undoRedo`, such as `hot.undoRedo.clear()`) to the `undoRedo` plugin, as it does from 17.x. It reports:

- A `hot.undoRedo` that is stored, passed, or tested, and a guarded undo call. On 16.x they were undefined while the
  plugin was off, and the plugin always exists, so a move would change what that code does.
- The legacy stylesheet (`dist/handsontable.css`, `dist/handsontable.full.css`, and their `.min` files) in a js import
  or `require()`, a CSS or SCSS `@import`, and an HTML `<link>`. 17.0 removed it: use a theme. The tool does not read
  `angular.json`, so a legacy stylesheet in its `styles` array is yours to remove.
- The legacy wrappers `@handsontable/react`, `@handsontable/angular`, and `@handsontable/vue`, in `package.json` and in
  imports. 17.0 removed them, and the current wrappers have other components and props.
- The `PersistentState` plugin: its option (in code, in JSX, and as an Angular or Vue template binding), its three
  hooks, `getPlugin('persistentState')`, and its exported types.
- The 45 theme variables that 17.0 removed (`--ht-color-*` and `--ht-common-*`), each with the variables of the 16.2
  themes that read it. 17.0 has no variable that takes their place one for one, so nothing is renamed. The rules were
  derived from the stylesheets of the two packages with `tools/derive-css-variables.mjs`.
- `core-js` imported by your code and not declared in `package.json`. 16.2 installed it, and 17.0 does not.

The numbro.js formats, the Moment.js formats, the built-in DOMPurify, and the bundled HyperFormula still work in 17.0,
so this migration lists them under "Changes with no rule" and the 18.0 migration reports them in a run that goes past
17.0.

### 17.x to 18.0

The tool rewrites:

- Imports from `handsontable/common`, to `handsontable`, `handsontable/base`, or `handsontable/settings`, and the
  theme registry names (`registerTheme`, `mainTheme`, and the others), to `handsontable/themes`. The 17.x typings
  declared the registry on `handsontable` and `handsontable/base` only, so each moved import says why.
- Renamed plugin types, and `Handsontable.X` namespace types that became named imports. When the successor type has
  another shape, such as `SummaryEndpoint`, the tool still renames and reports one note per run that says what
  changed in the shape.
- `numericFormat.culture` to the `locale` option, on a column or a cell: an element of `columns` or `cell`, an object
  that `cells` returns, a `<HotColumn>` prop. At grid level (a settings object, a `<HotTable>` prop) the tool only
  reports it, because a grid-level `locale` also reaches the date, time, and `intl-*` columns, and text sorting,
  filtering, and search. Set `locale` on the numeric columns, or on the grid if every column should use it. When the
  move leaves a `numericFormat` with no `pattern`, a note says what 17.1 showed: it formatted a culture without a
  pattern with the Numbro pattern `'0'`, which keeps every decimal and groups nothing (1234.56 as 1234,56 for de-DE),
  while 18.0 sends the object to `Intl.NumberFormat`, which groups the digits and keeps three decimals (1.234,56, and
  1234.5678 as 1.234,568). The note names `useGrouping: false` and `maximumFractionDigits: 20`, which keep the 17.1
  output (checked with numbro 2.5.0, the version 17.1 ships). The tool does not write them.
- The removed `correctFormat` and `datePickerConfig` options. The built-in cell types of Handsontable 18.0 ignore
  both, so deleting them keeps the behavior. A TODO comment stays where the option was. The tool keeps the option and
  reports it when custom code may read it (see "How confidence works").
- `columnHeaders` to `colHeaders` in the arguments of the export methods.
- The `--ht-wrapper-border-radius` custom property and the `wrapperBorderRadius` theme token, also in the arguments of
  `Handsontable.themes.registerTheme(...).params(...)`, which is the registry that `handsontable/themes` exports.
- Calls to the deprecated resize-state methods, which do nothing, when the call is a whole statement. Other calls get a
  TODO.
- Calls to the undo methods that 17.0 took off the core instance (`hot.undo()`, `hot.redo()`, `hot.clearUndo()`,
  `hot.isUndoAvailable()`, `hot.isRedoAvailable()`) and `hot.undoRedo` when a member of it is used, on an instance the
  file shows. Core had none of them in 17.x, so such a call threw a `TypeError` there: the move makes it work, and the
  entry says so. A member that code tests (`if (hot.undoRedo)`, `typeof hot.undo`, `'undo' in hot`,
  `hot.undoRedo?.clear()`, `hot.undoRedo == null`, a comparison with `undefined`) was `undefined` on 17.x and answers
  differently now, so the tool reports it and everything that the same function guards, and moves nothing there. A
  comparison that gives the same answer either way (`=== null`, a comparison with a string) is not a test. A `hot.undoRedo` that is stored, passed, or compared was
  `undefined` on 17.x and is reported too.
- The `handsontable` and wrapper ranges in `package.json`, and a `hyperformula` dependency when the project uses
  formulas.

The tool reports:

- Numbro.js patterns, Moment.js date and time formats, a `date` or `time` column that sets no format (17.1 read
  `DD/MM/YYYY` and `h:mm:ss a` by default, 18.0 reads ISO 8601), and the packages behind them.
- Grids that pass HTML to a surface that used to be sanitized, and `Handsontable.helper.sanitize()` calls.
- CSS selectors and DOM queries that depend on the old wrapper structure.
- Pikaday leftovers.
- Removed exports, removed namespace types, and the removed wrapper border width and color.
- Functions that the 17.x typings declared on `Handsontable.helper` and the runtime never set.

### 18.0 to 18.1

The tool raises the version ranges in `package.json`. A caret, tilde, or exact range whose lowest version is below the
target moves to the target, even when it already admits it (`^18.0.0` becomes `^18.1.0`), because you asked to migrate
to that version. A compound or open range that admits the target (`>=17.1.0 <19`, `*`) stays as it is. It reports a
grid with no `licenseKey`, sanitizer functions
that test the source against `'innerHTML'`, synthetic header events, column move hooks, loading markup, and Pikaday
styles that are left in a theme, in a stylesheet, or in the inline `<style>` of an HTML page. A file that mentions
`pikaday` (a `<link>` to its stylesheet, say) is left alone, because it loads Pikaday itself.

### 18.1 to 19.0

The tool raises the ranges of `handsontable` and the three wrappers in `package.json` to `^19.0.0`. It renames
`columnHeaders` to `colHeaders` in the export calls, removes the calls of the four resize-state methods and the two
`Formulas` shortcut methods that do nothing now, and renames the types `Settings` of `handsontable/plugins/exportFile`
and `DataProviderOptions` of `handsontable/plugins/dataProvider`. Two more rules rewrite the spots where the change is
certain, and report every other spot of the same rule:

- `19.0.0/col-widths-null` changes `colWidths: null` to `colWidths: 50` in a grid settings object and on a wrapper
  element. 18.1 drew 50px columns for `null`, and 19.0 treats `null` like `undefined`, so `50` keeps the width. The tool
  leaves a value that may be `null` (a conditional, a variable), a template binding, a column or cell object, an object
  that other code shares or reads, an object it only guesses to be a grid (`--aggressive` changes the last), and every
  value in a file that mentions `modifyColWidth` or `getColWidth`, because 18.1 passed `null` to that hook and returned
  it from `getColWidth()`, and `50` changes what they see. It reports those spots for review. A hook or a read in
  another file is not seen, so the entry of a changed spot says to check them. The report part reads only grid option
  objects (`requires: "option-object"`), so an object of another library in the same file (`new Table(el, { colWidths:
  null })`, `jspreadsheet(...)`, `<Table colWidths={null} />`) and a plain object of your project get no entry.
  A name is followed one hop to a `const` of the same file: `colWidths: widthLater` after `const widthLater = null`, a
  conditional or a `?? null` that can be `null`, is reported. A name the tool cannot follow (a parameter, an import, a
  `let`, a member read) is reported with a message that says so. A name that holds a number or an array, the literal
  `undefined`, and the result of a call get no entry. A column `width: null` (an object of `columns`, `<HotColumn>`,
  `<hot-column>`) is reported for review too, because 19.0 treats it like `undefined` and the column falls back to
  `colWidths`. The `width: null` of the grid itself is another change and gets no entry.
- `19.0.0/loading-without-dialog` adds `Dialog` to the import of `Loading` and a `registerPlugin(Dialog)` statement
  before each `registerPlugin(Loading)` statement that is a whole statement with one argument, unless a registration of
  `Dialog` is certain to cover it: one that stands before the `Loading` statement (or the statement that holds it) in
  the same block or a block around it, in the same function, or one after a `registerPlugin(Loading)` statement of the
  same block with only `registerPlugin()` calls, variable declarations with literal values, and function and type
  declarations between. A `Dialog` after a `return`, a `throw`, an `if`, an `await`, or any other call, or after a block that holds
  the `Loading` call, may be skipped, so that `Loading` gets its own pair. The order of two registrations that nothing
  separates does not matter, because 19.0 throws when a grid is created and not when `Loading` is registered. A plugin that another file registers is harmless:
  `registerPlugin()` ignores a plugin that is registered already. A file that calls `registerAllPlugins()` or
  `registerAllModules()` of Handsontable, or runs the full `handsontable` package (an import whose name the code reads,
  `import 'handsontable'`, or `require('handsontable')`), registers `Dialog` with `Loading` and gets no entry. The
  tool reports a registration inside a braceless `if`, with several arguments (the legacy `registerPlugin('loading',
  Loading)` too), through a member callee, taken with `require()` (a CommonJS file is reported and never rewritten), in
  a file that imports the full package and never reads it (a bundler may drop that import), with a comment between
  the call and its end or after it on its line (`registerPlugin(Loading) /* note */;`, `registerPlugin(Loading); // note`),
  and where the name `Dialog` belongs to another import, to another block of a Vue file, to a `<Dialog>` or `<dialog>`
  element of its template, or to a local, a parameter, or a catch parameter of the scope where the call would stand.
  A comment above the registration moves above the two new lines, and a comment inside the parentheses stays with the
  argument. The rewrite never drops a comment.

It reports the rest: sizes that 19.0 reads differently, the deprecated `sr-SP` language code (the language file, the
`srSP` dictionary, `language: 'sr-SP'`, and the `<script src>` and `language` attribute of a page or a template; the
tool never rewrites it, because the registration and the selection of a language can sit in different files, a
configuration, or a template, and a half-moved project shows English with no error), deprecated
methods, a hook set to `null`, an `afterChange` or `beforeChangeRender` listener whose own parameters name `CellChange` (an `addHook()` listener annotated `CellChange[]` still compiles, and its row can be `null` in 19.0; a listener typed another way is listed under "Changes with no rule"), the frozen column drag and the unfreeze hooks, `updateSettings()` calls that pass `data`, `dataProvider`, `pagination`, `columnSorting`, `filters`, or `columns` in a file
with a `dataProvider` (and the calls that pass `dataSchema` in a file with one), or that pass an argument the tool cannot
read (a name, a call result, a spread), a `sanitize` helper call, the `non-commercial-and-evaluation` license key that 19.0 rejects (the tool never
inserts or changes a license key), and the other changes that have a pattern in your code. The changes of the guide
that no pattern shows are counted by `--list` and by the console report, and listed under "Changes with no rule" at the end of the `--report` file and in the `--json` document (`notAutomated`), with the reason each one has no rule.

A rule that only reports still leaves its `TODO(handsontable-codemod <rule id>)` comment in a script or a stylesheet (see
"After the run"), so a run adds comment lines to those files and changes no line of code for such a rule. The `sr-SP` rules
are an example. With `--no-todo` no file changes for a rule that only reports.

### Browser targets

Handsontable 19.0 raised the minimum browsers to Chrome 130, Edge 130, Firefox 132, Safari 18.2, and iOS Safari 18.2. The
rule `19.0.0/browserslist-targets` of 18.1 to 19.0 compares them with the Browserslist configuration of your project.
The minimums are data in the manifest of the migration, not code. The tool reads:

- the `browserslist` key of every `package.json` the run reads that declares `handsontable` or a wrapper, as a string, a
  list, or an object of environments, and
- the files `.browserslistrc` and `browserslist` (no extension) next to it, and, for a package that has no configuration
  of its own, the ones in the nearest directory above it up to the directory you run the tool in, or the `browserslist`
  key of a `package.json` there. This is the order Browserslist uses: the first directory that holds a configuration wins.
  A monorepo that keeps one `.browserslistrc` at its root gets it checked through each package that declares
  Handsontable, and the entry names the file once. A link is not followed, and a file the tool cannot use is listed under
  "Skipped files": a link, a file above `--max-file-size`, a file that is not UTF-8, a file you cannot read. A file takes
  a comment after `#`, a `[section]` line, one query per line, and several queries on a line separated by `,` or `or`.
  Browserslist evaluates one environment at a time, and so does the tool: the queries before any `[section]` line are the
  `defaults` ones, a header such as `[production staging]` gives its queries to each environment it names, and a `not`
  in `[development]`, or under the `development` key of a `package.json`, never takes out a query of `production` or
  of another section. When a directory holds both files, the tool checks both, because it does not know
  which one Browserslist reads.

It judges the queries that name a browser and a version: `chrome >= 110`, `Safari 14.1`, `ios_saf 15`, `firefox > 100`,
`chrome 109`, `chrome 100-110` (from its low end), and `ios_saf 15.2-15.3`. The names `ios`, `ff`, and `fx` count as
`ios_saf` and `firefox`. A version at or above the minimum is fine. Versions are compared as whole numbers. Chrome, Edge,
and Firefox have whole versions, so `> n` starts at the next whole version (`chrome > 129` and `chrome > 129.5` are fine,
`chrome > 128` is not). Safari and iOS Safari have minor versions, so `> n` is below the minimum when `n` is lower than
the last minor before it: `safari > 18` and `safari > 18.0` select 18.1 and are reported, `safari > 18.1` is fine. `<` and
`<=` always take in older versions. A query that can only name a browser the guide gives no minimum for (`ie 11`,
`samsung 12`, `node 18`, `op_mini all`, `dead`, `maintained node versions`, `current node`) and a query with `not`, which
only removes browsers, are not checked and not listed. One exception: a later `not` query of the same environment that provably takes out every version of that
browser below its minimum cancels the query before it. Two forms are proven: `not <browser> < V` with `V` at the minimum or above
(`not chrome < 130`, `not safari < 18.2`), and `not <browser> <= V` with `V` at the last version below it (`not
chrome <= 129`, `not safari <= 18.1`). `chrome >= 100` then `not chrome < 130` selects Chrome 130 and up, so the tool
lists both queries as a spot to review and not as a manual step. Every other `not` leaves versions in, and the query
before it stays a manual step: `not chrome 110`, `not chrome > 100`, `not chrome <= 109`, a range, and `not last 2 chrome
versions` (`chrome >= 100` with any of them still selects Chrome 100 to 109). When the tool cannot prove a `not`, the
query stays a manual step. The tool does not evaluate Browserslist.

For each configuration file the tool reports:

- **a manual step** that names the queries below the minimum and the minimums of 19.0, once per file, and
- **a spot to review** for the queries it cannot judge without the data of Browserslist: `defaults`, `last 2 versions`,
  `> 0.5%`, `cover 99.5%`, `since 2020`, `extends <config>`, and a query with `and`. The entry lists them and says to
  run `npx browserslist` to see which browsers they select.

A message names each query once, and at most 10 of them, then "and N more". A project with no Browserslist
configuration gets no entry from the rule. The tool never edits a configuration, and it does not read a bundler target
(`target` in a Vite or webpack configuration). A run to 19.0 without `--only` lists the section under "Changes with no
rule" as a partial entry, so these projects see it too. A `package.json` that names neither
`handsontable` nor a wrapper is not checked itself (a monorepo root), but its configuration is read for the packages below
it that do. A file the run does not read is not checked either, and the search never goes above the directory you run the tool in.

## How confidence works

The tool recognizes a Handsontable settings object by what the file shows. An object passed to
`new Handsontable()` or to `updateSettings()` on a grid instance the file shows (`const hot = new Handsontable(...)`,
`ref.current.hotInstance`), an object in a `settings` prop, an object with a `GridSettings`
annotation, and the `columns`, `cell`, and `cells` below them have high confidence. So do the objects in the
`columns`, `cell`, and `cells` props of a wrapper component, because a prop of `<HotTable>` is an option like a key of
a settings object: `columns={[{ ... }]}`, `columns={(index) => ({ ... })}`, and `columns={columnDefs}`, where
`columnDefs` is an array in the same file, or a `useMemo(() => [...], [])` call with a single `return`. The object
argument of `setCellMetaObject(row, col, { ... })` on a grid instance the file shows (`const hot = new Handsontable(...)`)
is a cell object with high confidence, like a return of `cells()`.

`updateSettings()` is also a method of other libraries, so the receiver decides. A receiver the file does not show
(a parameter, a global, the result of a call) gives medium confidence: the options are reported, and rewritten only
under `--aggressive`. A receiver the file shows to be something else (a local object, an imported form library, a
plugin from `getPlugin()`, a `this` outside hooks and menu functions) is left alone and not reported: no rule reports an
option in the object it takes, at any depth, and the same goes for `setCellMeta()` and `setCellMetaObject()` on such a
receiver.

A `cells` function can also be passed by name, in a settings object or as a prop: `cells={plainCells}`, `cells: fmtCells`,
or `cells={cells}` where `cells` holds `useCallback(() => ({ ... }), [])`. The tool follows the name one hop inside
the file, to a `const` arrow function or function expression, a function declaration, or a `useCallback` or
`React.useCallback` call, the way it follows `columns` to a same-file array. Every object the function returns, on
each side of a conditional (`col === 1 ? { ... } : {}`) too, is a cell object with high confidence. A function declaration
that something assigns to, and a `let` or `var`, may hold another function at run time, so their objects have medium
confidence: the tool reports their keys and rewrites them only under `--aggressive`. An imported function, a
parameter, and a destructured name cannot be read, so they are neither reported nor rewritten. An object that
only looks like settings, for example a variable with the keys `colHeaders` and `rowHeaders`, has medium confidence.

The elements of an array that a type names are column objects with high confidence: `ColumnSettings[]`,
`readonly ColumnSettings[]`, `Array<ColumnSettings>`, and `satisfies` one of them, also as `Handsontable.ColumnSettings`.

A rule rewrites an object at high confidence. At medium confidence it reports the key and leaves the object alone.
`--aggressive` lowers the bar to medium for every rule. Use it after you read the report of a normal run.

An object that a variable holds is edited only when every use of the variable is the grid's own: it goes to
`new Handsontable()`, to `updateSettings()` of a grid the file shows (a receiver the file does not show counts under
`--aggressive`), to a wrapper component, or into another settings object, or the code reads it member by member. Any
other use (an argument of another call, an alias, a return, an export, a component that is not a wrapper) leaves the
object alone, and the report names that use: the other code would lose the key too. The same goes for a variable
that holds a column object, or an array of them, and for a class member. An object that a type names
(`GridSettings`, `ColumnSettings`, also through `satisfies`) is held to that type, so this check does not apply to it.
An object that another object spreads (`{ ...base, locale: 'en-US' }`) is reported, not moved, for a move of a nested
key, and for a rename when the receiver sets the new name or sets the old one after the spread. A removal is not
held by a spread, because the removed option does nothing in the target version.

Some code holds Handsontable options without showing it. The tool does not rewrite it. It reports the options it
would have changed, because a missed option fails silently at run time: an object that sets
`numericFormat: { culture }` in a file that uses Handsontable, and a component the tool does not know as a wrapper
(a re-exported `HotTable` under another name, with `columns`, `data`, and similar props) that sets an option a rule
changes or removes. A DOM tag never counts.

A grid instance, a plugin, or a theme that a variable or a `this` member stands for counts only when every value it
can hold qualifies: the initializer and every later assignment, in any scope. A write of `null` or `undefined` does not count against it. A name that is also set to something
else, set by a destructuring or a `for` head, or declared as a parameter is not rewritten on. A call on it is reported
when it may still be the grid or the plugin. In a class, `this` must be the instance: a `this` inside a function or an
object method is not.

Handsontable calls your hooks and menu functions with the grid as `this`, and the tool follows that:

- It treats `this` as the grid in a hook, and in the `callback`, `disabled`, `hidden`, and `name` functions of a
  `contextMenu` or `dropdownMenu` item, when the file hands them to a grid: the options of `new Handsontable()` and of
  `updateSettings()` on a grid, the props of `<HotTable>`, an object typed `GridSettings` or `Events`, `hot.addHook()`,
  `hot.addHookOnce()`, `Handsontable.hooks.add()`, and `Handsontable.hooks.once()`. The same holds for a function with a
  `this: Handsontable` parameter, for an arrow function or a `function() { ... }.bind(this)` inside such a function, and
  for a name set from `this`.
- It reports a call on `this`, and does not rewrite it, when the file does not prove that a grid gets the function: a hook
  in a settings object that you export, return from `data()`, set again, or also hand to other code (`settings.afterChange`
  passed on or called counts), a function that you pass by its name (`onChange`, `handlers.onChange`) or through a call
  (`debounce(function() { ... })`), and `addHook()` or `updateSettings()` on a receiver the file does not show.
- It ignores `this` everywhere else: in `cells`, a renderer, or a validator, in a nested function, in a class method, in a
  function bound to something else, and in the `methods`, `computed`, and `watch` of a Vue component.

The tool does not see, and does not report, some calls where `this` is the grid: a hook that you assign to a settings
object later (`settings.afterChange = function() { ... }`), a class method that you pass as a hook (`this.onChange`), a
callback that gets `this` as an argument (`rows.forEach(function() { ... }, this)`), a menu that you export on its own,
and `this` in the `checked` function of a menu item, and in `isEmptyRow`, `isEmptyCol`, `getValue`, `valueGetter`, and
`valueSetter`. Search your code for these before you upgrade.

A `this` member is judged by every write of its name in the file, on any object: `wrapper.hot = mock`, a
`wrapper['hot'] = mock`, a key `hot:` of an object literal (so `Object.assign(wrapper, { hot: mock })` too), a field,
getter, or method of that name in any class (a subclass that sets it included), and `Object.defineProperty(x, 'hot',
...)`. One write that is not a grid, or that the file does not show, takes the trust away from every `this.hot` of the
file. A copy of the same member (`other.hot = wrapper.hot`) and a write of `null` or `undefined` do not. A class
whose base class is not in the file counts only through what it assigns itself, or a type it declares. The tool does
not see a write through a computed key on another object (`wrapper[key] = x`), or through `Object.assign(wrapper,
source)` with a source that is not an object literal.

`.hotInstance`, the property the wrappers expose, counts as the grid by its name, unless the file writes a value that is
not a grid, `null`, or `undefined` to a member of that name, or declares a method or accessor of it. A declaration with
no value, `null`, or `undefined` (a Vue `data()` that returns `{ hotInstance: null }`, a class field) is neutral, like
a variable's. The wrappers expose it read-only, so a file that gives it another value is defining something else.

`getPlugin()` is also a method of other objects, so its receiver counts, as it does for `hot.undo()`. A plugin counts
when the receiver is an instance the file shows (`const hot = new Handsontable(...)`, `ref.current.hotInstance`). A
receiver the file shows to be something else (a local object that stands in for the grid, a variable that holds an
instance of a local class, an import, a function) is left alone and not reported, and so is a call on its result. Any
other receiver (a global, a parameter, the result of a call, `this.hot` in a class that never sets it) is reported and
not rewritten, even when it is named `hot`. `--aggressive` does not change this.

An option is also not moved or deleted when custom code may read it. `numericFormat.culture`, `correctFormat`, and
`datePickerConfig` stay where they are, with a report that names the reader, when the object, an enclosing settings
object, or the element sets an `editor`, `renderer`, or `validator` that is not a built-in name (a function, an
identifier, or a string such as `'nwm.signedAmount'`), or a `type` that is not a built-in cell type; when the object has
a spread or a computed key the tool cannot read; when the settings hold a `cells` option, `cell` option, or
`afterGetCellMeta` or `beforeGetCellMeta` hook that sets or may set such an `editor`, `renderer`, `validator`, or `type`
(a function that returns one, a hook that assigns one to the cell meta, or a function the tool cannot see, such as an
import); when the file registers a built-in name again; and when the file reads
the option, in a member read, a destructuring, or an `in` test. A write is not a read: an assignment (`columns[2].correctFormat = true`), `delete`,
a destructuring or `for` head target, and a key in an object literal do not count, while `+=`, `||=`, and `++` read the
value first, so they do. A validator or an editor of your own that reads `correctFormat` or
`datePickerConfig`, or a renderer that reads `culture`, keeps working only if you handle the option and the code
together. This holds under `--aggressive` too. A reader in another file is not seen.

Every rule kind needs a Handsontable import or global in the file, with one exception. `--ht-` is Handsontable's own
CSS variable namespace, so a file that names a `--ht-` variable counts as Handsontable usage for the CSS variable
rules only, as a `.css` file does. In a JavaScript file with no other sign of Handsontable, the tool still renames
`'--ht-wrapper-border-radius'` in a string. It does not touch `numericFormat.culture`, `correctFormat`, or a
`.saveManualColumnWidths()` call there, and it does not report them.

## After the run

1. Run your formatter and your linter on the changed files.
2. Run `tsc` and your tests.
3. Work through the report. Search the code for the markers the tool left:

   ```bash
   git grep -n "TODO(handsontable-codemod"
   ```

   Every manual step and every spot to review in a script, a TypeScript file, a Vue `<script>`, or a stylesheet gets a marker at its line (for code
   in a one-line block `{ a(); hot.undo(); }` that stands among statements, before the first statement of that line),
   with these exceptions: the notes that hold for the whole run, and the four rules that leave no comment in the code on
   purpose, `7.0.0/license-key-missing` and `18.1.0/license-key-missing` (a grid with no `licenseKey`), `18.1.0/synthetic-header-mousedown` (test code that
   dispatches a synthetic header event), and `18.1.0/column-move-hooks` (a column move hook, which matters only to code that
   detects a header click, and every grid that moves columns sets one). Those four are in the report only. To see
   which entries have a marker, read the `marker` field of the JSON entry (`true` or `false`), or the "N of M are marked"
   count the run prints. Each marker names its rule and, for a rule that has a guide section, links to it. A step in an HTML page (its
   `<style>` blocks included), in the `<template>` of a Vue file or an inline Angular template, or in `package.json`
   has no marker, because the tool leaves no comment there: the report lists it. The full text of the advice is in the
   report. Pass `--no-todo` to run without markers.
4. Read the changes with no rule. The console counts them above the summary line, and the `--report` file lists them in
   its last section, "Changes with no rule", one checkbox each with the guide link, the kind of change, and the reason
   the tool has no rule for it. The tool reports no spot for them, so check whether your project relies on the old
   behavior.
5. Delete a comment when you have done what it says. The tool does not add it again, and a second run changes
   nothing.

To run the migration again, for example after a `git reset`, pass `--from` with your previous version. Without it
the tool reads the version from `package.json`, which the run raised, and answers "package.json already names 18.1.0".
`--from 18` means any 18.x release. To migrate from 18.0, pass `--from 18.0`.

## Limitations

- The tool reads one file at a time. It does not follow a settings object across files.
- A suggestion (see "Suggested code") needs a value the tool reads in the file: a string literal, or a `const` one hop
  away. A value in a Vue or Angular template attribute, a value set by an assignment (`column.numericFormat = ...`) or
  by `setCellMeta()`, and a value from any other variable get none, and neither does a culture or a theme name that
  comes from one. An object the file writes a key on after the literal, through the variable that holds it
  (`col.locale = 'fr-FR'`, `Object.assign(col.numericFormat, { culture })`), gets none. A write through another name
  (a loop variable, an alias, a function that receives the object) is not seen, so check the suggestion where code
  like that sets a `culture` or a `locale`.
- The check that another consumer holds an object stops at a function: a `cells` function that a shared settings object
  holds, or the object a function returns, is not followed to the other users of the function. The nested object that
  another consumer receives through a member read (`legacy.use(cfg.columns)`) is not followed either.
- It reads and writes UTF-8. A file with a UTF-8 byte order mark keeps it, in a script, a stylesheet, and a
  `package.json`, and reads past it in a `package.json` above the one it edits, as npm does. A file in another
  encoding is listed under "Skipped files" and is not touched. A `package.json` above that cannot be read as JSON may
  declare `hyperformula`, so the tool does not add it below that file and reports the file instead.
- It runs `git rev-parse`, `git ls-files`, `git status`, and `git check-ignore` in your project, with `core.fsmonitor` off,
  no pager, and `--no-optional-locks` (so `git status` does not refresh the index and runs no `post-index-change` hook),
  so the configuration of the repository cannot start a program through those settings. Git itself still applies
  the repository's clean filters (`filter.<name>.clean` with a `filter=<name>` attribute) when `git status` has to
  compare a file, as it does for any git command there. Run the tool only in a repository you trust.
- It follows a reference one hop inside the file and no further: an identifier or a member read such as `PRESET.chf`
  that a `const` holds, also through `as const`. An import, a parameter, a `let`, and a second hop are not followed. A
  `numericFormat` that comes from such a reference, or from an object that spreads one, is reported with "if it sets
  `culture`", and only in a file that mentions `culture`. A `dateFormat` or `timeFormat` from a reference it cannot
  resolve is reported as coming from a variable. One that resolves to a Moment string is reported like the string.
- A `html-without-sanitizer` check merges a spread of an object literal of the same file (one hop, with no spread of
  its own) into the grid configuration. A spread of anything else, a prop for example, may set `sanitizer`. When the
  settings the tool can read hold markup and none of them sets `sanitizer`, it still reports, and the entry names the
  spread or prop it could not read and asks you to check that one of them sets `sanitizer`. A grid with an unread source
  and no visible markup gets no report. The license key check stays silent for such a grid.
- The pattern of a `numericFormat` map is read when the map is annotated `Record<string, NumericFormatOptions>` (also
  `satisfies`, and `Handsontable.NumericFormatOptions`). A map with no annotation is not.
- A column-move hook is found when its name is a string literal, a `const`, or a member of a `const` object in the
  same file, when the registry is `Handsontable.hooks` or a `const` alias of it, and when the key sits in an object
  annotated `Events` or `Partial<Events>`. A hook name that is computed in any other way, such as one read from
  `Object.entries()` of an untyped object, is not found. `Hooks` is the class of the registry and is not read as a map.
- `18.0.0/wrapper-dom-selectors` reads a walk down from the root wrapper or the grid element: the call
  `querySelector('.ht-grid')` or `querySelector('.ht-root-wrapper')` (also `closest()`, a template literal without a
  `${}`, and a generic `querySelector<HTMLElement>()`), followed by `.firstElementChild`, `.firstChild`, `.lastElementChild`,
  `.lastChild`, `.children`, or `.childNodes`, with `?.`, `!`, a bracket access (`['firstElementChild']`), a parenthesized
  `as` cast, or an angle-bracket cast `(<HTMLElement>...)`. A walk up (`.parentElement`, `.parentNode`), a selector held
  in a variable, a template literal with an expression, and a node that went through another function are not read.
- `19.0.0/height-auto` and `19.0.0/sizes-physical-index` read the option written on a wrapper element or in an options
  object. In a template they read a literal: `height="auto"`, `:height="'auto'"` (Vue), `[height]="'auto'"` (Angular), an
  array literal or a function in `:col-widths`, `[colWidths]`, and the like, and the same options inside the object
  literal of a `:settings` or `[settings]` binding. A template that binds a name (`:col-widths="widths"`) is not read,
  because the template cannot say what the name holds. In script, `sizes-physical-index` follows a name one hop to a
  `const` array or function of the same file, or to a function declaration. A name it cannot follow (an import, a
  parameter, a `let`) is reported with a message that says the tool could not see what it holds, and a name that holds
  a number, and the literal `undefined`, are not reported.
- A stylesheet that mentions Handsontable anywhere counts as a Handsontable stylesheet, and a comment counts, so a generic
  icon selector (`.changeType::before`) in such a stylesheet is a manual step of `19.0.0/icon-pseudo-element-selectors`,
  not a spot to review. The spots to review are the same selectors in a stylesheet with no mark of Handsontable at all.
- With `--aggressive`, an options object that is also passed to a factory such as Vue `computed()` is reported, not
  rewritten: the tool cannot tell that the factory's result is the grid's, and the entry names the call and its file line.
- A selector is matched without the scoping wrappers of component styles (`:deep()`, `:global()`, `::v-deep`,
  `::ng-deep`, `/deep/`, `>>>`). A selector that a Sass mixin or a template literal builds at run time is not read.
- A Sass map key that names a variable (`'wrapper-border-radius': 6px`) is reported in a stylesheet that builds
  variable names with `--ht-#{$name}`. The tool does not rename the key, because it cannot tell what else reads the
  map. A variable name built in JavaScript (`` `--ht-${token}` ``) is not found.
- The line of a report entry inside a multi-line template literal is the line of the variable. Its TODO marker goes on
  the statement that holds the literal, because a comment cannot sit inside the literal.
- Two JSX elements on one line that a rule flags each get their own `{/* TODO(...) */}` marker, in front of each
  element. The report shows the rule once for the line.
- When a chained run holds two migrations that report one spot (a rule and its twin in a later migration), the entry
  keeps the id, the guide link, and the marker of the earlier rule and says what the later rule says. A marker that an
  earlier run wrote keeps the words it has.
- A factory that builds an options object (`const make = () => ({ ... })`, `function make() { return { ... }; }`, a
  method that returns one) is edited only when every use of it is the grid's: `cells: make`, a call whose result goes
  to `new Handsontable()`, or a `cells()` method of an options object. A result that goes to another function, an export
  (`export const make`, `export { make }`, `module.exports.make = make`), a method of an exported object or class, or
  an unknown call that takes the factory (`register(make)`) keeps the object as it is, and the entry names the use.
- A TODO on a statement that stands on one line, that the run did not change, and that starts its line
  (`if (ready) plugin.saveManualColumnWidths();`, a `for`, a `while`, a label, a declaration, an `export`) goes on the line
  above, and the statement stays as it was, byte for byte. So does a TODO on an array element or a property of a
  one-line object, and on a property of its own line that a line comment trails (`rowHeights: 28, // eslint-disable-line`):
  the comment stays on the line of the property, so a directive for that line still covers it. That holds only in an
  object the run changes nowhere else: when it deletes an option, the object is printed again, and every line comment
  that trails a property of that object moves to the line above, also with `--no-todo`. The printer still lays out three kinds of statement when they get a TODO: one that shares its line
  with other code (`{ call(); }`, `function f() { call(); }`, `a(); call();`), a brace-less `if` with an `else`, or a label,
  that spans lines (`if (a) b();` then `else c();` is printed on four lines), and a statement that a rule changed. Run
  your formatter, or add the braces first.
- A receiver it cannot confirm as a grid instance is not rewritten. A name that holds a grid on one path and something
  else on another is not confirmed either, and neither is a `this.x` inside a function, an object method, or a nested
  class, or in a class that assigns members by a computed key. Such a name is reported, whatever it is called (`hot`,
  `board`). A generic name such as `editor.undo()` that the file never sets from a grid is silent. The same holds for a plugin: it rewrites `saveManualColumnWidths()` and `downloadFile({ columnHeaders })`
  only on `hot.getPlugin('<key>')` (on an instance the file shows) or a variable the file sets from it, and a call on
  any other receiver is reported or left alone. A call whose receiver or arguments can have effects of their own is kept, with a TODO. An
  optional call (`hot.undo?.()`) is reported, not moved, because the plugin method always exists.
- A JavaScript or TypeScript file with mixed line endings (CRLF, LF, and a lone CR in one file) keeps the ending of
  every line the tool did not change. A line the tool adds or changes gets the ending most lines have. The tool finds
  which line of the file a printed line came from by comparing the text of the lines. When an edit sits next to a line
  that the file repeats (two blank lines, say) and those lines end in different ways, the text cannot say which one is
  left, so the tool does not guess: it leaves that file unchanged and reports a `transform-error`. A file that uses one
  ending, a lone CR included, is written in it.
- It never follows a symbolic link, and it never migrates a file whose real path is outside the project directory. A
  link goes to "Skipped files". The one file it writes by your request is the `--report` target, which may sit outside
  the project (`--report ../report.md`) as long as the checks above accept it.
- It writes a changed file to a temporary file in the same directory and renames it over the original, so a full
  disk or a kill during the write leaves the original whole. Just before the rename it reads the file again, and when
  the text is not the text the tool started from (an editor saved while the tool ran) it keeps what is there and
  reports a `write-error`. The mode of the file stays. A read-only file is refused, and so is a file that became a
  link. The new file has a new inode, so a hard link to the old file keeps the old text. A failed or refused write is
  not counted as a rewrite in the summary.
- It runs the `git` found in the directories of `PATH` by absolute path. It skips a `PATH` entry that is empty or
  relative, one that is the directory you run the tool in or lies below it (a link to such a directory too), and one inside
  any `node_modules` directory, because `npm exec`, `pnpm exec`, and `npx` put `<project>/node_modules/.bin` first on
  `PATH` as an absolute entry, and a dependency can plant a program there. On Windows a `git.exe` in the project would
  otherwise run first. A `PATH` entry in a directory above the one you run the tool in, outside `node_modules`, is not
  skipped, and neither is any entry when you run the tool in the root of a file system. When git says that the directory is not a repository,
  it behaves as outside a repository, and so it does when no git is found and no `.git` entry (a directory, or the file
  of a linked work tree or a submodule) stands in the directory or above it. A git that runs and fails for another
  reason (`detected dubious ownership` in a container, a corrupt repository), a git that cannot be started, a "not a
  git repository" answer where a `.git` entry stands in the directory or above it (a corrupt `.git/HEAD`), and no git
  on `PATH` inside a repository, are different: the tool cannot tell a clean tree from a dirty one, so a run that writes stops with exit code 2 and
  says what happened (git's message, or that git was not found). `--allow-dirty` runs without the check, and
  `--dry-run` previews; both read the files without git and say so. It asks git in English (`LC_ALL=C`), so a
  translated message is not read as a failure.
- It edits `package.json` by text offset, so only the changed values and one added line differ. When it cannot
  find a value in the text in a way that agrees with the parsed file (a repeated key, say), it reports the step
  instead of editing.
- It edits a stylesheet (`.css`, `.scss`, and a Vue `<style>` block) by text offset too, so only the renamed names and
  the inserted `/* TODO(...) */` comments differ: comments, strings, and spacing keep their bytes. A declaration whose
  value holds a comment is reported, not edited.
- A `.vue` file is read block by block. `less`, `stylus`, `sass`, and `src=` blocks are not read. They are listed
  under "Skipped files", and so are Less, Stylus, Sass, PostCSS, Svelte, Astro, and MDX files that name Handsontable or
  a theme variable.
- A file that does not parse is skipped and reported, and the run exits with code 1.
- It handles `.js`, `.jsx`, `.mjs`, `.cjs`, `.ts`, `.tsx`, `.mts`, `.cts`, `.vue`, `.css`, `.scss`, `.html`, `.htm`,
  and `package.json`.
- It does not install packages. After it edits `package.json`, run your package manager.
- When a rewrite adds or removes a key, the printer reprints that object: a one-line object can spread over several
  lines, a blank line can appear around a multi-line key, and a trailing comma can go. A removed option leaves its
  TODO above the next property, or the previous one when it was last. Run your formatter afterwards.
- A TODO marker on a one-line array element (an object in `columns`, say) is one added comment line, and the element
  keeps its layout. When only white space and block comments precede the element on its line (`/* fx */ { ... },`),
  the marker goes on a line above that line and the comment stays with the element. When the element is also
  rewritten, is wrapped in parentheses, or spans several lines, the printer reprints it as described above.
- A statement the printer prints again can change in small ways that do not change its meaning: it gets a `;` when the
  file wrote none (the changed `import` and the statements that stand next to an added call), a directive such as
  `'use client'` gets a `;` too, and a multi-line `import` that gets a name is joined into one line. The tool does not
  change the printer for these, so run your formatter afterwards.
- A tab-indented file keeps its tabs: a statement the printer prints again, next to a removed call or a changed
  object, is indented with tabs, and so is every added line. The width of a space indent comes from the file.
- A string or template literal that a rule did not edit keeps its bytes, even when the printer reprints the object
  around it. This matters for a literal that spans lines (a template literal, a string with a line continuation, a
  JSX attribute string), because the white space inside it is part of the value. The tool checks every file it
  prints: it reads the literals of the printed text again and compares them with the ones it meant to write. A
  literal that the printer re-indented is put back as it was. When a literal is lost or cannot be put back, the tool
  reports a `transform-error` and leaves the file alone. A literal that a rule does edit (a `--ht-` variable
  renamed inside a template literal) changes only the renamed name.
- A shebang line, a byte order mark, and the comments and directives before the first statement (a license header,
  `// @ts-check`, `'use client'`) stay where they are when a rule prints the first statement again. The tool compares
  the printed file with the source, and when a comment or a directive of that start is lost or reordered it leaves the
  file unchanged and reports a `transform-error`. A comment the tool adds goes after them, or above a directive for the
  next line (`// eslint-disable-next-line`, `// @ts-expect-error`, `// prettier-ignore`), which keeps its line.
- A removed call that is a whole statement is cut out of the text, so the statements around it keep their lines, their
  blank lines, and their spaces. Its line goes with it when it stood alone. When it shared a line, it goes with the run of
  spaces that set it apart (`a(); call(); b();` becomes `a(); b();`). Its comments stay where they stood, so a block that
  held nothing else is left with its two braces on lines of their own, and a blank line around the statement stays. When
  another change makes the printer lay out the same list again (an import split in two, say), the printer puts two
  statements that shared a line on lines of their own.
- When an import goes away because it was merged into another, it is cut out of the text like a removed statement:
  the statements around it keep their bytes, blank lines, comments, and the style of their semicolons, and statements
  that shared its line stay as written (`a(); import x from 'y'; b();` becomes `a(); b();`). The comments of the removed
  import (a line above it, a trailing note, a JSDoc block) move to the import that took its name. When another change
  makes the printer lay out the same list again (an import split in two, say), the printer puts two statements that
  shared a line on lines of their own.
- A wildcard re-export (`export * from 'handsontable/plugins/columnSorting'`, `export * as ns from ...`) of a module
  whose names a rule renames or removes gets one entry per rule: every file that imports from the barrel gets the new
  names. The files that import from the barrel are not read. A JSDoc type (`@param {Config}`) that still says the
  old name after an import rename is reported, not edited, because the tool never edits a comment.
- The tool reads one `package.json` above a folder of the run only for its note: `migrate src --to 18.0` migrates the files
  under `src`, names the `package.json` above it that still asks for an older version, and does not edit it.
- An Angular inline template (the `template` of `@Component`) is read like an `.html` page: its options are reported
  and nothing in it is edited. A template with an expression (`${}`) is read with the expressions as spaces, so a
  reported line after a multi-line expression can be off. A template that another module builds is not read.
- A `--ht-` name inside `url()`, a quoted string, or outside `var()` in a stylesheet value is reported and not renamed.
  The variable definition and every `var(--ht-...)` are renamed.
- In a run that crosses a migration and the one after it, a spot that both report is reported once, under the earlier
  migration, with one TODO. When you run the later migration over code the earlier one marked, the spot is reported
  again and no second TODO is added.
- A key that a spread follows is not renamed or moved, because the spread can set it again and win
  (`{ columnHeaders: false, ...opts }`). A key after the spread is.
- A `--ht-` string that is the key of an object that is not a style (`cssVars['--ht-wrapper-border-radius']`, a map of
  your own) is reported and not renamed, because the code that reads the map is not in sight. The keys of a `style`
  prop, of an object named for styles, and of `el.style[...]` are renamed, and so is every string that is not a key.
- A `date` or `time` column with no format is found in script code, not in a template, and only when no spread of
  something the tool cannot read could set the format.
- A TODO next to a JSX element never changes the text the JSX renders: the printer's trimming of white space and decoding
  of entities is undone for every text that is not blank. A text it cannot match to its source makes the tool leave
  the file alone with a `transform-error`.
- `hyperformula` is not added to a package when a `package.json` above it declares it at a range that does not allow
  `^3.0.0`. The report names that file, which the tool does not edit.
- A `cells` function the tool cannot read (see "How confidence works") is not checked. A `cells` function from another
  file, or one handed in as a parameter, may still set removed options, so search for them by hand.
- After a rewrite, a default import can become unused. The tool does not remove an import that may be needed for its side
  effects, so your linter reports it.
- Moving `numericFormat.culture` to `locale` can leave `numericFormat: {}` behind. The tool keeps it on purpose: in
  18.x an empty object formats with the `Intl.NumberFormat` defaults (digit grouping on), while no `numericFormat`
  at all uses a plain format without grouping. Delete the empty object yourself when you want the plain format.
- `export ... from 'handsontable/common'` and dynamic `import('handsontable/common')`, including the ones in JSDoc
  comments, are reported and not rewritten.
- Template code (Vue, Angular, and HTML templates) and the inline scripts of an HTML page are reported and not
  rewritten. A Vue file is read when it names `handsontable` or a `--ht-` variable, or when it uses a `<hot-table>`,
  `<hot-column>`, `<HotTable>`, or `<HotColumn>` tag, so a template-only component with a globally registered
  wrapper is reported too. Any other Vue file is not read at all.
- Assignments such as `column.numericFormat = {...}`, `setCellMeta(row, col, 'correctFormat', ...)` calls, and
  `setCellMetaObject()` calls on a receiver the tool cannot confirm as a grid instance are reported and not rewritten.
- It does not edit `overrides`, `resolutions`, `pnpm.overrides`, `npm:` aliases, or CDN URLs. It reports the ones that
  hold Handsontable or a wrapper below the target version, and the ones that install it from a git repository or a URL,
  as it does for a dependency with such a spec.
- It does not edit `peerDependencies`. A peer range is the contract of a package with its consumers, and raising it
  drops the older versions for every one of them, so the report names the range and says how to widen it. A peer range
  that already allows the target gets no entry.
- It does not edit a `catalog:` or `catalog:<name>` spec, or `pnpm-workspace.yaml`. The range lives in the catalog, so
  the report says to set it in the `catalog` (or `catalogs.<name>`) section of the nearest `pnpm-workspace.yaml`, not
  in `package.json`, where it would take the package out of the catalog. It reads that file with a line scan for the
  block form, names the current entry, and stays silent when the entry already admits the target. A catalog it cannot
  read (flow style, an anchor) gets the generic text.
- A git tree check needs git. Without it the tool treats the directory as a plain folder.

## Contributing

Behavior comes from data: one manifest per release in `versions/`, read by generic transforms. To add a rule or a
migration, read [`AGENTS.md`](./AGENTS.md).
