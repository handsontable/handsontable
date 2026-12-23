# 0037. Drop support for Internet Explorer 7 and keep Internet Explorer 8

- Status: Accepted (reconstructed from history)
- Date: 2013-06-28
- Evidence:
  - a07db93e6f "remove support for IE7; prune IE7-specific shims from code" (2013-06-28)
  - a82315152d "Handsontable 0.9.7" (2013-06-30)
  - ab445f9197 "IE7 is long time not supported. Remove browser check and remove $.browser which is no longer needed" (2013-10-29)
  - 2341c83abc "tests are now passing 100% in Chrome, FF, IE9 and Opera. Tests are 99% passing in IE7-8, but remaining 1% does not affect normal operation in t..." (2013-01-06)
  - 13d72c8cb1 "add $.browser shim for compatibility with jQuery 1.9" (2013-02-17)
  - CHANGELOG 0.9.7: "dropped support for IE7, which now has below 1% of the global market share. IE8 is safe for now"

## Context

In January 2013 the team tested in IE7 and IE8 and accepted a 1 percent gap. In February a `$.browser` shim was needed because jQuery 1.9 removed that property. Walkontable received the legacy browser checks in March (5fc3167272).

## Decision

Stop supporting IE7 in 0.9.7. Keep IE8. The changelog gives the market share of IE7 (below 1 percent) as the reason.

## How it works (as built then)

- a07db93e6f removes IE7-specific code paths and shims from the core and the plugins.
- Sauce Labs runs after June list IE8, IE9 and IE10, not IE7 (see the test record).
- In October the remaining browser check and the `$.browser` shim are removed (ab445f9197).

## Alternatives considered

Keep IE7: Not recorded in the history beyond the changelog line. "IE8 is safe for now" suggests IE8 would be reviewed later. Inferred.

## Consequences

- The cut removes a set of workarounds from the code base.
- IE8 stays a constraint on the code, for example it limits use of newer DOM APIs. Inferred from the changelog line.
- A later period decides on IE8. Not chased here.

## Open questions / not recorded

- Where the market share figure came from. Not recorded in the history.
- Whether any user objected. Not recorded in the history.
