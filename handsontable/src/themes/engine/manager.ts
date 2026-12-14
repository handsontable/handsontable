import { iconStyles } from '../static/variables/helpers/iconStyles';
import { throwWithCause } from '../../helpers/errors';
import { warn, warnOnce } from '../../helpers/console';
import { addClass, removeClass } from '../../helpers/dom/element';
import { flattenCssVariables } from './utils/cssVariables';
import { validateColorScheme, validateDensityType } from './utils/validation';
import { splitIcons, ICON_CLASS, ICON_EXTERNAL_CLASS, ICON_FLIP_RTL_CLASS, getIconClassName,
  getIconCssVariable } from './utils/icons';
import type { ThemeConfig, ThemeColorScheme, DensityType, IconKey, IconValue, ThemeIconsConfig } from '../types';
import type { ThemeBuilder } from './builder';
import type { IconOptions } from './icons';

interface HotInstance {
  guid: string;
  rootDocument: Document;
  rootWrapperElement: HTMLElement;
  rootPortalElement: HTMLElement;
  stylesHandler: { clearCache(): void };
  render(): void;
  runHooks(hookName: string, ...args: unknown[]): void;
  // eslint-disable-next-line no-use-before-define
  themeManager: ThemeManager | null | undefined;
  [key: string]: unknown;
}

/**
 * Per-instance theme overrides applied on top of the theme configuration.
 *
 * They let a single grid pick a color scheme and a density without declaring its own theme, leaving
 * the shared theme object (and therefore every other grid using it) untouched.
 */
export interface ThemeOverrides {
  colorScheme?: ThemeColorScheme;
  density?: DensityType;
}

/**
 * Unvalidated theme overrides as they arrive from the grid settings.
 *
 * The values are `unknown` because the settings object is an external boundary — `setOverrides()`
 * validates them and throws on an unsupported value.
 */
export interface ThemeOverridesInput {
  colorScheme?: unknown;
  density?: unknown;
}

/**
 * The theme prefix.
 *
 * @type {string}
 */
const THEME_PREFIX = 'ht-theme-';
const THEME_STYLE_ATTRIBUTE = 'data-hot-theme-style';

/**
 * The last icons revision handed out by any `ThemeManager`. Shared across every manager so a
 * revision value is never reused: a grid that moves from theme object A to theme object B gets a
 * brand-new manager, and a per-manager counter would restart at the same value A's stamps carry,
 * so `syncIcon()` would keep A's class-list or renderer mapping on every kept icon.
 *
 * @type {number}
 */
let lastIconsRevision = 0;

/**
 * Prefix of the class that scopes the per-instance override rules to a single grid.
 *
 * It deliberately does not start with `ht-theme-`, because `Core#onThemeChange` strips every
 * `ht-theme-*` class from the wrapper and portal elements when the theme changes.
 *
 * @type {string}
 */
const THEME_SCOPE_PREFIX = 'ht-scope-';

/**
 * Checks whether an override value means "use the theme value".
 *
 * `undefined` is the documented way to clear an override, and the other empty values are treated
 * the same so a framework wrapper passing `null` or `''` for an unset prop clears rather than
 * fails. Exported so the settings layer applies exactly the same rule.
 *
 * @param {*} value The raw override value.
 * @returns {boolean} `true` when the value clears the override.
 */
export function isThemeOverrideEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === false || value === '';
}

/**
 * Resolves a color scheme to the value accepted by the CSS `color-scheme` property.
 *
 * @param {string} colorScheme The color scheme ('light', 'dark', or 'auto').
 * @returns {string} The CSS `color-scheme` value.
 */
function toCssColorScheme(colorScheme: ThemeColorScheme | undefined): string | undefined {
  return colorScheme === 'auto' ? 'light dark' : colorScheme;
}

/**
 * ThemeManager class provides methods to manage the theme styles.
 *
 * @class ThemeManager
 */
export class ThemeManager {
  /**
   * The Handsontable instance.
   *
   * @type {Handsontable}
   */
  hot: HotInstance;
  /**
   * The theme styles element.
   *
   * @type {HTMLStyleElement}
   */
  themeStyles: HTMLStyleElement | null = null;
  /**
   * The theme class name.
   *
   * @type {string}
   */
  themeClassName: string = '';
  /**
   * The theme config.
   *
   * @type {object}
   */
  themeConfig: ThemeConfig | null = null;

  /**
   * Icon slots whose value is a class list or a renderer callback, resolved from the active
   * theme config. Glyph values are not here – they become CSS variables.
   *
   * @type {Map<string, string|Function>}
   */
  #externalIcons: Map<string, IconValue> = new Map();

  /**
   * Set to a fresh value (from the module-level `lastIconsRevision` counter, unique across every
   * manager) each time `#resolveIcons()` sees the active theme's icon mapping change. `syncIcon()`
   * (`themes/engine/icons.ts`) stamps this value on an icon element it keeps in place, so a kept
   * slot re-applies the mapping only after a real theme change instead of on every draw – see
   * `getIconsRevision()`.
   *
   * @type {number}
   */
  #iconsRevision = 0;

  /**
   * The icons mapping `#resolveIcons()` last resolved, so a re-resolve that changes nothing does
   * not bump the revision.
   */
  #lastIcons: ThemeIconsConfig | null = null;

  /**
   * Class that scopes the per-instance override rules to this grid only. Stamped on the wrapper and
   * the portal element, so menus and dialogs rendered in the portal follow the same overrides.
   *
   * @type {string}
   */
  scopeClassName: string;

  /**
   * Unsubscribes from the theme object's change notifications.
   *
   * @type {Function|null}
   */
  #unsubscribeTheme: (() => void) | null = null;

  /**
   * Per-instance color scheme and density overrides applied on top of the theme configuration.
   *
   * @type {object}
   */
  #overrides: ThemeOverrides = {};

  /**
   * The `<theme>:<density>` pair the "no density sizes" notice was last logged for, so re-injecting
   * the styles does not repeat it.
   *
   * @type {string|null}
   */
  #missingDensityWarningKey: string | null = null;

  /**
   * The theme manager constructor.
   *
   * @param {object} options - The options object.
   * @param {Handsontable} options.hot - The Handsontable instance.
   * @param {object} options.themeObject - The theme object.
   * @param {object} [options.overrides] - The per-instance color scheme and density overrides.
   */
  constructor(
    { hot, themeObject, overrides }:
    { hot: HotInstance; themeObject: ThemeBuilder; overrides?: ThemeOverridesInput }
  ) {
    this.hot = hot;
    this.scopeClassName = `${THEME_SCOPE_PREFIX}${hot.guid}`;

    if (overrides) {
      this.#setOverrides(overrides);
    }

    this.update(themeObject);
  }

  /**
   * Resolves one override value coming from the grid settings.
   *
   * This is a settings boundary, so it never throws. An empty value clears the override, and an
   * unsupported one is reported and ignored — throwing here would abort `updateSettings()` half way
   * through and leave the bad value stored in the grid meta, breaking every later theme change.
   *
   * @param {*} value The raw value from the settings.
   * @param {string} optionName The option name, used in the warning.
   * @param {Function} validate The validator for the option, which throws on an unsupported value.
   * @param {*} currentValue The value currently applied, kept when the new one is unsupported.
   * @returns {*} The resolved value, or `undefined` when the override is cleared.
   */
  #resolveOverrideValue<T>(
    value: unknown,
    optionName: string,
    validate: (candidate: string) => T,
    currentValue: T | undefined
  ): T | undefined {
    if (isThemeOverrideEmpty(value)) {
      return undefined;
    }

    try {
      return validate(String(value));
    } catch {
      warn(`[ThemeManager] Ignoring the \`${optionName}\` option: ${JSON.stringify(value)} is not ` +
        'a supported value.');

      return currentValue;
    }
  }

  /**
   * Validates and stores the per-instance overrides.
   *
   * @param {object} overrides The color scheme and density overrides. An empty value clears the
   * given override and falls back to the theme configuration.
   * @returns {boolean} `true` when the effective overrides changed.
   */
  #setOverrides(overrides: ThemeOverridesInput): boolean {
    const nextOverrides: ThemeOverrides = { ...this.#overrides };

    if (Object.prototype.hasOwnProperty.call(overrides, 'colorScheme')) {
      nextOverrides.colorScheme = this.#resolveOverrideValue(
        overrides.colorScheme, 'colorScheme', validateColorScheme, this.#overrides.colorScheme
      );
    }

    if (Object.prototype.hasOwnProperty.call(overrides, 'density')) {
      nextOverrides.density = this.#resolveOverrideValue(
        overrides.density, 'density', validateDensityType, this.#overrides.density
      );
    }

    const hasChanged = nextOverrides.colorScheme !== this.#overrides.colorScheme ||
      nextOverrides.density !== this.#overrides.density;

    this.#overrides = nextOverrides;

    return hasChanged;
  }

  /**
   * Builds the CSS variables that pin every light/dark value of the theme to one scheme.
   *
   * Setting the `color-scheme` property is not enough on its own. A stylesheet built below the
   * `light-dark()` floor has that function rewritten by the minifier into a pair of variables
   * switched by theme class name, and those declarations out-specify the ones the engine generates
   * — a grid that only flipped `color-scheme` would keep the light colors. The stylesheets shipped
   * from this repo clear that floor (see `../../../browser-targets.js`) and use `light-dark()` as
   * written, but stylesheets from 18.0.0 and earlier do not, and neither does one a consumer builds
   * against their own lower targets. Emitting the resolved values works with all of them.
   *
   * @param {string} scheme The scheme to resolve to ('light' or 'dark').
   * @returns {string} The CSS variable declarations.
   */
  #buildResolvedColorVariables(scheme: 'light' | 'dark'): string {
    if (!this.themeConfig) {
      return '';
    }

    const options = { resolveScheme: scheme, lightDarkOnly: true };
    let cssText = '';

    if (this.themeConfig.colors) {
      cssText += flattenCssVariables(this.themeConfig.colors, 'colors', '', options);
    }

    if (this.themeConfig.tokens) {
      cssText += flattenCssVariables(this.themeConfig.tokens, '', '', options);
    }

    return cssText;
  }

  /**
   * Builds the CSS rules that apply the per-instance overrides.
   *
   * The selector doubles the theme class with the instance scope class, giving specificity (0,2,0).
   * That beats both the `:where()` block above (0,0,0) and the static `ht-theme-*.css` declarations
   * (0,1,0), so the override wins no matter which stylesheet the page loaded.
   *
   * @returns {string} The CSS text, or an empty string when no override is active.
   */
  #buildOverrideStyles(): string {
    const { colorScheme, density } = this.#overrides;

    if (!colorScheme && !density) {
      return '';
    }

    const selector = `.${this.themeClassName}.${this.scopeClassName}`;
    const densitySizes = density ? this.themeConfig?.density?.sizes?.[density] : undefined;
    let cssText = '';

    if (densitySizes) {
      cssText += `${selector} {\n${flattenCssVariables(densitySizes, 'density')}}\n`;

    } else if (density) {
      // A custom theme may not define every preset. Say so instead of leaving the option looking
      // applied while nothing changes on screen. Styles are re-injected on every theme change, so
      // key the notice by theme and density to keep it to one line per real problem.
      const warningKey = `${this.themeConfig?.name}:${density}`;

      if (this.#missingDensityWarningKey !== warningKey) {
        this.#missingDensityWarningKey = warningKey;

        warn(`[ThemeManager] The "${this.themeConfig?.name}" theme has no "${density}" density ` +
          'sizes, so the `density` option has no effect. Add the sizes to the theme configuration.');
      }
    }

    if (colorScheme) {
      cssText += `${selector} {\ncolor-scheme: ${toCssColorScheme(colorScheme)};\n`;

      // 'auto' follows the operating system, so pin the light values and let a media query swap in
      // the dark ones. That mirrors what the static `-dark-auto` class does, without `light-dark()`.
      cssText += this.#buildResolvedColorVariables(colorScheme === 'dark' ? 'dark' : 'light');
      cssText += '}\n';

      if (colorScheme === 'auto') {
        cssText += `@media (prefers-color-scheme: dark) {\n${selector} {\n` +
          `${this.#buildResolvedColorVariables('dark')}}\n}\n`;
      }
    }

    return cssText;
  }

  /**
   * Splits the active theme's icons into glyph values and external values.
   *
   * @returns {Record<string, string>} The glyph URLs keyed by icon name.
   */
  #resolveIcons(): Record<string, string> {
    const icons = this.themeConfig?.icons ?? {};
    const { glyphs, external } = splitIcons(icons);

    // Bump the revision only when the mapping really moved. `#injectThemeStyles()` re-resolves on
    // every call - a density or color-scheme override included - and an unconditional bump made
    // `syncIcon()` re-apply every kept icon on the next draw although no icon had changed.
    if (this.#iconsChanged(icons)) {
      this.#lastIcons = { ...icons };
      lastIconsRevision += 1;
      this.#iconsRevision = lastIconsRevision;
    }

    this.#externalIcons = external;

    return glyphs;
  }

  /**
   * Tells whether an icons mapping differs from the last one `#resolveIcons()` saw. Strings compare
   * by value, renderer callbacks by identity.
   */
  #iconsChanged(icons: ThemeIconsConfig): boolean {
    const previous = this.#lastIcons;

    if (previous === null) {
      return true;
    }

    const nextKeys = Object.keys(icons);

    if (nextKeys.length !== Object.keys(previous).length) {
      return true;
    }

    return nextKeys.some(key => previous[key as keyof ThemeIconsConfig] !== icons[key as keyof ThemeIconsConfig]);
  }

  /**
   * Returns the revision counter bumped every time the active theme's icon mapping was last
   * (re)resolved (a theme switch, an `icons` config change, or a subscribed theme update). Used by
   * `syncIcon()` to tell whether an icon element it is keeping in place needs its mapping re-applied.
   *
   * @returns {number} The current icons revision.
   */
  getIconsRevision(): number {
    return this.#iconsRevision;
  }

  /**
   * Creates an `<i class="ht-icon ht-icon-<name>">` element for an icon slot, applying the
   * active theme's class-list or renderer mapping when the slot has one.
   *
   * @param {string} name The icon slot name (camelCase `IconKey`).
   * @param {object} [options] `flipInRtl` mirrors the glyph under `[dir="rtl"]`; `className`
   * adds site-specific classes; `document` is the document that creates the element (the one the
   * icon is shown in), the instance's `rootDocument` when left out.
   * @returns {HTMLElement}
   */
  createIcon(name: IconKey, options: IconOptions = {}): HTMLElement {
    const element = (options.document ?? this.hot.rootDocument).createElement('i');

    element.setAttribute('aria-hidden', 'true');
    this.applyIcon(element, name, options);

    return element;
  }

  /**
   * Applies the icon classes and, for an external slot, the mapped class list or renderer.
   *
   * @param {HTMLElement} element The `<i>` element.
   * @param {string} name The icon slot name.
   * @param {object} [options] See `createIcon`.
   */
  applyIcon(element: HTMLElement, name: IconKey, options: IconOptions = {}): void {
    const classes = [ICON_CLASS, getIconClassName(name)];

    if (options.flipInRtl) {
      classes.push(ICON_FLIP_RTL_CLASS);
    }

    if (options.className) {
      classes.push(options.className);
    }

    const external = this.#externalIcons.get(name);

    if (external !== undefined) {
      classes.push(ICON_EXTERNAL_CLASS);
    }

    element.className = classes.join(' ');
    element.textContent = '';

    if (typeof external === 'string') {
      element.className += ` ${external.trim()}`;
    } else if (typeof external === 'function') {
      if (!this.#runIconRenderer(external, element, name)) {
        // A throwing callback must not take the draw down with it: every header draw runs this,
        // and on `syncIcon()`'s re-apply path the revision stamp is written only after this
        // returns, so it would throw again on every render. Drop the external marker; the slot
        // paints only if a stylesheet declares its `--ht-icon-<name>` variable.
        element.className = classes.filter(className => className !== ICON_EXTERNAL_CLASS).join(' ');
        element.textContent = '';
        element.setAttribute('aria-hidden', 'true');

        return;
      }

      // The callback owns the element's content, not its identity or role. Re-add the grid's own
      // classes, so a renderer that assigned `className` cannot drop the `.ht-icon` sizing or the
      // slot class `syncIcon()` looks the element up by (losing it made every header draw append
      // one more `<i>`). Re-assert the hidden state, so a renderer that rewrote the attributes
      // cannot expose the decorative glyph to assistive tech.
      // `options.className` can carry several classes (`syncIcon()` joins a site class and a slot
      // class), and `classList.add()` throws on a token with a space in it.
      element.classList.add(...classes.join(' ').split(/\s+/).filter(Boolean));
      element.setAttribute('aria-hidden', 'true');
    }
  }

  /**
   * Runs an icon renderer callback. A callback that throws is reported once per icon name for this
   * manager, and the caller drops the external marker (the slot then paints only when a stylesheet
   * declares its `--ht-icon-<name>` variable).
   *
   * @param {Function} renderer The callback from the theme's `icons` config.
   * @param {HTMLElement} element The `<i>` element.
   * @param {string} name The icon slot name.
   * @returns {boolean} `true` when the callback returned without throwing.
   */
  #runIconRenderer(renderer: (element: HTMLElement, name: IconKey) => void, element: HTMLElement,
                   name: IconKey): boolean {
    try {
      renderer(element, name);

      return true;
    } catch (error) {
      warnOnce(this, `icons.${name}`,
        `The "${name}" icon renderer threw an error, so the slot is left empty unless a stylesheet ` +
        `declares \`${getIconCssVariable(name)}\`.`, error);

      return false;
    }
  }

  /**
   * Injects theme styles into the DOM.
   */
  #injectThemeStyles() {
    if (!this.themeConfig || !this.hot || !this.hot.rootDocument || !this.hot.rootWrapperElement) {
      return;
    }

    const glyphs = this.#resolveIcons();
    const hasGlyphs = Object.keys(glyphs).length > 0;
    const colorScheme = toCssColorScheme(this.themeConfig.colorScheme);

    if (!this.themeStyles) {
      this.themeStyles = this.hot.rootDocument.createElement('style');
      this.themeStyles.setAttribute(THEME_STYLE_ATTRIBUTE, 'true');
    }

    this.themeStyles.textContent = `:where(.${this.themeClassName}) {\n`;

    if (this.themeConfig.sizing) {
      this.themeStyles.textContent += flattenCssVariables(this.themeConfig.sizing, 'sizing');
    }

    if (
      this.themeConfig.density &&
      this.themeConfig.density.type &&
      this.themeConfig.density.sizes &&
      this.themeConfig.density.sizes[this.themeConfig.density.type]
    ) {
      this.themeStyles.textContent += flattenCssVariables(
        this.themeConfig.density.sizes[this.themeConfig.density.type]!,
        'density'
      );
    }

    if (this.themeConfig.colors) {
      this.themeStyles.textContent += flattenCssVariables(this.themeConfig.colors, 'colors');
    }

    if (this.themeConfig.tokens) {
      this.themeStyles.textContent += flattenCssVariables(this.themeConfig.tokens);
    }

    this.themeStyles.textContent += '}\n';
    // Separate rule with class-level specificity (0,1,0) so this <style> (injected into <body>)
    // wins over same-specificity color-scheme declarations in static ht-theme-*.css files via
    // source order, while keeping all other tokens at :where() specificity for easy overrides.
    this.themeStyles.textContent += `.${this.themeClassName} {\ncolor-scheme: ${colorScheme};\n}\n`;
    this.themeStyles.textContent += this.#buildOverrideStyles();

    if (hasGlyphs) {
      this.themeStyles.textContent += iconStyles(glyphs, `:where(.${this.themeClassName})`);
    }

    // Ensure that the manager always controls its own style node.
    // Some wrappers may contain other <style> tags and updating/removing a generic
    // querySelector('style') can leave the theme style mounted.
    if (this.themeStyles.parentNode !== this.hot.rootWrapperElement) {
      this.hot.rootWrapperElement.prepend(this.themeStyles);
    }
  }

  /**
   * Gets the theme class name.
   *
   * @returns {string} The theme class name.
   */
  getClassName(): string {
    return this.themeClassName;
  }

  /**
   * Gets the per-instance color scheme and density overrides.
   *
   * @returns {object} A copy of the currently applied overrides.
   */
  getOverrides(): ThemeOverrides {
    return { ...this.#overrides };
  }

  /**
   * Gets the color scheme this grid renders with, taking the per-instance override into account.
   *
   * @returns {string|undefined} The color scheme ('light', 'dark', or 'auto').
   */
  getColorScheme(): ThemeColorScheme | undefined {
    return this.#overrides.colorScheme ?? this.themeConfig?.colorScheme;
  }

  /**
   * Gets the density type this grid renders with, taking the per-instance override into account.
   *
   * @returns {string|undefined} The density type ('default', 'compact', or 'comfortable').
   */
  getDensityType(): DensityType | undefined {
    return this.#overrides.density ?? this.themeConfig?.density?.type;
  }

  /**
   * Applies per-instance color scheme and density overrides and re-injects the theme styles.
   *
   * The shared theme object is never mutated, so other grids using the same theme keep their look.
   *
   * @param {object} overrides The color scheme and density overrides. An `undefined` value clears
   * the given override and falls back to the theme configuration.
   * @returns {boolean} `true` when the effective overrides changed and the styles were re-injected.
   */
  setOverrides(overrides: ThemeOverridesInput): boolean {
    if (!this.#setOverrides(overrides)) {
      return false;
    }

    this.#injectThemeStyles();

    return true;
  }

  /**
   * Updates the theme manager.
   *
   * @param {object} themeObject - The theme object.
   */
  update(themeObject: ThemeBuilder) {
    if (!this.hot) {
      return;
    }

    if (themeObject.getThemeConfig === undefined) {
      throwWithCause('[ThemeManager] The "theme" option must be an instance of ThemeBuilder.');
    }

    this.themeConfig = themeObject.getThemeConfig();
    this.themeClassName = `${THEME_PREFIX}${this.themeConfig.name}`;
    this.#resolveIcons();

    if (typeof themeObject.subscribe === 'function') {
      this.#unsubscribeTheme?.();
      this.#unsubscribeTheme = themeObject.subscribe((config) => {
        if (!this.hot?.stylesHandler) {
          return;
        }

        this.themeConfig = config;
        this.#resolveIcons();
        this.#injectThemeStyles();
        this.hot.stylesHandler.clearCache();
        this.hot.render();
        this.hot.runHooks('afterSetTheme', this.themeClassName, false);
      });
    }

    this.mount();
    this.hot.runHooks('afterSetTheme', this.themeClassName, true);
  }

  /**
   * Mounts the theme manager.
   */
  mount() {
    this.#stampScopeClass();
    this.#injectThemeStyles();
  }

  /**
   * Unmounts the theme manager.
   */
  unmount() {
    this.#unstampScopeClass();

    if (this.themeStyles) {
      this.themeStyles.remove();

    }
  }

  /**
   * Adds the instance scope class to the wrapper and portal elements.
   *
   * Both are stamped because menus, dropdowns, and dialogs render inside the portal element — a
   * wrapper-only scope would leave them on the theme defaults while the grid follows the overrides.
   */
  #stampScopeClass() {
    [this.hot?.rootWrapperElement, this.hot?.rootPortalElement].forEach((element) => {
      if (element) {
        addClass(element, this.scopeClassName);
      }
    });
  }

  /**
   * Removes the instance scope class from the wrapper and portal elements.
   */
  #unstampScopeClass() {
    [this.hot?.rootWrapperElement, this.hot?.rootPortalElement].forEach((element) => {
      if (element) {
        removeClass(element, this.scopeClassName);
      }
    });
  }

  /**
   * Destroys the theme manager.
   */
  destroy() {
    this.#unsubscribeTheme?.();
    this.unmount();
    this.hot.themeManager = null;
  }
}

/**
 * Creates a new ThemeManager instance.
 *
 * @param {object} options - The options object.
 * @param {Handsontable} options.hot - The Handsontable instance.
 * @param {object} options.themeObject - The theme object.
 * @param {object} [options.overrides] - The per-instance color scheme and density overrides.
 * @returns {ThemeManager} The ThemeManager instance.
 */
export function createThemeManager(
  { hot, themeObject, overrides }:
  { hot: HotInstance; themeObject: ThemeBuilder; overrides?: ThemeOverridesInput }): ThemeManager {
  return new ThemeManager({ hot, themeObject, overrides });
}
