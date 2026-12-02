import { createControlIcon, joinClassNames, setControlDisabled } from './state';
import type { CheckboxHandle, CheckboxOptions, CheckedState } from './types';

const BLOCK = 'ht-checkbox';

/**
 * Creates a checkbox inside its `label` element.
 *
 * It has no `role`, no `aria-checked`, and no key handler: the native checkbox reports its own
 * state and toggles on Space and on a click of its label. Callers listen for `change`.
 *
 * @param {CheckboxOptions} options The checkbox options.
 * @returns {CheckboxHandle}
 */
export function createCheckbox(options: CheckboxOptions): CheckboxHandle {
  const { rootDocument, label, ariaLabel, className, checked = false, disabled = false } = options;
  const element = rootDocument.createElement('label');
  const input = rootDocument.createElement('input');
  const text = rootDocument.createElement('span');

  const setChecked = (state: CheckedState) => {
    input.indeterminate = state === 'mixed';
    input.checked = state === true;
  };

  element.className = joinClassNames(BLOCK, className);
  input.type = 'checkbox';
  input.className = `${BLOCK}__input`;
  text.className = `${BLOCK}__label`;
  text.textContent = label ?? '';

  if (label === undefined && ariaLabel !== undefined) {
    input.setAttribute('aria-label', ariaLabel);
  }

  element.appendChild(input);
  element.appendChild(createControlIcon(options, 'checkbox'));
  element.appendChild(text);

  setChecked(checked);
  setControlDisabled(input, disabled);

  return {
    element,
    control: input,
    setDisabled: state => setControlDisabled(input, state),
    getChecked: () => (input.indeterminate ? 'mixed' : input.checked),
    setChecked,
    setLabel: (value) => {
      text.textContent = value;
      input.removeAttribute('aria-label');
    },
  };
}
