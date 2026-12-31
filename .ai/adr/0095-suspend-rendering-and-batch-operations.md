# 0095. Rendering can be suspended and operations can be batched

- Status: Accepted (reconstructed from history)
- Date: 2021-01-08
- Evidence:
  - a4c678cff6 "Add suspend rendering feature. (#7406)" (2021-01-08)
  - 491b257df3 "Fix TS for suspend rendering feature (#7667)" (2021-03-30)
  - #7406 "Add suspend rendering feature."
  - Issue #7274
  - CHANGELOG 8.3.0: entry for the suspend rendering feature

## Context

Each call that changes data, a mapping, or a setting could trigger a render and an index recalculation. Code that made many calls in a row paid that cost many times.
Version 8.0.0 had already introduced `batch` for the index mapper cache (an earlier period). This record extends that idea to the whole instance.
Issue #7274 asks for a way to group operations.

## Decision

Add `suspendRender`, `resumeRender`, and a `batch` method to the core. While rendering is suspended, no render runs. Index recalculation can also be postponed, in an "execution" mode.

## How it works (as built then)

- `suspendRender()` increments a counter. `resumeRender()` decrements it and renders once when it reaches zero.
- `batch(callback)` wraps a callback with suspend and resume calls and returns the callback result.
- While suspended, the index mapper postpones cache updates. The mappers are rebuilt on resume.
- The PR description reports measured gains of several times for batched calls. For example, one batch ran about three times faster than the same calls without it. These are the author's numbers; the history has no benchmark suite to check them.

## Alternatives considered

Not recorded in the history. The issue and the PR describe only the chosen API.

## Consequences

- Plugins and user code now wrap multi-step changes in `batch`. Later plugin code in this period uses it.
- The TypeScript definitions needed a follow-up fix (#7667).
- Calling `resumeRender` more times than `suspendRender` is a usage error. Inferred from the counter design; the history shows no guard text.

## Open questions / not recorded

- Why a counter was chosen over a boolean flag. Not recorded in the history.
- Which concrete user scenarios drove the request. Not recorded in the history.
