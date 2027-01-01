import './style.css';
import { createEditor } from './editor.js';
import { createLoading } from './loading.js';
import { createSceneEditor, loadSolsticeGui } from './sceneeditor.js';
import { progressLabel } from './progress.js';
import { createRuns } from './runs.js';
import { MANIFEST, projectFromZip, projectToZip } from './projectzip.js';
import { EXAMPLES, FIRST_EXAMPLE, exampleScene, loadExample } from './examples/index.js';
import { ABOUT, sceneHeader } from './examples/about.js';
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
  resultOptions,
  parseCount,
  simulationArgs,
} from './runplan.js';
import {
  parseGeometry,
  parsePaths,
  parseRendering,
  parseSimulation,
  sunLabel,
  sunSlug,
} from './parsers.js';
import { bindFlyPad } from './flypad.js';
import {
  VIEWPOINTS,
  nextName,
  readViewpoints,
  resultFiles,
  viewpointsFile,
  withViewpoint,
} from './viewpoints.js';
import { PlantViewer } from './viewer.js';
import exampleView from './assets/3d-view.webp';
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
  aboutEntries,
  appVersion,
  inputChecksums,
  manifestProvenance,
  pngProvenance,
  pngWithText,
  provenanceEntries,
  provenanceLines,
  versionLabel,
  withCsvHeader,
} from './provenance.js';
import { forgetFlux, renderMapCards, renderResults } from './results.js';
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
  ? `<span class="ok">●<span class="env-word"> multi-threaded</span></span> ${cores} cores`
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

/** Runs what opens or reads files, with the waiting wheel after 1 s. */
const whileLoading = createLoading($('loading'));

/*
 * Scene editor (sceneeditor.js, ADR 0012), a layout mode of its own: loaded
 * when first shown, given the project when shown; its edits go to the project
 * as those of the text editor do.
 */
const sceneEditor = createSceneEditor($('scene-editor'), $('scene-note'), {
  load: () => whileLoading(loadSolsticeGui),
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
  markResults();
  showViewpoints();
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
  // A run of the project that goes away: its results would be shown with the
  // new one.
  if (runs.abandon()) {
    status('Cancelled: another project was opened.');
    logLine('Cancelled: another project was opened.', 'err');
  }
  editor.forget();
  sceneEditor.forget();
  replaceProject(project, opened);
  clearResults();
  refreshFileUi();
  saveProject();
}

let viewpointsShown; // the bytes of the viewpoints listed (showViewpoints)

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
  showViewpoints();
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
  markResults();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveProject, 500);
}
$('scene-select').onchange = (e) => {
  project.scene = e.target.value;
  forgetFlux();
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
for (const id of [...RUN_OPTIONS, 'threads']) $(id).addEventListener('input', () => markResults());
// Leaving with a change not saved yet (debounced, behind a save in progress,
// or just typed in the scene editor): "hidden" is the reliable event on mobile.
const flushEditorSave = () => {
  if (!autosave) return;
  sceneEditor.flush();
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
exampleSelect.add(new Option('Examples…', ''));
for (const ex of EXAMPLES) exampleSelect.add(new Option(ex.title, ex.id));
exampleSelect.onchange = () => {
  const ex = EXAMPLES.find((e) => e.id === exampleSelect.value);
  exampleSelect.value = '';
  if (ex) chooseExample(ex);
};

/** Open an example, after a question if the project was changed. */
async function chooseExample(ex) {
  // Files first, question next: what is typed meanwhile counts.
  try {
    const [files, current] = await whileLoading(() =>
      Promise.all([loadExample(ex), currentExample()]),
    );
    if (
      !isUntouched(current) &&
      !confirm(`Open the example "${ex.title}"? The current files will be lost.`)
    ) {
      return;
    }
    enableAutosave();
    await openExample(ex, files);
  } catch (error) {
    status(`Cannot open the example: ${error.message}`, 'error');
  }
}

/* About the examples: a window on that of the project, or on any other. */
for (const ex of EXAMPLES) $('info-select').add(new Option(ex.title, ex.id));
const shownInfo = () => EXAMPLES.find((ex) => ex.id === $('info-select').value);

function showExampleInfo() {
  const { summary, simplified, tries, table, sources, license } = ABOUT[shownInfo().id] ?? {};
  const make = (tag, ...children) => {
    const element = document.createElement(tag);
    element.append(...children);
    return element;
  };
  const link = ({ label, url }) =>
    url ? Object.assign(make('a', label), { href: url, target: '_blank', rel: 'noopener' }) : label;
  const list = (items) => make('ul', ...items.map((item) => make('li', item)));
  const card = [];
  if (summary) card.push(make('p', summary));
  if (simplified) card.push(make('h3', 'Simplified'), make('p', simplified));
  if (tries) card.push(make('h3', 'To try'), list(tries));
  if (table) {
    const row = (tag, cells) => make('tr', ...cells.map((cell) => make(tag, cell)));
    const rows = [row('th', table.head), ...table.rows.map((cells) => row('td', cells))];
    card.push(make('h3', table.title), make('table', ...rows), make('p', table.note));
  }
  if (license) card.push(make('h3', 'Origin'), list([...sources.map(link), license]));
  $('info-card').replaceChildren(...card);
  $('info-header').open = !card.length; // an example without a text here
  showExampleHeader();
}

/** The header, read once unfolded: the largest scene has 1.6 MB. */
async function showExampleHeader() {
  const ex = shownInfo();
  const box = $('info-header-text');
  box.textContent = '';
  if (!$('info-header').open) return;
  let text;
  try {
    text = sceneHeader(await exampleScene(ex));
  } catch (error) {
    text = `Cannot read the scene: ${error.message}`;
  }
  if (ex === shownInfo()) box.textContent = text;
}

$('btn-example-info').onclick = () => {
  const own = EXAMPLES.find((ex) => ex.scene === project.scene);
  $('info-select').value = own?.id ?? FIRST_EXAMPLE;
  showExampleInfo();
  $('example-info').showModal();
};
$('info-select').onchange = showExampleInfo;
$('info-header').ontoggle = showExampleHeader;
$('info-open').onclick = () => {
  $('example-info').close();
  chooseExample(shownInfo());
};

const newProject = () => ({
  files: {
    'scene.yaml': textEncoder.encode('- sun: {dni: 1000}\n'),
    'receivers.yaml': textEncoder.encode(''),
  },
  scene: 'scene.yaml',
  receivers: 'receivers.yaml',
});

/** The bundled example whose scene the project has, with its files; else null. */
async function currentExample() {
  const ex = EXAMPLES.find((e) => e.scene === project.scene);
  if (!ex) return null;
  try {
    return { ...ex, files: await loadExample(ex) };
  } catch {
    return null; // files unreachable: the project counts as changed
  }
}

/**
 * Whether the project is `example` (currentExample()) or a new project, as
 * opened: another example may replace it without a question (AUD-22).
 * Compared with the files themselves, so that it holds after a reload and
 * once an edit is undone.
 */
function isUntouched(example) {
  return (
    !Object.keys(project.files).length ||
    holdsOnly(project, newProject()) ||
    (example !== null && holdsOnly(project, example))
  );
}

async function openExample(ex, files) {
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
  status('New project.');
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
    const shared = await whileLoading(async () => deserializeProject(await decodeShare(data)));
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

$('btn-import').onclick = () => $('file-input').click();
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
    const opened = await whileLoading(async () =>
      projectFromZip(new Uint8Array(await file.arrayBuffer())),
    );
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
const resultTabs = [...$('result-tabs').querySelectorAll('button')];
function showTab(name) {
  for (const b of resultTabs) {
    const active = b.dataset.tab === name;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
    b.setAttribute('aria-controls', `panel-${b.dataset.tab}`);
    b.tabIndex = active ? 0 : -1; // Tab goes to the tab shown, the arrows to the others
  }
  for (const c of document.querySelectorAll('.tab-content')) c.hidden = c.dataset.tab !== name;
}
for (const b of resultTabs) b.onclick = () => showTab(b.dataset.tab);
$('result-tabs').onkeydown = (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return; // the browser's, e.g. Back
  const at = resultTabs.indexOf(event.target);
  const last = resultTabs.length - 1;
  const to = {
    ArrowRight: at === last ? 0 : at + 1,
    ArrowLeft: at === 0 ? last : at - 1,
    Home: 0,
    End: last,
  }[event.key];
  if (at < 0 || to === undefined) return;
  event.preventDefault();
  showTab(resultTabs[to].dataset.tab);
  resultTabs[to].focus();
};
showTab('view');

/* ------------------------------------------------------------------------ */
/* Running                                                                  */
/* ------------------------------------------------------------------------ */
const viewer = new PlantViewer($('viewer'), {
  onDrawing(state) {
    // The rest of the app goes on: say so in place of the view.
    document.body.classList.toggle('no-3d', state !== 'restored');
    for (const part of $('no-3d').querySelectorAll('[data-state]'))
      part.hidden = part.dataset.state !== state;
    if (state === 'none') $('no-3d').querySelector('img').src = exampleView;
    else if (state === 'lost') setViewOnly(false);
    else if (mapResult) applyMap(mapResult); // the pictures not drawn meanwhile
  },
});
const log = $('log');
let lastSimulation = null;
// Whether the 3D view was framed on the project: its first geometry is, that
// of the preview or of a run that replaced it; the next runs keep the camera.
let viewFitted = false;

/*
 * What Results and Image rendering show, each with the project and the run
 * options it was computed from (AUD-23): { project, options, date }, or
 * null. Compared with the current ones, so that undoing an edit removes the
 * mark.
 */
const shownRuns = { results: null, render: null };
const NO_OUTPUT = { results: $('results').innerHTML, render: $('render-output').innerHTML };
const resultsOptions = (rendering) =>
  resultOptions({ ...runOptions(), threads: $('threads').value }, { rendering });

/** Name the scene and the time of a run over its results. */
function showRun(tab, shown) {
  shownRuns[tab] = shown;
  const note = $(`${tab}-note`);
  note.hidden = !shown;
  if (shown) {
    note.querySelector('.muted').textContent =
      `Scene ${shown.project.scene}, run of ${shown.date.toLocaleString('sv-SE')}`;
  }
  markResults();
}

/** Say of results that the project or the run options changed since. */
function markResults() {
  // The viewpoints change no result.
  const inputs = (from) => ({ ...from, files: resultFiles(from.files) });
  for (const [tab, shown] of Object.entries(shownRuns)) {
    const changed =
      shown &&
      (!holdsOnly(inputs(project), inputs(shown.project)) ||
        resultsOptions(tab === 'render') !== shown.options);
    const text = changed ? 'The project or the run options have changed since this run.' : '';
    const mark = $(`${tab}-note`).querySelector('.warning');
    if (mark.textContent !== text) mark.textContent = text;
  }
}

/** Another project: nothing of the previous one stays, 3D view included. */
function clearResults() {
  lastSimulation = null;
  forgetFlux();
  $('results').innerHTML = NO_OUTPUT.results;
  $('render-output').innerHTML = NO_OUTPUT.render;
  showRun('results', null);
  showRun('render', null);
  viewer.setGeometry({ vertices: [], groups: [] }, { fit: false });
  viewer.setSun(null);
  viewer.setPaths(null);
  updateMapFields(null);
  viewFitted = false;
}

function logLine(text, cls = '') {
  const span = document.createElement('span');
  if (cls) span.className = cls;
  span.textContent = `${text}\n`;
  log.appendChild(span);
  if (log.childNodes.length > 5000) log.removeChild(log.firstChild);
  log.scrollTop = log.scrollHeight;
}

/**
 * Show a status: level 'info', 'warning' or 'error' (its colour). An
 * error, the answer to an action, is also shown over the page, but for `over`
 * false: nothing was asked yet. `log`: the log tells more.
 */
function status(text, level = 'info', { log = false, over = true } = {}) {
  $('status').textContent = text;
  $('status').dataset.level = level;
  // A problem has to be seen: back from the 3D view only.
  if (level !== 'info') setViewOnly(false);
  if (level === 'error' && over) {
    $('error-text').textContent = text.replace(/^Error: /, '');
    $('error-log').hidden = !log;
    if (!$('error').open) $('error').showModal();
  }
}

$('error-log').onclick = () => {
  $('error').close();
  if (['editor', 'scene'].includes(document.querySelector('.layout').dataset.focus)) {
    // Shown, not remembered: the user's layout choice stays.
    setLayout(COMPACT.matches ? 'run' : 'both', { remember: false });
  }
  showTab('log');
};

// The button that started the action: disabled during it, it loses the
// keyboard focus, given back once the action and its error window are closed.
let startedFrom = null;
function setBusy(busy) {
  const buttons = [$('btn-run'), $('btn-render')];
  if (busy) startedFrom = buttons.find((button) => button === document.activeElement) ?? null;
  // Stop pressed, or the end of the action while it had the focus.
  if (!busy && document.activeElement === $('btn-stop')) {
    startedFrom ??= $('btn-run');
    $('btn-stop').blur();
  }
  for (const button of buttons) button.disabled = busy;
  $('btn-stop').disabled = !busy;
  if (!busy) giveFocusBack();
}
function giveFocusBack() {
  if (!startedFrom || startedFrom.disabled || $('error').open) return;
  // Not taken from what the user went to since.
  if (document.activeElement === document.body) startedFrom.focus({ preventScroll: true });
  startedFrom = null;
}
$('error').addEventListener('close', giveFocusBack);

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

/** SHA-256 of the files of an action's project, when the option asks for it. */
async function runInputs({ files, modified }) {
  if (!$('input-hashes').value) return undefined;
  return inputChecksums(resultFiles(files), modified);
}

// The actions that run Solstice, one at a time, each on the project as it was
// when it started (runs.js).
const runs = createRuns(runSolstice, {
  busy: setBusy,
  command: (args) => logLine(`$ solstice ${args.join(' ')}`, 'cmd'),
  status,
  line: (stream, line) => logLine(line, stream === 'stderr' ? 'err' : ''),
  exit: ({ code, elapsed, memory }) => {
    const used = memory ? `, ${(memory / 2 ** 30).toFixed(1)} GB of memory` : '';
    logLine(`→ exit code ${code}, ${(elapsed / 1000).toFixed(2)} s${used}`, code ? 'err' : 'ok');
  },
  errors: showRunErrors,
  progress: showProgress,
  failed: reportError,
});

/**
 * Errors Solstice located in the files of an action, until the next action:
 * marked in the editor and on their nodes in the scene editor; `first`, that
 * of a failed invocation, opened. A file edited since the action started is
 * left alone: its lines may have moved.
 */
function showRunErrors(errors, { project: ran, first }) {
  const same = (e) => project.files[e.file] === ran.files[e.file];
  editor.showErrors(errors.filter(same));
  // If the scene editor is on screen, its selection stays.
  const select = document.querySelector('.layout').dataset.focus !== 'scene';
  if (ran.scene === project.scene) {
    sceneEditor.showErrors(ran.scene, ran.files[ran.scene], errors, { select });
  }
  if (first && same(first)) showError(first);
}

/** The progress of a run in the status bar; null: over. */
function showProgress(state) {
  $('progress').hidden = !state;
  if (!state) return;
  const bar = $('progress-bar');
  // One position: no fraction to show, an indeterminate bar.
  if (state.total > 1) bar.value = state.fraction;
  else bar.removeAttribute('value');
  $('progress-text').textContent = progressLabel(state);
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

async function previewGeometry({ project: { scene }, solstice }) {
  const args = geometryArgs({ sun: readSun().args, scene });
  const result = await solstice('Geometry', args, [OUTPUTS.geometry]);
  const [first] = parseGeometry(result.files[OUTPUTS.geometry] ?? '');
  viewer.setGeometry(first.mesh);
  viewFitted = true;
  viewer.setSun(first.sun?.vector);
  viewer.setPaths(null);
  viewer.setReceiverMaps([], '');
  updateMapFields(null);
  status(`Geometry loaded.${pendingNotice}`, pendingNotice ? 'warning' : 'info');
  pendingNotice = '';
}

/** `atStart`: of the project found in the browser, which nobody asked to run. */
function runGeometryPreview({ atStart = false } = {}) {
  const body = async (action) => {
    try {
      await previewGeometry(action);
    } catch (error) {
      error.atStart = atStart;
      throw error;
    }
  };
  return whileLoading(() => runs.start(project, body, { stoppable: false }), { view: true });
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
  logLine(String(err.message), 'err');
  status(`Error: ${err.message}`, 'error', {
    log: Boolean(err.solstice),
    over: !err.atStart,
  });
}

$('btn-stop').onclick = () => runs.stop();

// Compact screens: the settings of the run are folded at first and by a run,
// which leaves the room to the 3D view and the results (style.css). Without
// effect on the others.
function foldSettings(folded) {
  document.querySelector('.run-panel').classList.toggle('folded', folded);
  $('btn-settings').setAttribute('aria-expanded', String(!folded));
}
$('btn-settings').onclick = () =>
  foldSettings(!document.querySelector('.run-panel').classList.contains('folded'));

$('btn-run').onclick = () => {
  log.textContent = '';
  return runs.start(project, simulate);
};

/** Geometry, simulation, then radiative paths; every input is read first. */
async function simulate({ project: ran, commands, solstice, perSun }) {
  foldSettings(false); // in sight if one is refused below
  const options = resultsOptions(false);
  const sun = readSun();
  const extra = checkedOptions($('extra').value);
  const realisations = checkedRealisations($('realisations').value);
  const paths = pathCount($('paths').value);
  foldSettings(true); // every setting is valid: on to the results
  const common = {
    threads: $('threads').value,
    receivers: ran.receivers,
    extra,
    scene: ran.scene,
  };
  const inputs = await runInputs(ran);
  // The scene as simulated, for the frames of its objects (axes marker).
  const sceneText = textDecoder.decode(ran.files[ran.scene] ?? new Uint8Array());

  const geo = await solstice('Geometry', geometryArgs({ sun: sun.args, extra, scene: ran.scene }), [
    OUTPUTS.geometry,
  ]);
  const [first] = parseGeometry(geo.files[OUTPUTS.geometry] ?? '');
  viewer.setGeometry(first.mesh, { fit: !viewFitted });
  viewFitted = true;
  viewer.setSun(first.sun?.vector);

  const t0 = performance.now();
  const text = await perSun(
    'Monte Carlo simulation',
    sun.args,
    (group) => simulationArgs({ ...common, realisations, sun: group }),
    OUTPUTS.simulation,
    { joint: isJoint(extra) },
  );
  const results = parseSimulation(text);
  const sunNote = annotate(results, sun);
  // The paths invocation, after this, joins the same command list.
  const run = { commands, date: new Date(), inputs };
  lastSimulation = { text, results, elapsed: performance.now() - t0, run, sceneText };
  showResults(0);
  showRun('results', { project: ran, options, date: run.date });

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
}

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
    } catch (error) {
      // The marker offers the scene axes only; Solstice read the file, so
      // the reader of sceneframes.js is at fault.
      logLine(`Axes of the entities not read from the scene: ${error.message}`, 'err');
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

// The build (AUD-03): in the top bar, version and commit, or the version alone
// where there is little room; the rest in the About window.
$('version').querySelector('.version-full').textContent = versionLabel();
$('version').querySelector('.version-short').textContent = appVersion();
const aboutLines = () =>
  aboutEntries({
    cores: $('env').textContent.replace('●', '').trim(),
    browser: navigator.userAgent,
  });
$('version').onclick = () => {
  $('about-entries').replaceChildren(
    ...aboutLines().flatMap(([key, value]) =>
      [
        ['dt', key],
        ['dd', value],
      ].map(([tag, text]) => Object.assign(document.createElement(tag), { textContent: text })),
    ),
  );
  $('about-copy').textContent = 'Copy';
  $('about').showModal();
};
$('about-copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(provenanceLines(aboutLines()).join('\n'));
    $('about-copy').textContent = 'Copied';
  } catch {
    getSelection().selectAllChildren($('about-entries')); // refused: to copy by hand
    $('about-copy').textContent = 'Selected';
  }
};

$('btn-home').onclick = () => viewer.fit();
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

// Navigation in the 3D view, remembered in this browser.
const NAVIGATION_KEY = 'solstice-web-navigation';
const TOUCH = window.matchMedia('(pointer: coarse)');
const NAVIGATION_HINTS = {
  fly: [
    'Drag: look around. Wheel: forward, back. Right drag: slide. After a click: W A S D (Z Q S D on AZERTY) or arrows; E and Q (A on AZERTY) up and down; Shift faster.',
    'One finger: look around. Pinch: forward, back. Two fingers: slide. Fly + joystick: a stick to move with one thumb and look with the other, and buttons to go up and down.',
  ],
  orbit: [
    'Drag: turn. Wheel: zoom. Right drag: slide.',
    'One finger: turn. Pinch: zoom. Two fingers: slide.',
  ],
};
// "Fly + joystick", the default on touch screens: the fly mode with its pad.
const releasePad = bindFlyPad(
  { stick: $('pad-stick'), knob: $('pad-knob'), up: $('pad-up'), down: $('pad-down') },
  viewer.fly.push,
);
// Heights of the view, in px: under the first one the pad is smaller, as on a
// phone on its side; under the second one, a note says that it has no room
// under the buttons (sizes in style.css).
const PAD_FULL = 190;
const PAD_LEAST = 152;
/** The open legend would cover the stick: one or the other. */
function showPad() {
  const height = $('viewer').clientHeight;
  const wanted =
    $('navigation').value === 'joystick' && $('viewer-overlay').classList.contains('collapsed');
  const shown = wanted && height >= PAD_LEAST;
  if (!shown) releasePad();
  $('fly-pad').hidden = !shown;
  $('fly-pad').classList.toggle('low', height < PAD_FULL);
  $('pad-note').hidden = !wanted || shown;
}
new ResizeObserver(showPad).observe($('viewer'));
function setNavigation(choice) {
  const mode = choice === 'orbit' ? 'orbit' : 'fly';
  $('navigation').value = choice;
  $('navigation-hint').textContent = NAVIGATION_HINTS[mode][TOUCH.matches ? 1 : 0];
  viewer.setNavigation(mode);
  showPad();
}
$('navigation').onchange = (event) => {
  setNavigation(event.target.value);
  if (event.target.value === 'joystick') setOverlay(false);
  try {
    localStorage.setItem(NAVIGATION_KEY, event.target.value);
  } catch {
    /* private mode: not remembered */
  }
};
setNavigation(TOUCH.matches ? 'joystick' : 'fly');
try {
  const stored = localStorage.getItem(NAVIGATION_KEY);
  if (['fly', 'joystick', 'orbit'].includes(stored)) setNavigation(stored);
} catch {
  /* private mode: the default */
}

// Viewpoints (viewpoints.js): kept in a file of the project.
function showViewpoints() {
  const bytes = project.files[VIEWPOINTS];
  if (bytes === viewpointsShown) return;
  viewpointsShown = bytes;
  let viewpoints;
  try {
    viewpoints = readViewpoints(project.files);
  } catch (error) {
    $('viewpoints').textContent = error.message;
    return;
  }
  $('viewpoints').replaceChildren(
    ...viewpoints.map((viewpoint) => {
      const { name } = viewpoint;
      const item = document.createElement('span');
      item.className = 'viewpoint';
      const go = document.createElement('button');
      go.textContent = name;
      go.title = `Go to ${name}`;
      go.onclick = () => viewer.goTo(viewpoint);
      const remove = document.createElement('button');
      remove.textContent = '×';
      remove.title = `Remove ${name}`;
      remove.setAttribute('aria-label', remove.title);
      remove.onclick = () => {
        if (!confirm(`Remove the viewpoint ${name}?`)) return;
        keepViewpoints(viewpoints.filter((other) => other !== viewpoint));
      };
      item.append(go, remove);
      return item;
    }),
  );
}

/** Write the file of the viewpoints, removed with the last one. */
function keepViewpoints(viewpoints) {
  if (viewpoints.length) {
    project.files[VIEWPOINTS] = viewpointsFile(viewpoints);
    delete project.modified[VIEWPOINTS];
  } else {
    removeFile(project, VIEWPOINTS);
  }
  editor.forget(VIEWPOINTS);
  refreshFileUi();
  saveProject();
}

$('btn-viewpoint').onclick = () => {
  const view = viewer.viewpoint(); // before the dialog
  let viewpoints;
  try {
    viewpoints = readViewpoints(project.files);
  } catch (error) {
    status(`Viewpoint not kept, fix the file first. ${error.message}`, 'error');
    return;
  }
  const name = prompt('Name of this viewpoint:', nextName(viewpoints))?.trim();
  if (!name) return;
  const exists = viewpoints.some((other) => other.name === name);
  if (exists && !confirm(`Replace the viewpoint ${name}?`)) return;
  keepViewpoints(withViewpoint(viewpoints, { name, ...view }));
  status(`Viewpoint ${name} kept with the project (${VIEWPOINTS}).`);
};

// 3D view only: everything else hidden, by style rather than with the
// browser's full screen, which iPhones may not give to a page. Not remembered.
function setViewOnly(only) {
  document.body.classList.toggle('view-only', only);
  $('btn-view-only').setAttribute('aria-pressed', String(only));
  $('btn-view-only').title = only ? 'Show everything again (Esc)' : 'Show the 3D view only';
}
$('btn-view-only').onclick = () => setViewOnly(!document.body.classList.contains('view-only'));
addEventListener('keydown', (event) => {
  if (event.key === 'Escape') setViewOnly(false);
});
setViewOnly(false);

// Legend and controls over the 3D view: can be folded to see the whole
// scene; remembered in this browser.
const OVERLAY_KEY = 'solstice-web-overlay';
function setOverlay(open) {
  $('viewer-overlay').classList.toggle('collapsed', !open);
  $('btn-overlay').textContent = open ? 'Hide' : 'Legend';
  $('btn-overlay').title = open
    ? 'Hide the legend and controls over the 3D view'
    : 'Show the legend and controls (flux map, paths, navigation)';
  $('btn-overlay').setAttribute('aria-expanded', String(open));
  showPad();
  try {
    localStorage.setItem(OVERLAY_KEY, open ? 'open' : 'collapsed');
  } catch {
    /* private mode: not remembered */
  }
}
$('btn-overlay').onclick = () => {
  setOverlay($('viewer-overlay').classList.contains('collapsed'));
};
// Folded by default on compact screens, where it would hide most of the view,
// and on touch screens, for the joystick.
try {
  const stored = localStorage.getItem(OVERLAY_KEY);
  setOverlay(stored ? stored !== 'collapsed' : !(COMPACT.matches || TOUCH.matches));
} catch {
  setOverlay(!(COMPACT.matches || TOUCH.matches));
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

$('btn-render').onclick = () => runs.start(project, render);

/** One image per sun position; every input is read first. */
async function render({ project: ran, commands, perSun }) {
  const ranOptions = resultsOptions(true);
  const options = renderOptions({
    size: $('img-size').value,
    spp: $('img-spp').value,
    mode: $('img-mode').value,
    camera: $('img-camera').value,
  });
  foldSettings(false); // in sight if one is refused below
  const sun = readSun();
  const threads = $('threads').value;
  const extra = checkedOptions($('extra').value);
  foldSettings(true);
  const inputs = await runInputs(ran);
  const t0 = performance.now();
  const ppm = await perSun(
    'Rendering',
    sun.args,
    (group) => renderArgs({ threads, sun: group, extra, render: options, scene: ran.scene }),
    OUTPUTS.render,
    { joint: isJoint(extra) },
  );
  const images = parseRendering(ppm);
  const run = { commands, date: new Date(), inputs };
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
  showRun('render', { project: ran, options: ranOptions, date: run.date });
  const notes = `${sunNote}`;
  status(
    `Rendering done in ${((performance.now() - t0) / 1000).toFixed(2)} s.${notes}`,
    notes ? 'warning' : 'info',
  );
}

/* ------------------------------------------------------------------------ */
/* Start                                                                    */
/* ------------------------------------------------------------------------ */
async function start() {
  status('Ready.'); // "Starting…" until here (index.html)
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
  const first = EXAMPLES.find((example) => example.id === FIRST_EXAMPLE);
  let restored = false;
  let readError = null;
  try {
    restored = await whileLoading(restoreProject);
  } catch (error) {
    readError = error;
  }
  if (restored) {
    enableAutosave();
    refreshFileUi();
    runGeometryPreview({ atStart: true });
  } else if (readError) {
    // Not saved over: the next start may read it. Saving resumes once the
    // user opens a project (example, New, Import, share link).
    const reason = readError?.message || String(readError);
    pendingNotice = ` Warning: the project saved in this browser could not be read (${reason}). It is kept, and this example is not saved; open a project to replace it, or reload to try again.`;
    const mark = $('save-state');
    mark.hidden = false;
    mark.title = `The project saved in this browser could not be read (${reason}): saving is paused until you open a project.`;
    await openExample(first, await whileLoading(() => loadExample(first)));
  } else {
    enableAutosave();
    await openExample(first, await whileLoading(() => loadExample(first)));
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
