// Text editor of the project files: CodeMirror 6 (ADR 0009) with YAML syntax
// highlighting, line numbers, search, and diagnostics: YAML syntax errors
// found while typing, and the errors Solstice reported at its last run
// ("file:line:column: message", see parseSolsticeErrors in parsers.js).
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { yaml } from '@codemirror/lang-yaml';
import {
  HighlightStyle,
  indentUnit,
  syntaxHighlighting,
  syntaxTree,
  bracketMatching,
  ensureSyntaxTree,
} from '@codemirror/language';
import { forceLinting, lintGutter, linter } from '@codemirror/lint';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { EditorState, StateEffect } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { tags } from '@lezer/highlight';

const highlight = HighlightStyle.define([
  { tag: tags.comment, color: '#7d8799', fontStyle: 'italic' },
  { tag: [tags.propertyName, tags.definition(tags.propertyName)], color: '#8fc1ff' },
  { tag: [tags.string, tags.special(tags.string)], color: '#a5d68c' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: '#f5b32f' },
  { tag: [tags.labelName, tags.special(tags.name)], color: '#e59aea' }, // anchors, aliases, tags
  { tag: [tags.keyword, tags.meta, tags.processingInstruction], color: '#ff9e64' },
  { tag: [tags.punctuation, tags.separator, tags.squareBracket, tags.brace], color: '#9aa4b5' },
]);

const theme = EditorView.theme(
  {
    '&': { height: '100%', backgroundColor: '#151a23', color: '#dfe6f1' },
    '.cm-scroller': {
      fontFamily: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
      lineHeight: '1.5',
    },
    '.cm-content': { caretColor: '#f5b32f' },
    '.cm-cursor': { borderLeftColor: '#f5b32f' },
    '.cm-gutters': { backgroundColor: '#12161e', color: '#5d6676', border: 'none' },
    '.cm-activeLine': { backgroundColor: '#1b2130' },
    '.cm-activeLineGutter': { backgroundColor: '#1b2130', color: '#a3adbd' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {
      backgroundColor: '#2c3a55 !important',
    },
    '.cm-selectionMatch': { backgroundColor: '#2a3245' },
    '.cm-panels': { backgroundColor: '#1a1f2a', color: '#e3e7ee' },
    '.cm-tooltip': { backgroundColor: '#222937', border: '1px solid #2e3647' },
  },
  { dark: true },
);

/**
 * YAML problems found while typing: tabs in indentation (YAML forbids them)
 * and syntax errors of the YAML grammar. Warnings only: Solstice's own
 * parser (libyaml) decides, at the next run.
 */
export function yamlDiagnostics(state) {
  // Note: in a block scalar (| or >), whitespace beyond the scalar's own
  // indentation is content, where tabs are allowed; this check flags them
  // anyway (rare in Solstice files, and only a warning).
  const found = [];
  const doc = state.doc;
  for (let n = 1; n <= doc.lines; n += 1) {
    const line = doc.line(n);
    const indent = /^[ \t]*/.exec(line.text)[0];
    const tab = indent.indexOf('\t');
    if (tab >= 0) {
      found.push({
        from: line.from + tab,
        to: line.from + indent.length,
        severity: 'warning',
        message: 'Tab in indentation: YAML only allows spaces.',
      });
    }
  }
  let syntax = 0;
  // The whole document parsed (within 200 ms), else what is parsed so far:
  // the end of a partial tree is not an error.
  const tree = ensureSyntaxTree(state, doc.length, 200) ?? syntaxTree(state);
  const partial = tree.length < doc.length;
  tree.iterate({
    enter: (node) => {
      if (!node.type.isError || syntax > 20 || (partial && node.from >= tree.length)) return;
      if (found.some((d) => d.from === node.from && d.message === 'YAML syntax error.')) return;
      syntax += 1;
      const line = doc.lineAt(node.from);
      // An error at the very end (unclosed bracket): mark the last character.
      const from = node.from >= doc.length ? Math.max(0, doc.length - 1) : node.from;
      found.push({
        from,
        to: Math.max(node.to, Math.min(line.to, from + 1)),
        severity: 'warning',
        message: 'YAML syntax error.',
      });
    },
  });
  return found;
}

/** Diagnostic of a Solstice error (1-based line and column) in a document. */
export function solsticeDiagnostic(doc, error) {
  let line = doc.line(Math.min(Math.max(error.line, 1), doc.lines));
  let from = Math.min(line.from + Math.max(error.column - 1, 0), line.to);
  if (from === line.to) {
    // At or past the end of the line (libyaml often points just after the
    // mistake): mark the whole line, or the previous non-empty one, so that
    // the error is underlined, not only in the gutter.
    while (!line.text.trim() && line.number > 1) line = doc.line(line.number - 1);
    from = line.from;
  }
  const by = error.by.map((b) => `\n  by ${b.file}:${b.line}:${b.column}`).join('');
  return {
    from,
    to: Math.max(from, line.to),
    severity: 'error',
    source: 'solstice',
    message: `${error.message}${by}`,
  };
}

// New Solstice errors: lint again.
const errorsChanged = StateEffect.define();

/**
 * Create the editor in `parent`. `onChange(text)` is called on every edit.
 * Each file keeps its own state (undo history, selection, scroll position)
 * while the page is open. Returns { setFile, forget, getText, showErrors, goTo, view }.
 */
export function createEditor(parent, { onChange = () => {} } = {}) {
  let current = '';
  const states = new Map(); // file name -> EditorState, for files left
  // Solstice errors of the last run, by file: shown until the file is edited.
  let runErrors = new Map();

  const lintSource = (view) => {
    const own = (runErrors.get(current) ?? []).map((e) => solsticeDiagnostic(view.state.doc, e));
    const yamlLike = /\.ya?ml$/i.test(current);
    return [...own, ...(yamlLike ? yamlDiagnostics(view.state) : [])];
  };

  const common = [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightActiveLine(),
    drawSelection(),
    history(),
    bracketMatching(),
    highlightSelectionMatches(),
    search({ top: true }),
    indentUnit.of('  '),
    EditorState.tabSize.of(2),
    keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
    syntaxHighlighting(highlight),
    theme,
    linter(lintSource, {
      delay: 300,
      needsRefresh: (update) =>
        update.transactions.some((t) => t.effects.some((e) => e.is(errorsChanged))),
    }),
    lintGutter(),
    EditorView.updateListener.of((update) => {
      if (!update.docChanged) return;
      // Line numbers of Solstice errors no longer hold once edited.
      runErrors.delete(current);
      onChange(update.state.doc.toString());
    }),
  ];
  const makeState = (name, text) =>
    EditorState.create({
      doc: text,
      extensions: [
        common,
        /\.ya?ml$/i.test(name) ? yaml() : [],
        EditorState.readOnly.of(!name),
        EditorView.contentAttributes.of({ 'aria-label': name ? `Contents of ${name}` : 'No file' }),
      ],
    });

  const view = new EditorView({ parent, state: makeState('', '') });

  /** Show `text` as the content of file `name` (empty name: nothing open). */
  function setFile(name, text) {
    if (name === current && view.state.doc.toString() === text) return;
    if (current) states.set(current, view.state);
    const cached = states.get(name);
    current = name;
    view.setState(cached?.doc.toString() === text ? cached : makeState(name, text));
    forceLinting(view);
  }

  /** Forget the state of a file (removed), or of all files (new project). */
  function forget(name) {
    if (name === undefined) states.clear();
    else states.delete(name);
  }

  /** A file was edited elsewhere: the lines of its Solstice errors no longer hold. */
  function dropErrors(name) {
    runErrors.delete(name);
  }

  /**
   * Errors of a Solstice run ([{file, line, column, message, by}] from
   * parseSolsticeErrors); replaces those of the previous run.
   */
  function showErrors(errors) {
    runErrors = new Map();
    for (const e of errors) {
      if (!runErrors.has(e.file)) runErrors.set(e.file, []);
      runErrors.get(e.file).push(e);
    }
    view.dispatch({ effects: errorsChanged.of(null) });
    forceLinting(view);
  }

  /** Put the cursor (and the focus) at a 1-based line and column of the shown file. */
  function goTo(line, column = 1) {
    const doc = view.state.doc;
    const l = doc.line(Math.min(Math.max(line, 1), doc.lines));
    const pos = Math.min(l.from + Math.max(column - 1, 0), l.to);
    view.dispatch({
      selection: { anchor: pos },
      effects: EditorView.scrollIntoView(pos, { y: 'center' }),
    });
    view.focus();
  }

  return {
    setFile,
    forget,
    getText: () => view.state.doc.toString(),
    showErrors,
    dropErrors,
    goTo,
    view,
  };
}
