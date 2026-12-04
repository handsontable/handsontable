import { isSameSelection } from '../utils/utils';

/**
 * The multiselect editor saves each check, and the validator answers each save. The editor acts on an answer
 * only when the answered value is the set of picks it holds now, so an answer for a different set (a slow
 * validator that answers after the next check changed the picks) cannot mark or clear the field.
 */
describe('MultiSelectEditor isSameSelection()', () => {
  it('matches the set the editor holds', () => {
    expect(isSameSelection(['Red', 'Green'], ['Red', 'Green'])).toBe(true);
    expect(isSameSelection([], [])).toBe(true);
  });

  it('does not match an answer for an earlier set', () => {
    // Red and Green were checked, then Green was unchecked before the answer for both arrived.
    expect(isSameSelection(['Red', 'Green'], ['Red'])).toBe(false);
    // Green was swapped for Blue.
    expect(isSameSelection(['Red', 'Green'], ['Red', 'Blue'])).toBe(false);
    // The same picks, checked in another order, are another save.
    expect(isSameSelection(['Green', 'Red'], ['Red', 'Green'])).toBe(false);
  });

  it('compares key/value entries by key, as the cell type can store a plain pick as an entry', () => {
    const picks = [{ key: 'r', value: 'Red' }, { key: 'g', value: 'Green' }];

    expect(isSameSelection([{ key: 'r', value: 'Red' }, { key: 'g', value: 'Green' }], picks)).toBe(true);
    expect(isSameSelection([{ key: 'r', value: 'Red' }], picks)).toBe(false);
    // The value setter wraps a plain pick into `{ key: pick, value: pick }`.
    expect(isSameSelection([{ key: 'Red', value: 'Red' }], ['Red'])).toBe(true);
  });

  it('does not match a value that is not an array', () => {
    expect(isSameSelection('Red', ['Red'])).toBe(false);
    expect(isSameSelection(null, [])).toBe(false);
    expect(isSameSelection(undefined, [])).toBe(false);
  });
});
