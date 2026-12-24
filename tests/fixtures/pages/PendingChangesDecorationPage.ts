import { expect, type Locator } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt } from '../bundle';
import { PendingChangesPage } from './PendingChangesPage';

/**
 * The query params of the PendingChanges fixture that change how a pending cell is drawn. Each one maps
 * to an allowlisted value in the fixture's head script.
 */
export interface PendingChangesDecorationOptions {
  showPrevious?: boolean;
  renderMode?: 'always' | 'onChange';
  autoStart?: boolean;
  rows?: 'auto' | 'exact';
  engine?: boolean;
  scheme?: 'light' | 'dark';
}

/**
 * The colors a pending cell is painted with, and the theme variables they come from, each one
 * normalized by the browser to an `rgb()` / `rgba()` string so the two can be compared.
 */
export interface PendingCellColors {
  background: string;
  color: string;
  marker: string;
  markerWidth: string;
  pendingBackgroundVariable: string;
  pendingForegroundVariable: string;
  pendingMarkerVariable: string;
  foregroundVariable: string;
  accentVariable: string;
}

/**
 * Page Object for the drawn state of the PendingChanges plugin, over the same fixture as
 * {@link PendingChangesPage}: the decoration of a pending cell (class, marker, old value), its accessible
 * name and description, the polite live region `commit()` and `discard()` announce through, and the
 * colors the theme gives it. A page object of its own, so `pending-changes.spec.ts`, which reads no style, keeps
 * running on one leg.
 */
export class PendingChangesDecorationPage extends PendingChangesPage {
  /**
   * Navigate to the fixture with the given drawing options and wait for the grid to render.
   */
  async gotoWith(options: PendingChangesDecorationOptions = {}): Promise<void> {
    const params = new URLSearchParams({
      theme: this.theme,
      bundle: this.bundle,
      showPrevious: options.showPrevious ? '1' : '0',
      renderMode: options.renderMode ?? 'always',
      autoStart: options.autoStart === false ? '0' : '1',
      rows: options.rows ?? 'auto',
      engine: options.engine ? '1' : '0',
      scheme: options.scheme ?? 'light',
    });

    await this.page.goto(`/tests/fixtures/demo/pending-changes.html?${params}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await this.cell(0, 0).waitFor();
  }

  /**
   * The polite live region `commit()` and `discard()` announce through.
   */
  politeAnnouncer(): Locator {
    return this.page.locator('[role="status"][aria-live="polite"]');
  }

  /**
   * The inline-start bar of a pending cell.
   */
  marker(row: number, col: number): Locator {
    return this.cell(row, col).locator('.htPendingMarker');
  }

  /**
   * The committed value, crossed out, that `showPrevious` puts before the new one.
   */
  previousValue(row: number, col: number): Locator {
    return this.cell(row, col).locator('del.htPendingPrevious');
  }

  /**
   * The new value: the renderer's own nodes, moved into the value box when the old value is shown.
   */
  newValue(row: number, col: number): Locator {
    return this.cell(row, col).locator('.htPendingNew');
  }

  /**
   * Appends a checkbox column (`shipped`, the fourth column) to the fixture's grid, before any edit, so a
   * test can press a real checkbox. The column takes no label, so the renderer's box is the cell's only
   * child, the case a node the decoration appends after it can move.
   */
  async addCheckboxColumn(): Promise<void> {
    await this.page.evaluate(() => {
      const { hot, appData } = window as unknown as {
        hot: {
          getSettings(): { columns: object[] };
          updateSettings(settings: object): void;
        };
        appData: Record<string, unknown>[];
      };

      // A committed `false`, so unchecking a checked box gives the committed value back.
      appData.forEach((record) => {
        record.shipped = false;
      });
      hot.updateSettings({
        columns: [...hot.getSettings().columns, { data: 'shipped', type: 'checkbox' }],
        colHeaders: ['Name', 'Qty', 'Price', 'Shipped'],
        colWidths: [120, 80, 130, 90],
      });
    });
    await expect(this.checkbox(0, 3)).toBeVisible();
  }

  /**
   * The checkbox input the checkbox renderer draws in a cell.
   */
  checkbox(row: number, col: number): Locator {
    return this.cell(row, col).locator('input.htCheckboxRendererInput');
  }

  /**
   * How far the checkbox box of each listed row starts from its cell's inline-start edge, read in one
   * evaluation (Walkontable recycles cells between two reads), so a test compares a decorated cell with a
   * plain one of the same column.
   */
  async checkboxInsets(rows: number[], col: number): Promise<number[]> {
    return this.page.evaluate(([rowList, c]) => {
      const hot = (window as unknown as { hot: { getCell(row: number, col: number): HTMLElement } }).hot;

      return rowList.map((r) => {
        const td = hot.getCell(r, c);
        const box = td.querySelector('.htCheckboxRendererBox') as HTMLElement;

        return Math.round((box.getBoundingClientRect().left - td.getBoundingClientRect().left) * 100) / 100;
      });
    }, [rows, col] as const);
  }

  /**
   * Whether an element is drawn whole inside the cell, neither cut by its own box (a scroll width wider
   * than its client width) nor reaching past the cell's edges.
   */
  async isFullyVisibleInCell(element: Locator, row: number, col: number): Promise<boolean> {
    const cellHandle = await this.cell(row, col).elementHandle();

    return element.evaluate((node, td) => {
      const box = node.getBoundingClientRect();
      const cellBox = (td as HTMLElement).getBoundingClientRect();

      return node.scrollWidth <= node.clientWidth
        && box.width > 0
        && box.left >= cellBox.left
        && box.right <= cellBox.right
        && box.top >= cellBox.top
        && box.bottom <= cellBox.bottom;
    }, cellHandle);
  }

  /**
   * Where the value text of a pending cell starts and ends, next to where the text of an unchanged cell of the
   * same column does, read in one evaluation (Walkontable recycles cells between two reads). The pending
   * cell's text is its new value only (`.htPendingNew`), the old value and the difference left out.
   */
  async valueEdgesBeside(row: number, col: number, referenceRow: number): Promise<{
    pending: { left: number; right: number };
    reference: { left: number; right: number };
  }> {
    return this.page.evaluate(([r, c, refRow]) => {
      const hot = (window as unknown as { hot: { getCell(row: number, col: number): HTMLElement } }).hot;
      const edgesOf = (node: Node) => {
        const range = document.createRange();

        range.selectNodeContents(node);

        const rect = range.getBoundingClientRect();

        return { left: rect.left, right: rect.right };
      };

      return {
        pending: edgesOf(hot.getCell(r, c).querySelector('.htPendingNew')!),
        reference: edgesOf(hot.getCell(refRow, c)),
      };
    }, [row, col, referenceRow]);
  }

  /**
   * The number of lines an element's text is laid out on, counted from the distinct tops of its text's
   * line boxes, so a value that wrapped inside its own box reads as two.
   */
  async textLineCount(element: Locator): Promise<number> {
    return element.evaluate((node) => {
      const range = node.ownerDocument.createRange();

      range.selectNodeContents(node);

      return new Set(Array.from(range.getClientRects(), rect => Math.round(rect.top))).size;
    });
  }

  /**
   * The colors a pending cell is painted with, and the theme variables resolved on it. A variable is
   * normalized through a probe element inside the cell, so `#fbe95233` and `rgba(251, 233, 82, 0.2)`
   * compare equal; an undefined variable reads as an empty string.
   */
  async colors(row: number, col: number): Promise<PendingCellColors> {
    return this.cell(row, col).evaluate((td) => {
      const style = getComputedStyle(td);
      const markerStyle = getComputedStyle(td.querySelector('.htPendingMarker')!);
      const resolve = (name: string): string => {
        if (style.getPropertyValue(name).trim() === '') {
          return '';
        }

        const probe = td.ownerDocument.createElement('span');

        probe.style.color = `var(${name})`;
        td.appendChild(probe);

        const value = getComputedStyle(probe).color;

        probe.remove();

        return value;
      };

      return {
        background: style.backgroundColor,
        color: style.color,
        marker: markerStyle.borderInlineStartColor,
        markerWidth: markerStyle.borderInlineStartWidth,
        pendingBackgroundVariable: resolve('--ht-pending-cell-background-color'),
        pendingForegroundVariable: resolve('--ht-pending-cell-foreground-color'),
        pendingMarkerVariable: resolve('--ht-pending-cell-marker-color'),
        foregroundVariable: resolve('--ht-foreground-color'),
        accentVariable: resolve('--ht-accent-color'),
      };
    });
  }

  /**
   * The `pendingCellBackgroundColor` token of the theme the engine built, as its config holds it,
   * normalized by the browser to an `rgba()` string.
   */
  async backgroundToken(): Promise<string> {
    return this.page.evaluate((theme) => {
      const token: string = (window as any).Handsontable.themes.getTheme(theme)
        .getThemeConfig().tokens.pendingCellBackgroundColor;
      const probe = document.createElement('span');

      probe.style.color = token;
      document.body.appendChild(probe);

      const value = getComputedStyle(probe).color;

      probe.remove();

      return value;
    }, this.theme);
  }
}
