# 0154. Keep scroll-time DOM nodes stationary and ban :has() selectors in theme CSS

- Status: Accepted (reconstructed from history)
- Date: 2026-07-13
- Evidence:
  - 2155168c83 "DEV-2040: Stationary-DOM scroll rendering + ban :has() in theme CSS (#13020)" (2026-07-13)
  - 73bf49667f "DEV-2040: Replace docs-site :has() selectors with a stamped-class fallback (#13040)" (2026-07-10)
  - 5ab1b011ee "DEV-1790: Wrap Starlight TOC init per instance to swallow :has() error (#13128)" (2026-07-30)
  - 372b7fc702 "DEV-2044: Dynamic scroll-direction viewport overscan for 'auto' offset mode (#13055)" (2026-07-13)
  - #13020, #13040

## Context

The grid in the docs site scrolled at about 5 fps. #13020 traces it to host-page CSS `:has()` rules. In Chrome, with any `:has()` rule in the document, every matching DOM mutation re-runs style invalidation at a cost that scales with the whole page. The grid mutated the DOM on each scroll draw (inserting and moving rows and columns, toggling `:has()`-keyed selection classes). About 95 percent of a draw's cost was style recalculation, about 30 ms per draw on the docs page against 2 to 3 ms on a bare page.

## Decision

Change the grid so its scroll path no longer makes the mutations that `:has()` invalidation reacts to. This fixes it on any host page without editing the host's CSS. It replaces the delta row rotation from the previous week (07941cfd6d).

## How it works (as built then)

1. Stationary-DOM rendering (`walkontable/src/render/*`, `viewport/calculatorFactory.ts`, `table/drawCycle.ts`): on a scroll-driven draw, the row and column bands keep a fixed set of `TR`, `TD`, `TH` and `COL` nodes. Content shifts in place and nodes are never inserted, moved or removed. A sticky band size keeps one extra overscan row or column past the viewport edge so crossings do not add or remove a node.
2. Theme selection accents no longer use `th:has(+ th.ht__active_highlight)`. `SelectionManager` stamps `-prev` and `-prev-row` neighbor classes, the same pattern as the existing frozen-pane seam classes, and the CSS selects on those.
3. Slot-filled states use JS-toggled `ht-slot-top-filled` and `ht-slot-bottom-filled` classes instead of `.ht-root-wrapper:has(> .ht-slot-* > .ht-slot-element)`. A `htLastVisibleHeader` class is stamped for the last visible header.
4. A new ESLint rule `handsontable/no-has-selector` reports fresh `:has()` use.

Measured on the docs grid-size page (#13020): vertical scroll p90 about 30 ms to about 3 ms; scrolling with a full row selected about 5 fps to 60 fps; toggling `hiddenHeader` about 14.7 ms to about 0.1 ms. On bare pages, no regression and lower worst-case draws. The PR changed about 430 expected header rows in ten E2E spec files because of the new stamped class.

## Alternatives considered

- Removing `:has()` from the host site only: done too for the docs (#13040), but the PR chose to fix the grid so embedding pages are safe.
- The delta rotation of DEV-2023 was replaced by a full in-place band rewrite. On a bare page the PR calls per-draw CPU "a wash".

## Consequences

- The theme CSS must not contain `:has()`; the lint rule enforces this.
- Nodes keep their identity across scrolls, which keeps focus and open editors undisturbed (inferred from the earlier PR's stated goal; not restated in #13020).

## Open questions / not recorded

- How other browsers behave under host `:has()` rules. The PR describes Chrome only.
