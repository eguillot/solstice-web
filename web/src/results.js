// HTML rendering of parsed simulation results.
import { sunLabel, sunSlug } from './parsers.js';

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

  if (r.receivers.length) {
    html +=
      '<h3>Receivers</h3><table class="data"><thead><tr><th>Receiver</th><th>Side</th><th>Area (m²)</th>';
    for (const label of Object.values(SIDE_LABELS)) html += `<th>${label}</th>`;
    html += '</tr></thead><tbody>';
    for (const rcv of r.receivers) {
      for (const [sideName, side] of [
        ['front', rcv.front],
        ['back', rcv.back],
      ]) {
        if (!side.valid) continue;
        html += `<tr><td>${esc(rcv.name)}</td><td>${sideName}</td><td>${fmt(rcv.area)}</td>`;
        for (const key of Object.keys(SIDE_LABELS)) html += `<td>${est(side[key])}</td>`;
        html += '</tr>';
      }
    }
    html += '</tbody></table>';
  }

  if (r.primaries.length) {
    html += `<h3>Primaries (${r.primaries.length})</h3><table class="data"><thead><tr>
      <th>Primary</th><th>Area (m²)</th><th>Samples</th><th>Cosine factor</th><th>Shadow loss (W)</th>`;
    for (const rcv of r.receivers) html += `<th>→ ${esc(rcv.name)} absorbed (W)</th>`;
    html += '</tr></thead><tbody>';
    const byPair = new Map(r.receiverXprimary.map((x) => [`${x.receiverId}:${x.primaryId}`, x]));
    const primaries = [...r.primaries].sort((a, b) =>
      a.name.localeCompare(b.name, 'en', { numeric: true }),
    );
    for (const p of primaries) {
      html +=
        `<tr><td>${esc(p.name)}</td><td>${fmt(p.area)}</td><td>${p.samples.toLocaleString('en-US')}</td>` +
        `<td>${est(p.cosFactor)}</td><td>${est(p.shadowLoss)}</td>`;
      for (const rcv of r.receivers) {
        const x = byPair.get(`${rcv.id}:${p.id}`);
        const v = x ? (rcv.front.valid ? x.front : x.back).absorbedFlux : null;
        html += `<td>${v ? est(v) : '—'}</td>`;
      }
      html += '</tr>';
    }
    html += '</tbody></table>';
  }

  if (r.maps.length) {
    html += `<h3>Flux maps</h3><p class="muted small">${r.maps
      .map(
        (m) =>
          `${esc(m.title)}: ${m.polygons.length} triangles, ` +
          `${m.cellData.map((c) => esc(c.name)).join(', ')}`,
      )
      .join('<br>')}. Displayed in the 3D view.</p>`;
  }

  container.innerHTML = html;
  container.querySelector('#res-sun').onchange = (e) => onSelectSun(Number(e.target.value));
  container.querySelector('#res-dl').onclick = onDownload;
  container.querySelector('#res-prov').onclick = onProvenance;
  container.querySelector('#res-csv').onclick = () => {
    const rows = [['section', 'name', 'side', 'quantity', 'E', 'SE']];
    for (const [k, v] of Object.entries(g)) rows.push(['global', '', '', k, v.E, v.SE]);
    for (const rcv of r.receivers) {
      for (const [sideName, side] of [
        ['front', rcv.front],
        ['back', rcv.back],
      ]) {
        if (!side.valid) continue;
        for (const [k, v] of Object.entries(side))
          if (v && typeof v === 'object') rows.push(['receiver', rcv.name, sideName, k, v.E, v.SE]);
      }
    }
    for (const p of r.primaries) {
      rows.push(['primary', p.name, '', 'area', p.area, 0]);
      rows.push(['primary', p.name, '', 'samples', p.samples, 0]);
      rows.push(['primary', p.name, '', 'cosFactor', p.cosFactor.E, p.cosFactor.SE]);
      rows.push(['primary', p.name, '', 'shadowLoss', p.shadowLoss.E, p.shadowLoss.SE]);
    }
    download(csvHeader(csv(rows)), `solstice-${sunSlug(r.sun)}.csv`, 'text/csv');
  };
}
