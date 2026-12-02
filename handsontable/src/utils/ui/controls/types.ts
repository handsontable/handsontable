import type EventManager from '../../../eventManager';
import type { ButtonType } from '../../../helpers/uiButton';
import type { IconHost } from '../../../themes/engine/icons';
import type { IconKey } from '../../../themes/types';

/**
 * The options every control factory accepts.
 */
export interface ControlOptions {
  /**
   * The document to build the nodes in (`hot.rootDocument`).
   */
  rootDocument: Document;
  /**
   * Extra class names for the control element. Used for legacy names only.
   */
  className?: string;
  /**
   * The initial disabled state.
   */
  disabled?: boolean;
  /**
   * The Handsontable instance whose theme draws the control's icons. Without it an icon is the
   * theme's plain glyph, which ignores a custom icon mapping.
   */
  iconHost?: IconHost;
}

/**
 * What every control factory returns.
 */
export interface ControlHandle<E extends HTMLElement, C extends HTMLElement = E> {
  /**
   * The element to insert into the DOM. For a labeled control this is the wrapper.
   */
  element: E;
  /**
   * The native control: the element that takes the focus and fires the events.
   */
  control: C;
  /**
   * Enables or disables the control.
   */
  setDisabled(disabled: boolean): void;
}

/**
 * The options of a button. One control covers a text button, an icon button, and a button with both.
 */
export interface ButtonOptions extends ControlOptions {
  /**
   * The button's text, already translated. Always required: it is the visible text, or the
   * accessible name of an icon-only button.
   */
  label: string;
  /**
   * The visual weight. Any other value falls back to `secondary`.
   */
  variant?: ButtonType;
  /**
   * An icon from the theme's icon set.
   */
  icon?: IconKey;
  /**
   * Where the icon sits next to the text, in logical terms. Defaults to `start`.
   */
  iconPosition?: 'start' | 'end';
  /**
   * Show the icon alone. The label is not rendered; it becomes the accessible name.
   */
  iconOnly?: boolean;
  /**
   * Mirror the icon in right-to-left layouts (arrows, chevrons).
   */
  flipInRtl?: boolean;
  /**
   * Keep the button in the Tab order while it is disabled. The button then says it is disabled
   * through `aria-disabled` and does not use the native `disabled` attribute.
   */
  keepFocusable?: boolean;
}

/**
 * The handle of a button.
 */
export interface ButtonHandle extends ControlHandle<HTMLButtonElement> {
  /**
   * Replaces the text, or the accessible name of an icon-only button.
   */
  setLabel(label: string): void;
  /**
   * Replaces or removes the icon. `null` removes it; an icon-only button cannot lose its icon.
   */
  setIcon(icon: IconKey | null): void;
  /**
   * Marks the button as the trigger of a popup. `null` removes the attribute.
   */
  setExpanded(expanded: boolean | null): void;
  /**
   * Marks the button as a toggle. `null` removes the attribute.
   */
  setPressed(pressed: boolean | null): void;
  /**
   * Runs the callback when the button is activated by any input method. A disabled button never
   * runs it, in either disabled model.
   */
  onActivate(eventManager: EventManager, callback: (event: MouseEvent) => void): void;
}

/**
 * The options of a field: the wrapper that gives a control its label, its hint, and its error text.
 */
export interface FieldOptions {
  /**
   * The document to build the nodes in (`hot.rootDocument`).
   */
  rootDocument: Document;
  /**
   * The control's id, unique in the document for one grid instance.
   */
  id: string;
  /**
   * The visible label, already translated. A placeholder is never the label.
   */
  label: string;
  /**
   * Keep the label in the accessibility tree and hide it visually. Use it only where the design
   * has no room for a label; the control still gets a real `label` element.
   */
  hideLabel?: boolean;
  /**
   * Extra text read after the name.
   */
  hint?: string;
}

/**
 * The options of a text input and of a search input.
 */
export interface TextInputOptions extends ControlOptions, Omit<FieldOptions, 'rootDocument'> {
  /**
   * The native input type, such as `text`, `date`, `time`, `datetime-local`, or `number`.
   */
  type?: string;
  /**
   * The initial value.
   */
  value?: string;
  /**
   * The placeholder text, already translated.
   */
  placeholder?: string;
  /**
   * The browser autocomplete token. Defaults to `off`: the grid's own fields hold grid data.
   */
  autocomplete?: string;
}

/**
 * The handle of a control that holds text.
 */
export interface TextControlHandle<C extends HTMLInputElement | HTMLTextAreaElement>
  extends ControlHandle<HTMLDivElement, C> {
  /**
   * Returns the current value.
   */
  getValue(): string;
  /**
   * Sets the value.
   */
  setValue(value: string): void;
  /**
   * Marks the value as invalid and attaches the message to the description. `null` clears it.
   */
  setInvalid(message: string | null): void;
}

/**
 * The handle of a text input and of a search input.
 */
export type TextInputHandle = TextControlHandle<HTMLInputElement>;

/**
 * The handle of a textarea.
 */
export type TextareaHandle = TextControlHandle<HTMLTextAreaElement>;

/**
 * The state of a checkbox. `'mixed'` is the native `indeterminate` state.
 */
export type CheckedState = boolean | 'mixed';

/**
 * The options of a checkbox.
 */
export interface CheckboxOptions extends ControlOptions {
  /**
   * The visible label, already translated. It names the checkbox through the `label` element.
   */
  label?: string;
  /**
   * A name for a checkbox with no visible label (a header checkbox). Ignored when `label` is set,
   * so a visible label is never overridden.
   */
  ariaLabel?: string;
  /**
   * The initial state.
   */
  checked?: CheckedState;
}

/**
 * The handle of a checkbox.
 */
export interface CheckboxHandle extends ControlHandle<HTMLLabelElement, HTMLInputElement> {
  /**
   * Returns the current state.
   */
  getChecked(): CheckedState;
  /**
   * Sets the state.
   */
  setChecked(checked: CheckedState): void;
  /**
   * Replaces the visible label.
   */
  setLabel(label: string): void;
}

/**
 * One choice of a radio group.
 */
export interface RadioOption {
  /**
   * The value the group reports when the choice is selected.
   */
  value: string;
  /**
   * The visible label, already translated.
   */
  label: string;
}

/**
 * The options of a radio group.
 */
export interface RadioGroupOptions extends ControlOptions {
  /**
   * The shared `name` of the inputs, unique in the document for one grid instance. It makes the
   * arrow keys move inside the group.
   */
  name: string;
  /**
   * The group's name, shown as the legend.
   */
  legend: string;
  /**
   * Keep the legend in the accessibility tree and hide it visually.
   */
  hideLegend?: boolean;
  /**
   * The choices.
   */
  options: RadioOption[];
  /**
   * The initially selected value.
   */
  value?: string;
}

/**
 * The handle of a radio group.
 */
export interface RadioGroupHandle extends ControlHandle<HTMLFieldSetElement> {
  /**
   * Returns the selected value, or `null` when nothing is selected.
   */
  getValue(): string | null;
  /**
   * Selects the choice with the given value.
   */
  setValue(value: string): void;
}
