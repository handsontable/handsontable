/**
 * Where a suggestion goes, which decides how it is written. `property`: a key of an object literal (`dateFormat: {`).
 * `jsx`: an attribute of a JSX element (`dateFormat={{`). `object`: the value itself, for a match on a whole object
 * (a `NumericFormatOptions` constant), which cannot hold a sibling such as `locale`.
 *
 * @typedef {'property'|'jsx'|'object'} SuggestionShape
 */

/**
 * A value as JavaScript source: a string in single quotes, a number or a boolean as written.
 *
 * @param {string|number|boolean} value The value.
 * @returns {string} The source text.
 */
export function sourceOf(value) {
  if (typeof value === 'string') {
    return `'${value.replace(/\\/g, '\\\\').replace(/'/g, '\\\'')}'`;
  }

  return String(value);
}

/**
 * A suggestion as code for the place it goes: comment lines first, then the sibling keys (`locale`), then the key that
 * holds an options object, one option per line. Every line of an object or a property ends with a comma, so the code
 * pastes into an object literal between other keys. A sibling that the place cannot hold (an `object` match) becomes a
 * comment that says where to set it.
 *
 * @param {SuggestionShape} shape Where the code goes.
 * @param {object} parts The parts.
 * @param {string} parts.name The key that holds the options (`numericFormat`).
 * @param {Array<[string, string|number|boolean]>} parts.entries The options, in order.
 * @param {Array<[string, string]>} [parts.siblings] Keys to set next to it, with string values (`locale`).
 * @param {string[]} [parts.notes] Comment lines, without the `//`.
 * @returns {string} The source text.
 */
export function printSuggestion(shape, { name, entries, siblings = [], notes = [] }) {
  const comments = [...notes];
  const lines = [];
  const body = entries.map(([key, value]) => `  ${key}: ${sourceOf(value)},`);

  if (shape === 'object') {
    siblings.forEach(([key, value]) => comments.push(`Set ${key}: ${sourceOf(value)} on the column or the grid.`));
    lines.push('{', ...body, '}');
  } else if (shape === 'jsx') {
    siblings.forEach(([key, value]) => lines.push(`${key}="${value.replace(/"/g, '&quot;')}"`));
    lines.push(`${name}={{`, ...body, '}}');
  } else {
    siblings.forEach(([key, value]) => lines.push(`${key}: ${sourceOf(value)},`));
    lines.push(`${name}: {`, ...body, '},');
  }

  return [...comments.map(text => `// ${text}`), ...lines].join('\n');
}
