import Handsontable from 'handsontable';
import { TEST_LICENSE_KEY } from '../../../test/helpers/licenseKey';

/**
 * The root's `aria-rowcount` is the number of column header rows plus the number of renderable data rows,
 * the index space the rows' `aria-rowindex` counts in.
 */
describe('the `aria-rowcount` of the grid root', () => {
  let container;
  let hot;

  /**
   * Builds a grid of 10 rows and 4 columns with the given settings on top.
   *
   * @param {object} settings The settings to add.
   * @returns {Handsontable} The grid.
   */
  function build(settings = {}) {
    hot = new Handsontable(container, {
      licenseKey: TEST_LICENSE_KEY,
      data: Handsontable.helper.createSpreadsheetData(10, 4),
      width: 400,
      height: 200,
      ...settings,
    });

    return hot;
  }

  /**
   * Reads the attribute.
   *
   * @returns {string|null} The attribute's value.
   */
  function rowCount() {
    return hot.rootTablesElement.getAttribute('aria-rowcount');
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  it('should count the data rows of a grid without column headers', () => {
    build();

    expect(rowCount()).toBe('10');
  });

  it('should count the column header row', () => {
    build({ colHeaders: true });

    expect(rowCount()).toBe('11');
  });

  it('should not count the row headers', () => {
    build({ rowHeaders: true });

    expect(rowCount()).toBe('10');
  });

  it('should count every header row of nested headers', () => {
    build({
      colHeaders: true,
      nestedHeaders: [
        [{ label: 'A', colspan: 2 }, { label: 'B', colspan: 2 }],
        ['a', 'b', 'c', 'd'],
      ],
    });

    expect(rowCount()).toBe('12');
  });

  it('should follow the header rows when `colHeaders` is switched on and off', () => {
    build();

    hot.updateSettings({ colHeaders: true });
    expect(rowCount()).toBe('11');

    hot.updateSettings({ colHeaders: false });
    expect(rowCount()).toBe('10');
  });

  it('should leave hidden rows out, and count them again once they are shown', () => {
    build({ colHeaders: true, hiddenRows: { rows: [1, 2, 9] } });

    expect(rowCount()).toBe('8');

    hot.getPlugin('hiddenRows').showRows([1, 2, 9]);
    hot.render();

    expect(rowCount()).toBe('11');
  });

  it('should leave trimmed rows out, and count them again once they are untrimmed', () => {
    build({ colHeaders: true, trimRows: [0, 5] });

    expect(rowCount()).toBe('9');

    hot.getPlugin('trimRows').untrimAll();
    hot.render();

    expect(rowCount()).toBe('11');
  });

  it('should leave filtered-out rows out, and count them again once the filter is cleared', () => {
    build({ colHeaders: true, filters: true });

    const filters = hot.getPlugin('filters');

    filters.addCondition(0, 'by_value', [['A1', 'A2', 'A3']]);
    filters.filter();

    expect(rowCount()).toBe('4');

    filters.clearConditions();
    filters.filter();

    expect(rowCount()).toBe('11');
  });

  it('should leave the rows of a collapsed parent out, and count them again once it is expanded', () => {
    build({
      data: [
        { name: 'parent 1', __children: [{ name: 'child 1' }, { name: 'child 2' }] },
        { name: 'parent 2', __children: [{ name: 'child 3' }] },
      ],
      colHeaders: true,
      nestedRows: true,
    });

    expect(rowCount()).toBe('6');

    hot.getPlugin('nestedRows').collapsingUI.collapseChildren(0);

    expect(rowCount()).toBe('4');

    hot.getPlugin('nestedRows').collapsingUI.expandChildren(0);

    expect(rowCount()).toBe('6');
  });

  it('should count the rows of the current page only', () => {
    build({ colHeaders: true, pagination: { pageSize: 4 } });

    expect(rowCount()).toBe('5');

    hot.getPlugin('pagination').setPage(3);

    expect(rowCount()).toBe('3');
  });

  it('should follow inserted and removed rows', () => {
    build({ colHeaders: true });

    hot.alter('insert_row_below', 9, 3);
    expect(rowCount()).toBe('14');

    hot.alter('remove_row', 0, 5);
    expect(rowCount()).toBe('9');
  });

  it('should follow `loadData()`, `updateData()`, and `updateSettings()` with new data', () => {
    build({ colHeaders: true });

    hot.loadData(Handsontable.helper.createSpreadsheetData(3, 4));
    expect(rowCount()).toBe('4');

    hot.updateData(Handsontable.helper.createSpreadsheetData(7, 4));
    expect(rowCount()).toBe('8');

    hot.updateSettings({ data: Handsontable.helper.createSpreadsheetData(2, 4) });
    expect(rowCount()).toBe('3');
  });

  it('should count the rows of the bottom frozen band once', () => {
    build({ colHeaders: true, fixedRowsTop: 1, fixedRowsBottom: 2 });

    expect(rowCount()).toBe('11');
  });

  it('should count the spare rows the grid adds', () => {
    build({ minSpareRows: 2 });

    expect(rowCount()).toBe('12');
  });

  it('should stop at `maxRows`', () => {
    build({ colHeaders: true, maxRows: 6 });

    expect(rowCount()).toBe('7');
  });

  it('should hold the header rows alone for a grid without data rows', () => {
    build({ data: [], colHeaders: ['A', 'B'] });

    expect(rowCount()).toBe('1');
  });

  it('should equal the `aria-rowindex` of the last row, which is not rendered', () => {
    build({ data: Handsontable.helper.createSpreadsheetData(1000, 4), colHeaders: true });

    hot.scrollViewportTo({ row: 999, col: 0 });
    hot.render();

    const indexes = Array.from(hot.rootElement.querySelectorAll('tr[aria-rowindex]'),
      row => Number(row.getAttribute('aria-rowindex')));

    expect(rowCount()).toBe('1001');
    expect(Math.max(...indexes)).toBeLessThanOrEqual(1001);
  });

  it('should change with the render that follows a change made while rendering is suspended', () => {
    build({ colHeaders: true });

    hot.suspendRender();
    hot.alter('remove_row', 0, 4);

    expect(rowCount()).toBe('11');

    hot.resumeRender();

    expect(rowCount()).toBe('7');
  });

  it('should not be written with `ariaTags` off', () => {
    build({ colHeaders: true, ariaTags: false });

    expect(hot.rootTablesElement.hasAttribute('aria-rowcount')).toBe(false);

    hot.alter('insert_row_below', 0);

    expect(hot.rootTablesElement.hasAttribute('aria-rowcount')).toBe(false);
  });
});
