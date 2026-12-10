import { containsInFlatTree, getFlatTreeParent } from '../flatTree';

describe('flat tree', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  /**
   * Builds a component whose shadow root holds a scroller with a slot, and a node shown in that slot.
   *
   * @returns {object} The component, its shadow root, the scroller, the slot and the slotted node.
   */
  function createSlottedNode() {
    const component = document.createElement('div');
    const shadowRoot = component.attachShadow({ mode: 'open' });
    const scroller = document.createElement('div');
    const slot = document.createElement('slot');
    const node = document.createElement('div');

    document.body.appendChild(component);
    shadowRoot.appendChild(scroller);
    scroller.appendChild(slot);
    component.appendChild(node);

    return { component, shadowRoot, scroller, slot, node };
  }

  describe('getFlatTreeParent()', () => {
    it('goes from a slotted node to its slot, and from a shadow root to its host', () => {
      const { component, shadowRoot, scroller, slot, node } = createSlottedNode();

      expect(getFlatTreeParent(node)).toBe(slot);
      expect(getFlatTreeParent(slot)).toBe(scroller);
      expect(getFlatTreeParent(scroller)).toBe(shadowRoot);
      expect(getFlatTreeParent(shadowRoot)).toBe(component);
    });

    it('goes to the parent node for a node shown in a slot of a closed shadow root', () => {
      const component = document.createElement('div');
      const node = document.createElement('div');

      document.body.appendChild(component);
      component.attachShadow({ mode: 'closed' }).appendChild(document.createElement('slot'));
      component.appendChild(node);

      expect(getFlatTreeParent(node)).toBe(component);
    });

    it('goes to the parent node for a node no slot shows, and ends past the document', () => {
      const parent = document.createElement('div');
      const child = document.createElement('div');

      document.body.appendChild(parent);
      parent.appendChild(child);

      expect(getFlatTreeParent(child)).toBe(parent);
      expect(getFlatTreeParent(document)).toBeNull();
    });
  });

  describe('containsInFlatTree()', () => {
    it('holds a node shown in a slot inside the component\'s scroller, which `contains()` does not', () => {
      const { scroller, node } = createSlottedNode();

      expect(scroller.contains(node)).toBe(false);
      expect(containsInFlatTree(scroller, node)).toBe(true);
    });

    it('holds a node inside a shadow root under the element, and the node itself', () => {
      const scroller = document.createElement('div');
      const host = document.createElement('div');
      const node = document.createElement('div');

      document.body.appendChild(scroller);
      scroller.appendChild(host);
      host.attachShadow({ mode: 'open' }).appendChild(node);

      expect(containsInFlatTree(scroller, node)).toBe(true);
      expect(containsInFlatTree(node, node)).toBe(true);
    });

    it('does not hold a node beside it, or one it sits inside', () => {
      const { scroller, node, component } = createSlottedNode();
      const sibling = document.createElement('div');

      document.body.appendChild(sibling);

      expect(containsInFlatTree(sibling, node)).toBe(false);
      expect(containsInFlatTree(node, scroller)).toBe(false);
      expect(containsInFlatTree(scroller, component)).toBe(false);
    });
  });
});
