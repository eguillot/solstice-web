// Unit tests of the run progress (blocks of a Solstice run, time left).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProgress, formatDuration, progressLabel, sunBlockCount } from '../src/progress.js';

test('progress: blocks of a command line', () => {
  assert.equal(sunBlockCount(['-n', '10', '-D', '180,45', '-D', '90,60', 'a.yaml']), 2);
  assert.equal(sunBlockCount(['-L', '43,1', '-T', '2026-06-21T12:00:00', '-T180', 'a.yaml']), 2);
  assert.equal(sunBlockCount(['-D90,45', '-I', '950']), 1); // attached value
  assert.equal(sunBlockCount(['a.yaml']), 1);
});

test('progress: durations', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(7400), '0:07');
  assert.equal(formatDuration(725000), '12:05');
  assert.equal(formatDuration(3723000), '1:02:03');
  assert.equal(formatDuration(-5), '0:00');
});

test('progress: blocks done and time left', () => {
  const p = createProgress(4, 1000);
  assert.deepEqual(p.state(1500), { done: 0, total: 4, fraction: 0, elapsed: 500, left: null });
  p.block(2000); // first block starts after 1 s of start-up
  assert.equal(p.state(3000).done, 0);
  assert.equal(p.state(3000).left, null);
  p.block(5000); // first block took 3 s
  const s = p.state(6000);
  assert.equal(s.done, 1);
  assert.equal(s.fraction, 0.25);
  assert.equal(s.left, 3000 * 3 - 1000); // 3 blocks of 3 s, 1 s spent on the current one
  p.block(8000);
  p.block(11000);
  assert.equal(p.state(11000).done, 3);
  assert.equal(p.state(11000).left, 3000);
  assert.equal(p.state(20000).left, 0); // late: never negative
  assert.equal(progressLabel(p.state(12000)), '3/4 sun positions · 0:11 elapsed · about 0:02 left');
  assert.equal(progressLabel(createProgress(1, 0).state(65000)), '1:05 elapsed');
});
