import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoading } from '../src/loading.js';

const turn = () => new Promise((resolve) => setTimeout(resolve));

test('the wheel stays until the last of the loads ends', async () => {
  const box = { hidden: true };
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
  const box = { hidden: true };
  const whileLoading = createLoading(box);
  const failed = whileLoading(() => Promise.reject(new Error('gone')));
  await assert.rejects(failed, /gone/);
  await turn();
  assert.equal(box.hidden, true);
});
