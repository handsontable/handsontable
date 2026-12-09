import { A11Y_INVALID } from '../../helpers/a11y';
import { removeAttribute, setAttribute } from '../../helpers/dom/element';
import { cancelAnnouncement, type AnnouncementHandle } from '../../utils/a11yAnnouncer';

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

/**
 * The announcement of each editor's standing rejection, kept so `clearRejection()` can cancel its write while it
 * is still pending: a rejection taken back or an editor closed within the announcer's delay would otherwise be
 * announced after it stopped standing. Kept here for the reason `invalidMarks` is: `prepare()` clears it.
 */
const rejectionAnnouncements = new WeakMap<object, AnnouncementHandle>();

/**
 * Records the announcement of the editor's rejection, for `clearRejection()` to cancel.
 *
 * @param {object} editor The editor the rejection belongs to.
 * @param {AnnouncementHandle|null} handle The handle `announce()` returned, or `null` when nothing was announced.
 */
export function recordRejectionAnnouncement(editor: object, handle: AnnouncementHandle | null): void {
  if (handle === null) {
    rejectionAnnouncements.delete(editor);
  } else {
    rejectionAnnouncements.set(editor, handle);
  }
}

/**
 * Takes back the editor's standing rejection: cancels its announcement if it is not made yet, and clears the
 * `aria-invalid` mark (`clearInvalidMark()`).
 *
 * @param {object} editor The editor whose rejection to take back.
 */
export function clearRejection(editor: object): void {
  cancelAnnouncement(rejectionAnnouncements.get(editor) ?? null);
  rejectionAnnouncements.delete(editor);
  clearInvalidMark(editor);
}
