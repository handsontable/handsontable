import { FOCUS_LAYER_ATTRIBUTE } from '../../../utils/ui/popup/marker';
import { isInGridScope } from '../grid';

describe('isInGridScope', () => {
  let container: HTMLElement;
  let portal: HTMLElement;

  /**
   * Appends a new element to a parent.
   *
   * @param {HTMLElement} parent The parent.
   * @param {Function} [prepare] Sets the element up before it is returned.
   * @returns {HTMLElement}
   */
  const addTo = (parent: HTMLElement, prepare: (element: HTMLElement) => void = () => {}) => {
    const element = document.createElement('div');

    prepare(element);
    parent.appendChild(element);

    return element;
  };
  const asFocusLayer = (element: HTMLElement) => element.setAttribute(FOCUS_LAYER_ATTRIBUTE, '');
  const asMenu = (element: HTMLElement) => element.classList.add('ht-menu');

  beforeEach(() => {
    container = addTo(document.body);
    portal = addTo(document.body);
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it('should take the container and what it holds', () => {
    expect(isInGridScope(container, portal, container)).toBe(true);
    expect(isInGridScope(container, portal, addTo(container))).toBe(true);
  });

  it('should take an element of the portal that manages no focus of its own', () => {
    expect(isInGridScope(container, portal, addTo(portal))).toBe(true);
  });

  it('should leave out a popup with a focus layer rendered inside the container', () => {
    const popup = addTo(container, asFocusLayer);

    expect(isInGridScope(container, portal, popup)).toBe(false);
    expect(isInGridScope(container, portal, addTo(popup))).toBe(false);
  });

  it('should leave out a popup with a focus layer rendered in the portal', () => {
    const popup = addTo(portal, asFocusLayer);

    expect(isInGridScope(container, portal, popup)).toBe(false);
    expect(isInGridScope(container, portal, addTo(popup))).toBe(false);
  });

  it('should leave out a menu rendered in the portal', () => {
    expect(isInGridScope(container, portal, addTo(addTo(portal, asMenu)))).toBe(false);
  });

  it('should keep a grid that sits inside a focus owner: the owner is around it, not in it', () => {
    const outer = addTo(document.body, asFocusLayer);

    outer.appendChild(container);

    expect(isInGridScope(container, portal, addTo(container))).toBe(true);
  });

  it('should leave out an element outside both', () => {
    expect(isInGridScope(container, portal, addTo(document.body))).toBe(false);
  });
});
