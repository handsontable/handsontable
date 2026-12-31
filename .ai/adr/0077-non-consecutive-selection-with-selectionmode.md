# 0077. Support non-consecutive selection through a separate selection module and the selectionMode option

- Status: Accepted (reconstructed from history)
- Date: 2018-02-15
- Evidence:
  - 592eae36ad "Non-consecutive selection (#4803)" (2018-02-15)
  - c012446fb9 "Add necessary fixes related to non-consecutive selection branch (#35)" (2018-02-15; the matching change in the Pro repository)
  - 00f3d2ddd5 "Fix highlighting cols/rows headers when using non-contiguous selection (#4963)" (2018-03-27)
  - #4803 "Non-consecutive selection"
  - #4708 "Support for the selection of non-consecutive cells"
  - First tagged in 0.36.0 and 1.16.0 (both 2018-02-16)

## Context

Before this change the grid selected one rectangular range. Issue #4708 asks for "the selection of non-consecutive cells", and pull request #4803 describes the target as "like in the regularly excel/google spreadsheet app". Issue #4708 adds that the selection "shouldn't break any previous functionality". The pull request is marked as a breaking change.

## Decision

Keep a list of selection ranges instead of one range, add a `selectionMode` setting with three values, and move selection logic out of `Core` into its own module.

## How it works (as built then)

- New `src/selection/` directory: `selection.js`, `range.js`, and `highlight/` with highlight types (`area`, `cell`, `fill`, `header`).
- `selectionMode` in `src/defaultSettings.js` has the values `'single'`, `'range'`, and `'multiple'`; the default is `'multiple'`. Multiple ranges are added with the Ctrl or Cmd key. The old `multiSelect` option is removed and replaced by `selectionMode`.
- Walkontable's `Selection` marks overlaps with numbered CSS classes (`area-1`, `area-2`, and so on), and the CSS gained classes for multiple selections.
- A new `keyStateObserver` utility tracks which keys are pressed. Array helpers (`arrayReduce`, `arrayFilter`, `arrayMap`, `arrayEach`) accept the iterator protocol.
- `alter` accepts arguments for removing rows and columns in batches, and context menu actions work on several ranges.
- Plugins that needed more work were "temporary disabled when that type selection is detected" (commit message).

## Alternatives considered

Not recorded in the history. Issue #4708 says the first step was a prototype, but the prototype is not in the history.

## Consequences

- Every plugin that reads the selection had to handle a list of ranges; the commit touches many plugins for this reason.
- Header highlighting and merged cells needed follow-up fixes (`00f3d2ddd5`).
- The 2020 changes in this period mention "basic support for non-contiguous selection", so the support was incomplete in 2020.

## Open questions / not recorded

- Which plugin was temporarily disabled and when it was re-enabled.
- Why `'multiple'` became the default rather than `'range'`.
