import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromBase64, pipe, toBase64 } from '../src/bytes.js';
import { checkPath, firstFolderClash, isSafePath, newFilePath } from '../src/paths.js';

test('bytes: base64 round trip, above one 32 KiB block', () => {
  assert.equal(toBase64(new TextEncoder().encode('Solstice')), 'U29sc3RpY2U=');
  const big = Uint8Array.from({ length: 70000 }, (_, i) => (i * 7) & 0xff);
  assert.deepEqual(fromBase64(toBase64(big)), big);
  assert.throws(() => fromBase64('not base64!'));
});

test('bytes: pipe compresses, decompresses and stops above the limit', async () => {
  const data = new Uint8Array(100000).fill(65);
  const packed = await pipe(data, new CompressionStream('deflate-raw'));
  assert.ok(packed.length < 1000);
  assert.deepEqual(await pipe(packed, new DecompressionStream('deflate-raw')), data);
  await assert.rejects(
    pipe(packed, new DecompressionStream('deflate-raw'), { limit: 1000 }),
    /output larger than 1000 bytes/,
  );
  await assert.rejects(
    pipe(packed, new DecompressionStream('deflate-raw'), {
      limit: 10,
      tooLarge: () => new Error('custom'),
    }),
    /custom/,
  );
});

test('paths: a new file name is checked like share links and zips', () => {
  const files = { 'a.yaml': new Uint8Array(3) };
  assert.deepEqual(newFilePath('  dir/b.yaml ', files), { path: 'dir/b.yaml' });
  for (const name of ['', '   ', null, '../x', 'a//b', './a', 'a\\b', '/abs']) {
    assert.ok(newFilePath(name, files).error, String(name));
  }
  // An existing name would empty that file.
  assert.match(newFilePath('a.yaml', files).error, /already exists/);
  // The zip manifest's name, and a file and a folder of the same name.
  assert.match(newFilePath('solstice-web-project.json', files).error, /zip needs/);
  assert.deepEqual(newFilePath('dir/solstice-web-project.json', files), {
    path: 'dir/solstice-web-project.json',
  });
  const tree = { a: new Uint8Array(0), 'dir/b.yaml': new Uint8Array(0) };
  assert.match(newFilePath('a/c.yaml', tree).error, /a\/c\.yaml and a cannot be both/);
  assert.match(newFilePath('dir', tree).error, /dir and dir\/b\.yaml cannot be both/);
  assert.deepEqual(newFilePath('dir/c.yaml', tree), { path: 'dir/c.yaml' });
  assert.deepEqual(newFilePath('ab', tree), { path: 'ab' });
  // Same name but for case: accepted, with a warning.
  const scene = newFilePath('A.YAML', files);
  assert.equal(scene.path, 'A.YAML');
  assert.match(scene.warning, /differs from a\.yaml only by case/);
  // Prototype names are files like others.
  assert.deepEqual(newFilePath('__proto__', Object.create(null)), { path: '__proto__' });
  assert.equal(isSafePath('assets/mesh.stl'), true);
});

test('paths: file/folder clashes in a whole set of paths', () => {
  assert.deepEqual(firstFolderClash(['a/b/c.yaml', 'x', 'a/b']), ['a/b', 'a/b/c.yaml']);
  assert.deepEqual(firstFolderClash(['a', 'a/b.yaml']), ['a', 'a/b.yaml']);
  assert.equal(firstFolderClash(['ab', 'a/b.yaml', 'a/c.yaml']), null);
  assert.equal(firstFolderClash([]), null);
});

test('paths: imports follow the rules of new files, a same name replaced', () => {
  const files = { 'a.yaml': new Uint8Array(1), 'dir/m.stl': new Uint8Array(1) };
  assert.deepEqual(checkPath('a.yaml', files), {}); // replaced, no clash with itself
  assert.deepEqual(checkPath('b.yaml', files), {});
  assert.match(checkPath('solstice-web-project.json', files).error, /zip needs/);
  assert.match(checkPath('dir', files).error, /dir and dir\/m\.stl cannot be both/);
  assert.match(checkPath('..', files).error, /invalid file path/);
  assert.match(checkPath('A.yaml', files).warning, /differs from a\.yaml only by case/);
});
