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
 * the ten rows (`visibleRows`) a list shows by default.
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
 * The `visibleRows` of the airport columns: one more than the entries, so the list draws every entry and
 * a spec reads the whole list, not only the rows a default list draws.
 */
export const AIRPORT_VISIBLE_ROWS = AIRPORT_CHOICES.length + 1;

/**
 * A viewport tall enough for the whole airport list below the first cell on every theme: the list is
 * trimmed to the room the viewport leaves, and a `horizon` row is the tallest.
 */
export const AIRPORT_VIEWPORT = { width: 1280, height: 1000 };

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
 * Waits until the open list shows exactly an expected list, drawn whole. The airport columns draw
 * every entry (`AIRPORT_VISIBLE_ROWS`), so the whole list is read.
 *
 * @param {ComboboxPage} list The open list.
 * @param {string[]} values The labels the list holds, in order.
 */
export async function expectListedValues(list: ComboboxPage, values: string[]): Promise<void> {
  // A list drawn whole carries no `aria-setsize`: only a windowed list, which draws part of its options,
  // writes one. So `null` on every option proves the labels read here are the whole list.
  await expect.poll(async() => (await list.optionAria()).map(({ label, setSize }) => ({ label, setSize })))
    .toEqual(values.map(label => ({ label, setSize: null })));
}
