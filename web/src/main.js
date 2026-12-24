import './style.css';
import { createEditor } from './editor.js';
import { createSceneEditor } from './sceneeditor.js';
import { createProgress, planInvocations, progressLabel } from './progress.js';
import { MANIFEST, projectFromZip, projectToZip } from './projectzip.js';
import { EXAMPLES, loadExample } from './examples/index.js';
import {
  createFile,
  editFile,
  emptyProject,
  encodingWarning,
  holdsOnly,
  importFiles,
  isText,
  isTextName,
  removeFile,
  replaceProject,
  textBytes,
  yamlFiles,
} from './project.js';
import { runSolstice } from './runner.js';
import {
  OUTPUTS,
  checkedOptions,
  checkedRealisations,
  formatCount,
  geometryArgs,
  isJoint,
  pathCount,
  pathsArgs,
  renderArgs,
  renderOptions,
  parseCount,
  simulationArgs,
} from './runplan.js';
import {
  parseGeometry,
  parsePaths,
  parseRendering,
  parseSimulation,
  parseSolsticeErrors,
  sunLabel,
  sunSlug,
} from './parsers.js';
import { PlantViewer } from './viewer.js';
import { DEFAULT_PALETTE, PALETTES, colormapCss } from './colormap.js';
import { openMapReader } from './mapreader.js';
import { DEFAULT_FLUX_UNIT, FLUX_UNITS, fluxUnit } from './units.js';
import { parseYaml, sceneFrames } from './sceneframes.js';
import { fieldSide, mapsToCsv } from './fluxmap.js';
import {
  annotateLocalTimes,
  annotateSpaBlocks,
  directionArgs,
  directionText,
  locationTimeArgs,
  parseDeltaUT1,
  parseLocalTimes,
  parseLocation,
  parseSavedUtcTimes,
  parseUtcTimes,
  pinnedLocalTimes,
  singleDirection,
  spaPlan,
} from './sunargs.js';
import { drawFluxMaps } from './fluxmap-png.js';
import { parseTimeZone, solarNoons, utcToLocal } from './localtime.js';
import {
  SHARE_MAX_LENGTH,
  SHARE_PREFIX,
  SHARE_WARN_LENGTH,
  decodeShare,
  deserializeProject,
  encodeShare,
  serializeProject,
  shareData,
} from './share.js';
import {
  BUILD_INFO,
  buildEntries,
  inputChecksums,
  manifestProvenance,
  pngProvenance,
  pngWithText,
  provenanceEntries,
  provenanceLines,
  versionLabel,
  withCsvHeader,
} from './provenance.js';
import { renderMapCards, renderResults } from './results.js';
import {
  createProjectStore,
  indexedDbBackend,
  legacyLocalStorage,
  projectRecord,
} from './storage.js';

const $ = (id) => document.getElementById(id);
const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();
const editor = createEditor($('editor'), { onChange: (text) => fileEdited(project.active, text) });

/* ------------------------------------------------------------------------ */
/* Environment                                                              */
/* ------------------------------------------------------------------------ */
const cores = navigator.hardwareConcurrency || 4;
const isolated = window.crossOriginIsolated === true;
$('threads').value = String(Math.max(1, cores));
$('env').innerHTML = isolated
  ? `<span class="ok">● multi-threaded</span> ${cores} cores`
  : '<span class="ko">● cross-origin isolation unavailable</span> (reload the page)';

/* ------------------------------------------------------------------------ */
/* Project: a set of files, one scene and one receivers file                */
/* ------------------------------------------------------------------------ */
// State and its changes: project.js; shown here, saved by storage.js.
const project = emptyProject();

const RUN_OPTIONS = [
  'sun-mode',
  'sun',
  'sun-location',
  'sun-times',
  'sun-algo',
  'sun-tz',
  'sun-dut1',
  'sun-refraction',
  'realisations',
  'paths',
  'extra',
  'input-hashes',
];
// Saved as plain digits (projects, share links, zips), shown with separators.
const savedValue = (k) => {
  const n = k === 'realisations' ? parseCount($(k).value) : null;
  return n !== null && !Number.isNaN(n) ? String(n) : $(k).value;
};
const runOptions = () => ({
  ...Object.fromEntries(RUN_OPTIONS.map((k) => [k, savedValue(k)])),
  'sun-times-utc': ianaUtcTimes(),
});

/*
 * Times typed in an IANA zone depend on the browser's time zone rules, which
 * can change between versions. The UTC times they gave are saved with the
 * project and share links (sun-times-utc) and, when the project is opened
 * again, they are the ones used, as long as Times and Time zone are not
 * edited: a saved project sends Solstice the same instants wherever and
 * whenever it is reopened (docs/sun-position.md).
 */
let savedUtc = null; // { text, zone, utc: [...] } from the opened project

/**
 * The times of the inputs, with the saved UTC times when Times and Time zone
 * are those of the opened project (sunargs pinnedLocalTimes), even if this
 * browser's rules no longer accept them.
 */
function effectiveTimes(text, zone) {
  if (savedUtc && savedUtc.text === text && savedUtc.zone === zone) {
    return pinnedLocalTimes(text, zone, savedUtc.utc);
  }
  return parseLocalTimes(text, zone);
}

/** Status text when saved UTC times are used instead of this browser's. */
function savedUtcNote(times) {
  if (!times?.rules) return '';
  const fmt = (list) => list.map((t) => t.replace('T', ' ')).join(', ');
  const rules = times.rules.utc
    ? `the local times shown would give ${fmt(times.rules.utc)} UTC`
    : `the local times shown cannot be converted (${times.rules.error})`;
  return (
    ` Warning: the UTC times saved with the project are used (${fmt(times.times.map((t) => t.utc))} UTC);` +
    ` with this browser's rules for ${times.zone}, ${rules}.`
  );
}

/** UTC times to save with the project: '' unless the times are in an IANA zone. */
function ianaUtcTimes() {
  try {
    if ($('sun-mode').value !== 'time') return '';
    if (parseTimeZone($('sun-tz').value).kind !== 'iana') return '';
    return effectiveTimes($('sun-times').value, $('sun-tz').value)
      .times.map((t) => t.utc)
      .join(' ');
  } catch {
    return '';
  }
}

// Notice for the next status (applyRunOptions runs before the geometry preview).
let pendingNotice = '';

/** A count input shown with thousands separators, if it holds a count. */
function showCount(input) {
  const n = parseCount(input.value);
  if (n !== null && !Number.isNaN(n)) input.value = formatCount(n);
}

// The form's own values, before any project: what a run option missing from
// a saved project, link or zip falls back to.
const DEFAULT_RUN_OPTIONS = Object.fromEntries(RUN_OPTIONS.map((k) => [k, $(k).value]));

/**
 * Set the run options of a project (saved, share link, zip): every option
 * from the defaults first, so that none is left over from the project open
 * before, then the given ones, empty strings included.
 */
function applyRunOptions(options) {
  for (const k of RUN_OPTIONS) {
    const value = options?.[k];
    $(k).value = typeof value === 'string' ? value : DEFAULT_RUN_OPTIONS[k];
    // A select given a value it does not offer is left empty: default.
    if ($(k).tagName === 'SELECT' && !$(k).value) $(k).value = DEFAULT_RUN_OPTIONS[k];
  }
  showCount($('realisations'));
  updateSunMode();
  // Saved UTC times come from localStorage or a share link: validated.
  const saved = options?.['sun-times-utc'];
  savedUtc = null;
  let invalid = '';
  if (typeof saved === 'string' && saved) {
    try {
      savedUtc = {
        text: $('sun-times').value,
        zone: $('sun-tz').value,
        utc: parseSavedUtcTimes(saved),
      };
    } catch {
      invalid = ` Warning: invalid saved UTC times ignored ("${saved.slice(0, 80)}"); the times are converted with this browser's rules.`;
    }
  }
  let times = null;
  try {
    if ($('sun-mode').value === 'time') {
      times = effectiveTimes($('sun-times').value, $('sun-tz').value);
    }
  } catch {
    /* invalid inputs: reported when running */
  }
  pendingNotice = invalid + savedUtcNote(times);
}

/** Show the inputs of the selected way of positioning the sun. */
function updateSunMode() {
  const mode = $('sun-mode').value;
  const algo = $('sun-algo').value;
  for (const el of document.querySelectorAll('[data-sun]')) {
    el.hidden = el.dataset.sun !== mode || (el.dataset.algo && el.dataset.algo !== algo);
  }
}
$('sun-mode').addEventListener('change', updateSunMode);
$('sun-algo').addEventListener('change', updateSunMode);

// Time zones offered for the times (the engine's IANA list, when it has one).
if (Intl.supportedValuesOf) {
  $('tz-list').append(
    ...['UTC', ...Intl.supportedValuesOf('timeZone')].map((zone) => new Option(zone)),
  );
}

// Solar noon of each date of the times (today if the field is empty), in
// their time zone. A typo is reported, never replaced.
$('btn-noon').onclick = () => {
  try {
    const [latitude, longitude] = parseLocation($('sun-location').value).split(',').map(Number);
    const tz = parseTimeZone($('sun-tz').value);
    // Plain dates are enough here ("2026-06-21").
    const text = $('sun-times').value.replace(
      /(^|[\s;])(\d{4}-\d{2}-\d{2})(?=$|[\s;])/g,
      '$1$2T12:00',
    );
    const times = text.trim()
      ? parseUtcTimes(text)
      : [utcToLocal(new Date().toISOString().slice(0, 19), tz)];
    $('sun-times').value = solarNoons(times, tz, latitude, longitude).join(' ');
    saveProject();
    status(`Solar noon at ${latitude}, ${longitude} (${tz.label}).`);
  } catch (err) {
    reportError(err);
  }
};

/*
 * Scene editor (sceneeditor.js, ADR 0012), a layout mode of its own: loaded
 * when first shown, given the project when shown; its edits go to the project
 * as those of the text editor do.
 */
const sceneEditor = createSceneEditor($('scene-editor'), $('scene-note'), {
  onEdit(path, text) {
    // Not the scene any more: the project was replaced while it was edited.
    if (path !== project.scene) return;
    editor.forget(path);
    fileEdited(path, text);
  },
  // Into the form when it holds a single direction. Several, or a location
  // and times, are not replaced: the editor's sun is then for its view only.
  onSun(sun) {
    if (!sun || $('sun-mode').value !== 'direction' || !formSun()) return false;
    $('sun').value = directionText(sun);
    saveSoon();
    return true;
  },
});
let projectShown = false; // refreshFileUi() has shown a project

/** The sun direction of the run form, when it holds a single one; else null. */
function formSun() {
  try {
    return singleDirection(readSun().args);
  } catch {
    return null; // invalid inputs: reported when running
  }
}

// Layout: both areas, or one of them only (scene editor / project editor /
// 3D view and results), remembered in this browser. Compact screens (phones,
// portrait or landscape; not short desktop windows) show one area at a time:
// "Both" then shows the 3D view and results, and the remembered choice is
// kept for larger screens.
const LAYOUT_KEY = 'solstice-web-layout';
const COMPACT = window.matchMedia('(max-width: 600px), (max-height: 500px) and (pointer: coarse)');
let layoutChoice = 'both';
function setLayout(focus, { remember = true } = {}) {
  const layout = document.querySelector('.layout');
  const before = layout.dataset.focus;
  layoutChoice = ['scene', 'editor', 'run'].includes(focus) ? focus : 'both';
  const value = COMPACT.matches && layoutChoice === 'both' ? 'run' : layoutChoice;
  layout.dataset.focus = value;
  for (const button of document.querySelectorAll('.layout-switch button')) {
    const active = button.dataset.focus === value;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  // What was edited in one editor, shown in the other.
  if (projectShown && (value === 'scene') !== (before === 'scene')) refreshFileUi();
  if (value === 'both' || value === 'run') {
    const run = document.querySelector('.layout-switch button[data-focus="run"]');
    run.classList.remove('notify', 'info', 'warning', 'error');
    run.title = 'Show the 3D view, results and renderings only';
  }
  if (!remember) return;
  try {
    localStorage.setItem(LAYOUT_KEY, layoutChoice);
  } catch {
    /* private mode: not remembered */
  }
}
for (const button of document.querySelectorAll('.layout-switch button')) {
  button.addEventListener('click', () => setLayout(button.dataset.focus));
}
COMPACT.addEventListener('change', () => setLayout(layoutChoice, { remember: false }));
try {
  setLayout(localStorage.getItem(LAYOUT_KEY), { remember: false });
} catch {
  setLayout('both', { remember: false });
}
updateSunMode();

/*
 * Persistence (storage.js, ADR 0011): the project goes to IndexedDB, saves
 * are queued, and a save that fails is shown (status warning and the
 * "Not saved" mark next to the file roles) until one succeeds again.
 */
let saveFailed = false;
let saveTimer = 0; // debounced save of editor changes
// Off until start() has set the project (restoring it is asynchronous: a
// save before would replace it), and while the saved project could not be
// read, until the user opens one.
let autosave = false;
const enableAutosave = () => {
  autosave = true;
};
const store = createProjectStore({
  backend: indexedDbBackend(),
  legacy: legacyLocalStorage(),
  onSaved(error) {
    const mark = $('save-state');
    if (error) {
      const reason = error.name === 'QuotaExceededError' ? 'storage quota exceeded' : error.message;
      mark.hidden = false;
      mark.title = `The project is not saved in this browser (${reason}): a reload brings back the last saved state. Use Save .zip to keep it.`;
      if (!saveFailed) {
        status(
          `Warning: the project is not saved in this browser (${reason}). Use Save .zip to keep it.`,
          'warning',
        );
      }
      saveFailed = true;
    } else {
      mark.hidden = true;
      if (!saveTimer) sceneEditor.saved(); // else edited since: a save follows
      if (saveFailed) status('Project saved in this browser again.');
      saveFailed = false;
    }
  },
});

function saveProject() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  if (!autosave) return;
  store.save(projectRecord(project, runOptions()));
}

/**
 * Open the project saved in this browser. Returns true when there is one;
 * rejects when it cannot be read.
 */
async function restoreProject() {
  const saved = await store.load();
  if (!saved) return false;
  replaceProject(project, saved);
  applyRunOptions(saved.options);
  return true;
}

/** Replace the project: { files, scene, receivers, active? } (replaceProject). */
function setFiles(opened) {
  editor.forget();
  sceneEditor.forget();
  replaceProject(project, opened);
  refreshFileUi();
  saveProject();
}

function refreshFileUi() {
  projectShown = true;
  const names = Object.keys(project.files).sort();
  const yamls = yamlFiles(project);

  for (const [id, key, allowNone] of [
    ['scene-select', 'scene', false],
    ['receivers-select', 'receivers', true],
  ]) {
    const select = $(id);
    select.innerHTML = '';
    if (allowNone) select.add(new Option('(none)', ''));
    for (const n of yamls) select.add(new Option(n, n));
    select.value = project[key] || '';
  }

  const tabs = $('file-tabs');
  tabs.innerHTML = '';
  for (const name of names) {
    const tab = document.createElement('button');
    tab.className = `file-tab${name === project.active ? ' active' : ''}`;
    tab.textContent = name;
    tab.title = name;
    tab.onclick = () => {
      project.active = name;
      refreshFileUi();
    };
    const close = document.createElement('span');
    close.className = 'close';
    close.textContent = '×';
    close.title = 'Remove this file from the project';
    close.onclick = (event) => {
      event.stopPropagation();
      if (!confirm(`Remove ${name} from the project?`)) return;
      removeFile(project, name);
      editor.forget(name);
      refreshFileUi();
      saveProject();
    };
    tab.appendChild(close);
    tabs.appendChild(tab);
  }
  const add = document.createElement('button');
  add.className = 'file-tab add';
  add.textContent = '+';
  add.title = 'New text file';
  add.onclick = () => {
    const name = prompt('Name of the new file (relative path, e.g. receivers.yaml):');
    if (name === null) return;
    // Same paths as share links and zips; an existing file is not emptied,
    // and a name that would break the zip or the worker's file system is refused.
    const { path, error, warning } = createFile(project, name);
    if (error) {
      status(`New file refused: ${error}.`, 'error');
      return;
    }
    if (warning) status(`New file ${path}: ${warning}.`, 'warning');
    refreshFileUi();
    saveProject();
  };
  tabs.appendChild(add);

  const bytes = project.files[project.active];
  const note = $('binary-note');
  if (!bytes) {
    editor.setFile('', '');
    $('editor').hidden = false;
    note.hidden = true;
  } else if (isTextName(project.active) || isText(bytes)) {
    $('editor').hidden = false;
    note.hidden = true;
    editor.setFile(project.active, textDecoder.decode(bytes));
  } else {
    $('editor').hidden = true;
    note.hidden = false;
    note.textContent = `${project.active}: binary file (${bytes.length} bytes), usable by the scene through its relative path.`;
  }
  showEncoding();
  if (document.querySelector('.layout').dataset.focus === 'scene') {
    sceneEditor.sync(project, formSun());
  }
}

function fileEdited(path, text) {
  if (!editFile(project, path, textBytes(text, project.files[path]))) return;
  showEncoding();
  saveSoon();
}

/** Say, over each editor, that the file it shows is not UTF-8. */
function showEncoding() {
  const { files, active, scene } = project;
  for (const [id, name, shown] of [
    ['encoding-note', active, !$('editor').hidden],
    ['scene-encoding-note', scene, true],
  ]) {
    const message = shown && files[name] ? encodingWarning(name, files[name]) : '';
    $(id).textContent = message;
    $(id).hidden = !message;
  }
}

/** Save after a change that comes in a burst (typing, a slider), once it pauses. */
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveProject, 500);
}
$('scene-select').onchange = (e) => {
  project.scene = e.target.value;
  saveProject();
};
$('receivers-select').onchange = (e) => {
  project.receivers = e.target.value;
  saveProject();
};
// Realisations shown with thousands separators once typed (before the
// project is saved, so that it keeps them); left as typed if not a count.
$('realisations').addEventListener('change', (e) => showCount(e.target));
for (const id of RUN_OPTIONS) $(id).addEventListener('change', saveProject);
// Leaving with a change not saved yet (debounced, or behind a save in
// progress): "hidden" is the reliable event on mobile.
const flushEditorSave = () => {
  if (!autosave) return;
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = 0;
    store.saveNow(projectRecord(project, runOptions()));
  } else {
    store.saveNow();
  }
};
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushEditorSave();
});
addEventListener('pagehide', flushEditorSave);

const exampleSelect = $('example-select');
exampleSelect.add(new Option('— choose —', ''));
for (const ex of EXAMPLES) exampleSelect.add(new Option(ex.title, ex.id));
exampleSelect.onchange = async () => {
  const ex = EXAMPLES.find((e) => e.id === exampleSelect.value);
  exampleSelect.value = '';
  if (!ex) return;
  if (
    !(await isUntouched()) &&
    !confirm(`Open the example "${ex.title}"? The current files will be lost.`)
  ) {
    return;
  }
  enableAutosave();
  await openExample(ex);
};

const newProject = () => ({
  files: {
    'scene.yaml': textEncoder.encode('- sun: {dni: 1000}\n'),
    'receivers.yaml': textEncoder.encode(''),
  },
  scene: 'scene.yaml',
  receivers: 'receivers.yaml',
});

/**
 * Whether the project is an example or a new project as opened: another
 * example may replace it without a question (AUD-22). Compared with the
 * files themselves, so that it holds after a reload and once an edit is
 * undone.
 */
async function isUntouched() {
  if (!Object.keys(project.files).length || holdsOnly(project, newProject())) return true;
  const ex = EXAMPLES.find((e) => e.scene === project.scene);
  if (!ex) return false;
  try {
    return holdsOnly(project, { ...ex, files: await loadExample(ex) });
  } catch {
    return false; // example files unreachable: ask
  }
}

async function openExample(ex) {
  const files = await loadExample(ex);
  $('sun-mode').value = 'direction';
  $('sun').value = ex.sun;
  updateSunMode();
  $('realisations').value = formatCount(ex.realisations);
  setFiles({ files, scene: ex.scene, receivers: ex.receivers });
  await runGeometryPreview();
}

$('btn-new').onclick = () => {
  if (!confirm('Create an empty project? The current files will be lost.')) return;
  enableAutosave();
  setFiles(newProject());
};

/* Share links: the project compressed into the URL fragment (share.js). */
async function shareUrl() {
  const data = await encodeShare(serializeProject(project, runOptions()));
  const url = `${location.origin}${location.pathname}${location.search}${SHARE_PREFIX}${data}`;
  if (url.length > SHARE_MAX_LENGTH) {
    throw new Error(
      `the project is too large for a link (${Math.round(url.length / 1024)} kB); share its files instead`,
    );
  }
  return url;
}

let lastShareUrl = '';
$('btn-share').onclick = async () => {
  const pending = shareUrl();
  let copied = false;
  try {
    // Safari only lets a page write to the clipboard during the click: hand it
    // a promise of the text (ClipboardItem) rather than awaiting first.
    if (window.ClipboardItem && navigator.clipboard?.write) {
      const blob = pending.then((url) => new Blob([url], { type: 'text/plain' }));
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
    } else {
      await navigator.clipboard.writeText(await pending);
    }
    copied = true;
  } catch {
    /* clipboard refused: show the link instead */
  }
  try {
    const url = await pending;
    lastShareUrl = url;
    const size = `${url.length.toLocaleString('en')} characters`;
    const warning =
      url.length > SHARE_WARN_LENGTH ? ' Long link: some mail or chat apps may cut it.' : '';
    status(
      copied
        ? `Share link copied to the clipboard (${size}).${warning}`
        : `Share link: ${size}.${warning}`,
      warning ? 'warning' : 'info',
    );
    if (!copied) prompt('Copy this link to share the project:', url);
  } catch (error) {
    status(`Share failed: ${error.message}`, 'error');
  }
};

/** Open the project of a share link, if the page URL holds one. Returns true when opened. */
async function openSharedProject() {
  const data = shareData(location.hash);
  if (data === null) return false;
  history.replaceState(null, '', `${location.pathname}${location.search}`);
  try {
    const shared = deserializeProject(await decodeShare(data));
    const hasProject = await store.has().catch(() => true); // unreadable: ask
    if (hasProject && !confirm('Open the shared project? It replaces the current project.')) {
      return false;
    }
    enableAutosave();
    applyRunOptions(shared.options);
    setFiles(shared);
    status('Shared project opened.');
    return true;
  } catch (error) {
    status(`Invalid share link: ${error.message}`, 'error');
    return false;
  }
}

$('file-input').onchange = async (event) => {
  // Project zips: by name, or by signature for a file without extension (a
  // download may lose it; .docx, .ods… are zips too, and stay plain files).
  const isZip = async (f) =>
    /\.zip$/i.test(f.name) ||
    (!/\.[^./]+$/.test(f.name) &&
      new Uint8Array(await f.slice(0, 4).arrayBuffer()).join() === '80,75,3,4');
  const files = [...event.target.files];
  const flags = await Promise.all(files.map(isZip));
  const zips = files.filter((_, i) => flags[i]);
  if (zips.length) {
    const [zip] = zips;
    event.target.value = '';
    if (files.length > 1) {
      status('Import a project .zip on its own, without other files.', 'error');
      return;
    }
    await openProjectZip(zip);
    return;
  }
  enableAutosave();
  const imported = await Promise.all(
    files.map(async (file) => ({
      name: file.name,
      bytes: new Uint8Array(await file.arrayBuffer()),
      lastModified: file.lastModified,
    })),
  );
  event.target.value = '';
  const { refused, warnings } = importFiles(project, imported);
  refreshFileUi();
  saveProject();
  const list = (items) => items.map((r) => r.reason).join('; ');
  const warned = warnings.length ? ` Warning: ${list(warnings)}.` : '';
  if (refused.length) status(`Not imported: ${list(refused)}.${warned}`, 'error');
  else if (warned) status(`Imported.${warned}`, 'warning');
};

/** Open a project saved as a zip (or any zip of Solstice files), replacing the current one. */
async function openProjectZip(file) {
  try {
    const opened = await projectFromZip(new Uint8Array(await file.arrayBuffer()));
    if (
      Object.keys(project.files).length &&
      !confirm(`Open ${file.name}? It replaces the current project.`)
    ) {
      return;
    }
    enableAutosave();
    if (opened.manifest) applyRunOptions(opened.options);
    setFiles(opened);
    const guessed = opened.manifest
      ? ''
      : ` No ${MANIFEST}: scene ${opened.scene || '(none)'} and receivers ${opened.receivers || '(none)'} guessed, run options unchanged.`;
    status(`Project ${file.name} opened.${guessed}`, guessed ? 'warning' : 'info');
    if (project.scene) {
      pendingNotice += guessed; // kept in the "Geometry loaded." status
      await runGeometryPreview();
    }
  } catch (error) {
    status(`Cannot open ${file.name}: ${error.message}`, 'error');
  }
}

$('btn-save-zip').onclick = async () => {
  try {
    const zip = await projectToZip(project, runOptions(), { savedWith: manifestProvenance() });
    const base = (project.scene.split('/').pop() || 'solstice-project').replace(/\.ya?ml$/i, '');
    download(zip, `${base}.zip`, 'application/zip');
    status(`Project saved as ${base}.zip (${Object.keys(project.files).length} files).`);
  } catch (error) {
    status(`Save failed: ${error.message}`, 'error');
  }
};

$('btn-download').onclick = () => {
  if (!project.active) return;
  download(project.files[project.active], project.active.split('/').pop());
};

function download(content, name, type = 'application/octet-stream') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  // Attached while clicked (some browsers ignore detached links); the URL
  // lives long enough for Safari on iOS, which asks before saving.
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/* ------------------------------------------------------------------------ */
/* Tabs                                                                     */
/* ------------------------------------------------------------------------ */
function showTab(name) {
  for (const b of $('result-tabs').querySelectorAll('button'))
    b.classList.toggle('active', b.dataset.tab === name);
  for (const c of document.querySelectorAll('.tab-content')) c.hidden = c.dataset.tab !== name;
}
for (const b of $('result-tabs').querySelectorAll('button'))
  b.onclick = () => showTab(b.dataset.tab);

/* ------------------------------------------------------------------------ */
/* Running                                                                  */
/* ------------------------------------------------------------------------ */
const viewer = new PlantViewer($('viewer'));
const log = $('log');
let current = null; // cancellable run
let lastSimulation = null;

function logLine(text, cls = '') {
  const span = document.createElement('span');
  if (cls) span.className = cls;
  span.textContent = `${text}\n`;
  log.appendChild(span);
  if (log.childNodes.length > 5000) log.removeChild(log.firstChild);
  log.scrollTop = log.scrollHeight;
}

const STATUS_LEVELS = ['info', 'warning', 'error'];

/** Show a status: level 'info', 'warning' or 'error' (colour of the dot). */
function status(text, level = 'info') {
  $('status').textContent = text;
  $('status').dataset.level = level;
  // In both editor layouts the status bar is hidden: flag the other area.
  if (['editor', 'scene'].includes(document.querySelector('.layout').dataset.focus)) {
    const button = document.querySelector('.layout-switch button[data-focus="run"]');
    button.classList.add('notify');
    for (const l of STATUS_LEVELS) button.classList.toggle(l, l === level);
    button.title = `${text} (show the 3D view and results)`;
  }
}

function setBusy(busy) {
  $('btn-run').disabled = busy;
  $('btn-render').disabled = busy;
  $('btn-stop').disabled = !busy;
}

/**
 * Sun positioning of one action (run, render, preview), read once from the
 * inputs: { args, plan, times }. args: -D per direction; or, from a location
 * and times, -D per time computed with the SPA, or -A -L -T. plan: the SPA
 * positions behind the -D (their blocks get their times back from it), null
 * when the user or Solstice positions the sun. times: the times typed and
 * their UTC equivalents (parseLocalTimes), null for directions.
 */
function readSun() {
  if ($('sun-mode').value !== 'time') {
    return { args: directionArgs($('sun').value), plan: null, times: null };
  }
  const [location, text, zone] = ['sun-location', 'sun-times', 'sun-tz'].map((id) => $(id).value);
  const times = effectiveTimes(text, zone);
  const algo = $('sun-algo').value;
  if (algo !== 'spa') {
    return { args: locationTimeArgs(location, text, algo, zone, times), plan: null, times };
  }
  const plan = spaPlan(location, text, {
    deltaUT1: parseDeltaUT1($('sun-dut1').value),
    refraction: $('sun-refraction').value !== 'off',
    timeZone: zone,
    parsed: times,
  });
  if (!plan.suns.length) {
    const night = plan.night.map((t) => localLabel(t, times));
    throw new Error(`The sun is below the horizon at every time given (${night.join(', ')}).`);
  }
  return { args: plan.args, plan, times };
}

/** "2026-06-21 14:00:00 Europe/Paris" for a UTC time typed in a time zone. */
function localLabel(utc, times) {
  const typed = times?.times.find((t) => t.utc === utc);
  return times && times.zone !== 'UTC' && typed
    ? `${typed.local.replace('T', ' ')} ${times.zone}`
    : utc.replace('T', ' ');
}

/** When a block's sun was: its time as typed, else its direction. */
function whenLabel(sun) {
  if (sun.local) return `${sun.local.time.replace('T', ' ')} ${sun.local.zone}`;
  return sun.time ? sun.time.replace('T', ' ') : sunLabel(sun);
}

/**
 * Give the blocks of a run their times back (SPA plan, local times); status
 * text for the times left out (sun below the horizon) and for blocks that
 * did not match.
 */
function annotate(blocks, sun) {
  const mismatches = sun.plan ? annotateSpaBlocks(blocks, sun.plan.suns) : 0;
  if (sun.times) annotateLocalTimes(blocks, sun.times);
  if (!sun.plan) return savedUtcNote(sun.times);
  const night = sun.plan.night.length
    ? ` Skipped, sun below the horizon: ${sun.plan.night.map((t) => localLabel(t, sun.times)).join(', ')}.`
    : '';
  const mismatch = mismatches
    ? ` Warning: ${mismatches} result(s) do not match the computed sun directions; their times are not shown.`
    : '';
  return night + mismatch + savedUtcNote(sun.times);
}

/** SHA-256 of the project files as the run starts, when the option asks for it. */
async function runInputs() {
  if (!$('input-hashes').value) return undefined;
  return inputChecksums(project.files, project.modified);
}

// Located errors and command lines of the current action (startAction() at
// each user action); the command lines go into the provenance of its results.
let actionErrors = [];
let actionCommands = [];
function startAction() {
  actionErrors = [];
  actionCommands = [];
}

/** Run solstice once; its output files are in the result's `files`. */
async function solstice(label, args, outputs) {
  if (!project.scene || !project.files[project.scene]) throw new Error('No scene file selected.');
  logLine(`$ solstice ${args.join(' ')}`, 'cmd');
  actionCommands.push([...args]);
  status(`${label}…`);
  const stderr = [];
  const { scene } = project;
  const sceneBytes = project.files[scene]; // an edit during the run replaces them
  current = runSolstice({
    files: project.files,
    args,
    outputs,
    onLine: (stream, line) => {
      if (stream === 'stderr') stderr.push(line);
      logLine(line, stream === 'stderr' ? 'err' : '');
    },
  });
  let result;
  try {
    result = await current.promise;
  } finally {
    current = null;
  }
  logLine(
    `→ exit code ${result.code}, ${(result.elapsed / 1000).toFixed(2)} s`,
    result.code ? 'err' : 'ok',
  );
  // Errors located in project files: marked in the editor, those of every
  // invocation of the action (geometry, simulation, paths…) until the next
  // action; the first one of a failed invocation opened.
  const errors = parseSolsticeErrors(stderr.join('\n')).filter((e) =>
    Object.hasOwn(project.files, e.file),
  );
  actionErrors.push(...errors);
  editor.showErrors(actionErrors);
  // On their nodes too; if the scene editor is on screen, its selection stays.
  const select = document.querySelector('.layout').dataset.focus !== 'scene';
  sceneEditor.showErrors(scene, sceneBytes, actionErrors, { select });
  if (result.code !== 0) {
    const [first] = errors;
    if (first) {
      showError(first);
      throw new Error(`${first.file}:${first.line}:${first.column}: ${first.message}`);
    }
    throw new Error(`solstice failed (exit code ${result.code}), see the log.`);
  }
  return result;
}

/**
 * Run solstice for every sun position of `sunArgs` (simulation, rendering),
 * the status bar showing the positions done, the elapsed time and the time
 * left. Solstice prints nothing within one computation, so the positions are
 * split into invocations of consecutive positions sized from the measured
 * time per position (planInvocations: the first alone, then about 2 s each,
 * MAX_INVOCATIONS at most), `makeArgs(groupArgs)` writing `output` with -o;
 * their outputs, concatenated,
 * are byte for byte those of a single invocation with every position (one
 * random generator per position in Solstice). With `joint`, a single
 * invocation (-G: the random state goes from one position to the next).
 * Returns the concatenated output text.
 */
async function solsticePerSun(label, sunArgs, makeArgs, output, { joint = false } = {}) {
  const plan = planInvocations(sunArgs, { joint });
  const { total } = plan;
  const progress = createProgress(total, performance.now());
  const showProgress = () => {
    const state = progress.state(performance.now());
    const bar = $('progress-bar');
    // One position: no fraction to show, an indeterminate bar.
    if (state.total > 1) bar.value = state.fraction;
    else bar.removeAttribute('value');
    $('progress-text').textContent = progressLabel(state);
  };
  showProgress();
  $('progress').hidden = false;
  const timer = setInterval(showProgress, 500);
  try {
    let text = '';
    for (let run = plan.next(); run; run = plan.next()) {
      const last = run.first + run.count;
      const step =
        total === 1
          ? ''
          : run.count === 1
            ? ` (sun position ${last} of ${total})`
            : ` (sun positions ${run.first + 1}–${last} of ${total})`;
      const started = performance.now();
      const result = await solstice(`${label}${step}`, makeArgs(run.args), [output]);
      text += result.files[output] ?? '';
      // The worker's run time, or the whole invocation without it (start-up
      // included: smaller groups, the progress kept).
      plan.record(run.count, result.timings?.run ?? performance.now() - started);
      progress.done(performance.now(), run.count);
      showProgress();
    }
    return text;
  } finally {
    clearInterval(timer);
    $('progress').hidden = true;
  }
}

/**
 * Open the file of a Solstice error at its line, the editor visible; from the
 * scene editor, once the user leaves it: an edit there is not interrupted.
 */
function showError(error) {
  project.active = error.file;
  refreshFileUi(); // also the text as last edited in the scene editor
  if (document.querySelector('.layout').dataset.focus === 'run') {
    // Shown, not remembered: the user's layout choice stays.
    setLayout(COMPACT.matches ? 'editor' : 'both', { remember: false });
  }
  editor.goTo(error.line, error.column);
}

async function runGeometryPreview() {
  startAction();
  try {
    const args = geometryArgs({ sun: readSun().args, scene: project.scene });
    const result = await solstice('Geometry', args, [OUTPUTS.geometry]);
    const [first] = parseGeometry(result.files[OUTPUTS.geometry] ?? '');
    viewer.setGeometry(first.mesh);
    viewer.setSun(first.sun?.vector);
    viewer.setPaths(null);
    viewer.setReceiverMaps([], '');
    updateMapFields(null);
    status(`Geometry loaded.${pendingNotice}`, pendingNotice ? 'warning' : 'info');
    pendingNotice = '';
  } catch (err) {
    reportError(err);
  }
}

/** Solstice computes blocks whose sun is below the horizon: flag them. */
function belowHorizonWarning(results) {
  const night = results.filter((r) => r.sun.elevation <= 0);
  if (!night.length) return '';
  const when = night.map((r) => whenLabel(r.sun));
  return ` Warning: sun below the horizon (${when.join(', ')}): those results are meaningless.`;
}

function reportError(err) {
  if (err?.cancelled) {
    status('Cancelled.');
    logLine('Cancelled by the user.', 'err');
    return;
  }
  status(`Error: ${err.message}`, 'error');
  logLine(String(err.message), 'err');
}

$('btn-stop').onclick = () => current?.cancel();

$('btn-run').onclick = async () => {
  startAction();
  setBusy(true);
  log.textContent = '';
  try {
    const sun = readSun();
    const extra = checkedOptions($('extra').value);
    const realisations = checkedRealisations($('realisations').value);
    const inputs = await runInputs();
    // The scene as simulated, for the frames of its objects (axes marker):
    // read before the run, so that an edit during it does not count.
    const sceneText = textDecoder.decode(project.files[project.scene] ?? new Uint8Array());
    const common = {
      threads: $('threads').value,
      receivers: project.receivers,
      extra,
      scene: project.scene,
    };

    const geo = await solstice(
      'Geometry',
      geometryArgs({ sun: sun.args, extra, scene: project.scene }),
      [OUTPUTS.geometry],
    );
    const [first] = parseGeometry(geo.files[OUTPUTS.geometry] ?? '');
    viewer.setGeometry(first.mesh, { fit: !viewer.sceneSize });
    viewer.setSun(first.sun?.vector);

    const t0 = performance.now();
    const text = await solsticePerSun(
      'Monte Carlo simulation',
      sun.args,
      (group) => simulationArgs({ ...common, realisations, sun: group }),
      OUTPUTS.simulation,
      { joint: isJoint(extra) },
    );
    const results = parseSimulation(text);
    const sunNote = annotate(results, sun);
    // The paths invocation, after this, joins the same command list.
    const run = { commands: actionCommands, date: new Date(), inputs };
    lastSimulation = { text, results, elapsed: performance.now() - t0, run, sceneText };
    showResults(0);

    const paths = pathCount($('paths').value);
    if (paths > 0) {
      const p = await solstice('Radiative paths', pathsArgs({ ...common, paths, sun: sun.args }), [
        OUTPUTS.paths,
      ]);
      const [drawn] = parsePaths(p.files[OUTPUTS.paths] ?? '');
      viewer.setPaths(drawn?.paths ?? null);
    } else {
      viewer.setPaths(null);
    }
    const s = lastSimulation.results[0];
    const notes = `${belowHorizonWarning(lastSimulation.results)}${sunNote}`;
    status(
      `Simulation done: ${s.counts.realisations} realisations in ${(lastSimulation.elapsed / 1000).toFixed(2)} s` +
        `${s.counts.failed ? `, ${s.counts.failed} failures` : ''}.${notes}`,
      notes || s.counts.failed ? 'warning' : 'info',
    );
  } catch (err) {
    reportError(err);
  } finally {
    setBusy(false);
  }
};

function showResults(index) {
  if (!lastSimulation) return;
  renderResults($('results'), lastSimulation, index, {
    onSelectSun: (i) => showResults(i),
    onDownload: () => download(lastSimulation.text, 'simulation.txt', 'text/plain'),
    onProvenance: () =>
      download(
        `${provenanceLines(provenanceEntries(lastSimulation.run)).join('\n')}\n`,
        'simulation-provenance.txt',
        'text/plain',
      ),
    download,
    csvHeader: (text) => withCsvHeader(text, provenanceEntries(lastSimulation.run)),
  });
  updateMapFields(lastSimulation.results[index]);
}

function updateMapFields(result) {
  const select = $('map-field');
  const previous = select.value;
  select.innerHTML = '';
  select.add(new Option('—', ''));
  const fields = new Set();
  for (const map of result?.maps ?? []) for (const c of map.cellData) fields.add(c.name);
  for (const f of fields) select.add(new Option(f.replaceAll('_', ' '), f));
  select.value = fields.has(previous)
    ? previous
    : ([...fields].find((f) => /Absorbed/.test(f)) ?? [...fields][0] ?? '');
  select.onchange = () => applyMap(result);
  // Explain why there is no map once a simulation ran without per_primitive.
  $('map-hint').hidden = !result || fields.size > 0;
  applyMap(result);
}

// Colour palette of the flux maps (3D view, legend, Results cards, reader,
// PNG export), chosen in the reader; remembered in this browser.
const PALETTE_KEY = 'solstice-web-palette';
let palette = DEFAULT_PALETTE;
try {
  const stored = localStorage.getItem(PALETTE_KEY);
  if (stored && Object.hasOwn(PALETTES, stored)) palette = stored;
} catch {
  /* private mode: default palette */
}

// Unit of the flux densities shown (W/m² or suns, units.js), a general
// option of the top bar; remembered in this browser. Exports in CSV stay
// in W/m².
const UNIT_KEY = 'solstice-web-flux-unit';
let unit = DEFAULT_FLUX_UNIT;
try {
  const stored = localStorage.getItem(UNIT_KEY);
  if (stored && Object.hasOwn(FLUX_UNITS, stored)) unit = stored;
} catch {
  /* private mode: default unit */
}
let mapResult = null;
{
  const select = $('flux-unit');
  select.value = unit;
  select.onchange = () => {
    unit = select.value;
    try {
      localStorage.setItem(UNIT_KEY, unit);
    } catch {
      /* private mode: not remembered */
    }
    applyMap(mapResult);
  };
}

// Frames of the simulated scene's entities, read once per simulation; none
// when the file does not read as YAML (Solstice said it does, though).
const framesCache = new WeakMap();
function simulationFrames() {
  if (!lastSimulation) return new Map();
  if (!framesCache.has(lastSimulation)) {
    let frames = new Map();
    try {
      frames = sceneFrames(parseYaml(lastSimulation.sceneText ?? ''));
    } catch {
      /* the marker offers the scene axes only */
    }
    framesCache.set(lastSimulation, frames);
  }
  return framesCache.get(lastSimulation);
}

function applyMap(result) {
  mapResult = result;
  const field = $('map-field').value;
  const range = viewer.setReceiverMaps(result?.maps ?? [], field, { palette });
  const u = fluxUnit(unit);
  $('btn-map-png').onclick = () => saveMapsPng(result, field, range);
  $('btn-map-csv').onclick = () => saveMapsCsv(result, field);
  renderMapCards($('res-maps'), result ?? { maps: [] }, {
    field,
    fields: [...$('map-field').options].map((o) => o.value).filter(Boolean),
    range,
    palette,
    unit,
    thumbnails: (maps, side) => viewer.thumbnails(maps, { side }),
    onOpen: (map) =>
      openMapReader({
        maps: result?.maps ?? [],
        map,
        field,
        palette,
        unit,
        frames: simulationFrames(),
        realisations: result?.counts?.realisations,
        onPng: (view) => saveMapsPng(result, view.field, view.range, view),
        onPalette: (name) => {
          palette = name;
          try {
            localStorage.setItem(PALETTE_KEY, name);
          } catch {
            /* private mode: not remembered */
          }
          applyMap(result);
        },
      }),
    onField: (f) => {
      $('map-field').value = f;
      applyMap(result);
    },
    onFocus: (map) => {
      showTab('view');
      viewer.focusMap(map, fieldSide(field));
    },
  });
  const legend = $('legend');
  legend.hidden = !range;
  if (range) {
    $('legend-bar').style.background = colormapCss(16, palette);
    $('legend-min').textContent = `${(range[0] * u.scale).toPrecision(3)} ${u.label}`;
    $('legend-max').textContent = `${(range[1] * u.scale).toPrecision(3)} ${u.label}`;
  }
}

function mapFileName(result, field, ext) {
  return `fluxmap-${field}-${sunSlug(result.sun)}.${ext}`.replace(/[^\w.-]+/g, '_');
}

function saveMapsCsv(result, field) {
  const csv = withCsvHeader(mapsToCsv(result.maps, field), provenanceEntries(lastSimulation?.run));
  download(csv, mapFileName(result, field, 'csv'), 'text/csv');
}

/** A canvas as PNG bytes, with the provenance of `run` in text chunks. */
async function pngWithProvenance(canvas, run) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return pngWithText(bytes, pngProvenance(provenanceEntries(run)));
}

/**
 * One PNG of every receiver map of the field, on the 3D view's colour scale;
 * or, from the reader, its `map` as shown (`orient`, `roi`).
 */
async function saveMapsPng(result, field, range, { map, orient, roi } = {}) {
  const canvas = drawFluxMaps(result, field, range, { palette, unit, map, orient, roi });
  if (!canvas) return;
  const png = await pngWithProvenance(canvas, lastSimulation?.run);
  const name = map ? `${field}-${map.title}` : field;
  download(png, mapFileName(result, name, 'png'), 'image/png');
}

// The build (AUD-03): version and commit in the top bar, the rest on hover.
$('version').textContent = versionLabel();
$('version').title = provenanceLines(buildEntries()).join('\n');

$('btn-fit').onclick = () => viewer.fit();
$('viewer').addEventListener('dblclick', () => viewer.fit());
// Double tap on touch screens (no dblclick there): two quick taps close by.
// A tap is a short touch that hardly moved: the end of a drag or a flick is
// not one.
{
  let down = null;
  let lastTap = null;
  $('viewer').addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch' && event.isPrimary) {
      down = { t: event.timeStamp, x: event.clientX, y: event.clientY };
    }
  });
  $('viewer').addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'touch' || !event.isPrimary || !down) return;
    const tap = { t: event.timeStamp, x: event.clientX, y: event.clientY };
    const isTap = tap.t - down.t < 250 && Math.hypot(tap.x - down.x, tap.y - down.y) < 10;
    down = null;
    if (!isTap) {
      lastTap = null;
    } else if (
      lastTap &&
      tap.t - lastTap.t < 350 &&
      Math.hypot(tap.x - lastTap.x, tap.y - lastTap.y) < 30
    ) {
      viewer.fit();
      lastTap = null;
    } else {
      lastTap = tap;
    }
  });
}

// Legend and controls over the 3D view: can be folded to see the whole
// scene; remembered in this browser.
const OVERLAY_KEY = 'solstice-web-overlay';
function setOverlay(open) {
  $('viewer-overlay').classList.toggle('collapsed', !open);
  $('btn-overlay').textContent = open ? 'Hide' : 'Legend';
  $('btn-overlay').title = open
    ? 'Hide the legend and controls over the 3D view'
    : 'Show the legend and controls (flux map, paths, fit view)';
  $('btn-overlay').setAttribute('aria-expanded', String(open));
  try {
    localStorage.setItem(OVERLAY_KEY, open ? 'open' : 'collapsed');
  } catch {
    /* private mode: not remembered */
  }
}
$('btn-overlay').onclick = () => setOverlay($('viewer-overlay').classList.contains('collapsed'));
// Folded by default on compact screens, where it would hide most of the view.
try {
  const stored = localStorage.getItem(OVERLAY_KEY);
  setOverlay(stored ? stored !== 'collapsed' : !COMPACT.matches);
} catch {
  setOverlay(!COMPACT.matches);
}

/* ------------------------------------------------------------------------ */
/* Rendering                                                                */
/* ------------------------------------------------------------------------ */
$('btn-camera').onclick = () => {
  const cam = viewer.cameraForSolstice();
  $('img-camera').value = `pos=${cam.pos}:tgt=${cam.tgt}:up=${cam.up}:fov=${cam.fov}`;
  const [w] = $('img-size').value.split('x').map(Number);
  if (w > 0) $('img-size').value = `${w}x${Math.round(w / cam.aspect)}`;
};

$('btn-render').onclick = async () => {
  startAction();
  setBusy(true);
  try {
    const sun = readSun();
    const inputs = await runInputs();
    const render = renderOptions({
      size: $('img-size').value,
      spp: $('img-spp').value,
      mode: $('img-mode').value,
      camera: $('img-camera').value,
    });
    const threads = $('threads').value;
    const extra = checkedOptions($('extra').value);
    const t0 = performance.now();
    const ppm = await solsticePerSun(
      'Rendering',
      sun.args,
      (group) => renderArgs({ threads, sun: group, extra, render, scene: project.scene }),
      OUTPUTS.render,
      { joint: isJoint(extra) },
    );
    const images = parseRendering(ppm);
    const run = { commands: actionCommands, date: new Date(), inputs };
    const sunNote = annotate(images, sun);
    const out = $('render-output');
    out.innerHTML = '';
    for (const { sun, image } of images) {
      const fig = document.createElement('figure');
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      canvas
        .getContext('2d')
        .putImageData(new ImageData(image.rgba, image.width, image.height), 0, 0);
      const cap = document.createElement('figcaption');
      cap.textContent = `Sun ${sunLabel(sun)} — ${image.width}×${image.height} `;
      const dl = document.createElement('button');
      dl.textContent = 'PNG';
      dl.onclick = async () =>
        download(await pngWithProvenance(canvas, run), `solstice-${sunSlug(sun)}.png`, 'image/png');
      cap.appendChild(dl);
      fig.append(canvas, cap);
      out.appendChild(fig);
    }
    const notes = `${sunNote}`;
    status(
      `Rendering done in ${((performance.now() - t0) / 1000).toFixed(2)} s.${notes}`,
      notes ? 'warning' : 'info',
    );
  } catch (err) {
    reportError(err);
  } finally {
    setBusy(false);
  }
};

/* ------------------------------------------------------------------------ */
/* Start                                                                    */
/* ------------------------------------------------------------------------ */
async function start() {
  // On a static host the page may reload once to become cross-origin isolated
  // (index.html): leave a share link to the reloaded page. The timeout only
  // guards against a service worker that never takes control.
  if (shareData(location.hash) !== null) {
    status('Opening the shared project…');
    await Promise.race([
      window.coiNoReload ?? Promise.resolve(),
      new Promise((resolve) => setTimeout(resolve, 10000)),
    ]);
  }
  if (await openSharedProject()) {
    runGeometryPreview();
    return;
  }
  let restored = false;
  let readError = null;
  try {
    restored = await restoreProject();
  } catch (error) {
    readError = error;
  }
  if (restored) {
    enableAutosave();
    refreshFileUi();
    runGeometryPreview();
  } else if (readError) {
    // Not saved over: the next start may read it. Saving resumes once the
    // user opens a project (example, New, Import, share link).
    const reason = readError?.message || String(readError);
    pendingNotice = ` Warning: the project saved in this browser could not be read (${reason}). It is kept, and this example is not saved; open a project to replace it, or reload to try again.`;
    const mark = $('save-state');
    mark.hidden = false;
    mark.title = `The project saved in this browser could not be read (${reason}): saving is paused until you open a project.`;
    await openExample(EXAMPLES[0]);
  } else {
    enableAutosave();
    await openExample(EXAMPLES[0]);
  }
}
start();

// Exposed for automated tests and debugging.
window.solsticeWeb = {
  editor,
  sceneEditor,
  project,
  viewer,
  runSolstice,
  status,
  store,
  buildInfo: BUILD_INFO,
  get lastSimulation() {
    return lastSimulation;
  },
  get lastShareUrl() {
    return lastShareUrl;
  },
};
