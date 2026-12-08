import Handsontable from '../../../../base';
import { registerAllModules } from '../../../../registry';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';
import { generateSales } from '../../engine/__tests__/fixtures';
import type { HotInstance } from '../../../../core/types';
import type { Pivot } from '../../pivot';
import type { PivotController } from '../../controller/controller';

registerAllModules();

/**
 * A mounted source grid with the Pivot plugin, as the plugin tests use it.
 */
export interface MountedPivot {
  raw: HotInstance;
  plugin: Pivot;
  controller: PivotController;
  container: HTMLElement;
  data: ReturnType<typeof generateSales>['data'];
}

/**
 * Builds a source grid over the deterministic sales data (200 rows, seed 1) with the Pivot plugin
 * enabled: `region` in rows and the sum of `revenue` in values, the pivot view hidden.
 *
 * @param {object} [extra] Settings merged over the defaults (a `pivot` key replaces the default layout).
 * @param {HTMLElement} [parent] The element the grid container is appended to.
 * @param {{ rows: number, seed: number }} [dataset] The size and the seed of the generated data.
 * @returns {MountedPivot}
 */
export function mountPivot(
  extra: Record<string, unknown> = {},
  parent: HTMLElement = document.body,
  dataset: { rows: number; seed: number } = { rows: 200, seed: 1 },
): MountedPivot {
  const container = document.createElement('div');

  parent.appendChild(container);

  const { data, columns, fields } = generateSales(dataset);
  const raw = new Handsontable(container, {
    data,
    columns,
    colHeaders: true,
    filters: true,
    licenseKey: TEST_LICENSE_KEY,
    injectCoreCss: false,
    pivot: { fields, rows: ['region'], values: [{ field: 'revenue', aggregation: 'sum' }] },
    ...extra,
  } as never) as unknown as HotInstance;
  const plugin = raw.getPlugin('pivot') as unknown as Pivot;

  return { raw, plugin, controller: plugin.getController(), container, data };
}

/**
 * Removes every element a fresh mount left in the body. A grid shared by a `describe` lives in a
 * `data-shared` host and stays until its `afterAll`.
 */
export function removeFreshMounts(): void {
  document.body.querySelectorAll(':scope > :not([data-shared])').forEach(element => element.remove());
}
