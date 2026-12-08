/**
 * The attribute of a popup that holds the keyboard while it is open: a popup with a focus layer.
 * The popup has a focus scope of its own, so the grid's scope must not count it as part of the
 * grid, and the focus catchers stand down while the focus is inside it.
 *
 * @type {string}
 */
export const FOCUS_LAYER_ATTRIBUTE = 'data-ht-focus-layer';

/**
 * Matches an element that manages its own focus over the grid: a popup with a focus layer, or a
 * menu of the menu library (`htMenu`), which still builds its own container. The focus manager asks
 * with it; nothing else should.
 *
 * @type {string}
 */
export const FOCUS_OWNER_SELECTOR = `.htMenu, [${FOCUS_LAYER_ATTRIBUTE}]`;

/**
 * Tells whether an element sits inside a focus owner that itself sits inside a container: a popup
 * with a focus layer rendered in the grid's own element, as the editor lists are. Such a popup has a
 * focus scope of its own, so the scope of the container around it must not claim its elements.
 *
 * @param {HTMLElement} container The container of the outer scope.
 * @param {HTMLElement} target The element to place.
 * @returns {boolean}
 */
export function isInsideFocusOwnerOf(container: HTMLElement, target: HTMLElement): boolean {
  const owner = target.closest<HTMLElement>(FOCUS_OWNER_SELECTOR);

  return owner !== null && owner !== container && container.contains(owner);
}

/**
 * The attribute of a hover popup that opens next to another hover popup of the same cell (the
 * ValidationMessages popup stacked under a Comments editor). A pointer over such an element does not
 * count as leaving the other popup, so moving between the two hides neither.
 *
 * @type {string}
 */
export const HOVER_BRIDGE_ATTRIBUTE = 'data-ht-hover-bridge';

/**
 * Tells whether an element sits inside a hover bridge popup (`HOVER_BRIDGE_ATTRIBUTE`).
 *
 * @param {Element} target The element to check.
 * @returns {boolean}
 */
export function isInsideHoverBridge(target: Element): boolean {
  return typeof target.closest === 'function' && target.closest(`[${HOVER_BRIDGE_ATTRIBUTE}]`) !== null;
}
