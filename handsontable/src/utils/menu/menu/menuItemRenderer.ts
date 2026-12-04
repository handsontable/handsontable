import type { HotInstance } from '../../../core/types';
import type { MenuItemLike } from './utils';
import {
  getMenuItemPosition,
  isItemSubMenu,
  isItemDisabled,
  isItemSelectionDisabled,
  isItemSeparator,
  isItemCheckable,
  getItemCheckedState,
  MENU_ITEM_MIXED,
} from './utils';
import {
  addClass,
  empty,
  fastInnerHTML,
  removeAttribute,
  setAttribute,
} from '../../../helpers/dom/element';
import {
  A11Y_MENU_ITEM_CHECKBOX,
  A11Y_MENU_ITEM_RADIO,
  A11Y_DISABLED,
  A11Y_EXPANDED,
  A11Y_LABEL,
  A11Y_MENU_ITEM,
  A11Y_PRESENTATION,
  A11Y_TABINDEX,
  A11Y_CHECKED,
  A11Y_POSINSET,
  A11Y_SEPARATOR,
  A11Y_SETSIZE,
} from '../../../helpers/a11y';
import { getSanitizer } from '../../../utils/sanitizer';
import { createIcon } from '../../../themes/engine/icons';

/**
 * The mark a checked menu item is prefixed with. Kept as a character code, as the label string it
 * replaced was - see https://github.com/handsontable/handsontable/issues/1946.
 */
const CHECK_MARK = String.fromCharCode(10003);

/**
 * The mark a partly-checked menu item is prefixed with – an en dash, the conventional glyph for a
 * checkbox that is neither on nor off. Both marks are hidden by `font-size: 0` wherever the themes
 * paint the real one from an icon mask, so this is the text a bare, unthemed menu falls back to.
 */
const MIXED_MARK = String.fromCharCode(8211);

/**
 * The item attributes a separator must not carry. The menu grid reuses its cells, so a cell that
 * showed an item before keeps that item's name, tab stop and states until they are removed.
 */
const SEPARATOR_DROPPED_ATTRIBUTES = [
  'aria-label', 'tabindex', 'aria-disabled', 'aria-expanded', 'aria-checked', 'aria-posinset', 'aria-setsize',
];

/**
 * Returns the node as a node of the given document. A node built by another document keeps that
 * document's realm after it is appended, so the realm checks in the menu grid would not see it.
 *
 * @param {Document} doc The document the menu cell belongs to.
 * @param {HTMLElement} node The node to place in the menu cell.
 * @returns {HTMLElement}
 */
function toMenuDocument(doc: Document, node: HTMLElement): HTMLElement {
  return node.ownerDocument === doc ? node : doc.importNode(node, true);
}

/**
 * Creates the menu renderer function.
 *
 * @private
 * @param {Core} mainTableHot The main table Handsontable instance.
 * @returns {Function}
 */
export function createMenuItemRenderer(mainTableHot: HotInstance) {
  /**
   * Menu item renderer.
   *
   * @private
   * @param {Core} menuHot The Handsontable instance.
   * @param {HTMLCellElement} TD The rendered cell element.
   * @param {number} row The visual index.
   * @param {number} col The visual index.
   * @param {string} prop The column property if used.
   * @param {string} value The cell value.
   * @param {object} cellProperties The cell meta object (see {@link Core#getCellMeta}).
   */
  return (
    menuHot: HotInstance, TD: HTMLTableCellElement, row: number, col: number,
    prop: string, value: unknown, cellProperties: Record<string, unknown>
  ) => {
    const item = menuHot.getSourceDataAtRow(row) as MenuItemLike;
    const menuDocument = TD.ownerDocument;
    const wrapper = menuDocument.createElement('div');
    const itemValue: string = (typeof value === 'function' ? value.call(mainTableHot) : value) as string;
    const ariaLabel: string = (typeof (item as Record<string, unknown>).ariaLabel === 'function'
      ? ((item as Record<string, unknown>).ariaLabel as (...args: unknown[]) => unknown).call(mainTableHot)
      : (item as Record<string, unknown>).ariaLabel) as string;
    const ariaChecked = (typeof (item as Record<string, unknown>).ariaChecked === 'function'
      ? ((item as Record<string, unknown>).ariaChecked as (...args: unknown[]) => unknown).call(mainTableHot)
      : (item as Record<string, unknown>).ariaChecked) as boolean | string | undefined;
    const checkedState = getItemCheckedState(item, mainTableHot);
    // Read once per render: a `disabled()` callback may walk the whole selection (the comment items
    // do), and the ARIA attributes and the class below all need the same answer.
    const isDisabled = isItemDisabled(item, mainTableHot);

    cellProperties.readOnlyCellClassName = '';

    empty(TD);
    addClass(wrapper, 'htItemWrapper');

    // The menu is drawn with table markup, so the row between the menu and its items is taken out of
    // the accessibility tree. Written on every render: the menu grid creates its rows lazily and
    // reuses them. A cell rendered outside a row has no parent to mark.
    if (mainTableHot.getSettings().ariaTags && TD.parentElement) {
      setAttribute(TD.parentElement, [A11Y_PRESENTATION()]);
    }

    if (mainTableHot.getSettings().ariaTags && isItemSeparator(item)) {
      removeAttribute(TD, SEPARATOR_DROPPED_ATTRIBUTES);
      setAttribute(TD, [A11Y_SEPARATOR()]);

    } else if (mainTableHot.getSettings().ariaTags) {
      const isFocusable = !isDisabled &&
        !isItemSelectionDisabled(item) &&
        !isItemSeparator(item);
      // Written explicitly so every browser says the same position: without them, NVDA with Firefox
      // restarted the count after each separator and VoiceOver with WebKit counted the separators.
      const itemPosition = getMenuItemPosition(menuHot, row);

      setAttribute(TD, [
        ...(itemPosition ? [A11Y_POSINSET(itemPosition.position), A11Y_SETSIZE(itemPosition.setSize)] : []),
        ...(isItemCheckable(item) ? [
          item.radio === true ? A11Y_MENU_ITEM_RADIO() : A11Y_MENU_ITEM_CHECKBOX(),
          A11Y_LABEL(ariaLabel ?? itemValue),
          A11Y_CHECKED(ariaChecked ?? checkedState)
        ] : [
          A11Y_MENU_ITEM(),
          A11Y_LABEL(itemValue)
        ]),
        ...(isFocusable ? [A11Y_TABINDEX(-1)] : []),
        ...(isDisabled ? [A11Y_DISABLED()] : []),
        ...(isItemSubMenu(item) ? [A11Y_EXPANDED(false)] : []),
      ]);
    }

    TD.className = '';
    TD.appendChild(wrapper);

    if (isItemSeparator(item)) {
      addClass(TD, 'htSeparator');

    } else if (typeof (item as Record<string, unknown>).renderer === 'function') {
      addClass(TD, 'htCustomMenuRenderer');
      TD.appendChild(
        ((item as { renderer: (...args: unknown[]) => HTMLElement }).renderer)(
          menuHot, wrapper, row, col, prop, itemValue
        )
      );

    } else {
      const itemStr = String(itemValue);

      fastInnerHTML(wrapper, itemStr, getSanitizer(mainTableHot), 'contextMenu', mainTableHot.rootElement);

      if (checkedState) {
        // Built here as a DOM node rather than baked into the label string by the item itself.
        // `fastInnerHTML` is a Trusted Types sink, so a label carrying the grid's own markup made
        // every checked item throw under `require-trusted-types-for 'script'` (DEV-2650).
        //
        // Added after the `fastInnerHTML` call, which replaces everything the wrapper holds - but
        // it goes FIRST in the DOM, so the rendered shape stays `[span, label]`.
        //
        // The mixed mark takes its own class rather than `selected` plus a modifier: `selected`
        // carries the check glyph's mask from the icons stylesheet, and is what the active-row
        // background matches on. A partly-on item is neither, so it opts out of both.
        const isMixed = checkedState === MENU_ITEM_MIXED;
        const checkMark = menuDocument.createElement('span');

        checkMark.className = isMixed ? 'htMixed' : 'selected';
        checkMark.textContent = isMixed ? MIXED_MARK : CHECK_MARK;
        const checkIcon = createIcon(mainTableHot, isMixed ? 'collapseOff' : 'check');

        checkMark.appendChild(toMenuDocument(menuDocument, checkIcon));

        wrapper.insertBefore(checkMark, wrapper.firstChild);
      }
    }

    if (isDisabled) {
      addClass(TD, 'htDisabled');

    } else if (isItemSelectionDisabled(item)) {
      addClass(TD, 'htSelectionDisabled');

    } else if (isItemSubMenu(item)) {
      addClass(TD, 'htSubmenu');
      wrapper.appendChild(toMenuDocument(
        menuDocument,
        createIcon(mainTableHot, 'arrowRight', { flipInRtl: true, className: 'htSubmenuIcon' }),
      ));
    }
  };
}
