import { stringify } from '../../helpers/mixed';

/**
 * Tracks the text a single-line editor opened with when it was seeded from the cell, so the editor
 * can tell an edit the user never changed from one they did. The `handsontable`, autocomplete, and
 * dropdown editors share it: each edits in an `<input type="text">`, which drops a line break the
 * stored value has, so the editor's text cannot be compared with the stored value alone.
 */
export class OpeningText {
  /**
   * The text the editor opened with when it was seeded from the cell, or `null` when it opened with
   * text of its own (a fast edit, `beginEditing('x')`) or is closed. It is the text the input holds,
   * not the stored value.
   *
   * @type {string | null}
   */
  #text: string | null = null;
  /**
   * Whether the input dropped part of the text the editor opened with (a line break).
   *
   * @type {boolean}
   */
  #isLossy = false;
  /**
   * Whether the input dropped part of the text the last `setValue()` call gave it.
   *
   * @type {boolean}
   */
  #lastValueIsLossy = false;

  /**
   * Forgets the opening text, before a new edit begins.
   */
  reset(): void {
    this.#text = null;
  }

  /**
   * Notes whether the input dropped part of a value it was just given.
   *
   * @param {*} given The value passed to `setValue()`.
   * @param {string} held The text the input holds after it.
   */
  noteValue(given: unknown, held: string): void {
    this.#lastValueIsLossy = stringify(given) !== held;
  }

  /**
   * Takes the text the input holds as the opening text, after the editor was seeded from the cell.
   *
   * @param {string} held The text the input holds.
   */
  capture(held: string): void {
    this.#text = held;
    this.#isLossy = this.#lastValueIsLossy;
  }

  /**
   * Takes the text the input holds as the opening text again, after the open editor took the
   * cell's value once more. Does nothing for an editor that opened with text of its own.
   *
   * @param {string} held The text the input holds.
   */
  reseed(held: string): void {
    if (this.#text !== null) {
      this.capture(held);
    }
  }

  /**
   * Tells whether the input still holds the non-empty text it was seeded with from the cell.
   *
   * @param {string} held The text the input holds.
   * @returns {boolean}
   */
  isHeld(held: string): boolean {
    return this.#text !== null && this.#text !== '' && held === this.#text;
  }

  /**
   * Tells whether the editor opened on a value the input could not hold whole, and still holds the
   * text it opened with. An empty opening text counts here: a value made of line breaks only opens
   * as an empty field.
   *
   * @param {string} held The text the input holds.
   * @returns {boolean}
   */
  isHeldLossy(held: string): boolean {
    return this.#isLossy && this.#text !== null && held === this.#text;
  }
}
