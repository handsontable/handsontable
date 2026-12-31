import type { HotInstance } from '../../../core/types';
import type { MenuItemLike } from './utils';
import {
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
  removeClass,
  setAttribute,
} from '../../../helpers/dom/element';
import {
  A11Y_MENU_ITEM_CHECKBOX,
  A11Y_MENU_ITEM_RADIO,
  A11Y_DISABLED,
  A11Y_EXPANDED,
  A11Y_HASPOPUP,
  A11Y_LABEL,
  A11Y_MENU_ITEM,
  A11Y_TABINDEX,
  A11Y_CHECKED,
  A11Y_POSINSET,
  A11Y_PRESENTATION,
  A11Y_SEPARATOR,
  A11Y_SETSIZE,
} from '../../../helpers/a11y';
import { getSanitizer } from '../../../utils/sanitizer';
import {
  ITEM_STATE_CLASS_NAMES, MENU_ITEM_CLASS, MENU_LABEL_CLASS, LEGACY_LABEL_CLASS, MENU_ITEM_SEPARATOR_MODIFIER,
  LEGACY_SEPARATOR_CLASS,
  MENU_ITEM_CUSTOM_MODIFIER, MENU_ITEM_CHECKED_MODIFIER, LEGACY_CUSTOM_CLASS, MENU_MARK_CLASS,
  MENU_MARK_MIXED_MODIFIER, LEGACY_MIXED_MARK_CLASS,
  MENU_MARK_CHECKED_MODIFIER, LEGACY_CHECKED_MARK_CLASS, MENU_ITEM_DISABLED_MODIFIER, LEGACY_DISABLED_CLASS,
  MENU_ITEM_UNSELECTABLE_MODIFIER, LEGACY_UNSELECTABLE_CLASS, MENU_ITEM_SUBMENU_MODIFIER, LEGACY_SUBMENU_CLASS,
  MENU_SUBMENU_ICON_CLASS, LEGACY_SUBMENU_ICON_CLASS,
} from './classNames';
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
 * The item attributes a separator must not carry. The menu reuses an item's element when the same item
 * is drawn again, so an element keeps what it was given until it is removed.
 */
const SEPARATOR_DROPPED_ATTRIBUTES = [
  'aria-label', 'tabindex', 'aria-disabled', 'aria-haspopup', 'aria-expanded', 'aria-checked', 'aria-posinset',
  'aria-setsize',
];

/**
 * The classes the renderer writes on an item's element. Taken off on every render, so an item that changed
 * (a submenu parent that became disabled) does not keep the old ones. The list view's own classes stay.
 */
const ITEM_STATE_CLASSES = ITEM_STATE_CLASS_NAMES;

/**
 * The position of an item among the items its menu draws, or `null` for a separator.
 */
export type MenuItemPosition = { position: number; setSize: number } | null;

/**
 * Creates the function that draws a menu item into its `li` element.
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
   * @param {HTMLLIElement} element The item's element.
   * @param {object} item The menu item.
   * @param {number} index The index of the item in the drawn list.
   * @param {object|null} itemPosition The position of the item among the items, or `null` for a separator.
   */
  return (element: HTMLLIElement, item: MenuItemLike, index: number, itemPosition: MenuItemPosition) => {
    const menuDocument = element.ownerDocument;
    const wrapper = menuDocument.createElement('div');
    const name = (item as Record<string, unknown>).name;
    const itemValue: string = (typeof name === 'function' ? name.call(mainTableHot) : name) as string;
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
    const { ariaTags } = mainTableHot.getSettings();

    empty(element);
    removeClass(element, ITEM_STATE_CLASSES);
    addClass(element, MENU_ITEM_CLASS);
    addClass(wrapper, [MENU_LABEL_CLASS, LEGACY_LABEL_CLASS]);

    // The label's `div` is layout only. WebKit exposed it as a group, so VoiceOver read every item as
    // "menu item, group"; with no role of its own the item reads as "menu item".
    if (ariaTags) {
      setAttribute(wrapper, [A11Y_PRESENTATION()]);
    }

    if (ariaTags && isItemSeparator(item)) {
      removeAttribute(element, SEPARATOR_DROPPED_ATTRIBUTES);
      setAttribute(element, [A11Y_SEPARATOR()]);

    } else if (ariaTags) {
      const isFocusable = !isItemSelectionDisabled(item) && !isItemSeparator(item);

      setAttribute(element, [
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
        // An item that opens a submenu says so (`aria-haspopup`) and whether it is open (`aria-expanded`).
        ...(isItemSubMenu(item) ? [A11Y_HASPOPUP('menu'), A11Y_EXPANDED(false)] : []),
      ]);

      if (!isDisabled) {
        removeAttribute(element, ['aria-disabled']);
      }

      if (!isItemSubMenu(item)) {
        removeAttribute(element, ['aria-haspopup', 'aria-expanded']);
      }
    }

    // A reachable item takes the focus when it is the current one, with `ariaTags` off too.
    if (!isItemSeparator(item) && !isItemSelectionDisabled(item)) {
      element.tabIndex = -1;
    }

    // A separator draws its line on the item itself and holds no text, so it takes no label element: an empty `div`
    // per separator was all the 19.x grid cell left behind.
    if (!isItemSeparator(item)) {
      element.appendChild(wrapper);
    }

    if (isItemSeparator(item)) {
      addClass(element, [MENU_ITEM_SEPARATOR_MODIFIER, LEGACY_SEPARATOR_CLASS]);

    } else if (typeof (item as Record<string, unknown>).renderer === 'function') {
      addClass(element, [MENU_ITEM_CUSTOM_MODIFIER, LEGACY_CUSTOM_CLASS]);
      // The menu has no grid of its own any more: the renderer gets the grid the menu belongs to. The full
      // signature of a custom item renderer is the next change of the menu.
      element.appendChild(
        ((item as { renderer: (...args: unknown[]) => HTMLElement }).renderer)(
          mainTableHot, wrapper, index, 0, 'name', itemValue
        )
      );

    } else {
      const itemStr = String(itemValue);

      fastInnerHTML(wrapper, itemStr, getSanitizer(mainTableHot), 'contextMenu', mainTableHot.rootElement);

      // A `name` may hold markup (`<b>Bold</b>`), which `aria-label` would carry as literal tags. The name is
      // then the text the label shows, read before the check mark goes in. An explicit `ariaLabel` of a
      // checkable item still wins.
      const shownText = wrapper.textContent ?? '';

      const hasOwnAriaLabel = isItemCheckable(item) && ariaLabel !== undefined && ariaLabel !== null;

      if (ariaTags && shownText !== itemStr && !hasOwnAriaLabel) {
        setAttribute(element, [A11Y_LABEL(shownText.trim())]);
      }

      if (checkedState) {
        // Built here as a DOM node rather than baked into the label string by the item itself.
        // `fastInnerHTML` is a Trusted Types sink, so a label carrying the grid's own markup made
        // every checked item throw under `require-trusted-types-for 'script'` (DEV-2650).
        //
        // Added after the `fastInnerHTML` call, which replaces everything the wrapper holds - but
        // it goes FIRST in the DOM, so the rendered shape stays `[span, label]`.
        //
        // The mixed mark takes its own class rather than `selected` plus a modifier: `selected`
        // carries the check glyph's mask from the icons stylesheet, and is what the active-item
        // background matches on. A partly-on item is neither, so it opts out of both.
        const isMixed = checkedState === MENU_ITEM_MIXED;
        const checkMark = menuDocument.createElement('span');

        checkMark.className = isMixed
          ? `${MENU_MARK_CLASS} ${MENU_MARK_MIXED_MODIFIER} ${LEGACY_MIXED_MARK_CLASS}`
          : `${MENU_MARK_CLASS} ${MENU_MARK_CHECKED_MODIFIER} ${LEGACY_CHECKED_MARK_CLASS}`;
        checkMark.textContent = isMixed ? MIXED_MARK : CHECK_MARK;
        checkMark.appendChild(createIcon(mainTableHot, isMixed ? 'collapseOff' : 'check', { document: menuDocument }));

        wrapper.insertBefore(checkMark, wrapper.firstChild);

        if (!isMixed) {
          addClass(element, MENU_ITEM_CHECKED_MODIFIER);
        }
      }
    }

    if (isDisabled) {
      addClass(element, [MENU_ITEM_DISABLED_MODIFIER, LEGACY_DISABLED_CLASS]);

    } else if (isItemSelectionDisabled(item)) {
      addClass(element, [MENU_ITEM_UNSELECTABLE_MODIFIER, LEGACY_UNSELECTABLE_CLASS]);

    } else if (isItemSubMenu(item)) {
      addClass(element, [MENU_ITEM_SUBMENU_MODIFIER, LEGACY_SUBMENU_CLASS]);
      wrapper.appendChild(createIcon(mainTableHot, 'arrowRight', {
        flipInRtl: true,
        className: `${MENU_SUBMENU_ICON_CLASS} ${LEGACY_SUBMENU_ICON_CLASS}`,
        document: menuDocument,
      }));
    }
  };
}
