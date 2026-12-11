import type { HotInstance } from '../core/types';

/**
 * Returns the element that stands for the grid's tree in the accessibility tree: the element that
 * carries the grid's role, its row and column counts, its accessible name, and the Tab entry from above.
 *
 * For a root instance it is the wrapper of the tables inside the root element, not the root element. A
 * `treegrid` may own only rows, and the root element also holds the editors: with the role on the root,
 * WebKit dropped an editor's field from the tree, so a screen reader was silent in it.
 *
 * A nested instance (a menu, an editor's list) has no wrapper, so this is its root element. Its owner
 * writes its own role there (`menu`, `listbox`, `grid`), and a nested instance opens no editor of its own.
 *
 * @param {Handsontable} hot The Handsontable instance.
 * @returns {HTMLElement}
 */
export function getGridTreeElement(hot: HotInstance): HTMLElement {
  return hot.rootTablesElement;
}
