import { registerTheme } from 'handsontable/themes';

registerTheme('my-theme', {
  tokens: {
    wrapperBorderWidth: '1px',
    wrapperBorderColor: ['colors.palette.200', 'colors.palette.700'],
  },
});

registerTheme({
  name: 'brand',
  tokens: {
    wrapperBorderWidth: '2px',
  },
});

registerTheme(themeName, {
  tokens: {
    wrapperBorderWidth: '1px',
  },
});

registerTheme('spread', {
  tokens: {
    ...baseTokens,
    wrapperBorderWidth: '1px',
  },
});
