import './style.css';
import { EXAMPLES, loadExample } from './examples/index.js';
import { runSolstice } from './runner.js';
import { parseGeometry, parsePaths, parseRendering, parseSimulation } from './parsers.js';
import { PlantViewer } from './viewer.js';
import { colormap, colormapCss } from './colormap.js';
import { mapsToCsv, rasterizeMap } from './fluxmap.js';
import { renderResults } from './results.js';

const $ = (id) => document.getElementById(id);
const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();
const STORAGE_KEY = 'solstice-web-project-v1';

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
const project = {
  files: {}, // name -> Uint8Array
  scene: '',
  receivers: '',
  active: '',
};

const isText = (bytes) => {
  const n = Math.min(bytes.length, 4096);
  for (let i = 0; i < n; i += 1) {
    const c = bytes[i];
    if (c === 0 || c < 9 || (c > 13 && c < 32)) return false;
  }
  return true;
};
const isTextName = (name) => /\.(ya?ml|txt|csv|dat|obj)$/i.test(name);

function saveProject() {
  try {
    const files = {};
    for (const [name, bytes] of Object.entries(project.files)) {
      if (bytes.length > 4e6) continue; // keep localStorage small
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      }
      files[name] = btoa(bin);
    }
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        files,
        scene: project.scene,
        receivers: project.receivers,
        active: project.active,
        sun: $('sun').value,
        realisations: $('realisations').value,
        paths: $('paths').value,
        extra: $('extra').value,
      }),
    );
  } catch {
    /* quota or private mode: ignore */
  }
}

function restoreProject() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || !Object.keys(saved.files).length) return false;
    project.files = {};
    for (const [name, b64] of Object.entries(saved.files)) {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      project.files[name] = bytes;
    }
    Object.assign(project, {
      scene: saved.scene,
      receivers: saved.receivers,
      active: saved.active,
    });
    if (saved.sun) $('sun').value = saved.sun;
    if (saved.realisations) $('realisations').value = saved.realisations;
    if (saved.paths) $('paths').value = saved.paths;
    if (saved.extra) $('extra').value = saved.extra;
    return true;
  } catch {
    return false;
  }
}

function setFiles(files, scene, receivers) {
  project.files = files;
  project.scene = scene;
  project.receivers = receivers;
  project.active = scene;
  refreshFileUi();
  saveProject();
}

function refreshFileUi() {
  const names = Object.keys(project.files).sort();
  const yamls = names.filter((n) => /\.ya?ml$/i.test(n));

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
      delete project.files[name];
      if (project.active === name) project.active = project.scene !== name ? project.scene : '';
      if (project.scene === name) project.scene = '';
      if (project.receivers === name) project.receivers = '';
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
    if (!name) return;
    project.files[name] = new Uint8Array(0);
    project.active = name;
    refreshFileUi();
    saveProject();
  };
  tabs.appendChild(add);

  const bytes = project.files[project.active];
  const editor = $('editor');
  const note = $('binary-note');
  if (!bytes) {
    editor.value = '';
    editor.disabled = true;
    note.hidden = true;
  } else if (isTextName(project.active) || isText(bytes)) {
    editor.disabled = false;
    editor.hidden = false;
    note.hidden = true;
    editor.value = textDecoder.decode(bytes);
  } else {
    editor.hidden = true;
    note.hidden = false;
    note.textContent = `${project.active}: binary file (${bytes.length} bytes), usable by the scene through its relative path.`;
  }
}

let saveTimer = 0;
$('editor').addEventListener('input', () => {
  if (!project.active) return;
  project.files[project.active] = textEncoder.encode($('editor').value);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveProject, 500);
});
$('editor').addEventListener('keydown', (event) => {
  // Insert spaces for Tab: YAML forbids tabs for indentation.
  if (event.key === 'Tab') {
    event.preventDefault();
    const el = event.target;
    const { selectionStart: s, selectionEnd: e } = el;
    el.setRangeText('  ', s, e, 'end');
    el.dispatchEvent(new Event('input'));
  }
});
$('scene-select').onchange = (e) => {
  project.scene = e.target.value;
  saveProject();
};
$('receivers-select').onchange = (e) => {
  project.receivers = e.target.value;
  saveProject();
};
for (const id of ['sun', 'realisations', 'paths', 'extra'])
  $(id).addEventListener('change', saveProject);

const exampleSelect = $('example-select');
exampleSelect.add(new Option('— choose —', ''));
for (const ex of EXAMPLES) exampleSelect.add(new Option(ex.title, ex.id));
exampleSelect.onchange = async () => {
  const ex = EXAMPLES.find((e) => e.id === exampleSelect.value);
  exampleSelect.value = '';
  if (!ex) return;
  await openExample(ex);
};

async function openExample(ex) {
  const files = await loadExample(ex);
  $('sun').value = ex.sun;
  $('realisations').value = String(ex.realisations);
  setFiles(files, ex.scene, ex.receivers);
  await runGeometryPreview();
}

$('btn-new').onclick = () => {
  if (!confirm('Create an empty project? The current files will be lost.')) return;
  setFiles(
    {
      'scene.yaml': textEncoder.encode('- sun: {dni: 1000}\n'),
      'receivers.yaml': textEncoder.encode(''),
    },
    'scene.yaml',
    'receivers.yaml',
  );
};

$('file-input').onchange = async (event) => {
  for (const file of event.target.files) {
    project.files[file.name] = new Uint8Array(await file.arrayBuffer());
    if (!project.scene && /\.ya?ml$/i.test(file.name)) project.scene = file.name;
    project.active = file.name;
  }
  event.target.value = '';
  refreshFileUi();
  saveProject();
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
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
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

function status(text) {
  $('status').textContent = text;
}

function setBusy(busy) {
  $('btn-run').disabled = busy;
  $('btn-render').disabled = busy;
  $('btn-stop').disabled = !busy;
}

function sunArgs() {
  const dirs = $('sun')
    .value.split(/[;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const d of dirs) {
    if (!/^-?[\d.]+,-?[\d.]+$/.test(d))
      throw new Error(`Invalid sun direction "${d}" (expected azimuth,elevation)`);
  }
  return dirs.flatMap((d) => ['-D', d]);
}

function extraArgs() {
  // Minimal shell-like splitting with quotes.
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec($('extra').value))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

async function solstice(label, args, outputs) {
  if (!project.scene || !project.files[project.scene]) throw new Error('No scene file selected.');
  logLine(`$ solstice ${args.join(' ')}`, 'cmd');
  status(`${label}…`);
  current = runSolstice({
    files: project.files,
    args,
    outputs,
    onLine: (stream, line) => logLine(line, stream === 'stderr' ? 'err' : ''),
  });
  const result = await current.promise;
  current = null;
  logLine(
    `→ exit code ${result.code}, ${(result.elapsed / 1000).toFixed(2)} s`,
    result.code ? 'err' : 'ok',
  );
  if (result.code !== 0) {
    throw new Error(`solstice failed (exit code ${result.code}), see the log.`);
  }
  return result;
}

async function runGeometryPreview() {
  try {
    const dirs = sunArgs().slice(0, 2);
    const result = await solstice(
      'Geometry',
      [...dirs, '-g', 'format=obj:split=object', '-o', 'geometry.obj', '-f', project.scene],
      ['geometry.obj'],
    );
    const [first] = parseGeometry(result.files['geometry.obj'] ?? '');
    viewer.setGeometry(first.mesh);
    viewer.setSun(first.sun?.vector);
    viewer.setPaths(null);
    viewer.setReceiverMaps([], '');
    updateMapFields(null);
    status('Geometry loaded.');
  } catch (err) {
    reportError(err);
  }
}

function reportError(err) {
  if (err?.cancelled) {
    status('Cancelled.');
    logLine('Cancelled by the user.', 'err');
    return;
  }
  status(`Error: ${err.message}`);
  logLine(String(err.message), 'err');
}

$('btn-stop').onclick = () => current?.cancel();

$('btn-run').onclick = async () => {
  setBusy(true);
  log.textContent = '';
  try {
    const dirs = sunArgs();
    const threads = ['-t', String(Math.max(1, Number($('threads').value) || 1))];
    const receivers = project.receivers ? ['-R', project.receivers] : [];
    const extra = extraArgs();

    const geo = await solstice(
      'Geometry',
      [
        ...dirs.slice(0, 2),
        ...extra,
        '-g',
        'format=obj:split=object',
        '-o',
        'geometry.obj',
        '-f',
        project.scene,
      ],
      ['geometry.obj'],
    );
    const [first] = parseGeometry(geo.files['geometry.obj'] ?? '');
    viewer.setGeometry(first.mesh, { fit: !viewer.sceneSize });
    viewer.setSun(first.sun?.vector);

    const t0 = performance.now();
    const sim = await solstice(
      'Monte Carlo simulation',
      [
        ...threads,
        '-n',
        String(Number($('realisations').value) || 10000),
        ...dirs,
        ...receivers,
        ...extra,
        '-o',
        'simulation.txt',
        '-f',
        project.scene,
      ],
      ['simulation.txt'],
    );
    const text = sim.files['simulation.txt'] ?? '';
    lastSimulation = { text, results: parseSimulation(text), elapsed: performance.now() - t0 };
    showResults(0);

    const nPaths = Number($('paths').value) || 0;
    if (nPaths > 0) {
      const p = await solstice(
        'Radiative paths',
        [
          ...threads,
          '-n',
          String(nPaths),
          ...dirs.slice(0, 2),
          ...receivers,
          ...extra,
          '-p',
          'default',
          '-o',
          'paths.vtk',
          '-f',
          project.scene,
        ],
        ['paths.vtk'],
      );
      const [paths] = parsePaths(p.files['paths.vtk'] ?? '');
      viewer.setPaths(paths?.paths ?? null);
    } else {
      viewer.setPaths(null);
    }
    const s = lastSimulation.results[0];
    status(
      `Simulation done: ${s.counts.realisations} realisations in ${(lastSimulation.elapsed / 1000).toFixed(2)} s` +
        `${s.counts.failed ? `, ${s.counts.failed} failures` : ''}.`,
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
    download,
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

function applyMap(result) {
  const field = $('map-field').value;
  $('btn-map-png').onclick = () => saveMapsPng(result, field);
  $('btn-map-csv').onclick = () => saveMapsCsv(result, field);
  const range = viewer.setReceiverMaps(result?.maps ?? [], field);
  const legend = $('legend');
  legend.hidden = !range;
  if (range) {
    $('legend-bar').style.background = colormapCss();
    $('legend-min').textContent = `${range[0].toPrecision(3)} W/m²`;
    $('legend-max').textContent = `${range[1].toPrecision(3)} W/m²`;
  }
}

function mapFileName(result, field, ext, receiver = '') {
  const sun = `${result.sun.azimuth}-${result.sun.elevation}`;
  return `fluxmap${receiver && `-${receiver}`}-${field}-${sun}.${ext}`.replace(/[^\w.-]+/g, '_');
}

function saveMapsCsv(result, field) {
  download(mapsToCsv(result.maps, field), mapFileName(result, field, 'csv'), 'text/csv');
}

/** One PNG per receiver map: the map seen from its front side, colour bar and caption. */
function saveMapsPng(result, field) {
  for (const map of result.maps) {
    if (!map.cellData.some((c) => c.name === field)) continue;
    const image = rasterizeMap(map, field, { size: 800 });
    const [W, H, M, BAR] = [image.width, image.height, 24, 150];
    const barH = Math.max(H, 120);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(W + 2 * M + BAR, 680);
    canvas.height = M + 22 + Math.max(H, barH) + 42 + M;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#111';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText(`${map.title} — ${field.replaceAll('_', ' ')}`, M, M + 4);
    const top = M + 22;
    // Composite the raster over the white background (transparent outside the receiver).
    const layer = document.createElement('canvas');
    [layer.width, layer.height] = [W, H];
    layer.getContext('2d').putImageData(new ImageData(image.rgba, W, H), 0, 0);
    ctx.drawImage(layer, M, top);
    ctx.strokeStyle = '#999';
    ctx.strokeRect(M - 0.5, top - 0.5, W + 1, H + 1);
    // Colour bar, max at the top.
    const [min, max] = image.range;
    const barX = M + W + 24;
    for (let y = 0; y < barH; y += 1) {
      const [r, g, b] = colormap(1 - y / (barH - 1)).map((v) => Math.round(v * 255));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(barX, top + y, 18, 1);
    }
    ctx.strokeRect(barX - 0.5, top - 0.5, 19, barH + 1);
    ctx.fillStyle = '#111';
    ctx.font = '12px system-ui, sans-serif';
    for (let k = 0; k <= 4; k += 1) {
      const value = max - ((max - min) * k) / 4;
      ctx.fillText(value.toPrecision(4), barX + 24, top + (barH * k) / 4 + 4);
    }
    ctx.fillText('W/m²', barX, top + barH + 18);
    const { normal, u, v } = image.plane;
    const vec = (a) => `(${a.map((x) => +x.toFixed(3)).join(', ')})`;
    const y0 = top + Math.max(H, barH) + 24;
    ctx.fillText(
      `${image.extent[0].toPrecision(4)} m × ${image.extent[1].toPrecision(4)} m, seen from the front side. ` +
        `Sun: azimuth ${result.sun.azimuth}°, elevation ${result.sun.elevation}°.`,
      M,
      y0,
    );
    ctx.fillText(
      `Normal ${vec(normal)}, right ${vec(u)}, up ${vec(v)}. Solstice — solstice-web.`,
      M,
      y0 + 18,
    );
    canvas.toBlob((blob) => download(blob, mapFileName(result, field, 'png', map.title)));
  }
}

$('btn-fit').onclick = () => viewer.fit();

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
  setBusy(true);
  try {
    const dirs = sunArgs();
    const size = $('img-size').value.trim();
    if (!/^\d+x\d+$/.test(size)) throw new Error('Invalid image size (e.g. 800x600).');
    const opts = [
      `img=${size}`,
      `spp=${Math.max(1, Number($('img-spp').value) || 1)}`,
      `rmode=${$('img-mode').value}`,
    ];
    const camera = $('img-camera').value.trim();
    if (camera) opts.push(camera);
    const threads = ['-t', String(Math.max(1, Number($('threads').value) || 1))];
    const res = await solstice(
      'Rendering',
      [
        ...threads,
        ...dirs,
        ...extraArgs(),
        '-r',
        opts.join(':'),
        '-o',
        'render.ppm',
        '-f',
        project.scene,
      ],
      ['render.ppm'],
    );
    const images = parseRendering(res.files['render.ppm'] ?? '');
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
      cap.textContent = `Sun ${sun.azimuth}°, ${sun.elevation}° — ${image.width}×${image.height} `;
      const dl = document.createElement('button');
      dl.textContent = 'PNG';
      dl.onclick = () =>
        canvas.toBlob((b) => download(b, `solstice-${sun.azimuth}-${sun.elevation}.png`));
      cap.appendChild(dl);
      fig.append(canvas, cap);
      out.appendChild(fig);
    }
    status(`Rendering done in ${(res.elapsed / 1000).toFixed(2)} s.`);
  } catch (err) {
    reportError(err);
  } finally {
    setBusy(false);
  }
};

/* ------------------------------------------------------------------------ */
/* Start                                                                    */
/* ------------------------------------------------------------------------ */
if (restoreProject()) {
  refreshFileUi();
  runGeometryPreview();
} else {
  openExample(EXAMPLES[0]);
}

// Exposed for automated tests and debugging.
window.solsticeWeb = {
  project,
  viewer,
  runSolstice,
  get lastSimulation() {
    return lastSimulation;
  },
};
