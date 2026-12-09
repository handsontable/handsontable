import { A11Y_CHECKED } from '../../../helpers/a11y';
import { isControlDisabled, joinClassNames, setAriaState, setControlDisabled } from './state';
import type { SwitchHandle, SwitchOptions } from './types';

const BLOCK = 'ht-switch';

/**
 * The attribute that holds the state of a switch. It is the source of truth; `aria-checked` only
 * mirrors it, and only while `ariaTags` is on.
 */
export const SWITCH_CHECKED_ATTRIBUTE = 'data-ht-checked';

/**
 * Creates a switch: a native `button` with a track, a thumb, and its visible label, which is also
 * its name. While `ariaTags` is on it has `role="switch"` and `aria-checked`; the state itself is
 * `data-ht-checked`, which the styles select on. A click, a tap, Enter, and Space turn it over.
 *
 * @param {SwitchOptions} options The switch options.
 * @returns {SwitchHandle}
 */
export function createSwitch(options: SwitchOptions): SwitchHandle {
  const { rootDocument, eventManager, ariaTags, className, checked = false, disabled = false } = options;
  const button = rootDocument.createElement('button');
  const track = rootDocument.createElement('span');
  const thumb = rootDocument.createElement('span');
  const text = rootDocument.createElement('span');
  const disabledModel = { ariaTags };
  const callbacks: ((checked: boolean, event: Event) => void)[] = [];

  const getChecked = () => button.hasAttribute(SWITCH_CHECKED_ATTRIBUTE);
  const setChecked = (state: boolean) => {
    button.toggleAttribute(SWITCH_CHECKED_ATTRIBUTE, state);
    setAriaState(button, A11Y_CHECKED, state, ariaTags);
  };

  button.type = 'button';
  button.className = joinClassNames(BLOCK, className);
  track.className = `${BLOCK}__track`;
  thumb.className = `${BLOCK}__thumb`;
  text.className = `${BLOCK}__label`;
  text.textContent = options.label;
  track.appendChild(thumb);
  button.appendChild(track);
  button.appendChild(text);

  if (ariaTags) {
    button.setAttribute('role', 'switch');
  }

  setChecked(checked);
  setControlDisabled(button, disabled, disabledModel);

  const removeListener = eventManager.addEventListener(button, 'click', (event: Event) => {
    if (isControlDisabled(button)) {
      return;
    }

    setChecked(!getChecked());
    callbacks.slice().forEach(callback => callback(getChecked(), event));
  });

  return {
    element: button,
    control: button,
    setDisabled: state => setControlDisabled(button, state, disabledModel),
    focus: () => button.focus(),
    getChecked,
    setChecked,
    setLabel: (value) => {
      text.textContent = value;
    },
    onToggle: (callback) => {
      callbacks.push(callback);
    },
    destroy: () => {
      removeListener();
      callbacks.length = 0;
      button.remove();
    },
  };
}
