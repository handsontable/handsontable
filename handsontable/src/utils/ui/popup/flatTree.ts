import { isShadowRoot } from '../../../helpers/dom/element';

/**
 * Gets the parent of a node in the flat tree, the tree the browser lays out: a node shown in a slot goes on
 * to its slot, a shadow root goes on to its host, and any other node to its parent. Only a slot of an open
 * shadow root is found: `assignedSlot` is `null` for a slot in a closed one, so a node shown there goes on
 * to its parent, as `Node#contains()` would.
 *
 * @param {Node} node The node to read the parent of.
 * @returns {Node|null} The parent, or `null` past the document.
 */
export function getFlatTreeParent(node: Node): Node | null {
  if (isShadowRoot(node)) {
    return node.host;
  }

  return (node as Element).assignedSlot ?? node.parentNode;
}

/**
 * Checks whether an element lays a node out inside its own box: whether it is the node, or one of the node's
 * ancestors in the flat tree. Unlike `Node#contains()` it reaches across shadow roots both ways: a scroller in
 * a component's shadow root holds a grid shown in the component's slot, and a scroller in the document holds a
 * grid inside a shadow root under it.
 *
 * @param {Node} ancestor The element that may hold the node.
 * @param {Node} node The node.
 * @returns {boolean}
 */
export function containsInFlatTree(ancestor: Node, node: Node): boolean {
  let current: Node | null = node;

  while (current) {
    if (current === ancestor) {
      return true;
    }

    current = getFlatTreeParent(current);
  }

  return false;
}
