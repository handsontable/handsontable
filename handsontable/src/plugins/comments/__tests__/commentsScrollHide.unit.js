import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

describe('Comments: the editor follows the grid\'s own scroll', () => {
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

  /**
   * Scrolls the grid's holder and waits for the frame the editor follows it in.
   *
   * @returns {Promise<void>}
   */
  function scrollGrid() {
    hot.rootElement.querySelector('.wtHolder').dispatchEvent(new Event('scroll'));

    return new Promise(resolve => requestAnimationFrame(() => resolve()));
  }

  it('keeps an open editor when the grid scrolls its cells', async() => {
    hot.getPlugin('comments').showAtCell(0, 1);

    expect(isEditorVisible()).toBe(true);

    await scrollGrid();

    expect(isEditorVisible()).toBe(true);
  });

  it('places the editor once per scroll after the plugin was updated twice', async() => {
    const plugin = hot.getPlugin('comments');

    hot.updateSettings({ comments: { displayDelay: 100 } });
    hot.updateSettings({ comments: { displayDelay: 200 } });
    plugin.showAtCell(0, 1);

    const placements = jest.spyOn(plugin, 'getCommentMeta');

    await scrollGrid();

    expect(placements.mock.calls.filter(([,, key]) => key === 'style')).toHaveLength(1);
  });

  it('does nothing on a scroll once the plugin is disabled', async() => {
    const plugin = hot.getPlugin('comments');
    const hide = jest.spyOn(plugin, 'hide');

    plugin.disablePlugin();
    hide.mockClear();

    expect(() => hot.runHooks('afterScroll')).not.toThrow();
    await scrollGrid();
    expect(hide).not.toHaveBeenCalled();
  });
});
