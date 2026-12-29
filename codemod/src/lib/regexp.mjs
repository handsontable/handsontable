/**
 * Escape a string for use inside a regular expression.
 *
 * @param {string} text Literal text.
 * @returns {string} Text safe to embed in a pattern.
 */
export function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
