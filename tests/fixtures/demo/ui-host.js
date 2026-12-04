/**
 * Builds a grid in one of the hosts the grid supports, for the specs that read menus, the Filters
 * panel and the editor lists through `fixtures/pages/UiHostPage.ts`.
 *
 * Loaded by `ui-host.html` (the `plain`, `shadow`, `iframe` and `ui-container` hosts) and by
 * `ui-host-trusted-types.html` (the `trusted-types` host). A page sets `window.htTheme` and
 * `window.htHost` from its fail-loud param block before this file runs, and loads the bundle under
 * test itself. This file builds no grid on load: a spec calls `window.buildGrid(settings)`.
 *
 * Settings cross `page.evaluate()` as JSON, so they hold plain data only. Every grid gets the test
 * license key, a `data-testid="cell-<row>-<col>"` on each cell and `data-testid="header-<col>"` on
 * each column header, stamped from hooks so a cell type keeps its own renderer. In the
 * `ui-container` host, `contextMenu` and `dropdownMenu` get `uiContainer` set to an element of the
 * parent document.
 */
(function() {
  const STYLESHEETS = [
    '/handsontable/styles/handsontable.min.css',
    `/handsontable/styles/ht-theme-${window.htTheme}.min.css`,
  ];

  /**
   * Loads one stylesheet into a document and resolves when it applied.
   *
   * @param {Document|ShadowRoot} target The document or shadow root to style.
   * @param {string} href The stylesheet URL.
   * @returns {Promise<void>}
   */
  function loadStyle(target, href) {
    const doc = target.ownerDocument ?? target;

    return new Promise((resolve, reject) => {
      const link = doc.createElement('link');

      link.rel = 'stylesheet';
      link.href = href;
      link.addEventListener('load', () => resolve());
      link.addEventListener('error', () => reject(new Error(`failed to load ${href}`)));
      (target.head ?? target).appendChild(link);
    });
  }

  /**
   * Creates the grid container inside a parent node of any document.
   *
   * @param {Node} parent The node the container goes into.
   * @param {Document} doc The document that owns the container.
   * @returns {HTMLElement}
   */
  function createContainer(parent, doc) {
    const container = doc.createElement('div');

    container.setAttribute('data-testid', 'grid');
    container.className = `ht-theme-${window.htTheme}`;
    parent.appendChild(container);

    return container;
  }

  /**
   * Replaces the iframe's document with an empty, styled one.
   *
   * @returns {Promise<Document>}
   */
  async function resetFrame() {
    const frame = document.querySelector('[data-testid="grid-frame"]');
    const doc = frame.contentDocument;

    doc.open();
    doc.write('<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body></body></html>');
    doc.close();
    doc.body.style.margin = '0';
    await Promise.all(STYLESHEETS.map(href => loadStyle(doc, href)));

    return doc;
  }

  /**
   * Builds the container for the active host.
   *
   * @returns {Promise<HTMLElement>}
   */
  async function hostContainer() {
    const mount = document.querySelector('[data-testid="host-mount"]');

    if (window.htHost === 'shadow') {
      mount.replaceChildren();

      const shadowHost = document.createElement('div');

      shadowHost.setAttribute('data-testid', 'shadow-host');
      mount.appendChild(shadowHost);

      const shadowRoot = shadowHost.attachShadow({ mode: 'open' });

      await Promise.all(STYLESHEETS.map(href => loadStyle(shadowRoot, href)));

      return createContainer(shadowRoot, document);
    }

    if (window.htHost === 'iframe' || window.htHost === 'ui-container') {
      const doc = await resetFrame();

      return createContainer(doc.body, doc);
    }

    mount.replaceChildren();

    return createContainer(mount, document);
  }

  /**
   * Adds `uiContainer` to a menu setting, whatever shape the setting has.
   *
   * @param {*} setting The `contextMenu` or `dropdownMenu` value.
   * @param {HTMLElement} uiContainer The element the menu renders into.
   * @returns {*}
   */
  function withUiContainer(setting, uiContainer) {
    if (setting === undefined || setting === false) {
      return setting;
    }
    if (Array.isArray(setting)) {
      return { items: setting, uiContainer };
    }
    if (typeof setting === 'object' && setting !== null) {
      return { ...setting, uiContainer };
    }

    return { uiContainer };
  }

  window.buildGrid = async function(settings = {}) {
    if (window.hot) {
      window.hot.destroy();
      window.hot = undefined;
    }

    delete window.htBuildError;

    const container = await hostContainer();
    const finalSettings = {
      ...settings,
      licenseKey: window.htTestLicenseKey,
      afterRenderer(td, row, col) {
        td.setAttribute('data-testid', `cell-${row}-${col}`);
      },
      afterGetColHeader(col, th) {
        th.setAttribute('data-testid', `header-${col}`);
      },
    };

    if (window.htHost === 'ui-container') {
      const uiContainer = document.querySelector('[data-testid="ui-container"]');

      finalSettings.contextMenu = withUiContainer(finalSettings.contextMenu, uiContainer);
      finalSettings.dropdownMenu = withUiContainer(finalSettings.dropdownMenu, uiContainer);
    }

    try {
      window.hot = new Handsontable(container, finalSettings);
    } catch (error) {
      window.htBuildError = String((error && error.stack) || error);
      throw error;
    }
  };
}());
