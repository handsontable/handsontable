import { visualTest, expect, JS_VARIANTS } from '../../../src/test-runner';
import { helpers } from '../../../src/helpers';

/**
 * Checks how the impact of pending changes looks (`pendingChanges: { showImpact: true }`): a rise (`↑ $200.00`)
 * and a fall (`↓ $60.00`) after the new value of a computed currency cell, in the difference color, and a
 * computed text cell with its committed value crossed out before the new one, each with the dotted bar at its
 * inline start and no background, next to the changed cells. The classes, the accessible names and
 * descriptions, `getChanges().affected`, the narrow-column layout and forced colors are asserted on every theme
 * in `tests/e2e/pending-changes-impact.spec.ts`; what only pixels show is how the flex box, the difference and
 * the dotted bar compose with the value and the grid lines. It renders on every js variant because the
 * difference and the bar colors are theme tokens. Owned by DEV-4370.
 */
visualTest(__filename, {
  themes: JS_VARIANTS,
  browsers: ['chromium'],
  wrappers: [],
}, async({ goto, tablePage }) => {
  const url = helpers.setBaseUrl('/pending-changes-demo').setPageParams({ impact: '1' }).getFullUrl();

  // The params stay on the shared helper otherwise, and the next spec of this worker would open its page
  // with `impact=1`.
  helpers.setPageParams({});
  await goto(url);

  const master = tablePage.locator(helpers.selectors.mainTableBody);

  // Two changed cells (a quantity and a price), three affected cells: two order values and one status.
  await expect(master.locator('td.htPendingCell')).toHaveCount(2);
  await expect(master.locator('td.htPendingImpact')).toHaveCount(3);
  await expect(master.locator('.htPendingImpactDelta.htPendingImpactUp')).toHaveText('↑ $200.00');
  await expect(master.locator('.htPendingImpactDelta.htPendingImpactDown')).toHaveText('↓ $60.00');
  await expect(master.locator('td.htPendingImpact del.htPendingPrevious')).toHaveText('Standard');
  await tablePage.screenshot({ path: helpers.screenshotPath() });
});
