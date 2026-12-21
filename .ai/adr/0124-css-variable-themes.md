# 0124. Build themes on CSS variables and add the main and horizon themes

- Status: Accepted (reconstructed from history)
- Date: 2024-12-03
- Evidence:
  - b3759c759b "New theming system (#11144)" (2024-12-03)
  - 2c3df80a8c "Change the names of the new styles' files to match their respective plugin names. (#11298)" (2024-12-09)
  - 178bfc106d "Add visual tests for themes (#11293)" (2024-12-06)
  - 20342c972c "Include the new themes in the changelog. (#11317)" (2024-12-16)
  - #11144, #11298, #11293, #11317
  - CHANGELOG 15.0.0

## Context

Before 15.0, Handsontable shipped one fixed stylesheet. Values were hard-coded, so users could not change them without overriding selectors. Later records call this style "classic" and "legacy".

## Decision

Add a theming system based on CSS variables. Ship two built-in themes, "main" and "horizon", each with light and dark modes. Rename the existing look "classic" and keep supporting it.

## How it works (as built then)

- The `themeName` option selects a theme. The `afterSetTheme` hook (@since 15.0.0) fires after a theme is set.
- The PR says each theme has light and dark modes, and can switch on the preferred color scheme.
- "main" is described as spreadsheet-like and "horizon" as data-grid-like.
- `walkontable/src/utils/stylesHandler.js` reads the CSS variables, so row heights follow the theme. `CLASSIC_THEME_DEFAULT_HEIGHT` is 23.
- Sources are under `handsontable/src/styles/` in the folders `base`, `components`, `legacy`, `themes`, and `utils`.
- Build configs `.config/themes-development.js`, `themes-production.js`, and `styles-legacy-*.js` produce the CSS. `package.json` exports `./styles/**/*.css`.
- #11298 renames style files to match their plugin names. #11293 adds visual tests for the themes.

## Alternatives considered

Not recorded in the history.

## Consequences

- Theme values become CSS variables that users can override.
- Two style pipelines exist: the new themes and the legacy files. The PR says "No breaking changes expected".
- `StylesHandler` in Walkontable ties layout code to theme values. A later record moves it to core.

## Open questions / not recorded

- Why these two themes and names. The PR gives descriptions only.
- Whether any user stayed on the legacy styles by choice. Not recorded.
