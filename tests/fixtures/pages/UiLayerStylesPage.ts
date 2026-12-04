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
  'box-sizing',
] as const;

export type StyleDifferences = Record<string, [string, string]>;

/**
 * Today's controls the shared UI layer's styles are compared with. They are read by today's class
 * names on purpose: this page object is where that knowledge lives, and the spec names controls.
 */
const TODAY = {
  // The search input of the Filters value list.
  input: '.htFiltersMenuValue .htUIMultipleSelectSearch input',
  // A checkbox cell.
  checkbox: '[data-testid="grid"] .htCheckboxRendererInput:not(:checked)',
  'checkbox-checked': '[data-testid="grid"] .htCheckboxRendererInput:checked',
  // The operators of the Filters panel.
  radio: '.htUIRadio > input[type="radio"]:not(:checked)',
  'radio-checked': '.htUIRadio > input[type="radio"]:checked',
  'radio-first': '.htUIRadio:first-child',
  'radio-second': '.htUIRadio:not(:first-child)',
  // The page size select of the pagination bar, and the box around it.
  select: '.ht-page-size-section__select-wrapper select',
  'select-box': '.ht-page-size-section__select-wrapper',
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
    await expect(this.page.locator(TODAY.input)).toBeVisible();
    await expect(this.page.locator(TODAY.radio)).toBeVisible();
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
   * Where the icon after a control sits against that control, its size, and its color, for today's
   * control and for the layer's one.
   *
   * @param {ComparedControl} name The control.
   * @returns {Promise<{ today: object, layer: object }>}
   */
  async iconPlacement(name: ComparedControl) {
    const read = (element: Element) => {
      const icon = element.nextElementSibling as Element;
      const box = element.getBoundingClientRect();
      const iconBox = icon.getBoundingClientRect();

      return {
        isIcon: icon.classList.contains('ht-icon'),
        left: iconBox.left - box.left,
        top: iconBox.top - box.top,
        width: iconBox.width,
        height: iconBox.height,
        color: getComputedStyle(icon).color,
        visibility: getComputedStyle(icon).visibility,
      };
    };

    return {
      today: await this.page.locator(TODAY[name]).first().evaluate(read),
      layer: await this.control(name).evaluate(read),
    };
  }

  /**
   * Where the arrow of a select sits in the box around the select: its distance to the box's
   * right and top edges, the box's height, how much wider the box is than the select, and the
   * arrow's color and visibility.
   *
   * @returns {Promise<{ today: object, layer: object }>}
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
      today: await this.page.locator(TODAY['select-box']).evaluate(read),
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
