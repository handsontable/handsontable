import { test, expect, THEMES_TAG } from '../fixtures/test';
import {
  LAYOUTS,
  PopupPlacementPage,
  type Observation,
} from '../fixtures/pages/PopupPlacementPage';
import { DropdownMenuPositionPage } from '../fixtures/pages/DropdownMenuPositionPage';

/**
 * Where the column menu opens when its header button has no room below it: above the button, with a gap of
 * about 4px between the menu's bottom edge and the button's top edge, so the menu never covers the button and a
 * press on the button still reaches it. Checked in both directions and with a grid whose direction differs from
 * the page's, for the menu opened by the button and by Shift+Alt+ArrowDown.
 *
 * The window is scrolled to put the button 20px above the viewport's bottom edge; `PopupPlacementPage` reads
 * the menu, the button (`reads.trigger`) and the icon the menu is anchored at in one evaluation.
 */

// The gap between the menu and the button's top edge: 4px, half a pixel either way on the classic theme, whose
// button sits half a pixel off the pixel grid.
const GAP = { min: 3, max: 5 };

/**
 * Asserts the menu opened above its button, clear of it, and inside the viewport, and that the button's
 * center is not covered.
 *
 * @param {import('@playwright/test').Page} page The page.
 * @param {Observation} observation What the page object read.
 * @param {string} label The scenario, for the message.
 */
async function expectAboveTheButton(page: import('@playwright/test').Page, observation: Observation,
  label: string): Promise<void> {
  const { rect } = observation.result;
  const { trigger } = observation.reads;

  expect(trigger, `${label}: the button was read`).toBeDefined();

  const gap = trigger!.top - (rect.top + rect.height);

  expect(observation.result.relation.block, `${label}: no room below, so the menu opens above`).toBe('above');
  expect(gap, `${label}: the gap between the menu and the button's top edge`).toBeGreaterThanOrEqual(GAP.min);
  expect(gap, `${label}: the gap between the menu and the button's top edge`).toBeLessThanOrEqual(GAP.max);
  expect(rect.top, `${label}: the menu starts inside the viewport`).toBeGreaterThanOrEqual(0);

  const hitsButton = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.changeType') !== null
    && document.elementFromPoint(x, y)?.closest('.htDropdownMenu') === null,
  [trigger!.left + trigger!.width / 2, trigger!.top + trigger!.height / 2] as const);

  expect(hitsButton, `${label}: a press on the button's center reaches the button`).toBe(true);
}

test.describe('the column menu opens above its button without covering it', { tag: THEMES_TAG }, () => {
  test('opened by the button', async({ page, theme, bundle }) => {
    test.setTimeout(60_000);

    const fixture = new PopupPlacementPage(page, theme, bundle);

    for (const layout of LAYOUTS) {
      const label = `doc ${layout.doc}, grid ${layout.grid}`;

      await fixture.goto(layout, 'cells');
      await expectAboveTheButton(page, await fixture.openAt('column-menu', 'bottom'), label);
      await fixture.close('column-menu');
    }
  });

  test('opened by Shift+Alt+ArrowDown', async({ page, theme, bundle }) => {
    test.setTimeout(60_000);

    const fixture = new PopupPlacementPage(page, theme, bundle);

    for (const layout of LAYOUTS) {
      const label = `doc ${layout.doc}, grid ${layout.grid}`;

      await fixture.goto(layout, 'cells');
      await expectAboveTheButton(page, await fixture.openColumnMenuWithKeyboardAt('bottom'), label);
      await fixture.close('column-menu');
    }
  });

  test('opens below the button when it fits there', async({ page, theme, bundle }) => {
    const fixture = new PopupPlacementPage(page, theme, bundle);

    for (const layout of LAYOUTS) {
      const label = `doc ${layout.doc}, grid ${layout.grid}`;

      await fixture.goto(layout, 'cells');

      const open = await fixture.openAt('column-menu', 'open');

      expect(open.result.relation.block, `${label}: room below`).toBe('below');
      await fixture.close('column-menu');
    }
  });
});

/**
 * The boxes a flipped menu of a header spanning two rows is checked against, read in one evaluation: the
 * menu, the header button, and the header cell that holds it.
 *
 * @param {import('@playwright/test').Page} page The page.
 * @returns {Promise<object>} The boxes and the viewport's height.
 */
async function readRowspannedBoxes(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const toBox = (element: Element | null | undefined) => {
      const { top, bottom, left, width, height } = element!.getBoundingClientRect();

      return { top, bottom, left, width, height };
    };
    const button = document.querySelector('.ht_clone_top th[rowspan="2"] .changeType');

    return {
      menu: toBox(document.querySelector('.htDropdownMenu')),
      button: toBox(button),
      header: toBox(button?.closest('th')),
      viewportHeight: document.documentElement.clientHeight,
    };
  });
}

test.describe('the column menu of a header spanning two rows opens above its button without covering it', {
  tag: THEMES_TAG,
}, () => {
  test('opened by Shift+Alt+ArrowDown', async({ page, theme, bundle }) => {
    const grid = new DropdownMenuPositionPage(page, theme, bundle);

    await grid.goto();
    await grid.buildGrid({
      data: [['A1', 'B1'], ['A2', 'B2'], ['A3', 'B3']],
      colHeaders: true,
      rowHeaders: true,
      dropdownMenu: true,
      nestedHeaders: [
        [{ label: 'A', rowspan: 2 }, 'B'],
        ['B2'],
      ],
    });
    await grid.openColumnMenuWithKeyboard(0, 0);

    const { menu: openBelow, button: unplacedButton } = await readRowspannedBoxes(page);

    await page.keyboard.press('Escape');
    await grid.columnMenu().expectClosed();
    await grid.selectCells(0, 0);
    await page.evaluate((padding) => {
      (document.querySelector('[data-testid="host-mount"]') as HTMLElement).style.paddingTop = `${padding}px`;
    }, Math.ceil(openBelow.height + 60 - unplacedButton.top));

    const placed = await readRowspannedBoxes(page);

    await page.setViewportSize({ width: 1280, height: Math.ceil(placed.header.bottom + 80) });
    await page.keyboard.press('Shift+Alt+ArrowDown');
    await grid.columnMenu().expectOpen();

    await expect(async() => {
      const { menu, button, header, viewportHeight } = await readRowspannedBoxes(page);
      const boxes = JSON.stringify({ menu, button, header, viewportHeight });

      expect(viewportHeight - header.bottom, `no room below: ${boxes}`).toBeLessThan(menu.height);
      expect(button.top - menu.bottom, `the gap above the button: ${boxes}`).toBeGreaterThanOrEqual(GAP.min);
      expect(button.top - menu.bottom, `the gap above the button: ${boxes}`).toBeLessThanOrEqual(GAP.max);
      expect(menu.top, `the menu starts inside the viewport: ${boxes}`).toBeGreaterThanOrEqual(0);
    }).toPass();
  });
});
