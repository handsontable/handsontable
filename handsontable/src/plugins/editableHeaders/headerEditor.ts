import EventManager from '../../eventManager';
import { getDeepActiveElement } from '../../helpers/dom/element';
import { createTextInput } from '../../utils/ui/controls/textInput';
import type { TextInputHandle } from '../../utils/ui/controls/types';

const INPUT_CLASS = 'htEditableHeaderInput';
const FIELD_CLASS = 'htEditableHeaderField';

/**
 * The box the input is laid over, in pixels, relative to the element the input is mounted in.
 */
export interface HeaderEditorRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 * What the editor needs from its host. It holds no reference to the grid.
 */
export interface HeaderEditorOptions {
  /**
   * The document the input is created in.
   */
  rootDocument: Document;
  /**
   * The element the input is mounted in. It must be positioned, so `rect` is read against it.
   */
  container: HTMLElement;
  /**
   * The grid's `ariaTags` setting, passed to the shared text input.
   */
  ariaTags: boolean;
  /**
   * The id of the input, unique in the document.
   */
  id: string;
  /**
   * Called when the input loses the focus while open. The host decides whether that commits.
   */
  onBlur: () => void;
}

/**
 * The input laid over a header while the user renames it. It owns the DOM only: the keys, the
 * commit and the focus return are the plugin's.
 */
export class HeaderEditor {
  /**
   * What the host gave the editor.
   */
  #options: HeaderEditorOptions;
  /**
   * The labeled field that holds the input, created on the first open.
   */
  #field: TextInputHandle | null = null;
  /**
   * The editor's own listeners. Not the plugin's: the plugin clears its event manager on disable and
   * keeps this editor for the next enable.
   */
  #eventManager: EventManager = new EventManager(this);
  /**
   * Whether the input is shown.
   */
  #opened = false;
  /**
   * Whether an IME composition is in progress in the input.
   */
  #composing = false;

  /**
   * @param {HeaderEditorOptions} options What the editor needs from its host.
   */
  constructor(options: HeaderEditorOptions) {
    this.#options = options;
  }

  /**
   * Whether the input is shown.
   *
   * @returns {boolean}
   */
  isOpened(): boolean {
    return this.#opened;
  }

  /**
   * Whether an IME composition is in progress. A key pressed then belongs to the IME.
   *
   * @returns {boolean}
   */
  isComposing(): boolean {
    return this.#composing;
  }

  /**
   * Returns the input element, or `null` before the first open.
   *
   * @returns {HTMLInputElement|null}
   */
  getInputElement(): HTMLInputElement | null {
    return this.#field?.control ?? null;
  }

  /**
   * Returns the text in the input.
   *
   * @returns {string}
   */
  getValue(): string {
    return this.#field?.getValue() ?? '';
  }

  /**
   * Shows the input over `rect` with `value` selected, and focuses it.
   *
   * @param {HeaderEditorRect} rect The header's box.
   * @param {string} value The text to start from.
   * @param {object} a11y The accessible name and the text direction.
   * @param {string} a11y.label The accessible name of the input, written as its hidden label.
   * @param {string} a11y.dir The text direction, `'ltr'` or `'rtl'`.
   */
  open(rect: HeaderEditorRect, value: string, { label, dir }: { label: string; dir: 'ltr' | 'rtl' }) {
    const field = this.#ensureField();
    const input = field.control;

    field.setValue(value);
    input.dir = dir;
    // The label is the name with `ariaTags` off too, and follows a language change on the next open.
    field.label.textContent = label;
    this.reposition(rect);
    field.element.style.display = '';
    this.#opened = true;
    input.focus({ preventScroll: true });
    input.select();
  }

  /**
   * Moves the open input over `rect`.
   *
   * @param {HeaderEditorRect} rect The header's box.
   */
  reposition(rect: HeaderEditorRect) {
    const element = this.#field?.element;

    if (element === undefined) {
      return;
    }

    element.style.top = `${rect.top}px`;
    element.style.left = `${rect.left}px`;
    element.style.width = `${rect.width}px`;
    element.style.height = `${rect.height}px`;
  }

  /**
   * Hides the input. The focus is the caller's to move.
   */
  close() {
    this.#opened = false;
    this.#composing = false;

    if (this.#field) {
      this.#field.element.style.display = 'none';
    }
  }

  /**
   * Removes the input from the DOM.
   */
  destroy() {
    this.close();
    this.#eventManager.destroy();
    this.#field?.destroy();
    this.#field = null;
  }

  /**
   * Creates the field on the first open: a shared text input named by a hidden label.
   *
   * @returns {TextInputHandle}
   */
  #ensureField(): TextInputHandle {
    if (this.#field !== null) {
      return this.#field;
    }

    const { rootDocument, container, ariaTags, id } = this.#options;
    const field = createTextInput({
      rootDocument,
      eventManager: this.#eventManager,
      ariaTags,
      id,
      label: '',
      hideLabel: true,
      className: INPUT_CLASS,
    });
    const input = field.control;

    field.element.classList.add(FIELD_CLASS);
    field.element.style.display = 'none';
    input.spellcheck = false;
    // Marks the input as the grid's own, so the grid keeps listening while it holds the focus.
    input.setAttribute('data-hot-input', '');
    this.#eventManager.addEventListener(input, 'compositionstart', this.#onCompositionStart);
    this.#eventManager.addEventListener(input, 'compositionend', this.#onCompositionEnd);
    this.#eventManager.addEventListener(input, 'blur', this.#onBlur);
    container.appendChild(field.element);
    this.#field = field;

    return field;
  }

  /**
   * Marks the start of an IME composition.
   */
  #onCompositionStart = () => {
    this.#composing = true;
  };

  /**
   * Marks the end of an IME composition.
   */
  #onCompositionEnd = () => {
    this.#composing = false;
  };

  /**
   * Reports a blur of the open input to the host. A blur while the input is still the active element means the
   * window lost the focus (another window, the browser's developer tools): the user is not done typing.
   */
  #onBlur = () => {
    if (this.#opened && getDeepActiveElement(this.#options.rootDocument) !== this.#field?.control) {
      this.#options.onBlur();
    }
  };
}
