# AGENTS.md — Playwright functional E2E tier (`tests/`)

Functional, real-browser E2E for the whole monorepo lives here (`e2e/*.spec.ts`).
Visual regression is a separate package (`visual-tests/`). Task workflow: the
`handsontable-playwright-e2e` skill. Setup and commands: [`README.md`](./README.md).

## The matrix — six projects, two axes

- `theme` (main / horizon / classic) × `bundle` (`umd` = `dist/handsontable.js`,
  `full-min` = `dist/handsontable.full.min.js`) → projects `e2e-<theme>` and
  `e2e-<theme>-min` — the shape the Puppeteer legs have on the full-matrix runs
  (`test:e2e` / `test:production`; a pull request runs that suite on UMD × main alone).
- A spec runs on `e2e-main` only unless its top-level blocks declare the
  axes it is sensitive to (`THEMES_TAG`, `BUNDLES_TAG`; "Declaring the legs"
  below). Author against `fixtures/test.ts` (`import { test, expect } from
  '../fixtures/test'`), destructure `{ page, theme, bundle }`, and pass both
  to the page object: a spec is parametrized by the project that runs it,
  and the tags say which projects do.
- **A test of a motion the classic theme never runs carries `MOTION_TAG`**
  (`fixtures/test.ts`) beside `THEMES_TAG`, and the `e2e-classic` projects leave
  it out, on the full matrix too (`legGrep()` in `lib/leg-declarations.mjs`). `.skip` is banned, and
  remapping the classic legs to another theme only repeats that theme's runs.
  Prove the classic theme's instant behavior in a `THEMES_TAG` test without
  `MOTION_TAG`.
- **`page.clock` does not drive CSS transitions or animations: they run on real
  time.** A transition read a few round trips after it started can be over on a
  slow run, and a finished transition is gone from `getAnimations()`. Pause it
  the moment it starts (a `MutationObserver` whose callback calls
  `getAnimations()` and pauses, as `SheetsBarPage.holdTransitions()` does), then
  seek it. A CSS animation with `fill-mode: both` stays listed after it ends.
- **Local gates run `e2e-main` (plain UMD) only** — pre-push, the Claude Stop
  hook, and `npm run test:e2e` are pinned there; the `-min` legs are CI-only.
  (`e2e-main` used to load `full.min` — never assume the hooks cover min.)
- **In CI a long leg runs in shards, and a shard is a job, not a leg.** `e2e.yml`
  lists every leg and shard as one explicit matrix row (`main` in 3, `horizon`
  and `classic` in 2, the `-min` legs and the engines job whole), each shard
  running the same project with `--shard=<i>/<n>`; `fullyParallel` is on, so
  Playwright deals the tests out one by one, and a serial `describe` stays
  together. The config pins the CI worker count (`workers`, 4 on the 4-vCPU
  runner), which is what the shard counts were derived at; a local run keeps
  Playwright's default, and the engines config pins its own 2 (the measurement
  was Chromium's). Four things follow. A shard's artifacts carry `-s<i>`
  (`playwright-report-main-s2`, `playwright-durations-main-s2`), and the
  test-health collector folds a leg's durations parts back into one leg record
  (wall-clock = the longest shard; a push with a part missing is left out of the
  budget), while the flake ledger's `leg` stays the project the test ran on. The
  quarantine reporter decides each shard's exit status on the tests it saw: the
  cap of six is counted per shard, so `lib/__tests__/quarantine-policy.test.mjs`
  counts the tree's quarantined tests against the cap too (one test at a time,
  never a describe), and the `quarantined-flaky` output is the shard's. "Re-run
  failed jobs" re-runs the red shard alone; the collector records the leg at the
  latest attempt from that shard's new part and the others' first-attempt parts.
  And a shard that lands on no test is NOT Playwright's own red: it skips "No
  tests found" whenever `--shard` is set, so the quarantine reporter fails a run
  that saw no test; the flag that would turn an empty leg green stays banned.
  Changing a shard count or the worker count is a measured change:
  `.github/scripts/__tests__/e2e-legs.test.mjs` pins both, `DURATIONS_LEGS` in
  `.github/scripts/lib/playwright-durations.mjs` must follow the matrix (its
  test derives the table from the rows), and the budget on the durations page
  starts over, since it counts only the records of a leg's latest shape.
- `handsontable.full.js` and `handsontable.min.js` are deliberately untested
  here, and on the E2E nightly.
- **A PARTIAL build leaves the `-min` legs on the PREVIOUS bundle, and they
  fail without saying so.** `npm run build:umd` writes `dist/handsontable.js`
  only; `dist/handsontable.full.min.js` comes from the separate
  `build:umd.min`. So after `build:umd` the three `umd` legs carry the change
  and the three `-min` legs still run the code from before it — same spec, same
  machine, opposite verdicts. **Read the failures PER LEG before calling
  anything a race:** `45 failed / 90` on `--repeat-each=15` is not "50% flaky",
  it is 3 legs × 15 failing every time. A failure count that is a multiple of
  the repeat count is worth checking per leg for exactly that shape — it is a
  prompt to look, not a verdict, since a genuine one-in-three race across 90
  runs lands on 30 often enough. Always `npm --prefix handsontable run build`
  (the full task, which also runs the strict `postbuild`) before a cross-leg
  run, and confirm both files moved with
  `ls -l handsontable/dist/handsontable.js handsontable/dist/handsontable.full.min.js`.
  Then **re-run before concluding "the code was fine"**: a clean 3-red/3-green
  split by bundle is equally consistent with a real difference in bundle
  CONTENT, because the `-min` legs load `handsontable.full.min.js` with
  HyperFormula and Formulas registered. Only the same legs going green on a
  verified full build separates staleness from a genuine full-bundle
  difference. Both shapes were seen on one ticket. The staleness one cost
  DEV-2756 a ticket — a deterministic `-min` failure filed as load-dependent
  nondeterminism, where a full build then passed 90/90 on all six legs. The
  content one showed up on the same branch minutes later, on a verified full
  build: after `updateData()` discards a stranded editor, `getActiveEditor()`
  is `null` on `umd` and a fresh editor at row 0 on `full-min`, so an assertion
  on the editor reference split exactly along the bundle axis with nothing
  stale involved. **Assert the observable outcome** — committed changes, source
  data — rather than which internal objects survived, and where a difference is
  real, say so in the test instead of pinning one bundle's answer. A real one is
  still a defect: that editor split is tracked as DEV-2862, since the fixture
  enables no Formulas and only the bundle differs.
- **A stylesheet edit needs BOTH bundles rebuilt, not only the stylesheet.** The
  bundles inline the base stylesheet (`src/styles/handsontableStyles.js`, which
  `build:styles` rewrites) and inject it as a `<style>` after the fixture's
  `<link>`s, so for a declaration both copies carry, the bundle's copy wins the
  cascade. After `build:styles.min` alone, `handsontable.min.css` on disk shows
  the new value while every leg still renders the old one — measured on the row
  resize guide's `margin-top`: 4px in the stylesheet, 5px computed, and the spec
  that guards it stayed green on the planted bug. `build:umd` refreshes the three
  `umd` legs only; the three `-min` legs load `handsontable.full.min.js`, which
  only `build:umd.min` rewrites, so a planted CSS bug rebuilt with `build:umd`
  alone goes red on `umd` and stays green on `-min` — the same misread, split by
  bundle. Rebuild `build:umd` and `build:umd.min`, or run the full `build`
  (`handsontable/AGENTS.md`, Build). An additive rule takes effect from the
  stylesheet alone, which is what makes the trap look intermittent.
- **Never hardcode a row or column index that sits near the edge of the
  rendered band.** Each theme's padding feeds `autoColumnSize`, so the same
  content measures differently: in `width-window-scroll.html` (500px wide, 30
  columns) a data column is 63px on `classic`, 70px on `main`, and 78px on
  `horizon`, so after the same 400px holder scroll the master renders columns
  7–14, 6–12, and 6–11. Column 12 is the LAST one `main` renders there and does
  not exist on `horizon` — and the local gates only run `e2e-main`, so the spec
  went green locally and failed in CI with `element(s) not found`, which says
  nothing about the behavior under test (DEV-2789). Read the rendered range out
  of the DOM and pick from it (`WidthWindowScrollPage.renderedColumns()`), or
  scroll to an edge so the target is the first or last index by construction
  (`scrollHolderToEnd()`). Row heights are the same trap on the other axis,
  with more room to spare: a window scroll far larger than the viewport leaves
  the target row well inside the band on every theme, which is why `cell(40, 3)`
  after an 800px window scroll in the same spec is safe. Distance from the
  band's edge is what decides, not whether the index is written down.
- **The same trap applies to any assertion about WHICH SIDE a popup opens on.**
  A dropdown editor's list is as tall as its rows, so the theme decides whether
  it fits below the cell or has to flip above it: the same grid flips on
  `horizon` and does not on `main`. Because every local gate is pinned to
  `e2e-main` (and the legacy Jasmine runner defaults to `main`), a spec that
  pins the side goes green locally and reds one CI leg, with a message full of
  coordinates that says nothing about the cause — a Playwright spec on the leg
  its `THEMES_TAG` declares, on the pull request; a legacy spec on the E2E
  nightly or the rc path, since pull requests run that suite on `main` alone.
  That is how `E2E / UMD (theme: horizon)` went red on #13417 while the other
  two themes passed, when the six legs still ran on every pull request. Assert
  **adjacency** instead: the popup touches the cell on one side
  or the other. Leave "which side, and does it leave the grid" to a spec whose
  grid is deliberately shaped to force that outcome on all three themes, and
  run it on all three (`--theme=horizon`, `--project=e2e-horizon`).
  `e2e/submenu-position.spec.ts` is that shape for menus: its fixture's menus
  are three and two items long, so every point it opens a menu at clears or
  misses the room the menu and its submenu need by 56 px or more on every
  theme, more than a row. With the full default item list that margin
  collapses: from the top-left corner the Alignment submenu has 142 px to
  spare below on `main` and 5 px on `horizon`, one row-height change from
  flipping.
- **An RTL fixture the WINDOW scrolls needs an RTL document, not only an RTL
  grid.** A `layoutDirection: 'rtl'` grid inside an LTR page is laid out with
  its inline start at the far end of the page, so the page opens on the grid's
  LAST columns and cell (0, 0) is never rendered: `goto()` dies on a missing
  cell. Set `<html dir="rtl">` too, as a real RTL page does; the window then
  scrolls toward the inline end with a NEGATIVE `scrollX`, which is the
  arithmetic a window-scroll branch has to get right
  (`e2e/handsontable-editor-list-position.spec.ts`, whose RTL window case
  caught exactly such a bug: the list's flip added the viewport position of the
  grid's LEFT edge to a distance measured from its right edge, so every list
  flipped once the page was scrolled toward its inline end). Such a case must
  SCROLL the window, not only render the RTL page: at `scrollX` 0 that bug made
  no difference. And give it a layout where the grid root is not exactly as
  wide as the viewport (that spec's `?inset=start`), or `scrollX` and the
  root's width can stand in for the right terms and pass.
- **A SHORT fixed-height fixture has no room to spare on the row axis, and
  `hover()` turns that into a delayed failure somewhere else.** Playwright
  scrolls a target into view before pressing it, so a `cell(row, col)` locator
  is not only a position — it is a potential scroll. In a 260px grid,
  `cell(5, 3)` is inside the band on `main` and `horizon` and below the fold on
  `classic`; hovering it there scrolled the holder far enough to unrender row 1,
  and the step that failed was a LATER hover over row 1, which timed out after
  20s with `waiting for getByTestId('cell-1-1')` — a missing element, pointing
  at neither the scroll nor the theme (DEV-2871). Two rules follow. Pick a cell
  that cannot move: one a row or two below the header, in a column the fixture's
  own floating UI does not cover. And remember the sibling failure with the same
  symptom — a cell a portal element (a comment editor, a menu) is painted over
  cannot receive the pointer either, so `hover()` waits out the whole timeout on
  an element that is present and visible. Centralize the choice in one page-object
  method so the reasoning is stated once
  (`CommentsEditorResizePage.hoverCellWithoutComment()`).
- **A last dropdown option's unclipped centre is not a theme-stable hit-test.**
  Horizon's menu-item padding is 8px (main is 4px), so the same four-row
  multiselect list that fits on `main` is height-constrained by
  `updateDimensions` and the last `<li>` sits below the dropdown's
  `overflow: auto` fold. `getBoundingClientRect()` still reports that row;
  `elementFromPoint` at its centre hits the page (`HTML`) while the list is
  correctly placed and scrollable (DEV-1198). Hit-test a painted control
  (`MultiselectOpenLeftPage.firstOption()` / the search field), not the
  last row. The last-column open-left contract still fails without the
  product flip: the first option is ~350px wide, so its centre sits past
  the grid's `overflow: clip` when the list stays left-aligned with the
  last cell.

## Declaring the legs

A spec runs on `e2e-main` (the main theme, plain UMD) only, unless its top-level blocks say
otherwise. Most specs assert DOM or API facts that cannot differ by theme or bundle, so the six
legs used to run the same tests six times for one answer. A spec declares the axes it is
sensitive to with a tag on EVERY top-level `test.describe()` and every bare top-level `test()`:

```ts
import { test, expect, THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';

test.describe('the editor follows its cell', { tag: THEMES_TAG }, () => { … }); // + e2e-horizon, e2e-classic
test.describe('formulas move with cells', { tag: BUNDLES_TAG }, () => { … }); // + e2e-main-min
test.describe(`drag (${direction})`, { tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => { … }); // all six
test('fills its container', { tag: THEMES_TAG }, async({ page, theme, bundle }) => { … });
```

- **Every top-level block of a file carries the same leg tags.** A spec is declared as a whole:
  its page objects and fixtures are scanned as a whole, and a tag on one describe of three would
  run the other two on one leg while the file claims otherwise. A leg tag on a nested block is an
  error. A top-level `test(title, quarantined(…), body)` cannot carry a leg tag (the helper
  returns the details object), so it is the no-tag shape: fine in a file that declares nothing,
  and in a file that declares an axis it goes inside a describe that carries the file's tags.
- **Only the constants, never the strings.** `{ tag: '@themes' }` is one typo from a spec that
  silently runs on one leg: Playwright accepts any string as a tag, and `{ tag: undefined }` from
  a misspelled or missing import too. `.eslintrc.cjs` bans the bare string and its template twin,
  and the sweep below refuses an identifier it cannot resolve. `@core`, `@walkontable`,
  `CROSS_BROWSER_TAG` and `CLIPBOARD_SHORTCUT_TAG` stay free-form and sit in the same array, on
  one line (the engines pin reads that line).
- **What needs `THEMES_TAG`:** anything the theme stylesheet decides – a computed style, a design
  token (`--ht-*`), a branch on the theme (a comparison on either side, a lookup keyed by it, a
  `switch`, a membership test, a string test such as `htTheme.startsWith(…)`, on `theme` or
  `this.theme`), the theme class, a hit test (`elementFromPoint`, `elementsFromPoint` and the caret
  ones: what sits under a point depends on paddings and sizes), a pixel assertion (`boundingBox()`,
  `getBoundingClientRect()`, `offsetWidth`, `toHaveCSS()` compared to a value) wherever the read
  sits – in the spec, in a page-object helper whose result the spec compares to a literal, or in an
  `expect()` inside the page object – a pointer aimed a fixed number of pixels from a box edge
  (`box.x + box.width - 4`: whether that lands past a label is the theme's padding), and every trap
  the matrix section above describes (band edges, which side a popup opens on, a short fixed-height
  fixture). **What needs `BUNDLES_TAG`:** HyperFormula and the Formulas plugin
  (the plain UMD loads the engine as an external script, `full.min` bakes it in), a branch on the
  bundle (a fixture that picks a file by the bundle's name, `htBundle.indexOf('.min.')`, is one),
  and the load surface the minified full bundle changes (an AMD loader, Trusted Types, a
  shadow root, an iframe, DOMPurify, the license bar). Both bundles build from the same
  `src/index.ts`: `full.min` adds the HyperFormula global, minification and the vendored
  `regexp-to-ast` wrapper, and neither ships numbro, moment, pikaday or a language pack. A page
  object's argument check that compares to the bundle names (`bundle !== 'umd'`) reads as a branch
  to the sweep, which cannot tell a throw-only guard from a behavior branch: such a check lives in
  `fixtures/bundle.ts` (`assertKnownBundle()`), one of the three files the sweep does not read.
- **The sweep enforces the explicit markers.** `lib/__tests__/leg-declarations.test.mjs` (root
  `test:tooling`; pre-push runs it when a spec, a page object, a fixture or the lib changed) reads
  every spec, the page objects it imports transitively, and the fixture HTML those name, and fails
  a spec that hits a marker without the tag: `theme-compare`, `computed-style`, `css-token`,
  `theme-class` (spec and page objects only; a fixture's own param block builds the class),
  `hit-test`, `geometry` (spec text only, or one base page object's `boundingBox()` helper would
  force the axis on everything that imports it), `pointer-offset`, `geometry-helper`, `formulas`,
  `hyperformula`, `bundle-compare`. The two geometry markers that read page objects are narrow on
  purpose: a page object that measures forces nothing until a spec, or the page object itself, decides
  an outcome with what it measured. `pointer-offset` is a coordinate of a `mouse.click()`,
  `dblclick()`, `move()`, `touchscreen.tap()` or an `{ x, y }` point that adds or subtracts a whole
  number of pixels to a box edge or size, written in place or kept in a variable first. The offset has
  to sit beside the box term: a fraction of the box (`box.width / 2`) scales with the box, and
  arithmetic inside an index or a call's arguments (`cells[i + 1].x`) moves no edge. A locator
  action's `position`, `sourcePosition` or `targetPosition` is measured from the element's corner
  already, so a non-zero number there is an offset by itself (`click({ position: { x: 5, y: 5 } })`).
  `geometry-helper` is a page-object function that reads a box or a size, directly or through another
  such function, and is not declared to return only strings, locators or nothing; a getter and an
  arrow function kept in a class field count as methods. It hits where an `expect()` compares its
  result to a literal: a number, a `SCREAMING_CASE` constant, a boolean, or an array or object holding
  a number (`toMatchObject()` included). `toBeTruthy()` and `toBeFalsy()` count on a helper declared to
  return a boolean only; on a box they say no more than that the element exists. The result counts as
  a whole: every property of it, a count returned beside a size included, so a spec that compares
  only such a count says so with an ignore. A variable carries the result through arithmetic and
  `Math.*()`, never through another call's arguments. A call resolves the way the code does:
  `this.x()` in its own class or one it extends, a receiver the spec types (`new GridPage(…)`,
  `grid: GridPage`) in that class, a bare call or a namespace import to a module function. Any other
  receiver counts only when every function of that name reads geometry, so a generic name such as
  `cell()` decides nothing on a guess. A function nested inside another is part of that one's body,
  never a helper of its own. `toBeGreaterThan(0)` (the box is laid out), a subject ending in
  `.length` and a comparison between two reads are not hits. A band-edge index (the matrix trap) is
  no marker: whether row 6 is on screen depends on the fixture's height and the theme's row
  heights, which the text does not say. A spec that hits that trap joins `THEMES_CANARIES` in the
  sweep test, which keeps it declared. A
  marker that does not mean sensitivity here is opted out in the SPEC file, never in a shared page
  object: `// leg-declarations: ignore <marker-id> -- <why>`, with ten or more characters of why; a
  stale, redundant or misnamed ignore fails the sweep. `e2e/color-scheme-density.spec.ts` is the
  example: its fixture pins `ht-theme-main` on every leg and the engine builds its CSS at runtime,
  so `BUNDLES_TAG` alone and `ignore computed-style`. Declaring an axis anyway is always legal, and
  a spec the markers miss but the matrix traps describe declares it all the same.
  `e2e/leg-declarations.spec.ts` (no browser) proves on every pull request that the projects
  Playwright lists for each test are the ones its tags say, and that the tags Playwright sees are
  the ones written in the source.
- **The nightly is the safety net, and a nightly-only red means an undeclared axis.** `E2E nightly`
  (`.github/workflows/e2e-nightly.yml`, weeknights on develop; the rc/stable publish path and a
  master or `release/**` push do the same) runs every spec on all six legs with `HOT_E2E_FULL_MATRIX=1`. A test red
  there and green on pull requests runs on a leg its spec did not declare: declare the axis, never
  quarantine it. (The same run expands the frozen Jasmine suite to its six legs, through e2e.yml's
  `jasmine-full-matrix`; a pull request runs that suite on `UMD (theme: main)` alone, so its
  nightly-only red is a theme- or bundle-only failure, never an axis to declare: `fails alone` in
  its record is fixed or migrated before the next RC cut, `passes alone` is a migration ticket –
  handsontable/.ai/TESTING.md, "The Jasmine suite is frozen".) The flake ledger records the
  nightly's tests with `branch: develop`, and
  `node scripts/leg-replay.mjs --list test-results/list.json` (after
  `npx playwright test --list --reporter=json > test-results/list.json`) replays the ledger against
  the declared tree, names the declaration every off-main red asks for, and exits 1 on a miss.
- **Locally:** `npx playwright test` runs the declared shape;
  `HOT_E2E_FULL_MATRIX=1 npx playwright test e2e/<spec>.spec.ts` runs one spec on all six legs;
  `--project=e2e-horizon` on an undeclared spec says "No tests found", by design – there is no
  `--pass-with-no-tests` anywhere, so an empty leg is a red job, never a green one that ran
  nothing (an empty shard of a sharded leg, which Playwright would pass, is failed by the
  quarantine reporter), and the sweep keeps every declaration shape in use so no leg is ever empty. The engine
  legs ignore the declarations: every `@cross-browser` spec runs on Firefox and WebKit whatever its
  leg tags say.

## The engine legs (Firefox, WebKit)

- The six projects above are Chromium. Tests tagged `@cross-browser` run on Firefox and WebKit as
  well: `{ tag: CROSS_BROWSER_TAG }` on the `test.describe` (`fixtures/test.ts`), picked up by the two
  projects of `playwright-engines.config.ts`, `e2e-firefox` and `e2e-webkit`, on the main theme and
  the plain UMD bundle. CI runs that config in one job, `E2E / Playwright engines (Firefox, WebKit)`,
  at 2 workers (the config pins it; the Chromium legs' 4 were measured on Chromium, and a contention
  flake here would hold back Visual and the publish paths).
  The visual suite's cross-browser leg photographs on the develop seed, master and release candidate
  pushes, the nightly, and pull requests that change the visual tier, so on any other pull request
  the job is the only Firefox and WebKit run of the grid. On a pull request a red engine leg also
  holds back the whole Visual stage, which needs `e2e` and runs only when nothing failed. `e2e.yml` is
  shared, so the job also runs on every develop push and in the release candidate test runs: a red
  engine leg holds back that develop push's experimental publish, and blocks a release candidate.
- Tag a test whose behavior an engine could get wrong on its own: real key presses (the Tab order,
  undo and redo shortcuts), pointer gestures (header clicks, drags, the fill handle's double click),
  focus, and layout read back from the DOM. The specs that replaced the cross-browser visual
  captures' photographed states (DEV-3257) are tagged, and
  `.github/scripts/__tests__/playwright-engines.test.mjs` keeps them tagged and keeps the config
  filtering by the tag and inheriting the base config's CI flake settings and reporters.
- A separate config, so that `npx playwright test` without `--project` (the six legs, as declared)
  never needs the engines installed. To run a tagged spec on them locally, install them once for this package's
  Playwright and name the config:

  ```bash
  cd tests
  npx playwright install firefox webkit
  HOT_TEST_PORT=8131 npx playwright test --config playwright-engines.config.ts e2e/<spec>.spec.ts
  ```

  The local gates (pre-push, the Stop hook) run `e2e-main` only, so an engine failure first shows in
  CI unless you run it. Before calling a tagged test deterministic, repeat it on the engines as well
  as on the six legs (`--config playwright-engines.config.ts --repeat-each 20`, and
  `HOT_E2E_FULL_MATRIX=1` for the six, since a spec runs only the legs it declares otherwise). A pass on macOS
  does not prove a keyboard shortcut on the Linux runner: `ControlOrMeta` is Meta on macOS and
  Control in CI, and WebKit handles the two differently (the clipboard bullet below).
- **Firefox cannot start in the job's container without `HOME=/root`.** The container runs as root,
  and GitHub points `HOME` at `/github/home`, which belongs to the image's `pwuser`; Firefox refuses
  to run as root under a home it does not own, so every Firefox test fails at launch (36 of 36 on the
  job's first run). The run step sets `HOME: /root`, and the engines test pins it.
- **Linux WebKit copies, cuts and pastes nothing on a real shortcut.** Playwright's WebKit takes a
  shortcut's editing command from the macOS key map alone, so on the Linux runner a real Ctrl+C, X or
  V reaches the page as a key press and nothing more (all three clipboard tests failed there, on both
  attempts, while they pass on macOS WebKit). A test that uses one carries `CLIPBOARD_SHORTCUT_TAG`
  beside `CROSS_BROWSER_TAG`, and `e2e-webkit` leaves it out on every platform, so a local run and CI
  run the same tests. Reading the clipboard back needs `clipboard-read`: Playwright grants it on
  Chromium and WebKit and rejects it on Firefox (`Unknown permission`), and it rejects
  `clipboard-write` on Firefox and WebKit. So `clipboard-between-grids.spec.ts` asks for
  `clipboard-read` on Chromium alone (`test.use({ permissions: async({ browserName }, use) => … })`)
  and reads the clipboard back there; elsewhere the paste landing the copied value shows the copy.
- **The clipboard outlives a test.** Each test gets a fresh context, not a fresh clipboard, so a copy
  that writes nothing still pastes whatever an earlier test, or an earlier repeat of the same test,
  left there. Copy a value no earlier run copied: both clipboard specs write a run-unique value into
  the source cells first (`randomUUID()`), which proves the copy on every engine, read-back or not.
- **A native undo or redo in a text field has the clipboard's trap, and the native date input has its
  own.** Ctrl+Z and Ctrl+Shift+Z inside the open text editor are the textarea's own undo, which Linux
  WebKit never runs on a real shortcut, so `text-editor-native-undo.spec.ts` carries
  `CLIPBOARD_SHORTCUT_TAG` beside `CROSS_BROWSER_TAG`: Firefox runs it and WebKit does not. The date
  editor's picker takes the keys while it is shown, and Escape closes the picker and leaves the editor
  open in Chromium but closes the editor in Firefox and WebKit, so `date-editor-native-input.spec.ts`
  carries no engine tag and runs on the Chromium legs its leg tags declare only.
- **Tab past a page's last focusable element leaves the document in Chromium and WebKit, and goes nowhere
  in headless Firefox.** There `document.hasFocus()` turns false; headless Firefox has no browser UI to
  move the focus to, so it stays on the cell. Assert what the grid draws after the exit (no selection, no
  highlighted cell or header), which every engine agrees on, rather than where the focus went
  (`shared-demo-keyboard-navigation.spec.ts`).

## Fixture contract (never get these wrong)

- **Every grid takes the internal test key, and a lock fails the test.** A fixture loads
  `/tests/fixtures/demo/test-license-key.js` before the grid and passes `licenseKey: window.htTestLicenseKey`,
  and so does a grid a spec builds in `page.evaluate`. Since 19.0 a grid without a valid key mounts behind
  the license lock: API reads pass while clicks, focus, screenshots and axe scans meet the lock. The `page`
  fixture in `fixtures/test.ts` fails a test that passed after its page showed a `.ht-license-lock`, in any
  frame (`fixtures/licenseLockGuard.ts`). An init script reports each lock as it mounts, so a lock counts
  even when the test destroyed its grid, navigated the frame away, or closed the page, once the report has
  reached Node. The guard's `page.close()` makes one round trip first, so a report in flight lands (WebKit
  drops it otherwise); a report sent in the test's last step can still be in flight at teardown. A frame a script built with
  `document.open()` is read at the end instead. An error reading a frame fails the test, unless the frame
  went away. A test that failed gets the lock as a `license-lock` annotation, not a second failure. A lock
  inside a shadow root is not seen.
  A page asks for a license state on purpose in one of two ways: it is one of the license pages
  (`license-branding`, `license-bar`, `license-capabilities`, `xlsx-license`), or it is opened with a
  `?license=` value other than `test` (`side-layout-slots.html?license=trial`,
  `trusted-types.html?license=invalid`). A new page that needs a lock takes the second way.
- Fixtures are standalone HTML under `fixtures/demo/`, served statically. Every
  fixture MUST copy the fail-loud param block from `demo/grid.html`:
  `?theme=`/`?bundle=` map through fixed allowlists to LITERALS (no XSS); an
  absent param keeps the default (main / plain UMD), an unknown value THROWS —
  a config typo must be one red leg, never a silently mislabeled green one.
  Never hardcode a bundle `<script src=…>`.
- Thread `bundle` end-to-end: fixture allowlist → page-object constructor
  (`(page, theme = 'main', bundle = 'umd')`) → `goto()` query params → spec
  destructure. Miss one link and a leg silently tests the wrong build. The
  constructor default is what hides it: omit `bundle` in the spec's
  `test.beforeEach` and every leg loads plain UMD, so the `-min` legs go green
  without ever touching the minified bundle. The option is typed `Bundle`
  (`fixtures/bundle.ts`); where another positional argument follows `bundle`,
  type the parameter with it too, so a value in the wrong slot is a type error
  rather than a bad `?bundle=` (`NumericGridPage`).
- **A fixture's own `ready` flag does not prove the bundle loaded.** The
  `document.write`-injected bundle script and the block that installs the
  fixture helper are separate, so a page can report `ready` while
  `Handsontable` is still undefined. The spec then fails inside its first
  `page.evaluate()` with a bare `Handsontable is not defined` — far from the
  cause, and only under load. Wait for the bundle itself in `goto()`, with
  `await awaitBundle(this.page)` from `fixtures/bundle.ts`, before asserting
  on any fixture status. The helper is the one place the wait is spelled out:
  `waitForFunction` rather than `expect` (`dist/handsontable.js` is ~6 MB
  uncompressed and every worker pulls its own copy, so a cold or busy server
  outlasts the 10s `expect` timeout, while `waitForFunction` polls against the
  test budget), with the interval in `BUNDLE_POLLING_MS` — see Determinism
  below for why the rAF default times out on a healthy page. Do not inline a
  copy: the lint catches a missing `{ polling }`, but only the helper keeps
  the value from drifting between page objects. The helper also rethrows the
  fixture's own `Unknown ?theme=`/`?bundle= value` error before it waits: that
  throw happens in `<head>`, before the bundle script is written, so without
  it a bad value ends as a bare 20s timeout in the wait.
- The `umd` legs run the BASE bundle: **no HyperFormula** (a formulas fixture
  loads HF as an external script beside the bundle, or the plugin logs a
  warning and silently stays off) and **no languages pack** (an i18n fixture
  loads `dist/languages/all.js` explicitly — the Puppeteer harness does that
  for you, this tier does not).
- **On a cell with a dropdown arrow, a centred `cell.click()` can land on the
  arrow and open the editor by itself.** `autocompleteRenderer` registers a
  `mousedown` listener that opens the list whenever the press lands on
  `.htAutocompleteArrow`, so the editor is already open before your
  `keyboard.press('Enter')` — and that Enter then correctly commits and closes
  it. The spec fails at "the editor never opened" with nothing in the log to
  point at the cause. It is not only `autocomplete` and `dropdown`:
  `handsontableRenderer` and `dropdownRenderer` both delegate to
  `autocompleteRenderer`, so `type: 'handsontable'` carries the same arrow.
  `multiselect` carries one too, but a **different** element and listener —
  `.ht-multi-select-arrow`, built by `multiSelectRenderer` (#13316) — so a
  locator written against `.htAutocompleteArrow` finds nothing there, and vice
  versa. All four render their indicator on an empty cell, at the same icon size
  and margins, so none of them is the safe one to click centred.
  `multiselect` adds a SECOND hazard the other three do not have: its chip's `×`
  button suppresses selection through `beforeOnCellMouseDown`, so a centred press
  that lands on a chip's `×` selects **nothing** and any wait on
  `hot.getSelected()` times out with no editor and no selection to explain it.
  The indicator is also measured by `autoColumnSize`, so adding one moved an
  auto-sized column's midpoint by ~25px and slid it onto a chip's `×` — that is
  how `editor-hidden-cell.spec.ts` broke, having passed by 4px before (#13316).
  Whether the click lands on it is pure geometry, and **the outcome is
  theme-dependent** — the arrow is right-floated at `var(--ht-icon-size)`, which
  is 16 px on `main` and `horizon` but 12 px on `classic`, and the deciding term
  is the theme's cell padding, which leaves the arrow's left edge within about a
  pixel of the centre. Measured on `main`: at the 50 px default column width the
  arrow spans x=24–40 while the centre is x=25. So the same centred click can hit
  on one leg of the theme × bundle matrix and miss on another. An EMPTY cell is
  the common way to end up at that default width, which is why empty fixtures
  trip it and seeded ones usually do not — but a long header or narrow content
  puts the arrow back under the centre, so cell content is not a guarantee
  either. Click off-centre, or select with `hot.selectCell()`, when the spec
  means to open the editor with Enter. Root-caused in DEV-2677; the indicator's
  own coverage is `e2e/cell-dropdown-arrow-button.spec.ts`, over the two
  renderers that draw it (`autocomplete`, which `dropdown` and `handsontable`
  delegate to, and `multiselect`).
- **Seed an `autocomplete` / `dropdown` fixture with a prefix the whole column's
  choice set shares** (`'Al'` for `Alpha/Alfa/Alto`), so `autocomplete`, which
  filters by the typed value, renders the same list as `dropdown`, which forces
  `filter: false`, and one assertion covers both. Reference:
  `fixtures/demo/autocomplete-async-source.html`.
- A fixture-served library MUST be a dependency of THIS package, loaded from
  `/tests/node_modules/…` — CI installs only the filtered `handsontable-tests`
  workspace, so a path into any other package's `node_modules` does not exist
  there (and the static server refuses it locally too, for CI parity). **Pin
  the exact version the owning package's lockfile carries** — an identical
  RANGE is not enough (both packages declared `^3.0.0` and still locked 3.3.0
  vs 3.4.0, because pnpm resolves each importer at its own time). The
  invariant is that the `handsontable` and `tests` importers in
  `pnpm-lock.yaml` resolve the same `hyperformula`, and `tests/package.json`
  pins it exactly; otherwise the `umd` legs test a different engine than the
  one baked into `full.min`. Other importers do not count (`docs` resolves its
  own). `lib/__tests__/hyperformula-pin.test.mjs` asserts it in the root
  `test:tooling` gate on every pull request. Moving the version into the pnpm
  catalog is the durable upgrade when the core package can take that change.
- The green-run cache (`scripts/e2e-run-cache.mjs`) hashes BOTH bundles, the
  fixture-served HyperFormula artifact + `tests/package.json`, the
  `hyperformula-ui` module the formula-builder fixture imports
  (`tests/node_modules/hyperformula-ui/dist/index.js`), and every file under
  `fixtures/` and `placement-fixtures/`; rebuilding a bundle or reinstalling either package re-runs
  affected specs. Do not narrow that hash. `hyperformula-ui` is pinned to one
  exact version in every workspace package that loads it, which
  `lib/__tests__/hyperformula-ui-pin.test.mjs` asserts.
- **A cross-realm fixture builds the grid INSIDE an iframe from the PARENT's
  `Handsontable`** (`demo/iframe-width-window-scroll.html`). It is the only
  fixture that crosses a realm, and it exists because nothing else does: every
  other fixture passes a node built by the same constructor the engine was
  compiled against, so a realm-bound `instanceof` in the engine stays green on
  all of them. Three things follow. The bundle still loads in the PARENT — the
  fixture is testing that the parent's constructor drives another document's
  nodes, so loading it inside the iframe would test nothing. The stylesheets go
  into the IFRAME, after `doc.open()`/`doc.close()` (which replaces the
  document), and the grid waits for their `load` events — a link that has not
  applied yet sizes every row and column from an unthemed table. And the page
  object reads state through the parent (`window.frameDoc`, `window.hot`),
  not through a Playwright `frameLocator`, because the state under test is the
  engine's — which element it thinks owns an axis — not the rendered
  document's. One more: **assert which ROWS render, not only which columns.**
  The fixture's master rendered rows 186–199 at page top for two rounds of
  review, because every assertion read columns and the top clone's rows, and
  nothing asked the master where its band was. Reference:
  `e2e/iframe-cross-realm-scroll.spec.ts` (`masterRowBand()`).
- **The other cross-realm shape loads the bundle INSIDE the iframe**
  (`demo/grid-in-iframe.html`, which frames `grid.html`). There the grid's realm is the iframe's and
  every parent window is another realm, so an `instanceof` against the grid's own constructors rejects
  the parent's `frameElement`. `getFrameElement()` once did exactly that, and every parent-window
  listener (menus closing, `unlisten()` on an outside press) went dead with no spec noticing.
  `e2e/grid-in-iframe-parent-window.spec.ts` presses the parent page and asserts both;
  `GridInIframePage` reads the grid through the iframe's own frame.
- **The xlsx license fixture reaches into the core package's Jest helpers.**
  `fixtures/xlsxLicenseKeys.ts` imports
  `handsontable/src/utils/entitlementLicenseKey/__tests__/xlsxLicenseKeys.js`
  (which uses `__tests__/buildTestKey.js`) and `__tests__/fixtures.js` through
  Playwright's loader, so the Jest suites and these specs build keys with one
  builder. Moving or renaming those files breaks the xlsx license specs. And
  `demo/xlsx-license.html` takes a third fail-loud allowlisted param besides
  `?theme=`/`?bundle=`: `?engine=` (`native` or `exceljs`); an unknown value
  throws, like the other two.
- **License specs name no real tier, and the plugin specs use made-up ones.** Which features
  a tier includes can change in any release, so no spec
  writes a real tier's name or a list of what it holds. The one name a spec may write
  is `standard`, the tier removed in DEV-4198: it stands for "a tier this build
  does not list", whose key unlocks nothing. DataGrid has a single tier, `professional`, so
  no real key can leave an xlsx feature out. The xlsx license specs
  still run on the build's real tiers, read from the manifest, because a fixture
  cannot add a made-up tier to the bundle's XLSX tier table: the specs read the manifest only to
  pick a tier that includes every xlsx feature they need on, and fail with the reason when no tier fits.
  That is a prompt to move the case to the unit suite. Handsontable has one tier, so the partial-tier
  gate cases (a feature left out, the console warning and the dropped entry) run in the unit suite only,
  on the sources with the built-in engine; they have no run on the built bundles or on ExcelJS, and
  those cases come back to the specs the day a second tier can leave an xlsx feature out. `fixtures/licenseTiers.ts` holds
  the presets (`LICENSE_PRESETS`: a made-up tier, the feature ids it includes,
  and the key flags), builds a preset's key (`presetKey()`, through
  `keyWithTier()`) and its query (`presetLicenseQuery()`, `presetQuery()`), and
  reads the build's real tiers from `handsontable/dist/manifest.json` only to
  pick one that includes every feature (`requiredTierWithEvery()`), so rebuild the core before
  you trust a run. `demo/license-capabilities.html` applies the made-up tiers of
  `?presets=` before the grid is built, by redefining each sold plugin's static
  `LICENSE` getter so its `tiers` also list the presets that include it. A case
  no tier can express (a plugin without what it requires, which the generator
  refuses) belongs in a unit test, not here; no license spec is skipped.
- **`e2e/license-built-bundle.spec.ts` is the one plugin spec on the build's real tiers, on purpose.**
  Every other license spec either redefines the plugins' tiers or runs in jsdom on the
  sources, so only it can see what the shipped bundle does: the static `LICENSE` of each
  sold plugin against the manifest (`soldPluginLicenses()`), a key naming each real tier
  (`manifestTiers()`, `featureTiers()`, never a name written out), a perpetual key against
  the release date the build inlined (`releaseKeyUntil()`, with the date read from
  `hot.config.js`, never from the bundle, so a build that inlined no date fails), and the
  `*.handsontable.com` bypass (`LicenseBuildPage.goto({ host })` serves the fixture under
  another host through `page.route()`, so the core reads that host from `location.host`).
  A host with more than one label before `handsontable.com` is left unpinned until the
  product decides whether it is bypassed. It declares `BUNDLES_TAG`, because minification
  is what could drop a token or inline the date wrong. Both page objects of
  `demo/license-capabilities.html` (`LicenseCapabilitiesPage`, `LicenseBuildPage`) extend
  `fixtures/pages/LicenseFixturePage.ts`, which owns the fixture URL, the waits, the license surfaces,
  the console capture and the host routing: a change to the fixture's contract goes there once, or one of
  the two specs keeps passing on a stale wait or locator.

## Two clicks on the same cell are a double click

`locator.click()` twice at the same point, with only `page.evaluate` calls in between, lands inside the
browser's double-click interval and the grid opens the editor. The failure surfaces far away: the shortcut
manager is on the `editor` context, so the `Ctrl`+`A` that follows selects nothing, and the test dies
several steps later on a context-menu item that is missing because the selection is wrong. Nothing in the
message mentions an editor.

A page-object helper that starts with a click therefore takes the cell as a parameter
(`EmptyDataStateShortcutsPage.selectAllWithKeyboard(row, col)`), so a test that calls it twice aims at a
different cell the second time. Selecting through `hot.selectCell()` avoids it entirely where the spec does
not need a real press.

## A header's accessible name can change under a role locator

`getByRole('columnheader', { name: 'Interest', exact: true })` finds the header until a second column is
sorted, then finds nothing: MultiColumnSorting draws each sorted header's order number as `::after`
content, CSS-generated content is part of the accessible name, so the name stops being the label alone.
The same holds for any badge a theme or plugin draws with `content`. Locate a header by its label's own
text instead, `span.colHeader` matched with `getByText(label, { exact: true })`, the way
`ComplexDemoStatesPage.columnHeader()` does.

## Touch and mobile specs

- Page objects for mobile specs live in `fixtures/pages/mobile/` (as walkontable's do in
  `fixtures/pages/walkontable/`). A mobile spec must declare
  `test.use({ ...devices['iPhone 13'], browserName: 'chromium' })`: Handsontable decides
  whether to create the mobile selection handles from `isMobileOrIpadOS()` at grid
  construction time, so without the emulation the handles never exist and the spec fails for
  the wrong reason. Assert the handle is visible before touching it.
- **`elementFromPoint` does not predict where a trusted tap lands.** Chromium's touch adjustment
  moves a tap toward a nearby control (a link, a button, an input, a label) within an area sized in
  screen pixels, and does so at a zero touch radius too. A phone fixture without
  `<meta name="viewport" content="width=device-width, initial-scale=1">` lays out 980px wide at
  0.42 scale, so that area reaches 2.4 times as far in CSS px and covers most of a cell: a tap on a
  label's text landed on the file input below it, and on `horizon` on the cell padding, while
  `elementFromPoint` at the same point returned the text. Give a phone fixture that tag, assert the
  trusted event's target before what the tap did (`TouchInteractiveCellPage.tapPointOn()`), and
  declare `THEMES_TAG` on a spec that aims a tap at a point: the theme's padding decides what is
  near it. The sweep does not catch every such tap. It flags `elementFromPoint`, a box read in the
  spec, and a fixed offset from a box edge, but not `locator.tap()` or a centered point a page
  object computes, so declare the axis yourself there.
- iPhone emulation does **not** catch iPadOS 13+ (desktop Macintosh UA + `MacIntel` +
  `maxTouchPoints > 2`). For that path, use Desktop Chrome, `hasTouch: true`, a Macintosh
  Safari `userAgent`, and `addInitScript` that sets `navigator.platform = 'MacIntel'` and
  `navigator.maxTouchPoints = 5` **before** the grid script loads (`setPlatformMeta` /
  `setBrowserMeta` run at module load). Playwright Chromium on Linux reports `Linux x86_64`,
  so a UA override alone is not enough. Reference: `e2e/ipad-selection-handles.spec.ts`.
- `page.touchscreen` only **taps** — it has no drag. A touch drag needs CDP
  (`page.context().newCDPSession(page)` → `Input.dispatchTouchEvent`), which is also why those
  specs pin `browserName: 'chromium'`. Nothing else here emits trusted `touchmove`.
- Auto-scroll assertions must check **progress while the pointer rests**, never that one offset
  is non-zero: extending a selection onto a partially visible row or column scrolls it into view
  on its own, so `scrollTop > 0` passes with the auto-scroller dead. The scroll timer
  reschedules itself, so one `touchmove` past the edge starts it — poll for a further increase
  instead of holding for a fixed time (`waitForTimeout` is banned, see below).
- Dual-listener devices (iPad with a desktop UA, Windows touchscreens) are emulated with
  `test.use({ ...devices['Desktop Chrome'], hasTouch: true, browserName: 'chromium' })` — desktop
  UA keeps `isMobileBrowser()` false while `hasTouch` makes Walkontable register touch AND mouse
  listeners, and Chromium synthesizes the same mousedown/mouseup/click after `locator.tap()` that
  iPad Safari does. Drive the pairing timers with `page.clock`. Reference:
  `e2e/touch-tap-to-edit.spec.ts` (page object in `fixtures/pages/`, not `fixtures/pages/mobile/`,
  because the fixture is not a mobile-UA grid).

## Real-mouse gestures

- `boundingBox()` ignores overflow clipping, and `toBeVisible()` passes for a fully clipped
  element. Never aim a real-mouse press or drag at box-derived coordinates without first
  wheel-scrolling the target into the holder's PRESSABLE area (the holder minus the sticky
  header clones painted over its top/start strips), the way a user reaches off-screen content.
  A point past the fold silently presses the page body or a header clone, and mid-drag it means
  "extend the selection past the edge" — drag-to-scroll fires and the selection overshoots the
  intended range. This class of spec ships green by luck and breaks on a 1px browser row-metric
  shift (the Playwright 1.62 bump broke exactly one theme this way). Pattern: `FormulasGridPage`.
- **A press on a cell the holder shows only part of scrolls the holder, and on Firefox the runner's
  load decides how far.** `hover()` and `click()` aim at the cell's centre, so Playwright scrolls a
  clipped centre into view first: Chromium and WebKit to the nearest edge, Firefox to the middle of
  the holder. When that attempt's hit test fails, the retry scrolls again with
  `scrollIntoView({ block: 'end', inline: 'end' })`. An open editor follows a holder scroll from the
  `scroll` event, a frame later, and until then it covers its old place. So on Firefox the first
  attempt fails on a quiet machine (the editor is still in the way, and the retry leaves the cell at
  the holder's end edge) and gets through on a loaded one (the frame ran first, and the cell stays
  centred). A coordinate read from a box before such a press is over another column after it: the
  picking spec's `split-scroll` drag read `=B1:C28` for `=B1:B28` that way, on a loaded runner
  only. Press on a part of the cell that is already in view (`hover({ position })`), so the press
  scrolls nothing, and assert what the pointer is over before the gesture's outcome
  (`FormulaBuilderPage.cellTestIdAtPoint()`), so a stale coordinate fails as one. Pattern:
  `holdDragBelowViewport()` in `e2e/formula-builder-picking.spec.ts`.
- After a drag-select, assert the achieved range (`getSelectedRangeLast()` via `page.evaluate`).
  Wheel by the EXACT remaining distance — a fixed step turns the poll budget into a hidden reach
  cap, and a fixed minimum over-corrects few-px overflows and ping-pongs when nearby targets need
  opposite nudges. Bound waits on the timer-driven auto-scroll by TIME (`expect.poll`), never by
  a fixed number of pumped mousemoves — an iteration count is a hidden wall-clock budget that
  shrinks with every Playwright/CDP speedup. Size the poll budgets so goto + gestures + every
  poll fit the 20s test timeout, or an exhausted wait surfaces as a locationless "Test timeout"
  instead of its message.
- A click on the grid's far corner pins the scrollbar clearance band (#10370) open. The pointer then
  may rest within 16 px of a scrollbar, which keeps that scrollbar's band up by design
  (`OVERLAY_SCROLLBAR_PROXIMITY`), so the next scroll's wait for the band to close times out. Park the
  pointer off the grid before scrolling (`GridLayoutsPage.scrollViewportTo()`), and wait for the band to
  close before a click near an edge, or the scrollbar takes the click.
- A press on a sortable column header's label (`.colHeader`), or on its sort indicator, sorts as well
  as selects; a press elsewhere on the header only selects. A click on the middle of a header usually
  lands on the label, which is how a test that meant only to select a column also sorts it – aim at the
  label, or away from it, on purpose. On a paginated grid the column a header click selects is the
  current page's rows only (Pagination clamps the range in `beforeSelectColumns` and
  `beforeSetRangeEnd`), so a Delete after it empties that page and no other.
  `pagination-filter-sort.spec.ts` asserts both.
- The fill handle of a cell on the grid's last row or column is not always on the cell's corner. When
  that track ends at the holder's edge, the handle is lifted inside the cell and moved out of the
  overlay scrollbar's strip (`Border#getCornerScrollbarShift`). The test browsers report a scrollbar
  width of 0, so the strip applies on every leg, and the theme's track size decides whether the track
  reaches the edge: in the 130px `formulas-object-columns.html` the handle of row 1 sits 1px from the
  corner on `main` and `classic` and 20px inside the cell on `horizon`. A wait for the handle before a
  drag accepts it anywhere along the lifted axis: on the last row, any point on the cell's inline-end
  edge from its top to just past its bottom (`FormulasObjectColumnsPage.selectCell()`). The spec
  declares `THEMES_TAG`.

- The row resize handle is attached once and moved from header to header, so
  "the handle is visible" proves nothing about which header it is on:
  `ManualResizePage.hoverRowHeader()` resolves at once for a handle still left
  on the previous header (an `opacity: 0` handle counts as visible too). A test
  that presses or double-clicks the handle after moving to another header waits
  on its POSITION, read in one `evaluate` with the header: its centre sits one
  pixel above the header's bottom boundary
  (`ManualRowResizeAutofitPage.expectRowHandleOn()`). Two more rules for the
  double-click autofit (`e2e/manual-row-resize-autofit.spec.ts`): the fit does
  not run on the double-click but from a 500ms timer the first press arms, so
  poll the rendered heights and never count frames (the legacy twin counted 38
  and failed with `Expected 100 to be around 26` under load); and a header the
  pointer must reach right after the double-click has its box read BEFORE it,
  because the fit shifts every row below the fitted one.

## Reading grid UI state

- A closed editor stays in the DOM (`ht_editor_hidden`), and Playwright reports its textarea as
  visible, so `toBeHidden()` after an Enter that committed the edit fails. Read the editor's own state,
  `getActiveEditor().isOpened()` (`GridLayoutsPage.editorOpened()`).
- Each grid on a page keeps its own context menu container, so a locator for "the" menu matches one per
  grid; and a toggle entry such as "Read only" has the role `menuitemcheckbox`, not `menuitem`
  (`TwoGridsPage.makeColumnReadOnly()`).

- `hot.scrollViewportTo({ col })` scrolls nothing when the column is already
  fully inside the viewport (it returns `false`), so a test that calls it to
  move the viewport asserts the same state twice: in a 300px grid of 40px
  columns, `scrollViewportTo({ col: 3 })` leaves `scrollLeft` at 0, which is how
  the legacy textEditor viewport case re-measured its first state. Pass
  `horizontalSnap: 'start'` to make the move real (`'end'` moves it only
  when the column ends past the viewport's width), pin the
  precondition that proves it moved (the cell's offset from the holder's client
  edge), and end the helper on a render-state probe (the column inside the
  rendered band, plus `getFirstFullyVisibleColumn()` for a start snap), never on
  `scrollLeft` (`TextEditorViewportSizePage.scrollColumnToViewportStart()`). The open
  text editor of a cell that draws no inline-start border of its own (a
  borderless first column keeps the gridline inside its box, and
  `BaseEditor#getEditedCellRect` cancels the shift there), holding text wider
  than the room left in the viewport, starts 1px before its cell and ends
  exactly at the holder's client right edge: assert that start and the
  containment with `<=` in one coordinate system, never a strict `<`, from
  editor, cell and holder read in one evaluation.

## Menus, the filter panel and editor lists: read them through MenuPage, FilterPanelPage, ComboboxPage

The context, column and sheets bar menus, the Filters panel and the `autocomplete`, `dropdown` and
`handsontable` editor lists were nested grids and are being rebuilt as semantic DOM. A new spec reads
them through `fixtures/pages/MenuPage.ts`, `FilterPanelPage.ts` and `ComboboxPage.ts`, never through
`.ht_master td` selectors of its own, so a rebuild changes those three files and no spec.
The Filters value list was the first to move (20.0): it is `ul.ht-filters-value-list` with one `li` per
value, and "Select all" and "Select none" are `button` elements. The `autocomplete` and `dropdown` lists
moved next. The `handsontable` editor's list is still a nested grid.

- Each takes a scope: where the surface renders (a `Page`, a `FrameLocator`, or the `uiContainer`
  element as a `Locator`). `MenuPage(scope, kind)` covers `itemLabels()`, `item()`, `clickItem()`,
  `hoverItem()`/`submenu()`, `itemState()`, `highlightedItem()` and `separatorCount()`;
  `FilterPanelPage(scope)` the condition selects, the operator, the value list and OK/Cancel;
  `ComboboxPage(scope)` the open editor list and its `input`.
- `MenuPage` also reads what the menu exposes (`menuRole()`, `hasFocus()`, `itemAttributes()`,
  `separatorStates()`) and where it draws (`listWidth()`, `itemsInWindow()`, `checkMarkBoxes()`). A
  page object that must read the menu and the grid in one evaluation takes the menu's container from
  `menuRootSelector(kind)`, never from a class name of its own.
- The column menu specs (`e2e/dropdown-menu*.spec.ts`) build their grid through
  `DropdownMenuGridPage`, and the autocomplete and dropdown a11y, key/value and nested-dialog specs
  through `ListEditorGridPage`,
  both the plain host of `UiHostPage`; `UiHostPage.buildGridWith()` takes settings that hold
  functions. A real click on a header's menu button can leave the pointer over the menu (when the
  menu opens over the button), which moves the keyboard position to the item under it without
  highlighting it, so the next ArrowDown starts from there. A test of the keys from an open menu
  with nothing highlighted opens it with `openColumnMenuWithoutPointer()`
  (`DropdownMenuKeyboardPage.ts`); `openColumnMenuWithKeyboard()` highlights the first item.
- They read the DOM only, and they press no key: keys stay with `page.keyboard` in the spec.
- They expose no element of today's DOM except the text inputs (`ComboboxPage.input`,
  `FilterPanelPage.conditionInput()`) and a menu `item()`. A spec asserts a state through the page
  object (`expectValueChecked()`, `expectCondition()`, `expectConditionListClosed()`), never with
  `toBeChecked()` or `toHaveText()` on a node it got from one.
- **`ComboboxPage` has two list shapes and reads both through the same methods.** It does not take the
  shape as an argument: each read finds the option rows in the open editor's holder, and a row says which
  shape it is (a `li` is a semantic list, a `tr` the nested grid), so `grid.combobox()` and
  `new ComboboxPage(page)` are right for every editor type, and a spec that holds a `ComboboxPage` across an
  editor change keeps working.
  - `list` (the `autocomplete` and `dropdown` editors): the holder `div.ht-editor.handsontableInputHolder`
    holds the field (`input.ht-editor__input[role=combobox]`) and the popup `div.ht-popup.ht-editor__list`
    (`position: fixed`, open while it has `data-ht-open`, `display: none` when closed but still in the DOM,
    one per editor class instance). The popup holds `ul.ht-list.ht-listbox[role=listbox]`, the scroll
    container, with `li.ht-listbox__option[role=option]` options. The current option has `data-ht-active` and
    `aria-selected="true"`; the matched phrase is `strong.ht-listbox__match`; hover is CSS only. A long list
    is windowed: the `ul` draws a few options past its box, so `aria-setsize` and `aria-posinset` are
    written only then, and a short wheel turn can leave the drawn options as they were.
  - `grid` (the `handsontable` editor): the nested grid `.handsontableEditor`, a table row per option, the
    current option's cell is `td.current`, roles `grid` and `gridcell`.
  - What a method means in each: `optionLabels()` and every label reader return a table row's cells joined
    with a tab, or a `li`'s trimmed text; `listAria()` and `references()` read the element `aria-controls`
    names (the grid's root, the `ul`); `listBox()` is the table in the grid and the scrolling `ul` in a
    list; `geometry().box` and `listContentWidth()` are the grid's root or the popup (its border box, and
    its width without the border), while `visibleOptions`, `listFit()`, `listHeight()`, `isScrollable()` and
    `listScrollbarWidth()` read the scrolling element (`.wtHolder`, the `ul`) and measure against its content
    box, so a border is not room for an option; `exposedNonOptionCount()` counts the grid's table nodes, or
    every element in the popup that is not the `ul`, an option or what an option holds; `watchRedraws()` counts
    DOM changes inside the popup other than its own `style` (an open or a close of the popup counts, because
    `data-ht-open` is one).
- An option's label is one thing in `ComboboxPage`: its cells joined with a tab (a `li` is its own cell),
  for `optionLabels()`, `highlightedOption()` and `pickOption()`. `pickOption()` fails when no drawn option,
  or more than one, has the label.
- `ComboboxPage` reads what the list exposes too: `references()` follows the input's `aria-controls`
  and `aria-activedescendant` to the elements they name, `listAria()` reads the list root's role and
  live region attributes, and `optionAria()` each drawn option's `id`, role, `aria-selected`,
  `aria-setsize` and `aria-posinset`. A spec asserts what a reference resolves to, never the id it holds: the
  nested grid's ids encode its coordinates, and a list option's id is derived from the list's. The input's attributes while the editor is closed come from
  `ListEditorGridPage.fieldAria()`, which reads the active editor's input through the API.
  `ListEditorGridPage.data()` reads every cell value, so a spec of an accepted or refused edit compares the
  whole data and sees a write to a neighboring cell.
- `ComboboxPage` also reads `matchHighlights()` (the fragments each drawn option marks as the typed phrase),
  `optionElementTags()` (the tag names of the elements drawn in each option, so an `allowHtml` option reads
  as its markup, and a stripped one as none, where `optionLabels()` reads the same text for both) and
  `hoveredOption()` (the option the pointer is over; a hover paints it and moves no highlight).
  A list with no option to show is hidden while its editor stays open, and its drawn rows are then stale:
  assert `expectClosed()` for it, never an empty `optionLabels()`. Specs of the editor's behavior (what it
  commits, its keys, what its `source` is asked) build on `AutocompleteEditorGridPage`, which adds the
  grid's public-API reads and a recorder (`installRecorder()`, `recorded()`) for what a spec's own
  `source`, validator and hooks receive; its `queriedText()` is the text the list was last queried with,
  and a spec polls it to equal what it typed before it asserts what the list shows or does not show.
  A quick-edit case starts with the character it needs, typed with a real key (`e` keeps nine of the twelve
  colors).
- `ComboboxPage.geometry()` reads where the open list stands (its box, the width of its first option,
  whether its content is wider than its box) and `visibleOptions`, the labels of the options that lie whole
  inside the list's own scroll box. Only that box is measured: an ancestor that clips the list (the grid's
  root, a modal) is not, so the read cannot show that such an ancestor cuts an option.
  A list the viewport cuts is still correct when what it shows is a prefix and `isScrollable()` is true,
  and it shows as many whole options as the room on its side of the cell holds:
  `AutocompleteEditorPlacementPage.listRoom(box)` reads that room and the side from the list's box, and a
  spec compares `Math.floor(room / optionPitch)` (`geometry()` reads the pitch) with the count of
  `visibleOptions`.
  Read inner-grid state (`htEditor.getSettings()`, `countRows()`) never.
  `AutocompleteEditorListPage` (extends `AutocompleteEditorGridPage`) builds a grid over an array or a
  function `source` with a recorder (`buildChoiceGrid()`), counts the editor's list refreshes
  (`trackChoiceListUpdates()`) and its `beginEditing()` calls (`trackBeginEditing()`, which sees a duplicate
  call that `afterBeginEditing` hides). A grid that hides its first row or column, or freezes rows, waits for
  another cell through `UiHostPage.buildGrid(settings, { row, col })`. Specs that compare boxes
  (`AutocompleteEditorPlacementPage`: the editor against its cell, the list against the cell and the
  viewport) declare `THEMES_TAG`. That page asks the grid for the cell the selection highlights
  (`getCell()` with `topmost`), never the editor, so a wrong choice of cell in the editor cannot agree with
  itself. The editor's box starts on its cell edge or 1px before it, per row and column, and every theme
  gives the same offsets. A list that has to be cut by the viewport sets the viewport from
  `measureRowHeight()` (`page.setViewportSize()`), so no theme leaves room for it.
- `ComboboxPage.listFit()` reads how the list's visible box fits its options (how many show whole, the
  room left below the last of them, and whether it overflows either way), which stands for the nested
  grid's declared size: a box too tall for its options shows as `slack`, not as a whole-option count.
  `listContentWidth()` reads the width of the box's content area (a spec compares it with the cell, less
  the scrollbar), and `listScrollbarWidth()` the width of the scrollbar the box draws, which is 0 in a
  default headless launch, so a spec of the list's scrollbar drops `--hide-scrollbars` and asserts it is above 0
  first (`e2e/dropdown-editor-scrollbar-width.spec.ts`).
  `scrollListBy()` waits for the drawn options, wheels over the list and waits for
  them to change. The specs that place an editor on its cell
  use `EditorPlacementPage` (a `ListEditorGridPage` that adds `editorOffsetFromCell()`,
  `cellWidth()` and `buildGridFittingRows()`, kept apart because they read computed styles and boxes, which the leg sweep
  ties to the theme axis of every spec that imports the file). `UiHostPage.buildGrid(settings, { row, col })`
  waits for a cell other than the master table's (0, 0), which a frozen band and a hidden first row or
  column never draw there. `ListEditorGridPage.injectedHandlerRan()` settles on an image error of its
  own before it reads the flag an option's `onerror` handler sets, and `watchEditorFocusLoss()` counts
  the input's `focusout` events, which a debounced refocus would hide from a focus check.
- `ComboboxPage` also reads what a spec needs beyond the labels. An option's label is its cells' trimmed
  texts joined with a tab (`#readOptions()` owns the rule; every other reader of a label follows it). The
  holder-independent readers see a list whose editor already closed or scroll-hid (its holder is marked
  `ht_editor_hidden`, which `expectOpen()` and `expectClosed()` treat as no list), so a test of a closed
  editor's list is never vacuous: `isDisplayed()`, `displayedListCount()` (assert `1` where one list must be
  on screen, `0` where none may be: a closed editor that still shows its list fails there and nowhere
  else), `renderedOptionLabels()`, `renderedHighlightedOption()`, `hasFocus()`, and `watchRedraws()` with
  `redrawCount()` (DOM changes inside the list other than its own box's `style`, to prove a step leaves
  the list alone, or that a step did redraw it: judge each step by whether the list's height moved, and
  pair it with a step that does redraw the list; a list exists once its editor first opened, so watch
  after opening every editor the steps use, and `redrawCount()` throws on a list that came later). The rest read the open list: `highlightedOption()` and
  `highlightedOptions()` (every highlighted option, for "exactly one is current"), `markedOptions()` (each
  option's label and the phrases marked as matching), `ariaAttributeNames()`, `exposedNonOptionCount()`
  (nodes the accessibility tree could expose besides the options), `focusableElements()`,
  `expectOptionVisible()`, `expectOptionHidden()`, `hoverOption()` and `tapOption()` (each throws unless
  exactly one drawn option has the label), `optionScreenshot()` (a capture of one option, to compare how it
  looks before and after a state change), `hoverList()`, `listBox()` (the table that holds the options,
  which can be taller than the box that shows it), `firstOptionBox()`, `listHeight()`, `isScrollable()` and
  `optionVisibleHeight()` (what the browser counts as on screen, through an IntersectionObserver). The page
  object exposes no element of the list: a spec that needs a state of an option gets a reader. A computed
  style of an option (the forced-colors outline) is read by the page object of that spec
  (`ForcedColorsPage.highlightedOptionOutlineColor()`), not by `ComboboxPage`, because a computed style in
  `ComboboxPage` would force `THEMES_TAG` on every spec that imports it. `readActiveEditorReferences()` (a
  function beside the class) follows the ACTIVE editor's `aria-controls` and `aria-activedescendant`
  through the editor's own field, so it still reads while the list is hidden, and tells whether the
  descendant is the highlighted option itself; `references()` is scoped to a shown holder and times out
  on a hidden list.
  The exported `COMBOBOX_LIST`, `COMBOBOX_LIST_OPTIONS`, `COMBOBOX_LIST_SCROLLER`, `COMBOBOX_OPTION_ROWS`,
  `COMBOBOX_OPTION_CELLS`, `COMBOBOX_MATCH_MARK`, `COMBOBOX_HIGHLIGHTED_CELL`, `COMBOBOX_HIGHLIGHTED_ROW` and
  `COMBOBOX_HIGHLIGHTED_OPTION` are for a page object or a
  harness that must read the list in the same evaluation as other grid state (the a11y harness and
  walker, and the page objects that measure or restyle the list; `grep COMBOBOX_ tests` lists them);
  a spec never writes them (`a11y/harness.ts` exports `EDITOR_LIST_SURFACE` for the reflow check). Each
  matches both shapes (`:is(<grid>, <list>)`), with two limits an in-page reader must respect. First, a
  `li` row has no cell and no `td.current` descendant: read a label as the `COMBOBOX_OPTION_CELLS` texts
  joined with a tab, falling back to the row's own text when there are none, and find the highlighted
  option with `COMBOBOX_HIGHLIGHTED_ROW` (the row) or `COMBOBOX_HIGHLIGHTED_OPTION` (the element that draws
  it), never with `row.querySelector(COMBOBOX_HIGHLIGHTED_CELL)`, which is the nested grid's alone. Second,
  `COMBOBOX_LIST` is the popup in a list and the grid's root in the nested grid, so it is the box to
  measure and place, not the element `aria-controls` names (that is the `ul`).
  Where the grid's own editor state matters (is the editor open, what it holds), read it through the public
  API (`getActiveEditor().isOpened()`, `getDataAtCell()`), never through `getActiveEditor().htEditor`.
  The nested grid is read only where it is the thing under test: `type: 'handsontable'` specs
  (`handsontable-editor-grid-popup.spec.ts`, `EditorListA11yPage`'s handsontable-only methods), plus two
  named exceptions that need a state no real input reaches. The `deferred active descendant` block of
  that spec selects an undrawn row of an `autocomplete` list with the grid's own `selectCell()`, because
  typing and the keyboard scroll to the row they highlight. The fixture
  `demo/autocomplete-async-source.html` keeps `htArmRefocusThenClose()`, which runs the list's
  `afterScroll` hook in one task: its three-option list cannot scroll, and no route through the DOM or
  real input arms the refocus and closes the editor inside its 100 ms window in one task.
- A menu root and the Filters panel are the visible container, so two grids in one scope work while only
  one menu is open. The open Filters condition list is read from the scope, and which select it belongs
  to from that select's own open state (both lists stay in the DOM while closed, and the one opened last
  moves to the end of its container, so their order says nothing): give each grid that uses Filters a scope
  of its own.
- `e2e/ui-hosts.spec.ts` calls every method once in the `plain` host. A new method gets a call there.
- `FilterPanelPage.valueLabels()` and `ComboboxPage.optionLabels()` return the drawn rows only: both
  lists are virtualized.
- An editor list renders inside the grid's root, so `ComboboxPage` takes the grid's scope even when the
  menus render elsewhere.
- The older helpers (`menuItems.ts`, `filtersMenuKeyboard.ts`) and the per-fixture page objects still
  work; moving their specs is separate work.
- The Jasmine suite has the same readers as globals: `handsontable/test/helpers/uiSurfaces.js`.

## Running a spec across hosts: UiHostPage and UI_HOSTS

`fixtures/pages/UiHostPage.ts` builds one grid in each host the grid supports, from
`fixtures/demo/ui-host.html` (`?host=`) and `ui-host-trusted-types.html`, which share `ui-host.js`.
Loop over `UI_HOSTS` with one `test.describe` per host (`e2e/ui-hosts.spec.ts`). `goto()` builds no grid;
`buildGrid(settings)` does, with plain JSON settings, the test key and `data-testid` cells and headers.

| Host | The grid | Menus render in (`popupScope`) |
|---|---|---|
| `plain` | the page | the page |
| `shadow` | an open shadow root on `[data-testid=shadow-host]` | the page's body (the portal); the page loads the core CSS too |
| `iframe` | a same-origin iframe, built with the parent's Handsontable, styles injected | the iframe |
| `ui-container` | the same iframe, `contextMenu.uiContainer` and `dropdownMenu.uiContainer` set | `[data-testid=ui-container]` in the page |
| `trusted-types` | the page, under `require-trusted-types-for 'script'` with no Handsontable policy | the page |

- Read cells through `gridScope` (`cell()`, `header()`, `columnCells()`, `cellText()`) and popups through
  `menu()`, `filterPanel()` and `combobox()`, which are bound to the right scope.
- `selectCell()` hands the grid the keyboard, as a user's click does; `selectCellWithoutListening()` selects
  through the API with `changeListener` off, as an application does while another element has the focus.
  `cellMeta(row, col, key)` reads one cell meta value through `getCellMeta()`. `buildGrid(settings, showing)`
  waits for the cell `showing` names when the grid never draws cell (0, 0) in its master table.
- In the `trusted-types` host `goto()` first writes a string through `innerHTML` and fails unless the
  page throws, then clears the violation it raised. A typo in the fixture's `<meta>` would otherwise turn
  the host into a second `plain` one while `expectNoViolations()` stays green.
- A spec that loops over the hosts declares `BUNDLES_TAG`: a shadow root, an iframe and Trusted Types
  are load surfaces the minified bundle changes ("Declaring the legs").
- In the `ui-container` host the menus render in the parent page while the grid lives in the iframe, so a
  node the menu builds through the iframe's document keeps the iframe's realm and the menu grid cannot
  find the cell a press lands on. `MenuPage.elementsFromAnotherRealm()` counts such nodes, and
  `e2e/menu-ui-container-pointer.spec.ts` pins it with real presses, in both directions.
- `fixtures/demo/menu-ui-container-placement.html` (`?layout=`, page object
  `MenuUiContainerPlacementPage`) puts the uiContainer away from the grid's frame: two frames up, past a
  bordered frame, in a moved `position: relative` box, and in a translated box that scrolls.
  `e2e/menu-ui-container-placement.spec.ts` asserts that the context menu opens at the pointer and the
  column menu against its header button, in both directions, with both boxes read in top-page coordinates
  in one evaluation.
- `FilterPanelPage` throws when one condition's list is open and a step opens the other select: the open
  list can cover that select (it does in the `iframe` host). Close it in the spec first (Escape).

## Popup placement fixtures

`e2e/popup-placement.spec.ts` records where every popup opens today, and checks it against the record:
the context menu (opened by the pointer and by Shift+F10), the column menu, the submenu, both sheets bar
menus, the autocomplete, dropdown, and multi-select lists (also from the grid's last column, where they
flip, and from the last cell of a grid that scrolls its own holder), the Filters condition list, and the
comment editor. Each opens in four layouts (both directions,
and a grid whose direction differs from the page's, both ways), with its anchor at five spots: four in
the project's viewport, and `cramped`, the anchor centered in a 240 by 64px viewport where the popup fits
on no side, so the code's clamps decide where it lands. The autocomplete and dropdown lists keep one row there,
taller than the room below the cell, so their clamp lifts each one until its bottom meets the viewport's. The shared placement engine replays these files to
prove it places every popup where today's code did, in both directions.

- **One file per theme and popup:** `placement-fixtures/<theme>/<popup>.json`. The file holds the
  popup's `config` (the constants its code adds and the side it prefers, as data; `IMPLEMENTATION` in the
  spec is the source, and a recorded `config` that differs fails the check) and `recordedFrom.commit`, the
  merge base with `develop`, which survives the squash merge. A scenario holds what the placement read
  (`reads`: the viewport, the window scroll, the three directions, the anchor, the grid's workspace, the
  containing block the inline style is measured from, `grid`: the root's box, the workspace width the grid
  reports, whether the window scrolls it on each axis, the edited cell's box when an editor is open, the editor
  holder's box (the origin of every coordinate the autocomplete and dropdown lists write; the multi-select
  list starts from the root's box and the edited cell's), and the holder's scroll;
  `parentMenuInsets`: the parent menu's padding and borders that move a submenu; `commentInputSize`: the
  comment textarea's size, which the comment editor's placement computes with; and `popupSize`: the popup's box at the `open` spot of the same layout, where it
  fits whole) and where the popup landed (`result`: its box, the inline style the code wrote, and its
  `relation` to the anchor). Only the `cramped` spot shortens a popup; the check fails a popup whose box
  at another spot differs from `popupSize` by more than 1px. The
  multi-select editor writes its position on a wrapper and its vertical flip on the list, so its
  scenarios hold both (`written`, `listWritten`). A spec test fails when a theme's folder holds a file
  for no popup, or lacks one.
- **Record with `HOT_PLACEMENT_UPDATE_FIXTURES=1`**, on every theme and the `umd` projects only
  (`--project=e2e-main --project=e2e-horizon --project=e2e-classic`; a `-min` project refuses to record,
  since both bundles write the same file), and read the diff before committing:
  a fixture pins what the code does, defects included. Without the switch, a missing file or scenario
  fails the run. The bundle is not part of the path: both bundles place popups the same way. The spec
  declares `THEMES_TAG`, so a pull request checks the three `umd` legs and the nightly all six.
- **The check compares the relation and its gap, within 1px, and the shape of the inline style the code
  wrote (the position, and whether each side is empty, `auto` or a length), never a box or a written
  value.** A menu's width follows its text, which the Linux runner's fonts measure differently from macOS,
  while the side a popup opens on and its gap to the anchor do not depend on its size.
  `classifyRelation()` in `fixtures/pages/PopupPlacementPage.ts` names the relation: `TOUCH` (8px) decides
  adjacency and `ALIGN` (20px) alignment. In the `cramped` spot the viewport's edges are tried first:
  both edges within 1.5px is `viewport-fill`, otherwise the nearer edge within 10px names it. Every
  recorded relation clears those thresholds by 5px or more on all three themes, except where the code or
  the theme sets the distance exactly: the Filters condition list fills the cramped viewport to 1.5px, the
  comment editor's 8px clamp sits 2px inside the 10px and leaves its bottom edge 4px from the viewport's. A
  column menu that opens above its button ends 4px above the button's top edge (`reads.trigger`), so its
  relation to the icon it is anchored at is `above` and clears `TOUCH` by 16px or more. Check the margins
  again after a change that moves an offset.
- **What the fixtures do not cover:** the test browsers draw no classic scrollbars, so `innerWidth` equals
  `clientWidth` in every scenario, and the notes that set the two against each other describe the code;
  no scenario proves them.
- **The anchor is placed by scrolling the window**, never by resizing (the `cramped` spot sets its own
  viewport and the next spot restores the project's; the holder lists scroll the grid's holder to its end
  first, and the check asserts their cell still sits at the workspace's block end and inline end): the fixture
  (`fixtures/demo/popup-placement.html`) is a 4000 by 3000px page with the grid far from its inline start
  and top. Opening a dropdown or strict autocomplete editor on a cell with a value scrolls the window
  (its input takes the focus without `preventScroll`), so that anchor misses its spot. The scenario
  records the cell where it ended up, and the spot names only where it was placed.
- **The column menu is placed by its whole header cell, and measured by the icon in its button**, the box
  `DropdownMenu` positions it from. A press on the button of a header the viewport cuts selects the
  column, the selection scrolls the window, and no menu opens.
- `e2e/sheets-bar-menu-position.spec.ts` and `e2e/popup-mixed-direction.spec.ts` state the intent the
  fixtures only record (which side, which edge, which direction wins), through the same page object.

## Rendering away from 100% (zoom / display scaling)

Reach for **CSS `zoom` on the root element**, applied by the fixture before the grid is
constructed (`fixtures/demo/row-height-device-scale.html`). Chrome routes it through the same
effective-zoom machinery as browser page zoom, so a cell's 1px border is inflated exactly as it
is under Ctrl+minus or Windows display scaling — `getComputedStyle` reads `1.111px` at 0.9
either way. Assert that inflation as the test's own precondition; without it every geometry
assertion passes on unfixed code. **WebKit is different:** under CSS zoom it reads the border as
`1px` at every level while the rows grow exactly as in Chromium, so a spec that runs on the engine
legs guards on the row pitch (`RowHeightDeviceScalePage.rowPitch()`), not the border, and pins
`deviceScaleFactor: 1` (`Desktop Safari` is 2, where a 90% border still spans a device pixel and
nothing is inflated). WebKit does inflate the border under a context `deviceScaleFactor` below 1,
which Chromium does not (`e2e/row-height-css-zoom-engines.spec.ts`).
Above 100% the snapping goes the other way: at 1.25 the same
1px border is computed as 0.8px (1.25 device pixels snapped down to one, measured on every
theme in `overlay-alignment-css-zoom.spec.ts`), so the precondition there is a value away from
1, not above it. `getBoundingClientRect()` is scaled by CSS zoom and `offsetWidth` is not, so
their ratio is the zoom the grid really got — a stronger precondition than reading the style
attribute back. A grid does not redraw when the page zoom changes after construction
(`afterViewRender` count unchanged), so a zoom applied late is the browser re-laying out the
sizes the grid wrote at 100%, and a fixture that wants the grid to MEASURE zoomed cells applies
the zoom before constructing it.

The two things that do **not** work: Playwright's context-level `deviceScaleFactor` reports the
ratio faithfully but never inflates the border, so a test built on it is vacuous; and
`--force-device-scale-factor` needs `viewport: null`, which every project's
`devices['Desktop Chrome']` forbids by pinning `deviceScaleFactor` (`deviceScaleFactor:
undefined` in `test.use` does not clear it, and `launchOptions` is rejected inside a
`describe` — it forces its own worker).

## Observing `unlisten()`

`hot.isListening()` read at the END of a gesture cannot see an `unlisten()` that
happened inside it. The focus scope manager re-listens on the `click` that follows
the `mouseup` whenever the press landed inside the grid or its portal, so the state
heals before the assertion runs, and a spec built on it goes green against a real
defect (that is one of the two reasons DEV-2787 escaped this tier; the other is
that no case asserted the listening state at all). Count `afterUnlisten` calls
over the named gesture instead — `EditorPreventCloseElementPage.startUnlistenCounter()` is
the pattern. Two gestures do NOT heal and are the ones to reach for when the spec
needs a user-visible symptom rather than a counter: a RIGHT click (it ends in
`contextmenu`, no `click`), and a press whose focus target sits outside the grid's
portal (nothing re-listens, and there the scope manager unlistens by design — so a
counter cannot tell the two mechanisms apart, and an `isListening()` assertion
there pins the scope manager, not the mouseup verdict).

## The server port

The webServer binds `8123` and has `reuseExistingServer` on outside CI, so a second
checkout — a worktree beside the main clone — silently attaches to the **first
one's server and build** and reports results describing the wrong code. Set
`HOT_TEST_PORT` to a free port to run two at once; the config passes it to
`support/static-server.mjs`, so the two never disagree. Before believing a strange
result, check who owns the port with `lsof -i :8123`. Background in
`.ai/WORKTREES.md`.

## Determinism

Ships at `error` in `.eslintrc.cjs`: no `waitForTimeout`, `sleep`,
`setTimeout` (the global timer only — bare, `window.setTimeout`, or
`globalThis.setTimeout` — and inside `page.evaluate` too, which is where a
banned `waitForTimeout` usually reappears; `test.setTimeout(ms)` and
`testInfo.setTimeout(ms)` set a budget, not a wait, and stay legal),
`networkidle`, `.only`, `.skip`, or bare `test.fixme` in specs **and page
objects** — the lint script covers `e2e` and `fixtures`, so a timer moved into
the page object a spec drives is the same fixed wait and is caught there — and
no `waitForFunction()` without an explicit `{ polling }`: the rAF default is
starved under parallel-worker load and times out on a healthy page, so the
call site states the interval (an options literal, also when wrapped in a
type assertion, is judged; a plain options variable is not). Wait on web-first assertions;
`expect.poll` for data probes. `test.fixme` is the tracked exception for a real
product bug: it requires an eslint-disable line naming the task
(`// eslint-disable-next-line no-restricted-syntax -- DEV-1234: <why>`), which
keeps every parked test counted and attributable. A `setTimeout` that is a
**scheduling barrier** rather than a duration (a chain of 0ms macrotasks that
lets a negative assertion prove "nothing else fired" — `expect.poll` cannot
prove a negative) takes the same disable line, naming the owning work and
carrying a TODO for the probe that will replace it; `e2e/customBorders.spec.ts`
`macrotaskBarrier()` is the one such site. Full rules: the
`handsontable-playwright-e2e` skill and its `references/determinism.md`.

The waits lint cannot see live beyond the spec's own text — a timer in a
fixture's inline script, a string-form `evaluate`, and the state a page-object
wait ends on. Six rules, one line each; the measured incident behind each one
is in
`references/determinism.md`:

- A `setTimeout` in the browser is `sleep()` moved into the page: probe the
  state and `expect.poll` it from the spec.
- `page.waitForFunction()` passes `{ polling: <ms> }`; a page object takes it
  from `awaitBundle()` (`fixtures/bundle.ts`), the one place the interval lives.
- A method that scrolls or mutates the grid ends on a render-state probe (first
  rendered row, draw counter), never on `scrollTop`/`scrollLeft`.
- A trigger that can deliver more than once is asserted on the LATEST entry of
  its kind, inside one `expect.poll`.
- A fixture build fails loud: the fixture captures the constructor throw, and
  `goto()` rethrows it.
- A negative assertion ("nothing fired") uses a bounded settle ONLY beside a
  positive control in the same test.

**A `page.mouse.wheel()` does not scroll the same distance on every engine.**
Firefox scrolls a short scroll container by one page of it per wheel event at
most, whatever `deltaY` says: `wheel(0, 2000)` over the 110px Filters value list
moved it 92px there and the whole distance on Chromium and WebKit. A test that
needs the list scrolled past a row turns the wheel inside `expect(…).toPass()`
until the state it waits for is there
(`filters-value-list-semantics.spec.ts`), never once with a large delta.

**A computed-style read in a shared page object declares the theme axis for
every spec that imports it.** The leg sweep reads a page object as a whole, so
one `getComputedStyle()` in `FiltersValueListPage` asked 17 specs for
`THEMES_TAG`. Keep such a read in the spec that needs it (`toHaveCSS()` on a
locator the page object returns).

**A scroll write is answered one frame later, and a read in between sees the
grid half-moved.** A programmatic scroll – a `scrollLeft` write, or a key press
the grid answers by scrolling – moves the master holder at once. The browser
dispatches the holder's `scroll` event at the start of the next frame, and the
engine syncs the frozen clones from that event, before the frame paints. A read
that lands in between sees the master a whole column ahead of a clone that is
about to follow it. Whether it does depends on where the read falls against the
frame boundary, not on the grid: `iframe-cross-realm-scroll.spec.ts` failed 6 of
150 runs that way, 25 on each of the six legs (`Expected: <= 2, Received: 64` on
`classic`, DEV-3115). Wait for the frame before the read.
`IframeWidthWindowScrollPage.waitForFrames()` awaits two animation frames of the
iframe, and the first callback runs after that frame's `scroll` event has been
handled. A wait on `scrollLeft` cannot do it, because the press has written it
already. When the test is about what the engine does while a key is **held**,
wait before `keyboard.up()`: released earlier, the event reaches an engine whose
key is already up, and the guard under test never runs. With that guard broken,
the old read failed 116 of 120 runs and the held-key wait failed 120 of 120.
A `page.mouse.wheel()` is a scroll write too, and a KEY pressed in that gap is
the worse case: the grid moves the selection on the rows it drew before the
scroll, scrolls nothing because the target still reads as visible, and the
redraw then takes the target away for good. On Firefox the gap was about 24 ms,
and `filters-value-list-semantics.spec.ts` failed its first attempt on three
runs in one day (DEV-4251). Before a key that follows a wheel, wait for the
redraw, never for `scrollTop`: an element of the old rows gone, when the scroll
takes it out of the drawn rows, or a render-state probe otherwise.

**`imeFastEdit` moves the browser focus after the selection, not with it.** The
grid focuses the selected cell in `afterRender`, and
`FocusGridManager#refocusToEditorTextarea()` (`focusManager/grid.ts`) then runs
a debounced `select()` on the active editor's input 1ms later, so the focus
arrives on a later task than `hot.selectCell()` returns. The legacy
`intlDateEditor` case read `document.activeElement` two frames later and failed
4 times in 30 days with `Expected <td class="current"> to be <input
type="date">`. Wait with a web-first `toBeFocused()` on the editor's input,
never with a frame count, and prove the focus STAYED with a bounded settle (two
animation frames and the `activeElement` read inside ONE `evaluate`) only beside
that `toBeFocused()`, which is its positive control
(`e2e/intl-date-editor-ime-fast-edit.spec.ts`). Firefox does not treat `select()`
on a date input as a focus move, so the refocus calls `focus()` first, and the
spec carries `CROSS_BROWSER_TAG`: the Firefox leg is the one that pins it.

**A selection can scroll the grid even when its cell is on screen.**
When the viewport has nothing to scroll, `selectCell()` and `selectCells()` still
run `scrollWindowToCell()`, in a microtask, so it has run by the time the
`evaluate` returns. It calls `scrollIntoView({ block: 'nearest' })` on the cell,
and a cell taller than the part of the holder that shows it (a merged block a
frozen pane covers) scrolls the master holder by a few pixels. The clones follow
one frame later, as above, so a read in between measures the master against
stale row headers, although the test wrote no scroll. The row heights decide
whether the holder has room to move, so it can happen on one theme only. After a
selection, poll the whole geometry read in one `expect.poll` (`toEqual` on the
full object). Never poll one field and then read the rest once: the field you
polled can come from a clone that is already drawn
(`merge-cells-frozen-bottom.spec.ts`, the outline test).

**A selection's window scroll lands a frame later when the selection scrolled
the viewport, and in a microtask when it did not.** `selectCells()` on a cell
outside the viewport scrolls the holder and queues `scrollWindowToCell()` for the
next `afterScroll`, which the holder's `scroll` event fires a frame later; on a
cell inside it the same call runs in a microtask, before the `evaluate` returns.
The row height decides which: in a 400px grid row 10 is inside the viewport on
`main` and `classic` and outside it on `horizon`, so a test that selected the
cell and then scrolled the window back to the top saw the window pulled down
again on `horizon` only, a frame after its `scrollY === 0` poll had passed
(`selection-viewport-scroll.spec.ts`, the Shift+PageDown test, DEV-3443). Before
undoing a selection's window scroll, wait for it to have landed (`expect.poll`
on `isCellInWindow()`), on every theme.

**An open editor follows the master, and its cell follows a clone.** Enter
scrolls a cell that a frozen pane mostly covers into view, as a selection can.
The editor is placed from the master's new offset at once, and the clone that
draws the cell catches up a frame later, so the two boxes disagree by the
whole scroll in between (DEV-3399). Read the editor and the cell in one
evaluation together with whether that clone has caught up, and retry the whole
comparison until it has (`FixedColumnsEndPage.editorAndCellBoxes()`).
Requiring the catch-up, not only a match, keeps an editor misplaced by exactly
the scroll from passing on the stale frame.

**A grid built without a layout settles in two draws, and the provisional flag
clears after the first.** When the container joins the layout, the first draw
renders the band and, at its end, settles the scrolling element (so
`readProvisionalLayout()` is already `false`), but the row heights measured
without a layout are dropped only on the way into the NEXT draw, which takes them
again. Between the two the band already fills the container while the holder's
scroll range still counts the stale heights: 6050px against 5830px of rows,
20-40ms apart (`unlaid-out-init-scroll-sync.spec.ts`, DEV-3114, the suite's most
frequent flake). Neither the fill nor the flag can stand in for the settle: poll
the scroll range against the rows (`UnlaidOutInitPage.expectScrollRangeOfRows()`),
with the lower bound in the polled value.

**`ht-grid-width-follows-content` appears one draw before the columns it makes
room for.** The draw that adds the class (a side panel beside a table wider than
the window) widens the root after the engine measured its columns, so `TableView`
queues one more draw on a timer. Until it runs, the master holds only the columns
the window shows, and the table ends short of the root and of the end panel. Never
read geometry on the class alone: wait for something only the second draw makes,
such as the last column (`SideLayoutSlotsPage.waitForWidthToFollowContent()`).

**A geometry read is two round trips, and the grid recycles its rows.**
`locator.boundingBox()` and `locator.evaluate()` resolve the node in one round
trip and act on it in another (`innerText()` and `getAttribute()` do both in one
injected call and are safe), and Walkontable reuses the same `<tr>`/`<td>` nodes
across a re-render. A node resolved as row 4 before a
scroll-driven draw is row 0 after it, so the read reports a normal row's height
for the tall one — `frozen-column-row-heights.spec.ts` failed 3 of 150 runs
under load with `Expected: 69, Received: 30` while the DOM was consistent at
every task boundary (traced in DEV-2827, after the flake had first been blamed
on the engine). Query and measure inside ONE `evaluate` on a node that is never
recycled (the table's root, the grid), read every value a comparison needs in
that same evaluation (`FrozenTallCellPage.rowHeights()`), and poll a pinned
expected value rather than comparing two reads with each other — two reads
that both landed before the draw agree with each other and prove nothing.

**An autocomplete list is drawn by a query the editor defers, and its last rows
sit on the edge of the drawn band.** `open()` queues the first query on a 0ms
timer and every key press queues another 10ms behind it
(`AutocompleteEditor#deferQuery`), so a read a fixed number of frames after the
key can see the list before the query ran: the legacy `sortByRelevance` cases
read an empty row text that way on the `-min` legs (`Expected '' to equal
'cyan'`). `editor.query` holds the text the list was last queried with, so read
it in the SAME evaluation as the rows and poll until it equals what was typed
(`AutocompleteChoicesListPage.listState()`); that read is also the positive
control for a negative assertion such as "the phrase is not highlighted".
`Ctrl`+`A` is a printable key to the editor and queues a query like a letter, so a
spec that empties the input and then presses arrow keys selects its text with
`ComboboxPage.input.selectText()` (`e2e/dropdown-key-value.spec.ts`): an earlier query
can satisfy the poll while the one `Ctrl`+`A` queued still waits to reset the highlight. The
list is virtualized and draws `visibleRows` rows, a sliver of the next one and one
buffer row, so a 12-entry list draws all 12 only through that sliver. A spec never
reads the editor's list state directly: it draws the list whole with `visibleRows` set to the
list's length plus one and reads it with `ComboboxPage.optionLabels()` (polled), or
gives the length of a list too long to draw through `aria-setsize` on its options
(`ComboboxPage.optionAria()`; the list writes `aria-setsize` only while it is windowed, that is when it holds more options than `visibleRows` shows, for any form of `source`), never by
pinning the last drawn row
(`e2e/autocomplete-choices-list.spec.ts`).

**`keyboard.press()` cannot make several presses share one animation frame
reliably.** Each press is its own round trip, so presses land a few milliseconds
apart. How many of them fall between two frames depends on the machine, the
bundle and the load. A race that needs several presses in one frame therefore
fails now and then, and never on demand. The arrow-key test in
`fixed-columns-end.spec.ts` failed that way on three pull requests in two days
with `Expected: <= 2, Received: 4` (DEV-3345). A window scroll queued by each
press ran after the grid had scrolled on, and pulled it back. Send the presses
from one `page.evaluate` task instead, as synthetic `KeyboardEvent`s that carry
their `keyCode`, and end on an `afterScroll` hook added after them, so it runs
after whatever they queued (`FixedColumnsEndPage.pressInOneTask()`). Assert that
the grid scrolled far enough for a queued scroll to have something to move, or
the test passes on the bug when the fixture changes. Real presses still get the
grid to its starting state.

**A draw count after asynchronous content depends on how many frames the
content arrived in.** The grid redraws at most once per animation frame for all
the image `load` and `error` events in it, and only for a row whose height
changed. A fixed ceiling on the draws therefore assumes how many frames the
responses spread over. In `async-image-frozen-columns.spec.ts`, six routes
released together can spread over one more frame under load. On a 4-worker leg
the test failed with `Expected: <= 3, Received: 4` while every row was aligned
(DEV-3457). Count batches in the fixture instead. A batch is an animation frame
in which at least one image source arrived for the first time: the fixture runs
a `requestAnimationFrame` counter and tags each first arrival with it. Bound the
draws made after the first arrival by the batches
(`AsyncImageFrozenColumnsPage.drawStats()`). Count frames, not intervals between
draws: a draw closes an interval, so a grid that drew once per arrival would
open a new interval with each one and pass. A redraw loop that the budget ends
still fails the bound, because its redraws bring no new image. The bound is
loose by design (at most one batch per source), so keep a test that lets held
responses through in separate frames and asserts more draws than the old
ceiling, and a test where one response settles every row (both in that spec). It also assumes nothing but arriving content makes the grid draw: a
fixture with a stretched or percentage-sized grid needs its draws to settle
before the release. And a loop that the budget ends runs as long as its
responses take, so wait until the draw count holds still
(`drawsHoldStill()`) rather than for a fixed number of frames.

**A Playwright route glob matches the whole URL, query string included.**
`**/fixture-image/*.svg` never matched `0.svg?small=1`, so those requests fell
through to the static server and 404ed, and the tests meant for 4px images ran on
broken ones. End the glob with `*` when the page adds a query
(`**/fixture-image/*.svg*`), and check that the content arrived
(`naturalHeight`, the response status), not only that the test passed.

**A hidden focused element blurs at the next rendering update, not when it is
hidden.** Chromium keeps a focused element that just went `display: none` as the
active element until the next rendering update runs the focus fixup, and only
then dispatches its `blur`. Anything a `blur` handler does (the comments plugin
saves the editor's text from it) therefore lands a frame after the hide, while
`toBeHidden()` on the element resolves at once. A read of the saved comment
right after the press that hid the editor saw it empty on the `-min` legs
(`collapsible-indicator-dropdown-menu.spec.ts`, DEV-3444); in one task with the
press it is empty every time. Poll the state the blur writes, never read it once
after the hide.

**Where a flake goes.** In CI the config adds a `json` reporter
(`test-results/report.json`, shipped inside the `playwright-report-*` failure
artifact), and `.github/workflows/test-health.yml` collects every `flaky` or
`unexpected` test of a red run into the cross-run ledger at
<https://handsontable.github.io/handsontable/test-health/>: per test, 7- and
30-day counts, distinct runs, legs, and a "needs ticket" flag at 2+ distinct
runs in 30 days — the playbook's line for a fix or migration ticket. A `flaky`
outcome (failed, then passed on retry) reaches the ledger only because
`failOnFlakyTests` fails the leg; keep `retries` at 1 in CI for that to hold.
`.github/scripts/__tests__/playwright-flake-settings.test.mjs` pins all three
settings (`failOnFlakyTests`, `retries`, and `forbidOnly`) as text in the root
`test:tooling` gate, and fails with this reason if one moves. The report path
is pinned by `.github/scripts/lib/test-health.mjs` and asserted in
`.github/scripts/__tests__/test-health.test.mjs`, so moving it means changing
all three places. The frozen Jasmine suite's reds reach the same ledger from the
`puppeteer-failed-specs-*` records: one leg on a pull request, six on the nightly.

**Where the time goes.** Every leg, red or green, also uploads
`playwright-durations-<leg>`: one JSON file that
`.github/scripts/playwright-durations.mjs` writes from the same
`test-results/report.json` after the run step (the leg's wall-clock, workers,
counts, and the milliseconds of every spec file and test, retries included). A
sharded leg uploads one such part per shard (`-s<i>`, the summarizer told its
`--shard`), and the collector folds them back into the leg: its wall-clock is
the longest shard (what the leg costs when its shards start together; the span
from the first start to the last end is kept beside it for the queueing), the
counts and rows add up, and the page lists the parts under each run.
`test-health.yml` records the develop pushes' files in
`test-health/durations.json` (a pull request's stay in its own run for 3 days),
and the "Where the time goes" section of the same page shows each leg's
wall-clock and test count over 30 days, the 30 heaviest spec files, and every
test over 3 s. Read it before a change to workers, shards or the leg matrix, and
measure the change against its per-leg P50 and P90, the input a later e2e budget
is derived from (no gate reads it yet). The legs no longer run the same tests
("Declaring the legs" above), so each leg's count and wall-clock compare with
that leg's own history only, never with another leg's, and not across the merge
that introduced the declarations. The nightly's full-matrix files upload like
every leg's and are never recorded: a schedule is not a develop push. The JSON reporter feeds both sections,
so it stays in the CI reporter list with its output path; the durations file
path and artifact name are pinned in
`.github/scripts/__tests__/test-health.test.mjs`. A change to the leg matrix or
to a leg's shard count also changes `DURATIONS_LEGS` in
`.github/scripts/lib/playwright-durations.mjs`: the collector records only the
legs on that table, folds each leg's parts against the count there, and
`.github/scripts/__tests__/playwright-durations.test.mjs` fails until it matches
`e2e.yml`.

## Quarantine

`failOnFlakyTests` stays on: a test that passes only on retry fails the leg, and
fixing the flake is the answer. Quarantine is the narrow, expiring, capped
exception for a *known* flake that would otherwise redden every unrelated pull
request until the fix lands. The mechanism below is this tier's only. The visual
suite parks a flaky capture with the same limits (owner, 30-day expiry, cap of
six) through `visual-tests/visual-quarantine.json`, whose checks import
`lib/quarantine-policy.mjs`; its rules are `visual-tests/AGENTS.md`, Guardrails
(G5). The frozen Jasmine suite has no quarantine: a flaky legacy spec migrates
here instead.

- **Tag through the helper, never by hand.**
  `test('title', quarantined('DEV-1234', '2026-10-08', 'why'), async() => …)`
  (`fixtures/quarantine.ts`). The helper writes the `@quarantine` tag and a
  `quarantine` annotation carrying the owning task id, the expiry and the
  reason. A bare `'@quarantine'` literal is a lint error, and an annotation the
  reporter cannot read fails the run: no task id, no quarantine.
- **Locally too, not just "the leg".** The reporter runs in every configuration, and its
  downgrade only fires when a live quarantine covers the flake. So `npx playwright test` locally
  (where `failOnFlakyTests` is off) now exits 1 on an *un*quarantined flaky test that Playwright
  itself would have passed — the same verdict CI reaches. Quarantine or fix the flake; do not
  reach for `.skip`. The expiry horizon is re-checked at run time as well as at load, so a
  hand-written annotation with a far-future date does not buy an unbounded downgrade.
- **A quarantined test still runs and still reports.** Only its *flaky* verdict
  is downgraded from "fail the leg" to "report": the reporter
  (`reporters/quarantine.ts`, last in the reporter list) prints it, writes a
  `::warning` on the checks tab, and sets the step output `quarantined-flaky`
  so `e2e.yml` still uploads the report and the ledger records the test. A test
  that fails outright is not covered — quarantine is for flakes, not for
  failures. Never `.skip` a flake.
- **Expiry: at most 30 days out**, checked when the spec loads. Past the date
  the flaky verdict fails the leg again, and the tag on a passing test raises a
  warning asking to be removed.
- **Cap: 6 quarantined tests at once**, counted as distinct tests (one test
  across every project it runs on is one) by the run that sees them. A leg that
  runs in shards is several runs, each counting its own shard, so
  `lib/__tests__/quarantine-policy.test.mjs` counts the whole tree's quarantined
  tests against the same cap, lists the specs that carry one, and refuses a
  describe-level `quarantined()` (it would park every test inside while a count
  sees one): quarantine one test at a time. The entry after the cap fails the
  run even when every test passes; fix one before parking another.
- **Visible.** The ledger at <https://handsontable.github.io/handsontable/test-health/>
  shows quarantined tests with their entry, so nothing is parked silently.

The decision logic is pure (`lib/quarantine-policy.mjs`, tested in
`lib/__tests__/` through the root `test:tooling`); `e2e/quarantine-policy.spec.ts`
proves the exit codes end to end by running synthetic projects in a child
process (no browser). `QUARANTINE_CAP` and `QUARANTINE_MAX_DAYS` live in the
policy module; change them there, in this section, in the G5 bullet of
`visual-tests/AGENTS.md`, and in `visual-tests/visual-quarantine.json`'s
`$comment` together. The visual quarantine imports them, and
`visual-tests/lib/__tests__/visual-quarantine.test.mjs` pins 6 and 30, so it
fails until you do.

## A11y: the axe scan and its baseline

`a11y/axe.spec.ts` runs axe-core (`@axe-core/playwright`) over the pages of `a11y/pages.mjs`, each
on the three themes, and `reporters/a11y.ts` compares every finding with the committed baseline,
`a11y/axe-baseline.json`, through the pure comparator in `lib/a11y-baseline.mjs`. CI runs it as
one job, `A11y / axe` (`.github/workflows/a11y.yml`, gated like the Playwright legs on the UMD
build), in **warn mode**: a finding that needs action is reported everywhere and the job stays
green. The only reds are tooling failures: a fixture that does not load, a constructor throw, a
menu or an editor the keyboard did not open, an invalid baseline, a run that completed no scan.
The baseline is a ratchet that only moves with the code: the pull request that fixes a finding
deletes its entry. Locally: `npm --prefix tests run test:a11y`, after `build:umd`,
`build:styles.min` and `build:themes-css.min` (an unstyled grid gives wrong contrast results;
`README.md`).

- **The scan includes the grid's root container, that grid's own portal, and a popup portal its state
  marks, nothing else.** `.include(root)` plus the instance's `rootPortalElement`, the `body`-level
  element the core appends for menus and the comment editor. The spec marks that element with a data
  attribute before the scan (`markPortal()` in `a11y/harness.ts`) and includes the attribute, never the
  `.ht-portal` class: every instance appends a portal, so on a page with several grids the class would
  scan the other grids' menus too and key their findings to this page. A state whose popups mount in a
  portal of their own marks it with the same attribute: the formula states mark hyperformula-ui's
  `.hfe-popup-portal` (`markFormulaPopups()` in the harness). The fixture page's own buttons, inputs
  and headings are not the product, and a finding on them would be baselined forever. A page
  whose fixture holds several grids names its `root` (`nested-headers`, `read-only`); the default
  is `[data-testid="grid"]`.
- **A page that is not fully built is a red test, never a scan.** Three checks run before the
  state is reached and the scan starts: an uncaught page error (`pageerror`, collected from before
  `goto()` until the state is reached), because about half the fixtures report no constructor
  error of their own and a plugin that throws after the root wrapper exists leaves a page that
  looks ready; the fixture's own constructor error (`htBuildError`, `data-init-error`); and the
  theme stylesheet, read as the `--ht-line-height` token on the root wrapper, because a missing
  theme `.min.css` gives an unstyled grid whose contrast and target-size results are wrong
  without anything failing.
- **WCAG 2.2 A and AA, violations only.** The rule set is the tags `wcag2a`, `wcag2aa`, `wcag21a`,
  `wcag21aa` and `wcag22aa`, the target level; the published conformance report
  (`docs/content/guides/accessibility/accessibility-conformance-report/`) states conformance per
  criterion. Best-practice rules are
  not in it, on purpose; the nightly axe discovery run (below, "A11y: the checks beyond axe") runs them
  for triage. An `incomplete` result (axe could not decide, most often a contrast it
  could not compute) is counted in the raw scan JSON and the report, and is never a finding.
- **One bundle, three themes, and the variants on pages of their own.** The scan runs on the plain
  UMD bundle: the minified full bundle renders the same DOM. It runs on `main`, `horizon` and
  `classic`, because the contrast and the target-size results depend on the theme, and a baseline
  entry names its theme. The dark color scheme and right-to-left layout are pages, not another
  axis: the `dark-*` pages load their fixture with `?scheme=dark`, which `grid.html`,
  `filters-value-list.html` and `dialog-states.html` map through the same fail-loud allowlist as
  `?theme=` to the theme's dark class (`ht-theme-<theme>-dark`), and the `rtl-*` pages use fixtures
  that build a right-to-left grid. The `colorScheme` option cannot stand in for the class: it needs
  the theme engine and does nothing on a grid themed by a CSS class, which is how every fixture
  loads its theme.
- **A separate config, one project.** `playwright.a11y.config.ts` spreads `playwright.config.ts`
  (server, port, base URL, traces) and replaces the projects, the way the engines config does.
  The e2e config's project list is pinned by `e2e/leg-declarations.spec.ts` and
  `.github/scripts/__tests__/e2e-legs.test.mjs`, and the leg-declaration sweep reads every spec
  under `e2e/`, so a scan that is not a functional test stays out of both: no leg tags, no shards.
  The quarantine reporter is not in its list either (nothing is quarantined in a scan). The a11y
  reporter resolves the baseline from its own location, not from `config.rootDir`, which is the
  config's `testDir` (`a11y/`), one level below the package. It reads screenshots from the spec's
  `scans/` folder, never from beside an attachment: Playwright copies an attached file into its
  own attachments folder. The config collects one more spec, `a11y/discovery-targets.spec.ts`, the
  pull request's guard for the axe discovery run ("The axe discovery run" below). Its tests attach no
  scan, and the reporter fails a run that completed none, so run the guard alone with
  `npm --prefix tests run test:a11y-targets`, which leaves that reporter out.
- **Every opener drives the keyboard.** Shift+F10 for the context menu, Shift+Alt+ArrowDown for
  the dropdown menu, Enter for an editor, Ctrl+Alt+M for the comment editor (which also focuses
  it; `showAtCell()` would only show it), ArrowDown and ArrowRight to reach a submenu, after
  `selectCell()` through the API so the keys reach the grid. Four states have no surface for a key
  to open, and reach theirs through the API or the pointer: the data-provider page releases its
  parked fetch, `selection` lays a selection (the phone's selection handles), `selection-hover`
  selects a range and hovers it (the desktop selection handles draw only under the pointer), and
  `async-pending` starts a value that never settles. A page with `device` (the phone handles) runs
  in a describe block that emulates the device from the first load, because the core decides at
  construction whether it runs on a phone. The scanned DOM is the one a keyboard user reaches,
  which is what the menu findings are about. The instance is read inside the page through the
  `__hotInstance` the core stamps on `.ht-root-wrapper`, so no page says which global holds its
  grid, and the lookup is spelled out inside each `evaluate` (Playwright serializes the callback's
  source; a helper defined in the spec is not visible in the page).
- **Every value a report writes is escaped for where it lands.** The job summary and the check
  run are markdown GitHub renders, and their values come from axe and the fixture DOM: every one
  goes through `escapeMarkdownText()`, which backslash-escapes the backslash together with every
  other character markdown or HTML reads, in one pass. Escaping the pipe alone kept the cells
  apart but let a backslash in the value pair with the added one and let `<`, backticks and
  emphasis through as markup (CodeQL's `js/incomplete-sanitization`). A target sits in a `<code>`
  element, not a backtick span, because a code span cannot escape a backslash, and a URL is linked
  only when it is plain https (`isSafeLink()`). The HTML report escapes every value through
  `escapeHtml()` and embeds only `data:image/jpeg|png` screenshots. The pull request comment also
  breaks anything shaped like a task id (`neutralizeTaskIds()`), and `validateBaseline()` refuses
  an issue title that names one: the ClickUp integration attaches every task id it finds in a pull
  request comment, permanently.

### The baseline: known issues and their findings

The baseline has two lists, and the split is the point. **`issues`** is the catalog of known
accessibility problems: a stable id local to this repository (`grid-roles`), a title that says
what the problem is, and optionally the `tracker` task that owns the fix. **`entries`** is where
each issue shows: one entry per page, theme, rule and target, with the number of nodes that carry
it. An entry names its issue, never a tracker task, so the gate does not follow a task's
lifecycle. A task closed for any reason leaves no entry pointing at it; a new finding can be
baselined under an issue before anyone files a task (the tracker is optional); and the reports
group by what a problem is, not by who owns it. A tracker id appears only on the issue, which is
also what keeps the reports' prose free of task ids: the one-id rule (root `AGENTS.md`) is about
pull request text, and a report linked from one should not need a second id policy.

```json
{
  "axeCoreVersion": "4.14.0",
  "issues": [
    {"id": "menu-separators", "title": "Menu separators are exposed as menu items", "tracker": "DEV-2944"}
  ],
  "entries": [
    {"page": "context-menu", "theme": "main", "rule": "aria-required-parent", "target": "td.htSeparator[role=\"menuitem\"]", "impact": "critical", "nodes": 9, "issue": "menu-separators"}
  ]
}
```

This is the schema the conformance-report generator reads. `page` is an `id` of `a11y/pages.mjs`;
`theme` is `main`, `horizon` or `classic`; `rule` is the axe rule id; `target` is the fingerprint
below; `impact` is axe's (`minor`, `moderate`, `serious`, `critical`, or `null`); `nodes` is a
positive integer; `issue` names an issue `id`. An issue has `id` (kebab-case), `title` and an
optional `tracker` (`DEV-1234`). Nothing else is allowed, and
`lib/__tests__/a11y-baseline.test.mjs` (root `test:tooling`) refuses an unknown field, an entry
whose issue does not exist, and an issue with no entry left: an issue leaves the catalog with its
last finding, and its tracker can close then. One entry or issue per line, entries sorted by page,
theme, rule and target, so a diff reads as a list. `axeCoreVersion` is the exact engine the
baseline was taken with: both axe packages are pinned exact in `package.json`, a bump re-runs the
scan and refreshes the baseline in the same pull request, and the reporter warns when the engine
the scans **ran** (`results.testEngine.version`) differs from it. It compares the engine, not the
`axe-core` package the tests depend on, because `@axe-core/playwright` resolves its own copy.

**The target is what the node is, read from its own start tag** (`targetFingerprint()`): the tag,
the first class that describes the node with that class's BEM modifiers, and the `role` and
`type` attributes (`td.htSeparator[role="menuitem"]`, `button.ht-button.ht-button--primary`,
`textarea.handsontableInput`). It is not the selector axe picked to reach the node, because axe
picks the shortest unique selector on the page: the same editor textarea was `.handsontableInput`
on one page and `textarea` on another, and axe anchors on Handsontable's random root id
(`#ht_2748fc73094c28f8`) and on each menu item's `aria-label`. Classes for state, layout or
instance are skipped (`VOLATILE_CLASSES`: `current`, `htDisabled`, `afterHiddenRow`,
`htCustomMenuRenderer`, `ht_<random>`), because a key built on one changes with the selection: a
menu item is `htDisabled` or not depending on what is selected when the menu opens. Add a class
there when a key turns out to follow a state. When axe gives no start tag, the fallback is the
selector's last compound with positional indexes collapsed and attribute values other than `role`
and `type` dropped.

**The node count is part of the ratchet.** The key names a kind of element, so a regression that
spreads a known finding to more elements keeps its key; only the count shows it. The comparator
sorts a run into six sets, each with a one-line remedy:

| Set | Means | Remedy | Block mode |
|---|---|---|---|
| new | the key is not in the baseline | fix it, or add an entry under an issue (the report names the issue when the same rule and target are known elsewhere: the one the finding's own theme files them under when it has such an entry, otherwise the one most entries in any theme name) | fails |
| grown | more nodes than recorded | fix the new ones, or raise `nodes` | fails |
| matched | exactly the recorded count | nothing | passes |
| improved | fewer nodes than recorded | lower `nodes` | fails |
| stale | the page and theme were scanned and the key did not reproduce | delete the entry, and its issue with its last one | fails |
| unverified | the page or theme was not scanned this run | nothing until it runs | passes |

### Adding a page

Add an entry to `a11y/pages.mjs`: `id` (a kebab-case slug that names the surface, not the
fixture; one fixture can be scanned in several states), `fixture` (under `fixtures/demo/`),
`query` (appended after the theme), `root` (when the fixture has several grids), `cell` (where a
menu or an editor opens; `[1, 1]` when absent), `state` (one of `STATES` in `a11y/harness.ts`: add a new
opener there for a new kind of surface, keyboard first), `device` (a Playwright device to emulate,
for a surface that exists on a phone only), `surface` (what it covers), and `licensePreset` (a
key of `LICENSE_PRESETS` in `fixtures/licenseTiers.ts`, for a page that shows what a license
key leaves out). `pages.mjs` is plain JavaScript and cannot build a key, so every spec opens a
catalog page through the TypeScript `fixtureUrl()` in `a11y/harness.ts`, which appends the
preset's made-up tiers and key and throws on an unknown preset; the `fixtureUrl()` of
`pages.mjs` leaves them out, so the HTML report and `a11y-findings.json` link such a page to the
URL its scan recorded (`withScannedUrls()` in `lib/a11y-suites.mjs`). Keep
`{ id: '…'` at the start of the entry's first line: the check run annotates a new finding on that
line, and `lib/__tests__/a11y-check-run.test.mjs` finds every page there. The fixture keeps the
fixture contract above: the `?theme=`/`?bundle=` block, `window.htBuildError` or
`data-init-error` on a constructor throw, which the spec turns into a red test. Run the scan;
every finding the new page reproduces is new, and the report says which known issue each one
belongs to. The tooling test refuses an entry whose page is not in the list, so removing a page
means deleting its entries (and an issue left without any) in the same change. List the new page
under the plugin or editor it scans in `a11y/coverage.mjs`. The same run opens the new page in the
dark scheme and right to left (`a11y/discovery-targets.spec.ts`), as the axe discovery run will: a
fixture or an opener that does not build a variant fails there ("The axe discovery run" below has
the two rules that make one build).

### Coverage: every plugin and editor is accounted for

`a11y/coverage.mjs` has one entry per folder under `handsontable/src/plugins/` and
`handsontable/src/editors/`, and `lib/__tests__/a11y-coverage.test.mjs` (root `test:tooling`) reads
the folders from disk and fails on one without an entry, on an entry without a folder, and on a page
id that `pages.mjs` does not have. An entry is `pages` (the pages that scan it), `none` (it draws
nothing a scan of a resting page could check, and why: sizing, data, events, a guide drawn only
during a drag) or `gap` (it draws UI no page scans yet, and what is missing). The point is the
decision, not the list: a new plugin or editor cannot land without someone saying how its UI is
scanned. A gap is debt, so `A11Y_GAP_LIMIT` is exactly the number of gaps: a new one fails the test,
and the change that closes one (adds its page, baselines what the page finds that already existed
under an issue) lowers the limit. `none` is for code that really draws nothing at rest; a control
that waits for a fixture to turn it on is a gap.

### Baselining a finding, and fixing one

A finding the pull request caused is fixed in that pull request. A finding that is real but
belongs to work not done yet gets an entry: copy the snippet from the remedy (it carries the node
count and, when the rule and target are known elsewhere, the issue) into `entries`, at its sorted
place. A problem the catalog does not have yet gets an issue too, with a title that says what is
wrong; its `tracker` waits until someone files the task. The pull request that fixes an issue
deletes its entries and the issue; one that fixes some of an issue's nodes lowers `nodes`.

**On a pull request the check run judges every entry the pull request adds and every count it
raises** (`lib/a11y-baseline-guard.mjs`, against the base commit's baseline and page list). Each is
one of four kinds:

- **Inherited:** the entry's page is new in this pull request (not in the base commit's
  `a11y/pages.mjs`), and the base baseline has the same finding (the same issue, rule, target and
  theme) on another page. A new page shows what every grid has. Allowed.
- **Accepted:** the entry's theme is an accepted theme (`ACCEPTED_THEMES` in `lib/a11y-baseline.mjs`: the
  classic theme, a legacy theme the docs call not fully accessible). Allowed with no label, and listed with a
  notice ("A11y: the verdict of a check run", the accepted-theme bullet).
- **An approved exception:** the entry's issue names the task that owns the fix in `tracker`, and the
  `a11y-exception-approved` label covers the entry. Allowed, and listed as an exception.
- **Own:** anything else, a raised count included. The `A11y / axe report` check run is red, whatever
  the finding's severity: a finding left out of the baseline is reported at its severity, and an entry
  must not turn it green.

The match for inherited is strict because an issue alone is too wide: `horizon-contrast` holds every
text contrast failure of the horizon theme, so a new page filing its own contrast failure under it
would pass. A new page that shows an old defect on an element no other page shows (a native time
input the base never scanned) is therefore not inherited either: a person decides that it is old debt.

**The approval is a label a person adds by hand, never an agent.** Sessions push and open pull
requests from a maintainer's account, so "the author approved" proves nothing, and GitHub takes no
approving review from the author. The accessibility lead reads the exceptions the check run lists,
adds the `a11y-exception-approved` label by hand, then re-runs the `A11y / axe` job: the check run
reads the label live from the pull request's events, the latest by time and id rather than by its place
in the listing (GitHub documents no order), and no run starts on a label. **An agent never
adds the label, re-adds it, or asks a tool to add it**, on any pull request, its own included: GitHub
would record the agent's label under the maintainer's name, as that person's approval. An agent may
remove it, since withdrawing an approval grants nothing. The label covers the entries the baseline
held, at those counts, at the head the pull request had when the label went on (the head of the
latest pull request run of the branch created before it: a run is created when a push arrives, so no
commit date can move it). An entry added or a count raised after that is not covered, and the check
run is red again until the label is added again. `A11Y_EXCEPTION_APPROVERS`, a repository variable
of comma-separated logins, limits who may approve; unset, anyone who can label the pull request may,
and the check run names who did. The fix task is named on the issue (`tracker`), never in the pull
request's text: one task id per pull request (root `AGENTS.md`).

A label rather than an environment approval like the visual gate's: an environment holds its job, and
`CI Gate` needs the a11y job, so an exception would block the merge, which only a required check may
do. The visual gate dropped its label for being content-blind; this one is bound to the baseline at
the head it approved. A growth the check run could not judge (the base commit, its baseline or page
list, the label's events or the approved head's baseline unreadable) is a tooling failure of the
check run, never a pass.

### The reports, and the visible gate

The reporter writes four outputs into `test-results/a11y/`, and CI publishes each:

- **The job summary** (`summary.md`): the headline, a table per set that needs action with its
  remedies, and the known issues with their counts.
- **The HTML report** (`a11y-report.html`, `lib/a11y-report.mjs`), built to **locate every
  element**. A card per new or grown finding gives the fixture to open (a link to the local
  fixture server, `http://localhost:8123` by default) and the steps to the scanned state
  (`stateSteps()` in `pages.mjs`), then every element with its selector (copyable), its full DOM
  path (axe's `ancestry`, which the spec asks for), its box on the page, its markup and axe's
  reason, and a screenshot with the elements outlined and numbered. Then the findings by rule, a
  page × theme heatmap linking each cell to its fixture, every known issue pictured on one scan
  with every location, and every scan. A scan is photographed only when it holds a finding that
  needs action or is the page an issue is pictured on (`marksForScan()`, `representativeScans()`),
  so a clean run carries about six screenshots. One self-contained file (inline styles,
  screenshots as data URIs, no request to anything), dark by default with a light toggle, readable
  without JavaScript (the script adds the toggle, copy buttons and a filter). It is an
  accessibility report, so it is accessible itself: headings in order, header cells, a status is
  always an icon and a word as well as a color, white numbers and outlines on colors that clear
  4.5:1. CI uploads it unzipped (`archive: false`), so it opens in the browser from the run page.
  It is ours rather than a stock axe report: the stock one had no release since 2024, loaded
  jQuery and Bootstrap from public CDNs, could not show screenshots, and listed known and new
  findings alike.
- **The sticky pull request comment** (`lib/a11y-pr-comment.mjs`, posted by
  `scripts/a11y-pr-comment.mjs`): posted on every pull request the scan ran on, clean or not, and
  edited in place on every later run (`upsertComment()` finds the old one by `COMMENT_MARKER` and
  the Actions bot as the author), so a reviewer always sees the scan. A clean body is short: the
  headline, the scan (scans, pages × themes, axe-core), the links to the report, the run and the
  check run, and the findings by rule as a chart. A body that needs action adds what needs action
  (up to fifteen rows) before the chart. Never a screenshot (an
  artifact needs a login, and GitHub fetches comment images without one). The chart is a table
  of text bars (`textBar()`, block characters to an eighth), counted by `findingsByRule()` like
  the HTML report's overview: a comment holds no script and no image it can fetch, a Mermaid
  chart renders in a frame a screen reader cannot read, and GitHub strips `aria-hidden`, so the
  bars sit in their own `Chart` column beside the numbers.
- **Baseline growth is judged on the check run and listed in the comment.** The comparator judges
  the scan against the pull request's own baseline, so a pull request that adds entries to it reads
  as clean. The check-run step and the comment step both read the baseline at the base commit
  through the REST API (`baseCommit()`, `readBaseBaseline()`), `baselineGrowth()` lists every entry
  the pull request adds and every count it raises, and `baselineGuard()` judges each as inherited,
  accepted, an approved exception or the pull request's own ("Baselining a finding, and fixing one" above).
  The check run is red on an own entry and annotates it on its baseline line; the comment's headline
  says how many, ❌ when one is the pull request's own (the check run is red then) and ⚠️ otherwise,
  and a section groups them by issue and spells out the first ten, own first, each with its kind. The base commit is the first parent of the
  checked-out merge commit (`A11Y_CHECKOUT_SHA`), never the payload's `base.sha` when there is a
  merge commit: a re-run, or a branch that merged the base in, leaves `base.sha` behind the tip the
  merge ref was built on, and every base change in between would read as growth (`.ai/CI.md`, the
  diff-scoped gate trap). An entry is keyed as the comparator keys it (page, theme, rule, target),
  so one the base has under another issue is moved, not added: renaming or splitting an issue
  moves all its entries, adds no debt, and gets one line saying where they went. A base file that
  is missing or not JSON is a tooling failure of the check run and, in the comment, a ❌ headline
  and one line saying the growth is unknown, never a failed step. Approving the pull request accepts inherited
  entries, accepted entries and approved exceptions only. Locally, read the base at the merge base, not at
  `origin/develop`, or everything `develop` changed since the branch forked reads as this branch's:
  `git show "$(git merge-base origin/develop HEAD)":tests/a11y/axe-baseline.json > base.json` and
  the same for `tests/a11y/pages.mjs > base-pages.mjs`, then
  `node scripts/a11y-check-run.mjs --dry-run --base base.json --base-pages base-pages.mjs` (or
  `a11y-pr-comment.mjs` with the same flags). `--approval <file>` stands in for the label:
  `{"by": "<login>", "at": "<ISO time>", "baseline": "<the baseline file at the approved head>"}`;
  one that cannot be read or is not that object is a tooling error when the baseline grew, as an
  unreadable label is in CI.
- **The agent findings** (`a11y-findings.json`, `lib/a11y-findings.mjs`): the same run, concise and
  machine-readable, for an implementer agent. `needsAction` lists each finding that needs action
  with its page, theme, fixture URL, steps, rule, WCAG criteria, element, counts, remedy and up to
  ten elements (selector, DOM path, box, markup, reason), and `accepted`, true for a new or grown
  finding on an accepted theme (listed, never to fix; "A11y: the verdict of a check run"); `issues` lists every known issue with
  every location, one locator each and the impact the scan gave it (the one the check run counts,
  which the findings ledger reads); `pages` says once how to reach each page's state;
  `reproduce` has the commands. `schema` (`FINDINGS_SCHEMA`) changes when a field is removed or
  renamed. `comparison.json` beside it holds everything and is several times larger.
- **The check run** `A11y / axe report` (`lib/a11y-check-run.mjs`, posted by
  `scripts/a11y-check-run.mjs` on the pull request's head commit, never the merge commit). It is
  the visible verdict while the job stays green, by the severity rule ("A11y: the verdict of a
  check run"): on a pull request or a push a new or grown finding counts at its impact (a tracked
  one as a warning at most), on an audit every open finding is listed and one the findings ledger does
  not hold as open counts (known debt and a flapping return are a warning at most), and one on an accepted theme is a warning at
  most in both; `failure` on a critical or
  serious one or a tooling failure, `neutral` on a moderate or minor one, `success` otherwise, and
  `failure` on any finding that fails the run in block mode (`blocksRun()`), and on a pull request `failure` on a
  baseline entry the pull request added as its own (the baseline guard above). The counts are in its
  title, the summary and the report link on its page, and an annotation per finding on the line to
  change (`pages.mjs` for new and grown, the baseline for known, improved and fixed, and for an own
  entry or an approved exception). Only `CI Gate` is required, so it never blocks a merge by itself.

A fork's or Dependabot's token can write neither checks nor comments, so both steps carry the
canonical fork guard and `continue-on-error`; the summary, the report and the agent findings
still carry everything there, without the baseline guard, which reports on the check run alone.
Locally, `node scripts/a11y-check-run.mjs --dry-run` and `node scripts/a11y-pr-comment.mjs --dry-run`
print what CI would post (without `--base` both leave the baseline growth out, which CI always
judges on a pull request). The raw axe result per page
and theme, with its screenshot, is in the `a11y-axe-results` artifact (`scans/<page>--<theme>.json`,
three days), beside `comparison.json`, `a11y-findings.json` and `summary.md`. GitHub shows at most
ten warning annotations per step, so a run with many findings shows the first ten there and the
check run, the comment, the summary and the report hold them all. The chain from the orchestrator
to the config is pinned by `.github/scripts/__tests__/a11y-workflow.test.mjs`.

### Warn mode, and when it flips

`A11Y_MODE` in `lib/a11y-baseline.mjs` is the whole switch, and the tooling test pins its value.
In `warn` the run's status is Playwright's own and the check run follows the severity rule
("A11y: the verdict of a check run"). In `block`
a new, grown, improved or stale finding fails the run and the check run: the ratchet then holds
both ways, since a fixed finding whose entry was not updated is a red run too. A new or grown finding on an
accepted theme (`ACCEPTED_THEMES`, the classic theme) is the exception: it is reported and fails nothing,
while its improved and stale entries still fail. An unverified
entry never changes the status. The flip comes after a replay of the comparator over recent pull
requests shows it reports what changed and nothing else (precise before blocking); it changes the
constant, the pinned test and this section together. Both modes are covered by the tooling tests,
so the flip needs no new test.

The exit status itself is proven end to end by `e2e/a11y-reporter.spec.ts` (no browser, about
four seconds), the way `e2e/quarantine-policy.spec.ts` proves the quarantine reporter's: each case
runs a synthetic Playwright project whose tests attach hand-written scans, with the reporter's two
test-only options, `baseline` (a path) and `mode`, which `playwright.a11y.config.ts` never passes.
A new finding in warn mode exits 0; a failed test, a run with no scan and a baseline that does not
validate exit 1; block mode exits 1 on a new finding and 0 when every finding is known; and a
tooling problem prints as one escaped annotation. Every workflow command the a11y job prints goes
through `workflowCommand()` in `lib/a11y-baseline.mjs`: a problem quotes the baseline, and an
unescaped newline or `%` would cut the one line that explains a red job.

## A11y: the checks beyond axe

The axe scan reads the accessibility tree against axe's rules. It never presses a key, measures a
focus ring, zooms the page, turns on forced colors or drags anything, and the published conformance
report still marks criteria "Not Evaluated" for want of that evidence. The checks in `a11y/checks/`
measure those. Each check is one Playwright project of `playwright.a11y-checks.config.ts`, named by its
id, and each test of a check measures one target: a page of the catalog (`a11y/pages.mjs`) in a theme
and a state, or a variant the check makes of it (dark, right to left, a phone). What a check measured
lands in one evidence document per check, which the conformance report generator cites per
criterion.

- **Report-only, and the rule is one constant.** `EVIDENCE_MODE` in `lib/a11y-evidence.mjs` is
  `report`, and `lib/__tests__/a11y-evidence.test.mjs` pins it. A finding is a row in the job summary and
  an annotation, and never fails a test or the job; the `A11y / <check> report` check run follows the
  severity rule ("A11y: the verdict of a check run"), red on a critical or serious finding at the target
  level and on a check that did not measure everything. A test fails for tooling only (a fixture that
  does not load, a state the keyboard did not reach), and the document records that test as a target
  with `status: 'error'` and its error as a problem. So does a test that did not run (the run stopped
  before it, or a failure before it skipped it: a `beforeAll` hook, an earlier test of a serial group, the
  worker) and one whose part is not readable
  JSON or does not validate: only a test that asked to be skipped is left out, so `summary.byCriterion`
  never reads a partial run as a full one. A test that measured only on a retry is flagged
  (`flaky`) and listed as a problem too. Flakiness is a finding against the check, not the product: fix
  the measurement, never quarantine it. A check that starts gating changes the constant, its test and
  this section together, after its findings have proven precise.
- **One document per check, in one shape.** `test-results/a11y-checks/<check>.json` (`mergeEvidence()`):
  `check`, `title`, `mode`, `triage` (whether the check's records are for sorting rather than evidence; a
  triage document's `summary.byCriterion` is empty), `criteria` (what the check evidences, from
  `EVIDENCE_CHECKS`), `run` (the commit the run tested, the head on a pull request and never the merge
  commit, so `null` on a pull request run without `A11Y_HEAD_SHA`; the ref, the run URL, the browser
  and its version, the Handsontable version and build date),
  `targets` (every target, measured or not, with the criteria it evaluated and the path of its detail
  file), `findings`, `problems` and `summary`. A target is its page, theme and variant: a check that
  measures one page two ways (a scheme, a state, an interaction) gives each its own variant, because a
  second part for the same target is dropped as a problem (it would count the target twice and
  overwrite its detail file). A finding has a stable `id` (check, kind, the axe `rule` and the
  needs-review `cause` when it names them, page, theme, variant, and the element, the step or both, so
  two runs give the same finding the same id; never the `reason`, whose text can carry per-node values;
  two findings that share one are a problem), `kind`, `criteria`, `severity`, its target (`page`,
  `theme`, `state`, `variant`, `url`), a `selector` or a `step` or both, `measured` (flat values),
  optionally `expected`, and a one-sentence `reason`. What a target measured in full (every focus stop,
  every ratio) goes to `<check>/<page>--<theme>[--<variant>].json` beside the document, so the document
  stays small enough to read. `summary.byCriterion` counts, per criterion, the targets that evaluated it
  and the findings against it: a criterion evaluated on many targets with no finding is the evidence of
  a pass, and that count is what the generator cites. A target whose test could not take a step (the
  part's `problems`, counted as the target's `problems`) stays measured and keeps its findings, but
  evaluates no criterion: a step that did not run found nothing, which is not a pass. `schema`
  (`EVIDENCE_SCHEMA`) changes when a field is removed or renamed; `validateEvidence()` is what a reader
  can rely on, and it checks every field the summary and the check run read, so a document that
  validates never crashes the report script before it posts.
- **Criteria are WCAG 2.2 ids from one table.** `WCAG_CRITERIA` lists every 2.2 success criterion with
  its name and level, without the obsolete 4.1.1, and a finding naming any other id is refused. A
  finding may name a criterion outside its check's list when the measurement shows it (a focus stop
  with no name is a 4.1.2 fact the keyboard walker sees); it is then counted under that criterion with
  no target evaluating it, because the check does not evaluate it everywhere.
- **Severity is axe's scale plus one.** `critical`, `serious`, `moderate`, `minor`, as axe rates
  impact, so a finding reads the same in every report, and `advisory` for a difference to review that
  is not a failure on its own (a tab-order golden that moved). An advisory finding never raises the
  check run's verdict: it is a notice annotation and a row to review.
- **The same pages, states and guards as the scan.** Every check opens its targets through
  `a11y/harness.ts`: `openTarget()` loads the fixture and turns an uncaught page error, a missing theme
  stylesheet or a constructor throw into a red test, and `reachState()` reaches the catalog state with
  the keyboard (`STATES`) and marks the grid's own portal (`PORTAL`). A check therefore measures the DOM
  a keyboard user reaches, the one the axe scan reads. A state a check needs and the catalog lacks gets
  an opener in `STATES`, keyboard first. The axe discovery run's extra states are the one exception: no
  other check scans their pages, so their openers sit with its targets (`DISCOVERY_STATES` in
  `a11y/checks/discovery-targets.ts`), and one moves to `STATES` when a catalog page needs it. A state
  whose popups mount in a portal of their own
  marks that one too (see the scan's own rule above), and it comes after the grid's in `body`, so a check
  reads the marked portals with `querySelectorAll()`: a `querySelector()` sees the grid's portal only and
  measures the page without the popup the state opened. The `test()` calls stay in the spec, never in a
  helper: a test declared from a helper reports the helper as its location.
- **A test declares its target first and attaches its part last.** `declareTarget()` (`a11y/evidence.ts`)
  writes the target as a test annotation before anything can fail, so the reporter can name a test that
  failed before it measured; `attachEvidence()` attaches the part, with `readEnvironment()`'s browser
  and build. It takes the page errors `openTarget()` collected (`opened.pageErrors`) and fails the test
  when the page threw while it was measured, so a page that crashed halfway is a target not measured,
  never a clean one. The documented-shortcuts test is the one exception: it reloads its page between
  probes, so it records an error the page threw during a probe as a problem of that probe, and the
  target, measured with a problem, evaluates no criterion. A test that loads the page more than once
  owns that list: it passes one list to every `openTarget()` as `pageErrors` and drains it in place,
  and the page writes to it from before the navigation, so the test holds the live list even when a
  load throws. An empty `findings` list is evidence too: the target was measured and nothing was found.
- **Findings on the product are recorded, never fixed in the check's change.** A check lands with what
  it finds listed in its pull request's description, read from a nightly dispatch from its branch (a
  pull request's own pipeline runs the short suite alone, and a new check has no ledger rows yet); the
  product tasks are filed apart, and a fix
  later clears the finding. A finding the check gets wrong is fixed in the check.
- **Every report value is escaped.** The summary and the check run render values from the fixture DOM
  (selectors, accessible names), so `renderEvidenceSummary()` escapes them with the scan's own
  `escapeMarkdownText()` and links a URL only when the scan's `isSafeLink()` passes it (both from
  `lib/a11y-baseline.mjs`: one copy to fix), and puts a selector in a `<code>` element.
- **Every check gets its check run.** A summary lists twenty tooling problems at most and is cut to the
  Checks API's limit (a longer one is refused with a 422), and the report script posts each check run
  on its own: one the API refuses does not cost the checks after it theirs; the step still ends red.

The merge, the validation, the summary and the check run are pure (`lib/a11y-evidence.mjs`, tested
in `lib/__tests__/a11y-evidence.test.mjs` through the root `test:tooling`). The reporter
(`reporters/a11y-checks.ts`) reads the last attempt of every test of each project that ran and writes
the documents, the detail files and a `summary.md`; it never changes the run's status. It validates
each part the way `mergeEvidence()` does, with the check's `triage` flag from `isTriageCheck()`, so a
part the merge would keep is never dropped before it. `e2e/a11y-checks-reporter.spec.ts` (no browser,
a few seconds) proves it on synthetic projects: the last attempt read, a failed test recorded as an
error target, a retried one flagged, a triage check's part read as triage, a detail written to its own
file. `scripts/a11y-evidence-report.mjs` reads the documents and writes the job summary,
or posts one check run per check with `--check-run` (`--dry-run` prints the payloads); a check of the
suite the job ran (`HOT_A11Y_CHECKS_SUITE`, or the comma-separated `A11Y_CHECKS` when it is set) that
left no document gets a red tooling check run instead of none.

- **Where they run: the short suite on a pull request, every check on the nightly.** `a11y.yml` has a
  second job, `checks`, beside `axe`: the same Playwright container and UMD artifact,
  `continue-on-error` on the job only (a tooling failure turns the job red, as it does the axe job, and
  never the Tests pipeline), and one `A11y / <check> report` check run per check on the run's head
  commit (behind the canonical fork guard). The job runs only when the caller sets the `checks` input:
  the `A11y nightly` (`a11y-nightly.yml`: its weekly schedule and a dispatch on develop are the audit,
  and a dispatch from any branch is a proof run; "A11y: the audit and the proof runs" below) does, and
  the pull-request Tests pipeline (`test.yml`) does on a pull request (`checks: github.event_name ==
  'pull_request'`), so a master push and the release candidate path run the axe scan alone. A skipped
  job runs no step, so it posts no check run, stale or otherwise. `HOT_A11Y_CHECKS_SUITE` picks the
  checks, from the `nightly` input: `nightly` runs every one, and the short suite, `pull-request`, keeps
  the ones with `pullRequest: true` in `EVIDENCE_CHECKS` (a check earns it by finishing in under two
  minutes), which a pull request runs, and a developer locally or through a dispatch of the nightly that
  asks for it (`gh workflow run a11y-nightly.yml --ref <branch> -f suite=pull-request`; a plain dispatch
  runs every check). The `checks` input runs the named checks instead of the suite
  (`-f checks=<id>[,<id>]`, comma-separated, no spaces, the proof run of a change to one check): it
  reaches the job as `A11Y_CHECKS`, the config builds the named projects only (`checksForRun()`, which
  refuses an entry that is no check id before a test runs, as the nightly's `check-inputs` job did
  before the build), the report script expects a document of each and names the subset in the job
  summary, the check runs keep their names, and the run's `verdict` job expects the named checks only.
  The evidence goes up as `a11y-checks-evidence`, outside the `playwright-report-*` glob the flake
  ledger reads, for 30 days from a run of every check (what the report cites) and 7 from the short
  suite or a subset. `EVIDENCE_CHECKS` is the one list: the config builds its projects from it (`checksForRun()`),
  and the report script posts a red tooling check run for a check of the suite that left no document.
  Locally, after `build:umd`, `build:styles.min` and
  `build:themes-css.min`: `npm --prefix tests run test:a11y-checks` runs every check,
  `HOT_A11Y_CHECKS_SUITE=pull-request npm --prefix tests run test:a11y-checks` the short suite, and
  `-- --project=<check>` or `A11Y_CHECKS=<check>` one check; the reporter writes the documents only when
  the config's reporters run, so do not pass `--reporter` on the command line.
- **On a pull request the findings ledger is the baseline, and the checks only report.** Every page
  carries findings the weekly audit already knows, so counted as they stand they would turn every pull
  request's check runs red. The report script (`scripts/a11y-evidence-report.mjs`) reads the ledger
  (`test-health/a11y.json` on `gh-pages`, "A11y: the findings ledger and the cluster catalog") on a
  `pull_request` event and looks each finding up by the key the ledger gives its row (`ledgerKey()` in
  `lib/a11y-pr-ledger.mjs`): **known** when the row is open (new, persisting or flapping), which does
  not count; **regression** when the row is resolved; **new** when there is none. A regression and a
  new finding count by the severity rule ("A11y: the verdict of a check run"), so a check run can still
  turn red, and the job never does. The title carries the three counts, and the summary and the job
  summary list the regressions and new findings, so a fork's pull request, which posts no check run,
  still sees them. Two limits, stated in the report: the ledger is as old as the latest audit, so a
  defect merged to develop since then reads as new on the next pull request; and a row is keyed by the
  element's selector, so a renamed class makes a known finding read as new. A new finding on a catalog
  page whose sources the pull request does not touch is marked *on a page you did not change* and counts
  as a warning at most. A page's sources (`pagesTouched()`) are its fixture and the plugin and editor
  folders `a11y/coverage.mjs` lists it under. **Every doubt goes toward counting**, because the mark
  softens a verdict: every page is touched by any other `handsontable/src/` file, by a plugin or editor
  folder with no `pages` there (no entry, `none` or `gap`), by one another folder of its kind imports
  (`sharedSourceFolders()` reads that from the source tree: `baseEditor`, `textEditor`, `dropdownMenu`
  under `filters`), by the checks' own code (`tests/a11y/`, `tests/lib/`, `tests/reporters/`,
  `tests/support/`, the Playwright configs, `tests/package.json`) and by any fixture file that is not a
  page's `.html`. A regression is never marked: a resolved row is the audit's own evidence that the
  finding was gone. A page outside the catalog (the pointer check's drag pages, the keyboard walker's
  shortcut page) is never marked, since no map knows its sources, and neither is anything when the
  changed files were not read (an API refusal, or a list at the API's 3,000-file limit). The mark is a
  hint, not a scope: the run measures every page. A ledger that does not load leaves every finding
  counted, with a note, never a green run. `ledgerKey()` is written in `tests/lib` rather than imported
  from `.github/scripts/lib/a11y-ledger.mjs`, so `tests/` does not depend on `.github/scripts/`.
  `a11y-pr-ledger.mjs` reaches `tests/a11y` through `a11y-issues.mjs`, and the verdict and input-guard
  jobs load `a11y-evidence.mjs` from a sparse checkout of `tests/lib` and `tests/scripts`, so
  `a11y-evidence.mjs` and `a11y-check-run.mjs` must never import it: they take the classifier as an input
  (`prLedgerOf()`, and `auditLedgerOf()` on an audit), which the report scripts build.
  `.github/scripts/__tests__/a11y-pr-ledger.test.mjs` holds `ledgerKey()` to the ledger's `findingKey()` for
  every row source, through the collector and on a frozen sample of a real audit's rows
  (`fixtures/a11y-audit-keys.json`), and `ledgerMeasured()` to `nightMeasured()`. Gating on a pull
  request waits for two clean weeks of report-only runs.
  Locally: `A11Y_LEDGER_FILE=<saved a11y.json> A11Y_CHANGED_FILES=<paths file>
  node scripts/a11y-evidence-report.mjs --dry-run`.

### The keyboard walker

`a11y/checks/keyboard-walker.spec.ts`, the `keyboard-walker` check: 2.1.1, 2.1.2, 2.1.4, 2.4.3, 3.2.1
and 3.2.2, measured with real keys. The browser half records (`a11y/checks/walker.ts`), the pure half
judges (`lib/keyboard-walker.mjs`, tested in `lib/__tests__/keyboard-walker.test.mjs`).

- **Every catalog page, on the main theme.** A theme is CSS: it moves no tab stop and changes no key,
  so the walker runs each page of `a11y/pages.mjs` once, in its state, on `main`. The dark and
  right-to-left pages are in the catalog already.
- **A walk covers the grid and nothing else.** A focusable sentinel goes right before and right after the
  grid's root container, and a walk presses Tab from the first until the focus reaches the second
  (Shift+Tab back). The fixture page's own buttons are not the product and are never walked. Each stop
  records its region (`grid`, `portal` for any element the harness marked as a portal, the grid's own or
  a popup library's, a sentinel, `outside`, or `body` when no element has the focus), the role and name Chromium's accessibility tree gives the focused element (read over CDP
  with `Accessibility.getPartialAXTree`, because the DOM cannot say what a screen reader gets), and its
  cell. **A stop is keyed by its cell, never by its element**: Walkontable reuses a `<td>` for another
  cell after a scroll, so keying by element would read a scroll as a cycle.
- **A trap is a walk that never gets out, and a long walk is not a trap.** With `tabNavigation` (the
  default) every cell is a tab stop and Tab leaves the grid from a row's last cell; with `autoWrapRow`
  Tab wraps rows and leaves from the last cell of the grid, so a walk can run out of presses (the
  column count plus 40) with nothing wrong. The walker then tries the way out the shortcut guide
  documents, Ctrl+End then Tab (Ctrl+Home then Shift+Tab back): a walk that gets out that way is an
  advisory `tab-walk-needs-shortcut`, one that does not is a `keyboard-trap`. A way out whose press from
  inside the grid's container leaves no element focused is also `focus-lost`, as in a walk: the focus left
  the grid, so it is no trap, but a screen reader has nothing focused. A walk that comes back to a
  stop outside the product (the sentinel it started on) without reaching the other one is neither an exit
  nor a trap held in the grid, and is an advisory `tab-walk-incomplete`. A modal dialog holds the
  focus by design: a cycle inside one is a trap only when neither Escape nor a button in it lets the
  keyboard out, and a Tab that walks out of an open modal to the content behind it is a
  `focus-leaves-modal` finding.
- **A popup is judged by Escape.** On a menu, an editor, the comment editor or the formula editor's popups
  (`POPUP_STATES`), Escape (pressed up to three times: a submenu takes two, and so does a formula popup,
  which closes before the edit does) must close it and give the focus back to the expected cell
  (`escapeVerdict()`, unit-tested in `lib/keyboard-walker.mjs`): to that cell's own element, or, on a grid
  in mixed focus mode (`imeFastEdit`), to the editor input that mode keeps the focus on by design. The
  expected cell is the one the popup opened on, except on the column menu, which selects its column as it
  opens: there it is what the selection highlighted in that column while the menu was open, the first
  row, or the header row nearest the data on a grid with `navigableHeaders`, which keeps the highlight
  there (`escapeExpectedCell()`). A popup that moves the selection anywhere else as it opens (another row
  or column, any other state) is still judged against its opener. Another element of the grid (a header
  that is not the expected cell, a button, the hidden editor
  input of a grid in cell focus mode) is not back, though the cell stays highlighted. A
  popup state walked like a grid at rest reads a Tab the editor keeps (the formula editor accepts a
  suggestion with it) as a trap, so a state that opens a popup belongs on that list. Then the
  popup opens again and Tab walks inside it, judged per stop, and its stops are keyed by cell like a Tab
  walk's: on an editor Tab commits and moves from cell to cell. A Tab that leaves the focus on the element
  it was on (the one the popup put it on, for the first) is an advisory `tab-keeps-focus`, with whether
  the editor stayed open: the walk cannot tell a date input moving between its fields, a suggestion
  accepted and a Tab that did nothing apart, and the guide says Tab completes the entry and moves on. A
  focus that lands on `body` after the
  popup closed is `focus-not-returned`: the grid often still listens, so the next arrow key brings the
  focus back, but a screen reader has nothing focused until then.
- **Per stop:** a product stop the accessibility tree gives no role is `focus-stop-without-role`, one whose
  role needs a name (a button, a menu item, a text field, a native date or time input, a header) and has none is
  `focus-stop-unnamed` (both 4.1.2: the walker sees them, the tree snapshots own the criterion); a grid
  cell needs no name, because an empty cell's empty name is its value. A press that also opened a menu,
  a dialog or an editor, or navigated, is `context-change-on-focus` (3.2.1). A press from a stop inside the
  grid's container that leaves no element focused is `focus-lost` (2.4.3): the sentinels bracket the
  container, so the focused element went away. A `body` stop after a portal stop is not judged, because the
  portal can be the last focusable element of the page, and Playwright emulates page focus, so
  `document.hasFocus()` cannot tell leaving the page from losing the focus. A stop both walks pass gets
  one role or name finding (the walks share one `reported` set): its role and name do not depend on the
  walk that reached it, so a second finding would count one defect twice. A focus loss, a Tab out of a
  modal and a change of context on focus depend on the key, so each walk keeps its own: Tab and Shift+Tab
  losing the focus from one cell are two defects, and fixing one leaves the other. Every form control a walk
  stopped on then gets an input (Space, ArrowDown, a letter), and an input that navigates, opens a popup
  or moves the focus away is `context-change-on-input` (3.2.2).
- **The APG grid keys** (arrows, Home, End, Page Up, Page Down, Ctrl+Home, Enter, F2, Escape) are pressed
  on every grid at rest, each from the page's cell. A key that moves the focus out of the grid is a
  finding; one that does nothing is advisory, because an edge cell, a frozen band or a hidden column can
  make that right. A key the start cell is already at the edge for is skipped, and so are Enter and F2
  on a cell that is read-only, has no editor, or is a checkbox (which toggles instead), and Enter alone
  on a grid with `enterBeginsEditing: false`, which changes Enter and leaves F2 opening the editor.
- **Every documented shortcut is accounted for.** `a11y/checks/keyboard-shortcuts.mjs` has one entry per
  row of the keyboard shortcuts guide, by section, Windows keys and ordinal (what `parseShortcutTables()`
  reads from the page): a `probe` (the page, where the focus starts, the steps before, the keys, the
  effect the guide describes) or a `notProbed` reason. The tooling test fails on a documented row with no
  entry and on an entry whose row is gone, so a shortcut added to the guide is probed, or its reason
  written, in the same change. The probes run on `fixtures/demo/keyboard-shortcuts.html` (one grid with
  menus, filters, comments, merging, undo, clipboard, multi-column sorting and navigable headers) or on
  the catalog page that draws the feature. The verdict compares two snapshots of the grid
  (`effectsBetween()`): nothing changed is `shortcut-does-nothing` (2.1.1), the focus leaving the grid is
  `shortcut-moves-focus-out` (2.4.3), another effect is advisory, and so is an effect the guide rules out,
  which the probe lists in `forbid` (Escape on an editor or the comment editor must close it without
  saving what was typed): a probe passes on any one expected effect, so a key that also does the wrong
  thing passes unless the probe forbids it. **Every probe starts from the page as it
  loaded**: a probe that changed the data, the merges, the sort, the filters, the collapsed groups, the
  frozen counts or the row selection makes the walker load the page again, because a cleared cell or a
  collapsed row made the next probe report a shortcut as dead. Write a probe from a cell the key can
  move from (the start cell of an arrow is not on the edge it moves toward), and read the fixture first:
  a read-only cell, a list that keeps the focus on its input (`aria-activedescendant`, which the
  snapshot counts as a move), a freeze bar that takes one arrow axis only, an editor the grid moves
  between the cell and the formula bar (the focus key carries the part of the root wrapper, so F6 is a
  move), the text of the focused text field (`focusedText`, counted as a text change only while the focus
  stays on the same element: a key that also moves the focus reads as a focus move), and a key that only
  switches a mode (`then` presses the key that shows the mode). The column menu's Filter by value list
  is a list of checkboxes with a highlight of its own: the snapshot reads its highlighted value and its
  checked values while the menu is open, because its keys change only those. The editor's text, caret and list read
  `null` while it is closed, so they count as changed only while the editor stays open: a key that
  closes the editor closed it, and a probe that expects an edit reads that as another effect.
- **A probe's step is its id.** A probe finding has a step and no selector (`probeStep()`): the
  documented keys, the key with the steps of its own (`F6 after F6`), the steps after it, and where the
  focus starts. No two presses of one page share a step (a tooling test checks it), because two findings
  that share an id read as one in a diff between runs.
- **A probe that could not run is a problem, never a pass.** A probe whose setup fails, one the page threw
  on (the error explains what the probe saw), and one skipped because the test is close to its timeout
  are tooling problems of that probe, and the others keep their findings; the target then evaluates no
  criterion. The probes stop early enough for the evidence to be attached: a setup that waits its full
  timeout on every probe would otherwise run the test out of time and lose everything.
- **2.1.4 is measured, not assumed.** With the grid holding a selection and the focus on the sentinel
  outside it, printable keys must change nothing (a key that changed nothing on a grid with no selection
  would prove nothing, so a setup that fails is a problem and 2.1.4 is not credited); and a documented
  shortcut that is a single character with no modifier
  (`singleCharacterShortcuts()`; none today) is listed as advisory, because it must work only while the
  grid has the focus.
- **The tab order has goldens, advisory.** `a11y/tab-order-goldens/<page>.json` holds every walk's stops as
  a reviewer reads them (region, role, name, cell). A difference is `tab-order-changed` (advisory, 2.4.3),
  a page without one `tab-order-golden-missing`. Record them with `HOT_A11Y_UPDATE_GOLDENS=1` and read
  the diff before committing: a golden pins what the grid does, findings included.

### The accessibility-tree snapshots

`a11y/checks/tree-snapshots.spec.ts`, the `tree-snapshots` check: 1.3.1, 1.3.2 and 4.1.2, read from
Chromium's accessibility tree of the grid's root container and its portal, on every page of the catalog
in its state and on every theme. A state whose popups mount in a portal of their own marks that portal
too (hyperformula-ui's `.hfe-popup-portal`), so the check reads every marked portal, in document order,
never only the first. The browser half flattens the tree (`a11y/checks/ax-tree.ts`), the pure
half judges it (`lib/aria-tree.mjs`, tested in `lib/__tests__/aria-tree.test.mjs`).

- **The tree as a screen reader gets it, in reading order.** `Accessibility.getFullAXTree` gives the roles,
  names and order; one `DOMSnapshot.captureSnapshot` gives each node's tag and attributes
  (`aria-rowindex`, `aria-colindex`, `tabindex`, the class), joined by backend node id. An ignored node is
  dropped and its children are read in its place. The axe scan reads the same tree against axe's rules;
  this check reads its order and structure, which no axe rule does. A grid root the tree does not hold
  throws in `flattenAxTree()`: with no node read, the page would pass 1.3.1, 1.3.2 and 4.1.2 with no
  finding, so it is a tooling failure, never a clean target. A portal stays optional.
- **Structure** (`structureFindings()`): the column headers read after the data rows
  (`headers-after-data`, 1.3.2), data rows without their row header while the row headers sit in rows of
  their own (`row-headers-apart`, 1.3.1), one row index exposed by several rows (`row-exposed-twice`,
  1.3.1), one row and column index exposed by several cells (`cell-exposed-twice`, 1.3.1, with the number of
  such cells and the most copies of one), cells or rows read out of their index order (1.3.2), a grid role
  with no row (1.3.1). None of them shows on a grid today: the tables that draw the column headers stand
  before the master table, each grid row is one row that holds its row header and its cells, and every
  other copy of a cell is hidden (DEV-3652, `tests/e2e/grid-tree-rows.spec.ts`). A finding here means that
  rule broke. The findings are reported per page and theme, because the evidence is per page.
  Each grid is judged on its own rows (a row belongs to its nearest grid, treegrid or table ancestor). A
  list inside the page (the handsontable editor's list, the filters' value list) therefore neither adds
  rows without a header to the grid nor shares its row indexes. A grid after the first is named by its
  place among the grids with rows (`grid 2 in reading order`). A row whose own rowgroup is a table head
  (`thead`) is never a data row: the corner clone repeats the head row with its corner cell alone.
- **Names and roles** (`nameFindings()`): a widget role with no name (`unnamed-control`), a column or row
  header with no name (`unnamed-header`), and a tab stop (any node the tree marks focusable, an editable
  region too) the tree gives no role (`focusable-without-role`). An empty grid cell needs no name; an
  element focusable by script only (`tabindex="-1"`, every cell) is not a tab stop. One finding per kind,
  role and element, with its node count. The element is the portal mark for a node in the portal, the tag
  (`unknown` without a DOM element), the first class and the `role` attribute; a cell or a header carries
  no class there, because its classes are rendering state (the selection, the last visible header) and
  would split one finding across themes and runs. A closed cell editor stays in the DOM and in the tree,
  so its input is judged on every page.
- **Goldens, advisory, on the main theme.** `a11y/tree-goldens/<page>.yml` holds the flattened tree
  written as text (`serializeTree()` in `lib/aria-tree.mjs`): Chromium's own tree of the grid and of each
  portal, one node per line, without generic containers. A text node is written (`- text:`) only when
  it is no part of the name or value of the node above it (a pager's range, a license notice), and a link's
  address (`/url:`) and a field's placeholder (`/placeholder:`) follow their node. It is not Playwright's
  `ariaSnapshot()`, which is computed from the DOM and shows neither what `aria-owns` moves nor the row a
  cell ends up in, and the grid joins its tables with `aria-owns`. The theme changes which rows are drawn, not the roles or
  names, so one theme keeps the goldens and every theme is judged. A difference is
  `tree-snapshot-changed`, with the first line that differs. What the run decides, not the page, is
  masked before the comparison (`maskSnapshot()`): the server's origin reads `<origin>`, the installed
  version `<version>`, and a live status region's message `<announcement>`, so a golden moves for a tree
  change only, on any port and after a version bump. An announcer's message is transient: when the snapshot
  is taken decides which one it reads, and what is announced is the screen reader lane's to judge.
  Record with `HOT_A11Y_UPDATE_GOLDENS=1` (the same switch as the tab-order goldens) and read the diff
  before committing.

### The axe discovery run

`a11y/checks/axe-discovery.spec.ts`, the `axe-discovery` check, nightly only: axe with the
best-practice, AAA and experimental rules beside the WCAG 2.2 A and AA ones (`DISCOVERY_TAGS` in
`lib/axe-discovery.mjs`, tested in `lib/__tests__/axe-discovery.test.mjs`).

- **Triage, never the gate.** It reads and writes nothing of `a11y/axe-baseline.json` and never posts to
  `A11y / axe report`; its verdict is `A11y / axe-discovery report`. Its registry entry is `triage: true`
  with no criteria, and its document says `triage: true` with an empty `summary.byCriterion`, because what
  it lists is for a person or the agent grader to sort, not for the conformance report to cite as it
  stands. Its records keep the criteria axe tags them with, for sorting. A rule the gating scan already
  runs shows here too (on states and variants the scan does not reach), and each record names its family
  (`wcag-a-aa`, `wcag-aaa`, `best-practice`, `experimental`).
- **Every "needs review" result is listed with axe's reason.** `incomplete` is what axe could not decide;
  the gating scan only counts it. Here each one is an advisory `axe-needs-review` record per rule,
  element shape and cause (`nodeCause()`: the axe check behind its first message, and that check's
  message key), with the node count, an example selector and the first node's message in its `reason`.
  The message is never part of the key: axe writes per-node values into some (a size in px, an
  `aria-controls` id that carries the instance's random guid), which would split one finding per node and
  change its id every run. A violation is an `axe-violation` record per rule and element shape, at axe's
  impact. The summary counts the records by rule and kind, so what axe decided stays apart from what it
  could not. A best-practice rule maps to no WCAG criterion, so its record carries an empty `criteria`
  list, which the evidence shape allows on a triage check's record only and counts as
  `summary.withoutCriterion`; on any other check such a finding is malformed.
- **More states, in a list of its own.** `a11y/checks/discovery-pages.mjs` adds what no catalog page
  holds still: a cell focused from the keyboard, a hovered header button, the column menu of a sortable
  grid, a focused option of the filter value list, two selected ranges, a submenu inside a submenu
  (`keyboard-shortcuts.html?menu=nested`), a sheet tab being renamed, a modal dialog holding the focus,
  and a column move and a column resize mid-drag, scanned with the pointer still held because their
  guides exist only then. A page added there never reaches the gating scan's baseline, and its records
  name its entry there (`file`, `line`), so the check run annotates them on it rather than on
  `a11y/pages.mjs`. The openers are `DISCOVERY_STATES` in `a11y/checks/discovery-targets.ts`; the
  catalog's come from the harness.
  They press keys where a key reaches the state, and use the API or the pointer where the surface, not
  the path to it, is what the scan needs: a hover, a drag, a second range, a renamed sheet tab, a dialog
  holding the focus.
- **Every page in the dark scheme, right to left, and on a second phone.** Dark runs on every theme: a
  script installed before the fixture loads turns each `ht-theme-<name>` class the page or the grid writes
  into its dark form, so the grid and its portal are built dark (`?scheme=dark` reaches only the fixtures
  that read it). Right to left runs on the main theme: the fixture is served with `dir="rtl"` on `<html>`
  and with the query it reads (`?dir=rtl`, `?rtl=1`, `?direction=rtl`, found in its source by
  `rightToLeftQuery()`). The phone page runs on a Pixel 7 beside the iPhone 13. A variant that did not
  apply (no dark class on the grid, or a grid still left to right) fails its test before axe runs, a
  tooling error the document lists as a target not measured, so it never reads as a clean pass.
- **A pull request opens the run's targets, so a page that does not build a variant fails there.** The
  run is the audit's alone (its weekly schedule or a dispatch, never a pull request): without a guard, a
  page added to the catalog meets its dark and right-to-left variants first in the next audit, as a
  target not measured. `a11y/discovery-targets.spec.ts` runs in
  the axe scan's job (`playwright.a11y.config.ts` collects it) and opens, on the main theme, every target
  no pull request builds otherwise: each page in each variant, and the pages of `discovery-pages.mjs` as
  they load. It scans nothing. It calls `openDiscoveryTarget()` (`a11y/checks/discovery-targets.ts`),
  the function the run itself opens a target with, so the two cannot drift: the targets, the variants
  and the openers are in that one module, and the `test()` calls stay in the two specs. A failed test
  there is a tooling failure of the scan's job, which the CI gate reads. One theme is enough, because a
  theme is a stylesheet and decides neither what a fixture reads nor which key reaches a state.
- **Two rules make a page build right to left.** A fixture that sets the document's direction itself
  takes it from a `?dir=` query through the fail-loud allowlist (`side-layout-slots.html`): the run
  serves the page with `dir="rtl"` on `<html>`, and a fixture that writes `ltr` over it builds a
  left-to-right grid. And an opener that presses ArrowLeft or ArrowRight to mean a column or a submenu,
  not a side of the screen, picks the key with `isRightToLeft()` (the harness): the arrow keys act in
  the direction they point on the screen, so the previous column is ArrowRight in a right-to-left grid,
  and from a cell in the last column Shift+ArrowLeft extends nothing (the `formula-error-range` opener;
  `context-menu-submenu` is the same rule for a submenu).

### Focus appearance and non-text contrast

`a11y/checks/focus-contrast.spec.ts`, the `focus-contrast` check: 2.4.7, 2.4.11 and 1.4.11 on every
theme, light and dark (the dark variant is the discovery run's, `a11y/checks/variants.ts`). The spec
captures pixels; the arithmetic and the verdicts are `lib/contrast.mjs` (tested in
`lib/__tests__/contrast.test.mjs`). `PLAN` in the spec says which page is measured for what.

- **Each measure starts from the catalog's state, and a record cites only what it measured.** A page
  whose state is `none` is put back as it loaded before each measure after the first (no selection, no
  focus, scrolled to the top-left: `resetState()`), because a cell left selected highlights the header the
  next measure reads, and a control left focused draws its ring over the icon measured next. A menu or
  editor page keeps its state. A measure that could not be set up (no cell to the right of the start
  cell, no part matching a selector of the plan) adds its criteria to nothing and its reason to the
  record's `problems`: a criterion counted as evaluated with nothing measured reads as a pass. A dark
  record whose `ht-theme-<name>-dark` class never reached the grid measures nothing and says so
  (`variantApplied: false`, and a problem), as in the discovery run.
- **Pixels, not computed styles.** The themes paint with translucent colors and `color-mix()`, so the
  color a user sees is the composited pixel. A capture is a `page.screenshot()` clip decoded by the page's
  own canvas; the device scale factor is 1, so a clip pixel is a CSS pixel. WCAG 2.2's relative luminance
  (the 0.04045 threshold) and a strict `< 3`: 2.996:1 fails, and a finding shows its ratio rounded down
  (`floorRatio()`, 2.99), so a failing ratio never reads as 3:1.
- **A focus indicator is what changed.** The same area is captured before the focus arrives and after it
  arrives by the keyboard (an arrow key for a cell; a key press, then the focus, for a control, which is
  what makes `:focus-visible` match), and the changed pixels are the indicator (`indicatorChange()`).
  A cell's area is captured before with nothing selected, because the starting cell's ring reaches into
  the margin and the pixels it gives back would count as a change. Nothing changed is
  `focus-not-visible` (2.4.7). A ring or an outline is judged against the colors next to it
  (`adjacentRatio`, the most common unchanged pixel of the margin around the element), because a ring
  drawn over a grid line would read 1.92:1 against the line and 3.08:1 against the cell beside it, and
  1.4.11 asks for the second; the margin, not the whole capture, because a filled button fills most of
  its capture and a ring around it would read against the fill. A highlight that repaints the element
  itself (a menu item) is judged against what it replaced. Under 3:1 is `focus-indicator-contrast`, and
  it names the two colors its ratio is between. A control is named by its tag, its class and its label,
  and a second control with the same name in one target gets an ordinal (`distinctName()`,
  `button.ht-button "Action" (2)`): a finding's id keys on its element, and two findings that share an id
  are a problem of the document.
- **Parts that identify a component or its state**: the selection outline and the grid lines are the
  strongest pixel against the area's dominant color (`strongestPixel()`). Checkboxes and icons are read
  from the pixels inside their own box (`partContrast()`), because header text beside an icon reaches
  into the margin and would pass it: an icon against what it sits on, a checkbox's edge against the cell
  around it, and a checked box's mark against its fill, the weaker of the two. A part another element
  covers at its center, a disabled control (1.4.11 exempts it) and a part the browser does not paint
  (`checkVisibility()`: `visibility: hidden`, opacity 0) are skipped; a painted part is measured however
  faint, because under 1.05:1 is the worst failure, not nothing. A grid line that draws nothing
  (`isDrawn()`, a theme that leaves it out) is skipped. A grid line is `moderate`: it identifies a cell
  only where nothing else does. Measure the element that draws the glyph: the sort arrow is
  `.ht-sort-indicator`, drawn only while its column is sorted, so the plan sorts a column first (`sort`).
- **2.4.11 walks the focus.** On the pages with frozen panes and bars, the keyboard moves the focus across
  the grid and into its far corner and back; after each key 25 points of the focused cell are sampled with
  `elementFromPoint()`. The cell sampled is the topmost copy (`getCell(row, col, true)`): a frozen row is
  drawn by an overlay clone above the master, and sampling the master's copy read every frozen cell as
  hidden. Only the points inside the window are sampled: a point outside it is covered by nothing. A cell
  covered at every sampled point is `focus-obscured`; a cell with no sampled point inside the window (off
  screen, or at most a sixth of it at the window's edge) is `focus-off-screen` (2.4.7). Two keys of the
  walk can land on one cell, so its findings are one per cell.

### Zoom, reflow, text spacing, and hover content

`a11y/checks/reflow.spec.ts`, the `reflow` check: 1.3.4, 1.4.4, 1.4.10, 1.4.12, and 1.4.13 on every
theme. The spec measures boxes; `lib/reflow.mjs` (tested in `lib/__tests__/reflow.test.mjs`) decides what
counts as lost content.

- **Three conditions, each a viewport** (`CONDITIONS`): 320 by 256 CSS px for 1.4.10 (a 1280 by 1024
  window at 400%), 640 by 512 for 1.4.4 (200%), and the WCAG text-spacing override (`TEXT_SPACING_CSS`) for
  1.4.12, injected as a stylesheet as soon as the document has a head, so the grid measures its rows with
  it the way it would under a user's stylesheet. Each runs over the plain grid and the pages with a
  surface of their own around it (`PAGES` in the spec). Left out: the pages whose surfaces lie inside the
  grid's own box (the freeze bars on the freeze lines and header corners, the selection handles, the
  links, checkboxes, and pending indicator in cells, and the grid shapes, the right-to-left grid among
  them), which move with the grid when it scrolls in two dimensions; the editors whose control is a
  native one in the cell (text, password, select, and the date and time editors); the dropdown editor,
  which opens the same one-column list (the `.ht-editor__list` popup) as the autocomplete editor on that fixture
  (the handsontable editor opens a two-column list there, so it is measured); the dark pages, because a
  color scheme changes no box; and the right-to-left menu, whose fixture lays several wide grids on one
  page, so the page would scroll sideways for the fixture's sake.
- **A grid its fixture pins wider than the viewport is measured at the page's width.** A fixture that
  sets a pixel `width` wider than the viewport gets `width: '100%'` before the state is reached (`fitted`
  in the detail). With a pixel width the bars and the overlays follow the grid's own box, so they would
  reach past the viewport because of the test page: the page's layout, not the grid's reflow.
- **The grid body is exempt; everything around it is measured.** A data grid may scroll in two
  dimensions, so the main grid's tables are left out. The menus, the editors' lists, the comment editor,
  dialogs, notifications, the bars and the overlays are measured for text a clipping container cuts off
  (`text-clipped`; `text-truncated`, moderate, when the container ends it with an ellipsis), surfaces the
  viewport cuts off, and controls drawn over each other (`controls-overlap`, judged on the part of each
  box its clipping ancestors leave on screen, more than a pixel deep on both axes, never between a control
  and one inside it, and only between
  two controls on the same layer: the page outside every popup is one layer and each popup element is one
  of its own, because a popup lies over what is under it by design, the page or another popup (a submenu
  over its menu), and Escape closes it). The formula builder's suggestion list and function help count as popups and its formula bar as a
  bar. A layer that covers the whole grid (the dialog's, the notification's) has the grid's box, so it is
  measured by the part a user reads: the dialog's card and each toast. A screen-reader-only box (one pixel
  square, like the announcer's live regions) is never text cut off: its text is read out, not drawn.
- **Where a surface is decides what reaching past the viewport means.** A surface positioned against the
  viewport (`position: fixed`, read from the computed style) that reaches past it cannot be scrolled to
  (`outside-viewport`). Any other surface is placed in the page's own coordinates (its box plus the scroll
  offset), and scrolling reaches from the page's origin to its scroll size and no further: a part before
  the origin (a menu flipped left of or above the page) or past the scroll size is `outside-viewport`
  too. Within reach, a surface past the right edge needs a sideways scroll (`needs-horizontal-scroll`),
  the second scroll direction 1.4.10 does not allow outside a data table. That is a finding at 320 px
  only: 1.4.4 and 1.4.12 ask for no loss of content, and a sideways scroll loses none. Past the bottom
  edge a surface is a vertical scroll away, which is allowed.
- **Every finding names its element apart from the others.** A finding's id keys on its selector, and
  two findings with one id read as one in a compare between runs. The spec names an element by its tag,
  its first class, and its label, so two items of one measurement can share a name (the context menu and
  its submenu are both `div.htMenu`): the second and later get an ordinal (`div.htMenu (2)`,
  `nameApart()`), among the surfaces, the controls, and the clipping containers alike. A
  `controls-overlap` names both controls (`a × b`), so one control over two neighbors is two findings.
- **A measurement is taken on a settled page.** The spec measures until two measurements three frames
  apart agree (`settled` in the detail). Every check calls `releaseParkedFetches()` (the harness) after
  every `reachState()`, on every page, so a data-provider page added to a check's plan later is measured
  in the same state: it releases the data-provider fixture's parked fetches until none is left, because
  the catalog's opener releases the first fetch only, and whether the next one had landed changed what
  the bars showed between runs. The gating axe scan does not call it, so the state its baseline was taken
  in is unchanged.
- **Hover content** (1.4.13) is the comment of a commented cell: it must appear on hover, stay while the
  pointer moves onto it and while it rests there, and hide on Escape with the pointer still on it. "Stays"
  is measured on a fake clock (`page.clock`, installed once the comment shows), so the comment's own hide
  timers run, and ten seconds pass without a wait. Each property is measured from the comment on screen,
  so one that fails does not decide the next: a comment an earlier step hid is shown again from its cell
  first. A property that still finds no comment is a problem of the target, never a finding, and a
  comment that never appeared is a problem that evaluates no criterion (`criteria: []`).
- **Orientation** (1.3.4): the grid's root must have an area on screen in a 390 by 844 and an 844 by 390
  viewport.

### Forced colors and reduced motion

`a11y/checks/forced-colors-motion.spec.ts`, the `forced-colors-motion` check, nightly only (every page is
watched for five seconds): 2.2.2, 2.3.3 and the forced-colors support of 1.4.1, 1.4.11 and 2.4.7, on
every theme. The spec watches and captures; the verdicts are `lib/motion.mjs` (tested in
`lib/__tests__/motion.test.mjs`).

- **Motion is read from `document.getAnimations()`, frame by frame.** One `requestAnimationFrame` loop in
  the page records every animation it sees running: CSS transitions, CSS animations and script
  animations alike, with the properties they animate, their duration, iterations and target, and when
  they were first and last seen, and when the watch's own first and last frames ran. An endless
  animation's `iterations` is recorded as the string `'Infinity'`: the record goes to the detail as JSON,
  which writes the number as `null`. `page.clock` drives none of them (the trap in "The matrix" above), so
  the watch runs on real time. Motion is a change of position, size or transform for longer than 1 ms
  (`isMotion()`); an opacity or color fade is not, and a duration a reduced-motion rule shrinks to
  (0.01 ms) moves nothing.
- **Every catalog state is watched at rest for five seconds, without the reduced-motion preference**
  (`emulateMedia({ reducedMotion: 'no-preference' })`, the variant `at-rest`). 2.2.2 asks for a way to
  pause what moves on its own, and a theme's `prefers-reduced-motion` rule is not one: a user who never
  set the preference sees the spinner it stops. An animation seen running from the watch's first frame
  to its last, longer than 1 ms, that repeats without end or lasts five seconds or more is
  `moves-over-five-seconds` (2.2.2), moving or blinking alike. The bounds are the watch's frames, never
  its nominal length, so a late first frame hides nothing. The watch at rest evaluates no 2.3.3: that
  criterion is motion an interaction starts, and the interaction runs below own it.
- **An interaction is watched with the preference and without it.** A sheet switch, a dialog shown, a
  notification shown and a context menu opened, each watched for 1.5 seconds under the variants
  `interaction-reduced-motion` and `interaction-motion-allowed` (never `at-rest`, which the watch at rest
  owns, and a target is keyed by its variant). 2.3.3 is AAA, so its findings are `moderate`. The watch
  starts once every animation the load started that ends has ended (`expect.poll` on
  `document.getAnimations()`), so a finite animation the page started on its own, such as a toast a
  fixture shows on load, is never counted as the interaction's. An animation that repeats without end
  never ends and the watch would count it, so an interaction's page must have none. Without the
  preference is the positive control: an interaction that moves there and not under the preference
  proves both that the watch sees motion and that the product honors the preference. The control
  evaluates no criterion, and a control that should move and saw none is a problem of its target
  (`controlProblems()`), never a clean result. An interaction marked `moves` (the sheet switch, the
  notification) should move on a theme whose `--ht-table-transition` is not `0s`; the dialog only fades
  and the context menu appears at once, so neither is expected to. The dialog and notification fixtures
  turn animation off so their states are reached at once, so the check turns it back on (the dialog's
  `animation` setting, the notification's `?animation=1`).
- **Forced colors is a capture, before and after.** With `forcedColors: 'active'` on the shared demo, the
  cell focus, a selected range and a menu item's highlight are captured before and after the keyboard
  reaches them, and the grid lines and the header menu icons at rest. A state that changes no pixel, or a
  part that draws nothing (`isDrawn()`, from `lib/contrast.mjs`), is a finding (`focus-`, `selection-`,
  `menu-highlight-`, `icon-` or `gridlines-lost-in-forced-colors`), and the target evaluates every
  criterion those findings name (`FORCED_COLORS_CRITERIA`: 1.4.1, 1.4.11 and 2.4.7), so a criterion never
  shows a finding with no target evaluating it. Every capture is attached as a PNG to the test, for the
  person who reads the report. Chromium's emulation applies the system colors the way Windows High
  Contrast does; the colors themselves are the emulation's, not a Windows theme's.

### Pointer and drag alternatives

`a11y/checks/pointer.spec.ts`, the `pointer` check: 2.5.1, 2.5.2 and 2.5.7, and 2.1.1 for every drag (a
key path must do all it does), on the main theme: a pointer works the same on every theme. The browser
half presses and drags (`pointer-state.ts`, `drag-runner.ts`); the verdicts are `lib/pointer.mjs` (tested in
`lib/__tests__/pointer.test.mjs`).

- **Pointer cancellation is the press compared with the click.** On every catalog page in its state,
  one control of each kind the grid and its portal draw (tag, first class and role; at most twelve) is
  clicked on a page as it loads, which is the positive control: a control whose click changes nothing
  the state reads is not measured, unless its press acts. Then, on another page as it loads, it is pressed, the pointer moves
  to a corner away from the grid and is released. What the press alone did is `activates-on-press`
  (advisory when all it did is show a popup, which Escape takes back); doing what the click does after
  the pointer left is `completes-after-pointer-left`. A selection, a focus move or a hover highlight is
  never an action: a press on a cell selects it by design. The state before the press, and before the
  click, is read once the hover has held still (`settledPointerState()`): a hovered menu item opens its
  submenu on a 300 ms timer, and a state read the moment the pointer arrives blamed the press for it
  whenever the run was slow. The controls in the grid's own cells and
  headers are judged through the data, the sort and the collapsed groups, never through their drawn
  `checked` or `aria-*` states: a press dragged off a cell scrolls the grid, and the scroll redraws
  other rows into the same nodes. A reload parks the pointer off the grid first, and a control is
  measured on a reload only when the reload marked the same control under its id: an id is a place in
  the marking order, so one control more or less hands it to another. A control is not measured either
  when the grid or its portal covers every corner of the viewport, since no release is away from it.
  Every load of a test writes to one page error list, which is checked once each click or release is done:
  the test passes it to every `openTarget()`, so an error between two loads is never lost.
- **With a menu, a dialog or an editor open, only the controls inside it are measured.** A press
  anywhere else dismisses what is open (and commits an editor) on the press, by design, and those
  controls are measured on the pages where nothing is open. A link counts its click instead of
  navigating (`installSentinels()`).
- **Every drag the product does is in `a11y/checks/drag-operations.mjs`**, with every way to do it
  without a drag that the product has today: its input (`single-pointer`, `keyboard`, or
  `pointer-modifier`, a click with a key held, which is neither), whether it covers the whole drag or a
  part, and the steps that perform it. The spec performs the drag first, and a drag that does not have
  the effect the entry names is a red test: the inventory is wrong. Each alternative then runs on a page
  as it loads and is proven when it has the same effect and, for one that covers the whole drag, leaves
  the compared field (the data, the selection, the sheet order, the open editor's text) exactly as the drag left it. 2.5.7 needs
  a proven single-pointer alternative that covers the whole drag, and 2.1.1 a proven keyboard one that
  covers it too: a key path that does part of it (cut and paste for a move that carries cell meta) is
  not all of the function. A listed alternative that did not work is `alternative-does-not-work`,
  advisory for a click with a key held, which meets neither criterion anyway. So is one whose steps
  could not run: the throw is caught, its cause goes in the detail and the problems, and the drag's own
  findings stand, so a person tells a stale inventory from a broken product. A page that threw is not
  caught: each load's errors are checked once its steps are done, and the test fails, as
  `attachEvidence()` fails a page that threw. An operation with no alternative lists none, and that
  absence is the finding. A drag target evaluates 2.1.1 and 2.5.7, a path-based or multipoint one 2.5.1
  (`operationCriteria()`), and a drag finding is annotated on its entry's line in the inventory.
- **The tooling test keeps the inventory complete.** It reads `handsontable/src/plugins/`, and a plugin
  that follows the pointer must be in the inventory or in `NOT_DRAG` with its reason: one that listens
  to `mousemove`, `pointermove` or `touchmove`, registers a cell mouse-over hook (a drag across cells or
  headers, like the nested-header column selection), or imports a module under `src/utils/` that
  listens (the resize drags live in `utils/manualResize/resizeGesture.ts`). A reason for a plugin that
  no longer follows the pointer fails as stale. `inventoryProblems()` refuses a `compare` that is not a
  field of the drag state (`DRAG_FIELDS`): a misspelled one reads `undefined` after the drag and after
  the alternative alike, and every full alternative would pass on its effect alone. A new drag
  is accounted for in the change that adds it. A path-based or multipoint gesture goes in with its
  `gesture`, and 2.5.1 judges it like 2.5.7 judges a drag; the product has none today (a long press and
  a double tap are time-based, single-point gestures). The inventory is a target of its own for 2.5.1
  (`gestureInventory()`): since the tooling test keeps it complete, its count of path-based and
  multipoint gestures is the evidence for the product as a whole.
- **A step that acts on a timer is read until it lands.** The double-click autofit runs from a 500 ms
  timer and a sheet tab settles after its transition, so the state after the last step is read until the
  effect shows, for two seconds at most; a read that throws is a tooling error with its cause, never a
  missing effect. Every step but the last sets up, and an alternative's `prepare`
  sets up what a partial alternative undoes (a wide column for the autofit, empty cells for the
  copy-down) through the API, never with a drag.

### Adding a check

Add its entry to `EVIDENCE_CHECKS` in `lib/a11y-evidence.mjs`, keyed by the check's id: its `title`,
its `spec` (the file name under `a11y/checks/`), the `criteria` it evidences, and `pullRequest` (whether
the short suite runs it, which it earns by finishing in under two minutes). The config builds one project
per entry from that list (`checksForRun()`), so never add a project by hand: it would run the check
twice. Then add its spec to `a11y/checks/`. Write the measurer or matcher as a pure function with a tooling test that is red
before the function exists. Prove the check on the product with a planted defect (a fixture hook that
removes a focus ring or a name), shown in the check run of a dispatch from its branch
(`gh workflow run a11y-nightly.yml --ref <branch> -f checks=<id>`, which runs that check alone and posts
on the branch's head commit, so the check run shows on the pull request; a check outside the short suite
never runs in the pull request's own pipeline), then reverted. Document
its rules here, its line in `handsontable/.ai/TESTING.md` and its job in `.ai/CI.md`.

## A11y: the docs site scan

The product scan reads fixture pages; the conformance report's documentation rows are about the docs site
readers use. `a11y/docs/docs-axe.spec.ts` runs axe-core over the pages of `a11y/docs/pages.mjs` on a
deployed docs site, in the site's light and dark color schemes, with the product scan's rule set
(`WCAG_TAGS` in `a11y/axe-scan.ts`, shared by both specs), and `reporters/a11y.ts` with `suite: 'docs'`
compares the run with `a11y/docs/docs-baseline.json`. The comparator, the fingerprint, the reports and the
findings document are the product scan's (`lib/a11y-suites.mjs` says what differs: the pages, the themes,
the files, the links), so the baseline, the remedies and the rules of "The baseline: known issues and their
findings" apply as written. Locally: `npm --prefix tests run test:a11y-docs`; CI:
`.github/workflows/docs-a11y.yml`.

- **It reads a deploy, never a build.** `DOCS_A11Y_BASE_URL` names the deploy, `/docs` included: the
  staging deploy of develop by default, a pull request's preview, or `http://localhost:4321/docs` for a
  local `npm --prefix docs run preview`. `docsBaseUrl()` refuses anything but https (or a local http
  preview), credentials, a query or a fragment, because a dispatch input lands there. The baseline is taken
  from the staging deploy, so a run against another deploy reads what that deploy changed as new or fixed.
  `a11y-findings.json` names the deploy (`baseUrl`), and the findings ledger records a scan of the staging
  deploy only: a develop dispatch against a preview would otherwise open and resolve the staging rows.
- **Every page the visual list enumerates, one framework each, and the chrome in its states.** The guide
  pages come from `docs/tests/paths.js`, the list the docs visual suite photographs, so a page added there
  is scanned with no second list. The chrome and the prose are the same in every framework, so a page is
  scanned in JavaScript where it has one; the accessibility guide and the conformance report are scanned in
  all four, because the README and the website link each. Beside them: the API reference and recipe
  templates, the not-found page (answering 404), and the header in the states a reader opens from the
  keyboard (the version and support menus, the docs assistant, the phone navigation at 390 px). The search
  dialog exists in production builds only: on any other deploy that page attaches no scan and is listed as
  not scanned, so its entries read as unverified, never as fixed.
- **The whole document, as a reader gets it.** No include: the header, the sidebar, the table of contents,
  the prose, the code blocks and every example with the grid inside it. A test waits for the examples to
  finish loading (no `.hot-example-preview--loading`), the fonts and two frames, and checks the color scheme
  took (`data-theme`). After the state, `settle()` waits for every finite animation to end (bounded, and
  an animation still running names itself in the failure), for the code blocks' script to make every
  overflowing block focusable, and for the DOM to hold still for 30 frames in a row, counted inside one
  `evaluate` (`waitForFunction()` does not await a promise its predicate returns). A state waits for the
  sign that it opened, never for an element that is there all along: the docs assistant's panel is in the
  DOM before it opens, so the state waits for the focus in its text field. Third-party widgets that draw late, from a live service, or by region are blocked
  (`BLOCKED_HOSTS`: the changelog bell, the consent banner, the GitHub stars count, the error reporter), so
  two runs of one deploy agree; the scan says nothing about them.
- **Report-only, and a red job is tooling.** A finding never fails a test. A page that answers with the
  wrong status, sits behind the deploy's password wall, never finishes loading its examples or does not
  take the color scheme fails its test; a page error is recorded with the scan and annotated, because it is
  the site's bug, not the scan's.
- **Weekly, and on demand.** A full run is 350 scans and takes five minutes or more, longer than a docs pull request
  should wait, so `docs-a11y.yml` runs once a week on a schedule (the audit, "A11y: the audit and the proof
  runs"), on a dispatch (`gh workflow run docs-a11y.yml --ref develop`, or
  `-f base-url=<deploy>`), from a workflow that calls it (`workflow_call`), and on a pull request that
  changes the scan itself (its workflow, `a11y/docs/`, its config). It never runs on a
  change to the docs. The scheduled run and a dispatch on develop are a night of the findings ledger's `docs` source; a dispatch
  from a branch and a pull request's run are proof runs. A page that answers with a 5xx was caught in a
  staging deploy: run again once it is done. The findings land in `docs-a11y-axe-results` (`a11y-findings.json` at its root), and the HTML
  report is `docs-a11y-report.html`, uploaded unzipped: an unzipped artifact is named after its file, and a
  run that calls both scans uploads both reports.
- **A pull request is red only for what it caused.** A pull request's run reads the staging deploy of develop, never
  the pull request's own docs, so a new or grown finding there exists on develop's docs already unless the pull
  request's scan code made it. Docs merges add such drift every day. So `A11y / docs-axe report` (posted by the scan
  job, `scripts/a11y-check-run.mjs --suite docs`) reads develop's latest docs audit from the findings ledger
  (`lib/a11y-docs-drift.mjs`: the docs rows sighted on the latest docs night that read the scan, keyed by rule,
  page, scheme and masked element; a night of the checks alone sighted none, so it is never the audit), and on a
  change run a new finding that audit saw counts as a warning at most, with the remedy in the summary: refresh the
  baseline from that audit (the summary gives the command with the audit's run id, "A refresh is one command"
  below). A grown finding is drift when the audit counted at least as many nodes for it as the run does: each scan
  row of the ledger keeps its latest node count (`nodes`), summed over every location whose element masks alike, so
  the run's count is the same sum (one location's growth is not hidden by a sibling's nodes). Past the audit's count the growth is the change's and
  keeps its severity, and so does growth on a row recorded before the ledger kept counts; the summary says which.
  When develop's docs grew a finding after the audit, dispatch the audit and re-run the job. A finding the audit did
  not see keeps its severity: this change made it, or the docs gained it after the audit. **Two things decide the
  severity, and neither is the finish time of the audit.** (1) The **tracker**: a finding whose cluster in
  `a11y/issues.json` has a `tracker` is a warning at most on a change run, drift or not ("A11y: the verdict of a check
  run"), and every `docs-*` cluster carries its debt task, so owned docs debt never turns a pull request red; a new
  docs cluster ships with its tracker (`lib/__tests__/a11y-issues.test.mjs` fails until it has one). (2) **Whether a
  deploy landed after the audit STARTED.** An audit scans for minutes, so a staging deploy inside that window may or
  may not be in what it read, and the ledger's finish time (`seenAt`) says nothing about it: a docs change deployed at
  12:03 inside an audit that ran 11:51 to 12:05 added a link, and the run counted it, because the guard compared 12:03
  with 12:05. The ledger keeps no start time, so the check run reads the audit's `run_started_at` from the run
  (`auditStartedAt()` in `scripts/a11y-check-run.mjs`; the finish time decides only when the API does not answer).
  When the deploy is newer (`auditIsStale()` in `lib/a11y-docs-drift.mjs`), a grown finding the audit saw is drift
  whatever its node count, a new finding the audit never saw still counts (a stale audit cannot clear a rule the scan
  code added), and the summary says so and names the dispatch that measures it (`gh workflow run docs-a11y.yml --ref
  develop`). The summary's grown line names the findings that count, so it never reads as if every new row were red.
  A ledger that cannot be read, or holds no docs night that read the scan, leaves
  every finding at its severity and says why. An audit run (a schedule or a dispatch) lists every open finding, drift
  or not, and counts the ones the findings ledger does not hold as open ("A11y: the verdict of a check run").
- **A pull request does not scan the pages it adds.** The staging deploy has no page the pull request adds to
  `docs/tests/paths.js`, so a scan of it would fail on every head until the merge. The `scan` job names those
  pages before the run (`tests/scripts/a11y-docs-new-pages.mjs --base <base sha>`: `newGuidePageIds()` in
  `a11y/docs/pages.mjs` compares the page list of the base commit with the working tree's) and passes them as
  `DOCS_A11Y_SKIP_PAGES`. The spec opens none of them and annotates `not-scanned`; the reporter names them in the
  summary. They are skipped on a pull request run only, and not when a dispatch or a call names a `base-url`,
  because that deploy may hold them. A fork's pull request needs no other path: the base commit is fetched from the
  base repository. The base is the first parent of the checked-out merge commit, never the payload's `base.sha`
  (the diff-scoped gate trap in `.ai/CI.md`). A base that cannot be read, or whose file lacks one of the four lists,
  leaves the list empty and every page scanned (a red page, as before). A page's id carries the first framework
  whose list names it, so a slug that an earlier framework's list now names reads as new (a guide removed from
  `jsPaths` and kept in `reactPaths` becomes `react-<slug>`, and the base had `js-<slug>`), and the accessibility
  pages are never new (all four variants are in the list whatever the lists hold). Three gaps stay. A changed
  `permalink` under an unchanged list entry is not seen. A guide whose source file is renamed, with a `permalink`
  that differs from the list's last path segment, reads as new although staging serves it: `servedSlug()` reads the
  working tree, so the base entry falls back to the segment and the ids differ. A page merged to develop minutes ago
  is in the base list while the staging deploy may not hold it yet (`docs-staging.yml` is still running), so run
  the job again once it is done. The skipped pages are named in the summary, and their first scan is the develop
  audit after the merge, where their findings land as new with no pull request attached: the summary tells the
  author to run `gh workflow run docs-a11y.yml --ref develop` once staging has deployed them.
  Scanning the pull request's preview instead is not done: the preview is built by `docs.yml`, a fork has none, and the
  baseline is the staging deploy's.
- **Taking or refreshing the baseline.** Run the whole scan with `DOCS_A11Y_SCREENSHOTS=0`: with an empty or
  stale baseline every finding is new, every scan would be photographed, and the HTML report runs to
  hundreds of megabytes. Group the findings into issues whose titles say what is wrong, with no task id;
  an issue's `tracker` in the baseline waits until someone files the task. That is not the cluster's tracker in
  `a11y/issues.json`, which decides a change run's severity: a new docs cluster there ships with its debt task, and
  `lib/__tests__/a11y-issues.test.mjs` fails until it has one. Findings on the docs site are recorded here and fixed in
  `docs/`, never in the change that adds or refreshes the scan.
- **A refresh is one command, never a hand edit.** Every docs merge can add or remove findings, so the
  baseline drifts with the docs. `node tests/scripts/a11y-docs-baseline.mjs --run <run-id>` rewrites it from
  that run's `docs-a11y-axe-results` (`--scans <folder>` for a local run, `--dry-run` to read the changes
  first). It compares the run's scans with the file through the scan's own comparator, so whichever
  baseline the run compared against makes no difference. It takes every count and impact from the run,
  deletes a finding the run no longer found, adds a new one under the issue its rule and target already
  belong to, and keeps the entries of a page the run did not scan. It drops the entries of a page that left
  the page list (`docs/tests/paths.js` or `EXTRA_PAGES`), since nothing scans it again. It writes nothing
  when a scan read another deploy than staging, or when a new finding's rule and target belong to no issue
  yet: name that issue, add the listed entries under it, and run it again. The file stays in the order and
  form the script writes (`lib/__tests__/a11y-docs-baseline.test.mjs`), so a refresh diff holds the changed
  lines only. Refresh from an audit run on develop (the weekly schedule or a dispatch) with no staging
  deploy in flight (`gh run list --workflow docs-staging.yml`): a deploy between that run and the pull
  request's own scan reads as new findings again.
- **The checks beyond axe of the docs are their own tier.** The keyboard, the structure, focus and contrast,
  reflow, forced colors and motion of the docs site are "A11y: the site checks beyond axe" below; they open a
  page the way this scan does (`a11y/docs/docs-site.ts`: the blocked hosts, the color scheme, `settle()`, the
  states), so a check and the scan read one DOM.

## A11y: the website scan

handsontable.com is the other site readers meet first: the pricing, the lead forms, the trial, the support call.
`a11y/website/website-axe.spec.ts` runs axe-core over every page of `a11y/website/pages.mjs` on production, at the
phone and the desktop width, with the product scan's rule set, and `reporters/a11y.ts` with `suite: 'website'`
compares the run with `a11y/website/website-baseline.json`. Everything the docs scan's section says of the
comparator, the reports and the baseline holds; this section says what differs. Locally:
`npm --prefix tests run test:a11y-website`; CI: `.github/workflows/website-a11y.yml`.

- **The page list is a copy, kept honest by the sitemap.** The website's repository is private, so the list is a
  copy of its own (`scripts/axe-pages.mjs` there, `AXE_PAGES`), with the same ids, routes, states and widths, so a
  finding names one page in both scans and the website's baseline seeded this one. The first test reads
  production's `sitemap.xml` and fails on an address that is no page here, under no collection (`COLLECTIONS`: one
  post, one customer story, one demo of each kind stands for the rest) and not excluded on purpose
  (`NOT_SCANNED`), so a page the site gains is scanned or excluded in the change that notices it.
- **It reads production, and writes nothing to it.** `WEBSITE_A11Y_BASE_URL` names another deploy (a plain https
  origin, or `http://localhost` for a local preview; `websiteBaseUrl()` refuses the rest). `guardSite()` in
  `a11y/website/website-site.ts` routes every request the context starts and closes every WebSocket it opens: every
  other origin is aborted (consent, analytics, error reporting, the chat), the site's own reads go through (all but
  the support call's calendar, below), and every write is aborted except the one a state makes,
  which the runner answers on the page: the lead form's HubSpot submit (`form-sent`) and the support call's booking
  (`booker-booked`). No form is sent and no call is booked. The scan asserts that exactly that write was answered
  (the guard's positive control) and records every aborted write (`refusedWrites`) and blocked host. A state that
  submits installs the page's clock and moves it past the forms' spam guard (`MIN_FILL_MS`), and fills each form by
  reading its fields (`fillForm()`: production's fields come from the live HubSpot schema and change). A route sees
  only a request's first hop, so a read the site redirects to another origin reaches it; a write never gets that
  far, and the configs block service workers, whose requests no route sees.
- **The support call's open times are the runner's, never the host's.** The booking widget reads its open times
  from the site's Worker (`GET /api/meetings/<key>`, a month per request), which passes on the host's HubSpot
  calendar. That calendar is a person's diary, not the site: it holds no open time while the host is away, and the
  widget then draws one sentence where the picker was. A state that picks a time would pass or fail with the diary,
  and the page at rest would be measured as a picker one week and as that sentence the next. So `guardSite()`
  answers every read of the calendar on the page with three days of open times from the day after the run
  (`supportCallCalendar()` in `a11y/website/calendar.mjs`, the calendar the website's own browser tests answer
  with), for every page and every check, the page at rest included. The answer is recorded apart from the writes
  (`calendar` on the guard, `answeredReads` in a scan), since a state's write is proven by counting `answered`. The
  scan assumes three things of the widget: it reads its times from that address, it draws them in a group named
  "Time", and the first one opens the details form. `pickTime()` checks the first two within seconds and fails with
  the reason; a wait for a time the page never draws would otherwise end as a bare test timeout, twice per test. It
  counts the reads of the page's latest load only (`openWebsitePage()` marks where they start): the guard lives as
  long as its context and its list only grows, so an earlier load's read would otherwise vouch for this one. A
  change to any of the three on the website is a change to `calendar.mjs` and `pickTime()` here. The sentence of an
  empty calendar and the widget's load error are states no page of the list holds, so the scan says nothing about
  them. `a11y/website/website-guard.spec.ts`, in the scan's config and job, proves the answer, the booking kept
  apart from it, and that check, on pages with no site behind them: a page route serves each document, and it runs
  before the context's guard, so nothing there reaches a network. The root `test:tooling` job installs no package and
  cannot load the guard, which imports Playwright, so a behavior test of the guard is a spec, never a `node --test`
  file.
- **A page is measured hydrated and still.** The site's islands hydrate when visible, so an observer that reports
  every island as visible is installed before the first script (`wakeVisibleIslands()`). `settleWebsite()` waits
  until no island is server markup, no request has been in flight for half a second (one request watch per page,
  made before its first request and reused by every later settle, `requestsOf()`: a watch made later misses a
  request already in flight), the fonts are ready, the
  running finite animations ended (a paused one never ends, and holds still), and the DOM held still. A page
  that answers with a bot challenge, the wrong status, or a tab its query or hash should select that is not
  selected fails its test.
- **A state returns only once what it opened has stopped moving.** A state of `WEBSITE_STATES` that opens something
  (the mobile menu, the mega menu, the Ask AI panel) ends on `settled()`: an element its finished form shows has a
  box, no finite animation or transition runs on such an element, on an ancestor of it or inside it, and every one
  kept its opacity over `STILL_READS` reads in a row. `settleWebsite()` cannot stand in. It asks once which
  animations run and waits for those, and the site makes its fades by script, in the task after the one that opens
  the popup (the mobile menu's items). Asked in between, it finds none, and its wait for a still DOM passes at once,
  because opening a popup the page already holds adds no element. axe then reads the items half faded, as a contrast
  failure the next run does not find, and the findings ledger gets a row that resolves itself. "No animation runs"
  and "nothing changed" are both true before the first animation starts, so one still read proves nothing: the reads
  span several times the gap they must outlast. An item that fades in after the others has its animation from the
  start, held back by a delay, so a stagger adds nothing to that gap. Still, not opaque: an element the site keeps
  below full opacity (a muted link, the items of a submenu folded with `opacity: 0`) holds still like any other. A
  wait for full opacity would fail every run after such a style change on the site, and would report as a tooling
  failure the low contrast axe is there to find. A popup whose content arrives after it (the Ask AI panel holds one
  line of text at first) names an element of that content. A state waits for what the popup shows, never for where
  the focus lands: the keyboard check measures that, and a state that required it would turn a finding into a tooling
  failure. A new state that opens something names its own elements and ends the same way.
  `a11y/website/website-settled.spec.ts`, in the scan's config and job, proves the wait on pages of its own. Each
  page counts the wait's reads and changes right after the read a test names, so no case waits on a clock or depends
  on production's markup.
- **The width is the theme.** A finding's `theme` is `phone` (390 by 844) or `desktop` (1440 by 900); the site has
  one color scheme. Reduced motion is on for the scan, as in the website's own. It does not remove every fade, which
  is why a state waits for what it opened (above). axe's "needs review" on `scrollable-region-focusable` counts as a
  violation, as the website's own scan counts it.
- **A pull request is red only for what it caused.** A pull request's run reads production, which changes apart
  from this repository, so the docs scan's drift rule applies with the website's audit (`lib/a11y-docs-drift.mjs`,
  `siteAudit(ledger, 'website')`): a new finding the latest website audit saw, or a grown one it counted at least as
  many nodes for, is a warning at most, and the remedy is to refresh the baseline from that audit. The check run is
  `A11y / website-axe report` (`scripts/a11y-check-run.mjs --suite website`), annotated on each page's `page(…)`
  line.
- **Weekly and on demand, like the docs scan.** The scheduled run and a dispatch on develop are the audit, a night of the findings ledger's `website`
  source, recorded from production only (`run.baseUrl`, `baseUrl` of the findings); a dispatch from a branch and a
  pull request's run are proof runs. A scheduled run reads production behind the same guard: `guardSite()` decides
  from the request alone and reads nothing of the environment, so no trigger sends a form or books a call. The findings land in `website-a11y-axe-results` and the report is
  `website-a11y-report.html`. Take or refresh the baseline with `WEBSITE_A11Y_SCREENSHOTS=0`. Findings on the
  website are recorded here and fixed in the website's repository.

## A11y: the site checks beyond axe

The product checks (`a11y/checks/`) bracket a grid's root with sentinels and open fixture targets; a site has
neither. `a11y/sites/` measures a deployed site the same way, the whole document as the product, and writes the
same evidence document per check (`mergeEvidence()`, "A11y: the checks beyond axe"), so the conformance report
cites a site check as it cites a product one. One config, `playwright.a11y-sites.config.ts`, runs one site per run
(`HOT_A11Y_SITE`: `docs` when unset, or `website`), one project per check of `SITE_CHECKS` (`lib/a11y-site-checks.mjs`)
for that site. A site check is named by its site and kind (`docs-keyboard`), so its check run (`A11y / docs-keyboard
report`), its ledger rows (the `docs-checks` source) and its catalog rules never meet the product's. The sites,
their sample pages, popups, help controls and link normalization are one definition each (`a11y/sites/sites.ts`);
a site added later adds its definition, its registry entries and nothing in a spec. Locally:
`npm --prefix tests run test:a11y-sites` (`-- --project=docs-keyboard` for one check, `DOCS_A11Y_BASE_URL` for
another deploy; `HOT_A11Y_SITE=website` for the website); CI: the `checks` job of `.github/workflows/docs-a11y.yml`
and of `.github/workflows/website-a11y.yml`.

- **The website is opened as its scan opens it.** `WEBSITE_SITE.open()` is `openWebsitePage()` (the guard, the
  islands woken, `settleWebsite()`), at the desktop width unless the page is the phone's (the mobile menu). Its
  pages are one per address at rest: a tab a query or a hash selects is a state of its page, which the scan reads.
  It has one color scheme and no search, so 2.4.5 rests on its navigation, its site map (`/sitemap/`, linked from
  the footer) and its collections' indexes (`COLLECTIONS`: a post is listed on a page of `/blog/`); a CSS module's class
  (`_input_4y8oc_15`) is read as the name its author wrote (`input`), because its hash changes with every build.
- **The same pages, opened the same way, as the docs scan.** `SITE.open()` is `openDocsPage()`: the viewport, the
  blocked hosts, the color scheme before the first paint, the status, the password wall, the examples loaded and
  the scheme taken. Service workers are blocked (`serviceWorkers: 'block'`), so every request goes through the
  routing. Smooth scrolling is turned off for the checks that walk (`instantScrolling()`): the docs set
  `scroll-behavior: smooth`, and a stop read two frames after Tab read the element before it arrived on screen,
  so most stops of a long page read as off screen. It changes nothing that shows at rest.
- **Every page, or a sample.** The structure and reflow checks read every page at rest (`SITE.pages`, 171 on the
  docs). The keyboard, focus-contrast and forced-colors checks walk the sample (`SITE.sample`): one page per
  template and framework variant, each header popup in its state, and the introduction on production, the one
  build with search. The API template is walked on a plugin's page: the Core page holds thousands of stops, the
  same template many times over. A theme moves no stop and no box, so only the focus-contrast check runs both
  color schemes.
- **An embedded grid is one region.** A stop inside an example grid is `grid`: the walk does not judge it (the
  product checks own the grid), and after `GRID_STOPS` such stops in a row it takes the documented way out
  (Ctrl+End, then Tab). A grid that still holds the walk after as many again is `grid-holds-focus` (2.1.2), and
  the walk goes on from the first element past it, so the rest of the page is still measured. The budget counts
  each grid's stops twice over, so a page whose walk ran out of presses is a tooling problem, never a trap.
- **A walk short of the end measured part of the page.** A walk that ran out of presses, whose Tab loaded another
  page, that found nothing past a grid holding it, or that came back to a stop it had passed (a trap or a modal,
  also a finding), is a tooling problem (`walkProblem()`): its target is not measured, so the ledger resolves no row
  on a stop it never reached. After a Tab that loaded another page, the
  check opens its page again before it measures anything else.
- **One finding per kind of element per page.** A stop is reported once per shape (tag, first class that is no
  build hash, role) with a count, and a reflow finding once per kind, element kind and condition: the same
  defect on a hundred sidebar links, or on a hundred checkboxes of the hooks list, is one finding. Names never
  carry an element's id or text, which would make each element its own finding.
- **`<site>-structure`** (`structure.spec.ts`, `structure-read.ts`, judged by `lib/site-structure.mjs`): the title,
  the language, the headings, the landmarks, the skip links and the links, read once per page as the
  accessibility tree exposes them (an element under `aria-hidden`, `inert` or `hidden`, or not rendered, is left
  out). 2.4.2's duplicates compare each title with every page's, read from the start of each page's HTML once
  per worker; the same address at another viewport is the same page. 2.4.5 counts the navigation that links the
  page, on the page or among the navigation landmarks of the reference page's header and footer, which every page
  repeats (a link in the banner or the content info outside a navigation landmark does not count; a bare `#` or an empty
  href resolves to the page but goes nowhere, so it never counts, and a link to a place on the page, such as the trial
  form's own link to its form, does not reach it either), the site map (`SITE.siteMap`, a way only where the reference
  page's navigation links it), the index of the collection the page belongs to (`SITE.collections`: the collection's
  page and its numbered listing pages, followed through the pager one page at a time, from `/blog/2` to `/blog/3`
  only, so a member whose address is a number, the demo `/datagrid/demos/2048/`, is never read as a listing page; at
  most `INDEX_PAGES` of them), and the site's search. The search, the site map
  and each index are read once per worker from their pages' HTML. A search that could not be read is a problem of the
  reference page, and no page evaluates 2.4.5 that run; a site map that could not be read is a problem of the worker's
  first page, and no page of that worker evaluates 2.4.5; an index that could not be read in full is a problem of the
  page that needed it. A site map, or a collection's own index page, that is not there (404) is no way, not a
  problem; a numbered listing page that is not there is an index read in part, a problem. A page whose
  canonical names another page the run reads is that page under a second address, and 2.4.5 is judged on that page:
  on the website, `/datagrid/demos/bulk-data-entry/` and `/hyperformula/demos/pricing-model/`, whose canonical is
  their gallery. The canonical counts only on the page's own origin or the site's (`SITE.productionUrl`, which a
  local preview's canonicals name), so a canonical on another site exempts nothing. 3.2.3, 3.2.4 and 3.2.6 compare each
  page with the site's reference page at the same viewport: the shared links of each header and footer
  navigation in the same order (a link added or left out keeps the order), one name per target within one
  landmark (the framework switcher's tab and the header's section link are two controls), and the help controls
  in the same order. 2.4.4 is advisory: a link named "here" or "read more" says nothing in a screen reader's list
  of links, and a person reads the text around it.
- **`<site>-keyboard`** (`keyboard.spec.ts`, judged by `lib/site-keyboard.mjs`): Tab from a sentinel before the
  page to one after it, each stop's role and name read over CDP. The start sentinel has `tabindex="1"`, so the walk
  passes every positive tabindex first, as the browser orders them. A stop nobody can see (no size, opacity 0,
  clipped by an ancestor, outside the page, or a fixed layer moved out of the viewport, which is how a closed
  panel that slides away keeps its controls rendered) is `focus-stop-hidden` (2.4.3, 2.4.7); one under
  `aria-hidden`, one whose role needs a name and has none, and one with no role are 4.1.2. Then the skip link
  (the first stop, visible on focus, and its next Tab inside the main content), the controls a click acts on that
  no key reaches (a widget role or an `onclick` with no way to focus it, outside a composite widget whose items
  the arrow keys reach), an input on each kind of form control the walk passed, and, on the site's shortcut
  pages, every printable key with nothing focused (2.1.4), the page reloaded after a key that acted. A popup
  state opens its popup from the keyboard and is judged on whether Tab or ArrowDown reaches an item, whether a
  modal holds the focus, and whether Escape closes it (judged once the page holds still: a panel that slides
  away is on screen until its animation ends) and gives the focus back to its trigger.
- **`<site>-focus-contrast`** (`focus-contrast.spec.ts`, `focus.ts`): 2.4.11 from a Tab walk forward and one back
  with Shift+Tab (going back, the browser scrolls a stop to the top of the viewport, under a sticky header), 25
  points of each stop sampled with `elementFromPoint()`; a stop the keyboard check calls hidden is its finding,
  never sampled here. The indicator of the first stop of each shape is captured with nothing focused and again
  after a key press and the focus (what makes `:focus-visible` match), and judged by `focusFindings()` of
  `lib/contrast.mjs`. The capture covers what the focus paints (`focusExtent()` of `lib/site-visual.mjs`), not the
  element's box alone: its own outline's or shadow's reach (a ring 4 px off and 2 px wide stands past the 4 px
  margin), and each ring the focus drew on an ancestor or on the element's absolutely placed `::before` or `::after`
  (a card ringed through `:has()`, a link's overlay stretched over its card). The walk up stops at `body`, a landmark
  element, or a `main`, `banner`, `contentinfo`, `navigation`, `complementary`, `region` or `dialog` role. A capture of
  the box alone read all three as `focus-not-visible`. Such a part counts only when it draws an outline or a shadow
  with the focus that it does not draw at rest (`changedRings()`): a wrapper whose text color follows `:focus-within`
  draws no ring. An ancestor may move or grow a few pixels (a card that lifts as it is ringed), but one that was not
  drawn at rest, or that grows by more than 8 px on a side, opened with the focus and is a popup, not the indicator. A
  pseudo-element drawn only with the focus is the ring itself, so it counts. The parts are read once the focus's
  transitions ended and again once the blur's had, so a ring that fades in is not read at its start. An indicator
  drawn wholly inside the element as a ring (a ring inset in a filled segment, a recolored border) is judged against
  the unchanged pixels inside the element (`indicatorChange()` with the element's box), not against the page around
  it: a white ring inset in a black fill read 1:1 against the white page. A change over half the box or more is a fill
  (a background the focus recolors), whose unchanged pixels inside are its text, so it is judged against the page. The element's box is placed in the capture from
  the whole pixel the capture starts at (`boxInCapture()`), or a field's 1 px edge is read a row off whenever its box
  starts past half a pixel. A text field's or a select's boundary and fill against the page around it
  (`boundaryFindings()`, 1.4.11), for every stop `isFieldStop()` reads as a field: shaped like one in its own part
  (`isFieldShape()`), so a plain input named inside its ancestor (`label.option-label input`) is measured too, and given
  a field's role by the accessibility tree (a text box, search box, combo box, list box or spin button), so a toggle,
  radio button or range whose own box draws nothing is not. A popup state is left out: its items' indicators touch each other and the
  trigger's, so no capture before the focus is clean.
- **`<site>-reflow`** (`reflow.spec.ts`): one load per page, resized through `CONDITIONS` of `lib/reflow.mjs` and
  then given the text-spacing override, plus both orientations (1.3.4). At 320 px the page must not scroll
  sideways (`page-scrolls-sideways`, naming the widest element that pushes it): a scroll container, a data table
  and preformatted code are the two-dimensional content 1.4.10 exempts. Under every condition: text an
  `overflow: hidden` or `clip` container cuts off, read from each text node's box against its container's
  (`text-truncated` when an ellipsis ends it), controls drawn over each other on one layer (a link that wraps
  onto two lines has one box around both lines, so it is left out, and so is a control in a fixed layer outside
  the viewport), and a fixed layer whose text reaches past the viewport where scrolling cannot bring it: its
  text, not its box, since a column can be wider than what it holds, and text inside a scroll area is reachable
  while the area shows. Two controls overlap by the part of each box its clipping ancestors show
  (`clipFromAncestors()`): a checkbox scrolled out of a list's view is not over the button under the list. Only
  an ancestor on the control's containing-block chain clips it, so a `position: absolute` control escapes a
  static scroll box between it and its containing block. The shared part must be more than a pixel on both
  axes: boxes come back as 32-bit floats, which step by 1/32 px some 300,000 px down the API reference, so two
  footer links that share an edge read as a 6 px² overlap.
- **`<site>-forced-colors-motion`** (`forced-colors-motion.spec.ts`): each sample page at rest watched for five
  seconds without the reduced-motion preference (2.2.2, the product check's watch, `a11y/checks/animations.ts`),
  from two frames after load, never after `SITE.settle()`: a settle waits for finite animations to end, so it
  would wait out the ones the watch is for;
  each popup opened with the preference and without it (2.3.3; the run without it evaluates nothing); and, with
  forced colors on, the indicator of each stop shape, captured as the focus-contrast check captures it (`indicator()`,
  so a ring past the margin or on an ancestor counts: `focus-lost-in-forced-colors`), and each element in a state
  a style shows (`aria-current`, `aria-selected`, `aria-pressed`, `aria-checked`) against a sibling without it:
  a state whose computed style matches the sibling's in forced colors and differed without them is
  `state-lost-in-forced-colors` (1.4.1, moderate: the state still reaches a screen reader, and its place often
  says it, like a breadcrumb's last item). Styles are compared as they paint: a transparent background shows the
  background behind it (forced colors keeps an author's alpha, so a filled item and a transparent sibling are two
  strings and one look), and a border or outline color with no border or outline shows nothing.
- **What the walk measures, and what it leaves alone.** A native checkbox or radio drawn by its label (transparent
  over a box the label paints) shows through its label: its stop is not hidden, and the sampled points on its label
  are points where it shows. An `<iframe>` is an embedded document whose focus moves inside a page of its own, cut
  off from its origin in the run, so the focus checks skip it. A key press that changes only the URL's fragment (a
  scroll spy) loads no other page. A Tab past a modal's last control that leaves `body` focused took the focus to
  the browser's own controls, which a native modal dialog does by design; only a focus on the page behind is a
  modal let go. A printable key that acted is pressed again on the page as it loaded, and only an effect it
  repeats is the key's. Text a clipping container cuts off whole is hidden on purpose (a skip link drawn only
  while focused), and so is text under the visually hidden pattern (`clip-path: inset(50%)`, the website grid's
  skip links): never text cut off. A wait for the transitions a resize or a focus started waits for the
  running ones, five seconds at most: a paused animation never finishes. After a focus, only the transitions on the
  focused element, its contents and its ancestors count: a reveal or a counter the scroll started elsewhere on the
  page is no part of the indicator.
- **2.2.2 credits a pause control.** A page that moves on its own for more than five seconds and offers a button
  named "Pause …" or "Stop …" has it pressed from the keyboard and is watched again; only what still moves is a
  finding (`detail.paused` names the control).
- **`website-forms`** (`forms.spec.ts`, judged by `lib/site-forms.mjs`), the website's alone: the three tabs of the
  contact form, the trial form, the support call's details and the footer newsletter. At rest, every field's role,
  name, description and required state from the accessibility tree, its label, whether a label is drawn, and its
  `autocomplete` (1.3.1: a label that ends in `*` or "required" is a required field in the tree too, a question that
  says "required" or a "not required" marks nothing; 1.3.5 against the input purposes its name asks for, a full name and the organization only on
  the whole name, since "Name of your project" and "Company size" ask for neither, 3.3.2: required and optional fields told
  apart, where a checkbox, a radio button or a switch left unticked is a choice, not a missing entry, so no form marks
  it optional). Then the submit button pressed from the keyboard with the form empty (3.3.1: each required field
  flagged, with text, tied to it; 4.1.3: a live region speaks or the focus moves), with an email address that has no @
  (3.3.3: an error that says what a valid address looks like, such as "a valid email address" or an example; "Invalid"
  or "Required" does not), and filled in, the write answered on the page (4.1.3 for the thank-you); the contact form
  keeps an email address across its tabs (3.3.7, advisory). The live regions are watched from before the page loads,
  and a region inserted together with its text counts only as an alert. The guard answers only the filled-in submit,
  and the test asserts it was answered once; a form that posts with its errors is a finding (`submitted-with-errors`),
  its write aborted.
- **Where they run: the weekly schedule, a dispatch or a call of `Docs a11y`, never a pull request.** The `checks` job runs beside the
  scan, against the same deploy (`DOCS_A11Y_BASE_URL`), and uploads `docs-a11y-checks-evidence` (30 days from a
  run of every check, 7 from a subset); `scripts/a11y-evidence-report.mjs` with `HOT_A11Y_SITE=docs` writes the
  summary and posts one `A11y / docs-<check> report` per check, and the scan posts `A11y / docs-axe report`
  (`scripts/a11y-check-run.mjs --suite docs`). The `verdict` job then follows the worst of them, as the A11y
  nightly does. The checks take about 8 minutes on four workers and the scan about 15 (develop dispatches of
  2026-11-10 to 2026-11-12); their steps time out at 30 and 20 minutes, and the jobs' own timeouts are the
  backstop. The checks' `checks` input runs a subset on a
  branch (`gh workflow run docs-a11y.yml --ref <branch> -f checks=docs-keyboard`); `check-inputs` refuses one on
  develop, where the dispatch is the audit. Every document names the deploy it read (`run.baseUrl`), and the
  findings ledger records the staging deploy's only. The website's checks run the same way from `Website a11y`
  (`website-a11y-checks-evidence`, `A11y / website-<check> report`, production only in the ledger).
- **A check lands with its findings recorded, not fixed.** As for the product checks: what a check finds on the
  docs is listed in its pull request and filed as docs tasks; a finding the check gets wrong is fixed in the
  check. Each check shows a planted defect (a test-side change to the deployed page on a temporary commit,
  reverted before the pull request is ready) in a proof run from its branch.

## A11y: the verdict of a check run

Every accessibility check run follows one rule, `lib/a11y-verdict.mjs`: the axe scan's `A11y / axe report`,
each check's `A11y / <check> report` and each lane's `Screen reader / <project> report`. The modes
(`A11Y_MODE`, `EVIDENCE_MODE`, `SCREENREADER_MODE`) still say whether a finding fails a test or a job,
and in their current values it never does: the verdict lives on the check run, and the run's own verdict
follows its worst check run.

- **Red on critical or serious, a warning on moderate or minor, green on none.** `failure` when a counted
  finding is critical or serious; `neutral`, with a warning annotation per finding, when the worst
  counted finding is moderate or minor; `success` when nothing counts. An `advisory` row (a golden that
  moved, a result axe could not decide, an improved or stale baseline entry) is a notice annotation and
  never raises the verdict. Why this split: axe's impact scale is the one every source already speaks,
  and critical and serious are the findings that keep a user from the content. A check red on every
  minor finding would be red every night and read by nobody. The title states the verdict, the counted
  findings per severity and the rule, then the check's own headline
  (`✖ Red: 2 critical, 1 serious, 0 moderate, 0 minor (critical/serious = red, moderate/minor = warning) · …`).
  The summary opens with the same verdict, what the run counted and a table per severity. A check run
  carries the hundred worst annotations (`capAnnotations()`), and the summary says how many it left out.
- **A tooling failure is red for its own reason, and titled as one.** A check that left no document, one
  that does not validate, a target not measured, a tooling problem in a document, an axe run with a
  tooling problem or no comparison, a reader that did not start, a lost step, a scenario with no
  transcript: `✖ Tooling failure: <the first problem>`, and the summary opens with
  `**Verdict: red, a tooling failure.**`, apart from any finding. A run that proved nothing is never
  green.
- **What counts follows the run** (`countingScope()`, from `GITHUB_EVENT_NAME`, which a called workflow
  reads as its caller's). An **audit** (a schedule or a dispatch: the four audit workflows) lists every open
  finding, tracked or not, the axe scan's known baseline findings too, which it annotates on their
  baseline entry: an audit says the truth about the product. What turns it red is what changed since the
  audit before (the next bullet). A **change** (a pull request, a push, a local
  run) counts what the change can act on. The axe scan counts only a finding new or grown against the
  baseline, and every check counts a finding whose cluster in `a11y/issues.json` (`clusterOf()`) has a
  tracker as a warning at most (`trackedBy()`, which reads a finding the way the ledger does, through
  `catalogFinding()`), so owned debt never turns a pull request's check red. On a pull request a check
  also leaves out a finding the findings ledger holds as open ("A11y: the checks beyond axe", the ledger
  as the baseline), so the pages' standing debt does not count either. A finding in `needs-triage`, or
  in a cluster without a tracker, counts at its severity. A catalog that does not load tracks nothing and
  says so (`lib/a11y-verdict-inputs.mjs`): it can make a check red, never green.
- **An audit turns red on what changed since the audit before, never on the debt that stands.** Every
  poster reads the findings ledger as the audit before left it (`auditLedgerInput()` in
  `lib/a11y-verdict-inputs.mjs`, the published `a11y.json`; `test-health.yml` writes it after a run ends,
  so while the run posts it still holds the state before) and gives each finding a class by the key the
  ledger gives its row (`ledgerKey()`, `auditClass()` in `lib/a11y-pr-ledger.mjs`, every row source):
  **known** (an open row: listed, a warning at most), **regression** (a resolved row: counts at its
  severity), **flapping** (a row the ledger resolved while it was flapping, `resolvedWhileFlapping`: it had
  come back after an earlier resolution and went again before it was seen `A11Y_FLAP_NIGHTS` nights in a
  row, and it is back before it stayed gone that many recorded nights of its source, the night of the
  resolution included; its reading varies between runs, so a warning at most; `returnsFlapping()` in
  `lib/a11y-pr-ledger.mjs`, from the ledger's `flapNights` and night list), **new** (no row: counts), and
  **not measured before** (no row, on a target the latest audit
  of its source did not measure: a page, a check, a variant or a scenario added since, read from the night's
  coverage by `ledgerMeasured()`, the ledger's own `nightMeasured()`; a warning at most, because nothing was
  seen to work there). A tooling failure stays red, so a run that could not measure never reads green, and
  an advisory row never counts. The title keeps the counted findings per severity and adds
  `ledger: <n> new, <n> regressions, [<n> not measured before, ][<n> flapping, ]<n> known` before the
  check's own headline, which counts every finding (the run verdict reads its start, so a new count goes
  after the regressions); the summary lists the regressions, then the new findings, then the flapping
  ones, then those not measured before, so a list cut at its limit never drops a counted finding for a
  warning. Four returns stay a regression. A first return after a first resolution does: the ledger cannot
  tell a reading that varies from a fix that came undone until the row has come back once, so an uneven
  step turns one audit red before it reads as flapping. So does a return of a row resolved after it
  settled (`resolvedWhileFlapping: false`, however often it came back before), and a return after the row
  stayed gone the whole window, since it had settled by then. And so does one the ledger cannot place:
  no `flapNights`, a night older than the oldest it keeps, or a row resolved before the ledger kept
  `resolvedWhileFlapping` whose last return does not prove it was flapping (the ledger section below). A
  re-run leaves its own night out of the window, as the nightly read before it did. A ledger that does not load leaves every open finding counted, with a note, and the
  title without the ledger counts, which is how the run verdict tells such a check run apart and says so: a
  broken ledger can make an audit red, never green. A re-run of an audit whose earlier attempt the ledger
  already recorded reads that attempt's rows as they were before the run (a row the run first saw is new, one
  that came back on it a regression, or flapping when the resolution it undid was one while flapping (the
  merge of that attempt gave a row from before the field its value, or left it absent, which counts), one it
  resolved known, since the ledger resolves only an open row and an
  attempt can miss a flaky finding), so a re-run never reads its own findings as known, nor known debt as
  back. Two limits, stated in
  the summary: a row is keyed by the element's selector or the step, so a class or step renamed since reads
  as new; and an axe scan's coverage is one flag per night, not a list of pages, so a page added to a scan
  since reads as new, not as not measured before. The rule lives in each check run's conclusion, not in the
  run verdict alone, for three reasons. The run verdict is the only reader of a check run's conclusion on
  the audited commit: the ledger, the digest, the test-health page and the conformance report read the
  documents, and `test-health.yml` collects a run whatever its conclusion. The posters hold every finding
  and its severity, while the `verdict` job has a sparse checkout and the check runs' titles alone. And red
  then means one thing on every check run, a pull request's included: a finding the ledger does not hold as
  open, or a run that did not measure, so the run verdict's table never shows a red check run under a run
  that passed.
- **A finding on an accepted theme is a warning at most, in every scope.** `ACCEPTED_THEMES` in
  `lib/a11y-baseline.mjs` lists the themes whose findings are accepted, each with why: today the classic theme,
  a legacy theme kept for the look of the old styles, which the docs call not fully accessible (the themes
  guide and the accessibility guide's known limitations, from `docs/content/data/accessibility.json`). Its findings stay listed everywhere (the baseline,
  the reports, the annotations, the findings ledger, the conformance data) and never raise a check run past a
  warning: on a change run, on an audit, in the baseline guard (the `accepted` kind) and in block mode
  (`compareViolations()` lets a new or grown finding on an accepted theme pass; an improved or stale entry still
  fails, so the baseline stays true). `acceptedTheme()` is the one test: `lib/a11y-check-run.mjs` and
  `lib/a11y-evidence.mjs` OR it into `warningOnly`, and `blocksRun()` (`lib/a11y-baseline.mjs`) is what every
  block-mode verdict reads (the status, the headline, the check run, its annotations, the workflow commands, the
  summary, the comment and the HTML report), never the raw count of findings that need action; `a11y-findings.json`
  marks such a finding `accepted: true`. In the cluster catalog the theme's contrast findings sit in their own
  cluster, `classic-theme-contrast`, marked `notDefect: accepted-legacy-theme`, so they hold no fix task open and
  the ledger counts them apart; the `main` and `horizon` contrast rules carry `themes` so no finding matches both.
  In the axe baseline every classic `color-contrast` entry sits under `classic-contrast`, so no fix issue waits
  on one. The split covers contrast only, on purpose: almost every other classic finding has the same shape on
  `main` or `horizon`, is the same defect, and resolves with the same fix, so it stays in its fix cluster. Nothing is lost for a defect the theme
  does not cause: the axe scan, the tree snapshots and focus-contrast run every page on `main` and `horizon`
  too, and the keyboard walker runs on `main` alone, so such a defect counts there. The screen reader report
  does not read the theme, and no scenario runs on classic today; a scenario that does gets the rule with it.
  Never accept a theme to make a red run green: an entry here is a product decision the docs state publicly.
- **Below the target level is a warning at most.** A finding of a check beyond axe that names no WCAG 2.2
  A or AA criterion (an AAA criterion alone, a best-practice record of the discovery run) is a warning
  whatever its severity, because the target is A and AA (root `AGENTS.md`). One that also names an A or AA
  criterion counts at its severity.
- **A screen reader step is as severe as the worst token group it missed, and a group is serious unless
  its step says otherwise.** A required fact missing from an announcement is a screen reader user not
  told it. A step lowers or raises a group with `"severity": { "<first synonym of the group>": "minor" }`
  beside `expect` (`critical`, `serious`, `moderate` or `minor`, `TOKEN_SEVERITIES`), and its `note` says
  why. The schema refuses any other value, a name that is not the first synonym of exactly one group of
  the step, and an empty declaration, so a renamed group cannot leave its severity on another. The
  transcript carries each group's severity, a transcript without one reads as serious, and the ledger
  records the step at the same severity as its check run. A golden difference and a missing golden are
  advisory.
- **Block and gate fail on any finding.** `A11Y_MODE: 'block'` and `SCREENREADER_MODE: 'gate'` fail the
  check run on any finding that needs action, whatever its severity, as they fail the test.
- **A red check run stops nothing.** It is posted after its job's measurement has run to the end
  (`!cancelled()`), the jobs that measure carry `continue-on-error`, and the screen reader matrices are
  `fail-fast: false`, so every scan and lane finishes and reports before anything says red. Only
  `CI Gate` is required, so a red check run never blocks a merge by itself.
- **The run follows its worst check run.** Each nightly ends on a `verdict` job
  (`scripts/a11y-run-verdict.mjs`, `runVerdict()`). It runs after every other job (`needs`, with
  `!cancelled()`), lists the check runs of the run's commit (`listCheckRuns()`), and keeps the ones its own
  run posted: every poster stamps `GITHUB_RUN_ID` as the check run's `external_id`, and a re-run's check
  run replaces the earlier one of its name. It fails when one is red, when one the run should have posted
  is missing (the A11y nightly expects the axe report and one per check of its suite, the screen reader
  nightly one per lane, and a subset dispatch the checks or lanes it named: `checks`, `projects`, `groups`,
  read with the ref the way the `check-inputs` job read them, so what that job refused is one line here;
  "A11y: the audit and the proof runs"), when the run posted none, or when one ended a way no poster writes. So the run's
  conclusion says what its checks found: on an audit, red on a new finding, a regression or a run that did
  not measure, and a warning (which ends the run green) while only the debt the audit before knew, a
  flapping return and findings on targets it did not measure stand.
  Slack still hears only of a run that never reached its checks.

Locally, every poster prints its payload with `--dry-run` (set `GITHUB_EVENT_NAME=schedule` to count as an
audit, and `A11Y_LEDGER_FILE` to a saved `a11y.json` to read that ledger instead of the published one), and
`node scripts/a11y-run-verdict.mjs --prefix "A11y / " --dry-run <check-runs.json>` (with
`GITHUB_RUN_ID` set to the runs' `external_id`) reads a saved list of check runs. To replay an audit without
dispatching one, download its artifacts into the folders the posters read, save the ledger as the audit before
left it (`git show <gh-pages commit>:test-health/a11y.json`), and run each poster with `--dry-run` under the
audit's run id; never dispatch an audit or `test-health.yml` to try a change to the rule. The rule, the counting
scope, the run verdict and the posters' inputs are pure or near it and tested in
`lib/__tests__/a11y-verdict.test.mjs` and `lib/__tests__/a11y-verdict-inputs.test.mjs`, each builder's
use of them in its own test, and both `verdict` jobs in the workflow tests.

## A11y: the findings ledger and the cluster catalog

A raw night leaves thousands of records (the discovery run alone about 3,900), most of them the same few
defects on many pages, and a check's artifact says nothing about the night before. The findings ledger
accumulates them: `test-health.yml` chains on `A11y nightly`, `Screen reader nightly`, `Docs a11y` and
`Website a11y`, and the collector reads every check document, the axe findings, every transcript and the docs
site's and the website's findings of those runs on develop, by their weekly schedule or a dispatch (the audit; "A11y: the audit and the
proof runs" below), into `test-health/a11y.json` on `gh-pages`, one row per finding across
nights, which the "Accessibility" section of <https://handsontable.github.io/handsontable/test-health/>
draws. The pure half is `.github/scripts/lib/a11y-ledger.mjs`; the catalog that sorts the rows is
`a11y/issues.json`, read through `lib/a11y-issues.mjs`. The CI mechanics (the trigger, the download filter,
the nightly rule, the caps) are in `.ai/CI.md`; this section is the policy.

- **Only the nightlies' evidence is a night.** A pull request's run uploads the same artifacts, made by the
  pull request's own code, and a fork's pull request from the fork's `develop` reports `develop` as its
  branch; recording it would resolve every row its code no longer shows. `isA11yRun()` takes a run of
  `A11y nightly`, `Screen reader nightly`, `Docs a11y` or `Website a11y`, on develop, started by its schedule or
  a dispatch, and nothing else. The docs night holds the docs site scan (source `docs`) and the docs site checks
  (source `docs-checks`, read from `docs-a11y-checks-evidence` like the product checks, and only when the
  document's `run.baseUrl` is the staging deploy); the website night holds the website scan (source `website`,
  its `theme` the width) and the website site checks (source `website-checks`), of production only. The page's
  surface filter shows one of the grid (the two nightlies), the docs site or the website at a time; the totals
  count every surface. A run's sources are its workflow's (`SOURCES_OF_WORKFLOW`): a list, so a workflow that
  calls several of the scans names every source its run uploads, and a night of another source is refused.
  A subset dispatch (`checks`, `projects`, `groups`) never becomes a night: the nightlies' `check-inputs`
  job refuses one on develop, because the page draws the latest night of each source and a subset night
  would show what it skipped as gone. The rows themselves are scoped per check document and per project
  and scenario transcript, which the ledger test pins, so even such a night would resolve nothing outside
  what it ran.

- **A scan row keeps its node count.** A row of an axe scan (sources `axe`, `docs`, `website`) carries `nodes`, the
  count of its latest sighting, summed over the locations whose selectors mask into it (`null` when a location gave
  none). A site's change run reads it to tell develop's growth from its own ("A11y: the docs site scan"). A row
  recorded before the count existed has none until its next sighting.

- **A finding keeps its identity across nights, or the ledger shows nothing but churn.** A row is keyed by
  its source, check and kind, the axe rule and cause it names, its page, theme, state and variant, and the
  masked selector or step, never by the reason, the severity, the criteria or the baseline issue, which a
  check or a baseline change may reword or refile. Every finding of the gating axe scan is one kind,
  `axe-violation`, read once per location, so a location keeps its row when it grows, shrinks or is
  baselined.
  `maskSelector()` masks what the run decided: a generated instance id (`ht_<hash>`, `wt_<hash>`) becomes
  `ht_*` wherever it sits, a positional index becomes `:nth-child(n)`, and the axe baseline's
  `VOLATILE_CLASSES` (a state, a layer, a layout) are dropped, so one list decides for the baseline's
  fingerprint and the ledger's key. The formula builder is the measured case: it marks each reference's
  cells with a class that carries the instance id (`ht-formula-ref-fill-ht_<hash>-2`), so without the mask
  those findings are gone and new every night. Add a class to `VOLATILE_CLASSES` when a key turns out to
  follow a state; `lib/__tests__/a11y-issues.test.mjs` pins the mask on every class of the list.
- **A row is as severe as its check run counts it.** A check's finding and a reader step carry the
  severity their check run counts. An axe finding, of the product scan and the docs site scan alike,
  baselined or new, is its impact read through the verdict's own `severityOfImpact()` (an impact axe
  did not give is serious): the findings document gives every known location the impact the scan
  gave it. One function, so the severities per cluster and the triage order on the page agree with
  the `A11y / axe report` title of the same audit. An improved entry is the one difference, on
  purpose: the check run lists it as advisory, because its action is a baseline edit, and the ledger
  keeps its impact, because its elements still fail. A findings document written before the
  locations carried their impact leaves those rows without a severity until a night names them.
- **A row is resolved by evidence of absence, never by silence.** A row of the night's source that the
  night did not find is `resolved` only when the night measured its target: for a check, the target
  (page, theme, variant) is `measured` in the check's document with no tooling problem (`problems` > 0
  means a step did not run, and `mergeEvidence()` counts such a target as evaluating no criterion), and no
  finding on it was dropped by the collector; for the axe scan, the document has no tooling problem, no
  unverified page and no entry the collector could not read; for a reader step, the transcript of its
  scenario on its project is there, did not stop and lost no step, and for a golden difference the
  transcript's wording was compared with a golden (`match` or `differs`; `recorded` and `missing` compared
  nothing). Anything less leaves its rows as they were, so a red tooling night never reads as a night of
  fixes. A row seen for the first time is `new`, one seen again `persisting`, and one that comes back after
  being resolved `flapping` until it has been seen `A11Y_FLAP_NIGHTS` nights in a row, the night it came
  back included: a fix that did not hold, or a check that measures unevenly, shows there before it shows
  anywhere else. A resolution records whether the row was `flapping` when it went
  (`resolvedWhileFlapping`), and a return leaves it as it is, so an audit reads a return of such a row
  within `A11Y_FLAP_NIGHTS` nights as flapping rather than as a regression ("A11y: the verdict of a check
  run"). A row resolved before the field existed has it inferred from its last return (`backAt`): the
  row was seen on every measured night from that return to its resolution, so fewer than
  `A11Y_FLAP_NIGHTS` recorded nights in between prove it was still flapping; anything else counts. The
  audit infers it when it reads the row, and the merge that records the row's return writes it
  (`flappingWhenResolved()`), so a re-run of that night, which no longer sees the earlier return, reads
  the same value; a return the ledger cannot place leaves the field absent.
- **Nights are read once per attempt, in order.** An attempt already recorded, or a run that completed
  before the latest night of its source, changes nothing: statuses are derived night by night, so a backfill
  (`workflow_dispatch` of `test-health.yml` with the nightly's run id) goes in order. A later attempt of the
  latest night of its source ("Re-run failed jobs", which keeps the run id and replaces the artifacts) fills
  in what the recorded attempt did not measure, against the coverage that night keeps in its record, and
  leaves what the recorded attempt measured as it was: undoing a recorded night would need every row's state
  from before it. Each source keeps its own latest night, because the workflows of one audit complete at
  different times and in no fixed order, and a cluster's trend on the page has one series per nightly for the same reason.
- **The catalog sorts every row into one root-cause cluster, and every merge re-sorts.** `a11y/issues.json`
  extends the axe baseline's issue catalog: a cluster has a stable kebab-case `id`, a `title` that says what
  the problem is, a `defectClass` (next bullet), an optional `tracker` (a task id, or a list when several tasks own parts of the fix; code,
  never printed on the page, which says only that a cluster is tracked), or instead an optional `notDefect`
  (the class that says why its findings are not a defect), optional `formerIds` (the ids it had before a
  rename, so its history follows it: "A11y: fix progress over time" below), and `match` rules. A rule names its
  `source` (`checks`, `axe` or `reader`) and any of `checks` (check ids, or reader projects), `kinds`,
  `rules` (axe rule ids), `causes` (the discovery run's needs-review causes), `criteria`, `pages` (patterns
  anchored to the page id, or the scenario), `themes`, `where` (patterns searched in the finding's `where`)
  and `axeIssues` (the baseline issue an axe finding is filed under, or the one the scan suggests for a new
  finding of a known rule and target). Values in a field are ORed, fields in a rule ANDed, rules in a
  cluster ORed. A finding's `where` is its masked selector, its step, or both joined as
  `<masked selector> @ <step>` (a keyboard-walker stop, a probe), so `^` anchors at the selector and `$` at
  the step: write a step pattern without `^` when the finding also names an element. A field no finding of
  the rule's source carries (a reader step has no rule, cause, criterion, theme or baseline issue; a check
  has no baseline issue; the axe scan has no cause) is refused, because the rule could never match. The rows carry `cluster` and `tracker` as the catalog
  says on the night they were last merged, so renaming a cluster or moving a rule is one change to the
  file and takes effect on the next night, with no migration.

  ```json
  {
    "schema": 1,
    "triage": [
      { "shape": "reader|nvda-firefox|token-missing|||sheets-bar|shift-tab-grid", "reason": "Why it is not sorted yet." }
    ],
    "clusters": [
      {
        "id": "dialogs-leak-tab",
        "title": "Tab walks out of an open modal dialog to the content behind it",
        "defectClass": "C06",
        "match": [{ "source": "checks", "checks": ["keyboard-walker"], "kinds": ["focus-leaves-modal"] }]
      }
    ]
  }
  ```

- **Every cluster names its defect class, the rule its findings break.** `defectClass` is a class id of the
  accessibility skill (`.claude/skills/handsontable-a11y/rules.json`, read as a table in its
  `references/classes.md`): the mechanism that produces the defect, the build rule against it, and the check
  that enforces that rule and where it runs. A fix reads the class to find the rule and the proof, and the
  learning routine counts new findings by class. A cluster with `notDefect` takes a `record-only` class, so
  every cluster has exactly one and the routine counts what no rule can prevent too. A class is not a cluster:
  the classes are few and stable, the clusters many and renamed, so the skill binds its rules to classes,
  never to cluster ids. The field is never called `class`, which is what `notDefect` holds. `lib/a11y-issues.mjs`
  checks only its shape (`C` and two digits) and keeps it optional, because the ledger's test fixtures carry
  none and this folder never reads the skill (the verdict jobs check out `tests/lib` alone); the root
  `test:tooling` test `scripts/__tests__/a11y-skill-rules.test.mjs` fails on a committed cluster without one,
  on one the skill does not list, and on a `notDefect` cluster whose class is not record-only, or the other
  way round. A new cluster therefore picks its class in the change that adds it.

- **One cluster per finding, and the triage count is exact.** A finding no rule matches lands in
  `needs-triage`, which the page lists by shape (check, kind, rule and where, widest first). A finding that
  two rules match is a catalog error: `lib/__tests__/a11y-issues.test.mjs` maps every row of
  `lib/__tests__/fixtures/a11y-findings-sample.json` (one row per distinct finding shape of a real night, with
  the check that had not run yet written by hand and said so) and fails on an ambiguous one, on a cluster
  or a rule that matches nothing in the sample (a cluster leaves the catalog with its last finding, like a
  baseline issue), and on a queue other than the catalog's `triage` list, exactly. Each entry names a queued
  shape as `findingShape()` writes it, with its reason (why it is neither a known cause nor the reader's own
  behavior yet), so the reason sits beside the shape and the limit is the list's length, never a second
  number: an entry leaves when its shape is sorted into a cluster, and joins only visibly, in the change that
  adds it. The validator refuses an entry with no reason, a repeated shape, and a catalog that gives both
  `triage` and the bare `triageLimit` (still read from a catalog that gives the number alone, like the ledger's
  test fixtures). The sample is frozen, so the test also
  checks every id a rule names against its live source: `criteria` against `WCAG_CRITERIA`, `themes` against
  the scan's themes, `axeIssues` against `a11y/axe-baseline.json`, a reader rule's `checks` against the
  projects of `playwright.screenreader.config.ts`, and a check rule's `kinds` against the kinds the checks'
  code can emit. Renaming one of those fails the catalog's test until the catalog follows. On a live night
  the collector raises a `::warning` on its run for a row two clusters match and for a night with more
  triage shapes than the `triage` list holds, which is the sign to refresh the sample and sort the new shapes.
  A rule that exists only for rows an intended change retires (an outdated expectation, a golden recorded
  before the change) says so in its cluster's title and leaves in the change that next refreshes the sample:
  until then it would file a real miss on those steps under the old cause. A
  cluster is a root cause, not a bucket: add one when its findings would be fixed by one change (the
  overlay clones split the tree, the focus is not returned after Escape), name it by what is wrong, and
  put a screen reader's own behavior in a cluster that says so rather than in the queue. The axe baseline's
  issues are clusters here too (`axeIssues`), so the gating scan's known findings and the discovery run's
  records of the same rule land together.
- **The sample is a real night, deduplicated.** To refresh it after a check changes what it records, run the
  collector over the night's artifacts (`gh run download <run id> -n a11y-checks-evidence -n a11y-axe-results`,
  and the `screenreader-transcripts-<project>-<group>` artifacts of a reader nightly), read them with
  `readA11yArtifacts()` and keep one row per `findingShape()` (`source|check|kind|rule|cause|page|where`),
  the fields the matcher reads plus `theme`, `criteria`, `issue` and `severity`; say in `about` which runs it
  came from.
- **Locally, the collector is the dry run.** Download a night's artifacts into one directory per artifact,
  write the run's payload with `gh api repos/handsontable/handsontable/actions/runs/<id>`, and run
  `node .github/scripts/test-health-collect.mjs --run run.json --artifacts <dir> --ledger-dir <scratch>/test-health
  --template .github/test-health/index.template.html --catalog tests/a11y/issues.json`: it writes
  `a11y.json` and the page into the scratch directory and prints the night's counts and clusters. Never
  dispatch `test-health.yml` with a run id to try a change: that publishes to the live site.

## A11y: fix progress over time

The ledger's rows say what is open today. They count places, not issues, and they leave 90 days after their
last sighting, so they cannot say how the findings are dealt with: what is fixed, in what time, and what is
outstanding. The "Fix progress" block of the page says that, from `fixProgress()` in
`.github/scripts/lib/a11y-ledger.mjs`, and the ledger keeps a history for it.

- **A row is a finding at one place, and the fix task is the issue.** One defect shows as many rows (a page, a
  theme, an element each), so the table has one row per tracker, the task a cluster names, with the rows of
  every cluster that names it: open now, the most it had, resolved (resolutions less the findings that came
  back, so a finding resolved twice is one), first seen, and the night that cleared it. A cluster with
  several trackers counts in the row of each, because the catalog does not say which task owns which
  finding; the headline numbers count each finding once. When the tasks own different findings, split the
  cluster by its match rules.
- **Three kinds of rows stand apart from the fix tasks:** the defect clusters no tracker owns, so a missing
  tracker shows; the triage queue; and the clusters the catalog marks as not a defect, one row per class.
  The headline numbers leave the last kind out. `notDefect` is a kebab-case class on the cluster
  (`reader-behavior`, `tool-hidden-content`) and excludes `tracker`: a cluster is wholly a defect or wholly
  not. When only some of a cluster's findings are not a defect, split it by its match rules; a flag on part
  of a cluster would count the same row under a fix task and outside the fix count.
- **Open is counted twice: every open row, and the rows at the target level** (`countsAtTarget()`). The
  line is the check runs' own ("A11y: the verdict of a check run"): an advisory row (a result axe could not
  decide, a golden that moved) and a row that names no WCAG 2.2 A or AA criterion are for review, and a
  screen reader row, which carries no criterion by design, counts at its severity. Without the second count
  a task whose cluster holds mostly review rows reads as that much work to fix. A task is still cleared only
  when nothing of it is open.
- **The history outlives the rows.** `history` in `a11y.json` holds one entry per night: per cluster, the
  rows of the night's source that are open after it, new on it, resolved by it and back on it after having
  been resolved (`[open, new, resolved, back]`), for `A11Y_HISTORY_DAYS`. Past the size cap it goes last,
  after the resolved rows and the nights: it is the smallest part and the only one nothing can rebuild. An
  entry holds its own source's rows, so a cluster's total at a point in time is the latest entry of each
  source up to it.
- **An entry is counted from the rows after the merge, never kept as a running total.** A later attempt of
  a night recounts its entry, and the history resolves nothing a row does not: a target that was not
  measured leaves its findings open in both ("A row is resolved by evidence of absence" above).
- **The history is keyed by cluster and read with today's catalog.** The catalog names a cluster's
  trackers when the page is drawn, so a tracker written into the catalog later owns its cluster's whole
  past, with no migration. And a row the catalog moves to another cluster takes its counts along, in the
  entry of every night the row counted in (`rekeyHistory()`): a split, a rename and a triage shape sorted
  into a cluster would otherwise read as that many findings fixed in one cluster and new in another. A
  catalog change is never a fix.
- **A renamed cluster names its former ids.** A row moves only its own counts, and a resolved row leaves
  the ledger after 90 days, so a rename later than that would strand every older resolution, and the
  cluster's peak, under an id the catalog no longer has: listed as a cluster no tracker owns, and missing
  from the fix task it belongs to. So the cluster that takes over lists the old id in `formerIds`, and
  whatever an entry still counts under a former id, after the rows moved theirs, goes to that cluster. A
  former id is one no cluster uses any more, and one cluster names it: the validator refuses an id still
  in use and an id two clusters claim. Add `formerIds` in the change that renames a cluster. A split names
  the old id on the cluster that should keep the unattributable past, or leaves it unnamed.
- **A row keeps its latest return.** A row that comes back after being resolved keeps the resolution the
  sighting undid and when it came back (`lastResolvedAt`, `backAt`), because its other fields then say
  neither. The history of the nights in between is counted from the pair, so a moved row takes its
  resolution along with its return and the old cluster keeps no fix it did not make. One pair per row: an
  earlier return of the same row is gone, and a row that came back before it kept the pair reads as open
  since its first sighting.
- **An audit is the nights that complete within `A11Y_AUDIT_WINDOW_HOURS` of its first one, and a full
  audit holds a night of every source** (`a11yAudits()`). The ledger records nights, one per workflow run
  and source; an audit is one dispatch of each workflow, and its nights complete minutes to hours apart.
  Audits come at uneven gaps, and nothing assumes a rhythm. "Open then" is counted at the first full audit,
  and the chain to today names what came new since, because new coverage (a check, a scenario) adds
  findings that are not regressions.
- **A fix time is only as fine as the gap between audits, and the page says so.** A task is cleared by the
  first night after the last one that left a finding of it open, so a finding fixed the day after an audit
  reads as fixed at the next one. Never present the days as the time the fix took.
- **Only a night that measured a finding gone clears a task.** A finding nothing measures for the rows'
  retention leaves the ledger unresolved, and the task's open count then drops to zero with nothing fixed.
  The night it left on is no clearing night: the task reads as having no open finding and no clearing
  night on record, never as fixed after that many days.
- **The page names no task.** The page is public, and a tracker is code in the catalog, so no task id
  reaches what the page inlines (`fixView()`), in the fix progress table as in the cluster table. A fix
  task's row is named by its clusters, and the tasks that own the same clusters, whose rows would read
  alike, are one row that says how many tasks it stands for; the headline still counts tasks.
  `fixProgress()` itself returns the ids, for a reader that is not public. The page links only to a run's
  page, built from the run's number (`runPage`), never to a string from a night's data.
- **A version bump ships its migration.** `a11y.json` is version `A11Y_VERSION`; `migrateA11yLedger()` is
  the only reader of an older file and rebuilds what the new version adds from what the old one holds (the
  history, from the rows and nights). The collector migrates in memory on every collection and writes the
  file with the next recorded night, never by itself: a collection that records nothing must leave the
  published file byte-identical, because every push to `gh-pages` starts a Pages build. Test a migration
  on a cut of the published file (`.github/scripts/__tests__/fixtures/a11y-ledger-v1.json`), and dry-run
  it on the whole file: download `test-health/a11y.json` into a scratch `test-health/` directory, then run
  the collector over it with the payload of a run it does not record (a `Tests` pull request run) and an
  empty artifacts directory. It draws the page from the migrated document and leaves the file as it was.

## A11y: the weekly digest

The page says how the findings fared; nothing told anyone when that changed. `A11y digest`
(`.github/workflows/a11y-digest.yml`) posts it to Slack once a week: what improved, what declined, the triage
queue, what is outstanding per surface, and the page's headline numbers. The pure half is
`.github/scripts/lib/a11y-digest.mjs`, the CLI `.github/scripts/a11y-digest.mjs`; the CI mechanics are in
`.ai/CI.md`.

- **The digest compares two published states of the ledger:** `test-health/a11y.json` as it is now, and as
  it was at the last `gh-pages` commit before the window began. Two files, so a row is compared with itself
  by its key, and the digest needs no state of its own. No file that old is a first digest: it says where
  things stand. Either file may be of an older ledger version; the lib reads it through
  `migrateA11yLedger()`.
- **A scheduled digest's window begins where the previous one started,** never a fixed number of days ago:
  the earlier state is the last commit before the previous successful scheduled run started. The windows of
  two digests then meet, and a night that lands after one digest is in the next one's: a screen reader
  night can come hours late, and a scheduled run can start late too. A fixed "7 days ago" opens a gap
  whenever one Monday's run starts later than the last, and a night landing in it is in neither digest. A
  night that lands in the seconds between a run's start and its read is named twice, which is the safe
  side. A dispatch, and the first scheduled run, take `days`. The cron sits after the audit: later than the
  screen reader run's start plus its wait for an earlier run, its run time and its collection, which
  `a11y-digest.test.mjs` pins against every audit workflow that has a cron.
- **It names what it compared, and never assumes the audit ran.** The first line names the latest night of
  each workflow in both states, by run and date. A workflow with no new night was not audited in the window:
  it is named so, and its rows are left out of improved and declined, because nothing measured them. With no
  new night at all, the digest says no audit was collected, in place of lists of zeros that would read as a
  quiet week.
- **A new finding is a decline only when the earlier audit had measured its target and found nothing
  there.** The earlier state's latest night of each workflow keeps its coverage (`nightMeasured()`), and a
  finding on a target it had not measured (a workflow's first night, a new check, scenario or page, a target
  with a tooling problem then) is newly measured: a baseline, listed apart. Without this, the week a check
  lands reads as hundreds of regressions. Where the earlier state does not say what it measured, the
  finding counts as a decline, so nothing is hidden. An axe scan covers every page or none, so a page added
  to a scan reads as measured: its first findings count as new.
- **Improved is what the window resolved; declined is what is new or back.** A finding resolved and seen
  again within the window is open in both states and counts as neither. A fix task is cleared when it had
  an open finding then and has none now, and has findings again only through a finding that declined.
- **Both states are read under today's catalog** (`clusterOf()` on every row of both), so a cluster renamed
  or split between the two is the same cluster in both, and the task the catalog names today is the one the
  digest speaks of. Findings in clusters marked `notDefect` are counted apart, like on the page.
- **Every text that reaches Slack is escaped for it** (`slackText()`), a title is cut to `DIGEST_TITLE`, a
  list names `DIGEST_LISTED` clusters and sums up the rest, and a task is linked only with an https address
  (`trackerAddress()`). The workflow sends the message from a payload file, never through a YAML string.
- **The digest names the fix tasks; the page does not.** The message goes to the team's Slack, so it names
  each task by the id the catalog gives it and links it (`TRACKER_URL` in the workflow). The test-health
  page is public and names none ("A11y: fix progress over time").
- **No tracker token.** The digest links the fix tasks by the ids the catalog names. A task's status, owner
  and closed date are not read: CI holds no ClickUp secret, and none is to be added for this.
- **Locally:** `gh api -H 'Accept: application/vnd.github.raw'
  'repos/handsontable/handsontable/contents/test-health/a11y.json?ref=gh-pages' > after.json`, the same
  with an older commit's SHA for `before.json`, then `node .github/scripts/a11y-digest.mjs --before
  before.json --after after.json --catalog tests/a11y/issues.json` prints the message. To see a regression
  in it, merge one more night into a copy of `after.json` (`mergeA11yLedger()`), as
  `a11y-digest.test.mjs` does.

## A11y: the learning routine

The digest says what changed in the ledger; the learning routine asks what the change says about the code
merged that week, and writes the answer back into the accessibility skill. It is a script and a skill, and
nothing in the repository starts it: no workflow, no schedule, no key in CI. A scheduled agent or a person
runs `node .github/scripts/a11y-learn.mjs` after the weekly audit, then follows
`.claude/skills/handsontable-a11y-learn/SKILL.md`. The pure half is `.github/scripts/lib/a11y-learn.mjs`.

- **A run ends in one of three results:** a draft pull request, nothing attributable, or refused with the
  reasons. The script's first line says which (`result: packet`, `nothing-attributable` or `refused`), and
  a refused run exits 3 and writes no packet.
- **It refuses unless every audit source has a night in the last 24 hours with no problem recorded**
  (`refusalsOf()`). A missed audit teaches nothing, and a target that was not measured makes its findings
  new the next time it is. It also refuses when the previous audit's coverage or the commits between the
  two audited commits cannot be read: it never guesses. `--dry-run` reports all the same, and a dry-run
  packet never becomes a pull request.
- **The script sorts every new finding; the agent sorts only what is left.** New means first seen in the
  latest night of its source, or seen again there after it was resolved. A finding that comes back keeps
  its first night in the ledger, so the script reads its return (`backAt`, or the gap count of a row
  written before that field), sorts it like a new one, and the packet counts it apart: a pull request that
  brings a fixed defect back is what the routine is for. Dropped and counted: **newly measured** (the source's first audit, or a page,
  check, target, scenario or step the previous audit had not measured, or a re-keyed selector) and
  **inherited** (newly measured, and the same defect was already open on another page). Set aside and
  counted: what the catalog calls no defect, what awaits triage, and findings on code no pull request
  changed. The rest is **attributable**, grouped by cluster and page, and the agent sorts each group into a
  rule that existed and was broken, no rule, or not preventable.
- **What the previous audit measured comes from that night's own coverage,** which only the state
  published at the time keeps, so the script reads earlier commits of `test-health/a11y.json`. A scan keeps
  no page list, so a page is known when any check of that night named a target on it.
- **A finding is tied to code by rule, page and cause, never by its selector alone.** A new row whose twin
  (the same check, kind, rule, cause and target, another selector) was resolved the same night is a
  re-key: one class added to one element once made dozens of rows look new. An old defect on a new page is
  told by its rule, cause and element; for a screen reader row, which names a step, by its cluster.
- **A candidate is a pull request that touched the page's surface, not a verdict.** The surface is the
  folders and style partials of the plugins and editors that list the page in `tests/a11y/coverage.mjs`
  (`tests/screenreader/coverage.mjs` for a scenario; for a docs page the folder its guide's file is in,
  found by the slug the page is served at where the docs list names a folder that does not exist): the
  `page` tie.
  With none of those changed, it is the code every page shares: the `shared` tie, with every candidate
  listed. Another plugin's folder, a test, a type declaration and a generated manifest are no part of a
  surface. The website's code is in another repository, so its findings are never tied to a commit here.
  A group also names what changed in the range of what measures it (the page's fixture, the spec of every
  check its rows come from, a scenario and its goldens): a flag for the agent to read, never a drop.
- **No task id is in the packet.** A cluster is tracked or not, and a pull request title loses the ids it
  carries, because the routine's pull request text comes from the packet and the ClickUp integration
  attaches every id it finds. Anything shaped like an id counts, whatever its prefix, except a short list
  of names that are none (`UTF-8`, `ISO-8601`, `SHA-256`): a prefix nobody listed would be attached for
  good, and a name wrongly caught only costs a rewording.
- **The packet's page escapes every value it writes,** like every report here ("Every value a report
  writes is escaped for where it lands", above): a selector, a reason, a title and a path go through
  `escapeMarkdownText()`, and code font is a `<code>` element, never a backtick span. The values come from
  audits and commit subjects, and the page's lines reach a pull request body.
- **The routine's pull request may touch `.claude/skills/handsontable-a11y/` and the `defectClass` and
  `notDefect` fields of clusters that exist in `tests/a11y/issues.json`, nothing else.**
  `node .github/scripts/a11y-learn.mjs --guard` reads the whole change against `origin/develop`, untracked
  files included, and fails on any other path, a file that is not a plain file, any other catalog field, a
  `rules.json` that is added, deleted, not readable as JSON or has another `budget`, a task id other than
  the branch's in a commit message or the body, and a body that does not name a class that reached its
  second strike. A file the guard cannot read is a problem, never a pass.
- **A rule broken twice becomes a check.** A strike is a finding that broke a rule, recorded on the rule's
  class in `rules.json`. Two distinct pull requests or two audits among a class's strikes are the second
  strike: the pull request body then says which check the rule needs. The routine builds no check.
- **Adding a source or a place where code lives means teaching the surface map** (`SURFACES` and
  `surfaceMaps()` in the lib). A page whose code the map does not know reads as not on changed code, which
  the packet lists, so a gap shows as a group there and never as a wrong candidate.

Pinned by `.github/scripts/__tests__/a11y-learn.test.mjs`, over two cuts of the published ledger
(`fixtures/a11y-learn/`): the selection, the attribution, both drops, the refusals, the packet's text, the
guard on a scratch repository, and the script's three results.

## A11y: the audit and the proof runs

The audit is four workflows: `Screen reader nightly` (`.github/workflows/screenreader-nightly.yml`),
`A11y nightly` (`a11y-nightly.yml`), `Docs a11y` (`docs-a11y.yml`) and `Website a11y`
(`website-a11y.yml`). Each runs once a week on a schedule, on develop, and on `workflow_dispatch` from any
ref; the `pull_request` trigger of each still validates the file or proves a change to a scan. The rule:
the weekly schedule and a dispatch on develop with no inputs are the audit, a proof run on a branch is a
subset dispatch, and a subset on develop is refused. The schedule is there because the findings ledger
shows what each fix cleared, and when, only as finely as the audits are spaced. It is weekly because a
week is fine enough while the accessibility debt is being fixed, and a run every night would spend a
headed Windows and macOS runner per browser seven times as often. The schedule ends when the
accessibility debt epic closes. The tiers then decide the cadence: a pull request runs the axe scan
and the short suite (today's `test.yml`), a nightly runs a semi-lite set chosen then, and a release candidate and a stable
release run the full set. The names stay: the ledger, the Slack text and this file know the two product
workflows as nightlies. The CI mechanics are in `.ai/CI.md`; this section is the procedure.

- **The weekly audit starts itself: early on Monday, UTC, the screen reader run first.** The four crons
  are five minutes apart, in the order above, so the four read one develop commit: a schedule runs on the
  default branch's latest commit, and nothing merges at the weekend. The hour is early Monday so that no
  proof run is likely to be in flight and the screen reader lanes are free again before the working day.
  The minutes are off the hour, where GitHub delays scheduled runs and may drop them. A scheduled run has
  no inputs, so every job reads it as a dispatch on develop with no inputs: the `check-inputs` guard
  passes, every lane and check runs, the check runs count as an audit (`countingScope()`), and the
  `workflow_run` chain collects the run into the ledger with no dispatch (`isA11yRun()`). A cron fires
  from the default branch only, so no run from a branch can prove a change to the schedule:
  `.github/scripts/__tests__/a11y-audit-schedule.test.mjs` is the proof. It pins the crons and their
  order, runs the guard with each workflow's own command line as a schedule fills it, and holds a table
  of what every expression that reads `inputs` gives on a schedule. A new expression joins the table, and
  a string forwarded to a called workflow carries `|| ''`, so the callee gets a string on every event.
- **The scheduled screen reader run waits for the lanes; a dispatch never does.** One screen reader run
  at a time, on any refs: two share the organization's five macOS slots and slow every VoiceOver step, and
  the transcripts carry the timings. A person checks for a run in flight before a dispatch; a cron cannot
  see a proof run on a branch. So on the schedule the `check-inputs` job waits before the build
  (`scripts/screenreader-wait.mjs`, `lib/screenreader-queue.mjs`) for every earlier run of the workflow
  that has not completed, under a bound longer than a full run. At the bound it fails instead of starting
  a second run, and Slack hears of it. Re-run the failed job once the lanes are free: it starts the audit
  on the commit the schedule read, and the ledger records the later attempt. The run waits for earlier
  runs only. A later run on develop is queued behind it by the concurrency group, so waiting for it would
  be waiting for itself, and a later run on a branch is its dispatcher's to hold back. A concurrency
  group shared by every ref is not the answer: GitHub keeps one pending run per group and cancels the
  others, so a third dispatch would drop the waiting audit. The other three workflows have no such limit
  and wait for nothing.
- **A red scheduled audit means something changed.** Each run ends on its `verdict` job, red on a finding
  the findings ledger, as the audit before left it, does not hold as open (a new finding or a regression)
  and on a run that did not measure; known debt and a flapping return are a warning at most, and a run with nothing else ends green
  ("A11y: the verdict of a check run"), on the schedule as on a dispatch. Slack hears only of a nightly that
  never reached its lanes or checks (a failed build, a refused input, a wait that ran out), and the site
  workflows post to no channel. GitHub's own email for a failed scheduled run goes to whoever last changed the
  cron line, and no workflow setting stops it: open the red check runs, whose ledger section lists what is new
  since the audit before, before treating one as a broken build.
- **An audit between two schedules is a dispatch on develop with no inputs, and only on develop.** Dispatch the screen reader
  workflow, then the checks (`gh workflow run screenreader-nightly.yml --ref develop`, then
  `gh workflow run a11y-nightly.yml --ref develop`), and the docs site scan when the audit covers the docs
  (`gh workflow run docs-a11y.yml --ref develop`, with no `base-url` and no `checks`, so the ledger records it
  and it runs the docs site checks beside the scan; "A11y: the docs site scan" and "A11y: the site checks beyond
  axe") and the website scan when it covers the website (`gh workflow run website-a11y.yml --ref develop`, the
  same way), wait for all, then dispatch `test-health.yml` with
  each run id in the order the runs completed (`gh workflow run test-health.yml -f run-id=<id>`). The
  `workflow_run` chain collects a scheduled run and a develop dispatch on its own; the dispatch is the backfill, and it is
  idempotent (a night collected twice changes nothing, "Nights are read once per attempt, in order"
  above). It publishes to the live site, which is why no run from a branch goes through it, and why a
  branch's proof run is never an audit. The audit takes no input: each nightly starts with a
  `check-inputs` job (`scripts/a11y-dispatch-inputs.mjs`) that refuses `suite=pull-request`, `checks`,
  `projects` and `groups` on develop before the build (`Docs a11y` and `Website a11y` refuse their own `checks` the same way), because the test-health page draws the latest
  night of each source and its trends from per-night counts, so a subset night would show the checks or
  lanes it skipped as gone and draw a drop to zero in every cluster. The weekly schedule keeps the
  evidence the conformance report cites inside the `a11y-checks-evidence` artifact's 30 days. Once the
  schedule ends, nothing does: dispatch the audit before a release candidate and at least every 30 days,
  or the report cites an expired artifact. Never dispatch two screen reader runs at once, on any refs: two share the
  organization's five macOS slots and slow every VoiceOver step, and the transcripts carry the timings.
  Check for one in flight first, the weekly audit included: it holds the lanes early on Monday, longer when it waited.
- **A proof run on a branch dispatches the subset that changed.** `gh workflow run a11y-nightly.yml
  --ref <branch> -f checks=<id>[,<id>]` runs the named checks beyond axe (the `checks` input; the job
  summary names the subset, the check runs keep their `A11y / <check> report` names, and the `verdict`
  job expects those check runs only). `gh workflow run screenreader-nightly.yml --ref <branch>
  -f projects=<project>[,<project>] -f groups=<group>[,<group>]` runs the named reader projects
  (`nvda-chromium`, `nvda-firefox`, `vo-webkit`, `vo-chromium`) and scenario groups (`keyboard`,
  `reading`, `menus`, `editors`, `selection`, `structure`, `status`, `formulas`): a lane job none of whose projects is named skips itself,
  its matrix drops the other browser and the groups not named, the check runs keep their
  `Screen reader / <project> <group> report` names, and the `verdict` job expects the named lanes only.
  An entry is a whole name, comma-separated, no spaces: the lane matches it as `,<name>,`, which cannot
  trim, so `check-inputs` refuses a space or a typo before the build (`namedSubset()` in
  `lib/a11y-subset.mjs`, the one reader of every subset input: the config, the report script, the guard
  and the verdict), where a lane skipped on one side and expected on the other would end red for the
  wrong reason after a macOS runner was spent. `gh workflow run docs-a11y.yml --ref <branch> -f checks=<id>[,<id>]`
  runs the named docs site checks beside the scan the same way. A subset's evidence keeps 7 days, since it cites nothing,
  and a proof run on a branch is not a night at all: `isA11yRun()` takes develop only.

## Screen readers: the NVDA and VoiceOver lanes

`screenreader/screenreader.spec.ts` drives a real screen reader through Guidepup
(`@guidepup/playwright` and `@guidepup/guidepup`, MIT, devDependencies of this package only; the
`@guidepup/setup` CLI, pinned at 0.29.3, runs through `npx -y` and is never installed, because its
optional recording helper depends on a GPL-licensed ffmpeg build, which the dependency rule keeps out
of the lockfile) over the scenarios of `screenreader/scenarios/`, one Playwright project per screen
reader and browser (`playwright.screenreader.config.ts`: `nvda-chromium`, `nvda-firefox`, `vo-webkit`,
`vo-chromium`). It writes a transcript per scenario, and `scripts/screenreader-report.mjs` turns the
transcripts into the job summary, the evidence document and the `Screen reader / <project> <group> report`
check run. CI runs it on its own workflow, the `Screen reader nightly`
(`.github/workflows/screenreader-nightly.yml` calling `screenreader.yml`: NVDA on `windows-2025` and
VoiceOver on `macos-26`, one job per screen reader, browser and scenario group; once a week on a
schedule and on a dispatch, "A11y: the audit and the proof runs" above), never in the
pull-request Tests pipeline. It is the evidence a future version of the Accessibility
Conformance Report can cite for what a cell, a header, a state and a status message announce (WCAG 1.3.1,
4.1.2, 4.1.3): the axe scan reads the accessibility tree, this lane reads what a screen reader makes of
it. No verdict of the current report comes from it, which is why the report page lists only the audited
screen readers (`docs/AGENTS.md` 2.20).

- **Report-only, and the rule is one constant.** `SCREENREADER_MODE` in `lib/screenreader-transcript.mjs`
  is `report`: a missing token group or a golden difference is a row in the summary, a line in the
  transcript and an annotation on the step's line in the scenario file, and the test passes. The check
  run follows the severity rule ("A11y: the verdict of a check run"): red on a step missing a serious or
  critical group (serious unless the step declares the group's severity), a warning on a moderate or
  minor one, and a golden difference is advisory. The job carries `continue-on-error`, so a red job never
  stops another lane; the nightly's `verdict` job then fails the run on any red check run. What
  fails a test is tooling only: a fixture that does not load, a constructor throw, a step whose `after`
  state never comes, a screen reader that does not start. The flip to `gate` (a missing token group
  fails the test; a golden difference stays advisory) changes the constant, the pinned tooling test
  and this section together, after the nightly has shown the token groups report what changed and
  nothing else.
- **A scenario is data, not code**: `screenreader/scenarios/<surface>.scenario.json`, one file per
  surface. The header: `id`, `surface`, `criteria` (the WCAG 2.2 criteria the scenario evidences, which
  the evidence records carry so the report generator can cite a step), exactly one of `page` (a page of
  `a11y/pages.mjs`, whose fixture, query and root container it opens: reuse the catalog; for a page with a
  `licensePreset` the spec adds the preset's tiers and key, which `scenarioUrl()` refuses to leave out
  because the grid would open without its key) or `fixture` (a
  file under `fixtures/demo/`, for a grid the catalog does not hold, as `grid-core`'s, with the catalog pages
  it stands for as `catalogPages`, the pages `screenreader/coverage.mjs` lists it under), a `state` when the
  page has one in the catalog (the runner opens the page at rest and never sets up its state or its
  `device`, so a scenario on a page in the `editor` or a menu state reaches it with its own steps and names
  it, and a page with a `device` is refused), an optional `query` (appended after the page's; a `theme=` or
  `bundle=` in it takes the project's place, and any other key the page's query sets is refused, because
  a fixture reads the first value of a repeated parameter), `start` (`grid`, the default: the reader enters
  the page's first item, the grid; `page`: the reader stays at the top of the page and the steps reach the
  grid as a user arriving does), a `setup` and ordered `steps`. The setup sets the scene before the reader
  settles: `selectCell`, `press` and `type`, plus `updateSettings` (an object, to give a catalog page the
  shape a scenario needs: frozen panes, a navigation mode, `maxRows` to keep a traversal short),
  `spreadsheetData` (`[rows, columns]`, loaded through `loadData()` as `A1`-style values, for a grid
  larger than its viewport),
  `sentinels` (`true`: a button named `Before the grid` before the root container and one named `After
  the grid` after it, so a Tab out of the grid lands on the page instead of leaving the document, as the
  keyboard walker brackets a grid), `focus` (a selector) and `call` (a host event, below). A step has an
  `id`, exactly one primitive as its `action`, its `expect` token groups, an optional `severity` per group
  (keyed by the group's first synonym; a group without one is serious, "A11y: the verdict of a check
  run"), an optional `after` (`{ "visible": "<selector>" }` or
  `{ "hidden": … }`, awaited inside the capture so the state's announcement is in it, and a red test when
  it never comes), an optional `unsupported` and a `note`. A **variant** (`variantOf`) is its base's steps
  on another theme, query or setup: it sets only `id`, `surface`, `query`, `setup`, `criteria` and `group`
  (besides `schema` and `variantOf`), so the steps stay one copy (`grid-core-horizon` is `grid-core` on
  `theme=horizon`). A variant of a base that does not validate is told so. The schema is `lib/screenreader-scenario.mjs`, and
  `lib/__tests__/screenreader-scenarios.test.mjs` (root `test:tooling`) validates every committed file,
  so a mistake fails on the pull request and not inside a Windows or macOS job. That includes every
  `press` value, checked against Playwright's key names (`PRESS_PATTERN`: an optional chord of `Shift`,
  `Control`, `Alt`, `Meta` or `ControlOrMeta` joined by `+`, then a named key such as `ArrowRight`,
  `F10` or `KeyA`, or one printable character), so a misspelled `ArrowRigth` is refused there.
- **Five primitives, and what differs per lane is only how a reader drives its own.** The page drives
  `press` (a key or chord), `type` (text into the focused element, an open editor) and `selectCell`
  (`[row, col]`, the API selection a host makes) identically on every lane: `page.keyboard.press()`, so
  the screen reader sees the page react and never the keystroke. The reader drives `read` (`next`,
  `previous`, `in`, `out`: the reading mode a user moves through a page with) and `activate` (the
  reader's activate gesture), each its way, and `LANE_PRIMITIVES` says which it can: NVDA reads with its
  browse-mode Down and Up Arrow and activates with Enter in browse mode; VoiceOver reads with VO-Right and
  VO-Left, enters and leaves an item with VO-Shift-Down and VO-Shift-Up (interacting), and activates with
  VO-Space. A reader command runs through Guidepup with its own capture and its phrase is read from the
  log, never inside `screenReader.capture()`, whose action holds Guidepup's queue (a nested command waits
  for itself forever). The iOS and TalkBack readers will drive the same field (`moveForward`, next item,
  double tap) when their lanes exist; the scenarios do not change for them.
- **`call` is a host event, for a status message no key causes.** `["name", ...args]` calls a function
  the fixture puts on `window` (`["resolveRequest", 0, "New A"]`: the server answers a pending request),
  because a status message (WCAG 4.1.3) often follows something the user did not do, such as a fetch
  that lands or a value that resolves, and no key reaches it. It is a page action like `press`: every
  lane drives it, NVDA in focus mode, and the reader's phrase around it is captured. The name is an
  identifier (`CALL_NAME_PATTERN`), never a path such as `htServer.release`, so a scenario calls only what
  the fixture exposes for it (a fixture adds a top-level wrapper when the function sits on an object). The
  arguments are JSON values, and a function the page lacks fails the test instead of passing as a silent
  step. It runs in the setup (start a request before the reader settles) and in a step, whose note says
  which host event it stands for. The step's token groups are what a reader should announce for the change,
  so silence after it is a finding, not a pass by default.
- **A primitive a lane cannot drive is declared, never skipped silently.** NVDA has no interaction level:
  browse mode reads into a table without entering it, so `read in` and `read out` mean nothing to it. A
  step whose primitive a lane cannot drive carries `unsupported: { "<lane>": "<reason>" }` (`nvda`,
  `voiceover`), and the validator refuses the step without it. The runner skips the step on that lane and
  lists it in the transcript's `unsupported`, the report shows it in its scenario's table and in a "Not
  driven on this lane" table by primitive, the step's evidence record says `unsupported` with the reason,
  and that lane's golden holds the steps it ran. A lane may also declare a primitive it drives in general
  unsupported for a reason of its own (a key it takes from the page), with the reason saying so. What a
  lane does not drive is debt the matrix states: `laneUnsupported()` lists it, and the data file's matrix
  carries it (below).
- **A reading traversal is judged as a whole.** A scenario with a `traversal` (`from` and `to`, step ids,
  and `items`) asks that each item be announced exactly once across those steps, in the listed order
  (`matchTraversal()` in `lib/screenreader-transcript.mjs`, matched as a token is, a digits-only item
  never inside a position phrase). `from` and `to` are steps every lane runs: a lane skips an
  `unsupported` step, and the window would widen to the start or the end of the run. An item read twice is what the check exists for: a frozen pane's
  overlay clone read as a second copy of its cells. An item never read is content the reading mode
  skipped, one read before an item listed ahead of it is out of order. List the cell values, which are
  unique, not the headers, which a reader repeats as context on every cell. Give the read steps room to
  reach past the grid, or a copy the clones add after the master table never shows. The verdict is judged
  on a complete run only, is in the transcript and the report, and a traversal that is off is a serious
  finding (`traversal-off`, at `where` `traversal` in the findings ledger), a warning at most on a change
  run while its cluster has a tracker.
- **Every step is an evidence record.** `scripts/screenreader-report.mjs` writes
  `test-results/screenreader/evidence/screen-reader.json` (`lib/screenreader-evidence.mjs`), the
  transcripts artifact uploads it, and it is in the shared shape of the accessibility checks
  (`mergeEvidence()`, validated by `validateEvidence()` with the lane's own registry, never a check of
  `EVIDENCE_CHECKS`, which the a11y checks config turns into projects): one target per scenario (its page,
  its theme, the scenario as the variant), the criteria it evaluated, a finding per step missing a token
  group (`announcement-missing-fact`) and per traversal item read twice, never or out of order, plus the
  run's project, lane and group (`null` for a run of every scenario) and a record per step (`records`:
  scenario, step, lane, project, page, theme, criteria, action, and the verdict `pass`, `missing-fact`,
  `recorded` for a step that asserts nothing, `unsupported` or `not-run`), with each scenario's records in a
  detail file beside it. The findings are `advisory` while the lane is report-only: a missing group is the
  grid's defect or the reader's own behavior, and the step's note says which. A run that stopped is a
  problem of its target, which then evaluates no criterion; an unsupported step is neither, because the
  lane ran every step it can drive, and it stays `unsupported` in a scenario that left no transcript. A
  transcript a retry wrote (`attempt` above 0) flags its target `flaky`, as a check's test that measured
  only on a retry is.
- **Two assertion tiers.** The **required tokens** are each step's `expect`: synonym groups
  (`[["34"], ["age"], ["row 2"], ["column 3"]]`), each group satisfied by any one synonym found as a
  whole phrase in the normalized announcement, all groups required. A synonym of digits alone (`"34"`)
  is a value, never a position: it matches a standalone number that no `row `, `column `, `col `,
  `level ` or `of ` precedes and no ` of ` follows, so a group that means a position spells it out
  (`"row 1"`). A `.` or `,` between two digits stays in the number, so `34` never matches `34.5`. The
  rule has two limits: a negative number loses its sign (`-34` matches `34`), and a number right after
  `of` is read as a set position and never matches (`total of 34`). Ask for facts (the cell text, a
  position or a header, a role or a state), never for wording, so the same groups hold on every screen
  reader. **One fact per group**: the synonyms of a group are the ways to say that one fact (`"level 1"`
  or `"1 of 2"`, `"edit"` or `"multi line"`), never two facts, because a group passes on any one of
  them: `["row 1", "column 2"]` passed on a header NVDA placed in row 7. This tier is what gates later.
  A group widens only when a screen reader says the same fact in other words, and the step's note says
  so: VoiceOver calls the text editor a `text entry area`, which joined the editable-role group of
  `open-editor`. The **goldens** (`screenreader/goldens/<project>/<scenario>.json`) are the exact
  normalized announcement per step, advisory only: a wording change in NVDA, the browser or the core shows as a
  golden difference in the summary, and the fix is to re-record once the new wording is right. The
  normalizer (`normalizeAnnouncement()`) lowercases, folds Unicode, drops punctuation, collapses
  whitespace and removes the screen reader's own chatter (`CHATTER`: the mode switch, `clickable`).
- **Recording goldens is a CI job, because nobody has NVDA on a Mac or a VoiceOver set up for
  automation on their own.** Dispatch the nightly from the branch with the `update-goldens` input
  (`gh workflow run screenreader-nightly.yml --ref <branch> -f update-goldens=true`): the run records
  every project's goldens on its runner (`HOT_SR_UPDATE_GOLDENS=1`, or Playwright's
  `--update-snapshots` through `npm run test:screenreader:update-goldens`) and uploads them as
  `screenreader-goldens-<project>-<group>`, each holding only the goldens its job recorded (the spec writes a
  copy to `test-results/screenreader/goldens/`), so every artifact extracts into one tree with nothing
  overwritten; download, commit under `screenreader/goldens/<project>/`, done.
  The dispatch runs every job unless `projects` and `groups` name the ones to record
  (`-f projects=vo-webkit -f groups=menus`), so with no subset it records the NVDA goldens too: commit
  only the projects the change is about. A run with `update-goldens` compares nothing and reports `recorded`. A golden pins the wording
  as recorded, a finding included: a step NVDA stays silent on is an empty string in it, and a wrong
  row is the wrong row. The scenario's `note` says which steps record a finding (`Finding: …`), so a
  golden difference on such a step can be the fix; re-record the golden when the finding is fixed.
  `lib/__tests__/screenreader-goldens.test.mjs` (root `test:tooling`) reads every committed golden: it
  parses, has `schema` 1, names its file as its scenario and its directory as its project (a project of
  the config, never `dom-echo-chromium`; an `nvda-*` golden was recorded by NVDA, a `vo-*` golden by
  VoiceOver on macOS), lists the
  scenario's step ids in order, and holds each step as a normalized string (what the update mode
  writes; a hand-edited raw text would differ on every run). A step renamed, added, removed or moved
  therefore fails that test until the golden is re-recorded. The same test fails a screen reader project
  of the config without a golden for every scenario, so a new scenario or a new project lands with its
  goldens. A step id starts with a letter, because `JSON.parse` moves an integer-like key (`"2"`) ahead
  of the others.
- **Where the transcripts go.** `test-results/screenreader/transcripts/<project>--<scenario>.json`
  (the steps with the spoken text, the normalized text, the token verdict, the golden verdict and the
  timing, plus what the screen reader said while entering the page and after the setup, `entering` and
  `setupSpeech`) and `.log` beside it, readable
  without a tool; `summary.md` next to them. A scenario that throws still leaves its transcript: the
  steps captured so far plus `incomplete` (the step it stopped at and the error; the step is `setup`
  when it stopped before the first step, in the page load, the reader's entry, the setup actions or
  the mode pin), no golden comparison (`golden.status` is `incomplete`, and the update mode records
  nothing from it), and the test stays red; the report reads it as a tooling problem ("scenario <id>
  stopped at step <step>") and still shows the captured steps. Each attempt deletes the scenario's
  transcript before it starts, so a retry never leaves the previous attempt's file behind. CI uploads
  the directory as `screenreader-transcripts-<project>-<group>` and the Playwright report as
  `screenreader-playwright-report-<project>-<group>`, both outside the `playwright-report-*` glob the
  flake ledger reads, and the config has no JSON reporter, so nothing here becomes a flake record.
- **The NVDA reader enters the page the way a user does, and its mode follows the primitive.** The NVDA
  reader calls `navigateToWebContent()` (the browser window focused, the reader at the top of the
  document, in browse mode); NVDA has no interaction level, so `start` changes nothing for it. A page
  action (`press`, `type`, `selectCell`) runs in focus mode, where a grid user works, and a reading
  command (`read`, `activate`) in browse mode. Before each primitive the reader reads the mode NVDA last
  named (a mode switch is spoken, not played, through the `virtualBuffers.passThroughAudioIndication`
  setting the start options turn off) from every phrase it heard, the last mode phrase winning, inside
  one phrase too, and toggles (NVDA+Space) once or twice until it is the mode the primitive needs: NVDA
  switches to focus mode on its own when the focus lands on a gridcell, and Guidepup logs only what a
  command captured, so the toggle round trip is what keeps every step in the right mode whatever NVDA
  did. Read the mode from the raw phrases, never the normalized ones: the normalizer strips the mode
  phrases as chatter. What a switch says is the step's `preparing`, never its announcement. A switch that
  names no mode still flipped it, so the reader counts from the last mode NVDA named
  (`ensureNvdaMode()` in `lib/screenreader-nvda.mjs`): it keeps switching for a named mode while two
  switches are left, then accepts the mode it infers and says so in `preparing`, and switches that end
  in the other mode stop the run as tooling. Assuming the mode it asked for once sent a read's Down Arrow
  to the page in focus mode, and the traversal started on a cell. Switches that name no mode while NVDA
  has named none in the run mean NVDA is outside the page's document (the browser's toolbar, or the
  Windows Start menu, its words then in `entering`), where nothing is spoken, so the reader throws and
  the retry starts over with a fresh browser and NVDA; a silent transcript is never a reading, so never
  record a golden from one. Guidepup's entry clicks the middle of `<body>` and then presses a real Tab: a
  click that selects a cell of the last column sends that Tab out of the grid and, with nothing focusable
  after it, out of the page. So the reader keeps the cells transparent to the pointer while Guidepup
  enters (`ENTRY_POINTER_GUARD`), and the click lands on the table or the grid's holder whatever the
  page's width. Never drop the guard, and keep any new NVDA entry from clicking a cell. The focus
  highlighter is off in the same settings. After the setup the log is cleared, and every page action is
  `screenReader.capture(() => …, { capture: true })`, which waits a second of silence after the last
  phrase, as a reading command's own capture does. A step whose capture is empty is listened to once more for another
  silence window, so a phrase NVDA speaks late (Shift+F10 on Firefox) usually lands on its own step.
  Guidepup discards speech that arrives while it stops the previous utterance, so the second listen
  reduces late phrases in the next step, it does not remove them. A step therefore costs a second and
  more, and a scenario is minutes: its test timeout is the config's five minutes or its budget, whichever
  is longer (below), with two retries, Guidepup's own mitigations. The run step's `timeout-minutes` is
  40, which a group's budgets plus one retry of its largest must fit (the workflow test sums them per
  group), every step that downloads (the setup CLI, the browser, the screen reader) has its own, and each
  job's timeout sits above the sum of its steps' (60 for NVDA, 70 for VoiceOver): a step timeout is a step failure, so the transcripts, the
  summary and the check run still come, where a job timeout cancels them. The workflow test pins that
  rule for both jobs.
- **The VoiceOver reader enters the grid before the focus does.** `enter()` calls Guidepup's
  `navigateToWebContent()` (the browser activated by its bundle id, "web content" picked in VoiceOver's
  item chooser and interacted with, the cursor on the page's first item) and then, for a scenario that
  starts on the grid, `interact()` (VO-Shift-Down) on that first item, the grid, the way a VoiceOver user
  enters a table. A scenario with `start: page` interacts with nothing: its first item may be the page's
  toolbar, and its steps reach the grid as the user does (`read next`, then `read in`). The setup then puts
  the focus on a cell, and VoiceOver's cursor follows the keyboard focus from there on; keys still go
  to the page through Playwright, so VoiceOver hears the page react, never the keystroke. The order is
  the rule: an `interact()` after the setup, with the focus already on a cell, took VoiceOver into the
  cell's text, and on Chromium it then announced no cell move at all (only the editor and an API
  reselection, 2 of 20 steps). A run with
  no `interact()` read the same as the run with it, step for step, on both browsers, because the
  announcements come from the focus. After the last step of a complete run, `leave()` stops interacting
  (VO-Shift-Up). The transcript is written by then, so a failure there is a `warning` annotation in the
  Playwright report and a line in the log, never a red test: a retry would rerun the scenario for minutes
  and overwrite the complete transcript. VoiceOver starts with two preferences off, merged into the bundle
  `install voiceover` installs: usage hints ("You are currently on a cell, inside of a table…" a
  second after every move, about VoiceOver and not the grid, which doubled each step's time), and the
  mouse pointer following VoiceOver's cursor. With the pointer following, an opened context menu put
  the pointer in the menu's middle, the hover selected the item under it, and every ArrowDown after
  that started from `Remove column`; a keyboard user's pointer stays put.
- **VoiceOver keeps its last phrase, so every VoiceOver step starts from a step boundary.** Guidepup's
  VoiceOver capture polls `content of last phrase` until it holds still (1.25 s), and takes a phrase
  that has not changed for about 600 ms as new: a step VoiceOver says nothing on would read as the
  previous step's phrase. Before each capture the reader has VoiceOver speak `Step boundary`
  (AppleScript `output`) and waits until it is the last phrase; `stripStepBoundary()` in
  `lib/screenreader-voiceover.mjs` removes it from what the capture read, so a silent step is an empty
  string, as on NVDA, and the boundary never reaches a transcript. A boundary that never reads back
  fails the run as tooling, because silence would then be indistinguishable from a repeat. A step that
  captured only the boundary is listened to once more, like NVDA's. A step costs about 4 s on
  VoiceOver (grid-core about 140 s on either browser, nested-rows 35 to 45 s).
- **The first step starts only after the reader announced the setup's result.** A setup that moves the
  focus by script (`selectCell`, `focus`) makes the reader announce the element the focus landed on,
  seconds later, and a key pressed while that announcement is pending is not read: VoiceOver said
  nothing for a Tab pressed about half a second after a setup's `selectCell`, its cursor stayed on the
  cell, and the scenario's first step was silent. So the setup is a captured step of its own
  (`settleSetup()` in `lib/screenreader-settle.mjs`). The reader marks its step boundary before the
  setup (`beforeSetup()`), the runner reads from the page whether the setup changed
  `document.activeElement` or the grid's selection, and when it did the reader listens (`listen()`: one
  Guidepup capture with no action, which returns once the last phrase changed and held still for the
  window a step's capture uses) until it hears something, two windows at most (`SETUP_LISTENS`: a
  step's capture and its second listen). Only then does `ready()` mark the first step's boundary, so no
  boundary is spoken between the setup and its announcement, and the first capture starts from
  silence. A reader that stays silent costs what a silent step costs and never fails the run. The
  transcript records the wait as `setupSpeech` (`spoken`, `durationMs`, `settled`; `settled: false`
  when no announcement came), a header line of the `.log` and a line of the scenario's section in the
  summary. It is not a step: no golden, token group, traversal or evidence record reads it. It is
  absent for a scenario without a setup, for a setup that moved neither the focus nor the selection
  (no wait), and on NVDA: Guidepup hears NVDA only inside a capture, and each capture first stops the
  speech in progress and waits for quiet, so a listen after the setup would cancel the announcement it
  is there to hear. The echo lane echoes the focused element there, which proves the field and
  nothing else. The wait covers the end of the setup only: a `press` inside a setup, after an action
  that moved the focus, is still pressed at once.
- **The VoiceOver job is macOS: `macos-26`, `setup --ci --macos-record`, two jobs at most.**
  `npx -y @guidepup/setup@0.29.3 setup --ci --macos-record` writes the automation permissions into the
  TCC database, enables VoiceOver's AppleScript control and turns on Do Not Disturb, and screen-records
  itself into `tests/recordings/`, uploaded as `screenreader-recordings-vo-<browser>-<group>` red or green;
  `install voiceover` fetches Guidepup's VoiceOver preferences bundle for the runner's macOS. `vo-webkit`
  is Playwright's own WebKit build (Playwright.app) with the Desktop Safari descriptor, not Safari.app;
  `vo-chromium` is Chrome for Testing. The job carries `max-parallel: 2`, because the organization runs
  at most five macOS jobs at once, step timeouts of 12 minutes on the setup, 5 on each install and 25
  on the run, and a 55-minute job backstop above their sum. A job is about 5 to 6 minutes, 4 to 5 of them the run.
- **The VoiceOver setup recovers on the same runner.** The CLI turns on Do Not Disturb by driving the
  Control Center UI through AppleScript, and about one job in a hundred fails there ("Failed to enable
  Do not disturb mode") once the CLI's own five tries are spent, about 3.5 minutes; the first develop
  nightly lost its Chromium transcripts that way. The step therefore runs `setup --ci` once more after
  relaunching Control Center (`killall ControlCenter`; launchd restarts it), and then `setup` without
  `--ci`, which grants the same automation permissions without Do Not Disturb, so the night still
  records a transcript; a workflow warning says each fallback ran, and the last one that a notification
  could be spoken into a transcript. Every attempt is screen-recorded. No attempt is cut short: a good
  setup takes 32 to 42 s, the CLI bounds a failing one itself, and killing it mid-run could leave
  osascript and the recorder running. A setup still red after all three is the runner: re-run that job
  from its page. Slack never hears of it (the job carries `continue-on-error`); Slack hears only of a
  nightly whose build never reached the lanes. The workflow test pins the three attempts.
- **A project's scenarios split into groups that each fit the run step.** Guidepup runs one scenario
  at a time per machine, so a project's run grows with every scenario: a step costs about a second and a
  half on NVDA and four to five seconds on VoiceOver, a silent one on VoiceOver about thirteen. Each
  scenario names its `group` (`SCENARIO_GROUPS` in `lib/screenreader-scenario.mjs`: `keyboard` for what
  a keyboard user does in the grid itself, `reading` for the reading-mode traversals, `menus` for the
  menus and the filters inside them, the comment editor, the column summary row and the links autoLink
  draws, `editors` for the cell editors, `selection` for row selection, the checkbox cell and the
  check all header (the `editors` group filled the NVDA run step's 40 minutes), `structure` for nested and collapsible headers, merged cells and the freeze bars,
  `status` for the status messages and the bars around the grid: pagination, the sheets bar, a dialog, a
  notification, the loading and empty data overlays, and a value that resolves later, `formulas` for the
  formula bar, its suggestions and function help, the formula builder, and a cell that shows a formula's result; the formula builder moved there from `editors` when that group outgrew the run step), each group is a
  matrix entry of both jobs in `.github/workflows/screenreader.yml` with its own job, `HOT_SR_GROUP`,
  artifacts (`screenreader-transcripts-<project>-<group>`, `screenreader-goldens-<project>-<group>`) and
  check run (`Screen reader / <project> <group> report`), and a run without `HOT_SR_GROUP` (a local one)
  runs every group. When a group's budgets plus one retry of its largest no longer fit the 40-minute run
  step (the workflow test sums them), split it: a new group joins the
  list and both `group:` matrix lines together (the workflow test reads the list), and the scenarios move
  in the same change. A scenario's budget is 60 s plus 12 s per step, and 12 s more when it has a setup,
  for the wait above (`scenarioBudgetMs()` in `lib/screenreader-scenario.mjs`), and its test timeout the config's five minutes or that budget,
  whichever is longer (`scenarioTimeout()` in the spec): a busy macOS runner made every VoiceOver step
  1.7 to 2 times as slow, and a fixed budget then times out a long traversal that is healthy on a quiet
  one. Size a traversal's reads to what the readers need all the same, because each read past the end
  costs a step on every lane. Bound a slow step with a step timeout, never a job timeout (below).
- **A screen reader is one per machine, so the lane is serial and headed.** `withGuidepup()` pins one
  worker, no parallelism and `headless: false` on every project; the matrix gives each browser its own
  job. The spec adds no serial mode on top: it would skip every scenario after a red one and re-run the
  passed ones on a retry. Two things follow. Each Guidepup lane is its own job (`nvda`, `voiceover`),
  never a second project in the same job. And the reader is behind the spec's `Reader` interface
  (`enter`, `ready`, `capture`, and the optional `beforeSetup`, `listen` and `leave`), so a lane adds its reader and leaves the
  scenarios alone: the scenarios, the token groups and the report are shared, and only the goldens are
  per project.
- **`HOT_SR_LANE=dom-echo` proves the runner without a screen reader.** On any platform,
  `HOT_SR_LANE=dom-echo npm run test:screenreader` runs every scenario in headless Chromium against a
  reader that echoes the focused element's accessible name, role (in the words a screen reader speaks:
  `column header`, `menu item`, `edit`), grid position and states two frames after the action. Its
  `read` moves a virtual cursor over the page's cells, headers and controls in document order (what is
  hidden or `aria-hidden` left out), and its `activate` clicks the item under that cursor: it walks the
  DOM, never a virtual buffer, so a copy the overlay clones add shows there too, and whether a reader
  reads it is the lane's to say. The echo checks the fixture, the keys, the `after` states, the reading
  steps and the report plumbing, locally, before the Windows and macOS jobs do. Its wording rows are not evidence: it always announces the focused element, so a
  step a screen reader stays silent on (`close-editor`) announces on the echo, and a token row there
  says nothing about NVDA. Its transcripts carry `dom-echo-chromium`, it never runs in CI, and its
  goldens are never committed.
- **A missing token group is a finding or a strict token list, and the transcript says which.** Read
  the spoken text: an announcement that carries the fact in other words widens the synonyms; one that
  lacks the fact is a defect to fix in the core (the lane's purpose) and stays listed until it is, with
  a `Finding: …` sentence in the step's `note`. A group a step cannot satisfy today records the gap:
  `extend-range` in `grid-core` asks for the new end cell and its selected state, a range extension
  moves no focus, and a miss there is the finding. Never delete a group to turn a row green. **Before
  calling a miss the grid's, run the same keys over a well-formed ARIA grid**: a throwaway fixture in
  the APG data grid shape (one `role="grid"` table, the same data and `aria-*index` values, a roving
  focus, `window.hot.selectCell()` and a `window.Handsontable` marker for the runner) with a scenario of
  the same steps, dispatched from an experiment branch. A miss there too is the screen reader's own
  behavior, and the step's note says so without a `Finding (the grid's)`; a miss on the grid alone is
  the grid's. The first such control showed that VoiceOver names no header role and no row number on a
  focus move even on a correct grid, and with WebKit no column number either, while every position and
  header Chromium derives from the tree is the grid's: the overlay clones hold the header row and the
  row headers in rows of their own in Chromium's accessibility tree. Read that tree with CDP's
  `Accessibility.getFullAXTree` on the fixture, which needs no screen reader.
- **Adding a scenario**: open a page of the catalog (`page`), shaped by the setup (`updateSettings`,
  `sentinels`), and add a fixture under `fixtures/demo/` only for a grid the catalog cannot become; a
  fixture keeps the fixture contract (the `?theme=`/`?bundle=` block, `window.hot` or the core's
  `__hotInstance`, a constructor throw captured as `htBuildError`) and is small enough that every step's
  target is rendered. Write the file `screenreader/scenarios/<surface>.scenario.json` with its `criteria`,
  the setup and 5 to 15 steps, from the fixture and the catalog's opener for its state (Shift+F10,
  Shift+Alt+ArrowDown, Enter, Ctrl+Alt+M); declare `unsupported` where a lane cannot drive a primitive.
  List it under its page in `screenreader/coverage.mjs`, and lower `SR_GAP_LIMIT` for the gap it closes;
  set the `scenarios` count of both automated entries in `docs/content/data/accessibility.json` (and
  their `unsupported` when it changes), which the coverage test reads. Run
  `HOT_SR_LANE=dom-echo npm run test:screenreader` to see the shape of the steps, then record before you
  assert: a dispatch with `update-goldens` from the branch records every project (`projects` and `groups`
  keep it to the changed group on one project), and the token groups
  come from the facts that recording shows, one fact per group, never from a guess; a fact a reader
  should say and does not is a group that stays, with `Finding: …` in the note. Commit the goldens of
  the scenarios the change is about, read before they are committed. Keep every step's `"id"` on its own
  line: the check run annotates that line.
- **Coverage: every surface is accounted for.** `screenreader/coverage.mjs` has one entry per page of
  `a11y/pages.mjs` (`SR_PAGE_COVERAGE`) and per plugin and editor of `a11y/coverage.mjs`
  (`SR_FEATURE_COVERAGE`), and `lib/__tests__/screenreader-coverage.test.mjs` (root `test:tooling`) fails
  on a page, a plugin or an editor without one, on an entry with none, and on a scenario no page lists.
  An entry is `scenarios` (the scenarios that read it), `none` (it draws nothing a reader meets, and why:
  sizing, events, a pointer-only guide, a color scheme that changes no element of the tree) or `gap` (a
  reader meets it and no scenario reads it yet, and what is missing). A page lists only a scenario that
  opens that page or one on a fixture of its own: a scenario on a catalog page reads that page and no
  other. A gap is debt, so `SR_GAP_LIMIT` is exactly the number of gaps: a new page, plugin or editor
  fails the test until someone decides, and the change that closes a gap lowers the limit. The same test
  keeps the matrix honest: each automated entry of `docs/content/data/accessibility.json` carries
  `scenarios` (the number of committed scenarios, which every lane runs) and `unsupported` (the
  primitives its lane does not drive, `laneUnsupported()`), so the report states what each reader ran
  (`docs/AGENTS.md` 2.20).
- **Locally**: the UMD build with the minified stylesheets, then `npm run test:screenreader`. The lane
  follows the platform, and `HOT_SR_LANE` (`nvda`, `voiceover`, `dom-echo`) picks one explicitly. On
  Windows, `npx -y @guidepup/setup@0.29.3 install nvda` in `tests/` once (the portable NVDA build the
  installed `@guidepup/guidepup` names, with the Guidepup add-on). On a Mac the default is VoiceOver,
  which needs `npx -y @guidepup/setup@0.29.3 setup` and `install voiceover` in `tests/` once; the setup
  writes the Mac's automation permissions, so run it only on a machine you mean to automate, and expect
  VoiceOver to speak and move its cursor for the whole run. `HOT_SR_LANE=dom-echo` runs the scenarios
  without a screen reader on any machine.

The chain from the nightly to the config is pinned by `.github/scripts/__tests__/screenreader-workflow.test.mjs`;
the normalizer, the matcher, the golden diff, the wait after the setup, the report and the check-run poster by the
`screenreader-*` and `github-check-run` tests under `lib/__tests__/`.
