import { expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt } from '../bundle';
import { ManualResizePage } from './ManualResizePage';

/**
 * Which texts row 1 of the fixture holds. See the comment in the fixture.
 */
export type NarrowedColumnCase = 'distinct' | 'identical' | 'merged' | 'beside-merged' | 'stretched';

/**
 * The geometry of the rendered rows, in CSS pixels, read in one round trip.
 */
export type RowsGeometry = {
  /** The rendered height of each row. */
  heights: number[],
  /** The largest distance between a row and its row header, over their top edges and their heights. */
  worstHeaderDrift: number,
};

/**
 * Page Object for the fixture that makes a column of an AutoRowSize grid narrower.
 *
 * The reveal and drag gestures come from `ManualResizePage`. This one adds the drag to a given width,
 * and a read of the rows against their row headers.
 */
export class AutoRowSizeNarrowedColumnPage extends ManualResizePage {
  /**
   * Makes a column narrow by dragging its resize handle, and waits until its header has that width.
   *
   * @param {number} column The visual column index.
   * @param {number} width The width to drag the column to, in CSS pixels.
   */
  async narrowColumn(column: number, width: number): Promise<void> {
    const startWidth = await this.columnWidth(column);

    expect(startWidth, 'the column starts wider than the width it is dragged to').toBeGreaterThan(width);

    await this.dragColumnHandle(column, width - startWidth);

    await expect.poll(async() => Math.abs(await this.columnWidth(column) - width), {
      message: `column ${column} is ${width}px wide after the drag`,
    }).toBeLessThanOrEqual(1);
  }

  /**
   * Reads the heights of the rows, and how far the row headers sit from them. Throws when there is nothing to
   * compare, which would otherwise read as a drift of 0.
   *
   * @returns {Promise<RowsGeometry>}
   */
  async rowsGeometry(): Promise<RowsGeometry> {
    return this.grid.evaluate((root) => {
      const rows = [...root.querySelectorAll('.ht_master .wtHolder table tbody tr')];
      const headerRows = [...root.querySelectorAll('.ht_clone_inline_start .wtHolder table tbody tr')];

      if (rows.length === 0 || rows.length !== headerRows.length) {
        throw new Error(`Cannot compare ${rows.length} rows with ${headerRows.length} row header rows.`);
      }

      const boxes = rows.map(row => row.getBoundingClientRect());

      return {
        heights: boxes.map(({ height }) => height),
        worstHeaderDrift: Math.max(...headerRows.map((headerRow, index) => {
          const { top, height } = headerRow.getBoundingClientRect();

          return Math.max(Math.abs(top - boxes[index].top), Math.abs(height - boxes[index].height));
        })),
      };
    });
  }

  /**
   * Opens the fixture and waits for its grid to have rendered.
   *
   * @param {NarrowedColumnCase} narrowedColumnCase Which texts row 1 holds.
   */
  async goto(narrowedColumnCase: NarrowedColumnCase = 'distinct'): Promise<void> {
    await this.page.goto(
      '/tests/fixtures/demo/auto-row-size-narrowed-column.html' +
      `?theme=${this.theme}&bundle=${this.bundle}&case=${narrowedColumnCase}`
    );
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await expect(this.rowHeader(0)).toBeVisible();
    await expect(this.columnHeader(0)).toBeVisible();
  }

  /**
   * The rendered width of a column header, in CSS pixels.
   *
   * @param {number} column The visual column index.
   * @returns {Promise<number>}
   */
  async columnWidth(column: number): Promise<number> {
    const box = await this.columnHeader(column).boundingBox();

    if (!box) {
      throw new Error(`The header of column ${column} has no layout box.`);
    }

    return box.width;
  }
}
