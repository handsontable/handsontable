import { LayoutManager, refreshSlotFilledState } from '../layoutManager';

describe('LayoutManager', () => {
  function setup() {
    const top = document.createElement('div');
    const bottom = document.createElement('div');
    const start = document.createElement('div');
    const end = document.createElement('div');
    const manager = new LayoutManager({ top, bottom, start, end });

    return { manager, top, bottom, start, end };
  }

  const ids = parent => Array.from(parent.children).map(c => c.dataset.id);
  const make = (id) => {
    const el = document.createElement('div');

    el.dataset.id = id;

    return el;
  };

  it('exposes a DomSlot per slot name bound to the right element', () => {
    const { manager, top, bottom, start, end } = setup();

    expect(manager.getSlot('top').getElement()).toBe(top);
    expect(manager.getSlot('bottom').getElement()).toBe(bottom);
    expect(manager.getSlot('start').getElement()).toBe(start);
    expect(manager.getSlot('end').getElement()).toBe(end);
  });

  it('throws for an unknown slot name', () => {
    const { manager } = setup();

    expect(() => manager.getSlot('nope')).toThrow();
  });

  it('applies per-slot order from a layout config', () => {
    const { manager, bottom } = setup();

    manager.getSlot('bottom').add('pagination', make('pagination'), 100);
    manager.getSlot('bottom').add('summary', make('summary'), 200);

    manager.applyConfig({ bottom: ['summary', 'pagination'] });

    expect(ids(bottom)).toEqual(['summary', 'pagination']);
  });

  it('falls back to weight order when config omits the slot', () => {
    const { manager, bottom } = setup();

    manager.getSlot('bottom').add('pagination', make('pagination'), 100);
    manager.getSlot('bottom').add('summary', make('summary'), 200);

    manager.applyConfig({});

    expect(ids(bottom)).toEqual(['pagination', 'summary']);
  });

  it('falls back to weight order when config is null or undefined', () => {
    const { manager, bottom } = setup();

    manager.getSlot('bottom').add('pagination', make('pagination'), 100);
    manager.getSlot('bottom').add('summary', make('summary'), 200);

    expect(() => manager.applyConfig(null)).not.toThrow();
    expect(ids(bottom)).toEqual(['pagination', 'summary']);

    expect(() => manager.applyConfig(undefined)).not.toThrow();
    expect(ids(bottom)).toEqual(['pagination', 'summary']);
  });

  it('register places the element into the slot named by side and applies the weight', () => {
    const { manager, top, bottom } = setup();

    manager.register('a', make('a'), { side: 'top' });
    manager.register('b', make('b'), { side: 'bottom' });

    expect(ids(top)).toEqual(['a']);
    expect(ids(bottom)).toEqual(['b']);
  });

  it('register places the element into the start and end side slots', () => {
    const { manager, top, bottom, start, end } = setup();

    manager.register('a', make('a'), { side: 'start' });
    manager.register('b', make('b'), { side: 'end' });

    expect(ids(start)).toEqual(['a']);
    expect(ids(end)).toEqual(['b']);
    expect(ids(top)).toEqual([]);
    expect(ids(bottom)).toEqual([]);
  });

  it('register orders the start and end slots by weight and the layout config overrides it', () => {
    const { manager, start, end } = setup();

    manager.register('outline', make('outline'), { side: 'start', weight: 200 });
    manager.register('nav', make('nav'), { side: 'start', weight: 100 });
    manager.register('details', make('details'), { side: 'end', weight: 300 });
    manager.register('history', make('history'), { side: 'end', weight: 50 });

    expect(ids(start)).toEqual(['nav', 'outline']);
    expect(ids(end)).toEqual(['history', 'details']);

    manager.applyConfig({ start: ['outline', 'nav'], end: ['details', 'history'] });

    expect(ids(start)).toEqual(['outline', 'nav']);
    expect(ids(end)).toEqual(['details', 'history']);

    manager.applyConfig({ start: ['outline', 'nav'] });

    expect(ids(start)).toEqual(['outline', 'nav']);
    expect(ids(end)).toEqual(['history', 'details']);
  });

  it('unregister detaches the element from the start and end slots', () => {
    const { manager, start, end } = setup();

    manager.register('a', make('a'), { side: 'start' });
    manager.register('b', make('b'), { side: 'start' });
    manager.register('c', make('c'), { side: 'end' });

    manager.unregister('a', 'start');
    manager.unregister('c', 'end');

    expect(ids(start)).toEqual(['b']);
    expect(ids(end)).toEqual([]);
  });

  it('register throws for a non-slot side such as the internal overlays layer', () => {
    const { manager } = setup();

    // `overlays` is not a slot (it renders like the grid), so `getSlot('overlays')` is unknown.
    expect(() => manager.register('c', make('c'), { side: 'overlays' })).toThrow();
  });

  it('register orders by weight within a side and the layout config overrides it', () => {
    const { manager, bottom } = setup();

    manager.register('pagination', make('pagination'), { side: 'bottom', weight: 100 });
    manager.register('comments', make('comments'), { side: 'bottom', weight: 200 });

    expect(ids(bottom)).toEqual(['pagination', 'comments']);

    manager.applyConfig({ bottom: ['comments', 'pagination'] });

    expect(ids(bottom)).toEqual(['comments', 'pagination']);
  });

  it('register defaults the weight to 0 when omitted', () => {
    const { manager, bottom } = setup();

    manager.register('first', make('first'), { side: 'bottom' });
    manager.register('second', make('second'), { side: 'bottom', weight: -1 });

    // `second` has a lower weight, so it comes first despite registering later.
    expect(ids(bottom)).toEqual(['second', 'first']);
  });

  it('re-registering under the same key replaces the previous element', () => {
    const { manager, bottom } = setup();

    manager.register('x', make('x1'), { side: 'bottom' });
    manager.register('x', make('x2'), { side: 'bottom' });

    expect(bottom.children.length).toBe(1);
    expect(ids(bottom)).toEqual(['x2']);
  });

  it('unregister detaches the element from the slot named by side', () => {
    const { manager, bottom } = setup();

    manager.register('a', make('a'), { side: 'bottom' });
    manager.register('b', make('b'), { side: 'bottom' });

    manager.unregister('a', 'bottom');

    expect(ids(bottom)).toEqual(['b']);
  });

  it('unregister is a no-op for an unknown key', () => {
    const { manager, bottom } = setup();

    manager.register('a', make('a'), { side: 'bottom' });

    expect(() => manager.unregister('missing', 'bottom')).not.toThrow();
    expect(ids(bottom)).toEqual(['a']);
  });

  it('keeps an unregistered (foreign) trailing element last as registered items are added', () => {
    const { manager, bottom } = setup();

    // Mimic the license notification: a foreign element appended directly to the slot, never
    // registered with the manager. Registered items must always be inserted before it.
    const license = make('license');

    bottom.appendChild(license);

    manager.register('pagination', make('pagination'), { side: 'bottom', weight: 100 });
    manager.register('toolbar', make('toolbar'), { side: 'bottom', weight: 50 });

    expect(ids(bottom)).toEqual(['toolbar', 'pagination', 'license']);
  });

  it('reports the slot name to onSlotContentChange on register and unregister', () => {
    const elements = {
      top: document.createElement('div'),
      bottom: document.createElement('div'),
      start: document.createElement('div'),
      end: document.createElement('div'),
    };
    const onSlotContentChange = jest.fn();
    const manager = new LayoutManager(elements, { onSlotContentChange });

    manager.register('panel', make('panel'), { side: 'start' });
    manager.register('bar', make('bar'), { side: 'bottom' });
    manager.unregister('panel', 'start');

    expect(onSlotContentChange.mock.calls.map(([name]) => name)).toEqual(['start', 'bottom', 'start']);
  });

  it('clears all slots on destroy', () => {
    const { manager, top } = setup();

    manager.getSlot('top').add('x', make('x'));
    manager.destroy();

    expect(top.children.length).toBe(0);
  });

  describe('slot-filled wrapper state', () => {
    function setupWithWrapper() {
      const wrapper = document.createElement('div');
      const top = document.createElement('div');
      const bottom = document.createElement('div');
      const start = document.createElement('div');
      const end = document.createElement('div');

      wrapper.appendChild(start);
      wrapper.appendChild(top);
      wrapper.appendChild(bottom);
      wrapper.appendChild(end);

      const manager = new LayoutManager({ top, bottom, start, end });

      return { manager, wrapper, top, bottom, start, end };
    }

    it('mirrors each slot\'s fill state onto the slot parent as items are added and removed', () => {
      const { manager, wrapper } = setupWithWrapper();

      expect(wrapper.classList.contains('ht-slot-top-filled')).toBe(false);
      expect(wrapper.classList.contains('ht-slot-bottom-filled')).toBe(false);

      manager.register('a', make('a'), { side: 'top' });

      expect(wrapper.classList.contains('ht-slot-top-filled')).toBe(true);
      expect(wrapper.classList.contains('ht-slot-bottom-filled')).toBe(false);

      manager.register('b', make('b'), { side: 'bottom' });

      expect(wrapper.classList.contains('ht-slot-bottom-filled')).toBe(true);

      manager.unregister('a', 'top');

      expect(wrapper.classList.contains('ht-slot-top-filled')).toBe(false);
      expect(wrapper.classList.contains('ht-slot-bottom-filled')).toBe(true);
    });

    it('mirrors the start and end slots\' fill state onto the slot parent independently', () => {
      const { manager, wrapper } = setupWithWrapper();
      const filled = () => ['top', 'bottom', 'start', 'end']
        .filter(name => wrapper.classList.contains(`ht-slot-${name}-filled`));

      expect(filled()).toEqual([]);

      manager.register('a', make('a'), { side: 'start' });

      expect(filled()).toEqual(['start']);

      manager.register('b', make('b'), { side: 'end' });

      expect(filled()).toEqual(['start', 'end']);

      manager.unregister('a', 'start');

      expect(filled()).toEqual(['end']);

      manager.unregister('b', 'end');

      expect(filled()).toEqual([]);
    });

    it('keeps the class while at least one registered item remains', () => {
      const { manager, wrapper } = setupWithWrapper();

      manager.register('a', make('a'), { side: 'bottom' });
      manager.register('b', make('b'), { side: 'bottom' });

      manager.unregister('a', 'bottom');

      expect(wrapper.classList.contains('ht-slot-bottom-filled')).toBe(true);

      manager.unregister('b', 'bottom');

      expect(wrapper.classList.contains('ht-slot-bottom-filled')).toBe(false);
    });

    it('keeps the class when re-registering under the same key', () => {
      const { manager, wrapper } = setupWithWrapper();

      manager.register('x', make('x1'), { side: 'top' });
      manager.register('x', make('x2'), { side: 'top' });

      expect(wrapper.classList.contains('ht-slot-top-filled')).toBe(true);
    });

    it('removes the classes on destroy', () => {
      const { manager, wrapper } = setupWithWrapper();

      manager.register('a', make('a'), { side: 'top' });
      manager.register('b', make('b'), { side: 'bottom' });
      manager.register('c', make('c'), { side: 'start' });
      manager.register('d', make('d'), { side: 'end' });

      manager.destroy();

      expect(wrapper.classList.contains('ht-slot-top-filled')).toBe(false);
      expect(wrapper.classList.contains('ht-slot-bottom-filled')).toBe(false);
      expect(wrapper.classList.contains('ht-slot-start-filled')).toBe(false);
      expect(wrapper.classList.contains('ht-slot-end-filled')).toBe(false);
    });

    it('keeps the class on destroy while a foreign slot item remains in the slot', () => {
      const { manager, wrapper, bottom } = setupWithWrapper();

      // Mimic the license notification: a foreign element that carries the slot-item class but is
      // never registered with the manager, so `destroy` does not remove it.
      const foreign = make('foreign');

      foreign.classList.add('ht-slot-element');
      bottom.appendChild(foreign);
      refreshSlotFilledState('bottom', bottom);

      manager.register('a', make('a'), { side: 'bottom' });
      manager.destroy();

      expect(wrapper.classList.contains('ht-slot-bottom-filled')).toBe(true);
    });

    it('does not throw when the slot container has no parent', () => {
      const { manager } = setup();

      expect(() => manager.register('a', make('a'), { side: 'top' })).not.toThrow();
    });
  });

  describe('refreshSlotFilledState', () => {
    it('counts only direct children carrying the slot-item class', () => {
      const wrapper = document.createElement('div');
      const slot = document.createElement('div');

      wrapper.appendChild(slot);

      // A child without the slot-item class does not fill the slot.
      slot.appendChild(document.createElement('div'));
      refreshSlotFilledState('top', slot);

      expect(wrapper.classList.contains('ht-slot-top-filled')).toBe(false);

      // A nested (non-direct) slot item does not fill the slot either.
      const nested = document.createElement('div');

      nested.classList.add('ht-slot-element');
      slot.firstChild.appendChild(nested);
      refreshSlotFilledState('top', slot);

      expect(wrapper.classList.contains('ht-slot-top-filled')).toBe(false);

      // A direct slot item does.
      const item = document.createElement('div');

      item.classList.add('ht-slot-element');
      slot.appendChild(item);
      refreshSlotFilledState('top', slot);

      expect(wrapper.classList.contains('ht-slot-top-filled')).toBe(true);
    });
  });

  describe('grid replacement', () => {
    function setupWithGrid() {
      const parts = setup();
      const grid = document.createElement('div');
      const content = document.createElement('div');

      grid.appendChild(content);

      const manager = new LayoutManager({
        top: parts.top, bottom: parts.bottom, start: parts.start, end: parts.end,
      }, { gridElement: grid });

      return { manager, grid, content };
    }

    it('places a registered replacement in the grid area and keeps the grid shown', () => {
      const { manager, grid, content } = setupWithGrid();
      const view = make('view');

      manager.registerGridReplacement('pivot', view);

      expect(Array.from(grid.children)).toEqual([content, view]);
      expect(view.classList.contains('ht-grid-replacement')).toBe(true);
      expect(view.classList.contains('ht-grid-replacement-active')).toBe(false);
      expect(grid.classList.contains('ht-grid-replaced')).toBe(false);
      expect(manager.getActiveGridReplacement()).toBeNull();
    });

    it('shows and hides a replacement', () => {
      const { manager, grid } = setupWithGrid();
      const view = make('view');

      manager.registerGridReplacement('pivot', view);
      manager.showGridReplacement('pivot');

      expect(view.classList.contains('ht-grid-replacement-active')).toBe(true);
      expect(grid.classList.contains('ht-grid-replaced')).toBe(true);
      expect(manager.getActiveGridReplacement()).toBe('pivot');

      manager.hideGridReplacement('pivot');

      expect(view.classList.contains('ht-grid-replacement-active')).toBe(false);
      expect(grid.classList.contains('ht-grid-replaced')).toBe(false);
      expect(manager.getActiveGridReplacement()).toBeNull();
      expect(view.parentElement).toBe(grid);
    });

    it('shows one replacement at a time', () => {
      const { manager, grid } = setupWithGrid();
      const first = make('first');
      const second = make('second');

      manager.registerGridReplacement('first', first);
      manager.registerGridReplacement('second', second);
      manager.showGridReplacement('first');
      manager.showGridReplacement('second');

      expect(first.classList.contains('ht-grid-replacement-active')).toBe(false);
      expect(second.classList.contains('ht-grid-replacement-active')).toBe(true);
      expect(grid.classList.contains('ht-grid-replaced')).toBe(true);
      expect(manager.getActiveGridReplacement()).toBe('second');
    });

    it('ignores hiding a replacement that is not the one shown', () => {
      const { manager, grid } = setupWithGrid();

      manager.registerGridReplacement('first', make('first'));
      manager.registerGridReplacement('second', make('second'));
      manager.showGridReplacement('first');
      manager.hideGridReplacement('second');

      expect(grid.classList.contains('ht-grid-replaced')).toBe(true);
      expect(manager.getActiveGridReplacement()).toBe('first');
    });

    it('shows the grid again and detaches the element on unregister', () => {
      const { manager, grid, content } = setupWithGrid();
      const view = make('view');

      manager.registerGridReplacement('pivot', view);
      manager.showGridReplacement('pivot');
      manager.unregisterGridReplacement('pivot');

      expect(Array.from(grid.children)).toEqual([content]);
      expect(view.className).toBe('');
      expect(grid.classList.contains('ht-grid-replaced')).toBe(false);
      expect(manager.getActiveGridReplacement()).toBeNull();
      expect(() => manager.unregisterGridReplacement('pivot')).not.toThrow();
    });

    it('replaces the element registered under the same key', () => {
      const { manager, grid, content } = setupWithGrid();
      const first = make('first');
      const second = make('second');

      manager.registerGridReplacement('pivot', first);
      manager.registerGridReplacement('pivot', second);

      expect(Array.from(grid.children)).toEqual([content, second]);
    });

    it('removes every replacement on destroy and leaves the slots untouched by them', () => {
      const { manager, grid, content } = setupWithGrid();

      manager.registerGridReplacement('pivot', make('view'));
      manager.showGridReplacement('pivot');
      manager.destroy();

      expect(Array.from(grid.children)).toEqual([content]);
      expect(grid.classList.contains('ht-grid-replaced')).toBe(false);
    });

    it('throws for an unknown key and for a manager built without a grid area', () => {
      const { manager } = setupWithGrid();
      const { manager: withoutGrid } = setup();

      expect(() => manager.showGridReplacement('nope')).toThrow('Unknown grid replacement "nope".');
      expect(() => withoutGrid.registerGridReplacement('pivot', make('view'))).toThrow();
    });
  });
});
