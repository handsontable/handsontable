import * as C from '../../../../i18n/constants';
import type { Aggregation, DateUnit, FieldDescriptor, ShowAs } from '../../engine';
import { aggregationsFor } from '../common/actions';
import type { StepScreen } from './model';

/**
 * Returns the phrase of a dictionary key in the grid's current language.
 */
type Translate = (phraseKey: string, variables?: Record<string, unknown>) => string;

/**
 * The plain strings of the wizard: the word key and the dictionary key it reads. Everyday words; the
 * pivot terms (Rows, Columns, Values, Filter) show only as the small term of a step.
 */
const TEXT_KEYS = {
  title: C.PIVOT_START_HEADING,
  welcomeIntro: C.PIVOT_WIZARD_WELCOME_INTRO,
  welcomeSteps: C.PIVOT_WIZARD_WELCOME_STEPS,
  start: C.PIVOT_WIZARD_START,
  next: C.PIVOT_WIZARD_NEXT,
  back: C.PIVOT_WIZARD_BACK,
  cancel: C.PIVOT_CANCEL,
  close: C.PIVOT_CLOSE,
  finish: C.PIVOT_WIZARD_FINISH,
  suggested: C.PIVOT_WIZARD_SUGGESTED,
  moreFields: C.PIVOT_WIZARD_MORE_FIELDS,
  splitFurther: C.PIVOT_WIZARD_SPLIT_FURTHER,
  addNumber: C.PIVOT_WIZARD_ADD_NUMBER,
  /**
   * The heading of a new, still empty number.
   */
  anotherNumber: C.PIVOT_WIZARD_ANOTHER_NUMBER,
  addFilter: C.PIVOT_WIZARD_ADD_FILTER,
  remove: C.PIVOT_REMOVE,
  how: C.PIVOT_WIZARD_HOW,
  showIt: C.PIVOT_WIZARD_SHOW_IT,
  orders: C.PIVOT_WIZARD_ORDERS,
  ordersHint: C.PIVOT_WIZARD_ORDERS_HINT,
  search: C.PIVOT_WIZARD_SEARCH_VALUES,
  /**
   * The names of the aside while it shows the sketch or the small preview.
   */
  sketch: C.PIVOT_WIZARD_SKETCH,
  preview: C.PIVOT_WIZARD_PREVIEW,
  sketchHint: C.PIVOT_WIZARD_SKETCH_HINT,
  /**
   * The name of the swap button: "Swap rows and columns" in the wizard's words.
   */
  swapSides: C.PIVOT_WIZARD_SWAP_SIDES,
  previewHint: C.PIVOT_WIZARD_PREVIEW_HINT,
  needNumber: C.PIVOT_WIZARD_NEED_NUMBER,
  previewNeedsNumber: C.PIVOT_WIZARD_PREVIEW_NEEDS_NUMBER,
  total: C.PIVOT_WIZARD_TOTAL,
  /**
   * The notification after Finish created a pivot table.
   */
  done: C.PIVOT_WIZARD_DONE,
  thenBy: C.PIVOT_WIZARD_THEN_BY,
  showDatesBy: C.PIVOT_WIZARD_SHOW_DATES_BY,
  narrowDown: C.PIVOT_WIZARD_NARROW_DOWN,
  narrowDownTerm: C.PIVOT_WIZARD_NARROW_DOWN_TERM,
  narrowDownIntro: C.PIVOT_WIZARD_NARROW_DOWN_INTRO,
  totals: C.PIVOT_WIZARD_TOTALS,
  totalRow: C.PIVOT_WIZARD_TOTAL_ROW,
  totalColumn: C.PIVOT_WIZARD_TOTAL_COLUMN,
  totalGroups: C.PIVOT_WIZARD_TOTAL_GROUPS,
} as const;

/**
 * The everyday name of a "How should we add it up?" choice.
 */
export type HowName = 'total' | 'average' | 'count' | 'uniqueCount' | 'middleValue' | 'smallest' | 'largest'
  | 'latest' | 'earliest' | 'numberOfDays';

const HOW_KEYS: Record<HowName, string> = {
  total: C.PIVOT_WIZARD_TOTAL,
  average: C.PIVOT_WIZARD_HOW_AVERAGE,
  count: C.PIVOT_WIZARD_HOW_COUNT,
  uniqueCount: C.PIVOT_WIZARD_HOW_UNIQUE_COUNT,
  middleValue: C.PIVOT_WIZARD_HOW_MIDDLE_VALUE,
  smallest: C.PIVOT_WIZARD_HOW_SMALLEST,
  largest: C.PIVOT_WIZARD_HOW_LARGEST,
  latest: C.PIVOT_WIZARD_HOW_LATEST,
  earliest: C.PIVOT_WIZARD_HOW_EARLIEST,
  numberOfDays: C.PIVOT_WIZARD_HOW_NUMBER_OF_DAYS,
};

/**
 * The "Show it as" types the wizard offers (`null` is the number itself).
 */
export type ShowItType = Extract<ShowAs['type'], 'percentOfGrandTotal' | 'percentOfColumnTotal' | 'percentOfRowTotal'>;

const SHOW_KEYS: Record<ShowItType, string> = {
  percentOfGrandTotal: C.PIVOT_WIZARD_SHOW_SHARE_OF_TOTAL,
  percentOfColumnTotal: C.PIVOT_WIZARD_SHOW_SHARE_OF_COLUMN,
  percentOfRowTotal: C.PIVOT_WIZARD_SHOW_SHARE_OF_ROW,
};

const SHARE_KEYS: Record<ShowItType, string> = {
  percentOfGrandTotal: C.PIVOT_WIZARD_SHARE_OF_TOTAL,
  percentOfColumnTotal: C.PIVOT_WIZARD_SHARE_OF_COLUMN,
  percentOfRowTotal: C.PIVOT_WIZARD_SHARE_OF_ROW,
};

const DATE_UNIT_KEYS: Record<DateUnit, string> = {
  years: C.PIVOT_WIZARD_DATE_UNIT_YEAR,
  quarters: C.PIVOT_WIZARD_DATE_UNIT_QUARTER,
  months: C.PIVOT_WIZARD_DATE_UNIT_MONTH,
  days: C.PIVOT_WIZARD_DATE_UNIT_DAY,
};

const STEP_NAME_KEYS: Record<StepScreen, string> = {
  rows: C.PIVOT_WIZARD_STEP_ROWS,
  columns: C.PIVOT_WIZARD_STEP_COLUMNS,
  values: C.PIVOT_WIZARD_STEP_VALUES,
  filters: C.PIVOT_WIZARD_STEP_CUSTOMIZE,
};

const STEP_QUESTION_KEYS: Record<StepScreen, string> = {
  rows: C.PIVOT_WIZARD_STEP_ROWS_QUESTION,
  columns: C.PIVOT_WIZARD_STEP_COLUMNS_QUESTION,
  values: C.PIVOT_WIZARD_STEP_VALUES_QUESTION,
  filters: C.PIVOT_WIZARD_STEP_CUSTOMIZE,
};

/**
 * The pivot term under a step's question. Step 4 has none: its Narrow down section carries Filter.
 */
const STEP_TERM_KEYS: Record<StepScreen, string | null> = {
  rows: C.PIVOT_ZONE_ROWS,
  columns: C.PIVOT_ZONE_COLUMNS,
  values: C.PIVOT_ZONE_VALUES,
  filters: null,
};

/**
 * One "How" choice: the aggregation and the key of its everyday word.
 */
export interface HowChoice {
  aggregation: Aggregation;
  name: HowName;
}

/**
 * The aggregations of numbers in the wizard's order. The statistical ones (Product, Count Numbers,
 * StdDev, Var) are not offered.
 */
const NUMBER_HOW: readonly HowChoice[] = [
  { aggregation: 'sum', name: 'total' },
  { aggregation: 'avg', name: 'average' },
  { aggregation: 'count', name: 'count' },
  { aggregation: 'distinctCount', name: 'uniqueCount' },
  { aggregation: 'median', name: 'middleValue' },
  { aggregation: 'min', name: 'smallest' },
  { aggregation: 'max', name: 'largest' },
];

/**
 * The aggregations of dates: Max is the latest date, Min the earliest, Distinct Count the number of
 * days.
 */
const DATE_HOW: readonly HowChoice[] = [
  { aggregation: 'max', name: 'latest' },
  { aggregation: 'min', name: 'earliest' },
  { aggregation: 'distinctCount', name: 'numberOfDays' },
];

/**
 * Returns the "How should we add it up?" choices of a field, in the wizard's order: numbers get
 * Total, Average, Count, Unique count, Middle value, Smallest, Largest; dates Latest, Earliest,
 * Number of days; text Count and Unique count. Only aggregations the field allows are listed.
 *
 * @param {FieldDescriptor} [field] The field.
 * @returns {HowChoice[]}
 */
export function howChoices(field: FieldDescriptor | undefined): HowChoice[] {
  const allowed = aggregationsFor(field);
  const list = field?.kind === 'date' ? DATE_HOW : NUMBER_HOW;

  return list.filter(choice => allowed.includes(choice.aggregation));
}

/**
 * The "Show it as" choices: the number itself (`null`) and the three shares.
 */
export const SHOW_IT_TYPES: readonly (ShowItType | null)[] = [
  null, 'percentOfGrandTotal', 'percentOfColumnTotal', 'percentOfRowTotal',
];

/**
 * The shares the wizard offers.
 */
export const SHARE_TYPES: readonly ShowItType[] = ['percentOfGrandTotal', 'percentOfColumnTotal', 'percentOfRowTotal'];

/**
 * Tells whether a number can be shown as a share. Not for the Latest or Earliest date (Max or Min of
 * a date field): a share of a date says nothing. Number of days, and Smallest or Largest of a number,
 * keep their shares.
 *
 * @param {FieldDescriptor} [field] The field of the number.
 * @param {Aggregation} aggregation Its aggregation.
 * @returns {boolean}
 */
export function canShare(field: FieldDescriptor | undefined, aggregation: Aggregation): boolean {
  return !(field?.kind === 'date' && (aggregation === 'max' || aggregation === 'min'));
}

/**
 * Returns the "Show it as" choices of one number: every choice, or only the number itself when it
 * cannot be shown as a share (`canShare`).
 *
 * @param {FieldDescriptor} [field] The field of the number.
 * @param {Aggregation} aggregation Its aggregation.
 * @returns {Array<string|null>}
 */
export function showItChoices(field: FieldDescriptor | undefined, aggregation: Aggregation): (ShowItType | null)[] {
  return canShare(field, aggregation) ? [...SHOW_IT_TYPES] : [null];
}

type TextWords<K extends string> = { readonly [P in K]: string };

/**
 * Every user-visible string of the wizard. Plain strings are read from the dictionary on each access.
 */
export interface WizardWords extends TextWords<keyof typeof TEXT_KEYS> {
  /**
   * The everyday name of a "How" choice: "Total", "Middle value", "Latest".
   */
  howName(name: HowName): string;
  /**
   * The name of a "Show it as" choice: "The number", "Share of the total".
   */
  showItName(type: ShowItType | null): string;
  /**
   * A share in the headers of the small preview: "share of the total".
   */
  share(type: ShowItType): string;
  /**
   * A date unit toggle: "Year", "Quarter", "Month", "Day".
   */
  dateUnit(unit: DateUnit): string;
  /**
   * The short name of a step: "Down the side".
   */
  stepName(step: StepScreen): string;
  /**
   * The question of a step (step 4: its title).
   */
  stepQuestion(step: StepScreen): string;
  /**
   * The pivot term of a step ("Rows"), or `''` for none.
   */
  stepTerm(step: StepScreen): string;
  /**
   * The progress line of a counted step: "Step 1 of 3 · Down the side".
   */
  stepProgress(step: number, count: number, name: string): string;
  /**
   * The progress line of the optional step: "Optional · Customize your pivot table".
   */
  stepOptional(name: string): string;
  /**
   * The name of a finished step's dot: "Numbers, done".
   */
  stepDone(name: string): string;
  /**
   * The name of the group under More fields: "Down the side – More fields".
   */
  moreFieldsOf(name: string): string;
  /**
   * The heading of a further level: "Then split by: Country".
   */
  thenByField(field: string): string;
  /**
   * The accessible name of a Remove button: "Remove Country".
   */
  removeNamed(name: string): string;
  /**
   * The accessible name of a checklist's search box: "Search values: Region".
   */
  searchIn(field: string): string;
  /**
   * A condition filter as a sentence: "Revenue: greater than 1,000".
   */
  condition(field: string, condition: string): string;
  /**
   * A value header whose word joins with "of": "Unique count of Product".
   */
  valueOf(how: string, field: string): string;
  /**
   * A value header whose word stands before the field: "Total Revenue".
   */
  valueDirect(how: string, field: string): string;
  /**
   * A value header with its share: "Total Revenue (share of the total)".
   */
  valueShownAs(value: string, share: string): string;
}

/**
 * Builds the words of the wizard over `translate`. Nothing is cached: every string is read from the
 * dictionary when it is used.
 *
 * @param {Function} translate Returns the phrase of a dictionary key in the current language.
 * @returns {WizardWords}
 */
export function createWizardWords(translate: Translate): WizardWords {
  const functions: Omit<WizardWords, keyof typeof TEXT_KEYS> = {
    howName: name => translate(HOW_KEYS[name]),
    showItName: type => translate(type === null ? C.PIVOT_WIZARD_SHOW_NUMBER : SHOW_KEYS[type]),
    share: type => translate(SHARE_KEYS[type]),
    dateUnit: unit => translate(DATE_UNIT_KEYS[unit]),
    stepName: step => translate(STEP_NAME_KEYS[step]),
    stepQuestion: step => translate(STEP_QUESTION_KEYS[step]),
    stepTerm: (step) => {
      const key = STEP_TERM_KEYS[step];

      return key === null ? '' : translate(key);
    },
    stepProgress: (step, count, name) => translate(C.PIVOT_WIZARD_STEP_PROGRESS, { step, count, name }),
    stepOptional: name => translate(C.PIVOT_WIZARD_STEP_OPTIONAL, { name }),
    stepDone: name => translate(C.PIVOT_WIZARD_STEP_DONE, { name }),
    moreFieldsOf: name => translate(C.PIVOT_WIZARD_MORE_FIELDS_OF, { name }),
    thenByField: field => translate(C.PIVOT_WIZARD_THEN_BY_FIELD, { field }),
    removeNamed: name => translate(C.PIVOT_REMOVE_PILL, { name }),
    searchIn: field => translate(C.PIVOT_WIZARD_SEARCH_VALUES_IN, { field }),
    condition: (field, condition) => translate(C.PIVOT_WIZARD_CONDITION, { field, condition }),
    valueOf: (how, field) => translate(C.PIVOT_WIZARD_VALUE_OF, { how, field }),
    valueDirect: (how, field) => translate(C.PIVOT_WIZARD_VALUE_DIRECT, { how, field }),
    valueShownAs: (value, share) => translate(C.PIVOT_WIZARD_VALUE_SHOWN_AS, { value, share }),
  };

  (Object.keys(TEXT_KEYS) as (keyof typeof TEXT_KEYS)[]).forEach((name) => {
    Object.defineProperty(functions, name, { enumerable: true, get: () => translate(TEXT_KEYS[name]) });
  });

  return functions as WizardWords;
}
