# 0138. Provide a Theme API that builds themes from tokens and injects CSS variables per instance

- Status: Accepted (reconstructed from history)
- Date: 2026-02-10
- Evidence:
  - e43509c12b "Theme API" (2026-02-10)
  - fcaa03808d "Add registerTheme on init option" (2026-02-18)
  - 04687c9a9b "Add missing theme tokens type" (2026-02-19)
  - 900f008557 "DEV-1062: Replace wrapper-border theme tokens with border-radius" (2026-06-15)
  - #11950 "Theme API", #12022, #12775
  - CHANGELOG 17.0.0: "**Breaking change**: Added the Theme API."; "Removed the legacy CSS stylesheets (e.g. `handsontable.full.min.css`)"
  - CHANGELOG 18.0.0: "**Breaking change**: Renamed the `--ht-wrapper-border-radius` theme variable to `--ht-border-radius`"

## Context

The 17.0.0 changelog calls the legacy stylesheets (for example `handsontable.full.min.css`) the default styling before version 16. The history of this period does not show how themes were customized before the Theme API; the PR describes the new API only. The PR text says the design tokens are generated from Figma variables and kept in sync with a separate generator project; in 18.0 that generator was moved into the monorepo (29a655a322 "DEV-1869: Migrate handsontable-figma generator into monorepo", 2026-06-15).

## Decision

Introduce a Theme API: themes are objects of colors, tokens, sizing, density, icons and a color scheme, registered with `registerTheme()` and applied with the `theme` option. Handsontable injects theme variables as CSS custom properties scoped to each instance. The legacy static stylesheets are removed, and the change is marked as breaking in the 17.0.0 changelog.

## How it works (as built then)

- `import { mainTheme, registerTheme } from 'handsontable/themes'`; the returned builder has chainable `params()`, `setColorScheme()` and `setDensityType()`, and subscribers are notified on change.
- Built-in themes: `main`, `horizon`, `classic`. Color presets also include `ant`, `material` and `shadcn`.
- Static variable files (colors, tokens, sizing, density, icons) are exported under `handsontable/themes/static/variables/`.
- Registry functions: `registerTheme`, `getTheme`, `hasTheme`, `getThemeNames`, `getThemes`. An `afterSetTheme` hook fires on init and on updates.
- Core layout styles are injected into the document head by default; `injectCoreCss: false` turns that off for projects that link the CSS themselves.
- `registerTheme` also became an init option (fcaa03808d).
- Token names are validated and typed (`TokenKey`, 04687c9a9b).

## Alternatives considered

- Not recorded in the history. The PR describes the chosen design only.

## Consequences

- Themes are data, so the Figma token export and the runtime use the same names.
- A token rename is a breaking change for users with custom themes; the 18.0 rename of the wrapper border tokens to `borderRadius` is one such change (900f008557).
- Later in this period the theme CSS had to avoid the `:has()` selector (see the record on stationary-DOM scroll rendering).

## Open questions / not recorded

- Why variables are scoped per instance instead of per document. Inferred from the code: several grids with different themes can share a page.
