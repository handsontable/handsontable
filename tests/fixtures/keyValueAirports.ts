import { type Page } from '@playwright/test';

/**
 * One entry of a key/value `source`.
 */
export interface AirportChoice {
  key: string;
  value: string;
}

/**
 * The key/value `source` of the `autocomplete` and `dropdown` key/value specs: twenty airports, so
 * the list holds more entries than the default ten rows it draws.
 */
export const AIRPORT_CHOICES: AirportChoice[] = [
  { key: 'LAX', value: 'Los Angeles International Airport' },
  { key: 'JFK', value: 'John F. Kennedy International Airport' },
  { key: 'ORD', value: 'Chicago O\'Hare International Airport' },
  { key: 'LHR', value: 'London Heathrow Airport' },
  { key: 'CDG', value: 'Charles de Gaulle Airport' },
  { key: 'DXB', value: 'Dubai International Airport' },
  { key: 'HND', value: 'Tokyo Haneda Airport' },
  { key: 'PEK', value: 'Beijing Capital International Airport' },
  { key: 'SIN', value: 'Singapore Changi Airport' },
  { key: 'AMS', value: 'Amsterdam Airport Schiphol' },
  { key: 'FRA', value: 'Frankfurt Airport' },
  { key: 'ICN', value: 'Seoul Incheon International Airport' },
  { key: 'YYZ', value: 'Toronto Pearson International Airport' },
  { key: 'MAD', value: 'Madrid-Barajas Airport' },
  { key: 'BKK', value: 'Bangkok Suvarnabhumi Airport' },
  { key: 'MUC', value: 'Munich International Airport' },
  { key: 'SYD', value: 'Sydney Kingsford Smith Airport' },
  { key: 'BCN', value: 'Barcelona-El Prat Airport' },
  { key: 'KUL', value: 'Kuala Lumpur International Airport' },
  { key: 'ZRH', value: 'Zurich Airport' },
];

/**
 * The airports whose `value` contains a phrase, ignoring case, in source order: the list a typed phrase
 * must produce.
 *
 * @param {string} phrase The typed phrase.
 * @returns {string[]} The matching values.
 */
export function airportValuesContaining(phrase: string): string[] {
  return AIRPORT_CHOICES
    .map(({ value }) => value)
    .filter(value => value.toLowerCase().includes(phrase));
}

/**
 * The raw data of one cell, read through `getSourceDataAtCell()`: the whole `source` entry a key/value
 * column stores, where `getDataAtCell()` returns its `value`.
 *
 * @param {Page} page The page that holds the grid.
 * @param {number} row The physical row index.
 * @param {number} col The physical column index.
 * @returns {Promise<unknown>} The stored data.
 */
export async function sourceDataAtCell(page: Page, row: number, col: number): Promise<unknown> {
  return page.evaluate(([r, c]) => (window as unknown as {
    hot: { getSourceDataAtCell(row: number, column: number): unknown };
  }).hot.getSourceDataAtCell(r, c), [row, col]);
}

/**
 * Writes a value into a cell through `setDataAtCell()`.
 *
 * @param {Page} page The page that holds the grid.
 * @param {number} row The visual row index.
 * @param {number} col The visual column index.
 * @param {string} value The value to write.
 */
export async function setDataAtCell(page: Page, row: number, col: number, value: string): Promise<void> {
  await page.evaluate(([r, c, v]) => (window as unknown as {
    hot: { setDataAtCell(row: number, column: number, value: string): void };
  }).hot.setDataAtCell(r as number, c as number, v as string), [row, col, value]);
}
