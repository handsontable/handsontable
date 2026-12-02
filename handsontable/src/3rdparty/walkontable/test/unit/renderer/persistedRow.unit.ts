import { planKeptRow, planRowGroupChange } from 'walkontable/render/persistedRow';
import type { KeptRowInput } from 'walkontable/render/persistedRow';

const NO_CHANGE = { dropFront: 0, dropBack: 0, addFront: 0, addBack: 0 };

/**
 * Builds the input of a draw whose kept row was inside the previous band.
 *
 * @param {Partial<KeptRowInput>} overrides The values that differ from the defaults.
 * @returns {KeptRowInput}
 */
function inBandInput(overrides: Partial<KeptRowInput>): KeptRowInput {
  return {
    sourceRow: 0,
    wasInBand: true,
    wasLeading: false,
    bandCount: 10,
    lastOffset: 0,
    nextOffset: 0,
    nextSize: 10,
    rowsKnown: true,
    recyclingAllowed: true,
    ...overrides,
  };
}

describe('planRowGroupChange', () => {
  it('should change nothing when the group already holds the target rows', () => {
    expect(planRowGroupChange(4, 6, 4, 6, true)).toEqual(NO_CHANGE);
  });

  it('should drop the rows that left at the front and add the new ones at the back', () => {
    expect(planRowGroupChange(0, 10, 3, 10, true)).toEqual({ ...NO_CHANGE, dropFront: 3, addBack: 3 });
  });

  it('should add the new rows at the front and drop the rows that left at the back', () => {
    expect(planRowGroupChange(5, 10, 2, 10, true)).toEqual({ ...NO_CHANGE, addFront: 3, dropBack: 3 });
  });

  it('should keep the tail rows of a group that moves up and grows', () => {
    expect(planRowGroupChange(5, 10, 2, 14, true)).toEqual({ ...NO_CHANGE, addFront: 3, addBack: 1 });
  });

  it('should only settle the count at the back when the two ranges do not overlap', () => {
    expect(planRowGroupChange(0, 10, 40, 8, true)).toEqual({ ...NO_CHANGE, dropBack: 2 });
    expect(planRowGroupChange(40, 10, 0, 12, true)).toEqual({ ...NO_CHANGE, addBack: 2 });
  });

  it('should only settle the count at the back when the rows cannot be compared', () => {
    expect(planRowGroupChange(0, 10, 3, 12, false)).toEqual({ ...NO_CHANGE, addBack: 2 });
  });

  it('should empty a group whose target is empty', () => {
    expect(planRowGroupChange(0, 4, 9, 0, true)).toEqual({ ...NO_CHANGE, dropBack: 4 });
  });
});

describe('planKeptRow', () => {
  it('should move the other rows around a row that stays in a band that scrolls down', () => {
    const plan = planKeptRow(inBandInput({ sourceRow: 5, nextOffset: 2 }));

    expect(plan.inBand).toBe(true);
    expect(plan.before).toEqual({ ...NO_CHANGE, dropFront: 2 });
    expect(plan.after).toEqual({ ...NO_CHANGE, addBack: 2 });
  });

  it('should move the other rows around a row that stays in a band that scrolls up', () => {
    const plan = planKeptRow(inBandInput({ sourceRow: 6, lastOffset: 4, nextOffset: 1 }));

    expect(plan.inBand).toBe(true);
    expect(plan.before).toEqual({ ...NO_CHANGE, addFront: 3 });
    expect(plan.after).toEqual({ ...NO_CHANGE, dropBack: 3 });
  });

  it('should keep the row at its index on a draw that may not recycle rows', () => {
    const plan = planKeptRow(inBandInput({ sourceRow: 5, nextOffset: 2, recyclingAllowed: false }));

    expect(plan.before).toEqual({ ...NO_CHANGE, dropFront: 2 });
    expect(plan.after).toEqual({ ...NO_CHANGE, addBack: 2 });
  });

  it('should put a row whose source row is above the new band before the band', () => {
    const plan = planKeptRow(inBandInput({ sourceRow: 0, bandCount: 16, nextOffset: 10, nextSize: 8 }));

    expect(plan.inBand).toBe(false);
    expect(plan.leading).toBe(true);
    expect(plan.before).toEqual(NO_CHANGE);
    expect(plan.after).toEqual({ ...NO_CHANGE, dropFront: 9, addBack: 2 });
  });

  it('should put a row whose source row is below the new band after the band', () => {
    const plan = planKeptRow(inBandInput({ sourceRow: 18, lastOffset: 10, nextOffset: 4, nextSize: 10 }));

    expect(plan.inBand).toBe(false);
    expect(plan.leading).toBe(false);
    expect(plan.before).toEqual({ ...NO_CHANGE, addFront: 6, dropBack: 4 });
    expect(plan.after).toEqual({ ...NO_CHANGE, dropBack: 1 });
  });

  it('should rotate the band behind a row that already stands before it', () => {
    const plan = planKeptRow(inBandInput({ wasInBand: false, wasLeading: true, lastOffset: 10, nextOffset: 13 }));

    expect(plan.inBand).toBe(false);
    expect(plan.leading).toBe(true);
    expect(plan.before).toEqual(NO_CHANGE);
    expect(plan.after).toEqual({ ...NO_CHANGE, dropFront: 3, addBack: 3 });
  });

  it('should let the band reach back to a row that stands before it', () => {
    const plan = planKeptRow(inBandInput({
      sourceRow: 2, wasInBand: false, wasLeading: true, lastOffset: 5, nextOffset: 1,
    }));

    expect(plan.inBand).toBe(true);
    expect(plan.before).toEqual({ ...NO_CHANGE, addBack: 1 });
    expect(plan.after).toEqual({ ...NO_CHANGE, addFront: 2, dropBack: 4 });
  });

  it('should let the band reach forward to a row that stands after it', () => {
    const plan = planKeptRow(inBandInput({
      sourceRow: 14, wasInBand: false, wasLeading: false, lastOffset: 0, nextOffset: 6,
    }));

    expect(plan.inBand).toBe(true);
    expect(plan.before).toEqual({ ...NO_CHANGE, dropFront: 6, addBack: 4 });
    expect(plan.after).toEqual({ ...NO_CHANGE, addBack: 1 });
  });

  it('should move the whole band to the other side of the row when the band jumps over it', () => {
    const plan = planKeptRow(inBandInput({
      sourceRow: 50, wasInBand: false, wasLeading: true, lastOffset: 80, nextOffset: 10,
    }));

    expect(plan.inBand).toBe(false);
    expect(plan.leading).toBe(false);
    expect(plan.before).toEqual({ ...NO_CHANGE, addBack: 10 });
    expect(plan.after).toEqual({ ...NO_CHANGE, dropBack: 10 });
  });

  it('should leave the band rows in place when their source rows are not known', () => {
    const plan = planKeptRow(inBandInput({
      sourceRow: 0, wasInBand: false, wasLeading: true, lastOffset: 10, nextOffset: 13, nextSize: 12, rowsKnown: false,
    }));

    expect(plan.after).toEqual({ ...NO_CHANGE, addBack: 2 });
  });

  it('should keep the row after an empty band', () => {
    const plan = planKeptRow(inBandInput({ sourceRow: 3, nextOffset: 0, nextSize: 0 }));

    expect(plan.inBand).toBe(false);
    expect(plan.leading).toBe(false);
    expect(plan.before).toEqual({ ...NO_CHANGE, dropBack: 3 });
    expect(plan.after).toEqual({ ...NO_CHANGE, dropBack: 6 });
  });
});
