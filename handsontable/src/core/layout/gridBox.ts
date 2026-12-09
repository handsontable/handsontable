import { isRootInstance } from '../../utils/rootInstance';
import type { HotInstance } from '../types';

/**
 * Tells whether a grid replacement (`LayoutManager#showGridReplacement`) is shown in place of the
 * table. The table is then not laid out: its root element and its workspace measure zero.
 *
 * @param {HotInstance} hot The Handsontable instance.
 * @returns {boolean}
 */
export function isGridReplaced(hot: HotInstance): boolean {
  return isRootInstance(hot) && hot.getLayoutManager().getActiveGridReplacement() !== null;
}

/**
 * Returns the element whose box is the grid on screen: the root element of the table, or, while a
 * grid replacement is shown in place of the table, the grid area the replacement fills. An element
 * of the overlays layer that must stay over the grid and off the layout slots (the toasts of the
 * Notification plugin) fits itself to this element.
 *
 * @param {HotInstance} hot The Handsontable instance.
 * @returns {HTMLElement}
 */
export function getGridBoxElement(hot: HotInstance): HTMLElement {
  return isGridReplaced(hot) ? hot.rootGridElement : hot.rootElement;
}
