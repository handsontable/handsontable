/**
 * A probe, not a fixture feature: `?probe=` changes what takes the Tab entry above the rows on the page
 * that loads this file, without a change to the product. An absent value changes nothing, and an unknown
 * value throws.
 *
 * The core creates the grid root (`hot.rootElement`) in its constructor and registers the focus scopes
 * there too, after it has built the plugins. So the probe registers a plugin, never enabled, whose
 * constructor runs in between: the root exists, and the focus detector has not read it yet.
 *
 * - `v1`: the root has `tabindex="0"` before the detector installs, so its `tabindex` never changes.
 * - `v2`: a hidden element sits between the top focus catcher and the root, so the catcher is the entry.
 * - `v3`: the root is the entry, and its focus source is kept off the DOM, so the attribute never changes.
 */
(function() {
  const PROBES = { v1: 'v1', v2: 'v2', v3: 'v3' };
  const requested = new URLSearchParams(location.search).get('probe');
  const probe = requested === null ? null : PROBES[requested];

  if (requested !== null && !probe) {
    throw new Error('Unknown ?probe= value: ' + JSON.stringify(requested));
  }

  window.htRootFocusProbe = probe;

  /**
   * Keeps the root's focus source in memory: the grid reads and writes it through `dataset`, and the
   * attribute is never written.
   *
   * @param {HTMLElement} root The grid root.
   */
  function keepFocusSourceOffTheDom(root) {
    const real = root.dataset;
    let source;

    Object.defineProperty(root, 'dataset', {
      configurable: true,
      value: new Proxy(real, {
        get: (target, key) => (key === 'htFocusSource' ? source : target[key]),
        has: (target, key) => (key === 'htFocusSource' ? source !== undefined : key in target),
        set: (target, key, value) => {
          if (key === 'htFocusSource') {
            source = String(value);
          } else {
            target[key] = value;
          }

          return true;
        },
        deleteProperty: (target, key) => {
          if (key === 'htFocusSource') {
            source = undefined;
          } else {
            delete target[key];
          }

          return true;
        },
      }),
    });
  }

  /**
   * Puts a hidden element right before the root, so the top focus catcher's next sibling is not the root.
   *
   * @param {HTMLElement} root The grid root.
   */
  function insertSpacer(root) {
    const spacer = root.ownerDocument.createElement('span');

    spacer.hidden = true;
    spacer.setAttribute('data-root-focus-probe', '');
    root.before(spacer);
  }

  /**
   * Applies the page's probe to a grid root.
   *
   * @param {HTMLElement} root The grid root.
   */
  function applyProbe(root) {
    if (probe === 'v1') {
      root.setAttribute('tabindex', '0');
    } else if (probe === 'v2') {
      insertSpacer(root);
    } else if (probe === 'v3') {
      keepFocusSourceOffTheDom(root);
    }
  }

  /**
   * Registers the probe's plugin. A fixture calls it right before it builds the grid, once the bundle
   * is loaded.
   */
  window.htApplyRootFocusProbe = function() {
    const { BasePlugin, registerPlugin } = Handsontable.plugins;

    if (!probe || window.htRootFocusProbeRegistered) {
      return;
    }

    window.htRootFocusProbeRegistered = true;

    class RootFocusProbe extends BasePlugin {
      static get PLUGIN_KEY() {
        return 'rootFocusProbe';
      }

      static get PLUGIN_PRIORITY() {
        return 9000;
      }

      constructor(hot) {
        super(hot);

        if (hot.rootElement.parentElement === hot.rootGridContentElement) {
          applyProbe(hot.rootElement);
        }
      }

      isEnabled() {
        return false;
      }
    }

    registerPlugin(RootFocusProbe);
  };
}());
