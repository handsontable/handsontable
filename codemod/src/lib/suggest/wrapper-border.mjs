/**
 * The class Handsontable gives the root element of a grid. It carries the theme class too, so a theme selector joins
 * it without a space (`.ht-theme-main.ht-root-wrapper`).
 */
const ROOT = '.ht-root-wrapper';

/**
 * The color a 17.x wrapper border had when a theme set no color: the base border color of the theme.
 */
const DEFAULT_COLOR = 'var(--ht-border-color)';

/**
 * A width that draws nothing: the default of 17.x, so there is no border to restore.
 */
const ZERO_WIDTH = /^(?:0(?:\.0+)?[a-z%]*|none)$/i;

/**
 * A width that `box-shadow` takes as its spread: a length, or a `var()`, `calc()`, or Sass interpolation that the tool
 * cannot evaluate. A keyword (`thin`), a pair of values, and a width of zero give no suggestion.
 */
const LENGTH = /^(?:\d*\.?\d+(?:[a-z]+|%)?|(?:var|calc)\(.+\)|#\{.+\})$/i;

/**
 * Whether a value is one width the suggestion can use (`LENGTH`, and no white space outside parentheses) and not zero.
 *
 * @param {unknown} value The value.
 * @returns {boolean} `true` for a usable width.
 */
function isWidth(value) {
  if (typeof value !== 'string') {
    return false;
  }

  const text = value.trim();
  let depth = 0;

  for (const char of text) {
    if (char === '(' || char === '{') {
      depth += 1;
    } else if (char === ')' || char === '}') {
      depth -= 1;
    } else if (depth === 0 && /\s/.test(char)) {
      // Two values (`var(--a) var(--b)`) would give `box-shadow` a fifth one.
      return false;
    }
  }

  return LENGTH.test(text) && !ZERO_WIDTH.test(text);
}

/**
 * The `box-shadow` rule that draws the old wrapper border.
 *
 * @param {string} selector The selector of the rule.
 * @param {string} width The border width.
 * @param {string} color The border color.
 * @returns {string} The rule.
 */
function shadowRule(selector, width, color) {
  return `${selector} {\n  box-shadow: 0 0 0 ${width} ${color};\n}`;
}

/**
 * Split a selector list at the commas that are not inside parentheses or brackets.
 *
 * @param {string} selector The selector list.
 * @returns {string[]} The parts, trimmed, with every run of white space as one space.
 */
function splitList(selector) {
  const parts = [];
  let depth = 0;
  let start = 0;

  for (let index = 0; index < selector.length; index++) {
    const char = selector[index];

    if (char === '(' || char === '[') {
      depth += 1;
    } else if (char === ')' || char === ']') {
      depth -= 1;
    } else if (char === ',' && depth === 0) {
      parts.push(selector.slice(start, index));
      start = index + 1;
    }
  }

  parts.push(selector.slice(start));

  return parts.map(part => part.trim().replace(/\s+/g, ' '));
}

/**
 * The last compound of a selector: the text after its last combinator outside parentheses and brackets.
 *
 * @param {string} part One selector, with single spaces.
 * @returns {string} The compound.
 */
function lastCompound(part) {
  let depth = 0;

  for (let index = part.length - 1; index >= 0; index--) {
    const char = part[index];

    if (char === ')' || char === ']') {
      depth += 1;
    } else if (char === '(' || char === '[') {
      depth -= 1;
    } else if (depth === 0 && [' ', '>', '+', '~'].includes(char)) {
      return part.slice(index + 1);
    }
  }

  return part;
}

/**
 * The selector of the root wrapper for the selector that set the variables, or `null`. Each selector of the list must
 * end in exactly one theme class (`.ht-theme-main`, with any ancestors before it): 17.x put that class on the root
 * wrapper (and every theme set the width to `0px` there, so a value set on `:root`, `html`, or another ancestor never
 * reached the border), and 18.0 copies only the theme class to it. Any other last compound (`.handsontable`, which
 * sits inside the wrapper; `.ht-theme-main.my-grid`, which 18.0 never puts on it; an attribute) gets no suggestion.
 *
 * @param {string|null|undefined} selector The selector of the rule that set the variables.
 * @returns {string|null} The selector list, one part per line, or `null`.
 */
function rootSelector(selector) {
  if (typeof selector !== 'string' || /&|#\{|::/.test(selector)) {
    return null;
  }

  const parts = splitList(selector);

  if (parts.some(part => !/^\.ht-theme-[\w-]+$/.test(lastCompound(part)))) {
    return null;
  }

  return parts.map(part => `${part}${ROOT}`).join(',\n');
}

/**
 * Suggest the `box-shadow` rule for a stylesheet rule that sets `--ht-wrapper-border-width`, from its own width and
 * its `--ht-wrapper-border-color` (the base border color when it sets none).
 *
 * @param {object} input The rule.
 * @param {string|null} input.selector The selector of the rule that holds the declaration.
 * @param {Map<string, string>} input.declarations The custom properties the rule sets, by name.
 * @param {boolean} [input.scoped] Whether the stylesheet is scoped to a component, where a rule cannot reach the
 * wrapper Handsontable creates at runtime: no suggestion, so it never contradicts the advice of the rule.
 * @param {Set<string>} [input.elsewhere] The custom properties that other rules of the stylesheet set. When one of them
 * is `--ht-wrapper-border-color`, the color that reached the border depends on the cascade, so a rule with no color of
 * its own gets none.
 * @param {Set<string>} [input.sameSelector] The custom properties that other rules with the same selector set (or
 * another block of the file, whose selectors the tool does not read). When it is the width or the color, the border
 * 17.x drew may come from the other rule (a later rule wins), so the rule gets none.
 * @returns {string|null} The suggested rule, or `null`.
 */
export function suggestWrapperBorderCss({
  selector, declarations, scoped = false, elsewhere = new Set(), sameSelector = new Set(),
}) {
  const width = declarations.get('--ht-wrapper-border-width');
  const ownColor = declarations.get('--ht-wrapper-border-color');
  const colorElsewhere = ownColor === undefined && elsewhere.has('--ht-wrapper-border-color');
  const overridden = ['--ht-wrapper-border-width', '--ht-wrapper-border-color'].some(name => sameSelector.has(name));
  const target = scoped || colorElsewhere || overridden ? null : rootSelector(selector);

  if (target === null || !isWidth(width)) {
    return null;
  }

  return shadowRule(target, width.trim(), (ownColor ?? DEFAULT_COLOR).trim());
}

/**
 * The prefixes of a token value that names another variable (`colors.palette.200`).
 */
const REFERENCE_PREFIXES = ['tokens.', 'colors.', 'sizing.', 'density.'];

/**
 * A name in camel case or snake case as the theme engine writes a variable name: `borderColor` is `border-color`.
 *
 * @param {string} text The name.
 * @returns {string} The hyphenated, lowercase name.
 */
function toHyphen(text) {
  return text.replace(/([A-Z])/g, '-$1').replaceAll('_', '-').toLowerCase();
}

/**
 * A token value as CSS, the way the theme engine of 18.0 writes it (`toCssValue()` in
 * `handsontable/src/themes/engine/utils/cssVariables.ts`): a reference is a `var()` and a `[light, dark]` pair is
 * `light-dark()`. Any other value is kept as written: the engine hyphenates it, which breaks a color in capitals
 * (`#A0AEC0`), and the suggestion is meant to be the border the user asked for.
 *
 * @param {string|string[]} value The token value.
 * @returns {string} The CSS value.
 */
function cssOfToken(value) {
  if (Array.isArray(value)) {
    return value.length >= 2 ? `light-dark(${cssOfToken(value[0])}, ${cssOfToken(value[1])})` : cssOfToken(value[0]);
  }

  if (REFERENCE_PREFIXES.some(prefix => value.includes(prefix))) {
    const path = value.includes('tokens.') ? value.split('.').slice(1) : value.split('.');

    return `var(--ht-${toHyphen(path.join('-'))})`;
  }

  return value;
}

/**
 * Suggest the `box-shadow` rule for a theme that sets the `wrapperBorderWidth` token, from its own width and its
 * `wrapperBorderColor` token (the base border color when it sets none).
 *
 * @param {object} input The theme.
 * @param {string|null} input.themeName The name `registerTheme()` gives the theme, `null` when the tool cannot read
 * it.
 * @param {Map<string, string|string[]|null>} input.tokens The tokens of the theme, by key: a string, a pair of strings,
 * or `null` for a value the tool cannot read.
 * @returns {string|null} The suggested rule, or `null`.
 */
export function suggestWrapperBorderToken({ themeName, tokens }) {
  const width = tokens.get('wrapperBorderWidth');
  const color = tokens.has('wrapperBorderColor') ? tokens.get('wrapperBorderColor') : undefined;

  if (typeof themeName !== 'string' || !/^[\w-]+$/.test(themeName) || width === undefined || width === null
    || color === null) {
    return null;
  }

  const cssWidth = Array.isArray(width) ? null : cssOfToken(width);

  if (!isWidth(cssWidth)) {
    return null;
  }

  return shadowRule(`.ht-theme-${themeName}${ROOT}`, cssWidth, color === undefined ? DEFAULT_COLOR : cssOfToken(color));
}
