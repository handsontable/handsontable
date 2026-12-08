import Handsontable from 'handsontable';
import { textRenderer } from 'handsontable/renderers/textRenderer';
import { valueFormatter as dateValueFormatter } from 'handsontable/renderers/dateRenderer';
import { TEST_LICENSE_KEY } from '../../../test/helpers/licenseKey';

describe('a cell type over a type set at a higher level', () => {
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

  /**
   * Creates a Handsontable instance in the test container.
   *
   * @param {object} settings The grid settings.
   * @returns {Handsontable} The instance.
   */
  function create(settings) {
    hot = new Handsontable(container, {
      licenseKey: TEST_LICENSE_KEY,
      width: 400,
      height: 200,
      ...settings,
    });

    return hot;
  }

  it('renders the value of a text cell in a date column as text', () => {
    create({
      data: [['Last check date'], ['2026-01-15']],
      columns: [{ type: 'date' }],
    });

    hot.setCellMeta(0, 0, 'type', 'text');
    hot.render();

    const meta = hot.getCellMeta(0, 0);

    expect(meta.type).toBe('text');
    expect(meta.renderer).toBe(textRenderer);
    expect(meta.valueFormatter).toBeUndefined();
    expect(meta.validator).toBeUndefined();
    expect(meta.sourceDataValidator).toBeUndefined();
    expect(hot.getCell(0, 0).textContent).toBe('Last check date');
    expect(hot.getCellMeta(1, 0).valueFormatter).toBe(dateValueFormatter);
  });

  it('renders a text cell set through the `cell` option in a date column as text', () => {
    create({
      data: [['Last check date'], ['2026-01-15']],
      columns: [{ type: 'date' }],
      cell: [{ row: 0, col: 0, type: 'text' }],
    });

    expect(hot.getCellMeta(0, 0).valueFormatter).toBeUndefined();
    expect(hot.getCell(0, 0).textContent).toBe('Last check date');
  });

  it('renders a text cell set through `setCellMetaObject()` in a date column as text', () => {
    create({
      data: [['Last check date'], ['2026-01-15']],
      columns: [{ type: 'date' }],
    });

    hot.setCellMetaObject(0, 0, { type: 'text' });
    hot.render();

    expect(hot.getCell(0, 0).textContent).toBe('Last check date');
  });

  it('renders a text cell returned by the `cells` function in a date column as text', () => {
    create({
      data: [['Last check date'], ['2026-01-15']],
      columns: [{ type: 'date' }],
      cells(row) {
        return row === 0 ? { type: 'text' } : {};
      },
    });

    expect(hot.getCellMeta(0, 0).valueFormatter).toBeUndefined();
    expect(hot.getCell(0, 0).textContent).toBe('Last check date');
  });

  it('drops the keys a grid-level type supplied from a column with another type', () => {
    create({
      data: [['abc']],
      type: 'numeric',
      columns: [{ type: 'text' }],
    });

    const columnMeta = hot.getCellMeta(0, 0);

    expect(columnMeta.valueFormatter).toBeUndefined();
    expect(columnMeta.validator).toBeUndefined();
    expect(columnMeta.valueSetter).toBeUndefined();
    expect(columnMeta.dataType).toBeUndefined();
  });

  it('stores the typed text of a text column in a numeric grid as text', () => {
    create({
      data: [['abc']],
      type: 'numeric',
      columns: [{ type: 'text' }],
    });

    hot.setDataAtCell(0, 0, '5');

    expect(hot.getSourceDataAtCell(0, 0)).toBe('5');
  });

  it('keeps a formatter the column sets next to its type', () => {
    const columnFormatter = value => `column: ${value}`;

    create({
      data: [['Last check date']],
      columns: [{ type: 'date', valueFormatter: columnFormatter }],
    });

    hot.setCellMeta(0, 0, 'type', 'text');
    hot.render();

    expect(hot.getCellMeta(0, 0).valueFormatter).toBe(columnFormatter);
    expect(hot.getCell(0, 0).textContent).toBe('column: Last check date');
  });

  it('falls back to a grid-level formatter the date column type covered', () => {
    const gridFormatter = value => `grid: ${value}`;

    create({
      data: [['Last check date']],
      valueFormatter: gridFormatter,
      columns: [{ type: 'date' }],
    });

    hot.setCellMeta(0, 0, 'type', 'text');
    hot.render();

    expect(hot.getCellMeta(0, 0).valueFormatter).toBe(gridFormatter);
  });

  it('keeps a formatter and a validator set on the same cell', () => {
    const cellFormatter = value => `cell: ${value}`;
    const cellValidator = (value, callback) => callback(true);

    create({
      data: [['Last check date']],
      columns: [{ type: 'date' }],
    });

    hot.setCellMetaObject(0, 0, { type: 'text', valueFormatter: cellFormatter, validator: cellValidator });
    hot.render();

    expect(hot.getCellMeta(0, 0).valueFormatter).toBe(cellFormatter);
    expect(hot.getCellMeta(0, 0).validator).toBe(cellValidator);
  });

  it('keeps the date keys of a date cell in a date column', () => {
    create({
      data: [['2026-01-15']],
      columns: [{ type: 'date' }],
    });

    hot.setCellMeta(0, 0, 'type', 'date');
    hot.render();

    expect(hot.getCellMeta(0, 0).valueFormatter).toBe(dateValueFormatter);
  });

  it('keeps a formatter set on a cell when another cell of the column gets its own type', () => {
    const cellFormatter = value => `cell: ${value}`;

    create({
      data: [['a'], ['b'], ['2026-01-15']],
      columns: [{ type: 'date' }],
    });

    hot.setCellMeta(0, 0, 'type', 'text');
    hot.setCellMeta(0, 0, 'valueFormatter', cellFormatter);
    hot.setCellMeta(1, 0, 'type', 'text');
    hot.render();
    hot.render();

    expect(hot.getCellMeta(0, 0).valueFormatter).toBe(cellFormatter);
    expect(hot.getCell(0, 0).textContent).toBe('cell: a');

    hot.updateSettings({ columns: [{ type: 'date' }] });

    expect(hot.getCellMeta(0, 0).valueFormatter).toBe(cellFormatter);
  });

  it('keeps the schema default of a key the grid-level type overwrote', () => {
    create({
      data: [['a']],
      type: 'password',
      columns: [{ type: 'text' }],
    });

    expect(hot.getCellMeta(0, 0).copyable).toBe(true);
  });

  it.each([
    ['setCellMeta()', (instance, type) => instance.setCellMeta(0, 0, 'type', type)],
    ['setCellMetaObject()', (instance, type) => instance.setCellMetaObject(0, 0, { type })],
  ])('drops the date keys the previous cell type wrote when %s changes the cell type', (_, setType) => {
    create({
      data: [['12']],
      columns: [{ type: 'date' }],
    });

    setType(hot, 'numeric');
    hot.render();
    setType(hot, 'text');
    hot.render();

    const meta = hot.getCellMeta(0, 0);

    expect(meta.validator).toBeUndefined();
    expect(meta.valueFormatter).toBeUndefined();
    expect(hot.getCell(0, 0).textContent).toBe('12');
  });

  it('drops the date keys the previous cell type wrote when the `cells` function changes the type', () => {
    let cellType = 'numeric';

    create({
      data: [['12']],
      columns: [{ type: 'date' }],
      cells() {
        return { type: cellType };
      },
    });

    cellType = 'text';
    hot.render();

    const meta = hot.getCellMeta(0, 0);

    expect(meta.validator).toBeUndefined();
    expect(meta.valueFormatter).toBeUndefined();
  });

  it('keeps a validator set on a cell when the cell type changes', () => {
    const cellValidator = (value, callback) => callback(true);

    create({
      data: [['12']],
      columns: [{ type: 'date' }],
    });

    hot.setCellMeta(0, 0, 'type', 'numeric');
    hot.render();
    hot.setCellMeta(0, 0, 'validator', cellValidator);
    hot.setCellMeta(0, 0, 'type', 'text');
    hot.render();

    expect(hot.getCellMeta(0, 0).validator).toBe(cellValidator);
  });

  it('gives a numeric cell in a date column the numeric keys only', () => {
    create({
      data: [['12']],
      columns: [{ type: 'date' }],
    });

    hot.setCellMeta(0, 0, 'type', 'numeric');
    hot.render();

    const meta = hot.getCellMeta(0, 0);

    expect(meta.sourceDataValidator).toBeUndefined();
    expect(meta.sourceDataWarningMessage).toBeUndefined();
    expect(meta.dataType).toBe('number');
  });
});
