import { DIALOG_CLASS_NAME } from '../constants';
import { throwWithCause } from '../../../helpers/errors';
import { htmlToPlainText } from '../../../helpers/string';
import { buildTemplate, type TemplateSpec } from '../../../helpers/dom/template';

/**
 * The `confirmTemplate` function returns the confirm dialog template.
 *
 * @param {object} vars The variables to use for the template.
 * @param {string} vars.id The ID of the confirm.
 * @param {string} vars.title The title of the confirm.
 * @param {string} vars.description The description of the confirm.
 * @param {object[]} vars.buttons The buttons to display in the confirm. The template reads only their count and
 *   reserves an empty `__buttons` container; `DialogUI` builds the buttons (`text`, `type`, `callback`) into it.
 * @returns {object} The template.
 */
export function confirmTemplate({ id = '', title = '', description = '', buttons = [] }: {
  id?: string, title?: string, description?: string,
  // `type` is `unknown`, not `ButtonType`: the value arrives from a plugin setting, and the button
  // control resolves it (`resolveButtonType()`) where it builds the button. Declaring the narrow
  // type here would let a caller assume the check had already happened.
  buttons?: Array<{ type: unknown, text: string, callback?: Function }>
}) {
  /**
   * Returns the template spec.
   *
   * @returns {TemplateSpec} The template.
   */
  function template(): TemplateSpec {
    return {
      tag: 'div',
      ref: 'contentElement',
      className: `${DIALOG_CLASS_NAME}__content-wrapper-inner`,
      attrs: { tabindex: '-1' },
      children: [
        {
          tag: 'div',
          className: `${DIALOG_CLASS_NAME}__content`,
          children: [
            {
              tag: 'h2',
              className: `${DIALOG_CLASS_NAME}__title`,
              attrs: { id: `${id}-dialog-confirm-title` },
              text: htmlToPlainText(title),
            },
            {
              tag: 'p',
              className: `${DIALOG_CLASS_NAME}__description`,
              attrs: { id: `${id}-dialog-confirm-description` },
              text: htmlToPlainText(description),
            },
          ],
        },
        // The buttons themselves are built by `DialogUI` with the shared button control, which needs the
        // owner's event manager. The template only holds their place.
        buttons.length > 0 && {
          tag: 'div',
          ref: 'buttonsContainer',
          className: `${DIALOG_CLASS_NAME}__buttons`,
        },
      ],
    };
  }

  let fragment: DocumentFragment | null = null;
  const refs: Record<string, HTMLElement> = {};

  /**
   * Compiles the template.
   *
   * @param {Document} rootDocument The document to build the nodes in.
   * @returns {object} The compiled template.
   */
  function compile(rootDocument: Document) {
    const elements = buildTemplate(template(), rootDocument);

    Object.assign(refs, elements.refs);
    fragment = elements.fragment;

    return elements;
  }

  /**
   * Gets the focusable elements of the template.
   *
   * @returns {HTMLElement[]} The focusable elements.
   */
  function focusableElements() {
    if (fragment === null) {
      throwWithCause('Compile the template first.');
    }

    const {
      contentElement,
      buttonsContainer,
    } = refs;

    const elements = [];

    if (buttonsContainer) {
      elements.push(...Array.from(buttonsContainer.children));
    } else {
      elements.push(contentElement);
    }

    return elements;
  }

  return {
    TEMPLATE_NAME: 'confirm',
    dialogA11YOptions() {
      return {
        role: 'alertdialog',
        ariaLabelledby: `${id}-dialog-confirm-title`,
        ariaDescribedby: description ? `${id}-dialog-confirm-description` : undefined,
      };
    },
    compile,
    focusableElements,
  };
}
