import { expect, type Locator, type Page } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt, type Bundle } from '../bundle';

/**
 * The computed properties two controls must share to render alike. Kebab-case, as
 * `getPropertyValue()` expects. Widths are left out: they follow the container.
 */
export const STYLE_PROPERTIES = [
  'height', 'padding-top', 'padding-bottom', 'padding-left', 'padding-right',
  'margin-top', 'margin-bottom', 'margin-left', 'margin-right',
  'border-top-width', 'border-top-style', 'border-top-color', 'border-bottom-width', 'border-bottom-color',
  'border-top-left-radius', 'font-size', 'font-family', 'font-weight', 'line-height',
  'color', 'background-color', 'cursor', 'box-shadow', 'appearance', 'outline-style', 'outline-color',
  'outline-width', 'box-sizing', 'opacity', 'z-index', 'pointer-events', 'clip-path',
] as const;

/**
 * A state both controls of a pair are put in before they are compared.
 */
export type ControlState = 'focus' | 'disabled';

export type StyleDifferences = Record<string, [string, string]>;

/**
 * Today's controls the shared UI layer's styles are compared with. They are read by today's class
 * names on purpose: this page object is where that knowledge lives, and the spec names controls.
 */
const TODAY = {
  // The value input of the Filters panel's first condition. Built by the layer since 20.0 (`createTextInput()`),
  // as the operators below are (`createRadioGroup()`): like the list select, these pairs pin that the panel's own
  // styles leave the layer's controls as the layer draws them, and that the fixture's hand-written markup matches
  // what the factories build.
  input: '.htFiltersMenuCondition .htUIInput input',
  // A checkbox cell.
  checkbox: '[data-testid="grid"] .htCheckboxRendererInput:not(:checked)',
  'checkbox-checked': '[data-testid="grid"] .htCheckboxRendererInput:checked',
  // The operators of the Filters panel.
  radio: '.htUIRadio > input[type="radio"]:not(:checked)',
  'radio-checked': '.htUIRadio > input[type="radio"]:checked',
  // The group's hidden legend comes first, so the first radio is the first label of its type.
  'radio-first': '.htUIRadio:first-of-type',
  'radio-second': '.htUIRadio:not(:first-of-type)',
  // The pagination bar's page size select is not here: it is built by the layer now, so it would
  // be compared with itself. `pagination-select-background.spec.ts` and the visual suite pin it.
  // The condition select of the Filters panel: the element that shows the chosen condition. It is
  // built by the layer since 20.0, so this pair no longer compares a legacy control with the layer.
  // It pins that the panel's own styles leave the layer's select as the layer draws it, and that
  // the markup written by hand in the fixture matches what the factory builds.
  'list-select': '.htFiltersMenuCondition .ht-select',
} as const;

export type ComparedControl = keyof typeof TODAY;

/**
 * Page object for `fixtures/demo/ui-layer-styles.html`: a grid with today's controls, and the
 * markup of the shared UI layer beside it.
 */
export class UiLayerStylesPage {
  readonly layer: Locator;

  constructor(
    private readonly page: Page,
    private readonly theme: string,
    private readonly bundle: Bundle,
  ) {
    this.layer = page.getByTestId('layer');
  }

  /**
   * Opens the fixture and the column menu of column B, which holds the Filters controls.
   */
  async goto(): Promise<void> {
    await this.page.goto(`/tests/fixtures/demo/ui-layer-styles.html?theme=${this.theme}&bundle=${this.bundle}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await this.page.locator('.ht_clone_top thead th').nth(1).locator('.changeType').click();
    await expect(this.page.locator(TODAY.input).first()).toBeVisible();
    await expect(this.page.locator(TODAY.radio)).toBeVisible();
    // The column has a condition, so the panel focuses the condition's value input a moment after it opens. The
    // input is compared at rest, so the focus moves on to "Select all", which no pair compares.
    await expect(this.page.locator(TODAY.input).first()).toBeFocused();
    await this.page.locator('.htUISelectAll button').focus();
  }

  /**
   * A control of the layer's markup.
   *
   * @param {string} testId The control's test id.
   * @returns {Locator}
   */
  control(testId: string): Locator {
    return this.layer.getByTestId(testId);
  }

  /**
   * The properties whose computed value differs between today's control and the layer's one, each
   * with both values. An empty object means the two render alike.
   *
   * @param {ComparedControl} name The control: today's selector and the layer's test id.
   * @param {string} [pseudo] A pseudo-element to read on both, such as `::before`.
   * @param {string} [layerTestId] Another control of the layer to compare today's control with,
   * for a pair that must differ.
   * @returns {Promise<StyleDifferences>}
   */
  async styleDifferences(name: ComparedControl, pseudo?: string, layerTestId: string = name): Promise<StyleDifferences> {
    const today = this.page.locator(TODAY[name]).first();
    const layer = this.control(layerTestId);

    await expect(today, `today's ${name}`).toBeVisible();
    await expect(layer, `the layer's ${name}`).toBeVisible();

    const read = (element: Element, [properties, pseudoElement]: [readonly string[], string | undefined]) => {
      const style = getComputedStyle(element, pseudoElement);

      return Object.fromEntries(properties.map(property => [property, style.getPropertyValue(property)]));
    };
    const todayStyle = await today.evaluate(read, [STYLE_PROPERTIES, pseudo] as [readonly string[], string | undefined]);
    const layerStyle = await layer.evaluate(read, [STYLE_PROPERTIES, pseudo] as [readonly string[], string | undefined]);
    const differences: StyleDifferences = {};

    STYLE_PROPERTIES.forEach((property) => {
      if (todayStyle[property] !== layerStyle[property]) {
        differences[property] = [todayStyle[property], layerStyle[property]];
      }
    });

    return differences;
  }

  /**
   * The same comparison with both controls in one state: focused, or disabled. Each control is read
   * while it is in the state and then put back, so the pair is compared under the same rules of
   * the stylesheet, also where today's surface never shows the state itself.
   *
   * @param {ComparedControl} name The control.
   * @param {ControlState} state The state to compare in.
   * @param {string} [pseudo] A pseudo-element to read on both, such as `::before`.
   * @returns {Promise<StyleDifferences>}
   */
  async stateDifferences(name: ComparedControl, state: ControlState, pseudo?: string): Promise<StyleDifferences> {
    const read = (
      element: Element,
      [properties, pseudoElement, controlState]: [readonly string[], string | undefined, ControlState],
    ) => {
      const control = element as HTMLInputElement;
      const wasDisabled = control.disabled;

      if (controlState === 'disabled') {
        control.disabled = true;
      } else {
        control.focus({ preventScroll: true });
      }

      const style = getComputedStyle(control, pseudoElement);
      const values = Object.fromEntries(properties.map(property => [property, style.getPropertyValue(property)]));
      const inState = controlState === 'disabled' ? control.matches(':disabled') : control.matches(':focus');

      control.disabled = wasDisabled;

      return { values, inState };
    };
    const args = [STYLE_PROPERTIES, pseudo, state] as [readonly string[], string | undefined, ControlState];
    const today = await this.page.locator(TODAY[name]).first().evaluate(read, args);
    const layer = await this.control(name).evaluate(read, args);

    expect(today.inState, `today's ${name} is in the ${state} state`).toBe(true);
    expect(layer.inState, `the layer's ${name} is in the ${state} state`).toBe(true);

    const differences: StyleDifferences = {};

    STYLE_PROPERTIES.forEach((property) => {
      if (today.values[property] !== layer.values[property]) {
        differences[property] = [today.values[property], layer.values[property]];
      }
    });

    return differences;
  }

  /**
   * Where an icon sits in a box of the layer, from each edge of the box, and against the middle of
   * a control in that box.
   *
   * @param {string} boxTestId The box.
   * @param {string} iconSelector The icon in the box.
   * @param {string} controlSelector The control in the box.
   * @returns {Promise<{ fromLeft: number, fromRight: number, offCenter: number }>}
   */
  async iconInBox(boxTestId: string, iconSelector: string, controlSelector: string) {
    return this.control(boxTestId).evaluate((box, [icon, control]) => {
      const boxRect = box.getBoundingClientRect();
      const iconRect = (box.querySelector(icon) as Element).getBoundingClientRect();
      const controlRect = (box.querySelector(control) as Element).getBoundingClientRect();

      return {
        fromLeft: iconRect.left - boxRect.left,
        fromRight: boxRect.right - iconRect.right,
        offCenter: (iconRect.top + iconRect.height / 2) - (controlRect.top + controlRect.height / 2),
      };
    }, [iconSelector, controlSelector]);
  }

  /**
   * Lays the layer's markup out right to left, or left to right again.
   *
   * @param {'ltr' | 'rtl'} direction The direction.
   */
  async setDirection(direction: 'ltr' | 'rtl'): Promise<void> {
    await this.layer.evaluate((element, dir) => element.setAttribute('dir', dir), direction);
  }

  /**
   * One computed property of a control of the layer, or of an element inside it.
   *
   * @param {string} testId The control's test id.
   * @param {string} property The property, in kebab case.
   * @param {string} [inner] A selector inside the control.
   * @returns {Promise<string>}
   */
  async styleOf(testId: string, property: string, inner = ''): Promise<string> {
    return this.layer.locator(`[data-testid="${testId}"]${inner}`)
      .evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);
  }

  /**
   * Where the icon after a control sits against that control, its size, and its color, for today's
   * control and for the layer's one.
   *
   * @param {ComparedControl} name The control.
   * @param {'after'|'inside'} [where] Where the icon is: the control's next sibling (the mark of a
   * checkbox), or an element inside it (the arrow of a list select).
   * @returns {Promise<{ today: object, layer: object }>}
   */
  async iconPlacement(name: ComparedControl, where: 'after' | 'inside' = 'after') {
    const read = (element: Element, position: string) => {
      const icon = (position === 'inside' ? element.querySelector('.ht-icon') : element.nextElementSibling) as Element;
      const box = element.getBoundingClientRect();
      const iconBox = icon.getBoundingClientRect();

      return {
        isIcon: icon.classList.contains('ht-icon'),
        left: iconBox.left - box.left,
        fromRight: box.right - iconBox.right,
        top: iconBox.top - box.top,
        width: iconBox.width,
        height: iconBox.height,
        color: getComputedStyle(icon).color,
        visibility: getComputedStyle(icon).visibility,
      };
    };

    return {
      today: await this.page.locator(TODAY[name]).first().evaluate(read, where),
      layer: await this.control(name).evaluate(read, where),
    };
  }

  /**
   * Where the arrow of a select sits in the box around the select: its distance to the box's
   * right and top edges, the box's height, how much wider the box is than the select, and the
   * arrow's color and visibility, read on the layer's select box.
   *
   * @returns {Promise<{ layer: object }>}
   */
  async selectArrowPlacement() {
    const read = (box: Element) => {
      const iconElement = box.querySelector('.ht-icon') as Element;
      const icon = iconElement.getBoundingClientRect();
      const rect = box.getBoundingClientRect();
      const select = (box.querySelector('select') as Element).getBoundingClientRect();

      return {
        fromRight: rect.right - icon.right,
        fromTop: icon.top - rect.top,
        boxHeight: rect.height,
        // The box is exactly as wide as its select: the fill and the arrow stay on the select.
        boxWiderThanSelect: rect.width - select.width,
        color: getComputedStyle(iconElement).color,
        visibility: getComputedStyle(iconElement).visibility,
      };
    };

    return {
      layer: await this.control('select-box').evaluate(read),
    };
  }

  /**
   * The height of a row of the grid, which a row of a nested-grid list has today.
   *
   * @returns {Promise<number>}
   */
  async gridRowHeight(): Promise<number> {
    return this.page.getByTestId('grid').locator('.ht_master tbody tr').first()
      .evaluate(row => row.getBoundingClientRect().height);
  }

  /**
   * The size of a control of the layer.
   *
   * @param {string} testId The control's test id.
   * @returns {Promise<{ width: number, height: number }>}
   */
  async sizeOf(testId: string): Promise<{ width: number; height: number }> {
    return this.control(testId).evaluate((element) => {
      const { width, height } = element.getBoundingClientRect();

      return { width, height };
    });
  }
}
