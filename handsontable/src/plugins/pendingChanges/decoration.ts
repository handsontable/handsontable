import { addClass, getCellContentRoot, hasClass, isHTMLElement, removeAttribute } from '../../helpers/dom/element';
import { LINE_CLAMP_WRAPPER_CLASS_NAME } from '../../renderers/baseRenderer/textTruncation';
import { addCellDescriptionPart, CELL_DESCRIPTION_RANK } from '../../utils/cellDescription/cellDescription';

/**
 * The class of a cell that holds a pending value.
 */
export const PENDING_CELL_CLASS_NAME = 'htPendingCell';

/**
 * The class of the bar at the inline start of a changed cell, drawn as a border so it stays visible in
 * forced-colors mode.
 */
export const MARKER_CLASS_NAME = 'htPendingMarker';

/**
 * The class of the `<del>` that shows the committed value, crossed out, before the new one.
 */
export const PREVIOUS_CLASS_NAME = 'htPendingPrevious';

/**
 * The class of the visually hidden text that tells assistive technology the committed value.
 */
export const PREVIOUS_MESSAGE_CLASS_NAME = 'htPendingPreviousMessage';

/**
 * The renderers that write the value as one text node, into the cell's content root or its line clamp
 * wrapper, and empty it on their next paint. Only their cells show the old value: other renderers build
 * their own DOM (a checkbox, a dropdown arrow, chips), must not show it (`password`), or would need the
 * old markup parsed (`html`).
 */
export const TEXT_LIKE_RENDERER_TYPES: ReadonlySet<string> = new Set([
  'text', 'numeric', 'date', 'time', 'intl-date', 'intl-time', 'intl-datetime',
]);

/**
 * Marks a decorated cell element, so the decoration can be taken off a recycled element.
 */
const DECORATION_ATTRIBUTE = 'data-ht-pending';

/**
 * Selects every decorated cell element.
 */
export const DECORATED_CELL_SELECTOR = `td[${DECORATION_ATTRIBUTE}]`;

/**
 * Selects every element the decoration adds. A descendant selector, not the cell's children: a row with an
 * exact height moves every child of the cell into its clip wrapper after the paint, and the `<del>` sits in
 * the content root or the line clamp wrapper from the start.
 */
const ELEMENTS_SELECTOR = [MARKER_CLASS_NAME, PREVIOUS_CLASS_NAME, PREVIOUS_MESSAGE_CLASS_NAME]
  .map(className => `.${className}`)
  .join(', ');

/**
 * What to draw on a changed cell.
 */
export interface PendingCellDecoration {
  /**
   * The translated "unsaved change" phrase, for the cell's description.
   */
  description: string;
  /**
   * The committed value as the cell's renderer formats it, or `null` to show no old value.
   */
  previousText: string | null;
  /**
   * The translated "changed from <value>" phrase.
   */
  previousMessage: string;
  /**
   * Whether the grid writes ARIA attributes (`ariaTags`).
   */
  ariaTags: boolean;
}

/**
 * Creates one of the decoration's elements. The text goes in through `textContent`, never as markup.
 *
 * @param {Document} rootDocument The cell's document.
 * @param {string} tagName The element's tag.
 * @param {string} className The element's class.
 * @param {string} text The element's text.
 * @returns {HTMLElement}
 */
function createElement(rootDocument: Document, tagName: string, className: string, text: string): HTMLElement {
  const element = rootDocument.createElement(tagName);

  element.className = className;

  if (text !== '') {
    element.textContent = text;
  }

  return element;
}

/**
 * Returns the element the renderer wrote the value into: the line clamp wrapper, or the cell's content
 * root (the clip wrapper of a cell with an exact row height, or the cell itself).
 *
 * @param {HTMLTableCellElement} TD The cell element.
 * @returns {HTMLElement}
 */
function findValueHost(TD: HTMLTableCellElement): HTMLElement {
  const root = getCellContentRoot(TD);

  for (let child = root.firstElementChild; child; child = child.nextElementSibling) {
    if (isHTMLElement(child) && hasClass(child, LINE_CLAMP_WRAPPER_CLASS_NAME)) {
      return child;
    }
  }

  return root;
}

/**
 * Decorates a cell element that holds a pending value: the class, the marker, the description part,
 * and, when `previousText` is a non-empty string, the old value crossed out and its hidden message.
 *
 * The old value is a `<del>` of its own, holding only that text and placed before the value's text node,
 * so the stylesheet can cut it with an ellipsis (`display: inline-block`, `max-width`, `overflow: hidden`,
 * `white-space: nowrap`) and the new value stays whole, also with `wordWrap`.
 *
 * @param {HTMLTableCellElement} TD The cell element.
 * @param {object} decoration What to draw.
 */
export function decoratePendingCell(TD: HTMLTableCellElement, decoration: PendingCellDecoration): void {
  const rootDocument = TD.ownerDocument;
  // Found before the marker goes in: the clip wrapper counts as the content root only while it is the
  // cell's one child.
  const host = decoration.previousText ? findValueHost(TD) : null;
  const marker = createElement(rootDocument, 'span', MARKER_CLASS_NAME, '');

  marker.setAttribute('aria-hidden', 'true');
  addClass(TD, PENDING_CELL_CLASS_NAME);
  TD.setAttribute(DECORATION_ATTRIBUTE, '');
  TD.appendChild(marker);

  if (host && decoration.previousText) {
    const previous = createElement(rootDocument, 'del', PREVIOUS_CLASS_NAME, decoration.previousText);

    // The hidden message says it in words; read from the `<del>` too, the old value would be heard twice,
    // and some readers announce the `<del>` itself as "deletion".
    previous.setAttribute('aria-hidden', 'true');
    host.insertBefore(previous, host.firstChild);
    // The leading space keeps the message apart from the value: a screen reader that reads the cell as one
    // run of text (VoiceOver with WebKit) joined the two into one word (see `asyncValues/decoration.ts`).
    TD.appendChild(createElement(
      rootDocument, 'span', PREVIOUS_MESSAGE_CLASS_NAME, ` ${decoration.previousMessage}`,
    ));
  }

  if (decoration.ariaTags) {
    addCellDescriptionPart(TD, CELL_DESCRIPTION_RANK.PENDING_CHANGE, decoration.description);
  }
}

/**
 * Takes the decoration's elements off a cell element, if it carries them. Walkontable resets the class
 * and the description reference before each paint; a text-like renderer drops the elements on its next
 * paint, but a recycled element may now belong to another renderer. A cell that was never decorated
 * costs one attribute check.
 *
 * @param {HTMLTableCellElement} TD The cell element.
 */
export function undecoratePendingCell(TD: HTMLTableCellElement): void {
  if (!TD.hasAttribute(DECORATION_ATTRIBUTE)) {
    return;
  }

  removeAttribute(TD, [DECORATION_ATTRIBUTE]);
  TD.querySelectorAll(ELEMENTS_SELECTOR).forEach(element => element.remove());
}
