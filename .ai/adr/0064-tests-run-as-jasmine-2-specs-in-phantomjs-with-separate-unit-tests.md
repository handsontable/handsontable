# 0064. Tests are bundled by webpack and run in PhantomJS, with Jest for unit tests

- Status: Accepted (reconstructed from history)
- Date: 2016-10-05
- Evidence: 0a71c438fe "WIP: Upgrade tests to jasmine 2 (using testem). #3769" (2016-10-05); a695896f97 "WIP: Implemented grunt-contrib-jasmine as a test runner. #3769" (2016-10-11); 72ddbb946e "WIP. #4070" (2017-02-27); 424988f29f "Added tests for *.full.min.js bundle. #4070" (2017-03-15); 8febc1ab77 "Added ability for filtering tests. #4070" (2017-03-22); 58c5054991 "Replace jasmine reporter to dot style and changed type of generated sourcemap. #4070" (2017-03-30); 6b3233c330 "Added new tasks test:e2e.watch and test:unit.watch. #4070" (2017-03-31); f4806a8a13 "Added new npm tasks for testing and separated babel runtime env from prod and test files. #4070" (2017-04-03); 957ebfd08e "Added proper exit code form grunt tasks. #4070" (2017-04-04); issue #3769

## Context

- Issue #3769, "Handsontable tests on macOS Sierra", reports that the PhantomJS run exited with a null code.
- Before this change the Walkontable tests used vendored Jasmine 1 files (removed in 0a71c438fe).

## Decision

- Move to Jasmine 2 and replace the runner. First `testem` was tried (0a71c438fe), then `grunt-contrib-jasmine` (a695896f97).
- After the Babel migration, end-to-end specs are written as ES modules, bundled by webpack, and run in PhantomJS through Grunt tasks. Unit tests run in Jest.

## How it works (as built then)

- 0a71c438fe removes the vendored Jasmine 1 files from the Walkontable test folder.
- Scripts in `package.json` at 0.35.0: `test`, `test:unit` (Jest), `test:e2e`, `test:walkontable`, `test:production`, and `test:types`.
- `test:production` runs the specs against the built `*.full.min.js` bundle (424988f29f).
- The `Gruntfile.js` that remains only registers the PhantomJS tasks `test-handsontable` (`test/E2ERunner.html`) and `test-walkontable` (a Walkontable `SpecRunner.html`) with a dot reporter (58c5054991).
- Test files live next to the code: `src/plugins/*/test/*.e2e.js` and `*.unit.js`, plus `test/e2e`, `test/unit`, `test/helpers`, and `src/3rdparty/walkontable/test`.
- Spec filtering and watch tasks were added in March 2017 (8febc1ab77, 6b3233c330). A proper exit code was added in April 2017 (957ebfd08e).
- Import and require are forbidden in e2e files by a build-time check (see the build record).

## Alternatives considered

- `testem` as the runner. It was tried first (0a71c438fe, subject says "using testem"). The next commit uses another runner. The reason is not recorded.
- Other headless browsers. Not recorded in the history.

## Consequences

- Vendored Jasmine 1 files are removed from the Walkontable test folder (0a71c438fe).
- The browser for e2e tests is PhantomJS.
- The Walkontable tests remain a separate bundle, so the two suites run apart.
- Later test tooling changes belong to other periods.

## Open questions / not recorded

- Whether the macOS Sierra problem in #3769 was fixed by the runner change.
- Why Jest was chosen for unit tests only.
