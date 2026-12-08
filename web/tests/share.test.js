// Unit tests of share links (project <-> URL fragment).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SHARE_PREFIX,
  decodeShare,
  deserializeProject,
  encodeShare,
  serializeProject,
  shareData,
} from '../src/share.js';

const example = (name) =>
  new Uint8Array(readFileSync(new URL(`../src/examples/${name}`, import.meta.url)));

const project = {
  files: {
    'heliostat-field.yaml': example('heliostat-field.yaml'),
    'heliostat-field_receiver.yaml': example('heliostat-field_receiver.yaml'),
    'assets/control-room.stl': example('assets/control-room.stl'), // ASCII STL
    'assets/spectrum.bin': new Uint8Array([0, 1, 2, 255, 254, 0, 128, 10, 13]),
    'notes.txt': new TextEncoder().encode('Héliostats — 1000 W/m² ☀\n'),
  },
  scene: 'heliostat-field.yaml',
  receivers: 'heliostat-field_receiver.yaml',
  active: 'notes.txt',
};
const options = { sun: '180,45', realisations: '100000', paths: '50', extra: '-t 2' };

test('share: text files stay text, binary files become base64', () => {
  const data = serializeProject(project, options);
  assert.equal(data.v, 1);
  assert.equal(typeof data.files['heliostat-field.yaml'].text, 'string');
  assert.equal(data.files['notes.txt'].text, 'Héliostats — 1000 W/m² ☀\n');
  assert.equal(typeof data.files['assets/control-room.stl'].text, 'string');
  assert.equal(data.files['assets/spectrum.bin'].base64, 'AAEC//4AgAoN');
});

test('share: round trip through a URL-safe fragment', async () => {
  const encoded = await encodeShare(serializeProject(project, options));
  assert.match(encoded, /^[A-Za-z0-9_-]+$/);
  // Compression: the link is much shorter than the files.
  const size = Object.values(project.files).reduce((s, b) => s + b.length, 0);
  assert.ok(encoded.length < size, `${encoded.length} >= ${size}`);
  const back = deserializeProject(await decodeShare(encoded));
  assert.deepEqual(Object.keys(back.files).sort(), Object.keys(project.files).sort());
  for (const [path, bytes] of Object.entries(project.files))
    assert.deepEqual(back.files[path], bytes);
  assert.equal(back.scene, project.scene);
  assert.equal(back.receivers, project.receivers);
  assert.equal(back.active, project.active);
  assert.deepEqual(back.options, options);
  assert.equal(shareData(`${SHARE_PREFIX}${encoded}`), encoded);
  assert.equal(shareData('#other'), null);
});

test('share: malformed or hostile links are rejected', async () => {
  await assert.rejects(decodeShare('not-a-project'));
  assert.throws(() => deserializeProject({ v: 99, files: {} }), /version/);
  assert.throws(() => deserializeProject({ v: 1, files: { '../x.yaml': { text: '' } } }), /path/);
  assert.throws(() => deserializeProject({ v: 1, files: { '/etc/x': { text: '' } } }), /path/);
  // A file and a folder of the same name (#37).
  assert.throws(
    () => deserializeProject({ v: 1, files: { 'a/b.yaml': { text: '' }, a: { text: '' } } }),
    /a and a\/b\.yaml cannot be both a file and a folder/,
  );
  assert.throws(() => deserializeProject({ v: 1, files: { 'a.yaml': {} } }), /invalid file/);
  // Roles that name a missing file are dropped.
  const p = deserializeProject({ v: 1, scene: 'x.yaml', files: { 'a.yaml': { text: '' } } });
  assert.equal(p.scene, '');
});

test('share: prototype names are plain file names', async () => {
  const files = Object.create(null);
  files.__proto__ = new TextEncoder().encode('a');
  files.constructor = new TextEncoder().encode('b');
  files['scene.yaml'] = new TextEncoder().encode('- sun: {dni: 1}\n');
  const link = await encodeShare(
    serializeProject({ files, scene: 'scene.yaml', receivers: '', active: '__proto__' }),
  );
  const back = deserializeProject(await decodeShare(link));
  assert.deepEqual(Object.keys(back.files).sort(), ['__proto__', 'constructor', 'scene.yaml']);
  assert.equal(new TextDecoder().decode(back.files.__proto__), 'a');
  assert.equal(back.active, '__proto__');
  assert.equal(Object.getPrototypeOf(back.files), null);
  assert.equal({}.polluted, undefined);
  // Roles naming an inherited property, not a file, are dropped.
  const roles = deserializeProject(
    JSON.parse(
      '{"v":1,"scene":"constructor","receivers":"toString","files":{"a.yaml":{"text":""}}}',
    ),
  );
  assert.deepEqual([roles.scene, roles.receivers, roles.active], ['', '', '']);
});

test('share: decompressed size is bounded', async () => {
  // 1 MB of one character compresses to about 1 kB: a small link, a large payload.
  const bomb = await encodeShare({ v: 1, files: { 'a.txt': { text: 'a'.repeat(1 << 20) } } });
  assert.ok(bomb.length < 4096, `${bomb.length}`);
  await assert.rejects(decodeShare(bomb, { maxBytes: 256 * 1024 }), /expands beyond/);
  assert.equal((await decodeShare(bomb)).files['a.txt'].text.length, 1 << 20);
});
