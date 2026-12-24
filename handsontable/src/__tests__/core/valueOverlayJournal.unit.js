import Handsontable from 'handsontable/base';
import { TEST_LICENSE_KEY } from '../../../test/helpers/licenseKey';

// A cell write the value overlay takes is journaled with the overlay's state around it; a write the overlay
// declines is journaled with the values the data source held, also under a cell the overlay holds.
describe('Core: the journal of writes offered to a value overlay', () => {
  let container;
  let hot;
  let data;
  let held;
  let journals;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    data = [['a', 'b']];
    held = new Map();
    journals = [];
    hot = new Handsontable(container, { data, licenseKey: TEST_LICENSE_KEY });
    hot._setValueOverlay({
      has: (row, prop) => held.has(`${row}:${prop}`),
      get: (row, prop) => held.get(`${row}:${prop}`),
      write(row, prop, value, committed, source) {
        if (source === 'past') {
          return false;
        }

        if (value === committed) {
          held.delete(`${row}:${prop}`);
        } else {
          held.set(`${row}:${prop}`, value);
        }

        return true;
      },
      holdChanges: () => true,
      readsCommitted: () => true,
    });

    const scope = hot._getOperationScope();

    scope.setJournaling(true);
    scope.addSettleListener(transaction => journals.push(transaction.journal));
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  const lastDelta = () => journals[journals.length - 1][0].changes[0];

  it('marks a write the overlay took, with what the cell showed', () => {
    hot.setDataAtCell(0, 0, 'x');

    expect(lastDelta()).toEqual({
      physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'x', overlay: { heldBefore: false, heldAfter: true },
    });
    expect(data[0][0]).toBe('a');
  });

  it('tells a second write of a held cell from the first', () => {
    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 'y');

    expect(lastDelta()).toEqual({
      physicalRow: 0, prop: 0, oldValue: 'x', newValue: 'y', overlay: { heldBefore: true, heldAfter: true },
    });
  });

  it('tells a write that takes the cell out of the overlay', () => {
    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 'a');

    expect(lastDelta()).toEqual({
      physicalRow: 0, prop: 0, oldValue: 'x', newValue: 'a', overlay: { heldBefore: true, heldAfter: false },
    });
  });

  it('journals the source values of a write the overlay declined, under a held cell too', () => {
    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 's', 'past');

    expect(lastDelta()).toEqual({ physicalRow: 0, prop: 0, oldValue: 'a', newValue: 's' });
    expect(data[0][0]).toBe('s');
    // The overlay still holds the cell, so the grid shows its value.
    expect(hot.getDataAtCell(0, 0)).toBe('x');
  });

  it('journals a declined write to a cell the overlay does not hold with the source values', () => {
    hot.setDataAtCell(0, 1, 's', 'past');

    expect(lastDelta()).toEqual({ physicalRow: 0, prop: 1, oldValue: 'b', newValue: 's' });
  });

  it('marks a setSourceDataAtCell() write the overlay took', () => {
    hot.setSourceDataAtCell(0, 1, 'y');

    expect(lastDelta()).toEqual({
      physicalRow: 0, prop: 1, oldValue: 'b', newValue: 'y', overlay: { heldBefore: false, heldAfter: true },
    });
    expect(data[0][1]).toBe('b');
  });

  it('journals the source values of a setSourceDataAtCell() write the overlay declined under a held cell', () => {
    hot.setDataAtCell(0, 0, 'x');
    hot.setSourceDataAtCell(0, 0, 's', 'past');

    expect(lastDelta()).toEqual({ physicalRow: 0, prop: 0, oldValue: 'a', newValue: 's' });
    expect(data[0][0]).toBe('s');
  });

  it('does not journal a declined setSourceDataAtCell() write that leaves the source as it was', () => {
    hot.setDataAtCell(0, 0, 'x');

    const count = journals.length;

    // The cell shows 'x' and the source holds 'a': the write changes neither.
    hot.setSourceDataAtCell(0, 0, 'a', 'past');

    expect(journals.slice(count).flat()).toEqual([]);
  });

  it('journals a plain write as before with no overlay registered', () => {
    hot._setValueOverlay(null);
    hot.setDataAtCell(0, 0, 'x');

    expect(lastDelta()).toEqual({ physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'x' });
    expect(data[0][0]).toBe('x');
  });
});
