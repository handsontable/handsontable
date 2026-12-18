import { isSafari } from './browser';

/** Returns [attr, value] for setting on elements (e.g. tabindex, aria-*) */
export const A11Y_TABINDEX = (val: number | string): [string, string | number] => ['tabindex', val];
export const A11Y_TREEGRID = (): [string, string] => ['role', 'treegrid'];
export const A11Y_GRID = (): [string, string] => ['role', 'grid'];
export const A11Y_PRESENTATION = (): [string, string] => ['role', 'presentation'];
export const A11Y_GRIDCELL = (): [string, string] => ['role', 'gridcell'];
export const A11Y_ROWHEADER = (): [string, string] => ['role', 'rowheader'];
export const A11Y_ROWGROUP = (): [string, string] => ['role', 'rowgroup'];
export const A11Y_COLUMNHEADER = (): [string, string] => ['role', 'columnheader'];
export const A11Y_ROW = (): [string, string] => ['role', 'row'];
export const A11Y_OWNS = (val: string): [string, string] => ['aria-owns', val];
export const A11Y_MENU = (): [string, string] => ['role', 'menu'];
export const A11Y_MENU_ITEM = (): [string, string] => ['role', 'menuitem'];
export const A11Y_MENU_ITEM_CHECKBOX = (): [string, string] => ['role', 'menuitemcheckbox'];
export const A11Y_MENU_ITEM_RADIO = (): [string, string] => ['role', 'menuitemradio'];
export const A11Y_SEPARATOR = (): [string, string] => ['role', 'separator'];
export const A11Y_COMBOBOX = (): [string, string] => ['role', 'combobox'];
export const A11Y_LISTBOX = (): [string, string] => ['role', 'listbox'];
export const A11Y_OPTION = (): [string, string] => ['role', 'option'];
export const A11Y_CHECKBOX = (): [string, string] => ['role', 'checkbox'];
export const A11Y_DIALOG = (): [string, string] => ['role', 'dialog'];
export const A11Y_ALERTDIALOG = (): [string, string] => ['role', 'alertdialog'];
export const A11Y_GROUP = (): [string, string] => ['role', 'group'];
export const A11Y_SCOPE_COL = (): [string, string] => ['scope', 'col'];
export const A11Y_SCOPE_ROW = (): [string, string] => ['scope', 'row'];
export const A11Y_TEXT = (): [string, string] => ['type', 'text'];
export const A11Y_LABEL = (val: string): [string, string] => ['aria-label', val];
export const A11Y_LABELED_BY = (val: string): [string, string] => ['aria-labelledby', val];
export const A11Y_DESCRIBED_BY = (val: string): [string, string] => ['aria-describedby', val];
export const A11Y_HIDDEN = (): [string, string] => ['aria-hidden', 'true'];
export const A11Y_DISABLED = (val: boolean | string = true): [string, string | boolean] => ['aria-disabled', val];
export const A11Y_MULTISELECTABLE = (): [string, string] => ['aria-multiselectable', 'true'];
export const A11Y_HASPOPUP = (val: string): [string, string] => ['aria-haspopup', val];
export const A11Y_ROWCOUNT = (val: number): [string, number] => ['aria-rowcount', val];
export const A11Y_COLCOUNT = (val: number): [string, number] => ['aria-colcount', val];
export const A11Y_ROWINDEX = (val: number): [string, number] => ['aria-rowindex', val];
export const A11Y_COLINDEX = (val: number): [string, number] => ['aria-colindex', val];
export const A11Y_EXPANDED = (val: boolean | string): [string, boolean | string] => ['aria-expanded', val];
export const A11Y_PRESSED = (val: boolean | string): [string, boolean | string] => ['aria-pressed', val];
export const A11Y_SORT = (val: string): [string, string] => ['aria-sort', val];
export const A11Y_READONLY = (): [string, string] => ['aria-readonly', 'true'];
export const A11Y_INVALID = (): [string, string] => ['aria-invalid', 'true'];
export const A11Y_CHECKED = (val: boolean | string): [string, boolean | string] => ['aria-checked', val];
export const A11Y_SELECTED = (): [string, string] => ['aria-selected', 'true'];
export const A11Y_AUTOCOMPLETE = (): [string, string] => ['aria-autocomplete', 'list'];
export const A11Y_CONTROLS = (val: string): [string, string] => ['aria-controls', val];
export const A11Y_ACTIVEDESCENDANT = (val: string): [string, string] => ['aria-activedescendant', val];
export const A11Y_LIVE = (val: string): [string, string] => ['aria-live', val];
export const A11Y_RELEVANT = (val: string): [string, string] => ['aria-relevant', val];
export const A11Y_LEVEL = (val: number): [string, number] => ['aria-level', val];
export const A11Y_SETSIZE = (val: number): [string, number] => ['aria-setsize', val];
export const A11Y_POSINSET = (val: number): [string, number] => ['aria-posinset', val];
export const A11Y_MODAL = (): [string, string] => ['aria-modal', 'true'];
export const A11Y_BUSY = (): [string, string] => ['aria-busy', 'true'];

/**
 * The prefix of the ids of the hidden elements that hold the descriptions of a grid's cells (`utils/cellDescription`).
 * Walkontable keeps a reference with this prefix on a recycled cell, so it does not reset the cell's
 * `aria-describedby` to the column header and write the description again on every paint.
 */
export const CELL_DESCRIPTION_ID_PREFIX = 'ht-description-';

/**
 * Makes the browser build a new accessibility object for an element: its `role` is removed and written back in
 * the same task. A screen reader that has the focus on the element reads it again, with its column and row,
 * which it does not for an attribute that keeps its value. Every paint of a cell did this before the renderers
 * wrote only the attributes that differ, so the grid asks for it on purpose now, for the one cell that needs it.
 *
 * An element without a `role` (`ariaTags: false`) is left alone. In WebKit an element a row takes through
 * `aria-owns` (every exposed cell of a grid row in the grid's single tree) also gets the row's list written again
 * (`rebuildOwnedElements`): WebKit put the new object at the end of the row, so every cell read under the wrong
 * column after a row header checkbox was toggled or the focused cell changed in place. Other engines keep the
 * order, and the focus path rebuilds a cell on every arrow key there.
 *
 * @param {HTMLElement} element The element.
 */
export function rebuildAccessibilityObject(element: HTMLElement): void {
  const role = element.getAttribute('role');

  if (role === null) {
    return;
  }

  element.removeAttribute('role');
  element.setAttribute('role', role);

  if (isSafari()) {
    const owner = findOwner(element);

    if (owner !== null) {
      rebuildOwnedElements(owner);
    }
  }
}

/**
 * Returns the element that takes the given one through `aria-owns`, or `null`: its own parent when that lists it
 * (the main table's cells in the grid's single tree), otherwise the element in the document that does (a cell of a
 * frozen pane).
 *
 * @param {HTMLElement} element The element.
 * @returns {Element | null}
 */
function findOwner(element: HTMLElement): Element | null {
  const root = element.getRootNode() as Document | ShadowRoot;
  const parent = element.parentElement;

  if (element.id === '') {
    return null;
  }
  if (parent?.getAttribute('aria-owns')?.split(' ').includes(element.id)) {
    return parent;
  }
  if (typeof root.querySelector !== 'function') {
    return null;
  }

  // Inside a quoted attribute value a quote, a backslash and a line break need escaping; a line break is any of
  // LF, CR and FF in CSS, and an unescaped one ends the string, so `querySelector` would throw.
  const id = element.id
    .replace(/["\\]/g, '\\$&')
    .replace(/[\n\r\f]/g, char => `\\${char.charCodeAt(0).toString(16)} `);

  return root.querySelector(`[aria-owns~="${id}"]`);
}

/**
 * The elements whose `aria-owns` list waits to be taken off and written back (`rebuildOwnedElements`).
 */
const ownersAwaitingRebuild = new WeakMap<Element, object>();

/**
 * Makes WebKit build the order of the elements an element owns (`aria-owns`) again.
 *
 * WebKit keeps the order it built for an `aria-owns` list when the list changes in place, and when one of the
 * owned elements gets a new accessibility object: the new or rebuilt element goes to the end. In a grid row
 * VoiceOver then read every cell under the wrong column ("A1 column 1" for the first cell after two row headers).
 * Writing the list again in the same task changes nothing, because WebKit handles only its last value; WebKit
 * builds the order again when the element owns nothing for one frame (measured with VoiceOver in WebKit 26.5). So
 * the list is taken off in the next frame and written back in the frame after. A list written in between (a
 * draw) is kept, and a list dropped in between stays dropped (`cancelOwnedElementsRebuild`). Other engines keep
 * the order, so the list stays where it is there (`isSafari()` is true for every WebKit engine: it reads the
 * vendor, which Chrome and Firefox on iOS share).
 *
 * @param {Element} owner The element with the `aria-owns` list.
 */
export function rebuildOwnedElements(owner: Element): void {
  const rootWindow = owner.ownerDocument.defaultView;

  if (!isSafari() || rootWindow === null || ownersAwaitingRebuild.has(owner)) {
    return;
  }

  const token = {};
  const isCurrent = () => ownersAwaitingRebuild.get(owner) === token;

  ownersAwaitingRebuild.set(owner, token);
  rootWindow.requestAnimationFrame(() => {
    const owned = owner.getAttribute('aria-owns');

    if (!isCurrent() || owned === null || !owner.isConnected) {
      cancelOwnedElementsRebuild(owner, token);

      return;
    }

    owner.removeAttribute('aria-owns');
    rootWindow.requestAnimationFrame(() => {
      if (isCurrent() && !owner.hasAttribute('aria-owns')) {
        owner.setAttribute('aria-owns', owned);
      }

      cancelOwnedElementsRebuild(owner, token);
    });
  });
}

/**
 * Cancels a pending rebuild of an element's `aria-owns` list (`rebuildOwnedElements`), for a list its writer
 * removed: written back, it would hand the element cells it no longer owns.
 *
 * @param {Element} owner The element with the `aria-owns` list.
 * @param {object} [token] Only the rebuild with this token.
 */
export function cancelOwnedElementsRebuild(owner: Element, token?: object): void {
  if (token === undefined || ownersAwaitingRebuild.get(owner) === token) {
    ownersAwaitingRebuild.delete(owner);
  }
}

/**
 * The attribute a selection writes on a cell. It follows the selection, not what the cell shows, so a change
 * of it is not a change of the cell.
 */
const SELECTION_ATTRIBUTE = 'aria-selected';

/**
 * Form controls a cell may hold. Their state is a property, so it is not part of the cell's markup.
 */
const CONTROLS_SELECTOR = 'input, textarea, select';

/**
 * Reads what a screen reader would say about a cell: what it shows, the state of the controls inside it, and
 * its ARIA attributes, which include its column (`aria-colindex`, and the reference to its column header).
 * Two reads that return the same string describe a cell the reader has nothing new to say about.
 *
 * Where the cell is stays apart: `hasCellChangedSinceAnnounced()` takes its coordinates.
 *
 * @param {HTMLElement} cell The cell.
 * @returns {string}
 */
export function readCellAnnouncementSignature(cell: HTMLElement): string {
  const ariaState = cell.getAttributeNames()
    .filter(name => name.startsWith('aria-') && name !== SELECTION_ATTRIBUTE)
    .sort((a, b) => a.localeCompare(b))
    .map(name => `${name}=${cell.getAttribute(name)}`)
    .join(';');
  const controls = cell.querySelectorAll<HTMLInputElement>(CONTROLS_SELECTOR);
  const controlState: string[] = [];

  for (let i = 0; i < controls.length; i++) {
    controlState.push(`${controls[i].checked ? 1 : 0}:${controls[i].value}`);
  }

  return [cell.innerHTML, controlState.join(','), ariaState].join('|');
}

/**
 * The cell that holds the focus and what a screen reader last had to say about it. The focus is on one
 * element, so one slot is enough, and a cell that takes the focus overwrites it. The cell is held weakly, so
 * a destroyed grid's DOM is not kept reachable by a record nobody clears.
 */
let announcedCell: { cell: WeakRef<HTMLElement>; signature: string; row: number; column: number } | null = null;

/**
 * Records what a cell shows now, and where it is, as what the screen reader knows about it. Called when the cell
 * takes the focus.
 *
 * @param {HTMLElement} cell The cell or header.
 * @param {number} row The visual row of the cell, negative for a column header.
 * @param {number} column The visual column of the cell, negative for a row header.
 * @param {boolean} [keepExisting=false] When `true`, a record of this same cell stays as it is. The browser
 * focuses a cell that is pressed before the grid selects it, and the record may be older than that.
 */
export function rememberAnnouncedCell(cell: HTMLElement, row: number, column: number, keepExisting = false): void {
  if (keepExisting && announcedCell?.cell.deref() === cell) {
    return;
  }

  announcedCell = { cell: new WeakRef(cell), signature: readCellAnnouncementSignature(cell), row, column };
}

/**
 * Tells whether the focused cell shows something else, or sits in another place, than the screen reader knows
 * about it, and records what it shows now. An element the slot does not hold only starts a record: it was never
 * announced to compare with, and the focus move that put the focus on it announces it on its own.
 *
 * @param {HTMLElement} cell The focused cell or header, painted.
 * @param {number} row The visual row of the cell, negative for a column header.
 * @param {number} column The visual column of the cell, negative for a row header.
 * @returns {boolean}
 */
export function hasCellChangedSinceAnnounced(cell: HTMLElement, row: number, column: number): boolean {
  const previous = announcedCell?.cell.deref() === cell ? announcedCell : null;
  const signature = readCellAnnouncementSignature(cell);

  announcedCell = { cell: new WeakRef(cell), signature, row, column };

  return previous !== null &&
    (previous.row !== row || previous.column !== column || previous.signature !== signature);
}
