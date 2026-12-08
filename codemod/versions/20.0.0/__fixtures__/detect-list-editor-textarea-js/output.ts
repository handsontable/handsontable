// Handsontable editor helpers for the end-to-end tests.
export function editorField(root: HTMLElement): HTMLTextAreaElement {
  // TODO(handsontable-codemod 20.0.0/list-editor-textarea-selector): Select the editor field by its handsontableInput class, not by the textarea tag. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-list-editors-edit-in-a-single-line-input
  return root.querySelector('textarea.handsontableInput') as HTMLTextAreaElement;
}

export function editorFields(root: HTMLElement): NodeListOf<HTMLElement> {
  // TODO(handsontable-codemod 20.0.0/list-editor-textarea-selector): Select the editor field by its handsontableInput class, not by the textarea tag. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-list-editors-edit-in-a-single-line-input
  return root.querySelectorAll(`.handsontableInputHolder textarea.handsontableInput`);
}

export function anyField(root: HTMLElement): HTMLElement | null {
  return root.querySelector('.handsontableInput');
}

export function legacyField(root: HTMLElement): HTMLElement | null {
  // TODO(handsontable-codemod 20.0.0/list-editor-textarea-selector): Select the editor field by its handsontableInput class, not by the textarea tag. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-list-editors-edit-in-a-single-line-input
  return root.querySelector('TEXTAREA.handsontableInput');
}

export const EDITOR_DOCS = 'https://example.com/docs/textarea.handsontableInput.html';
