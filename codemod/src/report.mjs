import { codeBlock, codeSpan, collapseBlankLines, markdownText, plainName, plainText } from './lib/markdown.mjs';
import { redact } from './lib/redact.mjs';

/**
 * First line of the Markdown report, up to the versions and the date. `assertReportTarget()` in `runner.mjs` replaces an
 * existing file only when it starts with this text.
 */
export const REPORT_TITLE = 'Handsontable migration report';

/**
 * Rule id of the entry that says a file was not analyzed. These entries are not rule results: both renderers
 * list them in a "Skipped files" section.
 */
export const SKIPPED_RULE_ID = 'skipped-file';

/**
 * Rule id of the warning for a `package.json` whose Handsontable range is below `--from`. The CLI also prints these
 * warnings on standard error after the report.
 */
export const BELOW_FROM_RULE_ID = 'below-from';

/**
 * Rule ids of the entries for a file the run could not read, parse, or transform. The exit code of such a run is 1.
 */
export const READ_FAILURES = ['parse-error', 'transform-error', 'read-error'];

/**
 * Rule id of the entry for a file the run could not write. The exit code of such a run is 1.
 */
const WRITE_FAILURE = 'write-error';

const VERSIONED_ID = /^(\d+)\.(\d+)\.(\d+)\//;

/**
 * Order two rule ids: versioned ids (`18.0.0/slug`) first, by version and then by id, then the ids of tool
 * messages (`parse-error`, ...) by name.
 *
 * @param {string} a Rule id.
 * @param {string} b Rule id.
 * @returns {number} Negative when `a` goes first.
 */
export function compareRuleIds(a, b) {
  const va = VERSIONED_ID.exec(a);
  const vb = VERSIONED_ID.exec(b);

  if (va && vb) {
    for (let index = 1; index <= 3; index += 1) {
      if (Number(va[index]) !== Number(vb[index])) {
        return Number(va[index]) - Number(vb[index]);
      }
    }

    return a.localeCompare(b);
  }

  if (va || vb) {
    return va ? -1 : 1;
  }

  return a.localeCompare(b);
}

/**
 * Collects report entries during a run. Identical entries collapse, so a transform that sees the same spot
 * twice does not report it twice. An entry with `scope: 'run'` says the same thing for every file: it is kept
 * once, with the list of the files it applies to in `files`.
 */
export class Report {
  constructor() {
    /**
     * @type {import('./types.mjs').ReportEntry[]}
     */
    this.entries = [];
    this.keys = new Map();
    /**
     * Notes about the run itself, such as a `--to` above every known migration. Both renderers print them first.
     *
     * @type {string[]}
     */
    this.notes = [];
  }

  /**
   * Add an entry. The entry is normalized: `line` and `guideUrl` default to `null`.
   *
   * @param {Partial<import('./types.mjs').ReportEntry>} entry The entry.
   * @returns {void}
   */
  add(entry) {
    const normalized = { line: null, guideUrl: null, ...entry };

    if (normalized.scope === 'run') {
      const key = ['run', normalized.ruleId, normalized.severity, normalized.message].join('\u0000');
      const existing = this.keys.get(key);

      if (existing) {
        if (!existing.files.includes(normalized.file)) {
          existing.files.push(normalized.file);
        }
      } else {
        const stored = { ...normalized, line: null, files: [normalized.file] };

        this.keys.set(key, stored);
        this.entries.push(stored);
      }

      return;
    }

    const key = [normalized.ruleId, normalized.severity, normalized.file, normalized.line, normalized.message,
      (normalized.lines ?? []).join(',')].join('\u0000');

    const existing = this.keys.get(key);

    if (!existing) {
      this.keys.set(key, normalized);
      this.entries.push(normalized);
    } else if (JSON.stringify(existing.suggestions ?? []) !== JSON.stringify(normalized.suggestions ?? [])) {
      // Two spots that share a line and a message but not the code: neither suggestion holds for both.
      delete existing.suggestions;
    }
  }

  /**
   * Add several entries.
   *
   * @param {Array<Partial<import('./types.mjs').ReportEntry>>} entries The entries.
   * @returns {void}
   */
  addAll(entries) {
    entries.forEach(entry => this.add(entry));
  }

  /**
   * Count entries per severity. A skipped file counts once. A note for a whole run (`scope: 'run'`) is counted apart,
   * as `notes`, whatever its severity: it says what a rewrite changed, it is listed under "Read once", and it asks
   * for nothing at a spot, so it is in none of the other counts. `marked` is how many of the `manual` entries have a
   * TODO marker in the code, and `markedReview` how many of the `review` entries have one.
   *
   * @returns {{changed: number, manual: number, review: number, warning: number, notes: number, marked: number,
   * markedReview: number}} The counts.
   */
  counts() {
    const counts = { changed: 0, manual: 0, review: 0, warning: 0, notes: 0, marked: 0, markedReview: 0 };

    this.entries.forEach((entry) => {
      if (entry.scope === 'run') {
        counts.notes += 1;

        return;
      }

      counts[entry.severity] += 1;
      counts.marked += entry.severity === 'manual' && entry.marked === true ? 1 : 0;
      counts.markedReview += entry.severity === 'review' && entry.marked === true ? 1 : 0;
    });

    return counts;
  }

  /**
   * The files that a run could not read, parse, or transform (`read`) and the files it could not write (`written`),
   * as sets of paths. A file with both kinds of failure is in each set.
   *
   * @returns {{read: Set<string>, written: Set<string>}} The files.
   */
  failedFiles() {
    const files = { read: new Set(), written: new Set() };

    this.entries.forEach((entry) => {
      if (READ_FAILURES.includes(entry.ruleId)) {
        files.read.add(entry.file);
      } else if (entry.ruleId === WRITE_FAILURE) {
        files.written.add(entry.file);
      }
    });

    return files;
  }

  /**
   * Whether any entry has the given rule id.
   *
   * @param {string} ruleId Rule id.
   * @returns {boolean} `true` when at least one entry matches.
   */
  has(ruleId) {
    return this.entries.some(entry => entry.ruleId === ruleId);
  }

  /**
   * The files the run did not analyze, with the reason, sorted by path.
   *
   * @returns {import('./types.mjs').ReportEntry[]} The `skipped-file` entries.
   */
  skipped() {
    return this.entries.filter(entry => entry.ruleId === SKIPPED_RULE_ID)
      .sort((a, b) => a.file.localeCompare(b.file));
  }

  /**
   * The entries that say the same for every file (`scope: 'run'`), ordered like the rule groups.
   *
   * @returns {import('./types.mjs').ReportEntry[]} The entries, each with its `files`.
   */
  once() {
    return this.entries.filter(entry => entry.scope === 'run')
      .sort((a, b) => compareRuleIds(a.ruleId, b.ruleId) || a.message.localeCompare(b.message));
  }

  /**
   * Group the entries by rule id, ordered by version and then by rule id (the ids of tool messages come last).
   * Entries are sorted by file and line. Entries that apply to a whole run and skipped files are not in a group:
   * see `once()` and `skipped()`.
   *
   * @param {(entry: import('./types.mjs').ReportEntry) => boolean} [select] Keeps the entries the groups are made of.
   * The console and Markdown reports ask for the `review` entries apart from the others.
   * @returns {Array<{ruleId: string, guideUrl: string|null, example: import('./types.mjs').RuleExample|null,
   * entries: import('./types.mjs').ReportEntry[]}>} Groups. `example` is the example of the rule, which the renderers
   * print once per group.
   */
  byRule(select = () => true) {
    const groups = new Map();

    this.entries.filter(entry => entry.scope !== 'run' && entry.ruleId !== SKIPPED_RULE_ID && select(entry))
      .forEach((entry) => {
        if (!groups.has(entry.ruleId)) {
          groups.set(entry.ruleId, {
            ruleId: entry.ruleId,
            guideUrl: entry.guideUrl,
            example: entry.example ?? null,
            entries: [],
          });
        }

        groups.get(entry.ruleId).entries.push(entry);
      });

    groups.forEach((group) => {
      group.entries.sort((a, b) => a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0));
    });

    return [...groups.values()].sort((a, b) => compareRuleIds(a.ruleId, b.ruleId));
  }
}

/**
 * Format `file:line` for an entry.
 *
 * @param {import('./types.mjs').ReportEntry} entry The entry.
 * @returns {string} The location.
 */
function location(entry) {
  return plainName(entry.line === null ? entry.file : `${entry.file}:${entry.line}`);
}

/**
 * The sentence that opens the group of `review` entries in both reports. A `review` entry is not work the tool knows
 * is needed: the behavior changed, and the code may already be right.
 */
export const REVIEW_NOTE = 'The behavior changed at these spots, and your code may already be right. Check each one '
  + 'and change it only if it needs it.';

/**
 * Most locations of one rule that the console report lists before it says `+N more`.
 */
export const CONSOLE_LIMIT = 10;

/**
 * How the Markdown report names the `kind` of a change with no rule (`NOT_AUTOMATED_KINDS` in `manifest.mjs`), in
 * the order it lists them.
 */
const NO_RULE_KINDS = {
  behavior: 'behavior change',
  compiler: 'the TypeScript compiler reports it',
  default: 'changed default',
  deprecation: 'deprecation, still works',
  'not-breaking': 'not breaking',
};

/**
 * The line that counts the changes of the guides that no rule covers, per version: `--list` and the console report
 * print it.
 *
 * @param {Array<{version: string}>} notAutomated The `notAutomated` items of the plan.
 * @returns {string|null} The line, or `null` when there is none.
 */
export function noRuleLine(notAutomated) {
  if (notAutomated.length === 0) {
    return null;
  }

  const versions = [...new Set(notAutomated.map(item => item.version))];
  const countOf = version => notAutomated.filter(item => item.version === version).length;
  const parts = versions.map(version => `${countOf(version)} in ${version}`);

  return `Changes with no rule, to read in the guide: ${parts.join(', ')}.`;
}

/**
 * A readable name for a change with no rule: its `heading` (the text of the guide heading) or `title`, else the words of
 * its guide anchor.
 *
 * @param {{guide?: string, title?: string, heading?: string}} item An item of `plan.notAutomated`.
 * @returns {string} The name.
 */
function noRuleName(item) {
  if (item.heading || item.title) {
    return item.heading ?? item.title;
  }

  const words = item.guide.replace(/-+/g, ' ').trim();

  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

/**
 * The "Changes with no rule" section of the Markdown report: one checkbox per change, by version, then by kind, with
 * its guide link on a `Guide:` line, as a rule group has it.
 *
 * @param {object[]} notAutomated The `notAutomated` items of the plan.
 * @returns {string[]} The lines, none when the list is empty.
 */
function markdownNoRule(notAutomated) {
  if (notAutomated.length === 0) {
    return [];
  }

  const order = Object.keys(NO_RULE_KINDS);
  const lines = ['## Changes with no rule', '', 'No rule covers these changes of the migration guides, so the tool '
    + 'reports no spot for them. Read each one and check whether your project relies on the old behavior.', ''];

  [...new Set(notAutomated.map(item => item.version))].forEach((version) => {
    lines.push(`### ${version}`, '');
    notAutomated
      .filter(item => item.version === version)
      .map((item, index) => ({ item, index }))
      .sort((a, b) => (order.indexOf(a.item.kind) - order.indexOf(b.item.kind)) || (a.index - b.index))
      .forEach(({ item }) => {
        lines.push(`- [ ] ${markdownText(noRuleName(item))} (${NO_RULE_KINDS[item.kind] ?? item.kind}): `
          + `${markdownText(item.reason)}`, ...(item.guideUrl ? [`  Guide: ${item.guideUrl}`] : []));
      });
    lines.push('');
  });

  return lines;
}

/**
 * Count with a noun, for example `1 file` or `3 files`.
 *
 * @param {number} count The count.
 * @param {string} noun Singular noun.
 * @returns {string} The phrase.
 */
export function plural(count, noun) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/**
 * Write line numbers compactly: sorted, without duplicates, and a run of three or more consecutive lines as a
 * range, so `3, 4, 5, 9` becomes `3-5, 9`.
 *
 * @param {number[]} lines One-based line numbers.
 * @returns {string} The text.
 */
export function formatLines(lines) {
  const sorted = [...new Set(lines)].sort((a, b) => a - b);
  const parts = [];

  for (let index = 0; index < sorted.length;) {
    let end = index;

    while (end + 1 < sorted.length && sorted[end + 1] === sorted[end] + 1) {
      end += 1;
    }

    if (end - index >= 2) {
      parts.push(`${sorted[index]}-${sorted[end]}`);
    } else {
      parts.push(...sorted.slice(index, end + 1).map(String));
    }

    index = end + 1;
  }

  return parts.join(', ');
}

/**
 * The text of an entry, with the line numbers of every match when the entry stands for several.
 *
 * @param {import('./types.mjs').ReportEntry} entry The entry.
 * @returns {string} The message.
 */
function messageOf(entry) {
  return entry.lines?.length > 1 ? `${entry.message} Lines: ${formatLines(entry.lines)}.` : entry.message;
}

/**
 * The line numbers an entry stands for, when it stands for several, as `Lines: 3, 9-11.`.
 *
 * @param {import('./types.mjs').ReportEntry} entry The entry.
 * @returns {string} The text, or an empty string.
 */
function linesOf(entry) {
  return entry.lines?.length > 1 ? `Lines: ${formatLines(entry.lines)}.` : '';
}

/**
 * Split the entries of one rule into runs that share a message. A message that more than one entry carries is
 * stated once and the locations follow it. An entry with a message of its own keeps it.
 *
 * @param {import('./types.mjs').ReportEntry[]} entries The entries of one rule, in print order.
 * @returns {Array<{message: string|null, entries: import('./types.mjs').ReportEntry[]}>} The runs. `message` is
 * `null` for a run of one entry that carries its own message.
 */
export function clusterByMessage(entries) {
  const counts = new Map();

  entries.forEach(entry => counts.set(entry.message, (counts.get(entry.message) ?? 0) + 1));

  const clusters = [];
  const shared = new Map();

  for (const entry of entries) {
    if (counts.get(entry.message) < 2) {
      clusters.push({ message: null, entries: [entry] });
    } else if (shared.has(entry.message)) {
      shared.get(entry.message).entries.push(entry);
    } else {
      const cluster = { message: entry.message, entries: [entry] };

      shared.set(entry.message, cluster);
      clusters.push(cluster);
    }
  }

  return clusters;
}

/**
 * The one line that sums up a run. The console report and the Markdown report both print it.
 *
 * @param {Report} report The report.
 * @param {object} [options] Options.
 * @param {number} [options.filesChanged] Files the run changed, or would change.
 * @param {boolean} [options.dryRun] Whether nothing was written.
 * @returns {string} For example `Summary: 3 files changed, 12 rewrites applied, 5 manual steps, 4 to review, 2
 * warnings.` A run with notes for the whole run adds `, 1 note to read once` before the full stop.
 */
export function summaryLine(report, { filesChanged = 0, dryRun = false } = {}) {
  const counts = report.counts();
  const applied = dryRun ? 'would be applied' : 'applied';

  return `Summary: ${plural(filesChanged, 'file')} ${dryRun ? 'would change' : 'changed'}, `
    + `${plural(counts.changed, 'rewrite')} ${applied}, ${plural(counts.manual, 'manual step')}, `
    + `${counts.review} to review, ${plural(counts.warning, 'warning')}`
    + `${counts.notes > 0 ? `, ${plural(counts.notes, 'note')} to read once` : ''}.`;
}

/**
 * Names of the files an entry applies to, shortened to `limit` names.
 *
 * @param {string[]} files File paths.
 * @param {number} limit Most names to list.
 * @returns {string} For example `3 files: a.ts, b.ts, c.ts, +1 more`.
 */
function fileList(files, limit) {
  const sorted = [...files].sort();
  const shown = sorted.slice(0, limit).map(plainName).join(', ');

  return `${plural(sorted.length, 'file')}: ${shown}${sorted.length > limit ? `, +${sorted.length - limit} more` : ''}`;
}

/**
 * The files an entry applies to, as code spans.
 *
 * @param {string[]} files File paths.
 * @returns {string} For example `3 files: `a.ts`, `b.ts`, `c.ts``.
 */
function markdownFileList(files) {
  const sorted = [...files].sort();

  return `${plural(sorted.length, 'file')}: ${sorted.map(file => codeSpan(plainName(file))).join(', ')}`;
}

/**
 * The lines of the example of a rule for a terminal: a label, then the code before and after it, indented below it.
 * A blank line of the code stays empty, so no line ends in white space.
 *
 * @param {import('./types.mjs').RuleExample} example The example of the rule.
 * @returns {string[]} The lines, each indented by two spaces for the group they belong to.
 */
function consoleExample(example) {
  const lines = ['  Example:'];

  [['before', 'Before'], ['after', 'After']].forEach(([key, label]) => {
    if (typeof example[key] === 'string') {
      lines.push(`    ${label}:`);
      plainText(example[key]).replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n')
        .forEach(line => lines.push(line === '' ? '' : `      ${line}`));
    }
  });

  return lines;
}

/**
 * The lines of the example of a rule for the Markdown report: a label, then a fenced block for the code before and
 * after it.
 *
 * @param {import('./types.mjs').RuleExample} example The example of the rule.
 * @returns {string[]} The lines, each block followed by a blank line.
 */
function markdownExample(example) {
  const lines = ['Example:', ''];

  [['before', 'Before'], ['after', 'After']].forEach(([key, label]) => {
    if (typeof example[key] === 'string') {
      lines.push(`${label}:`, '', codeBlock(example[key]), '');
    }
  });

  return lines;
}

/**
 * The suggestions of an entry, one per distinct code, each with the lines that have it, in the order of the first one.
 * A collapsed entry of many matches with the same code then prints the code once.
 *
 * @param {import('./types.mjs').ReportEntry} entry The entry.
 * @returns {Array<{lines: number[], code: string}>} The groups.
 */
function suggestionGroups(entry) {
  const groups = new Map();

  (entry.suggestions ?? []).forEach((suggestion) => {
    const group = groups.get(suggestion.code) ?? { lines: [], code: suggestion.code };

    if (suggestion.line !== null) {
      group.lines.push(suggestion.line);
    }

    groups.set(suggestion.code, group);
  });

  return [...groups.values()];
}

/**
 * The label of one suggestion group of an entry: `Suggested:`, or `Suggested for line N:` (`lines 3, 9-11`) when the
 * entry stands for several lines.
 *
 * @param {import('./types.mjs').ReportEntry} entry The entry.
 * @param {{lines: number[]}} group One of its suggestion groups.
 * @returns {string} The label.
 */
function suggestionLabel(entry, group) {
  if (!(entry.lines?.length > 1) || group.lines.length === 0) {
    return 'Suggested:';
  }

  return `Suggested for ${new Set(group.lines).size > 1 ? 'lines' : 'line'} ${formatLines(group.lines)}:`;
}

/**
 * The lines of the suggestions of an entry for a terminal: a label, then the code indented below it.
 *
 * @param {import('./types.mjs').ReportEntry} entry The entry.
 * @param {string} indent The indentation of the entry's own line.
 * @returns {string[]} The lines, none when the entry has no suggestion.
 */
function consoleSuggestions(entry, indent) {
  const lines = [];

  suggestionGroups(entry).forEach((group) => {
    lines.push(`${indent}  ${suggestionLabel(entry, group)}`);
    plainText(group.code).replace(/\r\n?/g, '\n').split('\n')
      .forEach(line => lines.push(line === '' ? '' : `${indent}    ${line}`));
  });

  return lines;
}

/**
 * The lines of the suggestions of an entry for the Markdown report: a label and a fenced block, indented so that
 * they belong to the list item of the entry.
 *
 * @param {import('./types.mjs').ReportEntry} entry The entry.
 * @returns {string[]} The lines, none when the entry has no suggestion.
 */
function markdownSuggestions(entry) {
  const lines = [];

  suggestionGroups(entry).forEach((group) => {
    lines.push('', `  ${suggestionLabel(entry, group)}`, '');
    codeBlock(group.code).split('\n').forEach(line => lines.push(line === '' ? '' : `  ${line}`));
    lines.push('');
  });

  return lines;
}

/**
 * Render the report for a terminal, grouped by rule (ordered by version, then rule). A rule lists at most
 * `limit` locations and then the number of the others, because the full list is in the `--report` file. After the
 * rules come the notes that apply to the whole run ("Read once") and the files that were not analyzed. The last
 * line sums up the run.
 *
 * @param {Report} report The report.
 * @param {object} [options] Options.
 * @param {number} [options.filesChanged] Files the run changed, or would change.
 * @param {boolean} [options.dryRun] Whether nothing was written.
 * @param {number} [options.limit] Locations listed per rule.
 * @param {string} [options.reportFile] The file the full report goes to, when the run writes one. `+N more` then
 * names it. Without it, the line tells the user to pass `--report <file>`.
 * @param {object[]} [options.notAutomated] The changes of the guides that no rule covers: one line counts them, above
 * the summary line, and says where they are listed.
 * @returns {string} Text that ends with a newline.
 */
export function renderConsole(report, {
  filesChanged = 0,
  dryRun = false,
  limit = CONSOLE_LIMIT,
  reportFile,
  notAutomated = [],
} = {}) {
  const rest = reportFile ? `in ${reportFile}` : '(use --report <file> for the full list)';
  const lines = [];

  report.notes.forEach(note => lines.push(note, ''));

  const printGroups = (groups) => {
    groups.forEach((group) => {
      const counts = {};

      group.entries.forEach((entry) => {
        counts[entry.severity] = (counts[entry.severity] ?? 0) + 1;
      });

      lines.push(`${group.ruleId} (${Object.entries(counts).map(([name, count]) => `${count} ${name}`).join(', ')})`);
      clusterByMessage(group.entries.slice(0, limit)).forEach((cluster) => {
        if (cluster.message === null) {
          const [entry] = cluster.entries;

          lines.push(`  [${entry.severity}] ${location(entry)}  ${messageOf(entry)}`,
            ...consoleSuggestions(entry, '  '));

          return;
        }

        lines.push(`  ${cluster.message}`);
        cluster.entries.forEach((entry) => {
          lines.push(`    [${entry.severity}] ${location(entry)}${linesOf(entry) ? `  ${linesOf(entry)}` : ''}`,
            ...consoleSuggestions(entry, '    '));
        });
      });

      if (group.entries.length > limit) {
        lines.push(`  +${group.entries.length - limit} more ${rest}`);
      }

      if (group.guideUrl) {
        lines.push(`  Guide: ${group.guideUrl}`);
      }

      if (group.example) {
        lines.push(...consoleExample(group.example));
      }

      lines.push('');
    });
  };

  printGroups(report.byRule(entry => entry.severity !== 'review'));

  const reviewGroups = report.byRule(entry => entry.severity === 'review');

  if (reviewGroups.length > 0) {
    const total = reviewGroups.reduce((sum, group) => sum + group.entries.length, 0);

    lines.push(`To review (${total}). ${REVIEW_NOTE}`, '');
    printGroups(reviewGroups);
  }

  const once = report.once();

  if (once.length > 0) {
    lines.push(`Read once (${once.length})`);
    once.forEach((entry) => {
      lines.push(`  [${entry.severity}] ${entry.ruleId}  ${entry.message} (${fileList(entry.files, 3)})`);
    });
    lines.push('');
  }

  const skipped = report.skipped();

  if (skipped.length > 0) {
    lines.push(`Skipped files (${skipped.length})`);
    skipped.slice(0, limit).forEach(entry => lines.push(`  ${plainName(entry.file)}  ${entry.message}`));

    if (skipped.length > limit) {
      lines.push(`  +${skipped.length - limit} more ${rest}`);
    }

    lines.push('');
  }

  const noRule = noRuleLine(notAutomated);

  if (noRule) {
    lines.push(`${noRule} ${reportFile ? `They are listed in ${reportFile}.` : 'Use --report <file> to list them.'}`,
      '');
  }

  lines.push(summaryLine(report, { filesChanged, dryRun }));

  return redact(plainText(`${lines.join('\n')}\n`));
}

/**
 * Render the report as a Markdown checklist: the same summary line as the console, one section per rule (ordered
 * by version, then rule) with its guide link and one checkbox per entry (`- [ ] path:line message`), a "Read once"
 * section for the notes that apply to the whole run, a "Skipped files" section, and a "Changes with no rule" section
 * for the changes of the guides that no rule covers. A rewrite is checked, work left to the user is not. The list is
 * complete: the limit of the console report does not apply.
 *
 * @param {Report} report The report.
 * @param {object} [options] Options.
 * @param {string} [options.title] Document title. Without it the title says `Handsontable migration report`, and
 * adds `from`, `to`, and `date` when they are given.
 * @param {string} [options.from] Version the project was on.
 * @param {string} [options.to] Version the run migrated to.
 * @param {string} [options.date] Date of the run, `YYYY-MM-DD`.
 * @param {number} [options.filesChanged] Files the run changed, or would change.
 * @param {boolean} [options.dryRun] Whether nothing was written.
 * @param {object[]} [options.notAutomated] The changes of the guides that no rule covers (`plan.notAutomated`).
 * @returns {string} Markdown that ends with a newline.
 */
export function renderMarkdown(report, {
  title,
  from,
  to,
  date,
  filesChanged = 0,
  dryRun = false,
  notAutomated = [],
} = {}) {
  const range = from && to ? `: ${from} to ${to}` : '';
  const heading = title ?? `${REPORT_TITLE}${range}${date ? ` (${date})` : ''}`;
  const lines = [`# ${heading}`, ''];

  report.notes.forEach(note => lines.push(markdownText(note), ''));
  lines.push(summaryLine(report, { filesChanged, dryRun }), '');

  if (report.entries.length === 0) {
    lines.push('Nothing to report.', '');
  }

  const printGroups = (groups, level) => {
    groups.forEach((group) => {
      lines.push(`${level} ${group.ruleId}`, '');

      if (group.guideUrl) {
        lines.push(`Guide: ${group.guideUrl}`, '');
      }

      if (group.example) {
        lines.push(...markdownExample(group.example));
      }

      clusterByMessage(group.entries).forEach((cluster) => {
        if (cluster.message !== null) {
          // A paragraph straight after a list item would read as a continuation of that item.
          if (lines[lines.length - 1] !== '') {
            lines.push('');
          }

          lines.push(markdownText(cluster.message, cluster.entries[0].quoted), '');
        }

        cluster.entries.forEach((entry) => {
          const mark = entry.severity === 'changed' ? 'x' : ' ';
          const tag = entry.severity === 'warning' ? '(warning) ' : '';
          const text = cluster.message === null ? markdownText(messageOf(entry), entry.quoted) : linesOf(entry);

          lines.push(`- [${mark}] ${codeSpan(location(entry))}${text || tag ? ` ${tag}${text}` : ''}`.trimEnd(),
            ...markdownSuggestions(entry));
        });

        if (cluster.message !== null) {
          lines.push('');
        }
      });

      lines.push('');
    });
  };

  printGroups(report.byRule(entry => entry.severity !== 'review'), '##');

  const reviewGroups = report.byRule(entry => entry.severity === 'review');

  if (reviewGroups.length > 0) {
    lines.push('## To review', '', REVIEW_NOTE, '');
    printGroups(reviewGroups, '###');
  }

  const once = report.once();

  if (once.length > 0) {
    lines.push('## Read once', '', 'These notes hold for every file that uses the rule. Each is listed one time.', '');
    once.forEach((entry) => {
      lines.push(`- [ ] ${entry.ruleId} ${markdownText(entry.message)}`, `  - ${markdownFileList(entry.files)}`);
    });
    lines.push('');
  }

  const skipped = report.skipped();

  if (skipped.length > 0) {
    lines.push('## Skipped files', '', 'The tool did not analyze these files. Check them by hand.', '');
    skipped.forEach(entry => lines.push(`- [ ] ${codeSpan(plainName(entry.file))} ${markdownText(entry.message)}`));
    lines.push('');
  }

  lines.push(...markdownNoRule(notAutomated));

  return redact(collapseBlankLines(plainText(lines.join('\n'))));
}
