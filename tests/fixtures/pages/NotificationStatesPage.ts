import { type Locator, type Page, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt } from '../bundle';

/**
 * A corner of the grid a toast can be anchored to.
 */
export type Corner = 'top-start' | 'top-end' | 'bottom-start' | 'bottom-end';

/**
 * A box in viewport coordinates, as `getBoundingClientRect()` reports it.
 */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The toast and its parts, the notification layer it sits in, the grid's root and the pager, read in one
 * evaluation.
 */
export interface ToastGeometry {
  toast: Box;
  close: Box;
  title: Box;
  primary: Box;
  secondary: Box;
  /**
   * The accent bar, or `null` where the variant does not draw one (`info`).
   */
  accent: Box | null;
  accentColor: string;
  /**
   * The variant's `--ht-notification-<variant>-accent` token as the theme resolves it, read through a
   * probe element in the same evaluation.
   */
  accentToken: string;
  host: Box;
  root: Box;
  /**
   * The pagination bar, or `null` without one.
   */
  pager: Box | null;
  hostDir: string | null;
  /**
   * Whether the page's focus is anywhere inside the notification layer.
   */
  focusInsideHost: boolean;
}

/**
 * Page object for `fixtures/demo/notification-states.html`, one toast laid out as the visual suite's
 * `/notification-demo` route lays it out.
 */
export class NotificationStatesPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  readonly toast: Locator;

  constructor(page: Page, theme = 'main', bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.toast = page.locator('.ht-notification__toast');
  }

  /**
   * Opens the fixture with one toast in the given corner and waits for it.
   *
   * @param {Corner} position The corner.
   * @param {'ltr'|'rtl'} dir The grid's layout direction.
   * @param {{pager?: boolean, animation?: boolean}} [options] `pager` adds the pagination bar under the
   * grid; `animation` turns the toasts' enter animation on.
   */
  async goto(position: Corner, dir: 'ltr' | 'rtl', options: { pager?: boolean; animation?: boolean } = {}): Promise<void> {
    const params = new URLSearchParams({ theme: this.theme, bundle: this.bundle, position, dir });

    if (options.pager) {
      params.set('pager', '1');
    }
    if (options.animation) {
      params.set('animation', '1');
    }

    await this.page.goto(`/tests/fixtures/demo/notification-states.html?${params}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await expect(this.toast).toBeVisible();
  }

  /**
   * The stack element that holds the toasts of one corner.
   *
   * @param {Corner} position The corner.
   * @returns {Locator}
   */
  stack(position: Corner): Locator {
    return this.page.locator(`.ht-notification__stack[data-ht-notification-position="${position}"]`);
  }

  /**
   * Selects a cell, which gives the grid the focus, and remembers the element that holds it.
   *
   * @param {number} row The visual row.
   * @param {number} column The visual column.
   * @returns {Promise<boolean>} Whether the focus is now inside the grid's root.
   */
  async focusCell(row: number, column: number): Promise<boolean> {
    return this.page.evaluate(([r, c]) => {
      const win = window as unknown as {
        hot: { rootElement: HTMLElement; selectCell(row: number, column: number): void };
        htFocusBefore: Element | null;
      };

      win.hot.selectCell(r, c);
      win.htFocusBefore = document.activeElement;

      return win.hot.rootElement.contains(document.activeElement);
    }, [row, column]);
  }

  /**
   * Shows one more toast through the plugin's API, in the variant the demo gives its corner.
   *
   * @param {Corner} position The corner.
   * @param {string} variant The variant.
   */
  async showToast(position: Corner, variant: string): Promise<void> {
    await this.page.evaluate(([corner, kind]) => {
      (window as unknown as { hot: { getPlugin(name: string): { showMessage(options: object): void } } })
        .hot.getPlugin('notification').showMessage({
          title: corner.replace(/-/g, ' '),
          message: 'Notification visual test.',
          position: corner,
          duration: 0,
          variant: kind,
          closable: true,
          actions: [{ label: 'Action', type: 'primary', callback: () => {} }],
        });
    }, [position, variant]);
  }

  /**
   * Hides every toast, the fixture's own included, then shows `count` toasts that close on their own after
   * `duration` ms, each with one action.
   *
   * @param {number} duration The toasts' countdown, in ms.
   * @param {number} count How many toasts to show.
   * @returns {Promise<string[]>} The toasts' ids, in the order shown.
   */
  async showOnlyTimedToasts(duration: number, count: number): Promise<string[]> {
    return this.page.evaluate(([ms, total]) => {
      const plugin = (window as unknown as {
        hot: { getPlugin(name: string): { hideAll(): void; showMessage(options: object): string } };
      }).hot.getPlugin('notification');

      plugin.hideAll();

      return Array.from({ length: total }, (_, index) => plugin.showMessage({
        message: `Timed toast ${index + 1}.`,
        duration: ms,
        actions: [{ label: 'Undo', callback: () => {} }],
      }));
    }, [duration, count]);
  }

  /**
   * Hides every toast, the fixture's own included, then shows one toast that stays until it is closed, with
   * one "Undo" action that counts its runs in `window.htPresses.undo`.
   */
  async showOnlyCountedUndoToast(): Promise<void> {
    await this.page.evaluate(() => {
      const win = window as unknown as {
        htPresses: Record<string, number>;
        hot: { getPlugin(name: string): { hideAll(): void; showMessage(options: object): string } };
      };
      const plugin = win.hot.getPlugin('notification');

      win.htPresses = { undo: 0 };
      plugin.hideAll();
      plugin.showMessage({
        message: 'Row removed.',
        duration: 0,
        actions: [{ label: 'Undo', type: 'primary', callback: () => { win.htPresses.undo += 1; } }],
      });
    });
  }

  /**
   * The class lists of the icons inside the newest toast's close button. One entry is one icon.
   */
  async closeIconClasses(): Promise<string[][]> {
    return this.toast.last().locator('.ht-notification__close .ht-icon')
      .evaluateAll(icons => icons.map(icon => [...icon.classList].sort()));
  }

  /**
   * Switches the grid to a theme other than the one it runs on, through `hot.useTheme()`, after the target
   * theme's stylesheet has loaded. The toasts rebuild their close icons on that change.
   */
  async switchToAnotherTheme(): Promise<void> {
    await this.page.evaluate(async() => {
      const { hot } = window as unknown as {
        hot: { getCurrentThemeName(): string | undefined; useTheme(name: string): void };
      };
      const current = hot.getCurrentThemeName();
      const target = ['ht-theme-main', 'ht-theme-horizon', 'ht-theme-classic'].find(name => name !== current)!;
      const link = document.createElement('link');

      link.rel = 'stylesheet';
      link.href = `/handsontable/styles/${target}.min.css`;
      await new Promise<void>((resolve, reject) => {
        link.onload = () => resolve();
        link.onerror = () => reject(new Error(`The stylesheet of ${target} did not load`));
        document.head.appendChild(link);
      });
      hot.useTheme(target);
    });
  }

  /**
   * Whether the cell editor is open, the text it holds while open, and the value of cell (0, 0), read in one
   * evaluation.
   *
   * @returns {Promise<{opened: boolean, text: string | null, cell: unknown}>}
   */
  async editorState(): Promise<{ opened: boolean; text: string | null; cell: unknown }> {
    return this.page.evaluate(() => {
      const { hot } = window as unknown as {
        hot: {
          getActiveEditor(): { isOpened(): boolean; getValue(): string } | undefined;
          getDataAtCell(row: number, column: number): unknown;
        };
      };
      const editor = hot.getActiveEditor();
      const opened = editor?.isOpened() ?? false;

      return { opened, text: editor && opened ? editor.getValue() : null, cell: hot.getDataAtCell(0, 0) };
    });
  }

  /**
   * Hides every toast, then shows one toast that closes on its own after `duration` ms and whose message is an
   * element hosting an open shadow root with a button, the way a web component in a toast would.
   *
   * @param {number} duration The toast's countdown, in ms.
   * @returns {Promise<string>} The toast's id.
   */
  async showOnlyTimedToastWithShadowButton(duration: number): Promise<string> {
    return this.page.evaluate((ms) => {
      const plugin = (window as unknown as {
        hot: { getPlugin(name: string): { hideAll(): void; showMessage(options: object): string } };
      }).hot.getPlugin('notification');
      const message = document.createElement('div');
      const button = document.createElement('button');

      button.type = 'button';
      button.textContent = 'Inside a shadow root';
      message.attachShadow({ mode: 'open' }).appendChild(button);
      plugin.hideAll();

      return plugin.showMessage({ message, duration: ms });
    }, duration);
  }

  /**
   * Focuses the button inside the shadow root of the toast message `showOnlyTimedToastWithShadowButton()` built.
   *
   * @returns {Promise<boolean>} Whether the button holds the focus inside its shadow root.
   */
  async focusShadowButton(): Promise<boolean> {
    return this.toast.locator('.ht-notification__message > div').evaluate((message) => {
      const button = message.shadowRoot?.querySelector('button');

      button?.focus();

      return !!button && message.shadowRoot?.activeElement === button;
    });
  }

  /**
   * Builds a second grid on the page, so the fixture's grid is no longer the only one, and draws a widget in cell
   * (0, 0) of the fixture's grid: an element hosting an open shadow root with a button, the way a renderer that draws a
   * web component would. The renderer keeps the widget it drew, so a render does not take the focus from its button.
   */
  async addSecondGridAndShadowWidgetInCell(): Promise<void> {
    await this.page.evaluate(() => {
      const win = window as unknown as {
        Handsontable: new (element: HTMLElement, settings: object) => unknown;
        htTestLicenseKey: string;
        hot: { updateSettings(settings: object): void };
      };
      const container = document.createElement('div');

      container.setAttribute('data-testid', 'second-grid');
      document.body.appendChild(container);
      // eslint-disable-next-line no-new
      new win.Handsontable(container, { data: [['A'], ['B']], licenseKey: win.htTestLicenseKey });

      win.hot.updateSettings({
        cells(row: number, column: number) {
          if (row !== 0 || column !== 0) {
            return {};
          }

          return {
            renderer(_instance: unknown, td: HTMLTableCellElement) {
              if (td.querySelector('.shadow-widget')) {
                return;
              }

              const widget = document.createElement('div');
              const button = document.createElement('button');

              widget.className = 'shadow-widget';
              button.type = 'button';
              button.textContent = 'Widget';
              widget.attachShadow({ mode: 'open' }).appendChild(button);
              td.replaceChildren(widget);
            },
          };
        },
      });
    });
  }

  /**
   * Focuses the button inside the shadow root of the widget `addSecondGridAndShadowWidgetInCell()` drew.
   *
   * @returns {Promise<boolean>} Whether the button holds the focus inside its shadow root.
   */
  async focusCellShadowWidget(): Promise<boolean> {
    return this.page.locator('[data-testid="grid"] .ht_master .shadow-widget').evaluate((widget) => {
      const button = widget.shadowRoot?.querySelector('button');

      button?.focus();

      return !!button && widget.shadowRoot?.activeElement === button;
    });
  }

  /**
   * Replaces the grid's data with an empty array, so the grid has no cell to select.
   */
  async loadEmptyData(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as { hot: { loadData(data: unknown[]): void } })
      .hot.loadData([]));
  }

  /**
   * Moves the pointer onto a data cell of the grid, away from every toast, without leaving the page's body (in
   * WebKit a pointer that leaves the body runs the CopyPaste plugin's Safari copy workaround, which moves the focus).
   */
  async parkPointerOnGrid(): Promise<void> {
    await this.page.locator('[data-testid="grid"] .ht_master .htCore tbody td').first().hover();
  }

  /**
   * Whether the page's focus is inside the grid's root element.
   *
   * @returns {Promise<boolean>}
   */
  async focusInGrid(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as { hot: { rootElement: HTMLElement } })
      .hot.rootElement.contains(document.activeElement));
  }

  /**
   * Which of the given toasts are shown.
   *
   * @param {string[]} ids The toasts' ids.
   * @returns {Promise<boolean[]>}
   */
  async shown(ids: string[]): Promise<boolean[]> {
    return this.page.evaluate(toastIds => toastIds.map(id => (window as unknown as {
      hot: { getPlugin(name: string): { isVisible(id: string): boolean } };
    }).hot.getPlugin('notification').isVisible(id)), ids);
  }

  /**
   * The toast that shows the given message text.
   *
   * @param {string} message The message text.
   * @returns {Locator}
   */
  toastWithMessage(message: string): Locator {
    return this.toast.filter({ hasText: message });
  }

  /**
   * Whether the page's focus is on an element inside the notification region, and the message of the toast
   * that holds it (`null` when none does).
   *
   * @returns {Promise<{inRegion: boolean, toastMessage: string | null}>}
   */
  async notificationFocus(): Promise<{ inRegion: boolean; toastMessage: string | null }> {
    return this.page.evaluate(() => {
      const host = document.querySelector('.ht-notification');
      const focused = document.activeElement;
      const toast = focused?.closest('.ht-notification__toast');

      return {
        inRegion: !!host && !!focused && host.contains(focused),
        toastMessage: toast?.querySelector('.ht-notification__message')?.textContent ?? null,
      };
    });
  }

  /**
   * Fires the `mouseenter` and `mouseleave` the browser fires when the pointer passes over a toast. Like the
   * browser's, they do not bubble.
   *
   * @param {number} index The toast's place in the document.
   */
  async pointerEntersAndLeavesToast(index: number): Promise<void> {
    await this.toast.nth(index).evaluate((toast) => {
      toast.dispatchEvent(new MouseEvent('mouseenter'));
      toast.dispatchEvent(new MouseEvent('mouseleave'));
    });
  }

  /**
   * Starts counting the `mouseleave` events the page's body receives: in WebKit the CopyPaste plugin runs its
   * Safari copy workaround on that event.
   */
  async countBodyMouseLeaves(): Promise<void> {
    await this.page.evaluate(() => {
      const win = window as unknown as { htBodyMouseLeaves?: number };

      // A second call resets the count and adds no second listener.
      if (win.htBodyMouseLeaves === undefined) {
        document.body.addEventListener('mouseleave', () => {
          win.htBodyMouseLeaves = (win.htBodyMouseLeaves ?? 0) + 1;
        });
      }

      win.htBodyMouseLeaves = 0;
    });
  }

  /**
   * How many `mouseleave` events the page's body received since `countBodyMouseLeaves()`.
   *
   * @returns {Promise<number>}
   */
  async bodyMouseLeaves(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as { htBodyMouseLeaves: number }).htBodyMouseLeaves);
  }

  /**
   * Moves the REAL pointer to the viewport's top-left corner, inside the body's margin, so the browser fires
   * `mouseleave` on the body. Unlike `pointerLeavesBody()` in `gestures.ts`, which sends a synthetic event, the
   * browser decides the frame the event lands on, so wait for `bodyMouseLeaves()` before reading its outcome.
   */
  async movePointerOutOfBody(): Promise<void> {
    await this.page.mouse.move(0, 0);
  }

  /**
   * Whether the grid listens to the keyboard.
   *
   * @returns {Promise<boolean>}
   */
  async gridListens(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as { hot: { isListening(): boolean } }).hot.isListening());
  }

  /**
   * Whether a cell carries what the Safari copy workaround puts on the highlighted cell: `contenteditable` or the
   * `data-ht-invisible-selection` marker. Throws when the cell is not rendered, so a missing cell cannot read as
   * an untouched one.
   *
   * @param {number} row The visual row.
   * @param {number} column The visual column.
   * @returns {Promise<boolean>}
   */
  async cellHasCopyWorkaround(row: number, column: number): Promise<boolean> {
    return this.page.evaluate(([r, c]) => {
      const cell = (window as unknown as {
        hot: { getCell(row: number, column: number): HTMLElement | null };
      }).hot.getCell(r, c);

      if (!cell) {
        throw new Error(`Cell (${r}, ${c}) is not rendered.`);
      }

      return cell.hasAttribute('contenteditable') || cell.hasAttribute('data-ht-invisible-selection');
    }, [row, column]);
  }

  /**
   * Fires what the browser fires on the focused element and the window when the window loses the focus to
   * another application, while the element stays the document's active element.
   */
  async simulateWindowBlur(): Promise<void> {
    await this.page.evaluate(() => {
      const focused = document.activeElement;

      focused?.dispatchEvent(new FocusEvent('blur'));
      focused?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      window.dispatchEvent(new FocusEvent('blur'));
    });
  }

  /**
   * The computed opacity of the toast in a corner, which reaches `1` when its enter animation ends.
   *
   * @param {Corner} position The corner.
   * @returns {Promise<string>}
   */
  async toastOpacity(position: Corner): Promise<string> {
    return this.stack(position).locator('.ht-notification__toast').evaluate(toast => getComputedStyle(toast).opacity);
  }

  /**
   * Lets `frames` animation frames pass, then reports whether the element that held the focus before
   * (`focusCell()`) still holds it, and whether the grid still listens to the keyboard.
   *
   * @param {number} frames How many frames to wait.
   * @returns {Promise<{unchanged: boolean, listening: boolean}>}
   */
  async focusAfterFrames(frames: number): Promise<{ unchanged: boolean; listening: boolean }> {
    return this.page.evaluate(count => new Promise((resolve) => {
      const win = window as unknown as { hot: { isListening(): boolean }; htFocusBefore: Element | null };
      let left = count;
      const tick = () => {
        left -= 1;

        if (left > 0) {
          requestAnimationFrame(tick);

          return;
        }
        resolve({ unchanged: document.activeElement === win.htFocusBefore, listening: win.hot.isListening() });
      };

      requestAnimationFrame(tick);
    }), frames);
  }

  /**
   * The grid's selection, as `getSelected()` returns it.
   *
   * @returns {Promise<number[][] | undefined>}
   */
  async selected(): Promise<number[][] | undefined> {
    return this.page.evaluate(() => (window as unknown as { hot: { getSelected(): number[][] | undefined } })
      .hot.getSelected());
  }

  /**
   * Reads the toast and its parts, the layer, the grid's root and the pager in one evaluation.
   *
   * @param {string} variant The toast's variant, whose accent token to resolve.
   * @returns {Promise<ToastGeometry>}
   */
  async geometry(variant: string): Promise<ToastGeometry> {
    return this.page.evaluate((variantName) => {
      const box = (element: Element) => {
        const rect = element.getBoundingClientRect();

        return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
      };
      const host = document.querySelector('.ht-notification') as HTMLElement;
      const toast = host.querySelector('.ht-notification__toast') as HTMLElement;
      const accent = toast.querySelector('.ht-notification__accent') as HTMLElement;
      const pager = document.querySelector('.ht-pagination');
      const probe = document.createElement('span');

      probe.style.backgroundColor = `var(--ht-notification-${variantName}-accent)`;
      toast.appendChild(probe);

      const accentToken = getComputedStyle(probe).backgroundColor;

      probe.remove();

      return {
        toast: box(toast),
        close: box(toast.querySelector('.ht-notification__close') as HTMLElement),
        title: box(toast.querySelector('.ht-notification__title') as HTMLElement),
        primary: box(toast.querySelector('.ht-notification__actions .ht-button--primary') as HTMLElement),
        secondary: box(toast.querySelector('.ht-notification__actions .ht-button--secondary') as HTMLElement),
        accent: getComputedStyle(accent).display === 'none' ? null : box(accent),
        accentColor: getComputedStyle(accent).backgroundColor,
        accentToken,
        host: box(host),
        root: box((window as unknown as { hot: { rootElement: HTMLElement } }).hot.rootElement),
        pager: pager ? box(pager) : null,
        hostDir: host.getAttribute('dir'),
        focusInsideHost: host.contains(document.activeElement),
      };
    }, variant);
  }
}
