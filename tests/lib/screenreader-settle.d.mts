import type { TranscriptSetupSpeech } from './screenreader-transcript.mjs';

export interface SettlingReader {
  beforeSetup?(): Promise<void>;
  listen?(): Promise<string>;
}

export declare const SETUP_LISTENS: number;
export declare function settleSetup(options: {
  reader: SettlingReader;
  setup: (() => Promise<void>) | null;
  mark: () => Promise<void>;
  moved: () => Promise<boolean>;
  now?: () => number;
}): Promise<TranscriptSetupSpeech | undefined>;
