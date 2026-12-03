import { A11Y_INVALID } from '../../helpers/a11y';
import { removeAttribute, setAttribute } from '../../helpers/dom/element';

/**
 * The element each editor marked with `aria-invalid` on a rejection, with the value the attribute had before
 * the mark (`null` when it had none). Kept here rather than in a `#` field of `BaseEditor` because
 * `prepare()` clears the mark, and `prepare()` runs on objects the constructor never saw: a subclass prototype
 * called on a test double, or an editor built with `Object.create()`. A `#` field throws on those.
 */
const invalidMarks = new WeakMap<object, { element: HTMLElement, valueBefore: string | null }>();

/**
 * Marks the element with `aria-invalid="true"` for the editor's rejection. An `aria-invalid` of `"false"` or
 * `""` is replaced and put back by `clearInvalidMark()`. Any other value is left alone and nothing is marked.
 * Clears the editor's previous mark first.
 *
 * @param {object} editor The editor the rejection belongs to.
 * @param {HTMLElement|null} element The element to mark, or `null` to mark nothing.
 */
export function markInvalid(editor: object, element: HTMLElement | null): void {
  clearInvalidMark(editor);

  const valueBefore = element?.getAttribute('aria-invalid') ?? null;

  if (element && (valueBefore === null || valueBefore === 'false' || valueBefore === '')) {
    setAttribute(element, [A11Y_INVALID()]);
    invalidMarks.set(editor, { element, valueBefore });
  }
}

/**
 * Takes back the `aria-invalid` mark `markInvalid()` wrote, once the rejection no longer stands or the field
 * is hidden: the value the element had before comes back. A value something else wrote over the mark in the
 * meantime stays.
 *
 * @param {object} editor The editor whose mark to clear.
 */
export function clearInvalidMark(editor: object): void {
  const mark = invalidMarks.get(editor);

  if (mark === undefined) {
    return;
  }

  invalidMarks.delete(editor);

  if (mark.element.getAttribute('aria-invalid') === 'true') {
    if (mark.valueBefore === null) {
      removeAttribute(mark.element, 'aria-invalid');
    } else {
      setAttribute(mark.element, 'aria-invalid', mark.valueBefore);
    }
  }
}
