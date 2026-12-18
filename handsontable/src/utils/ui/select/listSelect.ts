import { createField } from '../controls/field';
import { createControlIcon, FOCUSABLE_DISABLED_ATTRIBUTE, joinClassNames } from '../controls/state';
import { getComposedEventTargetEl, getParentWindow } from '../../../helpers/dom/element';
import { createTypeahead } from '../list/typeahead';
import { createListbox } from '../listbox/listbox';
import { createPopupFollower } from '../popup/follower';
import { createPopup } from '../popup/popup';
import type { ListSelectHandle, ListSelectOptions, SelectOption } from './types';

const BLOCK = 'ht-select';
const OPEN_ATTRIBUTE = 'data-ht-open';
// How long after the list opened the button names the current option, in milliseconds: long enough
// for the expanded state to reach the accessibility tree first, short enough to go unnoticed. At 50 ms VoiceOver read
// no option on the first open of a page, in WebKit and Chromium; at 150 ms it read the option on every open.
const ACTIVE_OPTION_DELAY = 150;
// The keys that only change what another key means. They travel on: the grid tracks them.
const MODIFIER_KEYS = ['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock'];

/**
 * Creates the list variant of the select: a focusable `div` that shows the chosen option's label (the
 * select-only combobox pattern), and a listbox in a popup. It is no `button`: VoiceOver with WebKit read a
 * `button` with the combobox role as ", N" (the character under a caret it placed in the value) in front of
 * its name, while a `div` with the role reads "None, Filter by condition, combo box" in WebKit and Chromium. It takes the options of the native variant plus what the popup needs, and
 * returns the same handle, so a caller moves from one variant to the other without a change.
 *
 * The focus stays on the button. The list never takes it: the button names the current option
 * through `aria-activedescendant`, and the popup has no focus layer.
 *
 * The button answers its own keys, as a native `select` does, with one `keydown` listener:
 * - closed: Enter, Space, ArrowDown, ArrowUp, Home, and End open the list;
 * - open: the arrows, Home, End, Page Up, and Page Down move the current option, a character
 *   moves to the next option that starts with what was typed, Enter, Space, and Alt+ArrowUp choose
 *   the current option, and Escape and Tab close the list without a choice.
 *
 * No key of an open list reaches the grid's shortcut manager, which listens on the document
 * element: an arrow moves the list, not the grid's selection, and Escape closes the list, not the
 * panel around the select. That is the one place the layer handles a key outside the
 * shortcut manager, and it covers a control's own keys only, the ones a native control would
 * handle by itself, whether or not the grid listens.
 *
 * While `ariaTags` is on, the button is `role="combobox"` with `aria-haspopup="listbox"`,
 * `aria-expanded`, and `aria-controls`; in the list, `aria-selected` marks the chosen option, not
 * the current one. The name comes from the field's label through `aria-labelledby`, because a `label` element
 * names no `div`. The disabled state is the focusable-disabled model of the
 * controls (`data-ht-disabled`, mirrored in `aria-disabled`), with the element taken out of the Tab order.
 *
 * @param {ListSelectOptions} options The options.
 * @returns {ListSelectHandle}
 */
export function createListSelect(options: ListSelectOptions): ListSelectHandle {
  const {
    rootDocument, eventManager, ariaTags, hot, id, label, hideLabel, className, popupClassName, profile, container,
    visibleRows, onClose,
    disabled = false,
  } = options;
  // With `ariaTags` off no role is written, so the control stays a native `button`, which a `label` element names
  // and which keeps a button's semantics. With it on, a `div` with the combobox role (see above).
  const button: HTMLDivElement | HTMLButtonElement = rootDocument.createElement(ariaTags ? 'div' : 'button');
  const valueElement = rootDocument.createElement('span');
  const listeners: ((value: string) => void)[] = [];
  const removeListeners: (() => void)[] = [];
  const removeOpenListeners: (() => void)[] = [];
  const listId = `${id}-list`;
  let items: SelectOption[] = options.options;
  let chosen = -1;
  let isOpen = false;

  /**
   * Finds the first option that can be chosen.
   *
   * @returns {number} Its index, or `-1`.
   */
  const firstEnabled = () => items.findIndex(item => item.disabled !== true);

  /**
   * Makes an option the chosen one and shows its label on the button.
   *
   * @param {number} index The index of the option, or `-1` for no value.
   */
  const setChosen = (index: number) => {
    chosen = index;
    valueElement.textContent = index === -1 ? '' : items[index].label;
  };

  /**
   * Writes an ARIA attribute on the button while `ariaTags` is on, or removes it.
   *
   * @param {string} name The attribute.
   * @param {string|null} value Its value, or `null` to remove it.
   */
  const setAria = (name: string, value: string | null) => {
    if (!ariaTags || value === null) {
      button.removeAttribute(name);
    } else {
      button.setAttribute(name, value);
    }
  };

  /**
   * Turns the select off or on: the state in `data-ht-disabled` (and `aria-disabled`), and out of the Tab order
   * while off, as a disabled native control is. With `ariaTags` off the control is a native `button` and no ARIA
   * state is written, so the native `disabled` property carries the state to assistive technology there.
   *
   * @param {boolean} state Whether the select is disabled.
   */
  const setDisabled = (state: boolean) => {
    button.toggleAttribute(FOCUSABLE_DISABLED_ATTRIBUTE, state);
    setAria('aria-disabled', state ? 'true' : null);
    button.tabIndex = state ? -1 : 0;

    if (!ariaTags) {
      (button as HTMLButtonElement).disabled = state;
    }
  };

  /**
   * Tells whether the select is disabled.
   *
   * @returns {boolean}
   */
  const isDisabled = () => button.hasAttribute(FOCUSABLE_DISABLED_ATTRIBUTE);

  const listbox = createListbox({
    rootDocument,
    eventManager,
    ariaTags,
    iconHost: options.iconHost,
    id: listId,
    label,
    visibleRows,
    getOptions: () => items.map(item => ({
      key: item.value,
      label: item.label,
      disabled: item.disabled,
      separated: item.separated,
    })),
    isSelected: (option, index) => index === chosen,
    // eslint-disable-next-line no-use-before-define
    onChoose: (option, index) => choose(index),
  });

  const popup = createPopup({
    rootDocument,
    eventManager,
    ariaTags,
    iconHost: options.iconHost,
    hot,
    id: `${id}-popup`,
    className: popupClassName,
    content: listbox.element,
    getAnchor: () => button,
    profile,
    container,
  });

  // Where the list sits from the button, read after each placement: the list's top-left corner less
  // the button's, in the viewport.
  let offsetFromButton: { top: number; left: number } | null = null;

  /**
   * Remembers where the placed list sits from the button.
   */
  const rememberOffset = () => {
    const list = popup.element.getBoundingClientRect();
    const anchor = button.getBoundingClientRect();

    offsetFromButton = { top: list.top - anchor.top, left: list.left - anchor.left };
  };

  /**
   * Moves the open list by the distance the button moved from it. The list keeps the place its
   * profile gave it at the open (a clamp to the viewport included) and is not placed again, as a
   * menu that follows its anchor is not: placing again would move a list the profile had lifted.
   */
  const followButton = () => {
    if (!isOpen || !offsetFromButton) {
      return;
    }

    const { style } = popup.element;
    const list = popup.element.getBoundingClientRect();
    const anchor = button.getBoundingClientRect();
    const moveTop = anchor.top + offsetFromButton.top - list.top;
    const moveLeft = anchor.left + offsetFromButton.left - list.left;

    if (moveTop !== 0 && style.top !== '') {
      style.top = `${Number.parseFloat(style.top) + moveTop}px`;
    }

    if (moveLeft !== 0 && style.left !== '') {
      style.left = `${Number.parseFloat(style.left) + moveLeft}px`;
    } else if (moveLeft !== 0 && style.right !== '') {
      style.right = `${Number.parseFloat(style.right) - moveLeft}px`;
    }
  };

  // The list stays at the button while something around them scrolls (the panel the select sits
  // in, a container of the grid, the page of a frame), and when a reflow of the page moves the
  // button with no scroll (content added above the grid, a sidebar that opens). The button itself
  // is watched, not the grid: a surface that moves the button (a menu that follows its anchor) has
  // moved it by the time the button's own box reports the move. On a scroll that surface added its
  // listener before the list opened, so it runs first. The list's own scroll moves nothing.
  const follower = createPopupFollower({
    hot,
    eventManager,
    frames: 'ancestors',
    scrollInsideGrid: 'report',
    onAnchorMove: {
      anchor: () => button,
      onMove: followButton,
    },
    onScroll: (event: Event) => {
      if (event.target !== listbox.element) {
        followButton();
      }
    },
  });

  const typeahead = createTypeahead({
    getCount: () => items.length,
    getLabel: index => items[index].label,
    isReachable: () => true,
  });

  /**
   * Shows the current option and names it on the button. The option is drawn before the button
   * names it, so `aria-activedescendant` never points at an element that is not in the DOM.
   */
  const syncActive = () => {
    const active = listbox.model.getActive();

    if (!isOpen || active === -1) {
      setAria('aria-activedescendant', null);

      return;
    }

    listbox.reveal(active);
    setAria('aria-activedescendant', listbox.getOptionId(active));
  };

  /**
   * Shows the current option at once and names it on the button a moment after the list opened.
   * VoiceOver reads a change of `aria-activedescendant` on an expanded combobox, and reads nothing
   * when the reference arrives together with `aria-expanded`: the list then opened in silence, and
   * the first option was heard only after an arrow key. A key pressed before the delay ends names
   * its own option at once; the delayed write then repeats that value.
   */
  const announceActiveAfterOpen = () => {
    const active = listbox.model.getActive();

    if (active !== -1) {
      listbox.reveal(active);
    }

    // The reference only, with no second `reveal()`: the user may have scrolled the list with the
    // wheel meanwhile, and the listbox keeps the current option drawn wherever the list stands.
    hot._registerTimeout(() => {
      const current = listbox.model.getActive();

      if (isOpen && current !== -1) {
        setAria('aria-activedescendant', listbox.getOptionId(current));
      }
    }, ACTIVE_OPTION_DELAY);
  };

  /**
   * Moves the current option and follows it.
   *
   * @param {function(): unknown} move The move on the listbox's model.
   */
  const moveActive = (move: () => unknown) => {
    move();
    syncActive();
  };

  /**
   * Closes the list. The value does not change.
   */
  const close = () => {
    if (!isOpen) {
      return;
    }

    isOpen = false;
    removeOpenListeners.splice(0).forEach(remove => remove());
    follower.stop();
    typeahead.reset();
    // The next open starts from the chosen option, also when the options changed meanwhile.
    listbox.model.clear();
    popup.close();
    button.removeAttribute(OPEN_ATTRIBUTE);
    setAria('aria-expanded', 'false');
    setAria('aria-activedescendant', null); onClose?.();
  };

  /**
   * Closes the list on a press outside the button and the list. A press that moves the focus
   * closes it through the button's `blur` already; this is for a press that does not (the grid
   * keeps the focus where it is on a press on a cell).
   *
   * @param {Event} event The press.
   */
  const onOutsidePress = (event: Event) => {
    const target = getComposedEventTargetEl(event);

    // The label belongs to the select: its press moves the focus to the button.
    const isInside = button.contains(target) || popup.element.contains(target) || field.label.contains(target);

    if (target && !isInside) {
      close();
    }
  };

  /**
   * Opens the list with the chosen option as the current one, or the first enabled one.
   */
  const open = () => {
    // Nothing to show for a select with no options.
    if (isOpen || isDisabled() || items.length === 0) {
      return;
    }

    isOpen = true;
    button.setAttribute(OPEN_ATTRIBUTE, '');
    setAria('aria-expanded', 'true');
    popup.open();
    // After the popup is shown: a hidden list cannot measure its rows.
    listbox.render();
    listbox.model.setActive(chosen === -1 ? firstEnabled() : chosen);
    popup.updatePosition();
    rememberOffset();
    announceActiveAfterOpen();
    follower.start();

    let frame: Window | null = hot.rootWindow;

    // Every document up the frame chain: a press in the parent page of an iframe is outside too.
    while (frame) {
      removeOpenListeners.push(
        eventManager.addEventListener(frame.document, 'mousedown', onOutsidePress),
        eventManager.addEventListener(frame.document, 'touchstart', onOutsidePress)
      );
      frame = getParentWindow(frame);
    }
  };

  /**
   * Takes the option the user chose in the list: the list closes, `onChoose` hears about every
   * choice, and the listeners about a value that changed.
   *
   * @param {number} index The index of the option.
   */
  function choose(index: number): void {
    // The listbox chooses no disabled option, so every index that arrives here can be chosen.
    const item = items[index];

    const hasChanged = index !== chosen;

    setChosen(index);
    close();
    options.onChoose?.(item.value);

    if (hasChanged) {
      listeners.forEach(listener => listener(item.value));
    }
  }

  /**
   * The keys of an open list, by `KeyboardEvent#key`.
   */
  const openKeys: Record<string, () => void> = {
    ArrowDown: () => moveActive(() => listbox.model.toNext()),
    ArrowUp: () => moveActive(() => listbox.model.toPrevious()),
    Home: () => moveActive(() => listbox.model.toFirst()),
    End: () => moveActive(() => listbox.model.toLast()),
    PageDown: () => moveActive(() => listbox.model.toNextPage()),
    PageUp: () => moveActive(() => listbox.model.toPreviousPage()),
    Escape: close,
  };
  const closedKeys = ['Enter', ' ', 'ArrowDown', 'ArrowUp', 'Home', 'End'];

  /**
   * Moves the current option of an open list to the next one that starts with the typed text.
   *
   * @param {string} character The typed character.
   */
  const searchFor = (character: string) => {
    const match = typeahead.search(character, Math.max(listbox.model.getActive(), 0));

    if (match !== -1) {
      moveActive(() => listbox.model.setActive(match));
    }
  };

  /**
   * Tells whether a key press types a character. A character with Ctrl or Meta is a shortcut of
   * something else, unless AltGr made it (Ctrl+Alt on Windows): AltGr and Option are how many
   * layouts reach a letter. A key the input method is still composing is not typed yet.
   *
   * @param {KeyboardEvent} event The key press.
   * @returns {boolean}
   */
  const isCharacterKey = (event: KeyboardEvent) => {
    // A key event built by hand (a test helper, an old library) may be a plain `Event` with the
    // key fields copied on, and no `getModifierState()`.
    const isAltGraph = event.getModifierState?.('AltGraph') === true || (event.ctrlKey && event.altKey);
    const isChord = (event.ctrlKey || event.metaKey) && !isAltGraph;

    return typeof event.key === 'string' && event.key.length === 1 && event.key !== ' ' &&
      !event.isComposing && !isChord;
  };

  /**
   * Answers a key of the open list.
   *
   * @param {KeyboardEvent} event The key press.
   * @returns {boolean} Whether the key did something, so the browser's default must not run.
   */
  const onOpenKey = (event: KeyboardEvent): boolean => {
    const { key } = event;
    const isChoice = key === 'Enter' || key === ' ' || (key === 'ArrowUp' && event.altKey);

    if (isChoice) {
      // A held key repeats: the first press chose, the repeats must not open the list again.
      if (!event.repeat) {
        listbox.choose(listbox.model.getActive());
      }
    } else if (openKeys[key]) {
      openKeys[key]();
    } else if (isCharacterKey(event)) {
      searchFor(key);
    } else {
      return false;
    }

    return true;
  };

  /**
   * Answers a key on the button.
   *
   * While the list is open, every key but Tab and a bare modifier stops at the button, whether or
   * not the select does something with it: the keyboard is the list's, as it is a native select's.
   * Left to travel on, Delete would clear the grid's selected cells and a letter the select has no
   * use for would open a cell editor under the list. Only a key the select acted on loses its
   * default, so a browser shortcut still works.
   *
   * While it is closed, the select takes the keys that open it, and stops a typed character for
   * the same reason: the button has the focus, so a letter is not meant for a cell.
   *
   * @param {KeyboardEvent} event The key press.
   */
  const onKeyDown = (event: KeyboardEvent) => {
    const { key } = event;
    let isStopped = true;
    let isHandled = false;

    if (MODIFIER_KEYS.includes(key)) {
      isStopped = false;
    } else if (isOpen && key === 'Tab') {
      // The focus moves on as it would with no list.
      close();
      isStopped = false;
    } else if (isOpen) {
      isHandled = onOpenKey(event);
    } else if (closedKeys.includes(key)) {
      isHandled = true;

      if (!event.repeat) {
        open();
      }
    } else {
      isStopped = isCharacterKey(event);
    }

    if (isHandled) {
      event.preventDefault();
    }

    if (isStopped) {
      event.stopPropagation();
    }
  };

  if (!ariaTags) {
    (button as HTMLButtonElement).type = 'button';
  }

  button.className = joinClassNames(`${BLOCK} ${BLOCK}--list`, className);
  valueElement.className = `${BLOCK}__value`;
  button.appendChild(valueElement);
  button.appendChild(createControlIcon(options, 'selectArrow', { className: `${BLOCK}__icon` }));

  const field = createField(button, { rootDocument, ariaTags, id, label, hideLabel });

  // A `label` element names no `div`: the name is the label's text through `aria-labelledby`. With `ariaTags` off the
  // element has no role, and a name on an element with no role is not allowed, so it gets none.
  field.label.id = `${id}-label`;

  setAria('role', 'combobox');
  setAria('aria-labelledby', field.label.id);
  setAria('aria-haspopup', 'listbox');
  setAria('aria-expanded', 'false');
  setAria('aria-controls', listId);

  setChosen(options.value === undefined ? firstEnabled() : items.findIndex(item => item.value === options.value));
  setDisabled(disabled);

  removeListeners.push(
    eventManager.addEventListener(button, 'keydown', event => onKeyDown(event as KeyboardEvent)),
    // Space activates a button on the key's release, in every engine but not in the same way, so
    // the release is taken away: the keys above are the only way a key opens or chooses.
    eventManager.addEventListener(button, 'keyup', (event: Event) => {
      if ((event as KeyboardEvent).key === ' ') {
        event.preventDefault();
      }
    }),
    // The button owns the focus on a press. Not every browser focuses a button that is pressed
    // (Safari does not, and takes the focus away from one that had it): the list then opened with
    // the focus on the document body, where no key reaches the button, and a press on the open
    // button closed the list through `blur` and opened it again through the click.
    eventManager.addEventListener(button, 'mousedown', (event: Event) => {
      event.preventDefault();

      if (!isDisabled()) {
        button.focus();
      }
    }),
    // A pointer, and a screen reader's activation, which arrives as a click with no press.
    eventManager.addEventListener(button, 'click', () => {
      if (isDisabled()) {
        return;
      }

      button.focus();

      if (isOpen) {
        close();
      } else {
        open();
      }
    }),
    // A press on the label, or on the popup around the list (a surface may give it a padding), must
    // not take the focus off the button: the list would close through `blur` before the press is
    // judged, and the label's click would then find it closed. The listbox does the same for its
    // options.
    eventManager.addEventListener(field.label, 'mousedown', (event: Event) => event.preventDefault()),
    eventManager.addEventListener(popup.element, 'mousedown', (event: Event) => event.preventDefault()),
    // A click on the label gives the select the focus, as it does for a native one. Left to the
    // browser, it is forwarded to the button as a click, which would toggle the list.
    eventManager.addEventListener(field.label, 'click', (event: Event) => {
      event.preventDefault();

      if (!isDisabled()) {
        button.focus();
      }
    }),
    // The focus left: by Tab, or by a press elsewhere.
    eventManager.addEventListener(button, 'blur', close)
  );

  return {
    element: field.element,
    control: button,
    label: field.label,
    controlBox: field.controlBox,
    setDisabled: (state) => {
      if (state) {
        close();
      }

      setDisabled(state);
    },
    focus: () => button.focus(),
    setLabel: (next) => {
      field.label.textContent = next;
      // The list carries the name as its own `aria-label`: it sits in a popup, away from the label.
      listbox.element.setAttribute('aria-label', next);
    },
    getValue: () => (chosen === -1 ? '' : items[chosen].value),
    setValue: (next) => {
      setChosen(items.findIndex(item => item.value === next));

      if (isOpen) {
        listbox.render();
      }
    },
    setOptions: (next) => {
      const previous = chosen === -1 ? null : items[chosen].value;
      const kept = next.findIndex(item => item.value === previous);

      close();
      items = next;
      setChosen(kept === -1 ? firstEnabled() : kept);
    },
    onChange: (callback) => {
      listeners.push(callback);
    },
    close,
    destroy: () => {
      close();
      removeListeners.splice(0).forEach(remove => remove());
      listeners.length = 0;
      popup.destroy();
      listbox.destroy();
      field.element.remove();
    },
  };
}
