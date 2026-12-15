import { createTestContext, countListeners } from '../../../../utils/ui/__tests__/testContext';
import { createValueList } from '../valueList';
import type { ValueListItem, ValueListOptions } from '../valueList';

const ROW_HEIGHT = 20;

/**
 * Builds `count` values, every second one checked.
 *
 * @param {number} count The number of values.
 * @returns {ValueListItem[]}
 */
function itemsOf(count: number): ValueListItem[] {
  return Array.from({ length: count }, (unused, index) => ({
    checked: index % 2 === 0, value: index, visualValue: `Value ${index}`,
  }));
}

/**
 * Makes jsdom report a layout: every row is `ROW_HEIGHT` tall and the list shows 100 pixels.
 */
function layOut() {
  jest.spyOn(HTMLLIElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: ROW_HEIGHT } as DOMRect);
  jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(ROW_HEIGHT);
  jest.spyOn(HTMLUListElement.prototype, 'clientHeight', 'get').mockReturnValue(100);
}

/**
 * Builds a rendered value list in the document.
 *
 * @param {ValueListItem[]} initial The values.
 * @param {object} [options] List options to replace.
 * @returns {object} The list, and what the test changes and asserts on.
 */
function listOf(initial: ValueListItem[], options: Partial<ValueListOptions> = {}) {
  const context = createTestContext(options);
  const state = { items: initial };
  const callbacks = {
    onToggle: jest.fn(), onFocus: jest.fn(), onLeaveUp: jest.fn(), onEscape: jest.fn(), onTab: jest.fn(),
  };
  const list = createValueList({
    ...context, getItems: () => state.items, viewportHeight: 100, ...callbacks, ...options,
  });
  const outside = document.createElement('button');

  document.body.append(outside, list.element);
  list.render();

  const inputs = () => Array.from(list.element.querySelectorAll('input'));
  const press = (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });

    (document.activeElement ?? list.element).dispatchEvent(event);

    return event;
  };
  const labelOfFocused = () => document.activeElement?.closest('li')?.textContent;

  return { list, state, callbacks, inputs, press, labelOfFocused, outside, eventManager: context.eventManager };
}

afterEach(() => {
  jest.restoreAllMocks();
  document.body.replaceChildren();
});

describe('createValueList', () => {
  describe('markup', () => {
    it('draws a list of native checkboxes, each named by its value through its label', async() => {
      const { list, inputs } = listOf(itemsOf(3));
      const first = list.element.children[0] as HTMLLIElement;

      expect(list.element.tagName).toBe('UL');
      expect(list.element.classList.contains('ht-filters-value-list')).toBe(true);
      expect(first.classList.contains('ht-filters-value-list__item')).toBe(true);
      expect(first.querySelector('label')!.contains(inputs()[0])).toBe(true);
      expect(inputs().map(input => input.type)).toEqual(['checkbox', 'checkbox', 'checkbox']);
      expect(first.querySelector('.ht-checkbox__label')!.textContent).toBe('Value 0');
      expect(inputs()[0].hasAttribute('aria-label')).toBe(false);
      expect(list.element.hasAttribute('role')).toBe(false);
    });

    it('mirrors the checked state of the values', async() => {
      const { inputs } = listOf(itemsOf(4));

      expect(inputs().map(input => input.checked)).toEqual([true, false, true, false]);
    });

    it('keeps the whole label in the title, for a label the list cuts', async() => {
      const { list } = listOf([{ checked: false, value: 'a', visualValue: 'A very long label' }]);

      expect(list.element.children[0].querySelector<HTMLElement>('.ht-checkbox__label')!.title)
        .toBe('A very long label');
      expect((list.element.children[0] as HTMLElement).title).toBe('');
    });

    it('is one Tab stop: the first value it shows, then the current value', async() => {
      layOut();

      const { list, inputs } = listOf(itemsOf(3));

      expect(inputs().map(input => input.tabIndex)).toEqual([0, -1, -1]);

      list.focusItem(2);

      expect(inputs().map(input => input.tabIndex)).toEqual([-1, -1, 0]);

      list.clearActive();

      expect(inputs().map(input => input.tabIndex)).toEqual([0, -1, -1]);
    });

    it('moves the Tab stop to a value the focus lands on from outside the list', async() => {
      layOut();

      const { inputs, outside } = listOf(itemsOf(3));

      outside.focus();
      inputs()[1].focus();

      expect(inputs().map(input => input.tabIndex)).toEqual([-1, 0, -1]);
    });

    it('takes no Tab stop when it lists no value', async() => {
      const { list } = listOf([]);

      expect(list.element.querySelectorAll('[tabindex="0"]').length).toBe(0);
    });

    it('lists two values that read the same as text as two rows', async() => {
      const { inputs } = listOf([
        { checked: true, value: 1, visualValue: '1' },
        { checked: false, value: '1', visualValue: '1' },
      ]);

      expect(inputs().map(input => input.checked)).toEqual([true, false]);
    });

    it('writes the label as text, never as markup', async() => {
      const { list } = listOf([{ checked: false, value: 'x', visualValue: '<b>bold</b>' }]);

      expect(list.element.querySelector('b')).toBe(null);
      expect(list.element.querySelector('.ht-checkbox__label')!.textContent).toBe('<b>bold</b>');
    });
  });

  describe('checking a value', () => {
    it('writes the new state on the object it was given and tells the owner', async() => {
      const items = itemsOf(3);
      const { inputs, callbacks } = listOf(items);

      inputs()[1].click();

      expect(items[1].checked).toBe(true);
      expect(callbacks.onToggle.mock.calls).toEqual([[items[1], 1]]);
    });

    it('shows a state the owner changed on the objects, on the next render', async() => {
      const items = itemsOf(3);
      const { list, inputs } = listOf(items);

      items.forEach((item) => { item.checked = true; });
      list.render();

      expect(inputs().map(input => input.checked)).toEqual([true, true, true]);
    });

    it('toggles the current value on Enter', async() => {
      const items = itemsOf(3);
      const { list, press } = listOf(items);

      list.focusItem(1);

      const event = press('Enter');

      expect(items[1].checked).toBe(true);
      expect(event.defaultPrevented).toBe(true);
    });

    it('leaves Space to the browser, and keeps it from the menu around the list', async() => {
      const { list, press } = listOf(itemsOf(3));
      const onDocument = jest.fn();

      document.addEventListener('keydown', onDocument);
      list.focusItem(0);

      const event = press(' ');

      document.removeEventListener('keydown', onDocument);

      expect(event.defaultPrevented).toBe(false);
      expect(onDocument).not.toHaveBeenCalled();
    });
  });

  describe('focus and keys', () => {
    it('focuses a value and marks it as the current one', async() => {
      const { list, labelOfFocused } = listOf(itemsOf(3));

      expect(list.focusItem(2)).toBe(true);
      expect(labelOfFocused()).toBe('Value 2');
      expect(list.getActive()).toBe(2);
      expect(list.element.children[2].hasAttribute('data-ht-active')).toBe(true);
      expect(list.hasFocus()).toBe(true);
    });

    it('answers `false` for a value that is not there', async() => {
      const { list } = listOf(itemsOf(3));

      expect(list.focusItem(3)).toBe(false);
      expect(list.focusItem(-1)).toBe(false);
      expect(list.getActive()).toBe(-1);
    });

    it('moves with the arrow keys and stops on the last value', async() => {
      const { list, press, labelOfFocused } = listOf(itemsOf(3));

      list.focusItem(0);
      press('ArrowDown');
      expect(labelOfFocused()).toBe('Value 1');

      press('ArrowDown');
      press('ArrowDown');
      expect(labelOfFocused()).toBe('Value 2');

      press('ArrowUp');
      expect(labelOfFocused()).toBe('Value 1');
    });

    it('hands ArrowUp on the first value to the owner, and keeps the focus', async() => {
      const { list, press, callbacks, labelOfFocused } = listOf(itemsOf(3));

      list.focusItem(0);

      const event = press('ArrowUp');

      expect(callbacks.onLeaveUp).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(true);
      expect(labelOfFocused()).toBe('Value 0');
    });

    it('moves to the ends with Home and End, and by the visible rows with the page keys', async() => {
      layOut();

      const { list, press } = listOf(itemsOf(60));

      list.focusItem(10);
      press('PageDown');
      expect(list.getActive()).toBe(15);

      press('PageUp');
      press('PageUp');
      press('PageUp');
      expect(list.getActive()).toBe(0);

      press('End');
      expect(list.getActive()).toBe(59);
      expect(document.activeElement?.closest('li')?.textContent).toBe('Value 59');

      press('Home');
      expect(list.getActive()).toBe(0);
    });

    it('hands Escape and Tab to the owner without preventing them', async() => {
      const { list, press, callbacks } = listOf(itemsOf(3));

      list.focusItem(0);

      const escape = press('Escape');
      const tab = press('Tab', { shiftKey: true });

      expect(callbacks.onEscape.mock.calls[0][0]).toBe(escape);
      expect(callbacks.onTab.mock.calls[0][0]).toBe(tab);
      expect(tab.defaultPrevented).toBe(false);
    });

    it('keeps the keys it uses from the menu around it, and lets Tab and the others through', async() => {
      const { list, press } = listOf(itemsOf(3));
      const seen: string[] = [];
      const onDocument = (event: KeyboardEvent) => seen.push(event.key);

      document.addEventListener('keydown', onDocument);
      list.focusItem(1);
      ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', 'Escape', 'Tab', 'a'].forEach(key => press(key));
      document.removeEventListener('keydown', onDocument);

      // Tab travels on: the column menu moves the focus between the controls of the panel.
      expect(seen).toEqual(['Tab', 'a']);
    });

    it('tells the owner when the focus comes in from outside, not when it moves inside', async() => {
      const { inputs, callbacks, outside } = listOf(itemsOf(3));

      outside.focus();
      inputs()[1].focus();
      inputs()[2].focus();

      expect(callbacks.onFocus).toHaveBeenCalledTimes(1);
    });

    it('makes a value the user pressed the current one', async() => {
      const { list, inputs } = listOf(itemsOf(3));

      inputs()[2].focus();

      expect(list.getActive()).toBe(2);
      expect(list.element.children[2].hasAttribute('data-ht-active')).toBe(true);
    });

    it('keeps the current value when the list sits in a shadow root and the focus moves inside it', async() => {
      const { list } = listOf(itemsOf(5));
      const host = document.body.appendChild(document.createElement('div'));

      // A menu container inside a shadow root: the document then hears a `focusin` whose target is
      // the host, not the checkbox.
      host.attachShadow({ mode: 'open' }).appendChild(list.element);
      list.focusItem(2);

      expect(list.element.children[2].hasAttribute('data-ht-active')).toBe(true);
    });

    it('drops the current value when the focus lands outside a list that sits in a shadow root', async() => {
      const { list, outside } = listOf(itemsOf(5));
      const host = document.body.appendChild(document.createElement('div'));

      host.attachShadow({ mode: 'open' }).appendChild(list.element);
      list.focusItem(2);
      outside.focus();

      expect(list.element.querySelector('[data-ht-active]')).toBe(null);
    });

    it('drops the current value on `clearActive()`', async() => {
      const { list } = listOf(itemsOf(3));

      list.focusItem(1);
      list.clearActive();

      expect(list.getActive()).toBe(-1);
      expect(list.element.querySelector('[data-ht-active]')).toBe(null);
    });

    it('drops the current value when the focus goes to an element outside the list', async() => {
      const { list, outside } = listOf(itemsOf(3));

      list.focusItem(1);
      outside.focus();

      expect(list.getActive()).toBe(-1);
      expect(list.element.querySelector('[data-ht-active]')).toBe(null);
    });

    it('keeps the current value when the focus moves inside the list or goes nowhere', async() => {
      const { list, inputs } = listOf(itemsOf(3));

      list.focusItem(1);
      inputs()[2].focus();

      expect(list.getActive()).toBe(2);

      // A window that loses the focus reports no element the focus went to.
      inputs()[2].dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));

      expect(list.getActive()).toBe(2);
    });

    it('drops a current value that a shorter list no longer has', async() => {
      const { list, state } = listOf(itemsOf(5));

      list.focusItem(4);
      state.items = itemsOf(2);
      list.render();

      expect(list.getActive()).toBe(-1);
    });
  });

  describe('a long list', () => {
    it('draws only the rows near its visible part', async() => {
      layOut();

      const { inputs } = listOf(itemsOf(1000));

      expect(inputs().length).toBe(10);
    });

    it('keeps the focused value in the document while the list scrolls away from it', async() => {
      layOut();

      const { list, labelOfFocused } = listOf(itemsOf(1000));

      list.focusItem(3);
      list.element.scrollTop = 10000;
      list.element.dispatchEvent(new Event('scroll'));

      expect(labelOfFocused()).toBe('Value 3');
      expect(list.element.textContent).toContain('Value 500');
    });

    it('checks a value far down the list on the right object', async() => {
      layOut();

      const items = itemsOf(1000);
      const { list } = listOf(items);

      list.focusItem(701);
      (document.activeElement as HTMLInputElement).click();

      expect(items[701].checked).toBe(true);
      expect(items.filter((item, index) => index % 2 === 1 && item.checked).length).toBe(1);
    });
  });

  it('writes no ARIA of its own with `ariaTags` off, and keeps the names', async() => {
    layOut();

    const { list } = listOf(itemsOf(100), { ariaTags: false });

    expect(list.element.querySelector('[aria-setsize], [role]')).toBe(null);
    expect(list.element.querySelector('.ht-checkbox__label')!.textContent).toBe('Value 0');
  });

  it('removes its listeners and its element on destroy', async() => {
    const { list, eventManager } = listOf(itemsOf(3));
    const { element } = list;

    list.destroy();

    expect(countListeners(eventManager, element)).toBe(0);
    expect(element.isConnected).toBe(false);
  });
});
