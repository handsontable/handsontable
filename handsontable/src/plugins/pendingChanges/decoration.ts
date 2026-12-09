import {
  addClass,
  getCellContentRoot,
  hasClass,
  isHTMLElement,
  removeAttribute,
  removeClass,
} from '../../helpers/dom/element';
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
 * The class of every cell of a row or column inserted during the session, and of its header.
 */
export const PENDING_ROW_CLASS_NAME = 'htPendingRow';

/**
 * The class of every cell of a row or column marked for removal (`removed: 'strike'`), and of its header.
 */
export const PENDING_REMOVED_CLASS_NAME = 'htPendingRemoved';

/**
 * The class of the line drawn through a marked cell: a border, so forced-colors mode keeps it and an empty
 * cell shows it too.
 */
export const STRIKE_CLASS_NAME = 'htPendingStrike';

/**
 * The modifier of the marker of an inserted column: a bar along the block start, not the inline start.
 */
export const COLUMN_MARKER_CLASS_NAME = 'htPendingMarkerColumn';

/**
 * The class of the `<del>` that shows the committed value, crossed out, before the new one.
 */
export const PREVIOUS_CLASS_NAME = 'htPendingPrevious';

/**
 * The class of the flex box that holds the old value and the new one side by side, so the line
 * never breaks between them: with `wordWrap` the cell is `pre-wrap`, and the old value filled the first
 * line and pushed the new one to a second, which a row with an exact height clips.
 */
export const VALUE_CLASS_NAME = 'htPendingValue';

/**
 * The class of the flex item that holds the renderer's own nodes (the new value), moved, never copied.
 */
export const NEW_VALUE_CLASS_NAME = 'htPendingNew';

/**
 * The class of the visually hidden text that tells assistive technology the committed value.
 */
export const PREVIOUS_MESSAGE_CLASS_NAME = 'htPendingPreviousMessage';

/**
 * The class of a cell whose value follows from a pending change (`showImpact`): a formula cell that depends on a
 * changed cell, or a cell of a column whose `dependsOn` option names a changed cell's column.
 */
export const IMPACT_CELL_CLASS_NAME = 'htPendingImpact';

/**
 * The modifier of the marker on such a cell: a dotted bar, so it differs from a changed cell's without color.
 */
export const IMPACT_MARKER_CLASS_NAME = 'htPendingMarkerImpact';

/**
 * The class of the difference shown after the value of a numeric dependent.
 */
export const IMPACT_DELTA_CLASS_NAME = 'htPendingImpactDelta';

/**
 * The classes a difference carries by its direction. They carry no style of their own: an application can color
 * a rise and a fall with them.
 */
export const IMPACT_DIRECTION_CLASS_NAMES = { up: 'htPendingImpactUp', down: 'htPendingImpactDown' } as const;

/**
 * The class of the visually hidden text that tells assistive technology what changed in a dependent.
 */
export const IMPACT_MESSAGE_CLASS_NAME = 'htPendingImpactMessage';

/**
 * The arrow shown before a difference. A glyph, not a word: the hidden message says it in words.
 */
const DELTA_ARROWS = { up: '↑', down: '↓' } as const;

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
 * Selects every header the plugin decorated: the header of an inserted or marked row or column.
 */
export const DECORATED_HEADER_SELECTOR = `th[${DECORATION_ATTRIBUTE}]`;

/**
 * Selects every element the decoration adds. A descendant selector, not the cell's children: a row with an
 * exact height moves every child of the cell into its clip wrapper after the paint, and the `<del>` sits in
 * the content root or the line clamp wrapper from the start.
 */
const ELEMENTS_SELECTOR = [
  MARKER_CLASS_NAME, STRIKE_CLASS_NAME, PREVIOUS_CLASS_NAME, PREVIOUS_MESSAGE_CLASS_NAME, IMPACT_DELTA_CLASS_NAME,
  IMPACT_MESSAGE_CLASS_NAME,
]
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
 * Creates the marker: an empty element drawn as a bar, hidden from assistive technology.
 *
 * @param {Document} rootDocument The cell's document.
 * @param {boolean} isColumn `true` for the marker of an inserted column, a bar along the block start.
 * @returns {HTMLElement}
 */
function createMarker(rootDocument: Document, isColumn: boolean): HTMLElement {
  const marker = createElement(
    rootDocument, 'span', isColumn ? `${MARKER_CLASS_NAME} ${COLUMN_MARKER_CLASS_NAME}` : MARKER_CLASS_NAME, '',
  );

  marker.setAttribute('aria-hidden', 'true');

  return marker;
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
 * Puts the old value, crossed out, before the renderer's nodes, in one flex box:
 * `span.htPendingValue > span.htPendingNew > <the renderer's nodes> + del.htPendingPrevious`.
 *
 * @param {HTMLElement} host The element the renderer wrote the value into.
 * @param {string} previousText The formatted old value.
 */
function showPrevious(host: HTMLElement, previousText: string): void {
  const rootDocument = host.ownerDocument;
  const value = createElement(rootDocument, 'span', VALUE_CLASS_NAME, '');
  const previous = createElement(rootDocument, 'del', PREVIOUS_CLASS_NAME, previousText);
  const newValue = createElement(rootDocument, 'span', NEW_VALUE_CLASS_NAME, '');

  // The hidden message says it in words; read from the `<del>` too, the old value would be heard twice,
  // and some readers announce the `<del>` itself as "deletion".
  previous.setAttribute('aria-hidden', 'true');

  // The renderer's nodes move into the flex item as they are. The renderer's next paint empties the host,
  // which holds one element now, so the box goes with it (`fastInnerText()` takes the slow lane for an
  // element child, and the clamp path rewrites its wrapper the same way).
  while (host.firstChild) {
    newValue.appendChild(host.firstChild);
  }

  // The new value goes first: it is what the cell holds, and the `<del>` is hidden from assistive
  // technology anyway. The stylesheet draws the `<del>` on the value's inner side.
  value.appendChild(newValue);
  value.appendChild(previous);
  host.appendChild(value);
}

/**
 * Decorates a cell element that holds a pending value: the class, the marker, the description part,
 * and, when `previousText` is a non-empty string, the old value crossed out and its hidden message.
 *
 * With an old value the host's content becomes `span.htPendingValue > span.htPendingNew + del.htPendingPrevious +
 * span.htPendingNew > <the renderer's nodes>`. The `<del>` holds only the old text, so the stylesheet cuts
 * it with an ellipsis and lets it shrink into the room the new value leaves; the line never breaks between
 * the two, also with `wordWrap`.
 *
 * @param {HTMLTableCellElement} TD The cell element.
 * @param {object} decoration What to draw.
 */
export function decoratePendingCell(TD: HTMLTableCellElement, decoration: PendingCellDecoration): void {
  const rootDocument = TD.ownerDocument;

  // Before the marker goes in: the clip wrapper counts as the content root only while it is the cell's one
  // child, and the renderer's nodes are the host's children at this point.
  if (decoration.previousText) {
    showPrevious(findValueHost(TD), decoration.previousText);
  }

  addClass(TD, PENDING_CELL_CLASS_NAME);
  TD.setAttribute(DECORATION_ATTRIBUTE, '');
  TD.appendChild(createMarker(rootDocument, false));

  if (decoration.previousText) {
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
 * What to draw on a cell whose value follows from a pending change.
 */
export interface ImpactCellDecoration {
  /**
   * The translated "affected by unsaved changes" phrase, for the cell's description.
   */
  description: string;
  /**
   * The difference of a numeric cell: its direction, and its size as the cell formats it. `null` to show none.
   */
  delta: { direction: 'up' | 'down'; text: string } | null;
  /**
   * The committed value as the cell's renderer formats it, for a cell that shows no difference, or `null` to
   * show no old value.
   */
  previousText: string | null;
  /**
   * The translated phrase for the hidden text: "increased by", "decreased by" or "changed from", or `''`.
   */
  message: string;
  /**
   * Whether the grid writes ARIA attributes (`ariaTags`).
   */
  ariaTags: boolean;
}

/**
 * Puts the difference after the renderer's nodes, in one flex box:
 * `span.htPendingValue > span.htPendingNew > <the renderer's nodes> + span.htPendingImpactDelta`. The
 * stylesheet draws it on the value's inner side, so the value keeps the cell's alignment edge.
 *
 * @param {HTMLElement} host The element the renderer wrote the value into.
 * @param {object} delta The direction and the formatted size of the difference.
 */
function showDelta(host: HTMLElement, delta: { direction: 'up' | 'down'; text: string }): void {
  const rootDocument = host.ownerDocument;
  const value = createElement(rootDocument, 'span', VALUE_CLASS_NAME, '');
  const newValue = createElement(rootDocument, 'span', NEW_VALUE_CLASS_NAME, '');
  const difference = createElement(
    rootDocument,
    'span',
    `${IMPACT_DELTA_CLASS_NAME} ${IMPACT_DIRECTION_CLASS_NAMES[delta.direction]}`,
    `${DELTA_ARROWS[delta.direction]} ${delta.text}`,
  );

  // The hidden message says it in words; read from here too, a reader would say "up arrow" first.
  difference.setAttribute('aria-hidden', 'true');

  while (host.firstChild) {
    newValue.appendChild(host.firstChild);
  }

  value.appendChild(newValue);
  value.appendChild(difference);
  host.appendChild(value);
}

/**
 * Decorates a cell element whose value follows from a pending change: the class, the dotted marker, the
 * description part, and either the difference or the old value crossed out before it, with its
 * hidden message. No background: a changed cell and a cell that follows from it stay easy to tell apart.
 *
 * @param {HTMLTableCellElement} TD The cell element.
 * @param {object} decoration What to draw.
 */
export function decorateImpactCell(TD: HTMLTableCellElement, decoration: ImpactCellDecoration): void {
  const rootDocument = TD.ownerDocument;
  const marker = createMarker(rootDocument, false);

  // Before the marker goes in, for the reason `decoratePendingCell()` gives.
  if (decoration.delta !== null) {
    showDelta(findValueHost(TD), decoration.delta);

  } else if (decoration.previousText) {
    showPrevious(findValueHost(TD), decoration.previousText);
  }

  addClass(marker, IMPACT_MARKER_CLASS_NAME);
  addClass(TD, IMPACT_CELL_CLASS_NAME);
  TD.setAttribute(DECORATION_ATTRIBUTE, '');
  TD.appendChild(marker);

  if (decoration.message !== '') {
    // The leading space keeps the message apart from the value, as for the old value of a changed cell.
    TD.appendChild(createElement(rootDocument, 'span', IMPACT_MESSAGE_CLASS_NAME, ` ${decoration.message}`));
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
  // A renderer that keeps its DOM (it did not empty the host) gets its nodes back where they were.
  TD.querySelectorAll(`.${VALUE_CLASS_NAME}`).forEach((value) => {
    const newValue = value.querySelector(`.${NEW_VALUE_CLASS_NAME}`);

    value.replaceWith(...Array.from(newValue?.childNodes ?? []));
  });
}

/**
 * What a cell or a header belongs to: a row or column marked for removal, an inserted row, or an inserted column.
 */
export type StructureKind = 'removed' | 'newRow' | 'newColumn';

/**
 * What to draw on a cell of an inserted or marked row or column.
 */
export interface StructureCellDecoration {
  /**
   * What the cell belongs to.
   */
  kind: StructureKind;
  /**
   * The translated "new row", "new column" or "marked for removal" phrase, for the cell's description.
   */
  description: string;
  /**
   * Whether this cell carries the marker: the row or column has no header, and this is its first rendered cell.
   */
  withMarker: boolean;
  /**
   * Whether the grid writes ARIA attributes (`ariaTags`).
   */
  ariaTags: boolean;
}

/**
 * Draws an inserted or marked row or column on one of its cells: the class, the strike line of a marked cell,
 * the marker where the row or column has no header to carry it, and the description part. The cell's own
 * content is left as the renderer wrote it.
 *
 * @param {HTMLTableCellElement} TD The cell element.
 * @param {object} decoration What to draw.
 */
export function decorateStructureCell(TD: HTMLTableCellElement, decoration: StructureCellDecoration): void {
  const rootDocument = TD.ownerDocument;
  const isRemoved = decoration.kind === 'removed';

  TD.setAttribute(DECORATION_ATTRIBUTE, '');
  addClass(TD, isRemoved ? PENDING_REMOVED_CLASS_NAME : PENDING_ROW_CLASS_NAME);

  if (isRemoved) {
    const strike = createElement(rootDocument, 'span', STRIKE_CLASS_NAME, '');

    strike.setAttribute('aria-hidden', 'true');
    TD.appendChild(strike);
  }

  if (decoration.withMarker) {
    TD.appendChild(createMarker(rootDocument, decoration.kind === 'newColumn'));
  }

  if (decoration.ariaTags) {
    addCellDescriptionPart(TD, CELL_DESCRIPTION_RANK.PENDING_CHANGE, decoration.description);
  }
}

/**
 * Draws an inserted or marked row or column on its header: the class, and the marker of an inserted one. An
 * earlier decoration is taken off first, because a header element is reused for another row or column.
 *
 * @param {HTMLTableCellElement} TH The header element.
 * @param {string|null} kind What the header belongs to, or `null` for nothing.
 */
export function decorateStructureHeader(TH: HTMLTableCellElement, kind: StructureKind | null): void {
  // The attribute, not the classes: the engine resets a header's classes before each paint and keeps the rest.
  // A header that was never decorated costs one attribute check.
  if (TH.hasAttribute(DECORATION_ATTRIBUTE)) {
    removeAttribute(TH, [DECORATION_ATTRIBUTE]);
    removeClass(TH, [PENDING_ROW_CLASS_NAME, PENDING_REMOVED_CLASS_NAME]);
    TH.querySelectorAll(`.${MARKER_CLASS_NAME}`).forEach(marker => marker.remove());
  }

  if (kind === null) {
    return;
  }

  TH.setAttribute(DECORATION_ATTRIBUTE, '');
  addClass(TH, kind === 'removed' ? PENDING_REMOVED_CLASS_NAME : PENDING_ROW_CLASS_NAME);

  if (kind !== 'removed') {
    TH.appendChild(createMarker(TH.ownerDocument, kind === 'newColumn'));
  }
}
