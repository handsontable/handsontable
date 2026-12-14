import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLog, untestedCommits } from '../rc-untested-commits.mjs';

const BOT = 'github-actions[bot]';
const commit = (author, subject, sha = 'a1b2c3d4e5') => ({ sha, author, subject });

test('a branch that did not move since the dispatch has no untested commit', () => {
  assert.deepEqual(untestedCommits([], '19.1.0'), []);
});

test('the version bump of an earlier RC run is not an untested commit', () => {
  const commits = [commit(BOT, '19.1.0-rc4'), commit(BOT, '19.1.0-rc10')];

  assert.deepEqual(untestedCommits(commits, '19.1.0'), []);
});

test('a merge that landed after the dispatch is an untested commit', () => {
  const merge = commit('A Developer', 'Fix the column resize handle (#14600)');

  assert.deepEqual(untestedCommits([commit(BOT, '19.1.0-rc4'), merge], '19.1.0'), [merge]);
});

test('a commit that only looks like a bump is an untested commit', () => {
  const byHand = commit('A Developer', '19.1.0-rc4');
  const otherVersion = commit(BOT, '19.2.0-rc1');
  const stable = commit(BOT, '19.1.0');
  const withSuffix = commit(BOT, '19.1.0-rc4 and a fix');
  const dotsAreDots = commit(BOT, '19x1y0-rc4');

  assert.deepEqual(untestedCommits([byHand, otherVersion, stable, withSuffix, dotsAreDots], '19.1.0'),
    [byHand, otherVersion, stable, withSuffix, dotsAreDots]);
});

test('parseLog reads the tab-separated git log lines, and keeps a tab inside a subject', () => {
  const log = `a1b2c3d4e5\t${BOT}\t19.1.0-rc4\nf6e7d8c9b0\tA Developer\tFix a\ttab\n\n`;

  assert.deepEqual(parseLog(log), [
    { sha: 'a1b2c3d4e5', author: BOT, subject: '19.1.0-rc4' },
    { sha: 'f6e7d8c9b0', author: 'A Developer', subject: 'Fix a\ttab' },
  ]);
});
