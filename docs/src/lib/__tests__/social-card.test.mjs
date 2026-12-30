import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { cardSvg, layoutTitle, listCardPages, loadFonts, renderCards } from '../social-card.mjs';
import { SOCIAL_IMAGE } from '../social-image.mjs';

const docsRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/**
 * A font whose glyphs are all half an em wide squares, so every expected width is a plain product.
 * It has no glyph for `missing`.
 */
function fakeFont(missing = '') {
  return {
    unitsPerEm: 1000,
    hasGlyphForCodePoint: codePoint => !missing.includes(String.fromCodePoint(codePoint)),
    glyphsForString: text => [...text].map(() => ({
      advanceWidth: 500,
      path: { toSVG: () => 'M0 0L500 0L500 700L0 700Z' },
    })),
  };
}

const fonts = { serif: fakeFont(), sans: fakeFont() };

const text = layout => layout.lines.map(line => line.words.map(word => word.text).join(' '));

async function withTempDir(run) {
  const dir = await mkdtemp(join(tmpdir(), 'social-card-'));

  try {
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function warnings() {
  const messages = [];

  return { messages, warn: message => messages.push(message) };
}

test('boxes the last word only, and the whole of a one-word title', () => {
  const words = layoutTitle('Read the docs', fonts).lines.flatMap(line => line.words);

  assert.deepEqual(words.map(word => [word.text, word.boxed]), [['Read', false], ['the', false], ['docs', true]]);
  assert.deepEqual(
    layoutTitle('Installation', fonts).lines.flatMap(line => line.words).map(word => [word.text, word.boxed]),
    [['Installation', true]]
  );
});

test('takes the first size that fits the column within its line cap', () => {
  // A word of n letters is n * size / 2 wide, and the column is 610 px.
  assert.deepEqual([layoutTitle('Read the docs', fonts).size, text(layoutTitle('Read the docs', fonts))],
    [80, ['Read the docs']]);

  // Three lines at 80 and at 76, where two are allowed; three are allowed from 68.
  const three = layoutTitle('Abcdefghijkl abcdefghijkl abcdefghijkl', fonts);

  assert.deepEqual([three.size, three.lines.length], [68, 3]);

  // Four lines from 68 to 60, where three are allowed; four are allowed from 54.
  const four = layoutTitle('Abcdefghijkl abcdefghijkl abcdefghijkl abcdefghijkl', fonts);

  assert.deepEqual([four.size, four.lines.length], [54, 4]);
});

test('no word leaves the column', () => {
  const layout = layoutTitle('Run Handsontable in a Salesforce Lightning Web Component', fonts);

  for (const { words } of layout.lines) {
    const last = words.at(-1);

    assert.ok(last.x + last.width <= 610, `${last.text} ends at ${last.x + last.width}`);
  }
});

test('rejects a title it cannot draw', () => {
  assert.throws(() => layoutTitle('a'.repeat(60), fonts), /does not fit/);
  assert.throws(() => layoutTitle('Column → sorting', { serif: fakeFont('→'), sans: fakeFont() }), /no glyph for "→"/);
  // The boxed last word is drawn with the other font.
  assert.throws(() => layoutTitle('Column →', { serif: fakeFont(), sans: fakeFont('→') }), /no glyph for "→"/);
});

test('draws one selection box with four handles', () => {
  const svg = cardSvg(layoutTitle('Column sorting', fonts));

  assert.equal(svg.match(/<rect /g).length, 5);
  assert.match(svg, /^<svg [^>]*width="1160" height="600"/);
});

test('draws every letter of the title, scaled to the size and flipped upright', () => {
  const layout = layoutTitle('Column sorting', fonts);
  const scale = layout.size / 1000;
  const letters = cardSvg(layout).match(/<path transform="translate\([\d.]+ [\d.]+\) scale\([^)]+\)" d="M[^"]+"\/>/g);

  assert.equal(letters.length, 'Columnsorting'.length);
  assert.ok(letters.every(letter => letter.includes(`scale(${scale} ${-scale})`)));
});

test('the background matches the declared image size', async() => {
  const { width, height } = await sharp(join(docsRoot, 'src/assets/social-card-background.png')).metadata();

  assert.deepEqual([width, height], [SOCIAL_IMAGE.width, SOCIAL_IMAGE.height]);
});

test('lists the pages that get a card', async() => {
  await withTempDir(async(dir) => {
    const files = {
      'index.md': '---\ntitle: Root\npermalink: /root\n---\n',
      'landing.md': '---\ntitle: Landing\npermalink: /\n---\n',
      'guides/sorting.md': '---\ntitle: Column sorting\npermalink: /column-sorting\n---\n',
      'guides/no-permalink.md': '---\ntitle: Partial\n---\n',
      'guides/_partial.md': '---\ntitle: Partial\npermalink: /partial\n---\n',
      'guides/no-title.md': '---\npermalink: /untitled\n---\n',
      'guides/own.md': '---\ntitle: Own\npermalink: /own\nhead:\n  - tag: meta\n    attrs:\n'
        + '      property: og:image\n      content: https://handsontable.com/own.png\n---\n',
    };

    for (const [name, content] of Object.entries(files)) {
      await mkdir(dirname(join(dir, name)), { recursive: true });
      await writeFile(join(dir, name), content);
    }

    assert.deepEqual(listCardPages(dir), [{ slug: 'column-sorting', title: 'Column sorting' }]);
  });
});

test('writes a card per page, and the cover for a title it cannot draw', async() => {
  await withTempDir(async(dir) => {
    const logger = warnings();

    await renderCards({
      pages: [{ slug: 'api/filters', title: 'Filters' }, { slug: 'broken', title: 'a'.repeat(60) }],
      outDir: dir,
      getFonts: async() => fonts,
      logger,
    });

    const card = await sharp(join(dir, 'social/api/filters.jpg')).metadata();
    const cover = await sharp(join(docsRoot, 'public', SOCIAL_IMAGE.file)).flatten().raw().toBuffer();
    const broken = await sharp(join(dir, 'social/broken.jpg')).raw().toBuffer();

    assert.deepEqual([card.format, card.width, card.height], ['jpeg', SOCIAL_IMAGE.width, SOCIAL_IMAGE.height]);
    assert.ok(meanDifference(broken, cover) < 3, 'the broken title shows the cover');
    assert.ok(meanDifference(await sharp(join(dir, 'social/api/filters.jpg')).raw().toBuffer(), cover) > 3);
    assert.equal(logger.messages.length, 1);
    assert.match(logger.messages[0], /broken/);
  });
});

test('writes the cover for every page when the fonts cannot be loaded', async() => {
  await withTempDir(async(dir) => {
    const logger = warnings();

    await renderCards({
      pages: [{ slug: 'one', title: 'One' }, { slug: 'two', title: 'Two' }],
      outDir: dir,
      getFonts: async() => { throw new Error('HTTP 503'); },
      logger,
    });

    const one = await readFile(join(dir, 'social/one.jpg'));

    assert.deepEqual(await readFile(join(dir, 'social/two.jpg')), one);
    assert.equal((await sharp(one).metadata()).width, SOCIAL_IMAGE.width);
    assert.equal(logger.messages.length, 1);
    assert.match(logger.messages[0], /HTTP 503/);
  });
});

test('retries a font download and gives up after three attempts', async() => {
  let calls = 0;
  const failing = async() => {
    calls += 1;

    return new Response(null, { status: 503 });
  };

  await assert.rejects(loadFonts({ fetchImpl: failing, retryDelay: 0, urls: { serif: 'https://example.test/a.woff' } }),
    /HTTP 503/);
  assert.equal(calls, 3);
});

test('loads both brand fonts when a download works on the second attempt', async() => {
  const calls = [];
  const flaky = async(url) => {
    calls.push(url);

    if (calls.filter(call => call === url).length === 1) {
      throw new TypeError('fetch failed', { cause: new Error('ECONNRESET') });
    }

    return new Response(`font at ${url}`);
  };

  assert.deepEqual(await loadFonts({ fetchImpl: flaky, retryDelay: 0, parse: String }), {
    serif: 'font at https://handsontable.com/fonts/exposure/exposure.woff',
    sans: 'font at https://handsontable.com/fonts/aeonik/aeonik-medium.woff',
  });
  assert.equal(calls.length, 4);
});

test('names the network error behind a failed download', async() => {
  const offline = async() => {
    throw new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND') });
  };

  await assert.rejects(loadFonts({ fetchImpl: offline, retryDelay: 0 }), /fetch failed: getaddrinfo ENOTFOUND/);
});

/**
 * The mean per-channel difference of two raw images of the same size.
 */
function meanDifference(a, b) {
  assert.equal(a.length, b.length);

  let sum = 0;

  for (let i = 0; i < a.length; i += 1) sum += Math.abs(a[i] - b[i]);

  return sum / a.length;
}
