import { createMenuNavigator } from '../navigator';

/**
 * Builds a navigator over a list of item kinds: `item`, `disabled` (reachable), and `skip` (a separator, or an
 * item that disables its selection).
 *
 * @param {string[]} kinds The kind of each item.
 * @returns {object} The navigator and the list of the items it selected.
 */
function createNavigator(kinds: string[]) {
  const selected: number[] = [];
  let cleared = 0;
  const navigator = createMenuNavigator({
    size: () => kinds.length,
    isReachable: index => kinds[index] !== 'skip',
    onItemSelect: (index) => {
      selected.push(index);
    },
    onClear: () => {
      cleared += 1;
    },
  });

  return { navigator, selected, cleared: () => cleared };
}

describe('Menu navigator', () => {
  it('stops on a disabled item, and skips separators and items that disable their selection', () => {
    const { navigator, selected } = createNavigator(['item', 'disabled', 'skip', 'item', 'disabled']);

    navigator.toNextItem();
    navigator.toNextItem();
    navigator.toNextItem();
    navigator.toNextItem();

    expect(selected).toEqual([0, 1, 3, 4]);
  });

  it('stays on the first item on a page up, and on the last one on a page down', () => {
    const { navigator, selected } = createNavigator(['item', 'item', 'item', 'item', 'item']);

    navigator.toFirstItem();
    navigator.toPreviousPage(3);
    navigator.toLastItem();
    navigator.toNextPage(3);

    expect(selected).toEqual([0, 0, 4, 4]);
  });

  it('wraps around at both ends', () => {
    const { navigator, selected } = createNavigator(['item', 'skip', 'item']);

    navigator.toLastItem();
    navigator.toNextItem();
    navigator.toPreviousItem();

    expect(selected).toEqual([2, 0, 2]);
  });

  it('starts from the first item, or the last one, when no item is current', () => {
    const first = createNavigator(['skip', 'item', 'item']);
    const last = createNavigator(['item', 'item', 'skip']);

    first.navigator.toNextItem();
    last.navigator.toPreviousItem();

    expect(first.selected).toEqual([1]);
    expect(last.selected).toEqual([1]);
  });

  it('selects nothing in a list with no reachable item', () => {
    const { navigator, selected } = createNavigator(['skip', 'skip']);

    navigator.toFirstItem();
    navigator.toNextItem();
    navigator.toLastItem();

    expect(selected).toEqual([]);
    expect(navigator.getCurrentPage()).toBe(-1);
  });

  it('moves by a page without wrapping, and lands on the reachable item nearest its target', () => {
    const { navigator, selected } = createNavigator(['item', 'item', 'item', 'skip', 'item', 'item']);

    navigator.toFirstItem();
    navigator.toNextPage(3);
    navigator.toNextPage(3);
    navigator.toNextPage(3);
    navigator.toPreviousPage(10);

    expect(selected).toEqual([0, 2, 5, 5, 0]);
  });

  it('lands past its target on a page move when nothing up to the target is reachable', () => {
    const { navigator, selected } = createNavigator(['item', 'skip', 'item']);

    navigator.toFirstItem();
    // The target (index 1) is a separator and so is everything between it and the start.
    navigator.toNextPage(1);
    navigator.toPreviousPage(1);

    expect(selected).toEqual([0, 2, 0]);
  });

  it('stays where it is on a page move when no other item is reachable', () => {
    const { navigator, selected } = createNavigator(['skip', 'item', 'skip', 'skip']);

    navigator.toFirstItem();
    navigator.toNextPage(1);
    navigator.toPreviousPage(1);

    expect(selected).toEqual([1, 1, 1]);
  });

  it('reports the page cursor, which a hover moves without making the item current', () => {
    const { navigator, selected } = createNavigator(['item', 'item', 'item', 'item']);

    navigator.toFirstItem();
    navigator.setPageCursorAt(2);

    expect(navigator.getCurrentPage()).toBe(2);

    navigator.toNextItem();

    expect(selected).toEqual([0, 3]);
    expect(navigator.getCurrentPage()).toBe(3);
  });

  it('makes a reachable item current through setCurrentPage(), and ignores any other index', () => {
    const { navigator, selected } = createNavigator(['item', 'skip', 'disabled']);

    navigator.setCurrentPage(1);
    navigator.setCurrentPage(7);
    navigator.setCurrentPage(-1);
    navigator.setCurrentPage(2);

    expect(selected).toEqual([2]);
  });

  it('leaves no current item after clear()', () => {
    const { navigator, cleared } = createNavigator(['item', 'item']);

    navigator.toLastItem();
    navigator.clear();

    expect(navigator.getCurrentPage()).toBe(-1);
    expect(cleared()).toBe(1);
  });
});
