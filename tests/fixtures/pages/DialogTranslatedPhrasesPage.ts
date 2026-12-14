import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, assertKnownBundle, type Bundle } from '../bundle';

/**
 * Page Object for the phrases the Dialog plugin shows on its own
 * (`tests/fixtures/demo/dialog-translated-phrases.html`).
 *
 * The fixture loads the bundle and the pl-PL language pack and leaves the container empty, so each test
 * builds the grid it needs with `build()` and opens a dialog through the plugin API.
 */
export class DialogTranslatedPhrasesPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;
  readonly grid: Locator;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    assertKnownBundle(bundle, '(page, theme, bundle)');
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
  }

  /**
   * Opens the fixture and waits for the bundle.
   */
  async goto(): Promise<void> {
    await this.page.goto(`/tests/fixtures/demo/dialog-translated-phrases.html?theme=${this.theme}&bundle=${this.bundle}`);
    await awaitBundle(this.page);
  }

  /**
   * Builds a grid with the Dialog plugin enabled and waits for its first cell.
   *
   * @param {object} settings Handsontable settings, without `licenseKey`.
   */
  async build(settings: Record<string, unknown>): Promise<void> {
    await this.page.evaluate((options) => {
      const win = window as unknown as {
        Handsontable: new(element: Element, settings: object) => unknown;
        htTestLicenseKey: string;
        hot: unknown;
      };
      const container = document.querySelector('[data-testid="grid"]') as Element;

      win.hot = new win.Handsontable(container, {
        data: [['A1', 'B1'], ['A2', 'B2']],
        dialog: true,
        ...options,
        licenseKey: win.htTestLicenseKey,
      });
    }, settings);
    await expect(this.grid.locator('td').first()).toBeVisible();
  }

  /**
   * Calls a method of the Dialog plugin with the given arguments (plain JSON).
   *
   * @param {string} method The plugin method: `show`, `showAlert` or `showConfirm`.
   * @param {Array} args The arguments.
   */
  async callDialog(method: 'show' | 'showAlert' | 'showConfirm', args: unknown[] = []): Promise<void> {
    await this.page.evaluate(([name, params]) => {
      const dialog = (window as unknown as {
        hot: { getPlugin(key: string): Record<string, (...a: unknown[]) => void> };
      }).hot.getPlugin('dialog');

      dialog[name as string](...(params as unknown[]));
    }, [method, args] as const);
  }

  /**
   * Hides the dialog.
   */
  async hideDialog(): Promise<void> {
    await this.page.evaluate(() => {
      (window as unknown as { hot: { getPlugin(key: string): { hide(): void } } }).hot.getPlugin('dialog').hide();
    });
  }

  /**
   * Changes the grid's language.
   *
   * @param {string} language The language code.
   */
  async setLanguage(language: string): Promise<void> {
    await this.page.evaluate((code) => {
      (window as unknown as { hot: { updateSettings(s: object): void } }).hot.updateSettings({ language: code });
    }, language);
  }
}
