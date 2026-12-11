import { PopupCellSources, isSamePopupCell } from '../cellSources';

describe('PopupCellSources', () => {
  it('compares cells by their coordinates', () => {
    expect(isSamePopupCell({ row: 1, col: 2 }, { row: 1, col: 2 })).toBe(true);
    expect(isSamePopupCell({ row: 1, col: 2 }, { row: 2, col: 1 })).toBe(false);
    expect(isSamePopupCell(null, { row: 1, col: 2 })).toBe(false);
    expect(isSamePopupCell(null, null)).toBe(false);
  });

  it('gives the pointer\'s cell first, and the selection\'s cell when the pointer holds none', () => {
    const sources = new PopupCellSources();

    expect(sources.remaining()).toBeNull();

    sources.selection = { row: 0, col: 0 };

    expect(sources.remaining()).toEqual({ row: 0, col: 0 });

    sources.pointer = { row: 1, col: 1 };

    expect(sources.remaining()).toEqual({ row: 1, col: 1 });
  });

  it('keeps a dismissed cell suppressed while the pointer or the selection still holds it', () => {
    const sources = new PopupCellSources();

    sources.pointer = { row: 0, col: 0 };
    sources.selection = { row: 0, col: 0 };
    sources.suppressed = { row: 0, col: 0 };

    sources.pointer = null;
    sources.releaseSuppression();

    expect(sources.isSuppressed({ row: 0, col: 0 })).toBe(true);

    sources.selection = { row: 1, col: 0 };
    sources.releaseSuppression();

    expect(sources.isSuppressed({ row: 0, col: 0 })).toBe(false);
  });

  it('clears every source on reset()', () => {
    const sources = new PopupCellSources();

    sources.pointer = { row: 0, col: 0 };
    sources.selection = { row: 1, col: 0 };
    sources.suppressed = { row: 0, col: 0 };
    sources.reset();

    expect(sources.pointer).toBeNull();
    expect(sources.selection).toBeNull();
    expect(sources.suppressed).toBeNull();
  });
});
