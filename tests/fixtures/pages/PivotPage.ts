import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt, assertKnownBundle, type Bundle } from '../bundle';
import './windowTypes';

export type PivotFieldsUi = 'sidebar' | 'toolbar';
export type PivotLayout = 'default' | 'empty';
export type PivotColorScheme = 'light' | 'dark';
export type PivotDensity = 'default' | 'compact' | 'comfortable';
export type PivotSizing = 'option' | 'css';
export type SlotSide = 'top' | 'bottom' | 'start' | 'end';
export type PivotZone = 'filters' | 'columns' | 'rows' | 'values';
export type PivotMenuItemRole = 'menuitem' | 'menuitemcheckbox' | 'menuitemradio';

/**
 * A point in viewport coordinates.
 */
export interface PivotPoint {
  x: number;
  y: number;
}

/**
 * The query params of `fixtures/demo/pivot.html`, besides `theme` and `bundle`.
 */
export interface PivotPageOptions {
  /** The `pivot.fieldsUi` option; absent keeps the plugin's default. */
  fieldsUi?: PivotFieldsUi;
  /** `pivot.enabled`: the pivot view is shown at start. */
  enabled?: boolean;
  /** The `pivot.wizard` option; absent keeps the plugin's default. */
  wizard?: boolean;
  /** `empty` passes `defaults: false`, so the layout has no rows, columns, or values. */
  layout?: PivotLayout;
  /** `layoutDirection: 'rtl'` and `dir="rtl"` on the document. */
  rtl?: boolean;
  /** The theme's dark class, or the `colorScheme` option with `engine`. */
  colorScheme?: PivotColorScheme;
  /** No theme class on the container, so the theme engine (main) runs. */
  engine?: boolean;
  /** The `density` option (needs `engine`). */
  density?: PivotDensity;
  /** A pagination bar in the bottom slot. */
  pagination?: boolean;
  /** The Filters plugin on the source grid. */
  filters?: boolean;
  /** The column menu on the source grid. */
  dropdownMenu?: boolean;
  /** The context menu on the source grid. */
  contextMenu?: boolean;
  /** The Dialog plugin on the source grid (the drill-through needs it). */
  dialog?: boolean;
  /** The SheetsBar plugin: sheet tabs in the bottom slot; the grid's data is the first sheet. */
  sheetsBar?: boolean;
  /** The Notification plugin on the source grid (the wizard's "done" toast goes through it). */
  notification?: boolean;
  /** The `pivot.headerMenu` option; absent keeps the plugin's default. */
  headerMenu?: boolean;
  /** The `pivot.drillThrough` option; absent keeps the plugin's default. */
  drillThrough?: boolean;
  /** `option`: a `height` option of 480; `css`: a CSS-sized container and `100%` options. */
  sizing?: PivotSizing;
}

/**
 * One rectangle in viewport coordinates.
 */
export interface PivotBox {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

/**
 * Everything the layout specs compare, read in ONE `evaluate` so every box comes from the same layout.
 */
export interface PivotGeometry {
  /** The `#shell` element the grid's container fills. */
  shell: PivotBox;
  /** The root wrapper (`.ht-root-wrapper`). */
  wrapper: PivotBox;
  /** The grid area (`.ht-grid`), what a grid replacement fills. */
  gridArea: PivotBox;
  /** The element the plugin registered as the grid replacement (`.ht-pivot-view`), or `null`. */
  replacement: PivotBox | null;
  /** The root element of the nested pivot grid, or `null` before it is built. */
  nestedRoot: PivotBox | null;
  /** The scrolling holder of the nested grid's master table, or `null`. */
  nestedHolder: PivotBox | null;
  /** The source grid's root element; an empty box while the pivot view is shown. */
  sourceRoot: PivotBox;
  /** The four layout slots. */
  slots: Record<SlotSide, PivotBox>;
  /** The test elements registered with `addSlotElement()`, by key. */
  slotElements: Record<string, PivotBox>;
  /** Whether the source table is laid out (it is `display: none` under a shown replacement). */
  sourceVisible: boolean;
  /** Whether the pivot view is laid out. */
  pivotVisible: boolean;
}

/**
 * What the nested grid's theme looks like next to the host's.
 */
export interface PivotThemeState {
  hostThemeName: string | undefined;
  nestedThemeName: string | undefined;
  /** The computed `color-scheme` of each root element. */
  hostColorScheme: string;
  nestedColorScheme: string;
  /** The computed background of a rendered body cell of each grid. */
  hostBackground: string;
  nestedBackground: string;
  /** The rendered height of the first body row of each grid. */
  hostRowHeight: number;
  nestedRowHeight: number;
  /** The default row height each grid computes with (`stylesHandler`). */
  hostDefaultRowHeight: number;
  nestedDefaultRowHeight: number;
}

interface PivotControllerApi {
  enablePivot(): void;
  disablePivot(): void;
  isPivotOn(): boolean;
  setConfig(partial: object): void;
  getConfig(): object;
  getGrids(): { raw: PivotHotApi, pivot: PivotHotApi };
}

interface PivotHotApi {
  rootElement: HTMLElement;
  rootWrapperElement: HTMLElement;
  rootGridElement: HTMLElement;
  rootSlotTopElement: HTMLElement;
  rootSlotBottomElement: HTMLElement;
  rootSlotStartElement: HTMLElement;
  rootSlotEndElement: HTMLElement;
  getPlugin(name: 'pivot'): { getController(): PivotControllerApi, isPivotShown(): boolean };
  getSourceData(): unknown[];
  getSelected(): number[][] | undefined;
  selectCell(row: number, col: number): boolean;
  isListening(): boolean;
  getLayoutManager(): { unregister(key: string, side: SlotSide): void };
  getData(): unknown[][];
  getCell(row: number, col: number): HTMLElement | null;
  getCurrentThemeName(): string | undefined;
  updateSettings(settings: object): void;
  stylesHandler: { getDefaultRowHeight(): number };
}

interface PivotFixtureWindow {
  hot: PivotHotApi;
  initPivotGrid(overrides?: object): boolean;
  addTestSlot(side: SlotSide, key: string, size: number): boolean;
  removeTestSlot(side: SlotSide, key: string): boolean;
  resizeShell(width: number, height?: number): boolean;
}

/**
 * Page Object for the Pivot fixture (`fixtures/demo/pivot.html`): a grid with the Pivot plugin over a
 * deterministic sales data set. It drives the plugin through its controller only
 * (`hot.getPlugin('pivot').getController()`), registers plain test elements into the layout slots, and
 * reads the geometry of the grid area, the grid replacement, the slots, and the nested pivot grid.
 */
export class PivotPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;
  readonly grid: Locator;
  readonly shell: Locator;
  readonly wrapper: Locator;
  readonly gridArea: Locator;
  /** The element the plugin shows in place of the source table. */
  readonly pivotView: Locator;
  /** The message of an empty pivot view. */
  readonly emptyMessage: Locator;
  /** The sidebar fields UI: the field pane in the `end` slot. */
  readonly sidebar: Locator;
  /** The toolbar fields UI: the zone columns in the `top` slot. */
  readonly toolbar: Locator;
  /** Whichever fields UI is mounted. */
  readonly fieldsUi: Locator;
  /** The search input of the sidebar's field list. */
  readonly fieldSearch: Locator;
  /** The start prompt of the mounted fields UI ("Create a pivot table"). */
  readonly startPrompt: Locator;
  /** Every open pivot menu (the top-level one and its submenus). */
  readonly menus: Locator;
  /** The pivot value filter popup (the filter of a field of a grouped date). */
  readonly valueFilter: Locator;
  /** The source grid's column menu, which holds the filter of a plain field. */
  readonly sourceFilterMenu: Locator;
  /** The ghost a drag shows under the pointer. */
  readonly dragGhost: Locator;
  /** The insertion line a drag shows at the target slot. */
  readonly dropLine: Locator;
  /** The announcer's polite live region. */
  readonly politeRegion: Locator;
  /** The drill-through dialog (the Dialog plugin of the source grid, with the pivot class). */
  readonly drillDialog: Locator;
  /** The element the draft grid of the drill-through dialog is built in. */
  readonly drillGrid: Locator;
  /** The row count of the drill-through dialog. */
  readonly drillCount: Locator;
  /** The wizard dialog (the Dialog plugin of the source grid, with the wizard class). */
  readonly wizardDialog: Locator;
  /** The content of the wizard dialog; `data-screen` names the step shown. */
  readonly wizard: Locator;
  /** The toasts of the source grid's Notification plugin. */
  readonly toasts: Locator;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
    this.shell = page.getByTestId('shell');
    this.wrapper = page.locator('.ht-root-wrapper').first();
    this.gridArea = this.wrapper.locator('.ht-grid').first();
    // The view on screen: with sheet tabs each pivot table keeps a view of its own in the grid area.
    this.pivotView = this.gridArea.locator('.ht-pivot-view:visible');
    this.emptyMessage = this.pivotView.locator('.ht-pivot-view__empty');
    this.sidebar = this.wrapper.locator('.ht-slot-end > aside.ht-pivot-sidebar');
    this.toolbar = this.wrapper.locator('.ht-slot-top > .ht-pivot-toolbar');
    this.fieldsUi = this.wrapper.locator('.ht-pivot-sidebar, .ht-pivot-toolbar');
    this.fieldSearch = this.sidebar.locator('input.ht-pivot-field-list__search');
    this.startPrompt = this.fieldsUi.locator('.ht-pivot-start');
    this.menus = page.locator('.ht-portal .htPivotMenu:visible');
    this.valueFilter = page.locator('.ht-pivot-value-filter');
    this.sourceFilterMenu = page.locator('.htDropdownMenu:not(.htPivotMenu)').first();
    this.dragGhost = page.locator('.ht-portal .ht-pivot-drag-ghost');
    this.dropLine = page.locator('.ht-pivot-drop-line');
    this.politeRegion = page.locator('.ht-portal [role="status"][aria-live="polite"]');
    this.drillDialog = this.wrapper.locator('.ht-dialog.ht-pivot-drill-dialog');
    this.drillGrid = this.drillDialog.locator('.ht-pivot-drill__grid');
    this.drillCount = this.drillDialog.locator('.ht-pivot-drill__count');
    this.wizardDialog = this.wrapper.locator('.ht-dialog.ht-pivot-wizard-dialog');
    this.wizard = this.wizardDialog.locator('.ht-pivot-wizard');
    this.toasts = this.wrapper.locator('.ht-notification__toast');
  }

  /**
   * Opens the fixture with the given options and waits for the grid to be built.
   */
  async goto(options: PivotPageOptions = {}): Promise<void> {
    assertKnownBundle(this.bundle, 'PivotPage(page, theme, bundle)');

    const params = new URLSearchParams({ theme: this.theme, bundle: this.bundle });
    const flags: (keyof PivotPageOptions)[] = [
      'enabled', 'rtl', 'engine', 'pagination', 'filters', 'dropdownMenu', 'wizard', 'contextMenu', 'dialog',
      'headerMenu', 'drillThrough', 'notification', 'sheetsBar',
    ];

    flags.forEach((key) => {
      if (options[key] !== undefined) {
        params.set(key, options[key] ? '1' : '0');
      }
    });

    const values: (keyof PivotPageOptions)[] = ['fieldsUi', 'layout', 'colorScheme', 'density', 'sizing'];

    values.forEach((key) => {
      if (options[key] !== undefined) {
        params.set(key, String(options[key]));
      }
    });

    await this.page.goto(`/tests/fixtures/demo/pivot.html?${params.toString()}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await expect(this.wrapper).toBeVisible();
  }

  /**
   * Shows the pivot view (`controller.enablePivot()`) and waits for it to take the grid area.
   */
  async showPivot(): Promise<void> {
    await this.page.evaluate(() => {
      (window as unknown as PivotFixtureWindow).hot.getPlugin('pivot').getController().enablePivot();
    });
    await expect(this.pivotView).toBeVisible();
  }

  /**
   * Shows the source table again (`controller.disablePivot()`) and waits for the pivot view to go.
   */
  async showSource(): Promise<void> {
    await this.page.evaluate(() => {
      (window as unknown as PivotFixtureWindow).hot.getPlugin('pivot').getController().disablePivot();
    });
    await expect(this.pivotView).toBeHidden();
  }

  /**
   * Tells whether the controller reports the pivot view as on.
   */
  async isPivotOn(): Promise<boolean> {
    return this.page.evaluate(
      () => (window as unknown as PivotFixtureWindow).hot.getPlugin('pivot').getController().isPivotOn());
  }

  /**
   * Applies a partial pivot config (`controller.setConfig()`): `rows`, `columns`, `values`, `sort`,
   * `totals`, `dateGroups`.
   */
  async setConfig(partial: Record<string, unknown>): Promise<void> {
    await this.page.evaluate((config) => {
      (window as unknown as PivotFixtureWindow).hot.getPlugin('pivot').getController().setConfig(config);
    }, partial);
  }

  /**
   * Returns the current pivot config (`controller.getConfig()`), as far as it serializes.
   */
  async getConfig(): Promise<Record<string, unknown>> {
    return this.page.evaluate(() => JSON.parse(JSON.stringify(
      (window as unknown as PivotFixtureWindow).hot.getPlugin('pivot').getController().getConfig())));
  }

  /**
   * Returns the data of the nested pivot grid (`controller.getGrids().pivot.getData()`).
   */
  async getPivotData(): Promise<unknown[][]> {
    return this.page.evaluate(
      () => (window as unknown as PivotFixtureWindow).hot.getPlugin('pivot').getController().getGrids().pivot.getData());
  }

  /**
   * Returns the data of the source grid.
   */
  async getSourceData(): Promise<unknown[][]> {
    return this.page.evaluate(() => (window as unknown as PivotFixtureWindow).hot.getData());
  }

  /**
   * Calls `updateSettings()` on the source grid with plain JSON settings.
   */
  async updateSettings(settings: Record<string, unknown>): Promise<void> {
    await this.page.evaluate((value) => {
      (window as unknown as PivotFixtureWindow).hot.updateSettings(value);
    }, settings);
  }

  /**
   * Registers a plain test element into a layout slot: `size` is its height in the `top` and
   * `bottom` slots and its width in the `start` and `end` slots. Its test id is `slot-<key>`.
   */
  async addSlotElement(side: SlotSide, key: string, size: number): Promise<void> {
    await this.page.evaluate(
      ([slotSide, slotKey, slotSize]) => (window as unknown as PivotFixtureWindow).addTestSlot(slotSide, slotKey, slotSize),
      [side, key, size] as const);
    await expect(this.slotElement(key)).toBeVisible();
  }

  /**
   * Unregisters a test element from its layout slot.
   */
  async removeSlotElement(side: SlotSide, key: string): Promise<void> {
    await this.page.evaluate(
      ([slotSide, slotKey]) => (window as unknown as PivotFixtureWindow).removeTestSlot(slotSide, slotKey),
      [side, key] as const);
    await expect(this.slotElement(key)).toHaveCount(0);
  }

  /**
   * Changes the size of a registered test element in place, without registering it again: its
   * height in the `top` and `bottom` slots, its width in the `start` and `end` slots.
   */
  async resizeSlotElement(key: string, size: number): Promise<void> {
    await this.slotElement(key).evaluate((element, value) => {
      const slot = element.parentElement as HTMLElement;
      const isEdge = slot.classList.contains('ht-slot-top') || slot.classList.contains('ht-slot-bottom');

      (element as HTMLElement).style[isEdge ? 'height' : 'width'] = `${value}px`;
    }, size);
  }

  /**
   * Sizes the container of the grid. The height applies with `sizing: 'css'` only.
   */
  async resizeContainer(width: number, height?: number): Promise<void> {
    await this.page.evaluate(
      ([w, h]) => (window as unknown as PivotFixtureWindow).resizeShell(w as number, h),
      [width, height] as const);
  }

  /** A test element registered with `addSlotElement()`. */
  slotElement(key: string): Locator {
    return this.page.getByTestId(`slot-${key}`);
  }

  /** A layout slot of the root wrapper. */
  slot(side: SlotSide): Locator {
    return this.wrapper.locator(`.ht-slot-${side}`).first();
  }

  /**
   * Reads every box the layout specs compare in one evaluation.
   */
  async geometry(): Promise<PivotGeometry> {
    return this.page.evaluate(() => {
      const toBox = (element: Element): PivotBox => {
        const { top, bottom, left, right, width, height } = element.getBoundingClientRect();

        return { top, bottom, left, right, width, height };
      };
      const { hot } = window as unknown as PivotFixtureWindow;
      const shell = document.getElementById('shell');
      const replacement = hot.rootGridElement.querySelector(':scope > .ht-pivot-view');
      const nestedRoot = replacement?.querySelector(':scope > .ht-pivot-view__grid') ?? null;
      const nestedHolder = nestedRoot?.querySelector('.ht_master .wtHolder') ?? null;
      const slotElements: Record<string, PivotBox> = {};

      if (!shell) {
        throw new Error('the fixture is not rendered');
      }

      hot.rootWrapperElement.querySelectorAll('[data-testid^="slot-"]').forEach((element) => {
        slotElements[(element.getAttribute('data-testid') as string).slice('slot-'.length)] = toBox(element);
      });

      return {
        shell: toBox(shell),
        wrapper: toBox(hot.rootWrapperElement),
        gridArea: toBox(hot.rootGridElement),
        replacement: replacement ? toBox(replacement) : null,
        nestedRoot: nestedRoot ? toBox(nestedRoot) : null,
        nestedHolder: nestedHolder ? toBox(nestedHolder) : null,
        sourceRoot: toBox(hot.rootElement),
        slots: {
          top: toBox(hot.rootSlotTopElement),
          bottom: toBox(hot.rootSlotBottomElement),
          start: toBox(hot.rootSlotStartElement),
          end: toBox(hot.rootSlotEndElement),
        },
        slotElements,
        sourceVisible: hot.rootElement.getClientRects().length > 0,
        pivotVisible: replacement !== null && replacement.getClientRects().length > 0,
      };
    });
  }

  /**
   * Reads the theme, color scheme, and row height of the source grid and of the nested pivot grid.
   * The source values come from its settings and style handler even while its table is hidden; the
   * rendered ones (`hostBackground`, `hostRowHeight`) are empty then.
   */
  async themeState(): Promise<PivotThemeState> {
    return this.page.evaluate(() => {
      const { hot } = window as unknown as PivotFixtureWindow;
      const nested = hot.getPlugin('pivot').getController().getGrids().pivot;
      const cellOf = (grid: PivotHotApi) => grid.rootElement.querySelector('.ht_master tbody td');
      const background = (grid: PivotHotApi) => {
        const cell = cellOf(grid);

        return cell ? getComputedStyle(cell).backgroundColor : '';
      };
      const rowHeight = (grid: PivotHotApi) => cellOf(grid)?.parentElement?.getBoundingClientRect().height ?? 0;

      return {
        hostThemeName: hot.getCurrentThemeName(),
        nestedThemeName: nested.getCurrentThemeName(),
        hostColorScheme: getComputedStyle(hot.rootWrapperElement).colorScheme,
        nestedColorScheme: getComputedStyle(nested.rootElement).colorScheme,
        hostBackground: background(hot),
        nestedBackground: background(nested),
        hostRowHeight: rowHeight(hot),
        nestedRowHeight: rowHeight(nested),
        hostDefaultRowHeight: hot.stylesHandler.getDefaultRowHeight(),
        nestedDefaultRowHeight: nested.stylesHandler.getDefaultRowHeight(),
      };
    });
  }

  /**
   * Builds the grid again with grid options applied over the fixture's own (`initPivotGrid()`), for a
   * case that needs another size or option than the query params give.
   */
  async rebuild(overrides: Record<string, unknown>): Promise<void> {
    await this.page.evaluate(
      value => (window as unknown as PivotFixtureWindow).initPivotGrid(value), overrides);
    await expect(this.wrapper).toBeVisible();
  }

  /**
   * Takes the plugin's fields UI out of its layout slot (the plugin registers it under the key
   * `pivot`), for a spec that fills the slots with plain test elements and computes with their sizes.
   * The `fieldsUi` option has no value that mounts nothing.
   */
  async removeFieldsUi(): Promise<void> {
    await this.page.evaluate(() => {
      const { hot } = window as unknown as PivotFixtureWindow;
      const side = hot.rootSlotTopElement.querySelector('.ht-pivot-toolbar') ? 'top' : 'end';

      hot.getLayoutManager().unregister('pivot', side);
    });
    await expect(this.fieldsUi).toHaveCount(0);
  }

  /** The Pivot switch of the mounted fields UI. */
  get pivotSwitch(): Locator {
    return this.fieldsUi.getByRole('switch', { name: 'Pivot' });
  }

  /** A button of the mounted fields UI, by its accessible name. */
  button(name: string): Locator {
    return this.fieldsUi.getByRole('button', { name, exact: true });
  }

  /** The "Guide me" button of the start prompt. */
  get guideButton(): Locator {
    return this.startPrompt.getByRole('button', { name: 'Guide me', exact: true });
  }

  /** The "Start from scratch" button of the start prompt. */
  get scratchButton(): Locator {
    return this.startPrompt.getByRole('button', { name: 'Start from scratch', exact: true });
  }

  /** A button of the wizard, by its accessible name. */
  wizardButton(name: string): Locator {
    return this.wizard.getByRole('button', { name, exact: true });
  }

  /** A field card of the wizard, by the field key; `scope` narrows it to a level, a number, or a section. */
  wizardCard(field: string, scope = ''): Locator {
    return this.wizard.locator(`${scope} .ht-pivot-wizard__card[data-field="${field}"]`.trim());
  }

  /** The question heading of the wizard step shown. */
  get wizardQuestion(): Locator {
    return this.wizard.locator('.ht-pivot-wizard__question');
  }

  /** The sketch or preview table of the wizard. */
  get wizardTable(): Locator {
    return this.wizard.locator('.ht-pivot-wizard__table');
  }

  /**
   * Waits until the wizard shows the given step.
   */
  async expectWizardScreen(screen: string): Promise<void> {
    await expect(this.wizard).toHaveAttribute('data-screen', screen);
  }

  /** The row of a field in the sidebar's field list. */
  fieldRow(key: string): Locator {
    return this.sidebar.locator(`li.ht-pivot-field-list__field[data-field="${key}"]`);
  }

  /** The checkbox of a field in the sidebar's field list, by its accessible name. */
  fieldCheckbox(name: string): Locator {
    return this.sidebar.getByRole('checkbox', { name, exact: true });
  }

  /** A zone of the mounted fields UI. */
  zone(zone: PivotZone): Locator {
    return this.fieldsUi.locator(`[data-zone="${zone}"]`);
  }

  /** The pills of a zone, in order. */
  pills(zone: PivotZone): Locator {
    return this.zone(zone).locator('.ht-pivot-pill');
  }

  /** The label button of a pill (it opens the pill's menu and is what a drag presses). */
  pillLabel(zone: PivotZone, key: string | number): Locator {
    return this.zone(zone).locator(`[data-focus-id="chip:${zone}:${key}"]`);
  }

  /** The remove button of a pill. */
  pillRemove(zone: PivotZone, key: string | number): Locator {
    return this.zone(zone).locator(`[data-focus-id="remove:${zone}:${key}"]`);
  }

  /** The [+] button of a toolbar zone. */
  addButton(zone: PivotZone): Locator {
    return this.toolbar.locator(`[data-focus-id="add:${zone}"]`);
  }

  /**
   * Returns the texts of a zone's pills, in order.
   */
  async pillTexts(zone: PivotZone): Promise<string[]> {
    return this.pills(zone).locator('.ht-pivot-pill__text').allInnerTexts();
  }

  /**
   * An item of an open pivot menu or submenu, by its role and accessible name. Where two open menus
   * hold the name, it is the one of the deepest menu.
   */
  menuItem(name: string, role: PivotMenuItemRole = 'menuitem'): Locator {
    return this.menus.getByRole(role, { name, exact: true }).last();
  }

  /**
   * Returns the labels of the items of the deepest open pivot menu, separators left out.
   */
  async menuLabels(): Promise<string[]> {
    return this.menus.last().locator('.ht_master tbody td:not(.htSeparator)').allInnerTexts();
  }

  /**
   * Opens the submenu of an item with the pointer and waits for it: a core menu opens a submenu a
   * moment after the pointer rests on its item.
   */
  async openSubmenu(name: string, role: PivotMenuItemRole = 'menuitem'): Promise<void> {
    const open = await this.menus.count();

    await this.menuItem(name, role).hover();
    await expect(this.menus).toHaveCount(open + 1);
  }

  /**
   * Returns the box of an element, read in one evaluation.
   */
  async boxOf(locator: Locator): Promise<PivotBox> {
    return locator.evaluate((element) => {
      const { top, bottom, left, right, width, height } = element.getBoundingClientRect();

      return { top, bottom, left, right, width, height };
    });
  }

  /**
   * Drags with the real mouse from the middle of `source` to a point, in small steps (the gesture has
   * a movement threshold, and the drop slot follows the pointer), then lets go unless `release` is
   * off. `target` gets the box of the element the point is given in, read after the press.
   */
  async drag(
    source: Locator,
    within: Locator,
    target: (box: PivotBox) => PivotPoint,
    { release = true }: { release?: boolean } = {},
  ): Promise<void> {
    await source.scrollIntoViewIfNeeded();

    const from = await this.boxOf(source);
    const start = { x: from.left + (from.width / 2), y: from.top + (from.height / 2) };

    await this.page.mouse.move(start.x, start.y);
    await this.page.mouse.down();
    await this.page.mouse.move(start.x + 6, start.y + 6, { steps: 4 });
    await expect(this.dragGhost).toHaveCount(1);

    const to = target(await this.boxOf(within));

    await this.page.mouse.move(to.x, to.y, { steps: 20 });
    // One more move at the target: the slot is computed from the last pointer position.
    await this.page.mouse.move(to.x + 1, to.y, { steps: 2 });

    if (release) {
      await this.page.mouse.up();
      await expect(this.dragGhost).toHaveCount(0);
    }
  }

  /**
   * Tells which element has the focus: its ARIA role (explicit, or the one its tag implies for the
   * controls the fields UI uses) and its accessible name as the fields UI gives it (`aria-label`, a
   * label element, or its text).
   */
  async focused(): Promise<{ role: string, name: string }> {
    return this.page.evaluate(() => {
      const element = document.activeElement as HTMLElement;
      const input = element as HTMLInputElement;
      const implied: Record<string, string> = {
        BUTTON: 'button', BODY: 'document', TD: 'gridcell', TH: 'columnheader', H3: 'heading',
      };
      const inputRoles: Record<string, string> = {
        checkbox: 'checkbox', radio: 'radio', search: 'searchbox', text: 'textbox',
      };
      const role = element.getAttribute('role') ??
        (element.tagName === 'INPUT' ? inputRoles[input.type] : implied[element.tagName]) ?? element.tagName;
      const labelled = element.getAttribute('aria-label') ??
        (element.tagName === 'INPUT' ? input.labels?.[0]?.textContent : null) ??
        (element.tagName === 'BODY' ? '' : element.textContent) ?? '';

      return { role, name: labelled.trim() };
    });
  }

  /**
   * A cell of the nested pivot grid, by its rendered row and its column (0 is the row label). Use it
   * for the first rows only: they are drawn in every theme.
   */
  pivotCell(row: number, column: number): Locator {
    return this.pivotView.locator('.ht_master tbody tr').nth(row).locator('td').nth(column);
  }

  /**
   * The menu button of a bottom-level header of the nested pivot grid, by the header's text.
   */
  pivotHeaderButton(label: string): Locator {
    return this.pivotView.locator('.ht_clone_top thead tr:last-child th')
      .filter({ has: this.page.locator('.colHeader', { hasText: label }) }).first().locator('button.changeType');
  }

  /**
   * A cell of the draft grid of the drill-through dialog, by its rendered row and its column.
   */
  drillCell(row: number, column: number): Locator {
    return this.drillGrid.locator('.ht_master tbody tr').nth(row).locator('td').nth(column);
  }

  /**
   * Selects a cell of the nested pivot grid through the API and hands it the keyboard, as a click does.
   */
  async selectPivotCell(row: number, column: number): Promise<void> {
    await this.page.evaluate(([visualRow, visualColumn]) => {
      (window as unknown as PivotFixtureWindow).hot.getPlugin('pivot').getController().getGrids().pivot
        .selectCell(visualRow, visualColumn);
    }, [row, column]);
  }

  /**
   * Returns the selection of the nested pivot grid.
   */
  async getPivotSelection(): Promise<number[][] | undefined> {
    return this.page.evaluate(() => (window as unknown as PivotFixtureWindow).hot.getPlugin('pivot')
      .getController().getGrids().pivot.getSelected());
  }

  /**
   * Returns the selection of the source grid.
   */
  async getSourceSelection(): Promise<number[][] | undefined> {
    return this.page.evaluate(() => (window as unknown as PivotFixtureWindow).hot.getSelected());
  }

  /**
   * Selects a cell of the source grid through the API and hands it the keyboard.
   */
  async selectSourceCell(row: number, column: number): Promise<void> {
    await this.page.evaluate(([visualRow, visualColumn]) => {
      (window as unknown as PivotFixtureWindow).hot.selectCell(visualRow, visualColumn);
    }, [row, column]);
  }

  /**
   * Returns the values of one field of every source row (`getSourceData()`).
   */
  async getSourceField(field: string): Promise<unknown[]> {
    return this.page.evaluate(key => ((window as unknown as PivotFixtureWindow).hot.getSourceData() as Record<string, unknown>[])
      .map(row => row[key]), field);
  }

  /**
   * Tells whether the plugin reports the pivot view as shown (`isPivotShown()`).
   */
  async isPivotShown(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as PivotFixtureWindow).hot.getPlugin('pivot').isPivotShown());
  }

  /**
   * Tells whether the focused element is inside the given element.
   */
  async isFocusInside(locator: Locator): Promise<boolean> {
    return locator.evaluate(element => element.contains(document.activeElement));
  }

  /**
   * Returns a handle-free identity check of the mounted fields UI: marks its root once and tells
   * later whether the root in the document is still the marked node.
   */
  async markFieldsUi(): Promise<void> {
    await this.fieldsUi.evaluate((element) => {
      (element as HTMLElement & { htTestMark?: boolean }).htTestMark = true;
    });
  }

  /**
   * Tells whether the fields UI root in the document is the node `markFieldsUi()` marked.
   */
  async isMarkedFieldsUi(): Promise<boolean> {
    return this.fieldsUi.evaluate(element => (element as HTMLElement & { htTestMark?: boolean }).htTestMark === true);
  }
}
