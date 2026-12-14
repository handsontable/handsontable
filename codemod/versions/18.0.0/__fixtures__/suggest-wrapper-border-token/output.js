import { registerTheme } from 'handsontable/themes';

registerTheme('my-theme', {
  tokens: {
    // TODO(handsontable-codemod 18.0.0/theme-token-wrapper-border-width): Delete this token, because 18.0 removed it. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#update-theme-wrapper-border-variables
    wrapperBorderWidth: '1px',
    wrapperBorderColor: ['colors.palette.200', 'colors.palette.700'],
  },
});

registerTheme({
  name: 'brand',
  tokens: {
    // TODO(handsontable-codemod 18.0.0/theme-token-wrapper-border-width): Delete this token, because 18.0 removed it. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#update-theme-wrapper-border-variables
    wrapperBorderWidth: '2px',
  },
});

registerTheme(themeName, {
  tokens: {
    // TODO(handsontable-codemod 18.0.0/theme-token-wrapper-border-width): Delete this token, because 18.0 removed it. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#update-theme-wrapper-border-variables
    wrapperBorderWidth: '1px',
  },
});

registerTheme('spread', {
  tokens: {
    ...baseTokens,
    // TODO(handsontable-codemod 18.0.0/theme-token-wrapper-border-width): Delete this token, because 18.0 removed it. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#update-theme-wrapper-border-variables
    wrapperBorderWidth: '1px',
  },
});
