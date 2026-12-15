import { TextEditor } from '../textEditor';
import { HandsontableEditor } from '../handsontableEditor';
import { AutocompleteEditor } from '../autocompleteEditor';
import { DropdownEditor } from '../dropdownEditor';

/**
 * `TextEditor#usesListLayer()` tells whether an editor shows a list under its field, which draws the editor on
 * the layer above the grid's overlays. Only the editors with a list answer `true`, and a text editor whose holder
 * has a child with the legacy `handsontableEditor` class.
 */
describe('TextEditor#usesListLayer()', () => {
  const makeHot = () => ({
    guid: 'ht_1234567890abcdef',
    rootDocument: document,
    rootWindow: window,
    rootElement: document.createElement('div'),
    addHook: jest.fn(),
    addHookOnce: jest.fn(),
    getSettings: () => ({ ariaTags: true }),
  });

  it('is false for the text editor', () => {
    expect(new TextEditor(makeHot()).usesListLayer()).toBe(false);
  });

  it.each([
    ['HandsontableEditor', HandsontableEditor],
    ['AutocompleteEditor', AutocompleteEditor],
    ['DropdownEditor', DropdownEditor],
  ])('is true for %s', (name, EditorClass) => {
    expect(EditorClass.prototype.usesListLayer.call(Object.create(EditorClass.prototype))).toBe(true);
  });

  it.each([
    ['HandsontableEditor', HandsontableEditor],
    ['AutocompleteEditor', AutocompleteEditor],
    ['DropdownEditor', DropdownEditor],
  ])('is true on an instance of %s', (name, EditorClass) => {
    expect(new EditorClass(makeHot()).usesListLayer()).toBe(true);
  });

  it('is true for a text editor whose holder has a child with the `handsontableEditor` class (legacy)', () => {
    const editor = new TextEditor(makeHot());
    const list = document.createElement('div');

    list.className = 'handsontableEditor';
    editor.TEXTAREA_PARENT.appendChild(list);

    expect(editor.usesListLayer()).toBe(true);
  });

  it('does not make the text editor answer true through the editors that extend it', () => {
    // The override sits on the subclasses: a change to `TextEditor`'s default would flip every editor.
    expect(new TextEditor(makeHot()).usesListLayer()).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(TextEditor.prototype, 'usesListLayer')).toBe(true);

    [AutocompleteEditor, HandsontableEditor].forEach((EditorClass) => {
      expect(Object.prototype.hasOwnProperty.call(EditorClass.prototype, 'usesListLayer')).toBe(true);
    });
  });
});

/**
 * The `autocomplete` and `dropdown` editors edit in a text field with a popup list, so they extend `TextEditor`.
 * They are no longer a `HandsontableEditor`, which owns a nested grid.
 */
describe('the base class of the list editors', () => {
  it('AutocompleteEditor extends TextEditor and not HandsontableEditor', () => {
    expect(AutocompleteEditor.prototype).toBeInstanceOf(TextEditor);
    expect(AutocompleteEditor.prototype).not.toBeInstanceOf(HandsontableEditor);
  });

  it('DropdownEditor extends AutocompleteEditor, so it is a TextEditor and not a HandsontableEditor', () => {
    expect(DropdownEditor.prototype).toBeInstanceOf(AutocompleteEditor);
    expect(DropdownEditor.prototype).toBeInstanceOf(TextEditor);
    expect(DropdownEditor.prototype).not.toBeInstanceOf(HandsontableEditor);
  });

  it('HandsontableEditor still extends TextEditor', () => {
    expect(HandsontableEditor.prototype).toBeInstanceOf(TextEditor);
  });

  it('an instance of AutocompleteEditor is not a HandsontableEditor', () => {
    const hot = {
      guid: 'ht_1234567890abcdef',
      rootDocument: document,
      rootWindow: window,
      rootElement: document.createElement('div'),
      addHook: jest.fn(),
      addHookOnce: jest.fn(),
      getSettings: () => ({ ariaTags: true }),
    };
    const editor = new AutocompleteEditor(hot);

    expect(editor).toBeInstanceOf(TextEditor);
    expect(editor).not.toBeInstanceOf(HandsontableEditor);
    expect(editor.htEditor).toBeUndefined();
    expect(editor.htContainer).toBeUndefined();
    expect(editor.htOptions).toBeUndefined();
  });
});
