import type { HotInstance } from '../../../core/types';
import type { ControlHandle, ControlOptions, FieldOptions } from '../controls/types';
import type { PopupPlacementProfile } from '../popup/types';

/**
 * One option of a select.
 */
export interface SelectOption {
  /**
   * The value the select reports when the option is chosen. Unique among the options of one
   * select: the list variant keys its options by it.
   */
  value: string;
  /**
   * The visible text, already translated.
   */
  label: string;
  /**
   * An option that cannot be chosen.
   */
  disabled?: boolean;
  /**
   * Draws a line above the option, which starts a group of options. The list variant draws it; the
   * native variant ignores it.
   */
  separated?: boolean;
}

/**
 * The options of a select. Both variants take the same options.
 */
export interface SelectOptions extends ControlOptions, Omit<FieldOptions, 'rootDocument' | 'ariaTags' | 'hint'> {
  /**
   * The choices.
   */
  options: SelectOption[];
  /**
   * The initially chosen value.
   */
  value?: string;
}

/**
 * The options of the list variant: what `SelectOptions` holds, and what its popup needs.
 */
export interface ListSelectOptions extends SelectOptions {
  /**
   * The grid the select belongs to: its portal element is the default container of the list.
   */
  hot: HotInstance;
  /**
   * How the surface places the list against the select's button.
   */
  profile: PopupPlacementProfile;
  /**
   * The element the list's popup is appended to. Defaults to the grid's portal element.
   */
  container?: HTMLElement;
  /**
   * Class names for the list's popup element, next to the popup's own. For a surface whose list
   * has a public class name (a legacy alias), or whose own styles select the list.
   */
  popupClassName?: string;
  /**
   * The number of options shown before the list scrolls.
   */
  visibleRows?: number;
  /**
   * Called after the list closed, with or without a choice, and before `onChange` runs for a
   * choice. For a surface that has something to restore then: a menu whose grid stopped listening
   * on the press that chose an option.
   */
  onClose?(): void;
  /**
   * Called for every option the user chooses in the list, the chosen one included, after `onClose`
   * and before `onChange`. `onChange` runs only for a value that changed, as a native `select` fires
   * `change`; a surface that acts on any choice (the Filters condition select moves the focus to the
   * value input of the condition chosen again) listens here.
   */
  onChoose?(value: string): void;
}

/**
 * The handle of a select. Both variants return the same handle, so a caller can move from one to
 * the other without a change.
 *
 * The native variant is a styled `select` element, for a plain form field. The list variant is a
 * focusable `div` (the select-only combobox pattern) with a listbox popup, for a select whose list follows the
 * theme or sits in a popup.
 */
export interface SelectHandle<
  C extends HTMLSelectElement | HTMLButtonElement | HTMLDivElement = HTMLSelectElement | HTMLDivElement,
>
  extends ControlHandle<HTMLDivElement, C> {
  /**
   * The `label` element. A surface whose language can change writes the new name here.
   */
  label: HTMLLabelElement;
  /**
   * The element around the control (`ht-field__control`), see `FieldHandle#controlBox`. It holds the
   * arrow and paints the fill.
   */
  controlBox: HTMLDivElement;
  /**
   * Returns the chosen value. With no `value` in the options, it is the first enabled option's.
   */
  getValue(): string;
  /**
   * Chooses the option with the given value. A value no option holds leaves the select with no
   * value: `getValue()` returns `''`.
   */
  setValue(value: string): void;
  /**
   * Replaces the options. The current value is kept when it is still present. When it is not, the
   * first enabled option is chosen, and `onChange` does not run: the change was made from code.
   */
  setOptions(options: SelectOption[]): void;
  /**
   * Runs the callback when the user chooses another option. Setting the value from code does not
   * run it. The listener goes through the context's event manager.
   */
  onChange(callback: (value: string) => void): void;
  /**
   * Removes the listeners, the element, and, for the list variant, its popup and listbox.
   */
  destroy(): void;
}

/**
 * The handle of the native variant.
 */
export type NativeSelectHandle = SelectHandle<HTMLSelectElement>;

/**
 * The handle of the list variant.
 */
export interface ListSelectHandle extends SelectHandle<HTMLDivElement | HTMLButtonElement> {
  /**
   * Closes the list without a choice. For the surface around the select: a panel that closes
   * while the list is open closes the list in its own `onClose`.
   */
  close(): void;
  /**
   * Renames the select: the text of its `label`, and the name of its list. For a surface whose
   * language can change while it keeps its controls.
   *
   * @param {string} label The new name, translated.
   */
  setLabel(label: string): void;
}
