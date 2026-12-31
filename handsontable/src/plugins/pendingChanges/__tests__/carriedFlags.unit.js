import Handsontable from 'handsontable/base';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { CarriedFlags } from '../carriedFlags';
import { INSERTED, REMOVED, StructureState } from '../structure';

// The list of the rows and columns a session handed over with their flag, followed by their physical indexes.
describe('PendingChanges CarriedFlags', () => {
  let container;
  let hot;
  let structure;
  let carried;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    hot = new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd'], ['e', 'f'], ['g', 'h']],
      licenseKey: TEST_LICENSE_KEY,
    });
    structure = new StructureState(hot);
    carried = new CarriedFlags(hot);
  });

  afterEach(() => {
    carried.clear();
    structure.destroy();
    hot.destroy();
    container.remove();
  });

  it('takes the flagged rows and columns of the structure, by flag', () => {
    structure.addFlag('row', [1], REMOVED, false);
    structure.addFlag('row', [3], INSERTED, false);
    structure.addFlag('column', [0], REMOVED, false);
    carried.replace(structure);

    expect(carried.isEmpty).toBe(false);
    expect(carried.indexesWith('row', REMOVED)).toEqual([1]);
    expect(carried.indexesWith('row', INSERTED)).toEqual([3]);
    expect(carried.indexesWith('column', REMOVED)).toEqual([0]);
    expect(carried.indexesWith('column', INSERTED)).toEqual([]);
  });

  it('is empty for a structure with no flag, and after clear()', () => {
    carried.replace(structure);

    expect(carried.isEmpty).toBe(true);

    structure.addFlag('row', [1], REMOVED, false);
    carried.replace(structure);
    carried.clear();

    expect(carried.isEmpty).toBe(true);
    expect(carried.indexesWith('row', REMOVED)).toEqual([]);
  });

  it('replaces what it held', () => {
    structure.addFlag('row', [1], REMOVED, false);
    carried.replace(structure);
    structure.reset(false);
    structure.addFlag('row', [2], REMOVED, false);
    carried.replace(structure);

    expect(carried.indexesWith('row', REMOVED)).toEqual([2]);
  });

  it('follows its rows and columns through inserts and removals', () => {
    structure.addFlag('row', [2], REMOVED, false);
    structure.addFlag('column', [1], REMOVED, false);
    carried.replace(structure);
    hot.alter('insert_row_above', 0, 2);
    hot.alter('insert_col_start', 0, 1);

    expect(carried.indexesWith('row', REMOVED)).toEqual([4]);
    expect(carried.indexesWith('column', REMOVED)).toEqual([2]);

    hot.alter('remove_row', 1, 1);

    expect(carried.indexesWith('row', REMOVED)).toEqual([3]);
  });

  it('leaves out a row that was removed', () => {
    structure.addFlag('row', [2], REMOVED, false);
    carried.replace(structure);
    hot.alter('remove_row', 2, 1);

    expect(carried.indexesWith('row', REMOVED)).toEqual([]);
    expect(carried.covers(structure)).toBe(true);
  });

  describe('covers()', () => {
    beforeEach(() => {
      structure.addFlag('row', [1], REMOVED, false);
      carried.replace(structure);
    });

    it('is true while the structure holds the carried flags and no other', () => {
      expect(carried.covers(structure)).toBe(true);
    });

    it('is false once another row or column is flagged', () => {
      structure.addFlag('column', [0], INSERTED, false);

      expect(carried.covers(structure)).toBe(false);
    });

    it('is false when a carried row lost its flag and another row took one', () => {
      structure.reset(false);
      structure.addFlag('row', [2], REMOVED, false);

      expect(carried.covers(structure)).toBe(false);
    });

    it('is false when a carried row carries another flag now', () => {
      structure.addFlag('row', [1], INSERTED, false);

      expect(carried.covers(structure)).toBe(false);
    });
  });
});
