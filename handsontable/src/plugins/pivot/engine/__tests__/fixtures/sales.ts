import { createRandom } from './prng';

export interface FieldDescriptor {
  key: string;
  label: string;
  kind: 'string' | 'number' | 'date';
}

export interface ColumnDef {
  data: string;
  title: string;
  type: 'text' | 'numeric' | 'intl-date';
  numericFormat?: Intl.NumberFormatOptions;
  dateFormat?: Intl.DateTimeFormatOptions;
}

export interface SalesRow {
  region: string;
  country: string;
  category: string;
  product: string | null;
  orderDate: string;
  units: number | null;
  revenue: number;
  [key: string]: unknown;
}

export interface SalesDataset {
  data: SalesRow[];
  columns: ColumnDef[];
  fields: FieldDescriptor[];
}

const GEO: Record<string, string[]> = {
  Europe: ['Germany', 'France', 'Poland', 'Spain'],
  Asia: ['Japan', 'India', 'Singapore'],
  Americas: ['USA', 'Canada', 'Brazil'],
};

const CATALOG: Record<string, { products: string[]; price: number }> = {
  Bikes: { products: ['Road Bike', 'Mountain Bike', 'City Bike v1.2'], price: 900 },
  Parts: { products: ['Chain', 'Brake Pads', 'Tire'], price: 40 },
  Accessories: { products: ['Helmet', 'Lights', 'Bottle'], price: 25 },
};

/**
 * Products a region does not sell. A region drops a product in every year
 * (`years` omitted) or only in the listed years, so distinct product counts
 * differ between regions and, for the Americas, between years.
 */
const NOT_SOLD: Record<string, { product: string; years?: number[] }[]> = {
  Europe: [],
  Asia: [{ product: 'Mountain Bike' }, { product: 'Bottle' }],
  Americas: [{ product: 'Lights' }, { product: 'City Bike v1.2', years: [2022] }],
};

/**
 *
 */
function productsSold(region: string, year: number, products: string[]): string[] {
  const skipped = (NOT_SOLD[region] ?? []).filter(s => s.years === undefined || s.years.includes(year)).map(
    s => s.product
  );

  return products.filter(p => !skipped.includes(p));
}

const FIELDS: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'country', label: 'Country', kind: 'string' },
  { key: 'category', label: 'Category', kind: 'string' },
  { key: 'product', label: 'Product', kind: 'string' },
  { key: 'orderDate', label: 'Order date', kind: 'date' },
  { key: 'units', label: 'Units', kind: 'number' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];

/**
 *
 */
function toColumn(field: FieldDescriptor): ColumnDef {
  if (field.kind === 'date') {
    return { data: field.key,
      title: field.label,
      type: 'intl-date',
      dateFormat: {
        year: 'numeric', month: '2-digit', day: '2-digit'
      } };
  }

  if (field.kind === 'number') {
    const grouping = field.key === 'units' || field.key === 'revenue';
    const fractionDigits = field.key === 'revenue' ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {
      maximumFractionDigits: field.key === 'units' ? 0 : 2
    };

    return {
      data: field.key,
      title: field.label,
      type: 'numeric',
      numericFormat: { useGrouping: grouping, ...fractionDigits },
    };
  }

  return { data: field.key, title: field.label, type: 'text' };
}

/**
 * Generates a deterministic sales dataset for pivot demos.
 */
export function generateSales({ rows = 2000, seed = 1 }: { rows?: number; seed?: number } = {}): SalesDataset {
  const random = createRandom(seed);
  const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)] as T;
  const regions = Object.keys(GEO);
  const categories = Object.keys(CATALOG);
  const data: SalesRow[] = [];

  for (let i = 0; i < rows; i += 1) {
    const region = pick(regions);
    const country = pick(GEO[region] as string[]);
    const category = pick(categories);
    const { products, price } = CATALOG[category] as { products: string[]; price: number };
    const year = 2022 + Math.floor(random() * 3);
    const month = 1 + Math.floor(random() * 12);
    const day = 1 + Math.floor(random() * 28);
    const units = 1 + Math.floor(random() * 20);
    const revenue = Math.round(units * price * (0.8 + (random() * 0.4)) * 100) / 100;

    data.push({
      region,
      country,
      category,
      product: random() < 0.03 ? null : pick(productsSold(region, year, products)),
      orderDate: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      units: random() < 0.02 ? null : units,
      revenue,
    });
  }

  return { data, columns: FIELDS.map(toColumn), fields: FIELDS.map(f => ({ ...f })) };
}
