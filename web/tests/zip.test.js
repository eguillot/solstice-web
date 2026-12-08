// Unit tests of the zip files of a project: CRC-32, writing and reading
// (round trip, a zip made by Info-ZIP), limits and corrupt files, and the
// project layer (manifest, roles guessed without one).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crc32, createZip, readZip } from '../src/zip.js';
import { MANIFEST, MANIFEST_VERSION, projectFromZip, projectToZip } from '../src/projectzip.js';
import { SHARE_VERSION } from '../src/share.js';
import { isSafePath } from '../src/paths.js';

const bytes = (text) => new TextEncoder().encode(text);
const text = (b) => new TextDecoder().decode(b);
const fixture = (name) =>
  new Uint8Array(readFileSync(new URL(`fixtures/${name}`, import.meta.url)));
const example = (name) =>
  new Uint8Array(readFileSync(new URL(`../src/examples/${name}`, import.meta.url)));

test('zip: CRC-32 check value', () => {
  assert.equal(crc32(bytes('123456789')), 0xcbf43926);
  assert.equal(crc32(new Uint8Array(0)), 0);
});

test('zip: round trip (deflated, stored, empty, binary, UTF-8 names)', async () => {
  const binary = new Uint8Array(1000).map((_, i) => (i * 7919) % 256);
  const entries = [
    { name: 'scene.yaml', bytes: bytes('- sun: {dni: 1000}\n'.repeat(50)) },
    { name: 'a/b/empty.txt', bytes: new Uint8Array(0) },
    { name: 'mesh.stl', bytes: binary },
    { name: 'héliostats/ç.yaml', bytes: bytes('x') },
  ];
  const zip = await createZip(entries, { date: new Date(2026, 11, 7, 12, 30, 10) });
  const back = await readZip(zip);
  assert.deepEqual(
    back.map((e) => [e.name, Array.from(e.bytes)]),
    entries.map((e) => [e.name, Array.from(e.bytes)]),
  );
  assert.ok(zip.length < 1500, 'the repeated YAML is deflated');
});

test('zip: reads a zip made by Info-ZIP (folders, stored and deflated)', async () => {
  const names = (await readZip(fixture('project-folder.zip'))).map((e) => e.name).sort();
  assert.deepEqual(names, [
    '__MACOSX/myplant/._tower-plant.yaml',
    'myplant/.DS_Store',
    'myplant/assets/empty.txt',
    'myplant/tower-plant.yaml',
    'myplant/tower-plant_receiver.yaml',
  ]);
});

test('zip: corrupt, truncated and oversized files are refused', async () => {
  const zip = await createZip([{ name: 'a.txt', bytes: bytes('hello hello hello hello') }]);
  await assert.rejects(readZip(zip.subarray(0, 20)), /not a zip file/);
  await assert.rejects(readZip(bytes('PK not really')), /not a zip file/);
  const bad = zip.slice();
  bad[30 + 5 + 2] ^= 0xff; // in the deflated data of a.txt
  await assert.rejects(readZip(bad), /corrupt zip file \(a\.txt/);
  await assert.rejects(readZip(zip, { maxBytes: 10 }), /expands beyond/);
  // Offsets past the end of the file (crafted or cut in the middle): a clear
  // message, not a RangeError.
  const far = zip.slice();
  const cd = far.length - 22 - (46 + 5);
  new DataView(far.buffer).setUint32(cd + 42, 1e6, true); // local header offset
  await assert.rejects(readZip(far), /corrupt zip file \(a\.txt\)/);
  const long = zip.slice();
  new DataView(long.buffer).setUint32(cd + 20, 1e6, true); // compressed size
  await assert.rejects(readZip(long), /corrupt zip file \(a\.txt: truncated\)/);
});

test('zip: duplicate names and ambiguous paths are refused', async () => {
  const twice = await createZip([
    { name: 'a.yaml', bytes: bytes('1') },
    { name: 'a.yaml', bytes: bytes('2') },
  ]);
  await assert.rejects(readZip(twice), /duplicate entry "a\.yaml"/);
  for (const path of ['', '/a', 'a//b', './a', 'a/./b', 'a/', '../a', 'a\\b']) {
    assert.equal(isSafePath(path), false, path);
  }
  assert.equal(isSafePath('assets/mesh.stl'), true);
  assert.equal(isSafePath('.hidden/a..b.yaml'), true);
});

test('project zip: round trip with the manifest', async () => {
  const project = {
    files: Object.assign(Object.create(null), {
      'tower-plant.yaml': example('tower-plant.yaml'),
      'tower-plant_receiver.yaml': example('tower-plant_receiver.yaml'),
      'assets/mesh.stl': new Uint8Array([0, 1, 2, 255]),
    }),
    scene: 'tower-plant.yaml',
    receivers: 'tower-plant_receiver.yaml',
    active: 'tower-plant_receiver.yaml',
  };
  const options = { sun: '270,55', realisations: '20000' };
  const zip = await projectToZip(project, options);
  const names = (await readZip(zip)).map((e) => e.name);
  assert.ok(names.includes(MANIFEST));
  const back = await projectFromZip(zip);
  assert.equal(back.manifest, true);
  const manifest = JSON.parse(text((await readZip(zip)).find((e) => e.name === MANIFEST).bytes));
  assert.equal(manifest.v, MANIFEST_VERSION); // its own version, not the share link's
  assert.equal(typeof SHARE_VERSION, 'number');
  assert.deepEqual(Object.keys(back.files).sort(), Object.keys(project.files).sort());
  assert.deepEqual(Array.from(back.files['assets/mesh.stl']), [0, 1, 2, 255]);
  assert.equal(back.scene, project.scene);
  assert.equal(back.receivers, project.receivers);
  assert.equal(back.active, project.active);
  assert.deepEqual(back.options, options);
  // A project file named like the manifest cannot be saved.
  project.files[MANIFEST] = bytes('{}');
  await assert.rejects(projectToZip(project), /needs for itself/);
});

test('project zip: a zipped folder without manifest (roles guessed, junk left out)', async () => {
  const project = await projectFromZip(fixture('project-folder.zip'));
  assert.equal(project.manifest, false);
  assert.deepEqual(Object.keys(project.files).sort(), [
    'assets/empty.txt',
    'tower-plant.yaml',
    'tower-plant_receiver.yaml',
  ]);
  assert.equal(project.scene, 'tower-plant.yaml');
  assert.equal(project.receivers, 'tower-plant_receiver.yaml');
  assert.equal(text(project.files['tower-plant.yaml']), text(example('tower-plant.yaml')));
});

test('project zip: unsafe paths and empty or invalid manifests are refused', async () => {
  const zip = (entries) => createZip(entries.map(([name, t]) => ({ name, bytes: bytes(t) })));
  await assert.rejects(projectFromZip(await zip([['../evil.yaml', 'x']])), /invalid file path/);
  await assert.rejects(projectFromZip(await zip([['/abs.yaml', 'x']])), /invalid file path/);
  await assert.rejects(projectFromZip(await zip([['dir/', '']])), /no project files/);
  await assert.rejects(
    projectFromZip(
      await zip([
        ['a.yaml', 'x'],
        [MANIFEST, '{not json'],
      ]),
    ),
    /invalid solstice-web-project/,
  );
  await assert.rejects(
    projectFromZip(
      await zip([
        ['a.yaml', 'x'],
        [MANIFEST, '{"v": 99}'],
      ]),
    ),
    /unsupported/,
  );
  // A manifest naming a missing file: role left empty, not an error.
  const missing = await projectFromZip(
    await zip([
      ['a.yaml', 'x'],
      [MANIFEST, '{"v": 1, "scene": "gone.yaml"}'],
    ]),
  );
  assert.equal(missing.scene, '');
});

test('project zip: a file and a folder of the same name are refused (#37)', async () => {
  const zip = (names) => createZip(names.map((name) => ({ name, bytes: bytes('x') })));
  for (const names of [
    ['a', 'a/b.yaml'],
    ['a/b.yaml', 'a'],
    ['top/a', 'top/a/c/d.yaml'],
  ]) {
    await assert.rejects(
      projectFromZip(await zip(names)),
      /invalid zip: a and a\/(b\.yaml|c\/d\.yaml) cannot be both a file and a folder/,
      names.join(' '),
    );
  }
  const opened = await projectFromZip(await zip(['ab', 'a/b.yaml']));
  assert.deepEqual(Object.keys(opened.files).sort(), ['a/b.yaml', 'ab']);
});

test('project zip: the manifest records the build that saved it', async () => {
  const savedWith = { app: '0.2.0+11', commit: 'b103f23', solstice: '0.11.0' };
  const zip = await projectToZip(
    { files: { 'a.yaml': bytes('x') }, scene: 'a.yaml', receivers: '', active: 'a.yaml' },
    { sun: '180,45' },
    { savedWith },
  );
  const manifest = JSON.parse(text((await readZip(zip)).find((e) => e.name === MANIFEST).bytes));
  assert.deepEqual(manifest.savedWith, savedWith);
  assert.equal(manifest.v, MANIFEST_VERSION);
  // Opening ignores it.
  const opened = await projectFromZip(zip);
  assert.deepEqual(opened.options, { sun: '180,45' });
});
