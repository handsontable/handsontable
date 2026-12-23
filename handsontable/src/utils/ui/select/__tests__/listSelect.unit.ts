import { countListeners, createTestContext } from '../../__tests__/testContext';
import { createHotStub } from '../../popup/__tests__/hotStub';
import type { PopupPlacementProfile } from '../../popup/types';
import { createListSelect } from '../listSelect';
import type { ListSelectOptions, SelectOptions } from '../types';
import { describeSelectContract } from './selectContract';

const OPTIONS = [
  { value: 'none', label: 'None' },
  { value: 'eq', label: 'Is equal to' },
  { value: 'neq', label: 'Is not equal to' },
  { value: 'empty', label: 'Is empty', disabled: true },
  { value: 'gt', label: 'Greater than' },
];

/**
 * Builds a list select on a stubbed grid, in the test document, with a profile that records each
 * placement.
 *
 * @param {object} [extra] Options to replace.
 * @returns {object} The select and what the test asserts on.
 */
function setup(extra: Partial<ListSelectOptions> = {}) {
  const stub = createHotStub();
  const context = createTestContext();
  const profile: PopupPlacementProfile & { place: jest.Mock } = { position: 'absolute', place: jest.fn() };
  const onChange = jest.fn();
  const select = createListSelect({
    ...context,
    hot: stub.hot,
    id: 'cond',
    label: 'Condition',
    options: OPTIONS,
    profile,
    ...extra,
  });

  select.onChange(onChange);
  document.body.appendChild(select.element);

  const button = select.control;
  const list = () => document.getElementById('cond-list') as HTMLUListElement;
  // The popup's DOM id carries the grid's id, so the popup is found by the end of its id.
  const popup = () => document.querySelector('[id$="-cond-popup"]') as HTMLDivElement;
  const optionAt = (index: number) => document.getElementById(`cond-list-option-${index}`) as HTMLLIElement;

  /**
   * Presses a key on the button and reports what became of the event.
   *
   * @param {string} key The key.
   * @param {object} [init] More of the event.
   * @returns {{ defaultPrevented: boolean, reachedDocument: boolean }}
   */
  const press = (key: string, init: KeyboardEventInit = {}) => {
    let reachedDocument = false;
    const onDocument = () => {
      reachedDocument = true;
    };
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });

    document.documentElement.addEventListener('keydown', onDocument);
    button.dispatchEvent(event);
    document.documentElement.removeEventListener('keydown', onDocument);

    return { defaultPrevented: event.defaultPrevented, reachedDocument };
  };

  return {
    ...stub, eventManager: context.eventManager, select, button, profile, onChange, list, popup, optionAt, press,
  };
}

afterEach(() => {
  jest.useRealTimers();
  document.body.replaceChildren();
});

describeSelectContract({
  name: 'list',
  isDisabled: control => control.hasAttribute('data-ht-disabled'),
  create: (options: SelectOptions) => {
    const select = createListSelect({
      ...options,
      hot: createHotStub().hot,
      profile: { position: 'absolute', place: () => {} },
    });

    document.body.appendChild(select.element);

    return select;
  },
  // A user opens the list and clicks the option. A disabled option, and the option already
  // chosen, change nothing.
  chooseAsUser: (handle, value) => {
    const button = handle.control;

    button.click();

    const list = document.getElementById(`${button.id}-list`) as HTMLUListElement;
    const option = Array.from(list.children).find(item => (
      item.id === `${list.id}-option-${['eq', 'neq', 'empty'].indexOf(value)}`
    ));

    if (option) {
      (option as HTMLElement).click();
    }

    if (button.hasAttribute('data-ht-open')) {
      button.click();
    }
  },
});

describe('createListSelect', () => {
  it('puts the surface\'s class names on the list\'s popup, next to the popup\'s own', () => {
    const { popup } = setup({ popupClassName: 'htFiltersConditionsMenu htSelectUI' });

    expect(popup().classList.contains('ht-popup')).toBe(true);
    expect(popup().classList.contains('htFiltersConditionsMenu')).toBe(true);
    expect(popup().classList.contains('htSelectUI')).toBe(true);
  });

  it('adds no class name to the popup without `popupClassName`', () => {
    const { popup } = setup();

    expect(popup().className).toBe('ht-popup handsontable');
  });

  it('builds a focusable div that shows the chosen label, with an arrow icon, in a field', async() => {
    const { select, button } = setup({ value: 'neq', className: 'htUISelectCaption' });

    // A `div`, not a `button`: VoiceOver with WebKit misread a `button` with the combobox role.
    expect(button.tagName).toBe('DIV');
    expect(button.tabIndex).toBe(0);
    // A `label` element names no `div`, so the name goes through `aria-labelledby`.
    expect(button.getAttribute('aria-labelledby')).toBe(select.label.id);
    expect(select.label.textContent).toBe('Condition');
    expect(button.className).toBe('ht-select ht-select--list htUISelectCaption');
    expect(button.querySelector('.ht-select__value')!.textContent).toBe('Is not equal to');
    expect(button.querySelector('.ht-icon')!.classList.contains('ht-select__icon')).toBe(true);
    expect(button.parentElement!.className).toBe('ht-field__control');
    expect(select.element.querySelector('label')!.htmlFor).toBe('cond');
  });

  it('stays a native button named by its label with ariaTags off', async() => {
    const { select, button } = setup({ ariaTags: false });

    // No role is written then, so a `div` would have no name and no semantics: the native button keeps both.
    expect(button.tagName).toBe('BUTTON');
    expect((button as HTMLButtonElement).type).toBe('button');
    expect(select.element.querySelector('label')!.htmlFor).toBe(button.id);
    expect(button.hasAttribute('aria-labelledby')).toBe(false);
  });

  it('is a collapsed combobox that controls a listbox named as the select is', async() => {
    const { button, list } = setup();

    expect(button.getAttribute('role')).toBe('combobox');
    expect(button.getAttribute('aria-haspopup')).toBe('listbox');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-controls')).toBe('cond-list');
    expect(button.hasAttribute('aria-activedescendant')).toBe(false);
    expect(list().getAttribute('role')).toBe('listbox');
    expect(list().getAttribute('aria-label')).toBe('Condition');
  });

  it('writes no role and no ARIA state on the button with ariaTags off, open or closed', async() => {
    const { button, press } = setup({ ariaTags: false });

    press('ArrowDown');

    expect(button.hasAttribute('data-ht-open')).toBe(true);
    // Names, not the attribute nodes: a failure then prints a list of names.
    expect(button.getAttributeNames().filter(name => name === 'role' || name.startsWith('aria-'))).toEqual([]);
  });

  it('puts the list in a popup in the grid\'s portal, closed until the select opens', async() => {
    const { popup, portal, list, profile, button } = setup();

    expect(popup().parentElement).toBe(portal);
    expect(popup().firstChild).toBe(list());
    expect(popup().hasAttribute('data-ht-open')).toBe(false);
    // The list holds the keyboard through the button, so the popup has no focus layer.
    expect(popup().hasAttribute('data-ht-focus-layer')).toBe(false);

    button.click();

    expect(popup().hasAttribute('data-ht-open')).toBe(true);
    expect(profile.place).toHaveBeenCalled();
    expect(profile.place.mock.calls[0][0].anchor === button).toBe(true);
  });

  it.each(['Enter', ' ', 'ArrowDown', 'ArrowUp', 'Home', 'End'])('opens on %p with the chosen option current', async(key) => {
    jest.useFakeTimers();

    const { button, press, optionAt } = setup({ value: 'neq' });
    const result = press(key);

    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(optionAt(2).hasAttribute('data-ht-active')).toBe(true);
    // The button names the current option a moment after it reported the list as open: a screen
    // reader that gets both at once (VoiceOver) reads neither.
    expect(button.hasAttribute('aria-activedescendant')).toBe(false);

    // 150 ms: VoiceOver read no option of a list that opened with a reference written 50 ms after the open, on the
    // first open of a page, in WebKit and Chromium.
    jest.advanceTimersByTime(149);

    expect(button.hasAttribute('aria-activedescendant')).toBe(false);

    jest.advanceTimersByTime(1);

    expect(button.getAttribute('aria-activedescendant')).toBe('cond-list-option-2');
    // The key is the select's: no click from Enter, no page scroll, no grid shortcut.
    expect(result).toEqual({ defaultPrevented: true, reachedDocument: false });
  });

  it('opens with the first enabled option current when the select has no value', async() => {
    const { select, button, press } = setup();

    jest.useFakeTimers();
    select.setValue('missing');
    press('ArrowDown');
    jest.advanceTimersByTime(150);

    expect(button.getAttribute('aria-activedescendant')).toBe('cond-list-option-0');
  });

  it('names the option of a key pressed before the delay ends at once, and no option after a close', async() => {
    jest.useFakeTimers();

    const { button, press } = setup({ value: 'eq' });

    press('ArrowDown');
    press('ArrowDown');

    // The arrow does not wait for the open's delay.
    expect(button.getAttribute('aria-activedescendant')).toBe('cond-list-option-2');

    press('Escape');
    jest.advanceTimersByTime(150);

    // The delayed write finds the list closed and names nothing.
    expect(button.hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('does not scroll the list back to the current option when the delayed name arrives', async() => {
    jest.useFakeTimers();

    const { list, press } = setup({ value: 'eq' });

    press('ArrowDown');
    // The user scrolls the list with the wheel before the delay ends.
    list().scrollTop = 40;
    jest.advanceTimersByTime(150);

    expect(list().scrollTop).toBe(40);
  });

  it('moves the current option with the arrows, Home, and End, and does not wrap', async() => {
    const { button, press } = setup({ value: 'eq' });
    const active = () => button.getAttribute('aria-activedescendant');

    press('ArrowDown');
    press('ArrowDown');

    expect(active()).toBe('cond-list-option-2');

    // A disabled option is reachable: it says it is disabled, and it cannot be chosen.
    press('ArrowDown');

    expect(active()).toBe('cond-list-option-3');

    press('End');
    press('ArrowDown');

    expect(active()).toBe('cond-list-option-4');

    press('Home');
    press('ArrowUp');

    expect(active()).toBe('cond-list-option-0');
  });

  it('marks the chosen option as selected while the arrows move the current one', async() => {
    const { press, optionAt } = setup({ value: 'eq' });

    press('ArrowDown');
    press('ArrowDown');

    // "Selected" is the value, not the option the arrows are on.
    expect(optionAt(1).getAttribute('aria-selected')).toBe('true');
    expect(optionAt(1).hasAttribute('data-ht-selected')).toBe(true);
    expect(optionAt(2).getAttribute('aria-selected')).toBe('false');
    expect(optionAt(2).hasAttribute('data-ht-active')).toBe(true);
    expect(optionAt(1).hasAttribute('data-ht-active')).toBe(false);
  });

  it.each(['Enter', ' '])('chooses the current option on %p, closes, and reports the change once', async(key) => {
    const { select, button, press, onChange } = setup({ value: 'eq' });

    press('ArrowDown');
    press('ArrowDown');

    const result = press(key);

    expect(select.getValue()).toBe('neq');
    expect(button.querySelector('.ht-select__value')!.textContent).toBe('Is not equal to');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.hasAttribute('aria-activedescendant')).toBe(false);
    expect(onChange.mock.calls).toEqual([['neq']]);
    expect(result).toEqual({ defaultPrevented: true, reachedDocument: false });
  });

  it('calls `onChoose` for every choice, the chosen option included, and `onChange` for a change only', () => {
    const calls: string[] = [];
    const { press, onChange } = setup({
      value: 'eq',
      onClose: () => calls.push('close'),
      onChoose: value => calls.push(`choose:${value}`),
    });

    press('ArrowDown');
    press('Enter');

    expect(calls).toEqual(['close', 'choose:eq']);
    expect(onChange).not.toHaveBeenCalled();

    press('ArrowDown');
    press('ArrowDown');
    press('Enter');

    expect(calls).toEqual(['close', 'choose:eq', 'close', 'choose:neq']);
    expect(onChange.mock.calls).toEqual([['neq']]);
  });

  it('keeps the list open and the value on Enter over a disabled option', async() => {
    const { select, button, press, onChange } = setup({ value: 'neq' });

    press('ArrowDown');
    press('ArrowDown');
    press('Enter');

    expect(button.getAttribute('aria-activedescendant')).toBe('cond-list-option-3');
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(select.getValue()).toBe('neq');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('reports no change when the user chooses the option already chosen', async() => {
    const { press, onChange, button } = setup({ value: 'eq' });

    press('Enter');
    press('Enter');

    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('closes on Escape without a choice, and keeps the key from the surface around it', async() => {
    const { select, button, press, onChange } = setup({ value: 'eq' });

    press('ArrowDown');
    press('ArrowDown');

    const result = press('Escape');

    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(select.getValue()).toBe('eq');
    expect(onChange).not.toHaveBeenCalled();
    // Escape closed the list; it must not close the panel the select sits in as well.
    expect(result).toEqual({ defaultPrevented: true, reachedDocument: false });
  });

  it('leaves Escape to the surface around it while the list is closed', async() => {
    const { press } = setup();

    expect(press('Escape')).toEqual({ defaultPrevented: false, reachedDocument: true });
  });

  it('closes on Tab without a choice and lets the focus move on', async() => {
    const { select, button, press } = setup({ value: 'eq' });

    press('ArrowDown');
    press('ArrowDown');

    const result = press('Tab');

    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(select.getValue()).toBe('eq');
    expect(result).toEqual({ defaultPrevented: false, reachedDocument: true });
  });

  it('moves to the next option that starts with the typed text, only while open', async() => {
    const { button, press } = setup({ value: 'none' });

    // Closed: the select does nothing with a character, and still keeps it from the grid, where a
    // letter would open the editor of the selected cell.
    expect(press('i')).toEqual({ defaultPrevented: false, reachedDocument: false });
    expect(button.getAttribute('aria-expanded')).toBe('false');

    press('ArrowDown');

    expect(press('g')).toEqual({ defaultPrevented: true, reachedDocument: false });
    expect(button.getAttribute('aria-activedescendant')).toBe('cond-list-option-4');
  });

  it('takes a character typed with AltGr or Option, and none the input method still composes', async() => {
    const { button, press } = setup({
      value: 'a',
      options: [{ value: 'a', label: 'Alpha' }, { value: 'l', label: 'Łódź' }, { value: 'z', label: 'Zeta' }],
    });
    const active = () => button.getAttribute('aria-activedescendant');

    press('ArrowDown');
    // AltGr on Windows arrives as Ctrl+Alt.
    press('ł', { ctrlKey: true, altKey: true });

    expect(active()).toBe('cond-list-option-1');

    press('Home');
    // Option on macOS.
    press('ł', { altKey: true });

    expect(active()).toBe('cond-list-option-1');

    press('Home');
    press('z', { isComposing: true });

    expect(active()).toBe('cond-list-option-0');
  });

  it('keeps every key of an open list from the grid, and takes the default only of a key it used', async() => {
    const { press } = setup({ value: 'eq' });

    press('ArrowDown');

    // The grid would clear the selected cells, open an editor, or undo.
    ['Delete', 'Backspace', 'F2', 'x'].forEach((key) => {
      expect(press(key).reachedDocument).toBe(false);
    });
    // A shortcut of the browser still works: stopped for the grid, not prevented.
    expect(press('z', { ctrlKey: true })).toEqual({ defaultPrevented: false, reachedDocument: false });
    expect(press('r', { metaKey: true })).toEqual({ defaultPrevented: false, reachedDocument: false });
    // A bare modifier travels on: the grid tracks which modifiers are down.
    ['Shift', 'Control', 'Alt', 'Meta'].forEach((key) => {
      expect(press(key)).toEqual({ defaultPrevented: false, reachedDocument: true });
    });
  });

  it('leaves the keys of a closed select that it has no use for to the page', async() => {
    const { press } = setup();

    ['Delete', 'F2', 'PageDown'].forEach((key) => {
      expect(press(key)).toEqual({ defaultPrevented: false, reachedDocument: true });
    });
    expect(press('a', { ctrlKey: true })).toEqual({ defaultPrevented: false, reachedDocument: true });
  });

  it('chooses the current option on Alt+ArrowUp', async() => {
    const { select, button, press } = setup({ value: 'eq' });

    press('ArrowDown');
    press('ArrowDown');
    press('ArrowUp', { altKey: true });

    expect(select.getValue()).toBe('neq');
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('opens once and chooses once while Enter or Space is held', async() => {
    const { button, press, onChange } = setup({ value: 'eq' });

    press('Enter');
    press('Enter', { repeat: true });
    press('Enter', { repeat: true });

    // The repeats of the key that opened the list must not choose and close it again.
    expect(button.getAttribute('aria-expanded')).toBe('true');

    press('ArrowDown');
    press(' ');
    press(' ', { repeat: true });

    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(onChange.mock.calls).toEqual([['neq']]);
  });

  it('starts every open from the chosen option, also after the options changed', async() => {
    const { select, button, press } = setup({ value: 'gt' });

    press('ArrowDown');
    press('Escape');
    select.setOptions([{ value: 'a', label: 'Alpha', disabled: true }, { value: 'b', label: 'Beta', disabled: true }]);
    press('ArrowDown');

    // No option can be chosen, so none is current: the button must not name an element that the
    // current option of the last open left behind.
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('does not open with no options', async() => {
    const { select, button, press } = setup();

    select.setOptions([]);
    press('ArrowDown');
    button.click();

    expect(button.hasAttribute('data-ht-open')).toBe(false);
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('marks the new value in an open list when it is set from code', async() => {
    const { select, press, optionAt } = setup({ value: 'eq' });

    press('ArrowDown');
    select.setValue('gt');

    expect(optionAt(4).getAttribute('aria-selected')).toBe('true');
    expect(optionAt(1).getAttribute('aria-selected')).toBe('false');
  });

  it('closes without a choice through close()', async() => {
    const { select, button, press, onChange } = setup({ value: 'eq' });

    press('ArrowDown');
    press('ArrowDown');
    select.close();

    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(select.getValue()).toBe('eq');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('takes the focus on a press and on a click, whatever the browser does with a pressed button', async() => {
    const { button } = setup();
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

    button.dispatchEvent(press);

    // Prevented, so a browser that would take the focus away from a pressed button does not;
    // focused by the select, so a browser that would not focus it has the focus there anyway.
    expect(press.defaultPrevented).toBe(true);
    expect(document.activeElement === button).toBe(true);

    button.blur();
    button.click();

    expect(document.activeElement === button).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  it('gives the focus to the button on a click on the label, and does not toggle the list', async() => {
    const { select, button } = setup();
    const label = select.element.querySelector('label')!;

    label.click();

    expect(document.activeElement === button).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('false');

    button.click();

    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

    label.dispatchEvent(press);
    label.click();

    // A press on the label is not a press outside, and it must not move the focus off the button:
    // in a browser that closes the list through `blur`, which jsdom does not show.
    expect(press.defaultPrevented).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps the focus on the button through a press on the popup around the list', async() => {
    const { button, popup, press } = setup();

    press('ArrowDown');

    const mousedown = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

    popup().dispatchEvent(mousedown);

    expect(mousedown.defaultPrevented).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  it('closes on a press in the parent page of a grid in a frame', async() => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    const stub = createHotStub({ rootDocument: frame.contentDocument, rootWindow: frame.contentWindow });
    const select = createListSelect({
      ...createTestContext(),
      hot: stub.hot,
      id: 'framed',
      label: 'Condition',
      options: OPTIONS,
      profile: { position: 'absolute', place: jest.fn() },
    });
    const parentButton = document.body.appendChild(document.createElement('button'));

    document.body.appendChild(select.element);
    select.control.click();

    expect(select.control.getAttribute('aria-expanded')).toBe('true');

    parentButton.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }));

    expect(select.control.getAttribute('aria-expanded')).toBe('false');

    select.destroy();
  });

  it('takes the release of Space away, so the browser makes no click of it', async() => {
    const { button } = setup();
    const space = new KeyboardEvent('keyup', { key: ' ', bubbles: true, cancelable: true });
    const other = new KeyboardEvent('keyup', { key: 'a', bubbles: true, cancelable: true });

    button.dispatchEvent(space);
    button.dispatchEvent(other);

    expect(space.defaultPrevented).toBe(true);
    expect(other.defaultPrevented).toBe(false);
  });

  it('opens and closes on a click, and chooses on a click on an option', async() => {
    const { select, button, optionAt, onChange } = setup({ value: 'eq' });

    button.click();

    expect(button.getAttribute('aria-expanded')).toBe('true');

    button.click();

    expect(button.getAttribute('aria-expanded')).toBe('false');

    button.click();
    optionAt(4).click();

    expect(select.getValue()).toBe('gt');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(onChange.mock.calls).toEqual([['gt']]);
  });

  it('keeps the focus on the button through a press on an option', async() => {
    const { button, optionAt } = setup();

    button.focus();
    button.click();

    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });

    optionAt(1).dispatchEvent(press);

    // The list prevents the press, so the button does not lose the focus before the click.
    expect(press.defaultPrevented).toBe(true);
    expect(document.activeElement === button).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  it('closes when the button loses the focus', async() => {
    const { button } = setup();

    button.focus();
    button.click();
    button.blur();

    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes on a press outside the button and the list, and listens for it only while open', async() => {
    const { button, eventManager } = setup();
    const elsewhere = document.body.appendChild(document.createElement('div'));
    const countOnDocument = () => countListeners(eventManager, document as unknown as Element);

    expect(countOnDocument()).toBe(0);

    button.click();

    // The two presses, and the scroll the list follows.
    expect(countOnDocument()).toBe(3);

    elsewhere.dispatchEvent(new MouseEvent('touchstart', { bubbles: true }));

    expect(button.getAttribute('aria-expanded')).toBe('false');

    button.click();
    button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));

    expect(button.getAttribute('aria-expanded')).toBe('true');

    elsewhere.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));

    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(countOnDocument()).toBe(0);
  });

  it('answers a key event that is a plain event with the key fields copied on', async() => {
    const { button } = setup();
    const send = (key: string) => {
      const event = new Event('keydown', { bubbles: true, cancelable: true });

      Object.assign(event, { key, ctrlKey: false, altKey: false, metaKey: false });
      button.dispatchEvent(event);
    };

    expect(() => send('ArrowDown')).not.toThrow();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(() => send('x')).not.toThrow();
    expect(() => send('Escape')).not.toThrow();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    // Closed: a character key reaches the check that reads the modifier state.
    expect(() => send('x')).not.toThrow();
  });

  it('moves the list by the distance its button moved when something around it scrolls, and places nothing again', async() => {
    const { button, list, profile } = setup();
    const scroller = document.body.appendChild(document.createElement('div'));
    const popup = () => document.querySelector<HTMLElement>('.ht-popup[data-ht-open]')!;
    const moveButtonTo = (top: number, left: number) => {
      button.getBoundingClientRect = () => ({ top, left, bottom: top, right: left, width: 0, height: 0 }) as DOMRect;
    };

    button.click();

    const placed = profile.place.mock.calls.length;

    // jsdom lays nothing out: the list reads as sitting on the button, at the position written here.
    popup().style.top = '10px';
    popup().style.left = '5px';
    moveButtonTo(30, 7);
    scroller.dispatchEvent(new Event('scroll'));

    expect(popup().style.top).toBe('40px');
    expect(popup().style.left).toBe('12px');
    // The place the profile chose at the open is kept: the profile is not asked again.
    expect(profile.place.mock.calls.length).toBe(placed);

    moveButtonTo(50, 7);
    list().dispatchEvent(new Event('scroll'));

    // The list's own scroll moves nothing.
    expect(popup().style.top).toBe('40px');

    const closedPopup = popup();

    button.click();
    scroller.dispatchEvent(new Event('scroll'));

    // Closed: nothing listens.
    expect(closedPopup.style.top).toBe('40px');
  });

  it('moves a list placed from its inline end by its `right` inset', async() => {
    const { button } = setup();
    const scroller = document.body.appendChild(document.createElement('div'));

    button.click();

    const popup = document.querySelector<HTMLElement>('.ht-popup[data-ht-open]')!;

    popup.style.left = '';
    popup.style.right = '20px';
    button.getBoundingClientRect = () => ({ top: 0, left: 8, bottom: 0, right: 8, width: 0, height: 0 }) as DOMRect;
    scroller.dispatchEvent(new Event('scroll'));

    expect(popup.style.right).toBe('12px');
  });

  it('does not open while disabled, and closes when it is disabled while open', async() => {
    const { select, button, press } = setup();

    press('ArrowDown');
    select.setDisabled(true);

    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.hasAttribute('data-ht-disabled')).toBe(true);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    // Out of the Tab order, as a disabled native control is.
    expect(button.tabIndex).toBe(-1);

    button.click();
    press('Enter');

    expect(button.hasAttribute('data-ht-open')).toBe(false);
  });

  it('sets the native disabled state on the button with ariaTags off, and clears it again', async() => {
    const { select, button } = setup({ ariaTags: false });

    select.setDisabled(true);

    // No ARIA state is written then, so the native property is what a screen reader hears.
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.hasAttribute('aria-disabled')).toBe(false);
    expect(button.hasAttribute('data-ht-disabled')).toBe(true);

    select.setDisabled(false);

    expect((button as HTMLButtonElement).disabled).toBe(false);
    expect(button.hasAttribute('data-ht-disabled')).toBe(false);
    expect(button.tabIndex).toBe(0);
  });

  it('tells the surface that the list closed, once per close, and before a change is reported', async() => {
    const calls: string[] = [];
    const { select, press } = setup({ value: 'eq', onClose: () => calls.push('close') });

    select.onChange(() => calls.push('change'));

    // Closed already: nothing to report.
    select.close();
    press('ArrowDown');
    press('Escape');

    expect(calls).toEqual(['close']);

    press('ArrowDown');
    press('ArrowDown');
    press('Enter');

    expect(calls).toEqual(['close', 'close', 'change']);
  });

  it('draws a line above an option that starts a group, as a mark on the option', async() => {
    const { select, list, press } = setup();

    select.setOptions([
      { value: 'none', label: 'None' },
      { value: 'empty', label: 'Is empty', separated: true },
      { value: 'eq', label: 'Is equal to' },
    ]);
    press('ArrowDown');

    expect(Array.from(list().children).map(item => item.classList.contains('ht-listbox__option--separated')))
      .toEqual([false, true, false]);
    expect(list().querySelectorAll('[role="option"]').length).toBe(3);
  });

  it('draws the new options and closes when the options are replaced', async() => {
    const { select, button, list, press } = setup({ value: 'eq' });

    press('ArrowDown');
    select.setOptions([{ value: 'a', label: 'Alpha' }, { value: 'eq', label: 'Equal' }]);

    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.querySelector('.ht-select__value')!.textContent).toBe('Equal');

    jest.useFakeTimers();
    press('ArrowDown');
    jest.advanceTimersByTime(150);

    expect(Array.from(list().children).map(item => item.textContent)).toEqual(['Alpha', 'Equal']);
    expect(button.getAttribute('aria-activedescendant')).toBe('cond-list-option-1');
  });

  it('removes the popup, the list, and every listener on destroy, also while open', async() => {
    const { select, button, eventManager, popup } = setup();

    button.click();
    select.destroy();

    expect(popup()).toBeNull();
    expect(document.getElementById('cond-list')).toBeNull();
    expect(select.element.isConnected).toBe(false);
    expect(countListeners(eventManager, button)).toBe(0);
    expect(countListeners(eventManager, document as unknown as Element)).toBe(0);
  });
});
