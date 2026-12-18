import { createFocusScopeManager, isFocusScopeEnabled, refreshFocusCatchers } from '../scopeManager';
import type { FocusScopeManager } from '../scopeManager';
import type { HotInstance } from '../../core/types';
import { FOCUS_LAYER_ATTRIBUTE } from '../../utils/ui/popup/marker';
import { isInGridScope } from '../scopes/grid';

/**
 * Builds the smallest instance the scope manager reads: a shortcut manager that remembers the active
 * context, and the document and window the event listener and the focus catchers attach to.
 *
 * The grid's root element is built too, but it is not placed in the container: a test that wants the
 * grid scope's layout appends it there before it registers the scope.
 *
 * @returns {{ manager: FocusScopeManager, container: HTMLElement, root: HTMLElement,
 * getActiveContextName: function(): string, setActiveContextName: function(string): void }}
 */
function makeManager() {
  const wrapper = document.createElement('div');
  const container = document.createElement('div');
  const root = document.createElement('div');

  const portal = document.createElement('div');

  root.className = 'ht-wrapper handsontable';
  root.setAttribute('role', 'treegrid');
  // The class the core gives every grid's wrapper.
  wrapper.className = 'ht-root-wrapper';
  wrapper.appendChild(container);
  document.body.appendChild(wrapper);
  document.body.appendChild(portal);

  let activeContextName = 'grid';
  const context = { setFallbackContext: jest.fn() };
  const hot = {
    rootDocument: document,
    rootWindow: window,
    rootElement: root,
    rootWrapperElement: wrapper,
    rootPortalElement: portal,
    getShortcutManager: () => ({
      getOrCreateContext: () => context,
      getContext: () => context,
      getActiveContextName: () => activeContextName,
      setActiveContextName: (name: string) => {
        activeContextName = name;
      },
    }),
    listening: false,
    listen: jest.fn(function(this: { listening: boolean }) {
      this.listening = true;
    }),
    unlisten: jest.fn(function(this: { listening: boolean }) {
      this.listening = false;
    }),
    isListening() {
      return this.listening;
    },
    activeEditor: undefined,
    getActiveEditor() {
      return this.activeEditor;
    },
  } as unknown as HotInstance;

  return {
    hot,
    portal,
    root,
    manager: createFocusScopeManager(hot),
    container,
    getActiveContextName: () => activeContextName,
    setActiveContextName: (name: string) => {
      activeContextName = name;
    },
    setActiveEditor: (editor: { isOpened(): boolean, TD: HTMLElement | null } | undefined) => {
      (hot as unknown as { activeEditor: unknown }).activeEditor = editor;
    },
  };
}

describe('FocusScopeManager#activateScope', () => {
  let manager: FocusScopeManager;
  let onActivate: jest.Mock;

  beforeEach(() => {
    const made = makeManager();

    manager = made.manager;
    onActivate = jest.fn();

    manager.registerScope('grid', made.container, { onActivate });
  });

  afterEach(() => {
    manager.destroy();
    document.body.replaceChildren();
  });

  it('should call `onActivate` once when the scope is activated twice from an unknown source', () => {
    manager.activateScope('grid');
    manager.activateScope('grid');

    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it('should call `onActivate` once when the scope is activated twice by a click', () => {
    manager.activateScope('grid', 'click');
    manager.activateScope('grid', 'click');

    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it('should call `onActivate` again for a scope already active when the focus returns through the top catcher', () => {
    manager.activateScope('grid', 'tab_from_above');
    manager.activateScope('grid', 'tab_from_above');

    expect(onActivate).toHaveBeenCalledTimes(2);
    expect(onActivate).toHaveBeenLastCalledWith('tab_from_above');
    expect(manager.getActiveScopeId()).toBe('grid');
  });

  it('should call `onActivate` again for a scope already active when the focus returns through the bottom catcher', () => {
    manager.activateScope('grid', 'tab_from_below');
    manager.activateScope('grid', 'tab_from_below');

    expect(onActivate).toHaveBeenCalledTimes(2);
    expect(onActivate).toHaveBeenLastCalledWith('tab_from_below');
  });

  it('should keep ignoring repeated `click` and `unknown` activations after a Tab re-entry', () => {
    manager.activateScope('grid', 'tab_from_above');
    manager.activateScope('grid', 'tab_from_above');
    manager.activateScope('grid', 'click');
    manager.activateScope('grid');

    expect(onActivate).toHaveBeenCalledTimes(2);
  });

  it('should deactivate the previously active scope when another scope is entered through a catcher', () => {
    const otherContainer = document.createElement('div');
    const onDeactivate = jest.fn();
    const onActivateOther = jest.fn();

    document.body.appendChild(otherContainer);
    manager.registerScope('other', otherContainer, { onActivate: onActivateOther, onDeactivate });
    manager.activateScope('other');
    manager.activateScope('grid', 'tab_from_above');

    expect(onDeactivate).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(manager.getActiveScopeId()).toBe('grid');
  });

  it('should leave the shortcuts context alone on a Tab re-entry and keep the displaced name', () => {
    const made = makeManager();
    const onDeactivate = jest.fn();

    try {
      made.manager.registerScope('plugin', made.container, {
        shortcutsContextName: 'plugin',
        onDeactivate,
      });
      made.manager.activateScope('plugin', 'tab_from_above');

      // Something else takes the keyboard while the focus is away, an editor left open for example.
      made.setActiveContextName('editor');
      made.manager.activateScope('plugin', 'tab_from_above');

      expect(made.getActiveContextName()).toBe('editor');
      expect(onDeactivate).not.toHaveBeenCalled();

      made.setActiveContextName('plugin');
      made.manager.deactivateScope('plugin');

      expect(onDeactivate).toHaveBeenCalledTimes(1);
      expect(made.getActiveContextName()).toBe('grid');
    } finally {
      made.manager.destroy();
    }
  });

  it('should keep the context of an open editor whose cell is inside the scope it activates for the first time', () => {
    const made = makeManager();
    const cell = document.createElement('td');
    const field = document.createElement('textarea');
    let isOpened = true;

    made.container.append(cell, field);

    try {
      made.manager.registerScope('grid', made.container);
      made.setActiveEditor({ isOpened: () => isOpened, TD: cell });
      made.setActiveContextName('editor');

      // The editor's field taking the focus is what activates the scope for the first time.
      field.focus();

      expect(made.manager.getActiveScopeId()).toBe('grid');
      expect(made.getActiveContextName()).toBe('editor');

      // The editor closes and gives the context back. A later rollback must not restore the editor's context.
      isOpened = false;
      made.setActiveContextName('grid');
      made.manager.deactivateScope('grid');

      expect(made.getActiveContextName()).toBe('grid');
    } finally {
      made.manager.destroy();
    }
  });

  it('should take the context from an open editor whose cell is outside the scope it activates', () => {
    const made = makeManager();
    const cell = document.createElement('td');
    const otherContainer = document.createElement('div');

    made.container.appendChild(cell);
    document.body.appendChild(otherContainer);

    try {
      made.manager.registerScope('plugin', otherContainer, { shortcutsContextName: 'plugin' });
      made.setActiveEditor({ isOpened: () => true, TD: cell });
      made.setActiveContextName('editor');

      made.manager.activateScope('plugin');

      expect(made.getActiveContextName()).toBe('plugin');

      made.manager.deactivateScope('plugin');

      expect(made.getActiveContextName()).toBe('editor');
    } finally {
      made.manager.destroy();
    }
  });

  it('should keep the displaced name it recorded before when an open editor holds the context on re-activation', () => {
    const made = makeManager();
    const cell = document.createElement('td');
    const field = document.createElement('textarea');
    const outside = document.createElement('button');
    let isOpened = false;

    made.container.append(cell, field);
    document.body.appendChild(outside);

    try {
      made.manager.registerScope('grid', made.container);
      made.setActiveEditor({ isOpened: () => isOpened, TD: cell });
      // A context other than the default, so keeping the recorded name and recording the default differ.
      made.setActiveContextName('plugin:x');
      made.manager.activateScope('grid');

      expect(made.getActiveContextName()).toBe('grid');

      // A focus event outside every scope stands the scope aside and keeps the displaced name.
      outside.focus();

      expect(made.manager.getActiveScopeId()).toBe(null);

      isOpened = true;
      made.setActiveContextName('editor');
      field.focus();

      expect(made.manager.getActiveScopeId()).toBe('grid');
      expect(made.getActiveContextName()).toBe('editor');

      isOpened = false;
      made.setActiveContextName('grid');
      made.manager.deactivateScope('grid');

      expect(made.getActiveContextName()).toBe('plugin:x');
    } finally {
      made.manager.destroy();
    }
  });

  it('should take the context from a plugin while an editor is open and its cell is inside the scope', () => {
    const made = makeManager();
    const cell = document.createElement('td');

    made.container.appendChild(cell);

    try {
      made.manager.registerScope('grid', made.container);
      made.setActiveEditor({ isOpened: () => true, TD: cell });
      made.setActiveContextName('plugin:x');

      made.manager.activateScope('grid');

      expect(made.getActiveContextName()).toBe('grid');

      made.manager.deactivateScope('grid');

      expect(made.getActiveContextName()).toBe('plugin:x');
    } finally {
      made.manager.destroy();
    }
  });

  it('should record the default context when a scope with its own context keeps the context of an open editor', () => {
    const made = makeManager();
    const app = document.createElement('div');
    const cell = document.createElement('td');
    const field = document.createElement('textarea');
    let isOpened = true;

    made.container.append(cell, field);
    made.container.replaceWith(app);
    app.appendChild(made.container);

    try {
      // The grid's scope is disabled, so the application's scope that wraps it takes the focus of the field.
      made.manager.registerScope('grid', made.container, { runOnlyIf: () => false });
      made.manager.registerScope('app', app, { shortcutsContextName: 'app' });
      made.setActiveEditor({ isOpened: () => isOpened, TD: cell });
      made.setActiveContextName('editor');

      field.focus();

      expect(made.manager.getActiveScopeId()).toBe('app');
      expect(made.getActiveContextName()).toBe('editor');

      // The editor closes and hands the keyboard to the grid, and the application takes it back.
      isOpened = false;
      made.setActiveContextName('app');
      made.manager.deactivateScope('app');

      expect(made.getActiveContextName()).toBe('grid');
    } finally {
      made.manager.destroy();
    }
  });

  it('should give the context to a scope wrapping the grid when the focus leaves the grid for its own field', () => {
    const made = makeManager();
    const app = document.createElement('div');
    const cell = document.createElement('td');
    const appField = document.createElement('input');

    made.container.appendChild(cell);
    made.container.replaceWith(app);
    app.append(made.container, appField);

    try {
      made.manager.registerScope('grid', made.container);
      made.manager.registerScope('app', app, { shortcutsContextName: 'app' });
      made.setActiveEditor({ isOpened: () => true, TD: cell });
      made.setActiveContextName('editor');

      // The editor is left open while the focus moves to the application's field outside the grid.
      appField.focus();

      expect(made.manager.getActiveScopeId()).toBe('app');
      expect(made.getActiveContextName()).toBe('app');
    } finally {
      made.manager.destroy();
    }
  });

  it('should keep the context of an open editor when the API activates the scope with the focus outside it', () => {
    const made = makeManager();
    const cell = document.createElement('td');
    const outside = document.createElement('button');

    made.container.appendChild(cell);
    document.body.appendChild(outside);

    try {
      made.manager.registerScope('grid', made.container);
      made.setActiveEditor({ isOpened: () => true, TD: cell });
      made.setActiveContextName('editor');
      outside.focus();

      // The notification region hands the keyboard back this way, before the focus leaves it.
      made.manager.activateScope('grid');

      expect(made.manager.getActiveScopeId()).toBe('grid');
      expect(made.getActiveContextName()).toBe('editor');
    } finally {
      made.manager.destroy();
    }
  });

  it('should restore the default context, not a closed editor\'s, after a scope wrapping the grid took it', () => {
    [undefined, 'app'].forEach((appContextName) => {
      const made = makeManager();
      const app = document.createElement('div');
      const cell = document.createElement('td');
      const otherCell = document.createElement('input');
      const appField = document.createElement('input');

      made.container.append(cell, otherCell);
      made.container.replaceWith(app);
      app.append(made.container, appField);

      try {
        made.manager.registerScope('grid', made.container);
        made.manager.registerScope('app', app, { shortcutsContextName: appContextName });
        made.setActiveEditor({ isOpened: () => true, TD: cell });
        made.setActiveContextName('editor');
        appField.focus();

        // A click on another cell closes the editor, and a dialog then takes the keyboard and gives it back.
        made.setActiveEditor({ isOpened: () => false, TD: cell });
        otherCell.focus();

        expect(made.manager.getActiveScopeId()).toBe('grid');

        made.manager.deactivateScope('grid');

        expect(made.getActiveContextName()).toBe('grid');
      } finally {
        made.manager.destroy();
      }
    });
  });

  it('should restore the default context when the application deactivates its scope after the editor closed', () => {
    [undefined, 'app'].forEach((appContextName) => {
      const made = makeManager();
      const app = document.createElement('div');
      const cell = document.createElement('td');
      const appField = document.createElement('input');

      made.container.appendChild(cell);
      made.container.replaceWith(app);
      app.append(made.container, appField);

      try {
        made.manager.registerScope('grid', made.container);
        made.manager.registerScope('app', app, { shortcutsContextName: appContextName });
        made.setActiveEditor({ isOpened: () => true, TD: cell });
        made.setActiveContextName('editor');
        appField.focus();
        made.setActiveEditor({ isOpened: () => false, TD: cell });
        made.manager.deactivateScope('app');

        expect(made.getActiveContextName()).toBe('grid');
      } finally {
        made.manager.destroy();
      }
    });
  });

  it('should give the editor its context back when the focus returns from the scope wrapping the grid', () => {
    const made = makeManager();
    const app = document.createElement('div');
    const cell = document.createElement('td');
    const editorField = document.createElement('textarea');
    const appField = document.createElement('input');

    made.container.append(cell, editorField);
    made.container.replaceWith(app);
    app.append(made.container, appField);

    try {
      made.manager.registerScope('grid', made.container);
      made.manager.registerScope('app', app, { shortcutsContextName: 'app' });
      made.setActiveEditor({ isOpened: () => true, TD: cell });
      made.setActiveContextName('editor');
      appField.focus();

      expect(made.getActiveContextName()).toBe('app');

      editorField.focus();

      expect(made.manager.getActiveScopeId()).toBe('grid');
      expect(made.getActiveContextName()).toBe('editor');
    } finally {
      made.manager.destroy();
    }
  });

  it('should keep the context of an open editor when the focus reads as a shadow host that wraps the grid', () => {
    const made = makeManager();
    const app = document.createElement('div');
    const host = document.createElement('div');
    const cell = document.createElement('td');
    const editorField = document.createElement('textarea');

    // A closed shadow root stands in for Lightning Web Security, which reports the focus on the host.
    const shadowRoot = host.attachShadow({ mode: 'closed' });

    made.root.append(cell, editorField);
    made.container.appendChild(made.root);
    made.container.replaceWith(app);
    shadowRoot.appendChild(made.container);
    app.appendChild(host);

    try {
      made.manager.registerScope('grid', made.container);
      made.manager.registerScope('app', app, { shortcutsContextName: 'app' });
      made.setActiveEditor({ isOpened: () => true, TD: cell });
      made.setActiveContextName('editor');
      editorField.focus();
      made.manager.activateScope('app');

      expect(made.manager.getActiveScopeId()).toBe('app');
      expect(made.getActiveContextName()).toBe('editor');
    } finally {
      made.manager.destroy();
    }
  });

  it('should take the scope context when no editor is open, the editor is closed, or it has no cell', () => {
    const made = makeManager();
    const cell = document.createElement('td');

    made.container.appendChild(cell);

    try {
      made.manager.registerScope('grid', made.container);

      [undefined, { isOpened: () => false, TD: cell }, { isOpened: () => true, TD: null }].forEach((editor) => {
        made.setActiveEditor(editor);
        made.setActiveContextName('editor');
        made.manager.activateScope('grid');

        expect(made.getActiveContextName()).toBe('grid');

        made.manager.deactivateScope('grid');
      });
    } finally {
      made.manager.destroy();
    }
  });
});

describe('isFocusScopeEnabled', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('should answer whether a registered scope is enabled, and `false` for an unknown scope or a destroyed manager', () => {
    const made = makeManager();
    let enabled = true;

    made.manager.registerScope('grid', made.container, { runOnlyIf: () => enabled });

    expect(isFocusScopeEnabled(made.hot, 'grid')).toBe(true);
    expect(isFocusScopeEnabled(made.hot, 'other')).toBe(false);

    enabled = false;

    expect(isFocusScopeEnabled(made.hot, 'grid')).toBe(false);

    enabled = true;
    made.manager.destroy();

    expect(isFocusScopeEnabled(made.hot, 'grid')).toBe(false);
  });
});

describe('FocusScopeManager focus catchers', () => {
  let manager: FocusScopeManager;
  let container: HTMLElement;
  let portal: HTMLElement;
  let hot: HotInstance;

  const catchers = () => Array.from(document.querySelectorAll<HTMLElement>('.htFocusCatcher'));
  const focusIn = (parent: HTMLElement, host: HTMLElement) => {
    const target = document.createElement('div');

    target.tabIndex = -1;
    parent.appendChild(target);
    host.appendChild(parent);
    target.focus();

    return target;
  };
  const makeMenu = () => {
    const menu = document.createElement('div');

    menu.className = 'htMenu';

    return menu;
  };

  beforeEach(() => {
    const made = makeManager();

    manager = made.manager;
    container = made.container;
    portal = made.portal;
    hot = made.hot;
    manager.registerScope('grid', container);
    manager.activateScope('grid');
  });

  afterEach(() => {
    manager.destroy();
    document.body.replaceChildren();
  });

  it('should arm the catchers while the focus is outside the active scope (control)', () => {
    focusIn(document.createElement('div'), document.body);
    manager.deactivateScope('grid');

    expect(catchers()).toHaveLength(2);
    expect(catchers().map(catcher => catcher.tabIndex)).toEqual([0, 0]);
  });

  it('should keep the catchers out of the Tab order while a menu of the instance holds the focus', () => {
    focusIn(makeMenu(), portal);
    manager.deactivateScope('grid');

    expect(catchers().map(catcher => catcher.tabIndex)).toEqual([-1, -1]);
  });

  it('should keep the catchers out of the Tab order while a popup with a focus layer holds the focus', () => {
    const popup = document.createElement('div');

    // The marker of the shared UI layer's popup (`utils/ui/popup/marker.ts`), with no `htMenu` class.
    popup.setAttribute(FOCUS_LAYER_ATTRIBUTE, '');
    focusIn(popup, portal);
    manager.deactivateScope('grid');

    expect(catchers().map(catcher => catcher.tabIndex)).toEqual([-1, -1]);
  });

  it('should keep the catchers out of the Tab order while such a popup inside the grid\'s element holds the focus', () => {
    const popup = document.createElement('div');

    // An editor list renders inside the grid's own element (`container: hot.rootElement`).
    popup.setAttribute(FOCUS_LAYER_ATTRIBUTE, '');
    // The grid's scope leaves such a popup out, as the real one does.
    manager.unregisterScope('grid');
    manager.registerScope('grid', container, {
      contains: (target: HTMLElement) => isInGridScope(container, portal, target),
    });
    focusIn(popup, container);
    manager.deactivateScope('grid');

    expect(catchers().map(catcher => catcher.tabIndex)).toEqual([-1, -1]);
  });

  it('should keep them armed while a popup of a grid nested in a cell holds the focus', () => {
    const nestedWrapper = document.createElement('div');
    const popup = document.createElement('div');

    // Another instance built inside a cell: its wrapper sits in this grid's, and a popup rendered
    // in its element is its own, not this grid's.
    nestedWrapper.className = 'ht-root-wrapper';
    container.appendChild(nestedWrapper);
    popup.setAttribute(FOCUS_LAYER_ATTRIBUTE, '');
    manager.unregisterScope('grid');
    manager.registerScope('grid', container, {
      contains: (target: HTMLElement) => isInGridScope(container, portal, target),
    });
    focusIn(popup, nestedWrapper);
    manager.deactivateScope('grid');

    expect(catchers().map(catcher => catcher.tabIndex)).toEqual([0, 0]);
  });

  it('should keep them armed while a popup without a focus layer holds an element with the focus', () => {
    const popup = document.createElement('div');

    popup.className = 'ht-popup';
    focusIn(popup, portal);
    manager.deactivateScope('grid');

    expect(catchers().map(catcher => catcher.tabIndex)).toEqual([0, 0]);
  });

  it('should keep them armed while a menu of another instance holds the focus', () => {
    focusIn(makeMenu(), document.body);
    manager.deactivateScope('grid');

    expect(catchers().map(catcher => catcher.tabIndex)).toEqual([0, 0]);
  });

  it('should arm them again when the menu is gone and the focus fell outside every scope', () => {
    const target = focusIn(makeMenu(), portal);

    manager.deactivateScope('grid');
    expect(catchers().map(catcher => catcher.tabIndex)).toEqual([-1, -1]);

    target.parentElement!.remove();
    refreshFocusCatchers(hot);

    expect(catchers().map(catcher => catcher.tabIndex)).toEqual([0, 0]);
  });

  it('should leave an instance with no scope manager alone', () => {
    expect(() => refreshFocusCatchers({} as HotInstance)).not.toThrow();
  });
});

describe('FocusScopeManager click outside every scope', () => {
  let manager: FocusScopeManager;
  let container: HTMLElement;
  let hot: HotInstance;
  let pageButton: HTMLButtonElement;
  let insideButton: HTMLButtonElement;

  beforeEach(() => {
    const made = makeManager();

    manager = made.manager;
    container = made.container;
    hot = made.hot;
    insideButton = document.createElement('button');
    container.appendChild(insideButton);
    pageButton = document.createElement('button');
    document.body.appendChild(pageButton);
    manager.registerScope('grid', container);
    manager.activateScope('grid');
  });

  afterEach(() => {
    manager.destroy();
    document.body.replaceChildren();
  });

  it('should deactivate the scope and unlisten when the focus was inside before the click and stayed', () => {
    // A toolbar whose mousedown prevents default, or a synthetic click: the focus never moved.
    insideButton.focus();
    manager.activateScope('grid');
    hot.listen();
    (hot.unlisten as jest.Mock).mockClear();

    pageButton.click();

    expect(manager.getActiveScopeId()).toBeNull();
    expect(hot.unlisten).toHaveBeenCalled();
    expect(hot.isListening()).toBe(false);
  });

  it('should keep the scope and listen when the click\'s own handler moved the focus into the scope', () => {
    // A toolbar button whose handler selects a cell (or opens a dialog that focuses its button).
    pageButton.focus();
    manager.activateScope('grid');
    pageButton.addEventListener('click', () => insideButton.focus());
    (hot.unlisten as jest.Mock).mockClear();

    pageButton.click();

    expect(manager.getActiveScopeId()).toBe('grid');
    expect(hot.unlisten).not.toHaveBeenCalled();
    expect(hot.isListening()).toBe(true);
  });

  it('should keep the scope when the handler made the grid listen with the focus already inside', () => {
    // `selectCell()` on the cell that already holds the focus: the focus did not move, but the grid listens.
    insideButton.focus();
    manager.activateScope('grid');
    hot.unlisten();
    pageButton.addEventListener('click', () => hot.listen());

    pageButton.click();

    expect(manager.getActiveScopeId()).toBe('grid');
    expect(hot.isListening()).toBe(true);
  });

  it('should keep the scope when the handler gave the focus back to the grid\'s document', () => {
    // A button in the parent page of a grid in an iframe: the press took the focus to the parent page, and the
    // handler selects the cell that had the focus before, so neither the focused element nor the listening
    // state changes.
    const hasFocus = jest.spyOn(document, 'hasFocus').mockReturnValue(false);

    insideButton.focus();
    manager.activateScope('grid');
    hot.listen();
    pageButton.addEventListener('click', () => hasFocus.mockReturnValue(true));
    (hot.unlisten as jest.Mock).mockClear();

    pageButton.click();

    expect(manager.getActiveScopeId()).toBe('grid');
    expect(hot.unlisten).not.toHaveBeenCalled();
    hasFocus.mockRestore();
  });

  it('should deactivate the scope when the grid\'s document stays without the focus', () => {
    const hasFocus = jest.spyOn(document, 'hasFocus').mockReturnValue(false);

    insideButton.focus();
    manager.activateScope('grid');
    hot.listen();
    (hot.unlisten as jest.Mock).mockClear();

    pageButton.click();

    expect(manager.getActiveScopeId()).toBeNull();
    expect(hot.unlisten).toHaveBeenCalled();
    hasFocus.mockRestore();
  });

  it('should hand the keyboard to the grid the click landed in when the focus stays in another grid', () => {
    const other = makeManager();
    const otherHot = other.hot;
    const otherArea = document.createElement('div');

    other.container.appendChild(otherArea);
    other.manager.registerScope('grid', other.container);

    insideButton.focus();
    manager.activateScope('grid');
    hot.listen();
    (hot.unlisten as jest.Mock).mockClear();

    // A press on grid B's non-cell area: B's mousedown prevents default, so the focus stays in grid A.
    otherArea.click();

    expect(manager.getActiveScopeId()).toBeNull();
    expect(hot.unlisten).toHaveBeenCalled();
    expect(hot.isListening()).toBe(false);
    expect(other.manager.getActiveScopeId()).toBe('grid');
    expect(otherHot.isListening()).toBe(true);

    other.manager.destroy();
  });
});

describe('FocusScopeManager with the grid root as the Tab entry from above', () => {
  let manager: FocusScopeManager;
  let container: HTMLElement;
  let portal: HTMLElement;
  let root: HTMLElement;
  let onActivate: jest.Mock;

  const topCatcher = () => container.firstElementChild as HTMLElement;
  const bottomCatcher = () => container.lastElementChild as HTMLElement;
  const focusOutside = () => {
    const outside = document.createElement('button');

    document.body.appendChild(outside);
    outside.focus();

    return outside;
  };
  const pressKey = (key: string, modifiers: KeyboardEventInit = {}) => {
    document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...modifiers }));
  };
  const leaveGrid = () => {
    manager.activateScope('grid');
    focusOutside();
    manager.deactivateScope('grid');
    onActivate.mockClear();
  };
  const focusCell = () => {
    const cell = document.createElement('div');

    cell.tabIndex = -1;
    root.appendChild(cell);
    cell.focus();

    return cell;
  };

  beforeEach(() => {
    const made = makeManager();

    manager = made.manager;
    container = made.container;
    portal = made.portal;
    root = made.root;
    onActivate = jest.fn();
    container.appendChild(root);
    manager.registerScope('grid', container, { onActivate });
  });

  afterEach(() => {
    manager.destroy();
    document.body.replaceChildren();
  });

  it('should arm the root, not the top catcher, while the focus is outside the grid', () => {
    manager.activateScope('grid');
    focusOutside();
    manager.deactivateScope('grid');

    expect(topCatcher().hasAttribute('tabindex')).toBe(false);
    expect(root.getAttribute('tabindex')).toBe('0');
    expect(root.dataset.htFocusSource).toBe('tab_from_above');
    expect(bottomCatcher().tabIndex).toBe(0);
  });

  it('should take the root out of the Tab order when Tab is pressed with the focus inside the grid', () => {
    manager.activateScope('grid');
    focusOutside();
    manager.deactivateScope('grid');
    focusCell();
    document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));

    expect(topCatcher().hasAttribute('tabindex')).toBe(false);
    expect(root.hasAttribute('tabindex')).toBe(false);
    expect(root.hasAttribute('data-ht-focus-source')).toBe(false);
    expect(bottomCatcher().tabIndex).toBe(-1);
  });

  it('should activate the grid scope with the `tab_from_above` source when a Tab press moves the focus to ' +
    'the armed root', () => {
    leaveGrid();

    pressKey('Tab');
    root.focus();

    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledWith('tab_from_above');
  });

  it('should read the root\'s source for a Shift+Tab press that moves the focus to the armed root', () => {
    leaveGrid();

    pressKey('Tab', { shiftKey: true });
    root.focus();

    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledWith('tab_from_above');
  });

  it('should not read a focus that no key press brought to the armed root as a Tab entry', () => {
    leaveGrid();

    root.focus();

    expect(document.activeElement).toBe(root);
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledWith('unknown');
  });

  it('should not read a focus on the armed root as a Tab entry once the Tab key is released', () => {
    leaveGrid();

    pressKey('Tab');
    document.documentElement.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab', bubbles: true }));
    root.focus();

    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledWith('unknown');
  });

  it('should not read a focus on the armed root as a Tab entry after another key follows the Tab press', () => {
    leaveGrid();

    pressKey('Tab');
    pressKey('a');
    root.focus();

    expect(onActivate).toHaveBeenCalledWith('unknown');
  });

  it('should read a focus on the armed root as a Tab entry when a handler of the same Tab press moved the ' +
    'focus somewhere else first', () => {
    leaveGrid();

    pressKey('Tab');
    focusOutside();
    root.focus();

    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledWith('tab_from_above');
  });

  it('should not read a focus on the armed root as a Tab entry after a pointer press follows the Tab press', () => {
    leaveGrid();

    pressKey('Tab');
    document.documentElement.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    document.documentElement.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    root.focus();

    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledWith('unknown');
  });

  it('should not read a focus on the armed root as a Tab entry after the window lost the focus during ' +
    'the Tab press and got it back on the same element', () => {
    leaveGrid();
    root.focus();
    onActivate.mockClear();

    pressKey('Tab');
    window.dispatchEvent(new FocusEvent('blur'));
    root.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

    expect(onActivate).not.toHaveBeenCalledWith('tab_from_above');
  });

  it.each([
    ['Control', { ctrlKey: true }],
    ['Alt', { altKey: true }],
    ['Meta', { metaKey: true }],
  ])('should not read a focus on the armed root after %s+Tab as a Tab entry', (name, modifiers) => {
    leaveGrid();

    pressKey('Tab', modifiers);
    root.focus();

    expect(onActivate).toHaveBeenCalledWith('unknown');
  });

  it('should read the first focus on the armed root after the window was without the focus as a Tab entry', () => {
    leaveGrid();

    window.dispatchEvent(new FocusEvent('blur'));
    root.focus();

    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledWith('tab_from_above');
  });

  it('should not read the focus the browser gives back to the root, when the window is active again, as ' +
    'a Tab entry', () => {
    leaveGrid();
    root.focus();
    onActivate.mockClear();

    window.dispatchEvent(new FocusEvent('blur'));
    root.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

    expect(onActivate).not.toHaveBeenCalledWith('tab_from_above');
  });

  it('should not read a focus on the armed root as a Tab entry when a pointer press in the page followed ' +
    'the window losing the focus', () => {
    leaveGrid();

    window.dispatchEvent(new FocusEvent('blur'));
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    document.body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    root.focus();

    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledWith('unknown');
  });

  it('should not read a focus on the armed root as a Tab entry when a key press in the page followed the ' +
    'window losing the focus', () => {
    leaveGrid();

    window.dispatchEvent(new FocusEvent('blur'));
    pressKey('a');
    document.documentElement.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', bubbles: true }));
    root.focus();

    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledWith('unknown');
  });

  describe('inside a shadow root', () => {
    beforeEach(() => {
      const host = document.body.appendChild(document.createElement('div'));

      host.attachShadow({ mode: 'open' }).appendChild(container.parentElement!);
    });

    it('should read the first focus on the armed root after the window was without the focus as a Tab entry', () => {
      leaveGrid();

      window.dispatchEvent(new FocusEvent('blur'));
      root.focus();

      expect(onActivate).toHaveBeenCalledTimes(1);
      expect(onActivate).toHaveBeenCalledWith('tab_from_above');
    });

    it('should not read the focus the browser gives back to the root, when the window is active again, as ' +
      'a Tab entry', () => {
      leaveGrid();
      root.focus();
      onActivate.mockClear();

      window.dispatchEvent(new FocusEvent('blur'));
      root.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));

      expect(onActivate).not.toHaveBeenCalledWith('tab_from_above');
    });
  });

  it('should not read a blur of an element as the window losing the focus', () => {
    leaveGrid();

    focusOutside().blur();
    root.focus();

    expect(onActivate).toHaveBeenCalledWith('unknown');
  });

  it('should keep the root focused, and the scope active, on a second focus that no key press brought', () => {
    leaveGrid();

    root.focus();
    root.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

    expect(document.activeElement).toBe(root);
    expect(manager.getActiveScopeId()).toBe('grid');
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it('should re-enter the active scope when the armed root takes the focus', () => {
    manager.activateScope('grid');
    focusOutside();
    manager.activateScope('grid', 'click');
    onActivate.mockClear();
    focusOutside();
    document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));

    root.focus();

    expect(onActivate).toHaveBeenCalledWith('tab_from_above');
  });

  it('should not read a pointer press that focuses the root as a Tab entry', () => {
    manager.activateScope('grid');
    focusOutside();
    manager.deactivateScope('grid');
    onActivate.mockClear();

    root.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    root.focus();
    root.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    root.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledWith('click');
  });

  it('should keep the root out of the Tab order while a menu of the instance holds the focus', () => {
    const menu = document.createElement('div');
    const item = document.createElement('div');

    menu.className = 'htMenu';
    item.tabIndex = -1;
    menu.appendChild(item);
    portal.appendChild(menu);
    manager.activateScope('grid');
    item.focus();
    manager.deactivateScope('grid');

    expect(root.hasAttribute('tabindex')).toBe(false);
    expect(root.hasAttribute('data-ht-focus-source')).toBe(false);
    expect(topCatcher().hasAttribute('tabindex')).toBe(false);
  });

  it('should give the root back with no tabindex and no focus source when the scope is unregistered', () => {
    manager.activateScope('grid');
    focusOutside();
    manager.deactivateScope('grid');
    manager.unregisterScope('grid');

    expect(root.hasAttribute('tabindex')).toBe(false);
    expect(root.hasAttribute('data-ht-focus-source')).toBe(false);
    expect(container.querySelectorAll('.htFocusCatcher')).toHaveLength(0);
  });
});

describe('FocusScopeManager with the grid scope disabled and an application scope active', () => {
  let made: ReturnType<typeof makeManager>;
  let toolbar: HTMLElement;
  let appField: HTMLInputElement;

  /**
   * Appends an element to a parent and moves the focus to it.
   *
   * @param {HTMLElement} element The element to focus.
   * @param {HTMLElement} parent The element to append it to.
   * @returns {HTMLElement}
   */
  const focusIn = <T extends HTMLElement>(element: T, parent: HTMLElement): T => {
    element.tabIndex = -1;
    parent.appendChild(element);
    element.focus();

    return element;
  };

  /**
   * Registers an application's toolbar scope next to the grid (it holds neither the grid nor its portal), and
   * gives it the keyboard through its field.
   *
   * @param {object} [options] The scope's options.
   */
  const activateAppScope = (options: { shortcutsContextName?: string } = {}) => {
    made.manager.registerScope('app', toolbar, options);
    appField.focus();
    made.hot.listen();
    (made.hot.unlisten as jest.Mock).mockClear();
  };

  beforeEach(() => {
    made = makeManager();
    toolbar = document.createElement('div');
    appField = document.createElement('input');
    toolbar.appendChild(appField);
    document.body.appendChild(toolbar);

    // With `navigableHeaders` and no row or column headers the grid's scope is always disabled.
    made.manager.registerScope('grid', made.container, {
      runOnlyIf: () => false,
      contains: (target: HTMLElement) => isInGridScope(made.container, made.portal, target),
    });
  });

  afterEach(() => {
    made.manager.destroy();
    document.body.replaceChildren();
  });

  it('should keep the grid listening when the focus moves to a field in the grid\'s portal', () => {
    activateAppScope();

    expect(made.manager.getActiveScopeId()).toBe('app');

    // The comment editor sets its own context on its field's `focus` event, before the `focusin`.
    made.setActiveContextName('plugin:comments');
    focusIn(document.createElement('textarea'), made.portal);

    expect(made.manager.getActiveScopeId()).toBeNull();
    expect(made.hot.unlisten).not.toHaveBeenCalled();
    expect(made.hot.isListening()).toBe(true);
    expect(made.getActiveContextName()).toBe('plugin:comments');
  });

  it('should keep the grid listening when a cell of the grid is clicked', () => {
    const cell = document.createElement('td');

    activateAppScope();
    made.container.appendChild(cell);
    cell.click();

    expect(made.manager.getActiveScopeId()).toBeNull();
    expect(made.hot.unlisten).not.toHaveBeenCalled();
    expect(made.hot.isListening()).toBe(true);
  });

  it('should unlisten when the focus moves to a menu in the grid\'s portal (control)', () => {
    const menu = document.createElement('div');

    activateAppScope();
    menu.className = 'htMenu';
    made.portal.appendChild(menu);
    focusIn(document.createElement('div'), menu);

    expect(made.manager.getActiveScopeId()).toBeNull();
    expect(made.hot.unlisten).toHaveBeenCalled();
  });

  it('should unlisten when the focus moves to a page field outside every scope (control)', () => {
    activateAppScope();
    focusIn(document.createElement('input'), document.body);

    expect(made.manager.getActiveScopeId()).toBeNull();
    expect(made.hot.unlisten).toHaveBeenCalled();
  });

  it('should give the grid its shortcuts context back when a cell is clicked after a scope with its own context', () => {
    const cell = document.createElement('td');

    activateAppScope({ shortcutsContextName: 'app' });
    expect(made.getActiveContextName()).toBe('app');

    made.container.appendChild(cell);
    cell.click();

    expect(made.hot.isListening()).toBe(true);
    expect(made.getActiveContextName()).toBe('grid');
  });

  it('should keep the comment editor\'s context when its field takes the focus from a scope with its own context', () => {
    activateAppScope({ shortcutsContextName: 'app' });

    made.setActiveContextName('plugin:comments');
    focusIn(document.createElement('textarea'), made.portal);

    expect(made.hot.isListening()).toBe(true);
    expect(made.getActiveContextName()).toBe('plugin:comments');
  });

  it('should unlisten when the focus moves to a page field after a cell click left no scope active', () => {
    const cell = document.createElement('td');

    activateAppScope();
    made.container.appendChild(cell);
    cell.click();
    expect(made.manager.getActiveScopeId()).toBeNull();

    focusIn(document.createElement('input'), document.body);

    expect(made.hot.unlisten).toHaveBeenCalled();
    expect(made.hot.isListening()).toBe(false);
  });

  it('should unlisten when the focus leaves the grid that no scope ever held', () => {
    made.hot.listen();
    focusIn(document.createElement('input'), document.body);

    expect(made.hot.unlisten).toHaveBeenCalled();
    expect(made.hot.isListening()).toBe(false);
  });

  it('should keep the grid listening when the focus moves to a cell with no scope active', () => {
    made.hot.listen();
    focusIn(document.createElement('td'), made.container);

    expect(made.hot.unlisten).not.toHaveBeenCalled();
    expect(made.hot.isListening()).toBe(true);
  });

  it('should leave a click on a page element to the grid\'s outside-click handling', () => {
    const cell = document.createElement('td');
    const button = document.createElement('button');

    activateAppScope();
    made.container.appendChild(cell);
    cell.click();
    document.body.appendChild(button);
    // A click whose handler selects a cell keeps the grid listening; `TableView` decides that.
    button.click();

    expect(made.hot.unlisten).not.toHaveBeenCalled();
    expect(made.hot.isListening()).toBe(true);
  });
});
