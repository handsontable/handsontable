import EventManager from '../../../../eventManager';
import { createListView } from '../listView';
import type { ListItem, ListViewOptions } from '../types';

interface Item extends ListItem {
  label: string;
}

/**
 * Builds a list view over a mutable item array.
 *
 * @param {Item[]} initial The first items.
 * @param {object} [options] More view options.
 * @returns {object} The view, its items, its event manager, and the callbacks.
 */
function viewOf(initial: Item[], options: Partial<ListViewOptions<Item>> = {}) {
  const state = { items: initial };
  const eventManager = new EventManager({});
  const renderItem = jest.fn((element: HTMLLIElement, item: Item) => {
    element.textContent = item.label;
  });
  const onActivate = jest.fn();
  const onPointerEnter = jest.fn();
  const view = createListView<Item>({
    rootDocument: document,
    eventManager,
    ariaTags: true,
    getItems: () => state.items,
    renderItem,
    onActivate,
    onPointerEnter,
    ...options,
  });

  document.body.appendChild(view.element);
  view.render();

  return { view, state, eventManager, renderItem, onActivate, onPointerEnter };
}

const item = (key: string, label = key): Item => ({ key, label });
const separator = (key: string): Item => ({ key, label: '', kind: 'separator' });
const listenersOf = (eventManager: EventManager, element: Element) =>
  (eventManager.context?.eventListeners ?? []).filter(entry => entry.element === element).length;

describe('createListView', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  describe('markup', () => {
    it('draws a ul with one li per item and class names on each', () => {
      const { view } = viewOf([item('a'), separator('s'), item('b')], { className: 'htMenuList' });

      expect(view.element.tagName).toBe('UL');
      expect(view.element.className).toBe('ht-list htMenuList');
      expect(Array.from(view.element.children).map(li => li.className))
        .toEqual(['ht-list__item', 'ht-list__separator', 'ht-list__item']);
      expect(view.element.textContent).toBe('ab');
    });

    it('writes the role only while ariaTags is on', () => {
      expect(viewOf([], { role: 'menu' }).view.element.getAttribute('role')).toBe('menu');
      expect(viewOf([], { role: 'menu', ariaTags: false }).view.element.hasAttribute('role')).toBe(false);
      expect(viewOf([]).view.element.hasAttribute('role')).toBe(false);
    });

    it('writes aria-setsize and aria-posinset on items, not separators, when a set size is given', () => {
      const { view } = viewOf([item('a'), separator('s'), item('b')], { getSetSize: () => 40 });
      const [first, sep, second] = Array.from(view.element.children);

      expect(first.getAttribute('aria-setsize')).toBe('40');
      expect(first.getAttribute('aria-posinset')).toBe('1');
      expect(second.getAttribute('aria-posinset')).toBe('2');
      expect(sep.hasAttribute('aria-setsize')).toBe(false);
      expect(sep.hasAttribute('aria-posinset')).toBe(false);
    });

    it('takes the position from getPositionInSet when given', () => {
      const { view } = viewOf([item('a'), item('b')], {
        getSetSize: () => 100,
        getPositionInSet: index => index + 51,
      });

      expect(view.getItemElement(1)?.getAttribute('aria-posinset')).toBe('52');
    });

    it('writes no set attributes with ariaTags off or without a set size', () => {
      const off = viewOf([item('a')], { ariaTags: false, getSetSize: () => 5 }).view;
      const none = viewOf([item('a')]).view;

      expect(off.getItemElement(0)?.hasAttribute('aria-setsize')).toBe(false);
      expect(none.getItemElement(0)?.hasAttribute('aria-posinset')).toBe(false);
    });
  });

  describe('render', () => {
    it('keeps the element of an item whose key stays, and the focus on it, across a reorder', () => {
      const { view, state, renderItem } = viewOf([item('a'), item('b'), item('c')]);
      const elementOfC = view.getItemElement(2)!;

      elementOfC.tabIndex = -1;
      elementOfC.focus();
      renderItem.mockClear();

      state.items = [state.items[2], state.items[0], state.items[1]];
      view.render();

      expect(view.getItemElement(0)).toBe(elementOfC);
      expect(document.activeElement).toBe(elementOfC);
      expect(view.element.textContent).toBe('cab');
      // Every item moved, so each is filled again with its new index; none was created.
      expect(renderItem).toHaveBeenCalledTimes(3);
    });

    it('keeps the focus on a control inside an item when items are added around it', () => {
      const { view, state } = viewOf([item('a'), item('b')], {
        renderItem: (element, entry) => {
          const button = document.createElement('button');

          button.textContent = entry.label;
          element.replaceChildren(button);
        },
      });
      const button = view.getItemElement(1)!.querySelector('button')!;

      button.focus();
      state.items = [item('x'), state.items[1], item('y'), state.items[0]];
      view.render();

      expect(document.activeElement).toBe(button);
      expect(view.element.textContent).toBe('xbya');
    });

    it('keeps a class the owner added across a render that does not fill the item', () => {
      const { view, state } = viewOf([item('a')], {
        renderItem: (element) => {
          element.classList.add('htDisabled');
        },
      });

      view.render();

      expect(view.getItemElement(0)?.className).toBe('ht-list__item htDisabled');

      state.items = [{ ...state.items[0], kind: 'separator' }];
      view.render();

      expect(view.getItemElement(0)?.classList.contains('ht-list__separator')).toBe(true);
      expect(view.getItemElement(0)?.classList.contains('ht-list__item')).toBe(false);
    });

    it('warns about a duplicate key', () => {
      const spy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      viewOf([item('a'), item('a')]);

      expect(spy).toHaveBeenCalledTimes(1);
      expect(String(spy.mock.calls[0][0])).toContain('"a"');
      spy.mockRestore();
    });

    it('does not fill an unchanged item again', () => {
      const { view, renderItem } = viewOf([item('a'), item('b')]);

      renderItem.mockClear();
      view.render();

      expect(renderItem).not.toHaveBeenCalled();
    });

    it('fills an item again when its object changed', () => {
      const { view, state, renderItem } = viewOf([item('a'), item('b')]);
      const element = view.getItemElement(1);

      renderItem.mockClear();
      state.items = [state.items[0], item('b', 'B2')];
      view.render();

      expect(renderItem).toHaveBeenCalledTimes(1);
      expect(view.getItemElement(1)).toBe(element);
      expect(element?.textContent).toBe('B2');
    });

    it('removes the elements of items that left and adds new ones', () => {
      const { view, state } = viewOf([item('a'), item('b'), item('c')]);
      const elementOfA = view.getItemElement(0);

      state.items = [item('d'), state.items[0]];
      view.render();

      expect(view.element.children.length).toBe(2);
      expect(view.element.textContent).toBe('da');
      expect(view.getItemElement(1)).toBe(elementOfA);
    });
  });

  describe('activation', () => {
    it('runs onActivate for a click on an item or on content inside it', () => {
      const { view, onActivate } = viewOf([item('a'), item('b')]);
      const inner = document.createElement('span');

      view.getItemElement(1)!.appendChild(inner);
      inner.click();

      expect(onActivate).toHaveBeenCalledTimes(1);
      expect(onActivate.mock.calls[0][0]).toBe(1);
    });

    it('finds the item when its content holds an li of its own', () => {
      const { view, onActivate } = viewOf([item('a'), item('b')]);
      const nested = document.createElement('ul');
      const nestedItem = document.createElement('li');

      nested.appendChild(nestedItem);
      view.getItemElement(1)!.appendChild(nested);
      nestedItem.click();

      expect(onActivate.mock.calls[0][0]).toBe(1);
      expect(view.getIndexOf(nestedItem)).toBe(1);
    });

    it('never activates a separator, by click or by activate()', () => {
      const { view, onActivate } = viewOf([item('a'), separator('s')]);

      (view.element.children[1] as HTMLElement).click();
      view.activate(1, new KeyboardEvent('keydown'));
      view.activate(5, new KeyboardEvent('keydown'));

      expect(onActivate).not.toHaveBeenCalled();
    });

    it('runs the same onActivate from activate()', () => {
      const { view, onActivate } = viewOf([item('a')]);
      const event = new KeyboardEvent('keydown', { key: 'Enter' });

      view.activate(0, event);

      expect(onActivate).toHaveBeenCalledWith(0, event);
    });

    it('reports the new index after a reorder', () => {
      const { view, state, onActivate } = viewOf([item('a'), item('b')]);
      const elementOfB = view.getItemElement(1)!;

      state.items = [state.items[1], state.items[0]];
      view.render();
      elementOfB.click();

      expect(onActivate.mock.calls[0][0]).toBe(0);
    });
  });

  describe('pointer', () => {
    it('reports an item once when the pointer enters it, and again after it left the list', () => {
      const { view, onPointerEnter } = viewOf([item('a'), item('b')]);
      const over = (element: Element) => element.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));

      over(view.getItemElement(0)!);
      over(view.getItemElement(0)!);
      over(view.getItemElement(1)!);
      view.element.dispatchEvent(new MouseEvent('mouseleave'));
      over(view.getItemElement(1)!);

      expect(onPointerEnter.mock.calls.map(call => call[0])).toEqual([0, 1, 1]);
    });

    it('does not report a separator', () => {
      const { view, onPointerEnter } = viewOf([item('a'), separator('s')]);

      view.element.children[1].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));

      expect(onPointerEnter).not.toHaveBeenCalled();
    });
  });

  describe('lookups', () => {
    it('maps elements to indexes and back', () => {
      const { view } = viewOf([item('a'), item('b')]);
      const inner = document.createElement('span');

      view.getItemElement(1)!.appendChild(inner);

      expect(view.getIndexOf(inner)).toBe(1);
      expect(view.getIndexOf(view.element)).toBe(-1);
      expect(view.getIndexOf(document.body)).toBe(-1);
      expect(view.getItemElement(9)).toBeNull();
    });
  });

  describe('scrollIntoView', () => {
    it('scrolls only the list element, down and up', () => {
      const { view } = viewOf([item('a'), item('b'), item('c')]);
      const list = view.element;
      const li = view.getItemElement(2)!;

      // The list has a 2px top border: its padding edge, where scrollTop counts from, sits at 102.
      Object.defineProperty(list, 'clientHeight', { value: 50 });
      Object.defineProperty(list, 'clientTop', { value: 2 });
      list.getBoundingClientRect = () => ({ top: 100 } as DOMRect);
      li.getBoundingClientRect = () => ({ top: 102 + 80 - list.scrollTop, height: 20 } as DOMRect);

      view.scrollIntoView(2);

      expect(list.scrollTop).toBe(50);

      li.getBoundingClientRect = () => ({ top: 102 + 10 - list.scrollTop, height: 20 } as DOMRect);
      view.scrollIntoView(2);

      expect(list.scrollTop).toBe(10);
    });

    it('does nothing for an item that is not drawn', () => {
      const { view } = viewOf([item('a')]);

      expect(() => view.scrollIntoView(4)).not.toThrow();
      expect(view.element.scrollTop).toBe(0);
    });
  });

  describe('destroy', () => {
    it('removes its listeners and its element', () => {
      const { view, eventManager, onActivate } = viewOf([item('a')]);
      const element = view.element;
      const li = view.getItemElement(0)!;

      expect(listenersOf(eventManager, element)).toBe(3);

      view.destroy();
      li.click();

      expect(listenersOf(eventManager, element)).toBe(0);
      expect(element.isConnected).toBe(false);
      expect(onActivate).not.toHaveBeenCalled();
    });
  });
});
