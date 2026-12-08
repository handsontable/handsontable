import HyperFormula from 'hyperformula';
import Handsontable from '../../../index';
import { nativeAdapter } from '../../../utils/xlsxEngine/adapters/native';
import { loadFixture } from '../../../utils/xlsxEngine/__tests__/helpers/fixtures';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

describe('ImportFile#importWorkbook()', () => {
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
    jest.restoreAllMocks();
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * Builds a grid with ImportFile.
   *
   * @param {object} [settings] Grid settings.
   * @returns {object} The ImportFile plugin.
   */
  function build(settings = {}) {
    hot = new Handsontable(container, {
      data: [['old']],
      importFile: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot.getPlugin('importFile');
  }

  /**
   * Returns the names of the sheets bar's tabs, in order.
   *
   * @returns {string[]}
   */
  function tabNames() {
    return hot.getPlugin('sheetsBar').getSheets().map(({ name }) => name);
  }

  /**
   * Shows a tab of the sheets bar by its name.
   *
   * @param {string} name The tab's name.
   */
  function showTab(name) {
    hot.getPlugin('sheetsBar').setActiveSheet(name);
  }

  it('parses the file once and gives every visible sheet a tab of its own, in place of the previous tabs', async() => {
    const importFile = build({ sheetsBar: true });
    const read = jest.spyOn(nativeAdapter, 'read');

    const result = await importFile.importWorkbook('xlsx', loadFixture('workbook'));

    expect(read).toHaveBeenCalledTimes(1);
    expect(tabNames()).toEqual(['Summary', 'Sales']);
    expect(hot.getPlugin('sheetsBar').getSheets()[0].isActive).toBe(true);
    expect(hot.getDataAtCell(0, 0)).toBe('Total');
    expect(hot.getDataAtCell(0, 1)).toBe(30);

    showTab('Sales');

    expect(hot.getDataAtCell(1, 0)).toBe('North');
    expect(hot.getDataAtCell(2, 1)).toBe(20);
    expect(result.sheets.map(({ name, state, index }) => [name, state, index])).toEqual([
      ['Summary', 'visible', 0],
      ['Sales', 'visible', 1],
    ]);
    expect(result.workbookSheets.map(({ name }) => name)).toEqual(['Summary', 'Sales', 'Archive', 'Secret']);
  });

  it('imports the hidden and very hidden sheets too with `sheets: \'all\'`', async() => {
    const importFile = build({ sheetsBar: true });

    await importFile.importWorkbook('xlsx', loadFixture('workbook'), { sheets: 'all' });

    expect(tabNames()).toEqual(['Summary', 'Sales', 'Archive', 'Secret']);

    showTab('Secret');

    expect(hot.getDataAtCell(0, 0)).toBe('secret');
  });

  it('gives no tab to a very hidden `_HotValidation` helper sheet with `sheets: \'all\'`', async() => {
    const importFile = build({ sheetsBar: true });

    await importFile.importWorkbook('xlsx', loadFixture('validation'), { sheets: 'all' });

    expect(tabNames()).toEqual(['Data']);
  });

  it('imports the sheets a list names, by name or by index, each once', async() => {
    const importFile = build({ sheetsBar: true });

    await importFile.importWorkbook('xlsx', loadFixture('workbook'), { sheets: ['Archive', 1, 'Sales'] });

    expect(tabNames()).toEqual(['Archive', 'Sales']);
    expect(hot.getDataAtCell(0, 0)).toBe('archived');
  });

  it('keeps each sheet\'s merges on its own tab', async() => {
    const importFile = build({ sheetsBar: true, mergeCells: true });

    await importFile.importWorkbook('xlsx', loadFixture('workbook'));

    expect(hot.getPlugin('mergeCells').mergedCellsCollection.mergedCells).toHaveLength(0);

    showTab('Sales');

    expect(hot.getPlugin('mergeCells').mergedCellsCollection.get(3, 0)).toEqual(expect.objectContaining({
      row: 3, col: 0, rowspan: 1, colspan: 2,
    }));
  });

  it('keeps a formula that reads another imported sheet live when each tab has an engine sheet of its own', async() => {
    const engine = HyperFormula.buildFromSheets({ Sheet1: [['x']] }, { licenseKey: 'internal-use-in-handsontable' });
    const importFile = build({ sheetsBar: true, formulas: { engine } });

    await importFile.importWorkbook('xlsx', loadFixture('workbook'));

    expect(hot.getSourceDataAtCell(0, 1)).toBe('=Sales!B2+Sales!B3');
    expect(hot.getDataAtCell(0, 1)).toBe(30);
    expect(engine.getSheetNames()).toEqual(['Summary', 'Sales']);

    showTab('Sales');
    const answered = new Promise(resolve => hot.addHookOnce('postAfterValidate', resolve));

    hot.setDataAtCell(1, 1, 15);
    await answered;
    showTab('Summary');

    expect(hot.getDataAtCell(0, 1)).toBe(35);
  });

  it('gives the tabs of a second import the sheet names, in the bar and in the engine', async() => {
    const engine = HyperFormula.buildFromSheets({ Sheet1: [['x']] }, { licenseKey: 'internal-use-in-handsontable' });
    const importFile = build({ sheetsBar: true, formulas: { engine } });

    await importFile.importWorkbook('xlsx', loadFixture('workbook'));
    await importFile.importWorkbook('xlsx', loadFixture('workbook'));

    expect(tabNames()).toEqual(['Summary', 'Sales']);
    expect(engine.getSheetNames()).toEqual(['Summary', 'Sales']);
    expect(hot.getSourceDataAtCell(0, 1)).toBe('=Sales!B2+Sales!B3');
    expect(hot.getDataAtCell(0, 1)).toBe(30);
  });

  /**
   * Makes the reader give some of the fixture's sheets other names.
   *
   * @param {object} names The new names, keyed by the fixture's sheet names.
   */
  function renameReadSheets(names) {
    const read = nativeAdapter.read;

    jest.spyOn(nativeAdapter, 'read').mockImplementation(async(...args) => {
      const workbook = await read(...args);

      workbook.sheets.forEach((sheet) => {
        sheet.name = names[sheet.name] ?? sheet.name;
      });

      return workbook;
    });
  }

  it('imports a sheet whose name has a leading or trailing space under the name the bar stores', async() => {
    const importFile = build({ sheetsBar: true });

    renameReadSheets({ Summary: 'Summary ', Sales: ' Sales' });

    await importFile.importWorkbook('xlsx', loadFixture('workbook'));

    expect(tabNames()).toEqual(['Summary', 'Sales']);
    expect(hot.getDataAtCell(0, 0)).toBe('Total');
  });

  it('gives the tabs of a second import the bar\'s form of a name with a trailing space', async() => {
    const importFile = build({ sheetsBar: true });

    renameReadSheets({ Summary: 'Summary ', Sales: 'Sales ' });

    await importFile.importWorkbook('xlsx', loadFixture('workbook'));
    await importFile.importWorkbook('xlsx', loadFixture('workbook'));

    expect(tabNames()).toEqual(['Summary', 'Sales']);
  });

  it('shows each sheet\'s own imported styles on its tab with `importStyles: true`', async() => {
    const importFile = build({ sheetsBar: true });

    /**
     * Returns the declarations of the imported rule the cell at (0, 0) carries.
     *
     * @returns {string}
     */
    function stylesOfFirstCell() {
      const className = hot.getCellMeta(0, 0).className;
      const sheet = hot.rootWrapperElement.querySelector('style[data-hot-imported-styles]');
      const rule = sheet.textContent.split('}').find(text => text.includes(`td.${className}`));

      return rule.slice(rule.indexOf('{') + 1);
    }

    await importFile.importWorkbook('xlsx', loadFixture('workbook'), { importStyles: true });

    expect(hot.getCellMeta(0, 0).className).toMatch(/^htImported-/);
    expect(stylesOfFirstCell()).toContain('background-color:#ffff00');
    expect(stylesOfFirstCell()).not.toContain('font-weight');

    showTab('Sales');

    expect(hot.getCellMeta(0, 0).className).toMatch(/^htImported-/);
    expect(stylesOfFirstCell()).toContain('font-weight:bold');
    expect(stylesOfFirstCell()).not.toContain('background-color');

    showTab('Summary');

    expect(stylesOfFirstCell()).toContain('background-color:#ffff00');
  });

  it('fires the import hooks once per sheet, while the sheet\'s tab is shown', async() => {
    const shown = [];
    const importFile = build({
      sheetsBar: true,
      beforeImport() {
        shown.push(tabNames()[hot.getPlugin('sheetsBar').getSheets().findIndex(({ isActive }) => isActive)]);
      },
    });

    await importFile.importWorkbook('xlsx', loadFixture('workbook'));

    expect(shown).toEqual(['Summary', 'Sales']);
  });

  it('leaves a tab empty when a beforeImport listener cancels its sheet', async() => {
    const importFile = build({
      sheetsBar: true,
      beforeImport: result => result.data[0][0] !== 'Region' && undefined,
    });

    await importFile.importWorkbook('xlsx', loadFixture('workbook'));

    expect(hot.getDataAtCell(0, 0)).toBe('Total');

    showTab('Sales');

    expect(hot.getData()).toEqual([]);
  });

  it('waits for a validator that answers later before it shows the next tab, and keeps the validated change', async() => {
    const importFile = build({
      sheetsBar: true,
      validator: (value, callback) => {
        Promise.resolve().then(() => Promise.resolve()).then(() => Promise.resolve()).then(() => callback(true));
      },
      afterImport(result) {
        if (result.data[0][0] === 'Total') {
          hot.setDataAtCell(0, 0, 'Grand total');
        }
      },
    });

    await importFile.importWorkbook('xlsx', loadFixture('workbook'));

    expect(tabNames()).toEqual(['Summary', 'Sales']);
    expect(hot.getDataAtCell(0, 0)).toBe('Grand total');
    expect(hot._hasPendingValidation()).toBe(false);

    showTab('Sales');

    expect(hot.getDataAtCell(1, 0)).toBe('North');
  });

  it('listens to postAfterValidate only while it waits for a validator', async() => {
    const listening = [];
    const importFile = build({
      sheetsBar: true,
      validator: (value, callback) => {
        Promise.resolve().then(() => Promise.resolve()).then(() => Promise.resolve()).then(() => {
          listening.push(hot.hasHook('postAfterValidate'));
          callback(true);
        });
      },
      afterImport(result) {
        if (result.data[0][0] === 'Total') {
          hot.setDataAtCell(0, 0, 'Grand total');
        }
      },
    });

    expect(hot.hasHook('postAfterValidate')).toBe(false);

    await importFile.importWorkbook('xlsx', loadFixture('workbook'));

    expect(listening).toEqual([true]);
    expect(hot.hasHook('postAfterValidate')).toBe(false);
  });

  it('rejects the call when the host loads other data while it waits for a validator', async() => {
    const importFile = build({
      sheetsBar: true,
      validator: (value, callback) => setTimeout(() => {
        hot.loadData([['host']]);
        callback(true);
      }, 0),
      afterImport(result) {
        if (result.data[0][0] === 'Total') {
          hot.setDataAtCell(0, 0, 'Grand total');
        }
      },
    });

    await expect(importFile.importWorkbook('xlsx', loadFixture('workbook')))
      .rejects.toThrow('the grid\'s data was replaced');
    expect(hot.getDataAtCell(0, 0)).toBe('host');
  });

  it('rejects the call when a beforeSheetTabRemove listener keeps a previous tab', async() => {
    const importFile = build({ sheetsBar: true });
    const bar = hot.getPlugin('sheetsBar');

    bar.renameSheet(bar.getSheets()[0].id, 'Sales');
    hot.addHook('beforeSheetTabRemove', () => false);

    await expect(importFile.importWorkbook('xlsx', loadFixture('workbook')))
      .rejects.toThrow('ImportFile: the sheets bar did not remove the previous tab "Sales"');
  });

  it('waits for a validator answer pending before the call, then replaces the previous tabs', async() => {
    let answer = null;
    const importFile = build({
      sheetsBar: true,
      validator: (value, callback) => {
        answer = callback;
      },
    });
    const read = nativeAdapter.read;

    jest.spyOn(nativeAdapter, 'read').mockImplementation(async(...args) => {
      const workbook = await read(...args);
      let chain = Promise.resolve();

      for (let hop = 0; hop < 10; hop += 1) {
        chain = chain.then(() => undefined);
      }

      chain.then(() => answer(true));

      return workbook;
    });

    hot.setDataAtCell(0, 0, 'edited');

    expect(hot._hasPendingValidation()).toBe(true);

    await importFile.importWorkbook('xlsx', loadFixture('workbook'));

    expect(tabNames()).toEqual(['Summary', 'Sales']);
    expect(hot.getDataAtCell(0, 0)).toBe('Total');
  });

  it('rejects with the destroyed message when an afterImport listener destroys the grid', async() => {
    const importFile = build({
      sheetsBar: true,
      afterImport() {
        hot.destroy();
      },
    });
    const call = importFile.importWorkbook('xlsx', loadFixture('workbook'));

    await expect(call).rejects.toThrow('ImportFile: the Handsontable instance was destroyed before the import ' +
      'was applied.');
    hot = null;
  });

  /**
   * Builds a grid whose validator never answers: it runs `release` a few microtasks after the first
   * sheet's `afterImport` listener writes a validated change, while the call waits for that answer.
   *
   * @param {Function} release What to do in place of the answer.
   * @returns {object} The ImportFile plugin.
   */
  function buildWithSilentValidator(release) {
    return build({
      sheetsBar: true,
      validator: () => {
        Promise.resolve().then(() => undefined).then(() => undefined).then(() => undefined).then(release);
      },
      afterImport(result) {
        if (result.data[0][0] === 'Total') {
          hot.setDataAtCell(0, 0, 'Grand total');
        }
      },
    });
  }

  it('rejects the call when the grid is destroyed while it waits for a validator', async() => {
    const importFile = buildWithSilentValidator(() => hot.destroy());

    await expect(importFile.importWorkbook('xlsx', loadFixture('workbook')))
      .rejects.toThrow('ImportFile: the Handsontable instance was destroyed before the import was applied.');
    hot = null;
  });

  it('rejects the call when the plugin is turned off while it waits for a validator', async() => {
    const importFile = buildWithSilentValidator(() => hot.updateSettings({ importFile: false }));

    await expect(importFile.importWorkbook('xlsx', loadFixture('workbook')))
      .rejects.toThrow('ImportFile: the plugin is disabled (`importFile: false`), so nothing can be imported.');
  });

  it('maps every selected sheet without the sheets bar and leaves the grid alone with `apply: false`', async() => {
    const importFile = build();
    const read = jest.spyOn(nativeAdapter, 'read');

    const result = await importFile.importWorkbook('xlsx', loadFixture('workbook'), { apply: false });

    expect(read).toHaveBeenCalledTimes(1);
    expect(result.sheets.map(({ name }) => name)).toEqual(['Summary', 'Sales']);
    expect(result.sheets[1].result.data[1]).toEqual(['North', 10]);
    expect(hot.getData()).toEqual([['old']]);
  });

  it('rejects an applying call when the sheets bar is not enabled, before it reads the file', async() => {
    const importFile = build();
    const read = jest.spyOn(nativeAdapter, 'read');

    await expect(importFile.importWorkbook('xlsx', loadFixture('workbook')))
      .rejects.toThrow('the sheets bar, which is not enabled');
    expect(read).not.toHaveBeenCalled();
    expect(hot.getData()).toEqual([['old']]);
  });

  it('rejects a `sheets` option that is not \'visible\', \'all\', or a non-empty list', async() => {
    const importFile = build({ sheetsBar: true });

    await expect(importFile.importWorkbook('xlsx', loadFixture('workbook'), { sheets: [] }))
      .rejects.toThrow('The "sheets" import option');
    await expect(importFile.importWorkbook('xlsx', loadFixture('workbook'), { sheets: 'hidden' }))
      .rejects.toThrow('The "sheets" import option');
    await expect(importFile.importWorkbook('xlsx', loadFixture('workbook'), { sheets: [-1] }))
      .rejects.toThrow('The "sheets" import option');
    expect(tabNames()).toEqual(['Sheet1']);
  });

  it('rejects a list that names a sheet the workbook does not have, and keeps the previous tabs', async() => {
    const importFile = build({ sheetsBar: true });

    await expect(importFile.importWorkbook('xlsx', loadFixture('workbook'), { sheets: ['Nope'] }))
      .rejects.toThrow();
    expect(tabNames()).toEqual(['Sheet1']);
    expect(hot.getData()).toEqual([['old']]);
  });
});
