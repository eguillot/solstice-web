import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createFile,
  editFile,
  emptyProject,
  encodingOf,
  encodingWarning,
  holdsOnly,
  importFiles,
  isText,
  isTextName,
  removeFile,
  replaceProject,
  textBytes,
  yamlFiles,
} from '../src/project.js';

const bytes = (text) => new TextEncoder().encode(text);

function sample() {
  const project = emptyProject();
  replaceProject(project, {
    files: { 'plant.yaml': bytes('- sun'), 'rcv.yaml': bytes(''), 'assets/m.stl': bytes('x') },
    scene: 'plant.yaml',
    receivers: 'rcv.yaml',
    modified: { 'assets/m.stl': 1000, 'gone.yaml': 2000 },
  });
  return project;
}

test('project: holds only the files and roles it was opened with', () => {
  const opened = () => ({ ...sample() });
  const project = sample();
  assert.equal(holdsOnly(project, opened()), true);
  editFile(project, 'plant.yaml', bytes('- son')); // same length
  assert.equal(holdsOnly(project, opened()), false);
  editFile(project, 'plant.yaml', bytes('- sun')); // edit undone
  assert.equal(holdsOnly(project, opened()), true);
  createFile(project, 'more.yaml');
  assert.equal(holdsOnly(project, opened()), false);
  removeFile(project, 'more.yaml');
  project.receivers = '';
  assert.equal(holdsOnly(project, opened()), false);
  removeFile(project, 'rcv.yaml');
  assert.equal(holdsOnly(project, opened()), false);
});

test('project: replaced whole, the scene opened, dates only for its files', () => {
  const project = sample();
  assert.equal(project.active, 'plant.yaml');
  assert.deepEqual({ ...project.modified }, { 'assets/m.stl': 1000 });
  assert.deepEqual(yamlFiles(project), ['plant.yaml', 'rcv.yaml']);
  // The maps have no prototype: any file name is a plain key.
  assert.equal(Object.getPrototypeOf(project.files), null);
  assert.equal(Object.getPrototypeOf(project.modified), null);
  // An explicit active file, '' included (no file open), is kept.
  replaceProject(project, { files: { 'a.yaml': bytes('') }, scene: 'a.yaml', active: '' });
  assert.equal(project.active, '');
  assert.equal(project.receivers, '');
  assert.deepEqual({ ...project.modified }, {});
});

test('project: imported files keep their date, the first YAML becomes the scene', () => {
  const project = emptyProject();
  const { refused } = importFiles(project, [
    { name: 'mesh.stl', bytes: bytes('x'), lastModified: 5 },
    { name: 'tower.yaml', bytes: bytes('- sun'), lastModified: 6 },
    { name: 'other.yaml', bytes: bytes(''), lastModified: undefined },
  ]);
  assert.deepEqual(refused, []);
  assert.equal(project.scene, 'tower.yaml');
  assert.equal(project.active, 'other.yaml');
  assert.deepEqual({ ...project.modified }, { 'mesh.stl': 5, 'tower.yaml': 6 });
  // Imported again: replaced, with the new date.
  importFiles(project, [{ name: 'mesh.stl', bytes: bytes('y'), lastModified: 9 }]);
  assert.deepEqual([...project.files['mesh.stl']], [...bytes('y')]);
  assert.equal(project.modified['mesh.stl'], 9);
  assert.equal(project.scene, 'tower.yaml');
});

test('project: an import that would be a file and a folder is refused', () => {
  const project = sample();
  const { refused } = importFiles(project, [
    { name: 'assets', bytes: bytes(''), lastModified: 1 },
    { name: '..', bytes: bytes(''), lastModified: 1 },
    { name: 'ok.txt', bytes: bytes(''), lastModified: 1 },
  ]);
  assert.deepEqual(
    refused.map((r) => r.name),
    ['assets', '..'],
  );
  assert.match(refused[0].reason, /assets and assets\/m\.stl cannot be both/);
  assert.equal(Object.hasOwn(project.files, 'assets'), false);
  assert.equal(project.active, 'ok.txt');
  // The rules of new files: the zip manifest's name refused, a case-only
  // variant imported with a warning.
  const more = importFiles(project, [
    { name: 'solstice-web-project.json', bytes: bytes('{}'), lastModified: 1 },
    { name: 'Plant.yaml', bytes: bytes(''), lastModified: 1 },
  ]);
  assert.deepEqual(
    more.refused.map((r) => r.name),
    ['solstice-web-project.json'],
  );
  assert.deepEqual(
    more.warnings.map((r) => r.name),
    ['Plant.yaml'],
  );
  assert.ok(Object.hasOwn(project.files, 'Plant.yaml'));
});

test('project: a new file is checked, created empty and opened', () => {
  const project = sample();
  assert.match(createFile(project, 'plant.yaml').error, /already exists/);
  assert.match(createFile(project, 'assets').error, /file and a folder/);
  assert.equal(project.active, 'plant.yaml');
  assert.deepEqual(createFile(project, ' notes.txt '), { path: 'notes.txt' });
  assert.equal(project.active, 'notes.txt');
  assert.equal(project.files['notes.txt'].length, 0);
  assert.equal(Object.hasOwn(project.modified, 'notes.txt'), false);
});

test('project: a removed file loses its roles; the scene opens instead', () => {
  const project = sample();
  project.active = 'rcv.yaml';
  removeFile(project, 'rcv.yaml');
  assert.equal(project.receivers, '');
  assert.equal(project.active, 'plant.yaml');
  removeFile(project, 'assets/m.stl');
  assert.equal(Object.hasOwn(project.modified, 'assets/m.stl'), false);
  removeFile(project, 'plant.yaml');
  assert.equal(project.scene, '');
  assert.equal(project.active, '');
  assert.deepEqual(Object.keys(project.files), []);
});

test('project: an edit replaces a file of the project and forgets its date', () => {
  const project = sample();
  assert.equal(editFile(project, 'assets/m.stl', bytes('z')), true);
  assert.deepEqual([...project.files['assets/m.stl']], [...bytes('z')]);
  assert.equal(Object.hasOwn(project.modified, 'assets/m.stl'), false);
  // No file open, or a file removed meanwhile: nothing is created.
  assert.equal(editFile(project, '', bytes('lost')), false);
  assert.equal(editFile(project, 'gone.yaml', bytes('lost')), false);
  assert.equal(Object.hasOwn(project.files, 'gone.yaml'), false);
});

test('project: text detection', () => {
  assert.equal(isText(bytes('- sun: {dni: 1000}\n\ttab\r\n')), true);
  assert.equal(isText(new Uint8Array([0x73, 0, 0x6c])), false);
  assert.equal(isText(new Uint8Array([0x1b, 0x5b])), false);
  assert.equal(isTextName('a/B.YML'), true);
  assert.equal(isTextName('mesh.stl'), false);
});

test('project: a text file that is not UTF-8 is told', () => {
  const latin1 = Uint8Array.from([0x23, 0x20, 0xe0, 0x20, 0x0a]); // "# à "
  const utf16 = Uint8Array.from([0xff, 0xfe, 0x23, 0x00]);
  assert.equal(encodingOf(bytes('# à 🌞')), 'utf-8');
  assert.equal(encodingOf(new Uint8Array(0)), 'utf-8');
  assert.equal(encodingOf(latin1), 'other');
  assert.equal(encodingOf(utf16), 'utf-16');
  assert.equal(encodingOf(Uint8Array.from([0xfe, 0xff, 0x00, 0x23])), 'utf-16');
  assert.equal(encodingWarning('a.yaml', bytes('à')), '');
  assert.match(encodingWarning('a.yaml', latin1), /^a\.yaml is not in UTF-8.*Solstice refuses/);
  assert.doesNotMatch(encodingWarning('a.txt', latin1), /Solstice/);
  assert.match(encodingWarning('a.yaml', utf16), /UTF-16/);
});

test('project: an edit keeps the byte order mark of a file, and adds none', () => {
  const marked = Uint8Array.from([0xef, 0xbb, 0xbf, 0x61]);
  assert.deepEqual([...textBytes('b', marked)], [0xef, 0xbb, 0xbf, 0x62]);
  assert.deepEqual([...textBytes('b', bytes('a'))], [0x62]);
  assert.deepEqual([...textBytes('b')], [0x62]);
});
