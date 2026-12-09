import { announce } from '../../../../../utils/a11yAnnouncer';
import type { HotInstance } from '../../../../../core/types';
import type { PivotConfig } from '../../../engine';
import { generateSales } from '../../../engine/__tests__/fixtures';
import { mountPivot, removeFreshMounts } from '../../../__tests__/helpers/mount';
import type { MountedPivot } from '../../../__tests__/helpers/mount';
import { englishLabels } from '../../common/__tests__/helpers/labels';
import type { PivotUiContext } from '../../context';
import { DIALOG_CLASS } from '../drillDialog';
import type { DialogApi } from '../../common/dialog';
import { mountDrillThrough } from '../drillThrough';
import type { DrillThrough } from '../drillThrough';

// The plugin keeps its drill-through private: the tests read the one it mounted from the factory.
jest.mock('../drillThrough', () => {
  const actual = jest.requireActual('../drillThrough');

  return { ...actual, mountDrillThrough: jest.fn(actual.mountDrillThrough) };
});
jest.mock('../../../../../utils/a11yAnnouncer', () => {
  const actual = jest.requireActual('../../../../../utils/a11yAnnouncer');

  return { ...actual, announce: jest.fn(actual.announce) };
});

const DATASET = { rows: 100, seed: 1 };
const { fields } = generateSales(DATASET);
const LAYOUT: Partial<PivotConfig> = {
  rows: ['region'], columns: ['category'], values: [{ field: 'revenue', aggregation: 'sum' }],
};
const labels = englishLabels();
const mountMock = mountDrillThrough as jest.MockedFunction<typeof mountDrillThrough>;

/**
 * A mounted source grid with the pivot view shown and its drill-through.
 */
interface Mounted {
  raw: HotInstance;
  pivot: HotInstance;
  controller: MountedPivot['controller'];
}

/**
 * The parts of the Filters plugin of the source grid the tests call.
 */
interface FiltersApi {
  addCondition(column: number, name: string, args: unknown[]): void;
  filter(): void;
}

/**
 * Mounts a fresh source grid with the Dialog plugin and shows the pivot view with `layout`. For tests
 * that change the settings or the data, save into the source, or destroy the grid.
 *
 * @param {object} [options] The options.
 * @param {Partial<PivotConfig>} [options.layout] The pivot layout.
 * @param {object} [options.settings] Settings of the source grid merged over the defaults.
 * @param {object} [options.pivot] Options of the Pivot plugin merged over the defaults.
 * @param {HTMLElement} [options.parent] The element the grid container is appended to.
 * @returns {Mounted}
 */
function mountFresh({ layout = LAYOUT, settings = {}, pivot = {}, parent = document.body }: {
  layout?: Partial<PivotConfig>;
  settings?: Record<string, unknown>;
  pivot?: Record<string, unknown>;
  parent?: HTMLElement;
} = {}): Mounted {
  const { raw, controller } = mountPivot({
    dialog: true,
    pivot: { fields, ...layout, ...pivot },
    ...settings,
  }, parent, DATASET);

  controller.enablePivot();

  const view = controller.getGrids().pivot;

  // jsdom has no layout, so the nested grid renders only its first rows; the tests double-click cells.
  view.updateSettings({ viewportRowRenderingOffset: 100 });

  return { raw, controller, pivot: view };
}

/**
 * Returns the drill-through the Pivot plugin of `raw` mounted last.
 *
 * @param {HotInstance} raw The source grid.
 * @returns {DrillThrough}
 */
function drillOf(raw: HotInstance): DrillThrough {
  const index = mountMock.mock.calls.map(([ctx]) => (ctx as PivotUiContext).hot).lastIndexOf(raw);

  if (index < 0) {
    throw new Error('No drill-through is mounted on the grid');
  }

  return mountMock.mock.results[index]?.value as DrillThrough;
}

/**
 * Returns the Dialog plugin of the source grid.
 *
 * @param {HotInstance} raw The source grid.
 * @returns {DialogApi}
 */
function dialogOf(raw: HotInstance): DialogApi {
  return raw.getPlugin('dialog') as unknown as DialogApi;
}

/**
 * Returns the content element of the open drill-through dialog. The Dialog plugin keeps the content of
 * a hidden dialog in the DOM, so only a shown dialog counts.
 *
 * @returns {HTMLElement | null}
 */
function content(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.ht-dialog--show .ht-pivot-drill');
}

/**
 * Returns an element of the open drill-through dialog by its name within the block.
 *
 * @param {string} name The element name.
 * @returns {HTMLButtonElement}
 */
function part(name: string): HTMLButtonElement {
  return content()?.querySelector<HTMLButtonElement>(`.ht-pivot-drill__${name}`) as HTMLButtonElement;
}

/**
 * Returns the draft grid of the open drill-through dialog.
 *
 * @param {HotInstance} raw The source grid.
 * @returns {HotInstance}
 */
function draftGrid(raw: HotInstance): HotInstance {
  return drillOf(raw).getDialog()?.grid as HotInstance;
}

/**
 * Waits one task: numeric cells validate asynchronously, so their edits land later.
 *
 * @returns {Promise<void>}
 */
function settle(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Double-clicks an element.
 *
 * @param {Element | null | undefined} target The element.
 */
function dblclick(target: Element | null | undefined): void {
  target?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
}

/**
 * Presses a key on an element.
 *
 * @param {string} key The key.
 * @param {EventTarget} [target] The element.
 */
function press(key: string, target: EventTarget = document.body): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

/**
 * Returns the visual row of the pivot view whose label is `label`.
 *
 * @param {HotInstance} pivot The nested grid of the pivot view.
 * @param {string} label The row label.
 * @returns {number}
 */
function rowOf(pivot: HotInstance, label: string): number {
  for (let row = 0; row < pivot.countRows(); row += 1) {
    if (pivot.getDataAtCell(row, 0) === label) {
      return row;
    }
  }

  throw new Error(`No pivot row ${label}`);
}

/**
 * Returns the visual column of the pivot view whose bottom header is `header`.
 *
 * @param {HotInstance} pivot The nested grid of the pivot view.
 * @param {string} header The header label.
 * @returns {number}
 */
function columnOf(pivot: HotInstance, header: string): number {
  for (let column = 0; column < pivot.countCols(); column += 1) {
    if (pivot.getColHeader(column) === header) {
      return column;
    }
  }

  throw new Error(`No pivot column ${header}`);
}

/**
 * Returns the source data of a grid as JSON.
 *
 * @param {HotInstance} raw The source grid.
 * @returns {string}
 */
function snapshot(raw: HotInstance): string {
  return JSON.stringify(raw.getSourceData());
}

let shared: Mounted;
let sharedConfig: PivotConfig;
let host: HTMLElement;

/**
 * Returns the shared grid with `layout` applied.
 *
 * @param {Partial<PivotConfig>} [layout] The pivot layout.
 * @returns {Mounted}
 */
function mount(layout: Partial<PivotConfig> = LAYOUT): Mounted {
  shared.controller.setConfig(layout);

  return shared;
}

// One grid for the tests that only open, edit, and discard drafts: building it is most of a test's cost.
// Each test starts with the pivot on, the base layout, no dialog, no selection, and no grid listening.
beforeAll(() => {
  host = document.createElement('div');
  host.setAttribute('data-shared', '');
  document.body.appendChild(host);
  shared = mountFresh({ parent: host });
  sharedConfig = shared.controller.getConfig();
});

beforeEach(() => {
  const { raw, pivot, controller } = shared;

  drillOf(raw).getDialog()?.close({ restoreFocus: false });
  controller.setConfig(sharedConfig);
  controller.enablePivot();
  pivot.deselectCell();
  pivot.unlisten();
  raw.unlisten();
  (document.activeElement as HTMLElement | null)?.blur?.();
  (announce as jest.Mock).mockClear();
});

afterEach(removeFreshMounts);

afterAll(() => {
  shared.raw.destroy();
  host.remove();
});

describe('Pivot drill-through – trigger', () => {
  it('opens nothing while the pivot view is hidden', () => {
    const { raw, controller } = mount();

    controller.disablePivot();
    dblclick(raw.getCell(0, 1));
    expect(content()).toBeNull();
    expect(drillOf(raw).open(0, 1)).toBe(false);
    expect(content()).toBeNull();
  });

  it('a double-click on a body cell opens the dialog with the cell source', () => {
    const { raw, pivot, controller } = mount();
    const row = rowOf(pivot, 'Europe');
    const source = controller.getCellSource(row, 1);

    dblclick(pivot.getCell(row, 1));

    expect(content()).not.toBeNull();
    expect(part('title').textContent).toBe(source?.title);
    expect(part('count').textContent).toBe(labels.sourceRows(source?.physicalRows.length as number));
    expect(draftGrid(raw).countRows()).toBe(source?.physicalRows.length);
    expect(drillOf(raw).getDialog()?.getDraft()).toHaveLength(source?.physicalRows.length as number);
  });

  it('a double-click on the Row labels column opens that row path', () => {
    const { raw, pivot, controller } = mount();
    const row = rowOf(pivot, 'Asia');

    dblclick(pivot.getCell(row, 0));
    expect(draftGrid(raw).countRows()).toBe(controller.getCellSource(row, 0)?.physicalRows.length);
  });

  it('a double-click on a header does nothing', () => {
    const { raw, pivot } = mount();

    const columnHeader = pivot.rootElement.querySelector('.ht_clone_top thead th');
    const rowHeader = pivot.getCell(0, -1);

    expect(columnHeader).not.toBeNull();
    expect(rowHeader).not.toBeNull();
    dblclick(columnHeader);
    dblclick(rowHeader);
    expect(content()).toBeNull();
    expect(drillOf(raw).open(-1, 1)).toBe(false);
    expect(drillOf(raw).open(0, -1)).toBe(false);
    expect(content()).toBeNull();
  });

  it('a double-click on a row group collapse button keeps toggling and opens nothing', () => {
    const { pivot } = mount({ ...LAYOUT, rows: ['region', 'country'] });
    const rows = pivot.countRows();
    const toggle = () => {
      const nestingButton = pivot.getCell(0, -1)?.querySelector('.ht_nestingButton');

      nestingButton?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      nestingButton?.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
      nestingButton?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

      return nestingButton;
    };

    expect(toggle()).not.toBeNull();
    expect(pivot.countRows()).toBeLessThan(rows);

    const second = toggle();

    dblclick(second);
    expect(pivot.countRows()).toBe(rows);
    expect(content()).toBeNull();
  });

  it('Enter on a selected body cell opens the dialog', () => {
    const { pivot } = mount();

    pivot.selectCell(1, 1);
    pivot.listen();
    press('Enter');
    expect(content()).not.toBeNull();
  });

  it('Enter does not open a second dialog or reach the draft grid editor', () => {
    const { raw, pivot } = mount();

    pivot.selectCell(1, 1);
    pivot.listen();
    press('Enter');
    expect(document.querySelectorAll('.ht-dialog--show .ht-pivot-drill')).toHaveLength(1);
    expect(draftGrid(raw).getActiveEditor()?.isOpened() ?? false).toBe(false);
  });

  it('`drillThrough: false` does nothing', () => {
    const mounts = mountMock.mock.calls.length;
    const { pivot } = mountFresh({ pivot: { drillThrough: false } });

    dblclick(pivot.getCell(1, 1));
    pivot.selectCell(1, 1);
    pivot.listen();
    press('Enter');
    expect(content()).toBeNull();
    expect(mountMock.mock.calls).toHaveLength(mounts);
  });

  it('turning the option off closes an open dialog and stops the trigger', () => {
    const { raw, pivot, controller } = mountFresh();

    dblclick(pivot.getCell(1, 1));
    expect(content()).not.toBeNull();

    const draft = draftGrid(raw);

    raw.updateSettings({ pivot: { drillThrough: false } } as never);
    expect(content()).toBeNull();
    expect(draft.isDestroyed).toBe(true);
    expect(dialogOf(raw).isVisible()).toBe(false);

    controller.enablePivot();
    dblclick(controller.getGrids().pivot.getCell(1, 1));
    expect(content()).toBeNull();
  });

  it('warns once and opens nothing while the Dialog plugin is off', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { raw, pivot } = mountFresh({ settings: { dialog: false } });

    dblclick(pivot.getCell(1, 1));
    expect(drillOf(raw).open(1, 1)).toBe(false);
    expect(content()).toBeNull();
    expect(drillOf(raw).getDialog()).toBeNull();
    // The `wizard` option warns for itself when the UI mounts.
    const drillWarnings = warn.mock.calls.filter(call => String(call[0]).includes('`drillThrough`'));

    expect(drillWarnings).toHaveLength(1);
    expect(drillWarnings[0][0]).toContain('needs the Dialog plugin');
    warn.mockRestore();
  });

  it('turning the pivot off closes an open dialog and discards its draft', async() => {
    const { raw, pivot, controller } = mount();
    const commit = jest.spyOn(controller, 'commitSourceChanges');
    const before = snapshot(raw);

    dblclick(pivot.getCell(1, 1));
    draftGrid(raw).setDataAtCell(0, 2, 111);
    await settle();

    // The source grid shows (and can change) while the pivot is off, so the draft would go stale.
    controller.disablePivot();
    expect(content()).toBeNull();
    expect(drillOf(raw).getDialog()).toBeNull();
    expect(dialogOf(raw).isVisible()).toBe(false);
    expect(commit).not.toHaveBeenCalled();
    expect(snapshot(raw)).toBe(before);

    controller.enablePivot();
    expect(content()).toBeNull();
    expect(drillOf(raw).open(1, 1)).toBe(true);
    commit.mockRestore();
  });

  it('a config change closes an open dialog and discards its draft', async() => {
    const { raw, pivot, controller } = mount();
    const commit = jest.spyOn(controller, 'commitSourceChanges');
    const before = snapshot(raw);

    dblclick(pivot.getCell(1, 1));
    draftGrid(raw).setDataAtCell(0, 2, 111);
    await settle();

    // The cell the draft came from may no longer exist in the new layout.
    controller.setConfig({ ...LAYOUT, rows: ['country'] });
    expect(content()).toBeNull();
    expect(drillOf(raw).getDialog()).toBeNull();
    expect(dialogOf(raw).isVisible()).toBe(false);
    expect(commit).not.toHaveBeenCalled();
    expect(snapshot(raw)).toBe(before);
    expect(drillOf(raw).open(1, 1)).toBe(true);
    commit.mockRestore();
  });

  it('a filter change closes an open dialog and discards its draft', async() => {
    const { raw, pivot, controller } = mountFresh();
    const commit = jest.spyOn(controller, 'commitSourceChanges');
    const filters = raw.getPlugin('filters') as unknown as FiltersApi;

    dblclick(pivot.getCell(1, 1));
    draftGrid(raw).setDataAtCell(0, 2, 111);
    await settle();

    filters.addCondition(raw.propToCol('revenue') as number, 'gt', [0]);
    filters.filter();
    expect(content()).toBeNull();
    expect(drillOf(raw).getDialog()).toBeNull();
    expect(commit).not.toHaveBeenCalled();
    raw.destroy();
  });

  it('a config change caused by its own Save closes once and keeps the focus restore', async() => {
    const { raw, pivot, controller } = mountFresh();
    const commit = controller.commitSourceChanges.bind(controller);
    const onConfig = jest.fn();

    controller.on('configChange', onConfig);
    // A Save whose recompute changes the config (e.g. a sort fallback) emits configChange mid-close.
    jest.spyOn(controller, 'commitSourceChanges').mockImplementation((changes) => {
      commit(changes);
      controller.setConfig({ ...LAYOUT, values: [{ field: 'revenue', aggregation: 'avg' }] });
    });

    dblclick(pivot.getCell(2, 1));
    draftGrid(raw).setDataAtCell(0, 2, 111);
    await settle();
    expect(() => part('save').click()).not.toThrow();

    expect(onConfig).toHaveBeenCalledTimes(1);
    expect(content()).toBeNull();
    expect(drillOf(raw).getDialog()).toBeNull();
    expect(pivot.getSelectedLast()).toEqual([2, 1, 2, 1]);
    expect(drillOf(raw).open(1, 1)).toBe(true);
    raw.destroy();
  });

  it('opens nothing while another dialog shows on the source grid', () => {
    const { raw } = mount();
    const dialog = dialogOf(raw);

    dialog.show({ content: 'Another dialog', animation: false });
    expect(drillOf(raw).open(1, 1)).toBe(false);
    expect(content()).toBeNull();
    dialog.hide();
  });

  it('destroying the grid with an open dialog destroys the draft grid', () => {
    const { raw, pivot } = mountFresh();

    dblclick(pivot.getCell(1, 1));

    const draft = draftGrid(raw);

    raw.destroy();
    expect(draft.isDestroyed).toBe(true);
  });
});

describe('Pivot drill-through – dialog', () => {
  it('shows only the cell fields, with the source column settings and pre-filled inserts', () => {
    const { raw, pivot } = mount({ ...LAYOUT, rows: ['region', 'country'] });
    const row = rowOf(pivot, 'Germany');
    const column = columnOf(pivot, 'Bikes');

    expect(drillOf(raw).open(row, column)).toBe(true);

    const draft = draftGrid(raw);
    const columns = draft.getSettings().columns as { data: string; type: string }[];
    const rawRevenue = (raw.getSettings().columns as { data: string }[]).find(c => c.data === 'revenue');

    expect(columns.map(c => c.data)).toEqual(['region', 'country', 'category', 'revenue']);
    expect(columns[3]).toMatchObject(rawRevenue as object);
    expect(draft.getColHeader()).toEqual(['Region', 'Country', 'Category', 'Revenue']);
    expect(draft.getSettings().rowHeaders).toBe(true);
    expect((draft.getSettings().contextMenu as { items: string[] }).items)
      .toEqual(['row_above', 'row_below', 'remove_row']);
    expect(draft.getDataAtRow(0)).toEqual(['Europe', 'Germany', 'Bikes', expect.any(Number)]);

    draft.alter('insert_row_above', 0);
    expect(draft.getDataAtRow(0)).toEqual(['Europe', 'Germany', 'Bikes', null]);
    expect(part('count').textContent).toBe(labels.sourceRows(draft.countRows()));
  });

  it('focuses the first draft cell on open and the opened pivot cell on close', () => {
    const { raw, pivot } = mount();

    dblclick(pivot.getCell(2, 1));
    expect(draftGrid(raw).getSelectedLast()).toEqual([0, 0, 0, 0]);
    expect(draftGrid(raw).isListening()).toBe(true);

    part('cancel').click();
    expect(pivot.getSelectedLast()).toEqual([2, 1, 2, 1]);
    expect(pivot.isListening()).toBe(true);
  });

  it('an empty cell opens with 0 source rows and focuses Add row', () => {
    const { raw, pivot } = mountFresh({
      settings: {
        data: [
          { region: 'A', category: 'Bikes', revenue: 1 },
          { region: 'B', category: 'Parts', revenue: 2 },
        ],
      },
    });

    dblclick(pivot.getCell(rowOf(pivot, 'A'), columnOf(pivot, 'Parts')));
    expect(part('count').textContent).toBe(labels.sourceRows(0));
    expect(draftGrid(raw).countRows()).toBe(0);
    expect(drillOf(raw).getDialog()?.getDraft()).toEqual([]);
    expect(document.activeElement).toBe(part('add-row'));
    raw.destroy();
  });

  it('Save is disabled until the draft changes, and an edit back disables it again', async() => {
    const { raw, pivot } = mount();

    dblclick(pivot.getCell(1, 1));

    const draft = draftGrid(raw);
    const original = draft.getDataAtCell(0, 2);

    expect(part('save').disabled).toBe(true);
    draft.setDataAtCell(0, 2, 12345);
    await settle();
    expect(part('save').disabled).toBe(false);
    draft.setDataAtCell(0, 2, original);
    await settle();
    expect(part('save').disabled).toBe(true);
  });

  it('a Save of an unchanged draft does nothing', () => {
    const { raw, pivot, controller } = mount();
    const commit = jest.spyOn(controller, 'commitSourceChanges');

    dblclick(pivot.getCell(1, 1));
    drillOf(raw).getDialog()?.save();
    expect(content()).not.toBeNull();
    expect(commit).not.toHaveBeenCalled();
    commit.mockRestore();
  });

  it('selecting and editing never copies the whole draft; adding and removing a row is clean again', async() => {
    const { raw, pivot } = mount();

    dblclick(pivot.getCell(1, 1));

    const dialog = drillOf(raw).getDialog();
    const draft = draftGrid(raw);
    const copies = jest.spyOn(dialog as NonNullable<typeof dialog>, 'getDraft');

    draft.selectCell(1, 1);
    draft.deselectCell();
    draft.setDataAtCell(0, 2, 12345);
    await settle();
    expect(part('save').disabled).toBe(false);
    (draft.getPlugin('undoRedo') as unknown as { undo(): void }).undo();
    await settle();
    expect(part('save').disabled).toBe(true);
    draft.alter('insert_row_below', 0);
    expect(part('save').disabled).toBe(false);
    draft.alter('remove_row', 1);
    expect(part('save').disabled).toBe(true);
    draft.alter('remove_row', 0);
    expect(part('save').disabled).toBe(false);
    expect(copies).not.toHaveBeenCalled();
    copies.mockRestore();
  });

  it('the draft columns take the source column widths and stretch across the dialog', () => {
    const { columns } = generateSales(DATASET);
    const { raw, pivot } = mountFresh({
      settings: { columns: columns.map(column => ({ ...column, width: 77 })) },
    });

    dblclick(pivot.getCell(1, 1));

    const draft = draftGrid(raw);

    expect((draft.getSettings().columns as { width?: number }[]).map(column => column.width)).toEqual([77, 77, 77]);
    expect(draft.getSettings().stretchH).toBe('all');
    // A full render measures every visible column again even with fixed widths; only `false` stops it.
    expect((draft.getPlugin('autoColumnSize') as unknown as { isEnabled(): boolean }).isEnabled()).toBe(false);
    raw.destroy();
  });

  it('the root of the draft grid fills a body element that holds the side inset', () => {
    const { raw, pivot } = mountFresh();

    dblclick(pivot.getCell(1, 1));

    const grid = part('grid');

    // Core writes `width: 100%` on the root, so the root itself must carry no side margin: the inset
    // is the padding of the body around it.
    expect(grid.style.width).toBe('100%');
    expect(grid.parentElement).toBe(part('body'));
    expect(part('body').parentElement).toBe(content());
    expect(draftGrid(raw).rootElement).toBe(grid);
    raw.destroy();
  });

  it('Cancel, the close button, and Escape in the draft grid discard the draft', async() => {
    const { raw, pivot, controller } = mount();
    const commit = jest.spyOn(controller, 'commitSourceChanges');
    const before = snapshot(raw);
    const closers = [() => part('cancel').click(), () => part('close').click(), () => press('Escape')];

    for (let index = 0; index < closers.length; index += 1) {
      dblclick(pivot.getCell(1, 1));

      const draft = draftGrid(raw);

      draft.setDataAtCell(0, 2, 99999);
      draft.alter('insert_row_below');
      // eslint-disable-next-line no-await-in-loop
      await settle();
      expect(part('save').disabled).toBe(false);
      draft.selectCell(0, 0);
      draft.listen();
      (closers[index] as () => void)();
      expect(content()).toBeNull();
      expect(draft.isDestroyed).toBe(true);
      expect(dialogOf(raw).isVisible()).toBe(false);
    }

    expect(commit).not.toHaveBeenCalled();
    expect(announce).not.toHaveBeenCalled();
    expect(snapshot(raw)).toBe(before);
    commit.mockRestore();
  });

  it('Escape while a draft cell editor is open does not close the dialog', () => {
    const { raw, pivot } = mount();

    dblclick(pivot.getCell(1, 1));

    const draft = draftGrid(raw);

    draft.selectCell(0, 2);
    draft.getActiveEditor()?.beginEditing();
    expect(draft.getActiveEditor()?.isOpened()).toBe(true);
    press('Escape');
    expect(content()).not.toBeNull();
    expect(drillOf(raw).getDialog()).not.toBeNull();
  });

  it('Escape closes the dialog while the focus is outside it but the draft grid listens', () => {
    const { raw, pivot } = mount();

    dblclick(pivot.getCell(1, 1));
    expect(draftGrid(raw).isListening()).toBe(true);
    press('Escape');
    expect(content()).toBeNull();
  });

  it('a click in the draft grid keeps the keyboard there, though the source grid listens on clicks', () => {
    const { raw, pivot } = mount();

    dblclick(pivot.getCell(1, 1));

    const draft = draftGrid(raw);

    raw.listen();
    expect(draft.isListening()).toBe(false);
    draft.getCell(0, 1)?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(draft.isListening()).toBe(true);
  });

  it('there is no Delete rows button; Add row is hidden while the draft has rows', () => {
    const { pivot } = mount();

    dblclick(pivot.getCell(1, 1));
    expect(content()?.querySelector('.ht-pivot-drill__delete-rows')).toBeNull();
    expect(part('add-row').hidden).toBe(true);
  });

  it('an empty cell shows Add row; it adds one pre-filled row and then hides', () => {
    const { raw, pivot } = mountFresh({
      settings: {
        data: [
          { region: 'A', category: 'Bikes', revenue: 1 },
          { region: 'B', category: 'Parts', revenue: 2 },
        ],
      },
    });

    dblclick(pivot.getCell(rowOf(pivot, 'A'), columnOf(pivot, 'Parts')));

    const draft = draftGrid(raw);

    expect(part('add-row').hidden).toBe(false);
    part('add-row').click();
    expect(draft.countRows()).toBe(1);
    expect(draft.getDataAtRow(0)).toEqual(['A', 'Parts', null]);
    expect(drillOf(raw).getDialog()?.getDraft()).toEqual([{ region: 'A', category: 'Parts', revenue: null }]);
    expect(draft.getSelectedLast()).toEqual([0, 0, 0, 0]);
    expect(part('add-row').hidden).toBe(true);
    expect(part('count').textContent).toBe(labels.sourceRows(1));
    raw.destroy();
  });

  it('removing every row through the grid shows Add row and moves the focus to it', () => {
    const { raw, pivot } = mount();
    const row = rowOf(pivot, 'Europe');

    dblclick(pivot.getCell(row, columnOf(pivot, 'Bikes')));

    const draft = draftGrid(raw);

    draft.alter('remove_row', 0, draft.countRows());
    expect(draft.countRows()).toBe(0);
    expect(part('add-row').hidden).toBe(false);
    expect(document.activeElement).toBe(part('add-row'));

    part('add-row').click();
    expect(draft.getDataAtRow(0)).toEqual(['Europe', 'Bikes', null]);
    expect(part('add-row').hidden).toBe(true);
  });

  it('Save writes an edit, an added row, and a removed row, recomputes once, announces, and closes', async() => {
    const { raw, pivot, controller } = mountFresh();
    const row = rowOf(pivot, 'Europe');
    const column = columnOf(pivot, 'Bikes');
    const source = controller.getCellSource(row, column);
    const [first, second] = source?.physicalRows ?? [];
    const sourceRows = raw.countSourceRows();
    const before = pivot.getDataAtCell(row, column) as number;
    const firstRevenue = (raw.getSourceDataAtRow(first as number) as { revenue: number }).revenue;
    const secondRevenue = (raw.getSourceDataAtRow(second as number) as { revenue: number }).revenue;
    const commit = jest.spyOn(controller, 'commitSourceChanges');

    dblclick(pivot.getCell(row, column));

    const draft = draftGrid(raw);
    const load = jest.spyOn(pivot, 'loadData');

    draft.setDataAtRowProp(0, 'revenue', firstRevenue + 100);
    draft.alter('insert_row_below', draft.countRows() - 1);
    draft.setDataAtRowProp(draft.countRows() - 1, 'revenue', 50);
    await settle();
    draft.alter('remove_row', 1);
    part('save').click();

    expect(content()).toBeNull();
    expect(draft.isDestroyed).toBe(true);
    expect(dialogOf(raw).isVisible()).toBe(false);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith({
      edits: [{ physicalRow: first, prop: 'revenue', value: firstRevenue + 100 }],
      removed: [second],
      added: [{ region: 'Europe', category: 'Bikes', revenue: 50 }],
    });
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Changes saved to the source data', 'polite');
    expect(load).toHaveBeenCalledTimes(1);
    expect(raw.countSourceRows()).toBe(sourceRows);
    expect((raw.getSourceDataAtRow(raw.countSourceRows() - 1) as Record<string, unknown>)).toMatchObject({
      region: 'Europe', category: 'Bikes', revenue: 50, country: null,
    });
    expect(pivot.getDataAtCell(rowOf(pivot, 'Europe'), columnOf(pivot, 'Bikes')))
      .toBeCloseTo(before + 100 + 50 - secondRevenue, 2);
    raw.destroy();
  });

  it('the dialog renders through the Dialog plugin of the source grid, with translated buttons', () => {
    const { raw, pivot } = mount();

    dblclick(pivot.getCell(1, 1));

    const dialog = drillOf(raw).getDialog();

    expect(dialogOf(raw).isVisible()).toBe(true);
    expect(dialog?.element).toBe(content());
    expect(raw.rootOverlaysElement?.contains(content())).toBe(true);
    expect(content()?.closest(`.${DIALOG_CLASS}`)).not.toBeNull();
    expect(part('save').classList.contains('ht-button--primary')).toBe(true);
    expect(['add-row', 'cancel', 'save'].every(name => part(name).classList.contains('ht-button'))).toBe(true);
    expect(part('save').textContent).toBe(labels.save);
    expect(part('cancel').textContent).toBe(labels.cancel);
    expect(part('add-row').textContent).toBe(labels.addRow);
    expect(part('close').getAttribute('aria-label')).toBe(labels.close);
    expect(part('grid').contains(draftGrid(raw).rootElement)).toBe(true);
    expect(part('grid').getAttribute('aria-labelledby')).toBe(part('title').id);
  });
});
