import { getOverlayCellState, stripOverlayChanges, type JournalOp } from '../dataJournal';

describe('stripOverlayChanges()', () => {
  const taken = getOverlayCellState(false, true);

  it('drops the changes an overlay took and keeps everything else in order', () => {
    const insert: JournalOp = { type: 'insertRows', physicalIndex: 0, amount: 1, atAxisEnd: false };
    const mixed: JournalOp = {
      type: 'cells',
      changes: [
        { physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'x', overlay: taken },
        { physicalRow: 0, prop: 1, oldValue: 'b', newValue: 's' },
      ],
    };
    const overlayOnly: JournalOp = {
      type: 'cells', reversed: true, changes: [{ physicalRow: 1, prop: 0, oldValue: 1, newValue: 2, overlay: taken }],
    };

    expect(stripOverlayChanges([insert, mixed, overlayOnly])).toEqual([
      insert,
      { type: 'cells', changes: [{ physicalRow: 0, prop: 1, oldValue: 'b', newValue: 's' }] },
    ]);
  });

  it('keeps the write order of a reversed entry it takes changes out of', () => {
    const reversed: JournalOp = {
      type: 'cells',
      reversed: true,
      changes: [
        { physicalRow: 1, prop: 0, oldValue: 'c', newValue: 'z' },
        { physicalRow: 0, prop: 1, oldValue: 'b', newValue: 'y', overlay: taken },
        { physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'x' },
      ],
    };

    expect(stripOverlayChanges([reversed])).toEqual([{
      type: 'cells',
      reversed: true,
      changes: [
        { physicalRow: 1, prop: 0, oldValue: 'c', newValue: 'z' },
        { physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'x' },
      ],
    }]);
  });

  it('returns an entry with no overlay change by reference and never changes its input', () => {
    const source: JournalOp = { type: 'cells', changes: [{ physicalRow: 0, prop: 0, oldValue: 1, newValue: 2 }] };
    const journal = [source];

    expect(stripOverlayChanges(journal)[0]).toBe(source);
    expect(journal).toEqual([source]);
  });

  it('hands out one shared, frozen object per state', () => {
    expect(getOverlayCellState(true, false)).toBe(getOverlayCellState(true, false));
    expect(getOverlayCellState(true, false)).toEqual({ heldBefore: true, heldAfter: false });
    expect(getOverlayCellState(false, false)).toEqual({ heldBefore: false, heldAfter: false });
    expect(getOverlayCellState(true, true)).toEqual({ heldBefore: true, heldAfter: true });
    expect(taken).toEqual({ heldBefore: false, heldAfter: true });
    expect(Object.isFrozen(taken)).toBe(true);
  });
});
