import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import type { CDPSession, Page, TestInfo } from '@playwright/test';

/**
 * Probe diagnostics for the reader runner, not for merge: what the page and the screen reader did from
 * the page load to the end of a scenario's second step, written to
 * `test-results/screenreader/diagnostics/<project>--<scenario>.json`, inside the directory the lane
 * uploads as its transcripts artifact.
 *
 * Three sources, on one clock (milliseconds since the epoch, `wall`):
 *
 * - **The page's event log**, installed by an init script before any page script: every `focusin` and
 *   `focusout`, every `keydown` and `keyup` the window sees in the capture phase, the window's `focus`
 *   and `blur`, every `mousedown`, every change of `tabindex`, `data-ht-focus-source` and
 *   `aria-activedescendant`, and the grid's `afterSelection`, `afterDeselect`, `afterListen` and
 *   `afterUnlisten` hooks once the grid is built.
 * - **The runner's markers**, written into that log through `page.evaluate()` with the page's state (the
 *   active element through shadow roots, the selection, the grid roots and focus catchers with their
 *   `tabindex` and focus source), plus what only the runner can read: the accessibility node Chromium
 *   marks focused (CDP) and the reader's state.
 * - **The reader's samples** (VoiceOver only), read on a short interval for the whole window: its last
 *   phrase, the text under its cursor, the text under the keyboard cursor and both cursors' bounds, kept
 *   when one of them changed. This is the only record of what VoiceOver said while the reader entered
 *   the page and the setup ran, which no capture listens to.
 *
 * Everything here reads. Nothing focuses, presses a key, moves a cursor or speaks, and a read that fails
 * is recorded as a problem and never fails the scenario. `HOT_SR_DIAG=0` turns all of it off,
 * `HOT_SR_DIAG_CDP=0` the accessibility tree read and `HOT_SR_DIAG_SAMPLER=0` the sampler.
 *
 * **Arms.** The first run with all of this on read the step it was built to explain, so one of the
 * sources masks the effect. A scenario's id picks its arm (`armOf()`), and the file names it:
 *
 * - `P`, the page log alone (`license-bar`, `license-missing-features`, `sheets-bar`): the init script,
 *   and one `page.evaluate()` that reads the log once the scenario is over. The markers are timestamps
 *   kept in Node. No CDP session, no `osascript`, no other call into the page. The page hooks the grid
 *   by itself, on the first event it logs after the grid is built.
 * - `S`, the page log and the reader's sampler (`probe-v1-*`): as `P`, plus the sampler through the
 *   second step and a copy of Guidepup's in-memory logs at each marker. No CDP session.
 * - `C`, the page log and CDP (`probe-v3-*`): as `P`, plus the focused accessibility node at the markers
 *   of the first two steps. No `osascript`.
 * - `F`, everything (`probe-v2-*` and every other scenario), as the first run had it.
 *
 * In `P`, `S` and `C` the page log runs through every step. `runnerCalls` lists every call the
 * diagnostics made (`addInitScript`, `evaluate`, `cdp`, `osascript`, `readerLogs`) with its time, which
 * is how an arm proves what it did not do.
 */
const DIAGNOSTICS_DIR = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), 'test-results/screenreader/diagnostics');
const DIAGNOSTICS_SCHEMA = 1;
const ENABLED = process.env.HOT_SR_DIAG !== '0';
const CDP_ENABLED = process.env.HOT_SR_DIAG_CDP !== '0';
const SAMPLER_ENABLED = process.env.HOT_SR_DIAG_SAMPLER !== '0';
/**
 * How many steps the log covers: the markers and the page log stop after the capture of this step.
 */
const STEPS_COVERED = 2;
/**
 * The pause between two reader samples. A sample is one `osascript` process, so the interval bounds the
 * load the sampler adds, it is not a wait any step depends on.
 */
const SAMPLE_INTERVAL_MS = 150;
const OSASCRIPT_TIMEOUT_MS = 5_000;
const MAX_PROBLEMS = 60;
const FIELD_SEPARATOR = '\u001e';

/**
 * What a reader can say about itself without acting: `sample` is the cheap read the sampler repeats,
 * `marker` adds what is read once per marker.
 */
export type ReaderProbe = (kind: 'sample' | 'marker' | 'logs') => Promise<Record<string, unknown>>;

/**
 * The diagnostics of one scenario run.
 */
export interface Diagnostics {
  /**
   * Hooks the grid's selection and listening hooks into the page log, once the grid is built.
   */
  attachGrid(): Promise<void>;
  /**
   * Writes a marker into the page log with the page's state, and reads the focused accessibility node
   * and the reader's state beside it.
   */
  mark(label: string): Promise<void>;
  /**
   * The marker before a step's action. Nothing once the covered steps are done.
   */
  beforeStep(id: string): Promise<void>;
  /**
   * The marker after a step's capture. After the last covered step the page log stops and is read.
   */
  afterStep(id: string): Promise<void>;
  /**
   * Stops the sampler and writes the file.
   */
  finish(extra: Record<string, unknown>): Promise<void>;
}

type PageDump = { timeOrigin: number; url: string; dropped: number; events: Array<Record<string, unknown>> };
type PageMark = { t: number; wall: number } | null;
type DiagWindow = Window & {
  srDiag?: {
    mark(label: string): { t: number; wall: number };
    attachGrid(): number;
    stop(): void;
    dump(): PageDump;
  };
};

/**
 * The page side, run by `addInitScript` in every document before its own scripts.
 */
function installPageLog(): void {
  const MAX_EVENTS = 6000;
  const WATCHED_ATTRIBUTES = ['tabindex', 'data-ht-focus-source', 'aria-activedescendant'];
  const events: Array<Record<string, unknown>> = [];
  const pendingKeys: Array<{ entry: Record<string, unknown>; event: Event }> = [];
  let stopped = false;
  let dropped = 0;

  const describe = (node: unknown): string | null => {
    if (node === null || node === undefined) {
      return null;
    }
    if (node === window) {
      return 'window';
    }
    if (node === document) {
      return 'document';
    }
    if (!(node instanceof Element)) {
      return String((node as Node).nodeName ?? node);
    }

    const classes = typeof node.className === 'string' ? node.className.trim().split(/\s+/).filter(Boolean).slice(0, 4).join('.') : '';
    const attributes = ['role', 'tabindex', 'data-ht-focus-source', 'aria-activedescendant', 'aria-hidden']
      .filter(name => node.hasAttribute(name))
      .map(name => `[${name}=${node.getAttribute(name)}]`)
      .join('');
    const label = node.getAttribute('aria-label') ?? (node.textContent ?? '').slice(0, 300);
    const text = label.replace(/\s+/g, ' ').trim().slice(0, 30);
    const shadow = node.getRootNode() instanceof ShadowRoot ? '(shadow)' : '';

    return `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ''}${classes ? `.${classes}` : ''}${attributes}${shadow}${text ? ` "${text}"` : ''}`;
  };
  const deepActive = (): Element | null => {
    let active = document.activeElement;

    while (active?.shadowRoot?.activeElement) {
      active = active.shadowRoot.activeElement;
    }

    return active;
  };
  const settleKeys = () => {
    pendingKeys.splice(0).forEach(({ entry, event }) => {
      entry.defaultPrevented = event.defaultPrevented;
    });
  };
  const hooked = new Set<unknown>();
  const hookGrids = () => {
    instances().forEach((hot) => {
      if (hooked.has(hot)) {
        return;
      }

      hooked.add(hot);

      const addHook = hot.addHook as unknown as (name: string, callback: (...args: unknown[]) => void) => void;

      ['afterSelection', 'afterDeselect', 'afterListen', 'afterUnlisten'].forEach((name) => {
        addHook.call(hot, name, (...args: unknown[]) => {
          push({
            type: `hook-${name}`,
            args: args.filter(arg => typeof arg === 'number').slice(0, 4),
            active: describe(deepActive()),
          });
        });
      });
    });

    return hooked.size;
  };
  const push = (entry: Record<string, unknown>): number => {
    const t = performance.now();

    settleKeys();

    if (hooked.size === 0) {
      try {
        hookGrids();
      } catch {
        hooked.clear();
      }
    }

    if (stopped) {
      return t;
    }
    if (events.length >= MAX_EVENTS) {
      dropped += 1;

      return t;
    }

    entry.t = t;
    events.push(entry);

    return t;
  };
  const instances = (): Array<Record<string, (...args: never[]) => unknown>> => {
    const found = [...document.querySelectorAll('.ht-root-wrapper')]
      .map(wrapper => (wrapper as unknown as { __hotInstance?: unknown }).__hotInstance)
      .filter(Boolean);
    const global = (window as unknown as { hot?: unknown }).hot;

    if (global && !found.includes(global)) {
      found.push(global);
    }

    return found as Array<Record<string, (...args: never[]) => unknown>>;
  };
  const state = () => {
    const safe = (read: () => unknown) => {
      try {
        return read();
      } catch (error) {
        return `!${String(error)}`;
      }
    };

    return {
      active: describe(deepActive()),
      hasFocus: document.hasFocus(),
      visibility: document.visibilityState,
      roots: [...document.querySelectorAll('[role="treegrid"], [role="grid"], .htFocusCatcher')].slice(0, 16).map(describe),
      hot: instances().map(hot => ({
        selected: safe(() => hot.getSelected()),
        listening: safe(() => hot.isListening()),
      })),
    };
  };
  const target = (event: Event) => describe(event.composedPath()[0] ?? event.target);

  ['focusin', 'focusout'].forEach((type) => {
    window.addEventListener(type, (event) => {
      push({
        type,
        target: target(event),
        related: describe((event as FocusEvent).relatedTarget),
        hasFocus: document.hasFocus(),
        active: describe(deepActive()),
      });
    }, true);
  });
  ['keydown', 'keyup'].forEach((type) => {
    window.addEventListener(type, (event) => {
      const key = event as KeyboardEvent;
      const entry: Record<string, unknown> = {
        type,
        key: key.key,
        code: key.code,
        shift: key.shiftKey,
        target: target(event),
        active: describe(deepActive()),
        trusted: event.isTrusted,
        defaultPrevented: null,
        reachedWindowBubble: false,
      };

      push(entry);
      pendingKeys.push({ entry, event });
    }, true);
    window.addEventListener(type, (event) => {
      const pending = pendingKeys.find(item => item.event === event);

      if (pending) {
        pending.entry.reachedWindowBubble = true;
        pending.entry.defaultPreventedAtBubble = event.defaultPrevented;
      }
    });
  });
  ['focus', 'blur'].forEach((type) => {
    window.addEventListener(type, (event) => {
      if (event.target === window) {
        push({ type: `window-${type}`, hasFocus: document.hasFocus(), active: describe(deepActive()) });
      }
    }, true);
  });
  window.addEventListener('mousedown', (event) => {
    push({ type: 'mousedown', target: target(event), trusted: event.isTrusted });
  }, true);
  document.addEventListener('visibilitychange', () => {
    push({ type: 'visibilitychange', visibility: document.visibilityState, hasFocus: document.hasFocus() });
  });
  new MutationObserver((records) => {
    records.forEach((record) => {
      const element = record.target as Element;

      push({
        type: 'attribute',
        name: record.attributeName,
        target: describe(element),
        old: record.oldValue,
        value: record.attributeName ? element.getAttribute(record.attributeName) : null,
        active: describe(deepActive()),
      });
    });
  }).observe(document, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: WATCHED_ATTRIBUTES });

  (window as DiagWindow).srDiag = {
    mark(label) {
      const t = push({ type: 'marker', label, state: state() });

      return { t, wall: performance.timeOrigin + t };
    },
    attachGrid() {
      return hookGrids();
    },
    stop() {
      settleKeys();
      stopped = true;
    },
    dump() {
      settleKeys();

      return { timeOrigin: performance.timeOrigin, url: location.href, dropped, events };
    },
  };
}

/**
 * Runs AppleScript through `osascript` (the script on stdin) and returns what it printed.
 *
 * @param script The script.
 * @returns The output, without the trailing newline.
 */
function runAppleScript(script: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile('/usr/bin/osascript', [], { timeout: OSASCRIPT_TIMEOUT_MS }, (error, stdout) => {
      if (error) {
        reject(error);

        return;
      }

      resolve(String(stdout).replace(/\n$/, ''));
    });

    child.stdin?.end(script);
  });
}

/**
 * One AppleScript that reads several values, each compiled and run on its own (`run script`), so a term
 * one macOS does not know costs that value alone, as `!<error>`. The values are read-only properties.
 *
 * @param sources The value's name, and the AppleScript that returns it.
 * @returns The values by name.
 */
async function readAppleScriptValues(sources: Record<string, string>): Promise<Record<string, string>> {
  const names = Object.keys(sources);
  const quoted = names.map(name => `"${sources[name].replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '" & linefeed & "')}"`);
  const script = [
    'on readValue(source)',
    'try',
    'set found to run script source',
    'set AppleScript\'s text item delimiters to ","',
    'return found as text',
    'on error message',
    'return "!" & message',
    'end try',
    'end readValue',
    `set separator to character id ${FIELD_SEPARATOR.charCodeAt(0)}`,
    `return ${quoted.map(source => `readValue(${source})`).join(' & separator & ')}`,
  ].join('\n');
  const values = (await runAppleScript(script)).split(FIELD_SEPARATOR);

  return Object.fromEntries(names.map((name, index) => [name, values[index] ?? '!no value']));
}

/**
 * The first two are the reads Guidepup's own capture polls after every action (`content of last phrase`,
 * `text under cursor of vo cursor`, each in a transaction), so the lane makes them hundreds of times a
 * run already. The other three are read-only properties of VoiceOver's dictionary the lane has not read
 * before: the keyboard cursor's text, and where both cursors are on screen.
 */
const VOICEOVER_VALUES = {
  lastPhrase: 'tell application "VoiceOver"\nwith transaction\nreturn content of last phrase\nend transaction\nend tell',
  voCursorText: 'tell application "VoiceOver"\nwith transaction\nreturn text under cursor of vo cursor\nend transaction\nend tell',
  keyboardCursorText: 'tell application "VoiceOver" to return text under cursor of keyboard cursor',
  voCursorBounds: 'tell application "VoiceOver" to return bounds of vo cursor',
  keyboardCursorBounds: 'tell application "VoiceOver" to return bounds of keyboard cursor',
};
/**
 * What macOS itself reports as focused: the frontmost application and its `AXFocusedUIElement`, which is
 * what VoiceOver's keyboard cursor follows. Attribute reads through System Events, nothing performed.
 */
const SYSTEM_VALUES = {
  systemFocus: [
    'tell application "System Events"',
    'set frontProcess to first application process whose frontmost is true',
    'set found to name of frontProcess',
    'try',
    'set focused to value of attribute "AXFocusedUIElement" of frontProcess',
    'repeat with attributeName in {"AXRole", "AXSubrole", "AXRoleDescription", "AXTitle", "AXDescription", "AXValue"}',
    'try',
    'set found to found & " | " & attributeName & "=" & ((value of attribute attributeName of focused) as text)',
    'on error',
    'set found to found & " | " & attributeName & "=?"',
    'end try',
    'end repeat',
    'on error message',
    'set found to found & " | focused!" & message',
    'end try',
    'return found',
    'end tell',
  ].join('\n'),
};

/**
 * VoiceOver's state for the sampler: its last phrase, the text under its cursor and under the keyboard
 * cursor, and both cursors' bounds. One `osascript` process.
 *
 * @returns The values, `!<error>` for one that could not be read.
 */
export function voiceOverSample(): Promise<Record<string, string>> {
  return readAppleScriptValues(VOICEOVER_VALUES);
}

/**
 * VoiceOver's state for a marker: the sample, plus the frontmost application and its focused
 * accessibility element. One `osascript` process.
 *
 * @returns The values, `!<error>` for one that could not be read.
 */
export function voiceOverMarker(): Promise<Record<string, string>> {
  return readAppleScriptValues({ ...VOICEOVER_VALUES, ...SYSTEM_VALUES });
}

/**
 * The accessibility nodes Chromium marks focused, through CDP.
 *
 * @param session The CDP session of the page.
 * @returns Each focused node's role and name.
 */
async function focusedAxNodes(session: CDPSession): Promise<Array<Record<string, unknown>>> {
  const { nodes } = await session.send('Accessibility.getFullAXTree');

  return nodes
    .filter(node => node.properties?.some(property => property.name === 'focused' && property.value?.value === true))
    .map(node => ({
      role: node.role?.value ?? null,
      name: node.name?.value ?? null,
      ignored: node.ignored,
      backendDOMNodeId: node.backendDOMNodeId ?? null,
    }));
}

const INERT: Diagnostics = {
  async attachGrid() {},
  async mark() {},
  async beforeStep() {},
  async afterStep() {},
  async finish() {},
};

/**
 * What each arm turns on.
 */
const ARMS = {
  P: { name: 'P', pageMarks: false, cdp: false, readerMarkers: false, readerLogs: false, sampler: false, allSteps: true },
  S: { name: 'S', pageMarks: false, cdp: false, readerMarkers: false, readerLogs: true, sampler: true, allSteps: true },
  C: { name: 'C', pageMarks: false, cdp: true, readerMarkers: false, readerLogs: false, sampler: false, allSteps: true },
  F: { name: 'F', pageMarks: true, cdp: true, readerMarkers: true, readerLogs: false, sampler: true, allSteps: false },
} as const;
const PAGE_LOG_ONLY = ['license-bar', 'license-missing-features', 'sheets-bar'];

/**
 * The arm of a scenario.
 *
 * @param scenarioId The scenario.
 * @returns The arm.
 */
function armOf(scenarioId: string): typeof ARMS[keyof typeof ARMS] {
  if (PAGE_LOG_ONLY.includes(scenarioId)) {
    return ARMS.P;
  }
  if (scenarioId.startsWith('probe-v1-')) {
    return ARMS.S;
  }
  if (scenarioId.startsWith('probe-v3-')) {
    return ARMS.C;
  }

  return ARMS.F;
}

/**
 * Starts the diagnostics of one scenario run: installs the page log (call it before the navigation) and
 * starts what the scenario's arm turns on.
 *
 * @param page The page.
 * @param testInfo The test's info.
 * @param scenarioId The scenario.
 * @param readerProbe The reader's own reads, when it has any.
 * @returns The diagnostics.
 */
export async function startDiagnostics(page: Page, testInfo: TestInfo, scenarioId: string, readerProbe: ReaderProbe | undefined): Promise<Diagnostics> {
  if (!ENABLED) {
    return INERT;
  }

  const arm = armOf(scenarioId);
  const problems: string[] = [];
  const markers: Array<Record<string, unknown>> = [];
  const samples: Array<Record<string, unknown>> = [];
  const runnerCalls: Array<{ kind: string; wall: number }> = [];
  const guard = async<T>(kind: string, what: string, read: () => Promise<T>): Promise<T | null> => {
    runnerCalls.push({ kind, wall: Date.now() });

    try {
      return await read();
    } catch (error) {
      if (problems.length < MAX_PROBLEMS) {
        problems.push(`${what}: ${error instanceof Error ? error.message : String(error)}`.slice(0, 500));
      }

      return null;
    }
  };
  let session: CDPSession | null = null;
  let dump: PageDump | null = null;
  let stepsDone = 0;
  let sampling = arm.sampler && SAMPLER_ENABLED && readerProbe !== undefined;
  let lastSample = '';

  await guard('addInitScript', 'addInitScript', () => page.addInitScript(installPageLog));

  if (arm.cdp && CDP_ENABLED && page.context().browser()?.browserType().name() === 'chromium') {
    session = await guard('cdp', 'newCDPSession', () => page.context().newCDPSession(page));
  }

  const sampler = (async() => {
    while (sampling && readerProbe) {
      const before = Date.now();
      const sample = await guard('osascript', 'reader sample', () => readerProbe('sample'));
      const serialized = JSON.stringify(sample);

      if (sample && serialized !== lastSample) {
        lastSample = serialized;
        samples.push({ wall: before, tookMs: Date.now() - before, ...sample });
      }

      await pause(SAMPLE_INTERVAL_MS);
    }
  })();
  const readDump = async() => {
    dump = await guard('evaluate', 'page log dump', () => page.evaluate(() => (window as DiagWindow).srDiag?.dump() ?? null)) ?? dump;
  };
  const mark = async(label: string, reads = true) => {
    const started = Date.now();

    if (!reads || (!arm.pageMarks && !arm.cdp && !arm.readerMarkers && !arm.readerLogs)) {
      markers.push({ label, wall: started, t: null, tookMs: 0, ax: null, reader: null });

      return;
    }

    const marked = arm.pageMarks
      ? await guard('evaluate', `marker ${label}`, () => page.evaluate(name => (window as DiagWindow).srDiag?.mark(name) ?? null, label)) as PageMark
      : null;
    const [ax, reader] = await Promise.all([
      session ? guard('cdp', `focused AX node at ${label}`, () => focusedAxNodes(session as CDPSession)) : null,
      readerProbe && arm.readerMarkers ? guard('osascript', `reader state at ${label}`, () => readerProbe('marker')) : null,
    ]);
    const logs = readerProbe && arm.readerLogs ? await guard('readerLogs', `reader logs at ${label}`, () => readerProbe('logs')) : null;

    markers.push({ label, wall: marked?.wall ?? started, t: marked?.t ?? null, tookMs: Date.now() - started, ax, reader: reader ?? logs });
  };

  return {
    async attachGrid() {
      if (arm.pageMarks) {
        await guard('evaluate', 'attachGrid', () => page.evaluate(() => (window as DiagWindow).srDiag?.attachGrid() ?? 0));
      }
    },
    mark: label => mark(label),
    async beforeStep(id) {
      if (stepsDone < STEPS_COVERED || arm.allSteps) {
        await mark(`before-step-${stepsDone + 1}:${id}`, stepsDone < STEPS_COVERED);
      }
    },
    async afterStep(id) {
      if (stepsDone >= STEPS_COVERED && !arm.allSteps) {
        return;
      }

      stepsDone += 1;
      await mark(`after-step-${stepsDone}:${id}`, stepsDone <= STEPS_COVERED);

      if (stepsDone === STEPS_COVERED) {
        sampling = false;

        if (!arm.allSteps) {
          await guard('evaluate', 'page log stop', () => page.evaluate(() => (window as DiagWindow).srDiag?.stop()));
          await readDump();
        }
      }
    },
    async finish(extra) {
      sampling = false;
      await sampler;

      if (dump === null) {
        await readDump();
      }

      const pageDump = dump as PageDump | null;
      const origin = pageDump?.timeOrigin ?? null;
      const file = path.join(DIAGNOSTICS_DIR, `${testInfo.project.name}--${scenarioId}${testInfo.retry > 0 ? `.attempt${testInfo.retry}` : ''}.json`);
      const document = {
        schema: DIAGNOSTICS_SCHEMA,
        scenario: scenarioId,
        project: testInfo.project.name,
        attempt: testInfo.retry,
        arm: arm.name,
        armSources: arm,
        url: pageDump?.url ?? null,
        timeOrigin: origin,
        stepsCovered: stepsDone,
        dropped: pageDump?.dropped ?? null,
        ...extra,
        markers,
        runnerCalls,
        samples,
        events: (pageDump?.events ?? []).map(event => ({ wall: origin === null ? null : origin + Number(event.t), ...event })),
        problems,
      };

      try {
        mkdirSync(DIAGNOSTICS_DIR, { recursive: true });
        writeFileSync(file, `${JSON.stringify(document, null, 1)}\n`);
        await testInfo.attach('diagnostics', { path: file, contentType: 'application/json' });
      } catch (error) {
        console.warn(`${testInfo.project.name} ${scenarioId}: the diagnostics were not written:`, error);
      }
    },
  };
}
