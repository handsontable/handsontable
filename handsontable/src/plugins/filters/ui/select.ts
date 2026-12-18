import {
  CONDITION_LIST_CLASS, LEGACY_CONDITION_LIST_CLASSES, LEGACY_SELECT_CLASS, PANEL_SELECT_CLASS,
} from '../classNames';
import type { HotInstance } from '../../../core/types';
import { clone, extend } from '../../../helpers/object';
import { arrayEach } from '../../../helpers/array';
import { addClass } from '../../../helpers/dom/element';
import * as C from '../../../i18n/constants';
import { SEPARATOR } from '../../../utils/menu/predefinedItems';
import { Positioner } from '../../../utils/menu/menu/positioner';
import { createUiContext } from '../../../utils/ui/context';
import { createControlId } from '../../../utils/ui/controls/ids';
import { createListSelect } from '../../../utils/ui/select/listSelect';
import type { ListSelectHandle, SelectOption } from '../../../utils/ui/select/types';
import type { PopupPlacementContext, PopupPlacementProfile } from '../../../utils/ui/popup/types';
import { BaseUI } from './_base';
import type { BaseUIOptions } from './_base';

/**
 * The class names the list's popup keeps from the 19.x markup, where the list was a menu of its own.
 *
 * @type {string}
 */
const POPUP_LEGACY_CLASS_NAME = `${CONDITION_LIST_CLASS} ${LEGACY_CONDITION_LIST_CLASSES}`;
/**
 * How far the list starts before the select's inline-start edge, in a left-to-right and in a
 * right-to-left grid, and above its top edge. The 19.x list opened there.
 */
const LIST_OFFSET_LEFT_LTR = 5;
const LIST_OFFSET_LEFT_RTL = 31;
const LIST_OFFSET_TOP = 1;

interface SelectMenuItem {
  key?: string;
  name?: string;
  inputsCount?: number;
  [key: string]: unknown;
}

/**
 * The condition select of the Filters menu: a thin adapter that keeps the API the plugin's
 * components use (`setItems()`, `setValue()`, `openOptions()`, the `select` and `afterClose` hooks)
 * over the list select of the shared UI layer (`utils/ui/select/listSelect.ts`).
 *
 * The value is the condition's item object, as before; the list select works on the item's `key`.
 *
 * @private
 * @class SelectUI
 */
export class SelectUI extends BaseUI {
  /**
   * Returns the default configuration options for the select UI component.
   */
  static get DEFAULTS(): BaseUIOptions {
    return clone({
      className: `${PANEL_SELECT_CLASS} ${LEGACY_SELECT_CLASS}`,
      wrapIt: false,
    }) as BaseUIOptions;
  }

  /**
   * The list select of the shared UI layer.
   *
   * @type {ListSelectHandle|null}
   */
  #select: ListSelectHandle | null = null;
  /**
   * The conditions the list offers, with translated names. A separator is an item of its own here,
   * as the plugin's condition lists hold it.
   */
  #items: SelectMenuItem[] = [];
  /**
   * The key last written to the list select, or `null` when the next update has to write. The
   * list select reports `''` for a key none of its options holds, so its own value cannot tell
   * whether such a key was written already.
   *
   * @type {string|null}
   */
  #writtenKey: string | null = null;

  /**
   * Initializes the select UI component.
   */
  constructor(hotInstance: HotInstance, options: Record<string, unknown>) {
    super(hotInstance, extend(SelectUI.DEFAULTS as Record<string, unknown>, options) as Record<string, unknown>);
  }

  /**
   * Set options which can be selected in the list.
   *
   * @param {Array} items Array of objects with required keys `key` and `name`.
   */
  setItems(items: SelectMenuItem[]) {
    this.#items = this.translateNames(items);
    this.#select?.setOptions(this.#toOptions());
    // New options can drop or move the value: the next update writes it again.
    this.#writtenKey = null;
  }

  /**
   * Translate names of menu items.
   *
   * @param {Array} items Array of objects with required keys `key` and `name`.
   * @returns {Array} Items with translated `name` keys.
   */
  translateNames(items: SelectMenuItem[]) {
    arrayEach(items, (item) => {
      const menuItem = item as SelectMenuItem;

      menuItem.name = this.translateIfPossible(menuItem.name) as string | undefined;
    });

    return items;
  }

  /**
   * Build DOM structure.
   */
  build() {
    if (!this.hot || !this._element || !this.eventManager) {
      return;
    }

    const hot = this.hot;
    const select = createListSelect({
      ...createUiContext(hot, this.eventManager),
      hot,
      id: createControlId(hot, 'filters-condition'),
      label: this.#getLabel(),
      hideLabel: true,
      popupClassName: POPUP_LEGACY_CLASS_NAME,
      container: this.options.menuContainer as HTMLElement | undefined,
      profile: this.#createProfile(),
      options: this.#toOptions(),
      onClose: () => this.runLocalHooks('afterClose'),
      // Every choice, the chosen condition included: a choice moves the focus to the condition's value
      // input, as the menu grid of 19.x did.
      onChoose: key => this.#onChoose(key),
    });

    // Prevents `hot.unlisten()` when the button is pressed (see `BaseUI#build()`).
    select.control.dataset.hotInput = 'true';
    // A focus event does not bubble to the wrapper the base class listens on.
    this.eventManager.addEventListener(select.control, 'focus', (event: Event) => {
      this.runLocalHooks('focus', event, this);
    });

    // The select's field is the element, with the panel's class names on it (`htUISelect`): the base class's own
    // `div` is not built, so no element wraps the shared field, and the base class adds no listeners.
    this._element = select.element;
    this._element.dataset.hotInput = 'true';
    addClass(this._element, String(this.options.className ?? ''));
    this.#select = select;
    this.update();
  }

  /**
   * Update DOM structure.
   */
  update() {
    if (!this.isBuilt() || !this.#select) {
      return;
    }

    const value = this.options.value as SelectMenuItem | '' | undefined;

    // With no condition chosen the select shows its first item, "None".
    const key = String((value ? value.key : this.#items[0]?.key) ?? '');

    // The base class runs `update()` on every read of `element`, which a menu render does: an
    // unchanged value is not written again, as that draws the open list anew. The key written
    // last is kept here, because the list select reports `''` for a key it does not offer.
    if (this.#writtenKey !== key) {
      this.#select.setValue(key);
      this.#writtenKey = key;

      // A condition the list no longer offers (the column's `availableConditions` changed after
      // it was applied) stays the value, and stays shown, as it was before the list became a list
      // select: the list select itself shows nothing for a value none of its options holds.
      if (value && this.#select.getValue() !== key) {
        const shown = this.#select.control.querySelector('.ht-select__value');

        if (shown) {
          shown.textContent = String(value.name ?? '');
        }
      }
    }

    // The name follows the grid's language, which can change while the plugin keeps its controls.
    const label = this.#getLabel();

    if (this.#select.label.textContent !== label) {
      this.#select.setLabel(label);
    }

    super.update();
  }

  /**
   * Open select dropdown menu with available options.
   */
  openOptions() {
    const control = this.#select?.control;

    if (control && !control.hasAttribute('data-ht-open')) {
      control.click();
    }
  }

  /**
   * Close select dropdown menu.
   */
  closeOptions() {
    this.#select?.close();
  }

  /**
   * Focus element.
   */
  focus() {
    if (this.isBuilt()) {
      this.#select?.focus();
    }
  }

  /**
   * Destroy instance.
   */
  destroy() {
    this.#select?.destroy();
    this.#select = null;

    super.destroy();
  }

  /**
   * Returns the name of the select in the grid's language.
   *
   * @returns {string}
   */
  #getLabel(): string {
    return String(this.translateIfPossible(this.options.label ?? C.FILTERS_DIVS_FILTER_BY_CONDITION));
  }

  /**
   * Turns the condition items into the options of the list select. A separator is no option: it
   * becomes the line above the option that follows it.
   *
   * @returns {SelectOption[]}
   */
  #toOptions(): SelectOption[] {
    const options: SelectOption[] = [];
    let separated = false;

    arrayEach(this.#items, (item) => {
      if (item.name === SEPARATOR) {
        separated = options.length > 0;

        return;
      }

      options.push({ value: String(item.key), label: String(item.name ?? ''), separated });
      separated = false;
    });

    return options;
  }

  /**
   * Builds the placement of the list: below the select, at the offsets the 19.x list had, moved up
   * to end inside the viewport and capped to it, never flipped above or beside the select. It is
   * the placement of a menu with `keepInViewport` off and `scrollInViewport` on, so the menu
   * library's positioner computes it.
   *
   * @returns {PopupPlacementProfile}
   */
  #createProfile(): PopupPlacementProfile {
    const positioner = new Positioner(false, true);

    return {
      position: 'absolute',
      place: ({ hot, element, anchor }: PopupPlacementContext) => {
        const rect = anchor instanceof hot.rootWindow.Element ? anchor.getBoundingClientRect() : anchor as DOMRect;
        const list = element.firstElementChild as HTMLElement | null;
        const viewportHeight = element.ownerDocument.documentElement.clientHeight;

        // A list taller than the viewport scrolls in itself. The limit goes on the popup, whose
        // stylesheet lets the list shrink inside it: the list's own height belongs to the listbox,
        // which writes it again on every render.
        element.style.maxHeight = '';

        if (list) {
          list.style.overscrollBehavior = '';

          if (viewportHeight > 0 && element.offsetHeight > viewportHeight) {
            const style = hot.rootWindow.getComputedStyle(element);
            const chrome = element.offsetHeight - element.clientHeight
              + Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);

            element.style.maxHeight = `${viewportHeight - chrome}px`;
            // A wheel or a swipe that reaches the end of the list is not handed on to the page.
            list.style.overscrollBehavior = 'contain';
          }
        }

        positioner.setElement(element).updatePosition({
          left: rect.left - (hot.isLtr() ? LIST_OFFSET_LEFT_LTR : LIST_OFFSET_LEFT_RTL),
          top: rect.top - LIST_OFFSET_TOP,
          width: rect.width,
          height: rect.height,
        });
      },
    };
  }

  /**
   * Takes the option the user chose, also the one already chosen: the condition becomes the value,
   * and the owner hears about it.
   *
   * @param {string} key The key of the chosen condition.
   */
  #onChoose(key: string) {
    const item = this.#items.find(candidate => String(candidate.key) === key);

    if (item) {
      this.options.value = item;
      this.update();
      this.runLocalHooks('select', this.options.value);
    }
  }
}
