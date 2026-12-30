/**
 * SheetClip - Spreadsheet Clipboard Parser.
 * version 0.2
 *
 * This tiny library transforms JavaScript arrays to strings that are pasteable by LibreOffice, OpenOffice,
 * Google Docs and Microsoft Excel.
 *
 * Copyright 2012, Marcin Warpechowski
 * Licensed under the MIT license.
 * http://github.com/warpech/sheetclip/
 */

const regUniversalNewLine = /^(\r\n|\n\r|\r|\n)/;
const regNextCellNoQuotes = /^[^\t\r\n]+/;
const regNextEmptyCell = /^\t/;

/**
 * The last rejected close, as input lengths left at the tab that ruled it out and at the closing quote.
 * A later cell with the same quote parity reaches the same closing quote, so it needs no scan up to the
 * tab, and after the tab it needs a scan only up to its own balancing tab.
 */
interface Rejection {
  lengthAtTab: number;
  lengthAtClose: number;
}

/**
 * Locate the structural closing `"` for a quoted cell starting at `str[0]`. A structural close is a
 * `"` that is followed by a separator (`\t`, `\r`, `\n`) or end-of-string and is not part of an
 * escaped pair `""`.
 *
 * A cell with bare quotes can also be plain text that only starts with a quoted word. When the quotes
 * are balanced both at an earlier tab and at the candidate close, the text is a run of separate
 * cells, so no structural close is reported. Line breaks don't count, because wrapped text can be
 * balanced at a line break (two inch marks on two lines).
 *
 * @param {string} str Remaining input where `str[0]` is the first char after the opening `"`.
 * @param {Rejection} rejection Last rejected close for this quote parity. Updated on each new rejection.
 * @returns {number} Index of the structural closing `"` within `str`, or -1 when not found.
 */
function findQuoteCloseIndex(str: string, rejection: Rejection) {
  if (str.length >= rejection.lengthAtTab) {
    return -1;
  }

  let i = 0;
  let quoteCount = 1; // The opening quote.
  let balancedTabIndex = -1;

  while (i < str.length) {
    if (str[i] === '"') {
      if (str[i + 1] === '"') {
        quoteCount += 2;
        i += 2;
        continue;
      }

      quoteCount += 1;

      const next = str[i + 1];

      if (next === undefined || next === '\t' || next === '\r' || next === '\n') {
        if (balancedTabIndex !== -1 && quoteCount % 2 === 0) {
          rejection.lengthAtTab = str.length - balancedTabIndex;
          rejection.lengthAtClose = str.length - i;

          return -1;
        }

        return i;
      }

    } else if (balancedTabIndex === -1 && quoteCount % 2 === 0 && str[i] === '\t') {
      balancedTabIndex = i;

      // The tab is before an already rejected close, so this cell ends up there too.
      if (str.length - i > rejection.lengthAtClose) {
        rejection.lengthAtTab = str.length - i;

        return -1;
      }
    }

    i += 1;
  }

  return -1;
}

/**
 * Decode spreadsheet string into array.
 *
 * @param {string} str The string to parse.
 * @returns {Array}
 */
export function parse(str: string) {
  const arr = [['']];

  if (str.length === 0) {
    return arr;
  }

  let column = 0;
  let row = 0;
  let lastLength;
  // One per quote parity, so that rejected quoted cells don't all scan to the same closing quote.
  const rejections = [
    { lengthAtTab: Infinity, lengthAtClose: Infinity },
    { lengthAtTab: Infinity, lengthAtClose: Infinity },
  ];
  let quoteParity = 0;

  while (str.length > 0) {
    if (lastLength === str.length) {
      // In the case If in last cycle we didn't match anything, we have to leave the infinite loop
      break;
    }

    lastLength = str.length;

    if (str.match(regNextEmptyCell)) {
      str = str.replace(regNextEmptyCell, '');

      column += 1;
      arr[row][column] = '';

    } else if (str.match(regUniversalNewLine)) {
      str = str.replace(regUniversalNewLine, '');
      column = 0;
      row += 1;

      arr[row] = [''];

    } else {
      let nextCell = '';

      if (str.startsWith('"')) {
        const closeIndex = findQuoteCloseIndex(str.slice(1), rejections[quoteParity]);

        if (closeIndex !== -1) {
          // Properly terminated quoted cell: read content up to the structural close, decoding
          // escaped `""` to literal `"` and preserving any bare `"` chars that appear mid-cell.
          let i = 0;
          const content = str.slice(1);

          while (i < closeIndex) {
            if (content[i] === '"' && content[i + 1] === '"') {
              nextCell += '"';
              i += 2;
            } else {
              nextCell += content[i];
              i += 1;
            }
          }

          str = str.slice(closeIndex + 2);

        } else {
          // Fallback for malformed input without a structural closing quote: keep the legacy
          // behavior of consuming quotes by parity and halving runs of `"` chars.
          let quoteNo = 0;
          let isStillCell = true;

          while (isStillCell) {
            const nextChar = str.slice(0, 1);

            if (nextChar === '"') {
              quoteNo += 1;
            }

            nextCell += nextChar;

            str = str.slice(1);

            if (str.length === 0 || (str.match(/^[\t\r\n]/) && quoteNo % 2 === 0)) {
              isStillCell = false;
            }
          }

          nextCell = nextCell.replace(/^"/, '').replace(/"$/, '')
            .replace(/["]*/g, match => (new Array(Math.floor(match.length / 2))).fill('"').join(''));
        }

      } else {
        const matchedText = str.match(regNextCellNoQuotes);

        nextCell = matchedText ? matchedText[0] : '';
        str = str.slice(nextCell.length);
        // Quoted cells use up quotes in pairs, so only unquoted ones change the parity.
        quoteParity = (quoteParity + nextCell.split('"').length - 1) % 2;
      }

      arr[row][column] = nextCell;
    }

  }

  return arr;
}

/**
 * Encode array into valid spreadsheet string.
 *
 * @param {Array} arr An array of arrays to stringify.
 * @returns {string}
 */
export function stringify(arr: unknown[][]) {
  let r;
  let rLen;
  let c;
  let cLen;
  let str = '';
  let val;

  for (r = 0, rLen = arr.length; r < rLen; r += 1) {
    cLen = arr[r].length;

    for (c = 0; c < cLen; c += 1) {
      if (c > 0) {
        str += '\t';
      }
      val = arr[r][c];

      if (typeof val === 'string') {
        if (val.indexOf('\n') > -1) {
          str += `"${val.replaceAll('"', '""')}"`;
        } else {
          str += val;
        }

      } else if (val === null || val === undefined) { // undefined resolves to undefined
        str += '';

      } else {
        str += val;
      }
    }

    if (r !== rLen - 1) {
      str += '\n';
    }
  }

  return str;
}
