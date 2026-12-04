import type { HotInstance } from '../../core/types';
import { getDeepActiveElement, getShadowHostChain, isHTMLElement } from '../../helpers/dom/element';
import { FOCUS_SOURCES } from '../constants';

/**
 * @typedef {object} FocusDetector
 * @property {function(boolean): void} activate Activates the focus detector. The argument says whether a
 * Tab entry is expected now (a Tab key is down outside the scope, or the window lost the focus).
 * @property {function(): void} deactivate Deactivates the focus detector.
 * @property {function(): void} destroy Destroys the focus detector.
 */
/**
 * @typedef {object} TabEntry
 * @property {function(boolean): void} arm Makes the entry a Tab stop. The argument says whether a Tab entry
 * is expected now; an entry that arms only then stays as it is otherwise.
 * @property {function(): void} disarm Takes the entry out of the Tab order.
 * @property {function(): void} destroy Gives back what the entry changed on an element that stays.
 */
type TabEntry = {
  arm: (isTabEntryExpected: boolean) => void;
  disarm: () => void;
  destroy: () => void;
};

/**
 * Installs a focus detector module. The module appends two catcher elements into the DOM side by side.
 * When the first catcher is focused, then it means that a user entered to the component using the TAB key
 * from the element above. When the second catcher is focused, a user enters to the component from
 * the element below the table.
 *
 * When the top catcher sits right before the grid's root element, the root element takes the Tab entry
 * from above instead, and the top catcher is never focusable. Chromium exposes every focusable element to
 * assistive technology, so an armed catcher in front of the grid was read as an empty item ("blank" in
 * NVDA's browse mode) where the table should be. The root arms later than a catcher does, see
 * `createRootEntry()`.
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
    createRootEntry(hot, rootElement, wrapperElement) :
    createCatcherEntry(inputTrapTop);
  const bottomEntry = createCatcherEntry(inputTrapBottom);

  return {
    /**
     * Activates the detector by making both entries Tab stops. The grid's root element, as the entry from
     * above, becomes one only when a Tab entry is expected now.
     *
     * @param {boolean} [isTabEntryExpected=false] Whether a Tab key is down outside the scope, or the
     * window lost the focus.
     */
    activate(isTabEntryExpected: boolean = false) {
      topEntry.arm(isTabEntryExpected);
      bottomEntry.arm(isTabEntryExpected);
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
 * Creates the Tab entry from above that is the grid's root element. Armed, the root is a Tab stop
 * (`tabindex="0"`) that names its focus source (`data-ht-focus-source="tab_from_above"`), so the scope
 * manager reads it the way it reads a catcher. Disarmed, the root gets back the `tabindex` it had before
 * (none by default) and loses the focus source, so a click or a programmatic focus is never a Tab entry,
 * and Shift+Tab from a cell skips it. A root that holds the focus while it is disarmed keeps
 * `tabindex="-1"`, because removing the attribute from the focused element would drop the focus.
 *
 * The root is the `treegrid` itself, and a focusable `treegrid` at the moment the focus leaves the grid
 * stops VoiceOver with Chromium from following the focus to the control after the grid. So the root does
 * not arm when the focus leaves the grid. It arms only when a Tab entry is expected: at the install with
 * the focus outside the grid, on a Tab key down outside the grid, and when the window loses the focus
 * with the focus outside the grid. The browser picks the target of a Tab key press after the `keydown`
 * listeners ran, so a root armed in that `keydown` takes that same key press.
 *
 * @param {Handsontable} hot The Handsontable instance.
 * @param {HTMLElement} rootElement The grid's root element.
 * @param {HTMLElement} wrapperElement The scope's container, which holds the root.
 * @returns {TabEntry}
 */
function createRootEntry(hot: HotInstance, rootElement: HTMLElement, wrapperElement: HTMLElement): TabEntry {
  const initialTabIndex = rootElement.getAttribute('tabindex');

  /**
   * Writes the root's `tabindex` attribute, or removes it for `null`, unless the root has that state already.
   *
   * @param {string|null} value The `tabindex` value.
   */
  const setTabIndex = (value: string | null) => {
    if (rootElement.getAttribute('tabindex') === value) {
      return;
    }

    if (value === null) {
      rootElement.removeAttribute('tabindex');
    } else {
      rootElement.setAttribute('tabindex', value);
    }
  };

  /**
   * Makes the root the Tab stop that names its focus source.
   */
  const arm = () => {
    setTabIndex('0');

    if (rootElement.dataset.htFocusSource !== FOCUS_SOURCES.TAB_FROM_ABOVE) {
      rootElement.dataset.htFocusSource = FOCUS_SOURCES.TAB_FROM_ABOVE;
    }
  };

  /**
   * Takes the root out of the Tab order.
   */
  const disarm = () => {
    delete rootElement.dataset.htFocusSource;

    if (initialTabIndex === null && getDeepActiveElement(hot.rootDocument) === rootElement) {
      setTabIndex('-1');
    } else {
      setTabIndex(initialTabIndex);
    }
  };

  const focusedElement = getDeepActiveElement(hot.rootDocument);
  const isFocusInside = isHTMLElement(focusedElement) && (
    wrapperElement.contains(focusedElement) ||
    getShadowHostChain(focusedElement).some((host: HTMLElement) => wrapperElement.contains(host))
  );

  if (!isFocusInside) {
    arm();
  }

  return {
    arm: (isTabEntryExpected: boolean) => {
      if (isTabEntryExpected) {
        arm();

      } else if (rootElement.dataset.htFocusSource !== FOCUS_SOURCES.TAB_FROM_ABOVE) {
        disarm();
      }
    },
    disarm,
    destroy: () => {
      delete rootElement.dataset.htFocusSource;
      setTabIndex(initialTabIndex);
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
