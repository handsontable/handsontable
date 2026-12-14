import type { HotInstance } from '../core/types';
import { warn } from '../helpers/console';
import { LAYOUT_UNIT } from '../helpers/dom/layoutUnit';
import handsontableStyles from '../styles/handsontableStyles';

/**
 * The id of the core styles element injected into the document head.
 *
 * @type {string}
 */
const CORE_STYLES_ID = 'handsontable-core-styles';

/**
 * Injects the core Handsontable stylesheet into the head of a document, unless a `style` element
 * with the core styles' id is there already. A grid injects it into its own document; a popup that
 * renders into another document (a `uiContainer` in the parent page of an iframe) injects it there.
 *
 * The element is recognized by its local name, not with `instanceof`: an element of another
 * document is no instance of this window's `HTMLStyleElement`, and the styles would be injected
 * again on every call. The local name is lowercase in an HTML and in an XHTML document alike.
 *
 * @param {Document} targetDocument The document to inject the styles into.
 */
export function injectCoreStyles(targetDocument: Document): void {
  if (!targetDocument.head || targetDocument.getElementById(CORE_STYLES_ID)?.localName === 'style') {
    return;
  }

  const baseStyles = targetDocument.createElement('style');

  baseStyles.id = CORE_STYLES_ID;
  baseStyles.textContent = handsontableStyles;
  targetDocument.head.appendChild(baseStyles);
}

/**
 * Checks whether a value has the format of a theme class name (`ht-theme-<theme-name>`), the only
 * format `StylesHandler#useTheme()` accepts.
 *
 * @param {unknown} themeName The value to check.
 * @returns {boolean}
 */
export function isValidThemeName(themeName: unknown): themeName is string {
  return typeof themeName === 'string' && /ht-theme-.*/.test(themeName);
}

/**
 * Handles the theme-related style operations.
 */
export class StylesHandler {
  /**
   * The instance of the Handsontable.
   *
   * @type {Core}
   */
  readonly #hot: HotInstance;

  /**
   * The name of the theme.
   *
   * @type {string|undefined}
   */
  #themeName: string | undefined;

  /**
   * The instance's root element.
   *
   * @type {HTMLElement}
   */
  readonly #rootElement: HTMLElement;

  /**
   * The computed style of the root element.
   *
   * @type {CSSStyleDeclaration}
   * @private
   */
  #rootComputedStyle: CSSStyleDeclaration | null = null;

  /**
   * Whether the last caching pass ran while the root element resolved no computed styles, so every
   * value it cached describes nothing.
   *
   * @type {boolean}
   * @private
   */
  #cachedWithoutResolvedStyles = false;

  /**
   * The root document of the instance.
   *
   * @type {Document}
   */
  readonly #rootDocument: Document;

  /**
   * Whether this instance was told to inject the core styles, decided once at construction.
   *
   * @type {boolean}
   */
  readonly #injectCoreCss: boolean;

  /**
   * An object to store CSS variable values.
   *
   * @type {object}
   */
  #cssVars: Record<string, unknown> = {};

  /**
   * Lengths resolved by `getResolvedLength()`, in pixels, by the expression they were resolved from.
   *
   * @type {object}
   */
  #resolvedLengths: Record<string, number> = {};

  /**
   * Stores the computed styles for various elements.
   *
   * @type {object} - An object containing the computed styles if a nested structure of `element: { [element type]: {property: value} }`.
   */
  #computedStyles: Record<string, Record<string, string>> = {};

  /**
   * The root element's effective CSS zoom, read with the `#computedStyles` snapshot. WebKit reports the
   * cells' border uninflated under CSS zoom, so this is what tells the row height that the border is
   * painted wider than it reads.
   *
   * @type {number}
   */
  #cssZoom = 1;

  /**
   * The last measured height of a populated cell, together with the two inputs that decide it. Kept
   * apart from `#computedStyles` because that snapshot can predate the theme stylesheet.
   *
   * @type {object|null}
   */
  #renderedCellHeight: {
    declaredRowHeight: number;
    devicePixelRatio: number;
    cellHeight: number;
  } | null = null;

  /**
   * The callback function to be called when the theme changes.
   *
   * @type {function(string)}
   */
  readonly #onThemeChange: Function;

  /**
   * Initializes a new instance of the `StylesHandler` class.
   *
   * @param {object} options The options for the `StylesHandler` instance.
   * @param {Core} options.hot The instance of the Handsontable.
   * @param {HTMLElement} options.rootElement The root element of the instance.
   * @param {Document} options.rootDocument The root document of the instance.
   * @param {function(string)} options.onThemeChange The callback function to be called when the theme changes.
   * @param {boolean} options.injectCoreCss Whether to inject the core styles into the document head.
   */
  constructor({ hot, rootElement, rootDocument, onThemeChange = (_?: unknown) => {}, injectCoreCss = true }: {
    hot: unknown; rootElement: HTMLElement; rootDocument: Document;
    onThemeChange?: Function; injectCoreCss?: boolean;
  }) {
    this.#hot = hot as HotInstance;
    this.#rootElement = rootElement;
    this.#rootDocument = rootDocument;
    this.#onThemeChange = onThemeChange;
    this.#injectCoreCss = injectCoreCss;

    if (injectCoreCss) {
      this.#injectCoreStyles();
    }
  }

  /**
   * Tells whether this instance was told to inject the core styles when it was created. A grid that renders into
   * another document (a menu in a `uiContainer` of an iframe's parent) passes this value on, so the core styles reach
   * that document exactly when the grid that owns it injects them.
   *
   * @returns {boolean}
   */
  isCoreCssInjectionEnabled(): boolean {
    return this.#injectCoreCss;
  }

  /**
   * Retrieves the value of a specified CSS variable.
   *
   * @param {string} variableName - The name of the CSS variable to retrieve.
   * @returns {number|null|undefined} The value of the specified CSS variable, or `undefined` if not found.
   */
  getCSSVariableValue(variableName: string) {
    if (this.#cssVars[`--ht-${variableName}`]) {
      return this.#cssVars[`--ht-${variableName}`];
    }

    const acquiredValue =
      this.#getParsedNumericCSSValue(`--ht-${variableName}`) ??
      this.#getCSSValue(`--ht-${variableName}`);

    if (acquiredValue !== null) {
      this.#cssVars[`--ht-${variableName}`] = acquiredValue;

      return acquiredValue;
    }
  }

  /**
   * Resolves a CSS length expression to pixels in the browser, so a theme token declared in `rem`, `em`
   * or `calc()` counts the same as one declared in `px` (`getCSSVariableValue()` reads such a token as a
   * bare number or a string).
   *
   * The expression is set as the width of a hidden element inside the root element, where the theme
   * tokens are defined, and read back as the rendered width. The answer is cached until the theme
   * changes. An unusable measurement is never cached and answers `null`: a grid built into a hidden tab
   * measures `0`, and so does an expression that names a token the theme does not declare. Neither key
   * would move once the grid is revealed or the theme arrives, so a cached zero would stick for good.
   *
   * @param {string} expression - The CSS length expression, such as `calc(var(--ht-icon-size) + 8px)`.
   * @returns {number|null} The length in pixels, or `null` when it can't be measured.
   */
  getResolvedLength(expression: string): number | null {
    if (expression in this.#resolvedLengths) {
      return this.#resolvedLengths[expression];
    }

    const probe = this.#rootDocument.createElement('div');

    probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;box-sizing:content-box;' +
      'height:0;margin:0;padding:0;border:0;';
    probe.style.width = expression;

    this.#rootElement.appendChild(probe);

    // `offsetWidth`, not `getBoundingClientRect()`: CSS `zoom` on an ancestor scales the second one and
    // not the first, and a token is a length in the grid's own CSS pixels.
    const width = probe.offsetWidth;

    this.#rootElement.removeChild(probe);

    if (!(width > 0)) {
      return null;
    }

    this.#resolvedLengths[expression] = width;

    return width;
  }

  /**
   * Retrieves the computed style value for a specified CSS property of a `td` element.
   *
   * @param {string} cssProperty - The CSS property to retrieve the value for.
   * @returns {number|string|undefined} The value of the specified CSS property, or `undefined` if not found.
   */
  getStyleForTD(cssProperty: string) {
    return this.#computedStyles?.td?.[cssProperty];
  }

  /**
   * Calculates the row height based on the current theme and CSS variables.
   *
   * @param {number} [visualRowIndex] The visual row index.
   * @returns {number} The calculated row height.
   */
  getDefaultRowHeight(visualRowIndex?: number) {
    const rowHeight = this.#calculateRowHeight();

    if (
      visualRowIndex !== undefined &&
      this.firstRenderedRowDrawsTopBorder() &&
      visualRowIndex === this.#hot.view.getFirstRenderedVisibleRow()
    ) {
      // add 1px border-top-width compensation for the first rendered row
      return (rowHeight ?? 0) + 1;
    }

    return rowHeight;
  }

  /**
   * Whether the first rendered body row draws its own 1px `border-top`, which makes it render one
   * pixel taller than every other row.
   *
   * It does only when the grid has no column headers, where that border is the grid's own top frame.
   * With column headers the last head row's `th` owns the gridline below it at every scroll position
   * (DEV-2786, the row-axis twin of #6673), so the first body row renders at the same height as the
   * rest. The rule that produces this is `thead:not(:empty) + tbody > tr:first-child` in
   * `styles/base/_base.scss`.
   *
   * This is the GRID-level answer, which is what the master's row heights need. The rule itself is
   * per table: an overlay clone that renders no head row keeps the border on its own first row, and
   * `axisSizing/oversizedRows` resolves that from each table's `THEAD`.
   *
   * It asks how many header rows are actually RENDERED, not whether `colHeaders` is on, because the
   * two disagree: `afterGetColumnHeaderRenderers` lets a plugin add head rows to a grid that
   * declared none, and NestedHeaders does exactly that whenever it holds a layer, without consulting
   * `colHeaders`. Such a grid has a non-empty `thead`, so the CSS rule fires and its first body row
   * draws no top border, while `hasColHeaders()` still reports `false` - and every caller then
   * compensates for a pixel that is not there. The engine side asks the same question the same way -
   * `getHiderHeightCompensation` in `axisSizing/hiderCompensation.ts` takes the length of the
   * resolved `columnHeaders` array - which is what keeps the two in step.
   *
   * @returns {boolean}
   */
  firstRenderedRowDrawsTopBorder() {
    // The view is absent until the first render; fall back to the setting, which is the only answer
    // available before the header renderers have been resolved.
    if (!this.#hot.view) {
      return !this.#hot.hasColHeaders();
    }

    return this.#hot.view.getColumnHeadersCount() === 0;
  }

  /**
   * Checks if the cells are using the `border-box` box-sizing model.
   *
   * @returns {boolean}
   */
  areCellsBorderBox() {
    return this.getStyleForTD('box-sizing') === 'border-box';
  }

  /**
   * Applies the specified theme to the instance.
   *
   * @param {string|undefined|boolean} [themeName] - The name of the theme to apply.
   */
  useTheme(themeName: string | undefined | boolean) {
    if (!isValidThemeName(themeName)) {
      warn(`${themeName} isn't a valid theme name. Please ensure it follows the format ht-theme-<theme-name>.`);

      return;
    }

    this.#clearCachedValues();

    if (themeName !== this.#themeName) {
      this.#themeName = themeName;
    }

    this.#onThemeChange(this.#themeName);
    this.#cacheStylesheetValues();
  }

  /**
   * Gets the name of the theme.
   *
   * @returns {string|undefined}
   */
  getThemeName() {
    return this.#themeName;
  }

  /**
   * Injects the core Handsontable stylesheet into the document head, skipping injection if it is already present.
   */
  #injectCoreStyles() {
    if (!this.#hot || !this.#rootDocument) {
      return;
    }

    injectCoreStyles(this.#rootDocument);
  }

  /**
   * Calculates the row height based on the current theme and CSS variables.
   *
   * @returns {number|null} The calculated row height, or `null` if any required CSS variable is not found.
   */
  #calculateRowHeight() {
    const lineHeightVarValue = this.getCSSVariableValue('line-height');
    const verticalPaddingVarValue = this.getCSSVariableValue('cell-vertical-padding');
    const renderedBottomBorderWidth = Number.parseFloat(this.getStyleForTD('border-bottom-width') ?? '');
    // The whole-pixel width the declared height counts. Below 100% (a device scale under 1) a border
    // of 1px or wider is counted by its whole pixels, never rounded up: 1.111px at 90% counts 1px, and
    // 2.5px at 40% counts 2px. Rounding counted 3px there, declared every row half a pixel taller than
    // it renders, and left a gap below the rows that the gate below could never close, because the
    // border never read wider than what was counted. One layout unit of slack keeps a whole width
    // reported a hair short (1.99999px) on its pixel. Every other border keeps `Math.round`: 0.8px at
    // 125% still counts the 1px the cells' height rule reserves, 0 stays 0, and a custom border that
    // reads a fraction at or above 100% is counted as it always was.
    const bottomBorderWidth = renderedBottomBorderWidth >= 1 && this.#deviceScale() < 1 ?
      Math.floor(renderedBottomBorderWidth + LAYOUT_UNIT) : Math.round(renderedBottomBorderWidth);

    if (
      lineHeightVarValue === null ||
      verticalPaddingVarValue === null ||
      isNaN(bottomBorderWidth)
    ) {
      return null;
    }

    // `NaN` when a theme variable resolved to nothing: `getCSSVariableValue()` returns `undefined`
    // there, not `null`, so the guard above does not catch it. That is deliberate and load-bearing —
    // every caller coalesces with `?? 0`, which passes `NaN` through but turns `null` into a row
    // height of ZERO, collapsing the grid until the theme lands. The stylesheet is usually just late
    // (a non-blocking `<link>`), and the next draw reads the variables live and recovers. So the
    // value is left exactly as it was; it only must not reach the measurement cache below, whose key
    // `NaN` would never match, re-probing on every call.
    const declaredRowHeight =
      (lineHeightVarValue as number) + (2 * (verticalPaddingVarValue as number)) + bottomBorderWidth;

    // A border wider than the 1px the theme asks for is the whole defect: below 100% zoom the browser
    // cannot paint one thinner than a device pixel, so it reports 1.111px at 90%, 1.25px at 80%, and
    // the cell outgrows its declared box on every row (issue #6280). WebKit paints the same inflated
    // border under CSS zoom but reports 1px, which `#isBorderInflated()` derives from the zoom. Every
    // other case keeps the declared height, which is what this method has always returned:
    //
    //   - exactly 1px, spanning at least one device pixel — nothing to correct;
    //   - below 1px — above 100% the border shrinks to a fraction, but the cell's declared height
    //     governs and the row keeps it;
    //   - a whole number of pixels (2px at 50% zoom) — already rounded correctly, and adding a
    //     measured correction on top overshot by ~0.5px per row;
    //   - 0 — a surface that removes the border, such as the Filters by-value list.
    //
    // The border is read from the `#computedStyles` SNAPSHOT, so this decision is taken at init and
    // retaken on a theme change, an explicit `clearCache()`, or `refreshZoomDependentValues()`, which
    // the core runs on every window resize. That last one is what follows a zoom made after the grid
    // was built (Ctrl+minus on an open page): it clears this snapshot, and the caller then drops the
    // row-height cache and renders, because re-reading the border alone leaves the grid rendering the
    // old sum until the row-height cache AND the hider sizing are invalidated too.
    //
    // `Number.isFinite` first: a `NaN` declared height must never reach the measurement, whose cache
    // key it would defeat (`NaN !== NaN`), turning one probe per theme into a probe — a DOM mutation
    // and a forced layout — on every call, per row, inside the draw.
    if (
      !Number.isFinite(declaredRowHeight) ||
      !this.#isBorderInflated(renderedBottomBorderWidth, bottomBorderWidth)
    ) {
      return declaredRowHeight;
    }

    return this.#resolveRenderedRowHeight(declaredRowHeight, bottomBorderWidth);
  }

  /**
   * Whether the cells' bottom border is painted wider than the whole-pixel width the theme declares,
   * because no device pixel is thin enough to paint it.
   *
   * Chromium reports that inflation in the computed width (1.111px at 90%), so a width above its own
   * rounded value answers it. WebKit does not under CSS zoom: the border reads 1px at every zoom level,
   * while the cell still renders as tall as one whose border was rounded up to a device pixel. For a
   * border that reads a whole, non-zero width, the width it is painted at is therefore derived from the
   * device pixels per CSS pixel (`devicePixelRatio` times the CSS zoom): a border thinner than one device
   * pixel is painted as one, and it is inflated when that is wider than the width the declared height
   * counts. That holds at 50% as well: the border is painted 2px wide while it reads, and is counted
   * as, 1px. It is not inflated when:
   *
   *   - the border spans at least one device pixel (a high-density screen at 90%);
   *   - the border is 0, which the probe cannot represent.
   *
   * An engine that does not implement `currentCSSZoom` (Linux WebKit) gets the zoom from the root's
   * on-screen width against its layout width instead (`#readCSSZoom()`).
   *
   * @param {number} renderedBorderWidth The border width the engine reports, unrounded.
   * @param {number} roundedBorderWidth The width the declared row height counts.
   * @returns {boolean}
   */
  #isBorderInflated(renderedBorderWidth: number, roundedBorderWidth: number): boolean {
    if (renderedBorderWidth > roundedBorderWidth) {
      return true;
    }

    if (!(renderedBorderWidth > 0) || renderedBorderWidth !== roundedBorderWidth) {
      return false;
    }

    const deviceScale = this.#deviceScale();

    if (!(renderedBorderWidth * deviceScale < 1)) {
      return false;
    }

    return 1 / deviceScale > roundedBorderWidth + LAYOUT_UNIT;
  }

  /**
   * The device pixels per CSS pixel the grid renders at: the window's device pixel ratio times the
   * root element's CSS zoom, read with the styles snapshot.
   *
   * @returns {number}
   */
  #deviceScale(): number {
    return this.#devicePixelRatio() * this.#cssZoom;
  }

  /**
   * Replaces the theme's declared row height with the height the browser actually renders, once the
   * inflated border has been established as the reason they differ.
   *
   * The rendered height is measured rather than derived, because it also carries the browser's
   * sub-pixel snapping of the cell box, which no arithmetic here can reproduce: at 90% the arithmetic
   * answer is 29.111px against a rendered 29.097px, and that 0.014px lands on every row.
   *
   * The measurement is only reached when the border is painted wider than the whole-pixel width the
   * declared height counts (`#isBorderInflated()`), which is what makes reading the probe's absolute
   * height safe here. The cells' height rule is
   * `calc(<vertical padding> * 2 + <line height> + 1px)` — a **literal** 1px — so a surface that
   * carries a different border renders a different height than the probe reports, and the caller keeps
   * those on the declared height instead.
   *
   * @param {number} declaredRowHeight The row height derived from the theme's CSS variables.
   * @param {number} roundedBorderWidth The border width the declared row height counts.
   * @returns {number} The row height to size the grid from.
   */
  #resolveRenderedRowHeight(declaredRowHeight: number, roundedBorderWidth: number): number {
    const renderedRowHeight = this.#measureRenderedRowHeight(declaredRowHeight);
    const overgrowth = renderedRowHeight - declaredRowHeight;

    // `>` rather than `!==` also covers a probe that reports nothing usable (`NaN`): the root element
    // resolves no layout — a grid built into a detached or `display: none` container — or the engine
    // lays out nothing at all, jsdom above all.
    if (!(overgrowth > 0)) {
      return declaredRowHeight;
    }

    // What the browser adds cannot exceed the device pixel the border was rounded up to, so the bound
    // is derived from the device scale rather than picked: 0.25px at 80%, 1.5px at 40% CSS zoom in WebKit
    // (the border reads 1px there), 0.5px at the same zoom in Chromium (it reads 2.5px and counts 2).
    // Anything past it is cell styling the probe cannot represent, so the declared height stays
    // authoritative. A fixed cap would be a cliff — a theme override that pushed the cell just past it
    // would silently reopen this defect while a slightly smaller one stayed corrected.
    //
    // The bound is compared with one layout unit of slack. WebKit reports a ratio as a 32-bit float
    // (0.800000011920929 at 80%), so the bound comes out at 0.24999998 while the cell renders exactly
    // 0.25px taller, and a strict comparison rejected the very case it bounds.
    const maxOvergrowth = this.#maxCellOvergrowth(roundedBorderWidth);

    return overgrowth > maxOvergrowth + LAYOUT_UNIT ? declaredRowHeight : renderedRowHeight;
  }

  /**
   * The largest overgrowth still explained by the device-pixel border inflation: the width of one device
   * pixel, in CSS pixels, less the border width the declared height already counts.
   *
   * It uses the device scale, CSS zoom included, because under WebKit's CSS zoom the ratio stays 1
   * while the border is inflated: a bound from the ratio alone fell back to 1px and rejected every zoom
   * below 50%.
   *
   * @param {number} roundedBorderWidth The border width the declared row height counts.
   * @returns {number} The bound, in pixels.
   */
  #maxCellOvergrowth(roundedBorderWidth: number): number {
    const deviceScale = this.#deviceScale();

    // A scale at or above 1 inflates nothing. This is reached there only for a border the engine reports
    // wider than its rounded value without any inflation (a custom fractional border), so fall back to one
    // whole pixel rather than to zero, as before.
    return deviceScale > 0 && deviceScale < 1 ? Math.max((1 / deviceScale) - roundedBorderWidth, 0) : 1;
  }

  /**
   * How much taller than the default height a default row can render, because a cell border cannot
   * be painted thinner than one device pixel.
   *
   * It is read from the device pixel ratio the page renders at NOW, not from the default row height,
   * which follows a zoom change only after the next window resize has re-read the border (see
   * `refreshZoomDependentValues()`): between the zoom and that resize a grid built at 100% still has
   * the declared height while its rows render 0.1px taller at 90%.
   *
   * @returns {number} The overgrowth in pixels, `0` at or above 100%.
   */
  getMaxDefaultRowOvergrowth(): number {
    const devicePixelRatio = this.#devicePixelRatio();

    return devicePixelRatio > 0 && devicePixelRatio < 1 ? (1 / devicePixelRatio) - 1 : 0;
  }

  /**
   * The device pixel ratio the grid's own window renders at.
   *
   * @returns {number} The ratio, or `1` when the window is unavailable.
   */
  #devicePixelRatio(): number {
    return this.#rootDocument.defaultView?.devicePixelRatio ?? 1;
  }

  /**
   * Measures the height a populated cell renders at, reusing the last measurement while the inputs
   * that decide it are unchanged.
   *
   * The measurement cannot join the `#cacheStylesheetValues()` snapshot: that pass can run before the
   * theme stylesheet applies, and unlike `#rootComputedStyle` — a live declaration, so the CSS
   * variables read through it are always current — a snapshotted string stays frozen at whatever the
   * unthemed cell measured. Keying the cache on the declared height and the device pixel ratio
   * re-measures once either moves, which covers a late-arriving theme, and a device pixel ratio change
   * on a grid that was ALREADY below 100% when it was built. A CSS zoom change moves neither key: it,
   * and a grid built at 100% and zoomed out afterwards, reach here once `refreshZoomDependentValues()`
   * has cleared this cache and replaced the snapshot the gate in front of this reads — see the note
   * there.
   *
   * Only a usable measurement is stored. A probe that resolves no layout — a grid built inside a
   * `display: none` tab, accordion or modal — must not be cached: neither key moves when the container
   * is revealed, so the grid would keep the unusable answer for the rest of its life and this fix
   * would never reach the most common way a grid is built off-screen.
   *
   * @param {number} declaredRowHeight The row height derived from the theme's CSS variables.
   * @returns {number} The measured cell height, or `NaN` when the probe resolves no layout.
   */
  #measureRenderedRowHeight(declaredRowHeight: number): number {
    const devicePixelRatio = this.#devicePixelRatio();

    if (
      this.#renderedCellHeight !== null &&
      this.#renderedCellHeight.declaredRowHeight === declaredRowHeight &&
      this.#renderedCellHeight.devicePixelRatio === devicePixelRatio
    ) {
      return this.#renderedCellHeight.cellHeight;
    }

    const cellHeight = Number.parseFloat(this.#getStylesForTD(['height']).height);

    if (cellHeight > 0) {
      this.#renderedCellHeight = { declaredRowHeight, devicePixelRatio, cellHeight };
    }

    return cellHeight;
  }

  /**
   * Caches the computed style values for the root element and `td` element.
   */
  #cacheStylesheetValues() {
    this.#cachedWithoutResolvedStyles = !this.#stylesResolve();
    this.#rootComputedStyle = getComputedStyle(this.#rootElement);
    this.#cssZoom = this.#readCSSZoom();

    const stylesForTD = this.#getStylesForTD([
      'box-sizing',
      'border-bottom-width',
    ]);

    this.#computedStyles.td = {
      ...this.#computedStyles.td,
      ...{
        'box-sizing': stylesForTD['box-sizing'],
        'border-bottom-width': stylesForTD['border-bottom-width'],
      },
    };
  }

  /**
   * Retrieves and processes the computed styles for a `td` element.
   *
   * This method creates a temporary table structure, appends it to the root element,
   * retrieves the computed styles for the `td` element, and then removes the table
   * from the DOM. The computed styles are passed to the provided callback function.
   *
   * It no longer runs only at init: `#measureRenderedRowHeight()` calls it lazily, and
   * `getDefaultRowHeight()` runs inside the Walkontable draw. So this mutates the root element's
   * child list and forces a synchronous layout mid-render. That is why the measurement is cached on
   * the inputs that decide it — one probe per theme per zoom level, not one per call — and why the
   * caller must keep `NaN` out of those keys, since a key that never matches turns this into a
   * forced layout per row per draw.
   *
   * @param {Array} cssProps - An array of CSS properties to retrieve.
   * @returns {object} An object containing the requested computed styles for the `td` element.
   * @private
   */
  #getStylesForTD(cssProps: string[]) {
    const rootDocument = this.#rootDocument;
    const rootElement = this.#rootElement;
    const table = rootDocument.createElement('table');
    const tbody = rootDocument.createElement('tbody');
    const tr = rootDocument.createElement('tr');
    // This needs not to be the first row in order to get "regular" values.
    const tr2 = rootDocument.createElement('tr');
    const td = rootDocument.createElement('td');

    // The probe must carry the grid table's `htCore` class: cell styling (box-sizing,
    // border-bottom-width) is scoped to `table.htCore > … > td`, so a class-less probe reads the
    // browser defaults (content-box / 0px) and flips `areCellsBorderBox()`, corrupting row-height
    // measurement (issue #4363).
    table.className = 'htCore';

    // A non-breaking space gives the probe cell a line box. Without one the cell has no content to
    // lay out, so its used `height` collapses to the height the theme declares instead of the height
    // a populated row actually renders at — and the two differ below 100% zoom (issue #6280).
    td.textContent = '\u00A0';

    tr2.appendChild(td);
    tbody.appendChild(tr);
    tbody.appendChild(tr2);
    table.appendChild(tbody);

    rootElement.appendChild(table);

    const computedStyle = getComputedStyle(td);
    const returnObject: Record<string, string> = {};

    cssProps.forEach((prop: string) => {
      returnObject[prop] = computedStyle.getPropertyValue(prop);
    });

    rootElement.removeChild(table);

    return returnObject;
  }

  /**
   * Parses the numeric value of a specified CSS property from the root element's computed style.
   *
   * @param {string} property - The CSS property to retrieve and parse.
   * @returns {number|null} The parsed value of the CSS property or `null` if non-existent.
   */
  #getParsedNumericCSSValue(property: string) {
    const parsedValue = Math.ceil(Number.parseFloat(this.#getCSSValue(property) ?? ''));

    return Number.isNaN(parsedValue) ? null : parsedValue;
  }

  /**
   * Retrieves the non-numeric value of a specified CSS property from the root element's computed style.
   *
   * @param {string} property - The CSS property to retrieve.
   * @returns {string|null} The value of the specified CSS property or `null` if non-existent.
   */
  #getCSSValue(property: string): string | null {
    const acquiredValue = this.#rootComputedStyle?.getPropertyValue(property) ?? null;

    return acquiredValue === '' ? null : acquiredValue;
  }

  /**
   * Clears the cached values.
   */
  #clearCachedValues() {
    this.#computedStyles = {};
    this.#cssVars = {};
    this.#resolvedLengths = {};
    this.#renderedCellHeight = null;
  }

  /**
   * Checks whether the root element resolves computed styles, so that a value read from them
   * describes how the grid is rendered.
   *
   * An element outside the flat tree resolves against nothing – `getComputedStyle()` yields an empty
   * declaration, or a full property list of empty strings, depending on the engine. Reading `display`
   * separates that from an element that merely generates no boxes, which reads its styles fine.
   *
   * @returns {boolean} `true` when the root element's computed styles resolve.
   * @private
   */
  #stylesResolve(): boolean {
    if (!this.#rootElement.isConnected) {
      return false;
    }

    const elementWindow = this.#rootElement.ownerDocument.defaultView;

    return elementWindow !== null && elementWindow.getComputedStyle(this.#rootElement).display !== '';
  }

  /**
   * Re-reads the cached values when the last pass cached them against unresolved styles and the root
   * element resolves them now.
   *
   * A grid built into an element outside the flat tree caches values that describe nothing, and every
   * size derived from them – the default row height above all – is wrong. Re-reading them is only
   * possible once the element resolves its styles, and it is only necessary if an earlier pass did
   * not, so both are checked here rather than by the caller.
   *
   * @returns {boolean} `true` when the values were re-read, so sizes derived from the old ones have
   *                    to be discarded too.
   */
  recacheValuesMeasuredWithoutStyles(): boolean {
    if (!this.#cachedWithoutResolvedStyles || !this.#stylesResolve()) {
      return false;
    }

    this.clearCache();

    return true;
  }

  /**
   * Re-reads the cell border width the browser renders now and, when a zoom change moved it since the
   * values were cached, clears them so every size derived from them is measured again.
   *
   * Below 100% a browser cannot paint a border thinner than one device pixel, so the cells' 1px border
   * reads 1.25px at 80% zoom and every row renders taller than the theme declares. The row height
   * decides whether to account for that from the border cached by `#cacheStylesheetValues()`, which is
   * taken once. A grid built at 100% and zoomed out afterwards would keep the declared height and sum
   * every row 0.25px short (GitHub #14330). The caller runs this on a window resize, which is what a
   * zoom change fires. Above 100% the border snaps the other way (0.8px at 125%), and that is a change
   * too. A changed CSS zoom on the root element counts as well, because WebKit reads the border as 1px
   * at every CSS zoom level and the row height then derives the inflation from the zoom itself.
   *
   * A border that cannot be read, now or when it was cached (an element outside the flat tree, a
   * document without styles), says nothing about the zoom, so it changes nothing. Whether the grid can
   * be seen is the caller's question: the border of a hidden grid reads as it does on screen, but its
   * rows measure nothing.
   *
   * @returns {boolean} `true` when the border or the CSS zoom changed and the cache was cleared, so
   *                    sizes derived from the old values have to be discarded too.
   */
  refreshZoomDependentValues(): boolean {
    const cachedBorderWidth = Number.parseFloat(this.getStyleForTD('border-bottom-width') ?? '');
    const renderedBorderWidth = Number.parseFloat(this.#getStylesForTD(['border-bottom-width'])['border-bottom-width']);

    if (
      !Number.isFinite(cachedBorderWidth) ||
      !Number.isFinite(renderedBorderWidth) ||
      (cachedBorderWidth === renderedBorderWidth && this.#readCSSZoom() === this.#cssZoom)
    ) {
      return false;
    }

    this.clearCache();

    return true;
  }

  /**
   * Reads the root element's effective CSS zoom.
   *
   * `currentCSSZoom` where the engine has it. Not every WebKit build exposes it (the Linux ports do not),
   * so the fallback compares the root's on-screen width, which CSS zoom scales, with its layout width,
   * which it does not. A transformed ancestor scales that ratio as well; it then only makes the row height
   * consult the measurement, which finds no growth, because a transform inflates no border.
   *
   * @returns {number} The zoom, or `1` when neither can be read (a root that is not rendered).
   */
  #readCSSZoom(): number {
    const zoom = this.#rootElement.currentCSSZoom;

    if (typeof zoom === 'number') {
      return zoom > 0 ? zoom : 1;
    }

    const layoutWidth = this.#rootElement.offsetWidth;
    const renderedZoom = layoutWidth > 0 ? this.#rootElement.getBoundingClientRect().width / layoutWidth : 1;

    // `offsetWidth` is a whole number of pixels and the on-screen width is not, so the ratio wobbles by
    // up to half a pixel over the width (1.0006 for a 700.4px root). Two decimals keep that from reading
    // as a zoom change on every resize, and still tell the zoom levels apart.
    const roundedZoom = Math.round(renderedZoom * 100) / 100;

    return roundedZoom > 0 ? roundedZoom : 1;
  }

  /**
   * Clears all cached CSS variable values and computed styles.
   * This should be called when theme CSS variables are dynamically updated.
   */
  clearCache() {
    this.#clearCachedValues();
    this.#cacheStylesheetValues();
  }
}
