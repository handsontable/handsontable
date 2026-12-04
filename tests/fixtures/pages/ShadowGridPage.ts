import { type Page, type Locator, expect } from '@playwright/test';

/**
 * Page Object for the shadow DOM fixture (DEV-1619).
 *
 * The grid is mounted inside a native open shadow root; Playwright locators
 * pierce open shadow roots, so the same `data-testid` hooks work unchanged.
 * The fixture also exposes a light-DOM textarea used to assert focus and
 * deselection behavior across the shadow boundary.
 */
export class ShadowGridPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  /** Clipboard-event delivery mode: `'normal'`, or `'lws-shape'` to stand in for LWS. */
  readonly delivery: string;
  /** Registers the `beforePasteParse` probe in the fixture. Off by default, so other specs paste with no callback. */
  readonly pasteParseProbe: boolean;
  readonly grid: Locator;
  readonly beforeGrid: Locator;
  readonly cellWidgetButton: Locator;
  readonly outsideTextarea: Locator;
  readonly outsideInput: Locator;
  readonly shadowSibling: Locator;
  readonly focusMover: Locator;
  readonly commentTooltip: Locator;
  readonly commentTooltipInput: Locator;
  readonly otherShadowContent: Locator;

  constructor(page: Page, theme = 'main', bundle = 'umd', delivery = 'normal', pasteParseProbe = false) {
    this.page = page;
    this.pasteParseProbe = pasteParseProbe;
    this.theme = theme;
    this.bundle = bundle;
    this.delivery = delivery;
    this.grid = page.getByTestId('grid');
    // Light-DOM elements around the host, used to Tab into the grid across the shadow boundary.
    this.beforeGrid = page.getByTestId('before-grid');
    // A button inside a web component rendered in cell C2 — one shadow boundary below the grid.
    this.cellWidgetButton = page.getByTestId('cell-widget-button');
    this.outsideTextarea = page.getByTestId('outside-textarea');
    this.outsideInput = page.getByTestId('outside-input');
    this.shadowSibling = page.getByTestId('shadow-sibling');
    this.focusMover = page.getByTestId('focus-mover');
    // The comment editor is portaled into `document.body`, so it sits in the light DOM
    // even though its grid lives inside the shadow root.
    this.commentTooltip = page.locator('.htComments');
    this.commentTooltipInput = page.locator('.htCommentTextArea');
    // Lives in a second shadow root, unrelated to the grid's own.
    this.otherShadowContent = page.getByTestId('other-shadow-content');
  }

  /**
   * Navigate to the fixture and wait for the grid to render inside the shadow
   * root. Waits on a real DOM condition (first cell visible) — web-first, no
   * readiness flags.
   */
  async goto(): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/shadow-dom.html?theme=${this.theme}&bundle=${this.bundle}&delivery=${this.delivery}${this.pasteParseProbe ? '&pasteParseProbe=1' : ''}`
    );
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * Names of the clipboard events that reached the document (fixture probe). Empty under the
   * `lws-shape` delivery mode, where the fixture stops them at the grid's container.
   */
  async clipboardEventsSeenAtDocument(): Promise<string[]> {
    return this.page.evaluate(() => (window as any).__hotProbe.clipboardEventsSeenAtDocument());
  }

  /**
   * How many times the plugin ran a paste to completion, counted through `afterPaste` (fixture
   * probe). One Ctrl+V must produce exactly one, however many listeners saw the event.
   */
  async pasteHookCalls(): Promise<number> {
    return this.page.evaluate(() => (window as any).__hotProbe.pasteHookCalls());
  }

  /**
   * What each `beforePasteParse` call received, in order (fixture probe, DEV-2930). The length is
   * the number of times the hook fired.
   */
  async beforePasteParseCalls(): Promise<Array<{
    eventType: string | null;
    eventIsClipboardEvent: boolean;
    types: string[];
    plain: string;
  }>> {
    return this.page.evaluate(() => (window as any).__hotProbe.beforePasteParseCalls());
  }

  /** Put plain text on the real clipboard (requires the clipboard permissions and a focused page). */
  async writeClipboardText(text: string): Promise<void> {
    await this.page.evaluate(value => navigator.clipboard.writeText(value), text);
  }

  /** A single data cell, by visual row/column, via its stable test id. */
  cell(row: number, col: number): Locator {
    return this.page.getByTestId(`cell-${row}-${col}`);
  }

  /** The cell editor textarea rendered inside the shadow root. */
  editor(): Locator {
    return this.page.locator('textarea.handsontableInput');
  }

  /** Assert a cell shows the expected text (web-first, auto-retrying). */
  async expectCell(row: number, col: number, text: string): Promise<void> {
    await expect(this.cell(row, col)).toHaveText(text);
  }

  /** Open the editor on a cell with a double click. */
  async openEditor(row: number, col: number): Promise<void> {
    await this.cell(row, col).dblclick();
    await expect(this.editor()).toBeVisible();
  }

  /** Whether the grid currently listens for keyboard input (fixture probe). */
  async isListening(): Promise<boolean> {
    return this.page.evaluate(() => (window as any).__hotProbe.isListening());
  }

  /** The grid's current selection as `[startRow, startCol, endRow, endCol]` (fixture probe). */
  async selected(): Promise<number[][] | null> {
    return this.page.evaluate(() => (window as any).__hotProbe.selected());
  }

  /**
   * Turns the Notification plugin on and shows one toast that closes on its own after `duration` ms, with one action
   * and the close button (fixture probe).
   *
   * @param {number} duration The toast's countdown, in ms.
   * @returns {Promise<string>} The toast's id.
   */
  async showTimedToast(duration: number): Promise<string> {
    return this.page.evaluate(ms => (window as unknown as {
      __hotProbe: { showTimedToast(ms: number): string };
    }).__hotProbe.showTimedToast(ms), duration);
  }

  /**
   * Whether the toast is shown (fixture probe).
   *
   * @param {string} id The toast's id.
   * @returns {Promise<boolean>}
   */
  async toastShown(id: string): Promise<boolean> {
    return this.page.evaluate(toastId => (window as unknown as {
      __hotProbe: { toastShown(id: string): boolean };
    }).__hotProbe.toastShown(toastId), id);
  }

  /**
   * Where the focus is, read through every shadow root: on a notification control (with its text), on a grid cell,
   * or elsewhere.
   *
   * @returns {Promise<{ place: 'notification' | 'cell' | 'other', text: string }>}
   */
  async deepFocus(): Promise<{ place: 'notification' | 'cell' | 'other'; text: string }> {
    return this.page.evaluate(() => {
      let element = document.activeElement;

      while (element?.shadowRoot?.activeElement) {
        element = element.shadowRoot.activeElement;
      }

      if (element?.closest('.ht-notification')) {
        return { place: 'notification' as const, text: element.textContent?.trim() ?? '' };
      }

      if (element?.closest('td')) {
        return { place: 'cell' as const, text: element.textContent?.trim() ?? '' };
      }

      return { place: 'other' as const, text: element?.tagName ?? '' };
    });
  }

  /**
   * Swap `outsideClickDeselects` for a recording callback (fixture probe). The callback keeps
   * the selection when the clicked element is the focus-mover button and records the test id
   * of every element it receives.
   */
  async armOutsideClickRecorder(): Promise<void> {
    await this.page.evaluate(() => (window as any).__hotProbe.armOutsideClickRecorder());
  }

  /** Test ids of the elements passed to the recording `outsideClickDeselects` callback. */
  async outsideClickTargets(): Promise<string[]> {
    return this.page.evaluate(() => (window as any).__hotProbe.outsideClickTargets());
  }
}
