// Unit tests of the run progress (sun positions grouped into invocations, time left).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_INVOCATIONS,
  createProgress,
  formatDuration,
  progressLabel,
  sunInvocations,
} from '../src/progress.js';

test('progress: sun positions grouped into invocations', () => {
  assert.deepEqual(sunInvocations(['-D', '180,45', '-D', '90,60']), [
    { args: ['-D', '180,45'], count: 1 },
    { args: ['-D', '90,60'], count: 1 },
  ]);
  assert.deepEqual(
    sunInvocations(['-A', 'psa', '-L', '43,1', '-T', 't1', '-T', 't2', '-T', 't3'], 2),
    [
      { args: ['-A', 'psa', '-L', '43,1', '-T', 't1', '-T', 't2'], count: 2 },
      { args: ['-A', 'psa', '-L', '43,1', '-T', 't3'], count: 1 },
    ],
  );
  assert.deepEqual(sunInvocations(['-D90,45', '-D', '10,20'], 1), [
    { args: ['-D90,45', '-D', '10,20'], count: 2 },
  ]);
  assert.deepEqual(sunInvocations([]), [{ args: [], count: 1 }]);

  // A year at hourly steps: bounded invocations, sizes within one, order
  // kept, every position once, the -A/-L prefix in each.
  const times = Array.from({ length: 4401 }, (_, i) => `t${i}`);
  const runs = sunInvocations(['-A', 'psa', '-L', '43,1', ...times.flatMap((t) => ['-T', t])]);
  assert.equal(runs.length, MAX_INVOCATIONS);
  const sizes = runs.map((r) => r.count);
  assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1);
  for (const r of runs) {
    assert.deepEqual(r.args.slice(0, 4), ['-A', 'psa', '-L', '43,1']);
    assert.equal(r.args.length, 4 + 2 * r.count);
  }
  assert.deepEqual(
    runs.flatMap((r) => r.args.slice(4).filter((a) => a !== '-T')),
    times,
  );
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
  p.done(10000, 2); // an invocation of two positions
  assert.equal(p.state(10000).done, 3);
  assert.equal(p.state(10000).left, 3000);
  assert.equal(p.state(20000).left, 0); // late: never negative
  assert.equal(progressLabel(p.state(11000)), '3/4 sun positions · 0:10 elapsed · about 0:02 left');
  p.done(13000);
  assert.equal(p.state(13000).left, null);
  assert.equal(progressLabel(createProgress(1, 0).state(65000)), '1:05 elapsed');
});
