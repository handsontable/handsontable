import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const script = fs.readFileSync(path.join(REPO_ROOT, '.github/scripts/generate-nuget-package.mjs'), 'utf8');

test('the NuGet package declares an icon and packs that file at the package root', () => {
  const icon = script.match(/<icon>([^<]+)<\/icon>/)?.[1];

  assert.ok(icon, 'the nuspec has no <icon> element');

  const source = [...script.matchAll(/<file src="([^"]+)" target="" \/>/g)]
    .map(match => match[1])
    .find(src => path.posix.basename(src) === icon);

  assert.ok(source, `no <file> entry packs ${icon} at the package root`);

  const image = fs.readFileSync(path.join(REPO_ROOT, source));

  assert.equal(image.subarray(1, 4).toString('latin1'), 'PNG');
  assert.ok(image.length <= 1024 * 1024, 'nuget.org rejects icons over 1 MB');
});
