import { type Page, expect } from '@playwright/test';
import { type Bundle } from '../bundle';
import { FormulaBuilderPage } from './FormulaBuilderPage';

/**
 * The computed styles of one error popup, read in one evaluation: the box, the title and the message.
 */
export type PopupStyles = {
  box: Record<string, string>;
  title: Record<string, string>;
  message: Record<string, string>;
  titleToMessage: number;
  insets: { title: TextInsets, message: TextInsets };
};

/**
 * Where a text block's content starts and ends, in pixels from the popup's inner border edges: `left` from the
 * inside of the popup's left border to the text's left content edge, `right` from the text's right content edge
 * to the inside of the popup's right border. The padding can sit on the popup or on the text block; the text
 * lands in the same place either way. Read from the boxes, so a scrollbar is not taken into account: nothing
 * scrolls in this fixture.
 */
export type TextInsets = { left: number, right: number };

/**
 * The properties of the popup box that the two popups must share.
 */
const BOX_PROPERTIES = [
  'padding-top',
  'padding-bottom',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-style',
  'border-right-style',
  'border-bottom-style',
  'border-left-style',
  'border-left-color',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'box-shadow',
  'background-color',
  'max-width',
];

/**
 * The properties of the title and of the message that the two popups must share.
 */
const TEXT_PROPERTIES = [
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'color',
];

/**
 * `demo/formula-builder.html?variant=validation-messages`: the validator error popup
 * (`validationMessages`) and the Formula Builder error popup on one page, so a spec compares
 * what the two draw.
 */
export class ValidationPopupMatchPage extends FormulaBuilderPage {
  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    super(page, theme, bundle, 'validation-messages');
  }

  /**
   * Validates A1, selects it with the keyboard, and waits for the validator error popup.
   */
  async openValidationPopup(): Promise<void> {
    await this.page.evaluate(() => new Promise<void>((resolve) => {
      (window as unknown as { hot: { validateCells: (callback: () => void) => void } }).hot
        .validateCells(() => resolve());
    }));
    await this.selectCellByApi(1, 0);
    await this.page.keyboard.press('ArrowUp');
    await expect(this.page.locator('.htValidationMessage')).toBeVisible();
  }

  /**
   * Moves the selection with the keyboard onto C4, which holds `=FOO(1)`, and waits for the Formula
   * Builder error popup.
   */
  async openFormulaErrorPopup(): Promise<void> {
    await this.expectCell(3, 2, '#NAME?');
    await this.selectCellByApi(3, 1);
    await this.page.keyboard.press('ArrowRight');
    await expect(this.errorPopup).toBeVisible();
  }

  /**
   * Reads the computed styles of the validator error popup.
   *
   * @returns {Promise<PopupStyles>}
   */
  async validationPopupStyles(): Promise<PopupStyles> {
    return this.#readStyles('.htValidationMessage', '.htValidationMessage__title', '.htValidationMessage__message');
  }

  /**
   * Reads the computed styles of the Formula Builder error popup.
   *
   * @returns {Promise<PopupStyles>}
   */
  async formulaErrorPopupStyles(): Promise<PopupStyles> {
    return this.#readStyles('.hfe-error', '.hfe-error__title', '.hfe-error__message');
  }

  /**
   * Reads the box, title, and message styles of the first visible popup that matches the box selector,
   * the distance from the bottom of the title to the top of the message, and the text insets of the title
   * and the message (`TextInsets`).
   *
   * @param {string} boxSelector The popup box.
   * @param {string} titleSelector The title inside the box.
   * @param {string} messageSelector The message inside the box.
   * @returns {Promise<PopupStyles>}
   */
  async #readStyles(boxSelector: string, titleSelector: string, messageSelector: string): Promise<PopupStyles> {
    return this.page.evaluate(([selectors, boxProperties, textProperties]) => {
      const box = Array.from(document.querySelectorAll<HTMLElement>(selectors[0]))
        .find(element => !element.hidden) as HTMLElement;
      const title = box.querySelector(selectors[1]) as HTMLElement;
      const message = box.querySelector(selectors[2]) as HTMLElement;
      const read = (element: HTMLElement, properties: string[]) => {
        const style = getComputedStyle(element);

        return Object.fromEntries(properties.map(property => [property, style.getPropertyValue(property)]));
      };
      const boxRect = box.getBoundingClientRect();
      const boxStyle = getComputedStyle(box);
      const innerLeft = boxRect.left + parseFloat(boxStyle.borderLeftWidth);
      const innerRight = boxRect.right - parseFloat(boxStyle.borderRightWidth);
      const insets = (element: HTMLElement) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        const contentLeft = rect.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
        const contentRight = rect.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
        const round = (value: number) => Math.round(value * 100) / 100;

        return { left: round(contentLeft - innerLeft), right: round(innerRight - contentRight) };
      };

      return {
        box: read(box, boxProperties),
        title: read(title, textProperties),
        message: read(message, textProperties),
        titleToMessage: message.getBoundingClientRect().top - title.getBoundingClientRect().bottom,
        insets: { title: insets(title), message: insets(message) },
      };
    }, [[boxSelector, titleSelector, messageSelector], BOX_PROPERTIES, TEXT_PROPERTIES] as const);
  }
}
