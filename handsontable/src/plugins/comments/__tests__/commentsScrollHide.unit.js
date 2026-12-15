import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

describe('Comments: the editor hides on the grid\'s own scroll', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    hot = new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd']],
      comments: true,
      cell: [{ row: 0, col: 1, comment: { value: 'A note' } }],
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * Whether the comment editor is on screen.
   *
   * @returns {boolean}
   */
  function isEditorVisible() {
    return document.querySelector('.htComments').style.display === 'block';
  }

  it('hides an open editor when the grid scrolls its cells', () => {
    hot.getPlugin('comments').showAtCell(0, 1);

    expect(isEditorVisible()).toBe(true);

    hot.runHooks('afterScroll');

    expect(isEditorVisible()).toBe(false);
  });

  it('hides once per scroll after the plugin was updated twice', () => {
    const plugin = hot.getPlugin('comments');

    hot.updateSettings({ comments: { displayDelay: 100 } });
    hot.updateSettings({ comments: { displayDelay: 200 } });
    plugin.showAtCell(0, 1);
    hot.runHooks('afterScroll');

    expect(isEditorVisible()).toBe(false);
    expect(plugin.showAtCell(0, 1)).toBe(true);

    hot.runHooks('afterScroll');

    expect(isEditorVisible()).toBe(false);
  });

  it('does nothing on a scroll once the plugin is disabled', () => {
    const plugin = hot.getPlugin('comments');
    const hide = jest.spyOn(plugin, 'hide');

    plugin.disablePlugin();
    hide.mockClear();

    expect(() => hot.runHooks('afterScroll')).not.toThrow();
    expect(hide).not.toHaveBeenCalled();
  });
});
