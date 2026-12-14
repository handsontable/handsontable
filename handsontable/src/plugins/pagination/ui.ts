import { buildTemplate, type TemplateSpec } from '../../helpers/dom/template';
import { mixin } from '../../helpers/object';
import localHooks from '../../mixins/localHooks';
import * as C from '../../i18n/constants';
import {
  addClass,
  removeClass,
  setAttribute,
} from '../../helpers/dom/element';
import { A11Y_DISABLED, A11Y_HIDDEN, A11Y_LABEL } from '../../helpers/a11y';
import { applyUiContainerTheme } from '../../utils/uiContainerTheme';
import type { IconKey } from '../../themes/types';
import type { IconSlotSync } from '../../themes/engine/icons';
import { createNativeSelect, SELECT_ARROW_ICON_CLASS_NAME } from '../../utils/ui/select/nativeSelect';
import { BUTTON_ICON_CLASS, createButton } from '../../utils/ui/controls/button';
import type { ButtonHandle } from '../../utils/ui/controls/types';
import type { NativeSelectHandle, SelectOption } from '../../utils/ui/select/types';
import type { UiContext } from '../../utils/ui/types';

/**
 * The `syncIcon()` slot class of the one icon inside each navigation button and inside the
 * page-size select's box.
 *
 * @type {string}
 */
const ICON_SLOT_CLASS = 'ht-page-icon';

/**
 * The class the page-size select's box keeps from the 19.x markup, where it was the pager's own
 * wrapper around the select.
 *
 * @type {string}
 */
const SELECT_BOX_LEGACY_CLASS_NAME = 'ht-page-size-section__select-wrapper';

/**
 * The class of the block that holds the body open while there are no rows to draw.
 *
 * @type {string}
 */
const EMPTY_BODY_RESERVE_CLASS_NAME = 'ht-pagination-placeholder';

/**
 * The height, in pixels, the body keeps while there are no rows. The same value the
 * `emptyDataState` placeholder uses, so turning that plugin on does not move the pager.
 *
 * @type {number}
 */
const EMPTY_BODY_RESERVE_HEIGHT = 150;

/**
 * The navigation buttons, in document order, with the classes the 19.x markup gave them, the icon each
 * shows, the phrase that names it, the local hook its click runs, and whether it goes before the page
 * label.
 */
const NAVIGATION_BUTTONS: ReadonlyArray<{
  ref: 'first' | 'prev' | 'next' | 'last';
  className: string;
  icon: IconKey;
  phrase: string;
  hook: string;
  beforeLabel: boolean;
}> = [
  {
    ref: 'first',
    className: 'ht-page-first',
    icon: 'arrowLeftWithBar',
    phrase: C.PAGINATION_FIRST_PAGE,
    hook: 'firstPageClick',
    beforeLabel: true,
  },
  {
    ref: 'prev',
    className: 'ht-page-prev',
    icon: 'arrowLeft',
    phrase: C.PAGINATION_PREV_PAGE,
    hook: 'prevPageClick',
    beforeLabel: true,
  },
  {
    ref: 'next',
    className: 'ht-page-next',
    icon: 'arrowRight',
    phrase: C.PAGINATION_NEXT_PAGE,
    hook: 'nextPageClick',
    beforeLabel: false,
  },
  {
    ref: 'last',
    className: 'ht-page-last',
    icon: 'arrowRightWithBar',
    phrase: C.PAGINATION_LAST_PAGE,
    hook: 'lastPageClick',
    beforeLabel: false,
  },
];

type NavigationButtonRef = typeof NAVIGATION_BUTTONS[number]['ref'];

/**
 * The class every navigation button keeps from the 19.x markup.
 *
 * @type {string}
 */
const NAVIGATION_BUTTON_CLASS_NAME = 'ht-page-navigation-section__button';

const TEMPLATE: TemplateSpec = {
  tag: 'div',
  ref: 'container',
  className: 'ht-pagination handsontable',
  children: [{
    tag: 'div',
    className: 'ht-pagination__inner',
    children: [
      {
        tag: 'div',
        ref: 'pageSizeSection',
        className: 'ht-page-size-section',
        children: [
          { tag: 'span', ref: 'pageSizeLabel', className: 'ht-page-size-section__label' },
        ],
      },
      { tag: 'div', ref: 'pageCounterSection', className: 'ht-page-counter-section' },
      {
        tag: 'nav',
        ref: 'pageNavSection',
        className: 'ht-page-navigation-section',
        // The four buttons are built with the shared button control and placed around the label in
        // `#createNavigationButtons()`.
        children: [
          { tag: 'span', ref: 'pageNavLabel', className: 'ht-page-navigation-section__label' },
        ],
      },
    ],
  }],
};

interface PaginationRefs {
  container: HTMLDivElement;
  first: HTMLButtonElement;
  prev: HTMLButtonElement;
  next: HTMLButtonElement;
  last: HTMLButtonElement;
  pageSizeSection: HTMLDivElement;
  pageCounterSection: HTMLDivElement;
  pageNavSection: HTMLElement;
  pageNavLabel: HTMLSpanElement;
  pageSizeLabel: HTMLSpanElement;
}

/**
 * PaginationUI is a UI component that renders and manages pagination controls.
 * It handles user interactions (navigation and page size changes), and exposes methods to
 * toggle visibility of pagination sections and update the state of the pagination controls.
 *
 * @private
 * @class PaginationUI
 */
export class PaginationUI {
  /**
   * Triggers registered local hooks with the given hook name and arguments.
   */
  declare runLocalHooks: (...args: unknown[]) => void;
  /**
   * Registers a callback to be executed when the specified local hook fires.
   */
  declare addLocalHook: (hookName: string, callback: Function) => PaginationUI;
  /**
   * The root element where the pagination UI will be installed.
   *
   * @type {HTMLElement}
   */
  readonly #rootElement: HTMLElement;
  /**
   * The container element where the pagination UI will be installed.
   * If not provided, the pagination container will be injected after the root element.
   *
   * @type {HTMLElement}
   */
  readonly #uiContainer: HTMLElement | null;
  /**
   * Indicates if the UI is in RTL mode.
   *
   * @type {boolean}
   */
  readonly #isRtl: boolean = false;
  /**
   * The references to the UI elements.
   *
   * @type {object}
   */
  #refs: PaginationRefs | null = null;
  /**
   * The empty block that keeps the body of a grid with no rows from collapsing.
   *
   * @type {HTMLElement | null}
   */
  #emptyBodyReserve: HTMLElement | null = null;
  /**
   * The table holder the last `syncEmptyBodyReserve()` call named, and whether it asked for the block.
   * Kept so a change of the pager's visibility can re-apply the block without waiting for a render.
   *
   * @type {{ holder: HTMLElement | null, needed: boolean }}
   */
  #emptyBodyReserveRequest: { holder: HTMLElement | null; needed: boolean } = { holder: null, needed: false };
  /**
   * The name of the current theme.
   *
   * @type {string | undefined}
   */
  #themeName: string | undefined;
  /**
   * The theme engine's scope class for the grid, `undefined` without the theme engine.
   */
  #themeScopeClassName: string | undefined;
  /**
   * A function to translate phrases used in the UI.
   *
   * @type {function(string): string}
   */
  readonly #phraseTranslator: (...args: unknown[]) => string;
  /**
   * A function allowing to announce accessibility messages.
   *
   * @type {function(string): void}
   */
  readonly #a11yAnnouncer: (message: unknown) => void;
  /**
   * Keeps one icon slot of a container in step with the theme (`syncIcon()` bound to the grid).
   * Injected so the UI stays decoupled from the theme engine.
   *
   * @type {Function}
   */
  readonly #syncIcon: IconSlotSync;
  /**
   * The context the shared UI layer builds the page-size select with.
   *
   * @type {UiContext}
   */
  readonly #uiContext: UiContext;
  /**
   * The id of the page-size select, unique in the document.
   *
   * @type {string}
   */
  readonly #pageSizeSelectId: string;
  /**
   * The page-size select (`createNativeSelect()`).
   *
   * @type {NativeSelectHandle | null}
   */
  #pageSizeSelect: NativeSelectHandle | null = null;
  /**
   * The navigation buttons (`createButton()`), by the ref they fill.
   */
  #navigationButtons: Map<NavigationButtonRef, ButtonHandle> = new Map();

  /**
   * Initializes the pagination UI by creating DOM elements, applying layout settings, and registering event listeners.
   */
  constructor({
    rootElement,
    uiContainer,
    isRtl,
    themeName,
    themeScopeClassName,
    phraseTranslator,
    a11yAnnouncer,
    syncIcon,
    uiContext,
    pageSizeSelectId,
  }: Record<string, unknown>) {
    this.#rootElement = rootElement as HTMLElement;
    this.#uiContainer = uiContainer as HTMLElement | null;
    this.#isRtl = isRtl as boolean;
    this.#themeName = themeName as string | undefined;
    this.#themeScopeClassName = themeScopeClassName as string | undefined;
    this.#phraseTranslator = phraseTranslator as (...args: unknown[]) => string;
    this.#a11yAnnouncer = a11yAnnouncer as (message: unknown) => void;
    this.#syncIcon = syncIcon as IconSlotSync;
    this.#uiContext = uiContext as UiContext;
    this.#pageSizeSelectId = pageSizeSelectId as string;

    this.install();
  }

  /**
   * Creates the pagination UI elements and sets up event listeners.
   */
  install() {
    if (this.#refs?.container) {
      return;
    }

    const elements = buildTemplate(TEMPLATE, this.#rootElement.ownerDocument);
    const refs = elements.refs as unknown as PaginationRefs;
    const {
      container,
      pageSizeSection,
      pageSizeLabel,
    } = refs;

    this.#refs = refs;

    container.setAttribute('dir', this.#isRtl ? 'rtl' : 'ltr');
    container.tabIndex = -1;

    this.#createNavigationButtons(refs);

    const pageSizeSelect = this.#createPageSizeSelect();

    // The select's own hidden label names it. The visible text says the same, so a screen reader
    // reading the page would hear the phrase twice; it is kept for the eye only.
    if (this.#uiContext.ariaTags) {
      setAttribute(pageSizeLabel, [A11Y_HIDDEN()]);
    }

    pageSizeSection.appendChild(pageSizeSelect.element);
    pageSizeSelect.onChange((selected) => {
      const value = selected === 'auto' ? 'auto' : Number.parseInt(selected, 10);

      this.runLocalHooks('pageSizeChange', value);
    });

    this.#installIcons();

    this.setCounterSectionVisibility(false);
    this.setNavigationSectionVisibility(false);
    this.setPageSizeSectionVisibility(false);

    if (this.#uiContainer) {
      this.#uiContainer.appendChild(elements.fragment);

      addClass(container, 'handsontable');
      applyUiContainerTheme(container, this.#themeName, this.#themeScopeClassName);
    }

    // Without a custom `uiContainer`, the LayoutManager owns placement: it appends the container
    // into the bottom slot when the plugin registers it. The element stays detached until then.
  }

  /**
   * Builds the four navigation buttons through the shared UI layer and places them around the
   * navigation label, in the order the 19.x markup had: first, previous, the label, next, last. Each is
   * a ghost icon-only button that keeps its 19.x classes; `_pagination.scss` keeps drawing it from the
   * `--ht-pagination-button-*` tokens. The click runs the button's local hook unless the button is
   * disabled.
   *
   * @param {PaginationRefs} refs The references the template built; the buttons are added to them.
   */
  #createNavigationButtons(refs: PaginationRefs): void {
    const { pageNavSection, pageNavLabel } = refs;

    NAVIGATION_BUTTONS.forEach(({ ref, className, icon, phrase, hook, beforeLabel }) => {
      const handle = createButton({
        ...this.#uiContext,
        label: this.#phraseTranslator(phrase),
        variant: 'ghost',
        icon,
        iconOnly: true,
        flipInRtl: true,
        className: `${NAVIGATION_BUTTON_CLASS_NAME} ${className}`,
        iconClassName: ICON_SLOT_CLASS,
      });
      const button = handle.element as HTMLButtonElement;

      handle.onActivate(() => this.runLocalHooks(hook));
      pageNavSection.insertBefore(button, beforeLabel ? pageNavLabel : null);
      refs[ref] = button;
      this.#navigationButtons.set(ref, handle);
    });
  }

  /**
   * Builds the page-size select through the shared UI layer. The section's visible label stays, so
   * the select's own `label` is hidden from the eye and names it for a screen reader. The box keeps
   * the class of the wrapper it replaced, and the arrow the pager's icon slot class, so the theme
   * refresh finds the layer's arrow instead of adding a second one.
   *
   * @returns {NativeSelectHandle}
   */
  #createPageSizeSelect(): NativeSelectHandle {
    const pageSizeSelect = createNativeSelect({
      ...this.#uiContext,
      id: this.#pageSizeSelectId,
      label: this.#phraseTranslator(C.PAGINATION_PAGE_SIZE_SECTION),
      hideLabel: true,
      options: [],
    });

    pageSizeSelect.control.name = 'pageSize';
    pageSizeSelect.control.setAttribute('data-hot-input', '');
    addClass(pageSizeSelect.controlBox, SELECT_BOX_LEGACY_CLASS_NAME);
    pageSizeSelect.controlBox.querySelector('.ht-field__icon')!.classList.add(ICON_SLOT_CLASS);

    this.#pageSizeSelect = pageSizeSelect;

    return pageSizeSelect;
  }

  /**
   * Disables or enables navigation buttons. The `--disabled` class stays from the 19.x markup, beside
   * the native `disabled` attribute the button control sets.
   *
   * @param {string[]} refs The buttons.
   * @param {boolean} disabled The new state.
   */
  #setNavigationButtonsDisabled(refs: NavigationButtonRef[], disabled: boolean): void {
    refs.forEach((ref) => {
      const handle = this.#navigationButtons.get(ref)!;

      if (disabled) {
        addClass(handle.element, `${NAVIGATION_BUTTON_CLASS_NAME}--disabled`);
      } else {
        removeClass(handle.element, `${NAVIGATION_BUTTON_CLASS_NAME}--disabled`);
      }

      handle.setDisabled(disabled);
    });
  }

  /**
   * Gets the pagination element.
   *
   * @returns {HTMLElement} The pagination element.
   */
  getContainer(): HTMLDivElement {
    return this.#refs!.container;
  }

  /**
   * Brings the icons in step with the theme after a theme change. An icon whose mapping did not
   * move is left alone (`syncIcon()` checks the theme's icons revision), so a color-scheme or
   * density switch rebuilds nothing.
   */
  refreshIcons() {
    if (this.#refs) {
      this.#installIcons();
    }
  }

  /**
   * Installs the icon elements into the navigation buttons and the page-size select's caret, or
   * re-applies the theme's mapping to the ones already there. Safe to call repeatedly:
   * `syncIcon()` keeps exactly one icon per slot.
   */
  #installIcons() {
    const refs = this.#refs!;

    // A rebuilt icon carries only the classes passed here, so the button's own icon class goes too.
    NAVIGATION_BUTTONS.forEach(({ ref, icon }) => {
      this.#syncIcon(refs[ref], ICON_SLOT_CLASS, icon, { flipInRtl: true, className: BUTTON_ICON_CLASS });
    });

    this.#syncIcon(this.#pageSizeSelect!.controlBox, ICON_SLOT_CLASS, 'arrowDown', {
      className: SELECT_ARROW_ICON_CLASS_NAME,
    });
  }

  /**
   * Gets the focusable elements.
   *
   * @returns {HTMLElement[]} The focusable elements.
   */
  getFocusableElements(): HTMLElement[] {
    const {
      first,
      prev,
      next,
      last,
    } = this.#refs!;

    return [
      this.#pageSizeSelect!.control,
      first,
      prev,
      next,
      last,
    ].filter(element => !element.disabled);
  }

  /**
   * Updates the theme of the pagination container. In a custom `uiContainer` the container gets the theme
   * engine's scope class beside the theme class, so it follows the grid's `colorScheme` and `density`
   * (`applyUiContainerTheme()`).
   *
   * @param {string | false | undefined} themeName The name of the theme to use.
   * @param {string} [scopeClassName] The theme engine's scope class for the grid.
   * @returns {PaginationUI} The instance of the PaginationUI for method chaining.
   */
  updateTheme(themeName: string | undefined, scopeClassName?: string): PaginationUI {
    this.#themeName = themeName;
    this.#themeScopeClassName = scopeClassName;

    if (this.#uiContainer) {
      applyUiContainerTheme(this.#refs!.container, this.#themeName, scopeClassName);
    }

    return this;
  }

  /**
   * Gets the height of the pagination container element.
   *
   * @returns {number}
   */
  getHeight(): number {
    return this.#refs!.container.offsetHeight;
  }

  /**
   * Updates the state of the pagination UI.
   *
   * @param {object} state The pagination state.
   * @param {number} state.currentPage The current page number.
   * @param {number} state.totalPages The total number of pages.
   * @param {number} state.firstVisibleRowIndex The index of the first visible row on the current page.
   * @param {number} state.lastVisibleRowIndex The index of the last visible row on the current page.
   * @param {number} state.totalRenderedRows The total number of renderable rows.
   * @param {Array<number | 'auto'>} state.pageSizeList The list of available page sizes.
   * @param {number} state.pageSize The current page size.
   * @param {boolean} state.autoPageSize Indicates if the page size is set to 'auto'.
   * @param {number} [state.counterStartRow] Optional 1-based start row for the counter (e.g. dataProvider mode).
   * @param {number} [state.counterEndRow] Optional 1-based end row for the counter (e.g. dataProvider mode).
   * @param {boolean} [state.announcePage] Whether to announce the page to screen readers. The plugin sets it
   * only when the page or the page count changed, so a recompute that changes neither stays silent.
   * @returns {PaginationUI} The instance of the PaginationUI for method chaining.
   */
  updateState({
    currentPage,
    totalPages,
    firstVisibleRowIndex,
    lastVisibleRowIndex,
    totalRenderedRows,
    pageSizeList,
    pageSize,
    autoPageSize,
    counterStartRow,
    counterEndRow,
    announcePage,
  }: Record<string, unknown>): PaginationUI {
    const {
      first,
      prev,
      next,
      last,
      pageCounterSection,
      pageNavSection,
      pageNavLabel,
      pageSizeLabel,
    } = this.#refs!;
    const pageSizeSelect = this.#pageSizeSelect!;

    const counterStart = counterStartRow ?? (firstVisibleRowIndex as number) + 1;
    const counterEnd = counterEndRow ?? (lastVisibleRowIndex as number) + 1;

    const counterSectionText = this.#phraseTranslator(C.PAGINATION_COUNTER_SECTION, {
      start: counterStart,
      end: counterEnd,
      total: totalRenderedRows,
    });
    const navLabelText = this.#phraseTranslator(C.PAGINATION_NAV_SECTION, {
      currentPage,
      totalPages,
    });
    const pageSizeLabelText = this.#phraseTranslator(C.PAGINATION_PAGE_SIZE_SECTION);

    pageCounterSection.textContent = counterSectionText;
    pageNavLabel.textContent = navLabelText;
    pageSizeLabel.textContent = `${pageSizeLabelText}:`;
    pageSizeSelect.label.textContent = pageSizeLabelText;

    setAttribute(pageNavSection, [
      ...([A11Y_LABEL(this.#phraseTranslator(C.PAGINATION_SECTION))]),
    ]);

    if (announcePage === true) {
      this.#a11yAnnouncer(navLabelText);
    }

    const autoLabel = this.#phraseTranslator(C.PAGINATION_PAGE_SIZE_AUTO);
    const options: SelectOption[] = (pageSizeList as unknown[]).map(pageSizeItem => ({
      value: String(pageSizeItem ?? ''),
      label: String((pageSizeItem === 'auto' ? autoLabel : pageSizeItem) ?? ''),
    }));
    const selectedItem = (pageSizeList as unknown[]).find(pageSizeItem => (
      (autoPageSize && pageSizeItem === 'auto') ||
      (!autoPageSize && pageSizeItem === pageSize)
    ));

    pageSizeSelect.setOptions(options);

    // With no item matching the page size, the select shows the first one, as a rebuilt list does.
    if (options.length > 0) {
      pageSizeSelect.setValue(selectedItem === undefined ? options[0].value : String(selectedItem));
    }

    const isFirstPage = currentPage === 1;
    const isLastPage = currentPage === totalPages;

    if (pageNavSection.style.display !== 'none') {
      const activeElement = this.#rootElement.ownerDocument.activeElement;

      this.#setNavigationButtonsDisabled(['first', 'prev'], isFirstPage);
      this.#setNavigationButtonsDisabled(['next', 'last'], isLastPage);

      if ([first, prev, next, last].includes(activeElement as HTMLButtonElement)) {
        if (prev.disabled) {
          next.focus();

        } else if (next.disabled) {
          prev.focus();
        }
      }
    }

    NAVIGATION_BUTTONS.forEach(({ ref, phrase }) => {
      this.#navigationButtons.get(ref)!.setLabel(this.#phraseTranslator(phrase));
    });
    setAttribute(first, [A11Y_DISABLED(isFirstPage)]);
    setAttribute(prev, [A11Y_DISABLED(isFirstPage)]);
    setAttribute(next, [A11Y_DISABLED(isLastPage)]);
    setAttribute(last, [A11Y_DISABLED(isLastPage)]);

    return this;
  }

  /**
   * Sets the visibility of the page size section.
   *
   * @param {boolean} isVisible True to show the page size section, false to hide it.
   * @returns {PaginationUI} The instance of the PaginationUI for method chaining.
   */
  setPageSizeSectionVisibility(isVisible: boolean): PaginationUI {
    const {
      pageSizeSection,
    } = this.#refs!;

    pageSizeSection.style.display = isVisible ? '' : 'none';
    this.#pageSizeSelect!.setDisabled(!isVisible);

    this.#updateContainerVisibility();

    return this;
  }

  /**
   * Sets the visibility of the page counter section.
   *
   * @param {boolean} isVisible True to show the page size section, false to hide it.
   * @returns {PaginationUI} The instance of the PaginationUI for method chaining.
   */
  setCounterSectionVisibility(isVisible: boolean): PaginationUI {
    this.#refs!.pageCounterSection.style.display = isVisible ? '' : 'none';
    this.#updateContainerVisibility();

    return this;
  }

  /**
   * Sets the visibility of the page navigation section.
   *
   * @param {boolean} isVisible True to show the page size section, false to hide it.
   * @returns {PaginationUI} The instance of the PaginationUI for method chaining.
   */
  setNavigationSectionVisibility(isVisible: boolean): PaginationUI {
    const {
      pageNavSection,
    } = this.#refs!;

    pageNavSection.style.display = isVisible ? '' : 'none';
    this.#navigationButtons.forEach(handle => handle.setDisabled(!isVisible));

    this.#updateContainerVisibility();

    return this;
  }

  /**
   * Updates the visibility of the pagination container based on the visibility of its sections.
   */
  #updateContainerVisibility() {
    const {
      container,
      pageSizeSection,
      pageCounterSection,
      pageNavSection,
    } = this.#refs!;

    const isSectionVisible = (
      pageSizeSection.style.display !== 'none' ||
      pageCounterSection.style.display !== 'none' ||
      pageNavSection.style.display !== 'none'
    );

    // adds or removes the corner around the Handsontable root element
    if (!this.#uiContainer) {
      if (isSectionVisible) {
        addClass(this.#rootElement.querySelector('.ht-wrapper')!, 'htPagination');
      } else {
        removeClass(this.#rootElement.querySelector('.ht-wrapper')!, 'htPagination');
      }
    }

    container.style.display = isSectionVisible ? '' : 'none';
    this.#applyEmptyBodyReserve();
  }

  /**
   * Removes the pagination UI elements from the DOM and clears the refs. Without a custom
   * `uiContainer` it also takes the `htPagination` marker off the root wrapper, which
   * `#updateContainerVisibility()` adds while a section is visible.
   */
  destroy() {
    if (!this.#uiContainer) {
      const wrapper = this.#rootElement.querySelector('.ht-wrapper');

      if (wrapper) {
        removeClass(wrapper as HTMLElement, 'htPagination');
      }
    }

    this.#emptyBodyReserve?.remove();
    this.#emptyBodyReserve = null;
    this.#emptyBodyReserveRequest = { holder: null, needed: false };
    this.#pageSizeSelect?.destroy();
    this.#pageSizeSelect = null;
    this.#navigationButtons.forEach(handle => handle.destroy());
    this.#navigationButtons.clear();
    this.#refs?.container.remove();
    this.#refs = null;
  }

  /**
   * Keeps an empty block in the table holder while the grid has no rows to draw, so a root whose
   * height is free does not collapse to its column headers and leave the pager touching them.
   * Removes the block as soon as it is not needed, and does not add it while every section of the
   * pager is hidden, because then there is no pager to separate from the headers. A later change
   * of the pager's visibility applies the same request again.
   *
   * @param {HTMLElement} holder The table holder.
   * @param {boolean} needed Whether the grid should reserve the body space now.
   */
  syncEmptyBodyReserve(holder: HTMLElement, needed: boolean) {
    this.#emptyBodyReserveRequest = { holder, needed };
    this.#applyEmptyBodyReserve();
  }

  /**
   * Adds or removes the empty block according to the last request and the pager's visibility.
   */
  #applyEmptyBodyReserve() {
    const { holder, needed } = this.#emptyBodyReserveRequest;

    if (!holder || !needed || this.#refs?.container.style.display === 'none') {
      this.#emptyBodyReserve?.remove();
      this.#emptyBodyReserve = null;

      return;
    }

    if (!this.#emptyBodyReserve) {
      this.#emptyBodyReserve = holder.ownerDocument.createElement('div');
      this.#emptyBodyReserve.classList.add(EMPTY_BODY_RESERVE_CLASS_NAME);
      this.#emptyBodyReserve.style.width = '100%';
      this.#emptyBodyReserve.style.height = `${EMPTY_BODY_RESERVE_HEIGHT}px`;
    }

    if (this.#emptyBodyReserve.parentElement !== holder) {
      holder.appendChild(this.#emptyBodyReserve);
    }
  }
}

mixin(PaginationUI, localHooks);
