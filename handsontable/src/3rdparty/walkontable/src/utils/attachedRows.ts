import { isSafari } from '../../../../helpers/browser';

const ROW_TAG = 'TR';
const attachedRows = new WeakSet<Node>();

/**
 * Records that a renderer put a node into a table: a row that entered a table section, or a
 * cell that entered a row. The record is kept for the row (for a cell, its row), because a relation that
 * names an element by id (`aria-owns`) is resolved by WebKit when the attribute is written, and an
 * element that left its place and came back is no longer the one the relation was resolved to. The
 * accessibility pass takes the record (`takeAttached`) and writes the relation of that grid row again.
 *
 * Only WebKit needs the record (`isSafari()` is true for every WebKit engine): Chromium resolves the ids of
 * a list again when a listed element enters the document, and Firefox builds a row from the row's own
 * children. Elsewhere nothing is recorded, so a scroll step that rotates the rows writes no list.
 *
 * It is a set of elements, written where the renderers insert a node, so a draw that inserts nothing
 * records nothing.
 *
 * @param {Node} node The node that was inserted.
 * @param {Node | null} parent The node it was inserted into.
 * @returns {Node} The inserted node.
 */
export function noteAttached<T extends Node>(node: T, parent: Node | null = node.parentNode): T {
  if (!isSafari()) {
    return node;
  }

  if (node.nodeName === ROW_TAG) {
    attachedRows.add(node);

  } else if (parent !== null && parent.nodeName === ROW_TAG) {
    attachedRows.add(parent);
  }

  return node;
}

/**
 * Records every row inside an element that was moved in the document with its rows: an overlay clone put
 * into its rail or taken out of it. The rows left their place and came back with it, as a row that was
 * inserted itself does. It walks the element's rows, so call it only where a move happens.
 *
 * @param {Element} ancestor The element that was moved.
 */
export function noteAttachedRows(ancestor: Element): void {
  if (isSafari()) {
    ancestor.querySelectorAll('tr').forEach(row => attachedRows.add(row));
  }
}

/**
 * Tells whether a row, or a cell of it, was put into a table since the record was last taken, and drops
 * the record.
 *
 * @param {Node} row The row element.
 * @returns {boolean}
 */
export function takeAttached(row: Node): boolean {
  return attachedRows.delete(row);
}
