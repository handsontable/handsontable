/**
 * Page structure, titles, and consistency on a site: the pure half.
 *
 * `a11y/sites/structure.spec.ts` reads each page of a site from Chromium's accessibility tree: its title and
 * language, its headings and landmarks, its skip links, the links of its navigation landmarks, and the help
 * controls in its header and footer. The verdicts are here, per criterion:
 *
 * - 1.3.1 and 2.4.6: one main heading, no empty heading, no skipped level (advisory), one main landmark, no
 *   two landmarks of one role with one name.
 * - 2.4.1: a skip link whose target exists, or at least a main landmark.
 * - 2.4.2: a title that names the page, not only the site, and that no other page of the site shares.
 * - 2.4.4 (advisory): link names that say nothing on their own ("here", "read more").
 * - 2.4.5: two ways to reach the page: a navigation landmark that links it (on the page or the reference page), the
 *   site map, its collection's index, and a site search.
 * - 3.1.1: a valid `lang` on the document, agreeing with the main content's own.
 * - 3.2.3, 3.2.4, 3.2.6: against a reference page of the same site, the shared links of the header's and the
 *   footer's navigation in the same order, one name per target, and the help controls in the same order.
 *
 * Policy: `tests/AGENTS.md`, "A11y: the site checks beyond axe". No I/O in here.
 */

// A primary language subtag and its optional subtags (BCP 47, loosely: what a browser accepts as a language), a
// singleton that opens an extension or a private use (`en-US-x-hot`) among them.
const LANGUAGE_TAG = /^[a-z]{2,3}(?:-(?:[a-z0-9]{2,8}|[a-z0-9]))*$/i;
// Link names that say nothing on their own (2.4.4): the purpose comes from the text around them, which a
// person reads; a screen reader's list of links reads the name alone.
const GENERIC_LINK_NAMES = new Set(['here', 'click here', 'read more', 'more', 'learn more', 'link', 'this', 'this page',
  'details', 'more info', 'continue', 'go', 'click', 'see more']);
// Landmark roles that a page may repeat only under different names.
const NAMED_LANDMARKS = new Set(['navigation', 'region', 'complementary', 'search', 'form']);
// Landmarks a page has at most one of at its top level.
const SINGLE_LANDMARKS = new Set(['banner', 'contentinfo']);
const TITLE_SEPARATORS = /\s+[|–—:-]\s+|\s*\|\s*/;

/**
 * Text as a comparison key: lower case, whitespace collapsed, trimmed.
 *
 * @param {unknown} text The text.
 * @returns {string} The key.
 */
export function textKey(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * The findings of one page on its own: its title, its language, its headings, its landmarks, its skip links and
 * its link names.
 *
 * @param {object} page What the spec read.
 * @param {string} page.title The document's title.
 * @param {string|null} page.lang The document's `lang`.
 * @param {string|null} [page.mainLang] The main landmark's own `lang`, when it sets one.
 * @param {Array<{level: number, name: string, inMain: boolean}>} page.headings The exposed headings, in reading order.
 * @param {Array<{role: string, name: string, top: boolean}>} page.landmarks The exposed landmarks; `top` when no other
 *   landmark contains it.
 * @param {Array<{name: string, href: string, targetExists: boolean, targetInMain: boolean}>} page.skipLinks The links
 *   to a fragment of the page that come before the main landmark.
 * @param {Array<{name: string}>} page.links The exposed links.
 * @param {object} site The site.
 * @param {string} site.name The site's name, as its titles carry it (`Handsontable DataGrid`).
 * @param {boolean} [site.home] Whether the page is the site's home, whose title may be the site's name alone.
 * @returns {object[]} The findings.
 */
export function pageFindings(page, { name: siteName, home = false }) {
  return [
    ...titleFindings(page, siteName, home),
    ...languageFindings(page),
    ...headingFindings(page),
    ...landmarkFindings(page),
    ...bypassFindings(page),
    ...linkNameFindings(page),
  ];
}

/**
 * The title findings (2.4.2): no title, a title that is the site's name alone, and, advisory, a title that does
 * not hold the page's main heading.
 *
 * @param {{title: string, headings: Array<{level: number, name: string}>}} page The page.
 * @param {string} siteName The site's name.
 * @param {boolean} home Whether the page is the home page.
 * @returns {object[]} The findings.
 */
function titleFindings(page, siteName, home) {
  const title = textKey(page.title);

  if (title === '') {
    return [{
      kind: 'page-title-missing', criteria: ['2.4.2'], severity: 'serious', selector: 'title',
      measured: { title: '' }, reason: 'The page has no title, so a browser tab and a screen reader name it by its address',
    }];
  }

  const parts = title.split(TITLE_SEPARATORS).map(part => part.trim()).filter(Boolean);
  const own = parts.filter(part => part !== textKey(siteName));

  // The home page may carry the site's name alone: there the site is the page.
  if (own.length === 0 && home) {
    return [];
  }
  if (own.length === 0) {
    return [{
      kind: 'page-title-bare', criteria: ['2.4.2'], severity: 'serious', selector: 'title',
      measured: { title: String(page.title).trim() },
      reason: 'The title names the site and not the page, so every page with it reads the same in a tab or a history list',
    }];
  }

  const h1 = page.headings.find(heading => heading.level === 1);

  if (h1 && textKey(h1.name) !== '' && !title.includes(textKey(h1.name)) && !own.some(part => textKey(h1.name).includes(part))) {
    return [{
      kind: 'page-title-differs-from-heading', criteria: ['2.4.2'], severity: 'advisory', selector: 'title',
      measured: { title: String(page.title).trim(), heading: String(h1.name).trim().slice(0, 80) },
      reason: 'The title does not hold the page\'s main heading; a person checks that it still names the page',
    }];
  }

  return [];
}

/**
 * The language findings (3.1.1): no `lang`, one that is not a language tag, or a main landmark whose own
 * `lang` names another primary language than the document's.
 *
 * @param {{lang: string|null, mainLang?: string|null}} page The page.
 * @returns {object[]} The findings.
 */
function languageFindings(page) {
  const lang = String(page.lang ?? '').trim();

  if (lang === '') {
    return [{ kind: 'page-lang-missing', criteria: ['3.1.1'], severity: 'serious', selector: 'html',
      measured: { lang: '' }, reason: 'The document names no language, so a screen reader reads it in the user\'s default voice' }];
  }
  if (!LANGUAGE_TAG.test(lang)) {
    return [{ kind: 'page-lang-invalid', criteria: ['3.1.1'], severity: 'serious', selector: 'html',
      measured: { lang }, reason: 'The document\'s lang is not a language tag' }];
  }

  const mainLang = String(page.mainLang ?? '').trim();

  if (mainLang !== '' && mainLang.split('-')[0].toLowerCase() !== lang.split('-')[0].toLowerCase()) {
    return [{ kind: 'page-lang-differs-from-content', criteria: ['3.1.1'], severity: 'moderate', selector: 'main',
      measured: { lang, mainLang }, reason: 'The main content names another language than the document' }];
  }

  return [];
}

/**
 * The heading findings (1.3.1, 2.4.6): no main heading, more than one (advisory), an empty heading, and,
 * advisory, a level skipped inside the main landmark.
 *
 * @param {{headings: Array<{level: number, name: string, inMain: boolean}>}} page The page.
 * @returns {object[]} The findings.
 */
function headingFindings(page) {
  const findings = [];
  const h1 = page.headings.filter(heading => heading.level === 1);

  if (h1.length === 0) {
    findings.push({ kind: 'heading-h1-missing', criteria: ['1.3.1', '2.4.6'], severity: 'moderate', selector: 'h1',
      measured: { headings: page.headings.length },
      reason: 'The page has no main heading, so a screen reader user cannot jump to where its content starts' });
  } else if (h1.length > 1) {
    findings.push({ kind: 'heading-h1-multiple', criteria: ['1.3.1'], severity: 'advisory', selector: 'h1',
      measured: { count: h1.length, names: h1.map(heading => String(heading.name).trim().slice(0, 40)).join(' | ') },
      reason: 'The page has more than one main heading; a person checks which one names the page' });
  }

  const empty = page.headings.filter(heading => textKey(heading.name) === '');

  if (empty.length > 0) {
    findings.push({ kind: 'heading-empty', criteria: ['1.3.1', '2.4.6'], severity: 'moderate', selector: `h${empty[0].level}`,
      measured: { count: empty.length, levels: [...new Set(empty.map(heading => heading.level))].join(' ') },
      reason: 'A heading has no text, so a screen reader announces an empty heading in the page\'s outline' });
  }

  const skipped = new Map();
  let previous = null;

  for (const heading of page.headings.filter(item => item.inMain)) {
    if (previous !== null && heading.level > previous + 1) {
      const pair = `h${previous} to h${heading.level}`;

      skipped.set(pair, (skipped.get(pair) ?? 0) + 1);
    }
    previous = heading.level;
  }
  for (const [pair, count] of skipped) {
    findings.push({ kind: 'heading-level-skipped', criteria: ['1.3.1'], severity: 'advisory', step: pair,
      measured: { count }, reason: `The main content's outline goes from ${pair}, skipping a level` });
  }

  return findings;
}

/**
 * The landmark findings (1.3.1): no main landmark, more than one, more than one banner or footer at the top
 * level, and two landmarks of one role a page may repeat under one name (or both without one).
 *
 * @param {{landmarks: Array<{role: string, name: string, top: boolean}>}} page The page.
 * @returns {object[]} The findings.
 */
function landmarkFindings(page) {
  const findings = [];
  const mains = page.landmarks.filter(landmark => landmark.role === 'main');

  if (mains.length === 0) {
    findings.push({ kind: 'landmark-main-missing', criteria: ['1.3.1', '2.4.1'], severity: 'serious', selector: 'main',
      measured: { landmarks: page.landmarks.length }, reason: 'The page has no main landmark, so a screen reader cannot jump to its content' });
  } else if (mains.length > 1) {
    findings.push({ kind: 'landmark-main-multiple', criteria: ['1.3.1'], severity: 'moderate', selector: 'main',
      measured: { count: mains.length }, reason: 'The page has more than one main landmark' });
  }
  for (const role of SINGLE_LANDMARKS) {
    const top = page.landmarks.filter(landmark => landmark.role === role && landmark.top);

    if (top.length > 1) {
      findings.push({ kind: 'landmark-repeated', criteria: ['1.3.1'], severity: 'moderate', selector: `[role="${role}"]`,
        measured: { role, count: top.length }, reason: `The page has ${top.length} ${role} landmarks at its top level` });
    }
  }

  const named = new Map();

  for (const landmark of page.landmarks.filter(item => NAMED_LANDMARKS.has(item.role))) {
    const key = `${landmark.role}|${textKey(landmark.name)}`;

    named.set(key, [...(named.get(key) ?? []), landmark]);
  }
  for (const [key, list] of named) {
    if (list.length > 1) {
      const [role, name] = key.split('|');

      findings.push({ kind: 'landmark-name-repeated', criteria: ['1.3.1'], severity: 'moderate', selector: `[role="${role}"]`,
        step: name === '' ? 'no name' : `"${list[0].name.trim()}"`,
        measured: { role, count: list.length },
        reason: `${list.length} ${role} landmarks share ${name === '' ? 'having no name' : 'one name'}, so a screen reader's landmark list cannot tell them apart` });
    }
  }

  return findings;
}

/**
 * The bypass findings (2.4.1): a skip link whose target does not exist, one whose target sits outside the main
 * content (moderate), and a page with neither a skip link nor a main landmark.
 *
 * @param {{skipLinks: Array<{name: string, href: string, targetExists: boolean, targetInMain: boolean}>, landmarks: Array<{role: string}>}} page The page.
 * @returns {object[]} The findings.
 */
function bypassFindings(page) {
  const findings = [];

  for (const link of page.skipLinks) {
    if (!link.targetExists) {
      findings.push({ kind: 'skip-link-target-missing', criteria: ['2.4.1'], severity: 'serious', selector: `a[href="${link.href}"]`,
        measured: { name: String(link.name).trim().slice(0, 60) }, reason: 'The skip link points at an element the page does not have' });
    } else if (!link.targetInMain) {
      findings.push({ kind: 'skip-link-target-outside-main', criteria: ['2.4.1'], severity: 'moderate', selector: `a[href="${link.href}"]`,
        measured: { name: String(link.name).trim().slice(0, 60) }, reason: 'The skip link points at an element outside the main content' });
    }
  }
  if (page.skipLinks.length === 0 && !page.landmarks.some(landmark => landmark.role === 'main')) {
    findings.push({ kind: 'bypass-missing', criteria: ['2.4.1'], severity: 'serious', selector: 'body',
      measured: { skipLinks: 0 }, reason: 'The page has no skip link and no main landmark, so nothing lets a keyboard user bypass the repeated blocks' });
  }

  return findings;
}

/**
 * The link names that say nothing on their own (2.4.4, advisory): one finding per name, with how many links
 * carry it.
 *
 * @param {{links: Array<{name: string}>}} page The page.
 * @returns {object[]} The findings.
 */
function linkNameFindings(page) {
  const counts = new Map();

  for (const link of page.links) {
    const name = textKey(link.name).replace(/[.:!?»›→…]+$/u, '').trim();

    if (GENERIC_LINK_NAMES.has(name)) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }

  return [...counts].map(([name, count]) => ({
    kind: 'link-name-generic', criteria: ['2.4.4'], severity: 'advisory', step: `"${name}"`,
    measured: { count },
    reason: `${count} link${count === 1 ? ' is' : 's are'} named "${name}", which says nothing out of context; a person checks the text around ${count === 1 ? 'it' : 'them'}`,
  }));
}

/**
 * The 2.4.2 finding of a title other pages of the site share.
 *
 * @param {{id: string, path: string, title: string}} page The page.
 * @param {Array<{id: string, path: string, title: string}>} titles Every page's title, from the site's index.
 * @returns {object[]} The findings.
 */
export function duplicateTitleFindings(page, titles) {
  const key = textKey(page.title);
  // The same address read at another viewport is the same page.
  const others = titles.filter(item => item.id !== page.id && item.path !== page.path && key !== '' && textKey(item.title) === key)
    .map(item => item.id).sort();

  if (others.length === 0) {
    return [];
  }

  return [{
    kind: 'page-title-duplicate', criteria: ['2.4.2'], severity: 'moderate', selector: 'title',
    measured: { title: String(page.title).trim(), shared: others.length, with: others.slice(0, 5).join(' ') },
    reason: `The title is the same as ${others.length} other page${others.length === 1 ? '\'s' : 's\''} of the site, so a tab or a history list cannot tell them apart`,
  }];
}

/**
 * A page's address as the ways to it are compared: its path with no trailing slash (`''` for the root), with no
 * query or hash, whatever the origin (a run of a local preview reads the production canonicals).
 *
 * @param {string} href The address.
 * @param {string} [base] The page it is read on, for a relative address.
 * @returns {string|null} The key, or `null` for an address that does not parse.
 */
export function pathKey(href, base) {
  try {
    return new URL(href, base).pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

/**
 * A page of a site as the ways to it are compared: the site's base address and the page's path joined as strings, as
 * the site opens it, so a base with a path of its own (`https://handsontable.com/docs`) keeps it.
 *
 * @param {string} path The page's path (`/blog/`).
 * @param {string} base The site's base address.
 * @returns {string|null} The key (`pathKey()`).
 */
export function pageKey(path, base) {
  return pathKey(`${base.replace(/\/+$/, '')}${path}`);
}

/**
 * The pages a page's main content links, read from its HTML: on the page's own site, with no hash (a place on a page),
 * as `pathKey()`s. A static list is read as served: hidden links are not told apart.
 *
 * @param {string} html The page's HTML.
 * @param {string} url The address it was served from.
 * @returns {Set<string>|null} The links, or `null` for a page with no main element.
 */
export function linksInMain(html, url) {
  const main = /<main\b[\s\S]*?<\/main>/i.exec(html)?.[0];

  if (main === undefined) {
    return null;
  }

  const origin = new URL(url).origin;
  const links = new Set();

  for (const [, raw] of main.matchAll(/<a\b[^>]*?\shref="([^"]*)"/gi)) {
    if (raw.trim() === '' || raw.trim().startsWith('#')) {
      continue;
    }
    try {
      const target = new URL(raw.replace(/&amp;/g, '&'), url);

      if (target.origin === origin && target.hash === '') {
        links.add(pathKey(target.href));
      }
    } catch {
      // An address that does not parse goes nowhere.
    }
  }

  return links;
}

/**
 * Whether a page is a numbered listing page of a collection's index (`/blog/2/` of `/blog/`).
 *
 * @param {string} key The page (`pathKey()`).
 * @param {string} root The collection's index (`pathKey()`).
 * @returns {boolean} The verdict.
 */
export function isListingPage(key, root) {
  return key.startsWith(`${root}/`) && /^\d+$/.test(key.slice(root.length + 1));
}

/**
 * The pages a page's main content links (`linksInMain()`), fetched. `false` for a page that is not there (404), `null`
 * for one that could not be read: it did not answer, or answered with something other than the site (a challenge page,
 * an interstitial: no title, or no word of the site's name).
 *
 * @param {string} url The page.
 * @param {string} siteName The site's name (`Handsontable DataGrid`); its first word must be in the page.
 * @param {typeof fetch} [fetchImpl] The fetch to use.
 * @returns {Promise<Set<string>|false|null>} The links.
 */
export async function fetchMainLinks(url, siteName, fetchImpl = fetch) {
  try {
    const response = await fetchImpl(url, { redirect: 'follow' });

    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);

      return response.status === 404 ? false : null;
    }

    const html = await response.text();

    if (!/<title[^>]*>/i.test(html) || !html.includes(siteName.split(' ')[0])) {
      return null;
    }

    return linksInMain(html, response.url || url);
  } catch {
    return null;
  }
}

/**
 * The pages a collection's index links: the collection's own page and its numbered listing pages, followed through
 * the pager one page at a time (from `/blog/2` only `/blog/3`), so a member whose address is a number (the demo
 * `/datagrid/demos/2048`) is listed but never read as a listing page. `false` for a collection with no index page
 * (404); `null` when a page of the index could not be read, or the cap was reached with pages still to read, so a
 * page it may list does not lose a way to a fetch that failed.
 *
 * @param {string} root The collection's index (`pathKey()`, `/blog`).
 * @param {(key: string) => Promise<Set<string>|false|null>} read Reads one page's main links (`fetchMainLinks()`).
 * @param {number} limit How many pages of the index to read at most.
 * @returns {Promise<Set<string>|false|null>} The links.
 */
export async function indexLinks(root, read, limit) {
  const links = new Set();
  let next = root;

  for (let number = 1; next !== null; number += 1) {
    if (number > limit) {
      return null;
    }

    const found = await read(next);

    if (found === false && next === root) {
      return false;
    }
    if (found === false || found === null) {
      return null;
    }

    const following = `${root}/${number + 1}`;

    next = found.has(following) ? following : null;
    found.forEach(link => links.add(link));
  }

  return links;
}

/**
 * The pages the reference page's navigation landmarks in its header and footer link, on its own site. Those are on
 * every page of the site, so a page they link is reached through them from anywhere, even where its own copy of the
 * link is an anchor on the page (a trial form's link on the form). A link with a hash goes to a place on a page, and
 * a placeholder (an empty href, a bare `#`) goes nowhere.
 *
 * @param {{url: string, chromeLinks: Array<{href: string, region?: string, placeholder?: boolean}>}} reference The
 *   reference page.
 * @returns {Set<string>} The page keys (`pathKey()`).
 */
export function navigationTargets(reference) {
  const origin = new URL(reference.url).origin;

  return new Set(reference.chromeLinks.filter(link => !link.placeholder && String(link.region ?? '').startsWith('nav ')).flatMap((link) => {
    try {
      const url = new URL(link.href, reference.url);

      return url.origin === origin && url.hash === '' ? [pathKey(url.href)] : [];
    } catch {
      return [];
    }
  }));
}

/**
 * The page a page stands for, when its canonical names another page the run reads: the same page under a second
 * address, whose ways are judged on that page (2.4.5). `null` for a page that is its own canonical, and for a
 * canonical on another site: only the page's own origin and the site's `origins` (its production address, which a
 * local preview's canonicals name) count.
 *
 * @param {{url: string, canonical?: string|null}} page The page.
 * @param {Set<string>} pages The keys of the pages the run reads.
 * @param {Iterable<string>} [origins] The site's other origins a canonical may name.
 * @returns {string|null} The canonical's key, or `null`.
 */
export function aliasOf(page, pages, origins = []) {
  if (!page.canonical) {
    return null;
  }

  let origin;

  try {
    origin = new URL(page.canonical, page.url).origin;
  } catch {
    return null;
  }
  if (origin !== new URL(page.url).origin && ![...origins].includes(origin)) {
    return null;
  }

  const canonical = pathKey(page.canonical, page.url);

  return canonical !== null && canonical !== pathKey(page.url) && pages.has(canonical) ? canonical : null;
}

/**
 * The 2.4.5 finding of a page with fewer than two ways to reach it: a navigation landmark that links it (on the page,
 * or on the reference page, whose header and footer every page repeats), the site map, the index of the collection
 * it belongs to (a blog's listing), and a site search.
 *
 * @param {{url?: string, inNavigation: boolean}} page The page.
 * @param {object} site The site's ways.
 * @param {boolean} site.search Whether the site has a search.
 * @param {Set<string>|null} [site.navigation] The pages the reference page's navigation links (`navigationTargets()`).
 * @param {Set<string>|null} [site.siteMap] The pages the site map links; `null` for a site with none.
 * @param {string|null} [site.siteMapPage] The site map's own page (`pathKey()`): the site map is a way only where the
 *   reference page's navigation links it, since a site map nothing links reaches nothing.
 * @param {Set<string>|null} [site.index] The pages the index of the page's collection links; `null` outside one.
 * @returns {object[]} The findings.
 */
export function waysFindings(page, { search, navigation = null, siteMap = null, siteMapPage = null, index = null }) {
  const key = page.url === undefined ? null : pathKey(page.url);
  const holds = targets => key !== null && targets !== null && targets.has(key);
  const mapReached = siteMapPage === null || (navigation !== null && navigation.has(siteMapPage));
  const ways = [
    ...(page.inNavigation || holds(navigation) ? ['navigation'] : []),
    ...(mapReached && holds(siteMap) ? ['site map'] : []),
    ...(holds(index) ? ['index'] : []),
    ...(search ? ['search'] : []),
  ];

  if (ways.length >= 2) {
    return [];
  }

  return [{
    kind: 'single-way', criteria: ['2.4.5'], severity: 'moderate', selector: 'body',
    measured: { ways: ways.join(' ') || 'none' },
    reason: `The page can be reached ${ways.length === 0 ? 'no way' : `one way only (${ways[0]})`} from the rest of the site; 2.4.5 asks for two`,
  }];
}

/**
 * The shared names of two lists in each list's order: what 3.2.3 and 3.2.6 compare, since a page may add or
 * leave out an item and keep the order.
 *
 * @param {string[]} a One list.
 * @param {string[]} b The other.
 * @returns {{a: string[], b: string[]}} Each list's items the other also holds, each once, in its order.
 */
function shared(a, b) {
  const inA = new Set(a);
  const inB = new Set(b);
  const once = list => list.filter((item, index) => list.indexOf(item) === index);

  return { a: once(a.filter(item => inB.has(item))), b: once(b.filter(item => inA.has(item))) };
}

/**
 * The consistency findings of a page against its site's reference page (3.2.3, 3.2.4, 3.2.6).
 *
 * - 3.2.3: in each navigation landmark of the header and the footer both pages have (by name), the links both
 *   hold come in the same order. One the reference has and the page lacks is advisory.
 * - 3.2.4: a link of the header or the footer that goes where a reference link in the same landmark goes carries one
 *   of the names the reference gives that target there.
 * - 3.2.6: the help controls both pages have come in the same order.
 *
 * @param {object} page The page.
 * @param {Record<string, string[]>} page.navigation The link names of each header and footer navigation landmark, by its name.
 * @param {Array<{name: string, href: string, region?: string}>} page.chromeLinks The links of the header and the footer,
 *   each with the landmark it sits in.
 * @param {string[]} page.helps The help controls' names, in reading order.
 * @param {string} page.url The page's address, which its links' targets are read from.
 * @param {object} reference The reference page, in the same shape.
 * @param {(href: string, here: string) => string} [normalizeHref] Maps a link's target, on the page at `here`, to the
 *   one it stands for on every page (on the docs, a path into the page's own framework to every framework's).
 * @returns {object[]} The findings.
 */
export function consistencyFindings(page, reference, normalizeHref = href => href) {
  const findings = [];

  for (const [name, links] of Object.entries(reference.navigation)) {
    if (!Object.hasOwn(page.navigation, name)) {
      findings.push({ kind: 'navigation-missing', criteria: ['3.2.3'], severity: 'advisory', selector: `nav "${name}"`,
        measured: { links: links.length }, reason: `The page has no "${name}" navigation, which the site's other pages repeat` });
      continue;
    }

    const order = shared(page.navigation[name].map(textKey), links.map(textKey));
    const at = order.a.findIndex((item, index) => item !== order.b[index]);

    if (at !== -1) {
      findings.push({ kind: 'navigation-order-differs', criteria: ['3.2.3'], severity: 'serious', selector: `nav "${name}"`,
        measured: { position: at + 1, here: order.a[at], reference: order.b[at] },
        reason: `The "${name}" navigation lists its links in another order than on the site's other pages` });
    }
  }

  // A target may carry several names on one page (a logo and a "Guides" link to the same root), so a link passes
  // when the reference has a link to its target under its name.
  const referenceNames = new Map();

  // One control is a target inside one landmark: the framework switcher's tab and the header's section link can both
  // point at the section a page is in and still be two controls. A link to the page it is on (the current framework's
  // tab, the current breadcrumb) points somewhere else on every page, so it identifies nothing across pages.
  const self = (link, url) => normalizeHref(link.href, url) === normalizeHref(url, url);

  for (const link of reference.chromeLinks.filter(item => !self(item, reference.url))) {
    const target = `${link.region ?? ''}|${normalizeHref(link.href, reference.url)}`;

    referenceNames.set(target, [...(referenceNames.get(target) ?? []), textKey(link.name)]);
  }

  const reported = new Set();

  for (const link of page.chromeLinks.filter(item => !self(item, page.url))) {
    const key = `${link.region ?? ''}|${normalizeHref(link.href, page.url)}`;
    const target = normalizeHref(link.href, page.url);
    const expected = referenceNames.get(key);

    if (expected !== undefined && !expected.includes(textKey(link.name)) && !reported.has(key)) {
      reported.add(key);
      findings.push({ kind: 'identification-differs', criteria: ['3.2.4'], severity: 'moderate', selector: `a[href="${target}"]`,
        measured: { here: String(link.name).trim().slice(0, 60), reference: expected.join(' | ').slice(0, 60) },
        reason: 'A link of the header or the footer goes where it goes on the site\'s other pages under another name' });
    }
  }

  const help = shared(page.helps.map(textKey), reference.helps.map(textKey));
  const helpAt = help.a.findIndex((item, index) => item !== help.b[index]);

  if (helpAt !== -1) {
    findings.push({ kind: 'help-order-differs', criteria: ['3.2.6'], severity: 'serious', selector: 'help',
      measured: { position: helpAt + 1, here: help.a[helpAt], reference: help.b[helpAt] },
      reason: 'The help controls come in another order than on the site\'s other pages' });
  }

  const missing = reference.helps.map(textKey).filter(name => !page.helps.map(textKey).includes(name));

  if (missing.length > 0) {
    findings.push({ kind: 'help-missing', criteria: ['3.2.6'], severity: 'advisory', selector: 'help',
      measured: { missing: missing.join(' | ').slice(0, 80) }, reason: 'A help control the site\'s other pages carry is not on this page' });
  }

  return findings;
}
