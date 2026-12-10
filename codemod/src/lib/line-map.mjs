import { diffLines } from 'diff';

/**
 * The text of a TODO comment that the tool writes. A line of the old text never maps onto one.
 */
const TOOL_COMMENT = /TODO\(handsontable-codemod /;

/**
 * A word of code: a name, a number, or a keyword.
 */
const WORD = /[\p{L}\p{N}_$]+/gu;

/**
 * The most lines the diff of one file may add and remove together before it gives up. A run that rewrites most of a
 * large file would otherwise cost the square of its size; the lines after the run are then unknown.
 */
const MAX_EDIT_LENGTH = 4000;

/**
 * Above this many pairs of lines, a replaced block is mapped by position: comparing every removed line with every added
 * one would cost the square of a reprinted file.
 */
const MAX_PAIRS = 250000;

/**
 * The code of each line of a text, without its `//` and `/* *\/` comments (a block comment is followed across lines).
 * A `//` inside a string cuts the rest of the line too, which only drops words: a line keeps the code before it.
 *
 * @param {string[]} lines The lines.
 * @returns {string[]} The code of each line.
 */
function codeOfLines(lines) {
  let inBlock = false;

  return lines.map((line) => {
    let code = '';
    let at = 0;

    while (at < line.length) {
      if (inBlock) {
        const end = line.indexOf('*/', at);

        if (end === -1) {
          break;
        }

        inBlock = false;
        at = end + 2;
        continue;
      }

      const block = line.indexOf('/*', at);
      const rest = line.indexOf('//', at);

      if (rest !== -1 && (block === -1 || rest < block)) {
        code += line.slice(at, rest);
        break;
      }

      if (block === -1) {
        code += line.slice(at);
        break;
      }

      code += `${line.slice(at, block)} `;
      inBlock = true;
      at = block + 2;
    }

    return code;
  });
}

/**
 * The words of the code of a line.
 *
 * @param {string} code The code of a line, without comments.
 * @returns {Set<string>} The words.
 */
function wordsOf(code) {
  return new Set(code.match(WORD) ?? []);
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
 * Pair the removed lines of a replaced block with its added lines of code, in order: the pairing, among all that keep
 * the order of both lists, with the most words in common (each pair counts its likeness; a line may stay unpaired). A
 * removed line that pairs with nothing takes the next line that a later removed line paired with, so a deleted line
 * maps to the code that took its place; after the last pair it takes the next added line of code, or, when it shares
 * words with the block (it swapped places with a line), the last pair. A block too big to compare maps by position.
 *
 * @param {Array<Set<string>>} removed The words of the removed lines.
 * @param {Array<{index: number, words: Set<string>}>} candidates The added lines of code, with their index in the
 * block.
 * @returns {Array<number|null>} For each removed line, the index in the block of an added line, or `null` when no
 * line of code follows it in the block.
 */
function matchBlock(removed, candidates) {
  const rows = removed.length;
  const columns = candidates.length;

  if (columns === 0) {
    return removed.map(() => null);
  }

  if (rows * columns > MAX_PAIRS) {
    let cursor = 0;

    return removed.map((words, count) => {
      while (cursor < columns - 1 && candidates[cursor].index < count) {
        cursor += 1;
      }

      return candidates[cursor].index;
    });
  }

  // best[r][c]: the most likeness of a pairing of the first r removed lines with the first c candidates.
  const width = columns + 1;
  const best = new Float64Array((rows + 1) * width);
  const score = (row, column) => likeness(removed[row], candidates[column].words);

  for (let row = 1; row <= rows; row += 1) {
    for (let column = 1; column <= columns; column += 1) {
      const paired = score(row - 1, column - 1);

      best[(row * width) + column] = Math.max(
        best[((row - 1) * width) + column],
        best[(row * width) + column - 1],
        paired > 0 ? best[((row - 1) * width) + column - 1] + paired : 0,
      );
    }
  }

  const pairedWith = new Array(rows).fill(null);

  for (let row = rows, column = columns; row > 0 && column > 0;) {
    const here = best[(row * width) + column];
    const paired = score(row - 1, column - 1);

    if (paired > 0 && here === best[((row - 1) * width) + column - 1] + paired) {
      pairedWith[row - 1] = column - 1;
      row -= 1;
      column -= 1;
    } else if (here === best[((row - 1) * width) + column]) {
      row -= 1;
    } else {
      column -= 1;
    }
  }

  // An unpaired line takes the next paired one, and the lines after the last pair take the next candidate in order.
  let next = null;
  const result = new Array(rows);

  for (let row = rows - 1; row >= 0; row -= 1) {
    if (pairedWith[row] !== null) {
      next = pairedWith[row];
    }

    result[row] = next;
  }

  let last = -1;

  return result.map((column, row) => {
    if (pairedWith[row] !== null) {
      last = pairedWith[row];
    }

    if (column !== null) {
      return candidates[column].index;
    }

    // No pair follows: the candidate after the last pair, by place. A line that shares words with the block but could
    // not keep its order (two lines that swapped) stays at the last pair; a line with none was deleted.
    const after = candidates.findIndex(({ index }, at) => at > last && index >= row);

    if (after !== -1) {
      return candidates[after].index;
    }

    return last !== -1 && candidates.some((candidate, at) => score(row, at) > 0) ? candidates[last].index : null;
  });
}

/**
 * Map the lines of a file before a run to its lines after the run. A line that the run left as it was maps to the line
 * it stands on now, below the TODO comments and the reprinted code above it. A line of a block that the run rewrote
 * maps to a line of code of the new block (see `matchBlock()`), never to a blank line, a line that holds only a
 * comment, or a TODO comment of the tool, and a line that the run deleted maps to the next line of code. A lone CR and
 * U+2028 and U+2029 count as line breaks, as the parser counts them.
 *
 * @param {string} before The text the run read.
 * @param {string} after The text the run wrote, or would write.
 * @returns {((line: number|null|undefined) => number|null)|null} One-based line before, to one-based line after (`null`
 * for a line that is not a positive integer), or `null` when the two texts differ too much to diff.
 */
export function createLineMap(before, after) {
  const breaks = /\r(?!\n)|[\u2028\u2029]/g;
  const read = before.replace(breaks, '\n');
  const written = after.replace(breaks, '\n');
  const changes = diffLines(read, written, { maxEditLength: MAX_EDIT_LENGTH });

  if (!changes) {
    return null;
  }

  const readCode = codeOfLines(read.split('\n'));
  const writtenLines = written.split('\n');
  const writtenCode = codeOfLines(writtenLines);
  // A line of code holds a word outside its comments and is no TODO comment of the tool (a JSX comment has braces).
  const isCode = writtenLines.map((line, index) => !TOOL_COMMENT.test(line)
    && /[\p{L}\p{N}_$]/u.test(writtenCode[index]));
  const total = Math.max(1, writtenLines.length - (written.endsWith('\n') ? 1 : 0));
  const nextCode = (line) => {
    for (let at = line; at <= total; at += 1) {
      if (isCode[at - 1]) {
        return at;
      }
    }

    return Math.min(line, total);
  };
  // `map[n]` is the line after the run of line `n + 1` before it.
  const map = [];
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
    let removed = 0;
    let added = 0;

    while (index < changes.length && (changes[index].added || changes[index].removed)) {
      if (changes[index].removed) {
        removed += changes[index].count;
      } else {
        added += changes[index].count;
      }

      index += 1;
    }

    const start = next;
    const words = readCode.slice(map.length, map.length + removed).map(wordsOf);
    const candidates = [];

    for (let offset = 0; offset < added; offset += 1) {
      if (isCode[start + offset - 1]) {
        candidates.push({ index: offset, words: wordsOf(writtenCode[start + offset - 1]) });
      }
    }

    matchBlock(words, candidates).forEach((offset) => {
      map.push(offset === null ? nextCode(start + added) : start + offset);
    });
    next += added;
  }

  return (line) => {
    if (!Number.isInteger(line) || line < 1) {
      return null;
    }

    // A line past the text read (the line after a final line break) maps past the text written.
    return map[line - 1] ?? Math.max(1, line - map.length + total);
  };
}
