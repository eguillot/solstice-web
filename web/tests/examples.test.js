import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ABOUT, sceneHeader } from '../src/examples/about.js';

const folder = new URL('../src/examples/', import.meta.url);
const read = (name) => readFileSync(new URL(name, folder), 'utf8');

test('examples: the header of a scene, without its marks', () => {
  const text =
    '# =====\n# plant.yaml — a plant\n#\n#\n# Sources\n# - A: b\n# =====\n- sun: {}\n# no\n';
  assert.equal(sceneHeader(text), 'plant.yaml — a plant\n\nSources\n- A: b');
  assert.equal(sceneHeader('- sun: {}\n'), '');
});

test('examples: texts complete, their links among those of the headers', () => {
  const index = read('index.js');
  const headers = readdirSync(folder)
    .filter((name) => name.endsWith('.yaml'))
    .map((name) => sceneHeader(read(name)))
    .join('\n');
  for (const [id, { summary, tries, table, sources, license }] of Object.entries(ABOUT)) {
    assert.ok(index.includes(`id: '${id}'`), id);
    assert.ok(summary && tries.length && license, id);
    for (const row of table?.rows ?? []) assert.equal(row.length, table.head.length, id);
    for (const { label, url } of sources) {
      assert.ok(label, id);
      if (!url || url === 'https://gitlab.com/meso-star/solstice') continue; // beam_down: its origin
      assert.ok(headers.includes(url.replace('https://doi.org/', '')), `${id}: ${url}`);
    }
  }
});
