// HTML rendering of parsed simulation results.
import { colormapCss } from './colormap.js';
import { fieldSide, mapStats, rasterizeMap } from './fluxmap.js';
import { sunLabel, sunSlug } from './parsers.js';
import { fluxUnit } from './units.js';

const GLOBAL_LABELS = {
  potentialFlux: [
    'Potential flux',
    'W',
    'Maximum flux the primaries could intercept if properly oriented and flat',
  ],
  absorbedFlux: ['Absorbed flux', 'W', 'Flux absorbed by all the receivers'],
  cosFactor: ['Cosine factor', '', 'Mean cosine between the sun direction and the primary normals'],
  shadowLoss: ['Shadow loss', 'W', 'Potential flux intercepted before reaching a primary'],
  missingLoss: ['Missing loss', 'W', 'Flux reaching a primary but not absorbed by any receiver'],
  materialsLoss: ['Materials loss', 'W', 'Flux absorbed by non-receiver geometries'],
  atmosphericLoss: ['Atmospheric loss', 'W', 'Atmospheric extinction along the radiative paths'],
};

const SIDE_LABELS = {
  incomingFlux: 'Incoming flux',
  absorbedFlux: 'Absorbed flux',
  efficiency: 'Efficiency',
  inMatLoss: 'Materials loss (in.)',
  inAtmLoss: 'Atm. loss (in.)',
  absMatLoss: 'Materials loss (abs.)',
  absAtmLoss: 'Atm. loss (abs.)',
};

const fmt = (x) => {
  if (!Number.isFinite(x)) return '—';
  const a = Math.abs(x);
  if (a !== 0 && (a >= 1e6 || a < 1e-3)) return x.toExponential(4);
  return x.toLocaleString('en-US', { maximumSignificantDigits: 6 });
};
const est = ({ E, SE }) => `${fmt(E)} <span class="se">± ${fmt(SE)}</span>`;
const esc = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );

function csv(rows) {
  return rows
    .map((r) =>
      r
        .map((v) => (typeof v === 'string' && /[",;\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v))
        .join(','),
    )
    .join('\n');
}

const SIDES = ['front', 'back'];

/**
 * The receiving sides of a result's receivers, in order: [{ receiver, side }],
 * side 'front' or 'back'. Solstice counts the two sides of a receiver apart.
 */
export function receiverSides({ receivers }) {
  return receivers.flatMap((receiver) =>
    SIDES.filter((side) => receiver[side].valid).map((side) => ({ receiver, side })),
  );
}

/** The estimates from a primary to a receiver, { front, back }, by their ids. */
function pairs({ receiverXprimary }) {
  const byPair = new Map(receiverXprimary.map((x) => [`${x.receiverId}:${x.primaryId}`, x]));
  return (receiver, primary) => byPair.get(`${receiver.id}:${primary.id}`);
}

/**
 * The rows of the CSV export, header included. `primary` names the primary in
 * the receiver_x_primary rows: what this side of the receiver gets from it.
 */
export function resultRows(r) {
  const rows = [['section', 'name', 'side', 'quantity', 'E', 'SE', 'primary']];
  const add = (section, name, side, quantity, { E, SE }, primary = '') =>
    rows.push([section, name, side, quantity, E, SE, primary]);
  const estimates = (side) => Object.entries(side).filter(([, v]) => typeof v === 'object');
  for (const [k, v] of Object.entries(r.global)) add('global', '', '', k, v);
  const sides = receiverSides(r);
  for (const { receiver, side } of sides)
    for (const [k, v] of estimates(receiver[side])) add('receiver', receiver.name, side, k, v);
  for (const p of r.primaries) {
    add('primary', p.name, '', 'area', { E: p.area, SE: 0 });
    add('primary', p.name, '', 'samples', { E: p.samples, SE: 0 });
    add('primary', p.name, '', 'cosFactor', p.cosFactor);
    add('primary', p.name, '', 'shadowLoss', p.shadowLoss);
  }
  const pair = pairs(r);
  for (const { receiver, side } of sides)
    for (const p of r.primaries)
      for (const [k, v] of estimates(pair(receiver, p)?.[side] ?? {}))
        add('receiver_x_primary', receiver.name, side, k, v, p.name);
  return rows;
}

/** The flux chosen in the primaries table; null: none yet, see primaryFlux. */
let chosenFlux = null;

/** Another scene: the flux chosen for the previous one may say nothing of it. */
export function forgetFlux() {
  chosenFlux = null;
}

/**
 * The flux the primaries table shows first: the one absorbed by the receivers,
 * or the incoming one when they absorb nothing (transparent targets).
 */
export function primaryFlux(r) {
  const some = (key) => receiverSides(r).some(({ receiver, side }) => receiver[side][key].E > 0);
  return !some('absorbedFlux') && some('incomingFlux') ? 'incomingFlux' : 'absorbedFlux';
}

/** The primaries table, with the flux from each one to each receiving side. */
function renderPrimaries(container, r) {
  const sides = receiverSides(r);
  const pair = pairs(r);
  const flux = chosenFlux ?? primaryFlux(r);
  const word = { incomingFlux: 'incoming', absorbedFlux: 'absorbed' };
  let html = `<h3>Primaries (${r.primaries.length})</h3>`;
  if (sides.length) {
    const options = Object.keys(word)
      .map((k) => `<option value="${k}" ${k === flux ? 'selected' : ''}>${SIDE_LABELS[k]}</option>`)
      .join('');
    html += `<div class="maps-head"><label title="From each primary to each side of the receivers">To the receivers
      <select class="primaries-flux">${options}</select></label></div>`;
  }
  html += `<table class="data"><thead><tr>
    <th>Primary</th><th>Area (m²)</th><th>Samples</th><th>Cosine factor</th><th>Shadow loss (W)</th>`;
  for (const { receiver, side } of sides)
    html += `<th>→ ${esc(receiver.name)} (${side}) ${word[flux]} (W)</th>`;
  html += '</tr></thead><tbody>';
  const primaries = [...r.primaries].sort((a, b) =>
    a.name.localeCompare(b.name, 'en', { numeric: true }),
  );
  for (const p of primaries) {
    html +=
      `<tr><td>${esc(p.name)}</td><td>${fmt(p.area)}</td><td>${p.samples.toLocaleString('en-US')}</td>` +
      `<td>${est(p.cosFactor)}</td><td>${est(p.shadowLoss)}</td>`;
    for (const { receiver, side } of sides) {
      const v = pair(receiver, p)?.[side][flux];
      html += `<td>${v ? est(v) : '—'}</td>`;
    }
    html += '</tr>';
  }
  container.innerHTML = html + '</tbody></table>';
  const select = container.querySelector('.primaries-flux');
  if (!select) return;
  select.onchange = () => {
    chosenFlux = select.value;
    renderPrimaries(container, r);
    container.querySelector('.primaries-flux').focus();
  };
}

export function renderResults(
  container,
  simulation,
  index,
  { onSelectSun, onDownload, onProvenance, download, csvHeader = (text) => text },
) {
  const r = simulation.results[index];
  if (!r) {
    container.innerHTML = '<p class="muted">No result.</p>';
    return;
  }
  const g = r.global;
  const potential = g.potentialFlux?.E ?? 0;
  const pct = (x) => (potential > 0 ? `${((100 * x) / potential).toFixed(2)} %` : '');

  const sunOptions = simulation.results
    .map(
      (s, i) =>
        `<option value="${i}" ${i === index ? 'selected' : ''}>` +
        `${esc(sunLabel(s.sun))}</option>`,
    )
    .join('');

  // Energy balance: potential * cos = absorbed + losses (see solstice-output(5)).
  const lhs = potential * (g.cosFactor?.E ?? 0);
  const rhs = [
    'absorbedFlux',
    'shadowLoss',
    'missingLoss',
    'materialsLoss',
    'atmosphericLoss',
  ].reduce((acc, k) => acc + (g[k]?.E ?? 0), 0);

  let html = `
    <div class="results-head">
      <label>Sun <select id="res-sun">${sunOptions}</select></label>
      <span class="muted">${r.sun.algorithm ? `${esc(r.sun.algorithm)} · ` : ''}${r.sun.time ? `-D ${r.sun.azimuth},${r.sun.elevation} · ` : ''}vector (${r.sun.vector.map((v) => v.toFixed(4)).join(', ')}) ·
        ${r.counts.realisations.toLocaleString('en-US')} realisations ·
        ${r.counts.failed} failure(s)</span>
      <span class="spacer"></span>
      <button id="res-dl" title="solstice -o output, byte for byte">Raw output</button>
      <button id="res-prov" title="Versions, command lines, threads and date of this run">Provenance</button>
      <button id="res-csv">CSV</button>
    </div>
    ${r.sun.elevation <= 0 ? '<p class="warning">The sun is below the horizon: these results are meaningless.</p>' : ''}
    <h3>Global results</h3>
    <table class="data"><thead><tr><th>Quantity</th><th>Estimate ± std. error</th><th>% of potential</th></tr></thead><tbody>`;
  for (const [key, [label, unit, help]] of Object.entries(GLOBAL_LABELS)) {
    if (!g[key]) continue;
    html +=
      `<tr title="${esc(help)}"><td>${label}${unit ? ` <span class="unit">(${unit})</span>` : ''}</td>` +
      `<td>${est(g[key])}</td><td>${unit === 'W' ? pct(g[key].E) : ''}</td></tr>`;
  }
  html += `</tbody></table>
    <p class="muted small">Energy balance: potential × cosine = ${fmt(lhs)} W;
      absorbed + losses = ${fmt(rhs)} W (difference ${lhs ? ((100 * (rhs - lhs)) / lhs).toFixed(3) : 0} %).</p>`;

  const sides = receiverSides(r);
  if (r.receivers.length) {
    html +=
      '<h3>Receivers</h3><table class="data"><thead><tr><th>Receiver</th><th>Side</th><th>Area (m²)</th>';
    for (const label of Object.values(SIDE_LABELS)) html += `<th>${label}</th>`;
    html += '</tr></thead><tbody>';
    for (const { receiver, side } of sides) {
      html += `<tr><td>${esc(receiver.name)}</td><td>${side}</td><td>${fmt(receiver.area)}</td>`;
      for (const key of Object.keys(SIDE_LABELS)) html += `<td>${est(receiver[side][key])}</td>`;
      html += '</tr>';
    }
    html += '</tbody></table>';
  }

  // Flux maps before the (long) primaries table, filled by renderMapCards().
  if (r.maps.length) html += '<div id="res-maps"></div>';

  if (r.primaries.length) html += '<div id="res-primaries"></div>';

  container.innerHTML = html;
  if (r.primaries.length) renderPrimaries(container.querySelector('#res-primaries'), r);
  container.querySelector('#res-sun').onchange = (e) => onSelectSun(Number(e.target.value));
  container.querySelector('#res-dl').onclick = onDownload;
  container.querySelector('#res-prov').onclick = onProvenance;
  container.querySelector('#res-csv').onclick = () => {
    download(csvHeader(csv(resultRows(r))), `solstice-${sunSlug(r.sun)}.csv`, 'text/csv');
  };
}

/**
 * The flux maps of a result in `container`, one card each: the plant framed
 * on the receiver (`thumbnails(maps, side)`, data URLs, null without a 3D
 * view), the map itself in 2D on the common colour scale `range` (the 3D
 * view's, in `palette`), and its totals for `field`, flux densities in
 * `unit` (units.js). `fields` lists the
 * cell arrays to choose from; `onField(field)`, `onFocus(map)` (show it in
 * the 3D view) and `onOpen(map)` (open the reader) are called back.
 */
export function renderMapCards(
  container,
  result,
  { field, fields, range, palette, unit, thumbnails = () => null, onField, onFocus, onOpen },
) {
  if (!container) return;
  const u = fluxUnit(unit);
  const flux = (x) => fmt(x * u.scale);
  const maps = result.maps.filter((m) => m.cellData.some((c) => c.name === field));
  const options = fields
    .map(
      (f) =>
        `<option value="${esc(f)}" ${f === field ? 'selected' : ''}>${esc(f.replaceAll('_', ' '))}</option>`,
    )
    .join('');
  let html = `<h3>Flux maps (${result.maps.length})</h3>
    <div class="maps-head">
      <label>Quantity <select class="maps-field">${options}</select></label>
      ${
        range
          ? `<span class="maps-scale"><span>${flux(range[0])}</span><span class="bar" style="background: ${colormapCss(16, palette)}"></span><span>${flux(range[1])} ${u.label}</span></span>`
          : ''
      }
    </div>
    <div class="map-cards">`;
  maps.forEach((map, i) => {
    const s = mapStats(map, field, { realisations: result.counts?.realisations });
    html += `<figure class="map-card" data-map="${i}">
      <div class="map-images">
        <button class="map-scene" title="Show ${esc(map.title)} in the 3D view"><img alt="${esc(map.title)} in the plant"></button>
        <button class="map-open" title="Read ${esc(map.title)}: values under the pointer, palette, range"><canvas class="map-2d"></canvas></button>
      </div>
      <figcaption><strong>${esc(map.title)}</strong>
        <span class="muted">${s.triangles.toLocaleString('en-US')} triangles · ${fmt(s.area)} m²</span>
        <span${s.powerError !== null && !s.powerErrorExact ? ' title="Approximate: a path may cross a curved receiver twice (OPEN_QUESTIONS Q10)"' : ''}>Power ${fmt(s.power)}${s.powerError !== null ? ` <span class="se">± ${s.powerErrorExact ? '' : '≈ '}${fmt(s.powerError)}</span>` : ''} W</span>
        <span>Flux density: mean ${flux(s.mean)} · min ${flux(s.min)} · max ${flux(s.max)} ${u.label}</span>
      </figcaption>
    </figure>`;
  });
  html += '</div>';
  if (!maps.length) html += '<p class="muted small">No map has this quantity.</p>';
  container.innerHTML = html;
  container.querySelector('.maps-field').onchange = (e) => onField(e.target.value);
  const images = (maps.length && thumbnails(maps, fieldSide(field))) || [];
  maps.forEach((map, i) => {
    const card = container.querySelector(`.map-card[data-map="${i}"]`);
    const src = images[i];
    const scene = card.querySelector('.map-scene');
    if (src) scene.querySelector('img').src = src;
    else scene.hidden = true;
    scene.onclick = () => onFocus(map);
    card.querySelector('.map-open').onclick = () => onOpen(map);
    const image = rasterizeMap(map, field, { size: 200, range, palette, maxAspect: 4 });
    const canvas = card.querySelector('.map-2d');
    canvas.width = image.width;
    canvas.height = image.height;
    canvas
      .getContext('2d')
      .putImageData(new ImageData(image.rgba, image.width, image.height), 0, 0);
  });
}
