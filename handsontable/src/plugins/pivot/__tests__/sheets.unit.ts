import { mountPivot, removeFreshMounts } from './helpers/mount';
import type { MountedPivot } from './helpers/mount';
import * as C from '../../../i18n/constants';
import { announce } from '../../../utils/a11yAnnouncer';
import { CREATE_PIVOT_KEY } from '../ui/contextMenu';
import type { PivotDescriptor } from '../pivot';

jest.mock('../../../utils/a11yAnnouncer', () => ({
  ...jest.requireActual('../../../utils/a11yAnnouncer'),
  announce: jest.fn(),
}));

/**
 * The parts of the SheetsBar plugin the tests call.
 */
interface SheetsBar {
  getSheets(): { id: number; name: string; isActive: boolean }[];
  getSheetData(id: number | string): Record<string, unknown>[] | null;
  addSheet(name?: string, data?: unknown[], settings?: Record<string, unknown>): { id: number; name: string } | null;
  setActiveSheet(id: number | string): boolean;
  removeSheet(id: number | string): boolean;
  duplicateSheet(id: number | string): { id: number; name: string } | null;
  renameSheet(id: number | string, name: string): boolean;
  moveSheetToIndex(id: number, to: number): boolean;
  updateSheetSettings(id: number | string, settings: Record<string, unknown>): boolean;
}

const REGION_LAYOUT = { rows: ['region'], values: [{ field: 'revenue', aggregation: 'sum' }] };

describe('Pivot with the SheetsBar plugin', () => {
  let mounted: MountedPivot;
  let bar: SheetsBar;

  beforeAll(() => {
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: () => {} });
  });

  afterAll(() => {
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  afterEach(() => {
    if (!mounted.raw.isDestroyed) {
      mounted.raw.destroy();
    }

    removeFreshMounts();
    (announce as jest.Mock).mockClear();
  });

  /**
   * Mounts a grid with sheet tabs and the Pivot plugin (the pivot view hidden).
   *
   * @param {object} [extra] Settings merged over the defaults.
   */
  function mount(extra: Record<string, unknown> = {}): void {
    mounted = mountPivot({ sheetsBar: true, ...extra });
    bar = mounted.raw.getPlugin('sheetsBar') as unknown as SheetsBar;
  }

  const activeId = () => bar.getSheets().find(sheet => sheet.isActive)?.id as number;
  const pivots = () => mounted.plugin.getPivots();
  const pivotOf = (sheetId: number) => pivots().find(pivot => pivot.sheetId === sheetId) as PivotDescriptor;
  const revenueOf = (data: unknown[][]) => data.map(row => row[1]);
  const viewData = () => mounted.plugin.getController().getGrids().pivot.getData() as unknown[][];

  describe('without the SheetsBar plugin', () => {
    it('warns once and does nothing for the `newSheet` destination', () => {
      mounted = mountPivot();

      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      mounted.plugin.showPivot({ destination: 'newSheet' });
      mounted.plugin.showPivot({ destination: 'newSheet' });

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy.mock.calls[0]?.[0]).toContain('SheetsBar');
      expect(mounted.plugin.isPivotShown()).toBe(false);
      expect(pivots()).toEqual([expect.objectContaining({ sheetId: null, sourceSheetId: null, isShown: false })]);

      warnSpy.mockRestore();
    });

    it('keeps the one pivot of the grid and the plain context menu entry', () => {
      mounted = mountPivot({ contextMenu: true });
      mounted.plugin.showPivot();

      expect(mounted.plugin.isPivotShown()).toBe(true);
      expect(pivots()).toHaveLength(1);
      expect(pivots()[0]).toEqual(expect.objectContaining({ destination: 'current', isShown: true }));

      mounted.plugin.hidePivot();
      expect(mounted.plugin.isPivotShown()).toBe(false);
    });
  });

  describe('in the current tab', () => {
    it('makes the pivot of the grid the pivot of the opening sheet', () => {
      mount();

      expect(pivots()).toEqual([
        expect.objectContaining({
          sheetId: activeId(), sourceSheetId: activeId(), destination: 'current', isShown: false,
        }),
      ]);
    });

    it('shows the view in place of the rows of the active tab and gives the rows back', () => {
      mount();

      const toggle = jest.fn();

      mounted.raw.addHook('afterPivotToggle', toggle);
      mounted.plugin.showPivot({ destination: 'current' });

      expect(mounted.plugin.isPivotShown()).toBe(true);
      expect(mounted.raw.getLayoutManager().getActiveGridReplacement()).not.toBeNull();
      expect(bar.getSheets()).toHaveLength(1);

      mounted.plugin.hidePivot();

      expect(mounted.plugin.isPivotShown()).toBe(false);
      expect(mounted.raw.getLayoutManager().getActiveGridReplacement()).toBeNull();
      expect(toggle.mock.calls).toEqual([[true], [false]]);
    });

    it('gives each tab its own pivot and keeps a layout across tab switches', () => {
      mount();

      const first = activeId();
      const second = bar.addSheet('Other', [{ region: 'X', revenue: 5 }, { region: 'Y', revenue: 7 }])?.id as number;

      mounted.plugin.showPivot({ config: { rows: ['country'], values: REGION_LAYOUT.values } });
      bar.setActiveSheet(second);

      // The second tab shows its rows: the view of the first tab is hidden, not moved.
      expect(mounted.plugin.isPivotShown()).toBe(false);
      expect(mounted.raw.getLayoutManager().getActiveGridReplacement()).toBeNull();

      mounted.plugin.showPivot({ config: REGION_LAYOUT });
      expect(viewData().map(row => row[0])).toEqual(expect.arrayContaining(['X', 'Y']));

      bar.setActiveSheet(first);
      expect(mounted.plugin.isPivotShown()).toBe(true);
      expect(mounted.plugin.getController().getConfig().rows).toEqual(['country']);
      expect(pivotOf(second).config.rows).toEqual(['region']);
    });

    it('drops the unused pivot of a tab the user only visited', () => {
      mount();

      const first = activeId();
      const second = bar.addSheet('Other', [{ region: 'X', revenue: 5 }])?.id as number;

      mounted.plugin.showPivot();
      bar.setActiveSheet(second);
      // The visited tab has a controller for its fields UI, and no pivot table yet.
      expect(mounted.plugin.getController().isPivotOn()).toBe(false);
      expect(pivots().map(pivot => pivot.sheetId)).toEqual([first]);

      bar.setActiveSheet(first);
      expect(pivots().map(pivot => pivot.sheetId)).toEqual([first]);
    });

    it('shows fresh values after its sheet was edited', () => {
      mount();
      mounted.plugin.showPivot();

      const before = revenueOf(viewData());

      mounted.plugin.hidePivot();
      mounted.raw.setSourceDataAtCell(0, 'revenue', 1e9);
      mounted.plugin.showPivot();

      expect(revenueOf(viewData())).not.toEqual(before);
      expect(Math.max(...revenueOf(viewData()) as number[])).toBeGreaterThan(1e9);
    });
  });

  describe('in a new tab', () => {
    it('adds a sheet beside the source and shows the pivot of the source rows there', () => {
      mount();

      const source = activeId();
      const sourceRows = mounted.raw.countSourceRows();

      mounted.plugin.showPivot({ destination: 'newSheet' });

      const sheets = bar.getSheets();
      const pivotSheet = sheets[1] as { id: number; name: string; isActive: boolean };

      expect(sheets.map(sheet => sheet.name)).toEqual([sheets[0]?.name, 'Pivot 1']);
      expect(pivotSheet.isActive).toBe(true);
      // The sheet under the pivot view holds no rows; the source sheet keeps its own.
      expect(bar.getSheetData(pivotSheet.id)).toEqual([]);
      expect(bar.getSheetData(source)).toHaveLength(sourceRows);
      expect(mounted.plugin.isPivotShown()).toBe(true);
      expect(pivotOf(pivotSheet.id)).toEqual(expect.objectContaining({
        sourceSheetId: source, destination: 'newSheet', isShown: true,
      }));
      expect(viewData().length).toBeGreaterThan(1);
      expect(announce).toHaveBeenCalledWith(
        mounted.raw.getTranslatedPhrase(C.PIVOT_ANNOUNCE_CREATED_IN_SHEET, { name: 'Pivot 1' }), 'polite');
    });

    it('names the sheets "Pivot 1", "Pivot 2" with the first free number, without case', () => {
      mount();

      const source = activeId();

      bar.addSheet('pivot 1', []);
      mounted.plugin.showPivot({ destination: 'newSheet' });
      bar.setActiveSheet(source);
      mounted.plugin.showPivot({ destination: 'newSheet' });

      expect(bar.getSheets().map(sheet => sheet.name).slice(1)).toEqual(['pivot 1', 'Pivot 2', 'Pivot 3']);
    });

    it('keeps several pivots of one source, each with its own layout', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ destination: 'newSheet', config: REGION_LAYOUT });

      const first = activeId();
      const firstData = viewData();

      bar.setActiveSheet(source);
      mounted.plugin.showPivot({
        destination: 'newSheet',
        config: { rows: ['country'], values: REGION_LAYOUT.values },
      });

      const second = activeId();

      expect(pivots().filter(pivot => pivot.sourceSheetId === source && pivot.destination === 'newSheet'))
        .toHaveLength(2);
      expect(viewData()).not.toEqual(firstData);

      bar.setActiveSheet(first);
      expect(mounted.plugin.getController().getConfig().rows).toEqual(['region']);
      expect(viewData()).toEqual(firstData);

      bar.setActiveSheet(second);
      expect(mounted.plugin.getController().getConfig().rows).toEqual(['country']);
    });

    it('creates a pivot of the same source from a pivot tab', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ destination: 'newSheet' });
      mounted.plugin.showPivot({ destination: 'newSheet' });

      expect(pivotOf(activeId()).sourceSheetId).toBe(source);
      expect(bar.getSheets()).toHaveLength(3);
    });

    it('never hides a pivot in its own tab', () => {
      mount();
      mounted.plugin.showPivot({ destination: 'newSheet' });
      mounted.plugin.hidePivot();

      expect(mounted.plugin.isPivotShown()).toBe(true);
    });

    it('shows fresh values after the source sheet was edited', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ destination: 'newSheet', config: REGION_LAYOUT });

      const pivotSheet = activeId();
      const before = revenueOf(viewData());

      bar.setActiveSheet(source);
      mounted.raw.setSourceDataAtCell(0, 'revenue', 1e9);
      bar.setActiveSheet(pivotSheet);

      expect(revenueOf(viewData())).not.toEqual(before);
      expect(Math.max(...revenueOf(viewData()) as number[])).toBeGreaterThan(1e9);
    });

    it('follows the filters the source sheet had when the user left it', () => {
      mount();

      const source = activeId();
      const region = (mounted.raw.getSourceDataAtRow(0) as { region: string }).region;

      mounted.plugin.showPivot({ destination: 'newSheet', config: REGION_LAYOUT });

      const pivotSheet = activeId();
      const allRegions = viewData().length;

      bar.setActiveSheet(source);

      const filters = mounted.raw.getPlugin('filters') as unknown as {
        addCondition(column: number, name: string, args: unknown[]): void; filter(): void;
      };

      filters.addCondition(mounted.raw.propToCol('region') as number, 'eq', [region]);
      filters.filter();
      bar.setActiveSheet(pivotSheet);

      expect(viewData().length).toBeLessThan(allRegions);
      expect(viewData()[0]?.[0]).toBe(region);
    });

    it('filters by value on its own, without touching the filters of the source sheet', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ destination: 'newSheet', config: REGION_LAYOUT });

      const controller = mounted.plugin.getController();
      const region = viewData()[0]?.[0] as string;
      const all = viewData().length;

      controller.setFieldFilter('region', [region]);

      expect(viewData().length).toBeLessThan(all);
      expect(controller.getFilteredFields().map(entry => entry.field)).toEqual(['region']);

      bar.setActiveSheet(source);
      expect(mounted.raw.countRows()).toBe(mounted.raw.countSourceRows());
    });

    it('writes a drill-through to the source sheet and comes back to the pivot tab', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ destination: 'newSheet', config: REGION_LAYOUT });

      const pivotSheet = activeId();
      const before = revenueOf(viewData());
      const rows = bar.getSheetData(source)?.length as number;
      const changes = jest.fn();

      mounted.raw.addHook('afterSetSourceDataAtCell', changes);
      mounted.plugin.getController().commitSourceChanges({
        edits: [{ physicalRow: 0, prop: 'revenue', value: 1e9 }],
        removed: [1],
        added: [{ region: 'Added', revenue: 1 }],
      });

      expect(activeId()).toBe(pivotSheet);
      expect(mounted.plugin.isPivotShown()).toBe(true);
      expect(bar.getSheetData(source)?.[0]?.revenue).toBe(1e9);
      expect(bar.getSheetData(source)).toHaveLength(rows);
      expect(bar.getSheetData(source)?.at(-1)).toEqual(expect.objectContaining({ region: 'Added', revenue: 1 }));
      expect(changes).toHaveBeenCalled();
      expect(revenueOf(viewData())).not.toEqual(before);
      expect(viewData().map(row => row[0])).toContain('Added');
    });

    it('writes nothing when the SheetsBar plugin refuses the switch to the source sheet', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ destination: 'newSheet', config: REGION_LAYOUT });

      const before = bar.getSheetData(source)?.[0]?.revenue;
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      mounted.raw.addHook('beforeSheetTabChange', () => false);
      mounted.plugin.getController().commitSourceChanges({
        edits: [{ physicalRow: 0, prop: 'revenue', value: 1e9 }], removed: [], added: [],
      });

      expect(bar.getSheetData(source)?.[0]?.revenue).toBe(before);
      expect(warnSpy).toHaveBeenCalled();

      warnSpy.mockRestore();
    });
  });

  describe('the lifecycle of the sheet tabs', () => {
    it('drops the pivot of a removed pivot tab', () => {
      mount();
      mounted.plugin.showPivot({ destination: 'newSheet' });

      const pivotSheet = activeId();

      bar.removeSheet(pivotSheet);

      expect(pivots().some(pivot => pivot.sheetId === pivotSheet)).toBe(false);
      expect(mounted.plugin.isPivotShown()).toBe(false);
      expect(mounted.raw.getLayoutManager().getActiveGridReplacement()).toBeNull();
    });

    it('keeps the pivot tab of a removed source sheet, with a message in place of its rows', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ destination: 'newSheet', config: REGION_LAYOUT });

      const pivotSheet = activeId();

      bar.removeSheet(source);

      expect(bar.getSheets().map(sheet => sheet.id)).toEqual([pivotSheet]);
      expect(pivotOf(pivotSheet).config.rows).toEqual(['region']);
      expect(mounted.plugin.getController().hasSource()).toBe(false);
      expect(mounted.container.querySelector('.ht-pivot-view__empty')?.textContent)
        .toBe(mounted.raw.getTranslatedPhrase(C.PIVOT_EMPTY_SOURCE_REMOVED));
    });

    it('gives the copy of a pivot tab a copy of the pivot, with the same source', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ destination: 'newSheet', config: REGION_LAYOUT });

      const pivotSheet = activeId();
      const copy = bar.duplicateSheet(pivotSheet)?.id as number;

      expect(pivotOf(copy)).toEqual(expect.objectContaining({
        sourceSheetId: source, destination: 'newSheet', isShown: true,
      }));
      expect(pivotOf(copy).config.rows).toEqual(['region']);

      // The copy has its own layout from now on.
      bar.setActiveSheet(copy);
      mounted.plugin.getController().setConfig({ rows: ['country'] });
      expect(pivotOf(pivotSheet).config.rows).toEqual(['region']);
    });

    it('gives the copy of a tab with a current-tab pivot a pivot of its own rows', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ config: REGION_LAYOUT });

      const copy = bar.duplicateSheet(source)?.id as number;

      expect(pivotOf(copy)).toEqual(expect.objectContaining({
        sourceSheetId: copy, destination: 'current', isShown: true,
      }));
    });

    it('gives the copy of a source sheet no pivots', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ destination: 'newSheet' });
      const copy = bar.duplicateSheet(source)?.id as number;

      expect(pivots().filter(pivot => pivot.destination === 'newSheet')).toHaveLength(1);
      expect(pivots().some(pivot => pivot.sourceSheetId === copy && pivot.sheetId !== copy)).toBe(false);
    });

    it('keeps the pivot and its source through a rename', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ destination: 'newSheet', config: REGION_LAYOUT });

      const pivotSheet = activeId();
      const data = viewData();

      bar.renameSheet(source, 'Renamed source');
      bar.renameSheet(pivotSheet, 'My pivot');

      expect(pivotOf(pivotSheet).sourceSheetId).toBe(source);
      expect(viewData()).toEqual(data);
    });
  });

  describe('settings', () => {
    it('keeps the layout and the view of every tab when an update changes only an option', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ destination: 'newSheet', config: REGION_LAYOUT });

      const pivotSheet = activeId();

      mounted.raw.updateSettings({ pivot: { fieldsUi: 'toolbar' } });

      expect(mounted.container.querySelector('.ht-pivot-toolbar')).not.toBeNull();
      expect(mounted.plugin.isPivotShown()).toBe(true);
      expect(pivotOf(pivotSheet)).toEqual(expect.objectContaining({ sourceSheetId: source, isShown: true }));
      expect(pivotOf(pivotSheet).config.rows).toEqual(['region']);
    });

    it('carries every pivot to the new controllers when an update names `defaults`', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ destination: 'newSheet', config: REGION_LAYOUT });

      const pivotSheet = activeId();

      mounted.raw.updateSettings({ pivot: { defaults: false } });

      expect(activeId()).toBe(pivotSheet);
      expect(mounted.plugin.isPivotShown()).toBe(true);
      expect(pivotOf(pivotSheet)).toEqual(expect.objectContaining({
        sourceSheetId: source, destination: 'newSheet', isShown: true,
      }));
      expect(pivotOf(pivotSheet).config.rows).toEqual(['region']);
      expect(viewData().length).toBeGreaterThan(1);
    });

    it('does not let the `pivot` options of one sheet change the pivot of another', () => {
      mount();

      const first = activeId();
      const second = bar.addSheet(
        'Other', [{ region: 'X', revenue: 5 }], { pivot: { fieldsUi: 'toolbar' } })?.id as number;

      mounted.plugin.showPivot({ config: REGION_LAYOUT });
      bar.setActiveSheet(second);

      // The sheet's own option applies; the layout and the shown view of the first tab do not come along.
      expect(mounted.container.querySelector('.ht-pivot-toolbar')).not.toBeNull();
      expect(mounted.plugin.isPivotShown()).toBe(false);

      bar.setActiveSheet(first);

      expect(mounted.container.querySelector('.ht-pivot-toolbar')).toBeNull();
      expect(mounted.container.querySelector('.ht-pivot-sidebar')).not.toBeNull();
      expect(mounted.plugin.isPivotShown()).toBe(true);
      expect(mounted.plugin.getController().getConfig().rows).toEqual(['region']);
    });

    it('lists only the UI options as the defaults of a sheet\'s `pivot` object', () => {
      mount();

      expect(mounted.plugin._getObjectSettingDefaults()).toEqual({
        fieldsUi: 'sidebar', wizard: true, headerMenu: true, drillThrough: true,
      });
    });
  });

  describe('the fields UI and the context menu', () => {
    it('keeps one fields UI, bound to the pivot of the active tab', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ destination: 'newSheet' });

      const panes = () => mounted.container.querySelectorAll('.ht-pivot-sidebar');

      expect(panes()).toHaveLength(1);
      // A pivot in its own tab has no source rows to switch back to.
      expect(mounted.container.querySelector('.ht-pivot-sidebar [role="switch"]')).toBeNull();

      bar.setActiveSheet(source);

      expect(panes()).toHaveLength(1);
      expect(mounted.container.querySelector('.ht-pivot-sidebar [role="switch"]')).not.toBeNull();
    });

    it('offers the two destinations in a submenu of the context menu entry', () => {
      mount({ contextMenu: true });

      const menu = mounted.raw.getPlugin('contextMenu') as unknown as {
        open(position: object): void; close(): void;
        menu: { menuItems: { key: string; submenu?: { items: { key: string }[] } }[] };
      };

      mounted.raw.selectCell(0, 0);
      menu.open({ top: 0, left: 0 });

      const entry = menu.menu.menuItems.find(item => item.key === CREATE_PIVOT_KEY);

      expect(entry?.submenu?.items.map(item => item.key))
        .toEqual([`${CREATE_PIVOT_KEY}:current`, `${CREATE_PIVOT_KEY}:new_sheet`]);

      menu.close();
    });
  });

  describe('the pivot icon of a sheet tab', () => {
    const tabOf = (sheetId: number) => mounted.container
      .querySelector(`.ht-sheets-bar__tab[data-sheet-id="${sheetId}"]`) as HTMLElement;
    const iconOf = (sheetId: number) => tabOf(sheetId).querySelector('.ht-sheets-bar__tab-mark');
    const describedBy = (sheetId: number) => tabOf(sheetId).getAttribute('aria-description');

    it('marks the tab of a pivot in a new sheet, and leaves the source tab plain', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ destination: 'newSheet', config: REGION_LAYOUT });

      const pivotSheet = activeId();

      expect(iconOf(pivotSheet)?.classList.contains('ht-icon-pivot-rows')).toBe(true);
      expect(iconOf(pivotSheet)?.getAttribute('aria-hidden')).toBe('true');
      expect(describedBy(pivotSheet)).toBe(mounted.raw.getTranslatedPhrase(C.PIVOT_LABEL));
      expect(iconOf(source)).toBeNull();
      expect(describedBy(source)).toBeNull();
    });

    it('leaves the tab plain for a pivot shown in place of the rows of its sheet', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ config: REGION_LAYOUT });

      expect(mounted.plugin.isPivotShown()).toBe(true);
      expect(iconOf(source)).toBeNull();
      expect(describedBy(source)).toBeNull();
    });

    it('keeps the icon across a tab switch, a rename, and a move', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ destination: 'newSheet', config: REGION_LAYOUT });

      const pivotSheet = activeId();

      bar.setActiveSheet(source);
      expect(iconOf(pivotSheet)).not.toBeNull();

      bar.renameSheet(pivotSheet, 'By region');
      expect(tabOf(pivotSheet).querySelector('.ht-sheets-bar__tab-label')?.textContent).toBe('By region');
      expect(iconOf(pivotSheet)).not.toBeNull();

      bar.moveSheetToIndex(pivotSheet, 0);
      expect(bar.getSheets()[0]?.id).toBe(pivotSheet);
      expect(iconOf(pivotSheet)).not.toBeNull();
      expect(iconOf(source)).toBeNull();
    });

    it('marks the copy of a pivot tab, and not the copy of a source tab', () => {
      mount();

      const source = activeId();

      mounted.plugin.showPivot({ destination: 'newSheet', config: REGION_LAYOUT });

      const pivotCopy = bar.duplicateSheet(activeId())?.id as number;
      const sourceCopy = bar.duplicateSheet(source)?.id as number;

      expect(iconOf(pivotCopy)).not.toBeNull();
      expect(iconOf(sourceCopy)).toBeNull();
    });

    it('keeps the icon when an update of the options builds the pivots again', () => {
      mount();

      mounted.plugin.showPivot({ destination: 'newSheet', config: REGION_LAYOUT });

      const pivotSheet = activeId();

      mounted.raw.updateSettings({ pivot: { defaults: false } });
      expect(iconOf(pivotSheet)).not.toBeNull();

      mounted.raw.updateSettings({ pivot: { fieldsUi: 'toolbar' } });
      expect(iconOf(pivotSheet)).not.toBeNull();
    });

    it('takes the icon away when the plugin is disabled: the tab is a plain empty sheet then', () => {
      mount();

      mounted.plugin.showPivot({ destination: 'newSheet', config: REGION_LAYOUT });

      const pivotSheet = activeId();

      mounted.raw.updateSettings({ pivot: false });

      expect(tabOf(pivotSheet)).not.toBeNull();
      expect(iconOf(pivotSheet)).toBeNull();
      expect(describedBy(pivotSheet)).toBeNull();
    });
  });
});
