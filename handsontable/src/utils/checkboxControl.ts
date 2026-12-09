import { removeAttribute, setAttribute } from '../helpers/dom/element';
import { A11Y_CHECKED, A11Y_LABEL } from '../helpers/a11y';
import { syncIcon, type IconHost } from '../themes/engine/icons';

/**
 * The classes a plugin gives its checkbox, so a header or cell can tell its own checkbox from another
 * plugin's.
 */
export interface CheckboxControlClasses {
  /**
   * The class of the wrapper (`span.htCheckboxRendererBox`) that holds the input and the tick icon.
   */
  box: string;
  /**
   * The class of the `input[type=checkbox]`.
   */
  input: string;
  /**
   * The class of the tick icon's slot inside the wrapper.
   */
  icon: string;
  /**
   * The class toggled on the input when the state is `hidden`.
   */
  hidden?: string;
}

/**
 * The state a checkbox control shows.
 */
export interface CheckboxControlState {
  checked: boolean;
  indeterminate: boolean;
  disabled: boolean;
  label: string;
  hidden?: boolean;
}

/**
 * Creates or updates the checkbox a plugin draws in a header or a cell: the checkbox renderer's
 * `span.htCheckboxRendererBox` wrapper holding an `input[type=checkbox]` and the tick icon. The tick
 * is an `<i class="ht-icon">` sibling of the input (an `<input>` holds no children), and the wrapper
 * lays it over the input's box. The input takes no Tab stop: the grid's keyboard reaches it through
 * the header or cell it sits in.
 *
 * Header cells are reused between renders, so an existing wrapper of the same class is kept and only
 * its state is written.
 *
 * @param {object} hot The Handsontable instance (its document and theme manager).
 * @param {HTMLElement} container The element the checkbox lives in.
 * @param {object} classes The plugin's classes, see `CheckboxControlClasses`.
 * @param {object} state The state to show, see `CheckboxControlState`.
 * @param {boolean|undefined} ariaTags Whether the grid writes ARIA attributes (the `ariaTags` setting).
 * @param {Node|null} [before] The node to insert a new checkbox before.
 * @returns {HTMLInputElement} The input.
 */
export function syncCheckboxControl(
  hot: IconHost,
  container: HTMLElement,
  classes: CheckboxControlClasses,
  state: CheckboxControlState,
  ariaTags: boolean | undefined,
  before: Node | null = container.firstChild,
): HTMLInputElement {
  let box = container.querySelector<HTMLElement>(`:scope > .${classes.box}`);
  let input = box?.querySelector<HTMLInputElement>(`:scope > .${classes.input}`) ?? null;

  if (!box || !input) {
    // A wrapper that lost its input is replaced in its own place.
    const anchor = box !== null && before === box ? box.nextSibling : before;

    box?.remove();
    box = hot.rootDocument.createElement('span');
    box.className = `htCheckboxRendererBox ${classes.box}`;
    input = hot.rootDocument.createElement('input');
    input.type = 'checkbox';
    input.tabIndex = -1;
    input.className = `htCheckboxRendererInput ${classes.input}`;
    box.appendChild(input);
    container.insertBefore(box, anchor);
  }

  syncIcon(hot, box, classes.icon, state.indeterminate ? 'collapseOff' : 'checkbox');

  input.checked = state.checked;
  input.indeterminate = state.indeterminate;
  input.disabled = state.disabled;

  if (classes.hidden !== undefined) {
    input.classList.toggle(classes.hidden, state.hidden === true);
  }

  if (ariaTags) {
    setAttribute(input, [
      A11Y_LABEL(state.label),
      A11Y_CHECKED(state.indeterminate ? 'mixed' : state.checked),
    ]);
  } else {
    removeAttribute(input, ['aria-label', 'aria-checked']);
  }

  return input;
}

/**
 * Removes a plugin's checkbox from the container, if it holds one.
 *
 * @param {HTMLElement|null} container The element to clean.
 * @param {string} boxClassName The class of the plugin's wrapper.
 */
export function removeCheckboxControl(container: HTMLElement | null, boxClassName: string): void {
  container?.querySelector(`:scope > .${boxClassName}`)?.remove();
}
