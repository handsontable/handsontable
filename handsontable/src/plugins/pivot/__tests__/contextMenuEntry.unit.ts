import {
  CREATE_PIVOT_CURRENT_KEY, CREATE_PIVOT_KEY, CREATE_PIVOT_NEW_SHEET_KEY, createPivotEntry,
} from '../ui/contextMenu';
import * as C from '../../../i18n/constants';
import type { HotInstance } from '../../../core/types';

const hot = { getTranslatedPhrase: (key: string) => `phrase:${key}` } as unknown as HotInstance;

describe('the "Create pivot table" context menu entry', () => {
  it('is one command without sheet tabs', () => {
    const show = jest.fn();
    const entry = createPivotEntry(hot, { hasSheets: false, isShown: () => false, show });

    expect(entry.key).toBe(CREATE_PIVOT_KEY);
    expect(entry.name()).toBe(`phrase:${C.PIVOT_CREATE_PIVOT_TABLE}`);
    expect(entry.submenu).toBeUndefined();

    entry.callback?.();
    expect(show).toHaveBeenCalledWith('current');
  });

  it('opens a submenu with the two destinations with sheet tabs', () => {
    const show = jest.fn();
    const entry = createPivotEntry(hot, { hasSheets: true, isShown: () => false, show });
    const items = entry.submenu?.items ?? [];

    expect(entry.callback).toBeUndefined();
    expect(items.map(item => item.key)).toEqual([CREATE_PIVOT_CURRENT_KEY, CREATE_PIVOT_NEW_SHEET_KEY]);
    expect(items.map(item => item.name())).toEqual([
      `phrase:${C.PIVOT_CREATE_IN_THIS_SHEET}`, `phrase:${C.PIVOT_CREATE_IN_NEW_SHEET}`,
    ]);

    items[0]?.callback?.();
    items[1]?.callback?.();
    expect(show.mock.calls).toEqual([['current'], ['newSheet']]);
  });

  it('is hidden while the pivot view is shown', () => {
    let shown = false;
    const entry = createPivotEntry(hot, { hasSheets: true, isShown: () => shown, show: jest.fn() });

    expect(entry.hidden?.()).toBe(false);
    shown = true;
    expect(entry.hidden?.()).toBe(true);
  });
});
