/**
 * The wait between a scenario's setup and its first step: the part of `screenreader/screenreader.spec.ts`
 * that decides when the reader has announced what the setup did, and needs no screen reader to prove.
 *
 * A setup that moves the focus by script (`selectCell`, `focus`) makes the reader announce the element the
 * focus landed on, seconds later. A key pressed while that announcement is pending is not read: VoiceOver
 * said nothing for a Tab pressed half a second after a setup's `selectCell`, its cursor stayed on the cell,
 * and the first step of the scenario was silent. So the setup is a captured step of its own, which no
 * golden and no token group reads: the reader listens, with the capture a step uses, until it has spoken
 * and gone quiet, and only then does the runner mark the first step's boundary.
 *
 * No I/O in here: the spec gives the page probes and the reader.
 */

/**
 * How many silence windows the runner listens for the setup's announcement: the two a step gets, its
 * capture and the listen that follows an empty one. A setup the reader says nothing about costs what a
 * silent step costs, and the run goes on.
 */
export const SETUP_LISTENS = 2;

/**
 * Runs a scenario's setup and waits until the reader has announced its result.
 *
 * The order is the rule. The reader prepares (`beforeSetup`, VoiceOver's step boundary, so the announcement
 * is a change of its last phrase), the page state is marked, the setup runs, and the page says whether the
 * focused element or the selection changed. When one did, the reader listens (`listen`: one capture with no
 * action, which returns once the reader spoke and stayed quiet for its silence window, or an empty string
 * after a silent window) until it hears something, `SETUP_LISTENS` times at most. Nothing here fails a run:
 * a reader that stays silent is recorded (`settled: false`) and the first step starts.
 *
 * No wait, and no record, without a setup, for a setup that moved neither the focus nor the selection,
 * and on a reader that cannot listen outside a step (`listen` absent).
 *
 * @param {object} options The setup and its probes.
 * @param {{beforeSetup?: () => Promise<void>, listen?: () => Promise<string>}} options.reader The reader.
 * @param {(() => Promise<void>)|null} options.setup Runs the setup actions; `null` for a scenario without one.
 * @param {() => Promise<void>} options.mark Records the page's focused element and selection.
 * @param {() => Promise<boolean>} options.moved Whether either changed since `mark`.
 * @param {() => number} [options.now] The clock, in milliseconds.
 * @returns {Promise<{spoken: string, durationMs: number, settled: boolean}|undefined>} What the reader said
 * after the setup, how long the runner listened, and whether an announcement came; `undefined` when the
 * runner did not wait.
 */
export async function settleSetup({ reader, setup, mark, moved, now = Date.now }) {
  if (setup === null) {
    return undefined;
  }

  await reader.beforeSetup?.();
  await mark();
  await setup();

  if (!(await moved()) || typeof reader.listen !== 'function') {
    return undefined;
  }

  const started = now();
  let spoken = '';

  for (let listened = 0; listened < SETUP_LISTENS && spoken === ''; listened += 1) {
    spoken = String((await reader.listen()) ?? '').trim();
  }

  return { spoken, durationMs: now() - started, settled: spoken !== '' };
}
