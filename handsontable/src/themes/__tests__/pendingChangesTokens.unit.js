import fs from 'fs';
import path from 'path';
import mainTokens from 'handsontable/themes/static/variables/tokens/main';
import classicTokens from 'handsontable/themes/static/variables/tokens/classic';
import horizonTokens from 'handsontable/themes/static/variables/tokens/horizon';

// The PendingChanges plugin paints a changed cell with these tokens. The aliased ones point at existing
// tokens in every theme, so a theme customized before they existed still paints the state in its own colors.
// The background is the design system's `cell-warning-background` (#FBE952 at 20%, 30% in horizon, the same
// in light and dark), which is not a code token yet.
const ALIASES = {
  pendingCellForegroundColor: ['tokens.foregroundColor', '--ht-foreground-color'],
  pendingCellMarkerColor: ['tokens.accentColor', '--ht-accent-color'],
  pendingRemovedForegroundColor: ['tokens.foregroundSecondaryColor', '--ht-foreground-secondary-color'],
  // The difference shown in a cell that follows from a pending change (`showImpact`). Provisional, in code only.
  pendingImpactForegroundColor: ['tokens.accentColor', '--ht-accent-color'],
};
const BACKGROUND = {
  main: '#fbe95233',
  classic: '#fbe95233',
  horizon: '#fbe9524d',
};
const TOKENS = {
  main: mainTokens,
  classic: classicTokens,
  horizon: horizonTokens,
};

/**
 * Converts a camelCase token key to its CSS variable name.
 *
 * @param {string} key The token key.
 * @returns {string} The CSS variable name.
 */
function toCssVariable(key) {
  return `--ht-${key.replace(/([A-Z])/g, '-$1').toLowerCase()}`;
}

describe('pendingChanges theme tokens', () => {
  it.each(Object.keys(TOKENS))('should hold the pending tokens (%s tokens)', (theme) => {
    Object.entries(ALIASES).forEach(([key, [alias]]) => {
      expect(TOKENS[theme][key]).toBe(alias);
    });
    expect(TOKENS[theme].pendingCellBackgroundColor).toBe(BACKGROUND[theme]);
  });

  it.each(Object.keys(TOKENS).flatMap(theme => [
    [theme, `ht-theme-${theme}.css`],
    [theme, `ht-theme-${theme}-no-icons.css`],
  ]))('should declare the pending variables (%s, %s)', (theme, fileName) => {
    const cssContent = fs.readFileSync(path.join(__dirname, '../static/css/theme', fileName), 'utf8');

    Object.entries(ALIASES).forEach(([key, [, cssAlias]]) => {
      expect(cssContent).toContain(`${toCssVariable(key)}: var(${cssAlias});`);
    });
    expect(cssContent).toContain(`--ht-pending-cell-background-color: ${BACKGROUND[theme]};`);
  });
});
