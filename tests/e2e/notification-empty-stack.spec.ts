import { test, expect, THEMES_TAG } from '../fixtures/test';
import { NotificationStatesPage } from '../fixtures/pages/NotificationStatesPage';

/**
 * A stack of the Notification plugin stays in the overlays layer after its last toast is gone. It keeps
 * its padding (a 20 px square in its corner of the grid) and takes pointer events for its toasts, so an
 * empty one took the presses meant for the grid under it. The spec presses that square with a real
 * pointer and asserts what the press reached.
 *
 * The press is aimed at a box read from the DOM, so the spec declares the theme axis.
 */
test.describe('Notification: an empty stack', { tag: THEMES_TAG }, () => {
  test('lets a press through to the grid under it', async({ page, theme, bundle }) => {
    const states = new NotificationStatesPage(page, theme, bundle);

    // The fixture opens with one toast in the corner.
    await states.goto('top-start', 'ltr');

    const stack = page.locator('.ht-notification__stack--top-start');

    await expect(stack.locator('.ht-notification__toast')).not.toHaveCount(0);
    await page.evaluate(() => (window as unknown as { hot: { getPlugin(key: string): { hideAll(): void } } })
      .hot.getPlugin('notification').hideAll());
    await expect(stack.locator('.ht-notification__toast')).toHaveCount(0);

    // The precondition: the emptied stack is still there, with a box a press can land in.
    const box = await stack.boundingBox();

    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(0);
    expect(box!.height).toBeGreaterThan(0);

    await page.evaluate(() => {
      document.addEventListener('mousedown', (event) => {
        const target = event.target as Element;

        (window as unknown as { htPressed: string }).htPressed =
          target.closest('.ht-notification') ? 'notification' : target.tagName;
      }, { capture: true, once: true });
    });
    await page.mouse.click(box!.x + (box!.width / 2), box!.y + (box!.height / 2));

    // The press reached a header or a cell of the grid, which selected something.
    expect(await page.evaluate(() => (window as unknown as { htPressed: string }).htPressed)).toMatch(/^(TH|TD|DIV|SPAN)$/);
    await expect.poll(() => states.selected()).toBeDefined();
  });
});
