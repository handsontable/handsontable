import Handsontable from '../../../base';
import { registerPlugin } from '../../registry';
import { Comments, META_COMMENT_VALUE, META_READONLY } from '../comments';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

describe('Comments plugin lifecycle', () => {
  let container;
  let hot;

  beforeAll(() => {
    registerPlugin(Comments);
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  it('can be switched off and on again', () => {
    hot = new Handsontable(container, {
      data: [['a']],
      comments: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    // The plugin owns a shortcut context, and the manager has no way to drop one — so a second
    // enable has to reuse the context rather than claim it again.
    expect(() => {
      hot.updateSettings({ comments: false });
      hot.updateSettings({ comments: true });
      hot.updateSettings({ comments: false });
      hot.updateSettings({ comments: true });
    }).not.toThrow();

    expect(hot.getPlugin('comments').enabled).toBe(true);
  });

  it('builds the textarea in a shared field and names it through the hidden label, with `ariaTags` off too', () => {
    hot = new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd']],
      colHeaders: ['Name', 'Note'],
      rowHeaders: true,
      comments: true,
      ariaTags: false,
      licenseKey: TEST_LICENSE_KEY,
    });

    const plugin = hot.getPlugin('comments');

    plugin.showAtCell(1, 1);

    const textarea = plugin.getEditorInputElement();
    const field = textarea.parentElement.parentElement;
    const label = field.querySelector('label');

    expect(textarea.classList.contains('htCommentTextArea')).toBe(true);
    expect(textarea.parentElement.classList.contains('ht-field__control')).toBe(true);
    expect(field.classList.contains('ht-field')).toBe(true);
    expect(field.parentElement.classList.contains('htComments')).toBe(true);
    expect(textarea.closest('.htCommentsContainer').classList.contains('handsontable')).toBe(false);
    expect(label.htmlFor).toBe(textarea.id);
    expect(label.textContent).toBe('Comment for Note, row 2');
    expect(textarea.hasAttribute('aria-label')).toBe(false);

    plugin.showAtCell(0, 0);

    expect(label.textContent).toBe('Comment for Name, row 1');
  });

  it('leaves one copy of its shortcuts behind after a re-enable', () => {
    hot = new Handsontable(container, {
      data: [['a']],
      comments: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    const context = () => hot.getShortcutManager().getContext('plugin:comments');
    const before = context().getShortcuts(['Escape']).length;

    hot.updateSettings({ comments: false });
    hot.updateSettings({ comments: true });

    expect(context().getShortcuts(['Escape']).length).toBe(before);
  });

  it('hands the keyboard back to the grid when disabled while its editor has focus', () => {
    hot = new Handsontable(container, {
      data: [['a']],
      comments: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    const manager = hot.getShortcutManager();

    hot.getPlugin('comments').showAtCell(0, 0);
    manager.setActiveContextName('plugin:comments');

    hot.updateSettings({ comments: false });

    expect(manager.getActiveContextName()).toBe('grid');
  });

  it('keeps one comment popup however many times it is enabled', () => {
    hot = new Handsontable(container, {
      data: [['a']],
      comments: true,
      cell: [{ row: 0, col: 0, comment: { value: 'Foo' } }],
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.updateSettings({ comments: false });
    hot.updateSettings({ comments: true });
    hot.updateSettings({ comments: false });
    hot.updateSettings({ comments: true });

    const plugin = hot.getPlugin('comments');

    expect(plugin.showAtCell(0, 0)).toBe(true);
    expect(document.querySelectorAll('.htCommentsContainer .htComments')).toHaveLength(1);

    plugin.hide();

    expect(plugin.getEditorInputElement().closest('.htComments').style.display).toBe('none');
  });

  it('keeps hiding the editor on theme changes after a disable/enable round trip', () => {
    hot = new Handsontable(container, {
      data: [['a']],
      comments: true,
      cell: [{ row: 0, col: 0, comment: { value: 'Foo' } }],
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.updateSettings({ comments: false });
    hot.updateSettings({ comments: true });

    const plugin = hot.getPlugin('comments');

    plugin.showAtCell(0, 0);
    hot.runHooks('afterSetTheme', 'ht-theme-main', false);

    expect(plugin.getEditorInputElement().closest('.htComments').style.display).toBe('none');
  });

  describe('reading comments at header coordinates', () => {
    beforeEach(() => {
      hot = new Handsontable(container, {
        data: [['a', 'b'], ['c', 'd']],
        comments: true,
        cell: [{ row: 0, col: 0, comment: { value: 'Foo' } }],
        licenseKey: TEST_LICENSE_KEY,
      });
    });

    it('returns undefined from getCommentAtCell() for a negative row or column', () => {
      const plugin = hot.getPlugin('comments');

      expect(() => plugin.getCommentAtCell(-1, 0)).not.toThrow();
      expect(plugin.getCommentAtCell(-1, 0)).toBeUndefined();
      expect(plugin.getCommentAtCell(0, -1)).toBeUndefined();
      expect(plugin.getCommentAtCell(-1, -1)).toBeUndefined();
    });

    it('returns undefined from getCommentMeta() for a negative row or column', () => {
      const plugin = hot.getPlugin('comments');

      expect(plugin.getCommentMeta(-1, 0, META_COMMENT_VALUE)).toBeUndefined();
      expect(plugin.getCommentMeta(0, -1, META_READONLY)).toBeUndefined();
    });

    it('returns undefined from getComment() when the range points at a header', () => {
      const plugin = hot.getPlugin('comments');

      plugin.setRange({ from: hot._createCellCoords(-1, 0) });

      expect(plugin.getComment()).toBeUndefined();

      plugin.setRange({ from: hot._createCellCoords(0, -1) });

      expect(plugin.getComment()).toBeUndefined();
    });

    it('keeps throwing from the write side for a header', () => {
      const plugin = hot.getPlugin('comments');

      expect(() => plugin.setCommentAtCell(-1, 0, 'x')).toThrow();
      expect(() => plugin.updateCommentMeta(0, -1, { [META_READONLY]: true })).toThrow();
      expect(() => plugin.removeCommentAtCell(-1, -1)).toThrow();
    });

    it('does not switch the shortcut context when the editor is focused on a header range', () => {
      const plugin = hot.getPlugin('comments');

      plugin.setRange({ from: hot._createCellCoords(-1, 0) });
      plugin.getEditorInputElement().dispatchEvent(new Event('focus'));

      expect(hot.getShortcutManager().getActiveContextName()).toBe('grid');
    });

    it('hides the open editor on undo when the range points at a header', () => {
      const plugin = hot.getPlugin('comments');

      plugin.showAtCell(0, 0);
      plugin.setRange({ from: hot._createCellCoords(-1, 0) });

      expect(() => hot.runHooks('afterUndo', {})).not.toThrow();
      expect(plugin.getEditorInputElement().closest('.htComments').style.display).toBe('none');
    });

    it('still returns the comment of a regular cell', () => {
      expect(hot.getPlugin('comments').getCommentAtCell(0, 0)).toBe('Foo');
    });
  });
});
