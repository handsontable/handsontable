import { PopupCellSources, isSamePopupCell } from '../cellSources';

describe('PopupCellSources', () => {
  it('compares cells by row and column', () => {
    expect(isSamePopupCell({ row: 1, col: 2 }, { row: 1, col: 2 })).toBe(true);
    expect(isSamePopupCell({ row: 1, col: 2 }, { row: 2, col: 1 })).toBe(false);
    expect(isSamePopupCell(null, { row: 0, col: 0 })).toBe(false);
    expect(isSamePopupCell(null, null)).toBe(false);
  });

  it('returns the pointer cell first, then the focus cell, as the remaining one', () => {
    const sources = new PopupCellSources();

    expect(sources.remaining()).toBeNull();

    sources.focus = { row: 3, col: 3 };

    expect(sources.remaining()).toEqual({ row: 3, col: 3 });

    sources.pointer = { row: 1, col: 1 };

    expect(sources.remaining()).toEqual({ row: 1, col: 1 });
  });

  it('keeps the suppression while the pointer or the focus holds its cell', () => {
    const sources = new PopupCellSources();

    sources.suppressed = { row: 0, col: 1 };
    sources.focus = { row: 0, col: 1 };
    sources.releaseSuppression();

    expect(sources.isSuppressed({ row: 0, col: 1 })).toBe(true);

    sources.focus = null;
    sources.pointer = { row: 0, col: 1 };
    sources.releaseSuppression();

    expect(sources.isSuppressed({ row: 0, col: 1 })).toBe(true);

    sources.pointer = { row: 1, col: 1 };
    sources.releaseSuppression(true);

    expect(sources.isSuppressed({ row: 0, col: 1 })).toBe(true);

    sources.releaseSuppression();

    expect(sources.isSuppressed({ row: 0, col: 1 })).toBe(false);
  });

  it('forgets every cell on reset', () => {
    const sources = new PopupCellSources();

    sources.pointer = { row: 0, col: 0 };
    sources.focus = { row: 1, col: 1 };
    sources.suppressed = { row: 2, col: 2 };
    sources.reset();

    expect(sources.pointer).toBeNull();
    expect(sources.focus).toBeNull();
    expect(sources.suppressed).toBeNull();
  });
});
