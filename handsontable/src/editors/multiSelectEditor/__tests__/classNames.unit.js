import { MultiSelectEditor } from '../multiSelectEditor';

describe('MultiSelectEditor class names', () => {
  const makeHot = () => ({
    guid: 'ht_1234567890abcdef',
    rootDocument: document,
    rootWindow: window,
    rootElement: document.createElement('div'),
    addHook: jest.fn(),
    addHookOnce: jest.fn(),
    _addHeldChangesListener: jest.fn(),
    getSettings: () => ({ ariaTags: true }),
  });

  it('classes the holder and the dropdown with its own names, not the list editor\'s', () => {
    const hot = makeHot();
    const editor = new MultiSelectEditor(hot);
    const holder = hot.rootElement.firstElementChild;

    expect(holder.classList.contains('ht-multi-select-editor__holder')).toBe(true);
    expect(holder.classList.contains('handsontableEditor')).toBe(false);
    expect(holder.contains(editor.dropdownContainerElement)).toBe(true);
    expect(editor.dropdownContainerElement.classList.contains('ht-multi-select-editor')).toBe(true);
    expect(editor.dropdownContainerElement.classList.contains('handsontableEditor')).toBe(false);
    expect(hot.rootElement.querySelector('.handsontableEditor')).toBeNull();
  });
});
