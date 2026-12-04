import { createLineCounter, hasAttribute, scanScripts } from '../lib/inline-script.mjs';

/**
 * Cheap test on raw template text: does it mention the Handsontable package, a wrapper element or component, a
 * theme variable, or one of the class name families the migration rules look for. It is case-sensitive on the
 * short prefixes (`ht-`, `htCore`) so words such as `right-` or `height-` never match, and it deliberately does not
 * require the word "handsontable", because a page that only styles the grid rarely says it.
 */
export const TEMPLATE_PRECHECK = /--ht-|\bht-|\bht[A-Z]|[Hh]andsontable|hot-table|HotTable|HotColumn|hot-column|pika-/;

/**
 * Adapter for HTML templates: Angular component templates and plain pages. `parse` returns one
 * `template` part whose `root` is `{ content }`, the same shape the Vue adapter gives its `<template>` block, and
 * whose line numbers are the file's own (`lineOffset` is `0`). The text is never parsed: a transform reads
 * `ctx.source` and reports, or edits the text by offset. Inline `<script>` and `<style>` elements are not split into `js` and `css` parts, so
 * only rules that read raw template text reach them.
 *
 * `skipNotes` tells the runner about code the adapter cannot analyze: an inline `<script>` that mentions Handsontable.
 *
 * The `19.0.0/sr-sp-language-*` rules edit a page: a transform assigns the new text to `root.content` and calls
 * `markChanged()`, and `print` then returns it. A part that never changed prints the original file, byte for byte.
 *
 * @type {import('../types.mjs').Adapter}
 */
const templateAdapter = {
  fileKind: 'template',
  fileKinds: ['template'],
  extensions: ['.html', '.htm'],
  implemented: true,
  precheck: TEMPLATE_PRECHECK,

  /**
   * Find the inline scripts that mention Handsontable. The tool reads no code inside an HTML page, so the page gets
   * one note, at the first such script.
   *
   * @param {string} source File text.
   * @param {string[]} [checks] What to check by hand in such a script, from the selected manifests. The note lists them.
   * @returns {Array<{line: number, message: string}>} No note, or one.
   */
  skipNotes(source, checks = []) {
    const scripts = scanScripts(source)
      .filter(script => !hasAttribute(script.attributes, 'src') && /handsontable/i.test(script.body));

    if (scripts.length === 0) {
      return [];
    }

    const count = scripts.length;
    const listed = checks.length > 0 ? ` Check by hand: ${checks.join(', ')}.` : '';

    return [{
      line: createLineCounter(source)(scripts[0].index),
      message: `${count === 1 ? 'An inline <script> that uses' : `${count} inline <script> elements that use`} `
        + `Handsontable ${count === 1 ? 'was' : 'were'} not analyzed. The tool reads no JavaScript inside an `
        + `HTML page. Check ${count === 1 ? 'it' : 'them'} by hand.${listed}`,
    }];
  },

  /**
   * @param {string} source File text.
   * @returns {import('../types.mjs').ParseHandle} Handle with one `template` part.
   */
  parse(source) {
    return {
      parts: [{
        fileKind: 'template',
        source,
        root: { content: source },
        j: null,
        lineOffset: 0,
        changed: false,
      }],
    };
  },

  /**
   * @param {import('../types.mjs').ParseHandle} handle Handle from `parse`.
   * @param {string} source Original file text.
   * @returns {string} The new text when the part changed, otherwise the original text.
   */
  print(handle, source) {
    const [part] = handle.parts;

    return part.changed ? part.root.content : source;
  },
};

export default templateAdapter;
