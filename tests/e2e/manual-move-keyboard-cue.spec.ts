import type { Locator } from '@playwright/test';
import { test, expect, THEMES_TAG } from '../fixtures/test';
import { ManualMoveKeyboardPage } from '../fixtures/pages/ManualMoveKeyboardPage';
import { composite, contrastRatio, NON_TEXT_RATIO } from '../lib/contrast.mjs';

/**
 * Reads the contrast of a header's outline against the fill it is drawn on, or 0 when no outline is drawn. A theme
 * color can be translucent, so the fill is every background from the header up to the first opaque one, blended.
 *
 * @param {Locator} header The header cell.
 * @returns {Promise<number>}
 */
async function outlineContrast(header: Locator): Promise<number> {
  const { outline, layers } = await header.evaluate((element) => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const toRgba = (color: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);

      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;

      return [r, g, b, a / 255];
    };
    const style = getComputedStyle(element);
    const fills: number[][] = [];

    for (let node: Element | null = element; node; node = node.parentElement) {
      const fill = toRgba(getComputedStyle(node).backgroundColor);

      fills.unshift(fill);

      if (fill[3] === 1) {
        break;
      }
    }

    return { outline: style.outlineStyle === 'none' ? null : toRgba(style.outlineColor), layers: fills };
  });

  if (outline === null) {
    return 0;
  }

  const fill = layers.reduce((below, layer) => composite(layer, below), [255, 255, 255]);

  return contrastRatio(composite(outline, fill), fill);
}

/**
 * The visible cue of a keyboard move: while `Ctrl`/`Cmd`+`Alt`+`G` holds the move, the headers of the columns or
 * rows the arrow keys move carry an outline in the color of the header's text. The theme decides that color, so every theme runs it.
 */
test.describe('the keyboard move shows which headers it moves', { tag: THEMES_TAG }, () => {
  let grid: ManualMoveKeyboardPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new ManualMoveKeyboardPage(page, theme, bundle);
    await grid.goto();
  });

  test('outlines the header of the moving column until the move ends', async({ page }) => {
    await grid.cell(1, 1).click();
    await expect(grid.columnHeader(1)).toHaveCSS('outline-style', 'none');

    await page.keyboard.press('ControlOrMeta+Alt+g');
    await expect(grid.columnHeader(1)).toHaveCSS('outline-style', 'solid');
    await expect(grid.columnHeader(1)).toHaveCSS('outline-width', '2px');
    // the other headers stay as they were
    await expect(grid.columnHeader(2)).toHaveCSS('outline-style', 'none');

    await page.keyboard.press('ArrowRight');
    await expect(grid.columnHeader(2)).toHaveCSS('outline-style', 'solid');
    await expect(grid.columnHeader(1)).toHaveCSS('outline-style', 'none');

    await page.keyboard.press('Enter');
    await expect(grid.columnHeader(2)).toHaveCSS('outline-style', 'none');
  });

  test('outlines the header of the moving row until the move ends', async({ page }) => {
    await grid.rowHeader(2).click();
    await page.keyboard.press('ControlOrMeta+Alt+g');
    await expect(grid.rowHeader(2)).toHaveCSS('outline-style', 'solid');

    await page.keyboard.press('Escape');
    await expect(grid.rowHeader(2)).toHaveCSS('outline-style', 'none');
  });

  (['light', 'dark'] as const).forEach((scheme) => {
    test(`draws an outline that stands out from the header (${scheme})`, async({ page }) => {
      await grid.goto(scheme);

      // the header of a column with a selected cell, and of a selected column or row, have different fills
      await grid.cell(1, 1).click();
      await page.keyboard.press('ControlOrMeta+Alt+g');
      expect(await outlineContrast(grid.columnHeader(1))).toBeGreaterThanOrEqual(NON_TEXT_RATIO);
      await page.keyboard.press('Escape');

      await grid.columnHeaderLabel(2).click();
      await page.keyboard.press('ControlOrMeta+Alt+g');
      expect(await outlineContrast(grid.columnHeader(2))).toBeGreaterThanOrEqual(NON_TEXT_RATIO);
      await page.keyboard.press('Escape');

      await grid.rowHeader(2).click();
      await page.keyboard.press('ControlOrMeta+Alt+g');
      expect(await outlineContrast(grid.rowHeader(2))).toBeGreaterThanOrEqual(NON_TEXT_RATIO);
    });
  });
});
