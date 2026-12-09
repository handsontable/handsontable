import type { Page } from '@playwright/test';
import { test, expect, THEMES_TAG } from '../fixtures/test';
import { PivotPage, type PivotBox, type PivotGeometry, type PivotPageOptions } from '../fixtures/pages/PivotPage';

/**
 * The Pivot plugin shows its view as a replacement of the grid area (`LayoutManager#registerGridReplacement`):
 * the source table steps aside, and the root wrapper with its four layout slots stays. A fields UI will live
 * in those slots (a sidebar in `end`, a toolbar in `top`), so this spec pins the ground it stands on with
 * plain test elements: a 40px bar in the `top` slot, a 280px panel in the `end` slot, and the pagination bar
 * in the `bottom` slot.
 *
 * Every assertion compares boxes, and the bars' heights are the theme's, so the spec declares the theme axis.
 */
const BAR_HEIGHT = 40;
const PANEL_WIDTH = 280;
const COLLAPSED_PANEL_WIDTH = 40;
const SHELL_WIDTH = 1000;
const GRID_HEIGHT = 480;

/**
 * The slice of the fixture's window the overlay cases call.
 */
interface PivotOverlayWindow {
  hot: {
    getPlugin(key: 'notification'): { showMessage(options: Record<string, unknown>): string, hideAll(): void },
    getPlugin(key: 'dialog' | 'loading'): { show(options?: Record<string, unknown>): void, hide(): void },
  };
}

/**
 * Asserts two boxes are the same box, within a pixel.
 */
function expectSameBox(actual: PivotBox | null, expected: PivotBox, what: string): void {
  expect(actual, what).not.toBeNull();

  (['top', 'left', 'width', 'height'] as const).forEach((edge) => {
    expect(Math.abs((actual as PivotBox)[edge] - expected[edge]), `${what}: ${edge}`).toBeLessThanOrEqual(1);
  });
}

/**
 * Asserts the pivot view takes the grid area exactly: the replacement element, the root of the nested grid,
 * and its scrolling holder are the grid area's box, and the source table is not laid out.
 */
function expectViewFillsGridArea(geometry: PivotGeometry): void {
  expect(geometry.pivotVisible).toBe(true);
  expect(geometry.sourceVisible).toBe(false);
  expect(geometry.gridArea.width).toBeGreaterThan(0);
  expect(geometry.gridArea.height).toBeGreaterThan(0);
  expectSameBox(geometry.replacement, geometry.gridArea, 'the replacement element');
  expectSameBox(geometry.nestedRoot, geometry.gridArea, 'the root of the nested grid');
  expectSameBox(geometry.nestedHolder, geometry.gridArea, 'the holder of the nested grid');
}

/**
 * Asserts the slots frame the grid area: the top and bottom slots are as wide as it and touch it, the
 * `end` panel (when there is one) spans the wrapper's height on the inline-end side, and nothing
 * leaves the wrapper.
 */
function expectSlotsFrameGridArea(geometry: PivotGeometry, { rtl = false, panel = true } = {}): void {
  const { wrapper, gridArea, slots } = geometry;

  expect(Math.abs(slots.top.left - gridArea.left), 'top slot: left').toBeLessThanOrEqual(1);
  expect(Math.abs(slots.top.width - gridArea.width), 'top slot: width').toBeLessThanOrEqual(1);
  expect(Math.abs(slots.top.top - wrapper.top), 'top slot: top').toBeLessThanOrEqual(1);
  expect(Math.abs(slots.top.bottom - gridArea.top), 'top slot: bottom').toBeLessThanOrEqual(1);
  expect(Math.abs(slots.bottom.left - gridArea.left), 'bottom slot: left').toBeLessThanOrEqual(1);
  expect(Math.abs(slots.bottom.width - gridArea.width), 'bottom slot: width').toBeLessThanOrEqual(1);
  expect(Math.abs(slots.bottom.top - gridArea.bottom), 'bottom slot: top').toBeLessThanOrEqual(1);
  expect(Math.abs(slots.bottom.bottom - wrapper.bottom), 'bottom slot: bottom').toBeLessThanOrEqual(1);
  expect(slots.bottom.height, 'the pagination bar has a height').toBeGreaterThan(0);

  if (!panel) {
    expect(Math.abs(gridArea.width - wrapper.width), 'grid area: the wrapper width').toBeLessThanOrEqual(1);

    return;
  }

  expect(Math.abs(slots.end.height - wrapper.height), 'end slot: height').toBeLessThanOrEqual(1);

  if (rtl) {
    expect(Math.abs(slots.end.left - wrapper.left), 'end slot: at the left edge').toBeLessThanOrEqual(1);
    expect(Math.abs(slots.end.right - gridArea.left), 'end slot: touches the grid area').toBeLessThanOrEqual(1);
    expect(Math.abs(gridArea.right - wrapper.right), 'grid area: at the right edge').toBeLessThanOrEqual(1);
  } else {
    expect(Math.abs(slots.end.right - wrapper.right), 'end slot: at the right edge').toBeLessThanOrEqual(1);
    expect(Math.abs(slots.end.left - gridArea.right), 'end slot: touches the grid area').toBeLessThanOrEqual(1);
    expect(Math.abs(gridArea.left - wrapper.left), 'grid area: at the left edge').toBeLessThanOrEqual(1);
  }
}

test.describe('Pivot view in the grid area, with filled layout slots', { tag: THEMES_TAG }, () => {
  let pivot: PivotPage;

  /**
   * Opens the fixture with the pagination bar and registers the test bar and the test panel.
   */
  async function openWithSlots(options: PivotPageOptions = {}): Promise<void> {
    await pivot.goto({ pagination: true, ...options });
    // The plugin mounts its fields UI in a slot by default; `pivot-fields-ui.spec.ts` covers the layout
    // with it. This spec computes with the sizes of its own elements, so the fields UI goes.
    await pivot.removeFieldsUi();
    await pivot.addSlotElement('top', 'bar', BAR_HEIGHT);
    await pivot.addSlotElement('end', 'panel', PANEL_WIDTH);
    // Core sizes the table for a new side panel in a scheduled pass.
    await expect.poll(async() => (await pivot.geometry()).gridArea.width).toBeLessThan(SHELL_WIDTH);
  }

  test.beforeEach(({ page, theme, bundle }) => {
    pivot = new PivotPage(page, theme, bundle);
  });

  test('fills the table area exactly and leaves the top, end, and bottom slots in place', async() => {
    await openWithSlots();

    const source = await pivot.geometry();

    expect(source.sourceVisible).toBe(true);
    expect(source.pivotVisible).toBe(false);
    expectSlotsFrameGridArea(source);

    await pivot.showPivot();

    const shown = await pivot.geometry();

    expectViewFillsGridArea(shown);
    expectSlotsFrameGridArea(shown);
    expect(shown.wrapper.width).toBe(SHELL_WIDTH);
    expect(shown.wrapper.height).toBe(GRID_HEIGHT);
    expect(shown.slotElements.bar.height).toBe(BAR_HEIGHT);
    expect(shown.slotElements.panel.width).toBe(PANEL_WIDTH);
    expect(shown.gridArea.width).toBe(SHELL_WIDTH - PANEL_WIDTH);
    await expect(pivot.slotElement('bar')).toBeVisible();
    await expect(pivot.slotElement('panel')).toBeVisible();
    await expect(pivot.slot('bottom').locator('.ht-pagination')).toBeVisible();
    // The view shows pivot rows, not the 600 source rows.
    expect((await pivot.getPivotData()).length).toBeGreaterThan(0);
    expect((await pivot.getPivotData()).length).toBeLessThan(600);
  });

  test('fills the table area when the view is shown at start (`enabled`)', async() => {
    await openWithSlots({ enabled: true });

    await expect(pivot.pivotView).toBeVisible();
    await expect(async() => {
      const geometry = await pivot.geometry();

      expectViewFillsGridArea(geometry);
      expectSlotsFrameGridArea(geometry);
      expect(geometry.wrapper.height).toBe(GRID_HEIGHT);
    }).toPass();
  });

  test('keeps the slot elements mounted and at the same boxes when switching source and pivot', async() => {
    await openWithSlots();
    // A mark on the nodes themselves: a node that was unmounted and built again would lose it.
    await pivot.slotElement('bar').evaluate((element) => { (element as HTMLElement).dataset.mark = 'kept'; });
    await pivot.slotElement('panel').evaluate((element) => { (element as HTMLElement).dataset.mark = 'kept'; });

    const source = await pivot.geometry();

    await pivot.showPivot();

    const shown = await pivot.geometry();

    expect(shown.slots).toEqual(source.slots);
    expect(shown.slotElements).toEqual(source.slotElements);
    expect(shown.gridArea).toEqual(source.gridArea);
    expect(shown.wrapper).toEqual(source.wrapper);

    await pivot.showSource();

    const back = await pivot.geometry();

    expect(back.sourceVisible).toBe(true);
    expect(back.slots).toEqual(source.slots);
    expect(back.slotElements).toEqual(source.slotElements);
    expectSameBox(back.sourceRoot, source.sourceRoot, 'the source table');
    await expect(pivot.slotElement('bar')).toHaveAttribute('data-mark', 'kept');
    await expect(pivot.slotElement('panel')).toHaveAttribute('data-mark', 'kept');
    expect(await pivot.isPivotOn()).toBe(false);
  });

  test('keeps the view filled and the slots in step when the container changes width', async() => {
    await openWithSlots();
    await pivot.showPivot();

    for (const width of [700, 1100]) {
      await pivot.resizeContainer(width);
      await expect(async() => {
        const geometry = await pivot.geometry();

        expect(geometry.wrapper.width).toBe(width);
        expect(geometry.gridArea.width).toBe(width - PANEL_WIDTH);
        expectViewFillsGridArea(geometry);
        // The top and bottom slots follow the grid area although the hidden source table never renders.
        expectSlotsFrameGridArea(geometry);
      }).toPass();
    }

    // The source table comes back at the new width, with the slots still around it.
    await pivot.showSource();
    await expect(async() => {
      const geometry = await pivot.geometry();

      expectSlotsFrameGridArea(geometry);
      expectSameBox(geometry.sourceRoot, geometry.gridArea, 'the source table');
    }).toPass();
  });

  test('keeps the view filled when a CSS-sized container changes width and height', async() => {
    await openWithSlots({ sizing: 'css' });
    await pivot.showPivot();
    await pivot.resizeContainer(760, 360);

    await expect(async() => {
      const geometry = await pivot.geometry();

      expect(geometry.wrapper.width).toBe(760);
      expect(geometry.wrapper.height).toBe(360);
      expectViewFillsGridArea(geometry);
      expectSlotsFrameGridArea(geometry);
    }).toPass();
  });

  test('keeps the view filled when the `height` and `width` options change', async() => {
    await openWithSlots();
    await pivot.showPivot();
    await pivot.updateSettings({ height: 320 });

    await expect(async() => {
      const geometry = await pivot.geometry();

      expect(geometry.wrapper.height).toBe(320);
      expectViewFillsGridArea(geometry);
      expectSlotsFrameGridArea(geometry);
    }).toPass();

    // A `width` option includes the side panel: the grid area is what the panel leaves.
    await pivot.updateSettings({ width: 800 });

    await expect(async() => {
      const geometry = await pivot.geometry();

      expect(geometry.gridArea.width).toBe(800 - PANEL_WIDTH);
      expectViewFillsGridArea(geometry);
    }).toPass();
  });

  test('sizes the nested grid again when the end panel collapses in place, goes, and comes back', async() => {
    await openWithSlots();
    await pivot.showPivot();

    // A sidebar that collapses to a rail keeps its element and changes its width.
    await pivot.resizeSlotElement('panel', COLLAPSED_PANEL_WIDTH);
    await expect(async() => {
      const geometry = await pivot.geometry();

      expect(geometry.slotElements.panel.width).toBe(COLLAPSED_PANEL_WIDTH);
      expect(geometry.gridArea.width).toBe(SHELL_WIDTH - COLLAPSED_PANEL_WIDTH);
      expect(geometry.wrapper.height).toBe(GRID_HEIGHT);
      expectViewFillsGridArea(geometry);
      expectSlotsFrameGridArea(geometry);
    }).toPass();

    await pivot.removeSlotElement('end', 'panel');
    await expect(async() => {
      const geometry = await pivot.geometry();

      expect(geometry.gridArea.width).toBe(SHELL_WIDTH);
      expect(geometry.wrapper.height).toBe(GRID_HEIGHT);
      expectViewFillsGridArea(geometry);
      expectSlotsFrameGridArea(geometry, { panel: false });
    }).toPass();

    await pivot.addSlotElement('end', 'panel', PANEL_WIDTH);
    await expect(async() => {
      const geometry = await pivot.geometry();

      expect(geometry.gridArea.width).toBe(SHELL_WIDTH - PANEL_WIDTH);
      expect(geometry.wrapper.height).toBe(GRID_HEIGHT);
      expectViewFillsGridArea(geometry);
      expectSlotsFrameGridArea(geometry);
    }).toPass();
  });

  test('follows the end panel next to a grid with a `width` option', async() => {
    await openWithSlots({ enabled: true });
    await pivot.updateSettings({ width: 800 });
    await pivot.resizeSlotElement('panel', COLLAPSED_PANEL_WIDTH);

    // Core writes `calc(800px - 40px)` on the hidden source root; the nested grid takes the same box.
    await expect(async() => {
      const geometry = await pivot.geometry();

      expect(geometry.gridArea.width).toBe(800 - COLLAPSED_PANEL_WIDTH);
      expectViewFillsGridArea(geometry);
      // The grid with its panel is 800px wide inside the wider wrapper, so the panel is not at the
      // wrapper's edge: it touches the grid area, and the bars are as wide as the grid area.
      expect(Math.abs(geometry.slots.end.left - geometry.gridArea.right)).toBeLessThanOrEqual(1);
      expect(Math.abs(geometry.slots.top.width - geometry.gridArea.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(geometry.slots.bottom.width - geometry.gridArea.width)).toBeLessThanOrEqual(1);
    }).toPass();
  });

  test('gives the height of a bar that mounts, grows, and goes in the top slot back to the grid', async() => {
    await pivot.goto({ pagination: true, enabled: true });
    await pivot.removeFieldsUi();
    await expect(pivot.pivotView).toBeVisible();

    const heights = async() => {
      const geometry = await pivot.geometry();

      return { wrapper: geometry.wrapper.height, top: geometry.slots.top.height, geometry };
    };

    // A toolbar that mounts while the view is shown.
    await pivot.addSlotElement('top', 'bar', BAR_HEIGHT);
    await expect(async() => {
      const { wrapper, top, geometry } = await heights();

      expect(top).toBe(BAR_HEIGHT);
      expect(wrapper).toBe(GRID_HEIGHT);
      expectViewFillsGridArea(geometry);
      expectSlotsFrameGridArea(geometry, { panel: false });
    }).toPass();

    // Its chips wrap onto a second line.
    await pivot.resizeSlotElement('bar', 90);
    await expect(async() => {
      const { wrapper, top, geometry } = await heights();

      expect(top).toBe(90);
      expect(wrapper).toBe(GRID_HEIGHT);
      expectViewFillsGridArea(geometry);
    }).toPass();

    await pivot.removeSlotElement('top', 'bar');
    await expect(async() => {
      const { wrapper, top, geometry } = await heights();

      expect(top).toBe(0);
      expect(wrapper).toBe(GRID_HEIGHT);
      expectViewFillsGridArea(geometry);
    }).toPass();
  });

  test('puts the end slot on the left in a right-to-left grid', async() => {
    await openWithSlots({ rtl: true });
    await pivot.showPivot();

    const shown = await pivot.geometry();

    expectViewFillsGridArea(shown);
    expectSlotsFrameGridArea(shown, { rtl: true });
    expect(shown.slotElements.panel.left).toBe(shown.wrapper.left);
    expect(shown.gridArea.left).toBe(shown.wrapper.left + PANEL_WIDTH);

    await pivot.resizeSlotElement('panel', COLLAPSED_PANEL_WIDTH);
    await expect(async() => {
      const geometry = await pivot.geometry();

      expect(geometry.gridArea.left).toBe(geometry.wrapper.left + COLLAPSED_PANEL_WIDTH);
      expectViewFillsGridArea(geometry);
      expectSlotsFrameGridArea(geometry, { rtl: true });
    }).toPass();
  });

  test('shows the empty message over the grid area for an empty layout', async() => {
    await openWithSlots({ layout: 'empty', enabled: true });

    await expect(pivot.emptyMessage).toBeVisible();
    await expect(async() => {
      const geometry = await pivot.geometry();

      expectSameBox(geometry.replacement, geometry.gridArea, 'the replacement element');
      expectSlotsFrameGridArea(geometry);
    }).toPass();
  });
});

/**
 * The overlays of the source grid (the Notification, Dialog, and Loading plugins) sit in the overlays layer
 * of the root wrapper and size themselves from the table. The pivot view hides the table, so each case
 * compares the overlay's box in the pivot view with the grid area and the fields UI around it.
 */
test.describe('Overlays of the source grid over the pivot view', { tag: THEMES_TAG }, () => {
  let pivot: PivotPage;

  /**
   * Asserts two boxes do not share any area.
   */
  function expectApart(first: PivotBox, second: PivotBox, what: string): void {
    const apart = first.right <= second.left + 1 || second.right <= first.left + 1 ||
      first.bottom <= second.top + 1 || second.bottom <= first.top + 1;

    expect(apart, `${what}: ${JSON.stringify(first)} against ${JSON.stringify(second)}`).toBe(true);
  }

  /**
   * Shows a toast that stays, and returns the boxes of the layer, the toast, the grid area, and the
   * fields UI. Toasts shown before are closed first.
   */
  async function showToast(page: Page): Promise<Record<'host' | 'toast' | 'gridArea' | 'fieldsUi', PivotBox>> {
    await page.evaluate(() => {
      const notification = (window as unknown as PivotOverlayWindow).hot.getPlugin('notification');

      notification.hideAll();
      notification.showMessage({ message: 'Saved', duration: 0 });
    });
    await expect(pivot.toasts).toHaveCount(1);

    return {
      host: await pivot.boxOf(pivot.wrapper.locator('.ht-notification')),
      toast: await pivot.boxOf(pivot.toasts),
      gridArea: (await pivot.geometry()).gridArea,
      fieldsUi: await pivot.boxOf(pivot.fieldsUi),
    };
  }

  /**
   * Asserts the toast layer is the grid area and the toast is clear of the fields UI.
   */
  async function expectToastOverGridArea(page: Page): Promise<void> {
    const { host, toast, gridArea, fieldsUi } = await showToast(page);

    expectSameBox(host, gridArea, 'the toast layer');
    expectApart(toast, fieldsUi, 'the toast and the fields UI');
    expect(toast.left).toBeGreaterThanOrEqual(gridArea.left);
    expect(toast.right).toBeLessThanOrEqual(gridArea.right);
  }

  test.beforeEach(({ page, theme, bundle }) => {
    pivot = new PivotPage(page, theme, bundle);
  });

  ([
    { fieldsUi: 'sidebar', rtl: false },
    { fieldsUi: 'sidebar', rtl: true },
    { fieldsUi: 'toolbar', rtl: false },
  ] as const).forEach(({ fieldsUi, rtl }) => {
    test(`a toast stays over the grid area beside the ${fieldsUi}${rtl ? ' (RTL)' : ''}`, async({ page }) => {
      // The view is shown from the start, so the toast layer was never fitted to the source table.
      await pivot.goto({ fieldsUi, rtl, enabled: true, notification: true });
      await expectToastOverGridArea(page);

      // The container resizes while the table is hidden.
      await pivot.resizeContainer(760);
      await expect(() => expectToastOverGridArea(page)).toPass();

      await pivot.showSource();
      await expect(() => expectToastOverGridArea(page)).toPass();
      await pivot.resizeContainer(1000);
      await expect(() => expectToastOverGridArea(page)).toPass();
      await pivot.showPivot();
      await expect(() => expectToastOverGridArea(page)).toPass();
    });
  });

  (['sidebar', 'toolbar'] as const).forEach((fieldsUi) => {
    test(`a dialog and the loading screen cover the wrapper in both views, with the ${fieldsUi}`, async({ page }) => {
      await pivot.goto({ fieldsUi, dialog: true });
      await pivot.updateSettings({ loading: true });

      const dialog = pivot.wrapper.locator('.ht-dialog');
      /**
       * Shows a dialog, then the loading screen, and asserts each covers the root wrapper.
       */
      const expectOverlaysCoverWrapper = async(view: string) => {
        await page.evaluate(() => (window as unknown as PivotOverlayWindow).hot.getPlugin('dialog').show({ content: 'Hi' }));
        await expect(dialog).toBeVisible();
        await expect(async() => {
          expectSameBox(await pivot.boxOf(dialog), (await pivot.geometry()).wrapper, `${view}: the dialog`);
        }).toPass();
        await page.evaluate(() => (window as unknown as PivotOverlayWindow).hot.getPlugin('dialog').hide());
        await expect(dialog).toBeHidden();

        await page.evaluate(() => (window as unknown as PivotOverlayWindow).hot.getPlugin('loading').show());
        await expect(pivot.wrapper.locator('.ht-dialog.ht-loading')).toBeVisible();
        await expect(async() => {
          expectSameBox(await pivot.boxOf(dialog), (await pivot.geometry()).wrapper, `${view}: the loading screen`);
        }).toPass();
        await page.evaluate(() => (window as unknown as PivotOverlayWindow).hot.getPlugin('loading').hide());
        await expect(dialog).toBeHidden();
      };

      await expectOverlaysCoverWrapper('source');
      await pivot.showPivot();
      await expectOverlaysCoverWrapper('pivot');
      // The container resizes while the table is hidden.
      await pivot.resizeContainer(760);
      await expectOverlaysCoverWrapper('pivot, narrower');
      await pivot.showSource();
      await expectOverlaysCoverWrapper('source, narrower');
    });
  });
});

test.describe('Pivot view and the theme of the source grid', { tag: THEMES_TAG }, () => {
  let pivot: PivotPage;

  test.beforeEach(({ page, theme, bundle }) => {
    pivot = new PivotPage(page, theme, bundle);
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`follows the ${colorScheme} scheme of a theme class`, async() => {
      await pivot.goto({ colorScheme });

      const source = await pivot.themeState();

      await pivot.showPivot();

      const shown = await pivot.themeState();

      expect(shown.nestedThemeName).toBe(source.hostThemeName);
      expect(shown.nestedColorScheme).toBe(source.hostColorScheme);
      expect(shown.nestedBackground).toBe(source.hostBackground);
      expect(shown.nestedRowHeight).toBe(source.hostRowHeight);
    });
  }

  test('follows the `colorScheme` and `density` options, at start and after a change', async() => {
    await pivot.goto({ engine: true, colorScheme: 'dark', density: 'compact' });

    const darkCompact = await pivot.themeState();

    await pivot.showPivot();

    const shown = await pivot.themeState();

    expect(shown.nestedBackground).toBe(darkCompact.hostBackground);
    expect(shown.nestedRowHeight).toBe(darkCompact.hostRowHeight);
    expect(shown.nestedDefaultRowHeight).toBe(darkCompact.hostDefaultRowHeight);

    // While the view is shown: the source table is hidden, so its look is read after `showSource()`.
    await pivot.updateSettings({ colorScheme: 'light', density: 'comfortable' });

    const changed = await pivot.themeState();

    expect(changed.hostDefaultRowHeight).toBeGreaterThan(darkCompact.hostDefaultRowHeight);
    expect(changed.nestedDefaultRowHeight).toBe(changed.hostDefaultRowHeight);
    expect(changed.nestedRowHeight).toBe(changed.hostDefaultRowHeight);
    expect(changed.nestedBackground).not.toBe(shown.nestedBackground);

    await pivot.showSource();

    const lightComfortable = await pivot.themeState();

    expect(lightComfortable.hostBackground).toBe(changed.nestedBackground);
    expect(lightComfortable.hostRowHeight).toBe(changed.nestedRowHeight);

    // While the source is shown: the nested grid is hidden and takes the change on the next show.
    await pivot.updateSettings({ colorScheme: 'dark', density: 'compact' });
    await pivot.showPivot();

    const again = await pivot.themeState();

    expect(again.nestedBackground).toBe(shown.nestedBackground);
    expect(again.nestedRowHeight).toBe(shown.nestedRowHeight);
  });
});
