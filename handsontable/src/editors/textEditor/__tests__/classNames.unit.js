import { TextEditor } from '../textEditor';
import { PasswordEditor } from '../../passwordEditor';
import { HandsontableEditor } from '../../handsontableEditor';
import { AutocompleteEditor } from '../../autocompleteEditor';
import { DropdownEditor } from '../../dropdownEditor';

const makeHot = () => ({
  guid: 'ht_1234567890abcdef',
  rootDocument: document,
  rootWindow: window,
  rootElement: document.createElement('div'),
  addHook: jest.fn(),
  addHookOnce: jest.fn(),
  isRtl: () => false,
  getSettings: () => ({ ariaTags: true }),
});

describe('text editor class names', () => {
  describe('field and holder', () => {
    it.each([
      ['TextEditor', TextEditor],
      ['PasswordEditor', PasswordEditor],
      ['HandsontableEditor', HandsontableEditor],
      ['AutocompleteEditor', AutocompleteEditor],
      ['DropdownEditor', DropdownEditor],
    ])('%s gives the field and the holder both the new and the legacy class names', (name, EditorClass) => {
      const editor = new EditorClass(makeHot());

      expect(editor.TEXTAREA.classList.contains('ht-editor__input')).toBe(true);
      expect(editor.TEXTAREA.classList.contains('handsontableInput')).toBe(true);
      expect(editor.TEXTAREA_PARENT.classList.contains('ht-editor')).toBe(true);
      expect(editor.TEXTAREA_PARENT.classList.contains('handsontableInputHolder')).toBe(true);
    });
  });

  describe('the layer of an open editor', () => {
    class ListEditor extends TextEditor {
      usesListLayer() {
        return true;
      }
    }

    it('puts a plain text editor on the layer of the edited cell', () => {
      const editor = new TextEditor(makeHot());

      jest.spyOn(editor, 'getEditedCellsLayerClass').mockReturnValue('ht_clone_master');
      editor.showEditableElement();

      expect(editor.layerClass).toBe('ht_clone_master');
      expect(editor.TEXTAREA_PARENT.classList.contains('ht_clone_master')).toBe(true);
      expect(editor.TEXTAREA_PARENT.classList.contains('ht_editor_visible')).toBe(false);
    });

    it('puts an editor that shows a list on the layer above the overlays', () => {
      const editor = new ListEditor(makeHot());

      jest.spyOn(editor, 'getEditedCellsLayerClass').mockReturnValue('ht_clone_master');
      editor.showEditableElement();

      expect(editor.layerClass).toBe('ht_editor_visible');
      expect(editor.TEXTAREA_PARENT.classList.contains('ht_editor_visible')).toBe(true);
      expect(editor.TEXTAREA_PARENT.classList.contains('ht_clone_master')).toBe(false);
    });

    it('keeps a custom editor with a `handsontableEditor` child of the holder on the list layer (legacy)', () => {
      const editor = new TextEditor(makeHot());
      const child = document.createElement('div');

      child.className = 'handsontableEditor';
      editor.TEXTAREA_PARENT.appendChild(child);
      jest.spyOn(editor, 'getEditedCellsLayerClass').mockReturnValue('ht_clone_master');
      editor.showEditableElement();

      expect(editor.layerClass).toBe('ht_editor_visible');
      expect(editor.TEXTAREA_PARENT.classList.contains('ht_clone_master')).toBe(false);
    });

    it('ignores a `handsontableEditor` element deeper in the holder', () => {
      const editor = new TextEditor(makeHot());
      const child = document.createElement('div');
      const nested = document.createElement('div');

      nested.className = 'handsontableEditor';
      child.appendChild(nested);
      editor.TEXTAREA_PARENT.appendChild(child);
      jest.spyOn(editor, 'getEditedCellsLayerClass').mockReturnValue('ht_clone_master');
      editor.showEditableElement();

      expect(editor.layerClass).toBe('ht_clone_master');
    });

    it.each([
      ['TextEditor', TextEditor, false],
      ['PasswordEditor', PasswordEditor, false],
      ['AutocompleteEditor', AutocompleteEditor, true],
      ['DropdownEditor', DropdownEditor, true],
      ['HandsontableEditor', HandsontableEditor, true],
    ])('%s answers usesListLayer() with %s', (name, EditorClass, expected) => {
      const editor = new EditorClass(makeHot());

      jest.spyOn(editor, 'getEditedCellsLayerClass').mockReturnValue('ht_clone_master');
      editor.showEditableElement();

      expect(editor.usesListLayer()).toBe(expected);
      expect(editor.TEXTAREA_PARENT.classList.contains('ht_editor_visible')).toBe(expected);
    });
  });
});
