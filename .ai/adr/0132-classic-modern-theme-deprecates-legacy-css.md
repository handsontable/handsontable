# 0132. Add a modern classic theme and deprecate the legacy stylesheet

- Status: Accepted (reconstructed from history)
- Date: 2025-09-03
- Evidence:
  - bad56bb744 "Add Classic (modern) theme and information about Classic (legacy) depracation (#11790)" (2025-09-03)
  - 7bd8f2641e "Fix the deprecation warning shown when the plugin is loaded (#11819)" (2025-09-04)
  - d79a05aab1 "Fix classic (legacy) theme deprecation warning (#11821)" (2025-09-04)
  - ee87f44751 "Add a new theme variables implementation and extend the style output with 'no-icons' and 'icons-only' variants (#11913)" (2025-11-05)
  - #11790, #11819, #11821, #11913
  - CHANGELOG 16.1.0 (Deprecated: the legacy style, removal planned in 17.0.0)
  - Migration guide 16.0 to 16.1

## Context

The 15.0 theming system kept the old stylesheet as "classic". That stylesheet was hard-coded and could not be customized with variables.

## Decision

Add a classic theme built on the CSS-variable system, and deprecate the legacy stylesheet. The changelog plans its removal in 17.0.0.

## How it works (as built then)

- `styles/themes/classic.scss` defines the theme. The class is `ht-theme-classic`, with `-dark` and `-dark-auto` variants.
- `helpers/console.js` prints a deprecation warning when the legacy style is used.
- Two follow-ups fix the warning (#11819, #11821).
- #11913 changes the theme variables and adds `no-icons` and `icons-only` style outputs.

## Alternatives considered

Keep the legacy stylesheet with no end date. The changelog set a removal version instead.

## Consequences

- Users of the legacy CSS must move to a theme before 17.0.0.
- Both the legacy and the modern classic look exist during the grace period.

## Open questions / not recorded

- How many users still used the legacy style. Not recorded.
- The final removal falls in the next period.
