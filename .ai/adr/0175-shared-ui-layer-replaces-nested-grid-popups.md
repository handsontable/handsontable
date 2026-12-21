# 0175. A shared UI layer with a placement engine replaces nested-grid popups

- Status: Accepted (reconstructed from history)
- Date: 2026-12-03
- Evidence:
  - 67f82f37c6 "DEV-4254: [SD-A01] Declare the interface of the shared UI layer (#14535)" (2026-12-03)
  - e27eadafb7 "DEV-4261: [SD-A09] Placement engine with the fixture replay (#14554)" (2026-12-04)
  - bd8f638c42 "DEV-4262: [SD-A10] Place the menus and the editor lists through the engine (#14559)" (2026-12-04)
  - 66e2e4de37 "DEV-4273: [SD-C08] Multi-select list and comment editor onto the placement engine (#14566)" (2026-12-04)
  - 3ad3976d6c "DEV-4267: [SD-A14] Handoff package for the shared UI layer (#14617)" (2026-12-10)
  - PRs #14535, #14554, #14559, #14566, #14617

## Context

Menus, the Filters condition list, and editor lists were nested Handsontable instances. A popup held 9 or 18 tables and 141 to 281 elements (pull request figures). A form control cannot validly sit inside `role="menu"`. The work is a series called "Semantic DOM" (SD-A, SD-B, SD-C).

## Decision

Build a shared UI layer under `handsontable/src/utils/ui/`, with a placement engine for popups, and move surfaces onto it.

## How it works (as built then)

- Rules: factories return handles, no HTML strings, translated text is passed in, state lives in attributes, no `:has()`, and the layer reuses the grid's shortcut manager.
- Placement engine in `utils/ui/popup/placement/`: pure functions. 780 scenarios are replayed at tolerance 0 and 62,208 inputs are compared with the real `Positioner` (#14554).
- `utils/menu/menu/positioner.ts` stays as an adapter: it reads the DOM, calls the engine, writes `top` and `left` (#14559). The order of reads and writes is kept, because a menu shown below the content can shrink the viewport by 15 px where scrollbars take space. No browser test can see that, so it was checked by hand.
- Surfaces moved at the time: Filters, editors, pagination, and the sheets bar.

## Alternatives considered

Not recorded in the history beyond the nested-instance state.

## Consequences

- Placement has one home with replay tests. Later work may change the layer; the 20.0 line was a draft at the end of the period.
- Several surfaces were moved as refactors with no intended pixel change.

## Open questions / not recorded

- Which surfaces remain on nested grids after SD-A14 is not recorded here.
