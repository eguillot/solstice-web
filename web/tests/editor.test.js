// Unit tests of the editor diagnostics (no DOM): YAML problems found while
// typing, and Solstice error locations turned into editor ranges.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { yaml } from '@codemirror/lang-yaml';
import { EditorState, Text } from '@codemirror/state';
import { solsticeDiagnostic, yamlDiagnostics } from '../src/editor.js';

function diagnostics(text) {
  return yamlDiagnostics(EditorState.create({ doc: text, extensions: [yaml()] }));
}

test('editor: the bundled examples have no YAML diagnostics', () => {
  for (const name of [
    'tower-plant.yaml',
    'tower-plant_receiver.yaml',
    'heliostat-field.yaml',
    'heliostat-field_receiver.yaml',
    'beam_down.yaml',
    'beam_down_receiver.yaml',
  ]) {
    const text = readFileSync(new URL(`../src/examples/${name}`, import.meta.url), 'utf8');
    assert.deepEqual(diagnostics(text), [], name);
  }
});

test('editor: tabs in indentation and syntax errors', () => {
  const tab = diagnostics('- sun:\n\tdni: 900\n');
  assert.equal(tab.length >= 1, true);
  assert.match(tab[0].message, /Tab in indentation/);
  assert.equal(tab[0].from, 7);
  assert.equal(
    tab.every((d) => d.severity === 'warning'),
    true,
  );
  const flow = diagnostics('- a: [1, 2\n- b: 3\n');
  assert.equal(
    flow.some((d) => /syntax/.test(d.message)),
    true,
  );
});

test('editor: Solstice error locations', () => {
  const doc = Text.of(['- sun: &sun', '    dni 900', '    pillbox: {half_angle: 0.27}']);
  const error = { file: 'a.yaml', line: 2, column: 5, message: 'did not find expected key.' };
  const d = solsticeDiagnostic(doc, { ...error, by: [{ file: 'a.yaml', line: 1, column: 3 }] });
  assert.equal(doc.sliceString(d.from, d.to), 'dni 900');
  assert.equal(d.severity, 'error');
  assert.equal(d.message, 'did not find expected key.\n  by a.yaml:1:3');
  // At the end of a line, or on an empty line: a whole line is marked.
  const end = solsticeDiagnostic(doc, { ...error, line: 1, column: 12, by: [] });
  assert.equal(doc.sliceString(end.from, end.to), '- sun: &sun');
  const blank = Text.of(['- sun:', '    dni 900', '', '- material: x']);
  const empty = solsticeDiagnostic(blank, { ...error, line: 3, column: 1, by: [] });
  assert.equal(blank.sliceString(empty.from, empty.to), '    dni 900');
  // Past the end of the (since shortened) text: the last line is marked.
  const past = solsticeDiagnostic(doc, { ...error, line: 99, column: 99, by: [] });
  assert.equal(doc.sliceString(past.from, past.to), '    pillbox: {half_angle: 0.27}');
});
