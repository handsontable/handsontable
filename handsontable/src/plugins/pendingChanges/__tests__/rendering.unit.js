import Handsontable from 'handsontable/base';
import {
  registerPlugin, PendingChanges, AutoLink,
} from 'handsontable/plugins';
import { registerAllCellTypes } from 'handsontable/cellTypes';
import { registerRenderer, htmlRenderer } from 'handsontable/renderers';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { CELL_DESCRIPTION_ID_PREFIX } from '../../../helpers/a11y';
import plPL from '../../../i18n/languages/pl-PL';

registerPlugin(PendingChanges);
registerPlugin(AutoLink);
registerAllCellTypes();
registerRenderer(htmlRenderer);

// The numeric validator answers a task after the write.
const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

describe('PendingChanges decoration in the render path', () => {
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

  function createGrid(settings = {}) {
    hot = new Handsontable(container, {
      data: [
        { name: 'Ann', price: 165, done: false, secret: 'old' },
        { name: 'Bob', price: 10, done: true, secret: 'old' },
      ],
      columns: [
        { data: 'name' },
        {
          data: 'price',
          type: 'numeric',
          numericFormat: { style: 'currency', currency: 'USD', minimumFractionDigits: 2 },
        },
        { data: 'done', type: 'checkbox' },
        { data: 'secret', type: 'password' },
      ],
      colHeaders: true,
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot;
  }

  /**
   * Reads the cell's description, without the column header reference.
   *
   * @param {number} row The visual row.
   * @param {number} column The visual column.
   * @returns {string[]}
   */
  function descriptionOf(row, column) {
    return (hot.getCell(row, column).getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter(id => id.startsWith(CELL_DESCRIPTION_ID_PREFIX))
      .map(id => hot.rootElement.querySelector(`[id="${id}"]`)?.textContent ?? '');
  }

  function isDecorated(row, column) {
    const td = hot.getCell(row, column);

    return td.classList.contains('htPendingCell') || td.querySelector('.htPendingMarker') !== null;
  }

  it('marks a changed cell and describes it', () => {
    createGrid();

    hot.setDataAtCell(0, 0, 'Anna');

    const td = hot.getCell(0, 0);

    expect(td.classList.contains('htPendingCell')).toBe(true);
    expect(td.querySelector('.htPendingMarker').getAttribute('aria-hidden')).toBe('true');
    expect(descriptionOf(0, 0)).toEqual(['unsaved change']);
    expect(isDecorated(1, 0)).toBe(false);
    expect(isDecorated(0, 1)).toBe(false);
    expect(descriptionOf(1, 0)).toEqual([]);
  });

  it('keeps the classes the renderer set', async() => {
    createGrid();

    hot.setDataAtCell(0, 1, 170);
    await nextTask();

    const td = hot.getCell(0, 1);

    expect(td.classList.contains('htNumeric')).toBe(true);
    expect(td.classList.contains('htRight')).toBe(true);
    expect(td.classList.contains('htPendingCell')).toBe(true);
  });

  it('drops the decoration when the value is typed back', () => {
    createGrid();

    hot.setDataAtCell(0, 0, 'Anna');
    hot.setDataAtCell(0, 0, 'Ann');

    expect(isDecorated(0, 0)).toBe(false);
    expect(descriptionOf(0, 0)).toEqual([]);
  });

  it.each([
    ['commit', undefined],
    ['discard', undefined],
    ['commit', 'onChange'],
    ['discard', 'onChange'],
  ])('drops the decoration on %s() (renderMode %s)', (method, renderMode) => {
    createGrid(renderMode ? { renderMode } : {});

    hot.setDataAtCell(0, 0, 'Anna');
    expect(isDecorated(0, 0)).toBe(true);

    hot.getPlugin('pendingChanges')[method]();

    expect(isDecorated(0, 0)).toBe(false);
    expect(descriptionOf(0, 0)).toEqual([]);
    expect(hot.getCell(0, 0).textContent).toBe(method === 'commit' ? 'Anna' : 'Ann');
  });

  it('decorates and undecorates under renderMode onChange on an edit and a revert', () => {
    createGrid({ renderMode: 'onChange' });

    expect(hot.getSettings().renderMode).toBe('onChange');

    hot.setDataAtCell(0, 0, 'Anna');
    expect(isDecorated(0, 0)).toBe(true);
    expect(descriptionOf(0, 0)).toEqual(['unsaved change']);

    hot.setDataAtCell(0, 0, 'Ann');
    expect(isDecorated(0, 0)).toBe(false);
    expect(descriptionOf(0, 0)).toEqual([]);
  });

  it('shows the formatted old value crossed out with showPrevious', async() => {
    createGrid({ pendingChanges: { showPrevious: true } });

    hot.setDataAtCell(0, 1, 170);
    await nextTask();

    const td = hot.getCell(0, 1);
    const del = td.querySelector('del.htPendingPrevious');

    expect(del.textContent).toBe('$165.00');
    expect(del.getAttribute('aria-hidden')).toBe('true');
    expect(td.querySelector('.htPendingPreviousMessage').textContent).toBe(' changed from $165.00');
    expect(td.textContent).toBe('$170.00$165.00 changed from $165.00');
    // The phrase stays a description of its own; the old value is not part of it.
    expect(descriptionOf(0, 1)).toEqual(['unsaved change']);
  });

  it.each([
    ['a plain cell', {}],
    ['a clamped cell', { textEllipsis: 2 }],
    ['a cell of an exact-height row', { rowHeights: 40 }],
  ])('keeps one value box per paint in %s', (label, settings) => {
    createGrid({ pendingChanges: { showPrevious: true }, ...settings });

    hot.setDataAtCell(0, 0, 'Anna');
    hot.render();
    hot.render();

    const td = hot.getCell(0, 0);
    const value = td.querySelectorAll('.htPendingValue');

    expect(value.length).toBe(1);
    expect(td.querySelectorAll('del').length).toBe(1);
    expect(td.querySelectorAll('.htPendingMarker').length).toBe(1);
    expect(td.querySelectorAll('.htPendingPreviousMessage').length).toBe(1);
    expect(value[0].querySelector('.htPendingNew').textContent).toBe('Anna');
    expect(td.textContent).toBe('AnnaAnn changed from Ann');

    if (settings.textEllipsis) {
      expect(value[0].parentElement.classList.contains('htLineClamp')).toBe(true);
    }

    hot.setDataAtCell(0, 0, 'Ann');

    expect(td.querySelector('.htPendingValue, .htPendingNew, del')).toBeNull();
    expect(td.textContent).toBe('Ann');
  });

  it('shows no old value when it formats the same as the new one', async() => {
    createGrid({ pendingChanges: { showPrevious: true } });

    // `$165.004` and `$165.00` both read `$165.00` in the column's currency format.
    hot.setDataAtCell(0, 1, 165.004);
    await nextTask();

    const td = hot.getCell(0, 1);

    expect(hot.getPlugin('pendingChanges').isCellChanged(0, 1)).toBe(true);
    expect(td.classList.contains('htPendingCell')).toBe(true);
    expect(td.querySelector('del, .htPendingPreviousMessage')).toBeNull();
    expect(td.textContent).toBe('$165.00');
    expect(descriptionOf(0, 1)).toEqual(['unsaved change']);

    // A value the format tells apart shows the old one again.
    hot.setDataAtCell(0, 1, 166);
    await nextTask();

    expect(hot.getCell(0, 1).querySelector('del').textContent).toBe('$165.00');
  });

  it('formats the old value through the column valueFormatter', () => {
    createGrid({
      pendingChanges: { showPrevious: true },
      columns: [{ data: 'name', valueFormatter: value => `<${value}>` }],
    });

    hot.setDataAtCell(0, 0, 'Anna');

    expect(hot.getCell(0, 0).querySelector('del').textContent).toBe('<Ann>');
    expect(hot.getCell(0, 0).querySelector('b')).toBeNull();
  });

  it('shows no old value when the committed value is empty', () => {
    createGrid({ pendingChanges: { showPrevious: true }, data: [{ name: '' }], columns: [{ data: 'name' }] });

    hot.setDataAtCell(0, 0, 'Anna');

    expect(isDecorated(0, 0)).toBe(true);
    expect(hot.getCell(0, 0).querySelector('del')).toBeNull();
    expect(hot.getCell(0, 0).querySelector('.htPendingPreviousMessage')).toBeNull();
  });

  it('shows the old value only after showPrevious is turned on, under renderMode onChange too', () => {
    createGrid({ renderMode: 'onChange' });

    hot.setDataAtCell(0, 0, 'Anna');
    expect(hot.getCell(0, 0).querySelector('del')).toBeNull();

    hot.updateSettings({ pendingChanges: { showPrevious: true } });

    expect(hot.getCell(0, 0).querySelector('del').textContent).toBe('Ann');
    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(true);

    hot.updateSettings({ pendingChanges: { showPrevious: false } });

    expect(hot.getCell(0, 0).querySelector('del')).toBeNull();
    expect(isDecorated(0, 0)).toBe(true);
  });

  it('writes no description part with ariaTags off', () => {
    createGrid({ ariaTags: false });

    hot.setDataAtCell(0, 0, 'Anna');

    expect(hot.getCell(0, 0).classList.contains('htPendingCell')).toBe(true);
    expect(hot.getCell(0, 0).hasAttribute('aria-describedby')).toBe(false);
  });

  it('decorates array data addressed by column index', () => {
    hot = new Handsontable(container, {
      data: [['a', 'b']],
      pendingChanges: { showPrevious: true },
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.setDataAtCell(0, 1, 'x');

    expect(hot.getCell(0, 1).classList.contains('htPendingCell')).toBe(true);
    expect(hot.getCell(0, 1).querySelector('del').textContent).toBe('b');
    expect(isDecorated(0, 0)).toBe(false);
  });

  it('follows the record when the rows are reordered', () => {
    createGrid();

    hot.setDataAtCell(0, 0, 'Anna');
    hot.rowIndexMapper.setIndexesSequence([1, 0]);
    hot.render();

    expect(hot.getCell(0, 0).textContent).toBe('Bob');
    expect(isDecorated(0, 0)).toBe(false);
    expect(isDecorated(1, 0)).toBe(true);
  });

  it.each([undefined, 'onChange'])('takes the decoration off when the plugin is disabled (renderMode %s)', (renderMode) => {
    createGrid({
      renderMode,
      pendingChanges: { showPrevious: true },
      columns: [{ data: 'name' }, { data: 'done', type: 'checkbox' }],
    });

    hot.setDataAtCell(0, 0, 'Anna');
    hot.setDataAtCell(0, 1, true);
    expect(isDecorated(0, 1)).toBe(true);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    hot.updateSettings({ pendingChanges: false });
    warn.mockRestore();

    expect(isDecorated(0, 0)).toBe(false);
    expect(isDecorated(0, 1)).toBe(false);
    expect(hot.getCell(0, 0).querySelector('del')).toBeNull();
    expect(hot.getCell(0, 0).querySelector('.htPendingPreviousMessage')).toBeNull();
    expect(descriptionOf(0, 0)).toEqual([]);
    expect(hot.getCell(0, 0).textContent).toBe('Ann');
  });

  it('takes the marker off on disable from a cell whose renderer keeps its DOM', () => {
    // A custom renderer that writes its content once and leaves the element alone afterwards.
    const keepsItsDom = (instance, TD) => {
      if (!TD.querySelector('.own')) {
        const own = TD.ownerDocument.createElement('span');

        own.className = 'own';
        TD.appendChild(own);
      }
    };

    createGrid({ columns: [{ data: 'name', renderer: keepsItsDom }] });

    hot.setDataAtCell(0, 0, 'Anna');
    expect(hot.getCell(0, 0).querySelector('.htPendingMarker')).not.toBeNull();

    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    hot.updateSettings({ pendingChanges: false });
    warn.mockRestore();

    expect(hot.getCell(0, 0).querySelector('.htPendingMarker')).toBeNull();
    expect(hot.getCell(0, 0).querySelector('.own')).not.toBeNull();
  });

  it('decorates after AutoLink, also when AutoLink is enabled later', () => {
    createGrid({
      pendingChanges: { showPrevious: true },
      data: [{ url: 'https://old.example.com' }],
      columns: [{ data: 'url' }],
    });

    // Enabled after PendingChanges, so its `afterRenderer` listener is added later.
    hot.updateSettings({ autoLink: true });
    hot.setDataAtCell(0, 0, 'https://new.example.com');

    const td = hot.getCell(0, 0);
    const links = td.querySelectorAll('a');

    expect(links.length).toBe(1);
    expect(links[0].getAttribute('href')).toMatch(/^https:\/\/new\.example\.com\/?$/);
    expect(links[0].textContent).toBe('https://new.example.com');
    expect(links[0].querySelector('del')).toBeNull();
    expect(links[0].querySelector('.htPendingPreviousMessage')).toBeNull();
    expect(td.querySelector('del').textContent).toBe('https://old.example.com');
    expect(td.querySelector('.htPendingPreviousMessage').textContent)
      .toBe(' changed from https://old.example.com');
    expect(descriptionOf(0, 0)).toEqual(['unsaved change, link']);
  });

  describe('the old value by cell type', () => {
    // jsdom lays nothing out, so the grid renders its first columns only: the typed column goes second. Row 1
    // holds the old value of row 0 and is not edited, so its text is what the renderer makes of that value.
    function createTypedGrid(column, oldValue, newValue) {
      createGrid({
        pendingChanges: { showPrevious: true },
        data: [{ name: 'a', value: oldValue }, { name: 'b', value: oldValue }],
        columns: [{ data: 'name' }, { data: 'value', ...column }],
      });

      hot.setDataAtCell(0, 1, newValue);
    }

    it.each([
      ['text', { type: 'text' }, 'old', 'new'],
      ['numeric', { type: 'numeric', numericFormat: { minimumFractionDigits: 2 } }, 165, 170],
      ['date', { type: 'date', dateFormat: { year: 'numeric', month: 'long', day: 'numeric' } },
        '2024-01-15', '2024-02-20'],
      ['time', { type: 'time', timeFormat: { hour: '2-digit', minute: '2-digit' } }, '09:30', '17:45'],
      ['intl-date', { type: 'intl-date', dateFormat: { year: 'numeric', month: 'short', day: 'numeric' } },
        '2024-01-15', '2024-02-20'],
      ['intl-time', { type: 'intl-time', timeFormat: { hour: '2-digit', minute: '2-digit' } }, '09:30', '17:45'],
      ['intl-datetime', { type: 'intl-datetime', datetimeFormat: { dateStyle: 'medium', timeStyle: 'short' } },
        '2024-01-15T09:30', '2024-02-20T17:45'],
    ])('shows it, formatted by the renderer, in a cell of type %s', async(label, column, oldValue, newValue) => {
      createTypedGrid(column, oldValue, newValue);
      // A validator answers a task after the write.
      await nextTask();

      const td = hot.getCell(0, 1);
      const formattedOld = hot.getCell(1, 1).textContent;

      expect(hot.getPlugin('pendingChanges').isCellChanged(0, 1)).toBe(true);
      expect(formattedOld).not.toBe('');
      // Every type but `text` formats the value, so the old value is the renderer's text, not the raw one.
      expect(formattedOld === String(oldValue)).toBe(column.type === 'text');
      expect(td.querySelector('del.htPendingPrevious').textContent).toBe(formattedOld);
      expect(td.querySelector('.htPendingPreviousMessage').textContent).toBe(` changed from ${formattedOld}`);
    });

    it.each([
      ['checkbox', { type: 'checkbox' }, false, true],
      ['password', { type: 'password' }, 'old', 'new'],
      ['dropdown', { type: 'dropdown', source: ['old', 'new'] }, 'old', 'new'],
      ['autocomplete', { type: 'autocomplete', source: ['old', 'new'] }, 'old', 'new'],
      ['select', { type: 'select', selectOptions: ['old', 'new'] }, 'old', 'new'],
      ['html', { renderer: 'html' }, '<b>old</b>', '<b>new</b>'],
      ['custom renderer', {
        renderer: (instance, TD, row, col, prop, value) => {
          TD.textContent = String(value);
        },
      }, 'old', 'new'],
    ])('shows none, but highlights and describes, a cell of type %s', async(label, column, oldValue, newValue) => {
      createTypedGrid(column, oldValue, newValue);
      await nextTask();

      const td = hot.getCell(0, 1);

      expect(hot.getPlugin('pendingChanges').isCellChanged(0, 1)).toBe(true);
      expect(td.classList.contains('htPendingCell')).toBe(true);
      expect(td.querySelector('.htPendingMarker')).not.toBeNull();
      expect(td.querySelector('del')).toBeNull();
      expect(td.querySelector('.htPendingPreviousMessage')).toBeNull();
      expect(descriptionOf(0, 1)).toEqual(['unsaved change']);
    });
  });

  it('says "changed from" in the grid language', () => {
    Handsontable.languages.registerLanguageDictionary(plPL);
    createGrid({ language: 'pl-PL', pendingChanges: { showPrevious: true } });

    hot.setDataAtCell(0, 0, 'Anna');

    expect(hot.getCell(0, 0).querySelector('.htPendingPreviousMessage').textContent).toBe(' zmieniono z Ann');
    expect(descriptionOf(0, 0)).toEqual(['niezapisana zmiana']);
  });

  it('takes the decoration off when new data is loaded', () => {
    createGrid({ renderMode: 'onChange' });

    hot.setDataAtCell(0, 0, 'Anna');
    hot.loadData([{ name: 'Ann' }, { name: 'Bob' }]);

    expect(isDecorated(0, 0)).toBe(false);
    expect(descriptionOf(0, 0)).toEqual([]);
  });

  it('asks the store about no cell while nothing is pending', () => {
    createGrid();

    const plugin = hot.getPlugin('pendingChanges');
    const spy = jest.spyOn(plugin, 'isCellChanged');

    hot.render();

    expect(spy).not.toHaveBeenCalled();

    let painted = 0;

    hot.addHook('afterRenderer', () => {
      painted += 1;
    });
    hot.setDataAtCell(0, 0, 'Anna');
    spy.mockClear();
    painted = 0;
    hot.render();

    // Once per painted cell, no more.
    expect(painted).toBeGreaterThan(0);
    expect(spy).toHaveBeenCalledTimes(painted);
  });
});
