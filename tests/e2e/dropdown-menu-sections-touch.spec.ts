import { devices } from '@playwright/test';
import { test, expect, THEMES_TAG } from '../fixtures/test';
import { DropdownMenuSectionsPage } from '../fixtures/pages/DropdownMenuSectionsPage';

/**
 * On a touch device a column menu taller than the viewport is capped to it and scrolls in itself. With sections
 * the whole popup is capped, not only the menu grid's holder: capping the holder alone would count the sections
 * as the menu's frame, leave them below the fold and give nothing to scroll them into view. The spec runs as an
 * iPhone held sideways, because a desktop browser keeps the window scroll (`menu-viewport-cap.spec.ts`).
 */
test.use({ ...devices['iPhone 13'], browserName: 'chromium' });

// Shorter than the column menu with its section on every theme, so the popup cannot fit whole.
// The fixture has no viewport meta tag, so its layout viewport is about 1.16 times the device height here.
const SHORT_VIEWPORT = { width: 844, height: 120 };

// Sub-pixel rounding of a box that touches the viewport edge.
const EDGE_TOLERANCE_PX = 0.5;

test.describe('column menu sections on a touch device', { tag: THEMES_TAG }, () => {
  let grid: DropdownMenuSectionsPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new DropdownMenuSectionsPage(page, theme, bundle);
  });

  test('caps the whole popup to a short viewport and scrolls the section into reach', async({ page }) => {
    await grid.goto();
    await page.setViewportSize(SHORT_VIEWPORT);
    await grid.openWithTap(1);

    const fit = await grid.popupFit();

    expect(fit.scrollHeight, 'the popup is taller than the viewport, so it is capped and scrolls in itself')
      .toBeGreaterThan(fit.viewportHeight);
    expect(fit.clientHeight).toBeLessThan(fit.scrollHeight);
    expect(fit.overflowY).toBe('auto');
    expect(fit.top).toBeGreaterThanOrEqual(-EDGE_TOLERANCE_PX);
    expect(fit.bottom).toBeLessThanOrEqual(fit.viewportHeight + EDGE_TOLERANCE_PX);

    await grid.noteField.tap();
    await page.keyboard.type('tapped');
    await grid.saveButton.tap();

    await expect(grid.popup).toBeHidden();
    expect(await grid.sectionLog()).toEqual(['save 1 tapped', 'cleanup 1']);
  });

  test('Tab scrolls a control below the fold of a capped popup into view', async({ page }) => {
    await grid.goto();
    await page.setViewportSize(SHORT_VIEWPORT);
    await grid.openWithTap(1);

    await expect(grid.noteField, 'the section starts below the fold of the capped popup').not.toBeInViewport();

    await page.keyboard.press('Tab');

    await expect(grid.noteField).toBeFocused();
    await expect(grid.noteField).toBeInViewport({ ratio: 1 });

    await page.keyboard.press('Tab');

    await expect(grid.saveButton).toBeFocused();
    await expect(grid.saveButton).toBeInViewport({ ratio: 1 });
  });

  test('leaves a popup that fits uncapped', async() => {
    await grid.goto();
    await grid.openWithTap(1);

    const fit = await grid.popupFit();

    expect(fit.bottom).toBeLessThanOrEqual(fit.viewportHeight + EDGE_TOLERANCE_PX);
    expect(fit.scrollHeight).toBe(fit.clientHeight);
  });
});
