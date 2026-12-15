/**
 * A height past the limit of every engine. The browser lays the probe out at the most it can take.
 */
const PROBE_HEIGHT = 1e9;

/**
 * The measured limits of each document, by the scale its lengths are drawn at.
 */
const limits = new WeakMap<Document, Map<string, number>>();

/**
 * The CSS `zoom` an element is drawn at, its ancestors' included.
 *
 * @param {HTMLElement} element The element to read.
 * @returns {number} `1` where the browser does not tell.
 */
function getZoom(element: HTMLElement): number {
  return (element as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || 1;
}

/**
 * Lays out one oversized element and reads the height the browser gave it. The probe sits in a box with no
 * height that clips it, so it adds nothing to the scroll range of the page. It is drawn at the given zoom.
 *
 * @param {Document} rootDocument The document to measure in.
 * @param {number} zoom The zoom to measure at.
 * @returns {number}
 */
function measure(rootDocument: Document, zoom: number): number {
  const { body } = rootDocument;
  const clip = rootDocument.createElement('div');
  const probe = rootDocument.createElement('div');

  // `display` and the limits are written out so that no rule of the page for a `div` can shrink the probe.
  clip.style.cssText = 'display: block; position: absolute; top: 0; left: 0; width: 1px; height: 0; ' +
    'overflow: hidden; visibility: hidden;';
  clip.setAttribute('aria-hidden', 'true');
  probe.style.cssText = `display: block; width: 1px; height: ${PROBE_HEIGHT}px; max-height: none; ` +
    `zoom: ${zoom / getZoom(body)};`;
  clip.appendChild(probe);
  body.appendChild(clip);

  const height = probe.offsetHeight;

  clip.remove();

  return height;
}

/**
 * Returns the tallest height, in CSS pixels, the browser lets an element take beside the given one. The limit
 * is one on drawn pixels, so it shrinks as the device pixel ratio (the page zoom is part of it) and the CSS
 * `zoom` grow, and the result is kept for each pair of them. A document without a layout (a hidden iframe)
 * gives `Infinity`, which is not kept.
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
