# 0031. Remove the asynchronous rendering mode

- Status: Accepted (reconstructed from history)
- Date: 2013-04-15
- Evidence:
  - a57991ac71 "feature: remove async rendering" (2013-04-15)
  - 62571857e4 "cleanup remainings of asyncRendering" (2013-04-17)
  - 93a8feb0a8 "Handsontable 0.8.20" (2013-04-19)
  - 4a54feee47 "remove `asyncRendering` option, because it is no longer used" (2013-05-06)
  - CHANGELOG 0.8.20: "remove `asyncRendering` mode that was causing more trouble than benefit"; "code is now 100 lines shorter and more stable!"

## Context

The core could render the table in slices spread across timer ticks, controlled by the `asyncRendering` option. The changelog says this mode caused more trouble than benefit. The commits show no bug numbers.

## Decision

Render synchronously only. Delete the async code path and later the option.

## How it works (as built then)

- `a57991ac71` removes the timer-based slicing from the core and from Walkontable.
- `62571857e4` removes leftovers two days later.
- `4a54feee47` deletes the option from the defaults on 2013-05-06, after the version had shipped.
- Rendering stays a single pass through the visible range (see the strategies record).

## Alternatives considered

Keep async mode but fix it: Not recorded in the history. The changelog only states the outcome.

## Consequences

- A long render blocks the browser thread. Inferred from the design.
- Walkontable code is shorter by about 100 lines, according to the changelog.
- Tests that waited for async render steps no longer need to. Inferred; not checked in the specs.
- A user who still passes `asyncRendering` gets no error. Inferred from the code that deletes it.

## Open questions / not recorded

- Which bug reports caused the removal. Not recorded in the history.
- Timing numbers before and after. Not recorded in the history.
- Whether any user relied on the option. Not recorded in the history.
