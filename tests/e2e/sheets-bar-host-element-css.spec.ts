import { test, expect, THEMES_TAG } from '../fixtures/test';
import { SheetsBarPage } from '../fixtures/pages/SheetsBarPage';

/**
 * The sheets bar's tabs, rename field and all-sheets menu keep their size under host element rules.
 *
 * A host page's bare `span {}` and `input {}` rules (specificity (0,0,1)) reach every span and
 * input the bar renders. The rename field and the menu's name and check-mark spans must declare
 * the box properties such a rule could set, so the bar and the menu render at the size they have
 * on a page without the rule.
 */
const HOSTILE_HOST_CSS = `
  span { padding: 12px; line-height: 40px; border: 2px solid red; margin: 6px; }
  input { height: 40px; min-height: 40px; padding: 10px; margin: 6px; border: 2px solid red; }
`;

test.describe('Sheets bar under host element rules', { tag: THEMES_TAG }, () => {
  test('the rename field keeps its height under host `input` and `span` rules', async({ page, theme, bundle }) => {
    const bar = new SheetsBarPage(page, theme, bundle);

    await bar.goto();

    const clean = await bar.renameGeometry(0);

    await page.keyboard.press('Escape');
    await expect(bar.renameInput).toHaveCount(0);

    await bar.addHostStyles(HOSTILE_HOST_CSS);

    const hostile = await bar.renameGeometry(0);

    expect(hostile).toEqual(clean);
  });

  // The tab's own height is not read: the bar's icon buttons are not guarded yet, so the host rule
  // makes the bar taller, and the tab, a stretched flex item, follows the bar. Its label, padding,
  // border and margin show what the rule did to the tab itself.
  test('the tabs keep their box and text under a host `button` rule', async({ page, theme, bundle }) => {
    const bar = new SheetsBarPage(page, theme, bundle);
    const readTabs = () => page.evaluate(() => Array.from(document.querySelectorAll('.ht-sheets-bar__tab'))
      .map((tab) => {
        const style = getComputedStyle(tab);

        return {
          tag: tab.tagName,
          width: tab.getBoundingClientRect().width,
          labelHeight: tab.querySelector('.ht-sheets-bar__tab-label')!.getBoundingClientRect().height,
          padding: style.padding,
          border: style.borderWidth,
          margin: style.margin,
          boxSizing: style.boxSizing,
          font: style.font,
          letterSpacing: style.letterSpacing,
          textTransform: style.textTransform,
          borderRadius: style.borderRadius,
          boxShadow: style.boxShadow,
          opacity: style.opacity,
          textDecoration: style.textDecorationLine,
          verticalAlign: style.verticalAlign,
        };
      }));

    await bar.goto();

    const clean = await readTabs();

    expect(clean.length).toBeGreaterThan(1);
    expect(clean.every(tab => tab.tag === 'BUTTON')).toBe(true);

    await bar.addHostStyles(`
      button {
        padding: 14px; margin: 8px; border: 3px solid red; height: 50px; box-sizing: border-box;
        font: italic 20px serif; letter-spacing: 3px; text-transform: uppercase;
        border-radius: 12px; box-shadow: 0 0 0 4px red; min-width: 200px;
        opacity: 0.5; text-decoration: underline; vertical-align: middle;
      }
    `);

    expect(await readTabs()).toEqual(clean);
  });

  // A short host height leaves the bar as tall as its tabs, so the tab's height is its own here.
  test('the tabs keep their height under a host `button { height }` rule', async({ page, theme, bundle }) => {
    const bar = new SheetsBarPage(page, theme, bundle);
    const readHeights = () => page.evaluate(() => Array.from(document.querySelectorAll('.ht-sheets-bar__tab'))
      .map(tab => tab.getBoundingClientRect().height));

    await bar.goto();

    const clean = await readHeights();

    expect(clean.length).toBeGreaterThan(1);

    await bar.addHostStyles('button { height: 10px; }');

    expect(await readHeights()).toEqual(clean);
  });

  test('the all-sheets menu keeps its row heights under a host `span` rule', async({ page, theme, bundle }) => {
    const bar = new SheetsBarPage(page, theme, bundle);

    await bar.goto();

    const clean = await bar.allSheetsMenuGeometry();

    expect(clean.rows.length).toBeGreaterThan(1);

    await page.keyboard.press('Escape');
    await expect(bar.allSheetsMenu).toHaveCount(0);

    await bar.addHostStyles(HOSTILE_HOST_CSS);

    const hostile = await bar.allSheetsMenuGeometry();

    expect(hostile).toEqual(clean);
  });
});
