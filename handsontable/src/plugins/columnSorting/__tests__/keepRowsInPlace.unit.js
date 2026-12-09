import { keepRowsInPlace } from '../utils';

describe('keepRowsInPlace()', () => {
  it('puts each kept row back at its position on screen, the others in sorted order around it', () => {
    // Row 9 sat at position 1 on screen; the sort put it at position 2.
    expect(keepRowsInPlace([0, 1, 9, 3, 4], [3, 9, 1, 4, 0], new Set([9]))).toEqual([0, 9, 1, 3, 4]);
  });

  it('keeps two kept rows at their own positions', () => {
    expect(keepRowsInPlace([0, 1, 7, 8], [7, 0, 1, 8], new Set([7, 8]))).toEqual([7, 0, 1, 8]);
    expect(keepRowsInPlace([8, 7, 1, 0], [0, 7, 8, 1], new Set([7, 8]))).toEqual([1, 7, 8, 0]);
  });

  it('returns the sorted sequence itself when no kept row is on screen', () => {
    const sorted = [2, 0, 1];

    expect(keepRowsInPlace(sorted, [0, 1, 2], new Set([7]))).toBe(sorted);
  });

  it('leaves the arrays it is handed as they are', () => {
    const sorted = [0, 1, 9];
    const onScreen = [9, 1, 0];

    keepRowsInPlace(sorted, onScreen, new Set([9]));

    expect(sorted).toEqual([0, 1, 9]);
    expect(onScreen).toEqual([9, 1, 0]);
  });
});
