import { createShortcutManager } from '../manager';
import { isKeyDownInProgress, linkKeyDownSource, runAsKeyboardMove } from '../keyDownState';

/**
 * Managers created by a test, torn down in `afterEach`.
 *
 * Every test mounts a real recorder on the shared `document.documentElement`, so a `destroy()` written
 * as the last statement of an `it()` is skipped the moment an assertion throws - and the leaked keydown
 * listener then turns one real failure into a cascade of confusing ones in every later test.
 *
 * @type {object[]}
 */
let managers = [];

/**
 * @param {object} [overrides] - Optional overrides for the shortcut manager configuration.
 */
function createTestManager(overrides = {}) {
  const manager = createShortcutManager({
    ownerWindow: window,
    handleEvent: () => true,
    beforeKeyDown: () => {},
    afterKeyDown: () => {},
    ...overrides,
  });

  managers.push(manager);
  manager.addContext('grid');

  return manager;
}

afterEach(() => {
  managers.forEach(manager => manager.destroy());
  managers = [];
});

/**
 * Dispatches a key on the document, the way the recorder receives it.
 *
 * @param {string} key - The `KeyboardEvent.key` value to send.
 * @param {object} [init] - Extra `KeyboardEvent` init options (modifier flags).
 */
function pressKey(key: string, init: KeyboardEventInit = {}) {
  document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));
}

describe('Shortcut Manager', () => {
  describe('`setActiveContextName`', () => {
    it('should throw an error when the context has been not registered yet', () => {
      const manager = createTestManager();

      expect(() => {
        manager.setActiveContextName('not_existed_context');
      }).toThrowWithCause([
        'You\'ve tried to activate the "not_existed_context" shortcut context that does not exist. ',
        'Before activation, register the context using the "addContext" method.',
      ].join(''), { handsontable: true });
    });
  });

  describe('fallback context chain', () => {
    it('should run the fallback context\'s shortcut when the active one does not define the keys', () => {
      const gridSpy = jasmine.createSpy('gridUndo');
      const manager = createTestManager();
      const pluginContext = manager.addContext('plugin:overlay');

      manager.getContext('grid').addShortcut({
        keys: [['a']],
        callback: gridSpy,
        group: 'gridGroup',
      });
      pluginContext.setFallbackContext(manager.getContext('grid'));
      manager.setActiveContextName('plugin:overlay');

      pressKey('a');

      expect(gridSpy).toHaveBeenCalledTimes(1);
    });

    it('should prefer the active context\'s own shortcut over the fallback\'s', () => {
      const gridSpy = jasmine.createSpy('gridA');
      const pluginSpy = jasmine.createSpy('pluginA');
      const manager = createTestManager();
      const pluginContext = manager.addContext('plugin:overlay');

      manager.getContext('grid').addShortcut({
        keys: [['a']],
        callback: gridSpy,
        group: 'gridGroup',
      });
      pluginContext.addShortcut({
        keys: [['a']],
        callback: pluginSpy,
        group: 'pluginGroup',
      });
      pluginContext.setFallbackContext(manager.getContext('grid'));
      manager.setActiveContextName('plugin:overlay');

      pressKey('a');

      expect(pluginSpy).toHaveBeenCalledTimes(1);
      expect(gridSpy).not.toHaveBeenCalled();
    });

    it('should walk a chain of fallbacks', () => {
      const gridSpy = jasmine.createSpy('gridA');
      const manager = createTestManager();
      const middleContext = manager.addContext('plugin:middle');
      const outerContext = manager.addContext('plugin:outer');

      manager.getContext('grid').addShortcut({
        keys: [['a']],
        callback: gridSpy,
        group: 'gridGroup',
      });
      middleContext.setFallbackContext(manager.getContext('grid'));
      outerContext.setFallbackContext(middleContext);
      manager.setActiveContextName('plugin:outer');

      pressKey('a');

      expect(gridSpy).toHaveBeenCalledTimes(1);
    });

    it('should fall through to the fallback when its own shortcut declines', () => {
      const gridSpy = jasmine.createSpy('gridA');
      const pluginSpy = jasmine.createSpy('pluginA');
      const manager = createTestManager();
      const pluginContext = manager.addContext('plugin:overlay');

      manager.getContext('grid').addShortcut({
        keys: [['a']],
        callback: gridSpy,
        group: 'gridGroup',
      });
      pluginContext.addShortcut({
        keys: [['a']],
        callback: pluginSpy,
        runOnlyIf: () => false,
        group: 'pluginGroup',
      });
      pluginContext.setFallbackContext(manager.getContext('grid'));
      manager.setActiveContextName('plugin:overlay');

      pressKey('a');

      expect(pluginSpy).not.toHaveBeenCalled();
      expect(gridSpy).toHaveBeenCalledTimes(1);
    });

    it('should stop the walk on a shortcut that ran, even when its callback did nothing', () => {
      const gridSpy = jasmine.createSpy('gridA');
      const manager = createTestManager();
      const pluginContext = manager.addContext('plugin:overlay');

      manager.getContext('grid').addShortcut({
        keys: [['a']],
        callback: gridSpy,
        group: 'gridGroup',
      });
      pluginContext.addShortcut({
        keys: [['a']],
        callback: () => {},
        group: 'pluginGroup',
      });
      pluginContext.setFallbackContext(manager.getContext('grid'));
      manager.setActiveContextName('plugin:overlay');

      pressKey('a');

      expect(gridSpy).not.toHaveBeenCalled();
    });

    it('should visit each context at most once when the fallbacks form a cycle', () => {
      const firstGuard = jasmine.createSpy('firstGuard').and.returnValue(false);
      const secondGuard = jasmine.createSpy('secondGuard').and.returnValue(false);
      const manager = createTestManager();
      const firstContext = manager.addContext('plugin:first');
      const secondContext = manager.addContext('plugin:second');

      firstContext.addShortcut({
        keys: [['a']],
        callback: () => {},
        runOnlyIf: firstGuard,
        group: 'firstGroup',
      });
      secondContext.addShortcut({
        keys: [['a']],
        callback: () => {},
        runOnlyIf: secondGuard,
        group: 'secondGroup',
      });
      firstContext.setFallbackContext(secondContext);
      secondContext.setFallbackContext(firstContext);
      manager.setActiveContextName('plugin:first');

      pressKey('a');

      // An unguarded cycle never returns, and one that revisits a context calls its guard again. Both
      // are bounded by the counts below - `not.toThrow()` would sit in the loop instead of failing.
      expect(firstGuard).toHaveBeenCalledTimes(1);
      expect(secondGuard).toHaveBeenCalledTimes(1);
    });

    it('should leave `hasShortcut` answering for a single context', () => {
      const manager = createTestManager();
      const pluginContext = manager.addContext('plugin:overlay');

      manager.getContext('grid').addShortcut({
        keys: [['a']],
        callback: () => {},
        group: 'gridGroup',
      });
      pluginContext.setFallbackContext(manager.getContext('grid'));

      expect(pluginContext.hasShortcut(['a'])).toBe(false);
      expect(pluginContext.getShortcuts(['a'])).toEqual([]);
    });
  });

  describe('global scope shortcuts when the table shortcut pipeline is blocked', () => {
    it('should run shortcuts on global contexts when handleEvent returns false', () => {
      const spy = jasmine.createSpy('globalF6');
      const manager = createTestManager({
        handleEvent: () => false,
      });

      const globalContext = manager.addContext('testGlobal', 'global');

      globalContext.addShortcut({
        keys: [['f6']],
        callback: spy,
        group: 'testGlobalGroup',
      });

      const event = new KeyboardEvent('keydown', { key: 'F6', bubbles: true });

      document.documentElement.dispatchEvent(event);

      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('should not reach a table-scoped fallback from a global context', () => {
      const gridSpy = jasmine.createSpy('gridA');
      const manager = createTestManager({
        handleEvent: () => false,
      });
      const globalContext = manager.addContext('testGlobalWithFallback', 'global');

      manager.getContext('grid').addShortcut({
        keys: [['a']],
        callback: gridSpy,
        group: 'gridFallbackGroup',
      });
      globalContext.setFallbackContext(manager.getContext('grid'));

      document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));

      expect(gridSpy).not.toHaveBeenCalled();
    });

    it('should not run table-scoped shortcuts when handleEvent returns false', () => {
      const spy = jasmine.createSpy('gridA');
      const manager = createTestManager({
        handleEvent: () => false,
      });

      manager.getContext('grid').addShortcut({
        keys: [['a']],
        callback: spy,
        group: 'gridSpyGroup',
      });

      const event = new KeyboardEvent('keydown', { key: 'a', bubbles: true });

      document.documentElement.dispatchEvent(event);

      expect(spy).not.toHaveBeenCalled();
    });

    it('should run table-scoped shortcuts when handleEvent returns true', () => {
      const spy = jasmine.createSpy('gridA');
      const manager = createTestManager({
        handleEvent: () => true,
      });

      manager.getContext('grid').addShortcut({
        keys: [['a']],
        callback: spy,
        group: 'gridSpyGroup2',
      });

      const event = new KeyboardEvent('keydown', { key: 'a', bubbles: true });

      document.documentElement.dispatchEvent(event);

      expect(spy).toHaveBeenCalledTimes(1);
    });
  });

  describe('global scope shortcuts from an active context that passes unanswered keys on', () => {
    /**
     * Builds a manager whose active context is a table-scoped surface with a global context beside it.
     *
     * @param {boolean} passThrough Whether the surface passes unanswered keys on.
     * @returns {{ manager: object, surface: object, globalSpy: jasmine.Spy, gridSpy: jasmine.Spy }}
     */
    function createSurface(passThrough: boolean) {
      const globalSpy = jasmine.createSpy('globalF6');
      const gridSpy = jasmine.createSpy('gridF6');
      const manager = createTestManager();
      const surface = manager.addContext('surface');

      manager.addContext('testGlobal', 'global').addShortcut({
        keys: [['f6']],
        callback: globalSpy,
        group: 'testGlobalGroup',
      });
      manager.getContext('grid').addShortcut({
        keys: [['f6']],
        callback: gridSpy,
        group: 'gridGroup',
      });
      surface.setGlobalShortcutsPassThrough(passThrough);
      manager.setActiveContextName('surface');

      return { manager, surface, globalSpy, gridSpy };
    }

    it('should run a global context\'s shortcut for a key the active context does not answer', () => {
      const { globalSpy, gridSpy } = createSurface(true);

      pressKey('F6');

      expect(globalSpy).toHaveBeenCalledTimes(1);
      expect(gridSpy).not.toHaveBeenCalled();
    });

    it('should not run a global context\'s shortcut for a key the active context answers', () => {
      const { surface, globalSpy } = createSurface(true);
      const surfaceSpy = jasmine.createSpy('surfaceF6');

      surface.addShortcut({
        keys: [['f6']],
        callback: surfaceSpy,
        group: 'surfaceGroup',
      });
      pressKey('F6');

      expect(surfaceSpy).toHaveBeenCalledTimes(1);
      expect(globalSpy).not.toHaveBeenCalled();
    });

    it('should not run a global context\'s shortcut when the active context does not pass keys on', () => {
      const { globalSpy } = createSurface(false);

      pressKey('F6');

      expect(globalSpy).not.toHaveBeenCalled();
    });
  });

  describe('destroyed from a shortcut callback', () => {
    it('should not run the later shortcuts registered for the same keys', () => {
      const laterSpy = jasmine.createSpy('later');
      const manager = createTestManager();
      const grid = manager.getContext('grid');

      grid.addShortcut({ keys: [['a']], callback: () => manager.destroy(), group: 'first' });
      grid.addShortcut({ keys: [['a']], callback: laterSpy, group: 'second' });
      manager.setActiveContextName('grid');

      pressKey('a');

      expect(laterSpy).not.toHaveBeenCalled();
    });

    it('should not forward the keys to another context of the destroyed manager', () => {
      const forwardedSpy = jasmine.createSpy('forwarded');
      const manager = createTestManager();
      const editor = manager.addContext('editor');

      manager.getContext('grid').addShortcut({ keys: [['a']], callback: forwardedSpy, group: 'grid' });
      editor.addShortcut({
        keys: [['a']],
        callback: () => manager.destroy(),
        group: 'editor',
        forwardToContext: manager.getContext('grid'),
      });
      manager.setActiveContextName('editor');

      pressKey('a');

      expect(forwardedSpy).not.toHaveBeenCalled();
    });

    it('should still forward the keys to a context of another manager', () => {
      // A submenu's Tab shortcut closes the submenu, which destroys the submenu grid and its manager,
      // and forwards the key to the main menu, whose manager lives on.
      const forwardedSpy = jasmine.createSpy('forwarded');
      const mainMenuManager = createTestManager();
      const subMenuManager = createTestManager();
      const mainMenuContext = mainMenuManager.addContext('menu');
      const subMenuContext = subMenuManager.addContext('menu');

      mainMenuContext.addShortcut({ keys: [['a']], callback: forwardedSpy, group: 'menu' });
      subMenuContext.addShortcut({
        keys: [['a']],
        callback: () => subMenuManager.destroy(),
        group: 'menu',
        forwardToContext: mainMenuContext,
      });
      subMenuManager.setActiveContextName('menu');

      pressKey('a');

      expect(forwardedSpy).toHaveBeenCalledTimes(1);
    });

    it('should not run the "control/meta" pass of the same keydown', () => {
      const controlMetaSpy = jasmine.createSpy('controlMeta');
      const manager = createTestManager();
      const grid = manager.getContext('grid');

      grid.addShortcut({ keys: [['control', 'a']], callback: () => manager.destroy(), group: 'control' });
      grid.addShortcut({ keys: [['control/meta', 'a']], callback: controlMetaSpy, group: 'controlMeta' });
      manager.setActiveContextName('grid');

      pressKey('a', { ctrlKey: true });

      expect(controlMetaSpy).not.toHaveBeenCalled();
    });
  });

  describe('isKeyDownInProgress', () => {
    it('is true only while its own manager handles the `keydown`', () => {
      const seen: Record<string, boolean> = {};
      const managerB = createTestManager();
      const managerA = createTestManager({
        beforeKeyDown: () => {
          seen.own = isKeyDownInProgress(managerA);
          seen.other = isKeyDownInProgress(managerB);
        },
      });

      document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));

      expect(seen).toEqual({ own: true, other: false });
      expect(isKeyDownInProgress(managerA)).toBe(false);
    });

    it('counts a key a linked manager handles, and stops once the link is removed', () => {
      const seen: boolean[] = [];
      const host = createTestManager();
      const menu = createTestManager({
        beforeKeyDown: () => {
          seen.push(isKeyDownInProgress(host));
        },
      });
      const unlink = linkKeyDownSource(host, menu);

      document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      unlink();
      document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));

      expect(seen).toEqual([true, false]);
      expect(isKeyDownInProgress(host)).toBe(false);
    });

    it('does not count a key of the host for the linked manager', () => {
      let seen: boolean | null = null;
      const menu = createTestManager();
      const host = createTestManager({
        beforeKeyDown: () => {
          seen = isKeyDownInProgress(menu);
        },
      });

      linkKeyDownSource(host, menu);
      document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));

      expect(seen).toBe(false);
    });

    it('is true for its own manager only while a keyboard move runs, also when the move throws', () => {
      const manager = createTestManager();
      const other = createTestManager();
      const seen: boolean[] = [];

      runAsKeyboardMove(manager, () => {
        seen.push(isKeyDownInProgress(manager), isKeyDownInProgress(other));
        runAsKeyboardMove(manager, () => seen.push(isKeyDownInProgress(manager)));
        seen.push(isKeyDownInProgress(manager));
      });

      expect(seen).toEqual([true, false, true, true]);
      expect(isKeyDownInProgress(manager)).toBe(false);
      expect(() => runAsKeyboardMove(manager, () => {
        throw new Error('move');
      })).toThrow('move');
      expect(isKeyDownInProgress(manager)).toBe(false);
    });

    it('is not a member of the manager', () => {
      expect('isKeyDownInProgress' in createTestManager()).toBe(false);
    });
  });
});
