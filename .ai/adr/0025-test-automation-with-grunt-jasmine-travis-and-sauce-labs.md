# 0025. Run the Jasmine suite from Grunt in PhantomJS, on Travis CI, and later on Sauce Labs

- Status: Accepted (reconstructed from history)
- Date: 2013-03-06
- Evidence:
  - 3ebed1ddb7 "build system now requires Grunt 0.4.0" (2013-02-25)
  - 812ad93fc4 "starting testing with grunt" (2013-03-06)
  - 7b866d4ca4 "initial stab at travis" (2013-03-06)
  - c40a5e69e4 "upgrade Jasmine to v1.3" (2013-03-11)
  - 15e7ae2318 "fix missing tests for Travis CI/PhantomJS by specifying a min-width for the page" (2013-03-12)
  - fe23bed521 "Handsontable 0.8.12" (2013-03-12)
  - 5ce2b74627 "Sauce Labs integration - initial release" (2013-06-29)
  - f107e685a4 "speed up `grunt sauce` by limiting test to 3 browsers and using default timeout settings" (2013-07-25)
  - 3111733afa "add separate tasks grunt sauce:walkontable and grunt sauce:handsontable" (2013-07-29)
  - #474 "Travis-CI testing" (merged 2013-03-08)
  - CHANGELOG 0.8.12, 0.8.13 and 0.9.7

## Context

The Jasmine specs existed before 2013 and ran in a browser through a spec runner page. The history shows tests being reported as passing by hand in specific browsers (2341c83abc, 2013-01-06).

## Decision

Run the specs headless from `grunt test` and trigger them on every push through Travis CI. Add a second layer on Sauce Labs for real browsers.

## How it works (as built then)

- `grunt test` uses grunt-contrib-jasmine with PhantomJS.
- `.travis.yml` selects Node 0.8 and starts xvfb.
- Separate tasks cover Walkontable and Handsontable: `grunt test:walkontable`, `grunt test:handsontable` (032dbc2277).
- `grunt sauce` starts a local connect server on port 9999 and sends the specs to Sauce Labs. The first browser list was Firefox, Chrome, IE8, IE9 and IE10. On 2013-07-25 the team cut it to three browsers to shorten the run.
- PhantomJS needed a page min-width to run the layout-dependent specs (15e7ae2318).

## Alternatives considered

Not recorded in the history.

## Consequences

- Pull requests receive a Travis result. #474 is the first.
- The cross-browser run is a separate, slower task, so it is not part of `grunt test`. Inferred from the task names.
- PhantomJS layout differences needed spec changes.

## Open questions / not recorded

- Why Sauce Labs rather than another service. Not recorded in the history.
- Which browsers were required to pass for a release. Not recorded in the history.
