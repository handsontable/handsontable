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

export const SECTIONS_CLASS_NAME = 'ht-menu-sections';
export const SECTION_CLASS_NAME = 'ht-menu-section';
export const SECTION_TITLE_CLASS_NAME = 'ht-menu-section__title';
export const SECTION_TITLE_HIDDEN_CLASS_NAME = 'ht-menu-section__title--hidden';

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
 * Tells whether an element takes part in the Tab order: not disabled (by itself or by a disabled `fieldset`),
 * not taken out with a negative `tabindex`, not inside an `inert` element, and not hidden by an ancestor's `hidden`
 * attribute or a `display: none` / `visibility: hidden` style.
 *
 * @param {HTMLElement} element The element to test.
 * @returns {boolean}
 */
function isTabbable(element: HTMLElement): boolean {
  if ((element as HTMLInputElement).disabled || element.tabIndex < 0 ||
      element.closest('[hidden], [inert], fieldset[disabled]')) {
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
 * keys move inside the group.
 *
 * @param {HTMLElement} panel The panel of the sections.
 * @returns {HTMLElement[]}
 */
export function getTabbableSectionElements(panel: HTMLElement): HTMLElement[] {
  const elements = Array.from(panel.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)).filter(isTabbable);
  const radioStops = new Map<string, HTMLInputElement>();

  elements.forEach((element) => {
    if (isNamedRadio(element) && (!radioStops.has(element.name) || element.checked)) {
      if (!radioStops.get(element.name)?.checked) {
        radioStops.set(element.name, element);
      }
    }
  });

  return elements.filter(element => !isNamedRadio(element) || radioStops.get(element.name) === element);
}
