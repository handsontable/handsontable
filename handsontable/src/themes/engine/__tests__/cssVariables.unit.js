import { flattenCssVariables } from '../utils/cssVariables';

describe('CSS Variables utilities', () => {
  describe('flattenCssVariables', () => {
    it('should convert a simple object to CSS variables', () => {
      const input = {
        fontSize: '14px',
        lineHeight: '1.5',
      };

      const result = flattenCssVariables(input, '');

      expect(result).toContain('--ht-font-size: 14px;');
      expect(result).toContain('--ht-line-height: 1.5;');
    });

    it('should handle nested objects', () => {
      const input = {
        colors: {
          primary: '#000',
          secondary: '#fff',
        },
      };

      const result = flattenCssVariables(input, 'theme');

      expect(result).toContain('--ht-theme-colors-primary: #000;');
      expect(result).toContain('--ht-theme-colors-secondary: #fff;');
    });

    it('should handle deeply nested objects', () => {
      const input = {
        level1: {
          level2: {
            level3: 'value',
          },
        },
      };

      const result = flattenCssVariables(input, 'test');

      expect(result).toContain('--ht-test-level1-level2-level3: value;');
    });

    it('should convert camelCase keys to kebab-case', () => {
      const input = {
        backgroundColor: '#fff',
        borderTopWidth: '1px',
        myCustomVariable: 'test',
      };

      const result = flattenCssVariables(input, 'tokens');

      expect(result).toContain('--ht-tokens-background-color: #fff;');
      expect(result).toContain('--ht-tokens-border-top-width: 1px;');
      expect(result).toContain('--ht-tokens-my-custom-variable: test;');
    });

    it('should work without prefix', () => {
      const input = {
        fontSize: '14px',
      };

      const result = flattenCssVariables(input);

      expect(result).toContain('--ht-font-size: 14px;');
    });

    it('should handle array values with light/dark mode', () => {
      const input = {
        backgroundColor: ['#fff', '#000'],
      };

      const result = flattenCssVariables(input, 'colors');

      expect(result).toContain('--ht-colors-background-color: light-dark(#fff, #000);');
    });

    it('should handle variable references', () => {
      const input = {
        cellBackground: 'colors.primary',
      };

      const result = flattenCssVariables(input, 'tokens');

      expect(result).toContain('--ht-tokens-cell-background: var(--ht-colors-primary);');
    });

    it('should handle tokens. prefix in variable references', () => {
      const input = {
        cellColor: 'tokens.main.foreground',
      };

      const result = flattenCssVariables(input, 'tokens');

      expect(result).toContain('--ht-tokens-cell-color: var(--ht-main-foreground);');
    });

    it('should handle sizing. prefix references', () => {
      const input = {
        padding: 'sizing.base',
      };

      const result = flattenCssVariables(input, 'tokens');

      expect(result).toContain('--ht-tokens-padding: var(--ht-sizing-base);');
    });

    it('should convert camelCase segments of a variable reference to kebab-case', () => {
      const input = {
        cellColor: 'tokens.mainForeground',
        cellBackground: 'colors.primaryDark.500',
      };

      const result = flattenCssVariables(input, 'tokens');

      expect(result).toContain('--ht-tokens-cell-color: var(--ht-main-foreground);');
      expect(result).toContain('--ht-tokens-cell-background: var(--ht-colors-primary-dark-500);');
    });

    it('should handle density. prefix references', () => {
      const input = {
        cellPadding: 'density.default.padding',
      };

      const result = flattenCssVariables(input, 'tokens');

      expect(result).toContain('--ht-tokens-cell-padding: var(--ht-density-default-padding);');
    });

    it('should handle array with only light value', () => {
      const input = {
        color: ['#fff'],
      };

      const result = flattenCssVariables(input, 'colors');

      expect(result).toContain('--ht-colors-color: #fff;');
      expect(result).not.toContain('light-dark');
    });

    it('should handle array with variable references in light/dark', () => {
      const input = {
        background: ['colors.light', 'colors.dark'],
      };

      const result = flattenCssVariables(input, 'tokens');

      expect(result).toContain('--ht-tokens-background: light-dark(var(--ht-colors-light), var(--ht-colors-dark));');
    });

    it('should return empty string for empty object', () => {
      const result = flattenCssVariables({}, 'test');

      expect(result).toBe('');
    });

    it('should handle mixed values (strings, arrays, nested)', () => {
      const input = {
        simple: 'value',
        nested: {
          deep: 'deepValue',
        },
        array: ['light', 'dark'],
        reference: 'colors.primary',
      };

      const result = flattenCssVariables(input, 'mixed');

      expect(result).toContain('--ht-mixed-simple: value;');
      expect(result).toContain('--ht-mixed-nested-deep: deepValue;');
      expect(result).toContain('--ht-mixed-array: light-dark(light, dark);');
      expect(result).toContain('--ht-mixed-reference: var(--ht-colors-primary);');
    });

    describe('plain values', () => {
      it('should keep a camelCase CSS variable reference as written', () => {
        const input = {
          backgroundColor: 'var(--colorNeutralBackground1)',
        };

        const result = flattenCssVariables(input, 'tokens');

        expect(result).toBe('--ht-tokens-background-color: var(--colorNeutralBackground1);\n');
      });

      it('should keep an uppercase hex color as written', () => {
        const input = {
          accentColor: '#0F6CBD',
        };

        const result = flattenCssVariables(input, 'tokens');

        expect(result).toBe('--ht-tokens-accent-color: #0F6CBD;\n');
      });

      it('should keep CSS keywords and underscores in a value as written', () => {
        const input = {
          iconColor: 'currentColor',
          shadowColor: 'var(--brand_shadow)',
        };

        const result = flattenCssVariables(input, 'tokens');

        expect(result).toContain('--ht-tokens-icon-color: currentColor;');
        expect(result).toContain('--ht-tokens-shadow-color: var(--brand_shadow);');
      });

      it('should keep both branches of a light/dark pair as written', () => {
        const input = {
          borderColor: ['#0F6CBD', 'var(--colorNeutralStroke1)'],
        };

        expect(flattenCssVariables(input, 'tokens'))
          .toBe('--ht-tokens-border-color: light-dark(#0F6CBD, var(--colorNeutralStroke1));\n');
        expect(flattenCssVariables(input, 'tokens', '', { resolveScheme: 'light' }))
          .toBe('--ht-tokens-border-color: #0F6CBD;\n');
        expect(flattenCssVariables(input, 'tokens', '', { resolveScheme: 'dark' }))
          .toBe('--ht-tokens-border-color: var(--colorNeutralStroke1);\n');
      });

      it('should keep font names as written under any key', () => {
        const input = {
          fontFamily: '"Segoe UI", Inter, sans-serif',
          codeFontFamily: '"JetBrains Mono", monospace',
        };

        const result = flattenCssVariables(input, '');

        expect(result).toContain('--ht-font-family: "Segoe UI", Inter, sans-serif;');
        expect(result).toContain('--ht-code-font-family: "JetBrains Mono", monospace;');
      });
    });

    describe('resolveScheme option', () => {
      const input = {
        pair: ['lightValue', 'darkValue'],
        reference: ['colors.white', 'colors.palette.950'],
        single: '14px',
      };

      it('should resolve light/dark pairs to the light branch', () => {
        const result = flattenCssVariables(input, '', '', { resolveScheme: 'light' });

        expect(result).toContain('--ht-pair: lightValue;');
        expect(result).toContain('--ht-reference: var(--ht-colors-white);');
        expect(result).not.toContain('light-dark(');
      });

      it('should resolve light/dark pairs to the dark branch', () => {
        const result = flattenCssVariables(input, '', '', { resolveScheme: 'dark' });

        expect(result).toContain('--ht-pair: darkValue;');
        expect(result).toContain('--ht-reference: var(--ht-colors-palette-950);');
        expect(result).not.toContain('light-dark(');
      });

      it('should still emit light-dark() when no scheme is requested', () => {
        const result = flattenCssVariables(input, '');

        expect(result).toContain('--ht-pair: light-dark(lightValue, darkValue);');
      });
    });

    describe('lightDarkOnly option', () => {
      it('should emit only the variables that differ between schemes', () => {
        const input = {
          pair: ['lightValue', 'darkValue'],
          single: '14px',
          nested: {
            innerPair: ['a', 'b'],
            innerSingle: 'plain',
          },
        };

        const result = flattenCssVariables(input, '', '', { lightDarkOnly: true, resolveScheme: 'dark' });

        expect(result).toContain('--ht-pair: darkValue;');
        expect(result).toContain('--ht-nested-inner-pair: b;');
        expect(result).not.toContain('--ht-single:');
        expect(result).not.toContain('--ht-nested-inner-single:');
      });
    });
  });
});
