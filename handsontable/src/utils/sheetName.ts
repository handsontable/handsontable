import { splitIntoCharacters } from '../helpers/string';

/**
 * The longest a sheet name may be, counted in characters rather than in UTF-16 units so an
 * emoji or an accented letter costs the same as a plain one.
 *
 * @type {number}
 */
export const MAX_SHEET_NAME_LENGTH = 50;

/**
 * Cuts a name to the length limit without trimming it, for a value still being typed.
 *
 * @param {string} name The name as typed.
 * @param {number} [limit] The longest the result may be.
 * @returns {string} The name, no longer than the limit.
 */
export function truncateSheetName(name: string, limit: number = MAX_SHEET_NAME_LENGTH): string {
  const characters = splitIntoCharacters(name);

  return characters.length <= limit ? name : characters.slice(0, limit).join('');
}

/**
 * Matches a character a reader can see: anything but white space and the invisible format characters
 * (zero-width spaces and joiners, bidi marks and isolates, the word joiner).
 *
 * @type {RegExp}
 */
const VISIBLE_CHARACTER = /[^\s\p{Cf}]/u;

/**
 * Matches a run of line breaks and other control characters (`\p{Cc}`, the line and paragraph separators).
 *
 * @type {RegExp}
 */
const CONTROL_CHARACTERS = /[\p{Cc}\u2028\u2029]+/gu;

/**
 * Trims a name and cuts it to the length limit. A run of line breaks or other control characters becomes
 * one space: the rename input is a single line and drops them, so a stored `A\nB` read back from the input
 * as `AB`, and confirming the rename unchanged renamed the sheet. A name with no visible character comes
 * back empty, the way a blank one does, so it cannot label a tab that looks blank.
 *
 * @param {string} name The requested name.
 * @param {number} [limit] The longest the result may be.
 * @returns {string} The name as it may be stored, or `''`.
 */
export function clampSheetName(name: string, limit: number = MAX_SHEET_NAME_LENGTH): string {
  const clamped = truncateSheetName(name.replace(CONTROL_CHARACTERS, ' ').trim(), limit).trim();

  return VISIBLE_CHARACTER.test(clamped) ? clamped : '';
}
