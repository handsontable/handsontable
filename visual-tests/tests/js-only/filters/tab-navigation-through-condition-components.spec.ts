import { visualTest, test, expect, JS_VARIANTS } from '../../../src/test-runner';
import { helpers } from '../../../src/helpers';
import { selectCell } from '../../../src/page-helpers';

test.beforeEach(async({ page }) => {
  await page.setViewportSize({ width: 1280, height: 980 });
});

/**
 * The focus ring on each kind of control the Tab order reaches in the filter's condition section: the
 * condition select, a condition's input (a native date input on this grid's date column, with "Is between" chosen, so both of its inputs are on
 * screen), the checked "And" radio, and the "Or" radio after an arrow key moved the focus and the check to
 * it, which leaves "And" unchecked and unfocused beside it. The radio group is one Tab stop, so the keyboard
 * never rests on an unchecked radio. The second input and the search input share the first input's `:focus` rule, and the second
 * select shares the first one's, so they would repeat a ring already shown.
 * `tests/e2e/filters-menu-focus-order.spec.ts` asserts the order hop by hop. The bare `classic` pass stays
 * in the declaration: it is the delivery-path parity check `visual-tests/AGENTS.md` (Tiers) describes,
 * and the `Visual stability` night renders this family on `classic` and one theme. Owned by DEV-3106.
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
  const conditionSelect = menu.getByRole('combobox', { name: 'Filter by condition', exact: true });
  const andRadio = menu.getByRole('radio', { name: 'And', exact: true });
  const orRadio = menu.getByRole('radio', { name: 'Or', exact: true });
  const cell = await selectCell(0, 2);

  await cell.click();
  await tablePage.keyboard.press('Alt+Shift+ArrowDown'); // open the dropdown menu
  await tablePage.keyboard.press('Tab');
  await expect(conditionSelect).toBeFocused();

  // the condition select focused
  await tablePage.screenshot({ path: helpers.screenshotPath() });

  await tablePage.keyboard.press('Enter'); // open the list of conditions

  // Walk to "Is between" by its label rather than by a count of presses, so a reorder of a date column's
  // conditions cannot make this capture photograph another condition. The order itself is asserted in
  // `handsontable/src/plugins/filters/__tests__/component/conditional.spec.js`.
  const conditions = tablePage.locator('.htFiltersConditionsMenu[data-ht-open]');
  const highlightedCondition = conditions.locator('[data-ht-active]');
  const highlight = async(label: string, pressesLeft: number): Promise<void> => {
    if ((await highlightedCondition.count()) === 1 && (await highlightedCondition.innerText()).trim() === label) {
      return;
    }

    if (pressesLeft === 0) {
      throw new Error(`ArrowDown never reached the ${JSON.stringify(label)} condition`);
    }

    await tablePage.keyboard.press('ArrowDown');
    await highlight(label, pressesLeft - 1);
  };

  await expect(conditions).toBeVisible();
  await highlight('Is between', 15);
  await expect(highlightedCondition).toHaveText('Is between');
  await tablePage.keyboard.press('Enter'); // choose it

  // Choosing a condition focuses its first input on a 10 ms timer
  // (handsontable/src/plugins/filters/component/condition.ts), so wait for the hand-off before
  // photographing it.
  const firstInput = menu.locator('.htFiltersMenuCondition').first()
    .getByPlaceholder('Value', { exact: true }).first();

  await expect(firstInput).toBeFocused();

  // the condition's first date input focused, with the second input beside it
  await tablePage.screenshot({ path: helpers.screenshotPath() });

  await tablePage.keyboard.press('Tab'); // the second input
  await tablePage.keyboard.press('Tab');
  await expect(andRadio).toBeFocused();
  await expect(andRadio).toBeChecked();

  // the checked "And" radio focused
  await tablePage.screenshot({ path: helpers.screenshotPath() });

  // The And/Or choice is one Tab stop, as a group of radio buttons is in the browser: an arrow key moves
  // the focus inside it, and the check with it.
  await tablePage.keyboard.press('ArrowRight');
  await expect(orRadio).toBeFocused();
  await expect(orRadio).toBeChecked();
  await expect(andRadio).not.toBeChecked();

  // the "Or" radio focused and checked, with "And" unchecked beside it
  await tablePage.screenshot({ path: helpers.screenshotPath() });
});
