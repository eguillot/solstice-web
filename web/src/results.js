// HTML rendering of parsed simulation results.

const GLOBAL_LABELS = {
  potentialFlux: ['Flux potentiel', 'W', 'Flux maximal interceptable par les primaires orientées et planes'],
  absorbedFlux: ['Flux absorbé', 'W', 'Part du flux absorbée par l’ensemble des récepteurs'],
  cosFactor: ['Facteur cosinus', '', 'Cosinus moyen entre le soleil et la normale des primaires'],
  shadowLoss: ['Pertes par ombrage', 'W', 'Flux potentiel intercepté avant d’atteindre une primaire'],
  missingLoss: ['Pertes par débordement', 'W', 'Flux atteignant une primaire mais non absorbé par un récepteur'],
  materialsLoss: ['Pertes matériaux', 'W', 'Flux absorbé par les géométries non réceptrices'],
  atmosphericLoss: ['Pertes atmosphériques', 'W', 'Extinction par l’atmosphère le long des chemins'],
};

const SIDE_LABELS = {
  incomingFlux: 'Flux incident',
  absorbedFlux: 'Flux absorbé',
  efficiency: 'Efficacité',
  inMatLoss: 'Pertes matériaux (inc.)',
  inAtmLoss: 'Pertes atm. (inc.)',
  absMatLoss: 'Pertes matériaux (abs.)',
  absAtmLoss: 'Pertes atm. (abs.)',
};

const fmt = (x) => {
  if (!Number.isFinite(x)) return '—';
  const a = Math.abs(x);
  if (a !== 0 && (a >= 1e6 || a < 1e-3)) return x.toExponential(4);
  return x.toLocaleString('fr-FR', { maximumSignificantDigits: 6 });
};
const est = ({ E, SE }) => `${fmt(E)} <span class="se">± ${fmt(SE)}</span>`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function csv(rows) {
  return rows.map((r) => r.map((v) => (typeof v === 'string' && /[",;\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\n');
}

export function renderResults(container, simulation, index, { onSelectSun, onDownload, download }) {
  const r = simulation.results[index];
  if (!r) {
    container.innerHTML = '<p class="muted">Aucun résultat.</p>';
    return;
  }
  const g = r.global;
  const potential = g.potentialFlux?.E ?? 0;
  const pct = (x) => (potential > 0 ? `${((100 * x) / potential).toFixed(2)} %` : '');

  const sunOptions = simulation.results.map((s, i) => `<option value="${i}" ${i === index ? 'selected' : ''}>`
    + `${s.sun.azimuth}°, ${s.sun.elevation}°</option>`).join('');

  // Energy balance: potential * cos = absorbed + losses (see solstice-output(5)).
  const lhs = potential * (g.cosFactor?.E ?? 0);
  const rhs = ['absorbedFlux', 'shadowLoss', 'missingLoss', 'materialsLoss', 'atmosphericLoss']
    .reduce((acc, k) => acc + (g[k]?.E ?? 0), 0);

  let html = `
    <div class="results-head">
      <label>Direction du soleil <select id="res-sun">${sunOptions}</select></label>
      <span class="muted">vecteur (${r.sun.vector.map((v) => v.toFixed(4)).join(', ')}) ·
        ${r.counts.realisations.toLocaleString('fr-FR')} réalisations ·
        ${r.counts.failed} échec(s)</span>
      <span class="spacer"></span>
      <button id="res-dl">Sortie brute</button>
      <button id="res-csv">CSV</button>
    </div>
    <h3>Résultats globaux</h3>
    <table class="data"><thead><tr><th>Grandeur</th><th>Estimation ± écart-type</th><th>% du potentiel</th></tr></thead><tbody>`;
  for (const [key, [label, unit, help]] of Object.entries(GLOBAL_LABELS)) {
    if (!g[key]) continue;
    html += `<tr title="${esc(help)}"><td>${label}${unit ? ` <span class="unit">(${unit})</span>` : ''}</td>`
      + `<td>${est(g[key])}</td><td>${unit === 'W' ? pct(g[key].E) : ''}</td></tr>`;
  }
  html += `</tbody></table>
    <p class="muted small">Bilan : potentiel × cosinus = ${fmt(lhs)} W ;
      absorbé + pertes = ${fmt(rhs)} W (écart ${lhs ? ((100 * (rhs - lhs)) / lhs).toFixed(3) : 0} %).</p>`;

  if (r.receivers.length) {
    html += '<h3>Récepteurs</h3><table class="data"><thead><tr><th>Récepteur</th><th>Face</th><th>Surface (m²)</th>';
    for (const label of Object.values(SIDE_LABELS)) html += `<th>${label}</th>`;
    html += '</tr></thead><tbody>';
    for (const rcv of r.receivers) {
      for (const [sideName, side] of [['avant', rcv.front], ['arrière', rcv.back]]) {
        if (!side.valid) continue;
        html += `<tr><td>${esc(rcv.name)}</td><td>${sideName}</td><td>${fmt(rcv.area)}</td>`;
        for (const key of Object.keys(SIDE_LABELS)) html += `<td>${est(side[key])}</td>`;
        html += '</tr>';
      }
    }
    html += '</tbody></table>';
  }

  if (r.primaries.length) {
    html += `<h3>Primaires (${r.primaries.length})</h3><table class="data"><thead><tr>
      <th>Primaire</th><th>Surface (m²)</th><th>Échantillons</th><th>Facteur cosinus</th><th>Pertes par ombrage (W)</th>`;
    for (const rcv of r.receivers) html += `<th>→ ${esc(rcv.name)} absorbé (W)</th>`;
    html += '</tr></thead><tbody>';
    const byPair = new Map(r.receiverXprimary.map((x) => [`${x.receiverId}:${x.primaryId}`, x]));
    const primaries = [...r.primaries].sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
    for (const p of primaries) {
      html += `<tr><td>${esc(p.name)}</td><td>${fmt(p.area)}</td><td>${p.samples.toLocaleString('fr-FR')}</td>`
        + `<td>${est(p.cosFactor)}</td><td>${est(p.shadowLoss)}</td>`;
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
    html += `<h3>Cartes de flux</h3><p class="muted small">${r.maps.map((m) => `${esc(m.title)} : ${m.polygons.length} triangles, `
      + `${m.cellData.map((c) => esc(c.name)).join(', ')}`).join('<br>')}. Affichées dans la vue 3D.</p>`;
  }

  container.innerHTML = html;
  container.querySelector('#res-sun').onchange = (e) => onSelectSun(Number(e.target.value));
  container.querySelector('#res-dl').onclick = onDownload;
  container.querySelector('#res-csv').onclick = () => {
    const rows = [['section', 'name', 'side', 'quantity', 'E', 'SE']];
    for (const [k, v] of Object.entries(g)) rows.push(['global', '', '', k, v.E, v.SE]);
    for (const rcv of r.receivers) {
      for (const [sideName, side] of [['front', rcv.front], ['back', rcv.back]]) {
        if (!side.valid) continue;
        for (const [k, v] of Object.entries(side)) if (v && typeof v === 'object') rows.push(['receiver', rcv.name, sideName, k, v.E, v.SE]);
      }
    }
    for (const p of r.primaries) {
      rows.push(['primary', p.name, '', 'area', p.area, 0]);
      rows.push(['primary', p.name, '', 'samples', p.samples, 0]);
      rows.push(['primary', p.name, '', 'cosFactor', p.cosFactor.E, p.cosFactor.SE]);
      rows.push(['primary', p.name, '', 'shadowLoss', p.shadowLoss.E, p.shadowLoss.SE]);
    }
    download(csv(rows), `solstice-${r.sun.azimuth}-${r.sun.elevation}.csv`, 'text/csv');
  };
}
