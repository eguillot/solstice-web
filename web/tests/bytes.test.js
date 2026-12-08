import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromBase64, pipe, toBase64 } from '../src/bytes.js';
import { isSafePath, newFilePath } from '../src/paths.js';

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
  // Prototype names are files like others.
  assert.deepEqual(newFilePath('__proto__', Object.create(null)), { path: '__proto__' });
  assert.equal(isSafePath('assets/mesh.stl'), true);
});
