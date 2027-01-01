import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoading } from '../src/loading.js';

/** The wheel's element, with what createLoading uses of it. */
const wheel = () => ({
  hidden: true,
  view: false,
  toggleAttribute(name, on) {
    assert.equal(name, 'data-view');
    this.view = on;
  },
});
const turn = () => new Promise((resolve) => setTimeout(resolve));

test('the wheel stays until the last of the loads ends', async () => {
  const box = wheel();
  const whileLoading = createLoading(box);
  let end;
  const long = whileLoading(() => new Promise((resolve) => (end = resolve)));
  assert.equal(box.hidden, false);
  assert.equal(await whileLoading(async () => 'read'), 'read');
  await turn();
  assert.equal(box.hidden, false);
  end();
  await long;
  await turn();
  assert.equal(box.hidden, true);
});

test('a load that fails says so, and takes the wheel away', async () => {
  const box = wheel();
  const whileLoading = createLoading(box);
  const failed = whileLoading(() => Promise.reject(new Error('gone')));
  await assert.rejects(failed, /gone/);
  await turn();
  assert.equal(box.hidden, true);
});

test('marked as that of the 3D view while nothing else loads', async () => {
  const box = wheel();
  const whileLoading = createLoading(box);
  const ends = [];
  const load = (options) => whileLoading(() => new Promise((end) => ends.push(end)), options);
  const view = load({ view: true });
  assert.deepEqual([box.hidden, box.view], [false, true]);
  const file = load();
  assert.deepEqual([box.hidden, box.view], [false, false]);
  ends[1]();
  await file;
  await turn();
  assert.deepEqual([box.hidden, box.view], [false, true]);
  ends[0]();
  await view;
  await turn();
  assert.deepEqual([box.hidden, box.view], [true, false]);
});
