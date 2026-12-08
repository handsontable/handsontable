import Handsontable from 'handsontable/base';
import {
  registerPlugin, PendingChanges, AutoLink,
} from 'handsontable/plugins';
import {
  registerCellType, NumericCellType, CheckboxCellType, PasswordCellType,
} from 'handsontable/cellTypes';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { CELL_DESCRIPTION_ID_PREFIX } from '../../../helpers/a11y';

registerPlugin(PendingChanges);
registerPlugin(AutoLink);
registerCellType(NumericCellType);
registerCellType(CheckboxCellType);
registerCellType(PasswordCellType);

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
    expect(td.textContent).toBe('$165.00$170.00 changed from $165.00');
    // The phrase stays a description of its own; the old value is not part of it.
    expect(descriptionOf(0, 1)).toEqual(['unsaved change']);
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

  // jsdom lays nothing out, so the grid renders its first columns only: each case puts its column second.
  it.each([
    ['checkbox', 'done', true],
    ['password', 'secret', 'new'],
  ])('shows no old value in a %s cell (its renderer builds its own DOM or hides the value)', (type, data, value) => {
    createGrid({ pendingChanges: { showPrevious: true }, columns: [{ data: 'name' }, { data, type }] });

    hot.setDataAtCell(0, 1, value);

    const td = hot.getCell(0, 1);

    expect(td.classList.contains('htPendingCell')).toBe(true);
    expect(td.querySelector('.htPendingMarker')).not.toBeNull();
    expect(td.querySelector('del')).toBeNull();
    expect(td.querySelector('.htPendingPreviousMessage')).toBeNull();
    expect(td.textContent).not.toContain('old');
    expect(descriptionOf(0, 1)).toEqual(['unsaved change']);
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
