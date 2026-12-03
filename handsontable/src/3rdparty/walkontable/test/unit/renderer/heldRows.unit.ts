import {
  isEmptyRange,
  isRowPaintSkipped,
  planHeldRows,
  planHeldRowsMirrorTrim,
  planHeldRowsTrim,
} from 'walkontable/render/heldRows';
import type { HeldRowsState } from 'walkontable/render/heldRows';

/**
 * Builds the rows a TBODY holds during a hold: rows 10 to 49, filled from 20 to 29.
 *
 * @param {Partial<HeldRowsState>} overrides The values that differ from the defaults.
 * @returns {HeldRowsState}
 */
function heldState(overrides: Partial<HeldRowsState> = {}): HeldRowsState {
  return { start: 10, count: 40, filledStart: 20, filledEnd: 29, ...overrides };
}

describe('planHeldRows', () => {
  it('should change nothing when the band does not move', () => {
    expect(planHeldRows(heldState(), 20, 29)).toEqual({
      prepend: 0, append: 0, leaving: [], entering: [], staying: { from: 20, to: 29 },
    });
  });

  it('should empty the rows the band leaves behind and fill the husks it moves over, going down', () => {
    expect(planHeldRows(heldState(), 24, 33)).toEqual({
      prepend: 0,
      append: 0,
      leaving: [{ from: 20, to: 23 }],
      entering: [{ from: 30, to: 33 }],
      staying: { from: 24, to: 29 },
    });
  });

  it('should empty the rows the band leaves behind and fill the husks it moves over, going up', () => {
    expect(planHeldRows(heldState(), 15, 24)).toEqual({
      prepend: 0,
      append: 0,
      leaving: [{ from: 25, to: 29 }],
      entering: [{ from: 15, to: 19 }],
      staying: { from: 20, to: 24 },
    });
  });

  it('should add the rows the hold has not seen after the last held row', () => {
    expect(planHeldRows(heldState({ count: 20 }), 26, 35)).toEqual({
      prepend: 0,
      append: 6,
      leaving: [{ from: 20, to: 25 }],
      entering: [],
      staying: { from: 26, to: 29 },
    });
  });

  it('should add the rows the hold has not seen before the first held row', () => {
    expect(planHeldRows(heldState({ start: 18, count: 12 }), 12, 21)).toEqual({
      prepend: 6,
      append: 0,
      leaving: [{ from: 22, to: 29 }],
      entering: [{ from: 18, to: 19 }],
      staying: { from: 20, to: 21 },
    });
  });

  it('should fill husks on both sides when the band grows both ways', () => {
    expect(planHeldRows(heldState(), 16, 33)).toEqual({
      prepend: 0,
      append: 0,
      leaving: [],
      entering: [{ from: 16, to: 19 }, { from: 30, to: 33 }],
      staying: { from: 20, to: 29 },
    });
  });

  it('should empty rows on both sides when the band shrinks both ways', () => {
    expect(planHeldRows(heldState(), 22, 27)).toEqual({
      prepend: 0,
      append: 0,
      leaving: [{ from: 20, to: 21 }, { from: 28, to: 29 }],
      entering: [],
      staying: { from: 22, to: 27 },
    });
  });

  it('should empty the whole band when the next band only touches it', () => {
    const plan = planHeldRows(heldState(), 30, 39);

    expect(plan.leaving).toEqual([{ from: 20, to: 29 }]);
    expect(plan.entering).toEqual([{ from: 30, to: 39 }]);
    expect(isEmptyRange(plan.staying)).toBe(true);
  });
});

describe('planHeldRowsTrim', () => {
  it('should remove nothing up to the cap', () => {
    expect(planHeldRowsTrim(7, 5, 12)).toEqual({ leading: 0, trailing: 0 });
    expect(planHeldRowsTrim(0, 0, 0)).toEqual({ leading: 0, trailing: 0 });
  });

  it('should remove rows down to half the cap once the cap is passed', () => {
    expect(planHeldRowsTrim(13, 0, 12)).toEqual({ leading: 7, trailing: 0 });
    expect(planHeldRowsTrim(0, 13, 12)).toEqual({ leading: 0, trailing: 7 });
  });

  it('should take from the side with more rows first', () => {
    expect(planHeldRowsTrim(10, 4, 12)).toEqual({ leading: 8, trailing: 0 });
    expect(planHeldRowsTrim(4, 10, 12)).toEqual({ leading: 0, trailing: 8 });
  });

  it('should take from the other side when the larger one is not enough', () => {
    const trim = planHeldRowsTrim(30000, 30000, 30000);

    expect(trim.leading + trim.trailing).toBe(45000);
    expect(Math.max(trim.leading, trim.trailing)).toBe(30000);
  });

  it('should never keep more rows than half the cap after a trim', () => {
    [[13, 0], [9, 9], [1, 40], [100, 3]].forEach(([leading, trailing]) => {
      const trim = planHeldRowsTrim(leading, trailing, 12);

      expect(leading + trailing - trim.leading - trim.trailing).toBe(6);
      expect(trim.leading).toBeLessThanOrEqual(leading);
      expect(trim.trailing).toBeLessThanOrEqual(trailing);
    });
  });
});

describe('isRowPaintSkipped', () => {
  it('should paint every row when no window is set', () => {
    const paintWindow = { paintFromRow: 0, keptRowsFrom: 0, keptRowsTo: 0 };

    expect([0, 1, 9].map(row => isRowPaintSkipped(paintWindow, row))).toEqual([false, false, false]);
  });

  it('should skip the rows before the paint window', () => {
    const paintWindow = { paintFromRow: 3, keptRowsFrom: 0, keptRowsTo: 0 };

    expect([0, 2, 3, 4].map(row => isRowPaintSkipped(paintWindow, row))).toEqual([true, true, false, false]);
  });

  it('should skip the run of rows a hold keeps, and paint the rows on both sides of it', () => {
    const paintWindow = { paintFromRow: 0, keptRowsFrom: 2, keptRowsTo: 5 };

    expect([0, 1, 2, 4, 5, 6].map(row => isRowPaintSkipped(paintWindow, row)))
      .toEqual([false, false, true, true, false, false]);
  });
});

describe('planHeldRowsMirrorTrim', () => {
  it('should remove nothing while both tables hold the same rows', () => {
    expect(planHeldRowsMirrorTrim({ start: 10, count: 40 }, { start: 10, count: 40, persistedRow: null }))
      .toEqual({ leading: 0, trailing: 0 });
  });

  it('should remove the leading rows the mirrored table holds no more', () => {
    expect(planHeldRowsMirrorTrim({ start: 10, count: 40 }, { start: 17, count: 33, persistedRow: null }))
      .toEqual({ leading: 7, trailing: 0 });
  });

  it('should remove the trailing rows the mirrored table holds no more', () => {
    expect(planHeldRowsMirrorTrim({ start: 10, count: 40 }, { start: 10, count: 28, persistedRow: null }))
      .toEqual({ leading: 0, trailing: 12 });
  });

  it('should remove rows at both ends in one plan', () => {
    expect(planHeldRowsMirrorTrim({ start: 10, count: 40 }, { start: 15, count: 30, persistedRow: null }))
      .toEqual({ leading: 5, trailing: 5 });
  });

  it('should never remove more rows than the table holds', () => {
    expect(planHeldRowsMirrorTrim({ start: 10, count: 4 }, { start: 100, count: 10, persistedRow: null }).leading)
      .toBe(4);
  });

  it('should remove nothing when the mirrored table holds more rows', () => {
    expect(planHeldRowsMirrorTrim({ start: 10, count: 10 }, { start: 5, count: 30, persistedRow: null }))
      .toEqual({ leading: 0, trailing: 0 });
  });
});
