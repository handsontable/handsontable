import fs from 'fs';
import path from 'path';

const STYLES = path.resolve(__dirname, '../../../styles');
const ownStyles = fs.readFileSync(path.join(STYLES, 'components/plugins/_validation-messages.scss'), 'utf8');
const formulaBuilderStyles = fs.readFileSync(path.join(STYLES, 'components/plugins/_formula-builder.scss'), 'utf8');
const mixins = fs.readFileSync(path.join(STYLES, 'utils/_mixins.scss'), 'utf8');
const packageSource = fs.readFileSync(require.resolve('hyperformula-ui/dist/index.js'), 'utf8');

/**
 * Reads the declarations of a rule from a stylesheet: the first block that follows the selector.
 *
 * @param {string} source The stylesheet text.
 * @param {string} selector The selector, as written.
 * @returns {Map<string, string>}
 */
function readRule(source, selector) {
  const start = source.indexOf(`${selector}{`) >= 0 ? source.indexOf(`${selector}{`) : source.indexOf(`${selector} {`);

  if (start < 0) {
    throw new Error(`No rule for ${selector}`);
  }

  const open = source.indexOf('{', start);
  const body = source.slice(open + 1, source.indexOf('}', open));
  const declarations = new Map();

  body.split(';').forEach((line) => {
    const colon = line.indexOf(':');

    if (colon > 0) {
      declarations.set(line.slice(0, colon).trim(), line.slice(colon + 1).replace(/\s+/g, ' ').trim());
    }
  });

  return declarations;
}

/**
 * Reads what `_formula-builder.scss` maps a `--hfe-*` variable to, or `undefined` when it keeps the package's
 * default.
 *
 * @param {string} name The variable name.
 * @returns {string|undefined}
 */
function readThemeMapping(name) {
  const match = formulaBuilderStyles.match(new RegExp(`${name}:\\s*([^;]+);`));

  return match ? match[1].replace(/\s+/g, ' ').trim() : undefined;
}

/**
 * Reads the package's default of a `--hfe-*` variable.
 *
 * @param {string} name The variable name.
 * @returns {string}
 */
function readPackageDefault(name) {
  return packageSource.match(new RegExp(`${name}:\\s*([^;}]+)[;}]`))[1].trim();
}

describe('ValidationMessages styles', () => {
  const box = readRule(ownStyles, '.htValidationMessage');
  const title = readRule(ownStyles, '.htValidationMessage__title');
  const errorBox = readRule(packageSource, '.hfe-error');
  const errorTitle = readRule(packageSource, '.hfe-error__title');
  const message = readRule(ownStyles, '.htValidationMessage__message');
  const errorMessage = readRule(packageSource, '.hfe-error__message');

  it('reads the same variables as the Formula Builder error popup for the box', () => {
    expect(errorBox.get('background')).toBe('var(--hfe-color-background)');
    expect(box.get('background')).toBe(readThemeMapping('--hfe-color-background'));

    expect(errorBox.get('padding'))
      .toBe('var(--hfe-error-padding-vertical) var(--hfe-error-padding-horizontal)');
    expect(box.get('padding')).toBe(
      `${readThemeMapping('--hfe-error-padding-vertical')} ${readThemeMapping('--hfe-error-padding-horizontal')}`
    );

    expect(errorBox.get('border-inline-start')).toBe('var(--hfe-border-width) solid var(--hfe-color-error)');
    expect(box.get('border-inline-start'))
      .toBe(`${readThemeMapping('--hfe-border-width')} solid var(--hfe-color-error, #fa4d56)`);

    expect(errorBox.get('max-width')).toBe(box.get('max-width'));
    expect(errorBox.get('border-radius')).toBe('var(--hfe-error-border-radius)');
    expect(readThemeMapping('--hfe-error-border-radius')).toBeUndefined();
    expect(box.get('border-radius')).toBe(readPackageDefault('--hfe-error-border-radius'));
  });

  it('draws the same shadow as the Formula Builder error popup', () => {
    expect(errorBox.get('box-shadow')).toBe('var(--hfe-menu-shadow)');
    expect(ownStyles).toContain('@include mixins.menu-box-shadow;');

    const mapping = readThemeMapping('--hfe-menu-shadow');
    const mixin = readRule(mixins, '@mixin menu-box-shadow').get('box-shadow');

    ['--ht-menu-shadow-x', '--ht-menu-shadow-y', '--ht-menu-shadow-blur', '--ht-menu-shadow-color',
      '--ht-menu-shadow-opacity'].forEach((name) => {
      expect(mapping).toContain(`var(${name})`);
      expect(mixin).toContain(`var(${name}`);
    });
  });

  it('reads the same variables as the Formula Builder error popup for the title', () => {
    expect(errorTitle.get('font-size')).toBe('var(--hfe-font-size)');
    expect(title.get('font-size')).toBe(readThemeMapping('--hfe-font-size'));

    expect(errorTitle.get('color')).toBe('var(--hfe-color-error)');
    expect(readThemeMapping('--hfe-color-error')).toBeUndefined();
    expect(readPackageDefault('--hfe-color-error')).toBe('light-dark(#fa4d56, #fa4d56)');
    expect(title.get('color')).toBe('var(--hfe-color-error, #fa4d56)');

    expect(readThemeMapping('--hfe-font-family')).toBe('#{mixins.$font-family-stack}');
    expect(ownStyles).toMatch(/\.htValidationMessage__title \{\s*@include mixins\.font-family;/);
  });

  it('draws the title and the message as the Formula Builder error popup does', () => {
    expect(errorTitle.has('font-weight')).toBe(false);
    expect(title.has('font-weight')).toBe(false);
    expect(box.get('font-weight')).toBe('400');

    expect(errorMessage.get('margin-top')).toBe('var(--hfe-gap)');
    expect(message.get('margin-top')).toBe(readThemeMapping('--hfe-gap'));
    expect(errorMessage.get('font-size')).toBe('12px');
    expect(message.get('font-size')).toBe(errorMessage.get('font-size'));
    expect(errorMessage.get('line-height')).toBe('16px');
    expect(message.get('line-height')).toBe(errorMessage.get('line-height'));
    expect(errorMessage.get('color')).toBe('var(--hfe-color-foreground-secondary)');
    expect(message.get('color')).toBe(readThemeMapping('--hfe-color-foreground-secondary'));
    expect(errorMessage.get('font-family')).toBe('var(--hfe-font-family)');
    expect(ownStyles).toMatch(/\.htValidationMessage__message \{\s*@include mixins\.font-family;/);
  });

  it('stacks at the z-index of the Formula Builder error popup, and wraps text as it does', () => {
    expect(box.get('z-index')).toBe(errorBox.get('z-index'));
    expect(errorBox.has('overflow-wrap')).toBe(false);
    expect(box.has('overflow-wrap')).toBe(false);
  });
});
