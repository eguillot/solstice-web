// Unit tests of the run progress (one invocation per sun position, time left).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProgress, formatDuration, perSunArgs, progressLabel } from '../src/progress.js';

test('progress: one argument list per sun position', () => {
  assert.deepEqual(perSunArgs(['-D', '180,45', '-D', '90,60']), [
    ['-D', '180,45'],
    ['-D', '90,60'],
  ]);
  assert.deepEqual(perSunArgs(['-A', 'psa', '-L', '43,1', '-T', 't1', '-T', 't2']), [
    ['-A', 'psa', '-L', '43,1', '-T', 't1'],
    ['-A', 'psa', '-L', '43,1', '-T', 't2'],
  ]);
  assert.deepEqual(perSunArgs(['-D90,45', '-D', '10,20']), [['-D90,45'], ['-D', '10,20']]);
  assert.deepEqual(perSunArgs([]), [[]]);
});

test('progress: durations', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(7400), '0:07');
  assert.equal(formatDuration(725000), '12:05');
  assert.equal(formatDuration(3723000), '1:02:03');
  assert.equal(formatDuration(-5), '0:00');
});

test('progress: sun positions done and time left', () => {
  const p = createProgress(4, 1000);
  assert.deepEqual(p.state(1500), { done: 0, total: 4, fraction: 0, elapsed: 500, left: null });
  p.done(4000); // first position took 3 s
  const s = p.state(5000);
  assert.equal(s.done, 1);
  assert.equal(s.fraction, 0.25);
  assert.equal(s.left, 3000 * 3 - 1000); // 3 positions of 3 s, 1 s spent on the current one
  p.done(7000);
  p.done(10000);
  assert.equal(p.state(10000).done, 3);
  assert.equal(p.state(10000).left, 3000);
  assert.equal(p.state(20000).left, 0); // late: never negative
  assert.equal(progressLabel(p.state(11000)), '3/4 sun positions · 0:10 elapsed · about 0:02 left');
  p.done(13000);
  assert.equal(p.state(13000).left, null);
  assert.equal(progressLabel(createProgress(1, 0).state(65000)), '1:05 elapsed');
});
