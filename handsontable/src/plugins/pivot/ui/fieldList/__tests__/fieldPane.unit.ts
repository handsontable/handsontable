import EventManager from '../../../../../eventManager';
import { mountPivot } from '../../../__tests__/helpers/mount';
import type { MountedPivot } from '../../../__tests__/helpers/mount';
import { createTestPivotContext } from '../../common/__tests__/testContext';
import { closePivotMenu, destroyPivotMenu, isPivotMenuOpened } from '../../common/menu';
import type { PivotUiContext } from '../../context';
import { createFieldPane } from '../fieldPane';
import type { FieldPane, FieldPaneOptions } from '../fieldPane';
import { lastMenu, pick } from './helpers/fieldList';

jest.mock('../../common/menu', () => {
  const actual = jest.requireActual('../../common/menu');

  return { ...actual, openPivotMenu: jest.fn(actual.openPivotMenu) };
});

let mounted: MountedPivot;
let host: HTMLElement;
let ctx: PivotUiContext;
let eventManager: EventManager;
let pane: FieldPane;

/**
 * Builds a pane and appends it to the host.
 *
 * @param {object} [options] Options merged over a title.
 * @returns {FieldPane}
 */
function mountPane(options: Partial<FieldPaneOptions> = {}): FieldPane {
  pane = createFieldPane(ctx, { title: 'Pivot fields', ...options });
  host.appendChild(pane.root);

  return pane;
}

/**
 * Returns a header control of the pane.
 *
 * @param {string} name The element name of the control's class.
 * @returns {HTMLButtonElement}
 */
function control(name: string): HTMLButtonElement {
  return pane.root.querySelector(`.ht-pivot-field-pane__${name}`) as HTMLButtonElement;
}

beforeAll(() => {
  host = document.createElement('div');
  host.dataset.shared = '';
  document.body.appendChild(host);
  mounted = mountPivot({}, host, { rows: 20, seed: 1 });
  eventManager = new EventManager({});
  ctx = createTestPivotContext({
    hot: mounted.raw,
    controller: mounted.controller,
    eventManager,
    ui: { rootDocument: document, eventManager, ariaTags: true },
  });
});

afterEach(() => {
  closePivotMenu(ctx);
  pane.destroy();
});

afterAll(() => {
  destroyPivotMenu(ctx);
  eventManager.destroy();
  mounted.raw.destroy();
  host.remove();
});

describe('createFieldPane', () => {
  it('renders an aside named by the title, with a header and a body', () => {
    mountPane();

    expect(pane.root.tagName).toBe('ASIDE');
    expect(pane.root.classList.contains('ht-pivot-field-pane')).toBe(true);
    expect(pane.root.getAttribute('aria-label')).toBe('Pivot fields');
    expect(Array.from(pane.root.children).map(el => el.className))
      .toEqual(['ht-pivot-field-pane__header', 'ht-pivot-field-pane__body']);
    expect(pane.body).toBe(pane.root.children[1]);
  });

  it('renders only the requested header controls, and the title when there is no switch', () => {
    mountPane();

    expect(control('title').textContent).toBe('Pivot fields');
    expect(control('switch')).toBeNull();
    expect(control('reset')).toBeNull();
    expect(control('more')).toBeNull();
    expect(control('collapse')).toBeNull();
    expect(pane.switch).toBeNull();
    expect(pane.root.querySelectorAll('button').length).toBe(0);
  });

  it('orders the controls: start title, switch, Reset, More, collapse', () => {
    mountPane({
      startTitle: 'Pivot',
      switch: { onToggle: () => {} },
      reset: { onReset: () => {} },
      more: { items: () => [] },
      collapse: { onCollapse: () => {} },
    });

    const header = pane.root.firstElementChild as HTMLElement;

    expect(Array.from(header.children).map(el => el.className.match(/ht-pivot-field-pane__([a-z-]+)/)![1]))
      .toEqual(['start-title', 'switch', 'reset', 'more', 'collapse']);
    expect(control('title')).toBeNull();
    expect(control('start-title').textContent).toBe('Pivot');
    expect(control('switch').classList.contains('ht-switch')).toBe(true);
    expect(control('reset').classList.contains('ht-button')).toBe(true);
    expect(control('more').classList.contains('ht-button--icon-only')).toBe(true);
    expect(control('collapse').classList.contains('ht-button--icon-only')).toBe(true);
  });

  it('shows the title when there is no switch, and hides it next to a switch', () => {
    mountPane({ title: 'PivotTable fields' });

    expect(control('title').textContent).toBe('PivotTable fields');

    pane.destroy();
    mountPane({ switch: { onToggle: () => {} } });

    expect(control('title')).toBeNull();
    expect(control('switch').getAttribute('aria-label')).toBe('Pivot');
    expect(control('switch').querySelector('.ht-switch__label')!.textContent).toBe('Pivot');
  });

  it('`startTitle` adds a header title for the start state, first in the header', () => {
    mountPane({ startTitle: 'Pivot', switch: { onToggle: () => {} }, collapse: { onCollapse: () => {} } });

    const title = control('start-title');

    expect(title.textContent).toBe('Pivot');
    expect(title.parentElement!.firstElementChild === title).toBe(true);
    expect(title.nextElementSibling === control('switch')).toBe(true);

    pane.destroy();
    mountPane();

    expect(control('start-title')).toBeNull();
  });

  it('updates the title and the accessible name', () => {
    mountPane();
    pane.update({ title: 'Fields' });

    expect(pane.root.getAttribute('aria-label')).toBe('Fields');
    expect(control('title').textContent).toBe('Fields');
  });

  it('the switch is named "Pivot", shows `on`, and calls onToggle', () => {
    const onToggle = jest.fn();

    mountPane({ switch: { onToggle } });

    expect(pane.switch).toBe(control('switch'));
    expect(control('switch').getAttribute('role')).toBe('switch');
    expect(control('switch').getAttribute('aria-label')).toBe(ctx.labels.pivot);
    expect(control('switch').getAttribute('aria-checked')).toBe('false');

    pane.update({ on: true });

    expect(control('switch').getAttribute('aria-checked')).toBe('true');

    const toggle = control('switch');

    toggle.click();

    expect(onToggle).toHaveBeenCalledTimes(1);

    pane.update({ on: false });

    expect(control('switch') === toggle).toBe(true);
    expect(toggle.getAttribute('aria-checked')).toBe('false');
  });

  it('Reset is a text button named "Reset" that calls onReset', () => {
    const onReset = jest.fn();

    mountPane({ reset: { onReset }, more: { items: () => [] } });

    expect(control('reset').textContent).toBe('Reset');
    expect(control('reset').type).toBe('button');
    expect(control('reset').nextElementSibling === control('more')).toBe(true);
    expect(control('reset').classList.contains('ht-button')).toBe(true);

    control('reset').click();

    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('More is a named menu button, kept across updates, that opens the items built on each opening', () => {
    const run = jest.fn();
    const items = jest.fn(() => [{ key: 'one', name: 'One', callback: run }]);

    mountPane({ reset: { onReset: () => {} }, more: { items }, collapse: { onCollapse: () => {} } });

    const more = control('more');

    expect(more.type).toBe('button');
    expect(more.getAttribute('aria-label')).toBe('More options');
    expect(more.getAttribute('aria-haspopup')).toBe('menu');
    // The POC drew a text glyph; the port draws the theme's icon.
    expect(more.querySelector('[aria-hidden="true"]')!.classList.contains('ht-icon-more')).toBe(true);
    expect(more.previousElementSibling === control('reset')).toBe(true);
    expect(more.nextElementSibling === control('collapse')).toBe(true);
    expect(items).not.toHaveBeenCalled();

    pane.update({ title: 'Other', on: true, collapsed: false });

    expect(control('more') === more).toBe(true);

    more.focus();
    more.click();

    expect(items).toHaveBeenCalledTimes(1);
    expect(isPivotMenuOpened(ctx)).toBe(true);
    expect(more.getAttribute('aria-expanded')).toBe('true');

    pick(lastMenu(), 'One');

    expect(run).toHaveBeenCalledTimes(1);
    expect(isPivotMenuOpened(ctx)).toBe(false);
    expect(document.activeElement === more).toBe(true);

    more.click();

    expect(items).toHaveBeenCalledTimes(2);
  });

  it('destroy closes an open More menu and stops opening', () => {
    const items = jest.fn(() => [{ key: 'one', name: 'One' }]);

    mountPane({ more: { items } });

    const more = control('more');

    more.click();

    expect(isPivotMenuOpened(ctx)).toBe(true);

    pane.destroy();

    expect(isPivotMenuOpened(ctx)).toBe(false);

    more.click();

    expect(items).toHaveBeenCalledTimes(1);
    expect(isPivotMenuOpened(ctx)).toBe(false);
  });

  it('collapse calls onCollapse; `collapsed` hides the body and flips the button', () => {
    const onCollapse = jest.fn();

    mountPane({ collapse: { onCollapse } });
    pane.update({ collapsed: false });

    expect(control('collapse').getAttribute('aria-label')).toBe(ctx.labels.collapsePanel);
    expect(control('collapse').getAttribute('aria-expanded')).toBe('true');

    control('collapse').click();

    expect(onCollapse).toHaveBeenCalledTimes(1);
    expect(pane.root.hasAttribute('data-ht-collapsed')).toBe(false);

    const collapse = control('collapse');

    pane.update({ collapsed: true });

    expect(control('collapse') === collapse).toBe(true);
    expect(pane.root.hasAttribute('data-ht-collapsed')).toBe(true);
    expect(pane.body.hidden).toBe(true);
    expect(control('collapse').getAttribute('aria-label')).toBe(ctx.labels.expandPanel);
    expect(control('collapse').getAttribute('aria-expanded')).toBe('false');
  });

  it('`start: true` marks the start state; `false` ends it', () => {
    mountPane({
      startTitle: 'Pivot',
      switch: { onToggle: () => {} },
      reset: { onReset: () => {} },
      collapse: { onCollapse: () => {} },
    });

    expect(pane.root.hasAttribute('data-ht-start')).toBe(false);

    pane.update({ start: true });

    expect(pane.root.hasAttribute('data-ht-start')).toBe(true);

    pane.update({ on: true });

    expect(pane.root.hasAttribute('data-ht-start')).toBe(true);

    pane.update({ start: false });

    expect(pane.root.hasAttribute('data-ht-start')).toBe(false);
  });

  it('a partial update leaves the other state alone', () => {
    mountPane({ switch: { onToggle: () => {} }, collapse: { onCollapse: () => {} } });
    pane.update({ on: true, collapsed: true, start: true });
    pane.update({ title: 'Other' });

    expect(control('switch').getAttribute('aria-checked')).toBe('true');
    expect(pane.root.hasAttribute('data-ht-collapsed')).toBe(true);
    expect(pane.root.hasAttribute('data-ht-start')).toBe(true);
  });

  it('omits roles and states with `ariaTags: false` and keeps the names', () => {
    const plain = createFieldPane({ ...ctx, ui: { ...ctx.ui, ariaTags: false } }, {
      title: 'Pivot fields', more: { items: () => [] }, collapse: { onCollapse: () => {} },
    });

    plain.update({ collapsed: true });

    expect(plain.root.getAttribute('aria-label')).toBe('Pivot fields');
    expect(plain.root.querySelector('.ht-pivot-field-pane__more')!.hasAttribute('aria-haspopup')).toBe(false);
    expect(plain.root.querySelector('.ht-pivot-field-pane__collapse')!.hasAttribute('aria-expanded')).toBe(false);
    expect(plain.root.querySelector('.ht-pivot-field-pane__collapse')!.getAttribute('aria-label'))
      .toBe(ctx.labels.expandPanel);

    plain.destroy();
    mountPane();
  });

  it('destroy removes the root, the listeners, and stops calling back', () => {
    const own = new EventManager({});
    const onReset = jest.fn();
    const onToggle = jest.fn();
    const onCollapse = jest.fn();
    const items = jest.fn(() => []);
    const ownPane = createFieldPane({ ...ctx, eventManager: own, ui: { ...ctx.ui, eventManager: own } }, {
      title: 'Pivot fields',
      switch: { onToggle },
      reset: { onReset },
      more: { items },
      collapse: { onCollapse },
    });
    const buttons = Array.from(ownPane.root.querySelectorAll('button'));

    host.appendChild(ownPane.root);
    ownPane.destroy();
    buttons.forEach(button => button.click());

    expect(buttons.length).toBe(4);
    expect(ownPane.root.isConnected).toBe(false);
    expect(onReset).not.toHaveBeenCalled();
    expect(onToggle).not.toHaveBeenCalled();
    expect(onCollapse).not.toHaveBeenCalled();
    expect(items).not.toHaveBeenCalled();
    expect(own.context?.eventListeners.length).toBe(0);

    own.destroy();
    mountPane();
  });
});
