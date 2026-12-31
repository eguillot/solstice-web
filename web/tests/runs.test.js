import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editFile, emptyProject, replaceProject } from '../src/project.js';
import { createRuns, failureMessage } from '../src/runs.js';

const bytes = (text) => new TextEncoder().encode(text);
const text = (b) => new TextDecoder().decode(b);
const tick = () => new Promise((resolve) => setImmediate(resolve));

function sample() {
  const project = emptyProject();
  replaceProject(project, {
    files: { 'plant.yaml': bytes('dni 900'), 'rcv.yaml': bytes('') },
    scene: 'plant.yaml',
    receivers: 'rcv.yaml',
  });
  return project;
}

/** A fake runSolstice, each invocation ended by hand, and the hooks' calls. */
function setup() {
  const invocations = [];
  const calls = [];
  const runSolstice = (opts) => {
    let settle;
    const promise = new Promise((resolve, reject) => (settle = { resolve, reject }));
    const invocation = {
      ...opts,
      cancelled: false,
      end: (output = '', code = 0) =>
        settle.resolve({ code, elapsed: 1, files: { [opts.outputs[0]]: output } }),
    };
    invocations.push(invocation);
    return {
      promise,
      cancel() {
        invocation.cancelled = true;
        settle.reject(Object.assign(new Error('Cancelled'), { cancelled: true }));
      },
    };
  };
  const hook =
    (name) =>
    (...args) =>
      calls.push([name, ...args]);
  const hooks = Object.fromEntries(
    ['busy', 'command', 'status', 'line', 'exit', 'errors', 'progress', 'failed'].map((n) => [
      n,
      hook(n),
    ]),
  );
  const of = (name) => calls.filter(([n]) => n === name).map(([, ...args]) => args);
  return { runs: createRuns(runSolstice, hooks), invocations, calls, of };
}

const suns = (n) => Array.from({ length: n }, (_, i) => ['-D', `${i},50`]).flat();

test('runs: an edit during a run does not reach its next invocations (AUD-16)', async () => {
  const { runs, invocations, of } = setup();
  const project = sample();
  let output;
  const done = runs.start(project, async (action) => {
    output = await action.perSun(
      'Run',
      suns(3),
      (g) => [...g, '-R', action.project.receivers, action.project.scene],
      'out',
    );
  });
  editFile(project, 'plant.yaml', bytes('dni 450'));
  project.receivers = '';
  project.scene = 'other.yaml';
  while (!output) {
    await tick();
    invocations.at(-1).end('x');
  }
  await done;
  assert.ok(invocations.length >= 2);
  for (const { files, args } of invocations) {
    assert.equal(text(files['plant.yaml']), 'dni 900');
    assert.deepEqual(args.slice(-3), ['-R', 'rcv.yaml', 'plant.yaml']);
  }
  assert.equal(output, 'x'.repeat(invocations.length));
  assert.deepEqual(of('busy'), [[true], [false]]);
  assert.deepEqual(of('progress').at(-1), [null]);
  assert.deepEqual(of('failed'), []);
});

test('runs: stop ends the action, between two invocations too', async () => {
  const { runs, invocations, of } = setup();
  const done = runs.start(sample(), (a) => a.solstice('Run', ['-n', '1'], ['out']));
  runs.stop();
  await done;
  assert.equal(invocations[0].cancelled, true);
  assert.equal(of('failed')[0][0].cancelled, true);
  assert.deepEqual(of('busy'), [[true], [false]]);

  const late = runs.start(sample(), async (a) => {
    await tick(); // e.g. the checksums of the files
    await a.solstice('Run', [], ['out']);
  });
  runs.stop();
  await late;
  assert.equal(invocations.length, 1, 'nothing runs once stopped');
  assert.equal(of('failed').length, 2);
  runs.stop(); // nothing to stop
});

test('runs: an action replaces the one in progress, which tells nothing more (AUD-17)', async () => {
  const { runs, invocations, calls, of } = setup();
  const first = runs.start(sample(), (a) => a.perSun('Run', suns(5), (g) => g, 'out'));
  assert.equal(runs.abandon(), true);
  assert.equal(invocations[0].cancelled, true);
  assert.deepEqual(of('busy'), [[true], [false]]);
  const before = calls.length;
  await first;
  assert.equal(calls.length, before);

  const preview = runs.start(sample(), (a) => a.solstice('Geometry', [], ['out']), {
    stoppable: false,
  });
  const second = runs.start(sample(), (a) => a.solstice('Run', [], ['out']));
  await preview;
  assert.equal(invocations[1].cancelled, true);
  runs.stop(); // the second, not the preview
  await second;
  assert.equal(invocations[2].cancelled, true);
  assert.deepEqual(of('busy'), [[true], [false], [true], [false]]);
  assert.equal(runs.abandon(), false);
});

test('runs: commands and located errors belong to their action', async () => {
  const { runs, invocations, of } = setup();
  let commands;
  const fail = async (stderr) => {
    const done = runs.start(sample(), (a) => {
      commands = a.commands;
      return a.solstice('Run', ['-n', '1'], ['out']);
    });
    invocations.at(-1).onLine('stderr', stderr);
    invocations.at(-1).end('', 1);
    await done;
    return of('failed').at(-1)[0].message;
  };
  assert.match(await fail('plant.yaml:9:10: wrong dni'), /^plant\.yaml:9:10: wrong dni/);
  const [located, { first, project }] = of('errors')[0];
  assert.equal(located.length, 1);
  assert.equal(first.line, 9);
  assert.equal(project.scene, 'plant.yaml');
  assert.equal(await fail('no luck'), 'Solstice failed: no luck');
  assert.match(await fail(''), /exit code 1.*see the log/);
  assert.deepEqual(of('errors')[1][0], []);
  assert.deepEqual(commands, [['-n', '1']]);
  await runs.start(emptyProject(), (a) => a.solstice('Run', [], ['out']));
  assert.match(of('failed').at(-1)[0].message, /No scene file/);
});

// Lines printed by Solstice (AUD-25, #119).
test('runs: a failure gives the reason of Solstice, and the memory when it is full', () => {
  const said = (lines, memory = 2 ** 28) => failureMessage({ code: -1, memory }, lines);
  assert.equal(
    said([
      'error: Error opening file meshes/dampers.stl -- No such file or directory',
      'Could not setup the entity node.',
    ]),
    'Solstice failed: Error opening file meshes/dampers.stl -- No such file or directory',
  );
  assert.equal(
    said(["./this.program: invalid option argument '0' -- 'n'"]),
    "Solstice failed: invalid option argument '0' -- 'n'",
  );
  assert.equal(said(['', 'warning: odd', 'no luck']), 'Solstice failed: no luck');
  assert.match(said([]), /exit code -1.*see the log/);
  const flux = 'Error in integrating the solar flux.';
  assert.equal(said([flux]), `Solstice failed: ${flux}`);
  assert.equal(said([flux], undefined), `Solstice failed: ${flux}`);
  assert.match(said([flux], 4 * 2 ** 30), /solar flux\. The run had filled .* Threads first/);
});
