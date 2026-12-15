import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETUP_LISTENS, settleSetup } from '../screenreader-settle.mjs';
import { compareWithGolden, goldenFromTranscript, renderTranscriptLog } from '../screenreader-transcript.mjs';
import { ENTRY_BUDGET_MS, STEP_BUDGET_MS, scenarioBudgetMs } from '../screenreader-scenario.mjs';

/**
 * A reader that keeps a last phrase, as VoiceOver does, on a clock the test moves. `speakAt` queues what
 * the reader will say and when; a listen takes one silence window of `WINDOW_MS`, or ends one window after
 * the phrase it heard; a capture marks its boundary first, as the runner's does, and a key that arrives
 * while an announcement is pending is not read.
 *
 * @returns {object} The reader, its clock and the log of what was called.
 */
function fakeReader() {
  const WINDOW_MS = 1_250;
  const state = { time: 0, last: 'In table', pending: [], calls: [] };
  const advance = (until) => {
    state.time = until;
    state.pending.filter(entry => entry.at <= state.time).forEach((entry) => {
      state.last = entry.phrase;
    });
    state.pending = state.pending.filter(entry => entry.at > state.time);
  };
  const listenOnce = () => {
    const due = state.pending.filter(entry => entry.at <= state.time + WINDOW_MS).at(-1);

    advance(due ? due.at + WINDOW_MS : state.time + WINDOW_MS);

    return state.last === 'Step boundary' ? '' : state.last;
  };
  const boundary = () => {
    state.pending = [];
    state.last = 'Step boundary';
  };

  return {
    state,
    speakAt(delay, phrase) {
      state.pending.push({ at: state.time + delay, phrase });
    },
    now: () => state.time,
    reader: {
      async beforeSetup() {
        state.calls.push('beforeSetup');
        boundary();
      },
      async listen() {
        state.calls.push('listen');

        return listenOnce();
      },
      async capture(action) {
        const silenced = state.pending.length > 0;

        state.calls.push('capture');
        boundary();
        await action();

        if (silenced) {
          state.pending = [];
        }

        return listenOnce();
      },
    },
  };
}

const probes = (changed) => {
  const calls = [];

  return {
    calls,
    mark: async() => {
      calls.push('mark');
    },
    moved: async() => {
      calls.push('moved');

      return changed;
    },
  };
};

test('the runner listens the two silence windows a step gets', () => {
  assert.equal(SETUP_LISTENS, 2, 'a step is its capture and one more listen after an empty one; the setup gets the same');
});

test('an announcement that arrives late is waited for, and the first step then reads its own key', async() => {
  const { reader, speakAt, state, now } = fakeReader();
  const page = probes(true);
  const setupSpeech = await settleSetup({
    reader,
    setup: async() => {
      state.calls.push('setup');
      speakAt(2_000, 'A1, column A, row 1');
    },
    ...page,
    now,
  });

  assert.deepEqual(setupSpeech, { spoken: 'A1, column A, row 1', durationMs: 3_250, settled: true },
    'the first window is silent, the second hears the announcement and ends a silence window after it');
  assert.deepEqual(state.calls, ['beforeSetup', 'setup', 'listen', 'listen'], 'the boundary is marked before the setup, never between the setup and its announcement');
  assert.deepEqual(page.calls, ['mark', 'moved']);

  const first = await reader.capture(async() => speakAt(300, 'Before the grid, button'));

  assert.equal(first, 'Before the grid, button', 'the first step captures its own announcement and nothing of the setup');
});

test('without the wait the same key is pressed under a pending announcement and is not read', async() => {
  const { reader, speakAt } = fakeReader();

  speakAt(2_000, 'A1, column A, row 1');

  const first = await reader.capture(async() => speakAt(300, 'Before the grid, button'));

  assert.equal(first, '', 'the trap the wait exists for: the fake reader drops a key that interrupts a pending announcement');
});

test('a reader that announces nothing is listened to for a bounded time, and the fact is recorded', async() => {
  const { reader, state, now } = fakeReader();
  const setupSpeech = await settleSetup({ reader, setup: async() => {}, ...probes(true), now });

  assert.deepEqual(setupSpeech, { spoken: '', durationMs: 2_500, settled: false });
  assert.deepEqual(state.calls, ['beforeSetup', 'listen', 'listen'], `${SETUP_LISTENS} listens, then the run goes on`);
});

test('an announcement in the first window ends the wait there', async() => {
  const { reader, speakAt, state, now } = fakeReader();
  const setupSpeech = await settleSetup({ reader, setup: async() => speakAt(400, 'A1'), ...probes(true), now });

  assert.deepEqual(setupSpeech, { spoken: 'A1', durationMs: 1_650, settled: true });
  assert.deepEqual(state.calls, ['beforeSetup', 'listen']);
});

test('a setup that moves neither the focus nor the selection is not waited for', async() => {
  const { reader, state, now } = fakeReader();
  const page = probes(false);
  const setupSpeech = await settleSetup({ reader, setup: async() => state.calls.push('setup'), ...page, now });

  assert.equal(setupSpeech, undefined);
  assert.deepEqual(state.calls, ['beforeSetup', 'setup'], 'no listen');
  assert.equal(now(), 0, 'and no time');
});

test('a scenario without a setup touches neither the reader nor the page', async() => {
  const { reader, state, now } = fakeReader();
  const page = probes(true);

  assert.equal(await settleSetup({ reader, setup: null, ...page, now }), undefined);
  assert.deepEqual(state.calls, []);
  assert.deepEqual(page.calls, []);
});

test('a reader that cannot listen outside a step runs the setup and records nothing', async() => {
  const calls = [];
  const setupSpeech = await settleSetup({ reader: {}, setup: async() => calls.push('setup'), ...probes(true) });

  assert.equal(setupSpeech, undefined);
  assert.deepEqual(calls, ['setup']);
});

test('the setup speech stays out of the golden, the golden comparison and the steps of the log', () => {
  const step = { id: 'tab-in', action: { press: 'Tab' }, spoken: 'Before the grid, button', normalized: 'before the grid button', tokens: { passed: true, groups: [] }, durationMs: 4_000 };
  const transcript = {
    schema: 1,
    scenario: 'tab-entry',
    project: 'vo-chromium',
    environment: { screenReader: 'VoiceOver', browser: 'chromium', platform: 'darwin' },
    startedAt: '2026-01-01T00:00:00.000Z',
    durationMs: 9_000,
    mode: 'report',
    attempt: 0,
    steps: [step],
    unsupported: [],
    golden: { status: 'match', differences: [] },
    setupSpeech: { spoken: 'A1, column A, row 1', durationMs: 3_250, settled: true },
  };
  const golden = goldenFromTranscript(transcript);

  assert.deepEqual(golden.steps, { 'tab-in': 'before the grid button' });
  assert.equal(JSON.stringify(golden).includes('A1'), false, 'no key of the golden holds the setup speech');
  assert.deepEqual(compareWithGolden(golden, transcript.steps), { status: 'match', differences: [] });

  const log = renderTranscriptLog(transcript);

  assert.match(log, /^# after the setup \(3250 ms\): "A1, column A, row 1"$/m, 'a header line, not a step');
  assert.match(log, /\[tab-in\] press Tab \(4000 ms\)\n {2}spoken: "Before the grid, button"/);
  assert.match(renderTranscriptLog({ ...transcript, setupSpeech: { spoken: '', durationMs: 2_500, settled: false } }),
    /^# after the setup \(2500 ms\): no announcement$/m);
  assert.doesNotMatch(renderTranscriptLog({ ...transcript, setupSpeech: undefined }), /after the setup/);
});

test('a scenario with a setup budgets one more step for the wait', () => {
  const steps = [{}, {}, {}];

  assert.equal(scenarioBudgetMs({ steps }), ENTRY_BUDGET_MS + (3 * STEP_BUDGET_MS));
  assert.equal(scenarioBudgetMs({ steps, setup: [] }), ENTRY_BUDGET_MS + (3 * STEP_BUDGET_MS));
  assert.equal(scenarioBudgetMs({ steps, setup: [{ selectCell: [0, 0] }] }), ENTRY_BUDGET_MS + (4 * STEP_BUDGET_MS));
});
