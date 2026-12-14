import { toSingleLine } from '../../helpers/templateLiteralTag';
import { buildTemplate, type TemplateSpec } from '../../helpers/dom/template';
import { throwWithCause } from '../../helpers/errors';
import { mixin } from '../../helpers/object';
import localHooks from '../../mixins/localHooks';
import {
  addClass,
  removeClass,
  hasClass,
  fastInnerHTML,
  isHTMLElement,
  isDocumentFragment,
  setAttribute,
  removeAttribute,
  empty,
} from '../../helpers/dom/element';
import {
  A11Y_DIALOG,
  A11Y_MODAL,
  A11Y_TABINDEX,
  A11Y_LABEL,
  A11Y_LABELED_BY,
  A11Y_DESCRIBED_BY,
  A11Y_ALERTDIALOG,
} from '../../helpers/a11y';
import { TEMPLATES } from './templates';
import { DIALOG_CLASS_NAME } from './constants';
import type { SanitizerFn } from '../../utils/sanitizer';
import { resolveButtonType } from '../../helpers/uiButton';
import { htmlToPlainText } from '../../helpers/string';
import { createButton } from '../../utils/ui/controls/button';
import type { ButtonHandle } from '../../utils/ui/controls/types';
import type { UiContext } from '../../utils/ui/types';

/**
 * Represents the compiled template object returned by template factory functions.
 */
export interface DialogTemplateResult {
  TEMPLATE_NAME: string;
  dialogA11YOptions(): Record<string, string | undefined>;
  compile(rootDocument: Document): { fragment: DocumentFragment; refs: Record<string, HTMLElement> };
  focusableElements(): HTMLElement[];
}

/**
 * A button of a template, as the template variables describe it.
 */
interface TemplateButton {
  text: string;
  type: unknown;
  callback?: unknown;
}

/**
 * Dialog accessibility settings.
 */
interface DialogA11ySettings {
  role?: string;
  ariaLabel?: string;
  ariaLabelledby?: string;
  ariaDescribedby?: string;
}

// The string this replaced opened two `div`s and closed one, leaving the parser's error
// recovery to decide the nesting. The wrapper is a child of the dialog element, stated here
// rather than inferred.
const CONTAINER_TEMPLATE: TemplateSpec = {
  tag: 'div',
  ref: 'dialogElement',
  className: DIALOG_CLASS_NAME,
  children: [{
    tag: 'div',
    ref: 'dialogWrapperElement',
    className: `${DIALOG_CLASS_NAME}__content-wrapper`,
  }],
};

/**
 * The callbacks `createNoActionCallback()` made. A template button that holds one does nothing when clicked.
 */
const NO_ACTION_CALLBACKS = new WeakSet<Function>();

/**
 * Returns a callback that does nothing, for a template button whose caller passed none. The button keeps a
 * function, as before, while the dialog can tell that pressing it does nothing, so it is no keyboard exit.
 *
 * @returns {function(): void}
 */
export function createNoActionCallback(): () => void {
  const callback = () => {};

  NO_ACTION_CALLBACKS.add(callback);

  return callback;
}

/**
 * DialogUI is a UI component that renders and manages dialog elements.
 * It handles dialog creation, content updates, visibility toggling, and styling.
 *
 * @private
 * @class DialogUI
 */
export class DialogUI {
  /**
   * The overlay container where the dialog UI will be installed.
   *
   * Nullable, and the type says so: `core.ts` creates `rootOverlaysElement` only for a root
   * instance, so a nested grid (the `handsontable` cell type) passes `null` here. Nothing is
   * appended in that case and the dialog never shows, which is the long-standing behavior.
   *
   * @type {HTMLElement|null}
   */
  #overlayContainer: HTMLElement | null;
  /**
   * The references to the UI elements.
   *
   * @type {object}
   */
  #refs: Record<string, HTMLElement> | undefined;
  /**
   * Indicates if the UI is in RTL mode.
   *
   * @type {boolean}
   */
  #isRtl = false;
  /**
   * The template to use for the dialog.
   *
   * @type {function(): string}
   */
  #template: DialogTemplateResult = TEMPLATES.get('base')!() as DialogTemplateResult;
  /**
   * The buttons of the template: their text, type, and the callback to trigger when the button is clicked.
   */
  #templateButtons: TemplateButton[] = [];
  /**
   * The handles of the rendered template buttons. A render replaces the buttons, so it destroys these
   * first, which removes their listeners from the owner's event manager.
   */
  #buttonHandles: ButtonHandle[] = [];
  /**
   * What the shared button control needs from the owner: its event manager and the `ariaTags` setting.
   */
  #uiContext: UiContext;
  /**
   * The template buttons rendered without a callback, which do nothing when clicked.
   */
  #actionlessButtons: WeakSet<Element> = new WeakSet();
  /**
   * Sanitizer for dialog content, resolved from the grid settings.
   */
  #sanitizer: boolean | SanitizerFn;

  /**
   * Object the missing-sanitizer "warn once" state is bound to. The grid root element, so this
   * plugin shares one warning per instance with every other HTML write surface.
   */
  #warnScope: HTMLElement;

  /**
   * Initializes the dialog UI with an overlay container, RTL layout flag, and an HTML sanitizer, then installs the DOM structure.
   */
  constructor({ overlayContainer, isRtl, sanitizer, warnScope, uiContext }: {
    overlayContainer: HTMLElement | null; isRtl: boolean; sanitizer: boolean | SanitizerFn;
    warnScope: HTMLElement; uiContext: UiContext;
  }) {
    this.#overlayContainer = overlayContainer;
    this.#uiContext = uiContext;
    this.#isRtl = isRtl;
    this.#sanitizer = sanitizer;
    this.#warnScope = warnScope;

    this.install();
  }

  /**
   * Uses the specified template for the dialog.
   *
   * @param {string} templateName The name of the template to use.
   * @param {object} templateVars The variables to use for the template.
   */
  useTemplate(templateName: string, templateVars: Record<string, unknown> = {}) {
    if (!TEMPLATES.has(templateName) || templateName === 'base') {
      const validTemplates = Array.from(TEMPLATES.keys())
        .filter(template => template !== 'base')
        .join(', ');

      throwWithCause(toSingleLine`Invalid template: ${templateName}.\x20
        Valid templates are: ${validTemplates}.`);
    }

    this.#template = TEMPLATES.get(templateName)!(templateVars);
    this.#templateButtons = (templateVars.buttons ?? []) as TemplateButton[];
  }

  /**
   * Uses the default template for the dialog for the `content` option.
   */
  useDefaultTemplate() {
    this.#template = TEMPLATES.get('base')!();
    this.#templateButtons = [];
  }

  /**
   * The document the dialog nodes are built in.
   *
   * `rootOverlaysElement` only exists on a root instance - `core.ts` leaves it `null` for a nested
   * grid, which is what the `handsontable` cell type creates. `install()` then appends nothing (see
   * the guard below) and the dialog never shows there, which is the behavior before the templates
   * became DOM: the string form read the global `document` and the same guard skipped the append.
   * Falling back to the warn scope's document keeps that, because `#warnScope` is the grid's root
   * element and is always present.
   *
   * @returns {Document} The owning document.
   */
  get #ownerDocument(): Document {
    return this.#overlayContainer?.ownerDocument ?? this.#warnScope.ownerDocument;
  }

  /**
   * Creates the dialog UI elements and sets up the structure.
   */
  install() {
    if (this.#refs?.dialogElement) {
      return;
    }

    const elements = buildTemplate(CONTAINER_TEMPLATE, this.#ownerDocument);

    this.#refs = elements.refs;

    const { dialogElement } = this.#refs!;

    // Set ARIA attributes
    setAttribute(dialogElement, [
      A11Y_MODAL(),
      ['dir', this.#isRtl ? 'rtl' : 'ltr'],
    ]);

    dialogElement.addEventListener('transitionend', event => this.#onTransitionFinish(event));
    dialogElement.addEventListener('transitioncancel', event => this.#onTransitionFinish(event));

    if (this.#overlayContainer) {
      this.#overlayContainer.appendChild(elements.fragment);
    }
  }

  /**
   * Returns the dialog element.
   *
   * @returns {HTMLElement} The dialog element.
   */
  getContainer() {
    return this.#refs!.dialogElement;
  }

  /**
   * Checks whether the element is a template button rendered without a callback, which does nothing when
   * clicked.
   *
   * @param {Element} element The element to check.
   * @returns {boolean}
   */
  isActionlessButton(element: Element): boolean {
    return this.#actionlessButtons.has(element);
  }

  /**
   * Gets the focusable elements.
   *
   * @returns {HTMLElement[]} The focusable elements.
   */
  getFocusableElements() {
    return this.#template.focusableElements();
  }

  /**
   * Updates the dialog content and class name.
   *
   * @param {object} options - Class name update options.
   * @param {boolean} options.isVisible - Whether the dialog is visible.
   * @param {string|HTMLElement} options.content - The content to render in the dialog.
   * @param {string} options.customClassName - The custom class name to add to the dialog.
   * @param {string} options.background - The background to add to the dialog.
   * @param {boolean} options.contentBackground - Whether to show content background.
   * @param {boolean} options.animation - Whether to add the animation class to the dialog.
   * @param {object} options.a11y - The accessibility options for the dialog.
   * @param {string} [options.ariaLabel] - The label to show in place of `a11y.ariaLabel`, already translated.
   *
   * @returns {DialogUI} The instance of the DialogUI.
   */
  updateDialog({
    isVisible, content, customClassName, background, contentBackground, animation, a11y, ariaLabel,
  }: Record<string, unknown>) {
    this.#destroyButtonHandles();

    const elements = this.#template.compile(this.#ownerDocument);
    const { dialogElement, dialogWrapperElement } = this.#refs!;
    const typedA11y = a11y as DialogA11ySettings;
    const label = typeof ariaLabel === 'string' ? ariaLabel : typedA11y.ariaLabel;

    empty(dialogWrapperElement);
    dialogWrapperElement.appendChild(elements.fragment);

    Object.assign(this.#refs!, elements.refs);

    const { contentElement, buttonsContainer } = this.#refs!;

    if (this.#template.TEMPLATE_NAME !== 'base') {
      Object.assign(typedA11y, this.#template.dialogA11YOptions());
    }

    // Dialog class name
    const customClass = customClassName ?
      ` ${customClassName}` : '';
    const backgroundClass = background ?
      ` ${DIALOG_CLASS_NAME}--background-${background}` : '';
    const animationClass = animation ?
      ` ${DIALOG_CLASS_NAME}--animation` : '';
    const showClass = isVisible ? ` ${DIALOG_CLASS_NAME}--show` : '';

    // Update dialog class name
    dialogElement.className = [
      DIALOG_CLASS_NAME,
      `${DIALOG_CLASS_NAME}--${this.#template.TEMPLATE_NAME}`,
      'handsontable',
      customClass,
      backgroundClass,
      animationClass,
      showClass
    ].join(' ');

    // Every template, not only `base`: `focusDialog()` (the public `Dialog#focus()`, which
    // `../loading/` calls) is a silent no-op on a container that cannot hold the focus. A value of
    // -1 adds no tab stop, so the tab order is the same as before.
    setAttribute(dialogElement, [A11Y_TABINDEX(-1)]);

    // Dialog aria attributes
    setAttribute(dialogElement, [
      typedA11y.role === 'alertdialog' ? A11Y_ALERTDIALOG() : A11Y_DIALOG(),
    ]);

    if (label && !typedA11y.ariaLabelledby) {
      setAttribute(dialogElement, [
        A11Y_LABEL(label),
      ]);
    } else {
      removeAttribute(dialogElement, 'aria-label');
    }

    if (typedA11y.ariaLabelledby) {
      setAttribute(dialogElement, [
        A11Y_LABELED_BY(typedA11y.ariaLabelledby),
      ]);
    } else {
      removeAttribute(dialogElement, 'aria-labelledby');
    }

    if (typedA11y.ariaDescribedby) {
      setAttribute(dialogElement, [
        A11Y_DESCRIBED_BY(typedA11y.ariaDescribedby),
      ]);
    } else {
      removeAttribute(dialogElement, 'aria-describedby');
    }

    // Dialog content class name
    const contentBackgroundClass = contentBackground ?
      ` ${DIALOG_CLASS_NAME}__content--background` : '';

    // Update content class name
    addClass(contentElement, `${DIALOG_CLASS_NAME}__content${contentBackgroundClass}`);

    if (this.#template.TEMPLATE_NAME === 'base') {
      // Clear existing dialog content
      empty(contentElement);

      // Render new dialog content
      if (typeof content === 'string') {
        fastInnerHTML(contentElement, content, this.#sanitizer, 'dialog', this.#warnScope);

      } else if (isHTMLElement(content) || isDocumentFragment(content)) {
        contentElement.appendChild(content);
      }

    } else if (buttonsContainer) {
      this.#renderTemplateButtons(buttonsContainer);
    }

    return this;
  }

  /**
   * Replaces the `aria-label` of the rendered dialog without rendering it again, so the content and the
   * focus stay where they are. A dialog labeled by another element (`aria-labelledby`) or with no label
   * keeps its state.
   *
   * @param {string} ariaLabel The new label.
   */
  refreshAriaLabel(ariaLabel: string) {
    const dialogElement = this.#refs?.dialogElement;

    if (dialogElement?.hasAttribute('aria-label')) {
      setAttribute(dialogElement, [A11Y_LABEL(ariaLabel)]);
    }
  }

  /**
   * Shows the dialog with optional animation.
   *
   * @param {boolean} animation - Whether to add the animation class to the dialog.
   * @returns {DialogUI} The instance of the DialogUI.
   */
  showDialog(animation: boolean) {
    const { dialogElement } = this.#refs!;

    dialogElement.style.display = 'block';

    if (animation) {
      // Triggers style and layout recalculation, so the display: block is fully committed before adding
      // the class ht-dialog--show.
      // eslint-disable-next-line no-unused-expressions
      dialogElement.offsetHeight;
    }

    addClass(dialogElement, `${DIALOG_CLASS_NAME}--show`);

    return this;
  }

  /**
   * Hides the dialog with optional animation.
   *
   * @param {boolean} animation - Whether to add the animation class to the dialog.
   * @returns {DialogUI} The instance of the DialogUI.
   */
  hideDialog(animation: boolean) {
    const { dialogElement } = this.#refs!;

    removeClass(dialogElement, `${DIALOG_CLASS_NAME}--show`);

    if (!animation || !this.#isTransitionRunning()) {
      dialogElement.style.display = 'none';
    }

    return this;
  }

  /**
   * Focuses the dialog element.
   */
  focusDialog() {
    this.#refs!.dialogElement.focus();
  }

  /**
   * Updates the width of the dialog container to the same size as the table.
   *
   * @param {number} width - The width of the table.
   * @returns {DialogUI} The instance of the DialogUI.
   */
  updateWidth(width: number) {
    this.#refs!.dialogElement.style.width = `${width}px`;

    return this;
  }

  /**
   * Removes the dialog UI elements from the DOM and clears the refs.
   */
  destroyDialog() {
    this.#destroyButtonHandles();
    this.#refs?.dialogElement.remove();
    this.#refs = undefined;
  }

  /**
   * Builds the template buttons with the shared button control and wires their callbacks.
   *
   * @param {HTMLElement} buttonsContainer The element that holds the buttons.
   */
  #renderTemplateButtons(buttonsContainer: HTMLElement) {
    this.#buttonHandles = this.#templateButtons.map(({ text, type, callback }) => {
      const handle = createButton({
        ...this.#uiContext,
        rootDocument: this.#ownerDocument,
        label: htmlToPlainText(text),
        variant: resolveButtonType(type),
      });

      if (typeof callback === 'function') {
        // The callback runs with the button as `this`, as it did when it was a plain `click` listener.
        handle.onActivate(event => (callback as EventListener).call(handle.element, event));
      }

      if (typeof callback !== 'function' || NO_ACTION_CALLBACKS.has(callback)) {
        this.#actionlessButtons.add(handle.element);
      }

      buttonsContainer.appendChild(handle.element);

      return handle;
    });
  }

  /**
   * Destroys the handles of the rendered template buttons, which removes their listeners from the owner's
   * event manager.
   */
  #destroyButtonHandles() {
    this.#buttonHandles.splice(0).forEach(handle => handle.destroy());
  }

  /**
   * Tells whether the dialog element runs a CSS transition now. `getAnimations()` flushes the pending style
   * change first, so a fade-out that the removed `--show` class starts is already in the list. Any CSS
   * transition counts, so a custom class that replaces the fade with a transition on another property still
   * plays it; a transition always ends or is canceled, and both events hide the dialog. A keyframe animation
   * that a custom class or a theme runs on the dialog element does not count: an endless one never ends,
   * and counting it kept a hidden dialog on screen. The check asks for a `transitionProperty` rather than
   * testing `instanceof CSSTransition`, because a grid inside an iframe gets the animations of the iframe's
   * realm. A transition event cannot answer this: events
   * arrive a frame after the style change, so one from a transition that was canceled meanwhile reads as a
   * fade-out that never runs, and nothing then hides the dialog. An engine without `getAnimations()`
   * reports no transition, so the dialog hides at once.
   *
   * @returns {boolean}
   */
  #isTransitionRunning(): boolean {
    const { dialogElement } = this.#refs!;

    if (typeof dialogElement.getAnimations !== 'function') {
      return false;
    }

    return dialogElement.getAnimations()
      .some(animation => 'transitionProperty' in animation);
  }

  /**
   * Handles the end or the cancel of a transition of the dialog element. A hidden dialog takes
   * `display: none` once no transition of its own runs anymore. Events that bubble up from the content are
   * ignored, and so is a canceled fade-out that a new transition replaced.
   *
   * @param {Event} event The `transitionend` or `transitioncancel` event.
   */
  #onTransitionFinish(event: Event) {
    if (!this.#refs) {
      return;
    }

    const { dialogElement } = this.#refs;

    if (
      event.target !== dialogElement ||
      hasClass(dialogElement, `${DIALOG_CLASS_NAME}--show`) ||
      this.#isTransitionRunning()
    ) {
      return;
    }

    dialogElement.style.display = 'none';
  }
}

mixin(DialogUI, localHooks);
