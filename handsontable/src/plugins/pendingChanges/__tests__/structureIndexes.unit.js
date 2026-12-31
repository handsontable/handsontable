import Handsontable from 'handsontable/base';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { INSERTED, REMOVED, StructureState } from '../structure';

// The context menu reads the marked indexes on every open and selection change, so a repeated read must not walk
// the axis again, and a change of the flags must not leave it stale.
describe('PendingChanges StructureState#indexesWith', () => {
  let container;
  let hot;
  let structure;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    hot = new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd'], ['e', 'f'], ['g', 'h']],
      licenseKey: TEST_LICENSE_KEY,
    });
    structure = new StructureState(hot);
  });

  afterEach(() => {
    structure.destroy();
    hot.destroy();
    container.remove();
  });

  it('answers a repeated read from the same pass', () => {
    structure.addFlag('row', [1, 3], REMOVED, false);

    const first = structure.indexesWith('row', REMOVED);

    expect(first).toEqual([1, 3]);
    expect(structure.indexesWith('row', REMOVED)).toBe(first);
    expect(structure.indexesWith('row', INSERTED)).toEqual([]);
  });

  it('reads the axis again after the flags change', () => {
    structure.addFlag('row', [1], REMOVED, false);
    structure.indexesWith('row', REMOVED);

    structure.addFlag('row', [2], REMOVED, false);

    expect(structure.indexesWith('row', REMOVED)).toEqual([1, 2]);

    structure.removeFlag('row', [1], REMOVED);

    expect(structure.indexesWith('row', REMOVED)).toEqual([2]);

    structure.addFlag('row', [0], INSERTED, false);

    expect(structure.indexesWith('row', INSERTED)).toEqual([0]);
    expect(structure.indexesWith('row', REMOVED)).toEqual([2]);

    structure.reset(false);

    expect(structure.indexesWith('row', REMOVED)).toEqual([]);
  });

  it('reads the axis again after the indexes the flags sit on move', () => {
    structure.addFlag('row', [2], REMOVED, false);
    structure.indexesWith('row', REMOVED);

    structure.noteInserted('row', true);
    hot.alter('insert_row_above', 0, 1);

    expect(structure.indexesWith('row', REMOVED)).toEqual([3]);
  });
});
