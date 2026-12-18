import {
  MENU_SECTIONS_CLASS, MENU_SECTION_CLASS, MENU_SECTION_TITLE_CLASS, MENU_SECTION_TITLE_HIDDEN_MODIFIER,
} from './classNames';

/**
 * A section of a menu: a group of controls drawn beside the menu's items, in the same popup, and never inside
 * `role="menu"`. The owner resolves the sections for one open (which to show, their titles), so `Menu` gets plain
 * values.
 */
export interface MenuSection {
  /**
   * The section's key, written as `data-key` on its element.
   */
  key: string;
  /**
   * The section's title, drawn as the `legend` that names the group.
   */
  title: string;
  /**
   * Draws the section's content into its element. A function it returns runs when the menu closes.
   */
  render: (element: HTMLElement) => void | (() => void);
  /**
   * Hides the title from the eye and keeps it as the group's name, for a section whose content labels its own
   * parts. Only a section a plugin adds sets it.
   */
  isTitleHidden?: boolean;
  /**
   * A class name for the section's element. Only a section a plugin adds sets it.
   */
  className?: string;
}

export const SECTIONS_CLASS_NAME = MENU_SECTIONS_CLASS;
export const SECTION_CLASS_NAME = MENU_SECTION_CLASS;
export const SECTION_TITLE_CLASS_NAME = MENU_SECTION_TITLE_CLASS;
export const SECTION_TITLE_HIDDEN_CLASS_NAME = MENU_SECTION_TITLE_HIDDEN_MODIFIER;

/**
 * The elements a keyboard can reach. Read in document order, so the first and the last are the two ends of the
 * Tab order inside the sections.
 */
const TABBABLE_SELECTOR = [
  'a[href]',
  'button',
  'input',
  'select',
  'textarea',
  'summary',
  '[contenteditable]',
  '[tabindex]',
].join(', ');

/**
 * The panel of the sections drawn for one open, and the functions their `render()` returned.
 */
export interface MountedMenuSections {
  element: HTMLElement;
  cleanups: Array<() => void>;
}

/**
 * Builds the panel of the sections and draws each one: a `fieldset` named by its `legend`. The panel is built
 * in the document of the element it goes into, so a menu in another document (a `uiContainer` in the parent page
 * of a grid in a frame) holds nodes of its own realm. The cleanups of the sections drawn before a `render()` threw
 * are kept in `mounted`, so the caller can still run them.
 *
 * @param {HTMLElement} parent The element the panel is appended to.
 * @param {MenuSection[]} sections The sections to draw, in order.
 * @param {MountedMenuSections} mounted Receives the panel and the cleanups as they are made.
 */
export function mountMenuSections(parent: HTMLElement, sections: MenuSection[], mounted: MountedMenuSections) {
  const doc = parent.ownerDocument;

  mounted.element.className = SECTIONS_CLASS_NAME;
  parent.appendChild(mounted.element);

  sections.forEach(({ key, title, render, isTitleHidden, className }) => {
    const fieldset = doc.createElement('fieldset');
    const legend = doc.createElement('legend');

    fieldset.className = className ? `${SECTION_CLASS_NAME} ${className}` : SECTION_CLASS_NAME;
    fieldset.dataset.key = key;
    legend.className = isTitleHidden
      ? `${SECTION_TITLE_CLASS_NAME} ${SECTION_TITLE_HIDDEN_CLASS_NAME}` : SECTION_TITLE_CLASS_NAME;
    legend.textContent = title;
    fieldset.appendChild(legend);
    mounted.element.appendChild(fieldset);

    const cleanup = render(fieldset);

    if (typeof cleanup === 'function') {
      mounted.cleanups.push(cleanup);
    }
  });
}

/**
 * Tells whether an element is the summary a disclosure opens with: the first `summary` child of a `details`.
 * Read by the tag name: a menu in another document holds elements of that document's realm.
 *
 * @param {HTMLElement} element The element to test.
 * @returns {boolean}
 */
function isDisclosureSummary(element: HTMLElement): boolean {
  const parent = element.parentElement;

  return element.tagName === 'SUMMARY' && parent?.tagName === 'DETAILS' &&
    Array.from(parent.children).find(child => child.tagName === 'SUMMARY') === element;
}

/**
 * Tells whether an element is one the user types in: it carries `contenteditable` with any value but `false`.
 *
 * @param {HTMLElement} element The element to test.
 * @returns {boolean}
 */
function isEditingHost(element: HTMLElement): boolean {
  const value = element.getAttribute('contenteditable');

  return value !== null && value.toLowerCase() !== 'false';
}

/**
 * Tells whether the Tab order skips an element. A `tabindex` attribute decides when it holds a number. Without
 * one, a disclosure's summary and an editable element are in the order, whatever `tabIndex` reports for them
 * (an editable `div` reports `-1`), and a `summary` that opens no disclosure is not.
 *
 * @param {HTMLElement} element The element to test.
 * @returns {boolean}
 */
function isOutOfTabOrder(element: HTMLElement): boolean {
  const declared = parseInt(element.getAttribute('tabindex') ?? '', 10);

  if (!Number.isNaN(declared)) {
    return declared < 0;
  }

  if (isDisclosureSummary(element) || isEditingHost(element)) {
    return false;
  }

  return element.tagName === 'SUMMARY' || element.tabIndex < 0;
}

/**
 * Tells whether an element sits in the closed part of a disclosure: inside a `details` without `open`, and
 * outside the summary that opens it. A browser does not focus such an element.
 *
 * @param {HTMLElement} element The element to test.
 * @returns {boolean}
 */
function isInClosedDisclosure(element: HTMLElement): boolean {
  let details = element.closest<HTMLElement>('details:not([open])');

  while (details) {
    const summary = Array.from(details.children).find(child => child.tagName === 'SUMMARY');

    if (!summary?.contains(element)) {
      return true;
    }

    details = details.parentElement?.closest<HTMLElement>('details:not([open])') ?? null;
  }

  return false;
}

/**
 * Tells whether an element takes part in the Tab order: not disabled (by itself or by a disabled `fieldset`),
 * not taken out with a negative `tabindex`, not inside an `inert` element or the closed part of a disclosure, and
 * not hidden by an ancestor's `hidden` attribute or a `display: none` / `visibility: hidden` style.
 *
 * @param {HTMLElement} element The element to test.
 * @returns {boolean}
 */
function isTabbable(element: HTMLElement): boolean {
  if ((element as HTMLInputElement).disabled || isOutOfTabOrder(element) ||
      element.closest('[hidden], [inert], fieldset[disabled]') || isInClosedDisclosure(element)) {
    return false;
  }

  // Read by the tag name: a menu in another document holds elements of that document's realm.
  if (element.tagName === 'INPUT' && (element as HTMLInputElement).type === 'hidden') {
    return false;
  }

  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    const style = node.ownerDocument.defaultView!.getComputedStyle(node);

    if (style.display === 'none' || style.visibility === 'hidden') {
      return false;
    }
  }

  return true;
}

/**
 * Tells whether an element is a radio button with a group name.
 *
 * @param {HTMLElement} element The element to test.
 * @returns {boolean}
 */
function isNamedRadio(element: HTMLElement): element is HTMLInputElement {
  return element.tagName === 'INPUT' && (element as HTMLInputElement).type === 'radio'
    && (element as HTMLInputElement).name !== '';
}

/**
 * Lists the elements of the sections a Tab can reach, in document order. A named group of radio buttons is one
 * stop, as in the browser's own Tab order: its checked button, or its first one when none is checked. The arrow
 * keys move inside the group. A group belongs to its form: two forms that use one name hold two groups.
 *
 * @param {HTMLElement} panel The panel of the sections.
 * @returns {HTMLElement[]}
 */
export function getTabbableSectionElements(panel: HTMLElement): HTMLElement[] {
  const elements = Array.from(panel.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)).filter(isTabbable);
  const radioStops = new Map<HTMLFormElement | null, Map<string, HTMLInputElement>>();

  elements.forEach((element) => {
    if (!isNamedRadio(element)) {
      return;
    }

    const stops = radioStops.get(element.form) ?? new Map<string, HTMLInputElement>();
    const stop = stops.get(element.name);

    radioStops.set(element.form, stops);

    if (!stop || (element.checked && !stop.checked)) {
      stops.set(element.name, element);
    }
  });

  return elements.filter(element => !isNamedRadio(element) ||
    radioStops.get(element.form)?.get(element.name) === element);
}
