import { generateSales } from '../engine/__tests__/fixtures';
import { mountPivot, removeFreshMounts } from './helpers/mount';

const US_DATE = /^\d{2}\/\d{2}\/\d{4}$/;
const DATASET = { rows: 60, seed: 1 };

afterEach(removeFreshMounts);

/**
 * Mounts a source grid over 60 sales rows with the pivot view shown: `region` in rows and the latest
 * `orderDate` in values.
 */
function mount(columns: object[] = generateSales(DATASET).columns) {
  const { fields } = generateSales(DATASET);

  return mountPivot({
    columns,
    pivot: { fields, rows: ['region'], values: [{ field: 'orderDate', aggregation: 'max' }], enabled: true },
  }, document.body, DATASET);
}

describe('date values in the raw column\'s format', () => {
  it('shows a Latest Order date cell as the raw grid shows the column, keeping the stored date as data', () => {
    const { raw, controller, data } = mount();

    try {
      const pivot = controller.getGrids().pivot;
      const latest = data.map(r => r.orderDate).sort().at(-1) as string;
      const last = pivot.countRows() - 1;

      expect(pivot.getCellMeta(last, 1)).toMatchObject({
        type: 'intl-date',
        dateFormat: { year: 'numeric', month: '2-digit', day: '2-digit' },
      });
      expect(pivot.getDataAtCell(last, 1)).toBe(latest);

      const [y, m, d] = latest.split('-').map(Number) as [number, number, number];
      const meta = pivot.getCellMeta(last, 1);
      const renderer = pivot.getCellRenderer(meta) as unknown as {
        valueFormatter: (value: unknown, cell: unknown) => unknown;
      };

      // jsdom lays out no cells; the render path formats the value with the renderer's `valueFormatter`.
      expect(renderer.valueFormatter(latest, meta))
        .toBe(`${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}/${y}`);
    } finally {
      raw.destroy();
    }
  });

  it('formats the preview the same way', () => {
    const { raw, controller } = mount();

    try {
      const preview = controller.preview(controller.getConfig());

      expect(preview.rows.map(r => r.cells[1])).not.toHaveLength(0);
      preview.rows.forEach(r => expect(r.cells[1]).toMatch(US_DATE));
    } finally {
      raw.destroy();
    }
  });

  it('keeps the stored string for a date field whose raw column has no date type', () => {
    const columns = generateSales(DATASET).columns
      .map(c => (c.data === 'orderDate' ? { data: c.data, title: c.title, type: 'text' } : c));
    const { raw, controller } = mount(columns);

    try {
      const pivot = controller.getGrids().pivot;

      expect(pivot.getCellMeta(0, 1).type).toBe('text');
      expect(controller.preview(controller.getConfig()).rows[0]?.cells[1]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    } finally {
      raw.destroy();
    }
  });
});
