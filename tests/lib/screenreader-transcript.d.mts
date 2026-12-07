import type { ScenarioAction, ScenarioTraversal } from './screenreader-scenario.mjs';

export type TokenSeverity = 'critical' | 'serious' | 'moderate' | 'minor';
export interface TokenGroupMatch { synonyms: string[]; matched: string | null; severity: TokenSeverity }
export interface TokenVerdict { passed: boolean; groups: TokenGroupMatch[] }
export interface GoldenDifference { id: string; expected: string | null; actual: string | null }
export interface GoldenVerdict { status: 'missing' | 'match' | 'differs' | 'recorded' | 'incomplete'; differences: GoldenDifference[] }
/**
 * Where a run stopped when it threw: the id of the step being run, or `setup` when it stopped before
 * the first step (the page load, the reader's entry, the setup actions or the mode pin), and the
 * error's message.
 */
export interface TranscriptIncomplete { step: string; error: string }

export interface TranscriptStep {
  id: string;
  action: ScenarioAction;
  spoken: string;
  normalized: string;
  tokens: TokenVerdict;
  durationMs: number;
  /**
   * What the reader said while it prepared the primitive (NVDA's switch between focus and browse mode),
   * outside the step's capture; absent when it said nothing.
   */
  preparing?: string[];
  /**
   * What a `call` step's function returned (a JSON value: the page state a fixture's probe reads);
   * absent when it returned nothing, and on every other step.
   */
  returned?: unknown;
}

/**
 * A step the lane did not run, because the step declares it `unsupported` there: a gap the report lists.
 */
export interface TranscriptUnsupportedStep {
  id: string;
  action: ScenarioAction;
  reason: string;
}

export interface TraversalVerdict {
  passed: boolean;
  steps: string[];
  items: { item: string; count: number; firstStep: string | null }[];
  outOfOrder: string[];
}

/**
 * What the reader said between the setup and the first step, when the setup moved the focus or the
 * selection and the runner waited for the announcement (`settleSetup()` of `screenreader-settle.mjs`):
 * the text, how long the runner listened, and whether an announcement came (`false`: the reader stayed
 * silent for the listens it gets, and the run went on). No golden, token group or traversal reads it.
 */
export interface TranscriptSetupSpeech { spoken: string; durationMs: number; settled: boolean }

export interface TranscriptEnvironment {
  screenReader: string;
  browser: string;
  platform: string;
}

export interface Transcript {
  schema: number;
  scenario: string;
  surface: string;
  /**
   * The catalog page the scenario opened, or its fixture file when it opened none.
   */
  page: string;
  criteria: string[];
  project: string;
  lane: string;
  mode: string;
  attempt: number;
  environment: TranscriptEnvironment;
  startedAt: string;
  durationMs: number;
  steps: TranscriptStep[];
  unsupported: TranscriptUnsupportedStep[];
  traversal?: TraversalVerdict;
  golden: GoldenVerdict;
  incomplete?: TranscriptIncomplete;
  /**
   * Absent without a setup, when the setup moved neither the focus nor the selection, and on a lane
   * that does not wait (NVDA).
   */
  setupSpeech?: TranscriptSetupSpeech;
}

export interface Golden {
  schema: number;
  scenario: string;
  project: string;
  recorded: TranscriptEnvironment & { at: string };
  steps: Record<string, string>;
}

export const TRANSCRIPT_SCHEMA: number;
export const GOLDEN_SCHEMA: number;
export const SCREENREADER_MODES: readonly string[];
export const SCREENREADER_MODE: 'report' | 'gate';
export const TOKEN_SEVERITIES: readonly TokenSeverity[];
export const DEFAULT_TOKEN_SEVERITY: TokenSeverity;
export const CHATTER: readonly string[];
export function normalizeAnnouncement(text: unknown): string;
export function matchTokenGroups(normalized: string, groups: string[][], severities?: Record<string, string>): TokenVerdict;
export function matchTraversal(steps: Pick<TranscriptStep, 'id' | 'normalized'>[], traversal: ScenarioTraversal): TraversalVerdict;
export function goldenFromTranscript(transcript: Transcript): Golden;
export function compareWithGolden(golden: Golden | null, steps: Pick<TranscriptStep, 'id' | 'normalized'>[]): GoldenVerdict;
export function transcriptCounts(transcript: Transcript): {
  steps: number; tokenFailures: number; unsupported: number; traversalFailed: boolean; goldenStatus: string; goldenDifferences: number; durationMs: number;
};
export function renderTranscriptLog(transcript: Transcript): string;
export function describeAction(action: ScenarioAction): string;
