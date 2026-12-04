import { expect } from '@playwright/test';
import { type ComboboxPage } from './pages/ComboboxPage';

/**
 * One entry of a key/value `source`.
 */
export interface AirportChoice {
  key: string;
  value: string;
}

/**
 * The key/value `source` of the `autocomplete` and `dropdown` key/value specs: twenty airports, twice
 * the ten rows (`visibleRows`) the list shows by default, so the list is longer than what it draws.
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
 * The rows an editor list draws at least, by default (`visibleRows`).
 */
export const DEFAULT_VISIBLE_ROWS = 10;

/**
 * The airports whose `value` contains a phrase, ignoring case, in source order: the list a typed phrase
 * must produce.
 *
 * @param {string} phrase The typed phrase.
 * @returns {string[]} The matching values.
 */
export function airportValuesContaining(phrase: string): string[] {
  const needle = phrase.toLowerCase();

  return AIRPORT_CHOICES
    .map(({ value }) => value)
    .filter(value => value.toLowerCase().includes(needle));
}

/**
 * Waits until the open list shows an expected list. The list is virtualized and the viewport trims it,
 * so a list longer than the default rows draws only part of it, and how much depends on the theme. The
 * check therefore reads the drawn rows in one pass and asks for three things: at least the default
 * rows (or the whole list, when it is shorter), the labels being the start of the expected list, in
 * order, and every drawn option announcing the whole list's length as its set size.
 *
 * @param {ComboboxPage} list The open list.
 * @param {string[]} values The labels the list holds, in order.
 */
export async function expectListedValues(list: ComboboxPage, values: string[]): Promise<void> {
  await expect.poll(async() => {
    const options = await list.optionAria();
    const labels = options.map(option => option.label);

    return {
      drawnEnough: labels.length >= Math.min(values.length, DEFAULT_VISIBLE_ROWS),
      labelsAreStartOfList: labels.every((label, index) => label === values[index]),
      setSizes: [...new Set(options.map(option => option.setSize))],
    };
  }).toEqual({ drawnEnough: true, labelsAreStartOfList: true, setSizes: [String(values.length)] });
}
