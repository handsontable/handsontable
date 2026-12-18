import Handsontable from 'handsontable';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

const settle = async() => {
  for (let i = 0; i < 20; i++) {
    await Promise.resolve(); // eslint-disable-line no-await-in-loop
  }
};

// A value the validator rejects under `allowInvalid: false` reopens the editor. When a sort moved the edited
// record to another Pagination page meanwhile, the editor shows that page and reopens later, through
// `Core#_runAfterValidatorAnswer()`, queued from its own `postAfterValidate` listener. The wait of
// `commitAsync()` must not commit without the value the user is still editing. The editor stays open while
// it waits for that reopen, so the result holds whatever order the two callbacks run in.
describe('PendingChanges commitAsync() and an editor reopened on another page', () => {
  let container;
  let hot;
  let held;
  let data;

  beforeEach(() => {
    held = [];
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  it('resolves false and commits nothing when the editor reopens on the page its record moved to', async() => {
    // Column 1 is the sort key: it orders the records p0, p3, p2, p5, p1, p4, so p1 moves to page 2.
    data = Array.from({ length: 6 }, (_, row) => [`p${row}`, (row * 5) % 7, 'z']);
    hot = new Handsontable(container, {
      data,
      cells: (row, col) => (col === 0 ? {
        validator(value, callback) {
          held.push(callback);
        },
      } : {}),
      allowInvalid: false,
      columnSorting: true,
      pagination: { pageSize: 3 },
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 2, 'other');
    hot.selectCell(1, 0);

    const editor = hot.getActiveEditor();

    editor.beginEditing();
    editor.setValue('zzz');

    const result = plugin.commitAsync();

    hot.getPlugin('columnSorting').sort({ column: 1, sortOrder: 'asc' });
    await settle();
    held.splice(0).forEach(callback => callback(false));
    await settle();

    expect(hot.getPlugin('pagination').getPaginationData().currentPage).toBe(2);
    expect(editor.isOpened()).toBe(true);
    await expect(result).resolves.toBe(false);
    // The data source itself: `getSourceDataAtCell()` reads through the pending layer.
    expect(data[0][2]).toBe('z');
    expect(plugin.hasChanges()).toBe(true);
  });
});
