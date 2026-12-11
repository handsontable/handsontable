import { test, expect, THEMES_TAG } from '../fixtures/test';
import type { Locator } from '@playwright/test';
import { PaginationPagerPage, type PagerButton } from '../fixtures/pages/PaginationPagerPage';
import { SheetsBarPage } from '../fixtures/pages/SheetsBarPage';

/**
 * The four pager buttons and the four sheets bar buttons are built with the shared button control of the
 * UI layer (`createButton()`, a ghost icon-only button). Each keeps the class names it had and the look its
 * bar gives it: the box of its icon, padding and border (not the ghost button's fixed square), the large icon
 * button radius, the bar's disabled and hover colors, and the accent border on focus with no outline.
 */
const SHARED_CLASSES = ['ht-button', 'ht-button--ghost', 'ht-button--icon-only'];

/**
 * The pager fixture builds its RTL grid with the ar-AR language pack, so the names follow the direction.
 */
const PAGER_BUTTONS: Array<{ name: PagerButton, label: { ltr: string, rtl: string } }> = [
  { name: 'first', label: { ltr: 'Go to first page', rtl: 'الانتقال إلى الصفحة الأولى' } },
  { name: 'prev', label: { ltr: 'Go to previous page', rtl: 'الانتقال إلى الصفحة السابقة' } },
  { name: 'next', label: { ltr: 'Go to next page', rtl: 'الانتقال إلى الصفحة التالية' } },
  { name: 'last', label: { ltr: 'Go to last page', rtl: 'الانتقال إلى الصفحة الأخيرة' } },
];

interface ButtonMetrics {
  width: number;
  height: number;
  expectedWidth: number;
  expectedHeight: number;
  radius: string;
  largeRadius: string;
  padding: string;
  largePadding: string;
}

/**
 * Reads a button's box and the box its icon, padding and border give it, with the 24px floor of the hit-area
 * token, plus its radius and padding against the large icon button tokens.
 *
 * @param {Locator} button The button.
 * @returns {Promise<ButtonMetrics>}
 */
async function readMetrics(button: Locator): Promise<ButtonMetrics> {
  return button.evaluate((element) => {
    const style = getComputedStyle(element);
    const icon = element.querySelector('.ht-icon')!.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    const resolve = (property: string, token: string): string => {
      const probe = element.ownerDocument.createElement('div');

      probe.style.setProperty(property, `var(${token})`);
      element.parentElement!.appendChild(probe);

      const value = getComputedStyle(probe).getPropertyValue(property);

      probe.remove();

      return value;
    };
    const px = (value: string) => parseFloat(value) || 0;
    const floor = px(resolve('min-width', '--ht-icon-button-hit-area-size'));
    const inline = px(style.paddingLeft) + px(style.paddingRight)
      + px(style.borderLeftWidth) + px(style.borderRightWidth);
    const block = px(style.paddingTop) + px(style.paddingBottom)
      + px(style.borderTopWidth) + px(style.borderBottomWidth);

    return {
      width: box.width,
      height: box.height,
      expectedWidth: Math.max(icon.width + inline, floor),
      expectedHeight: Math.max(icon.height + block, floor),
      radius: style.borderTopLeftRadius,
      largeRadius: resolve('border-top-left-radius', '--ht-icon-button-large-border-radius'),
      padding: style.paddingTop,
      largePadding: resolve('padding-top', '--ht-icon-button-large-padding'),
    };
  });
}

/**
 * Asserts the look a bar gives its buttons.
 *
 * @param {Locator} button The button.
 * @param {string} name What to call the button in a failure message.
 */
async function expectBarButtonBox(button: Locator, name: string) {
  const metrics = await readMetrics(button);

  expect(metrics.width, `${name} width`).toBeCloseTo(metrics.expectedWidth, 1);
  expect(metrics.height, `${name} height`).toBeCloseTo(metrics.expectedHeight, 1);
  expect(metrics.radius, `${name} radius`).toBe(metrics.largeRadius);
  expect(metrics.padding, `${name} padding`).toBe(metrics.largePadding);
  await expect(button, `${name} has a 1px border`).toHaveCSS('border-top-width', '1px');
}

/**
 * Asserts the focus look a bar gives its buttons: the border takes the focus color, with no outline.
 *
 * @param {Locator} button The focused button.
 * @param {string} name What to call the button in a failure message.
 */
async function expectBarFocusLook(button: Locator, name: string) {
  const focus = await button.evaluate((element) => {
    const probe = element.ownerDocument.createElement('div');

    probe.style.setProperty('color', 'var(--ht-pagination-button-focus-border-color)');
    element.parentElement!.appendChild(probe);

    const focusColor = getComputedStyle(probe).color;

    probe.remove();

    return { focusColor, border: getComputedStyle(element).borderTopColor };
  });

  await expect(button, `${name} draws no outline on focus`).toHaveCSS('outline-style', 'none');
  expect(focus.border, `${name} border on focus`).toBe(focus.focusColor);
}

/**
 * Asserts the colors a bar gives a button in one state: the text, fill and border come from the
 * `--ht-pagination-button-<state>-*` tokens, not from the ghost button's own state rules.
 *
 * @param {Locator} button The button, in the state.
 * @param {'disabled' | 'hover'} state The state.
 * @param {string} name What to call the button in a failure message.
 */
async function expectStateColors(button: Locator, state: 'disabled' | 'hover', name: string) {
  const colors = await button.evaluate((element, stateName) => {
    const resolve = (token: string): string => {
      const probe = element.ownerDocument.createElement('div');

      probe.style.setProperty('color', `var(${token})`);
      element.parentElement!.appendChild(probe);

      const value = getComputedStyle(probe).color;

      probe.remove();

      return value;
    };
    const style = getComputedStyle(element);

    return {
      actual: { color: style.color, background: style.backgroundColor, border: style.borderTopColor },
      expected: {
        color: resolve(`--ht-pagination-button-${stateName}-foreground-color`),
        background: resolve(`--ht-pagination-button-${stateName}-background-color`),
        border: resolve(`--ht-pagination-button-${stateName}-border-color`),
      },
    };
  }, state);

  expect(colors.actual, `${name} colors when ${state}`).toEqual(colors.expected);
}

/**
 * Asserts the shared classes and the class names the button had before.
 *
 * @param {Locator} button The button.
 * @param {string[]} legacy The class names the button keeps.
 */
async function expectClasses(button: Locator, legacy: string[]) {
  for (const className of [...SHARED_CLASSES, ...legacy]) {
    await expect(button).toHaveClass(new RegExp(`(^|\\s)${className}(\\s|$)`));
  }

  await expect(button).toHaveAttribute('type', 'button');
}

test.describe('pager and sheets bar icon buttons on the shared button control', { tag: THEMES_TAG }, () => {
  for (const dir of ['ltr', 'rtl'] as const) {
    test(`the pager buttons keep their classes, names, look and keyboard, ${dir}`, async({ page, theme, bundle }) => {
      const pagerPage = new PaginationPagerPage(page, theme, bundle);

      await pagerPage.goto({ dir });

      // On the first page, first and previous are disabled and drawn in the disabled colors.
      for (const name of ['first', 'prev'] as PagerButton[]) {
        const button = pagerPage.button(name);

        await expect(button).toBeDisabled();
        await expect(button).toHaveClass(/(^|\s)ht-page-navigation-section__button--disabled(\s|$)/);
        await expectStateColors(button, 'disabled', `the ${name} button`);
      }

      await pagerPage.button('next').hover();
      await expectStateColors(pagerPage.button('next'), 'hover', 'the next button');
      await page.mouse.move(0, 0);

      await pagerPage.go('next', 2);

      for (const { name, label } of PAGER_BUTTONS) {
        const button = pagerPage.button(name);

        await expectClasses(button, ['ht-page-navigation-section__button', `ht-page-${name}`]);
        await expect(pagerPage.pager.getByRole('button', { name: label[dir], exact: true })).toHaveCount(1);
        await expectBarButtonBox(button, `the ${name} button`);
      }

      // The Tab order is the DOM order, around the page label.
      await pagerPage.button('first').focus();

      for (const name of ['prev', 'next', 'last'] as PagerButton[]) {
        await page.keyboard.press('Tab');
        await expect(pagerPage.button(name)).toBeFocused();
      }

      await expectBarFocusLook(pagerPage.button('last'), 'the last button');

      // Enter and Space each move one page.
      await pagerPage.button('first').focus();
      await page.keyboard.press('Enter');
      await expect.poll(async() => (await pagerPage.paginationData()).currentPage).toBe(1);

      await pagerPage.button('next').focus();
      await page.keyboard.press('Enter');
      await expect.poll(async() => (await pagerPage.paginationData()).currentPage).toBe(2);
      await page.keyboard.press('Space');
      await expect.poll(async() => (await pagerPage.paginationData()).currentPage).toBe(3);
    });

    test(`the sheets bar buttons keep their classes, names, look and keyboard, ${dir}`, async({
      page, theme, bundle,
    }) => {
      const sheetsBar = new SheetsBarPage(page, theme, bundle);

      await sheetsBar.goto({ rtl: dir === 'rtl' });
      // Enough sheets to overflow the strip, so the paging arrows show.
      await page.evaluate(() => {
        const plugin = (window as never as { hot: any }).hot.getPlugin('sheetsBar');

        for (let i = 0; i < 10; i += 1) {
          plugin.addSheet(`Extra ${i}`);
        }
      });
      await expect(sheetsBar.pageNext).toBeVisible();

      const buttons: Array<[Locator, string, string]> = [
        [sheetsBar.addButton, 'ht-sheets-bar__add', 'Add sheet'],
        [sheetsBar.allButton, 'ht-sheets-bar__all', 'All sheets'],
        [sheetsBar.pagePrev, 'ht-sheets-bar__page-prev', 'Scroll sheets backward'],
        [sheetsBar.pageNext, 'ht-sheets-bar__page-next', 'Scroll sheets forward'],
      ];

      for (const [button, className, label] of buttons) {
        await expectClasses(button, ['ht-sheets-bar__button', className]);
        await expect(sheetsBar.bar.getByRole('button', { name: label, exact: true })).toHaveCount(1);
        await expectBarButtonBox(button, `the ${label} button`);
      }

      await expect(sheetsBar.allButton).toHaveAttribute('aria-haspopup', 'menu');

      // The strip starts at its first tab, so scrolling backward is disabled.
      await expect(sheetsBar.pagePrev).toHaveClass(/(^|\s)ht-sheets-bar__button--disabled(\s|$)/);
      await expectStateColors(sheetsBar.pagePrev, 'disabled', 'the Scroll sheets backward button');

      await sheetsBar.addButton.hover();
      await expectStateColors(sheetsBar.addButton, 'hover', 'the Add sheet button');
      await page.mouse.move(0, 0);

      await sheetsBar.addButton.focus();
      await page.keyboard.press('Tab');
      await expect(sheetsBar.allButton).toBeFocused();
      await expectBarFocusLook(sheetsBar.allButton, 'the All sheets button');

      // Enter on the add button adds one sheet.
      const countSheets = () => page.evaluate(
        () => (window as never as { hot: any }).hot.getPlugin('sheetsBar').getSheets().length,
      );
      const before = await countSheets();

      await sheetsBar.addButton.focus();
      await page.keyboard.press('Enter');
      await expect.poll(countSheets).toBe(before + 1);

      // Space on the all-sheets button opens its menu.
      await sheetsBar.allButton.focus();
      await page.keyboard.press('Space');
      await expect(sheetsBar.allSheetsMenu).toBeVisible();
      await expect(sheetsBar.allButton).toHaveAttribute('aria-expanded', 'true');
    });
  }

  test('a host rule on a 19.0 class name sizes the buttons, and the documented selector restores a focus outline', async({
    page, theme, bundle,
  }) => {
    const pagerPage = new PaginationPagerPage(page, theme, bundle);

    await pagerPage.goto({ dir: 'ltr' });
    await pagerPage.go('next', 2);
    await page.addStyleTag({
      content: `
        .ht-page-next { width: 32px; height: 32px; }
        .handsontable .ht-button.ht-button--ghost.ht-button--icon-only:focus-visible {
          outline: 3px solid rgb(255, 0, 0) !important;
        }
      `,
    });

    const next = pagerPage.button('next');
    const box = await next.boundingBox();

    expect(box?.width, 'a width on the 19.0 class name applies').toBe(32);
    expect(box?.height, 'a height on the 19.0 class name applies').toBe(32);

    await pagerPage.button('prev').focus();
    await page.keyboard.press('Tab');
    await expect(next).toBeFocused();
    await expect(next).toHaveCSS('outline-style', 'solid');
    await expect(next).toHaveCSS('outline-color', 'rgb(255, 0, 0)');

    const sheetsBar = new SheetsBarPage(page, theme, bundle);

    await sheetsBar.goto({ rtl: false });
    await page.addStyleTag({
      content: `
        .ht-sheets-bar__add { width: 32px; }
        .handsontable .ht-button.ht-button--ghost.ht-button--icon-only:focus-visible {
          outline: 3px solid rgb(255, 0, 0) !important;
        }
      `,
    });

    expect((await sheetsBar.addButton.boundingBox())?.width, 'a width on the 19.0 class name applies').toBe(32);

    await sheetsBar.allButton.focus();
    await page.keyboard.press('Shift+Tab');
    await expect(sheetsBar.addButton).toBeFocused();
    await expect(sheetsBar.addButton).toHaveCSS('outline-style', 'solid');
    await expect(sheetsBar.addButton).toHaveCSS('outline-color', 'rgb(255, 0, 0)');
  });
});
