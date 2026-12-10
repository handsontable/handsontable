import { diffLines } from 'diff';

/**
 * The text of a TODO comment that the tool writes. A line of the old text never maps onto one.
 */
const TOOL_COMMENT = /TODO\(handsontable-codemod /;

/**
 * A line that holds only a comment, or the inside of a block comment. A line of code never maps onto one.
 */
const COMMENT_ONLY = /^\s*(?:\/\/|\/\*|\*)/;

/**
 * The most lines the diff of one file may add and remove together before it gives up. A run that rewrites most of a
 * large file would otherwise cost the square of its size; the lines after the run are then unknown (`null`).
 */
const MAX_EDIT_LENGTH = 4000;

/**
 * Above this many pairs of lines, a replaced block is mapped by position: comparing every removed line with every added
 * one would cost the square of a reprinted file.
 */
const MAX_PAIRS = 250000;

/**
 * The words of the code of a line: names, numbers, and keywords, without the text of a comment on it.
 *
 * @param {string} line A line of text.
 * @returns {Set<string>} The words.
 */
function wordsOf(line) {
  const code = line.replace(/\/\*.*?\*\//g, ' ').replace(/\/\/.*$/, '');

  return new Set(code.match(/[\p{L}\p{N}_$]+/gu) ?? []);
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
 * Where the removed lines of a replaced block went, in the order of the block, onto lines of code only: never a blank
 * line, a comment line, or a TODO comment of the tool. When the block has as many such lines as removed lines, they
 * pair in order. Otherwise each removed line takes, among the lines at or after the one the previous line took, the one
 * with the most words in common (the nearest to its own place on a tie), and a line with no word in common takes the
 * next one by place. A block with no line of code gives `null` for each line, and the caller maps it past the block.
 *
 * @param {string[]} removed The removed lines.
 * @param {string[]} added The added lines.
 * @returns {Array<number|null>} For each removed line, the zero-based index of an added line, or `null`.
 */
function matchBlock(removed, added) {
  const candidates = [];

  added.forEach((line, index) => {
    if (line.trim() !== '' && !TOOL_COMMENT.test(line) && !COMMENT_ONLY.test(line)) {
      candidates.push({ index, words: wordsOf(line) });
    }
  });

  if (candidates.length === 0) {
    return removed.map(() => null);
  }

  if (removed.length === candidates.length) {
    return candidates.map(({ index }) => index);
  }

  // The first candidate at or after a position, found with a pointer that only moves forward, so it stays linear.
  let cursor = 0;
  const atOrAfter = (position) => {
    while (cursor < candidates.length - 1 && candidates[cursor].index < position) {
      cursor += 1;
    }

    return cursor;
  };

  if (removed.length * candidates.length > MAX_PAIRS) {
    return removed.map((line, count) => candidates[atOrAfter(count)].index);
  }

  let floor = 0;

  return removed.map((line, count) => {
    const words = wordsOf(line);
    let best = -1;
    let bestScore = 0;

    for (let at = floor; at < candidates.length; at += 1) {
      const score = likeness(words, candidates[at].words);
      const nearer = score > 0 && score === bestScore
        && Math.abs(candidates[at].index - count) < Math.abs(candidates[best].index - count);

      if (score > bestScore || nearer) {
        best = at;
        bestScore = score;
      }
    }

    const chosen = best === -1 ? Math.max(atOrAfter(count), floor) : best;
    // The next line starts after this one while a candidate is left for each line that follows.
    const left = candidates.length - chosen - 1;

    floor = left >= removed.length - count - 1 ? chosen + 1 : chosen;
    floor = Math.min(floor, candidates.length - 1);

    return candidates[chosen].index;
  });
}

/**
 * Map the lines of a file before a run to its lines after the run. A line that the run left as it was maps to the line
 * it stands on now, below the TODO comments and the reprinted code above it. A line of a block that the run rewrote
 * maps to a line of code of the new block (see `matchBlock()`: a reprinted object maps to its first line, a moved call
 * to its new form), and a line that the run deleted with no code in its place maps to the line after the block. A lone
 * CR counts as a line break, as the parser counts it.
 *
 * @param {string} before The text the run read.
 * @param {string} after The text the run wrote, or would write.
 * @returns {(line: number|null|undefined) => number|null} One-based line before, to one-based line after. `null` for
 * a line that is not a positive integer, and for every line when the two texts differ too much to diff.
 */
export function createLineMap(before, after) {
  const lone = /\r(?!\n)/g;
  const read = before.replace(lone, '\n');
  const written = after.replace(lone, '\n');
  const changes = diffLines(read, written, { maxEditLength: MAX_EDIT_LENGTH });

  if (!changes) {
    return () => null;
  }

  // `map[n]` is the line after the run of line `n + 1` before it.
  const map = [];
  const total = Math.max(1, written.split('\n').length - (written.endsWith('\n') ? 1 : 0));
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
    const past = Math.min(start + added.length, total);

    matchBlock(removed, added).forEach(offset => map.push(offset === null ? past : start + offset));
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
