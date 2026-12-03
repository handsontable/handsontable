import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, assertKnownBundle, type Bundle } from '../bundle';

type GridTestId = 'grid' | 'grid-2';

interface HotLike {
  selectCell: (row: number, col: number) => void;
  updateSettings: (settings: object) => void;
  getPlugin: (name: string) => { show: (options: object) => void };
}

interface FormWindow {
  Handsontable: new(element: Element, settings: object) => HotLike;
  htTestLicenseKey: string;
  htFormSubmits: number;
  htButtonPresses: number;
  hots: Record<string, HotLike>;
}

/**
 * Page Object for grids inside a host `<form>` (`tests/fixtures/demo/grid-in-form.html`).
 *
 * The fixture leaves both containers empty. `build()` creates a grid in one of them and stamps its
 * cells as `data-testid="<grid>-cell-<row>-<col>"`. `submitCount()` reads how many times the host
 * form tried to submit; the fixture cancels each submission.
 */
export class GridInFormPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    assertKnownBundle(bundle, '(page, theme, bundle)');
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
  }

  /**
   * Opens the fixture and waits for the bundle.
   */
  async goto(): Promise<void> {
    await this.page.goto(`/tests/fixtures/demo/grid-in-form.html?theme=${this.theme}&bundle=${this.bundle}`);
    await awaitBundle(this.page);
  }

  /**
   * Builds a grid in one of the two containers.
   *
   * `emptyDataStateButton` adds a customer button to the empty data state message. Its callback,
   * which plain JSON cannot carry, counts the press in `window.htButtonPresses`.
   *
   * @param {object} settings Handsontable settings, without `licenseKey`.
   * @param {object} [options] Build options.
   * @param {string} [options.testId] The container to build in.
   * @param {string} [options.emptyDataStateButton] The text of an empty data state button to add.
   */
  async build(
    settings: Record<string, unknown>,
    { testId = 'grid', emptyDataStateButton }: { testId?: GridTestId; emptyDataStateButton?: string } = {},
  ): Promise<void> {
    await this.page.evaluate(({ options, id, buttonText }) => {
      const win = window as unknown as FormWindow;
      const container = document.querySelector(`[data-testid="${id}"]`) as Element;
      const extra: Record<string, unknown> = {};

      if (buttonText) {
        extra.emptyDataState = {
          message: {
            title: 'No rows',
            buttons: [{
              text: buttonText,
              type: 'secondary',
              callback: () => {
                win.htButtonPresses += 1;
              },
            }],
          },
        };
      }

      win.hots = win.hots ?? {};
      win.hots[id] = new win.Handsontable(container, {
        ...options,
        ...extra,
        afterRenderer(td: HTMLElement, row: number, col: number) {
          td.setAttribute('data-testid', `${id}-cell-${row}-${col}`);
        },
        licenseKey: win.htTestLicenseKey,
      });
    }, { options: settings, id: testId, buttonText: emptyDataStateButton });
  }

  /**
   * A grid container.
   *
   * @param {string} [testId] The container.
   * @returns {Locator}
   */
  grid(testId: GridTestId = 'grid'): Locator {
    return this.page.getByTestId(testId);
  }

  /**
   * A data cell, by visual row and column.
   *
   * @param {number} row Visual row index.
   * @param {number} col Visual column index.
   * @param {string} [testId] The grid.
   * @returns {Locator}
   */
  cell(row: number, col: number, testId: GridTestId = 'grid'): Locator {
    return this.grid(testId).locator('.ht_master').getByTestId(`${testId}-cell-${row}-${col}`);
  }

  /**
   * A data cell of the first grid's master table, found by its exact text. Pagination hides the rows
   * of other pages, so a page's first row is not visual row 0 and is found by its value instead.
   *
   * @param {string} text The cell's text.
   * @returns {Locator}
   */
  cellWithText(text: string): Locator {
    return this.grid().locator('.ht_master td').getByText(text, { exact: true });
  }

  /**
   * A pagination navigation button (`first`, `prev`, `next`, or `last`).
   *
   * @param {string} name The button.
   * @returns {Locator}
   */
  pageButton(name: 'first' | 'prev' | 'next' | 'last'): Locator {
    return this.grid().locator(`.ht-page-${name}`);
  }

  /**
   * The open multi-select editor of a grid (the group that holds its search input and options).
   *
   * @param {string} [testId] The grid.
   * @returns {Locator}
   */
  multiSelect(testId: GridTestId = 'grid'): Locator {
    return this.grid(testId).locator('.ht-multi-select-editor');
  }

  /**
   * The multi-select editor's search input of a grid.
   *
   * @param {string} [testId] The grid.
   * @returns {Locator}
   */
  multiSelectSearch(testId: GridTestId = 'grid'): Locator {
    return this.multiSelect(testId).locator('.ht-multi-select-editor-search-input');
  }

  /**
   * Opens the multi-select editor of a cell with the API selection plus Enter, so no pointer lands on
   * a chip or the arrow.
   *
   * @param {number} row Visual row index.
   * @param {number} col Visual column index.
   * @param {string} [testId] The grid.
   */
  async openMultiSelect(row: number, col: number, testId: GridTestId = 'grid'): Promise<void> {
    await this.page.evaluate(({ r, c, id }) => {
      (window as unknown as FormWindow).hots[id].selectCell(r, c);
    }, { r: row, c: col, id: testId });
    await expect(this.cell(row, col, testId)).toHaveClass(/\bcurrent\b/);
    await this.page.keyboard.press('Enter');
    await expect(this.multiSelect(testId)).toBeVisible();
  }

  /**
   * Calls `updateSettings()` on a grid.
   *
   * @param {object} settings Plain JSON settings.
   * @param {string} [testId] The grid.
   */
  async updateSettings(settings: Record<string, unknown>, testId: GridTestId = 'grid'): Promise<void> {
    await this.page.evaluate(({ options, id }) => {
      (window as unknown as FormWindow).hots[id].updateSettings(options);
    }, { options: settings, id: testId });
  }

  /**
   * Shows the dialog's confirm template with one button whose callback counts the press in
   * `window.htButtonPresses`.
   *
   * @param {string} buttonText The button's text.
   */
  async showConfirmDialog(buttonText: string): Promise<void> {
    await this.page.evaluate((text) => {
      const win = window as unknown as FormWindow;

      win.hots.grid.getPlugin('dialog').show({
        template: {
          type: 'confirm',
          title: 'Confirm',
          buttons: [{
            text,
            type: 'primary',
            callback: () => {
              win.htButtonPresses += 1;
            },
          }],
        },
      });
    }, buttonText);
  }

  /**
   * How many times a grid button's callback ran (the empty data state and dialog buttons).
   *
   * @returns {Promise<number>}
   */
  async buttonPresses(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as FormWindow).htButtonPresses);
  }

  /**
   * How many times the host form tried to submit.
   *
   * @returns {Promise<number>}
   */
  async submitCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as FormWindow).htFormSubmits);
  }
}
