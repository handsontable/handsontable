// Handsontable editor helpers for the end-to-end tests.
export function editorField(root: HTMLElement): HTMLTextAreaElement {
  return root.querySelector('textarea.handsontableInput') as HTMLTextAreaElement;
}

export function editorFields(root: HTMLElement): NodeListOf<HTMLElement> {
  return root.querySelectorAll(`.handsontableInputHolder textarea.handsontableInput`);
}

export function anyField(root: HTMLElement): HTMLElement | null {
  return root.querySelector('.handsontableInput');
}
