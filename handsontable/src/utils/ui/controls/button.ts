import { A11Y_EXPANDED, A11Y_LABEL, A11Y_PRESSED } from '../../../helpers/a11y';
import { resolveButtonType } from '../../../helpers/uiButton';
import type { IconKey } from '../../../themes/types';
import { createControlIcon, isControlDisabled, joinClassNames, setAriaState, setControlDisabled } from './state';
import type { ButtonHandle, ButtonOptions } from './types';

const [LABEL] = A11Y_LABEL('');

const BLOCK = 'ht-button';
const ICON_CLASS = `${BLOCK}__icon`;
const LABEL_CLASS = `${BLOCK}__label`;

/**
 * Creates a button: text, an icon with text, or an icon alone.
 *
 * The label is required in every mode. With text shown it is the visible text and the name
 * comes from it, so no `aria-label` is written and the two cannot drift apart. An icon-only
 * button writes the label as `aria-label`, whatever `ariaTags` says: it is the button's name.
 *
 * @param {ButtonOptions} options The button options.
 * @returns {ButtonHandle}
 */
export function createButton(options: ButtonOptions): ButtonHandle {
  const {
    rootDocument, eventManager, ariaTags, variant, className, icon,
    iconPosition = 'start', iconOnly = false, flipInRtl = false, disabled = false, keepFocusable = false,
    ghost = false,
  } = options;
  const showsIconOnly = iconOnly && icon !== undefined;
  const button = rootDocument.createElement('button');
  const disabledModel = { ariaTags, keepFocusable };
  const removeListeners: (() => void)[] = [];
  let labelElement: HTMLElement | null = null;
  let iconElement: HTMLElement | null = null;

  button.type = 'button';
  button.className = joinClassNames(
    [
      BLOCK,
      `${BLOCK}--${resolveButtonType(variant)}`,
      ...(showsIconOnly ? [`${BLOCK}--icon-only`] : []),
      ...(ghost ? [`${BLOCK}--ghost`] : []),
    ].join(' '),
    className
  );

  const createLabel = (text: string) => {
    labelElement = rootDocument.createElement('span');
    labelElement.className = LABEL_CLASS;
    labelElement.textContent = text;
    button.appendChild(labelElement);
  };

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
    button.setAttribute(LABEL, options.label);
  } else if (icon === undefined) {
    button.textContent = options.label;
  } else {
    createLabel(options.label);
  }

  if (icon !== undefined) {
    placeIcon(icon);
  }

  setControlDisabled(button, disabled, disabledModel);

  return {
    element: button,
    control: button,
    setDisabled: value => setControlDisabled(button, value, disabledModel),
    focus: () => button.focus(),
    setLabel: (value) => {
      if (showsIconOnly) {
        button.setAttribute(LABEL, value);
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
        createLabel(text);
      }

      placeIcon(name);
    },
    setExpanded: value => setAriaState(button, A11Y_EXPANDED, value, ariaTags),
    setPressed: value => setAriaState(button, A11Y_PRESSED, value, ariaTags),
    onActivate: (callback) => {
      removeListeners.push(eventManager.addEventListener(button, 'click', (event: Event) => {
        if (!isControlDisabled(button)) {
          callback.call(button, event);
        }
      }));
    },
    destroy: () => {
      removeListeners.splice(0).forEach(remove => remove());
      button.remove();
    },
  };
}
