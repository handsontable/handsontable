import { visualTest, expect, JS_VARIANTS } from '../../../src/test-runner';
import { helpers } from '../../../src/helpers';

/**
 * Checks how the rows and columns of a PendingChanges session look with `removed: 'strike'`: an inserted row
 * and an inserted column in the pending background, with the bar at the inline start of the row's header and
 * along the top of the column's; a row marked for removal with its text struck through and the line across
 * every cell; and a changed cell beside them. The classes, the accessible descriptions, read-only, the
 * announcements, `getChanges()`, the header geometry and forced colors are asserted on every theme in
 * `tests/e2e/pending-changes-structure.spec.ts`; what only pixels show is how the background, the bars, the
 * struck text and the line compose with the headers and the grid lines. It renders on every js variant
 * because the pending and removed colors are theme tokens, and the themes differ in them: on `horizon` the
 * text of a marked row keeps the plain color today, which that spec parks as a FIXME, so its fix updates
 * this golden on purpose. Owned by DEV-4370.
 */
visualTest(__filename, {
  themes: JS_VARIANTS,
  browsers: ['chromium'],
  wrappers: [],
}, async({ goto, tablePage }) => {
  const url = helpers.setBaseUrl('/pending-changes-demo').setPageParams({ structure: '1' }).getFullUrl();

  // The params stay on the shared helper otherwise, and the next spec of this worker would open its page
  // with `structure=1`.
  helpers.setPageParams({});
  await goto(url);

  const master = tablePage.locator(helpers.selectors.mainTableBody);

  // One inserted row of five cells and six more cells of the inserted column (its other two are in the new
  // row and in the marked row, where the mark wins), one marked row of five cells with a line each, and one
  // changed cell.
  await expect(master.locator('td.htPendingRow')).toHaveCount(11);
  await expect(master.locator('td.htPendingRemoved')).toHaveCount(5);
  await expect(master.locator('td.htPendingRemoved .htPendingStrike')).toHaveCount(5);
  await expect(master.locator('td.htPendingCell')).toHaveCount(1);
  await expect(tablePage.locator('.ht_clone_inline_start th.htPendingRow .htPendingMarker')).toHaveCount(1);
  await expect(tablePage.locator('.ht_clone_top th.htPendingRow .htPendingMarkerColumn')).toHaveCount(1);
  await tablePage.screenshot({ path: helpers.screenshotPath() });
});
