import { type Locator, type Page, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt, type Bundle } from '../bundle';

/**
 * What the dialog shows, read in one evaluation.
 */
export interface DialogState {
  display: string;
  opacity: string;
  shown: boolean;
  animations: number;
  loadingVisible: boolean;
}

/**
 * The loading plugin's API the fixture exposes on `window.hot`.
 */
type FixtureWindow = Window & {
  hot: {
    getPlugin(name: 'loading'): { show(): void; hide(): void; isVisible(): boolean };
    getPlugin(name: 'dialog'): {
      show(options: { content: string, customClassName: string }): void;
      hide(): void;
      isVisible(): boolean;
    };
    getSelected(): number[][] | undefined;
  };
};

/**
 * Page object for `fixtures/demo/dialog-hide-transition.html`: a grid with the loading and dialog plugins
 * on their defaults, so the dialog fades in and out with the theme's transition.
 */
export class DialogHideTransitionPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;
  /**
   * The dialog element the loading overlay is drawn in.
   */
  readonly dialog: Locator;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.dialog = page.locator('.ht-overlay .ht-dialog');
  }

  /**
   * Opens the fixture and waits for the grid to draw its first cell.
   */
  async goto(): Promise<void> {
    await this.page.goto(`/tests/fixtures/demo/dialog-hide-transition.html?theme=${this.theme}&bundle=${this.bundle}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * A data cell, by visual row and column.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Locator}
   */
  cell(row: number, col: number): Locator {
    return this.page.getByTestId(`cell-${row}-${col}`);
  }

  /**
   * The dialog's computed display and opacity, whether it carries the show class, how many animations
   * it runs, and what the loading plugin reports.
   *
   * @returns {Promise<DialogState>}
   */
  async dialogState(): Promise<DialogState> {
    return this.page.evaluate(() => {
      const dialog = document.querySelector('.ht-overlay .ht-dialog') as HTMLElement;
      const style = getComputedStyle(dialog);

      return {
        display: style.display,
        opacity: style.opacity,
        shown: dialog.classList.contains('ht-dialog--show'),
        animations: dialog.getAnimations().length,
        loadingVisible: (window as unknown as FixtureWindow).hot.getPlugin('loading').isVisible(),
      };
    });
  }

  /**
   * Shows the loading overlay and waits until its fade-in has ended.
   */
  async showAndWaitForFadeIn(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as FixtureWindow).hot.getPlugin('loading').show());
    await expect.poll(() => this.dialogState()).toMatchObject({
      display: 'block',
      opacity: '1',
      shown: true,
      animations: 0,
      loadingVisible: true,
    });
  }

  /**
   * Shows a dialog whose class runs an endless keyframe animation on the dialog element, the way an
   * application's `customClassName` can, and waits until its fade-in has ended.
   */
  async showDialogWithEndlessAnimation(): Promise<void> {
    await this.page.evaluate(() => {
      const style = document.createElement('style');

      style.textContent = '@keyframes ht-test-pulse { from { outline-color: red; } to { outline-color: blue; } }' +
        ' .ht-test-pulse { animation: ht-test-pulse 1s infinite; outline: 2px solid red; }';
      document.head.appendChild(style);
      (window as unknown as FixtureWindow).hot.getPlugin('dialog')
        .show({ content: 'Working', customClassName: 'ht-test-pulse' });
    });
    await expect.poll(() => this.dialogState()).toMatchObject({
      display: 'block',
      opacity: '1',
      shown: true,
      animations: 1,
    });
  }

  /**
   * Hides the dialog through the Dialog plugin.
   */
  async hideDialog(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as FixtureWindow).hot.getPlugin('dialog').hide());
  }

  /**
   * Shows the loading overlay, sends a bubbling `transitionstart` from an element inside the dialog, and
   * hides the overlay, all in one task.
   */
  async showStartTransitionInContentAndHide(): Promise<void> {
    await this.page.evaluate(() => {
      const loading = (window as unknown as FixtureWindow).hot.getPlugin('loading');

      loading.show();
      document.querySelector('.ht-overlay .ht-dialog .ht-dialog__content')!
        .dispatchEvent(new Event('transitionstart', { bubbles: true }));
      loading.hide();
    });
  }

  /**
   * Hides the loading overlay and reads the dialog in the same task.
   *
   * @returns {Promise<{ display: string, animations: number }>}
   */
  async hideAndReadDialog(): Promise<{ display: string, animations: number }> {
    return this.page.evaluate(() => {
      (window as unknown as FixtureWindow).hot.getPlugin('loading').hide();

      const dialog = document.querySelector('.ht-overlay .ht-dialog') as HTMLElement;

      return {
        display: getComputedStyle(dialog).display,
        animations: dialog.getAnimations().length,
      };
    });
  }

  /**
   * Hides the loading overlay and holds its fade-out halfway, so it stays running until the test cancels
   * it. Counts the `transitionstart` and `transitioncancel` events of the dialog itself from here on
   * (`dialogTransitionEvents()`).
   *
   * @returns {Promise<number>} The number of fade-out transitions that were held.
   */
  async hideAndHoldFadeOutHalfway(): Promise<number> {
    return this.page.evaluate(() => {
      const dialog = document.querySelector('.ht-overlay .ht-dialog') as HTMLElement;
      const state = window as unknown as FixtureWindow & { htDialogEvents: Record<string, number> };

      state.htDialogEvents = { transitionstart: 0, transitioncancel: 0 };
      ['transitionstart', 'transitioncancel'].forEach((type) => {
        dialog.addEventListener(type, (event) => {
          if (event.target === dialog) {
            state.htDialogEvents[type] += 1;
          }
        });
      });

      state.hot.getPlugin('loading').hide();

      const fadeOut = dialog.getAnimations();

      fadeOut.forEach((animation) => {
        const { duration } = animation.effect!.getComputedTiming();

        animation.pause();
        animation.currentTime = Number(duration) / 2;
      });

      return fadeOut.length;
    });
  }

  /**
   * The `transitionstart` and `transitioncancel` events of the dialog itself since
   * `hideAndHoldFadeOutHalfway()`.
   *
   * @returns {Promise<{ transitionstart: number, transitioncancel: number }>}
   */
  async dialogTransitionEvents(): Promise<{ transitionstart: number, transitioncancel: number }> {
    return this.page.evaluate(() => {
      const { htDialogEvents } = window as unknown as {
        htDialogEvents: { transitionstart: number, transitioncancel: number };
      };

      return { ...htDialogEvents };
    });
  }

  /**
   * Hides the grid's container (`display: none`), which cancels every transition inside it.
   */
  async hideContainer(): Promise<void> {
    await this.page.evaluate(() => {
      (document.querySelector('[data-testid="grid"]') as HTMLElement).style.display = 'none';
    });
  }

  /**
   * Shows the grid's container again.
   */
  async restoreContainer(): Promise<void> {
    await this.page.evaluate(() => {
      (document.querySelector('[data-testid="grid"]') as HTMLElement).style.display = '';
    });
  }

  /**
   * The grid's selection.
   *
   * @returns {Promise<number[][] | null>}
   */
  async selected(): Promise<number[][] | null> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).hot.getSelected() ?? null);
  }
}
