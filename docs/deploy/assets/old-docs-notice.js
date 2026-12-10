/*
 * Behavior of the old-docs notice that injectOldDocsNotice.mjs adds to the
 * frozen docs versions (9.0 to 18.1). The markup is baked into each page at
 * deploy time with both versions, so nothing here fetches data.
 *
 * It does three things:
 *   1. On a VuePress page, moves the banner into the page once the Vue app is
 *      alive, and keeps it there across client-side route changes.
 *   2. Keeps the two actions' links on the framework of the page being read.
 *   3. Opens the "You're viewing old docs" popup once per version pair for
 *      DISMISS_DAYS, by the same rules and the same storage key as the popup of
 *      the current docs (PageTitle.astro), so a reader who closes one does not
 *      get the other.
 *
 * Plain ES2020, no globals, no imports: the pages hold no bundler and the
 * Starlight variables do not exist there.
 */
(function () {
  'use strict';

  const DISMISS_KEY = 'hot-newer-version-dismissed';
  const DISMISS_DAYS = 7;
  const DISMISS_MS = DISMISS_DAYS * 24 * 60 * 60 * 1000;
  const BANNER_ID = 'hot-old-docs-banner';
  const TEMPLATE_ID = 'hot-old-docs-dialog-template';
  const READY_CLASS = 'hot-old-docs-ready';
  const SCROLL_LOCK_CLASS = 'hot-old-docs-scroll-lock';
  // Added with it only when the page shows a classic scrollbar, so the layout
  // keeps the scrollbar's width instead of shifting when it goes away. A page
  // with no scrollbar (or overlay scrollbars) gets no gutter, so nothing moves.
  const SCROLL_GUTTER_CLASS = 'hot-old-docs-scroll-lock--gutter';
  const APP_WAIT_MS = 10000;
  const APP_POLL_MS = 50;
  const SETTLE_MS = 5000;
  const FRAMEWORK_PATTERN = /\/(javascript|react|angular|vue)-data-grid\//;

  /**
   * The stored value maps "current->latest" to the time (ms since the epoch)
   * the reader closed the popup for that pair. Anything else, and any entry
   * that is not a finite number, counts as empty.
   *
   * @returns {Record<string, number>}
   */
  function readDismissed() {
    try {
      const parsed = JSON.parse(window.localStorage.getItem(DISMISS_KEY) ?? '');

      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

      const pairs = {};

      Object.entries(parsed).forEach(([pair, closedAt]) => {
        if (typeof closedAt === 'number' && Number.isFinite(closedAt)) pairs[pair] = closedAt;
      });

      return pairs;
    } catch {
      // Storage missing or throwing (private mode), or not JSON: no history.
      return {};
    }
  }

  /**
   * A time in the future (a clock that moved back) is not recent: the popup
   * must not stay hidden for longer than DISMISS_DAYS.
   *
   * @param {number} closedAt
   * @returns {boolean}
   */
  function isRecent(closedAt) {
    const age = Date.now() - closedAt;

    return age >= 0 && age < DISMISS_MS;
  }

  function isDismissed(pair) {
    const closedAt = readDismissed()[pair];

    return closedAt !== undefined && isRecent(closedAt);
  }

  function writeDismissed(pair, latest) {
    try {
      // A pair that expired, or one for an older "latest", can never match
      // again; drop it to keep the value small.
      const pairs = {};

      Object.entries(readDismissed()).forEach(([stored, closedAt]) => {
        if (stored.endsWith(`->${latest}`) && isRecent(closedAt)) pairs[stored] = closedAt;
      });
      pairs[pair] = Date.now();

      window.localStorage.setItem(DISMISS_KEY, JSON.stringify(pairs));
    } catch {
      // Ignore: the popup then opens on every page, see readDismissed().
    }
  }

  /**
   * The visitor has not answered the consent banner yet. Cookiebot (implied
   * consent) records the answer during the visitor's first click on a link or
   * a button, and a modal opened then covers that click. Cookiebot reports
   * `hasResponse: false` for about two seconds after it loads, also for a
   * visitor who answered earlier, so its stored answer (the `CookieConsent`
   * cookie) is read first.
   *
   * @returns {boolean}
   */
  function isConsentPending() {
    const cookiebot = window.Cookiebot;

    if (!cookiebot || /(?:^|;\s*)CookieConsent=/.test(document.cookie)) return false;

    return cookiebot.hasResponse === false;
  }

  /**
   * showModal() makes the rest of the page inert and moves the focus, which
   * would cut off a reader who is typing in the search or in an example.
   *
   * @returns {boolean}
   */
  function isFocusIdle() {
    return !document.activeElement || document.activeElement === document.body;
  }

  /**
   * @param {string} pathname
   * @param {string} fallback The prefix baked into the page at deploy time.
   * @returns {string}
   */
  function frameworkPrefix(pathname, fallback) {
    const match = FRAMEWORK_PATTERN.exec(pathname);

    return match ? `${match[1]}-data-grid` : fallback;
  }

  /**
   * Points the two actions at the framework the reader is on now. A VuePress
   * route change can switch the framework without a page load, and the baked
   * links are the ones of the page that was loaded.
   *
   * @param {Element} root
   * @param {string} current
   * @param {string} latest
   * @param {string} prefix
   */
  function setLinks(root, current, latest, prefix) {
    const base = `https://handsontable.com/docs/${prefix}/`;
    const compare = root.querySelector('[data-compare]');
    const toLatest = root.querySelector('[data-switch]');

    if (toLatest) toLatest.href = base;
    if (compare) {
      compare.href = `${base}changes-between-versions/?from=${encodeURIComponent(current)}&to=${encodeURIComponent(latest)}`;
    }
  }

  function openDialog(template, banner, current, latest) {
    const dialog = template.content.firstElementChild.cloneNode(true);
    const pair = `${current}->${latest}`;

    setLinks(dialog, current, latest, frameworkPrefix(window.location.pathname, banner.dataset.prefix));

    // A click on the backdrop lands on the dialog element, outside its box.
    const isOnBackdrop = (event) => {
      const box = dialog.getBoundingClientRect();

      return event.target === dialog && (event.clientX < box.left || event.clientX > box.right
        || event.clientY < box.top || event.clientY > box.bottom);
    };
    // Releasing the mouse over the backdrop after a drag that began inside the
    // box (selecting text) also yields a click on the dialog. Close only when
    // the press began on the backdrop too.
    let pressBeganOnBackdrop = false;

    dialog.addEventListener('pointerdown', (event) => {
      pressBeganOnBackdrop = isOnBackdrop(event);
    });
    dialog.addEventListener('click', (event) => {
      // The reader acted on the popup. The page may stay open (a new tab), or
      // Back may return to it, so this counts as closing it.
      if (event.target.closest('[data-switch], [data-compare]')) {
        writeDismissed(pair, latest);

        return;
      }

      if (pressBeganOnBackdrop && isOnBackdrop(event)) dialog.close();

      pressBeganOnBackdrop = false;
    });
    dialog.addEventListener('close', () => {
      document.documentElement.classList.remove(SCROLL_LOCK_CLASS, SCROLL_GUTTER_CLASS);
      writeDismissed(pair, latest);
      dialog.remove();
    }, { once: true });

    document.body.append(dialog);

    const root = document.documentElement;

    // Measured before the lock: once overflow is hidden the scrollbar is gone.
    if (window.innerWidth > root.clientWidth) root.classList.add(SCROLL_GUTTER_CLASS);

    root.classList.add(SCROLL_LOCK_CLASS);
    dialog.showModal();
    // Start on the main action rather than the X, which comes first in the DOM.
    dialog.querySelector('[data-switch]').focus();
  }

  function maybeOpenPopup(banner, current, latest) {
    const template = document.getElementById(TEMPLATE_ID);

    if (!template || typeof window.HTMLDialogElement?.prototype?.showModal !== 'function') return;

    // Test suites and headless fetchers would get a modal that makes every
    // page inert. The banner is their signal.
    if (navigator.webdriver) return;

    if (isConsentPending()) return;
    if (isDismissed(`${current}->${latest}`)) return;
    if (!isFocusIdle()) return;

    openDialog(template, banner, current, latest);
  }

  /**
   * Resolves with the Vue root of a VuePress page, or null when it does not
   * come up in time. Editing the server-rendered markup inside `#app` before
   * the app hydrates would make a later route change fail, so nothing moves
   * until the root instance exists.
   *
   * @returns {Promise<object|null>}
   */
  function whenVueReady() {
    return new Promise((resolve) => {
      const startedAt = Date.now();
      const poll = () => {
        const app = document.getElementById('app');
        const page = document.querySelector('main.page');

        // The page component hydrates the server-rendered markup by position,
        // and it can do that after the app object exists, when its lazy chunk
        // arrives. A node added to `main.page` before then is matched to the
        // content's virtual node and takes over its class and children.
        // `__vue__` on the page element is set once that hydration is done.
        if (app && app.__vue__ && (!page || page.__vue__)) {
          resolve(app.__vue__);
        } else if (Date.now() - startedAt > APP_WAIT_MS) {
          resolve(null);
        } else {
          setTimeout(poll, APP_POLL_MS);
        }
      };

      poll();
    });
  }

  /**
   * Gives the banner the horizontal box of the page content. The themes of
   * the frozen versions differ: the oldest one lets the content run under a
   * fixed table of contents with its own padding and a `max-width` in percent,
   * the others center a 720 or 740 px column. Reading the content's own
   * computed box keeps the banner on the text column in all of them.
   *
   * @param {Element} banner
   * @param {Element} content
   */
  function alignWithContent(banner, content) {
    if (typeof window.getComputedStyle !== 'function') return;

    const style = window.getComputedStyle(content);
    const left = `calc(${style.marginLeft} + ${style.paddingLeft})`;
    const right = `calc(${style.marginRight} + ${style.paddingRight})`;

    banner.style.marginLeft = left;
    banner.style.marginRight = right;
    banner.style.maxWidth = style.maxWidth === 'none' ? '' : style.maxWidth;
  }

  /**
   * Keeps the banner in front of the page content. A route change can
   * re-render `main.page`, so this runs again after each one. Returns false
   * when the page has no place for the banner.
   *
   * @param {Element} banner
   * @returns {boolean}
   */
  function placeInPage(banner) {
    const page = document.querySelector('main.page');
    const content = page && page.querySelector(':scope > .theme-default-content');

    if (!content) return false;

    if (banner.parentNode !== page || banner.nextElementSibling !== content) {
      page.insertBefore(banner, content);
    }

    alignWithContent(banner, content);

    banner.removeAttribute('data-staged');
    banner.removeAttribute('inert');
    document.documentElement.classList.add(READY_CLASS);

    return true;
  }

  /**
   * The app can draw the page again right after it comes up (its first route
   * finishes loading), and the new `main.page` has no banner. For a few seconds
   * every change to the document schedules one check, and the check puts the
   * banner back when it is gone. Later route changes are caught by the router
   * hook instead.
   *
   * @param {() => void} sync
   */
  function keepPlaced(sync) {
    if (typeof window.MutationObserver !== 'function') return;

    let scheduled = false;
    const observer = new window.MutationObserver(() => {
      if (scheduled) return;

      scheduled = true;
      setTimeout(() => {
        scheduled = false;
        sync();
      }, 50);
    });

    observer.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => observer.disconnect(), SETTLE_MS);
  }

  /**
   * Runs the callback after the window's `load` event, so that Cookiebot (a
   * script that holds the event back) has run and isConsentPending() can see
   * it. The popup would otherwise open before the visitor's first click is
   * protected from it.
   *
   * @param {() => void} callback
   */
  function afterLoad(callback) {
    if (document.readyState === 'complete') {
      callback();
    } else {
      window.addEventListener('load', callback, { once: true });
    }
  }

  function init() {
    const banner = document.getElementById(BANNER_ID);

    if (!banner) return;

    const current = banner.dataset.current;
    const latest = banner.dataset.latest;
    const refreshLinks = () => setLinks(banner, current, latest, frameworkPrefix(window.location.pathname, banner.dataset.prefix));
    const showPopup = () => {
      refreshLinks();
      maybeOpenPopup(banner, current, latest);
    };

    if (!banner.hasAttribute('data-staged')) {
      afterLoad(showPopup);

      return;
    }

    // A VuePress page: the banner moves as soon as the app exists, before
    // `load`, so that the old banner is not drawn for long once the app shows
    // it. The popup still waits for `load`.
    whenVueReady().then((vm) => {
      if (vm) {
        const sync = () => {
          if (placeInPage(banner)) refreshLinks();
        };

        sync();
        // A narrower window changes the content's padding and width.
        window.addEventListener('resize', sync);
        keepPlaced(sync);

        if (vm.$router && typeof vm.$router.afterEach === 'function') {
          // The hook runs before the new page is drawn: look again after the
          // next render, and once more for a page that loads its content late.
          vm.$router.afterEach(() => {
            vm.$nextTick(sync);
            setTimeout(sync, 150);
          });
        }
      }

      afterLoad(showPopup);
    });
  }

  if (typeof document === 'undefined') return;

  init();
}());
