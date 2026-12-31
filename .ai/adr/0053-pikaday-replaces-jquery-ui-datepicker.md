# 0053. Replace the jQuery UI datepicker with Pikaday and moment.js

- Status: Accepted (reconstructed from history)
- Date: 2015-01-29
- Evidence:
  - 732911b0c3 "refs #1568. Remove dependency on jQuery UI Datepicker - uses Pikaday library" (2015-01-29)
  - df1493d3ed merge "pikaday integration, removed jQuery UI date editor" (2015-02-17)
  - b58c83beb5, 685fe4a2a8 (merge of `feature/issue-pikaday`, 2015-03-06)
  - e9d930797d (moment listed before pikaday in `bower.json`)
  - cc8ecc8466 (date validator and format correction, #2116)
  - Issue #1568
  - First contained in tag 0.12.6

## Context

The date editor used the jQuery UI datepicker.
Issue #1568 reports that it does not work in Web Components, where the DOM sits in a Shadow tree.
It names two ways out: write an own datepicker based on `HandsontableEditor`, or use Pikaday.
The jQuery removal (see that record) also made a jQuery UI dependency out of place.
The second point is inferred from timing.

## Decision

Use Pikaday for the calendar and moment.js for date parsing and formatting.
Remove the jQuery UI date editor.

## How it works (as built then)

- `bower.json` at tag 0.13.0 pins Pikaday 1.3.0 and moment 2.9.0.
- `dateEditor` throws "You need to include moment.js to your project." when moment is missing, and a similar error for Pikaday.
- A date validator and a format correction were added in `cc8ecc8466` (issue #2116).

## Alternatives considered

- An own datepicker built on `HandsontableEditor`, as named in issue #1568. The history shows the other option, Pikaday, was taken. The reason is not recorded.

## Consequences

- Users who use date cells must load two more libraries.
- The editor no longer needs jQuery UI.
- Date format handling goes through moment.

## Open questions / not recorded

- The comparison of Pikaday with the own-editor option. Not recorded in the history.
- Whether users with an existing jQuery UI setup were warned. Not recorded in the history.
