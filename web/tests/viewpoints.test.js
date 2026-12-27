import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  VIEWPOINTS,
  nextName,
  readViewpoints,
  resultFiles,
  viewpointsFile,
  withViewpoint,
} from '../src/viewpoints.js';

const front = { name: 'Façade "nord"', position: [3, -13, 1], target: [0, 0, 0] };
const files = (text) => ({ [VIEWPOINTS]: new TextEncoder().encode(text) });

test('viewpoints written are read back', () => {
  assert.deepEqual(readViewpoints({}), []);
  const other = { name: 'b', position: [1 / 3, 1e-9, 123456.789], target: [0, 1, 0] };
  const read = readViewpoints({ [VIEWPOINTS]: viewpointsFile([front, other]) });
  assert.deepEqual(read[0], front);
  assert.deepEqual(read[1].position, [0.3333333, 1e-9, 123456.8]);
  assert.deepEqual(readViewpoints({ [VIEWPOINTS]: viewpointsFile([]) }), []);
});

test('a file that is not valid is refused, with the reason', () => {
  const list = (...viewpoints) => files(JSON.stringify({ v: 1, viewpoints }));
  assert.throws(() => readViewpoints(files('{')), /viewpoints\.json: /);
  assert.throws(() => readViewpoints(files('null')), /unsupported version/);
  assert.throws(() => readViewpoints(files('{"v":2}')), /unsupported version 2/);
  assert.throws(() => readViewpoints(files('{"v":1}')), /no list/);
  assert.throws(() => readViewpoints(list(null)), /viewpoint 1: no name/);
  assert.throws(() => readViewpoints(list(front, front)), /viewpoint 2: .*already used/);
  assert.throws(() => readViewpoints(list({ ...front, target: [0, '1', 0] })), /\[x, y, z\]/);
  assert.throws(() => readViewpoints(list({ ...front, target: front.position })), /the same/);
});

test('a viewpoint of the same name is replaced in its place', () => {
  const list = withViewpoint([front, { ...front, name: 'View 3' }], {
    ...front,
    target: [1, 1, 1],
  });
  assert.deepEqual(
    list.map(({ name, target }) => [name, target[0]]),
    [
      [front.name, 1],
      ['View 3', 0],
    ],
  );
  assert.equal(nextName(list), 'View 4');
  assert.equal(nextName([{ ...front, name: 'View 2' }]), 'View 3');
});

test('the viewpoints do not count among the files of a result', () => {
  assert.deepEqual(Object.keys(resultFiles({ 'a.yaml': 1, [VIEWPOINTS]: 2 })), ['a.yaml']);
});

test('the viewpoints of the Odeillo example are valid', () => {
  const bytes = readFileSync(new URL('../src/examples/odeillo_viewpoints.json', import.meta.url));
  assert.equal(readViewpoints({ [VIEWPOINTS]: bytes }).length, 3);
});
