import {
  A11Y_HIDDEN,
  A11Y_OWNS,
  A11Y_PRESENTATION,
  A11Y_ROW,
  A11Y_ROWGROUP,
  A11Y_ROWINDEX,
  CELL_DESCRIPTION_ID_PREFIX,
  isFieldOwner,
} from '../../../../helpers/a11y';
import { isHiddenByAriaTree } from '../overlay/ariaCells';

const [ROLE, ROWGROUP] = A11Y_ROWGROUP();
const ROW = A11Y_ROW()[1];
const PRESENTATION = A11Y_PRESENTATION()[1];
const ROWINDEX = A11Y_ROWINDEX(0)[0];
const ARIA_HIDDEN = A11Y_HIDDEN()[0];
const ARIA_OWNS = A11Y_OWNS('')[0];

/**
 * The attributes the renderers write on a cell or header, by name, with the value the current draw
 * gives them. A name that is not a key is not kept.
 */
export type KeptAriaAttributes = Readonly<Record<string, string>>;

/**
 * The set for a draw that keeps nothing (`ariaTags: false`): every accessibility attribute is removed.
 */
export const NO_KEPT_ARIA_ATTRIBUTES: KeptAriaAttributes = Object.freeze({});

/**
 * Checks whether an attribute is one of the accessibility attributes a renderer clears before it paints a
 * recycled element. The test is a substring match on purpose: it is the one the renderers have always applied
 * (`/aria-(.*)/` and `/role/`, both unanchored), so a `data-role` or `data-aria-*` attribute set by a cell
 * renderer is cleared as well.
 *
 * @param {string} name The attribute name.
 * @returns {boolean}
 */
export function isClearedAriaAttribute(name: string): boolean {
  return name.includes('aria-') || name.includes('role');
}

/**
 * Checks whether an attribute is the `aria-hidden` the grid's tree pass wrote on a covered copy of a cell
 * (`overlay/ariaCells.ts`). That pass is the attribute's only writer and runs after every draw, so a renderer
 * leaves it in place and does not remove and write it again on each paint. An `aria-hidden` a cell renderer
 * wrote itself is not kept.
 *
 * The other attribute kept is the `aria-owns` of the cell or header that owns the field of an open editor
 * (`isFieldOwner()`). The host writes it and brings it up to date after every draw, so it takes the reference
 * off an element the draw recycled for another cell; a repaint of the edited cell leaves the reference in
 * place, and the field stays the cell's child in the accessibility tree. An `aria-owns` on any other element
 * is not kept.
 *
 * @param {HTMLElement} element The cell or header.
 * @param {string} name The attribute name.
 * @returns {boolean}
 */
export function isKeptForAriaTree(element: HTMLElement, name: string): boolean {
  return (name === ARIA_HIDDEN && isHiddenByAriaTree(element)) || (name === ARIA_OWNS && isFieldOwner(element));
}

/**
 * Clears the accessibility attributes the previous paint of a recycled element left on it, except the ones
 * this draw writes. Those stay in place for the caller to overwrite when their value differs, so a repaint of
 * an element with the attributes it already carries makes no DOM write, and a changed one costs one write.
 *
 * @param {HTMLElement} element The cell or header.
 * @param {KeptAriaAttributes} kept The attributes this draw writes, with their values.
 */
export function clearStaleAriaAttributes(element: HTMLElement, kept: KeptAriaAttributes): void {
  for (const name of element.getAttributeNames()) {
    // No name of the object prototype contains `aria-` or `role`, so a plain lookup is safe here.
    if (isClearedAriaAttribute(name) && kept[name] === undefined && !isKeptForAriaTree(element, name)) {
      element.removeAttribute(name);
    }
  }
}

/**
 * Brings an element's accessibility attributes to the given set: clears every one the set does not hold
 * (see `clearStaleAriaAttributes`), then writes each of the set's attributes whose value differs. For an
 * element whose renderer runs after this, so nothing has to defer to it.
 *
 * @param {HTMLElement} element The header.
 * @param {KeptAriaAttributes} attributes The attributes the element carries, with their values. It may hold
 * attributes the clearing pass never touches (`tabindex`, `scope`), which are then only written.
 */
export function syncAriaAttributes(element: HTMLElement, attributes: KeptAriaAttributes): void {
  clearStaleAriaAttributes(element, attributes);

  for (const name of Object.keys(attributes)) {
    setAttributeIfChanged(element, name, attributes[name]);
  }
}

/**
 * Tells whether a cell's `aria-describedby` already holds what this draw would leave there, so the draw does not
 * reset it to the column header. It does when the value is the reference to the cell's own column header, followed
 * by any number of references to cell description elements (`CELL_DESCRIPTION_ID_PREFIX`), which are written after
 * the renderer by the cell painter. A value that holds any other reference, the header of another column
 * (a recycled cell moved to another column) or a renderer's own, is not kept.
 *
 * @param {string|null} value The attribute's current value, `null` when the cell has none.
 * @param {string} columnHeaderId The id of the cell's column header, empty when the cell has none.
 * @returns {boolean}
 */
export function isKeptDescribedBy(value: string | null, columnHeaderId: string): boolean {
  if (value === null || value === '') {
    return false;
  }

  const tokens = value.split(' ');
  const first = columnHeaderId === '' ? 0 : 1;

  if (columnHeaderId !== '' && tokens[0] !== columnHeaderId) {
    return false;
  }

  for (let i = first; i < tokens.length; i++) {
    if (!tokens[i].startsWith(CELL_DESCRIPTION_ID_PREFIX)) {
      return false;
    }
  }

  return true;
}

/**
 * Sets an attribute only when it is missing or holds another value.
 *
 * @param {HTMLElement} element The element.
 * @param {string} name The attribute name.
 * @param {string} value The value.
 */
export function setAttributeIfChanged(element: HTMLElement, name: string, value: string): void {
  if (element.getAttribute(name) !== value) {
    element.setAttribute(name, value);
  }
}

/**
 * Sets an attribute only when it is missing. A value already there, written by this draw's renderer, wins.
 *
 * @param {HTMLElement} element The element.
 * @param {string} name The attribute name.
 * @param {string} value The value.
 */
export function setAttributeIfMissing(element: HTMLElement, name: string, value: string): void {
  if (!element.hasAttribute(name)) {
    element.setAttribute(name, value);
  }
}

/**
 * Gives a table section (THEAD or TBODY) whose rows hold cells the `rowgroup` role, written only when the
 * section carries another role or none. A section is a row group only while its rows hold cells: see
 * `dropRowGroupRole` for the others.
 *
 * @param {HTMLElement} section The THEAD or TBODY element.
 */
export function giveRowGroupRole(section: HTMLElement): void {
  setAttributeIfChanged(section, ROLE, ROWGROUP);
}

/**
 * Takes the `rowgroup` role off a table section (THEAD or TBODY) that holds no rows, or whose rows hold no
 * cells. A `rowgroup` with no `row` is an invalid structure, and the section elements are reused across draws,
 * so the role has to go when a section is drawn empty: a clone that renders no frozen rows, a corner, a grid
 * whose rows were all removed. Only a `rowgroup` role is taken off, so a role another module wrote on such a
 * section stays.
 *
 * @param {HTMLElement} section The THEAD or TBODY element.
 */
export function dropRowGroupRole(section: HTMLElement): void {
  if (section.getAttribute(ROLE) === ROWGROUP) {
    section.removeAttribute(ROLE);
  }
}

/**
 * Takes a table row out of the grid's rows: the `row` role and the row index go, and the row becomes
 * presentational. Two kinds of rows get this. A row that holds no cells: a side clone that is turned off (the
 * row headers, the frozen columns) is drawn one last time with the master's rows and none of its columns, and
 * is not drawn again. And a row whose cells another table's row lists (`aria-owns`), in a grid that joins its
 * tables into one tree. A `tr` left with no role is still a row to Firefox, which exposed each of them as a
 * row with nothing in it (measured in Firefox 132). The row elements are reused, and get the `row` role back
 * when they stand for a grid row again. A role another module wrote on the row stays.
 *
 * Do not hide such a row or its section with `aria-hidden` instead: WebKit 18.2 closes the page when a hidden
 * row or row group holds cells that another row owns.
 *
 * @param {HTMLElement} row The TR element.
 */
export function dropRowRole(row: HTMLElement): void {
  const role = row.getAttribute(ROLE);

  if (role === ROW) {
    row.removeAttribute(ROWINDEX);
  }
  if (role === ROW || role === null) {
    row.setAttribute(ROLE, PRESENTATION);
  }
}
