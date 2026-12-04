import type { ActiveItemModel, ActiveItemModelOptions } from './types';

/**
 * The number of items a Page Up or a Page Down moves when the owner gives no page size.
 */
const DEFAULT_PAGE_SIZE = 10;

/**
 * Creates the model that tracks which item of a list is current. It holds an index and no DOM: the
 * owner draws the current item and moves the focus, or writes `aria-activedescendant`.
 *
 * A move skips every item `isReachable()` refuses (a separator). It wraps from the last item to the
 * first and back only with `wrap`. A move that lands on the current item changes nothing and
 * returns `false`.
 *
 * @param {ActiveItemModelOptions} options The model options.
 * @returns {ActiveItemModel}
 */
export function createActiveItemModel(options: ActiveItemModelOptions): ActiveItemModel {
  const { getCount, isReachable, wrap = false, getPageSize = () => DEFAULT_PAGE_SIZE, onChange } = options;
  let active = -1;

  /**
   * Returns the current item as the moves see it. An index the list no longer has (it shrank
   * since the owner last set one) counts as no current item, so a move starts over from the end
   * it heads for instead of going nowhere.
   *
   * @returns {number}
   */
  const current = (): number => (active < getCount() ? active : -1);

  const commit = (index: number): boolean => {
    if (index === -1 || index === active) {
      return false;
    }

    const previous = active;

    active = index;
    onChange?.(active, previous);

    return true;
  };

  /**
   * Finds the nearest reachable item, starting at `from` and stepping by `step`.
   *
   * @param {number} from The first index to try.
   * @param {number} step `1` to move toward the end, `-1` toward the start.
   * @returns {number} The index, or `-1` when no item is reachable that way.
   */
  const seek = (from: number, step: 1 | -1): number => {
    const count = getCount();
    let index = from;

    for (let visited = 0; visited < count; visited += 1) {
      if (index < 0 || index >= count) {
        if (!wrap) {
          return -1;
        }

        index = (index + count) % count;
      }

      if (isReachable(index)) {
        return index;
      }

      index += step;
    }

    return -1;
  };

  /**
   * Finds the nearest reachable item from `from` to `to`, both included, without wrapping.
   *
   * @param {number} from The first index to try.
   * @param {number} to The last index to try.
   * @returns {number} The index, or `-1`.
   */
  const seekBetween = (from: number, to: number): number => {
    const step = from <= to ? 1 : -1;

    for (let index = from; step === 1 ? index <= to : index >= to; index += step) {
      if (isReachable(index)) {
        return index;
      }
    }

    return -1;
  };

  /**
   * Finds where a page move lands: the reachable item closest to `target` on the way back to the
   * current item (which is left out), and else the closest one past `target`. A page move never
   * wraps.
   *
   * @param {number} target The index the move aims at.
   * @param {1|-1} direction `1` for Page Down, `-1` for Page Up.
   * @returns {number} The index, or `-1`.
   */
  const pageTarget = (target: number, direction: 1 | -1): number => {
    const count = getCount();

    if (count === 0) {
      return -1;
    }

    const clamp = (index: number) => Math.max(0, Math.min(count - 1, index));
    const bounded = clamp(target);
    const start = direction === 1 ? 0 : count - 1;
    const from = current();
    const back = from === -1 ? start : clamp(from + direction);
    const onTheWay = seekBetween(bounded, back);
    const beyond = bounded + direction;

    if (onTheWay !== -1 || beyond < 0 || beyond >= count) {
      return onTheWay;
    }

    return seekBetween(beyond, direction === 1 ? count - 1 : 0);
  };

  return {
    getActive: () => active,
    setActive: index => (index >= 0 && index < getCount() && isReachable(index) ? commit(index) : false),
    clear: () => {
      if (active === -1) {
        return;
      }

      const previous = active;

      active = -1;
      onChange?.(-1, previous);
    },
    toNext: () => commit(seek(current() + 1, 1)),
    toPrevious: () => commit(seek(current() === -1 ? getCount() - 1 : current() - 1, -1)),
    toFirst: () => commit(seek(0, 1)),
    toLast: () => commit(seek(getCount() - 1, -1)),
    toNextPage: () => commit(pageTarget(current() === -1 ? getPageSize() - 1 : current() + getPageSize(), 1)),
    toPreviousPage: () => commit(pageTarget(current() === -1 ? 0 : current() - getPageSize(), -1)),
  };
}
