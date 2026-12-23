// Unit tests of project persistence (storage.js) with an in-memory backend.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LEGACY_KEY,
  createProjectStore,
  decodeLegacyProject,
  projectRecord,
} from '../src/storage.js';

const bytes = (text) => new TextEncoder().encode(text);
const project = {
  files: { 'a.yaml': bytes('- sun: {dni: 1000}\n'), 'b.stl': new Uint8Array([0, 255, 13, 10]) },
  scene: 'a.yaml',
  receivers: '',
  active: 'b.stl',
};

function memoryBackend({ failWith = null, delay = 0 } = {}) {
  const backend = {
    record: undefined,
    puts: [],
    failWith,
    async get() {
      return backend.record;
    },
    async has() {
      return backend.record !== undefined;
    },
    async put(record) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      if (backend.failWith) throw backend.failWith;
      backend.puts.push(record);
      backend.record = structuredClone(record);
    },
  };
  return backend;
}

function memoryLegacy(value) {
  const legacy = {
    value,
    read: () => legacy.value,
    remove: () => {
      legacy.value = null;
    },
  };
  return legacy;
}

test('a saved project loads back with its bytes and run options', async () => {
  const store = createProjectStore({ backend: memoryBackend() });
  assert.equal(await store.load(), null);
  assert.equal(await store.has(), false);
  const modified = { 'b.stl': 1764578400000 };
  await store.save(projectRecord({ ...project, modified }, { sun: '180,45' }));
  const loaded = await store.load();
  assert.deepEqual(loaded.files, project.files);
  assert.deepEqual(loaded.modified, modified); // import dates, for input checksums
  assert.equal(loaded.scene, 'a.yaml');
  assert.equal(loaded.active, 'b.stl');
  assert.deepEqual(loaded.options, { sun: '180,45' });
  assert.equal(await store.has(), true);
});

test('a project above 10 MB is saved whole (no per-file cap)', async () => {
  const big = new Uint8Array(12e6).fill(7);
  const store = createProjectStore({ backend: memoryBackend() });
  await store.save(projectRecord({ ...project, files: { ...project.files, 'big.stl': big } }, {}));
  assert.equal((await store.load()).files['big.stl'].length, 12e6);
});

test('a burst of saves writes the first and the last only, in order', async () => {
  const backend = memoryBackend({ delay: 5 });
  const store = createProjectStore({ backend });
  for (let i = 0; i < 5; i += 1) store.save(projectRecord(project, { realisations: String(i) }));
  await store.flush();
  assert.deepEqual(
    backend.puts.map((r) => r.options.realisations),
    ['0', '4'],
  );
});

test('a page being left writes at once, behind no other save', async () => {
  const backend = memoryBackend({ delay: 5 });
  const started = [];
  const { put } = backend;
  backend.put = (record) => {
    started.push(record.options.realisations);
    return put(record);
  };
  const store = createProjectStore({ backend });
  const save = (n) => projectRecord(project, { realisations: n });
  store.save(save('1'));
  store.save(save('2'));
  store.saveNow(); // the one waiting
  assert.deepEqual(started, ['1', '2']);
  store.save(save('3'));
  store.saveNow(save('4')); // replaces the one waiting
  assert.deepEqual(started, ['1', '2', '4']);
  store.saveNow(); // nothing left
  // The page was not left after all: saving goes on.
  store.save(save('5'));
  await new Promise((resolve) => setTimeout(resolve, 40));
  await store.flush();
  assert.deepEqual(started, ['1', '2', '4', '5']);
  store.save(save('6'));
  await store.flush();
  assert.equal(backend.record.options.realisations, '6');
});

test('a failed save is reported, and the next success too', async () => {
  const backend = memoryBackend({ failWith: new DOMException('full', 'QuotaExceededError') });
  const reports = [];
  const store = createProjectStore({ backend, onSaved: (error) => reports.push(error) });
  await store.save(projectRecord(project, {}));
  assert.equal(reports.length, 1);
  assert.equal(reports[0].name, 'QuotaExceededError');
  backend.failWith = null;
  await store.save(projectRecord(project, {}));
  assert.deepEqual(reports.slice(1), [null]);
});

test('a non-Error rejection is reported as an Error', async () => {
  const backend = memoryBackend({ failWith: 'blocked' });
  let reported;
  const store = createProjectStore({ backend, onSaved: (error) => (reported = error) });
  await store.save(projectRecord(project, {}));
  assert.ok(reported instanceof Error);
  assert.equal(reported.message, 'blocked');
});

// The localStorage entry written by versions up to 0.2.0.
const legacyJson = JSON.stringify({
  files: { 'a.yaml': btoa('- sun: {dni: 1000}\n'), 'b.stl': btoa('\x00\xff\r\n') },
  scene: 'a.yaml',
  receivers: '',
  active: 'b.stl',
  sun: '180,45',
  'sun-times-utc': '',
  ignored: 3,
});

test('the legacy localStorage project is decoded', () => {
  const record = decodeLegacyProject(legacyJson);
  assert.deepEqual(record.files, project.files);
  assert.equal(record.scene, 'a.yaml');
  assert.deepEqual(record.options, { sun: '180,45', 'sun-times-utc': '' });
  assert.equal(decodeLegacyProject(null), null);
  assert.equal(decodeLegacyProject('{not json'), null);
  assert.equal(decodeLegacyProject('{"files": {}}'), null);
  assert.equal(decodeLegacyProject('{"files": {"a": "%%%"}}'), null);
});

test('the legacy project is migrated, and removed once a save succeeds', async () => {
  const legacy = memoryLegacy(legacyJson);
  const backend = memoryBackend({ failWith: new Error('no space') });
  const store = createProjectStore({ backend, legacy });
  const loaded = await store.load();
  assert.deepEqual(loaded.files, project.files);
  await store.save(loaded);
  assert.equal(legacy.value, legacyJson, 'kept while no save succeeded');
  backend.failWith = null;
  await store.save(loaded);
  assert.equal(legacy.value, null);
  assert.deepEqual((await store.load()).files, project.files);
  assert.equal(LEGACY_KEY, 'solstice-web-project-v1');
});

test('a broken stored record falls back to the legacy project, else none', async () => {
  const backend = memoryBackend();
  backend.record = { version: 1, files: { 'a.yaml': 'not bytes' } };
  assert.equal(await createProjectStore({ backend }).load(), null);
  const legacy = memoryLegacy(legacyJson);
  assert.equal((await createProjectStore({ backend, legacy }).load()).scene, 'a.yaml');
});

test('a read error rejects, unlike an empty store', async () => {
  const failing = {
    get: async () => Promise.reject(new Error('closed')),
    has: async () => Promise.reject(new Error('closed')),
    put: async () => {},
  };
  const store = createProjectStore({ backend: failing, legacy: memoryLegacy(legacyJson) });
  await assert.rejects(store.load(), /closed/);
  await assert.rejects(store.has(), /closed/);
});

test('a record of another format version is not read', async () => {
  const backend = memoryBackend();
  backend.record = { ...projectRecord(project, {}), version: 2 };
  await assert.rejects(createProjectStore({ backend }).load(), /unknown format \(version 2\)/);
});

test('a record without files is never written over the project', async () => {
  const backend = memoryBackend();
  const reports = [];
  const store = createProjectStore({ backend, onSaved: (error) => reports.push(error) });
  await store.save(projectRecord(project, { sun: '1,2' }));
  await store.save(projectRecord({ files: {}, scene: '', receivers: '', active: '' }, {}));
  await store.flush();
  assert.equal(backend.puts.length, 1);
  assert.deepEqual(reports, [null]);
  assert.deepEqual((await store.load()).files, project.files);
});

test('has() tells a saved or legacy project without reading it', async () => {
  const backend = memoryBackend();
  backend.get = async () => assert.fail('has() must not read the record');
  assert.equal(await createProjectStore({ backend }).has(), false);
  assert.equal(await createProjectStore({ backend, legacy: memoryLegacy(legacyJson) }).has(), true);
  backend.record = projectRecord(project, {});
  assert.equal(await createProjectStore({ backend }).has(), true);
});
