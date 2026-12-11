import type { ComboboxConnection, ComboboxOptions } from './types';

/**
 * The attributes the connection writes on the owner, and removes again.
 */
const OWNER_ATTRIBUTES = [
  'role', 'aria-haspopup', 'aria-expanded', 'aria-controls', 'aria-autocomplete', 'aria-activedescendant',
];

/**
 * Wires a combobox owner (an editor's single-line `input`, or a `button`) to its listbox. The
 * connection writes attributes on the owner, only while `ariaTags` is on, and keeps the current
 * option of the open list in view, with `ariaTags` on or off: it adds no listener, moves no focus,
 * and opens nothing. The owner opens and closes the popup, moves the
 * current option of the list, and calls `sync()` after each.
 *
 * While the popup is open the owner controls the list (`aria-controls`) and names its current
 * option (`aria-activedescendant`). The option is drawn before it is named, so the reference never
 * points at an element that is not in the document. While the popup is closed both are removed: a
 * list that is not shown is not there for a reader to move to.
 *
 * @param {ComboboxOptions} options The parts to wire.
 * @returns {ComboboxConnection}
 */
export function createCombobox(options: ComboboxOptions): ComboboxConnection {
  const { owner, listbox, popup, ariaTags, autocomplete, deferActiveOption } = options;
  // The option the list last showed for the owner, or `-1`. An option is scrolled into view when
  // it becomes the current one, and not again while it stays: the user may scroll the list away.
  let shownOption = -1;
  let wasOpen = false;
  // The option whose reference waits for the owner's timer, or `-1`, and the wait it belongs to.
  let deferredOption = -1;
  let deferral = 0;

  /**
   * Draws the current option of the open list and scrolls it into view, when it became the current
   * one or the popup opened since the last call.
   *
   * @returns {number} The index of the current option, `-1` for none.
   */
  const revealActiveOption = (): number => {
    const active = listbox.model.getActive();

    if (active === -1) {
      shownOption = -1;
    } else if (active !== shownOption || !wasOpen) {
      listbox.reveal(active);
      shownOption = active;
    }

    return active;
  };

  /**
   * Hands the write of the reference to the owner's timer, for a popup that just opened.
   *
   * @param {number} active The index of the current option.
   */
  const deferReference = (active: number) => {
    deferral += 1;

    const current = deferral;

    deferredOption = active;
    owner.removeAttribute('aria-activedescendant');
    deferActiveOption?.(() => {
      if (current !== deferral || deferredOption === -1) {
        return;
      }

      deferredOption = -1;

      if (popup.isOpened() && listbox.model.getActive() === active) {
        owner.setAttribute('aria-activedescendant', listbox.getOptionId(active));
      }
    });
  };

  /**
   * Names the current option of the open list on the owner, or removes the reference.
   *
   * @param {number} active The index of the current option, `-1` for none.
   */
  const writeReference = (active: number) => {
    if (active === -1) {
      deferredOption = -1;
      owner.removeAttribute('aria-activedescendant');
    } else if (deferActiveOption && !wasOpen) {
      deferReference(active);
    } else if (active !== deferredOption) {
      // A move of the current option names it at once, and ends a wait for another option.
      deferredOption = -1;
      owner.setAttribute('aria-activedescendant', listbox.getOptionId(active));
    }
  };

  const sync = () => {
    const isOpen = popup.isOpened();
    const active = isOpen ? revealActiveOption() : -1;

    if (!isOpen) {
      shownOption = -1;
      deferredOption = -1;
    }

    if (ariaTags) {
      owner.setAttribute('role', 'combobox');
      owner.setAttribute('aria-haspopup', 'listbox');
      owner.setAttribute('aria-expanded', String(isOpen));

      if (autocomplete !== undefined && owner.tagName === 'INPUT') {
        owner.setAttribute('aria-autocomplete', autocomplete);
      }

      if (isOpen) {
        owner.setAttribute('aria-controls', listbox.element.id);
        writeReference(active);
      } else {
        owner.removeAttribute('aria-controls');
        owner.removeAttribute('aria-activedescendant');
      }
    }

    wasOpen = isOpen;
  };

  return {
    sync,
    destroy: () => {
      if (ariaTags) {
        OWNER_ATTRIBUTES.forEach(name => owner.removeAttribute(name));
      }
    },
  };
}
