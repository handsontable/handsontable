import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

const LICENSE_KEY = TEST_LICENSE_KEY;
const ICON_SLOT = '.ht-sheets-bar__tab-mark';

/**
 * `_setSheetTabMark()` (`@private`) lets another plugin mark a sheet tab with an icon before its name and a
 * description for assistive technology. The mark is keyed by the sheet id, so it follows the sheet.
 */
describe('SheetsBar: the mark of a sheet tab', () => {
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

  /**
   * Builds a workbook with three sheets, the first one active.
   *
   * @returns {object} The SheetsBar plugin.
   */
  function buildWorkbook() {
    hot = new Handsontable(container, {
      licenseKey: LICENSE_KEY,
      sheetsBar: {
        sheets: [
          { name: 'First', data: [['a']] },
          { name: 'Second', data: [['b']] },
          { name: 'Third', data: [['c']] },
        ],
      },
    });

    return hot.getPlugin('sheetsBar');
  }

  const tabs = () => Array.from(hot.rootWrapperElement.querySelectorAll('.ht-sheets-bar__tab'));
  const tabOf = id => tabs().find(tab => tab.dataset.sheetId === String(id));
  const idOf = (plugin, name) => plugin.getSheets().find(sheet => sheet.name === name).id;
  const markedNames = plugin => plugin.getSheets()
    .filter(sheet => tabOf(sheet.id).querySelector(ICON_SLOT) !== null)
    .map(sheet => sheet.name);
  const mark = { icon: 'pivotRows', description: () => 'Pivot' };

  it('draws the icon before the name of a marked tab only', () => {
    const plugin = buildWorkbook();
    const second = idOf(plugin, 'Second');

    expect(markedNames(plugin)).toEqual([]);

    plugin._setSheetTabMark(second, mark);

    expect(markedNames(plugin)).toEqual(['Second']);

    const tab = tabOf(second);
    const icon = tab.querySelector(ICON_SLOT);

    expect(icon.classList.contains('ht-icon')).toBe(true);
    expect(icon.classList.contains('ht-icon-pivot-rows')).toBe(true);
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(tab.firstElementChild).toBe(icon);
    expect(icon.nextElementSibling).toBe(tab.querySelector('.ht-sheets-bar__tab-label'));
  });

  it('describes the marked tab and keeps its name and role', () => {
    const plugin = buildWorkbook();
    const second = idOf(plugin, 'Second');

    plugin._setSheetTabMark(second, mark);

    const tab = tabOf(second);

    expect(tab.tagName).toBe('BUTTON');
    expect(tab.textContent).toBe('Second');
    expect(tab.getAttribute('aria-description')).toBe('Pivot');
    expect(tabOf(idOf(plugin, 'First')).hasAttribute('aria-description')).toBe(false);
  });

  it('takes the icon and the description away when the mark is cleared', () => {
    const plugin = buildWorkbook();
    const second = idOf(plugin, 'Second');

    plugin._setSheetTabMark(second, mark);
    plugin._setSheetTabMark(second, null);

    expect(markedNames(plugin)).toEqual([]);
    expect(tabOf(second).hasAttribute('aria-description')).toBe(false);
  });

  it('keeps the mark across a switch, a rename, and a move', () => {
    const plugin = buildWorkbook();
    const second = idOf(plugin, 'Second');

    plugin._setSheetTabMark(second, mark);

    plugin.setActiveSheet(second);
    expect(markedNames(plugin)).toEqual(['Second']);

    plugin.setActiveSheet(idOf(plugin, 'Third'));
    expect(markedNames(plugin)).toEqual(['Second']);

    plugin.renameSheet(second, 'Renamed');
    expect(markedNames(plugin)).toEqual(['Renamed']);

    plugin.moveSheetToIndex(second, 0);
    expect(plugin.getSheets().map(sheet => sheet.name)).toEqual(['Renamed', 'First', 'Third']);
    expect(markedNames(plugin)).toEqual(['Renamed']);
  });

  it('does not copy the mark to a duplicate: the plugin that marks decides', () => {
    const plugin = buildWorkbook();
    const second = idOf(plugin, 'Second');

    plugin._setSheetTabMark(second, mark);

    const copy = plugin.duplicateSheet(second);

    expect(tabOf(copy.id).querySelector(ICON_SLOT)).toBe(null);
    expect(markedNames(plugin)).toEqual(['Second']);
  });

  it('forgets the mark of a removed sheet and leaves the other tabs plain', () => {
    const plugin = buildWorkbook();
    const second = idOf(plugin, 'Second');

    plugin._setSheetTabMark(second, mark);
    plugin.removeSheet(second);

    expect(markedNames(plugin)).toEqual([]);
  });

  it('keeps the mark when the options of the bar are updated', () => {
    const plugin = buildWorkbook();
    const second = idOf(plugin, 'Second');

    plugin._setSheetTabMark(second, mark);
    hot.updateSettings({ sheetsBar: { tabMenu: false } });

    expect(markedNames(hot.getPlugin('sheetsBar'))).toEqual(['Second']);
  });

  it('reads the description again on every paint, so it follows the language', () => {
    const plugin = buildWorkbook();
    const second = idOf(plugin, 'Second');
    let text = 'Pivot';

    plugin._setSheetTabMark(second, { icon: 'pivotRows', description: () => text });
    text = 'Tabela przestawna';
    plugin.renameSheet(second, 'Renamed');

    expect(tabOf(second).getAttribute('aria-description')).toBe('Tabela przestawna');
  });

  it('ignores a sheet the workbook does not have', () => {
    const plugin = buildWorkbook();

    expect(() => plugin._setSheetTabMark(9999, mark)).not.toThrow();
    expect(markedNames(plugin)).toEqual([]);
  });
});
