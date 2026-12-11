import EventManager from '../../../../eventManager';
import { createCombobox } from '../combobox';
import { createListbox } from '../listbox';
import type { Popup } from '../../popup/types';

/**
 * Builds a combobox over a listbox of three options and a popup stub the test opens and closes.
 *
 * @param {object} [options] The combobox options to override.
 * @param {HTMLInputElement|HTMLButtonElement} [options.owner] The owner element.
 * @param {boolean} [options.ariaTags] The grid's `ariaTags`.
 * @param {'list'|'none'} [options.autocomplete] The `aria-autocomplete` value.
 * @param {Function} [options.deferActiveOption] The owner's timer for the reference of a list that just opened.
 * @returns {object} The connection and its parts.
 */
function comboboxOf({
  owner = document.createElement('input'), ariaTags = true, autocomplete = 'list', deferActiveOption,
}: {
  owner?: HTMLInputElement | HTMLButtonElement, ariaTags?: boolean, autocomplete?: 'list' | 'none',
  deferActiveOption?: (write: () => void) => void,
} = {}) {
  const eventManager = new EventManager({});
  const state = { isOpen: false };
  const listbox = createListbox({
    rootDocument: document,
    eventManager,
    ariaTags,
    id: 'ht-1-list',
    label: 'Choices',
    getOptions: () => ['Red', 'Green', 'Blue'].map(label => ({ key: label, label })),
    onChoose: () => {},
  });
  const popup = { isOpened: () => state.isOpen } as Popup;
  const connection = createCombobox({
    owner, listbox, popup, eventManager, ariaTags, autocomplete, deferActiveOption,
  });

  document.body.append(owner, listbox.element);
  listbox.render();

  return { connection, listbox, owner, state };
}

const attributesOf = (element: Element) => Object.fromEntries(
  Array.from(element.attributes).map(({ name, value }) => [name, value])
);

describe('createCombobox', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('writes nothing on the owner before the first sync', () => {
    const { owner } = comboboxOf();

    expect(attributesOf(owner)).toEqual({});
  });

  it('marks an input owner as a collapsed combobox that filters a list while the popup is closed', () => {
    const { connection, owner } = comboboxOf();

    connection.sync();

    expect(attributesOf(owner)).toEqual({
      role: 'combobox',
      'aria-haspopup': 'listbox',
      'aria-expanded': 'false',
      'aria-autocomplete': 'list',
    });
  });

  it('points the owner at the list, and at no option, while the open list has no current option', () => {
    const { connection, owner, state } = comboboxOf();

    state.isOpen = true;
    connection.sync();

    expect(owner.getAttribute('aria-expanded')).toBe('true');
    expect(owner.getAttribute('aria-controls')).toBe('ht-1-list');
    expect(owner.hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('names the current option of the open list, and an element with that id exists', () => {
    const { connection, listbox, owner, state } = comboboxOf();

    state.isOpen = true;
    listbox.model.setActive(1);
    connection.sync();

    const id = owner.getAttribute('aria-activedescendant');

    expect(id).toBe('ht-1-list-option-1');
    expect(document.getElementById(id!)?.textContent).toBe('Green');
  });

  it('removes the reference when the list highlights nothing again', () => {
    const { connection, listbox, owner, state } = comboboxOf();

    state.isOpen = true;
    listbox.model.setActive(1);
    connection.sync();
    listbox.model.clear();
    connection.sync();

    expect(owner.hasAttribute('aria-activedescendant')).toBe(false);
    expect(owner.getAttribute('aria-controls')).toBe('ht-1-list');
  });

  it('removes both references when the popup closes, and keeps the current option of the list', () => {
    const { connection, listbox, owner, state } = comboboxOf();

    state.isOpen = true;
    listbox.model.setActive(2);
    connection.sync();
    state.isOpen = false;
    connection.sync();

    expect(owner.getAttribute('aria-expanded')).toBe('false');
    expect(owner.hasAttribute('aria-controls')).toBe(false);
    expect(owner.hasAttribute('aria-activedescendant')).toBe(false);
    expect(listbox.model.getActive()).toBe(2);
  });

  it('scrolls an option into view when it becomes the current one, and not again while it stays', () => {
    const { connection, listbox, state } = comboboxOf();
    const reveal = jest.spyOn(listbox, 'reveal');

    state.isOpen = true;
    listbox.model.setActive(1);
    connection.sync();
    connection.sync();

    expect(reveal).toHaveBeenCalledTimes(1);
    expect(reveal).toHaveBeenCalledWith(1);

    listbox.model.setActive(2);
    connection.sync();

    expect(reveal).toHaveBeenCalledTimes(2);
    expect(reveal).toHaveBeenLastCalledWith(2);
  });

  it('scrolls the current option into view again after the popup was closed and opened', () => {
    const { connection, listbox, state } = comboboxOf();
    const reveal = jest.spyOn(listbox, 'reveal');

    state.isOpen = true;
    listbox.model.setActive(1);
    connection.sync();
    state.isOpen = false;
    connection.sync();
    state.isOpen = true;
    connection.sync();

    expect(reveal).toHaveBeenCalledTimes(2);
  });

  it('writes no `aria-autocomplete` on a button owner', () => {
    const { connection, owner } = comboboxOf({ owner: document.createElement('button') });

    connection.sync();

    expect(owner.hasAttribute('aria-autocomplete')).toBe(false);
    expect(owner.getAttribute('role')).toBe('combobox');
  });

  it('writes no role and no ARIA state with `ariaTags` off, open or closed', () => {
    const { connection, listbox, owner, state } = comboboxOf({ ariaTags: false });

    connection.sync();
    state.isOpen = true;
    listbox.model.setActive(0);
    connection.sync();

    expect(attributesOf(owner)).toEqual({});
  });

  it('scrolls the current option into view with `ariaTags` off too', () => {
    const { connection, listbox, owner, state } = comboboxOf({ ariaTags: false });
    const reveal = jest.spyOn(listbox, 'reveal');

    state.isOpen = true;
    listbox.model.setActive(2);
    connection.sync();
    connection.sync();

    expect(reveal).toHaveBeenCalledTimes(1);
    expect(reveal).toHaveBeenCalledWith(2);
    expect(attributesOf(owner)).toEqual({});
  });

  describe('with a deferred reference', () => {
    /**
     * Builds a combobox whose owner keeps the deferred writes for the test to run.
     *
     * @returns {object} The combobox parts and the pending writes.
     */
    function deferredComboboxOf() {
      const writes: Array<() => void> = [];

      return { ...comboboxOf({ deferActiveOption: write => writes.push(write) }), writes };
    }

    it('shows the current option of a list that just opened at once, and names it when the owner says', () => {
      const { connection, listbox, owner, state, writes } = deferredComboboxOf();
      const reveal = jest.spyOn(listbox, 'reveal');

      state.isOpen = true;
      listbox.model.setActive(1);
      connection.sync();

      expect(reveal).toHaveBeenCalledWith(1);
      expect(owner.getAttribute('aria-expanded')).toBe('true');
      expect(owner.hasAttribute('aria-activedescendant')).toBe(false);

      writes.forEach(write => write());

      expect(owner.getAttribute('aria-activedescendant')).toBe(listbox.getOptionId(1));
    });

    it('keeps waiting through a sync that changed nothing', () => {
      const { connection, listbox, owner, state, writes } = deferredComboboxOf();

      state.isOpen = true;
      listbox.model.setActive(1);
      connection.sync();
      connection.sync();

      expect(owner.hasAttribute('aria-activedescendant')).toBe(false);
      expect(writes).toHaveLength(1);
    });

    it('names an option the user moved to before the wait ended at once, and the late write changes nothing', () => {
      const { connection, listbox, owner, state, writes } = deferredComboboxOf();

      state.isOpen = true;
      listbox.model.setActive(1);
      connection.sync();
      listbox.model.setActive(2);
      connection.sync();

      expect(owner.getAttribute('aria-activedescendant')).toBe(listbox.getOptionId(2));

      listbox.model.setActive(0);
      connection.sync();
      writes.forEach(write => write());

      expect(owner.getAttribute('aria-activedescendant')).toBe(listbox.getOptionId(0));
    });

    it('writes nothing late for a popup that closed, or a list that lost its current option', () => {
      const closed = deferredComboboxOf();

      closed.state.isOpen = true;
      closed.listbox.model.setActive(1);
      closed.connection.sync();
      closed.state.isOpen = false;
      closed.connection.sync();
      closed.writes.forEach(write => write());

      expect(closed.owner.hasAttribute('aria-activedescendant')).toBe(false);

      const cleared = deferredComboboxOf();

      cleared.state.isOpen = true;
      cleared.listbox.model.setActive(1);
      cleared.connection.sync();
      cleared.listbox.model.clear();
      cleared.connection.sync();
      cleared.writes.forEach(write => write());

      expect(cleared.owner.hasAttribute('aria-activedescendant')).toBe(false);
    });

    it('lets only the wait of the latest open write, when the list closed and opened again within the delay', () => {
      const { connection, listbox, owner, state, writes } = deferredComboboxOf();

      state.isOpen = true;
      listbox.model.setActive(1);
      connection.sync();
      state.isOpen = false;
      connection.sync();
      state.isOpen = true;
      connection.sync();

      expect(writes).toHaveLength(2);
      expect(owner.hasAttribute('aria-activedescendant')).toBe(false);

      // The wait of the first open ends first. It belongs to a list that closed, so it writes nothing.
      writes[0]();

      expect(owner.hasAttribute('aria-activedescendant')).toBe(false);

      writes[1]();

      expect(owner.getAttribute('aria-activedescendant')).toBe(listbox.getOptionId(1));
    });

    it('names a move in a list that was already open at once', () => {
      const { connection, listbox, owner, state, writes } = deferredComboboxOf();

      state.isOpen = true;
      connection.sync();
      listbox.model.setActive(2);
      connection.sync();

      expect(owner.getAttribute('aria-activedescendant')).toBe(listbox.getOptionId(2));
      expect(writes).toHaveLength(0);
    });

    it('never asks the owner to wait with `ariaTags` off', () => {
      const writes: Array<() => void> = [];
      const { connection, listbox, state } = comboboxOf({
        ariaTags: false, deferActiveOption: write => writes.push(write),
      });

      state.isOpen = true;
      listbox.model.setActive(1);
      connection.sync();

      expect(writes).toHaveLength(0);
    });
  });

  it('removes what it wrote on destroy, and leaves the owner\'s other attributes', () => {
    const { connection, listbox, owner, state } = comboboxOf();

    owner.setAttribute('aria-label', 'A, row 1');
    owner.setAttribute('type', 'text');
    state.isOpen = true;
    listbox.model.setActive(0);
    connection.sync();
    connection.destroy();

    expect(attributesOf(owner)).toEqual({ 'aria-label': 'A, row 1', type: 'text' });
  });
});
