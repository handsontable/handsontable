import { A11Y_HIDDEN } from '../a11y';
import { isSafariBefore261, isMobileOrIpadOS, isWindowsOS } from '../browser';
import { throwWithCause } from '../../helpers/errors';
import { warnOnce } from '../../helpers/console';
import type { SanitizerContext, TrustedHTMLLike } from '../../core/settings';
import { OVERLAY_RAIL_CLASS_NAME } from '../../3rdparty/walkontable/src/overlay/constants';

/**
 * Get the parent of the specified node in the DOM tree.
 *
 * @param {HTMLElement} element Element from which traversing is started.
 * @param {number} [level=0] Traversing deep level.
 * @returns {HTMLElement|null}
 */
export function getParent(element: HTMLElement | Node, level: number = 0): HTMLElement | null {
  let iteration = -1;
  let parent: HTMLElement | null = null;
  let elementToCheck: Node | null = element;

  while (elementToCheck !== null) {
    if (iteration === level) {
      parent = isHTMLElement(elementToCheck) ? elementToCheck : null;
      break;
    }

    if (isShadowRoot(elementToCheck)) {
      elementToCheck = elementToCheck.host;

    } else {
      iteration += 1;
      elementToCheck = elementToCheck.parentNode;
    }
  }

  return parent;
}

/**
 * Check if the provided element is a child of the provided Handsontable container.
 *
 * @param {HTMLElement} element Element to be analyzed.
 * @param {HTMLElement} thisHotContainer The Handsontable container.
 * @returns {boolean}
 */
export function isInternalElement(element: HTMLElement, thisHotContainer: HTMLElement) {
  const closestHandsontableContainer = element.closest('.handsontable');

  if (!closestHandsontableContainer) {
    return false;
  }

  let owner = closestHandsontableContainer.parentNode;

  // An overlay clone pinned while the window scrolls the grid sideways sits one level deeper, inside
  // its rail (`walkontable/src/overlay/overlayRail.ts`).
  if (isHTMLElement(owner) && owner.classList.contains(OVERLAY_RAIL_CLASS_NAME)) {
    owner = owner.parentNode;
  }

  return closestHandsontableContainer === thisHotContainer || owner === thisHotContainer;
}

/**
 * Gets the event target element cast to the specified HTML element type.
 * Centralizes the `event.target as HTMLElement` cast pattern.
 *
 * @param {Event} event The event.
 * @returns {T|null} The target element or null.
 */
export function eventTargetEl<T extends HTMLElement = HTMLElement>(event: Event): T | null {
  return event.target as T | null;
}

/**
 * Gets the element the event was raised on, looking through the shadow boundaries the browser
 * retargets across.
 *
 * An event raised inside a shadow root is retargeted for every listener bound above that root,
 * so `event.target` reports the shadow host instead of the node that was focused or clicked.
 * `composedPath()` still carries the real node - but a sandboxed host (e.g. Salesforce Lightning
 * Web Security) collapses that path to the shadow host chain, so the composed node is trusted
 * only when it is rendered within the retargeted target's own shadow tree. In every other case
 * the retargeted `event.target` is returned unchanged.
 *
 * @param {Event} event The event.
 * @returns {HTMLElement|null} The element the event was raised on, or null.
 */
export function getComposedEventTargetEl(event: Event): HTMLElement | null {
  const target = eventTargetEl(event);

  if (target === null || typeof event.composedPath !== 'function') {
    return target;
  }

  const [composedTarget] = event.composedPath();

  if (
    !isHTMLElement(composedTarget) ||
    composedTarget === target ||
    !getShadowHostChain(composedTarget).includes(target)
  ) {
    return target;
  }

  return composedTarget;
}

/**
 * Gets `frameElement` of the specified frame. Returns null if it is a top frame or if script has no access to read property.
 * The element is tested by its node type and name, never against a realm's constructors: it belongs to the
 * parent window's document, so the frame's own constructors reject it (a bundle loaded inside the iframe would
 * never find its parent windows), and an iframe created by one document and inserted into another keeps the
 * prototype of the document that created it, so the parent's constructors can reject it too.
 *
 * @param {Window} frame Frame from which should be get frameElement in safe way.
 * @returns {HTMLIFrameElement|null}
 */
export function getFrameElement(frame: Window): HTMLIFrameElement | null {
  const { frameElement } = frame;

  // `frame.parent` can be null when the iframe has been detached from the DOM. Guard before
  // passing to Object.getPrototypeOf(), which throws on null/undefined.
  if (!frame.parent || !Object.getPrototypeOf(frame.parent) || !frameElement) {
    return null;
  }

  return frameElement.nodeType === Node.ELEMENT_NODE && frameElement.nodeName === 'IFRAME'
    ? frameElement as HTMLIFrameElement : null;
}

/**
 * Gets parent frame of the specified frame. Returns null if it is a top frame or if script has no access to read property.
 *
 * @param {Window} frame Frame from which should get frameElement in a safe way.
 * @returns {Window|null}
 */
export function getParentWindow(frame: Window): Window | null {
  return getFrameElement(frame) ? frame.parent : null;
}

/**
 * Checks if script has access to read from parent frame of specified frame.
 *
 * @param {Window} frame Frame from which should get frameElement in a safe way.
 * @returns {boolean}
 */
export function hasAccessToParentWindow(frame: Window): boolean {
  return !!Object.getPrototypeOf(frame.parent);
}

/**
 * Goes up the DOM tree (including given element) until it finds an parent element that matches the nodes or nodes name.
 * This method goes up through web components.
 *
 * @param {Node} element Element from which traversing is started.
 * @param {Array<string|Node>} [nodes] Array of elements or Array of elements name (in uppercase form).
 * @param {Node} [until] The element until the traversing ends.
 * @returns {Node|null}
 */
export function closest(
  element: HTMLElement, nodes: Array<string | HTMLElement> = [], until?: Node): HTMLElement | null {
  const { ELEMENT_NODE, DOCUMENT_FRAGMENT_NODE } = Node;
  let elementToCheck: Node | null = element;

  while (elementToCheck !== null && elementToCheck !== undefined && elementToCheck !== until) {
    const { nodeType, nodeName } = elementToCheck;

    if (nodeType === ELEMENT_NODE && isHTMLElement(elementToCheck) &&
        (nodes.includes(nodeName) || nodes.includes(elementToCheck))) {
      return elementToCheck;
    }

    if (isShadowRoot(elementToCheck)) {
      elementToCheck = elementToCheck.host;

    } else {
      elementToCheck = elementToCheck.parentNode;
    }
  }

  return null;
}

/**
 * Goes "down" the DOM tree (including given element) until it finds an element that matches the nodes or nodes name.
 *
 * @param {HTMLElement} element Element from which traversing is started.
 * @param {Array} nodes Array of elements or Array of elements name.
 * @param {HTMLElement} [until] The list of elements until the traversing ends.
 * @returns {HTMLElement|null}
 */
export function closestDown(
  element: HTMLElement | Node | Element | null,
  nodes: Array<string | HTMLElement>,
  until?: HTMLElement
): HTMLElement | null {
  const matched: HTMLElement[] = [];
  let elementToCheck: HTMLElement | null = isHTMLElement(element) ? element : null;

  while (elementToCheck) {
    elementToCheck = closest(elementToCheck, nodes, until);

    if (!elementToCheck || (until && !until.contains(elementToCheck))) {
      break;
    }
    matched.push(elementToCheck);

    if (isShadowRoot(elementToCheck)) {
      const { host } = elementToCheck;

      elementToCheck = isHTMLElement(host) ? host : null;

    } else {
      elementToCheck = elementToCheck.parentElement;
    }
  }
  const length = matched.length;

  return length ? matched[length - 1] : null;
}

/**
 * Traverses up the DOM tree from the given element and finds parent elements that have a specified class name
 * or match a provided class name regular expression.
 *
 * @param {HTMLElement} element - The element from which to start traversing.
 * @param {string|RegExp} className - The class name or class name regular expression to check.
 * @returns {{element: HTMLElement, classNames: string[]}} - Returns an object containing the matched parent element and an array of matched class names.
 */
export function findFirstParentWithClass(element: HTMLElement, className: string | RegExp) {
  const matched: { element: HTMLElement | undefined; classNames: string[] } = {
    element: undefined,
    classNames: []
  };
  let elementToCheck: HTMLElement | null = element;

  while (elementToCheck !== null && elementToCheck !== element.ownerDocument.documentElement && !matched.element) {
    if (typeof className === 'string' && elementToCheck.classList.contains(className)) {

      matched.element = elementToCheck;
      matched.classNames.push(className);

    } else if (className instanceof RegExp) {
      const matchingClasses = Array.from(elementToCheck.classList).filter(cls => className.test(cls));

      if (matchingClasses.length) {

        matched.element = elementToCheck;
        matched.classNames.push(...matchingClasses);
      }
    }

    elementToCheck = elementToCheck.parentElement;
  }

  return matched;
}

/**
 * Goes up the DOM tree and checks if element is child of another element.
 *
 * @param {HTMLElement} child Child element An element to check.
 * @param {object|string} parent Parent element OR selector of the parent element.
 *                               If string provided, function returns `true` for the first occurrence of element with that class.
 * @returns {boolean}
 */
export function isChildOf(child: HTMLElement | Document, parent: HTMLElement | Document | string): boolean {
  let node: Node | null = child.parentNode;
  let queriedParents: Node[] = [];

  if (typeof parent === 'string') {
    if (child instanceof Document) {
      queriedParents = Array.from(child.querySelectorAll(parent));
    } else {
      queriedParents = Array.from(child.ownerDocument.querySelectorAll(parent));
    }
  } else {
    queriedParents.push(parent);
  }

  while (node !== null) {
    if (queriedParents.indexOf(node) > -1) {
      return true;
    }
    node = node.parentNode;
  }

  return false;
}

/**
 * Counts index of element within its parent.
 * WARNING: for performance reasons, assumes there are only element nodes (no text nodes). This is true
 * for Walkotnable, otherwise would need to check for nodeType or use previousElementSibling.
 *
 * @see http://jsperf.com/sibling-index/10
 * @param {Element} element The element to check.
 * @returns {number}
 */
export function index(element: Element): number {
  let i = 0;
  let elementToCheck: Node | null = element;

  if (elementToCheck.previousSibling) {
    /* eslint-disable no-cond-assign */
    while (elementToCheck = elementToCheck.previousSibling) {
      i += 1;
    }
  }

  return i;
}

/**
 * Check if the provided overlay contains the provided element.
 *
 * @param {string} overlayType The type of the overlay.
 * @param {HTMLElement} element An element to check.
 * @param {HTMLElement} root The root element.
 * @returns {boolean}
 */
export function overlayContainsElement(overlayType: string, element: HTMLElement, root: HTMLElement): boolean {
  const overlayElement = root.parentElement?.querySelector(`.ht_clone_${overlayType}`);

  return overlayElement ? overlayElement.contains(element) : false;
}

/**
 * Checks whether the provided TH belongs to the bottom-most visual layer of column headers.
 * The function treats headers that use `rowspan` and reach the last header row as bottom-most.
 *
 * @param {HTMLTableCellElement} TH The TH element to check.
 * @returns {boolean}
 */
export function isBottomMostColumnHeader(TH: HTMLTableCellElement) {
  if (!TH || !TH.classList || !TH.parentNode || !TH.parentNode.parentNode) {
    return false;
  }

  if (TH.classList.contains('hiddenHeader') || TH.style.display === 'none') {
    return false;
  }

  const headerRow = TH.parentNode;
  const headerRows: Node[] = Array.from(headerRow?.parentNode?.childNodes ?? []);
  const headerLevel = headerRow ? headerRows.indexOf(headerRow) : -1;
  const rowspan = Number.parseInt(TH.getAttribute('rowspan') ?? '', 10) || 1;

  return headerLevel + rowspan >= headerRows.length;
}

/**
 * @param {string[]} classNames The element "class" attribute string.
 * @returns {string[]}
 */
function filterEmptyClassNames(classNames: string[]) {
  if (!classNames || !classNames.length) {
    return [];
  }

  return classNames.filter((x: string) => !!x);
}

/**
 * Normalizes a `className` value to a flat array of non-empty class names.
 * Accepts a space-separated string, an array of strings, or a nullish value.
 *
 * Filtering is truthiness-based and shared with `addClass` through `filterEmptyClassNames`, so the
 * cell meta path and the DOM path always agree on what counts as a class. A truthy non-string
 * therefore survives, which makes the declared `string[]` slightly optimistic for out-of-contract
 * input - that is deliberate. Do not "fix" the type by adding a second, stricter filter here.
 *
 * @param {string|string[]|null|undefined} className The `className` value to normalize.
 * @returns {string[]}
 */
export function normalizeClassNames(className: string | string[] | null | undefined): string[] {
  if (Array.isArray(className)) {
    return filterEmptyClassNames(className);
  }

  if (typeof className === 'string') {
    return filterEmptyClassNames(className.split(' '));
  }

  return [];
}

function filterRegexes(list: (string | RegExp)[], returnBoth: true): { regexFree: string[]; regexes: RegExp[] };
function filterRegexes(list: (string | RegExp)[], returnBoth?: false): string[];
/**
 * Filter out the RegExp entries from an array.
 *
 * @param {(string|RegExp)[]} list Array of either strings, Regexes or a mix of both.
 * @param {boolean} [returnBoth] If `true`, both the array without regexes and an array of regexes will be returned.
 * @returns {string[]|{regexFree: string[], regexes: RegExp[]}}
 */
function filterRegexes(
  list: (string | RegExp)[], returnBoth?: boolean): string[] | { regexFree: string[]; regexes: RegExp[] } {
  if (!list || !list.length) {
    return returnBoth ? { regexFree: [], regexes: [] } : [];
  }

  const regexes: RegExp[] = [];
  const regexFree: string[] = [];

  regexFree.push(...list.filter((entry: string | RegExp): entry is string => {
    const isRegex = entry instanceof RegExp;

    if (isRegex && returnBoth) {
      regexes.push(entry);
    }

    return !isRegex;
  }));

  return returnBoth ? {
    regexFree,
    regexes
  } : regexFree;
}

/**
 * Checks if element has class name.
 *
 * @param {HTMLElement} element An element to check.
 * @param {string} className Class name to check.
 * @returns {boolean}
 */
export function hasClass(element: HTMLElement, className: string): boolean {
  if (element.classList === undefined || typeof className !== 'string' || className === '') {
    return false;
  }

  return element.classList.contains(className);
}

/**
 * Add class name to an element.
 *
 * @param {HTMLElement} element An element to process.
 * @param {string|Array} className Class name as string or array of strings.
 */
export function addClass(element: HTMLElement, className: string | string[]): void {
  if (typeof className === 'string') {
    className = className.split(' ');
  }

  className = filterEmptyClassNames(className);

  if (className.length > 0) {
    element.classList.add(...className);
  }
}

/**
 * Remove class name from an element.
 *
 * @param {HTMLElement} element An element to process.
 * @param {string|RegExp|Array<string|RegExp>} className Class name as string or array of strings.
 */
export function removeClass(element: HTMLElement, className: string | string[] | RegExp | (string | RegExp)[]): void {
  if (typeof className === 'string') {
    className = className.split(' ');

  } else if (className instanceof RegExp) {
    className = [className];
  }

  let {
    regexFree: stringClasses,
    // eslint-disable-next-line prefer-const
    regexes: regexClasses
  } = filterRegexes(className, true);

  stringClasses = filterEmptyClassNames(stringClasses);

  if (stringClasses.length > 0) {
    element.classList.remove(...stringClasses);
  }

  regexClasses.forEach((regexClassName) => {
    element.classList.forEach((currentClassName) => {
      if (regexClassName.test(currentClassName)) {
        element.classList.remove(currentClassName);
      }
    });
  });
}

/**
 * Set a single attribute or multiple attributes at once.
 *
 * @param {HTMLElement} domElement The HTML element to be modified.
 * @param {Array[]|string} attributes If setting multiple attributes at once, `attributes` holds an array containing the
 * attributes to be added. Each element of the array should be an array in a form of `[attributeName,
 * attributeValue]`. If setting a single attribute, `attributes` holds the name of the attribute.
 * @param {string|number|undefined} [attributeValue] If setting a single attribute, `attributeValue` holds the attribute
 * value.
 */
export function setAttribute(
  domElement: HTMLElement,
  attributes: [string, string | number | boolean][] | string = [],
  attributeValue?: string | number | boolean) {
  if (!Array.isArray(attributes)) {
    attributes = [[attributes, attributeValue ?? '']];
  }

  (attributes as [string, string | number | boolean][]).forEach((attributeInfo) => {
    if (Array.isArray(attributeInfo) && attributeInfo[0] !== '') {
      domElement.setAttribute(attributeInfo[0], String(attributeInfo[1]));
    }
  });
}

/**
 * Remove a single attribute or multiple attributes from the provided element at once.
 *
 * @param {HTMLElement} domElement The HTML element to be processed.
 * @param {Array<string|RegExp>|string} attributesToRemove If removing multiple attributes, `attributesToRemove`
 * holds an array of attribute names to be removed from the provided element. If removing a single attribute, it
 * holds the attribute name.
 */
export function removeAttribute(
  domElement: HTMLElement, attributesToRemove: (string | RegExp)[] | string | RegExp = []) {
  if (typeof attributesToRemove === 'string') {
    attributesToRemove = attributesToRemove.split(' ');

  } else if (attributesToRemove instanceof RegExp) {
    attributesToRemove = [attributesToRemove];
  }

  const {
    regexFree: stringAttributes,
    regexes: regexAttributes
  } = filterRegexes(attributesToRemove, true);

  stringAttributes.forEach((attributeNameToRemove: string) => {
    if (attributeNameToRemove !== '') {
      domElement.removeAttribute(attributeNameToRemove);
    }
  });

  if (regexAttributes.length > 0) {
    // Read the attribute names once and test each against all regexes, instead of re-reading the
    // (allocating) attribute-name list per regex. This path runs per cell on every render.
    const attributeNames = domElement.getAttributeNames();

    for (let i = 0; i < attributeNames.length; i++) {
      const attributeName = attributeNames[i];

      for (let r = 0; r < regexAttributes.length; r++) {
        if (regexAttributes[r].test(attributeName)) {
          domElement.removeAttribute(attributeName);
          break;
        }
      }
    }
  }
}

/**
 * @param {Node} element An element from the text is removed.
 */
export function removeTextNodes(element: Node): void {
  if (element.nodeType === 3) {
    element.parentNode?.removeChild(element); // bye text nodes!

  } else if (['TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR'].indexOf(element.nodeName) > -1) {
    const childs = element.childNodes;

    for (let i = childs.length - 1; i >= 0; i--) {
      removeTextNodes(childs[i]);
    }
  }
}

/**
 * Remove children function
 * WARNING - this doesn't unload events and data attached by jQuery
 * http://jsperf.com/jquery-html-vs-empty-vs-innerhtml/9
 * http://jsperf.com/jquery-html-vs-empty-vs-innerhtml/11 - no siginificant improvement with Chrome remove() method.
 *
 * Prefer this over `innerHTML = ''` for the UI containers the grid clears - dialogs, the
 * pagination bar, a cell. That assignment reads as "assign nothing", but `innerHTML` is a Trusted
 * Types sink whatever the value, so under `require-trusted-types-for 'script'` an empty string
 * throws exactly like markup would. Removing the children touches no sink and behaves identically
 * on browsers that do not implement Trusted Types.
 *
 * Scoped to small child counts on purpose. Measured in Chromium, this is a couple of microseconds
 * faster up to about three children and around 1.4x slower attached (2.5x detached) at ten
 * thousand, with the crossover near thirty. Every call site in the grid is well under that; a
 * wholesale grid-body clear is the shape that loses, and wants `replaceChildren()` instead - which
 * is not a sink either.
 *
 * Typed as `Element` rather than `HTMLElement` because that is all the function needs -
 * it reads `lastChild` and calls `removeChild`, both of which come from `Node`. The
 * narrower type forced a cast on callers holding a plain `Element`.
 *
 * @param {Element} element An element to clear.
 */
export function empty(element: Element): void {
  let child;

  /* eslint-disable no-cond-assign */
  while (child = element.lastChild) {
    element.removeChild(child);
  }
}

/**
 * Decides whether a string is written through `innerHTML` (markup, so it has to reach the
 * sanitizer) or `textContent` (plain text, which cannot inject anything).
 *
 * Every alternative is deliberately shaped to require something that could actually be parsed as
 * markup, and must stay that way. A looser test - matching any `<` with a later `>`, or any `&`
 * with a later `;` - routes ordinary prose such as `Smith & Sons, Ltd.; est. 1920` or
 * `Score < 50 > threshold` to `innerHTML`. Under a Trusted Types policy that write throws, and
 * because `fastInnerHTML` has no `catch` the error propagates out of header rendering and takes
 * the whole grid down, from a `colHeaders` string containing no markup at all.
 *
 * The four alternatives are, in order: a tag, a markup declaration or processing instruction, a
 * named character reference (`&amp;`, `&frac12;`), and a numeric one (`&#169;`, `&#x1F600;`).
 *
 * The tag alternative requires a tag-like shape - `<`, an optional `/`, then an ASCII letter - and
 * excludes `<` from the run that follows, which is what keeps it linear. With `[^>]*` there, a
 * label of `'<a'.repeat(40000)` backtracks for over a second on the main thread; `[^<>]*` answers
 * the same in a fraction of a millisecond. The one input the two disagree on is a `<` inside an
 * attribute value with no other tag in the string (`<a x="<">`), which lands on the text path - the
 * inert side. This matters beyond rendering: `sanitizeHTML` runs this test over a whole `text/html`
 * clipboard payload on paste.
 *
 * The declaration alternative is why a comment, a doctype, `<![CDATA[`, or `<?xml?>` still takes
 * the HTML path. None of them can build an element, so nothing here is a sink concern; they are
 * kept on it because the `html` cell type and `allowHtml` sources render markup deliberately, and
 * dropping declarations to the text path would print them literally where they used to disappear
 * into the parser. It deliberately does not require a closing `>`: an unterminated declaration is
 * still not prose, and leaving the `>` out keeps this alternative free of a quantifier.
 *
 * The alternatives sit side by side rather than nested inside one group, which is what keeps the
 * pattern inside the complexity budget the `typescript:S5843` quality gate enforces - nesting an
 * alternation inside another one prices every quantifier under it a level higher. They are all
 * non-capturing: this value is public, and capture groups on it were a shape consumers could read
 * (`match[1]` used to equal `match[0]`) while nothing in the grid ever did. Exposing no groups is
 * honest about that, where renumbering them silently would not be.
 *
 * The numeric alternative writes the `x` as optional rather than splitting decimal from
 * hexadecimal, so it also admits `&#abc;` - `#` with hexadecimal digits but no `x`. That is not a
 * reference, so this errs toward treating a handful of unrealistic strings as markup. The
 * sanitizer seeing slightly too much is the safe direction to be imprecise in.
 *
 * Two residuals, both deliberate. The semicolon-less legacy named form (`&copy 2024`, which a
 * parser still decodes, with a parse error) is out of scope, so such content now renders literally;
 * the old pattern only decoded it when an unrelated `;` happened to appear later in the same
 * string, which made the behavior depend on the rest of the value. And the tag alternative still
 * matches prose shaped like a tag, `Type <Enter> to continue` or `<none>`, because the only way to
 * exclude it is a tag-name allowlist, which would drop custom elements from headers. Such a label
 * still reaches `innerHTML`, and so still throws under a Trusted Types policy - the accidental
 * crash this pattern narrows is reduced, not eliminated.
 *
 * The named form requires at least two characters on purpose. HTML defines no single-letter named
 * reference - the shortest are two, such as `&lt;` and `&ni;` - so the floor costs nothing and it
 * is what keeps `R&D; notes` out of the sink. Matching by shape cannot be exact: `&Dx;` is not a
 * reference either, yet it is spelled like one. Testing the ~2200 real names would mean a table
 * lookup on a path that runs for every rendered header, and a browser renders an unknown
 * reference literally anyway, so shape is where this stops.
 *
 * It stays unanchored, so a string mixing prose with a real reference (`Smith & Sons; &amp; more`)
 * still matches on the reference and still reaches the sanitizer.
 *
 * The `i` flag carries the case-insensitivity that tag names and hexadecimal digits need anyway
 * (`<IMG SRC=x>`, `&#X41;`), which is what lets the character classes stay this short. There is
 * deliberately no `g` flag: it would make `.test()` stateful through `lastIndex`, so consecutive
 * calls on the same pattern would disagree about identical content.
 */
export const HTML_CHARACTERS =
  /(?:<\/?[a-z][^<>]*>)|(?:<[!?])|(?:&[a-z][a-z\d]+;)|(?:&#x?[\da-f]+;)/i;

/**
 * Shared "warn once" key for every missing-sanitizer warning, so that all DOM
 * write surfaces (headers, context menu, dialogs, notifications, editors)
 * collapse into a single warning per Handsontable instance.
 */
export const SANITIZER_WARN_KEY = 'sanitizer';

/**
 * Builds the missing-sanitizer warning. Every surface that writes raw HTML uses this, whether it
 * goes through `fastInnerHTML` or sanitizes a string first (`utils/sanitizer.ts`), so the wording
 * cannot drift between them.
 *
 * It lives here rather than beside its second caller because `utils/sanitizer.ts` already imports
 * from this module, and the reverse direction would be a cycle. That makes it public through
 * `Handsontable.dom`, like `HTML_CHARACTERS` and `SANITIZER_WARN_KEY` above it - accepted
 * deliberately: it is a pure string builder, and it is useful to anyone writing their own sink.
 *
 * @param {string} context The write surface that is about to receive raw HTML.
 * @returns {string} The warning message.
 */
export function missingSanitizerMessage(context: string): string {
  return `HTML content is being written to the DOM ("${context}") without a sanitizer. ` +
    'Configure the "sanitizer" option to prevent XSS vulnerabilities.';
}

/**
 * Default scope used when a caller writes raw HTML without supplying a per-instance
 * scope. Keeps the warning to once per process for such callers.
 */
const defaultSanitizerWarnScope = {};

/**
 * Insert content into element trying to avoid innerHTML method.
 *
 * @param {HTMLElement} element An element to write into.
 * @param {string} content The text to write.
 * @param {boolean|function(string, SanitizerContext): (string|object)} [sanitizer] When a function, use it as the sanitizer; when `false`,
 * write the content as raw HTML on purpose (no warning); when `true` (the default), write the content as raw HTML and
 * warn once that no sanitizer is configured.
 * @param {SanitizerContext} [context] The sanitization context passed as the second argument to a custom sanitizer function, and
 * used in the missing-sanitizer warning to identify the write surface.
 * @param {object} [scope] Object the "warn once" state is bound to (`hot.rootElement` at every call site
 * inside the grid), so the warning is shown at most once per Handsontable instance.
 */
export function fastInnerHTML(
  element: HTMLElement, content: string,
  sanitizer: boolean | ((html: string, context: SanitizerContext) => string | TrustedHTMLLike) = true,
  context: SanitizerContext = 'innerHTML',
  scope: object = defaultSanitizerWarnScope): void {
  if (HTML_CHARACTERS.test(content)) {
    let sanitized: string | TrustedHTMLLike;

    if (typeof sanitizer === 'function') {
      // `?? ''` rather than `?? content`: a sanitizer that returns nothing for input it strips
      // entirely must not have the raw input written back, which would undo the sanitizing. The
      // declared return type is `string`, but JavaScript callers are not held to it, and without
      // this guard the literal word "undefined" reaches the DOM.
      sanitized = sanitizer(content, context) ?? '';
    } else {
      // `false` means the caller renders raw HTML deliberately (for example, the `html` cell type).
      // Any other non-function value (the default `true`) is an implicit raw write, so nudge once
      // toward configuring a sanitizer to prevent XSS.
      if (sanitizer !== false) {
        warnOnce(scope, SANITIZER_WARN_KEY, missingSanitizerMessage(context));
      }

      sanitized = content;
    }

    const target = getCellContentRoot(element);

    if (sanitized === '') {
      // A sanitizer that stripped the payload entirely leaves nothing to write. Clearing the
      // element is not the same as assigning `''` to `innerHTML`: that is a Trusted Types sink
      // whatever the value, so under `require-trusted-types-for 'script'` the empty string throws
      // and a stripped cell takes the grid down instead of rendering blank.
      empty(target);

      return;
    }

    // The sanitizer's value reaches the sink exactly as returned. A page enforcing Trusted Types
    // hands back a `TrustedHTML`, which the sink accepts and a plain string is rejected in place
    // of - so this must never coerce, concatenate, or re-test the value. The cast is only for the
    // DOM lib's `string` typing; `TrustedHTML` is absent from it at this TypeScript version.
    target.innerHTML = sanitized as string;
  } else {
    fastInnerText(element, content);
  }
}

/**
 * Insert text content into element.
 *
 * @param {HTMLElement} element An element to write into.
 * @param {string} content The text to write.
 */
export function fastInnerText(element: HTMLElement, content: string): void {
  const target = getCellContentRoot(element);
  const child = target.firstChild;

  if (child && child.nodeType === 3 && child.nextSibling === null) {
    // fast lane - replace existing text node
    child.textContent = content;

  } else {
    // slow lane - empty element and insert a text node
    empty(target);
    target.appendChild(target.ownerDocument.createTextNode(content));
  }
}

/**
 * The class of the clipping wrapper the rendering engine places inside a cell whose row has an
 * exact height. A table cell cannot be shorter than its content, so the engine moves the content
 * into this wrapper, which is taken out of flow and clipped to the cell's padding box.
 *
 * @type {string}
 */
export const CELL_CLIP_CLASS = 'htCellClip';

/**
 * Returns the element a cell's content belongs in: the engine's clipping wrapper when the cell
 * holds one (and nothing else), otherwise the cell itself. Renderers write through this so the
 * wrapper survives a redraw instead of being wiped and rebuilt on every draw.
 *
 * @param {HTMLElement} element The cell element (or any element, which is then returned as-is).
 * @returns {HTMLElement}
 */
export function getCellContentRoot(element: HTMLElement): HTMLElement {
  const child = element.firstChild;

  // Cheap checks first: this runs for every cell on every draw. A text node (the common case) and a
  // cell with several children exit on integer compares before the type guard runs. A falsy check
  // rather than `=== null`: a bare object standing in for an element (tests) has no `firstChild`.
  if (!child || child.nodeType !== Node.ELEMENT_NODE || child.nextSibling !== null) {
    return element;
  }

  return isHTMLElement(child) && hasClass(child, CELL_CLIP_CLASS) ? child : element;
}

/**
 * Whether a body cell has a row header as its previous sibling, so the row header owns the gridline
 * in front of it and the inline-start overlay paints over that pixel.
 *
 * Read from the DOM because which cells stand behind a row header is not a fixed index: the first
 * rendered column of a scrolled grid does too. The mirror of `standsBelowColumnHeader` on the row axis.
 *
 * @param {HTMLElement} cell The `td` to check.
 * @returns {boolean}
 */
export function standsBehindRowHeader(cell: HTMLElement): boolean {
  return cell.previousElementSibling?.nodeName === 'TH';
}

/**
 * Whether the gridline in front of a cell lies under an inline-start overlay, which paints over the
 * layer the cell's editor and selection edge live in. The gridline is the pixel just before the cell,
 * so it is covered when the overlay's table reaches the cell or goes past it. Half a pixel absorbs the
 * fractional sizes of a zoomed page.
 *
 * Works on rectangles, so each caller reads them through its own sanctioned path.
 *
 * @param {{ left: number, right: number }} cellRect The cell's bounding rectangle.
 * @param {{ left: number, right: number }} overlayRect The bounding rectangle of the overlay's table.
 * @param {boolean} isRtl `true` when the grid is laid out right to left.
 * @returns {boolean}
 */
export function isStartGapCovered(
  cellRect: { left: number, right: number },
  overlayRect: { left: number, right: number },
  isRtl: boolean
): boolean {
  const gap = isRtl ? overlayRect.left - cellRect.right : cellRect.left - overlayRect.right;

  return gap < 0.5;
}

/**
 * Whether the gridline above a cell lies under a top overlay, which paints over the layer the cell's
 * selection edge lives in. The row axis twin of {@link isStartGapCovered}: the gridline is the pixel
 * just above the cell, so it is covered when the overlay's table reaches the cell or goes past it.
 *
 * @param {{ top: number, bottom: number }} cellRect The cell's bounding rectangle.
 * @param {{ top: number, bottom: number }} overlayRect The bounding rectangle of the overlay's table.
 * @returns {boolean}
 */
export function isTopGapCovered(
  cellRect: { top: number, bottom: number },
  overlayRect: { top: number, bottom: number }
): boolean {
  return cellRect.top - overlayRect.bottom < 0.5;
}

/**
 * Returns true if element is attached to the DOM and visible, false otherwise.
 *
 * @param {HTMLElement} element An element to check.
 * @returns {boolean}
 */
export function isVisible(element: HTMLElement): boolean {
  // Fast path: use the native checkVisibility() API (Chrome 105+, Firefox 106+, Safari 17.4+).
  // With no options it checks whether the element has an associated box — returning false for
  // display:none and display:contents — and whether any ancestor sets content-visibility:hidden.
  // This is stricter than the legacy walk below (which only catches display:none), but the
  // extra cases are also semantically invisible, so the stricter result is correct.
  // The benefit over the legacy walk: O(1) browser-native time instead of O(DOM depth) with
  // per-node getComputedStyle() calls that force full-document layout recalculation.
  if (typeof element.checkVisibility === 'function') {
    return element.checkVisibility();
  }

  // Legacy fallback: manual ancestor walk for browsers that do not support checkVisibility().
  const documentElement = element.ownerDocument.documentElement;
  const windowElement = element.ownerDocument.defaultView;
  let next: Node | null = element;

  while (next !== documentElement) { // until <html> reached
    if (next === null) { // parent detached from DOM
      return false;

    } else if (isShadowRoot(next)) { // this is Web Components Shadow DOM
      // see: http://w3c.github.io/webcomponents/spec/shadow/#encapsulation
      // according to spec, should be if (next.ownerDocument !== window.document), but that doesn't work yet

      // `impl` was a non-standard property in Chrome 33.0.1723.0 canary (2013-11-29) that exposed the
      // internal implementation node when Web Platform features were disabled. It is no longer present
      // in any supported browser, but we keep the fallback to avoid a silent regression on very old builds.
      interface ShadowHostWithImpl extends HTMLElement { impl?: HTMLElement }
      const host = next.host as ShadowHostWithImpl;

      if (host.impl) { // Chrome 33.0.1723.0 canary (2013-11-29) Web Platform features disabled
        return isVisible(host.impl);

      } else { // Chrome 33.0.1723.0 canary (2013-11-29) Web Platform features enabled
        return isVisible(host);
      }

    } else if (next.nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
      return false; // this is a node detached from document in IE8

    } else if (next.nodeType === Node.ELEMENT_NODE && isHTMLElement(next) &&
      windowElement?.getComputedStyle(next).display === 'none') {
      return false;
    }

    next = next.parentNode;
  }

  return true;
}

/**
 * Returns true if the element has the height set to `0` or `0px` and overflow to `hidden` (height deliberately set to be 0).
 *
 * @param {HTMLElement} element The element to check.
 * @returns {boolean} `true` if the element has height set to `0` or `0px` and overflow is set to `hidden`, `false` otherwise.
 */
export function hasZeroHeight(element: HTMLElement): boolean {
  const rootDocument = element.ownerDocument;
  const rootWindow = rootDocument.defaultView;
  let currentElement: HTMLElement | null = element;

  while (currentElement.parentElement) {
    if (currentElement.style.height === '0px' || currentElement.style.height === '0') {
      const computedOverflow = rootWindow?.getComputedStyle(currentElement)
        .getPropertyValue('overflow');

      return computedOverflow === 'hidden' || computedOverflow === 'clip';
    }

    currentElement = currentElement.parentElement;
  }

  return false;
}

/**
 * Returns elements top and left offset relative to the document. Function is not compatible with jQuery offset.
 *
 * @param {HTMLElement} element An element to get the offset position from.
 * @returns {object} Returns object with `top` and `left` props.
 */
export function offset(element: HTMLElement): { left: number, top: number } {
  const rootDocument = element.ownerDocument;
  const rootWindow = rootDocument.defaultView;
  const documentElement = rootDocument.documentElement;
  let elementToCheck: HTMLElement | null = element;
  let offsetLeft;
  let offsetTop;
  let lastElem: HTMLElement;

  offsetLeft = elementToCheck.offsetLeft;
  offsetTop = elementToCheck.offsetTop;
  lastElem = elementToCheck;

  /* eslint-disable no-cond-assign */
  while (elementToCheck = (isHTMLElement(elementToCheck.offsetParent) ? elementToCheck.offsetParent : null)) {
    // from my observation, document.body always has scrollLeft/scrollTop == 0
    if (elementToCheck === rootDocument.body) {
      break;
    }
    // If the element is inside an SVG context, the `offsetParent` can be
    // a <foreignObject> that does not have properties `offsetLeft` and `offsetTop` defined.
    if (!('offsetLeft' in elementToCheck)) {
      break;
    }
    offsetLeft += elementToCheck.offsetLeft;
    offsetTop += elementToCheck.offsetTop;
    lastElem = elementToCheck;
  }

  // slow - http://jsperf.com/offset-vs-getboundingclientrect/6
  if (lastElem && lastElem.style.position === 'fixed') {
    // if(lastElem !== document.body) { //faster but does gives false positive in Firefox
    offsetLeft += (rootWindow?.pageXOffset ?? 0) || documentElement.scrollLeft;
    offsetTop += (rootWindow?.pageYOffset ?? 0) || documentElement.scrollTop;
  }

  return {
    left: offsetLeft,
    top: offsetTop
  };
}

/**
 * Returns the document's scrollTop property.
 *
 * @param {Window} [rootWindow] The document window owner.
 * @returns {number}
 */
// eslint-disable-next-line no-restricted-globals
export function getWindowScrollTop(rootWindow: Window = window): number {
  return rootWindow.scrollY;
}

/**
 * Returns the document's scrollLeft property.
 *
 * @param {Window} [rootWindow] The document window owner.
 * @returns {number}
 */
// eslint-disable-next-line no-restricted-globals
export function getWindowScrollLeft(rootWindow: Window = window): number {
  return rootWindow.scrollX;
}

/**
 * Returns the provided element's scrollTop property.
 *
 * @param {HTMLElement} element An element to get the scroll top position from.
 * @param {Window} [rootWindow] The document window owner.
 * @returns {number}
 */
// eslint-disable-next-line no-restricted-globals
export function getScrollTop(element: HTMLElement | Window, rootWindow: Window = window): number {
  // `isHTMLElement`, not `instanceof Window`: a window from another realm (an iframe driven from
  // the parent page) fails the realm-bound test, fell through to `window.scrollTop`, and returned
  // `undefined` — the row calculators then built the band from it, on the last rows of the grid.
  if (isHTMLElement(element)) {
    return element.scrollTop;
  }

  return getWindowScrollTop(rootWindow);
}

/**
 * Returns the provided element's scrollLeft property.
 *
 * @param {HTMLElement} element An element to get the scroll left position from.
 * @param {Window} [rootWindow] The document window owner.
 * @returns {number}
 */
// eslint-disable-next-line no-restricted-globals
export function getScrollLeft(element: HTMLElement | Window, rootWindow: Window = window): number {
  // Cross-realm safe for the reason given on `getScrollTop`.
  if (isHTMLElement(element)) {
    return element.scrollLeft;
  }

  return getWindowScrollLeft(rootWindow);
}

/**
 * Returns a DOM element responsible for scrolling of the provided element.
 *
 * @param {HTMLElement} element An element to get the scrollable element from.
 * @returns {HTMLElement} Element's scrollable parent.
 */
export function getScrollableElement(element: HTMLElement): HTMLElement | Window {
  const rootDocument = element.ownerDocument;
  const rootWindow = rootDocument.defaultView;

  const props = ['auto', 'scroll'];
  let el: HTMLElement | null = element.parentElement;

  while (el && el.style && rootDocument.body !== el) {
    let { overflow, overflowX, overflowY } = el.style;

    if ([overflow, overflowX, overflowY].includes('scroll')) {
      return el;

    } else {
      if (rootWindow) {
        ({ overflow, overflowX, overflowY } = rootWindow.getComputedStyle(el));
      }

      if (props.includes(overflow) || props.includes(overflowX) || props.includes(overflowY)) {
        return el;
      }
    }

    // The '+ 1' after the scrollHeight/scrollWidth is to prevent problems with zoomed out Chrome.
    if (el.clientHeight <= el.scrollHeight + 1 && (props.includes(overflowY) || props.includes(overflow))) {
      return el;
    }
    if (el.clientWidth <= el.scrollWidth + 1 && (props.includes(overflowX) || props.includes(overflow))) {
      return el;
    }

    el = el.parentElement;
  }

  return rootWindow ?? rootDocument.documentElement;
}

/**
 * Get the maximum available `scrollTop` value for the provided element.
 *
 * @param {HTMLElement} element The element to get the maximum scroll top value from.
 * @returns {number} The maximum scroll top value.
 */
export function getMaximumScrollTop(element: HTMLElement) {
  return element.scrollHeight - element.clientHeight;
}

/**
 * Get the maximum available `scrollLeft` value for the provided element.
 *
 * @param {HTMLElement} element The element to get the maximum scroll left value from.
 * @returns {number} The maximum scroll left value.
 */
export function getMaximumScrollLeft(element: HTMLElement) {
  return element.scrollWidth - element.clientWidth;
}

const OVERFLOW_TRIMMING_VALUES = ['scroll', 'hidden', 'auto', 'clip'];
const OVERFLOW_CONCRETE_VALUES = ['visible', 'clip', 'hidden', 'scroll', 'auto', 'overlay'];

/**
 * One of the two overflow axes an element can trim on.
 */
export type OverflowAxis = 'x' | 'y';

/**
 * Checks whether a single overflow axis traps the table on that axis, for the single-answer form of
 * `getTrimmingContainer()` (no `axis` argument).
 *
 * `overflow: clip` establishes no scroll port. When an axis is `clip` while the perpendicular axis
 * stays `visible`, it does not trap the table's scroll — the table still scrolls with the window on
 * the visible axis. A width-constrained, window-scrolled table sets `overflow-x: clip` on its root
 * (see core.ts, DEV-1025). The single-answer form has to name one container for both axes, so
 * treating that root as the trimming container would drop the overlays out of window-scroll mode
 * (frozen rows stop pinning, vertical virtualization stops). Such a single-axis clip must not
 * qualify the axis as trimming there.
 *
 * The per-axis form of `getTrimmingContainer()` does not use this exemption: asked about the
 * horizontal axis alone, an `overflow-x: clip` ancestor is the correct answer, and the vertical axis
 * gets its own, separate answer.
 *
 * @param {string} axis The `overflow-x`/`overflow-y` value of the axis being tested.
 * @param {string} perpendicular The `overflow` value of the other axis.
 * @returns {boolean}
 */
function overflowAxisTraps(axis: string, perpendicular: string): boolean {
  return OVERFLOW_TRIMMING_VALUES.includes(axis) &&
    !(axis === 'clip' && (perpendicular === 'visible' || perpendicular === ''));
}

/**
 * Resolves the effective `overflow-x`/`overflow-y` of an element, preferring inline styles.
 *
 * The inline `overflow` shorthand can carry two values (`overflow: clip visible` → x, y). Some
 * engines (jsdom) neither split that shorthand into `overflowX`/`overflowY` nor reflect it in the
 * computed style, so the shorthand string is parsed directly. An inline value is only preferred when
 * it is a concrete overflow keyword; a global keyword (`inherit`, `initial`, `revert`, `unset`) or
 * any other non-concrete value falls back to the computed style, which resolves it to the real value
 * (e.g. an inherited `auto`). Otherwise an inline `inherit` would be read literally and miss the
 * scroll value it inherits.
 *
 * @param {HTMLElement} el The element to read overflow from.
 * @param {CSSStyleDeclaration} computedStyle The element's computed style.
 * @returns {{ x: string, y: string }}
 */
function resolveOverflowAxes(el: HTMLElement, computedStyle: CSSStyleDeclaration): { x: string, y: string } {
  const shorthand = el.style.overflow.split(/\s+/).filter(Boolean);
  const [shorthandX = '', shorthandY = shorthandX] = shorthand;
  const resolveAxis = (inlineAxis: string, shorthandAxis: string, computedProperty: string): string => {
    const inline = inlineAxis || shorthandAxis;

    return OVERFLOW_CONCRETE_VALUES.includes(inline) ? inline : computedStyle.getPropertyValue(computedProperty);
  };

  return {
    x: resolveAxis(el.style.overflowX, shorthandX, 'overflow-x'),
    y: resolveAxis(el.style.overflowY, shorthandY, 'overflow-y'),
  };
}

/**
 * Checks whether the element trims the table on the given axis, for the per-axis form of
 * `getTrimmingContainer()`. Any trapping value on that axis counts; the perpendicular axis is
 * irrelevant, because the caller resolves it separately.
 *
 * @param {HTMLElement} el The element to test.
 * @param {OverflowAxis} axis The axis to test.
 * @param {Window | null} rootWindow The element's window, or `null` for a detached document.
 * @returns {boolean}
 */
function elementTrapsAxis(el: HTMLElement, axis: OverflowAxis, rootWindow: Window | null): boolean {
  if (rootWindow) {
    const axes = resolveOverflowAxes(el, rootWindow.getComputedStyle(el));

    return OVERFLOW_TRIMMING_VALUES.includes(axes[axis]);
  }

  // No window to compute against, so only the inline style can be read - and the `overflow`
  // shorthand has to be split the way `resolveOverflowAxes` splits it. Comparing the whole string
  // matched nothing for a two-value shorthand (`overflow: clip visible`), which is exactly the
  // shape the per-axis form exists to resolve.
  const shorthand = el.style.overflow.split(/\s+/).filter(Boolean);
  const [shorthandX = '', shorthandY = shorthandX] = shorthand;
  const inlineAxis = axis === 'x'
    ? el.style.overflowX || shorthandX
    : el.style.overflowY || shorthandY;

  return OVERFLOW_TRIMMING_VALUES.includes(inlineAxis);
}

/**
 * The CSS properties whose presence on an element makes it the containing block for its
 * `position: fixed` descendants, instead of the viewport.
 *
 * Every one of them is checked because any single one is enough: a grid inside a centred modal
 * (`transform: translate(-50%, -50%)`) is the common case, and `filter`, `backdrop-filter`,
 * `perspective`, `contain` and the matching `will-change` hints all do the same thing.
 */
const FIXED_CONTAINING_BLOCK_PROPS = [
  'transform',
  'translate',
  'rotate',
  'scale',
  'perspective',
  'filter',
  'backdropFilter',
] as const;

/**
 * The `contain` values that make an element the containing block for fixed descendants. `size` and
 * `inline-size` alone do not.
 */
const FIXED_CONTAINING_BLOCK_CONTAIN = ['paint', 'layout', 'strict', 'content'];

/**
 * The `will-change` hints that make an element the containing block for fixed descendants, even
 * while the property they name is still `none`: one per property checked above, plus `contain`.
 * `container-type` is left out on purpose - a hint naming it does not.
 */
const FIXED_CONTAINING_BLOCK_WILL_CHANGE = [
  'transform',
  'translate',
  'rotate',
  'scale',
  'perspective',
  'filter',
  'backdrop-filter',
  'contain',
];

/**
 * Tells whether an element is the containing block for its `position: fixed` descendants.
 *
 * @param {CSSStyleDeclaration} style The element's computed style.
 * @returns {boolean}
 */
function establishesFixedContainingBlock(style: CSSStyleDeclaration): boolean {
  const hasProp = FIXED_CONTAINING_BLOCK_PROPS.some((prop) => {
    const value = (style as unknown as Record<string, string>)[prop];

    return value !== undefined && value !== '' && value !== 'none';
  });

  if (hasProp) {
    return true;
  }

  const containValue = style.contain ?? '';

  if (FIXED_CONTAINING_BLOCK_CONTAIN.some(token => containValue.split(/\s+/).includes(token))) {
    return true;
  }

  const willChange = style.willChange ?? '';

  // `container-type` is deliberately NOT checked. It once implied layout containment, which does
  // make an element the containing block, but the CSS working group dropped that: measured in
  // Chromium 148 and 151, Firefox 153 and WebKit 26.5, no value of it (`size`, `inline-size`,
  // `scroll-state`) anchors a fixed descendant. Checking it moved the list away from its cell by the
  // container's offset in every container-query layout - measured 208px on the clip fixture.
  return FIXED_CONTAINING_BLOCK_WILL_CHANGE.some(token => willChange.split(/[\s,]+/).includes(token));
}

/**
 * Tells whether the root element reserves a scrollbar gutter on both inline edges
 * (`scrollbar-gutter: stable both-edges`). The gutter is there whether or not the browser draws a
 * scrollbar, so `innerWidth` and `clientWidth` are equal while the box a fixed element is laid out in
 * starts after the left gutter. A plain `stable` gutter reserves the inline-end side only, which
 * `clientWidth` already counts.
 *
 * @param {Window} rootWindow The window of the grid.
 * @param {HTMLElement} documentElement The root element.
 * @returns {boolean}
 */
function reservesGutterOnBothEdges(rootWindow: Window, documentElement: HTMLElement): boolean {
  const { scrollbarGutter } = rootWindow.getComputedStyle(documentElement);

  return typeof scrollbarGutter === 'string' && scrollbarGutter.includes('both-edges');
}

/**
 * Measures the box a `position: fixed` element is laid out in when no ancestor establishes a
 * containing block for it, as an empty `left: 0; right: 0` probe reports it.
 *
 * A root scrollbar drawn on the inline-start side (a right-to-left browser UI, Firefox's
 * `layout.scrollbar.side`) or a `scrollbar-gutter: stable both-edges` leaves a gutter at the left
 * edge, and the fixed box starts after it. No property answers that portably: `clientLeft` also
 * counts the `border-left` of `<html>` in Chromium but not in Firefox, and reads 0 for a reserved
 * `scrollbar-gutter`. The probe reads what the engine laid out. It is only run when the window is
 * wider than the viewport, which is the sign of a gutter on some side, or when the root reserves a
 * gutter on both edges, which draws no scrollbar under a launch that hides them. It falls back to the
 * given viewport when it measures nothing.
 *
 * @param {Document} rootDocument The document of the grid.
 * @param {Window} rootWindow The window of the grid.
 * @param {{ top: number, left: number, width: number, height: number }} viewport The fallback.
 * @returns {{ top: number, left: number, width: number, height: number }}
 */
function measureViewportFixedBox(
  rootDocument: Document,
  rootWindow: Window,
  viewport: { top: number, left: number, width: number, height: number }
): { top: number, left: number, width: number, height: number } {
  const { documentElement } = rootDocument;

  if (rootWindow.innerWidth <= documentElement.clientWidth && !reservesGutterOnBothEdges(rootWindow, documentElement)) {
    return viewport;
  }

  const probe = rootDocument.createElement('div');

  probe.style.cssText = 'position: fixed; top: 0; left: 0; right: 0; height: 0; visibility: hidden; '
    + 'pointer-events: none; margin: 0; padding: 0; border: 0;';
  documentElement.appendChild(probe);

  const { left, width } = probe.getBoundingClientRect();

  probe.remove();

  return width > 0 ? { ...viewport, left, width } : viewport;
}

/**
 * Returns the box a `position: fixed` descendant of `base` is actually laid out in, in viewport
 * coordinates.
 *
 * `position: fixed` resolves against the viewport only while no ancestor establishes a containing
 * block for it. The moment one does - and `transform` is the everyday case, because a centred
 * modal is written `transform: translate(-50%, -50%)` - `top` and `left` resolve against that
 * ancestor's PADDING box instead, and coordinates read from `getBoundingClientRect()` land the
 * element wherever that ancestor happens to sit. Measured on a centred modal, a list positioned
 * from raw viewport coordinates drifted 313px down and 384px right of its cell.
 *
 * The returned box answers all three questions such a caller has: subtract `top`/`left` to turn a
 * viewport coordinate into the value the element must be given, and use `width`/`height` as the
 * bounds the element has to stay inside.
 *
 * Falls back to the viewport, so a caller can use the result unconditionally. A root scrollbar
 * drawn on the left leaves a gutter the fixed box does not cover, so the fallback is measured with a
 * probe where one can exist (see `measureViewportFixedBox()`).
 * The viewport's own size is read from `documentElement.clientWidth`/`clientHeight`, which is
 * what a fixed box is laid out in - `innerWidth`/`innerHeight` include the classic scrollbar
 * gutters and, on mobile, the area under collapsible browser chrome.
 *
 * @param {HTMLElement} base The `position: fixed` element, or any element in its subtree.
 * @returns {{ top: number, left: number, width: number, height: number }}
 */
export function getFixedContainingBlockRect(
  base: HTMLElement
): { top: number, left: number, width: number, height: number } {
  const rootDocument = base.ownerDocument;
  const rootWindow = rootDocument.defaultView;
  const viewport = {
    top: 0,
    left: 0,
    width: rootDocument.documentElement.clientWidth,
    height: rootDocument.documentElement.clientHeight,
  };

  if (!rootWindow) {
    return viewport;
  }

  // Walked with `parentNode` plus an explicit hop over a shadow boundary, the way `getParent()`
  // and `closest()` do. `parentElement` returns `null` at a `ShadowRoot` (it is not an Element),
  // so a grid embedded in a web component - the case core stamps `ht-shadow-dom` for - would
  // stop the walk inside its own shadow tree and never see the host page's transformed modal,
  // which is exactly the misplacement this function exists to prevent.
  let node: Node | null = base.parentNode;

  while (node && node !== rootDocument.documentElement) {
    if (isShadowRoot(node)) {
      node = node.host;

      continue;
    }

    if (!isHTMLElement(node)) {
      node = node.parentNode;

      continue;
    }

    const el = node;
    const style = rootWindow.getComputedStyle(el);

    if (establishesFixedContainingBlock(style)) {
      const rect = el.getBoundingClientRect();
      const borderTop = parseFloat(style.borderTopWidth) || 0;
      const borderLeft = parseFloat(style.borderLeftWidth) || 0;
      const borderBottom = parseFloat(style.borderBottomWidth) || 0;
      const borderRight = parseFloat(style.borderRightWidth) || 0;

      // The containing block is the PADDING box, so the borders are not part of it.
      return {
        top: rect.top + borderTop,
        left: rect.left + borderLeft,
        width: Math.max(rect.width - borderLeft - borderRight, 0),
        height: Math.max(rect.height - borderTop - borderBottom, 0),
      };
    }

    node = el.parentNode;
  }

  return measureViewportFixedBox(rootDocument, rootWindow, viewport);
}

/**
 * Returns a DOM element responsible for trimming the provided element.
 *
 * Without `axis`, one container is named for both axes: the nearest ancestor that traps on either
 * axis, where a single-axis `clip` next to a `visible` axis does not count (see `overflowAxisTraps`).
 * This is the public `Handsontable.dom.getTrimmingContainer()` contract.
 *
 * With `axis`, the answer is per axis: the nearest ancestor whose `overflow-x` (or `overflow-y`) is
 * `scroll`, `hidden`, `auto`, or `clip`, regardless of the other axis. The two axes can resolve to
 * different containers — a root with `overflow-x: clip` and no vertical clip trims horizontally
 * while the window still owns the vertical axis. The rendering engine asks per axis.
 *
 * @param {HTMLElement} base Base element.
 * @param {OverflowAxis} [axis] The axis to resolve. Omit for the single-answer form.
 * @returns {HTMLElement} Base element's trimming parent.
 */
export function getTrimmingContainer(base: HTMLElement, axis?: OverflowAxis): HTMLElement | Window {
  const rootDocument = base.ownerDocument;
  const rootWindow = rootDocument.defaultView;

  let el: HTMLElement | null = base.parentElement;

  while (el && el.style && rootDocument.body !== el) {
    if (axis !== undefined) {
      if (elementTrapsAxis(el, axis, rootWindow)) {
        return el;
      }
    } else if (rootWindow) {
      const { x, y } = resolveOverflowAxes(el, rootWindow.getComputedStyle(el));

      if (overflowAxisTraps(x, y) || overflowAxisTraps(y, x)) {
        return el;
      }
    } else if (el.style.overflow !== 'visible' && el.style.overflow !== '') {
      return el;
    }

    el = el.parentElement;
  }

  return rootWindow ?? rootDocument.documentElement;
}

/**
 * Returns a style property for the provided element. (Be it an inline or external style).
 *
 * @param {HTMLElement} element An element to get the style from.
 * @param {string} prop Wanted property.
 * @param {Window} [rootWindow] The document window owner.
 * @returns {string|undefined} Element's style property.
 */
// eslint-disable-next-line no-restricted-globals
export function getStyle(element: HTMLElement | Window, prop: string, rootWindow: Window = window): string | undefined {
  if (!element) {
    return;

  } else if (element instanceof Window) {
    if (prop === 'width') {
      return `${element.innerWidth}px`;

    } else if (prop === 'height') {
      return `${element.innerHeight}px`;
    }

    return;
  }

  const styleProp = element.style.getPropertyValue(prop) ||
    (element.style as unknown as Record<string, string>)[prop];

  if (styleProp !== '' && styleProp !== undefined) {
    return styleProp;
  }

  const computedStyle = rootWindow.getComputedStyle(element);
  const computedProp = computedStyle.getPropertyValue(prop) ||
    (computedStyle as unknown as Record<string, string>)[prop];

  if (computedProp !== '' && computedProp !== undefined) {
    return computedProp;
  }
}

/**
 * Verifies if element fit to provided CSSRule.
 *
 * @param {Element} element Element to verify with selector text.
 * @param {CSSRule} rule Selector text from CSSRule.
 * @returns {boolean}
 */
export function matchesCSSRules(element: Element, rule: CSSRule): boolean {
  let result = false;

  if (rule instanceof CSSStyleRule && rule.selectorText) {
    // msMatchesSelector is a non-standard alias present in IE and old Edge
    type ElementWithMs = Element & { msMatchesSelector: (selector: string) => boolean };
    const elementWithMs = element as ElementWithMs;

    if ('msMatchesSelector' in element && typeof elementWithMs.msMatchesSelector === 'function') {
      result = elementWithMs.msMatchesSelector(rule.selectorText);

    } else if (element.matches) {
      result = element.matches(rule.selectorText);
    }
  }

  return result;
}

/**
 * Returns the element's outer width.
 *
 * @param {HTMLElement} element An element to get the width from.
 * @returns {number} Element's outer width.
 */
export function outerWidth(element: HTMLElement): number {
  return element.offsetWidth;
}

/**
 * Returns the element's outer height.
 *
 * @param {HTMLElement} element An element to get the height from.
 * @returns {number} Element's outer height.
 */
export function outerHeight(element: HTMLElement): number {
  return element.offsetHeight;
}

/**
 * Returns the element's inner height.
 *
 * @param {HTMLElement} element An element to get the height from.
 * @returns {number} Element's inner height.
 */
export function innerHeight(element: HTMLElement | Window): number {
  return element instanceof Window ? element.innerHeight : element.clientHeight;
}

/**
 * Returns the element's inner width.
 *
 * @param {HTMLElement} element An element to get the width from.
 * @returns {number} Element's inner width.
 */
export function innerWidth(element: HTMLElement | Window): number {
  return element instanceof Window ? element.innerWidth : element.clientWidth;
}

/**
 * @param {HTMLElement} element An element to which the event is added.
 * @param {string} event The event name.
 * @param {Function} callback The callback to add.
 */
export function addEvent(element: HTMLElement, event: string, callback: (event?: Event) => void): void {
  element.addEventListener(event, callback, false);
}

/**
 * @param {HTMLElement} element An element from which the event is removed.
 * @param {string} event The event name.
 * @param {Function} callback The function reference to remove.
 */
export function removeEvent(element: HTMLElement, event: string, callback: () => void): void {
  element.removeEventListener(event, callback, false);
}

/**
 * Returns caret position in text input.
 *
 * @author https://stackoverflow.com/questions/263743/how-to-get-caret-position-in-textarea
 * @param {HTMLInputElement|HTMLTextAreaElement} el An element to check.
 * @returns {number}
 */
export function getCaretPosition(el: HTMLInputElement | HTMLTextAreaElement): number {
  if (el.selectionStart) {
    return el.selectionStart;
  }

  return 0;
}

/**
 * Returns end of the selection in text input.
 *
 * @param {HTMLInputElement|HTMLTextAreaElement} el An element to check.
 * @returns {number}
 */
export function getSelectionEndPosition(el: HTMLInputElement | HTMLTextAreaElement): number {
  if (el.selectionEnd) {
    return el.selectionEnd;
  }

  return 0;
}

/**
 * Returns text under selection.
 *
 * @param {Window} [rootWindow] The document window owner.
 * @returns {string}
 */
// eslint-disable-next-line no-restricted-globals
export function getSelectionText(rootWindow: Window = window): string {
  const rootDocument = rootWindow.document;
  let text = '';

  if (rootWindow.getSelection) {
    text = rootWindow.getSelection()?.toString() ?? '';

  } else {
    // `document.selection` is an IE-only non-standard API
    type DocWithSelection = Document & { selection?: { type: string; createRange(): { text: string } } };

    if ('selection' in rootDocument) {
      const docWithSel = rootDocument as DocWithSelection;

      if (docWithSel.selection && docWithSel.selection.type !== 'Control') {
        text = docWithSel.selection.createRange().text;
      }
    }
  }

  return text;
}

/**
 * Cross-platform helper to clear text selection.
 *
 * @param {Window} [rootWindow] The document window owner.
 */
// eslint-disable-next-line no-restricted-globals
export function clearTextSelection(rootWindow: Window = window): void {
  // http://stackoverflow.com/questions/3169786/clear-text-selection-with-javascript
  if (rootWindow.getSelection) {
    const sel = rootWindow.getSelection();

    if (sel?.empty) { // Chrome
      sel.empty();
    } else if (sel?.removeAllRanges) { // Firefox
      sel.removeAllRanges();
    }
  }
}

/**
 * Sets caret position in text input.
 *
 * For input types that do not support the selection API (for example, `date`, `time`,
 * `datetime-local`, or `number`), the element is focused and the caret position is left untouched,
 * because calling `setSelectionRange()` on them throws an `InvalidStateError`.
 *
 * @author http://blog.vishalon.net/index.php/javascript-getting-and-setting-caret-position-in-textarea/
 * @param {HTMLInputElement|HTMLTextAreaElement} element An element to process.
 * @param {number} pos The selection start position.
 * @param {number} endPos The selection end position.
 */
export function setCaretPosition(
  element: HTMLInputElement | HTMLTextAreaElement, pos: number, endPos: number | undefined
): void {
  if (endPos === undefined) {
    endPos = pos;
  }

  if (element.setSelectionRange) {
    element.focus();

    // `selectionStart` is `null` for input types that do not support selection.
    if (element.selectionStart === null) {
      return;
    }

    try {
      element.setSelectionRange(pos, endPos);
    } catch (err) {
      const elementParent = element.parentElement;

      if (elementParent) {
        const parentDisplayValue = elementParent.style.display;

        elementParent.style.display = 'block';
        element.setSelectionRange(pos, endPos);
        elementParent.style.display = parentDisplayValue;
      }
    }
  }
}

let cachedScrollbarWidth: number | undefined;

/**
 * Returns the fractional scaling compensation for scrollbar width calculation.
 *
 * @param {Document} rootDocument The onwer of the document.
 * @returns {number} The compensation for the scrollbar width, when the device pixel ratio is not an integer.
 */
// eslint-disable-next-line no-restricted-globals
export function getFractionalScalingCompensation(rootDocument: Document = document): number {
  if (!isWindowsOS()) {
    return 0;
  }

  // On Windows, fractional scaling makes the scrollbar wider to compensate for the anti-aliasing.
  // This is a workaround to calculate the correct scrollbar width.
  return Number.isInteger((rootDocument.defaultView?.devicePixelRatio) || 1) ? 0 : 2;
}

/**
 * Helper to calculate scrollbar width.
 * Source: https://stackoverflow.com/questions/986937/how-can-i-get-the-browsers-scrollbar-sizes.
 *
 * @private
 * @param {Document} rootDocument The owner of the document.
 * @returns {number}
 */
// eslint-disable-next-line no-restricted-globals
function walkontableCalculateScrollbarWidth(rootDocument = document) {
  const calculateScrollbarWidth = (shouldForceWebkitScrollbarStyles = false) => {
    const inner = rootDocument.createElement('div');

    inner.style.height = '200px';
    inner.style.width = '100%';

    const outer = rootDocument.createElement('div');

    outer.classList.add('htScrollbarTest');

    if (shouldForceWebkitScrollbarStyles) {
      outer.classList.add('htScrollbarSafariTest');
    }

    outer.style.boxSizing = 'content-box';
    outer.style.height = '150px';
    outer.style.left = '0px';
    outer.style.overflow = 'hidden';
    outer.style.position = 'absolute';
    outer.style.top = '0px';
    outer.style.width = '200px';
    outer.style.visibility = 'hidden';
    outer.appendChild(inner);

    rootDocument.body.appendChild(outer);

    const w1 = inner.offsetWidth;

    outer.style.overflow = 'scroll';

    let w2 = inner.offsetWidth;

    if (w1 === w2) {
      w2 = outer.clientWidth;
    }

    rootDocument.body.removeChild(outer);

    return w1 - w2;
  };

  const defaultScrollbarWidth = calculateScrollbarWidth();

  // Safari around 26.x (e.g. 26.2/26.3) changed how scrollbars are rendered: overlay scrollbars
  // and the standard scrollbar-color/scrollbar-width properties are preferred. When those are set
  // (e.g. on .wtHolder via theme), they override the non-standard ::-webkit-scrollbar per spec,
  // so the real scrollbar can be 0-width. Older Safari (before 26.1) sometimes reports 0 because
  // it needs explicit ::-webkit-scrollbar size to lay out a classic scrollbar; the fallback below
  // forces that via htScrollbarSafariTest so we get a correct non-zero width. We must only run
  // this fallback when isSafariBefore261(), otherwise Safari 26.1+ with overlay scrollbars would
  // be given 9px from the probe (which has no theme) while .wtHolder actually has 0-width overlay.
  if (defaultScrollbarWidth === 0 && isSafariBefore261() && !isMobileOrIpadOS()) {
    return calculateScrollbarWidth(true);
  }

  return defaultScrollbarWidth;
}

/**
 * Returns the computed width of the native browser scroll bar.
 *
 * @param {Document} [rootDocument] The owner of the document.
 * @returns {number} The computed width of the native browser scroll bar.
 */
// eslint-disable-next-line no-restricted-globals
export function getScrollbarWidth(rootDocument: Document = document): number {
  if (cachedScrollbarWidth === undefined) {
    cachedScrollbarWidth = walkontableCalculateScrollbarWidth(rootDocument);
  }

  return cachedScrollbarWidth;
}

/**
 * Checks if the provided element has a vertical scrollbar.
 *
 * @param {HTMLElement|Window} element An element to check.
 * @returns {boolean}
 */
export function hasVerticalScrollbar(element: HTMLElement | Window): boolean {
  if (element instanceof Window) {
    return element.document.body.scrollHeight > element.innerHeight;
  }

  return element.offsetWidth !== element.clientWidth;
}

/**
 * Checks if the provided element has a vertical scrollbar.
 *
 * @param {HTMLElement|Window} element An element to check.
 * @returns {boolean}
 */
export function hasHorizontalScrollbar(element: HTMLElement | Window): boolean {
  if (element instanceof Window) {
    return element.document.body.scrollWidth > element.innerWidth;
  }

  return element.offsetHeight !== element.clientHeight;
}

/**
 * Sets overlay position depending on it's type and used browser.
 *
 * @param {HTMLElement} overlayElem An element to process.
 * @param {number|string} left The left position of the overlay.
 * @param {number|string} top The top position of the overlay.
 */
export function setOverlayPosition(overlayElem: HTMLElement, left: string | number, top: string | number): void {
  overlayElem.style.transform = `translate3d(${left},${top},0)`;
}

/**
 * @param {HTMLElement} element An element to process.
 * @returns {number|Array}
 */
export function getCssTransform(element: HTMLElement): number | [string, string] {
  let transform;

  if (element.style.transform && (transform = element.style.transform) !== '') {
    return ['transform', transform];
  }

  return -1;
}

/**
 * @param {HTMLElement} element An element to process.
 */
export function resetCssTransform(element: HTMLElement): void {
  if (element.style.transform && element.style.transform !== '') {
    element.style.transform = '';
  }
}

/**
 * Determines if the given DOM element is an input field.
 * Notice: By 'input' we mean input, textarea and select nodes.
 *
 * @param {HTMLElement} element - DOM element.
 * @returns {boolean}
 */
export function isInput(element: HTMLElement): boolean {
  const inputs = ['INPUT', 'SELECT', 'TEXTAREA'];

  return element && (inputs.indexOf(element.nodeName) > -1 || element.contentEditable === 'true');
}

/**
 * Determines if the given DOM element is an input field placed OUTSIDE of HOT.
 * Notice: By 'input' we mean input, textarea and select nodes which have defined 'data-hot-input' attribute.
 *
 * @param {HTMLElement} element - DOM element.
 * @returns {boolean}
 */
export function isOutsideInput(element: HTMLElement): boolean {
  return isInput(element) && ('hotInput' in element.dataset) === false;
}

/**
 * Check if the given DOM element can be focused (by using "select" method).
 *
 * @param {HTMLElement} element - DOM element.
 */
export function selectElementIfAllowed(element: HTMLElement): void {
  const activeElement = getDeepActiveElement(element.ownerDocument);

  if (isHTMLElement(activeElement) && !isOutsideInput(activeElement) &&
      (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
    element.select();
  }
}

/**
 * Check if the provided element is detached from DOM.
 *
 * @param {HTMLElement} element HTML element to be checked.
 * @returns {boolean} `true` if the element is detached, `false` otherwise.
 */
export function isDetached(element: HTMLElement): boolean {
  return !element.parentNode;
}

/**
 * Set up an observer to recognize when the provided element first becomes visible and trigger a callback when it
 * happens.
 *
 * The observer is returned so the caller can disconnect it earlier - a pending delivery carries the state from
 * the moment its snapshot was taken, so it can arrive after the observed element (or its owner) is gone.
 *
 * @param {HTMLElement} elementToBeObserved Element to be observed.
 * @param {Function} callback The callback function.
 * @returns {IntersectionObserver} The observer watching the element.
 */
export function observeVisibilityChangeOnce(
  elementToBeObserved: HTMLElement, callback: () => void): IntersectionObserver {
  const visibilityObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        callback();
        observer.disconnect();
      }
    });
  });

  visibilityObserver.observe(elementToBeObserved);

  return visibilityObserver;
}

/**
 * The attribute that marks an element whose selection the stylesheet paints transparent, set and removed with
 * the `invisibleSelection` class. A cell's renderer rewrites its `className` on every render, which drops the
 * class while the selection stays, and it leaves other attributes alone. The stylesheet does not key on
 * `contenteditable` instead, because a user's renderer can make a cell editable, and its selection must show.
 */
const INVISIBLE_SELECTION_ATTRIBUTE = 'data-ht-invisible-selection';

/**
 * Add a `contenteditable` attribute, select the contents and optionally make that selection invisible
 * (the `invisibleSelection` class and the `data-ht-invisible-selection` attribute) on the provided element.
 *
 * @param {HTMLElement} element Element to be processed.
 * @param {boolean} [invisibleSelection=true] `true` if the class and the attribute should be added to the element.
 * @param {boolean} [ariaHidden=true] `true` if the `aria-hidden` attribute should be added to the processed element.
 */
export function makeElementContentEditableAndSelectItsContent(
  element: HTMLElement, invisibleSelection = true, ariaHidden = true) {
  const ownerDocument = element.ownerDocument;
  const range = ownerDocument.createRange();
  const sel = ownerDocument.defaultView?.getSelection();

  setAttribute(element, 'contenteditable', true);

  if (ariaHidden) {
    const hiddenAttr = A11Y_HIDDEN();

    setAttribute(element, hiddenAttr[0], hiddenAttr[1]);
  }

  if (invisibleSelection) {
    addClass(element, 'invisibleSelection');
    setAttribute(element, INVISIBLE_SELECTION_ATTRIBUTE);
  }

  range.selectNodeContents(element);

  sel?.removeAllRanges();

  sel?.addRange(range);
}

/**
 * Remove the `contenteditable` attribute, deselect the contents and optionally remove the `invisibleSelection`
 * class and the `data-ht-invisible-selection` attribute from the provided element.
 *
 * @param {HTMLElement} selectedElement The element to be deselected.
 * @param {boolean} [removeInvisibleSelectionClass=true] `true` if the class and the attribute should be removed
 * from the element.
 * @param {boolean} [deselect=true] `false` to keep the selection of the document, for a caller that cannot
 * tell whether the selection is still the one made on the element.
 */
export function removeContentEditableFromElementAndDeselect(
  selectedElement: HTMLElement, removeInvisibleSelectionClass = true, deselect = true) {
  if (selectedElement.hasAttribute('aria-hidden')) {
    selectedElement.removeAttribute('aria-hidden');
  }

  if (deselect) {
    selectedElement.ownerDocument.defaultView?.getSelection()?.removeAllRanges();
  }

  if (removeInvisibleSelectionClass) {
    removeClass(selectedElement, 'invisibleSelection');
    selectedElement.removeAttribute(INVISIBLE_SELECTION_ATTRIBUTE);
  }

  selectedElement.removeAttribute('contenteditable');
}

/**
 * Run the provided callback while the provided element is selected and modified to have the `contenteditable`
 * attribute added. Optionally, the selection can be configured to be invisible.
 *
 * @param {HTMLElement} element Element to be selected.
 * @param {Function} callback Callback to be called.
 * @param {boolean} [invisibleSelection=true] `true` if the selection should be invisible.
 */
export function runWithSelectedContendEditableElement(
  element: HTMLElement, callback: () => void, invisibleSelection = true) {
  makeElementContentEditableAndSelectItsContent(element, invisibleSelection);

  callback();

  removeContentEditableFromElementAndDeselect(element, invisibleSelection);
}

/**
 * Check if the element is HTMLElement.
 *
 * @param {*} element Element to check.
 * @returns {boolean} `true` if the element is HTMLElement.
 */
export function isHTMLElement(element: unknown): element is HTMLElement {
  if (typeof element !== 'object' || element === null) {
    return false;
  }

  const OwnElement = (element as { ownerDocument?: { defaultView?: { Element?: typeof Element } } })
    .ownerDocument?.defaultView?.Element;

  return !!(OwnElement && element instanceof OwnElement);
}

/**
 * Check if the value is a `DocumentFragment`. Cross-realm safe: a fragment built from an iframe's
 * document fails `instanceof DocumentFragment` against the top window's constructor, so it is also
 * tested against its own realm's constructor through `ownerDocument.defaultView`.
 *
 * @param {*} value Value to check.
 * @returns {boolean} `true` if the value is a `DocumentFragment` from any realm.
 */
export function isDocumentFragment(value: unknown): value is DocumentFragment {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  if (typeof DocumentFragment !== 'undefined' && value instanceof DocumentFragment) {
    return true;
  }

  const OwnFragment = (value as { ownerDocument?: { defaultView?: { DocumentFragment?: typeof DocumentFragment } } })
    .ownerDocument?.defaultView?.DocumentFragment;

  return !!(OwnFragment && value instanceof OwnFragment);
}

/**
 * Check if the element is an HTMLTableCellElement (TD or TH). Cross-realm safe: uses the
 * element's own realm's constructor via `ownerDocument.defaultView`.
 *
 * @param {unknown} element Element to check.
 * @returns {boolean} `true` if the element is an HTMLTableCellElement.
 */
export function isHTMLTableCellElement(element: unknown): element is HTMLTableCellElement {
  return isHTMLElement(element) && (element.tagName === 'TD' || element.tagName === 'TH');
}

/**
 * Check if the element is an HTMLInputElement.
 *
 * @param {HTMLElement} element Element to check.
 * @returns {boolean} `true` if the element is an HTMLInputElement.
 */
export function isHTMLInputElement(element: HTMLElement): element is HTMLInputElement {
  return element.tagName === 'INPUT';
}

/**
 * Check if the node is a ShadowRoot (a document fragment attached to a host element).
 *
 * @param {Node|EventTarget} node Node to check.
 * @returns {boolean} `true` if the node is a ShadowRoot.
 */
export function isShadowRoot(node: Node | EventTarget): node is ShadowRoot {
  if (typeof node !== 'object' || node === null) {
    return false;
  }

  return 'nodeType' in node && node.nodeType === Node.DOCUMENT_FRAGMENT_NODE && 'host' in node;
}

/**
 * Gets the chain of shadow host elements the node is rendered within, ordered from the
 * closest host outward to the host attached to the document.
 *
 * @param {Node} node The node to read the host chain from.
 * @returns {HTMLElement[]} The shadow host elements; empty when the node is not in a Shadow DOM tree.
 */
export function getShadowHostChain(node: Node): HTMLElement[] {
  const hosts: HTMLElement[] = [];
  let rootNode = node.getRootNode();

  while (isShadowRoot(rootNode)) {
    const { host } = rootNode;

    if (!isHTMLElement(host)) {
      break;
    }

    hosts.push(host);
    rootNode = host.getRootNode();
  }

  return hosts;
}

/**
 * Gets the deepest active (focused) element in the document. When the focus is inside
 * a Shadow DOM tree, `document.activeElement` points at the shadow host instead of the
 * focused element. This helper descends through the open shadow roots and returns
 * the element that actually holds the focus.
 *
 * @param {Document} rootDocument The document to read the active element from.
 * @returns {Element|null} The deepest focused element. The browser reports `document.body`
 * when no other element holds the focus; `null` appears only in edge cases such as
 * a document with no body.
 */
export function getDeepActiveElement(rootDocument: Document): Element | null {
  let element = rootDocument.activeElement;

  while (element?.shadowRoot?.activeElement) {
    element = element.shadowRoot.activeElement;
  }

  return element;
}

/**
 * Gets a child node at the specified index cast to the specified HTML element type.
 *
 * @param {ParentNode} parent The parent node.
 * @param {number} index The child index.
 * @returns {T|null} The child element or null.
 */
export function getChildEl<T extends HTMLElement = HTMLElement>(parent: ParentNode, index: number): T | null {
  const node = parent.childNodes[index];

  return node ? (node as T) : null;
}

/**
 * Removes the element's inline `style` attribute so that nothing of it remains. A bare
 * `removeAttribute('style')` is not enough in Chromium: the attribute is synchronized lazily from the
 * `element.style` declaration, and when the declaration was written and never read back, the removal
 * lands before the synchronization and an empty `style=""` attribute is left behind. Reading the
 * attribute first settles it, and the removal is then complete.
 *
 * The `hasAttribute` read IS the fix, not a shortcut: do not reduce the body to a bare
 * `removeAttribute('style')`. jsdom does not reproduce the lazy synchronization, so no unit test can
 * catch that; the `no-restricted-syntax` override for the Walkontable renderers in `.eslintrc.js`
 * bans the bare call there instead.
 *
 * @param {HTMLElement} element The element to clear.
 */
export function removeInlineStyle(element: HTMLElement): void {
  if (element.hasAttribute('style')) {
    element.removeAttribute('style');
  }
}
