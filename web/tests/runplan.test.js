import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OUTPUTS,
  checkedOptions,
  geometryArgs,
  isJoint,
  pathCount,
  pathsArgs,
  renderArgs,
  renderOptions,
  resultOptions,
  simulationArgs,
  checkedRealisations,
  formatCount,
  parseCount,
  splitOptions,
  threadArgs,
} from '../src/runplan.js';

// Two sun positions, as directionArgs gives them.
const SUN = ['-D', '180,45', '-D', '90,60'];
// A location and times, as locationTimeArgs gives them (-A -L -T per time).
const LOCATED = ['-A', 'psa', '-L', '43.6,1.4,150', '-T', '2026-06-21T12:00:00Z'];

test('runplan: Options split like a shell, quotes kept together', () => {
  assert.deepEqual(splitOptions(` -G 42  -v "a b" 'c d' `), ['-G', '42', '-v', 'a b', 'c d']);
  assert.deepEqual(splitOptions(''), []);
  assert.deepEqual(splitOptions(undefined), []);
});

test('runplan: -o and sun options refused in Options', () => {
  assert.deepEqual(checkedOptions('-G 7'), ['-G', '7']);
  assert.throws(() => checkedOptions('-o out.txt'), /remove -o; the app chooses the output files/);
  assert.throws(() => checkedOptions('-oout.txt'), /remove -oout\.txt/);
  assert.throws(() => checkedOptions('-D 180,45 -L43,1'), /remove -D, -L; set the sun positions/);
  assert.throws(() => checkedOptions('-A psa -T x'), /remove -A, -T/);
});

test('runplan: -G runs the sun positions jointly', () => {
  assert.equal(isJoint(['-G', '3']), true);
  assert.equal(isJoint(['-G3']), true);
  assert.equal(isJoint(['-v']), false);
});

test('runplan: threads, at least one', () => {
  assert.deepEqual(threadArgs('8'), ['-t', '8']);
  for (const v of ['', '0', '-2', 'abc']) assert.deepEqual(threadArgs(v), ['-t', '1'], v);
});

test('runplan: geometry of the first sun position', () => {
  assert.deepEqual(geometryArgs({ sun: SUN, scene: 'plant.yaml' }), [
    '-D',
    '180,45',
    '-g',
    'format=obj:split=object',
    '-o',
    'geometry.obj',
    '-f',
    'plant.yaml',
  ]);
  assert.deepEqual(
    geometryArgs({ sun: LOCATED, extra: ['-G', '1'], scene: 's.yaml' }).slice(0, 8),
    [...LOCATED.slice(0, 6), '-G', '1'],
  );
});

test('runplan: simulation of a group of sun positions', () => {
  const common = { threads: '4', receivers: 'rcv.yaml', extra: ['-G', '1'], scene: 'plant.yaml' };
  assert.deepEqual(simulationArgs({ ...common, realisations: '20000', sun: SUN }), [
    '-t',
    '4',
    '-n',
    '20000',
    ...SUN,
    '-R',
    'rcv.yaml',
    '-G',
    '1',
    '-o',
    'simulation.txt',
    '-f',
    'plant.yaml',
  ]);
  // No receivers file: no -R; an empty count: the default.
  const bare = simulationArgs({ threads: '', realisations: '', sun: SUN, scene: 'p.yaml' });
  assert.deepEqual(bare.slice(0, 4), ['-t', '1', '-n', '10000']);
  assert.equal(bare.includes('-R'), false);
});

test('runplan: radiative paths of the first sun position', () => {
  assert.equal(pathCount('20'), 20);
  for (const v of ['', '0', '-3', 'x']) assert.equal(pathCount(v), 0, v);
  assert.deepEqual(
    pathsArgs({ threads: '2', paths: 20, sun: SUN, receivers: 'r.yaml', scene: 'p.yaml' }),
    [
      '-t',
      '2',
      '-n',
      '20',
      '-D',
      '180,45',
      '-R',
      'r.yaml',
      '-p',
      'default',
      '-o',
      'paths.vtk',
      '-f',
      'p.yaml',
    ],
  );
});

test('runplan: rendering options and command line', () => {
  assert.equal(
    renderOptions({ size: ' 800x600 ', spp: '0', mode: 'draft', camera: '' }),
    'img=800x600:spp=1:rmode=draft',
  );
  const camera = 'pos=0,0,10:tgt=0,0,0:up=0,1,0:fov=60';
  assert.equal(
    renderOptions({ size: '64x48', spp: '16', mode: 'pt', camera: ` ${camera} ` }),
    `img=64x48:spp=16:rmode=pt:${camera}`,
  );
  for (const size of ['', '800', '800x', 'x600', '800 x 600', '-1x5']) {
    assert.throws(() => renderOptions({ size, spp: '1', mode: 'pt' }), /Invalid image size/, size);
  }
  assert.deepEqual(
    renderArgs({ threads: '3', sun: SUN, extra: ['-v'], render: 'img=8x8', scene: 'p.yaml' }),
    ['-t', '3', ...SUN, '-v', '-r', 'img=8x8', '-o', 'render.ppm', '-f', 'p.yaml'],
  );
});

test('runplan: every command writes the output it is read back from', () => {
  const sun = SUN;
  const scene = 'p.yaml';
  const commands = {
    geometry: geometryArgs({ sun, scene }),
    simulation: simulationArgs({ threads: '1', realisations: '1', sun, scene }),
    paths: pathsArgs({ threads: '1', paths: 1, sun, scene }),
    render: renderArgs({ threads: '1', sun, render: 'img=1x1', scene }),
  };
  for (const [kind, args] of Object.entries(commands)) {
    assert.equal(args[args.indexOf('-o') + 1], OUTPUTS[kind], kind);
    assert.deepEqual(args.slice(-2), ['-f', scene], kind);
  }
});

test('runplan: realisations with thousands separators', () => {
  assert.equal(formatCount(1000000000), '1\u202f000\u202f000\u202f000');
  assert.equal(formatCount(999), '999');
  assert.equal(formatCount(12345), '12\u202f345');
  for (const text of [
    '1000000',
    '1 000 000',
    '1\u202f000\u202f000',
    "1'000'000",
    '1_000_000',
    ' 1\u00a0000 000 ',
  ])
    assert.equal(parseCount(text), 1e6, text);
  assert.equal(parseCount(''), null);
  assert.equal(parseCount('  '), null);
  for (const text of ['1e6', '1.5', '-3', 'abc', '1,000', '99999999999999999999'])
    assert.ok(Number.isNaN(parseCount(text)), text);
  assert.equal(checkedRealisations(''), 10000);
  assert.equal(checkedRealisations(formatCount(20000)), 20000);
  assert.throws(() => checkedRealisations('0'), /Realisations: "0" is not a whole number/);
  assert.throws(() => checkedRealisations('1,5'), /Realisations/);
  // Solstice's -n is an unsigned long: 32 bits in the web build.
  assert.equal(checkedRealisations('4 294 967 295'), 2 ** 32 - 1);
  assert.throws(
    () => checkedRealisations('4294967296'),
    /4\u202f294\u202f967\u202f295, its 32-bit limit/,
  );
  assert.throws(() => checkedRealisations('5 000 000 000'), /more than the web build/);
  // The command line gets the plain number.
  const args = simulationArgs({
    threads: '1',
    realisations: '1 000 000',
    sun: SUN,
    scene: 'p.yaml',
  });
  assert.deepEqual(args.slice(2, 4), ['-n', '1000000']);
});

test('runplan: the options a result depends on', () => {
  const form = {
    'sun-mode': 'direction',
    sun: '180,45',
    'sun-times': '2026-06-21T12:00',
    realisations: '1000',
    paths: '100',
    extra: '',
    threads: '4',
  };
  const same = (change, from = form, options) =>
    resultOptions({ ...from, ...change }, options) === resultOptions(from, options);
  assert.ok(same({ sun: ' 180,45 ' }));
  assert.ok(same({ paths: '0', 'input-hashes': 'sha256' }));
  assert.ok(same({ 'sun-times': '2026-12-21T12:00' }), 'not used by directions');
  for (const change of [
    { sun: '90,45' },
    { 'sun-mode': 'time' },
    { realisations: '2000' },
    { extra: '-G 1' },
    { threads: '2' },
  ]) {
    assert.ok(!same(change), JSON.stringify(change));
  }
  assert.ok(same({ realisations: '2000' }, form, { rendering: true }));
  const time = { ...form, 'sun-mode': 'time' };
  assert.ok(same({ sun: '90,45' }, time));
  assert.ok(!same({ 'sun-times': '2026-12-21T12:00' }, time));
});
