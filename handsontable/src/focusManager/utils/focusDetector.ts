import type { HotInstance } from '../../core/types';
import { getDeepActiveElement, isHTMLElement } from '../../helpers/dom/element';
import { getGridTreeElement } from '../../utils/gridTreeElement';
import { FOCUS_SOURCES } from '../constants';

/**
 * @typedef {object} FocusDetector
 * @property {function(): void} activate Activates the focus detector.
 * @property {function(): void} deactivate Deactivates the focus detector.
 * @property {function(): void} destroy Destroys the focus detector.
 */
/**
 * @typedef {object} TabEntry
 * @property {function(): void} arm Makes the entry a Tab stop.
 * @property {function(): void} disarm Takes the entry out of the Tab order.
 * @property {function(): void} destroy Gives back what the entry changed on an element that stays.
 */
type TabEntry = {
  arm: () => void;
  disarm: () => void;
  destroy: () => void;
};

/**
 * Installs a focus detector module. The module appends two catcher elements into the DOM side by side.
 * When the first catcher is focused, then it means that a user entered to the component using the TAB key
 * from the element above. When the second catcher is focused, a user enters to the component from
 * the element below the table.
 *
 * When the top catcher sits right before the grid's root element, the grid's `treegrid` element (the
 * tables' wrapper, the first child of the root element) takes the Tab entry from above instead, and the
 * top catcher is never focusable. Chromium exposes every focusable element to assistive technology, so an
 * armed catcher in front of the grid was read as an empty item ("blank" in NVDA's browse mode) where the
 * table should be. The root element itself is not the entry: it carries no role, so a focusable root
 * would be the same empty item in front of the `treegrid`.
 *
 * @param {Handsontable} hot The Handsontable instance.
 * @param {HTMLElement} wrapperElement The wrapper element to install the focus detector into.
 * @returns {FocusDetector}
 */
export function installFocusDetector(hot: HotInstance, wrapperElement: HTMLElement) {
  const inputTrapTop = createInputElement(hot, FOCUS_SOURCES.TAB_FROM_ABOVE);
  const inputTrapBottom = createInputElement(hot, FOCUS_SOURCES.TAB_FROM_BELOW);

  wrapperElement.prepend(inputTrapTop);
  wrapperElement.append(inputTrapBottom);

  const rootElement = hot.rootElement;
  const topEntry = isHTMLElement(rootElement) && inputTrapTop.nextElementSibling === rootElement ?
    createRootEntry(hot, getGridTreeElement(hot)) :
    createCatcherEntry(inputTrapTop);
  const bottomEntry = createCatcherEntry(inputTrapBottom);

  return {
    /**
     * Activates the detector by making both entries Tab stops.
     */
    activate() {
      topEntry.arm();
      bottomEntry.arm();
    },
    /**
     * Deactivates the detector by taking both entries out of the Tab order.
     */
    deactivate() {
      topEntry.disarm();
      bottomEntry.disarm();
    },
    /**
     * Destroys the focus detector.
     */
    destroy() {
      topEntry.destroy();
      bottomEntry.destroy();
      inputTrapTop.remove();
      inputTrapBottom.remove();
    },
  };
}

/**
 * Creates a Tab entry that is the catcher element itself: armed with `tabindex="0"`, disarmed with
 * `tabindex="-1"`.
 *
 * @param {HTMLElement} catcher The catcher element.
 * @returns {TabEntry}
 */
function createCatcherEntry(catcher: HTMLElement): TabEntry {
  return {
    arm: () => {
      catcher.tabIndex = 0;
    },
    disarm: () => {
      catcher.tabIndex = -1;
    },
    destroy: () => {},
  };
}

/**
 * Creates the Tab entry from above that is the grid's `treegrid` element. Armed, the element is a Tab stop
 * (`tabindex="0"`) that names its focus source (`data-ht-focus-source="tab_from_above"`), so the scope
 * manager reads it the way it reads a catcher. Disarmed, the element gets back the `tabindex` it had before
 * (none by default) and loses the focus source, so a click or a programmatic focus is never a Tab entry,
 * and Shift+Tab from a cell skips it. An element that holds the focus while it is disarmed keeps
 * `tabindex="-1"`, because removing the attribute from the focused element would drop the focus.
 *
 * @param {Handsontable} hot The Handsontable instance.
 * @param {HTMLElement} entryElement The grid's `treegrid` element.
 * @returns {TabEntry}
 */
function createRootEntry(hot: HotInstance, entryElement: HTMLElement): TabEntry {
  const initialTabIndex = entryElement.getAttribute('tabindex');

  /**
   * Gives the element back the `tabindex` attribute it had before the detector was installed.
   */
  const restoreTabIndex = () => {
    if (initialTabIndex === null) {
      entryElement.removeAttribute('tabindex');
    } else {
      entryElement.setAttribute('tabindex', initialTabIndex);
    }
  };

  return {
    arm: () => {
      entryElement.tabIndex = 0;
      entryElement.dataset.htFocusSource = FOCUS_SOURCES.TAB_FROM_ABOVE;
    },
    disarm: () => {
      delete entryElement.dataset.htFocusSource;

      if (initialTabIndex === null && getDeepActiveElement(hot.rootDocument) === entryElement) {
        entryElement.tabIndex = -1;
      } else {
        restoreTabIndex();
      }
    },
    destroy: () => {
      delete entryElement.dataset.htFocusSource;
      restoreTabIndex();
    },
  };
}

/**
 * Creates a new catcher element. It carries no `tabindex` until a Tab entry arms it.
 *
 * @param {Handsontable} hot The Handsontable instance.
 * @param {'from_above' | 'from_below'} focusSource The source of the focus event.
 * @returns {HTMLElement}
 */
function createInputElement(hot: HotInstance, focusSource: string) {
  const rootDocument = hot.rootDocument;
  const catcher = rootDocument.createElement('div');

  catcher.style.display = 'none';
  catcher.classList.add('htFocusCatcher');
  catcher.dataset.htFocusSource = focusSource;

  return catcher;
}
