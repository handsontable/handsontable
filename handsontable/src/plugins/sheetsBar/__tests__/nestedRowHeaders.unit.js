import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

/**
 * A bound header goes with a nested row that moves, in the loose mode too, so its numbers can differ from the row
 * indexes. A data load resets them, and the sheets bar loads a sheet's data each time the sheet is shown.
 */
describe('SheetsBar with bound headers of moved nested rows', () => {
  let container;
  let hot;

  beforeAll(() => {
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: () => {} });
  });

  afterAll(() => {
    delete Element.prototype.scrollIntoView;
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  it.each([[true], ['strict']])('keeps the headers on their rows after showing another sheet (%s)', (mode) => {
    hot = new Handsontable(container, {
      rowHeaders: true,
      columns: [{ data: 'name' }],
      nestedRows: true,
      manualRowMove: true,
      bindRowsWithHeaders: mode,
      sheetsBar: { sheets: [
        { name: 'A', data: [{ name: 'P', __children: [{ name: 'a' }, { name: 'b' }, { name: 'c' }] }] },
        { name: 'B', data: [{ name: 'Q', __children: [{ name: 'x' }] }] },
      ] },
      licenseKey: TEST_LICENSE_KEY,
    });

    const headers = () => hot.getDataAtCol(0).map((name, row) => `${name}:${hot.getRowHeader(row)}`);

    hot.getPlugin('manualRowMove').dragRows([3], 1);
    expect(headers()).toEqual(['P:1', 'c:4', 'a:2', 'b:3']);

    const sheetsBar = hot.getPlugin('sheetsBar');
    const [first, second] = sheetsBar.getSheets();

    sheetsBar.setActiveSheet(second.id);
    expect(headers()).toEqual(['Q:1', 'x:2']);

    sheetsBar.setActiveSheet(first.id);
    expect(headers()).toEqual(['P:1', 'c:4', 'a:2', 'b:3']);
  });
});
