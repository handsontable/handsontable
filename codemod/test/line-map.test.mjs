import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLineMap } from '../src/lib/line-map.mjs';

/**
 * The lines after a run of every line before it.
 *
 * @param {string} before The text before.
 * @param {string} after The text after.
 * @returns {number[]} Line 1 to the last line of `before`, mapped.
 */
function mapped(before, after) {
  const map = createLineMap(before, after);

  return before.replace(/\n$/, '').split('\n').map((line, index) => map(index + 1));
}

describe('createLineMap()', () => {
  it('maps every line to itself in a file the run left alone', () => {
    assert.deepEqual(mapped('a\nb\nc\n', 'a\nb\nc\n'), [1, 2, 3]);
  });

  it('moves a line down by the TODO comments the run wrote above it', () => {
    const before = 'a();\nb();\nc();\n';
    const after = 'a();\n// TODO(handsontable-codemod x/y): Do it.\nb();\n'
      + '// TODO(handsontable-codemod x/z): Do it.\nc();\n';

    assert.deepEqual(mapped(before, after), [1, 3, 5]);
  });

  it('maps a one-line object that the run spread over lines to the line with the most words in common', () => {
    const before = 'import H from \'h\';\n\nconst hot = new H(el, { data: [], correctFormat: true });\n\nhot.undo();\n';
    const after = [
      'import H from \'h\';',
      '',
      'const hot = new H(el, {',
      '  data: [],',
      '',
      '  // TODO(handsontable-codemod 18.0.0/correct-format-removed): Deleted correctFormat here.',
      '});',
      '',
      'hot.getPlugin(\'undoRedo\').undo();',
      '',
    ].join('\n');

    const map = createLineMap(before, after);

    // A blank line has no entry, and the diff may pair it with any blank line, so only the code lines are pinned.
    assert.deepEqual([1, 3, 5].map(line => map(line)), [1, 3, 9]);
  });

  it('never maps a line onto a TODO comment of the tool or a blank line', () => {
    const before = 'x = { correctFormat: true };\n';
    const after = '\n// TODO(handsontable-codemod a/b): Deleted correctFormat here.\nx = {};\n';

    assert.deepEqual(mapped(before, after), [3]);
  });

  it('maps a deleted line to the line that stands in its place, and keeps the order of a block', () => {
    assert.deepEqual(mapped('a\nremoved();\nb\n', 'a\nb\n'), [1, 2, 2]);
    // Two lines that swapped keep the order of the block: one pairs by its words, the other stays in the block.
    assert.deepEqual(mapped('a\nfoo(1);\nbar(2);\nz\n', 'a\nbar(2, 3);\nfoo(1, 3);\nz\n'), [1, 3, 3, 4]);
    // Lines for as many lines pair by words, not by place.
    assert.deepEqual(mapped('a\nx.save();\ny.save();\nconst g = make({ k: 1, data: [] });\nz\n',
      'a\nconst g = make({\n  data: [],\n});\nz\n'), [1, 2, 2, 2, 5]);
    // A deleted line that shares a word with the next one does not push it a line down.
    assert.deepEqual(mapped('a\nrows.save();\nconst r = make(rows, { k: 1, data: [] });\nz\n',
      'a\nconst r = make(rows, {\n  data: [],\n});\nz\n'), [1, 2, 2, 5]);
  });

  it('never maps a line onto a blank line, a comment line, or a TODO of the tool, and maps a deletion past them', () => {
    assert.deepEqual(mapped('a();\nfoo();\nb();\n', 'a();\n\nb();\n'), [1, 3, 3]);
    const todo = '// TODO(handsontable-codemod r/x): Deleted.';

    assert.deepEqual(mapped('a();\nx();\nb();\n', `a();\n${todo}\nb();\n`), [1, 3, 3]);
    // A line comment that a reprint moved to a line of its own shares the words of the old line, but is no code.
    const before = 'o = {\n  dateFormat: \'DD\', // eslint-disable-line no-restricted-syntax\n'
      + '  correctFormat: true,\n};\n';
    const after = 'o = {\n\n  // eslint-disable-line no-restricted-syntax\n  // TODO(handsontable-codemod a/b): x\n'
      + '  dateFormat: \'DD\'\n};\n';

    // The deleted last property maps to the line after it.
    assert.deepEqual(mapped(before, after), [1, 5, 6, 6]);
    // A line of a stylesheet that starts with `*` is code, not the inside of a block comment.
    assert.deepEqual(mapped('a {}\n* { x: var(--old); }\n.b {}\n', '/* TODO(handsontable-codemod a/b): x */\na {}\n'
      + '* { x: var(--new); }\n.b {}\n'), [2, 3, 4]);
  });

  it('gives two equal lines that the run rewrote two lines, not one', () => {
    assert.deepEqual(mapped('f(a);\nf(a);\n', 'g(a);\ng(a);\n'), [1, 2]);
    const plugin = 'hot.getPlugin(\'undoRedo\')';

    assert.deepEqual(mapped('a\nhot.undo();\nhot.undo();\nhot.redo();\nz\n',
      `a\n${plugin}.undo();\n${plugin}.undo();\n${plugin}.redo();\nz\n`), [1, 2, 3, 4, 5]);
  });

  it('counts a lone CR as a line break, as the parser does', () => {
    const map = createLineMap('a\rb\rc\r', '// TODO(handsontable-codemod a/b): x\ra\rb\rc\r');

    assert.deepEqual([1, 2, 3].map(map), [2, 3, 4]);
  });

  it('gives no map when the two texts differ too much to diff', () => {
    const before = Array.from({ length: 3000 }, (_, i) => `x${i}();`).join('\n');

    assert.equal(createLineMap(before, before.replace(/x/g, 'y')), null);
  });

  it('counts U+2028 and U+2029 as line breaks, as the parser does', () => {
    const [line, paragraph] = [String.fromCharCode(0x2028), String.fromCharCode(0x2029)];
    const map = createLineMap(`// a${line}b\nc();\n`, `// a${paragraph}b\nd();\n`);

    assert.deepEqual([1, 2, 3].map(map), [1, 2, 3]);
  });

  it('reads CRLF text as lines, and answers null for a line that is not a positive integer', () => {
    const map = createLineMap('a\r\nb\r\n', 'a\r\n// TODO(handsontable-codemod a/b): Do.\r\nb\r\n');

    assert.equal(map(2), 3);
    assert.equal(map(null), null);
    assert.equal(map(0), null);
    assert.equal(map(undefined), null);
  });
});
