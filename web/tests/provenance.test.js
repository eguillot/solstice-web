// Unit tests of the provenance of the build and of results (provenance.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from '../src/zip.js';
import {
  BUILD_INFO,
  appVersion,
  inputChecksums,
  manifestProvenance,
  pngProvenance,
  pngWithText,
  provenanceEntries,
  provenanceLines,
  versionLabel,
  aboutEntries,
  withCsvHeader,
} from '../src/provenance.js';
import { buildInfo } from '../build-info.mjs';

const info = {
  app: '0.2.0',
  commit: 'b103f23d6934a0d7d3e0d2fb74d24637ba4c2af5',
  commitsSinceTag: 11,
  dirty: false,
  date: '2026-12-08T14:17:01Z',
  solstice: { version: '0.11.0', commit: 'f5ee7a794421527710775d0c7c16ff1baf3f157e' },
  emsdk: '7.0.3',
};

test('provenance: version label of the build', () => {
  assert.equal(appVersion(info), '0.2.0+11');
  assert.equal(appVersion({ ...info, commitsSinceTag: 0 }), '0.2.0');
  // Tag not found (shallow clone, fork without tags): maybe not the release.
  assert.equal(appVersion({ ...info, commitsSinceTag: null }), '0.2.0+?');
  assert.equal(appVersion({ ...info, commitsSinceTag: 0, dirty: true }), '0.2.0-dirty');
  assert.equal(versionLabel(info), 'solstice-web 0.2.0+11 (b103f23) · Solstice 0.11.0');
  // Outside a Vite build (these tests), nothing is known.
  assert.equal(BUILD_INFO.app, null);
  assert.equal(versionLabel(BUILD_INFO), 'solstice-web dev · Solstice');
});

test('provenance: build information read from the repository', () => {
  const b = buildInfo({ date: new Date('2026-12-08T10:00:00.123Z') });
  assert.match(b.app, /^\d+\.\d+\.\d+/);
  assert.equal(b.date, '2026-12-08T10:00:00Z');
  assert.match(b.solstice.commit, /^[0-9a-f]{40}$/); // pinned in wasm/build.sh
  assert.match(b.emsdk, /^\d+\.\d+\.\d+$/);
  assert.match(b.gui, /^\d+\.\d+\.\d+/); // the installed package
  if (b.commit !== null) assert.match(b.commit, /^[0-9a-f]{40}$/);
});

const run = {
  commands: [
    ['-D', '270,55', '-g', 'format=obj:split=object', '-o', 'geometry.obj', '-f', 'a.yaml'],
    ['-t', '4', '-n', '10000', '-D', '270,55', '-R', 'r.yaml', '-o', 'simulation.txt', 'a.yaml'],
  ],
  date: new Date('2026-12-08T14:20:00.500Z'),
};

test('provenance: entries of a run (build, date, threads, every command)', () => {
  const lines = provenanceLines(provenanceEntries(run, info));
  assert.deepEqual(lines, [
    'solstice-web: 0.2.0+11',
    'solstice-web commit: b103f23d6934a0d7d3e0d2fb74d24637ba4c2af5',
    'commits since tag: 11',
    'built: 2026-12-08T14:17:01Z',
    'Solstice: 0.11.0 (commit f5ee7a794421527710775d0c7c16ff1baf3f157e)',
    'Emscripten (emsdk): 7.0.3',
    'date: 2026-12-08T14:20:00Z',
    'threads: 4',
    'command: solstice -D 270,55 -g format=obj:split=object -o geometry.obj -f a.yaml',
    'command: solstice -t 4 -n 10000 -D 270,55 -R r.yaml -o simulation.txt a.yaml',
  ]);
  // Without a run: the build only.
  assert.equal(provenanceEntries(undefined, info).length, 6);
  assert.deepEqual(provenanceEntries(undefined, { ...info, commitsSinceTag: null })[2], [
    'commits since tag',
    'unknown',
  ]);
  // A line break in a value stays on its line.
  assert.deepEqual(provenanceLines([['k', 'a\nb']], '# '), ['# k: a b']);
});

test('provenance: CSV header of comment lines, then the CSV unchanged', () => {
  const csv = 'x,y\n1,2\n';
  const out = withCsvHeader(csv, provenanceEntries(run, info));
  const lines = out.split('\n');
  assert.ok(lines.slice(0, 10).every((l) => l.startsWith('# ')));
  assert.equal(lines.slice(10).join('\n'), csv);
});

test('provenance: zip manifest fields', () => {
  assert.deepEqual(manifestProvenance(info), {
    app: '0.2.0+11',
    commit: info.commit,
    solstice: '0.11.0',
    solsticeCommit: info.solstice.commit,
    emsdk: '7.0.3',
  });
});

/** [keyword, text] of an iTXt chunk, checking it is uncompressed, without language. */
function itxt(data) {
  const end = data.indexOf(0);
  assert.deepEqual([...data.subarray(end, end + 5)], [0, 0, 0, 0, 0]);
  return [
    String.fromCharCode(...data.subarray(0, end)),
    new TextDecoder().decode(data.subarray(end + 5)),
  ];
}

/** Chunks of a PNG: [{ type, data }], CRCs checked. */
function chunks(png) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const out = [];
  for (let at = 8; at < png.length;) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    const data = png.subarray(at + 8, at + 8 + length);
    assert.equal(
      view.getUint32(at + 8 + length),
      crc32(png.subarray(at + 4, at + 8 + length)),
      type,
    );
    out.push({ type, data });
    at += 12 + length;
  }
  return out;
}

// A 1×1 PNG (signature, IHDR, IDAT, IEND).
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
);

test('provenance: PNG text chunks after IHDR, the image unchanged', () => {
  const out = pngWithText(PNG, pngProvenance(provenanceEntries(run, info), info));
  const list = chunks(out);
  assert.deepEqual(
    list.map((c) => c.type),
    ['IHDR', 'iTXt', 'iTXt', 'IDAT', 'IEND'],
  );
  const text = list.filter((c) => c.type === 'iTXt').map((c) => itxt(c.data));
  assert.deepEqual(text[0], ['Software', 'solstice-web 0.2.0+11 (b103f23) · Solstice 0.11.0']);
  assert.equal(text[1][0], 'Comment');
  assert.match(text[1][1], /^solstice-web: 0\.2\.0\+11\n/);
  assert.match(text[1][1], /\ncommand: solstice -t 4 -n 10000 /);
  const original = chunks(PNG);
  assert.deepEqual(
    list.filter((c) => c.type !== 'iTXt').map((c) => [...c.data]),
    original.map((c) => [...c.data]),
  );
  // UTF-8 text kept whole; a keyword outside Latin-1 is replaced; bytes that
  // are not a PNG are refused.
  const odd = chunks(pngWithText(PNG, [['Comment→', 'W/m² → 太陽 “ok”']]))[1];
  assert.deepEqual(itxt(odd.data), ['Comment?', 'W/m² → 太陽 “ok”']);
  assert.throws(() => pngWithText(new Uint8Array(40), []), /not a PNG/);
});

test('provenance: input checksums, with the import dates', async () => {
  const files = {
    'b.yaml': new TextEncoder().encode('abc'),
    'a.stl': new Uint8Array(0),
  };
  const inputs = await inputChecksums(files, { 'b.yaml': Date.UTC(2026, 11, 1, 8, 30) });
  assert.deepEqual(inputs, [
    {
      path: 'a.stl',
      sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      modified: null,
    },
    {
      path: 'b.yaml',
      sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      modified: Date.UTC(2026, 11, 1, 8, 30),
    },
  ]);
  const lines = provenanceLines(provenanceEntries({ ...run, inputs }, info)).slice(-2);
  assert.deepEqual(lines, [
    'input: e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  a.stl  modified unknown',
    'input: ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  b.yaml  modified 2026-12-01T08:30:00Z',
  ]);
});

test('provenance: the About window adds the scene editor and what runs the app', () => {
  const about = aboutEntries({ cores: 'multi-threaded 4 cores', browser: 'Safari' }, info);
  assert.deepEqual(about.slice(0, -3), provenanceEntries(null, info));
  assert.deepEqual(about.slice(-3), [
    ['solstice-gui (scene editor)', 'unknown'],
    ['threads', 'multi-threaded 4 cores'],
    ['browser', 'Safari'],
  ]);
});
