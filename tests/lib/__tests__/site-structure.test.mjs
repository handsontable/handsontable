import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aliasOf, consistencyFindings, duplicateTitleFindings, fetchMainLinks, indexLinks, isListingPage, linksInMain, navigationTargets,
  pageFindings, pageKey, pathKey, textKey, waysFindings } from '../site-structure.mjs';

// tests/AGENTS.md ("A11y: the site checks beyond axe", page structure): the verdicts behind 1.3.1, 2.4.1, 2.4.2,
// 2.4.4, 2.4.5, 2.4.6, 3.1.1, 3.2.3, 3.2.4 and 3.2.6 on a site's pages.

const SITE = { name: 'Handsontable DataGrid' };
const page = (fields = {}) => ({
  title: 'Rows sorting | Handsontable DataGrid',
  lang: 'en',
  mainLang: 'en',
  headings: [{ level: 1, name: 'Rows sorting', inMain: true }, { level: 2, name: 'Overview', inMain: true }],
  landmarks: [{ role: 'banner', name: '', top: true }, { role: 'navigation', name: 'Main', top: false }, { role: 'main', name: '', top: true },
    { role: 'contentinfo', name: '', top: true }],
  skipLinks: [{ name: 'Skip to content', href: '#_top', targetExists: true, targetInMain: true }],
  links: [{ name: 'Guides' }, { name: 'Sorting API' }],
  ...fields,
});
const kinds = findings => findings.map(finding => finding.kind).sort();

test('a page with a title, a language, one main heading, a main landmark and a skip link has no finding', () => {
  assert.deepEqual(pageFindings(page(), SITE), []);
});

test('2.4.2: no title, a title of the site alone, and, advisory, a title without the main heading', () => {
  assert.deepEqual(kinds(pageFindings(page({ title: '  ' }), SITE)), ['page-title-missing']);
  assert.deepEqual(kinds(pageFindings(page({ title: 'Handsontable DataGrid' }), SITE)), ['page-title-bare']);
  assert.deepEqual(pageFindings(page({ title: 'Handsontable DataGrid' }), { ...SITE, home: true }), [], 'the home page may carry the name alone');

  const differs = pageFindings(page({ title: 'Sorting | Handsontable DataGrid', headings: [{ level: 1, name: 'Order the rows', inMain: true }] }), SITE);

  assert.deepEqual(kinds(differs), ['page-title-differs-from-heading']);
  assert.equal(differs[0].severity, 'advisory');
  assert.deepEqual(pageFindings(page({ title: 'Rows sorting – Handsontable DataGrid' }), SITE), [], 'an en dash separates too');
});

test('2.4.2: a title another page shares, unless it is the same address at another viewport', () => {
  const titles = [
    { id: 'js-a', path: '/a/', title: 'Accessibility | Handsontable DataGrid' },
    { id: 'react-a', path: '/r/a/', title: 'Accessibility | Handsontable DataGrid' },
    { id: 'chrome-a', path: '/a/', title: 'Accessibility | Handsontable DataGrid' },
    { id: 'js-b', path: '/b/', title: 'Other | Handsontable DataGrid' },
  ];
  const [finding] = duplicateTitleFindings({ id: 'js-a', path: '/a/', title: 'Accessibility | Handsontable DataGrid' }, titles);

  assert.equal(finding.kind, 'page-title-duplicate');
  assert.deepEqual(finding.measured, { title: 'Accessibility | Handsontable DataGrid', shared: 1, with: 'react-a' });
  assert.deepEqual(duplicateTitleFindings({ id: 'js-b', path: '/b/', title: 'Other | Handsontable DataGrid' }, titles), []);
});

test('3.1.1: no lang, a lang that is no language tag, and main content in another primary language', () => {
  assert.deepEqual(kinds(pageFindings(page({ lang: null }), SITE)), ['page-lang-missing']);
  assert.deepEqual(kinds(pageFindings(page({ lang: 'english' }), SITE)), ['page-lang-invalid']);
  assert.deepEqual(kinds(pageFindings(page({ mainLang: 'pl' }), SITE)), ['page-lang-differs-from-content']);
  assert.deepEqual(pageFindings(page({ lang: 'en-US', mainLang: 'en' }), SITE), [], 'a region subtag is the same language');
  assert.deepEqual(pageFindings(page({ lang: 'en-US-x-hot', mainLang: 'en' }), SITE), [], 'a private-use singleton is a valid tag');
  assert.deepEqual(kinds(pageFindings(page({ lang: 'en--US' }), SITE)), ['page-lang-invalid'], 'an empty subtag is not');
});

test('1.3.1 and 2.4.6: no main heading, an empty heading, and, advisory, several main headings or a skipped level', () => {
  assert.deepEqual(kinds(pageFindings(page({ headings: [{ level: 2, name: 'Overview', inMain: true }] }), SITE)), ['heading-h1-missing']);
  assert.deepEqual(kinds(pageFindings(page({ headings: [{ level: 1, name: 'Rows sorting', inMain: true }, { level: 2, name: ' ', inMain: true }] }), SITE)),
    ['heading-empty']);

  const skipped = pageFindings(page({ headings: [{ level: 2, name: 'On this page', inMain: false }, { level: 1, name: 'Rows sorting', inMain: true },
    { level: 3, name: 'Deep', inMain: true }, { level: 3, name: 'Deeper', inMain: true }, { level: 1, name: 'Again', inMain: true }] }), SITE);

  assert.deepEqual(kinds(skipped), ['heading-h1-multiple', 'heading-level-skipped']);
  assert.ok(skipped.every(finding => finding.severity === 'advisory'));
  assert.equal(skipped.find(finding => finding.kind === 'heading-level-skipped').step, 'h1 to h3', 'a heading outside main is not part of the outline');
});

test('1.3.1: no main landmark, several, a repeated banner, and two landmarks of one role under one name', () => {
  const landmarks = page().landmarks;

  assert.deepEqual(kinds(pageFindings(page({ landmarks: landmarks.filter(item => item.role !== 'main') }), SITE)), ['landmark-main-missing']);
  assert.deepEqual(kinds(pageFindings(page({ landmarks: [...landmarks, { role: 'main', name: '', top: true }] }), SITE)), ['landmark-main-multiple']);
  assert.deepEqual(kinds(pageFindings(page({ landmarks: [...landmarks, { role: 'banner', name: '', top: true }] }), SITE)), ['landmark-repeated']);
  assert.deepEqual(pageFindings(page({ landmarks: [...landmarks, { role: 'banner', name: '', top: false }] }), SITE), [],
    'a header inside another landmark is not the page\'s banner');

  const repeated = pageFindings(page({ landmarks: [...landmarks, { role: 'complementary', name: 'Tip', top: false },
    { role: 'complementary', name: 'Tip', top: false }, { role: 'navigation', name: 'Footer', top: false }] }), SITE);

  assert.deepEqual(kinds(repeated), ['landmark-name-repeated']);
  assert.equal(repeated[0].step, '"Tip"');
});

test('2.4.1: a skip link to nothing, one to outside main, and a page with no way to bypass its blocks', () => {
  assert.deepEqual(kinds(pageFindings(page({ skipLinks: [{ name: 'Skip', href: '#x', targetExists: false, targetInMain: false }] }), SITE)),
    ['skip-link-target-missing']);
  assert.deepEqual(kinds(pageFindings(page({ skipLinks: [{ name: 'Skip', href: '#nav', targetExists: true, targetInMain: false }] }), SITE)),
    ['skip-link-target-outside-main']);
  assert.deepEqual(pageFindings(page({ skipLinks: [] }), SITE), [], 'a main landmark bypasses the blocks on its own');
  assert.deepEqual(kinds(pageFindings(page({ skipLinks: [], landmarks: [] }), SITE)), ['bypass-missing', 'landmark-main-missing']);
});

test('2.4.4: a link name that says nothing on its own is advisory, one finding per name with its count', () => {
  const findings = pageFindings(page({ links: [{ name: 'Read more' }, { name: 'read more…' }, { name: 'Here' }, { name: 'Sorting API' }] }), SITE);

  assert.deepEqual(findings.map(finding => [finding.kind, finding.step, finding.measured.count, finding.severity]),
    [['link-name-generic', '"read more"', 2, 'advisory'], ['link-name-generic', '"here"', 1, 'advisory']]);
});

test('2.4.5: navigation and search are two ways; one of them alone is a finding', () => {
  assert.deepEqual(waysFindings({ inNavigation: true }, { search: true }), []);
  assert.deepEqual(waysFindings({ inNavigation: true }, { search: false }).map(finding => finding.measured.ways), ['navigation']);
  assert.deepEqual(waysFindings({ inNavigation: false }, { search: false }).map(finding => finding.measured.ways), ['none']);
});

test('2.4.5: the site map, a collection\'s index and the reference page\'s navigation are ways too', () => {
  const post = { url: 'https://site.test/blog/a-post/', inNavigation: false };
  const ways = (page, site) => waysFindings(page, { search: false, ...site }).map(finding => finding.measured.ways);

  assert.deepEqual(ways(post, { siteMap: new Set(['/blog/a-post']), index: new Set(['/blog/a-post']) }), []);
  assert.deepEqual(ways(post, { siteMap: new Set(['/blog/a-post']), index: new Set(['/blog/other']) }), ['site map']);
  assert.deepEqual(ways(post, { index: new Set(['/blog/a-post']) }), ['index']);
  // The page's own navigation may not link it (a trial form's link is an anchor on the form itself): the reference
  // page's navigation, the same header and footer, does.
  assert.deepEqual(ways({ url: 'https://site.test/evaluation/', inNavigation: false },
    { navigation: new Set(['/evaluation']), siteMap: new Set(['/evaluation']) }), []);
  assert.deepEqual(ways({ url: 'https://site.test/evaluation/', inNavigation: true },
    { navigation: new Set(['/evaluation']) }), ['navigation']);
  assert.deepEqual(ways({ url: 'https://site.test/', inNavigation: false }, { siteMap: new Set(['']), search: true }), []);
});

test('2.4.5: the reference page\'s navigation targets are its header\'s and footer\'s navigation links on its site', () => {
  const reference = {
    url: 'https://site.test/',
    chromeLinks: [
      { name: 'Pricing', href: 'https://site.test/pricing/', region: 'nav "Footer"' },
      { name: 'Start a trial', href: 'https://site.test/evaluation/?trial_source=home', region: 'nav "Footer"' },
      { name: 'Try now', href: 'https://site.test/contact/', region: 'banner' },
      { name: 'GitHub', href: 'https://github.com/handsontable/', region: 'nav "Footer"' },
      { name: 'Jump', href: 'https://site.test/#top', region: 'nav "Footer"' },
      { name: 'Menu', href: 'https://site.test/', region: 'nav "Main"', placeholder: true },
    ],
  };

  assert.deepEqual([...navigationTargets(reference)].sort(), ['/evaluation', '/pricing']);
});

test('2.4.5: a page whose canonical is another page the run reads is that page under a second address', () => {
  const pages = new Set(['/datagrid/demos', '/blog']);

  const origins = ['https://handsontable.com'];

  // A local preview reads production's canonicals: the site's production origin is the site's own.
  assert.equal(aliasOf({ url: 'http://localhost:4411/datagrid/demos/bulk-data-entry/',
    canonical: 'https://handsontable.com/datagrid/demos/' }, pages, origins), '/datagrid/demos');
  assert.equal(aliasOf({ url: 'https://handsontable.com/hyperformula/demos/pricing-model/',
    canonical: '/datagrid/demos/' }, pages), '/datagrid/demos', 'a relative canonical is on the page\'s own origin');
  // A canonical on another site names no page of this run, whatever its path.
  assert.equal(aliasOf({ url: 'http://localhost:4411/datagrid/demos/bulk-data-entry/',
    canonical: 'https://handsontable.com/datagrid/demos/' }, pages), null);
  assert.equal(aliasOf({ url: 'https://handsontable.com/x/', canonical: 'https://elsewhere.test/blog/' }, pages, origins), null);
  assert.equal(aliasOf({ url: 'https://site.test/blog/', canonical: 'https://site.test/blog/' }, pages), null);
  assert.equal(aliasOf({ url: 'https://site.test/x/', canonical: 'https://site.test/elsewhere/' }, pages), null);
  assert.equal(aliasOf({ url: 'https://site.test/x/', canonical: null }, pages), null);
  assert.equal(pathKey('https://site.test/blog/2/?page=1#top'), '/blog/2');
  assert.equal(pathKey('/', 'https://site.test/blog/'), '');
  assert.equal(pageKey('/javascript-data-grid/sorting/', 'https://handsontable.com/docs/'), '/docs/javascript-data-grid/sorting');
});

test('2.4.5: the site map is a way only where the reference page\'s navigation links it', () => {
  const post = { url: 'https://site.test/blog/a-post/', inNavigation: false };
  const ways = site => waysFindings(post, { search: false, index: new Set(['/blog/a-post']), siteMap: new Set(['/blog/a-post']),
    siteMapPage: '/sitemap', ...site }).map(finding => finding.measured.ways);

  assert.deepEqual(ways({ navigation: new Set(['/sitemap']) }), []);
  assert.deepEqual(ways({ navigation: new Set(['/pricing']) }), ['index']);
  assert.deepEqual(ways({ navigation: null }), ['index']);
});

test('2.4.5: a main content\'s links are its own site\'s pages, with no place on a page and no placeholder', () => {
  const html = `<header><a href="/pricing/">Pricing</a></header><main id="m">
    <a class="x" href="/blog/a-post/">A post</a> <a href="https://site.test/blog/2/?tab=a&amp;b=c">2</a>
    <a href="#section">Jump</a> <a href="">Nothing</a> <a href="/blog/#top">Top</a>
    <a href="https://elsewhere.test/blog/">Elsewhere</a> <a href="relative/">Relative</a></main>`;

  assert.deepEqual([...linksInMain(html, 'https://site.test/blog/')].sort(), ['/blog/2', '/blog/a-post', '/blog/relative']);
  assert.equal(linksInMain('<body><a href="/x/">x</a></body>', 'https://site.test/'), null);
});

test('2.4.5: a collection\'s numbered listing pages are its index; its other pages are not', () => {
  assert.equal(isListingPage('/blog/2', '/blog'), true);
  assert.equal(isListingPage('/blog/12', '/blog'), true);
  assert.equal(isListingPage('/blog/a-post', '/blog'), false);
  assert.equal(isListingPage('/blog/category/datagrid', '/blog'), false);
  assert.equal(isListingPage('/blog/2/extra', '/blog'), false);
  assert.equal(isListingPage('/blogs/2', '/blog'), false);
  assert.equal(isListingPage('/blog12', '/blog'), false);
});

test('2.4.5: an index is read through its pager, one listing page at a time', async() => {
  const site = {
    '/blog': new Set(['/blog/a', '/blog/2', '/blog/3']),
    '/blog/2': new Set(['/blog/b', '/blog/3']),
    '/blog/3': new Set(['/blog/c']),
  };
  const reads = [];
  const read = async(key) => {
    reads.push(key);

    return site[key] ?? false;
  };

  assert.deepEqual([...await indexLinks('/blog', read, 10)].sort(), ['/blog/2', '/blog/3', '/blog/a', '/blog/b', '/blog/c']);
  assert.deepEqual(reads, ['/blog', '/blog/2', '/blog/3'], '/blog/3 is read once, from /blog/2, never from the root');
});

test('2.4.5: a member whose address is a number is listed, never read as a listing page', async() => {
  const reads = [];
  const read = async(key) => {
    reads.push(key);

    return key === '/datagrid/demos' ? new Set(['/datagrid/demos/2048', '/datagrid/demos/grid']) : new Set(['/datagrid/demos/hidden']);
  };
  const links = await indexLinks('/datagrid/demos', read, 10);

  assert.deepEqual(reads, ['/datagrid/demos']);
  assert.deepEqual([...links].sort(), ['/datagrid/demos/2048', '/datagrid/demos/grid']);
});

test('2.4.5: an index with no page is no way, and one read in part is unknown', async() => {
  assert.equal(await indexLinks('/blog', async() => false, 10), false, 'no index page (404)');
  assert.equal(await indexLinks('/blog', async key => (key === '/blog' ? new Set(['/blog/2']) : null), 10), null, 'a listing page failed');
  assert.equal(await indexLinks('/blog', async key => (key === '/blog' ? new Set(['/blog/2']) : false), 10), null, 'a listing page is gone');

  const endless = async key => new Set([`/blog/${Number(key.split('/')[2] ?? 1) + 1}`]);

  assert.equal(await indexLinks('/blog', endless, 3), null, 'the cap reached with pages still to read');
});

test('2.4.5: a fetched page\'s main links, and what counts as not there or not read', async() => {
  const respond = (status, body = '', url = 'https://site.test/sitemap/') => async() => ({
    ok: status >= 200 && status < 300, status, url, text: async() => body, body: { cancel: async() => undefined },
  });
  const page = '<title>Site map | Handsontable</title><main><a href="/pricing/">Pricing</a></main>';

  assert.deepEqual([...await fetchMainLinks('https://site.test/sitemap/', 'Handsontable DataGrid', respond(200, page))], ['/pricing']);
  assert.equal(await fetchMainLinks('https://site.test/sitemap/', 'Handsontable DataGrid', respond(404)), false);
  assert.equal(await fetchMainLinks('https://site.test/sitemap/', 'Handsontable DataGrid', respond(503)), null);
  assert.equal(await fetchMainLinks('https://site.test/sitemap/', 'Handsontable DataGrid',
    respond(200, '<title>Just a moment...</title><main></main>')), null, 'a challenge page is not the site');
  assert.equal(await fetchMainLinks('https://site.test/sitemap/', 'Handsontable DataGrid', async() => {
    throw new Error('offline');
  }), null);
});

const chrome = (fields = {}) => ({
  url: 'https://docs.test/docs/javascript-data-grid/sorting/',
  navigation: { 'Main navigation': ['Guides', 'API', 'Recipes', 'Updates'] },
  chromeLinks: [{ name: 'Guides', href: 'https://docs.test/docs/javascript-data-grid/' }, { name: 'Handsontable DataGrid', href: 'https://docs.test/docs/javascript-data-grid/' },
    { name: 'Contact', href: 'https://docs.test/contact/' }],
  helps: ['Support', 'Open docs assistant', 'Contact'],
  ...fields,
});
const FRAMEWORK = /\/(?:javascript|react)-data-grid/;
const normalize = (href, here) => {
  const own = FRAMEWORK.exec(new URL(here).pathname)?.[0];
  const url = new URL(href, here);

  return own && url.pathname.includes(own) ? url.pathname.replace(own, '/<framework>') : url.pathname;
};

test('3.2.3: the shared links of a header navigation in another order; a link added or left out keeps the order', () => {
  assert.deepEqual(consistencyFindings(chrome({ navigation: { 'Main navigation': ['Guides', 'API', 'Blog', 'Updates'] } }), chrome(), normalize), []);

  const [finding] = consistencyFindings(chrome({ navigation: { 'Main navigation': ['API', 'Guides', 'Recipes', 'Updates'] } }), chrome(), normalize);

  assert.equal(finding.kind, 'navigation-order-differs');
  assert.deepEqual(finding.measured, { position: 1, here: 'api', reference: 'guides' });

  const missing = consistencyFindings(chrome({ navigation: {} }), chrome(), normalize);

  assert.deepEqual(missing.map(item => [item.kind, item.severity]), [['navigation-missing', 'advisory']]);
});

test('3.2.4: a target under a name the reference never gives it; a page in another framework is the same target', () => {
  const react = chrome({ url: 'https://docs.test/docs/react-data-grid/sorting/',
    chromeLinks: [{ name: 'Guides', href: 'https://docs.test/docs/react-data-grid/' }, { name: 'Get in touch', href: 'https://docs.test/contact/' }] });
  const findings = consistencyFindings(react, chrome(), normalize);

  assert.deepEqual(findings.map(item => [item.kind, item.selector, item.measured.here]), [['identification-differs', 'a[href="/contact/"]', 'Get in touch']]);
  assert.deepEqual(consistencyFindings(chrome(), chrome(), normalize), [], 'a page agrees with itself, a target with two names included');

  const switcher = chrome({ chromeLinks: [{ name: 'Switch to JavaScript', href: 'https://docs.test/docs/javascript-data-grid/', region: 'banner' }] });

  assert.deepEqual(consistencyFindings(switcher, chrome({ chromeLinks: [{ name: 'Guides', href: 'https://docs.test/docs/javascript-data-grid/', region: 'nav "Main navigation"' }] }), normalize), [],
    'two controls in two landmarks may point at one place under two names');

  const recipes = chrome({ url: 'https://docs.test/docs/javascript-data-grid/recipes/',
    chromeLinks: [{ name: 'Switch to JavaScript', href: 'https://docs.test/docs/javascript-data-grid/recipes/', region: 'banner' }] });

  assert.deepEqual(consistencyFindings(recipes, chrome({ chromeLinks: [{ name: 'Recipes', href: 'https://docs.test/docs/javascript-data-grid/recipes/', region: 'banner' }] }), normalize), [],
    'a link to the page it is on identifies nothing across pages');
});

test('3.2.6: the help controls in another order is a finding; one the page lacks is advisory', () => {
  const [order] = consistencyFindings(chrome({ helps: ['Open docs assistant', 'Support', 'Contact'] }), chrome(), normalize);

  assert.equal(order.kind, 'help-order-differs');
  assert.equal(order.criteria[0], '3.2.6');

  const missing = consistencyFindings(chrome({ helps: ['Support', 'Contact'] }), chrome(), normalize);

  assert.deepEqual(missing.map(item => [item.kind, item.severity]), [['help-missing', 'advisory']]);
});

test('text is compared without case or spacing', () => {
  assert.equal(textKey('  Rows\n  Sorting '), 'rows sorting');
});
