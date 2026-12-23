import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyProject, replaceProject } from '../src/project.js';
import { createSceneEditor, sceneAssets } from '../src/sceneeditor.js';

const bytes = (text) => new TextEncoder().encode(text);

function setup(files = { 's.yaml': bytes('- a'), 'r.yaml': bytes('- r'), 'm.stl': bytes('x') }) {
  const project = emptyProject();
  replaceProject(project, { files, scene: 's.yaml', receivers: 'r.yaml' });
  const calls = [];
  const edits = [];
  let options;
  let text;
  const handle = {
    ready: Promise.resolve(),
    getText: () => text,
    setYaml: async (yaml) => {
      calls.push(['setYaml', yaml.path, yaml.text]);
      text = yaml.text;
    },
    setAssets: async (assets) => calls.push(['setAssets', Object.keys(assets)]),
    markSaved: () => calls.push(['markSaved']),
  };
  const mount = (_, given) => {
    options = given;
    text = given.yaml.text;
    calls.push(['mount', given.yaml.path, given.yaml.text]);
    return handle;
  };
  const element = { hidden: true, inert: false };
  const message = { hidden: true, textContent: '' };
  const state = { fail: false };
  const editor = createSceneEditor({
    element,
    message,
    project,
    onEdit: (path, value) => edits.push([path, value]),
    loadMount: async () => {
      if (state.fail) throw new Error('offline');
      return mount;
    },
  });
  const type = (value) => {
    text = value;
    options.onChange({ path: options.yaml.path, text: value, patches: [] });
  };
  return { project, editor, calls, edits, element, message, state, type, options: () => options };
}

test('scene editor: gets the files a scene refers to, not the other YAML files', () => {
  const files = Object.assign(Object.create(null), {
    's.yaml': bytes(''),
    'r.YML': bytes(''),
    'a/m.stl': bytes('x'),
    'n.ppm': bytes('y'),
  });
  assert.deepEqual(Object.keys(sceneAssets(files)), ['a/m.stl', 'n.ppm']);
});

test('scene editor: mounted once, on the scene, with the options of ADR 0012', async () => {
  const t = setup();
  await t.editor.show();
  await t.editor.show();
  assert.deepEqual(t.calls, [['mount', 's.yaml', '- a']]);
  assert.equal(t.options().runDir, '');
  assert.equal(t.options().guardUnsaved, false);
  assert.equal(t.options().toolbar, undefined);
  assert.equal(t.element.hidden, false);
  assert.equal(t.message.hidden, true);
});

test('scene editor: its edits come out, and are not sent back to it', async () => {
  const t = setup();
  await t.editor.show();
  t.type('- b');
  assert.deepEqual(t.edits, [['s.yaml', '- b']]);
  t.project.files['s.yaml'] = bytes('- b');
  await t.editor.show();
  assert.equal(t.calls.length, 1, 'the undo history is kept');
});

test('scene editor: follows a text, a scene, a file or a project changed elsewhere', async () => {
  const t = setup();
  await t.editor.show();
  t.project.files['s.yaml'] = bytes('- c');
  await t.editor.show();
  assert.deepEqual(t.calls.at(-1), ['setYaml', 's.yaml', '- c']);
  t.project.files['m2.stl'] = bytes('z');
  await t.editor.show();
  assert.deepEqual(t.calls.at(-1), ['setAssets', ['m.stl', 'm2.stl']]);
  t.project.scene = 'r.yaml';
  await t.editor.show();
  assert.deepEqual(t.calls.at(-1), ['setYaml', 'r.yaml', '- r']);
  // Another project with the same scene text: opened again.
  t.editor.forget();
  await t.editor.show();
  assert.equal(t.calls.length, 5);
  assert.deepEqual(t.calls.at(-1), ['setYaml', 'r.yaml', '- r']);
  assert.equal(t.element.inert, false);
});

test('scene editor: says why there is nothing to edit', async () => {
  const t = setup();
  t.project.scene = '';
  await t.editor.show();
  assert.match(t.message.textContent, /No scene file/);
  assert.equal(t.element.hidden, true);
  assert.deepEqual(t.calls, []);
  t.project.scene = 's.yaml';
  t.state.fail = true;
  await t.editor.show();
  assert.match(t.message.textContent, /could not be loaded \(offline\)/);
  // Shown again: retried.
  t.state.fail = false;
  await t.editor.show();
  assert.equal(t.message.hidden, true);
  assert.equal(t.element.hidden, false);
});

test('scene editor: a project changed during the load is the one opened', async () => {
  const t = setup();
  const shown = t.editor.show();
  t.project.files['s.yaml'] = bytes('- late');
  await shown;
  assert.deepEqual(t.calls, [['mount', 's.yaml', '- late']]);
});
