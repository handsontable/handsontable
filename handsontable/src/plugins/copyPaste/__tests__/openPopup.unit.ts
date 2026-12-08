import Handsontable from '../../../index';
import EventManager from '../../../eventManager';
import { registerCellType, TextCellType } from '../../../cellTypes';
import { registerPlugin } from '../../registry';
import { CopyPaste } from '../copyPaste';
import { createPopup } from '../../../utils/ui/popup/popup';
import type { HotInstance } from '../../../core/types';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerCellType(TextCellType);
registerPlugin(CopyPaste);

type CopyPastePlugin = {
  onCopy(e: unknown): void,
  onCut(e: unknown): void,
  onPaste(e: unknown): void,
  copy(): void,
  cut(): void,
  paste(text: string): void,
};

const containers: HTMLElement[] = [];

/**
 * Builds a mounted, listening grid with A1 selected, and a popup with a focus layer over it.
 *
 * @returns {object} The grid, its plugin, the popup, and the hook spies.
 */
function setup() {
  const container = document.createElement('div');
  const beforeCopy = jest.fn();
  const beforeCut = jest.fn();

  document.body.appendChild(container);
  containers.push(container);

  const hot = new Handsontable(container, {
    data: [['A1', 'B1'], ['A2', 'B2']],
    licenseKey: TEST_LICENSE_KEY,
    copyPaste: true,
    beforeCopy,
    beforeCut,
  });
  const content = document.createElement('button');
  const popup = createPopup({
    rootDocument: document,
    eventManager: new EventManager({}),
    ariaTags: true,
    hot: hot as unknown as HotInstance,
    id: 'panel',
    content,
    getAnchor: () => container,
    profile: { position: 'absolute', place: () => {} },
    focus: { shortcutsContextName: 'popup:panel', focusOnOpen: () => content.focus() },
  });

  hot.selectCell(0, 0);
  hot.listen();

  return { hot, plugin: hot.getPlugin('copyPaste') as unknown as CopyPastePlugin, popup, beforeCopy, beforeCut };
}

/**
 * Builds a native-shaped clipboard event that targets the document body.
 *
 * @param {object} [flavors] The flavors the clipboard carries.
 * @returns {object} The event.
 */
function createClipboardEvent(flavors: Record<string, string> = {}) {
  return {
    clipboardData: {
      types: Object.keys(flavors),
      getData: (type: string) => flavors[type] ?? '',
      setData() {},
    },
    target: document.body,
    defaultPrevented: false,
    preventDefault: jest.fn(),
    composedPath: () => [],
  };
}

describe('CopyPaste under an open popup with a focus layer', () => {
  beforeEach(() => {
    jest.spyOn(document, 'hasFocus').mockReturnValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    containers.splice(0).forEach(container => container.remove());
  });

  it('should leave the cells alone on a native paste, and paste again once the popup closed', () => {
    const { hot, plugin, popup } = setup();

    popup.open();

    const event = createClipboardEvent({ 'text/plain': 'x' });

    plugin.onPaste(event);

    expect(hot.isListening()).toBe(true);
    expect(hot.getDataAtCell(0, 0)).toBe('A1');
    expect(event.preventDefault).not.toHaveBeenCalled();

    popup.close('api');
    hot.listen();
    plugin.onPaste(createClipboardEvent({ 'text/plain': 'x' }));

    expect(hot.getDataAtCell(0, 0)).toBe('x');

    popup.destroy();
    hot.destroy();
  });

  it('should leave the cells alone on a native cut', () => {
    const { hot, plugin, popup, beforeCut } = setup();

    popup.open();

    const event = createClipboardEvent();

    plugin.onCut(event);

    expect(beforeCut).not.toHaveBeenCalled();
    expect(hot.getDataAtCell(0, 0)).toBe('A1');
    expect(event.preventDefault).not.toHaveBeenCalled();

    popup.destroy();
    hot.destroy();
  });

  it('should leave a native copy to the browser', () => {
    const { hot, plugin, popup, beforeCopy } = setup();

    popup.open();

    const event = createClipboardEvent();

    plugin.onCopy(event);

    expect(beforeCopy).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();

    popup.destroy();
    hot.destroy();
  });

  it('should still copy and cut when a menu command asked for it', () => {
    const { hot, plugin, popup, beforeCopy, beforeCut } = setup();

    popup.open();
    // `copy()` and `cut()` mark the next event as theirs, as the context menu items do.
    // jsdom has no `execCommand`; the event it would fire is sent by hand below.
    Object.defineProperty(document, 'execCommand', { value: () => true, configurable: true });
    plugin.copy();
    plugin.onCopy(createClipboardEvent());
    plugin.cut();
    plugin.onCut(createClipboardEvent());

    expect(beforeCopy).toHaveBeenCalledTimes(1);
    expect(beforeCut).toHaveBeenCalledTimes(1);
    expect(hot.getDataAtCell(0, 0)).toBeNull();

    delete (document as unknown as Record<string, unknown>).execCommand;
    popup.destroy();
    hot.destroy();
  });

  it('should still write a paste made through the API', () => {
    const { hot, plugin, popup } = setup();

    popup.open();
    plugin.paste('x');

    expect(hot.getDataAtCell(0, 0)).toBe('x');

    popup.destroy();
    hot.destroy();
  });
});
