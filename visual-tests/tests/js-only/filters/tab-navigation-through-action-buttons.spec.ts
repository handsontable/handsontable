import { visualTest, expect, JS_VARIANTS } from '../../../src/test-runner';
import { helpers } from '../../../src/helpers';
import { selectCell } from '../../../src/page-helpers';

/**
 * The focus ring on the filter's action controls, and the menu highlight: the "Select all" link, the
 * "OK" button, the "Cancel" button, and – Shift+Tab back before the first control – the menu itself,
 * focused again with the item it opened on highlighted. That is its first item, "Insert column left",
 * which the demo's `columns` setting disables: a disabled item is reachable by the keyboard since 20.0, so
 * the frame shows a highlighted disabled item. It shows how a restored highlight looks, not that the
 * restore picked the right item; `tests/e2e/filters-menu-focus-order.spec.ts` asserts the restore (#10603)
 * on a non-first item, and the order hop by hop. The "Select none" link shares the
 * "Select all" link's `:focus` rule, so it would repeat a ring already shown.
 * The bare `classic` pass stays in the declaration: it is the delivery-path parity check
 * `visual-tests/AGENTS.md` (Tiers) describes, and the `Visual stability` night renders this family on
 * `classic` and one theme. Owned by DEV-3106.
 */
visualTest(__filename, {
  themes: JS_VARIANTS,
  browsers: ['chromium'],
  wrappers: [],
}, async({ tablePage }) => {
  // Every capture waits for the focus state it photographs, so a wrong state fails the test instead of
  // becoming the golden. The in-menu locators hang off one root, so a wrong root fails their focus
  // checks rather than matching an element of another menu.
  const menu = tablePage.locator(helpers.selectors.dropdownMenu);
  const highlightedItem = menu.locator('.ht-menu__item[data-ht-active]');
  const cell = await selectCell(0, 2);

  await cell.click();
  await tablePage.keyboard.press('Alt+Shift+ArrowDown'); // open the dropdown menu
  await expect(highlightedItem).toHaveText('Insert column left');
  await tablePage.keyboard.press('Tab'); // the condition select
  await tablePage.keyboard.press('Tab'); // the search input
  await tablePage.keyboard.press('Tab');
  await expect(menu.locator('.htUISelectAll button')).toBeFocused();

  // the "Select all" link focused
  await tablePage.screenshot({ path: helpers.screenshotPath() });

  await tablePage.keyboard.press('Tab'); // the "Select none" link
  await tablePage.keyboard.press('Tab'); // the list of values, one stop
  await tablePage.keyboard.press('Tab');
  await expect(menu.locator('.htUIButtonOK button')).toBeFocused();

  // the "OK" button focused
  await tablePage.screenshot({ path: helpers.screenshotPath() });

  await tablePage.keyboard.press('Tab');
  await expect(menu.locator('.htUIButtonCancel button')).toBeFocused();

  // the "Cancel" button focused
  await tablePage.screenshot({ path: helpers.screenshotPath() });

  // A Tab past "Cancel" leaves the menu, so the way back to the items is Shift+Tab before the first
  // control: "OK", the list of values, "Select none", "Select all", the search input, the condition select,
  // then the menu. A missing or extra stop fails here.
  await tablePage.keyboard.press('Shift+Tab');
  await tablePage.keyboard.press('Shift+Tab');
  await tablePage.keyboard.press('Shift+Tab');
  await tablePage.keyboard.press('Shift+Tab');
  await tablePage.keyboard.press('Shift+Tab');
  await tablePage.keyboard.press('Shift+Tab');
  await tablePage.keyboard.press('Shift+Tab');

  await expect(highlightedItem).toHaveText('Insert column left');
  await expect(menu.getByRole('menuitem', { name: 'Insert column left', exact: true })).toBeFocused();

  // the menu focused again, with the item it opened on highlighted
  await tablePage.screenshot({ path: helpers.screenshotPath() });
});
