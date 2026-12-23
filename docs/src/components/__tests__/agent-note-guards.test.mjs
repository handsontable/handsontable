import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { AGENT_NOTE_HTML_COMMENT, AGENT_NOTE_TEXT } from '../../agent-note.mjs';

const sourcePath = fileURLToPath(new URL('../../agent-note.mjs', import.meta.url));
const source = readFileSync(sourcePath, 'utf8');

test('agent-note.mjs stays a leaf module: no imports', () => {
  // Head.astro embeds this module on every rendered page. An import here can
  // (transitively) pull sidebar.mjs — whose createRequire(import.meta.url)
  // breaks inside the prerender bundle — which is why the module declares
  // itself import-free. Pin that so a convenience import does not regress it.
  assert.ok(!/^\s*import\b/m.test(source), 'agent-note.mjs must not import anything');
  assert.ok(!source.includes('require('), 'agent-note.mjs must not require anything');
});

test('the HTML-comment form is one well-formed comment with no inner --', () => {
  assert.ok(AGENT_NOTE_HTML_COMMENT.startsWith('<!-- '));
  assert.ok(AGENT_NOTE_HTML_COMMENT.endsWith(' -->'));

  // A -- sequence inside an HTML comment terminates it early, spilling the
  // rest as page content. This is why the HTML form carries no CLI flags.
  const inner = AGENT_NOTE_HTML_COMMENT.slice('<!--'.length, -'-->'.length);

  assert.ok(!inner.includes('--'), 'the comment body must not contain "--"');
});

test('both forms tell an agent to send the user to the trial and the sponsored license pages', () => {
  for (const note of [AGENT_NOTE_TEXT, AGENT_NOTE_HTML_COMMENT]) {
    // Compare whole URLs from the note, not substrings: an exact match is what
    // the test means, and CodeQL flags a URL passed to includes() as sanitization.
    const urls = new Set((note.match(/https:\/\/[^\s),]+/g) ?? []).map(url => url.replace(/[.,;]+$/, '')));

    assert.ok(note.includes('license key'), 'the note must say a license key is needed');
    assert.ok(urls.has('https://handsontable.com/evaluation/'), 'the note must link the free trial');
    assert.ok(urls.has('https://handsontable.com/sponsorship/'), 'the note must link the sponsored license');
  }
});
