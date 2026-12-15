/**
 * A height past the limit of every engine.
 */
const PROBE_HEIGHT = 1e9;

/**
 * How close to the limit the search stops, in pixels.
 */
const SEARCH_PRECISION = 1000;

/**
 * The measured limits of each document, by the scale its lengths are drawn at.
 */
const limits = new WeakMap<Document, Map<string, number>>();

/**
 * The CSS `zoom` an element is drawn at, its ancestors' included. WebKit on Linux has no `currentCSSZoom`, so
 * there the `zoom` of every ancestor is multiplied. A ratio of the drawn size to the layout size would not do:
 * a CSS transform changes it too, and the limit does not follow a transform.
 *
 * @param {HTMLElement} element The element to read.
 * @returns {number}
 */
function getZoom(element: HTMLElement): number {
  const { currentCSSZoom } = element as HTMLElement & { currentCSSZoom?: number };

  if (typeof currentCSSZoom === 'number') {
    return currentCSSZoom || 1;
  }

  const rootWindow = element.ownerDocument.defaultView;
  let current: Element | null | undefined = element;
  let zoom = 1;

  while (rootWindow && current) {
    zoom *= Number.parseFloat(rootWindow.getComputedStyle(current).zoom) || 1;
    // A shadow root has no parent element: the zoom comes from its host.
    current = current.parentElement ?? (current.getRootNode() as Partial<ShadowRoot>).host;
  }

  return zoom;
}

/**
 * Finds the tallest height the probe can take. Chromium and WebKit cut a height past their limit down to it, so
 * one read is enough. Firefox gives such an element no height at all, so there the limit is searched for.
 *
 * @param {HTMLElement} probe The element to resize.
 * @returns {number} `0` when the document has no layout.
 */
function findMaxHeight(probe: HTMLElement): number {
  const readHeight = (height: number) => {
    probe.style.height = `${height}px`;

    return probe.offsetHeight;
  };
  const cutHeight = readHeight(PROBE_HEIGHT);

  if (cutHeight > 0 || readHeight(1) === 0) {
    return cutHeight;
  }

  let taken = 1;
  let refused = PROBE_HEIGHT;

  while (refused - taken > SEARCH_PRECISION) {
    const height = Math.round((taken + refused) / 2);

    if (readHeight(height) > 0) {
      taken = height;
    } else {
      refused = height;
    }
  }

  // The last height tried may be a refused one.
  return readHeight(taken);
}

/**
 * Lays out one oversized element and finds the height it can take and still hold a sticky child at its end. In
 * Firefox that is half of the height the element itself can take, and past it a page-scrolled grid lost its
 * headers and a dragged scrollbar left no rows in view. The probe sits in a box with no height that clips it, so
 * it adds nothing to the scroll range of the page. It is drawn at the given zoom.
 *
 * @param {Document} rootDocument The document to measure in.
 * @param {number} zoom The zoom to measure at.
 * @returns {number}
 */
function measure(rootDocument: Document, zoom: number): number {
  const { body } = rootDocument;
  const clip = rootDocument.createElement('div');
  const probe = rootDocument.createElement('div');
  const sticky = rootDocument.createElement('div');

  // `display` and the limits are written out so that no rule of the page for a `div` can shrink the probe.
  clip.style.cssText = 'display: block; position: absolute; top: 0; left: 0; width: 1px; height: 0; ' +
    'overflow: hidden; visibility: hidden; scroll-behavior: auto;';
  clip.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'display: block; position: relative; width: 1px; max-height: none; ' +
    `zoom: ${zoom / getZoom(body)};`;
  // No height of its own: it would hold up the probe the browser gives none.
  sticky.style.cssText = 'display: block; position: sticky; top: 0; width: 1px; height: 0;';
  probe.appendChild(sticky);
  clip.appendChild(probe);
  body.appendChild(clip);

  const height = findMaxHeight(probe);

  clip.scrollTop = PROBE_HEIGHT;

  const stickyReach = sticky.offsetTop;

  clip.remove();

  return stickyReach > 0 ? Math.min(height, stickyReach) : height;
}

/**
 * Returns the tallest height, in CSS pixels, an element beside the given one can take and scroll right. The
 * limit can shrink as the device pixel ratio (the page zoom is part of it) and the CSS `zoom` grow, so the
 * result is kept for each pair of them. A document without a layout (a hidden iframe) gives `Infinity`, which
 * is not kept.
 *
 * @param {HTMLElement} element The element to measure beside.
 * @returns {number}
 */
export function measureMaxElementHeight(element: HTMLElement): number {
  const rootDocument = element.ownerDocument;
  const zoom = getZoom(element);
  const scale = `${rootDocument.defaultView?.devicePixelRatio ?? 1}|${zoom}`;
  let documentLimits = limits.get(rootDocument);

  if (!documentLimits) {
    documentLimits = new Map();
    limits.set(rootDocument, documentLimits);
  }

  const known = documentLimits.get(scale);

  if (known !== undefined) {
    return known;
  }

  const height = measure(rootDocument, zoom);

  if (!(height > 0)) {
    return Infinity;
  }

  documentLimits.set(scale, height);

  return height;
}
