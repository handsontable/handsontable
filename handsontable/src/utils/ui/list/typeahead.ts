import { localeLowerCase } from '../../../helpers/string';
import type { Typeahead, TypeaheadOptions } from './types';

/**
 * How long, in milliseconds, typed characters keep adding to one search.
 */
const DEFAULT_TIMEOUT = 500;

/**
 * Creates the typeahead of a list: the user types the start of an item's label and the item
 * becomes current.
 *
 * Characters typed within `timeout` of each other build one search, matched against the start of
 * each label, case-insensitively. The search starts at the current item, so typing more letters
 * keeps the current item while it still matches. Typing the same character again moves to the
 * next item that starts with it. The search wraps and skips the items `isReachable()` refuses.
 *
 * @param {TypeaheadOptions} options The typeahead options.
 * @returns {Typeahead}
 */
export function createTypeahead(options: TypeaheadOptions): Typeahead {
  const { getCount, getLabel, isReachable, timeout = DEFAULT_TIMEOUT, now = () => Date.now() } = options;
  // One entry per keystroke, not per code unit: `İ` lowercases to two code units and an emoji is a
  // surrogate pair, and both are still one typed character.
  let typed: string[] = [];
  let lastTypedAt = -Infinity;

  /**
   * Finds the first reachable item, from `start` on and wrapping, whose label starts with `query`.
   *
   * @param {string} query The lowercased query.
   * @param {number} start The first index to try.
   * @returns {number} The index, or `-1`.
   */
  const findFrom = (query: string, start: number): number => {
    const count = getCount();

    for (let offset = 0; offset < count; offset += 1) {
      const index = (start + offset) % count;

      if (isReachable(index) && localeLowerCase(getLabel(index)).startsWith(query)) {
        return index;
      }
    }

    return -1;
  };

  return {
    search: (character, from) => {
      const time = now();

      if (time - lastTypedAt > timeout) {
        typed = [];
      }

      lastTypedAt = time;
      typed.push(localeLowerCase(character));

      const isRepeat = typed.length > 1 && typed.every(entry => entry === typed[0]);
      const query = isRepeat ? typed[0] : typed.join('');
      // A repeated character moves on to the next match; a longer query keeps the current item
      // while it still matches.
      const start = isRepeat || typed.length === 1 ? from + 1 : Math.max(from, 0);

      return getCount() === 0 ? -1 : findFrom(query, Math.max(start, 0) % getCount());
    },
    reset: () => {
      typed = [];
      lastTypedAt = -Infinity;
    },
  };
}
