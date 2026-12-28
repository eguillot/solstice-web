import test from 'node:test';
import assert from 'node:assert/strict';
import { createSceneEditor, sceneAssets } from '../src/sceneeditor.js';

const bytes = (text) => new TextEncoder().encode(text);

/** A scene editor on a fake solstice-gui, which records the calls it gets. */
function setup({ load, onSun, unavailable } = {}) {
  const calls = [];
  const edits = [];
  const host = { hidden: false, inert: false };
  const note = { hidden: true, textContent: '' };
  let options;
  let sunShown;
  let listed = false; // clearing an empty list is not recorded
  let opened; // settles the last setYaml
  let typed; // typed, not reported yet
  const mount = (element, given) => {
    options = given;
    sunShown = given.sun;
    calls.push(['mount', given.yaml, Object.keys(given.assets), given.sun]);
    return {
      setYaml: (yaml, assets) => {
        calls.push(['setYaml', yaml, Object.keys(assets)]);
        return new Promise((resolve) => (opened = resolve));
      },
      ready: Promise.resolve(),
      getText: () => typed ?? given.yaml.text,
      getSun: () => sunShown,
      setDiagnostics: (list) => {
        if (list.length || listed) calls.push(['setDiagnostics', list.map((e) => e.message)]);
        listed = list.length > 0;
      },
      selectAt: (line, column) => {
        calls.push(['selectAt', line, column]);
        return line === 1 ? '0/sun' : null;
      },
      setAssets: (assets) => calls.push(['setAssets', Object.keys(assets)]),
      setSun: (sun) => {
        calls.push(['setSun', sun]);
        sunShown = sun;
        options.onSunChange(sun); // as solstice-gui does
      },
      markSaved: () => calls.push(['markSaved']),
    };
  };
  const scene = createSceneEditor(host, note, {
    onEdit: (path, text) => edits.push([path, text]),
    onSun,
    unavailable,
    load: load ?? (async () => mount),
  });
  const take = () => calls.splice(0);
  return {
    scene,
    host,
    note,
    edits,
    take,
    mount,
    setSun: (sun) => {
      sunShown = sun;
      options.onSunChange(sun);
    },
    edit: (path, text) => options.onChange({ path, text }),
    type: (text) => (typed = text),
    opened: async () => {
      opened();
      await new Promise(setImmediate);
    },
  };
}

const project = () => ({
  scene: 'scene.yaml',
  files: {
    'scene.yaml': bytes('- sun: {dni: 1000}\n'),
    'receivers.yml': bytes(''),
    'mesh.stl': bytes('solid'),
  },
});

test('scene editor: the other YAML files are not given', () => {
  assert.deepEqual(Object.keys(sceneAssets(project().files)), ['mesh.stl']);
});

test('scene editor: shown again unchanged, it keeps its history', async () => {
  const { scene, take, edits, edit } = setup();
  const p = project();
  const sun = { azimuth: 270, elevation: 55 };
  await scene.sync(p, sun);
  assert.deepEqual(take(), [
    ['mount', { path: 'scene.yaml', text: '- sun: {dni: 1000}\n' }, ['mesh.stl'], sun],
  ]);
  edit('scene.yaml', '- sun: {dni: 900}\n');
  assert.deepEqual(edits, [['scene.yaml', '- sun: {dni: 900}\n']]);
  p.files['scene.yaml'] = bytes('- sun: {dni: 900}\n');
  await scene.sync(p, { ...sun });
  assert.deepEqual(take(), []);
  scene.saved();
  assert.deepEqual(take(), [['markSaved']]);
});

test('scene editor: only what changed elsewhere is given', async () => {
  const { scene, take, host, opened } = setup();
  const p = project();
  await scene.sync(p);
  take();
  // The text: no edit until the new one is there, whatever opens last.
  p.files['scene.yaml'] = bytes('- sun: {dni: 1}\n');
  scene.sync(p); // settles with the text
  assert.deepEqual(take(), [
    ['setYaml', { path: 'scene.yaml', text: '- sun: {dni: 1}\n' }, ['mesh.stl']],
  ]);
  assert.equal(host.inert, true);
  await opened();
  assert.equal(host.inert, false);
  // Another file of the scene, and the sun.
  p.files['mesh.stl'] = bytes('solid 2');
  await scene.sync(p, { azimuth: 1, elevation: 2 });
  assert.deepEqual(take(), [
    ['setAssets', ['mesh.stl']],
    ['setSun', { azimuth: 1, elevation: 2 }],
  ]);
  // A YAML file the editor does not hold.
  p.files['receivers.yml'] = bytes('- name: x\n');
  await scene.sync(p, { azimuth: 1, elevation: 2 });
  assert.deepEqual(take(), []);
});

test('scene editor: another project with the same scene is opened again', async () => {
  const { scene, take, opened } = setup();
  const sun = { azimuth: 270, elevation: 55 };
  await scene.sync(project(), sun);
  take();
  scene.forget();
  scene.sync(project(), sun);
  // The sun too: one set in the editor was for the project before.
  const calls = take();
  assert.equal(calls[0][0], 'setYaml');
  assert.deepEqual(calls[1], ['setSun', sun]);
  await opened();
  // Once only.
  const p = project();
  await scene.sync(p, sun);
  take();
  await scene.sync(p, sun);
  assert.deepEqual(take(), []);
});

test('scene editor: a sun set there goes to the form, or stays its own', async () => {
  const suns = [];
  let takes = true;
  const { scene, take, setSun } = setup({ onSun: (sun) => suns.push(sun) > 0 && takes });
  const [a, b, c] = [10, 20, 30].map((azimuth) => ({ azimuth, elevation: 45 }));
  const p = project();
  await scene.sync(p, a);
  take();
  setSun(b);
  assert.deepEqual(suns, [b]);
  // The form holds it now: nothing to give back; then the form changes.
  await scene.sync(p, b);
  assert.deepEqual(take(), []);
  await scene.sync(p, c);
  assert.deepEqual(take(), [['setSun', c]]);
  assert.deepEqual(suns, [b], 'the direction we give is not reported');
  // Not taken (several directions in the form): kept in the editor.
  await scene.sync(p, null);
  take();
  takes = false;
  setSun(a);
  await scene.sync(p, null);
  assert.deepEqual(take(), []);
});

test("scene editor: the form's sun is back when shown again without one", async () => {
  const { scene, take, setSun } = setup();
  const p = project();
  const sun = { azimuth: 270, elevation: 55 };
  await scene.sync(p, sun);
  take();
  setSun(null);
  await scene.sync(p, sun);
  assert.deepEqual(take(), [['setSun', sun]]);
});

const error = (line, message, by = [], file = 'scene.yaml') => ({
  file,
  line,
  column: 2,
  message,
  by: by.map((l) => ({ file, line: l, column: 3 })),
});

test('scene editor: the errors of a run, on their node', async () => {
  const { scene, take, edit } = setup();
  const p = project();
  const ran = p.files['scene.yaml'];
  // Before the editor is loaded; the errors of the receivers file are not its.
  const errors = [error(9, 'bad', [8, 1, 1]), error(1, 'r', [], 'receivers.yml')];
  scene.showErrors('scene.yaml', ran, errors, { select: true });
  await scene.sync(p);
  assert.deepEqual(take().slice(1), [
    ['setDiagnostics', ['bad']],
    ['selectAt', 9, 2],
    ['selectAt', 8, 3],
    ['selectAt', 1, 3], // found: no further
  ]);
  // Shown again: still listed, the selection left alone.
  await scene.sync(p);
  assert.deepEqual(take(), [['setDiagnostics', ['bad']]]);
  // A run that ends while the editor is shown: at once, nothing selected.
  scene.showErrors('scene.yaml', ran, [error(1, 'other')]);
  await new Promise(setImmediate);
  assert.deepEqual(take(), [['setDiagnostics', ['other']]]);
  // Edited: their lines no longer hold.
  edit('scene.yaml', '- sun: {dni: 900}\n');
  p.files['scene.yaml'] = bytes('- sun: {dni: 900}\n');
  await scene.sync(p);
  assert.deepEqual(take(), [['setDiagnostics', []]]);
  // Errors of a text edited during the run.
  scene.showErrors('scene.yaml', ran, [error(1, 'late')], { select: true });
  await scene.sync(p);
  assert.deepEqual(take(), []);
});

test('scene editor: errors wait for the text, and go with the project', async () => {
  const { scene, take, opened } = setup();
  const p = project();
  await scene.sync(p);
  take();
  p.files['scene.yaml'] = bytes('- sun: {dni: x}\n');
  scene.showErrors('scene.yaml', p.files['scene.yaml'], [error(1, 'bad')], { select: true });
  scene.sync(p);
  await new Promise(setImmediate);
  assert.deepEqual(
    take().map(([call]) => call),
    ['setYaml'],
  );
  await opened();
  assert.deepEqual(take(), [
    ['setDiagnostics', ['bad']],
    ['selectAt', 1, 2],
  ]);
  scene.forget();
  scene.sync(p);
  await opened();
  assert.deepEqual(
    take().map(([call, list]) => [call, call === 'setDiagnostics' && list]),
    [
      ['setYaml', false],
      ['setSun', false],
      ['setDiagnostics', []],
    ],
  );
});

test('scene editor: without a scene, a note instead', async () => {
  const { scene, take, host, note } = setup();
  await scene.sync({ files: {}, scene: '' });
  assert.match(note.textContent, /No scene file/);
  assert.equal(host.hidden, true);
  assert.deepEqual(take(), []); // nothing loaded for it
  await scene.sync(project());
  assert.equal(host.hidden, false);
  assert.equal(note.hidden, true);
  assert.equal(take()[0][0], 'mount');
});

test('scene editor: the project replaced while it loads', async () => {
  let loaded;
  const s = setup({ load: () => new Promise((resolve) => (loaded = resolve)) });
  const first = s.scene.sync(project());
  assert.match(s.note.textContent, /Loading/);
  const other = { scene: 'b.yaml', files: { 'b.yaml': bytes('- b\n') } };
  const second = s.scene.sync(other);
  loaded(s.mount);
  await Promise.all([first, second]);
  assert.deepEqual(s.take(), [['mount', { path: 'b.yaml', text: '- b\n' }, [], null]]);
});

test('scene editor: a failed load is said, and tried again', async () => {
  let offline = true;
  const s = setup({
    load: async () => {
      if (offline) throw new Error('offline');
      return s.mount;
    },
  });
  await s.scene.sync(project());
  assert.match(s.note.textContent, /could not be loaded \(offline\)/);
  assert.equal(s.host.hidden, true);
  offline = false;
  await s.scene.sync(project());
  assert.equal(s.host.hidden, false);
  assert.equal(s.take()[0][0], 'mount');
});

test('what is typed and waits for a pause is handed over on leaving, once', async () => {
  const { scene, edits, type, opened } = setup();
  scene.flush(); // not mounted yet
  await scene.sync(project());
  scene.flush();
  assert.deepEqual(edits, [], 'nothing typed');
  type('- sun: {dni: 900}\n');
  scene.flush();
  scene.flush();
  assert.deepEqual(edits, [['scene.yaml', '- sun: {dni: 900}\n']]);
  // While another text is being opened, the one shown is not that of the scene.
  const other = project();
  other.files['scene.yaml'] = bytes('- sun: {dni: 1}\n');
  const syncing = scene.sync(other);
  scene.flush();
  assert.equal(edits.length, 1);
  await opened();
  await syncing;
});

test('scene editor: not loaded where it cannot be used, the reason shown', async () => {
  const { scene, host, note, take } = setup({ unavailable: () => 'No WebGL 2.' });
  await scene.sync(project());
  assert.deepEqual(take(), []);
  assert.equal(note.textContent, 'No WebGL 2.');
  assert.deepEqual([note.hidden, host.hidden], [false, true]);
});
