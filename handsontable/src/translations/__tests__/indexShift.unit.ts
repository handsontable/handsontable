import { countLowerIndexes, getFirstInsertedIndex } from '../indexShift';

describe('indexShift', () => {
  it('getFirstInsertedIndex() takes the first index for `start`', () => {
    expect(getFirstInsertedIndex([3, 4], 'start', 10)).toBe(3);
  });

  it('getFirstInsertedIndex() takes the next index for `end`, never past the old count', () => {
    expect(getFirstInsertedIndex([3, 4], 'end', 10)).toBe(4);
    expect(getFirstInsertedIndex([10, 11], 'end', 10)).toBe(10);
  });

  it('countLowerIndexes() counts the sorted indexes below a value', () => {
    expect(countLowerIndexes([1, 4, 6], 0)).toBe(0);
    expect(countLowerIndexes([1, 4, 6], 1)).toBe(0);
    expect(countLowerIndexes([1, 4, 6], 4)).toBe(1);
    expect(countLowerIndexes([1, 4, 6], 5)).toBe(2);
    expect(countLowerIndexes([1, 4, 6], 7)).toBe(3);
    expect(countLowerIndexes([], 3)).toBe(0);
  });
});
