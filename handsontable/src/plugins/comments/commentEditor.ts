import EventManager from '../../eventManager';
import { addClass, getDeepActiveElement, outerWidth, outerHeight } from '../../helpers/dom/element';
import { mixin } from '../../helpers/object';
import localHooks from '../../mixins/localHooks';
import { createTextarea } from '../../utils/ui/controls/textInput';
import type { TextareaHandle } from '../../utils/ui/controls/types';
import { EditorResizeObserver } from './editorResizeObserver';

/**
 * What the comment editor needs to build its field.
 */
export interface CommentEditorFieldOptions {
  /**
   * The id of the textarea, unique in the document.
   */
  id: string;
  /**
   * The grid's `ariaTags` setting, passed to the shared textarea.
   */
  ariaTags: boolean;
}

/**
 * Comment editor for the Comments plugin.
 *
 * @private
 * @class CommentEditor
 */
class CommentEditor {
  /**
   * Registers a local hook listener scoped to this instance. Provided by the `localHooks` mixin.
   */
  declare addLocalHook: (key: string, callback: Function) => void;
  /**
   * Executes all local hook listeners registered under the given name. Provided by the `localHooks` mixin.
   */
  declare runLocalHooks: Function;
  /**
   * Returns the CSS class name applied to the outer comments container element.
   */
  static get CLASS_EDITOR_CONTAINER() {
    return 'htCommentsContainer';
  }

  /**
   * Returns the CSS class name applied to the comment editor element.
   */
  static get CLASS_EDITOR() {
    return 'htComments';
  }

  /**
   * Returns the CSS class name applied to the comment textarea input element.
   */
  static get CLASS_INPUT() {
    return 'htCommentTextArea';
  }

  /**
   * Returns the CSS class name applied to cells that have comments attached.
   */
  static get CLASS_CELL() {
    return 'htCommentCell';
  }

  /**
   * @type {Document}
   */
  #rootDocument;
  /**
   * @type {HTMLElement}
   */
  #rootPortalElement;
  /**
   * @type {boolean}
   */
  #isRtl = false;
  /**
   * @type {HTMLElement}
   */
  #container: HTMLElement | null = null;
  /**
   * @type {HTMLElement | null}
   */
  #editor: HTMLElement | null = null;
  /**
   * @type {HTMLTextAreaElement | null}
   */
  #input: HTMLTextAreaElement | null = null;
  /**
   * @type {CSSStyleDeclaration | null}
   */
  #editorStyle: CSSStyleDeclaration | null = null;
  /**
   * @type {boolean}
   */
  #hidden = true;
  /**
   * @type {EditorResizeObserver}
   */
  #resizeObserver = new EditorResizeObserver();
  /**
   * The labeled field around the textarea.
   */
  #field: TextareaHandle | null = null;
  /**
   * The field's options.
   */
  #fieldOptions: CommentEditorFieldOptions;
  /**
   * The event manager the shared field is built with. The field registers no listener today; it is
   * destroyed with the editor.
   */
  #eventManager: EventManager = new EventManager(this);

  /**
   * Initializes the comment editor, builds its DOM structure, and attaches the resize observer.
   */
  constructor(
    rootDocument: Document,
    isRtl: boolean,
    rootPortalElement: HTMLElement,
    fieldOptions: CommentEditorFieldOptions,
  ) {
    this.#rootDocument = rootDocument;
    this.#fieldOptions = fieldOptions;
    this.#rootPortalElement = rootPortalElement;
    this.#isRtl = isRtl;
    this.#editor = this.createEditor();
    this.#editorStyle = this.#editor.style;
    this.#resizeObserver.setObservedElement(this.getInputElement()!);
    this.#resizeObserver.addLocalHook('resize', (...args: unknown[]): void => {
      this.runLocalHooks('resize', ...args);
    });

    this.hide();
  }

  /**
   * Set position of the comments editor according to the  provided x and y coordinates.
   *
   * @param {number} x X position (in pixels).
   * @param {number} y Y position (in pixels).
   */
  setPosition(x: number, y: number) {
    if (this.#editorStyle) {
      this.#editorStyle.left = `${x}px`;
      this.#editorStyle.top = `${y}px`;
    }
  }

  /**
   * Set the editor size according to the provided arguments.
   *
   * @param {number} width Width in pixels.
   * @param {number} height Height in pixels.
   */
  setSize(width: number, height: number) {
    if (width && height) {
      const input = this.getInputElement()!;

      input.style.width = `${width}px`;
      input.style.height = `${height}px`;
    }
  }

  /**
   * Set the editor height and leave its width as it is.
   *
   * @param {number} height Height in pixels.
   */
  setHeight(height: number) {
    this.getInputElement()!.style.height = `${height}px`;
  }

  /**
   * Returns the size of the comments editor.
   *
   * @returns {{ width: number, height: number }}
   */
  getSize() {
    return {
      width: outerWidth(this.getInputElement()!),
      height: outerHeight(this.getInputElement()!),
    };
  }

  /**
   * Starts observing the editor size.
   */
  observeSize() {
    this.#resizeObserver.observe();
  }

  /**
   * Reset the editor size to its initial state.
   */
  resetSize() {
    const input = this.getInputElement()!;

    input.style.width = '';
    input.style.height = '';
  }

  /**
   * Set the read-only state for the comments editor.
   *
   * @param {boolean} state The new read only state.
   */
  setReadOnlyState(state: boolean) {
    const input = this.getInputElement()!;

    input.readOnly = state;
  }

  /**
   * Show the comments editor.
   */
  show() {
    if (this.#editorStyle) {
      this.#editorStyle.display = 'block';
    }
    this.#hidden = false;
  }

  /**
   * Hide the comments editor.
   */
  hide() {
    this.#resizeObserver.unobserve();

    if (!this.#hidden) {
      if (this.#editorStyle) {
        this.#editorStyle.display = 'none';
      }
    }

    this.#hidden = true;
  }

  /**
   * Checks if the editor is visible.
   *
   * @returns {boolean}
   */
  isVisible() {
    return this.#editorStyle?.display === 'block';
  }

  /**
   * Set the comment value.
   *
   * @param {string} [value] The value to use.
   */
  setValue(value = '') {
    const comment = value || '';

    this.getInputElement()!.value = comment;
  }

  /**
   * Get the comment value.
   *
   * @returns {string}
   */
  getValue() {
    return this.getInputElement()!.value;
  }

  /**
   * Checks if the comment input element is focused.
   *
   * @returns {boolean}
   */
  isFocused() {
    return getDeepActiveElement(this.#rootDocument) === this.getInputElement();
  }

  /**
   * Focus the comments input element.
   */
  focus() {
    this.getInputElement()!.focus();
  }

  /**
   * Create the `textarea` to be used as a comments editor.
   *
   * @returns {HTMLElement}
   */
  createEditor() {
    const editor = this.#rootDocument.createElement('div');
    const { id, ariaTags } = this.#fieldOptions;
    // The container is not a `.handsontable` element, so the layer's look does not reach the
    // textarea: `_comments.scss` draws it, and lays the field out as a plain block.
    const field = createTextarea({
      rootDocument: this.#rootDocument,
      eventManager: this.#eventManager,
      ariaTags,
      id,
      label: '',
      hideLabel: true,
      className: CommentEditor.CLASS_INPUT,
    });
    const textarea = field.control;

    editor.style.display = 'none';

    this.#container = this.#rootDocument.createElement('div');
    this.#container.setAttribute('dir', this.#isRtl ? 'rtl' : 'ltr');

    addClass(this.#container, CommentEditor.CLASS_EDITOR_CONTAINER);

    this.#rootPortalElement.appendChild(this.#container);

    addClass(editor, CommentEditor.CLASS_EDITOR);
    textarea.dataset.hotInput = 'true';

    editor.appendChild(field.element);
    this.#container.appendChild(editor);

    this.#field = field;
    this.#input = textarea;

    return editor;
  }

  /**
   * Names the textarea through its hidden label. An `aria-label` an application set on the textarea
   * still wins, as the accessible name computation reads it first.
   *
   * @param {string} name The accessible name.
   */
  setName(name: string) {
    if (this.#field && this.#field.label.textContent !== name) {
      this.#field.label.textContent = name;
    }
  }

  /**
   * Get the input element.
   *
   * The element is held rather than looked up. `Comments#targetIsCommentTextArea()` compares
   * against it for every "mouseover" the document sees while the editor is open, and the textarea
   * is built once here and never replaced, so a `querySelector` per call is pure overhead on a
   * pointer-move path.
   *
   * @returns {HTMLTextAreaElement | null}
   */
  getInputElement(): HTMLTextAreaElement | null {
    return this.#input;
  }

  /**
   * Get the editor element.
   *
   * @returns {HTMLElement} The editor element.
   */
  getEditorElement() {
    return this.#editor;
  }

  /**
   * Destroy the comments editor.
   */
  destroy() {
    const containerParentElement = this.#container ? this.#container.parentNode : null;

    this.#editor?.parentNode?.removeChild(this.#editor);
    this.#editor = null;
    this.#editorStyle = null;
    this.#input = null;
    this.#field = null;
    this.#eventManager.destroy();
    this.#resizeObserver.destroy();

    if (containerParentElement && this.#container) {
      containerParentElement.removeChild(this.#container);
    }
  }
}

mixin(CommentEditor, localHooks);

export default CommentEditor;
