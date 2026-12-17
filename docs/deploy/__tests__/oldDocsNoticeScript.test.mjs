import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

// The script runs in a vm with a small fake of the browser, so the popup rules
// are tested through what it does (opens, writes storage), not through exports.
const SCRIPT_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'old-docs-notice.js');
const SCRIPT = await readFile(SCRIPT_PATH, 'utf-8');

const NOW = Date.UTC(2026, 11, 10, 12, 0, 0);
const DAY = 24 * 60 * 60 * 1000;
const KEY = 'hot-newer-version-dismissed';

class FakeClassList {
  constructor() {
    this.names = new Set();
  }

  add(name) {
    this.names.add(name);
  }

  remove(...names) {
    names.forEach((name) => this.names.delete(name));
  }

  contains(name) {
    return this.names.has(name);
  }
}

function createLink() {
  return { href: '', focused: false, focus() { this.focused = true; } };
}

function createDialog() {
  const listeners = {};
  const links = { '[data-switch]': createLink(), '[data-compare]': createLink() };
  const dialog = {
    listeners,
    links,
    isOpen: false,
    removed: false,
    addEventListener(type, handler) {
      (listeners[type] ??= []).push(handler);
    },
    emit(type, event = {}) {
      (listeners[type] ?? []).forEach((handler) => handler(event));
    },
    querySelector: (selector) => links[selector] ?? null,
    // The dialog is its own click target when the backdrop is clicked.
    closest: () => null,
    getBoundingClientRect: () => ({ left: 100, right: 300, top: 100, bottom: 300 }),
    showModal() {
      dialog.isOpen = true;
    },
    close() {
      dialog.isOpen = false;
      dialog.emit('close');
    },
    remove() {
      dialog.removed = true;
    },
  };

  return dialog;
}

/**
 * Runs the script against a fake page and returns the pieces a test reads.
 *
 * @param {object} [options]
 * @param {Record<string, unknown>|string|(() => never)} [options.stored] What localStorage holds.
 * @param {string} [options.pathname]
 * @param {boolean} [options.staged] A VuePress page: the banner waits for the Vue app.
 */
async function runScript({
  stored,
  pathname = '/docs/17.1/javascript-data-grid/',
  cookie = '',
  cookiebot,
  webdriver = false,
  activeElement = null,
  showModal = true,
  throwingStorage = false,
  staged = false,
  vue = true,
  contentStyle,
  hydrated = true,
  readyState = 'complete',
  innerWidth = 1024,
  clientWidth = 1024,
} = {}) {
  const writes = [];
  const timers = [];
  const dialog = createDialog();
  const documentElement = { classList: new FakeClassList(), clientWidth };
  const body = { appended: [], append(node) { body.appended.push(node); } };
  const attributes = new Set(staged ? ['data-staged', 'inert'] : []);
  const switchLink = createLink();
  const compareLink = createLink();
  const content = { name: 'content' };
  const page = {
    __vue__: hydrated ? {} : undefined,
    children: [],
    querySelector: () => content,
    insertBefore(node, before) {
      node.parentNode = page;
      node.nextElementSibling = before;
      page.inserts = (page.inserts ?? 0) + 1;
    },
  };
  const banner = {
    dataset: { current: '17.1', latest: '19.0', prefix: 'javascript-data-grid' },
    style: {},
    parentNode: null,
    nextElementSibling: null,
    hasAttribute: (name) => attributes.has(name),
    removeAttribute: (name) => attributes.delete(name),
    querySelector: (selector) => ({ '[data-switch]': switchLink, '[data-compare]': compareLink })[selector] ?? null,
  };
  const routerHooks = [];
  const loadHandlers = {};
  const observers = [];
  const app = vue ? { __vue__: { $router: { afterEach: (hook) => routerHooks.push(hook) }, $nextTick: (callback) => callback() } } : {};
  const template = { content: { firstElementChild: { cloneNode: () => dialog } } };
  const storage = {
    getItem() {
      if (throwingStorage) throw new Error('denied');

      return stored === undefined ? null : (typeof stored === 'string' ? stored : JSON.stringify(stored));
    },
    setItem(key, value) {
      if (throwingStorage) throw new Error('denied');

      writes.push([key, JSON.parse(value)]);
    },
  };
  const documentFake = {
    readyState,
    cookie,
    activeElement: activeElement ?? body,
    body,
    documentElement,
    getElementById: (id) => ({
      'hot-old-docs-banner': banner,
      'hot-old-docs-dialog-template': template,
      app,
    })[id] ?? null,
    querySelector: (selector) => (selector === 'main.page' ? page : null),
  };
  const windowFake = {
    localStorage: storage,
    innerWidth,
    location: { pathname },
    Cookiebot: cookiebot,
    HTMLDialogElement: showModal ? { prototype: { showModal() {} } } : undefined,
    addEventListener(type, handler) {
      (loadHandlers[type] ??= []).push(handler);
    },
    MutationObserver: class {
      constructor(callback) {
        this.callback = callback;
        this.observing = false;
        observers.push(this);
      }

      observe() {
        this.observing = true;
      }

      disconnect() {
        this.observing = false;
      }
    },
    getComputedStyle: contentStyle ? () => contentStyle : undefined,
  };
  const context = {
    window: windowFake,
    document: documentFake,
    navigator: { webdriver },
    setTimeout: (callback) => timers.push(callback),
    Date: { now: () => NOW },
  };

  vm.runInNewContext(SCRIPT, context);
  // The VuePress path waits on a promise for the Vue root.
  await new Promise((resolve) => setImmediate(resolve));

  return { observers, loadHandlers, windowFake, dialog, documentElement, body, banner, page, routerHooks, timers, writes, switchLink, compareLink, attributes, content };
}

test('opens the popup once, focuses "Switch to" and locks the page scroll', async () => {
  const { dialog, documentElement, body, writes } = await runScript();

  assert.equal(dialog.isOpen, true);
  assert.deepEqual(body.appended, [dialog]);
  assert.equal(dialog.links['[data-switch]'].focused, true);
  assert.equal(documentElement.classList.contains('hot-old-docs-scroll-lock'), true);
  // Opening records nothing; closing does.
  assert.deepEqual(writes, []);
});

test('closing records the pair, unlocks the scroll, and removes the dialog', async () => {
  const { dialog, documentElement, writes } = await runScript();

  dialog.close();

  assert.deepEqual(writes, [[KEY, { '17.1->19.0': NOW }]]);
  assert.equal(documentElement.classList.contains('hot-old-docs-scroll-lock'), false);
  assert.equal(dialog.removed, true);
});

test('keeps the scrollbar gutter only when a classic scrollbar was showing, and removes both classes on close', async () => {
  // The root is narrower than the window: a 15 px classic scrollbar takes the difference.
  const withScrollbar = await runScript({ innerWidth: 1024, clientWidth: 1009 });

  assert.equal(withScrollbar.documentElement.classList.contains('hot-old-docs-scroll-lock'), true);
  assert.equal(withScrollbar.documentElement.classList.contains('hot-old-docs-scroll-lock--gutter'), true);

  withScrollbar.dialog.close();

  assert.equal(withScrollbar.documentElement.classList.contains('hot-old-docs-scroll-lock'), false);
  assert.equal(withScrollbar.documentElement.classList.contains('hot-old-docs-scroll-lock--gutter'), false);

  // No scrollbar, or an overlay one: the widths are equal and nothing would move.
  const overlay = await runScript({ innerWidth: 1024, clientWidth: 1024 });

  assert.equal(overlay.documentElement.classList.contains('hot-old-docs-scroll-lock'), true);
  assert.equal(overlay.documentElement.classList.contains('hot-old-docs-scroll-lock--gutter'), false);

  overlay.dialog.close();
  assert.equal(overlay.documentElement.classList.contains('hot-old-docs-scroll-lock'), false);
});

test('stays closed for a pair dismissed within the last 7 days', async () => {
  for (const age of [0, 1 * DAY, 7 * DAY - 1]) {
    const { dialog } = await runScript({ stored: { '17.1->19.0': NOW - age } });

    assert.equal(dialog.isOpen, false, `age ${age}`);
  }
});

test('opens again after 7 days', async () => {
  for (const age of [7 * DAY, 30 * DAY]) {
    const { dialog } = await runScript({ stored: { '17.1->19.0': NOW - age } });

    assert.equal(dialog.isOpen, true, `age ${age}`);
  }
});

test('a time in the future does not count as dismissed', async () => {
  const { dialog } = await runScript({ stored: { '17.1->19.0': NOW + DAY } });

  assert.equal(dialog.isOpen, true);
});

test('another pair does not dismiss this one', async () => {
  const { dialog } = await runScript({ stored: { '12.0->19.0': NOW, '17.1->18.1': NOW } });

  assert.equal(dialog.isOpen, true);
});

test('an unreadable stored value counts as empty, and the next write replaces it', async () => {
  const unreadable = [
    'not json',
    '"a string"',
    '["17.1->19.0"]',
    'null',
    '42',
    { '17.1->19.0': 'yesterday' },
    { '17.1->19.0': null },
    { '17.1->19.0': { at: NOW } },
  ];

  for (const stored of unreadable) {
    const { dialog, writes } = await runScript({ stored });

    assert.equal(dialog.isOpen, true, JSON.stringify(stored));
    dialog.close();
    assert.deepEqual(writes, [[KEY, { '17.1->19.0': NOW }]], JSON.stringify(stored));
  }
});

test('a write drops expired pairs and pairs for an older latest, and keeps the others', async () => {
  const { dialog, writes } = await runScript({
    stored: {
      '12.0->19.0': NOW - DAY,
      '9.0->19.0': NOW - 8 * DAY,
      '12.0->18.1': NOW - DAY,
      '14.6->19.0': NOW + DAY,
    },
  });

  dialog.close();

  assert.deepEqual(writes, [[KEY, { '12.0->19.0': NOW - DAY, '17.1->19.0': NOW }]]);
});

test('storage that throws neither stops the popup nor the close', async () => {
  const { dialog, writes, documentElement } = await runScript({ throwingStorage: true });

  assert.equal(dialog.isOpen, true);
  assert.doesNotThrow(() => dialog.close());
  assert.deepEqual(writes, []);
  assert.equal(documentElement.classList.contains('hot-old-docs-scroll-lock'), false);
});

test('opens nothing when a control has the focus, in an automated browser, or without showModal', async () => {
  assert.equal((await runScript({ activeElement: { tagName: 'INPUT' } })).dialog.isOpen, false);
  assert.equal((await runScript({ webdriver: true })).dialog.isOpen, false);
  assert.equal((await runScript({ showModal: false })).dialog.isOpen, false);
});

test('skips a page load while the consent answer is pending, and records nothing', async () => {
  const pending = await runScript({ cookiebot: { hasResponse: false } });

  assert.equal(pending.dialog.isOpen, false);
  assert.deepEqual(pending.writes, []);
});

test('opens when the consent is answered, stored, or Cookiebot is absent', async () => {
  assert.equal((await runScript({ cookiebot: { hasResponse: true } })).dialog.isOpen, true);
  // Cookiebot reports no response for about two seconds also for a visitor who answered before.
  assert.equal((await runScript({ cookiebot: { hasResponse: false }, cookie: 'a=1; CookieConsent=-2' })).dialog.isOpen, true);
  assert.equal((await runScript({ cookiebot: undefined })).dialog.isOpen, true);
});

test('a click on either action records the pair and leaves the popup open', async () => {
  for (const target of ['[data-switch]', '[data-compare]']) {
    const { dialog, writes } = await runScript();

    dialog.emit('click', { target: { closest: (selector) => (selector.includes(target) ? {} : null) } });

    assert.deepEqual(writes, [[KEY, { '17.1->19.0': NOW }]], target);
    assert.equal(dialog.isOpen, true, target);
  }
});

test('a click on the backdrop closes only when the press began there too', async () => {
  const outside = (dialogNode) => ({ target: dialogNode, clientX: 10, clientY: 10, closest: () => null });
  const inside = (dialogNode) => ({ target: dialogNode, clientX: 200, clientY: 200 });

  const pressed = await runScript();

  pressed.dialog.emit('pointerdown', outside(pressed.dialog));
  pressed.dialog.emit('click', outside(pressed.dialog));
  assert.equal(pressed.dialog.isOpen, false);
  assert.equal(pressed.writes.length, 1);

  // A drag that began inside the box (selecting text) and ended on the backdrop.
  const dragged = await runScript();

  dragged.dialog.emit('pointerdown', inside(dragged.dialog));
  dragged.dialog.emit('click', outside(dragged.dialog));
  assert.equal(dragged.dialog.isOpen, true);

  // A click on the dialog's own box is no click on the backdrop.
  const boxed = await runScript();

  boxed.dialog.emit('pointerdown', inside(boxed.dialog));
  boxed.dialog.emit('click', inside(boxed.dialog));
  assert.equal(boxed.dialog.isOpen, true);
});

test('points the popup actions at the framework of the page being read', async () => {
  const react = await runScript({ pathname: '/docs/17.1/react-data-grid/introduction/' });

  assert.equal(react.dialog.links['[data-switch]'].href, 'https://handsontable.com/docs/react-data-grid/');
  assert.equal(
    react.dialog.links['[data-compare]'].href,
    'https://handsontable.com/docs/react-data-grid/changes-between-versions/?from=17.1&to=19.0'
  );

  // The flat 9.0 to 12.0 layout has no framework in the path: the baked one stays.
  const flat = await runScript({ pathname: '/docs/12.0/column-sorting/' });

  assert.equal(flat.dialog.links['[data-switch]'].href, 'https://handsontable.com/docs/javascript-data-grid/');
});

test('VuePress: moves the staged banner into the page once the app exists, then opens the popup', async () => {
  const { banner, page, content, attributes, documentElement, dialog } = await runScript({ staged: true });

  assert.equal(banner.parentNode, page);
  assert.equal(banner.nextElementSibling, content);
  assert.equal(attributes.has('data-staged'), false);
  assert.equal(attributes.has('inert'), false);
  assert.equal(documentElement.classList.contains('hot-old-docs-ready'), true);
  assert.equal(dialog.isOpen, true);
});

test('the popup waits for the load event, and a VuePress banner does not', async () => {
  const astro = await runScript({ readyState: 'loading' });

  assert.equal(astro.dialog.isOpen, false);
  astro.loadHandlers.load[0]();
  assert.equal(astro.dialog.isOpen, true);

  const vuepress = await runScript({ readyState: 'loading', staged: true });

  // The banner is already in the page, so the old one is hidden at once.
  assert.equal(vuepress.banner.parentNode, vuepress.page);
  assert.equal(vuepress.dialog.isOpen, false);
  vuepress.loadHandlers.load[0]();
  assert.equal(vuepress.dialog.isOpen, true);
});

test('VuePress: puts the banner back after a route change dropped it', async () => {
  const { banner, page, routerHooks, content } = await runScript({ staged: true, pathname: '/docs/12.4/javascript-data-grid/' });

  assert.equal(routerHooks.length, 1);
  const insertsBefore = page.inserts;

  // The page was re-rendered and the banner is no longer in it.
  banner.parentNode = null;
  banner.nextElementSibling = null;
  routerHooks[0]();

  assert.equal(page.inserts, insertsBefore + 1);
  assert.equal(banner.parentNode, page);
  assert.equal(banner.nextElementSibling, content);
});

test('VuePress: puts the banner back when the app draws the page again soon after it came up', async () => {
  const { banner, page, observers, timers, content } = await runScript({ staged: true });

  assert.equal(observers.length, 1);
  assert.equal(observers[0].observing, true);

  banner.parentNode = null;
  banner.nextElementSibling = null;
  observers[0].callback();
  observers[0].callback();
  // One check is scheduled per burst of changes, not one per change.
  const checks = timers.splice(0);
  const insertsBefore = page.inserts;

  checks.forEach((callback) => callback());

  assert.equal(page.inserts, insertsBefore + 1);
  assert.equal(banner.parentNode, page);
  assert.equal(banner.nextElementSibling, content);
});

test('VuePress: a route change to another framework updates the banner links', async () => {
  const { windowFake, routerHooks, switchLink, compareLink } = await runScript({
    staged: true,
    pathname: '/docs/12.4/javascript-data-grid/',
  });

  assert.equal(switchLink.href, 'https://handsontable.com/docs/javascript-data-grid/');

  windowFake.location.pathname = '/docs/12.4/react-data-grid/introduction/';
  routerHooks[0]();

  assert.equal(switchLink.href, 'https://handsontable.com/docs/react-data-grid/');
  assert.equal(
    compareLink.href,
    'https://handsontable.com/docs/react-data-grid/changes-between-versions/?from=17.1&to=19.0'
  );
});

test('VuePress: gives the banner the horizontal box of the page content', async () => {
  const { banner } = await runScript({
    staged: true,
    contentStyle: {
      marginLeft: '0px', marginRight: '0px', paddingLeft: '64px', paddingRight: '40px', maxWidth: 'calc(100% - 370px)',
    },
  });

  assert.equal(banner.style.marginLeft, 'calc(0px + 64px)');
  assert.equal(banner.style.marginRight, 'calc(0px + 40px)');
  assert.equal(banner.style.maxWidth, 'calc(100% - 370px)');

  const unbounded = await runScript({
    staged: true,
    contentStyle: { marginLeft: '0px', marginRight: '0px', paddingLeft: '0px', paddingRight: '0px', maxWidth: 'none' },
  });

  assert.equal(unbounded.banner.style.maxWidth, '');
});

test('VuePress: leaves the old banner alone when the Vue app never comes up', async () => {
  const { banner, attributes, documentElement } = await runScript({ staged: true, vue: false });

  // Nothing moved, so nothing may hide the old banner.
  assert.equal(banner.parentNode, null);
  assert.equal(attributes.has('data-staged'), true);
  assert.equal(documentElement.classList.contains('hot-old-docs-ready'), false);
});

test('VuePress: waits until the page component has hydrated before it moves the banner', async () => {
  const { banner, page, timers, documentElement } = await runScript({ staged: true, hydrated: false });

  // The app object exists, but the server-rendered page is not matched to its
  // virtual nodes yet: a node added now would be taken for the content.
  assert.equal(banner.parentNode, null);
  assert.equal(documentElement.classList.contains('hot-old-docs-ready'), false);

  page.__vue__ = {};
  timers.splice(0).forEach((callback) => callback());
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(banner.parentNode, page);
  assert.equal(documentElement.classList.contains('hot-old-docs-ready'), true);
});
