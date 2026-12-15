import assert from 'node:assert/strict';

/**
 * The number in front of a heading, `3. ` or `Step 3: `, which the site shows as a badge and leaves out of the text
 * and the id (`STEP_RE` in `docs/src/plugins/rehype-migration-steps.mjs`).
 */
export const STEP_PREFIX = /^(?:\d+\.\s+|Step\s+\d+[.:]\s*)/;

/**
 * The text of a heading as the page shows it, which is what the site slugs: the step number is dropped, an inline
 * tag (`<kbd>`) is dropped and its text stays, and a double hyphen outside a code span becomes the dash that the site's
 * typography makes of it. A code span keeps its text as it is, tags and hyphens included.
 *
 * @param {string} text Heading text without the leading `#` marks.
 * @returns {string} The text without inline markup.
 */
export function headingTextOf(text) {
  return text
    .replace(STEP_PREFIX, '')
    .split(/(`[^`]*`)/)
    .map(part => (part.startsWith('`') && part.endsWith('`') && part.length > 1 ? part.slice(1, -1)
      : withoutTags(part).replace(/-{2,3}/g, '~')))
    .join('');
}

/**
 * Drop the inline tags of a heading and keep their text. The removal repeats until nothing changes, so a tag that
 * only appears once another one is gone (`<<kbd>kbd>`) is dropped too.
 *
 * @param {string} text Heading text outside a code span.
 * @returns {string} The text without tags.
 */
function withoutTags(text) {
  let current = text;
  let previous;

  do {
    previous = current;
    current = current.replace(/<\/?[A-Za-z][^>]*>/g, '');
  } while (current !== previous);

  return current;
}

/**
 * Slug of a heading text the way the docs site builds an anchor: the text of the heading with its inline markup
 * removed (`headingTextOf()`) is lower-cased, every character that is not a letter, a digit, a space, a hyphen, or an
 * underscore is removed, and each space becomes a hyphen. So `Replace \`handsontable/common\` imports` is
 * `replace-handsontablecommon-imports`, `Numbro.js` is `numbrojs`, and `<kbd>**Cmd**</kbd>/<kbd>**Ctrl**</kbd> + click`
 * is `cmdctrl--click`. The test `guide-anchors.test.mjs` pins this function to the ids of the built site.
 *
 * @param {string} text Heading text without the leading `#` marks.
 * @returns {string} The slug, before the `-1`, `-2` suffix that repeated headings get.
 */
export function slugOf(text) {
  return headingTextOf(text)
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replace(/ /g, '-');
}

/**
 * The rules of a manifest whose `guide` anchor is not a heading of the guide page.
 *
 * @param {{rules: Array<{id: string, guide?: string}>}} manifest A loaded manifest.
 * @param {string} markdown Text of the guide page.
 * @returns {Array<{id: string, guide: string}>} One entry per rule with a missing anchor.
 */
export function missingAnchors(manifest, markdown) {
  const anchors = anchorsOf(markdown);
  const sections = [
    ...manifest.rules.map(rule => ({ id: rule.id, guide: rule.guide })),
    ...(manifest.notAutomated ?? []).map(item => ({
      id: `notAutomated ${item.guide ?? item.title ?? ''}`.trim(),
      guide: item.guide,
    })),
  ];

  return sections.filter(section => section.guide && !anchors.has(section.guide));
}

/**
 * Check the rule anchors of a manifest against its guide. A missing anchor fails for a `released` manifest, whose
 * guide is final. It is only reported as a test diagnostic for a `draft` one, because the guide of a draft is still
 * edited and a renamed heading there must not fail this package's tests.
 *
 * @param {object} manifest A loaded manifest with `version`, `status`, `rules`, and `guide.source`.
 * @param {string} markdown Text of the guide page.
 * @param {{diagnostic: (message: string) => void}} context The `node:test` context of the test.
 * @returns {Array<{id: string, guide: string}>} The rules with a missing anchor.
 */
export function checkAnchors(manifest, markdown, context) {
  const missing = missingAnchors(manifest, markdown);

  if (manifest.status === 'draft') {
    missing.forEach(({ id, guide }) => context.diagnostic(
      `draft ${manifest.version}: ${id} anchor "${guide}" is not a heading of ${manifest.guide.source}`
    ));

    return missing;
  }

  assert.deepEqual(missing, [], `${manifest.version}: rule anchors that are not headings of ${manifest.guide.source}`);

  return missing;
}

/**
 * Every heading of a Markdown page with its level and its anchor, in document order: the slug of each `##` to `######`
 * heading outside a code fence, with the numeric suffix that the site gives a heading whose slug was seen before.
 *
 * @param {string} markdown Page text.
 * @returns {Array<{level: number, anchor: string}>} One entry per heading.
 */
export function headingAnchorsOf(markdown) {
  const headings = [];
  const seen = new Map();
  let fence = null;

  for (const line of markdown.split('\n')) {
    const marker = /^\s*(```+|~~~+)/.exec(line)?.[1];

    if (marker) {
      if (fence === null) {
        fence = marker[0];
      } else if (marker[0] === fence) {
        fence = null;
      }

      continue;
    }

    const heading = fence === null ? /^(#{2,6})\s+(.+?)\s*$/.exec(line) : null;

    if (heading) {
      const slug = slugOf(heading[2]);
      const count = seen.get(slug) ?? 0;

      seen.set(slug, count + 1);
      headings.push({ level: heading[1].length, anchor: count === 0 ? slug : `${slug}-${count}` });
    }
  }

  return headings;
}

/**
 * Every anchor a Markdown page offers, in document order.
 *
 * @param {string} markdown Page text.
 * @returns {string[]} The anchors, one per heading.
 */
export function anchorListOf(markdown) {
  return headingAnchorsOf(markdown).map(heading => heading.anchor);
}

/**
 * Every anchor a Markdown page offers.
 *
 * @param {string} markdown Page text.
 * @returns {Set<string>} The anchors.
 */
export function anchorsOf(markdown) {
  return new Set(anchorListOf(markdown));
}

/**
 * Whether the Markdown of a heading starts with a step number (`12. Title`, `Step 12: Title`).
 *
 * @param {{markdown: string}} heading A heading of a snapshot.
 * @returns {boolean} `true` for a numbered heading.
 */
function isNumbered(heading) {
  return STEP_PREFIX.test(heading.markdown);
}

/**
 * The anchors of the changes that a migration guide lists, read from a snapshot of its headings. A flat guide (the 18.x
 * ones) has a numbered `##` heading per change. A grouped guide (19.0) has unnumbered `##` groups ("Before you
 * upgrade") and a numbered `###` heading per change under each. A group named "Also new ..." lists additions that
 * need no migration, so its numbered headings are not changes. A guide that has no numbered heading of either shape
 * has no changes.
 *
 * @param {Array<{level: number, markdown: string, id: string}>} headings The headings of a snapshot, in order.
 * @returns {string[]} The anchor of each change, in document order.
 */
export function changeAnchorsOf(headings) {
  if (headings.some(heading => heading.level === 2 && isNumbered(heading))) {
    return headings.filter(heading => heading.level === 2 && isNumbered(heading)).map(heading => heading.id);
  }

  const anchors = [];
  let counted = false;

  for (const heading of headings) {
    if (heading.level === 2) {
      counted = !/^Also new\b/.test(heading.markdown);
    } else if (heading.level === 3 && counted && isNumbered(heading)) {
      anchors.push(heading.id);
    }
  }

  return anchors;
}

/**
 * The anchors of the changes of a guide: the ones its snapshot lists in `changes`, for an older guide with a change
 * whose heading carries no number, else the numbered headings (`changeAnchorsOf()`).
 *
 * @param {{headings: Array<{level: number, markdown: string, id: string}>, changes?: string[]}} snapshot The snapshot
 * of a guide.
 * @returns {string[]} The anchor of each change.
 */
export function changesOf(snapshot) {
  return snapshot.changes ?? changeAnchorsOf(snapshot.headings);
}

/**
 * The changes of a guide that nothing covers. A change is covered when its own anchor or the anchor of any heading
 * below it (a "How to migrate" or a named step under a numbered change) is in `covered`: the 18.0 guide has one numbered
 * change, "Replace removed plugin type exports", whose rules point at the headings below it.
 *
 * @param {{headings: Array<{level: number, markdown: string, id: string}>, changes?: string[]}} snapshot The snapshot
 * of a guide.
 * @param {Set<string>} covered The anchors that a rule or a `notAutomated` entry names.
 * @returns {string[]} The anchors of the changes with no rule and no entry, in document order.
 */
export function uncoveredChanges(snapshot, covered) {
  const { headings } = snapshot;
  const changes = new Set(changesOf(snapshot));

  return headings.flatMap((heading, index) => {
    if (!changes.has(heading.id)) {
      return [];
    }

    const below = headings.slice(index + 1);
    const end = below.findIndex(item => item.level <= heading.level);
    const section = [heading, ...(end === -1 ? below : below.slice(0, end))];

    return section.some(item => covered.has(item.id)) ? [] : [heading.id];
  });
}
