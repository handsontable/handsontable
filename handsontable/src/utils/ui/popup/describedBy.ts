import { removeAttribute, setAttribute } from '../../../helpers/dom/element';
import { A11Y_DESCRIBED_BY } from '../../../helpers/a11y';

const DESCRIBED_BY_ATTRIBUTE = 'aria-describedby';

/**
 * Reads the tokens of an element's `aria-describedby`.
 *
 * @param {HTMLElement} element The element.
 * @returns {string[]}
 */
function readDescribedBy(element: HTMLElement): string[] {
  return (element.getAttribute(DESCRIBED_BY_ATTRIBUTE) ?? '').split(' ').filter(token => token !== '');
}

/**
 * Points an element at the hidden copy of a cell popup's text: the copy's id at the end of its
 * `aria-describedby`, keeping every other token. The cell popup controller writes the popups of a cell from the
 * lowest rank, so the copies follow the stack's order (the error, then the comment).
 *
 * @param {HTMLElement} element The element.
 * @param {string} id The id of the copy.
 */
export function linkPopupDescription(element: HTMLElement, id: string): void {
  const describedBy = readDescribedBy(element);

  if (describedBy[describedBy.length - 1] !== id) {
    setAttribute(element, [A11Y_DESCRIBED_BY([...describedBy.filter(token => token !== id), id].join(' '))]);
  }
}

/**
 * Removes an element's link to the hidden copy of a cell popup's text: the copy's id in `aria-describedby`,
 * keeping every other token.
 *
 * @param {HTMLElement} element The element.
 * @param {string} id The id of the copy.
 */
export function unlinkPopupDescription(element: HTMLElement, id: string): void {
  const describedBy = readDescribedBy(element);
  const otherDescriptions = describedBy.filter(token => token !== id);

  if (otherDescriptions.length === describedBy.length) {
    return;
  }

  if (otherDescriptions.length === 0) {
    removeAttribute(element, DESCRIBED_BY_ATTRIBUTE);
  } else {
    setAttribute(element, [A11Y_DESCRIBED_BY(otherDescriptions.join(' '))]);
  }
}

/**
 * Writes a cell popup's text into its hidden copy in the grid's root element, and returns the copy. The copy is
 * made the first time, and again when something took it out of the root. It always carries `hidden`, as the cell
 * description elements do: `aria-describedby` reads a hidden element, and a reader's browse mode never reaches it.
 * The copy lives in the root, not in the portal, because an id has to resolve in the tree the cell is in (a grid
 * inside a shadow root).
 *
 * @param {HTMLElement} rootElement The grid's root element.
 * @param {HTMLElement|null} copy The copy written before, or `null`.
 * @param {{ id: string, className: string, text: string }} content The copy's id, class name, and text.
 * @returns {HTMLElement}
 */
export function writePopupDescription(
  rootElement: HTMLElement,
  copy: HTMLElement | null,
  content: { id: string, className: string, text: string },
): HTMLElement {
  let element = copy;

  if (element === null || element.parentNode !== rootElement) {
    element = rootElement.ownerDocument.createElement('span');
    element.id = content.id;
    element.className = content.className;
    element.hidden = true;
    rootElement.appendChild(element);
  }

  if (element.textContent !== content.text) {
    element.textContent = content.text;
  }

  return element;
}
