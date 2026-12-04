import { installFocusDetector } from '../utils/focusDetector';
import type { HotInstance } from '../../core/types';

/**
 * Builds a scope container that holds the grid's root element, as the grid scope's container does.
 *
 * @param {object} [options] The options.
 * @param {string|null} [options.rootTabIndex=null] The `tabindex` attribute the root starts with.
 * @returns {{ hot: HotInstance, container: HTMLElement, root: HTMLElement }}
 */
function makeGrid({ rootTabIndex = null }: { rootTabIndex?: string | null } = {}) {
  const container = document.createElement('div');
  const root = document.createElement('div');

  root.className = 'ht-wrapper handsontable';
  root.setAttribute('role', 'treegrid');

  if (rootTabIndex !== null) {
    root.setAttribute('tabindex', rootTabIndex);
  }

  container.appendChild(root);
  document.body.appendChild(container);

  const hot = {
    rootDocument: document,
    rootElement: root,
  } as unknown as HotInstance;

  return { hot, container, root };
}

describe('installFocusDetector', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  describe('in front of the grid root', () => {
    it('should keep both catchers in the DOM around the root, with their class and focus source', () => {
      const { hot, container, root } = makeGrid();

      installFocusDetector(hot, container);

      const [top, , bottom] = Array.from(container.children) as HTMLElement[];

      expect(Array.from(container.children)).toEqual([top, root, bottom]);
      expect(top.className).toBe('htFocusCatcher');
      expect(top.dataset.htFocusSource).toBe('tab_from_above');
      expect(bottom.className).toBe('htFocusCatcher');
      expect(bottom.dataset.htFocusSource).toBe('tab_from_below');
    });

    it('should never give the top catcher a tabindex, armed or not', () => {
      const { hot, container } = makeGrid();
      const detector = installFocusDetector(hot, container);
      const top = container.firstElementChild as HTMLElement;

      expect(top.hasAttribute('tabindex')).toBe(false);

      detector.activate(true);

      expect(top.hasAttribute('tabindex')).toBe(false);

      detector.deactivate();

      expect(top.hasAttribute('tabindex')).toBe(false);
    });

    it('should make the root the Tab entry from above at the install, with the focus outside the grid', () => {
      const { hot, container, root } = makeGrid();

      installFocusDetector(hot, container);

      expect(root.getAttribute('tabindex')).toBe('0');
      expect(root.dataset.htFocusSource).toBe('tab_from_above');
    });

    it('should leave the root out of the Tab order at the install, with the focus inside the grid', () => {
      const { hot, container, root } = makeGrid();
      const cell = document.createElement('div');

      cell.tabIndex = -1;
      root.appendChild(cell);
      cell.focus();
      installFocusDetector(hot, container);

      expect(root.hasAttribute('tabindex')).toBe(false);
      expect(root.hasAttribute('data-ht-focus-source')).toBe(false);
    });

    it('should take the root out of the Tab order and drop its focus source when disarmed', () => {
      const { hot, container, root } = makeGrid();
      const detector = installFocusDetector(hot, container);

      detector.deactivate();

      expect(root.hasAttribute('tabindex')).toBe(false);
      expect(root.hasAttribute('data-ht-focus-source')).toBe(false);
    });

    it('should not arm a disarmed root while no Tab entry is expected', () => {
      const { hot, container, root } = makeGrid();
      const detector = installFocusDetector(hot, container);
      const bottom = container.lastElementChild as HTMLElement;

      detector.deactivate();
      detector.activate(false);

      expect(root.hasAttribute('tabindex')).toBe(false);
      expect(root.hasAttribute('data-ht-focus-source')).toBe(false);
      expect(bottom.tabIndex).toBe(0);
    });

    it('should arm a disarmed root when a Tab entry is expected', () => {
      const { hot, container, root } = makeGrid();
      const detector = installFocusDetector(hot, container);

      detector.deactivate();
      detector.activate(true);

      expect(root.getAttribute('tabindex')).toBe('0');
      expect(root.dataset.htFocusSource).toBe('tab_from_above');
    });

    it('should keep an armed root armed while no Tab entry is expected', () => {
      const { hot, container, root } = makeGrid();
      const detector = installFocusDetector(hot, container);

      detector.activate(false);

      expect(root.getAttribute('tabindex')).toBe('0');
      expect(root.dataset.htFocusSource).toBe('tab_from_above');
    });

    it('should remove the tabindex attribute of the root when it disarms and add it when it arms', () => {
      const { hot, container, root } = makeGrid();
      const detector = installFocusDetector(hot, container);
      const presence = [root.hasAttribute('tabindex')];

      detector.deactivate();
      presence.push(root.hasAttribute('tabindex'));
      detector.activate(false);
      presence.push(root.hasAttribute('tabindex'));
      detector.activate(true);
      presence.push(root.hasAttribute('tabindex'));
      detector.deactivate();
      presence.push(root.hasAttribute('tabindex'));

      expect(presence).toEqual([true, false, false, true, false]);
    });

    it('should not write the tabindex of the root again when it is armed or disarmed twice', () => {
      const { hot, container, root } = makeGrid();
      const detector = installFocusDetector(hot, container);
      const records: MutationRecord[] = [];
      const observer = new MutationObserver(list => records.push(...list));

      observer.observe(root, { attributes: true, attributeFilter: ['tabindex', 'data-ht-focus-source'] });
      detector.activate(true);
      records.push(...observer.takeRecords());
      detector.deactivate();
      observer.takeRecords();
      detector.deactivate();
      detector.activate(false);
      records.push(...observer.takeRecords());
      observer.disconnect();

      expect(records).toHaveLength(0);
    });

    it('should keep the root focusable when it is disarmed while it holds the focus', () => {
      const { hot, container, root } = makeGrid();
      const detector = installFocusDetector(hot, container);

      root.focus();
      detector.deactivate();

      expect(document.activeElement).toBe(root);
      expect(root.getAttribute('tabindex')).toBe('-1');
      expect(root.hasAttribute('data-ht-focus-source')).toBe(false);
    });

    it('should drop the tabindex a focused root kept, once the focus is elsewhere and no Tab entry is ' +
      'expected', () => {
      const { hot, container, root } = makeGrid();
      const detector = installFocusDetector(hot, container);
      const outside = document.createElement('button');

      document.body.appendChild(outside);
      root.focus();
      detector.deactivate();
      outside.focus();
      detector.activate(false);

      expect(root.hasAttribute('tabindex')).toBe(false);
    });

    it('should arm and disarm the bottom catcher as before', () => {
      const { hot, container } = makeGrid();
      const detector = installFocusDetector(hot, container);
      const bottom = container.lastElementChild as HTMLElement;

      detector.activate(false);

      expect(bottom.tabIndex).toBe(0);

      detector.deactivate();

      expect(bottom.tabIndex).toBe(-1);
    });

    it('should give the root back its own tabindex when disarmed and destroyed', () => {
      const { hot, container, root } = makeGrid({ rootTabIndex: '-1' });
      const detector = installFocusDetector(hot, container);

      expect(root.getAttribute('tabindex')).toBe('0');

      detector.deactivate();

      expect(root.getAttribute('tabindex')).toBe('-1');

      detector.activate(true);

      expect(root.getAttribute('tabindex')).toBe('0');

      detector.destroy();

      expect(root.getAttribute('tabindex')).toBe('-1');
      expect(root.hasAttribute('data-ht-focus-source')).toBe(false);
    });

    it('should remove both catchers and leave the root with no tabindex on destroy', () => {
      const { hot, container, root } = makeGrid();
      const detector = installFocusDetector(hot, container);

      detector.destroy();

      expect(container.querySelectorAll('.htFocusCatcher')).toHaveLength(0);
      expect(Array.from(container.children)).toEqual([root]);
      expect(root.hasAttribute('tabindex')).toBe(false);
      expect(root.hasAttribute('data-ht-focus-source')).toBe(false);
    });
  });

  describe('around a container that does not start with the grid root', () => {
    it('should arm and disarm the top catcher itself and leave the root alone', () => {
      const { hot, root } = makeGrid();
      const container = document.createElement('div');

      container.appendChild(document.createElement('button'));
      document.body.appendChild(container);

      const detector = installFocusDetector(hot, container);
      const top = container.firstElementChild as HTMLElement;

      detector.activate(false);

      expect(top.tabIndex).toBe(0);
      expect(root.hasAttribute('tabindex')).toBe(false);

      detector.deactivate();

      expect(top.tabIndex).toBe(-1);
      expect(root.hasAttribute('tabindex')).toBe(false);
    });
  });
});
