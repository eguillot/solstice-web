// Unit tests of the run progress (sun positions grouped into invocations, time left).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_INVOCATIONS,
  createProgress,
  formatDuration,
  TARGET_INVOCATION_MS,
  planInvocations,
  progressLabel,
  splitSunArgs,
} from '../src/progress.js';

/** Every invocation of a plan, each run lasting `msPerPosition` per position. */
function runPlan(plan, msPerPosition = () => 0) {
  const runs = [];
  for (let run = plan.next(); run; run = plan.next()) {
    runs.push(run);
    plan.record(run.count, run.count * msPerPosition(runs.length));
  }
  return runs;
}

test('progress: sun arguments split into common options and positions', () => {
  assert.deepEqual(splitSunArgs(['-A', 'psa', '-L', '43,1', '-T', 't1', '-D90,45']), {
    prefix: ['-A', 'psa', '-L', '43,1'],
    positions: [['-T', 't1'], ['-D90,45']],
  });
});

test('progress: the first position alone, then groups of about 2 s', () => {
  const dirs = Array.from({ length: 100 }, (_, i) => ['-D', `${i},45`]).flat();
  // 100 ms per position: 1, then groups of 20 (2 s).
  const runs = runPlan(planInvocations(dirs), () => 100);
  assert.deepEqual(
    runs.map((r) => r.count),
    [1, 20, 20, 20, 20, 19],
  );
  assert.deepEqual(
    runs.map((r) => r.first),
    [0, 1, 21, 41, 61, 81],
  );
  // Order kept, each position once.
  assert.deepEqual(
    runs.flatMap((r) => r.args),
    dirs,
  );
  assert.equal(TARGET_INVOCATION_MS, 2000);
});

test('progress: slow positions run one by one, fast ones all at once', () => {
  const dirs = Array.from({ length: 5 }, (_, i) => ['-D', `${i},45`]).flat();
  assert.deepEqual(
    runPlan(planInvocations(dirs), () => 5000).map((r) => r.count),
    [1, 1, 1, 1, 1],
  );
  assert.deepEqual(
    runPlan(planInvocations(dirs), () => 1).map((r) => r.count),
    [1, 4],
  );
  // No run time recorded: the rest at once.
  const plan = planInvocations(dirs);
  plan.next();
  plan.record(1, undefined);
  assert.equal(plan.next().count, 4);
});

test('progress: the fixed part of the run time is removed after two groups', () => {
  // 75 ms of scene read + 5 ms per position: the probe gives 80 ms per
  // position (a group of 25), then the slope gives 5 ms (groups of 400).
  const dirs = Array.from({ length: 2000 }, (_, i) => ['-D', `${i},45`]).flat();
  const plan = planInvocations(dirs, { max: 100 });
  const counts = [];
  for (let run = plan.next(); run; run = plan.next()) {
    counts.push(run.count);
    plan.record(run.count, 75 + 5 * run.count);
  }
  assert.deepEqual(counts, [1, 25, 400, 400, 400, 400, 374]);
});

test('progress: the group size follows the latest time per position', () => {
  const dirs = Array.from({ length: 50 }, (_, i) => ['-D', `${i},45`]).flat();
  // 1 s, then 100 ms, per position.
  const runs = runPlan(planInvocations(dirs), (n) => (n === 1 ? 1000 : 100));
  assert.deepEqual(
    runs.map((r) => r.count),
    [1, 2, 20, 20, 7],
  );
});

test('progress: a year at hourly steps stays within MAX_INVOCATIONS', () => {
  // Slow positions (1 s): the bound decides, with the -A/-L prefix in each.
  const times = Array.from({ length: 4401 }, (_, i) => `t${i}`);
  const args = ['-A', 'psa', '-L', '43,1', ...times.flatMap((t) => ['-T', t])];
  const runs = runPlan(planInvocations(args), () => 1000);
  assert.ok(runs.length <= MAX_INVOCATIONS, `${runs.length} invocations`);
  assert.equal(runs[0].count, 1);
  for (const r of runs) {
    assert.deepEqual(r.args.slice(0, 4), ['-A', 'psa', '-L', '43,1']);
    assert.equal(r.args.length, 4 + 2 * r.count);
  }
  assert.deepEqual(
    runs.flatMap((r) => r.args.slice(4).filter((a) => a !== '-T')),
    times,
  );
});

test('progress: joint runs and runs without positions are one invocation', () => {
  assert.deepEqual(runPlan(planInvocations(['-D90,45', '-D', '10,20'], { joint: true })), [
    { args: ['-D90,45', '-D', '10,20'], count: 2, first: 0 },
  ]);
  const plan = planInvocations(['-x']);
  assert.equal(plan.total, 1);
  assert.deepEqual(runPlan(plan), [{ args: ['-x'], count: 1, first: 0 }]);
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
