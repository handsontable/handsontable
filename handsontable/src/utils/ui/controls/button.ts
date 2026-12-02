import { resolveButtonType } from '../../../helpers/uiButton';
import type { IconKey } from '../../../themes/types';
import { createControlIcon, isControlDisabled, joinClassNames, setBooleanState, setControlDisabled } from './state';
import type { ButtonHandle, ButtonOptions } from './types';

const BLOCK = 'ht-button';
const ICON_CLASS = `${BLOCK}__icon`;
const LABEL_CLASS = `${BLOCK}__label`;

/**
 * Creates a button: text, an icon with text, or an icon alone.
 *
 * The label is required in every mode. With text shown it is the visible text and the name
 * comes from it, so no `aria-label` is written and the two cannot drift apart. An icon-only
 * button writes the label as `aria-label`.
 *
 * @param {ButtonOptions} options The button options.
 * @returns {ButtonHandle}
 */
export function createButton(options: ButtonOptions): ButtonHandle {
  const {
    rootDocument, variant, className, icon,
    iconPosition = 'start', iconOnly = false, flipInRtl = false, disabled = false, keepFocusable = false,
  } = options;
  const showsIconOnly = iconOnly && icon !== undefined;
  const button = rootDocument.createElement('button');
  let labelElement: HTMLElement | null = null;
  let iconElement: HTMLElement | null = null;

  button.type = 'button';
  button.className = joinClassNames(
    `${BLOCK} ${BLOCK}--${resolveButtonType(variant)}${showsIconOnly ? ` ${BLOCK}--icon-only` : ''}`, className
  );

  const placeIcon = (name: IconKey | null) => {
    iconElement?.remove();
    iconElement = null;

    if (name === null) {
      return;
    }

    iconElement = createControlIcon(options, name, { flipInRtl, className: ICON_CLASS });

    if (iconPosition === 'end' && labelElement) {
      button.appendChild(iconElement);
    } else {
      button.insertBefore(iconElement, button.firstChild);
    }
  };

  if (showsIconOnly) {
    button.setAttribute('aria-label', options.label);
  } else if (icon === undefined) {
    button.textContent = options.label;
  } else {
    labelElement = rootDocument.createElement('span');
    labelElement.className = LABEL_CLASS;
    labelElement.textContent = options.label;
    button.appendChild(labelElement);
  }

  if (icon !== undefined) {
    placeIcon(icon);
  }

  setControlDisabled(button, disabled, keepFocusable);

  return {
    element: button,
    control: button,
    setDisabled: value => setControlDisabled(button, value, keepFocusable),
    setLabel: (value) => {
      if (showsIconOnly) {
        button.setAttribute('aria-label', value);
      } else if (labelElement) {
        labelElement.textContent = value;
      } else {
        button.textContent = value;
      }
    },
    setIcon: (name) => {
      if (name === null && showsIconOnly) {
        return;
      }

      if (name !== null && !labelElement && !showsIconOnly) {
        // A text button gains an icon: its text moves into a label element next to the icon.
        const text = button.textContent ?? '';

        button.textContent = '';
        labelElement = rootDocument.createElement('span');
        labelElement.className = LABEL_CLASS;
        labelElement.textContent = text;
        button.appendChild(labelElement);
      }

      placeIcon(name);
    },
    setExpanded: value => setBooleanState(button, 'aria-expanded', value),
    setPressed: value => setBooleanState(button, 'aria-pressed', value),
    onActivate: (eventManager, callback) => {
      eventManager.addEventListener(button, 'click', (event: Event) => {
        if (!isControlDisabled(button)) {
          callback(event as MouseEvent);
        }
      });
    },
  };
}
