import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, UndoRedo } from 'handsontable/plugins';
import { registerLanguageDictionary } from 'handsontable/i18n';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { CELL_DESCRIPTION_ID_PREFIX } from '../../../helpers/a11y';
import plPL from '../../../i18n/languages/pl-PL';

registerPlugin(PendingChanges);
registerPlugin(UndoRedo);
registerLanguageDictionary(plPL);

const STRUCTURE_SELECTOR = '.htPendingRow, .htPendingRemoved, .htPendingStrike, .htPendingMarker';

describe('PendingChanges drawing of inserted and marked rows and columns', () => {
  const grids = [];
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    grids.forEach(grid => !grid.isDestroyed && grid.destroy());
    grids.length = 0;
    container.remove();
  });

  function createGrid(settings = {}) {
    const grid = new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd'], ['e', 'f']],
      pendingChanges: true,
      ariaTags: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    grids.push(grid);

    return grid;
  }

  function descriptionOf(hot, td) {
    return (td.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter(id => id.startsWith(CELL_DESCRIPTION_ID_PREFIX))
      .map(id => hot.rootElement.querySelector(`[id="${id}"]`)?.textContent ?? '')
      .join(', ');
  }

  it.each([false, true])('paints with only rows inserted or marked without asking isCellChanged() (showImpact: %s)',
    (showImpact) => {
      const hot = createGrid({ pendingChanges: { showImpact } });
      const plugin = hot.getPlugin('pendingChanges');

      hot.alter('remove_row', 0, 1);

      const isCellChanged = jest.spyOn(plugin, 'isCellChanged');

      hot.render();

      expect(isCellChanged).not.toHaveBeenCalled();
      expect(hot.getCell(0, 0).classList.contains('htPendingRemoved')).toBe(true);
      isCellChanged.mockRestore();
      hot.destroy();
    });

  it('a marked row: class, strike line, header class, description, aria-readonly', () => {
    const hot = createGrid({ rowHeaders: true, colHeaders: true });

    hot.alter('remove_row', 1, 1);

    const td = hot.getCell(1, 0);
    const strikes = td.querySelectorAll('.htPendingStrike');

    expect(td.classList.contains('htPendingRemoved')).toBe(true);
    expect(strikes).toHaveLength(1);
    expect(strikes[0].getAttribute('aria-hidden')).toBe('true');
    expect(strikes[0].textContent).toBe('');
    expect(td.textContent).toBe('c');
    expect(hot.getCell(1, 1).classList.contains('htPendingRemoved')).toBe(true);
    expect(hot.getCell(1, -1).classList.contains('htPendingRemoved')).toBe(true);
    expect(hot.getCell(1, -1).querySelector('.htPendingMarker')).toBe(null);
    expect(descriptionOf(hot, td)).toBe('marked for removal, read only');
    expect(td.getAttribute('aria-readonly')).toBe('true');
    expect(hot.getCell(0, 0).classList.contains('htPendingRemoved')).toBe(false);
    expect(hot.getCell(0, 0).querySelector('.htPendingStrike')).toBe(null);
    expect(hot.getCell(0, -1).classList.contains('htPendingRemoved')).toBe(false);
    expect(hot.getCell(-1, 0).classList.contains('htPendingRemoved')).toBe(false);
  });

  it('a marked column: class and strike line on its cells, the class on its header', () => {
    const hot = createGrid({ rowHeaders: true, colHeaders: true });

    hot.alter('remove_col', 1, 1);

    expect(hot.getCell(0, 1).classList.contains('htPendingRemoved')).toBe(true);
    expect(hot.getCell(1, 1).querySelector('.htPendingStrike')).not.toBe(null);
    expect(hot.getCell(-1, 1).classList.contains('htPendingRemoved')).toBe(true);
    expect(descriptionOf(hot, hot.getCell(0, 1))).toContain('marked for removal');
    expect(hot.getCell(0, 1).getAttribute('aria-readonly')).toBe('true');
    expect(hot.getCell(0, 0).classList.contains('htPendingRemoved')).toBe(false);
    expect(hot.getCell(-1, 0).classList.contains('htPendingRemoved')).toBe(false);
    expect(hot.getCell(0, -1).classList.contains('htPendingRemoved')).toBe(false);
  });

  it('an edit made before the mark is drawn as marked, not as changed', () => {
    const hot = createGrid();

    hot.setDataAtCell(1, 0, 'C');
    hot.alter('remove_row', 1, 1);

    const td = hot.getCell(1, 0);

    expect(td.classList.contains('htPendingRemoved')).toBe(true);
    expect(td.classList.contains('htPendingCell')).toBe(false);
    expect(td.querySelector('.htPendingMarker')).toBe(null);
    expect(descriptionOf(hot, td)).not.toContain('unsaved change');
  });

  it('an inserted row: htPendingRow on every cell, the marker on its row header, "new row"', () => {
    const hot = createGrid({ rowHeaders: true });

    hot.alter('insert_row_above', 0, 1);
    hot.setDataAtCell(0, 1, 'typed');

    const marker = hot.getCell(0, -1).querySelectorAll('.htPendingMarker');

    expect(hot.getCell(0, 0).classList.contains('htPendingRow')).toBe(true);
    expect(hot.getCell(0, 1).classList.contains('htPendingRow')).toBe(true);
    expect(hot.getCell(0, 1).classList.contains('htPendingCell')).toBe(false);
    expect(hot.getCell(0, -1).classList.contains('htPendingRow')).toBe(true);
    expect(marker).toHaveLength(1);
    expect(marker[0].getAttribute('aria-hidden')).toBe('true');
    expect(marker[0].classList.contains('htPendingMarkerColumn')).toBe(false);
    expect(hot.getCell(0, 0).querySelector('.htPendingMarker')).toBe(null);
    expect(descriptionOf(hot, hot.getCell(0, 0))).toBe('new row');
    expect(descriptionOf(hot, hot.getCell(0, 1))).toBe('new row');
    expect(hot.getCell(1, 0).classList.contains('htPendingRow')).toBe(false);
    expect(hot.getCell(1, -1).classList.contains('htPendingRow')).toBe(false);
    expect(hot.getCell(1, -1).querySelector('.htPendingMarker')).toBe(null);
  });

  it('an inserted row with no row headers: the marker is on its first rendered cell', () => {
    const hot = createGrid({ rowHeaders: false });

    hot.alter('insert_row_above', 0, 1);

    expect(hot.getCell(0, 0).querySelectorAll('.htPendingMarker')).toHaveLength(1);
    expect(hot.getCell(0, 1).querySelector('.htPendingMarker')).toBe(null);
  });

  it('an inserted column: htPendingRow, the column marker on its header, "new column"', () => {
    const hot = createGrid({ colHeaders: true, rowHeaders: true });

    hot.alter('insert_col_start', 1, 1);

    expect(hot.getCell(0, 1).classList.contains('htPendingRow')).toBe(true);
    expect(hot.getCell(1, 1).classList.contains('htPendingRow')).toBe(true);
    expect(hot.getCell(-1, 1).classList.contains('htPendingRow')).toBe(true);
    expect(hot.getCell(-1, 1).querySelectorAll('.htPendingMarker.htPendingMarkerColumn')).toHaveLength(1);
    expect(hot.getCell(0, 1).querySelector('.htPendingMarker')).toBe(null);
    expect(descriptionOf(hot, hot.getCell(0, 1))).toBe('new column');
    expect(hot.getCell(0, 0).classList.contains('htPendingRow')).toBe(false);
    expect(hot.getCell(-1, 0).classList.contains('htPendingRow')).toBe(false);
    expect(hot.getCell(-1, 0).querySelector('.htPendingMarker')).toBe(null);
    expect(hot.getCell(0, -1).classList.contains('htPendingRow')).toBe(false);
  });

  it('an inserted column with no column headers: the marker is on its first rendered cell', () => {
    const hot = createGrid({ colHeaders: false });

    hot.alter('insert_col_start', 1, 1);

    expect(hot.getCell(0, 1).querySelectorAll('.htPendingMarker.htPendingMarkerColumn')).toHaveLength(1);
    expect(hot.getCell(1, 1).querySelector('.htPendingMarker')).toBe(null);
  });

  it('a row inserted and then marked is drawn as marked', () => {
    const hot = createGrid({ rowHeaders: true });

    hot.alter('insert_row_above', 0, 1);
    hot.alter('remove_row', 0, 1);

    expect(hot.getCell(0, 0).classList.contains('htPendingRemoved')).toBe(true);
    expect(hot.getCell(0, 0).classList.contains('htPendingRow')).toBe(false);
    expect(hot.getCell(0, -1).classList.contains('htPendingRemoved')).toBe(true);
    expect(hot.getCell(0, -1).classList.contains('htPendingRow')).toBe(false);
    expect(hot.getCell(0, -1).querySelector('.htPendingMarker')).toBe(null);
  });

  it('a changed cell outside the inserted and marked rows keeps its own decoration', () => {
    const hot = createGrid();

    hot.alter('insert_row_above', 0, 1);
    hot.setDataAtCell(1, 0, 'A');

    expect(hot.getCell(1, 0).classList.contains('htPendingCell')).toBe(true);
    expect(hot.getCell(1, 0).classList.contains('htPendingRow')).toBe(false);
    expect(descriptionOf(hot, hot.getCell(1, 0))).toBe('unsaved change');
  });

  it('describes in the language of the grid', () => {
    const hot = createGrid({ language: 'pl-PL' });

    hot.alter('insert_row_above', 0, 1);
    hot.alter('insert_col_start', 1, 1);
    hot.alter('remove_col', 0, 1);

    // A row wins over a column, and a mark over an insert.
    expect(descriptionOf(hot, hot.getCell(0, 1))).toBe('nowy wiersz');
    expect(descriptionOf(hot, hot.getCell(1, 1))).toBe('nowa kolumna');
    expect(descriptionOf(hot, hot.getCell(0, 0))).toContain('oznaczone do usunięcia');
  });

  it('draws with ariaTags off, with no description', () => {
    const hot = createGrid({ ariaTags: false });

    hot.alter('insert_row_above', 0, 1);
    hot.alter('remove_row', 1, 1);

    expect(hot.getCell(0, 0).classList.contains('htPendingRow')).toBe(true);
    expect(hot.getCell(0, 0).hasAttribute('aria-describedby')).toBe(false);
    expect(hot.getCell(1, 0).querySelector('.htPendingStrike')).not.toBe(null);
    expect(hot.getCell(1, 0).hasAttribute('aria-describedby')).toBe(false);

  });

  it('the decoration follows its record when a row is inserted above it', () => {
    const hot = createGrid({ rowHeaders: true });

    hot.alter('remove_row', 0, 1);
    hot.alter('insert_row_above', 0, 1, 'pendingChanges.bypass');

    expect(hot.getCell(1, 0).classList.contains('htPendingRemoved')).toBe(true);
    expect(hot.getCell(1, -1).classList.contains('htPendingRemoved')).toBe(true);
    expect(hot.getCell(0, 0).classList.contains('htPendingRemoved')).toBe(false);
    expect(hot.getCell(0, 0).querySelector('.htPendingStrike')).toBe(null);
    expect(hot.getCell(0, -1).classList.contains('htPendingRemoved')).toBe(false);
  });

  it('a repaint draws each element once', () => {
    const hot = createGrid({ rowHeaders: true });

    hot.alter('insert_row_above', 0, 1);
    hot.alter('remove_row', 1, 1);
    hot.render();
    hot.render();

    expect(hot.getCell(0, -1).querySelectorAll('.htPendingMarker')).toHaveLength(1);
    expect(hot.getCell(1, 0).querySelectorAll('.htPendingStrike')).toHaveLength(1);
  });

  ['discard', 'commit'].forEach((method) => {
    it(`${method}() takes every decoration off, also with renderMode onChange`, () => {
      const hot = createGrid({ rowHeaders: true, colHeaders: true, renderMode: 'onChange' });

      hot.alter('insert_row_above', 0, 1);
      hot.alter('insert_col_start', 0, 1);
      hot.alter('remove_row', 2, 1);

      expect(hot.rootElement.querySelectorAll(STRUCTURE_SELECTOR).length).toBeGreaterThan(0);

      hot.getPlugin('pendingChanges')[method]();

      expect(hot.rootElement.querySelectorAll(STRUCTURE_SELECTOR)).toHaveLength(0);
    });
  });

  it('undo of an insert and of a mark takes the decoration off, redo draws it again', () => {
    const hot = createGrid({ rowHeaders: true, undo: true, renderMode: 'onChange' });
    const undoRedo = hot.getPlugin('undoRedo');

    hot.alter('remove_row', 1, 1);
    undoRedo.undo();

    expect(hot.rootElement.querySelectorAll(STRUCTURE_SELECTOR)).toHaveLength(0);

    undoRedo.redo();

    expect(hot.getCell(1, 0).classList.contains('htPendingRemoved')).toBe(true);
    expect(hot.getCell(1, -1).classList.contains('htPendingRemoved')).toBe(true);
  });

  it('disabling the plugin takes every decoration off', () => {
    const hot = createGrid({ rowHeaders: true, colHeaders: true });

    hot.alter('insert_row_above', 0, 1);
    hot.alter('insert_col_start', 0, 1);
    hot.alter('remove_row', 2, 1);
    hot.updateSettings({ pendingChanges: false });

    expect(hot.rootElement.querySelectorAll(STRUCTURE_SELECTOR)).toHaveLength(0);
  });

  it('a column header that spans several columns is left plain', () => {
    const hot = createGrid({ colHeaders: true });
    const TH = document.createElement('th');

    hot.alter('insert_col_start', 0, 1);
    TH.colSpan = 2;
    hot.runHooks('afterGetColHeader', 0, TH, 0);

    expect(TH.classList.contains('htPendingRow')).toBe(false);
    expect(TH.querySelector('.htPendingMarker')).toBe(null);

    TH.colSpan = 1;
    hot.runHooks('afterGetColHeader', 0, TH, 0);

    expect(TH.classList.contains('htPendingRow')).toBe(true);
  });

  it('draws one strike line in a cell whose renderer keeps its own nodes', () => {
    const hot = createGrid({
      renderer(instance, TD, row, column, prop, value) {
        if (!TD.querySelector('b')) {
          TD.appendChild(document.createElement('b'));
        }

        TD.querySelector('b').textContent = value;
      },
    });

    hot.alter('remove_row', 1, 1);
    hot.render();
    hot.render();

    expect(hot.getCell(1, 0).querySelectorAll('.htPendingStrike')).toHaveLength(1);

    hot.getPlugin('pendingChanges').discard();

    expect(hot.getCell(1, 0).querySelector('.htPendingStrike')).toBe(null);
    expect(hot.getCell(1, 0).querySelector('b').textContent).toBe('c');
  });

  it('a commit of an inserted row alone takes its decoration off with renderMode onChange', () => {
    const hot = createGrid({ rowHeaders: true, renderMode: 'onChange' });

    hot.alter('insert_row_above', 0, 1);
    hot.getPlugin('pendingChanges').commit();

    expect(hot.rootElement.querySelectorAll(STRUCTURE_SELECTOR)).toHaveLength(0);
  });

  it('removed: hide draws no marked row', () => {
    const hot = createGrid({ rowHeaders: true, pendingChanges: { removed: 'hide' } });

    hot.alter('remove_row', 1, 1);

    expect(hot.rootElement.querySelectorAll('.htPendingRemoved')).toHaveLength(0);
    expect(hot.getCell(1, 0)).toBe(null);
  });
});
