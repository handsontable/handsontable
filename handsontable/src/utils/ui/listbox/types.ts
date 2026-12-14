import type { ActiveItemModel, ListItem } from '../list/types';
import type { Popup } from '../popup/types';
import type { UiContext } from '../types';

/**
 * One option of a listbox. A listbox has no separator items, so `kind` is not part of it: a line
 * between two groups of options is the `separated` flag of the option below it.
 */
export interface ListboxOption extends Omit<ListItem, 'kind'> {
  /**
   * The visible text. It is also the accessible name of the option.
   */
  label: string;
  /**
   * Character ranges of the label to emphasize, for the typed query. Each range is a start index
   * and an end index, the end excluded. While `ariaTags` is on, an option with a range left after the
   * cut to the label keeps its drawn content in a `span.ht-listbox__label` hidden from assistive
   * technology, beside a visually hidden `span.ht-listbox__name` that holds the `label` as one run of
   * text, so a `label` that holds markup takes no ranges.
   */
  matches?: [number, number][];
  /**
   * An option that cannot be chosen. It can still become the current option, and says it is
   * disabled.
   */
  disabled?: boolean;
  /**
   * Draws a line above the option: it starts a group of options. The line is drawn by the
   * stylesheet on the option itself (`ht-listbox__option--separated`), so the list holds options
   * only, as the `listbox` role requires, and the count a screen reader announces is the count of
   * options. It carries no meaning of its own: a group that needs a name is not a line.
   *
   * The line makes the option 1px taller. A windowed list (`visibleRows`) counts every row at one
   * height, so use the flag in a list that draws every option.
   */
  separated?: boolean;
}

/**
 * The options of a listbox.
 */
export interface ListboxOptions extends UiContext {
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
   * The number of options shown before the list scrolls. A longer list is windowed, and every
   * drawn option carries `aria-setsize` and `aria-posinset` while `ariaTags` is on. The row height
   * is measured from the first drawn option, so a list rendered while hidden draws its first rows
   * only, until `render()` runs again with the list shown.
   *
   * A function is read on every `render()`, for an owner whose list has room for fewer rows at
   * one place than at another (an editor's list near the edge of the viewport). The owner calls
   * `render()` after the answer changed.
   */
  visibleRows?: number | (() => number | undefined);
  /**
   * Draws the content of an option, in place of the label and its `matches`. For an owner whose
   * labels are not plain text (an editor that shows its choices as HTML). It runs for a new
   * option element and again when the option object or its index changed, and it must replace the
   * element's content, never add to it. The option's text content is its accessible name. For an option
   * with `matches` (while `ariaTags` is on), the listbox then moves what was drawn into a
   * `span.ht-listbox__label` and names the option by its `label`.
   */
  renderLabel?(element: HTMLLIElement, option: ListboxOption): void;
  /**
   * Tells whether an option is the chosen one. Give it for a list whose owner holds a value apart
   * from the current option: a select, where the arrows move the current option and the chosen
   * value stays until Enter. `aria-selected` then marks the chosen option, and `data-ht-selected`
   * with it, and neither follows the current option. Without it, `aria-selected` marks the current
   * option, which fits a list under an input the user types in.
   */
  isSelected?(option: ListboxOption, index: number): boolean;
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
   * Draws the option when the list is windowed and scrolls it into view. Call it before pointing
   * the owner's `aria-activedescendant` at the option. A list rendered while hidden has no row
   * height yet; `reveal()` measures it when the list is shown by then, so it has to be called
   * after the popup opens. The current option of `model` stays drawn while the user scrolls the
   * list away from it, so the reference stays valid.
   */
  reveal(index: number): void;
  /**
   * Chooses the option: runs `onChoose` the way a click does. The owner's Enter shortcut calls it
   * with the current option. A disabled option is never chosen.
   */
  choose(index: number): void;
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
export interface ComboboxOptions extends Pick<UiContext, 'eventManager' | 'ariaTags'> {
  /**
   * The element that keeps the focus: a single-line `input` (an editor's field), or the `button`
   * of a list select. A `textarea` cannot carry the combobox role.
   */
  owner: HTMLInputElement | HTMLButtonElement;
  /**
   * The list of options.
   */
  listbox: Listbox;
  /**
   * The popup that shows the list.
   */
  popup: Popup;
  /**
   * How typing in an `input` owner filters the list, written as `aria-autocomplete`. `list` for
   * an editor that filters its options as the user types. Ignored for a `button` owner.
   */
  autocomplete?: 'list' | 'none';
  /**
   * Schedules the write of `aria-activedescendant` for a popup that opened with a current option.
   * VoiceOver reads nothing for a reference that arrives together with `aria-expanded`, so an
   * owner whose list opens on a current option passes a timer here (50 ms is what the list select
   * waits). The option is drawn and scrolled into view at once; only the reference waits. A move
   * of the current option before the timer names the new option at once. Without it the reference
   * is written with the open state.
   */
  deferActiveOption?(write: () => void): void;
}

/**
 * The wiring between a combobox owner and its listbox. While `ariaTags` is on it writes, on the
 * owner, `role="combobox"`, `aria-haspopup="listbox"`, `aria-expanded`, `aria-controls`,
 * `aria-autocomplete` for an `input` owner, and `aria-activedescendant` (only after the option is
 * drawn: `Listbox#reveal()` first). With `ariaTags` off it writes none of them. It moves no focus.
 */
export interface ComboboxConnection {
  /**
   * Writes the current state to the owner's attributes: whether the popup is open, and the current
   * option of the list. The owner calls it after it opened or closed the popup, and after it moved
   * the current option. The current option is drawn and scrolled into view when it changed since
   * the last call, or when the popup opened since then, and not otherwise: the user may have
   * scrolled the list meanwhile. That holds with `ariaTags` off too, where nothing else is done.
   */
  sync(): void;
  /**
   * Removes the attributes and the listeners.
   */
  destroy(): void;
}
