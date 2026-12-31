# 0020. Stamp the version at build time and commit the built files

- Status: Accepted (reconstructed from history)
- Date: 2012-11-07
- Evidence:
  - 9781de2c2d "Handsontable 0.5.0" (2012-08-15)
  - 0fc1ee6ca2 "Handsontable 0.6.0" (2012-09-28)
  - 6e31675bec "docs: create package.json; insert version number and build time using grunt" (2012-11-07)
  - ad16b31812 "start 0.7.2 branch" (2012-11-09)
  - c1e994bca1 "build: use grunt to build full distribution that includes dependencies" (2012-11-12)
  - ff1242b1e9 "docs: use the full distribution in all demos; clarify about full distribution in README.md" (2012-11-12)
  - 37535dd762 "initialize dev branch for next version" (2012-11-12)
  - 22562a3876 "initialize dev branch for next version" (2012-11-19)
  - 5cabce9137 "Handsontable 0.7.4" (2012-11-19)
  - CHANGELOG: 0.7.3 ("build now contains full and minified JS and CSS packages")

## Context

Releases up to 0.6.0 were commits named "Handsontable x.y.z". The 0.5.0 and 0.6.0 commits change only the version line in the header comment of `src/core.js` and the built file. The only distributed file was `jquery.handsontable.js`. The library needed jQuery plugins that the user had to download and load separately (see the record on optional third-party libraries).

## Decision

Keep the version number in one place, `package.json`, and have the build write it, with a build time, into the file header. Build a second, "full" file that bundles the library with its optional dependencies. Commit both outputs to the repository. Mark a release with a commit named "Handsontable x.y.z" and follow it with a commit that starts the next dev version.

## How it works (as built then)

- `src/intro.js` has the header with `@@version` and `@@timestamp`. The Grunt `replace` task fills them from `package.json` and the current date (6e31675bec).
- The Grunt `concat` task builds `jquery.handsontable.js` and `jquery.handsontable.css`. Two more targets build `dist/jquery.handsontable.full.js` and `.css`. The full JS joins the library, `lib/bootstrap-typeahead.js`, and `jQuery-contextMenu` (c1e994bca1).
- ff1242b1e9 points all demos and the README at the `dist/` full files.
- The release commits change `package.json`, the four built files, and nothing else (5cabce9137). The next commit sets a dev version (ad16b31812, 37535dd762, 22562a3876).
- The repository has tags `v0.4.0` to `v0.8.x` for these releases.

## Alternatives considered

Not recorded in the history.

## Consequences

- A user can copy one file from `dist/` and use the grid with all optional features. The README tells users to load `dist\` files.
- The built files are in version control, so every source change touches generated files too.
- The CHANGELOG for 0.7.3 says the build "contains full and minified JS and CSS packages". The Grunt config at the last commit of 2012 (950ed6b047) has only `concat` targets and no minify step. Whether minified files were produced in another way is not verified here.
- The 0.8.0-beta3 CHANGELOG says `jquery.ui.position.js` was removed from the full file because it "seems to have no effect".

## Open questions / not recorded

- Why the built files are committed instead of attached to releases.
- How the minified files mentioned in the 0.7.3 entry were made.
