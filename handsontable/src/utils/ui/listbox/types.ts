import type { ActiveItemModel, ListItem } from '../list/types';
import type { Popup } from '../popup/types';

/**
 * One option of a listbox.
 */
export interface ListboxOption extends ListItem {
  /**
   * The visible text. It is also the accessible name of the option.
   */
  label: string;
  /**
   * Character ranges of the label to emphasize, for the typed query. Each range is a start index
   * and an end index, the end excluded.
   */
  matches?: [number, number][];
  /**
   * An option that cannot be chosen.
   */
  disabled?: boolean;
}

/**
 * The options of a listbox.
 */
export interface ListboxOptions {
  /**
   * The id of the list element, unique in the document for one grid instance. The ids of the
   * options derive from it.
   */
  id: string;
  /**
   * The name of the list, already translated.
   */
  label: string;
  /**
   * Returns the options to draw.
   */
  getOptions(): ListboxOption[];
  /**
   * The number of options shown before the list scrolls.
   */
  visibleRows?: number;
  /**
   * Called when the user chooses an option.
   */
  onChoose(option: ListboxOption, index: number): void;
}

/**
 * A list of options: `ul role="listbox"` with `li role="option"`.
 *
 * The listbox never takes the focus. The focus stays on the element that owns the list (an input,
 * or the button of a list select), and that element names the current option through
 * `aria-activedescendant`.
 */
export interface Listbox {
  /**
   * The list element.
   */
  element: HTMLUListElement;
  /**
   * The model that tracks the current option.
   */
  model: ActiveItemModel;
  /**
   * Reconciles the DOM with the options.
   */
  render(): void;
  /**
   * Returns the id of the option's element, for `aria-activedescendant`.
   */
  getOptionId(index: number): string;
  /**
   * Removes the listeners and the element.
   */
  destroy(): void;
}

/**
 * The parts a combobox is wired from.
 */
export interface ComboboxOptions {
  /**
   * The element that keeps the focus: the editor's field, or the button of a list select.
   */
  owner: HTMLInputElement | HTMLTextAreaElement | HTMLButtonElement;
  /**
   * The list of options.
   */
  listbox: Listbox;
  /**
   * The popup that shows the list.
   */
  popup: Popup;
}

/**
 * The wiring between a combobox owner and its listbox: the combobox role, the expanded state, the
 * controlled list, and the current option. It moves no focus.
 */
export interface ComboboxConnection {
  /**
   * Writes the current state to the owner's attributes.
   */
  sync(): void;
  /**
   * Removes the attributes and the listeners.
   */
  destroy(): void;
}
