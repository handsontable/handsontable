import { createField } from './field';
import { createControlIcon, joinClassNames, setControlDisabled } from './state';
import type { TextareaHandle, TextareaOptions, TextInputHandle, TextInputOptions } from './types';

/**
 * Builds a text control inside a field and returns its handle.
 *
 * @param {HTMLInputElement|HTMLTextAreaElement} control The native control.
 * @param {TextareaOptions} options The control options.
 * @returns {object}
 */
function createTextControl<C extends HTMLInputElement | HTMLTextAreaElement>(control: C, options: TextareaOptions) {
  const { rootDocument, ariaTags, id, label, hideLabel, hint, value, placeholder, disabled = false } = options;
  const disabledModel = { ariaTags };

  if (value !== undefined) {
    control.value = value;
  }

  if (placeholder !== undefined) {
    control.placeholder = placeholder;
  }

  const field = createField(control, { rootDocument, ariaTags, id, label, hideLabel, hint });

  setControlDisabled(control, disabled, disabledModel);

  return {
    element: field.element,
    control,
    label: field.label,
    controlBox: field.controlBox,
    setDisabled: (state: boolean) => setControlDisabled(control, state, disabledModel),
    focus: () => control.focus(),
    getValue: () => control.value,
    setValue: (text: string) => {
      control.value = text;
    },
    setInvalid: field.setInvalid,
    destroy: () => field.element.remove(),
  };
}

/**
 * Creates a labeled text input.
 *
 * @param {TextInputOptions} options The input options.
 * @returns {TextInputHandle}
 */
export function createTextInput(options: TextInputOptions): TextInputHandle {
  const input = options.rootDocument.createElement('input');

  input.type = options.type ?? 'text';
  input.className = joinClassNames('ht-input', options.className);
  input.autocomplete = (options.autocomplete ?? 'off') as AutoFill;

  return createTextControl(input, options);
}

/**
 * Creates a labeled search input: a text input of the `search` type with a leading icon.
 *
 * @param {TextInputOptions} options The input options. `type` is ignored.
 * @returns {TextInputHandle}
 */
export function createSearchInput(options: Omit<TextInputOptions, 'type'>): TextInputHandle {
  const handle = createTextInput({
    ...options,
    type: 'search',
    className: joinClassNames('ht-input--search', options.className),
  });

  // Inside the control's box, so the icon is centered on the input whatever stands around it.
  handle.control.before(createControlIcon(options, 'search', { className: 'ht-field__icon' }));

  return handle;
}

/**
 * Creates a labeled textarea.
 *
 * @param {TextareaOptions} options The textarea options.
 * @returns {TextareaHandle}
 */
export function createTextarea(options: TextareaOptions): TextareaHandle {
  const textarea = options.rootDocument.createElement('textarea');

  textarea.className = joinClassNames('ht-textarea', options.className);

  return createTextControl(textarea, options);
}
