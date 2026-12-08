import Handsontable from 'handsontable/base';
import { registerPlugin, MultiColumnSorting, PendingChanges } from 'handsontable/plugins';
import { createMapOverlay } from '../../../../test/helpers/valueOverlay';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(MultiColumnSorting);
registerPlugin(PendingChanges);

// MultiColumnSorting has no gather of its own: it inherits ColumnSorting's, which reads through
// `Core#_runOnCommittedValues('sort', …)`. These cases keep a future override honest.
describe('MultiColumnSorting reads the committed values', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  it('breaks a tie by the committed value of the second column', () => {
    hot = new Handsontable(container, {
      data: [['b', 1], ['a', 2], ['a', 1]],
      multiColumnSorting: true,
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.setDataAtCell(2, 1, 9); // physical 2: ['a', 1] → ['a', 9]
    hot.getPlugin('multiColumnSorting').sort([
      { column: 0, sortOrder: 'asc' },
      { column: 1, sortOrder: 'asc' },
    ]);

    // Committed: a1 (2), a2 (1), b1 (0). Pending values would give a2, a9, b1.
    expect(hot.getDataAtCol(1)).toEqual([9, 2, 1]);
  });

  it('asks the overlay once per sort, whatever the number of sorted columns', () => {
    hot = new Handsontable(container, {
      data: [['b', 1], ['a', 2], ['a', 1]],
      multiColumnSorting: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    const overlay = createMapOverlay();

    hot._setValueOverlay(overlay);
    hot.getPlugin('multiColumnSorting').sort([
      { column: 0, sortOrder: 'asc' },
      { column: 1, sortOrder: 'asc' },
    ]);

    expect(overlay.readsCommitted.mock.calls).toEqual([['sort']]);
  });
});
