import { KEY as SEPARATOR_NAME } from '../../../../../utils/menu/predefinedItems/separator';
import type { HotInstance } from '../../../../../core/types';
import { toMenuEntries } from '../menu';
import { separator } from '../menus';
import type { PivotMenuItem } from '../menus';

/**
 * The grid the entries take the icon of a check mark from. No test here renders a checked entry.
 */
const hot = {} as HotInstance;

/**
 * Returns an entry without its renderer, to compare the plain values.
 *
 * @param {PivotMenuItem} entry The entry.
 * @returns {object}
 */
function plain(entry: PivotMenuItem): Record<string, unknown> {
  const { renderer, submenu, ...rest } = entry;

  return submenu ? { ...rest, submenu: { items: submenu.items.map(plain) } } : rest;
}

describe('toMenuEntries', () => {
  it('keeps the key, name, disabled, and checked, and runs the callback of the item', () => {
    const callback = jest.fn();
    const entries = toMenuEntries(
      hot, [{ key: 'remove', name: 'Remove', disabled: true, checked: false, callback }]
    );

    expect(entries.map(plain)).toEqual([
      { key: 'remove', name: 'Remove', disabled: true, checked: false, callback: expect.any(Function) },
    ]);

    // The menu calls a callback with its own arguments (key, selection, event); none reaches the item.
    (entries[0]?.callback as (...args: unknown[]) => void)('remove', [], new Event('mousedown'));
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith();
  });

  it('returns new objects and leaves the builder items as they were', () => {
    const item: PivotMenuItem = { key: 'a:b', name: 'A', checked: true, submenu: { items: [{ key: 'c', name: 'C' }] } };
    const [entry] = toMenuEntries(hot, [item]);

    expect(entry).not.toBe(item);
    expect(item).toEqual({ key: 'a:b', name: 'A', checked: true, submenu: { items: [{ key: 'c', name: 'C' }] } });
  });

  it('drops checked and radio from a submenu parent, and keeps them on its commands', () => {
    const entries = toMenuEntries(hot, [{
      key: 'show_as',
      name: 'Show values as',
      checked: true,
      radio: true,
      submenu: { items: [{ key: 'pct', name: '% of Grand Total', checked: true, radio: true }] },
    }]);

    expect(entries[0]).not.toHaveProperty('checked');
    expect(entries[0]).not.toHaveProperty('radio');
    expect(entries[0]?.submenu?.items[0]).toMatchObject({ checked: true, radio: true });
  });

  it('turns separators into separator entries with unique keys', () => {
    const entries = toMenuEntries(hot, [separator(), { key: 'remove', name: 'Remove' }, separator()]);

    expect(entries.map(plain)).toEqual([
      { key: 'item_0', name: SEPARATOR_NAME },
      { key: 'remove', name: 'Remove' },
      { key: 'item_2', name: SEPARATOR_NAME },
    ]);
    expect(entries[0]).not.toHaveProperty('renderer');
  });

  it('keys the children of a submenu parent:child', () => {
    const entries = toMenuEntries(hot, [{
      key: 'add_to_values',
      name: 'Add to Values',
      submenu: { items: [{ key: 'agg_sum', name: 'Sum' }, separator()] },
    }]);

    expect(entries.map(plain)).toEqual([{
      key: 'add_to_values',
      name: 'Add to Values',
      submenu: {
        items: [
          { key: 'add_to_values:agg_sum', name: 'Sum' },
          { key: 'add_to_values:item_1', name: SEPARATOR_NAME },
        ],
      },
    }]);
  });

  it('keys the items of one level under the key path of their owner', () => {
    expect(toMenuEntries(hot, [{ key: 'filter', name: 'Filter Region…' }], 'row_0').map(plain)).toEqual([
      { key: 'row_0:filter', name: 'Filter Region…' },
    ]);
  });

  it('replaces the separator of key paths inside a builder key (toKeySegment)', () => {
    const entries = toMenuEntries(
      hot, [{ key: 'a:b', name: 'A', submenu: { items: [{ key: 'c:d:e', name: 'C' }] } }]
    );

    expect(entries[0]?.key).toBe('a_b');
    expect(entries[0]?.submenu?.items[0]?.key).toBe('a_b:c_d_e');
  });

  it('keys an item without a key by its index', () => {
    const entries = toMenuEntries(hot, [{ key: 'first', name: 'First' }, { name: 'Second' }]);

    expect(entries.map(entry => entry.key)).toEqual(['first', 'item_1']);
  });

  it('keeps submenus at any depth, each command with its own callback', () => {
    const callback = jest.fn();
    const entries = toMenuEntries(hot, [{
      key: 'a',
      name: 'A',
      submenu: { items: [{ key: 'b', name: 'B', submenu: { items: [{ key: 'c', name: 'C', callback }] } }] },
    }]);
    const leaf = entries[0]?.submenu?.items[0]?.submenu?.items[0];

    expect(leaf?.key).toBe('a:b:c');
    expect(entries[0]).not.toHaveProperty('callback');
    leaf?.callback?.();
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('renders the name as text, never as markup', () => {
    const [entry] = toMenuEntries(hot, [{ key: 'field', name: '<b>Region</b>' }]);
    const wrapper = document.createElement('div');

    (entry?.renderer as unknown as (menuHot: unknown, element: HTMLElement) => HTMLElement)(hot, wrapper);

    expect(wrapper.textContent).toBe('<b>Region</b>');
    expect(wrapper.querySelector('b')).toBeNull();
    expect(wrapper.querySelector('.selected')).toBeNull();
  });
});
