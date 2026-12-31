import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { registerAllCellTypes } from 'handsontable/cellTypes';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { CELL_DESCRIPTION_ID_PREFIX } from '../../../helpers/a11y';
import plPL from '../../../i18n/languages/pl-PL';
import { decorateImpactCell, undecoratePendingCell } from '../decoration';
import { createFormulasGrid } from './formulasGrid';

registerPlugin(PendingChanges);
registerAllCellTypes();

// The numeric validator answers a task after the write.
const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

describe('decorateImpactCell()', () => {
  const createCell = (text) => {
    const TD = document.createElement('td');

    TD.textContent = text;

    return TD;
  };

  it('marks the cell, with a dotted marker hidden from assistive technology, and keeps the value', () => {
    const TD = createCell('100');

    decorateImpactCell(TD, {
      description: 'affected by unsaved changes', delta: null, previousText: null, message: '', ariaTags: false,
    });

    expect(TD.classList.contains('htPendingImpact')).toBe(true);
    expect(TD.classList.contains('htPendingCell')).toBe(false);
    expect(TD.querySelector('.htPendingMarker.htPendingMarkerImpact')?.getAttribute('aria-hidden')).toBe('true');
    expect(TD.querySelector('.htPendingImpactDelta, .htPendingImpactMessage')).toBeNull();
    expect(TD.textContent).toBe('100');
  });

  it('shows a rise after the value in the DOM, hidden from assistive technology, with its message', () => {
    const TD = createCell('1,240,122');

    decorateImpactCell(TD, {
      description: 'affected by unsaved changes',
      delta: { direction: 'up', text: '40,122' },
      previousText: null,
      message: 'increased by 40,122',
      ariaTags: false,
    });

    const delta = TD.querySelector('.htPendingValue > .htPendingNew + .htPendingImpactDelta');

    expect(delta.textContent).toBe('↑ 40,122');
    expect(delta.getAttribute('aria-hidden')).toBe('true');
    expect(delta.classList.contains('htPendingImpactUp')).toBe(true);
    expect(delta.classList.contains('htPendingImpactDown')).toBe(false);
    expect(TD.querySelector('.htPendingNew').textContent).toBe('1,240,122');
    expect(TD.querySelector('.htPendingImpactMessage').textContent).toBe(' increased by 40,122');
  });

  it('shows a fall with a down arrow', () => {
    const TD = createCell('4');

    decorateImpactCell(TD, {
      description: '',
      delta: { direction: 'down', text: '6' },
      previousText: null,
      message: 'decreased by 6',
      ariaTags: false,
    });

    expect(TD.querySelector('.htPendingImpactDelta').textContent).toBe('↓ 6');
    expect(TD.querySelector('.htPendingImpactDelta').classList.contains('htPendingImpactDown')).toBe(true);
  });

  it('shows the old value crossed out for a value that is not a number', () => {
    const TD = createCell('Late');

    decorateImpactCell(TD, {
      description: '', delta: null, previousText: 'On time', message: 'changed from On time', ariaTags: false,
    });

    expect(TD.querySelector('.htPendingValue > del.htPendingPrevious').textContent).toBe('On time');
    expect(TD.querySelector('del.htPendingPrevious').getAttribute('aria-hidden')).toBe('true');
    expect(TD.querySelector('.htPendingImpactMessage').textContent).toBe(' changed from On time');
  });

  it('is taken off by undecoratePendingCell(), leaving the value', () => {
    const TD = createCell('1,240,122');

    decorateImpactCell(TD, {
      description: '',
      delta: { direction: 'up', text: '40,122' },
      previousText: null,
      message: 'increased by 40,122',
      ariaTags: false,
    });
    undecoratePendingCell(TD);

    expect(TD.querySelectorAll('span, del').length).toBe(0);
    expect(TD.hasAttribute('data-ht-pending')).toBe(false);
    expect(TD.textContent).toBe('1,240,122');
  });
});

describe('PendingChanges impact in the render path', () => {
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

  // jsdom measures nothing, so only the first columns render: the computed columns come first.
  const total = {
    data: 'total',
    type: 'numeric',
    readOnly: true,
    numericFormat: { style: 'currency', currency: 'USD', minimumFractionDigits: 2 },
    dependsOn: ['qty', 'price'],
    valueGetter(value, row) {
      return this.getDataAtRowProp(row, 'qty') * this.getDataAtRowProp(row, 'price');
    },
  };
  const status = {
    data: 'status',
    readOnly: true,
    dependsOn: ['qty'],
    valueGetter(value, row) {
      return this.getDataAtRowProp(row, 'qty') > 3 ? 'Bulk' : 'Standard';
    },
  };
  const QTY = 2;
  const PRICE = 3;

  const createGrid = (settings = {}) => {
    hot = new Handsontable(container, {
      data: [{ qty: 2, price: 10 }, { qty: 3, price: 5 }],
      columns: [total, status, { data: 'qty', type: 'numeric' }, { data: 'price', type: 'numeric' }],
      colHeaders: true,
      pendingChanges: { showImpact: true },
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot.getPlugin('pendingChanges');
  };

  function descriptionOf(row, column) {
    return (hot.getCell(row, column).getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter(id => id.startsWith(CELL_DESCRIPTION_ID_PREFIX))
      .map(id => hot.rootElement.querySelector(`[id="${id}"]`)?.textContent ?? '');
  }

  it('draws the difference in the cell number format, and no changed-cell state', async() => {
    const plugin = createGrid();

    hot.setDataAtCell(0, QTY, 5);
    await nextTask();

    const cell = hot.getCell(0, 0);

    expect(plugin.isCellChanged(0, QTY)).toBe(true);
    expect(cell.classList.contains('htPendingImpact')).toBe(true);
    expect(cell.classList.contains('htPendingCell')).toBe(false);
    expect(cell.querySelector('.htPendingImpactDelta').textContent).toBe('↑ $30.00');
    expect(cell.querySelector('.htPendingNew').textContent).toBe('$50.00');
    expect(cell.querySelector('.htPendingImpactMessage').textContent).toBe(' increased by $30.00');
    expect(descriptionOf(0, 0)).toEqual(['affected by unsaved changes, read only']);
  });

  it('keeps the value first in the DOM, the order a screen reader meets', async() => {
    createGrid();
    hot.setDataAtCell(0, QTY, 5);
    await nextTask();

    const box = hot.getCell(0, 0).querySelector('.htPendingValue');

    expect(Array.from(box.children, child => child.className))
      .toEqual(['htPendingNew', 'htPendingImpactDelta htPendingImpactUp']);
  });

  it('draws a fall with the down arrow', async() => {
    createGrid();
    hot.setDataAtCell(1, PRICE, 2);
    await nextTask();

    expect(hot.getCell(1, 0).querySelector('.htPendingImpactDelta').textContent).toBe('↓ $9.00');
    expect(hot.getCell(1, 0).querySelector('.htPendingImpactMessage').textContent).toBe(' decreased by $9.00');
  });

  it('draws the old value crossed out for a difference that reads as zero in the cell number format', async() => {
    createGrid();
    hot.setDataAtCell(0, PRICE, 10.001);
    await nextTask();

    const cell = hot.getCell(0, 0);

    // 20 → 20.002: "↑ $0.00" would read as no change.
    expect(cell.classList.contains('htPendingImpact')).toBe(true);
    expect(cell.querySelector('.htPendingImpactDelta')).toBeNull();
    expect(cell.querySelector('del.htPendingPrevious').textContent).toBe('$20.00');
    expect(cell.querySelector('.htPendingImpactMessage').textContent).toBe(' changed from $20.00');
  });

  it('draws the old value crossed out for a value that is not a number', async() => {
    createGrid();
    hot.setDataAtCell(0, QTY, 5);
    await nextTask();

    const cell = hot.getCell(0, 1);

    expect(cell.querySelector('del.htPendingPrevious').textContent).toBe('Standard');
    expect(cell.querySelector('.htPendingNew').textContent).toBe('Bulk');
    expect(cell.querySelector('.htPendingImpactMessage').textContent).toBe(' changed from Standard');
  });

  it('draws the class and the marker only, for a renderer that is not text-like', async() => {
    hot = new Handsontable(container, {
      data: [{ qty: 2 }],
      columns: [
        {
          data: 'big',
          type: 'checkbox',
          readOnly: true,
          dependsOn: ['qty'],
          valueGetter(value, row) {
            return this.getDataAtRowProp(row, 'qty') > 3;
          },
        },
        { data: 'qty', type: 'numeric' },
      ],
      pendingChanges: { showImpact: true },
      licenseKey: TEST_LICENSE_KEY,
    });
    hot.setDataAtCell(0, 1, 5);
    await nextTask();

    const cell = hot.getCell(0, 0);

    expect(cell.classList.contains('htPendingImpact')).toBe(true);
    expect(cell.querySelector('.htPendingMarkerImpact')).not.toBeNull();
    expect(cell.querySelector('.htPendingImpactDelta, .htPendingPrevious, .htPendingImpactMessage')).toBeNull();
    expect(descriptionOf(0, 0)).toEqual(['affected by unsaved changes, read only']);
  });

  it('describes an affected cell, in the grid language', async() => {
    Handsontable.languages.registerLanguageDictionary(plPL);
    createGrid({ language: 'pl-PL' });
    hot.setDataAtCell(0, QTY, 5);
    await nextTask();

    expect(descriptionOf(0, 0)).toEqual(['zależy od niezapisanych zmian, tylko do odczytu']);
    expect(hot.getCell(0, 0).querySelector('.htPendingImpactMessage').textContent)
      .toBe(` wzrost o ${hot.getCell(0, 0).querySelector('.htPendingImpactDelta').textContent.slice(2)}`);
  });

  it('draws nothing on a dependent whose value did not change, and nothing on the other rows', async() => {
    createGrid();
    // 4 × 5 is 20, as 2 × 10 was.
    hot.setDataAtCell(0, QTY, 4);
    hot.setDataAtCell(0, PRICE, 5);
    await nextTask();
    await nextTask();

    expect(hot.getCell(0, 0).classList.contains('htPendingImpact')).toBe(false);
    expect(hot.getCell(0, 0).hasAttribute('data-ht-pending')).toBe(false);
    expect(hot.getCell(0, 1).classList.contains('htPendingImpact')).toBe(true);
    expect(hot.getCell(1, 0).classList.contains('htPendingImpact')).toBe(false);
  });

  it('draws nothing with showImpact off, and the difference once it is turned on', async() => {
    createGrid({ pendingChanges: true });
    hot.setDataAtCell(0, QTY, 5);
    await nextTask();

    expect(hot.getCell(0, 0).classList.contains('htPendingImpact')).toBe(false);

    hot.updateSettings({ pendingChanges: { showImpact: true } });

    expect(hot.getCell(0, 0).querySelector('.htPendingImpactDelta').textContent).toBe('↑ $30.00');
  });

  it('takes the decoration off on commit and on discard, also with renderMode onChange', async() => {
    const plugin = createGrid({ renderMode: 'onChange' });

    hot.setDataAtCell(0, QTY, 5);
    await nextTask();

    expect(hot.getCell(0, 0).classList.contains('htPendingImpact')).toBe(true);

    plugin.commit();

    expect(hot.getCell(0, 0).classList.contains('htPendingImpact')).toBe(false);
    expect(hot.getCell(0, 0).textContent).toBe('$50.00');

    hot.setDataAtCell(0, QTY, 6);
    await nextTask();

    expect(hot.getCell(0, 0).querySelector('.htPendingImpactDelta').textContent).toBe('↑ $10.00');

    plugin.discard();

    expect(hot.getCell(0, 0).classList.contains('htPendingImpact')).toBe(false);
    expect(hot.getCell(0, 0).textContent).toBe('$50.00');
  });

  it('takes the decoration off when the plugin is disabled', async() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    createGrid();
    hot.setDataAtCell(0, QTY, 5);
    await nextTask();

    expect(hot.rootElement.querySelectorAll('.htPendingImpact').length).toBeGreaterThan(0);

    hot.updateSettings({ pendingChanges: false });

    expect(hot.rootElement.querySelectorAll('.htPendingImpact, .htPendingImpactDelta').length).toBe(0);
    console.warn.mockRestore();
  });
});

describe('PendingChanges impact of formula cells in the render path', () => {
  let grid;

  afterEach(() => {
    grid?.destroy();
    grid = null;
  });

  it.each(['afterChange', 'onChange'])('draws the difference of a formula cell, and takes it off (renderMode %s)',
    (renderMode) => {
      grid = createFormulasGrid({
        // The formula first: jsdom renders the first columns only.
        data: [['=B1*C1', 10, 5]],
        pendingChanges: { showImpact: true },
        renderMode,
      });

      const { hot, pending } = grid;

      hot.setDataAtCell(0, 1, 20);

      expect(hot.getCell(0, 0).classList.contains('htPendingImpact')).toBe(true);
      expect(hot.getCell(0, 0).querySelector('.htPendingImpactDelta').textContent).toBe('↑ 50');

      // A second edit of a source walked before.
      hot.setDataAtCell(0, 1, 30);

      expect(hot.getCell(0, 0).querySelector('.htPendingImpactDelta').textContent).toBe('↑ 100');

      pending.commit();

      expect(hot.getCell(0, 0).classList.contains('htPendingImpact')).toBe(false);
      expect(hot.getCell(0, 0).textContent).toBe('150');

      hot.setDataAtCell(0, 1, 40);

      expect(hot.getCell(0, 0).querySelector('.htPendingImpactDelta').textContent).toBe('↑ 50');

      pending.discard();

      expect(hot.getCell(0, 0).classList.contains('htPendingImpact')).toBe(false);
      expect(hot.getCell(0, 0).textContent).toBe('150');
    });
});
