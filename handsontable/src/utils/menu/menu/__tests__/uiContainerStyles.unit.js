import Handsontable from '../../../../index';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';

/**
 * A menu whose `uiContainer` sits in another document (a grid in an iframe, its menus in the parent page) gets
 * the core styles in that document, as the nested grid of the menu gave them until 20.0.
 */
describe('Menu: the core styles in the document of a uiContainer', () => {
  let hot;
  let frame;

  afterEach(() => {
    hot?.destroy();
    hot = null;
    frame?.remove();
    document.body.innerHTML = '';
  });

  /**
   * Builds a grid whose context menu renders into a container of another document, and opens the menu.
   *
   * @param {object} [settings] More settings of the grid.
   * @returns {Document} The document of the container.
   */
  function openMenuInOtherDocument(settings = {}) {
    frame = document.body.appendChild(document.createElement('iframe'));

    const otherDocument = frame.contentDocument;
    const uiContainer = otherDocument.body.appendChild(otherDocument.createElement('div'));

    hot = new Handsontable(document.body.appendChild(document.createElement('div')), {
      data: [['A1']],
      licenseKey: TEST_LICENSE_KEY,
      contextMenu: { uiContainer },
      ...settings,
    });
    hot.selectCell(0, 0);
    hot.getPlugin('contextMenu').open({ top: 0, left: 0 });

    return otherDocument;
  }

  it('should inject the core styles into the document of the container', () => {
    const otherDocument = openMenuInOtherDocument();

    expect(hot.getPlugin('contextMenu').menu.container.ownerDocument).toBe(otherDocument);
    expect(otherDocument.getElementById('handsontable-core-styles')).not.toBeNull();
  });

  it('should inject nothing into that document with injectCoreCss off', () => {
    const otherDocument = openMenuInOtherDocument({ injectCoreCss: false });

    expect(otherDocument.getElementById('handsontable-core-styles')).toBeNull();
  });
});
