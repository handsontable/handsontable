import { diffLines } from 'diff';

/**
 * The text of a TODO comment that the tool writes. A line of the old text never maps onto one.
 */
const TOOL_COMMENT = /TODO\(handsontable-codemod /;

/**
 * Above this many pairs of lines, a replaced block is mapped by position: comparing every removed line with every added
 * one would cost the square of a reprinted file.
 */
const MAX_PAIRS = 250000;

/**
 * The words of a line: names, numbers, and keywords.
 *
 * @param {string} line A line of text.
 * @returns {Set<string>} The words.
 */
function wordsOf(line) {
  return new Set(line.match(/[\p{L}\p{N}_$]+/gu) ?? []);
}

/**
 * How alike two sets of words are (the Dice coefficient): 1 for the same words, 0 for none in common.
 *
 * @param {Set<string>} a Words of one line.
 * @param {Set<string>} b Words of the other.
 * @returns {number} A number from 0 to 1.
 */
function likeness(a, b) {
  if (a.size === 0 || b.size === 0) {
    return 0;
  }

  let shared = 0;

  a.forEach((word) => {
    shared += b.has(word) ? 1 : 0;
  });

  return (2 * shared) / (a.size + b.size);
}

/**
 * Where the removed lines of a replaced block went: for each, the added line with the most words in common, never one
 * before the line the previous removed line went to, and never a TODO comment of the tool or a blank line. A removed
 * line with no word in common keeps its distance from the start of the block.
 *
 * @param {string[]} removed The removed lines.
 * @param {string[]} added The added lines.
 * @returns {number[]} For each removed line, the zero-based index of an added line.
 */
function matchBlock(removed, added) {
  const candidates = added.map((line, index) => ({ index, words: wordsOf(line) }))
    .filter(({ index }) => !TOOL_COMMENT.test(added[index]) && added[index].trim() !== '');
  const positional = (count) => {
    const after = candidates.filter(({ index }) => index >= count);

    return (after[0] ?? candidates.at(-1))?.index ?? Math.min(count, added.length - 1);
  };

  if (removed.length * candidates.length > MAX_PAIRS) {
    return removed.map((line, count) => positional(count));
  }

  let floor = 0;

  return removed.map((line, count) => {
    const words = wordsOf(line);
    let best = null;
    let bestScore = 0;

    candidates.forEach((candidate) => {
      const score = candidate.index >= floor ? likeness(words, candidate.words) : 0;

      if (score > bestScore) {
        best = candidate.index;
        bestScore = score;
      }
    });

    const index = best ?? Math.max(positional(count), floor);

    floor = index;

    return index;
  });
}

/**
 * Map the lines of a file before a run to its lines after the run. A line that the run left as it was maps to the line
 * it stands on now, below the TODO comments and the reprinted code above it. A line of a block that the run rewrote
 * maps to the line of the new text that has the most words in common with it (a reprinted object maps to its first
 * line, a moved call to its new form), and a line that the run deleted with nothing in its place maps to the line that
 * now stands there.
 *
 * @param {string} before The text the run read.
 * @param {string} after The text the run wrote, or would write.
 * @returns {(line: number|null|undefined) => number|null} One-based line before, to one-based line after. `null` for
 * a line that is not a positive integer.
 */
export function createLineMap(before, after) {
  // `map[n]` is the line after the run of line `n + 1` before it.
  const map = [];
  const total = Math.max(1, after.split('\n').length - (after.endsWith('\n') ? 1 : 0));
  const changes = diffLines(before, after);
  let next = 1;

  for (let index = 0; index < changes.length;) {
    const change = changes[index];

    if (!change.added && !change.removed) {
      for (let count = 0; count < change.count; count += 1) {
        map.push(next);
        next += 1;
      }

      index += 1;
      continue;
    }

    // A run of removed and added lines, in either order, is one replaced block.
    const removed = [];
    const added = [];

    while (index < changes.length && (changes[index].added || changes[index].removed)) {
      const lines = changes[index].value.split('\n').slice(0, changes[index].count);

      (changes[index].removed ? removed : added).push(...lines);
      index += 1;
    }

    const start = next;

    if (added.length === 0) {
      removed.forEach(() => map.push(Math.min(start, total)));
    } else {
      matchBlock(removed, added).forEach(offset => map.push(start + offset));
    }

    next += added.length;
  }

  return (line) => {
    if (!Number.isInteger(line) || line < 1) {
      return null;
    }

    // A line past the text read (the line after a final line break) maps past the text written.
    return map[line - 1] ?? Math.max(1, line - map.length + total);
  };
}
