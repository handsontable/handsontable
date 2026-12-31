import { visualTest, expect, JS_VARIANTS } from '../../../src/test-runner';
import { helpers } from '../../../src/helpers';

/**
 * Checks how changed cells look with `showPrevious`: the pending background and text color, the bar at
 * the inline start, and the old value struck through before the new one in text and numeric cells; a long
 * old value in a narrow currency column cut with an ellipsis; both values in an exact-height row, whose
 * clip wrapper cuts anything that does not fit; and a checkbox and a dropdown cell that show the
 * background and the bar only. The classes, the DOM of the box, the accessible name and description, the announcements, the
 * token values on every theme in light and dark, and forced colors are asserted in
 * `tests/e2e/pending-changes-decoration.spec.ts`; what only pixels show is how the colors, the bar and the
 * struck-through text compose. It renders on every js variant because the pending colors are theme tokens
 * that `horizon` defines its own way (a stronger background).
 * The colors are provisional (no designer sign-off, and some contrast ratios fail; see the plugin's
 * `AGENTS.md`, "Before release"), so a color change updates this golden on purpose. Owned by DEV-4370.
 */
visualTest(__filename, {
  themes: JS_VARIANTS,
  browsers: ['chromium'],
  wrappers: [],
}, async({ goto, tablePage }) => {
  await goto(helpers.setBaseUrl('/pending-changes-demo').getFullUrl());

  const master = tablePage.locator(helpers.selectors.mainTableBody);

  // Seven pending cells, five of them text-like with the old value shown. The numeric and dropdown
  // edits reach the pending layer after their async validators, so the counts are polled.
  await expect(master.locator('td.htPendingCell')).toHaveCount(7);
  await expect(master.locator('td.htPendingCell del.htPendingPrevious')).toHaveCount(5);
  await expect(master.locator('tr.htExactRow td.htPendingCell')).toHaveCount(2);
  await tablePage.screenshot({ path: helpers.screenshotPath() });
});
