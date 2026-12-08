// Unit tests of the provenance of the build and of results (provenance.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from '../src/zip.js';
import {
  BUILD_INFO,
  appVersion,
  manifestProvenance,
  pngProvenance,
  pngWithText,
  provenanceEntries,
  provenanceLines,
  versionLabel,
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
  assert.equal(appVersion({ ...info, commitsSinceTag: null, dirty: true }), '0.2.0-dirty');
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
    'built: 2026-12-08T14:17:01Z',
    'Solstice: 0.11.0 (commit f5ee7a794421527710775d0c7c16ff1baf3f157e)',
    'Emscripten (emsdk): 7.0.3',
    'date: 2026-12-08T14:20:00Z',
    'threads: 4',
    'command: solstice -D 270,55 -g format=obj:split=object -o geometry.obj -f a.yaml',
    'command: solstice -t 4 -n 10000 -D 270,55 -R r.yaml -o simulation.txt a.yaml',
  ]);
  // Without a run: the build only.
  assert.equal(provenanceEntries(undefined, info).length, 5);
  // A line break in a value stays on its line.
  assert.deepEqual(provenanceLines([['k', 'a\nb']], '# '), ['# k: a b']);
});

test('provenance: CSV header of comment lines, then the CSV unchanged', () => {
  const csv = 'x,y\n1,2\n';
  const out = withCsvHeader(csv, provenanceEntries(run, info));
  const lines = out.split('\n');
  assert.ok(lines.slice(0, 9).every((l) => l.startsWith('# ')));
  assert.equal(lines.slice(9).join('\n'), csv);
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
    ['IHDR', 'tEXt', 'tEXt', 'IDAT', 'IEND'],
  );
  const text = list
    .filter((c) => c.type === 'tEXt')
    .map((c) => String.fromCharCode(...c.data).split('\0'));
  assert.deepEqual(text[0], ['Software', 'solstice-web 0.2.0+11 (b103f23) · Solstice 0.11.0']);
  assert.equal(text[1][0], 'Comment');
  assert.match(text[1][1], /^solstice-web: 0\.2\.0\+11\n/);
  assert.match(text[1][1], /\ncommand: solstice -t 4 -n 10000 /);
  const original = chunks(PNG);
  assert.deepEqual(
    list.filter((c) => c.type !== 'tEXt').map((c) => [...c.data]),
    original.map((c) => [...c.data]),
  );
  // Characters outside Latin-1 are replaced; bytes that are not a PNG are refused.
  const odd = chunks(pngWithText(PNG, [['Comment', 'W/m² → ok']]))[1];
  assert.equal(String.fromCharCode(...odd.data), 'Comment\0W/m² ? ok');
  assert.throws(() => pngWithText(new Uint8Array(40), []), /not a PNG/);
});
