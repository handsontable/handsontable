import { A11Y_LABEL } from '../../../helpers/a11y';
import { createControlIcon, isControlDisabled, joinClassNames, setControlDisabled } from './state';
import type { CheckboxHandle, CheckboxOptions, CheckedState } from './types';

const [LABEL] = A11Y_LABEL('');

const BLOCK = 'ht-checkbox';

/**
 * Creates a checkbox inside its `label` element.
 *
 * It has no `role`, no `aria-checked`, and no key handler: the native checkbox reports its own
 * state and toggles on Space and on a click of its label. Callers listen for `change`. A checkbox
 * with no visible label is named by `aria-label`, whatever `ariaTags` says.
 *
 * A `keepFocusable` checkbox has no native `disabled` while it is disabled, so the browser would
 * still toggle it on a click, a click of its label, and Space. The factory cancels that click, which
 * reverts the toggle before any `change` is fired, as a disabled `keepFocusable` button runs no
 * activation callback.
 *
 * @param {CheckboxOptions} options The checkbox options.
 * @returns {CheckboxHandle}
 */
export function createCheckbox(options: CheckboxOptions): CheckboxHandle {
  const {
    rootDocument, eventManager, ariaTags, label, ariaLabel, className, checked = false, disabled = false,
    keepFocusable = false,
  } = options;
  const element = rootDocument.createElement('label');
  const input = rootDocument.createElement('input');
  const text = rootDocument.createElement('span');
  const disabledModel = { ariaTags, keepFocusable };
  const removeListeners: Array<() => void> = [];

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
    input.setAttribute(LABEL, ariaLabel);
  }

  element.appendChild(input);
  element.appendChild(createControlIcon(options, 'checkbox'));
  element.appendChild(text);

  setChecked(checked);
  setControlDisabled(input, disabled, disabledModel);

  if (keepFocusable) {
    removeListeners.push(eventManager.addEventListener(input, 'click', (event: Event) => {
      if (isControlDisabled(input)) {
        event.preventDefault();
      }
    }));
  }

  return {
    element,
    control: input,
    setDisabled: state => setControlDisabled(input, state, disabledModel),
    focus: () => input.focus(),
    getChecked: () => (input.indeterminate ? 'mixed' : input.checked),
    setChecked,
    destroy: () => {
      removeListeners.splice(0).forEach(remove => remove());
      element.remove();
    },
    setLabel: (value) => {
      text.textContent = value;
      input.removeAttribute(LABEL);
    },
  };
}
