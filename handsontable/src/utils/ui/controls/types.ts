import type { ButtonType } from '../../../helpers/uiButton';
import type { IconKey } from '../../../themes/types';
import type { UiContext } from '../types';

/**
 * The options every control factory accepts.
 */
export interface ControlOptions extends UiContext {
  /**
   * Extra class names for the control element. Used for legacy names only.
   */
  className?: string;
  /**
   * The initial disabled state.
   */
  disabled?: boolean;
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
   * The native control: the element that fires the events. For a group (a radio group) it is the
   * element that holds the group's controls, and takes no focus itself; use `focus()`.
   */
  control: C;
  /**
   * Enables or disables the control.
   */
  setDisabled(disabled: boolean): void;
  /**
   * Moves the focus to the control. For a radio group, to the checked choice, or to the first one
   * when none is checked.
   */
  focus(): void;
  /**
   * Removes the listeners the handle added through the context's event manager, and the element.
   * A surface that rebuilds its controls calls it for each control it drops, so the owner's event
   * manager does not keep the detached ones until the owner's teardown.
   */
  destroy(): void;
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
   * Show the icon alone. The label is not rendered; it becomes the accessible name, written as
   * `aria-label` whatever `ariaTags` says.
   */
  iconOnly?: boolean;
  /**
   * Mirror the icon in right-to-left layouts (arrows, chevrons).
   */
  flipInRtl?: boolean;
  /**
   * Keep the button in the Tab order while it is disabled. The button does not use the native
   * `disabled` attribute then: the state is kept in `data-ht-disabled`, and `aria-disabled`
   * mirrors it while `ariaTags` is on.
   */
  keepFocusable?: boolean;
  /**
   * Draw the button without a border and without a fill until the pointer is over it: an icon
   * button that sits in a bar, a pane header, or a chip. Adds `ht-button--ghost`.
   */
  ghost?: boolean;
}

/**
 * The options of a switch: a button that turns one setting on or off.
 */
export interface SwitchOptions extends ControlOptions {
  /**
   * The visible text, already translated. It is the switch's name.
   */
  label: string;
  /**
   * The initial state. Defaults to `false`.
   */
  checked?: boolean;
}

/**
 * The handle of a switch.
 */
export interface SwitchHandle extends ControlHandle<HTMLButtonElement> {
  /**
   * Whether the switch is on. Read from `data-ht-checked`, so the answer is the same with
   * `ariaTags` off.
   */
  getChecked(): boolean;
  /**
   * Turns the switch on or off without running the `onToggle()` callbacks.
   */
  setChecked(checked: boolean): void;
  /**
   * Replaces the visible text.
   */
  setLabel(label: string): void;
  /**
   * Runs the callback after the user turned the switch on or off: a click, a tap, Enter, or Space.
   * The state is already written when the callback runs. A disabled switch never runs it. Each
   * call adds one more listener; `destroy()` removes them all.
   */
  onToggle(callback: (checked: boolean, event: Event) => void): void;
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
   * Marks the button as the trigger of a popup. `null` removes the attribute. Written only while
   * `ariaTags` is on.
   */
  setExpanded(expanded: boolean | null): void;
  /**
   * Marks the button as a toggle. `null` removes the attribute. Written only while `ariaTags` is on.
   */
  setPressed(pressed: boolean | null): void;
  /**
   * Runs the callback when the button is activated: a click, a tap, Enter, or Space. The browser
   * turns each of them into a `click` on a `button`, so one listener, added through the context's
   * event manager, covers every input method. A disabled button never runs it, in either disabled
   * model. Each call adds one more listener; `destroy()` removes them all.
   *
   * The callback runs with the button element as `this`, as a listener added straight to the
   * button does: a surface that hands a customer's callback on (a dialog button's `callback`) keeps
   * what that callback could read before.
   */
  onActivate(callback: (this: HTMLButtonElement, event: Event) => void): void;
}

/**
 * The options of a field: the wrapper that gives a control its label, its hint, and its error text.
 */
export interface FieldOptions extends Pick<UiContext, 'rootDocument' | 'ariaTags'> {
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
 * The parts of a field.
 */
export interface FieldHandle {
  /**
   * The field element to insert.
   */
  element: HTMLDivElement;
  /**
   * The `label` element of the control.
   */
  label: HTMLLabelElement;
  /**
   * The element around the control (`ht-field__control`). An icon drawn over the control goes in
   * here, so it is placed against the control and not against the label, the hint, or the error.
   * A native `select` also needs it for its fill: a `select` clips its own background to a radius
   * smaller than its `border-radius`.
   */
  controlBox: HTMLDivElement;
  /**
   * Shows the message and adds it to the control's description. `null` or an empty message removes
   * both. The control is marked `aria-invalid` while `ariaTags` is on.
   *
   * A screen reader does not read a description again while the focus stays in the field, so the
   * owner announces the message itself (`announce()`, assertive for an error).
   */
  setInvalid(message: string | null): void;
}

/**
 * The options of a textarea.
 */
export interface TextareaOptions extends ControlOptions, Omit<FieldOptions, 'rootDocument' | 'ariaTags'> {
  /**
   * The initial value.
   */
  value?: string;
  /**
   * The placeholder text, already translated. It is never the name: the field's label is.
   */
  placeholder?: string;
}

/**
 * The options of a text input and of a search input.
 */
export interface TextInputOptions extends TextareaOptions {
  /**
   * The native input type, such as `text`, `date`, `time`, `datetime-local`, or `number`.
   */
  type?: string;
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
   * See `FieldHandle#setInvalid()`: `null` or an empty message clears, and the owner announces the
   * message.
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
 * The state of a checkbox, and of a checkable menu item. `'mixed'` is the native `indeterminate`
 * state of a checkbox and `aria-checked="mixed"` on a menu item. The menu library re-exports this
 * type as `MenuItemCheckedState`; do not declare the set again.
 */
export type CheckedState = boolean | 'mixed';

/**
 * How a checkbox is named: a visible label, or, for a checkbox with no room for one (a header
 * checkbox), an `aria-label`. Exactly one of the two, so a checkbox without a name does not
 * type-check.
 */
export type CheckboxName = { label: string; ariaLabel?: never } | { ariaLabel: string; label?: never };

/**
 * The options of a checkbox.
 */
export type CheckboxOptions = ControlOptions & CheckboxName & {
  /**
   * The initial state.
   */
  checked?: CheckedState;
};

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
   * Replaces the visible label. A checkbox named by `ariaLabel` gets a visible label and loses the
   * `aria-label`.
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
 * The handle of a radio group. `control` is the `fieldset`; the focus goes to a choice through
 * `focus()`.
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
