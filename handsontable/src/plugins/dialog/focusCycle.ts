import { isVisible } from '../../helpers/dom/element';

/**
 * Selector for the elements that can take part in sequential (Tab) focus navigation.
 */
const TAB_STOP_SELECTOR = [
  'a[href]',
  'area[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'iframe',
  'summary',
  'audio[controls]',
  'video[controls]',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]',
].join(', ');

/**
 * Selector for the elements sequential focus visits although their `tabIndex` property reads `-1` while they
 * carry no `tabindex` attribute: an editing host, and a media element with controls (Chrome).
 */
const FOCUSABLE_BY_DEFAULT_SELECTOR = [
  '[contenteditable]:not([contenteditable="false"])',
  'audio[controls]',
  'video[controls]',
].join(', ');

/**
 * Selector for the controls a user activates to act on a dialog, such as closing it. An input, a select or a
 * link takes the focus, but it does not close the dialog.
 */
const ACTION_CONTROL_SELECTOR = [
  'button',
  'input[type="button"]',
  'input[type="submit"]',
  'input[type="reset"]',
  'input[type="image"]',
  '[role="button"]',
].join(', ');

/**
 * `Node.DOCUMENT_POSITION_PRECEDING`, as `compareDocumentPosition()` reports it.
 */
const DOCUMENT_POSITION_PRECEDING = 2;
/**
 * `Node.DOCUMENT_POSITION_FOLLOWING`, as `compareDocumentPosition()` reports it.
 */
const DOCUMENT_POSITION_FOLLOWING = 4;

/**
 * A run of tab stops that sequential focus visits together: one element, or the stops of a shadow tree,
 * which the browser visits in place of the shadow host. `tabIndex` places the run among the others.
 */
type TabStopRun = { tabIndex: number; stops: HTMLElement[] };

/**
 * Checks whether the element is rendered and not hidden with `visibility`. Sequential focus skips an
 * element under `visibility: hidden` as it skips one under `display: none`.
 *
 * @param {HTMLElement} element The element to check.
 * @returns {boolean}
 */
function isRenderedVisible(element: HTMLElement): boolean {
  if (typeof element.checkVisibility === 'function') {
    return element.checkVisibility({ visibilityProperty: true });
  }

  const view = element.ownerDocument.defaultView;

  return isVisible(element) && view?.getComputedStyle(element).visibility !== 'hidden';
}

/**
 * Returns the element's place in the sequential focus order: its `tabIndex`, except for an editing host or a
 * media element with controls and no `tabindex` attribute, which browsers visit as `0` while the property reads
 * `-1`.
 *
 * @param {HTMLElement} element The element to check.
 * @returns {number}
 */
function getTabIndex(element: HTMLElement): number {
  if (!element.hasAttribute('tabindex') && element.matches(FOCUSABLE_BY_DEFAULT_SELECTOR)) {
    // An element inside an editing host is edited with it, not visited on its own.
    return element.parentElement?.closest('[contenteditable]:not([contenteditable="false"])') ? -1 : 0;
  }

  return element.tabIndex;
}

/**
 * Checks whether the browser's sequential focus would visit the element.
 *
 * @param {HTMLElement} element The element to check.
 * @returns {boolean}
 */
function isTabStop(element: HTMLElement): boolean {
  return getTabIndex(element) >= 0 &&
    // `:disabled` also matches a control inside a disabled `fieldset`, which the `disabled` property does not.
    !element.matches(':disabled') &&
    !element.classList.contains('htFocusCatcher') &&
    !element.closest('[inert]') &&
    isRenderedVisible(element);
}

/**
 * Checks whether the element is a scroll container that holds no tab stop. Chrome and Firefox visit such
 * a box with Tab, so the keyboard can scroll it. An element inside that takes the focus but is no tab stop
 * (`tabindex="-1"`, disabled, hidden, inert) does not take the box out of the order.
 *
 * @param {HTMLElement} element The element to check.
 * @returns {boolean}
 */
function isFocusableScrollContainer(element: HTMLElement): boolean {
  const overflowsY = element.scrollHeight > element.clientHeight;
  const overflowsX = element.scrollWidth > element.clientWidth;

  if (!overflowsY && !overflowsX) {
    return false;
  }

  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  const scrolls = (overflow: string | undefined) => overflow === 'auto' || overflow === 'scroll';

  return ((overflowsY && scrolls(style?.overflowY)) || (overflowsX && scrolls(style?.overflowX))) &&
    !element.closest('[inert]') &&
    isRenderedVisible(element) &&
    collectScopeStops(element).length === 0;
}

/**
 * Orders the runs of one focus scope the way the browser visits them: the runs with a positive `tabIndex` in
 * ascending order first, then the others in document order.
 *
 * @param {TabStopRun[]} runs The runs in document order.
 * @returns {HTMLElement[]}
 */
function orderRuns(runs: TabStopRun[]): HTMLElement[] {
  const positive = runs.filter(run => run.tabIndex > 0).sort((a, b) => a.tabIndex - b.tabIndex);
  const inDocumentOrder = runs.filter(run => run.tabIndex <= 0);

  return [...positive, ...inDocumentOrder].flatMap(run => run.stops);
}

/**
 * Collects the tab stops of one focus scope (the container, or an open shadow root), each shadow tree's stops
 * placed where the browser visits them: right after its host.
 *
 * @param {Element|ShadowRoot} root The scope to search in.
 * @returns {HTMLElement[]}
 */
function collectScopeStops(root: Element | ShadowRoot): HTMLElement[] {
  const runs: TabStopRun[] = [];

  root.querySelectorAll<HTMLElement>('*').forEach((element) => {
    const isStop = element.matches(TAB_STOP_SELECTOR) ? isTabStop(element) : isFocusableScrollContainer(element);

    if (isStop) {
      runs.push({ tabIndex: getTabIndex(element), stops: [element] });
    }

    if (element.shadowRoot) {
      const shadowStops = collectScopeStops(element.shadowRoot);

      if (shadowStops.length > 0) {
        runs.push({ tabIndex: Math.max(element.tabIndex, 0), stops: shadowStops });
      }
    }
  });

  return orderRuns(runs);
}

/**
 * Leaves one radio button of each group, the one sequential focus visits: the checked one, or, when none is
 * checked, the first one for Tab and the last one for Shift+Tab.
 *
 * @param {HTMLElement[]} stops The tab stops.
 * @param {boolean} backwards `true` for Shift+Tab.
 * @returns {HTMLElement[]}
 */
function keepOneRadioPerGroup(stops: HTMLElement[], backwards: boolean): HTMLElement[] {
  const groups = new Map<string, HTMLInputElement[]>();
  const groupKeys = new Map<HTMLElement, string>();
  // A group is the radios of one name in one form (or in no form) of one tree; the owners are numbered.
  const owners: Array<Node | null> = [];
  const ownerIndex = (owner: Node | null) => (
    owners.includes(owner) ? owners.indexOf(owner) : owners.push(owner) - 1
  );

  stops.forEach((element) => {
    const stop = element as HTMLInputElement;

    if (stop.tagName !== 'INPUT' || stop.type !== 'radio' || stop.name === '') {
      return;
    }

    const key = `${ownerIndex(stop.getRootNode())}|${ownerIndex(stop.form)}|${stop.name}`;

    groupKeys.set(stop, key);
    groups.set(key, [...(groups.get(key) ?? []), stop]);
  });

  if (groups.size === 0) {
    return stops;
  }

  const kept = new Set<HTMLElement>();

  groups.forEach((radios) => {
    kept.add(radios.find(radio => radio.checked) ?? radios[backwards ? radios.length - 1 : 0]);
  });

  return stops.filter(stop => !groupKeys.has(stop) || kept.has(stop));
}

/**
 * Returns the elements inside the container that the browser's sequential focus would visit, in the order it
 * visits them: the elements with a positive `tabindex` first, then the rest in document order, the stops of an
 * open shadow root placed after its host, and one radio button per group.
 *
 * Not covered: a closed shadow root, and an element a slot moves to another place. The dialog's safety net puts
 * the focus back when the browser leaves the dialog because of such a difference. A scroll container is in the
 * list although Safari neither visits it nor lets a script focus it, so a focus moved by script goes through
 * `focusStopFrom()`, which passes over a stop that does not take the focus.
 *
 * @param {HTMLElement} container The element to search in.
 * @param {boolean} [backwards=false] `true` for Shift+Tab, which picks the last radio of a group with none
 * checked.
 * @returns {HTMLElement[]}
 */
export function getTabStops(container: HTMLElement, backwards = false): HTMLElement[] {
  return keepOneRadioPerGroup(collectScopeStops(container), backwards);
}

/**
 * Checks whether the stops hold a control that acts on the dialog when the user activates it (a button), which
 * gives the keyboard a way out of a dialog that holds Tab.
 *
 * @param {HTMLElement[]} stops The dialog's tab stops.
 * @param {function(HTMLElement): boolean} [isActionless] Tells a button that does nothing when clicked.
 * @returns {boolean}
 */
export function hasActionControl(
  stops: HTMLElement[],
  isActionless: (element: HTMLElement) => boolean = () => false,
): boolean {
  return stops.some(stop => stop.matches(ACTION_CONTROL_SELECTOR) && !isActionless(stop));
}

/**
 * Returns the element to focus for a press from a focused element that is not a stop, or `null` to let the
 * browser move: the press wraps only when no stop lies in the direction of the key.
 *
 * @param {Element} activeElement The currently focused element.
 * @param {HTMLElement[]} stops The container's tab stops.
 * @param {boolean} backwards `true` for Shift+Tab.
 * @returns {HTMLElement|null}
 */
function resolveFromNonStop(activeElement: Element, stops: HTMLElement[], backwards: boolean): HTMLElement | null {
  const direction = backwards ? DOCUMENT_POSITION_PRECEDING : DOCUMENT_POSITION_FOLLOWING;
  // `compareDocumentPosition()` answers with a bit mask (a descendant stop is FOLLOWING | CONTAINED_BY).
  // eslint-disable-next-line no-bitwise
  const hasStopAhead = stops.some(stop => (activeElement.compareDocumentPosition(stop) & direction) !== 0);

  return hasStopAhead ? null : stops[backwards ? stops.length - 1 : 0];
}

/**
 * Returns the element to focus instead of the native Tab move, or `null` to let the browser move.
 *
 * A press from the last stop (Tab) or the first one (Shift+Tab) wraps to the other end. A press from the
 * container itself goes to the end the key points at. A press from another focused element that is not a
 * stop (a heading the application focused, an item of a roving tabindex) is left to the browser while a
 * stop lies in the direction of the key, and wraps otherwise. When a stop has a positive `tabindex`, the
 * browser's next element can lie outside the dialog, so every press from a stop goes to its neighbor in
 * the list. With no stops, a press from the container keeps the focus there, and a press from another
 * focused element is left to the browser.
 *
 * @param {HTMLElement} container The element that contains the focus.
 * @param {Element|null} activeElement The currently focused element (inside a shadow tree, the deepest one).
 * @param {boolean} backwards `true` for Shift+Tab.
 * @param {HTMLElement[]} [stops] The container's tab stops, when the caller has them already.
 * @returns {HTMLElement|null}
 */
export function resolveWrapTarget(
  container: HTMLElement,
  activeElement: Element | null,
  backwards: boolean,
  stops: HTMLElement[] = getTabStops(container, backwards),
): HTMLElement | null {
  if (stops.length === 0) {
    return activeElement === container ? container : null;
  }

  if (activeElement === container) {
    return stops[backwards ? stops.length - 1 : 0];
  }

  const index = stops.indexOf(activeElement as HTMLElement);

  if (index !== -1) {
    const isEdge = index === (backwards ? 0 : stops.length - 1);
    const neighbor = stops[(index + (backwards ? stops.length - 1 : 1)) % stops.length];

    return isEdge || stops.some(stop => getTabIndex(stop) > 0) ? neighbor : null;
  }

  if (activeElement && container.contains(activeElement)) {
    return resolveFromNonStop(activeElement, stops, backwards);
  }

  return null;
}

/**
 * Moves the focus to the given stop, or, when it does not take the focus, to the nearest one after it in the
 * direction of the key that does. The list of stops predicts the browser, and a browser can refuse one of
 * them: Safari does not focus a scroll container, which Chrome and Firefox do. Without the check a wrap that
 * targets such a stop leaves the focus where it was, and Tab never moves.
 *
 * @param {HTMLElement[]} stops The container's tab stops.
 * @param {HTMLElement} start The stop to try first.
 * @param {boolean} backwards `true` for Shift+Tab, which walks the stops backwards.
 * @param {function(): (Element|null)} getActiveElement Returns the currently focused element (inside a shadow
 * tree, the deepest one).
 * @returns {HTMLElement|null} The stop that took the focus, or `null` when none did.
 */
export function focusStopFrom(
  stops: HTMLElement[],
  start: HTMLElement,
  backwards: boolean,
  getActiveElement: () => Element | null,
): HTMLElement | null {
  const startIndex = stops.indexOf(start);

  if (startIndex === -1) {
    start.focus();

    return getActiveElement() === start ? start : null;
  }

  const step = backwards ? stops.length - 1 : 1;

  for (let offset = 0; offset < stops.length; offset++) {
    const stop = stops[(startIndex + (offset * step)) % stops.length];

    stop.focus();

    if (getActiveElement() === stop) {
      return stop;
    }
  }

  return null;
}
