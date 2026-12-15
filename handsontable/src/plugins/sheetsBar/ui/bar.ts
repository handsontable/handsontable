import { buildTemplate, type TemplateSpec } from '../../../helpers/dom/template';
import { mixin } from '../../../helpers/object';
import localHooks from '../../../mixins/localHooks';
import * as C from '../../../i18n/constants';
import { addClass, isHTMLElement, setAttribute } from '../../../helpers/dom/element';
import { applyUiContainerTheme } from '../../../utils/uiContainerTheme';
import { A11Y_GROUP, A11Y_LABEL } from '../../../helpers/a11y';
import { isKeyboardActivation } from './activation';
import { DISABLED_CLASS } from './overflow';
import type { IconKey } from '../../../themes/types';
import type { AnnouncementPoliteness } from '../../../utils/a11yAnnouncer';
import type { IconOptions, IconSlotSync } from '../../../themes/engine/icons';
import type { ResolvedSheetsBarControls } from './controlsSettings';

/**
 * The `syncIcon()` slot class of the one icon inside each of the bar's buttons.
 *
 * @type {string}
 */
const BUTTON_ICON_SLOT_CLASS = 'ht-sheets-bar__button-icon';

/**
 * The class of a sizer line that stands for a tab with a mark icon before its name.
 *
 * @type {string}
 */
const SIZER_MARKED_CLASS = 'ht-sheets-bar__tabs-sizer-line--marked';

const TEMPLATE: TemplateSpec = {
  tag: 'div',
  ref: 'container',
  className: 'ht-sheets-bar handsontable',
  children: [{
    tag: 'div',
    className: 'ht-sheets-bar__inner',
    children: [
      {
        tag: 'div',
        ref: 'controls',
        className: 'ht-sheets-bar__controls',
        children: [
          {
            tag: 'button',
            ref: 'addButton',
            className: 'ht-sheets-bar__button ht-sheets-bar__add',
            attrs: { type: 'button' },
          },
          {
            tag: 'button',
            ref: 'allButton',
            className: 'ht-sheets-bar__button ht-sheets-bar__all',
            attrs: { type: 'button' },
          },
        ],
      },
      { tag: 'div', ref: 'tabStrip', className: 'ht-sheets-bar__tabs' },
      { tag: 'div', ref: 'tabsSizer', className: 'ht-sheets-bar__tabs-sizer', attrs: { 'aria-hidden': 'true' } },
      {
        tag: 'div',
        ref: 'pagingSection',
        className: 'ht-sheets-bar__paging',
        attrs: { hidden: '' },
        children: [
          {
            tag: 'button',
            ref: 'pagePrev',
            className: 'ht-sheets-bar__button ht-sheets-bar__page-prev',
            attrs: { type: 'button' },
          },
          {
            tag: 'button',
            ref: 'pageNext',
            className: 'ht-sheets-bar__button ht-sheets-bar__page-next',
            attrs: { type: 'button' },
          },
        ],
      },
    ],
  }],
};

/**
 * References to the bar's DOM elements collected from the template's data-ref markers.
 */
export interface SheetsBarRefs {
  container: HTMLDivElement;
  controls: HTMLDivElement;
  addButton: HTMLButtonElement;
  allButton: HTMLButtonElement;
  tabStrip: HTMLDivElement;
  tabsSizer: HTMLDivElement;
  pagingSection: HTMLDivElement;
  pagePrev: HTMLButtonElement;
  pageNext: HTMLButtonElement;
}

/**
 * Renders the sheets-bar container and its `+` / `≡` controls. Owns installation
 * into a custom `uiContainer`; slot placement is owned by the plugin class.
 */
export class SheetsBarUI {
  /**
   * Registers a callback for a local hook.
   */
  declare addLocalHook: (hookName: string, callback: Function) => SheetsBarUI;
  /**
   * Runs callbacks of a local hook.
   */
  declare runLocalHooks: (...args: unknown[]) => void;
  /**
   * Clears local hooks.
   */
  declare clearLocalHooks: () => void;
  /**
   * The collected element references.
   */
  #refs: SheetsBarRefs | null = null;
  /**
   * The document the bar is built in.
   */
  readonly #rootDocument: Document;
  /**
   * Optional custom host element.
   */
  readonly #uiContainer: HTMLElement | null;
  /**
   * RTL flag of the host grid.
   */
  readonly #isRtl: boolean;
  /**
   * Current theme class name.
   */
  #themeName: string | undefined;
  /**
   * The theme engine's scope class for the grid, `undefined` without the theme engine.
   */
  #themeScopeClassName: string | undefined;
  /**
   * Phrase translation callback.
   */
  readonly #phraseTranslator: (...args: unknown[]) => string;
  /**
   * Accessibility announcement callback.
   */
  readonly #a11yAnnouncer: (message: unknown, politeness?: AnnouncementPoliteness) => void;
  /**
   * Whether the grid emits ARIA attributes.
   */
  readonly #ariaTags: boolean;
  /**
   * Keeps one icon slot of a container in step with the theme (`syncIcon()` bound to the grid).
   * Injected so the UI stays decoupled from the theme engine.
   *
   * @type {Function}
   */
  readonly #syncIcon: IconSlotSync;

  /**
   * Creates the UI and installs it (into `uiContainer` when provided; otherwise the
   * container stays detached for the layout slot to place).
   */
  constructor({
    rootDocument, uiContainer, isRtl, themeName, themeScopeClassName,
    phraseTranslator, a11yAnnouncer, ariaTags, syncIcon,
  }: Record<string, unknown>) {
    this.#rootDocument = rootDocument as Document;
    this.#uiContainer = uiContainer as HTMLElement | null;
    this.#isRtl = isRtl as boolean;
    this.#ariaTags = ariaTags !== false;
    this.#themeName = themeName as string | undefined;
    this.#themeScopeClassName = themeScopeClassName as string | undefined;
    this.#phraseTranslator = phraseTranslator as (...args: unknown[]) => string;
    this.#a11yAnnouncer = a11yAnnouncer as (message: unknown, politeness?: AnnouncementPoliteness) => void;
    this.#syncIcon = syncIcon as IconSlotSync;

    this.#install();
  }

  /**
   * Returns the bar's root container element.
   */
  getContainer(): HTMLElement {
    return (this.#refs as SheetsBarRefs).container;
  }

  /**
   * Returns the tab strip host element (consumed by the TabStrip module).
   */
  getTabStripElement(): HTMLElement {
    return (this.#refs as SheetsBarRefs).tabStrip;
  }

  /**
   * Returns the bar's Tab stops in tab order: the live buttons and the one tab of the strip that
   * holds its stop. Hidden sections, spent paging arrows and the other tabs (`tabindex="-1"`,
   * reached with the arrow keys) are left out.
   *
   * @returns {HTMLElement[]} The controls the focus can land on.
   */
  getFocusableElements(): HTMLElement[] {
    return Array.from(this.getContainer().querySelectorAll<HTMLElement>('button, .ht-sheets-bar__tab'))
      .filter(element => element.closest('[hidden]') === null
        && !element.classList.contains(DISABLED_CLASS)
        && element.tabIndex >= 0);
  }

  /**
   * Returns the collected refs for sibling ui/ modules.
   */
  getRefs(): SheetsBarRefs {
    return this.#refs as SheetsBarRefs;
  }

  /**
   * Announces a message to assistive technology.
   *
   * @param {string} message The message.
   * @param {'assertive'|'polite'} [politeness='assertive'] How urgently it interrupts the screen
   *   reader: a status message passes `'polite'`.
   */
  announce(message: string, politeness: AnnouncementPoliteness = 'assertive'): void {
    this.#a11yAnnouncer(message, politeness);
  }

  /**
   * Translates a phrase key with optional interpolation arguments.
   */
  translate(key: string, args?: unknown): string {
    return this.#phraseTranslator(key, args);
  }

  /**
   * Re-applies the translated control labels, for a grid whose language changed after the
   * bar was built.
   */
  refreshLabels(): void {
    const { addButton, allButton, tabStrip, pagePrev, pageNext } = this.#refs as SheetsBarRefs;

    setAttribute(addButton, [A11Y_LABEL(this.translate(C.SHEETS_BAR_ADD_SHEET))]);
    setAttribute(allButton, [A11Y_LABEL(this.translate(C.SHEETS_BAR_ALL_SHEETS))]);
    setAttribute(pagePrev, [A11Y_LABEL(this.translate(C.SHEETS_BAR_PAGE_PREV))]);
    setAttribute(pageNext, [A11Y_LABEL(this.translate(C.SHEETS_BAR_PAGE_NEXT))]);

    if (this.#ariaTags) {
      setAttribute(tabStrip, [A11Y_LABEL(this.translate(C.SHEETS_BAR_SECTION))]);
    }
  }

  /**
   * Shows or hides the `+` and `≡` buttons one by one. A hidden button is out of the Tab order and
   * out of `getFocusableElements()`, and the section is hidden with no button left in it, so it
   * keeps no padding or divider.
   *
   * @param {ResolvedSheetsBarControls} controls One flag per button.
   */
  setControlsVisible(controls: ResolvedSheetsBarControls): void {
    const { controls: section, addButton, allButton } = this.#refs as SheetsBarRefs;

    addButton.hidden = !controls.addSheet;
    allButton.hidden = !controls.allSheets;
    section.hidden = !controls.addSheet && !controls.allSheets;
  }

  /**
   * Brings the add, all-sheets and paging-arrow icons in step with the theme after a theme
   * change. An icon whose mapping did not move is left alone (`syncIcon()` checks the theme's
   * icons revision), so a color-scheme or density switch rebuilds nothing.
   */
  refreshIcons(): void {
    if (this.#refs) {
      this.#installIcons();
    }
  }

  /**
   * Swaps the theme classes on the container, for a bar in a custom `uiContainer` only. A bar in
   * a layout slot sits inside the grid's root wrapper and takes the theme from it, together with
   * the grid's `colorScheme` and `density`, which the theme engine scopes to that wrapper. A
   * theme class of its own matched the theme's base rules again on the bar and reset both to the
   * theme's defaults, so a dark grid had a light bar. In a `uiContainer` the bar gets the theme
   * engine's scope class beside the theme class for the same reason (`applyUiContainerTheme()`).
   * Pagination does the same.
   *
   * @param {string} [themeName] The grid's theme class.
   * @param {string} [scopeClassName] The theme engine's scope class for the grid.
   */
  updateTheme(themeName?: string, scopeClassName?: string): void {
    this.#themeName = themeName;
    this.#themeScopeClassName = scopeClassName;

    if (this.#uiContainer) {
      applyUiContainerTheme(this.getContainer(), themeName, scopeClassName);
    }
  }

  /**
   * Scrolls the bar just far enough to show a focused element whole, when the bar is narrower than its minimum
   * and scrolls inside the grid's container. The browser's own focus scroll leaves an element that is partly in
   * view where it is, so a control the keyboard reached could stay cut at the bar's edge. The element is measured
   * by its fractional box, and the offset is rounded away from it, because `scrollLeft` snaps to whole pixels.
   * Only keyboard focus is revealed (`:focus-visible`): the browser does not scroll for a press either, and a
   * scroll between a press and its release moved the clicked tab away, so the click landed elsewhere.
   *
   * @param {EventTarget|null} target The element that took the focus.
   */
  #revealInBar(target: EventTarget | null): void {
    const container = this.getContainer();

    if (!isHTMLElement(target) || container.scrollWidth <= container.clientWidth
      || !target.matches(':focus-visible')) {
      return;
    }

    const barBox = container.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    const start = box.left - barBox.left - container.clientLeft;
    const end = start + box.width;

    if (start < 0) {
      container.scrollLeft = Math.floor(container.scrollLeft + start);
    } else if (end > container.clientWidth) {
      container.scrollLeft = Math.ceil(container.scrollLeft + end - container.clientWidth);
    }
  }

  /**
   * Gives the tabs pane the minimum width of the widest tab. A hidden, zero-height sizer in the bar's row spans
   * the tabs pane and the paging arrows and holds one line per sheet name, with a tab's padding, gap and
   * chevron plus the arrows' width around it, so the browser sizes the pane to the widest name in the tab's own
   * font, whatever the theme, density or loaded font, with nothing measured in script. The lines are rebuilt
   * only when the names change.
   *
   * @param {string[]} names The sheet names, in tab order.
   * @param {boolean[]} [marked] Whether each tab shows a mark icon before its name, in tab order.
   */
  setTabLabels(names: string[], marked: boolean[] = []): void {
    const sizer = this.#refs?.tabsSizer;

    if (!sizer) {
      return;
    }

    const lines = Array.from(sizer.children);
    const isCurrent = lines.length === names.length && lines.every((line, index) => (
      line.textContent === names[index] && line.classList.contains(SIZER_MARKED_CLASS) === (marked[index] === true)
    ));

    if (isCurrent) {
      return;
    }

    sizer.replaceChildren(...names.map((name, index) => {
      const line = this.#rootDocument.createElement('div');

      line.textContent = name;

      if (marked[index] === true) {
        line.className = SIZER_MARKED_CLASS;
      }

      return line;
    }));
  }

  /**
   * Removes the UI from the DOM and clears local hooks. Idempotent — a second call is a
   * no-op, since `getContainer()` reads refs the first call already dropped.
   */
  destroy(): void {
    if (this.#refs === null) {
      return;
    }

    this.clearLocalHooks();
    this.getContainer().remove();
    this.#refs = null;
  }

  /**
   * Builds the DOM from the template, labels the controls, wires click listeners,
   * and mounts into the custom container when one was provided. The button icons are
   * mask-image glyphs supplied by the theme stylesheets, with dedicated mirrored
   * variants selected by the `dir` attribute set on the container under RTL.
   */
  #install(): void {
    const elements = buildTemplate(TEMPLATE, this.#rootDocument);

    this.#refs = elements.refs as unknown as SheetsBarRefs;

    const { container, addButton, allButton, tabStrip, pagePrev, pageNext } = this.#refs;

    container.setAttribute('dir', this.#isRtl ? 'rtl' : 'ltr');

    // The icon buttons have no text, so their labels are their names and stay whatever the
    // `ariaTags` setting says; the roles and states are what it switches off.
    setAttribute(addButton, [A11Y_LABEL(this.translate(C.SHEETS_BAR_ADD_SHEET))]);
    setAttribute(allButton, [A11Y_LABEL(this.translate(C.SHEETS_BAR_ALL_SHEETS))]);
    setAttribute(pagePrev, [A11Y_LABEL(this.translate(C.SHEETS_BAR_PAGE_PREV))]);
    setAttribute(pageNext, [A11Y_LABEL(this.translate(C.SHEETS_BAR_PAGE_NEXT))]);

    if (this.#ariaTags) {
      setAttribute(allButton, [['aria-haspopup', 'menu'], ['aria-expanded', 'false']]);
      setAttribute(tabStrip, [A11Y_GROUP(), A11Y_LABEL(this.translate(C.SHEETS_BAR_SECTION))]);
    }

    addButton.addEventListener('click', () => this.runLocalHooks('addSheetClick'));
    allButton.addEventListener('click', event => this.runLocalHooks('allSheetsClick', isKeyboardActivation(event)));
    container.addEventListener('focusin', event => this.#revealInBar(event.target));

    this.#installIcons();

    if (this.#uiContainer) {
      this.#uiContainer.appendChild(elements.fragment);
      addClass(container, 'handsontable');
      applyUiContainerTheme(container, this.#themeName, this.#themeScopeClassName);
    }
  }

  /**
   * Installs the icon elements into the add, all-sheets and paging buttons, or re-applies the
   * theme's mapping to the ones already there. Safe to call repeatedly: `syncIcon()` keeps
   * exactly one icon per button.
   */
  #installIcons(): void {
    const { addButton, allButton, pagePrev, pageNext } = this.#refs as SheetsBarRefs;
    const map: Array<[HTMLElement, IconKey, IconOptions?]> = [
      [addButton, 'plus'],
      [allButton, 'menuList'],
      [pagePrev, 'arrowLeft', { flipInRtl: true }],
      [pageNext, 'arrowRight', { flipInRtl: true }],
    ];

    map.forEach(([button, name, options]) => {
      this.#syncIcon(button, BUTTON_ICON_SLOT_CLASS, name, options);
    });
  }
}

mixin(SheetsBarUI, localHooks);
