/**
 * The items a navigator moves over, read on every move: the open menu's list can change between
 * two keys (a submenu closes, a `hidden()` answer changes on the next open).
 */
export interface MenuNavigatorOptions {
  /**
   * Returns the number of items in the list.
   */
  size(): number;
  /**
   * Tells whether the item can become the current one. A separator cannot, and neither can an item
   * that disables its selection. A disabled item can: it stays reachable and says it is disabled.
   */
  isReachable(index: number): boolean;
  /**
   * Makes the item the current one: draws it and moves the focus to it.
   */
  onItemSelect(index: number): void;
  /**
   * Leaves the list with no current item.
   */
  onClear(): void;
}

/**
 * The controller that moves the current item of a menu.
 */
export interface MenuNavigator {
  toFirstItem(): void;
  toLastItem(): void;
  toNextItem(): void;
  toPreviousItem(): void;
  toNextPage(pageSize: number): void;
  toPreviousPage(pageSize: number): void;
  setCurrentPage(index: number): void;
  setPageCursorAt(index: number): void;
  getCurrentPage(): number;
  getSize(): number;
  clear(): void;
}

/**
 * Creates the navigator of a menu: the current item, moved by the keyboard, with wrapping.
 *
 * The page cursor is where the next relative move starts from. A pointer that rests on an item moves it
 * (`setPageCursorAt()`) without making that item current, so an arrow key pressed then moves from the item
 * under the pointer, as it did when the menu was a grid.
 *
 * @param {MenuNavigatorOptions} options The options.
 * @returns {MenuNavigator}
 */
export function createMenuNavigator({ size, isReachable, onItemSelect, onClear }: MenuNavigatorOptions): MenuNavigator {
  let cursor = -1;

  /**
   * Finds the first reachable item from `start` in `direction`, wrapping around once.
   *
   * @param {number} start The index the search starts at (included).
   * @param {number} direction `1` or `-1`.
   * @returns {number} The index, or `-1` when no item is reachable.
   */
  const findReachable = (start: number, direction: number): number => {
    const count = size();

    for (let step = 0; step < count; step++) {
      const index = (((start + (step * direction)) % count) + count) % count;

      if (isReachable(index)) {
        return index;
      }
    }

    return -1;
  };

  /**
   * Makes an item current.
   *
   * @param {number} index The item.
   */
  const select = (index: number) => {
    if (index < 0) {
      return;
    }

    cursor = index;
    onItemSelect(index);
  };

  /**
   * Finds the reachable item a page move lands on: the one nearest its target on the way back to the start,
   * and past the target only when none is there. A page move never wraps.
   *
   * @param {number} from The index the move starts at.
   * @param {number} target The target index, clamped to the list.
   * @returns {number}
   */
  const findPageTarget = (from: number, target: number): number => {
    // Already at the end the move goes to: the item stays current. It is selected again, because the cursor may be
    // an item the pointer rests on, which a hover does not make current.
    if (target === from) {
      return from;
    }

    const direction = target >= from ? -1 : 1;

    for (let index = target; index !== from; index += direction) {
      if (isReachable(index)) {
        return index;
      }
    }

    for (let index = target - direction; index >= 0 && index < size(); index -= direction) {
      if (isReachable(index)) {
        return index;
      }
    }

    return from;
  };

  return {
    toFirstItem: () => select(findReachable(0, 1)),
    toLastItem: () => select(findReachable(size() - 1, -1)),
    toNextItem: () => select(findReachable(cursor < 0 ? 0 : cursor + 1, 1)),
    toPreviousItem: () => select(findReachable(cursor < 0 ? size() - 1 : cursor - 1, -1)),
    toNextPage(pageSize: number) {
      if (cursor < 0) {
        select(findReachable(size() - 1, -1));

        return;
      }

      select(findPageTarget(cursor, Math.min(size() - 1, cursor + Math.max(1, pageSize))));
    },
    toPreviousPage(pageSize: number) {
      if (cursor < 0) {
        select(findReachable(0, 1));

        return;
      }

      select(findPageTarget(cursor, Math.max(0, cursor - Math.max(1, pageSize))));
    },
    setCurrentPage(index: number) {
      if (index >= 0 && index < size() && isReachable(index)) {
        select(index);
      }
    },
    setPageCursorAt(index: number) {
      cursor = index;
    },
    // The page cursor, as the paginator the menu used until 20.0 reported it: a hover moves it.
    getCurrentPage: () => cursor,
    getSize: () => size(),
    clear() {
      cursor = -1;
      onClear();
    },
  };
}
