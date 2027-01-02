// End-to-end smoke test: serve the production build with `vite preview`,
// open it in headless Chromium and run every example (geometry, Monte Carlo
// simulation, radiative paths, flux map), the flux map CSV and PNG export,
// the no-map hint, a share link opened in a fresh context and on a static
// host (service worker reload), one image rendering, and sun positions from a
// location and times.
//
//   npm run build && npm run test:e2e
//
// Set CHROMIUM_PATH to use a preinstalled Chromium instead of the one
// downloaded by `npx playwright install chromium`.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const STATUS = '#status';
const server = await preview({ preview: { port: 0, open: false }, logLevel: 'warn' });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
const errors = [];

/** Plain static file server, without the COOP/COEP headers of vite preview. */
async function serveStatic(root) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };
  Object.assign(types, {
    '.wasm': 'application/wasm',
    '.css': 'text/css',
    '.svg': 'image/svg+xml',
  });
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    const file = join(root, path.endsWith('/') ? `${path}index.html` : path);
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, url: `http://localhost:${server.address().port}/` };
}

async function waitStatus(page, pattern, timeout = 120000) {
  await page.waitForFunction(
    ([sel, src]) => new RegExp(src).test(document.querySelector(sel).textContent),
    [STATUS, pattern.source],
    { timeout },
  );
  const text = await page.textContent(STATUS);
  assert.doesNotMatch(text, /Error/, text);
  return text;
}

/**
 * Open an example, agreeing to replace an edited project; returns whether
 * the app asked. The status is cleared: wait for the example's own.
 */
async function chooseExample(page, id, { accept = true } = {}) {
  let asked = false;
  const answer = (dialog) => {
    asked = true;
    return accept ? dialog.accept() : dialog.dismiss();
  };
  await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
  page.on('dialog', answer);
  await page.selectOption('#example-select', id);
  // Until either comes, however slow the machine: without a listener,
  // Playwright answers no.
  await Promise.race([
    page.waitForEvent('dialog', { timeout: 120000 }),
    waitStatus(page, /Geometry loaded/),
  ]);
  page.off('dialog', answer);
  return asked;
}

/** The error shown over the page: its text, once closed. */
async function closeError(page) {
  await page.waitForSelector('#error[open]');
  const text = await page.textContent('#error-text');
  await page.click('#error .primary');
  assert.equal(await page.locator('#error').isVisible(), false);
  return text;
}

/** A run option of the project saved in the browser, once saves are done. */
function savedOption(page, name) {
  return page.evaluate(async (key) => {
    const { store } = window.solsticeWeb;
    await store.flush();
    return (await store.load()).options[key];
  }, name);
}

/** Share of a map's power in the triangles centred within `radius` of the origin. */
function shareNearOrigin({ points, polygons, cellData }, radius) {
  let near = 0;
  let total = 0;
  polygons.forEach((ids, cell) => {
    const [a, b, c] = ids.map((i) => [points[3 * i], points[3 * i + 1], points[3 * i + 2]]);
    const u = b.map((x, k) => x - a[k]);
    const v = c.map((x, k) => x - a[k]);
    const area =
      Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) /
      2;
    // Two components per cell: the estimate and its standard error.
    const power = cellData[0].values[2 * cell] * area;
    total += power;
    if (Math.hypot(...a.map((x, k) => (x + b[k] + c[k]) / 3)) < radius) near += power;
  });
  return near / total;
}

/** Change run options of the saved project behind the app's back. */
function tamperSavedOptions(page, options) {
  return page.evaluate(async (patch) => {
    const { store } = window.solsticeWeb;
    await store.flush();
    const record = await store.load();
    await store.save({ ...record, options: { ...record.options, ...patch } });
  }, options);
}

try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  // Playwright catches the file chooser some time after the first listener is
  // added, not at once: one from the start, for the Import step.
  page.on('filechooser', () => {});
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.goto(url);
  assert.equal(
    await page.evaluate(() => crossOriginIsolated),
    true,
    'page is not cross-origin isolated',
  );
  await waitStatus(page, /Geometry loaded|Error/);

  for (const id of [
    'tower-plant',
    'heliostat-field',
    'microsolr',
    'linear-fresnel',
    'pentagonal-field',
    'nrel-furnace',
    'parabolic-dish',
    'solar-tower',
    'odeillo',
    'themis',
    'psa-sf60',
    'psi-furnace',
    'dlr-like',
    'ps10-like',
    'ps20-like',
    'noor3-like',
    'dunhuang-like',
    'rooftop-troughs',
    'cyi-fresnel',
    'weizmann-beam-down',
    'andasol1-like',
    'ello',
    'beam-down',
  ]) {
    await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
    await chooseExample(page, id);
    await waitStatus(page, /Geometry loaded|Error/);
    // The same form for every title, with the number of mirrors in the scene.
    const { title, mirrors } = await page.evaluate((value) => {
      const { objects } = window.solsticeWeb.viewer;
      const mirrors = objects.filter((o) => o.material === 'mirror');
      // Each half of a linear secondary reflector is drawn in several arcs.
      const perHalf = { ello: 10, 'cyi-fresnel': 15 }[value];
      const arcs = perHalf ? mirrors.filter((o) => o.name.endsWith('.cpc')).length : 0;
      return {
        title: document.querySelector(`#example-select option[value="${value}"]`).textContent,
        mirrors: mirrors.length - arcs + (arcs / perHalf || 0),
      };
    }, id);
    assert.match(
      title,
      /^[A-Z][^:]+: .+, [\d,]+ (heliostats?|modules?|collectors|rows), [\d,]+ mirrors?$/,
    );
    const count = `, ${mirrors.toLocaleString('en')} mirror${mirrors > 1 ? 's' : ''}`;
    assert.ok(title.endsWith(count), `${title}: ${mirrors}`);
    // The largest plants keep their preset: more would not fit in the memory.
    const preset = (await page.inputValue('#realisations')).replace(/\D/g, '');
    if (['noor3-like', 'dunhuang-like'].includes(id)) assert.equal(preset, '20000', id);
    else await page.fill('#realisations', '20000');
    await page.fill('#paths', '20');
    // Input checksums (off by default) for the last run, whose map is saved below.
    if (id === 'beam-down') await page.selectOption('#input-hashes', 'sha256');
    // Its text, on the example of the project.
    await page.click('#btn-example-info');
    assert.equal(await page.inputValue('#info-select'), id);
    // Without a text in about.js, the header of the scene is unfolded instead.
    const info = await page.innerText('#info-card');
    if (info) assert.match(info, /\S[^]*To try\n[^]*Origin\n/, id);
    else await page.waitForFunction(() => document.querySelector('#info-header-text').textContent);
    await page.click('#example-info form button:last-child');
    await page.click('#btn-run');
    const text = await waitStatus(page, /Simulation done|Error/);
    const sim = await page.evaluate(() => window.solsticeWeb.lastSimulation.results[0]);
    assert.equal(sim.counts.realisations, 20000);
    assert.equal(sim.counts.failed, 0);
    assert.ok(sim.global.potentialFlux.E > 0);
    // Absorbed by the receiver (W): known for the dish, π (5² − 0.06²) × 1000,
    // by longer runs of Solstice for the others.
    const known = {
      'parabolic-dish': [78529, 0.005],
      'nrel-furnace': [8700, 0.05],
      'pentagonal-field': [48.7e6, 0.03],
    }[id];
    if (known) {
      const { E } = sim.receivers[0].front.absorbedFlux;
      assert.ok(Math.abs(E / known[0] - 1) < known[1], `${id}: ${E} W`);
    }
    // Every bundled example requests at least one receiver flux map.
    assert.ok(sim.maps.length > 0, `${id}: no flux map`);
    assert.equal(await page.locator('#map-hint').isHidden(), true);
    // Scenes rebuilt from published figures: the power (W) at the receivers and
    // the share of it within 5 cm of the focus, by a native build of the same
    // Solstice, 4 million realisations. A separate tracer gave the same within
    // 1 % for these plants with fewer mirrors (3 % for dlr-like).
    const expected = {
      'psa-sf60': { power: 83010, share: 0.485 },
      'psi-furnace': { power: 39980, share: 0.638 },
      'dlr-like': { power: 23530, share: 0.846 },
      'ps10-like': { power: 55.05e6 },
      'ps20-like': { power: 113.3e6 },
      'noor3-like': { power: 836.5e6 },
      'dunhuang-like': { power: 865.2e6 },
      'rooftop-troughs': { power: 7490, absorbed: true },
      'cyi-fresnel': { power: 93630, absorbed: true },
      'weizmann-beam-down': { power: 451800 },
      'andasol1-like': { power: 332.2e6, absorbed: true },
      ello: { power: 91.6e6, absorbed: true },
    }[id];
    if (expected) {
      // Through the transparent target, or absorbed by all the tubes.
      const power = expected.absorbed
        ? sim.receivers.reduce((sum, { front }) => sum + front.absorbedFlux.E, 0)
        : sim.receivers[0].front.incomingFlux.E;
      const share = shareNearOrigin(sim.maps[0], 0.05);
      console.log(`${id}: ${power.toFixed(0)} W, ${share.toFixed(3)} within 5 cm`);
      const close = (a, b, tolerance) => Math.abs(a / b - 1) < tolerance;
      assert.ok(close(power, expected.power, 0.05), `${id}: ${power} W`);
      if (expected.share) assert.ok(close(share, expected.share, 0.08), `${id}: share ${share}`);
    }
    console.log(`ok ${id}: ${text}`);
  }

  // The information window: another example, its header, opened from there.
  await page.click('#btn-example-info');
  await page.selectOption('#info-select', 'themis');
  await page.click('#info-header summary');
  await page.waitForFunction(() =>
    document.querySelector('#info-header-text').textContent.includes('Sources\n- Places of the'),
  );
  assert.equal(await page.evaluate(() => window.solsticeWeb.project.scene), 'beam_down.yaml');
  await page.keyboard.press('Escape');

  // Primaries: a column for each side of a receiver, named (AUD-26), with the
  // flux chosen above the table.
  await page.click('#result-tabs button[data-tab=results]');
  const toReceivers = () =>
    page.evaluate(() => {
      const table = document.querySelector('#res-primaries table');
      const names = [...table.querySelectorAll('th')].map((th) => th.textContent);
      const first = [...table.querySelectorAll('tbody tr:first-child td')].map((td) =>
        parseFloat(td.textContent.replaceAll(',', '')),
      );
      return names.map((name, i) => [name, first[i] > 0]).filter(([name]) => name.startsWith('→'));
    });
  const SIDES_LIT = [
    ['receptor (front)', true, true],
    ['secondary.hyperbol (front)', false, true], // a mirror: it absorbs nothing
    ['secondary.hyperbol (back)', false, false],
  ];
  assert.deepEqual(
    await toReceivers(),
    SIDES_LIT.map(([side, absorbed]) => [`→ tower.${side} absorbed (W)`, absorbed]),
  );
  await page.selectOption('.primaries-flux', 'incomingFlux');
  assert.deepEqual(
    await toReceivers(),
    SIDES_LIT.map(([side, , incoming]) => [`→ tower.${side} incoming (W)`, incoming]),
  );
  assert.equal(await page.evaluate(() => document.activeElement.className), 'primaries-flux');

  // Flux maps in the Results tab, before the primaries: one card per map
  // with the plant framed on the receiver (JPEG) and the 2D map; a click on
  // the scene shows the receiver in the 3D view.
  const cards = await page.evaluate(() =>
    [...document.querySelectorAll('#res-maps .map-card')].map((c) => ({
      scene: c.querySelector('.map-scene img').src.slice(0, 23),
      width: c.querySelector('.map-2d').width,
      text: c.querySelector('figcaption').innerText,
    })),
  );
  assert.equal(cards.length, 1);
  assert.equal(cards[0].scene, 'data:image/jpeg;base64,');
  assert.ok(cards[0].width > 0);
  assert.match(
    cards[0].text,
    /^tower\.receptor\n5,000 triangles · 25 m²\nPower [\d.,]+ ± [\d.,]+ W\nFlux density: mean .+ · min .+ · max .+ W\/m²$/,
  );
  assert.equal(
    await page.evaluate(() => {
      const maps = document.querySelector('#res-maps');
      const primaries = [...document.querySelectorAll('#results h3')].find((h) =>
        h.textContent.startsWith('Primaries'),
      );
      return (
        !primaries || !!(maps.compareDocumentPosition(primaries) & Node.DOCUMENT_POSITION_FOLLOWING)
      );
    }),
    true,
  );
  // The flux map reader: opened from the card's 2D map, value under the
  // pointer, palette shared with the 3D view, closed with Escape.
  await page.click('#res-maps .map-open');
  const reader = page.locator('dialog.map-reader');
  await reader.waitFor({ state: 'visible' });
  const picked = (sel) => reader.locator(sel).evaluate((s) => s.selectedOptions[0].text);
  assert.equal(await picked('.reader-map'), 'tower.receptor');
  assert.equal(await picked('.reader-field'), 'Front faces Absorbed flux');
  assert.match(
    await reader.locator('.reader-note').innerText(),
    /^Planar receiver seen from its front side/,
  );
  const pad = await reader.locator('.reader-canvas').boundingBox();
  await page.mouse.move(pad.x + pad.width / 2, pad.y + pad.height / 2);
  const readout = await reader.locator('.reader-readout').innerText();
  assert.match(readout, /^[\d.,e+-]+( ± [\d.,e+-]+)? W\/m² · triangle \d+ · at \(.+\) m/);
  // Not live on every move: a screen reader hears the value on a click.
  assert.equal(await reader.locator('.reader-announce').textContent(), '');
  await page.mouse.click(pad.x + pad.width / 2, pad.y + pad.height / 2);
  assert.equal(await reader.locator('.reader-announce').textContent(), readout);
  await reader.locator('.reader-palette').selectOption('viridis');
  assert.equal(await page.evaluate(() => localStorage.getItem('solstice-web-palette')), 'viridis');
  await reader.locator('.reader-range').selectOption('map');
  // Turned a quarter turn: another point under the same pixel; zoomed with
  // the wheel; reset.
  const left = [pad.x + pad.width * 0.3, pad.y + pad.height / 2];
  const readAt = async ([x, y]) => {
    await page.mouse.move(x, y);
    return reader.locator('.reader-readout').innerText();
  };
  const before = await readAt(left);
  await reader.locator('.reader-rotate').click();
  assert.notEqual(await readAt(left), before);
  await page.mouse.wheel(0, -400);
  await page.waitForFunction(() =>
    /zoom ×/.test(document.querySelector('.reader-note').textContent),
  );
  await reader.locator('.reader-fit').click();
  assert.equal(await readAt(left), before);
  assert.doesNotMatch(await reader.locator('.reader-note').innerText(), /zoom/);
  // Region of interest: a rectangle over the whole view holds the map's
  // power; over the left half, less; turned into an ellipse; cleared.
  await reader.locator('.reader-tool').selectOption('rectangle');
  const drag = async ([x0, y0], [x1, y1]) => {
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x1, y1, { steps: 5 });
    // While dragging, the size only; the totals once released.
    assert.match(await reader.locator('.reader-roi').innerText(), /release to measure/);
    await page.mouse.up();
    await page.waitForFunction(
      () => !/release/.test(document.querySelector('.reader-roi').textContent),
    );
    return reader.locator('.reader-roi').innerText();
  };
  const powerIn = (text) => text.match(/power ([\d.,e+-]+)/)[1];
  const all = await drag([pad.x + 2, pad.y + 2], [pad.x + pad.width - 2, pad.y + pad.height - 2]);
  assert.match(
    all,
    /^Rectangle .+ m²[^·]* · power [\d.,e+-]+( ± ≈? ?[\d.,e+-]+)? W · flux density/,
  );
  assert.equal(powerIn(all), powerIn(await reader.locator('.reader-stats').innerText()));
  const half = await drag([pad.x + 2, pad.y + 2], [pad.x + pad.width / 2, pad.y + pad.height - 2]);
  assert.ok(Number(powerIn(half).replaceAll(',', '')) < Number(powerIn(all).replaceAll(',', '')));
  assert.match(half, /cut by the edge/);
  // This map as a PNG, its region drawn and measured, rulers in metres.
  const [readerPng] = await Promise.all([
    page.waitForEvent('download'),
    reader.locator('.reader-png').click(),
  ]);
  assert.match(
    readerPng.suggestedFilename(),
    /^fluxmap-Front_faces_Absorbed_flux-tower\.receptor-.*\.png$/,
  );
  const readerPngBytes = await readFile(await readerPng.path());
  assert.equal(readerPngBytes.subarray(1, 4).toString(), 'PNG');
  if (process.env.SAVE_READER_PNG) await writeFile(process.env.SAVE_READER_PNG, readerPngBytes);
  await reader.locator('.reader-tool').selectOption('ellipse');
  assert.match(await reader.locator('.reader-roi').innerText(), /^Ellipse /);
  await reader.locator('.reader-roi-clear').click();
  assert.equal(await reader.locator('.reader-roi').innerText(), '');
  await reader.locator('.reader-tool').selectOption('pan');
  console.log(`ok flux map region: ${half}`);
  // Axes marker: the scene's, or the frame of the receiver's shape, its
  // entity and each parent, read from the scene file.
  assert.deepEqual(
    await reader.locator('.reader-axes').evaluate((s) => [...s.options].map((o) => o.text)),
    [
      'Scene (X, Y, Z)',
      'receptor: its plane (x, y, z)',
      'receptor (x, y, z)',
      'tower (x, y, z)',
      'Off',
    ],
  );
  await reader.locator('.reader-axes').selectOption({ label: 'tower (x, y, z)' });
  await page.keyboard.press('Escape');
  await reader.waitFor({ state: 'hidden' });
  await page.evaluate(() => localStorage.removeItem('solstice-web-palette'));
  console.log(`ok flux map reader: ${readout}`);

  // Flux densities in suns (1 sun = 1000 W/m²), a general option: the
  // legend, the cards and the reader follow; remembered.
  await page.selectOption('#flux-unit', 'suns');
  assert.match(await page.locator('#legend-max').innerText(), / suns$/);
  assert.match(await page.locator('#res-maps figcaption').first().innerText(), /max [\d.,]+ suns$/);
  await page.click('#res-maps .map-open');
  await page.mouse.move(pad.x + pad.width / 2, pad.y + pad.height / 2);
  const inSuns = await reader.locator('.reader-readout').innerText();
  assert.match(inSuns, / suns · /);
  const value = (text) => Number(text.split(' ')[0].replaceAll(',', ''));
  assert.ok(Math.abs(value(inSuns) * 1000 - value(readout)) < 0.01 * value(readout) + 1e-6);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => localStorage.getItem('solstice-web-flux-unit')), 'suns');
  await page.selectOption('#flux-unit', 'W/m2');
  await page.evaluate(() => localStorage.removeItem('solstice-web-flux-unit'));
  console.log(`ok flux unit: ${inSuns}`);

  await page.click('#res-maps .map-scene');
  assert.equal(await page.locator('#viewer').isVisible(), true);
  console.log(`ok flux map cards: ${cards[0].text.replaceAll('\n', ' · ')}`);

  // Save the beam-down flux map (5000 triangles) as CSV and PNG.
  const saved = async (button) => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.click(button)]);
    const path = await download.path();
    return { name: download.suggestedFilename(), bytes: await readFile(path) };
  };
  // Provenance (AUD-03): "# " header lines (build, date, threads, every
  // command line of the run), then the CSV.
  const csv = await saved('#btn-map-csv');
  const lines = csv.bytes.toString().trimEnd().split('\n');
  const header = lines.filter((l) => l.startsWith('# '));
  const rows = lines.slice(header.length);
  assert.match(header[0], /^# solstice-web: \d+\.\d+\.\d+/);
  assert.ok(
    header.some((l) => /^# solstice-web commit: [0-9a-f]{40}/.test(l)),
    header.join('\n'),
  );
  assert.ok(header.some((l) => /^# Solstice: \d+\.\d+\.\d+ \(commit [0-9a-f]{40}\)$/.test(l)));
  assert.ok(header.some((l) => /^# threads: \d+$/.test(l)));
  assert.ok(
    header.some((l) => /^# command: solstice -t \d+ -n 20000 .*-o simulation\.txt/.test(l)),
  );
  // Bundled files are not imported: their date is unknown.
  const inputs = header.filter((l) => l.startsWith('# input: '));
  assert.deepEqual(
    inputs.map((l) => l.replace(/[0-9a-f]{64}/, 'H')),
    [
      '# input: H  beam_down.yaml  modified unknown',
      '# input: H  beam_down_receiver.yaml  modified unknown',
    ],
  );
  assert.ok(inputs.every((l) => /^# input: [0-9a-f]{64} {2}/.test(l)));
  assert.match(rows[0], /^receiver,triangle,x,y,z,area_m2,estimate_W_m2,std_error_W_m2$/);
  assert.equal(rows.length, 5001);
  const png = await saved('#btn-map-png');
  assert.match(png.name, /^fluxmap-Front_faces_Absorbed_flux-.*\.png$/);
  assert.equal(png.bytes.subarray(1, 4).toString(), 'PNG');
  // iTXt chunks: keyword, \0, uncompressed, no language, UTF-8 text.
  const pngText = png.bytes.toString('utf8');
  assert.match(pngText, /iTXtSoftware\0{5}solstice-web \d+\.\d+\.\d+\S* .* · Solstice/);
  assert.match(pngText, /iTXtComment\0{5}solstice-web: [^]*command: solstice -t \d+ -n 20000 /);
  assert.match(pngText, /\ninput: [0-9a-f]{64} {2}beam_down\.yaml {2}modified unknown/);
  // The raw output stays byte for byte Solstice's; its provenance is a sidecar.
  await page.click('[data-tab=results]');
  const provenance = await saved('#res-prov');
  assert.equal(provenance.name, 'simulation-provenance.txt');
  assert.match(
    provenance.bytes.toString(),
    /^solstice-web: [^]*\ncommand: solstice -t \d+ -n 20000 /,
  );
  // The CSV: the same sides, primary by primary, after the run's header.
  const table = (await saved('#res-csv')).bytes.toString().split('\n');
  const estimates = table.filter((line) => !line.startsWith('#'));
  assert.equal(estimates[0], 'section,name,side,quantity,E,SE,primary');
  const countRows = (start) => estimates.filter((line) => line.startsWith(start)).length;
  assert.ok(countRows('receiver_x_primary,tower.secondary.hyperbol,front,incomingFlux,') > 0);
  assert.equal(
    countRows('receiver_x_primary,tower.secondary.hyperbol,back,incomingFlux,'),
    countRows('receiver_x_primary,tower.secondary.hyperbol,front,incomingFlux,'),
  );
  assert.equal(countRows('receiver_x_primary,tower.receptor,back,'), 0);
  const raw = await saved('#res-dl');
  assert.doesNotMatch(raw.bytes.toString().split('\n')[0], /solstice-web/);
  await page.click('[data-tab=view]');
  // A wide top bar shows the version and commit of this build, a narrower one
  // the version only.
  const size = page.viewportSize();
  await page.setViewportSize({ width: 1800, height: size.height });
  assert.match(
    await page.innerText('#version'),
    /^solstice-web \d+\.\d+\.\d+\S* \([0-9a-f]{7}\) · Solstice \d+\.\d+\.\d+$/,
  );
  await page.setViewportSize(size);
  // The rest is in the About window.
  await page.click('#version');
  const about = await page.innerText('#about-entries');
  for (const line of [/solstice-web commit\s+[0-9a-f]{40}/, /solstice-gui[^\n]*\s+\d+\.\d+\.\d+/])
    assert.match(about, line);
  await page.keyboard.press('Escape');
  await page.locator('#about').waitFor({ state: 'hidden', timeout: 5000 });
  if (process.env.SAVE_MAP_PNG) await writeFile(process.env.SAVE_MAP_PNG, png.bytes);
  console.log(`ok flux map export: ${csv.name}, ${png.name} (${png.bytes.length} bytes)`);

  // Layout switch: one area at a time, the 3D view takes the whole width;
  // remembered across reloads.
  const viewerWidth = () => page.locator('#viewer canvas').evaluate((c) => c.clientWidth);
  const bothWidth = await viewerWidth();
  await page.click('.layout-switch button[data-focus="run"]');
  assert.equal(await page.locator('#editor').isVisible(), false);
  await page.waitForFunction(
    (w) => document.querySelector('#viewer canvas').clientWidth > w * 1.3,
    bothWidth,
  );
  await page.click('.layout-switch button[data-focus="editor"]');
  assert.equal(await page.locator('#editor').isVisible(), true);
  assert.equal(await page.locator('#viewer').isVisible(), false);
  assert.equal(await page.evaluate(() => localStorage.getItem('solstice-web-layout')), 'editor');
  // The status line belongs to the page: seen in every layout.
  for (const focus of ['scene', 'run', 'both', 'editor']) {
    await page.click(`.layout-switch button[data-focus="${focus}"]`);
    await page.evaluate(() => window.solsticeWeb.status('Said.'));
    assert.deepEqual(
      await page.evaluate((sel) => {
        const { left, top, bottom, height } = document.querySelector(sel).getBoundingClientRect();
        const seen = document.elementFromPoint(left + 4, top + height / 2);
        return { seen: seen?.id, inside: bottom <= innerHeight };
      }, STATUS),
      { seen: 'status', inside: true },
      focus,
    );
  }
  await page.evaluate(() => window.solsticeWeb.status('Error: test', 'error'));
  assert.equal(await closeError(page), 'test');
  await page.click('.layout-switch button[data-focus="both"]');
  assert.equal(await page.locator('#viewer').isVisible(), true);
  await page.waitForFunction(
    (w) => Math.abs(document.querySelector('#viewer canvas').clientWidth - w) < 2,
    bothWidth,
  );
  console.log(`ok layout switch: 3D view ${bothWidth} px wide with the editor, wider alone`);

  // Keyboard and screen readers: Import after New, the arrows in the tabs of
  // the results, their roles, and the status announced.
  await page.focus('#btn-new');
  await page.keyboard.press('Tab');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 5000 }),
    page.keyboard.press('Enter'),
  ]);
  assert.equal(chooser.isMultiple(), true);
  await page.focus('#tab-view');
  const tab = (name) => page.getByRole('tab', { name, exact: true, selected: true });
  for (const [key, name] of [
    ['ArrowRight', 'Results'],
    ['End', 'Log'],
    ['ArrowRight', '3D view'],
    ['ArrowLeft', 'Log'],
    ['Home', '3D view'],
  ]) {
    await page.keyboard.press(key);
    await tab(name).waitFor({ timeout: 5000 });
    assert.equal(await tab(name).evaluate((t) => t === document.activeElement), true, name);
    assert.equal(await page.getByRole('tabpanel', { name, exact: true }).isVisible(), true, name);
  }
  assert.equal(await page.locator('#result-tabs [tabindex="0"]').count(), 1);
  // With a modifier, the arrows stay the browser's (Alt+Left: Back).
  const leftAlone = await page.evaluate(() =>
    ['altKey', 'ctrlKey', 'metaKey'].map((modifier) => {
      const init = { key: 'ArrowLeft', [modifier]: true, bubbles: true, cancelable: true };
      return document.activeElement.dispatchEvent(new KeyboardEvent('keydown', init));
    }),
  );
  assert.deepEqual(leftAlone, [true, true, true], 'not cancelled');
  await tab('3D view').waitFor({ timeout: 5000 });
  await page.evaluate(() => window.solsticeWeb.status('Said.'));
  await page.getByRole('status').filter({ hasText: 'Said.' }).waitFor({ timeout: 5000 });
  console.log('ok keyboard: Import, tabs of the results; status announced');

  // The legend over the 3D view folds down to its toggle, and back.
  await page.click('#btn-overlay');
  assert.equal(await page.locator('#map-field').isVisible(), false);
  assert.equal(await page.locator('#btn-home').isVisible(), true); // kept within reach
  assert.equal(await page.getAttribute('#btn-overlay', 'aria-expanded'), 'false');
  assert.equal(
    await page.evaluate(() => localStorage.getItem('solstice-web-overlay')),
    'collapsed',
  );
  await page.click('#btn-overlay');
  assert.equal(await page.locator('#map-field').isVisible(), true);
  console.log('ok legend toggle');

  // Viewpoints: kept in a file of the project, found again after a reload;
  // the results shown stay those of the project.
  const cameraAt = () =>
    page.evaluate(() =>
      window.solsticeWeb.viewer.camera.position.toArray().map((v) => v.toPrecision(5)),
    );
  await page.evaluate(() => window.solsticeWeb.viewer.fly.slide(20, 5, 30));
  const kept = await cameraAt();
  page.once('dialog', (dialog) => dialog.accept('Near <b>'));
  await page.click('#btn-viewpoint');
  assert.equal(await page.textContent('#results-note .warning'), '', 'no result changed');
  await page.click('#btn-home');
  assert.notDeepEqual(await cameraAt(), kept);
  await page.click('.viewpoint >> text=Near <b>');
  assert.deepEqual(await cameraAt(), kept);
  await page.waitForFunction(() =>
    window.solsticeWeb.store.load().then((p) => p?.files['viewpoints.json']),
  );
  await page.reload();
  await waitStatus(page, /Geometry loaded|Error/);
  await page.click('.viewpoint >> text=Near <b>');
  assert.deepEqual(await cameraAt(), kept, 'the viewpoint is found after a reload');
  page.once('dialog', (dialog) => dialog.accept());
  await page.click('.viewpoint button[aria-label^="Remove"]');
  assert.equal(await page.locator('.viewpoint').count(), 0);
  assert.equal(
    await page.evaluate(() => Object.hasOwn(window.solsticeWeb.project.files, 'viewpoints.json')),
    false,
  );
  console.log('ok viewpoints: kept, reached, reloaded, removed');

  // The waiting wheel: an example held on the network, for more than 1 s.
  const waiting = await browser.newPage();
  let release;
  const held = new Promise((resolve) => (release = resolve));
  // Set before the page loads: on a loaded page, route() may never return.
  await waiting.route(/themis-.*\.yaml/, async (route) => {
    await held;
    await route.continue();
  });
  await waiting.goto(url);
  await waitStatus(waiting, /Geometry loaded|Error/);
  await waiting.locator('#loading').waitFor({ state: 'hidden', timeout: 5000 });
  await waiting.selectOption('#example-select', 'themis');
  const wheel = () =>
    waiting.evaluate(() => Number(getComputedStyle(document.querySelector('#loading')).opacity));
  assert.ok((await wheel()) < 1, 'not seen at once');
  await waiting.waitForFunction(
    () => getComputedStyle(document.querySelector('#loading')).opacity === '1',
    null,
    { timeout: 5000 },
  );
  release();
  await waitStatus(waiting, /Geometry loaded|Error/);
  await waiting.locator('#loading').waitFor({ state: 'hidden', timeout: 10000 });
  // In the scene editor, which has its own: not for the geometry of the 3D view,
  // hidden then, but still for a file (the attributes createLoading sets).
  const displayed = (focus, view) =>
    waiting.evaluate(
      ([focus, view]) => {
        document.querySelector(`.layout-switch [data-focus="${focus}"]`).click();
        const box = document.querySelector('#loading');
        box.hidden = false;
        box.toggleAttribute('data-view', view);
        const { display } = getComputedStyle(box);
        box.hidden = true;
        return display !== 'none';
      },
      [focus, view],
    );
  assert.equal(await displayed('scene', true), false, 'two wheels in the scene editor');
  assert.equal(await displayed('scene', false), true);
  assert.equal(await displayed('run', true), true);
  await waiting.close();
  console.log('ok waiting wheel: after 1 s, gone with the example loaded, one at a time');

  // A file of the app that does not arrive: said, not "Ready.".
  const broken = await browser.newPage();
  await broken.route(/assets\/index-.*\.js/, (route) => route.abort());
  await broken.goto(url);
  assert.match(await broken.textContent(STATUS), /^Error: the app could not start/);
  await broken.close();

  // The WebGL context taken by the browser, then given back.
  const lost = await browser.newPage();
  await lost.goto(url);
  await waitStatus(lost, /Geometry loaded|Error/);
  const lostNote = lost.locator('#no-3d [data-state="lost"]');
  assert.equal(await lostNote.isVisible(), false);
  await lost.evaluate(() => {
    const gl = window.solsticeWeb.viewer.renderer.getContext();
    window.lose = gl.getExtension('WEBGL_lose_context');
    window.lose.loseContext();
  });
  await lostNote.waitFor({ timeout: 5000 });
  await lost.evaluate(() => window.lose.restoreContext());
  await lostNote.waitFor({ state: 'hidden', timeout: 5000 });
  assert.equal(await lost.locator('#viewer canvas').isVisible(), true);
  await lost.close();

  // Without WebGL: a note in place of the 3D view, and the rest works.
  const flatBrowser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }),
    args: ['--disable-3d-apis'],
  });
  try {
    const flat = await flatBrowser.newPage({ viewport: { width: 375, height: 700 } });
    flat.on('pageerror', (e) => errors.push(String(e)));
    await flat.goto(url);
    await waitStatus(flat, /Geometry loaded|Error/);
    await flat.getByRole('heading', { name: 'No 3D view in this browser' }).waitFor();
    await flat.waitForFunction(() => document.querySelector('#no-3d img').naturalWidth > 0);
    assert.equal(await flat.locator('#viewer-overlay').isVisible(), false);
    await flat.click('#btn-run');
    await waitStatus(flat, /Simulation done|Error/);
    await flat.click('[data-tab=view]');
    assert.equal(await flat.locator('#btn-map-csv').isVisible(), true, 'flux map exports');
    await flat.click('[data-tab=results]');
    assert.equal(await flat.locator('.map-card .map-2d').first().isVisible(), true);
    assert.equal(await flat.locator('.map-card .map-scene').first().isVisible(), false);
    await flat.click('.layout-switch button[data-focus="scene"]');
    // The scene editor too, without its 3D view: an edit reaches the project.
    const flatEditor = flat.locator('#scene-editor');
    await flatEditor.getByText('does not offer WebGL 2', { exact: false }).waitFor();
    await flatEditor.getByRole('button', { name: 'Text', exact: true }).click();
    await flatEditor.getByText('dni 900', { exact: false }).first().click();
    await flatEditor.getByLabel('dni', { exact: true }).fill('450');
    await flatEditor.getByLabel('dni', { exact: true }).press('Enter');
    await flat.waitForFunction(() => {
      const { project } = window.solsticeWeb;
      return /dni: 450/.test(new TextDecoder().decode(project.files[project.scene]));
    });
  } finally {
    await flatBrowser.close();
  }
  console.log('ok start failure, WebGL lost and absent: said, and the rest works');

  // Phone (iPhone, 375 px, touch): nothing overflows sideways, one area at a
  // time ("Both" shows the 3D view and is not offered, the remembered choice
  // is kept), legend folded, fields at 16 px (no zoom on focus in Safari iOS),
  // finger-sized controls.
  const phoneContext = await browser.newContext({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  const phone = await phoneContext.newPage();
  await phone.goto(url);
  await waitStatus(phone, /Geometry loaded|Error/);
  // The version is in sight, and the About window fits.
  assert.match(await phone.innerText('#version'), /^\d+\.\d+\.\d+/);
  await phone.tap('#version');
  const { x, width } = await phone.locator('#about').boundingBox();
  assert.ok(x >= 0 && x + width <= 375, 'the About window fits');
  await phone.tap('#about .primary');
  const layout = await phone.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    focus: document.querySelector('.layout').dataset.focus,
    both: getComputedStyle(document.querySelector('.layout-switch [data-focus="both"]')).display,
    stored: localStorage.getItem('solstice-web-layout'),
    overlay: document.querySelector('#viewer-overlay').classList.contains('collapsed'),
    smallFonts: [...document.querySelectorAll('input, select, textarea')].filter(
      (e) => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16,
    ).length,
    smallTargets: [...document.querySelectorAll('button, select, input, .button')].filter(
      (e) => e.offsetParent && e.getBoundingClientRect().height < 32,
    ).length,
  }));
  assert.ok(layout.scrollWidth <= layout.innerWidth, JSON.stringify(layout));
  assert.equal(layout.focus, 'run');
  assert.equal(layout.both, 'none');
  for (const focus of ['scene', 'editor', 'run']) {
    await phone.tap(`.layout-switch button[data-focus="${focus}"]`);
    assert.equal(await phone.locator('#example-select').isVisible(), true, `examples in ${focus}`);
  }
  assert.equal(layout.stored, null, 'the compact layout is not remembered');
  assert.equal(layout.overlay, true, 'legend folded on phones');
  assert.equal(layout.smallFonts, 0, 'fields under 16 px');
  assert.equal(layout.smallTargets, 0, 'controls under 32 px high');
  // Touch: a one-finger flick turns the view, a double tap fits it again
  // (the inertia of the flick around a point included), in both modes.
  // On a touch screen, the joystick from the start, in sight.
  assert.equal(await phone.inputValue('#navigation'), 'joystick');
  await phone.locator('#pad-stick').waitFor({ timeout: 5000 });
  await phone.selectOption('#navigation', 'fly');
  assert.equal(await phone.locator('#fly-pad').isVisible(), false);
  for (const id of ['threads', 'paths', 'realisations', 'img-spp']) {
    assert.equal(await phone.getAttribute(`#${id}`, 'inputmode'), 'numeric', id);
  }
  const canvas = phone.locator('#viewer canvas');
  const camera = () =>
    phone.evaluate(() => {
      const { position, quaternion } = window.solsticeWeb.viewer.camera;
      return [...position.toArray(), ...quaternion.toArray()].map((v) => v.toFixed(3)).join(' ');
    });
  await phone.waitForTimeout(1000);
  const fitted = await camera();
  const cdp = await phoneContext.newCDPSession(phone);
  const box = await canvas.boundingBox();
  const finger = (x) => [{ x: box.x + x, y: box.y + box.height / 2 }];
  for (const mode of ['fly', 'orbit']) {
    await phone.selectOption('#navigation', mode);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: finger(100) });
    for (let x = 120; x <= 300; x += 30) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: finger(x) });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // A tap right where the flick ended is not a double tap.
    await phone.touchscreen.tap(box.x + 300, box.y + box.height / 2);
    await phone.waitForTimeout(1000);
    assert.notEqual(await camera(), fitted, 'a flick then a tap turns the view, without fitting');
    const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
    await phone.touchscreen.tap(cx, cy);
    await phone.waitForTimeout(100);
    await phone.touchscreen.tap(cx, cy);
    await phone.waitForTimeout(1000);
    assert.equal(await camera(), fitted, 'a double tap fits the view');
  }
  // The keys of the fly mode.
  await phone.selectOption('#navigation', 'fly');
  await canvas.focus();
  await phone.keyboard.down('w');
  await phone.waitForTimeout(300);
  await phone.keyboard.up('w');
  assert.notEqual(await camera(), fitted, 'W moves the camera');
  await phone.tap('#btn-home');
  assert.equal(await camera(), fitted);
  // The pad: a thumb on the stick moves while another finger looks around.
  await phone.selectOption('#navigation', 'joystick');
  const stick = await phone.locator('#pad-stick').boundingBox();
  const thumb = { x: stick.x + stick.width / 2, y: stick.y + 5, id: 1 };
  const eye = (x) => ({ x: box.x + x, y: box.y + 200, id: 2 });
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  await touch('touchStart', [thumb]);
  await phone.waitForTimeout(300);
  const [x0, y0, z0, ...turned0] = (await camera()).split(' ');
  assert.notEqual([x0, y0, z0].join(' '), fitted.split(' ').slice(0, 3).join(' '), 'stick');
  assert.deepEqual(turned0, fitted.split(' ').slice(3), 'the stick does not turn the view');
  await touch('touchStart', [thumb, eye(150)]);
  await touch('touchMove', [thumb, eye(220)]);
  assert.notDeepEqual((await camera()).split(' ').slice(3), turned0, 'look while moving');
  // One finger after the other: Chromium drops a tap that comes within some
  // 0.4 s of two fingers lifted at the very same time.
  await touch('touchEnd', [thumb]);
  await phone.waitForTimeout(50);
  await touch('touchEnd', []);
  const still = await camera();
  await phone.waitForTimeout(200);
  assert.equal(await camera(), still, 'the pad let go stops');
  // The legend, once open, would cover the stick: the pad gives way.
  await phone.tap('#btn-overlay');
  await phone.locator('#fly-pad').waitFor({ state: 'hidden', timeout: 5000 });
  await phone.tap('#btn-overlay');
  await phone.locator('#fly-pad').waitFor({ timeout: 5000 });
  await phone.tap('#btn-home');
  // The view takes the touches, so nothing has to scroll: the settings fold,
  // at first and by a run, in portrait and in landscape.
  for (const [width, height, least] of [
    [375, 812, 400],
    [750, 340, 170],
  ]) {
    await phone.setViewportSize({ width, height });
    assert.equal(await phone.locator('#sun').isVisible(), false, 'settings folded');
    await phone.tap('#btn-settings');
    await phone.fill('#realisations', '1000');
    await phone.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
    await phone.tap('#btn-run');
    await waitStatus(phone, /Simulation done|Error/);
    assert.equal(await phone.locator('#sun').isVisible(), false, 'settings folded by a run');
    const room = await phone.evaluate(() => {
      const { scrollHeight, clientHeight } = document.querySelector('.run-panel');
      return { scrollHeight, clientHeight, view: document.querySelector('#viewer').clientHeight };
    });
    assert.equal(room.scrollHeight, room.clientHeight, 'nothing to scroll');
    assert.ok(room.view > least, `${width} × ${height}: ${JSON.stringify(room)}`);
  }
  await phone.setViewportSize({ width: 375, height: 812 });
  // The 3D view only, then everything again; a problem brings everything back.
  const viewFills = () =>
    phone.evaluate(() => {
      const { width, height } = document.querySelector('#viewer canvas').getBoundingClientRect();
      return width === innerWidth && height === innerHeight;
    });
  for (const [width, height] of [
    [375, 812],
    [750, 340],
  ]) {
    await phone.setViewportSize({ width, height });
    await phone.tap('#btn-view-only');
    await phone.waitForTimeout(100);
    assert.equal(await viewFills(), true, `${width} × ${height}: the 3D view fills the page`);
    await phone.locator('#btn-home').waitFor({ timeout: 5000 });
    await phone.tap('#btn-view-only');
    assert.equal(await viewFills(), false);
    assert.equal(await phone.locator('#btn-run').isVisible(), true);
  }
  await phone.tap('#btn-view-only');
  await phone.evaluate(() => {
    document.querySelector('#realisations').value = 'nonsense';
    document.querySelector('#btn-run').click();
  });
  await phone.locator('#status').waitFor({ timeout: 5000 });
  assert.notEqual(await phone.getAttribute('#status', 'data-level'), 'info');
  assert.match(await closeError(phone), /realisations/i);
  await phone.fill('#realisations', '1000');
  await phone.tap('#btn-settings');
  await phone.setViewportSize({ width: 375, height: 812 });
  // The joystick fits a phone on its side, between the margins of an iPhone
  // (safe-area-inset-*), without touching the buttons above; a lower view says
  // that it has no room for it.
  const padAt = async (width, height, margins) => {
    await phone.setViewportSize({ width, height });
    await phone.evaluate((padding) => (document.body.style.padding = padding), margins);
    await phone.waitForTimeout(200);
    return phone.evaluate(() => {
      const box = (sel) => document.querySelector(sel).getBoundingClientRect();
      const head = box('#viewer-overlay');
      const [stick, up, legend, view] = ['#pad-stick', '#pad-up', '#btn-overlay', '#viewer'].map(
        box,
      );
      return {
        pad: stick.height > 0,
        note: box('#pad-note').height > 0,
        apart:
          !stick.height || (stick.top >= head.bottom && up.top >= box('#btn-view-only').bottom),
        inside: legend.right <= head.right && stick.bottom <= view.bottom,
      };
    });
  };
  const fits = { pad: true, note: false, apart: true, inside: true };
  assert.deepEqual(await padAt(874, 330, '0 59px 21px'), fits);
  assert.deepEqual(await padAt(402, 681, '0'), fits);
  assert.deepEqual(await padAt(667, 331, '0'), fits, 'the top bar takes two lines');
  assert.deepEqual(await padAt(874, 290, '0 59px 21px'), { ...fits, pad: false, note: true });
  await phone.evaluate(() => (document.body.style.padding = ''));
  // The open legend stays inside the view, in landscape too, and scrolls.
  await phone.setViewportSize({ width: 750, height: 340 });
  await phone.tap('#btn-overlay');
  const legend = await phone.evaluate(() => {
    const bottom = (sel) => document.querySelector(sel).getBoundingClientRect().bottom;
    const { scrollHeight, clientHeight } = document.querySelector('#overlay-body');
    return {
      inside: bottom('#viewer-overlay') <= bottom('#viewer'),
      scrolls: scrollHeight > clientHeight && clientHeight > 60,
    };
  });
  assert.deepEqual(legend, { inside: true, scrolls: true });
  await phone.tap('#btn-overlay');
  await phone.setViewportSize({ width: 375, height: 812 });
  // A refused setting: shown again, and its message is not covered.
  await phone.tap('#btn-settings');
  await phone.selectOption('#sun-mode', 'time');
  await phone.tap('#btn-noon'); // not covered by the next field
  await phone.fill('#sun-times', 'nonsense');
  await phone.tap('#btn-settings');
  for (const [width, height] of [
    [375, 812],
    [402, 681],
    [874, 330],
  ]) {
    await phone.setViewportSize({ width, height });
    await phone.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
    await phone.tap('#btn-run');
    await phone.waitForFunction(
      (sel) => document.querySelector(sel).textContent.includes('nonsense'),
      STATUS,
    );
    // Over the page, whole, then settled in the status bar.
    const box = await phone.locator('#error .primary').boundingBox();
    assert.ok(box.y > 0 && box.y + box.height <= height, `Close at ${box.y} of ${height}`);
    assert.match(await closeError(phone), /nonsense/);
    assert.equal(await phone.locator('#sun-times').isVisible(), true, 'settings shown again');
    const seen = await phone.evaluate((sel) => {
      const { left, top, height: h } = document.querySelector(sel).getBoundingClientRect();
      const page = document.scrollingElement;
      return {
        onTop: Boolean(document.elementFromPoint(left + 8, top + h / 2)?.closest('.statusbar')),
        scrolls: page.scrollHeight > page.clientHeight,
      };
    }, STATUS);
    assert.deepEqual(seen, { onTop: true, scrolls: false }, `${width} × ${height}`);
    await phone.tap('#btn-settings');
  }
  await phone.setViewportSize({ width: 375, height: 812 });
  await phone.tap('#btn-settings');
  await phone.selectOption('#sun-mode', { index: 0 });
  await phone.tap('#btn-settings');
  await phone.tap('.layout-switch [data-focus="editor"]');
  assert.equal(await phone.locator('#editor').isVisible(), true);
  assert.equal(await phone.evaluate(() => localStorage.getItem('solstice-web-layout')), 'editor');
  // The scene editor there: its own switch goes from the 3D view to the tree.
  await phone.tap('.layout-switch [data-focus="scene"]');
  await phone.locator('#scene-editor canvas').waitFor();
  await phone.locator('#scene-editor').getByRole('button', { name: 'Text', exact: true }).tap();
  await phone.locator('#scene-editor').getByText('dni 900', { exact: false }).first().waitFor();
  assert.ok(
    await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'the scene editor overflows on a phone',
  );
  if (process.env.SAVE_SCENE_EDITOR_PHONE_PNG) {
    await phone.screenshot({ path: process.env.SAVE_SCENE_EDITOR_PHONE_PNG });
  }
  await phoneContext.close();
  console.log('ok phone: one area at a time, touch controls, double tap to fit, no overflow');

  // Without per_primitive (upstream beam_down receivers), the hint explains
  // how to get a map. The beam-down example is still loaded.
  await page.click('.file-tab[title="beam_down_receiver.yaml"]');
  await page.evaluate(() => {
    const { view } = window.solsticeWeb.editor;
    const text = view.state.doc.toString().replace(/, per_primitive: \w+/g, '');
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  });
  await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
  await page.click('#btn-run');
  await waitStatus(page, /Simulation done|Error/);
  assert.equal(
    await page.evaluate(() => window.solsticeWeb.lastSimulation.results[0].maps.length),
    0,
  );
  assert.equal(await page.locator('#map-hint').isVisible(), true);
  console.log('ok no-map hint');

  // Share link: the modified beam-down project (edited receivers, options)
  // opens in a fresh browser context, with no saved project.
  const projectFiles = (p) =>
    p.evaluate(() =>
      Object.fromEntries(
        Object.entries(window.solsticeWeb.project.files).map(([k, v]) => [k, Array.from(v)]),
      ),
    );
  await page.click('#btn-share');
  assert.match(await waitStatus(page, /Share link|Share failed/), /Share link/);
  const link = await page.evaluate(() => window.solsticeWeb.lastShareUrl);
  assert.match(link, /#project=[\w-]+$/);
  const context = await browser.newContext();
  const other = await context.newPage();
  other.on('pageerror', (e) => errors.push(String(e)));
  await other.goto(link);
  await waitStatus(other, /Geometry loaded|Error/);
  assert.deepEqual(await projectFiles(other), await projectFiles(page));
  assert.equal(await other.inputValue('#realisations'), '20\u202f000');
  assert.equal(await other.evaluate(() => location.hash), '');
  await context.close();
  console.log(`ok share link: ${link.length} characters`);

  // Same link on a static host without COOP/COEP headers (like GitHub Pages):
  // the service worker reloads the page once, the reloaded page opens the project.
  const staticHost = await serveStatic(new URL('../../dist/', import.meta.url).pathname);
  const pagesContext = await browser.newContext();
  const pages = await pagesContext.newPage();
  pages.on('pageerror', (e) => errors.push(String(e)));
  let documentLoads = 0;
  pages.on('request', (r) => (documentLoads += r.isNavigationRequest() ? 1 : 0));
  await pages.goto(staticHost.url + new URL(link).hash);
  await waitStatus(pages, /Geometry loaded|Error|Invalid/);
  assert.equal(await pages.evaluate(() => crossOriginIsolated), true);
  assert.equal(documentLoads, 2, 'one reload for cross-origin isolation');
  assert.deepEqual(await projectFiles(pages), await projectFiles(page));
  await pagesContext.close();
  staticHost.server.close();
  console.log('ok share link on a static host (service worker reload)');

  await page.click('[data-tab=render]');
  await page.fill('#img-size', '160x120');
  await page.fill('#img-spp', '2');
  await page.click('#btn-render');
  console.log(`ok rendering: ${await waitStatus(page, /Rendering done|Error/)}`);
  assert.equal(await page.locator('#render-output canvas').count(), 1);

  // Sun positions computed by Solstice from a location and UTC times (-L, -T,
  // -A): one result per time, a warning for the night time.
  await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
  await chooseExample(page, 'tower-plant');
  await waitStatus(page, /Geometry loaded|Error/);
  await page.selectOption('#sun-mode', 'time');
  assert.equal(await page.locator('#sun-location').isVisible(), true);
  assert.equal(await page.locator('#sun').isVisible(), false);
  await page.fill('#sun-location', '43.605,1.445');
  await page.fill('#sun-times', '2026-06-21T08:00 2026-06-21T12:00 2026-06-21T02:00');
  await page.selectOption('#sun-algo', 'psa');
  await page.fill('#paths', '0');
  await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
  await page.click('[data-tab=view]');
  await page.click('#btn-run');
  const timeStatus = await waitStatus(page, /Simulation done|Error/);
  assert.match(timeStatus, /Warning: sun below the horizon \(2026-06-21 02:00:00\)/);
  const suns = await page.evaluate(() =>
    window.solsticeWeb.lastSimulation.results.map((r) => [r.sun.time, r.sun.elevation]),
  );
  assert.deepEqual(
    suns.map(([t]) => t),
    ['2026-06-21T08:00:00', '2026-06-21T12:00:00', '2026-06-21T02:00:00'],
  );
  assert.ok(Math.abs(suns[1][1] - 69.82) < 0.01, `${suns[1][1]}`);
  await page.click('[data-tab=results]');
  await page.selectOption('#res-sun', '2');
  assert.equal(await page.locator('#results .warning').count(), 1);
  console.log(`ok location and time: ${timeStatus}`);

  // Same times with the NREL SPA computed in the app (-D per time): the night
  // time is skipped before running, the others keep their time labels.
  await page.selectOption('#sun-algo', 'spa');
  assert.equal(await page.locator('#sun-dut1').isVisible(), true);
  await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
  await page.click('#btn-run');
  const spaStatus = await waitStatus(page, /Simulation done|Error/);
  assert.match(spaStatus, /Skipped, sun below the horizon: 2026-06-21 02:00:00/);
  const spaSuns = await page.evaluate(() =>
    window.solsticeWeb.lastSimulation.results.map((r) => [
      r.sun.time,
      r.sun.elevation,
      r.sun.algorithm,
    ]),
  );
  assert.deepEqual(
    spaSuns.map(([t, , a]) => [t, a]),
    [
      ['2026-06-21T08:00:00', 'spa, refraction'],
      ['2026-06-21T12:00:00', 'spa, refraction'],
    ],
  );
  // psa (no refraction) and SPA (refraction ~0.006° at 70°) agree within 0.02°.
  assert.ok(Math.abs(spaSuns[1][1] - suns[1][1]) < 0.02, `${spaSuns[1][1]} vs ${suns[1][1]}`);
  console.log(`ok location and time (spa): ${spaStatus}`);

  // Without refraction: the geometric sun, lower, closer to psa.
  assert.equal(await page.locator('#sun-refraction').isVisible(), true);
  await page.selectOption('#sun-refraction', 'off');
  await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
  await page.click('#btn-run');
  await waitStatus(page, /Simulation done|Error/);
  const geoSuns = await page.evaluate(() =>
    window.solsticeWeb.lastSimulation.results.map((r) => [r.sun.elevation, r.sun.algorithm]),
  );
  assert.equal(geoSuns[1][1], 'spa, no refraction');
  assert.ok(geoSuns[1][0] < spaSuns[1][1], `${geoSuns[1][0]} vs ${spaSuns[1][1]}`);
  assert.ok(Math.abs(geoSuns[1][0] - suns[1][1]) < 0.01, `${geoSuns[1][0]} vs ${suns[1][1]}`);
  assert.match(await page.locator('#results').innerText(), /spa, no refraction/);
  await page.selectOption('#sun-refraction', 'on');
  console.log('ok location and time (spa, no refraction)');

  // Times typed in a time zone, computed by Solstice (psa): Solstice gets UTC,
  // the results show the local time first.
  await page.fill('#sun-tz', 'Europe/Paris');
  await page.fill('#sun-times', '2026-06-21T10:00 2026-06-21T14:00');
  await page.selectOption('#sun-algo', 'psa');
  await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
  await page.click('#btn-run');
  await waitStatus(page, /Simulation done|Error/);
  const localSuns = await page.evaluate(() =>
    window.solsticeWeb.lastSimulation.results.map((r) => [r.sun.time, r.sun.local?.time]),
  );
  assert.deepEqual(localSuns, [
    ['2026-06-21T08:00:00', '2026-06-21T10:00:00'],
    ['2026-06-21T12:00:00', '2026-06-21T14:00:00'],
  ]);
  assert.match(
    await page.locator('#res-sun option').nth(1).innerText(),
    /^2026-06-21 14:00:00 Europe\/Paris \(12:00:00 UTC/,
  );
  // Solar noon of the date, in that time zone.
  await page.click('#btn-noon');
  assert.equal(await page.inputValue('#sun-times'), '2026-06-21T13:56:02');
  await page.fill('#sun-times', '2026-12-21'); // a plain date
  await page.click('#btn-noon');
  assert.equal(await page.inputValue('#sun-times'), '2026-12-21T12:52:17');
  // A typo is reported, the times typed are kept.
  await page.fill('#sun-times', '2026-06-31');
  await page.click('#btn-noon');
  await page.waitForFunction(
    (sel) => /Invalid time "2026-06-31T12:00"/.test(document.querySelector(sel).textContent),
    STATUS,
  );
  assert.match(await closeError(page), /^Invalid time/);
  assert.equal(await page.inputValue('#sun-times'), '2026-06-31');
  // The UTC times of an IANA zone are saved with the project. Reopened with
  // other time zone rules (simulated by tampering with the saved value), the
  // saved UTC times are the ones sent to Solstice, with a warning; editing
  // Times recomputes them.
  await page.fill('#sun-times', '2026-06-21T14:00');
  await page.dispatchEvent('#sun-times', 'change');
  assert.equal(await savedOption(page, 'sun-times-utc'), '2026-06-21T12:00:00');
  await tamperSavedOptions(page, { 'sun-times-utc': '2026-06-21T13:00:00' });
  await page.reload();
  const drift = await waitStatus(page, /Geometry loaded/);
  assert.match(drift, /saved with the project are used \(2026-06-21 13:00:00 UTC\)/);
  assert.match(drift, /would give 2026-06-21 12:00:00 UTC/);
  await page.click('#btn-run');
  const pinnedStatus = await waitStatus(page, /Simulation done/);
  assert.match(pinnedStatus, /saved with the project are used/);
  assert.deepEqual(
    await page.evaluate(() =>
      window.solsticeWeb.lastSimulation.results.map((r) => [r.sun.time, r.sun.local?.time]),
    ),
    [['2026-06-21T13:00:00', '2026-06-21T14:00:00']],
  );
  await page.fill('#sun-times', '2026-06-21T16:00');
  await page.dispatchEvent('#sun-times', 'change');
  assert.equal(await savedOption(page, 'sun-times-utc'), '2026-06-21T14:00:00');
  // An invalid saved value (hand-edited link or storage) is ignored, with a warning.
  await tamperSavedOptions(page, { 'sun-times-utc': '2026-13-45T99:00:00' });
  await page.reload();
  assert.match(await waitStatus(page, /Geometry loaded/), /invalid saved UTC times ignored/);
  await page.fill('#sun-tz', 'Mars/Olympus');
  await page.click('#btn-noon');
  await page.waitForFunction(
    (sel) => /Unknown time zone/.test(document.querySelector(sel).textContent),
    STATUS,
  );
  assert.match(await closeError(page), /^Unknown time zone/);
  await page.fill('#sun-tz', 'UTC');
  await page.selectOption('#sun-algo', 'spa');
  console.log('ok local times and solar noon');

  // A failure that is not located in a file says why (AUD-25): a direction
  // refused before the run, then Solstice's own words. The log has the memory.
  await page.selectOption('#sun-mode', 'direction');
  await chooseExample(page, 'heliostat-field');
  await waitStatus(page, /Geometry loaded|Error/);
  const sunBefore = await page.inputValue('#sun');
  await page.fill('#sun', '270,-10');
  await page.click('#btn-run');
  await page.waitForFunction(
    (sel) => /"270,-10": the elevation/.test(document.querySelector(sel).textContent),
    STATUS,
  );
  // Solstice did not run: nothing about it in the log.
  await page.waitForSelector('#error[open]');
  assert.equal(await page.locator('#error-log').isVisible(), false);
  assert.match(await closeError(page), /^Invalid sun direction "270,-10"/);
  // The keyboard goes on from Simulate, disabled during the action.
  await page.waitForFunction(() => document.activeElement.id === 'btn-run', null, {
    timeout: 5000,
  });
  await page.fill('#sun', sunBefore);
  await page.evaluate(() => {
    const { files } = window.solsticeWeb.project;
    delete files[Object.keys(files).find((f) => f.endsWith('.stl'))];
  });
  await page.click('#btn-run');
  await page.waitForFunction(
    (sel) => /Solstice failed: .*\.stl.*No such file/.test(document.querySelector(sel).textContent),
    STATUS,
  );
  assert.match(await page.textContent('#log'), /→ exit code -?\d+, [\d.]+ s, 0\.\d GB of memory/);
  // Over the page, with a way to the log.
  assert.match(await page.textContent('#error-text'), /^Solstice failed: /);
  await page.click('#error-log');
  assert.equal(await page.locator('#error').isVisible(), false);
  assert.equal(await page.locator('#log').isVisible(), true);
  await page.click('.result-tabs [data-tab="view"]');
  console.log(`ok reason of a failed run: ${await page.textContent(STATUS)}`);

  // Editor (CodeMirror): typed text reaches the project, YAML highlighting
  // and line numbers; a Solstice error is located in the editor (file, line,
  // marker), and cleared once the file is fixed.
  await page.selectOption('#sun-mode', 'direction');
  await chooseExample(page, 'tower-plant');
  await waitStatus(page, /Geometry loaded|Error/);
  await page.click('.layout-switch button[data-focus="both"]');
  assert.ok((await page.locator('#editor .cm-lineNumbers .cm-gutterElement').count()) > 10);
  assert.ok((await page.locator('#editor .cm-line span[class]').count()) > 10, 'highlighting');
  const dniLine = await page.evaluate(() => {
    const { view } = window.solsticeWeb.editor;
    const line =
      view.state.doc
        .toString()
        .split('\n')
        .findIndex((l) => /^\s+dni:/.test(l)) + 1;
    const { from, text } = view.state.doc.line(line);
    const at = from + text.indexOf('dni:') + 3;
    view.dispatch({ selection: { anchor: at, head: at + 1 } }); // the colon
    view.focus();
    return line;
  });
  await page.keyboard.type(' ='); // "dni =": no longer a key
  await page.waitForFunction(() =>
    /dni =/.test(new TextDecoder().decode(window.solsticeWeb.project.files['tower-plant.yaml'])),
  );
  // From the 3D & results layout: the error shows the editor, without
  // changing the remembered layout.
  await page.click('.layout-switch button[data-focus="run"]');
  await page.click('#btn-run');
  await page.waitForFunction(
    (sel) => /Error/.test(document.querySelector(sel).textContent),
    STATUS,
    { timeout: 120000 },
  );
  const message = await page.textContent(STATUS);
  assert.match(message, new RegExp(`tower-plant\\.yaml:${dniLine + 1}:\\d+: `), message);
  assert.equal(`Error: ${await closeError(page)}`, message);
  assert.equal(
    await page.evaluate(() => document.activeElement.closest('#editor') !== null),
    true,
    'in the editor, at the reported line, once the error is closed',
  );
  await page.waitForSelector('#editor .cm-lintRange-error');
  assert.deepEqual(
    await page.evaluate(() => [
      document.querySelector('.layout').dataset.focus,
      localStorage.getItem('solstice-web-layout'),
    ]),
    ['both', 'run'],
  );
  assert.equal(
    await page.evaluate(() => {
      const { view } = window.solsticeWeb.editor;
      return view.state.doc.lineAt(view.state.selection.main.head).number;
    }),
    dniLine + 1,
    'cursor on the reported line',
  );
  await page.keyboard.press('Control+z'); // undo the edit: valid again
  await page.waitForSelector('#editor .cm-lintRange-error', { state: 'detached' });
  await page.click('#btn-run');
  await waitStatus(page, /Simulation done/);
  // Tab indents in the editor; Escape first, it leaves it (user guide).
  const inEditor = () =>
    page.evaluate(() => !!document.activeElement.closest('#editor .cm-content'));
  await page.click('#editor .cm-content');
  await page.keyboard.press('Escape');
  assert.equal(await inEditor(), true);
  await page.keyboard.press('Tab');
  assert.equal(await inEditor(), false, 'Escape then Tab leaves the editor');
  console.log(`ok editor: highlighting, error located at tower-plant.yaml:${dniLine + 1}`);

  // Scene editor (solstice-gui, ADR 0012): loaded when first shown, its edits
  // in the project, the text editor and the run; in its own browser context.
  const guiContext = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const gui = await guiContext.newPage();
  gui.on('pageerror', (e) => errors.push(String(e)));
  gui.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const guiChunks = [];
  gui.on('request', (r) => /solstice-gui|Viewport|YamlEditor/.test(r.url()) && guiChunks.push(r));
  await gui.goto(url);
  await waitStatus(gui, /Geometry loaded|Error/);
  await gui.fill('#realisations', '20000');
  const absorbed = async () => {
    await gui.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
    await gui.click('#btn-run');
    await waitStatus(gui, /Simulation done|Error/);
    return gui.evaluate(() => window.solsticeWeb.lastSimulation.results[0].global.absorbedFlux.E);
  };
  const sceneText = () =>
    gui.evaluate(() => {
      const { project } = window.solsticeWeb;
      return new TextDecoder().decode(project.files[project.scene]);
    });
  const at900 = await absorbed();
  const textBefore = await sceneText();
  assert.equal(guiChunks.length, 0, 'the scene editor is loaded before it is shown');
  // Top bar: whatever the width, nothing overflows nor is drawn over the next
  // item (cores: the widest label).
  await gui.evaluate(() => document.querySelector('#env').lastChild.replaceWith(' 128 cores'));
  // In the page's font, then in a wide one that a Linux without it falls back to.
  const widths = [1601, 1600, 1440, 1400, 1280, 1200, 1180, 1115, 1024, 961, 900, 800, 601, 375];
  for (const [font, width] of ['', 'DejaVu Sans'].flatMap((f) => widths.map((w) => [f, w]))) {
    await gui.setViewportSize({ width, height: 900 });
    await gui.evaluate((f) => (document.body.style.fontFamily = f), font);
    const problems = await gui.evaluate(() => {
      const found = [];
      if (document.documentElement.scrollWidth > innerWidth) found.push('overflow');
      const items = [
        ...document.querySelectorAll(
          '.brand strong, #version, #env, .example-pick, .layout-switch, .unit-pick, .topbar nav',
        ),
      ].filter((e) => e.offsetWidth);
      const boxes = items.map((e) => {
        const range = document.createRange(); // the text itself, not its box
        range.selectNodeContents(e);
        const text = range.getBoundingClientRect();
        const box = e.getBoundingClientRect();
        // The version is cut by its box (ellipsis); the others are not.
        const right = e.id === 'version' ? box.right : Math.max(box.right, text.right);
        const { left, top, bottom } = box;
        return { name: e.id || e.className || e.tagName, left, right, top, bottom };
      });
      boxes.forEach((a, i) =>
        boxes.slice(i + 1).forEach((b) => {
          const [l, r] = a.left < b.left ? [a, b] : [b, a];
          if (l.right > r.left + 1 && a.top < b.bottom && b.top < a.bottom) {
            found.push(`${l.name} over ${r.name}`);
          }
        }),
      );
      return found;
    });
    assert.deepEqual(problems, [], `top bar at ${width} px ${font}`);
  }
  await gui.evaluate(() => (document.body.style.fontFamily = ''));
  await gui.setViewportSize({ width: 1400, height: 900 });
  await gui.click('.layout-switch button[data-focus="scene"]');
  const tree = gui.locator('#scene-editor');
  await tree.getByText('dni 900', { exact: false }).first().click();
  await tree.locator('canvas').waitFor();
  assert.deepEqual(await gui.evaluate(() => window.solsticeWeb.sceneEditor.gui.getSun()), {
    azimuth: 270,
    elevation: 55,
  });
  assert.equal(await gui.locator('.editor-panel').isHidden(), true);
  assert.equal(await gui.locator('.run-panel').isHidden(), true);
  await tree.getByLabel('dni', { exact: true }).fill('450');
  await tree.getByLabel('dni', { exact: true }).press('Enter');
  assert.equal(await sceneText(), textBefore.replace('dni: 900', 'dni: 450'));
  if (process.env.SAVE_SCENE_EDITOR_PNG) {
    await gui.screenshot({ path: process.env.SAVE_SCENE_EDITOR_PNG });
  }
  // Saved with the project: the editor's unsaved mark goes.
  await tree.locator('.sg-toolbar__edited').waitFor({ state: 'detached' });
  const notices = await gui.request.get(`${url}THIRD_PARTY_NOTICES-solstice-gui.txt`);
  assert.match(await notices.text(), /react-dom/);
  // Half the irradiance, the same random numbers: half the flux.
  await gui.click('.layout-switch button[data-focus="both"]');
  assert.match(
    await gui.evaluate(() => window.solsticeWeb.editor.getText()),
    /dni: 450 /,
    'the edit is not in the text editor',
  );
  const at450 = await absorbed();
  assert.ok(Math.abs(at450 / at900 - 0.5) < 1e-4, `${at900} W, then ${at450} W`);
  // Back in the scene editor, its undo history is still there; saved too.
  await gui.click('.layout-switch button[data-focus="scene"]');
  await tree.getByRole('button', { name: /undo/i }).click();
  assert.equal(await sceneText(), textBefore);
  // A text edit reaches it, and so does another project; the mode is kept.
  await gui.click('.layout-switch button[data-focus="editor"]');
  await gui.evaluate(() => {
    const { view } = window.solsticeWeb.editor;
    const at = view.state.doc.toString().indexOf('dni: 900');
    view.dispatch({ changes: { from: at, to: at + 8, insert: 'dni: 800' } });
  });
  await gui.click('.layout-switch button[data-focus="scene"]');
  await tree.getByText('dni 800', { exact: false }).first().waitFor();
  await gui.waitForFunction(() => !document.querySelector('#scene-editor').inert);
  await tree.getByText('dni 800', { exact: false }).first().click();
  // Reloaded at once, before solstice-gui reports what is typed (after a pause,
  // as in a large scene) and before the debounced save: kept.
  await tree
    .getByText('Follow typing')
    .locator('select')
    .evaluate((select) => {
      select.value = 'pause';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
  await tree.getByLabel('dni', { exact: true }).fill('700');
  assert.doesNotMatch(await sceneText(), /dni: 700/, 'reported without a pause');
  await gui.reload();
  await tree.getByText('dni 700', { exact: false }).first().waitFor();
  // The sun set there goes to the run form and to Solstice, and is saved.
  const azimuth = tree.getByLabel('azimuth', { exact: true });
  await azimuth.fill('200.5');
  assert.equal(await gui.inputValue('#sun'), '200.5,55');
  await gui.click('.layout-switch button[data-focus="both"]');
  await gui.fill('#realisations', '20000');
  await absorbed();
  assert.deepEqual(
    await gui.evaluate(() => {
      const { azimuth, elevation } = window.solsticeWeb.lastSimulation.results[0].sun;
      return [azimuth, elevation];
    }),
    [200.5, 55],
  );
  await gui.waitForTimeout(600); // the debounced save
  assert.equal(await savedOption(gui, 'sun'), '200.5,55');
  // The same from the text editor.
  await gui.evaluate(() => {
    window.solsticeWeb.editor.view.dispatch({ changes: { from: 0, insert: '# kept\n' } });
    location.reload();
  });
  await gui.waitForFunction(() => window.solsticeWeb?.editor.getText().startsWith('# kept\n'));
  // Several directions are not replaced: the editor's sun is its own.
  await gui.fill('#sun', '270,55;200,30');
  await gui.click('.layout-switch button[data-focus="scene"]');
  assert.equal(await azimuth.inputValue(), '');
  await azimuth.fill('10');
  await tree.getByLabel('elevation', { exact: true }).fill('20');
  assert.equal(await gui.inputValue('#sun'), '270,55;200,30');
  // An error of a run on its node: listed, selected, gone with the edit.
  await gui.click('.layout-switch button[data-focus="both"]');
  await gui.evaluate((sel) => {
    const { view } = window.solsticeWeb.editor;
    const at = view.state.doc.toString().indexOf('dni: 700');
    view.dispatch({ changes: { from: at, to: at + 8, insert: 'dni: -1' } });
    document.querySelector(sel).textContent = '';
  }, STATUS);
  await gui.click('#btn-run');
  await gui.waitForFunction(
    (sel) => /Error: tower-plant\.yaml:\d+:\d+: /.test(document.querySelector(sel).textContent),
    STATUS,
  );
  await closeError(gui);
  await gui.click('.layout-switch button[data-focus="scene"]');
  const failed = tree.locator('.sg-diag', { hasText: 'Solstice' });
  await failed.waitFor();
  assert.match(await failed.textContent(), /line \d+:\d+/);
  if (process.env.SAVE_SCENE_ERROR_PNG) {
    await gui.screenshot({ path: process.env.SAVE_SCENE_ERROR_PNG });
  }
  assert.equal(await tree.getByLabel('dni', { exact: true }).inputValue(), '-1');
  await tree.getByLabel('dni', { exact: true }).fill('700');
  await tree.getByLabel('dni', { exact: true }).press('Enter');
  await failed.waitFor({ state: 'detached' });
  await guiContext.close();
  console.log(
    `ok scene editor: ${at900} W, ${at450} W at half the irradiance, undo, reload, sun, error`,
  );

  // Project as a zip: saved with its roles and run options, opened again
  // through Import (replacing the project); a zipped folder without manifest
  // opens with guessed roles.
  // Realisations: thousands separators once typed, room for a billion.
  await page.fill('#realisations', '1000000000');
  await page.dispatchEvent('#realisations', 'change');
  assert.equal(await page.inputValue('#realisations'), '1\u202f000\u202f000\u202f000');
  assert.ok(
    await page.$eval('#realisations', (i) => i.scrollWidth <= i.clientWidth),
    'Realisations too narrow for 1 000 000 000',
  );
  await page.fill('#realisations', '12345');
  await page.dispatchEvent('#realisations', 'change');
  assert.equal(await page.inputValue('#realisations'), '12\u202f345');
  const [zipDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#btn-save-zip'),
  ]);
  assert.equal(zipDownload.suggestedFilename(), 'tower-plant.zip');
  const zipPath = await zipDownload.path();
  const savedFiles = await projectFiles(page);
  await chooseExample(page, 'beam-down');
  await waitStatus(page, /Geometry loaded|Error/);
  await page.fill('#realisations', '1000');
  await page.fill('#extra', '-I 950'); // not in the saved project: must not leak into it
  await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
  page.once('dialog', (dialog) => dialog.accept());
  await page.setInputFiles('#file-input', zipPath);
  await waitStatus(page, /Geometry loaded/);
  assert.deepEqual(await projectFiles(page), savedFiles);
  assert.equal(await page.inputValue('#realisations'), '12\u202f345');
  assert.equal(await page.inputValue('#extra'), '');
  assert.equal(await page.inputValue('#scene-select'), 'tower-plant.yaml');
  assert.equal(await page.inputValue('#receivers-select'), 'tower-plant_receiver.yaml');
  await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
  page.once('dialog', (dialog) => dialog.accept());
  await page.setInputFiles(
    '#file-input',
    new URL('../fixtures/project-folder.zip', import.meta.url).pathname,
  );
  const guessedStatus = await waitStatus(page, /Geometry loaded/);
  assert.match(guessedStatus, /guessed/);
  assert.equal(await page.inputValue('#receivers-select'), 'tower-plant_receiver.yaml');
  assert.deepEqual(Object.keys(await projectFiles(page)).sort(), [
    'assets/empty.txt',
    'tower-plant.yaml',
    'tower-plant_receiver.yaml',
  ]);
  console.log(`ok project zip: saved and opened again, zipped folder with guessed roles`);

  // New file (+): the same paths as share links and zips (AUD-13); an
  // existing name is refused rather than emptied.
  const newFile = async (name) => {
    await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
    page.once('dialog', (dialog) => dialog.accept(name));
    await page.click('.file-tab.add');
  };
  const beforeNew = await projectFiles(page);
  for (const bad of [
    '../x.yaml',
    'a//b.yaml',
    'tower-plant.yaml',
    'solstice-web-project.json',
    'assets',
    'tower-plant.yaml/x.yaml',
  ]) {
    await newFile(bad);
    assert.match(await waitStatus(page, /New file refused/), /New file refused/, bad);
    await closeError(page);
    assert.deepEqual(await projectFiles(page), beforeNew, bad);
  }
  await newFile('  notes/readme.txt ');
  await page.waitForFunction(() => 'notes/readme.txt' in window.solsticeWeb.project.files);
  assert.equal(await page.textContent('.file-tab.active'), 'notes/readme.txt×');
  const afterNew = await projectFiles(page);
  assert.deepEqual(
    Object.keys(afterNew).sort(),
    [...Object.keys(beforeNew), 'notes/readme.txt'].sort(),
  );
  assert.deepEqual(afterNew['notes/readme.txt'], []);
  await newFile('Tower-Plant.yaml');
  assert.match(await waitStatus(page, /only by case/), /New file Tower-Plant\.yaml: /);
  assert.ok('Tower-Plant.yaml' in (await projectFiles(page)));
  console.log('ok new file: unsafe, existing, manifest and clashing names refused, path trimmed');

  // Import: a file named like a folder of the project is refused, the others
  // imported with their date.
  await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
  await page.setInputFiles('#file-input', [
    { name: 'assets', mimeType: 'text/plain', buffer: Buffer.from('x') },
    { name: 'extra.txt', mimeType: 'text/plain', buffer: Buffer.from('y') },
    { name: 'Extra.TXT', mimeType: 'text/plain', buffer: Buffer.from('z') },
  ]);
  assert.match(
    await waitStatus(page, /Not imported/),
    /Not imported: assets and assets\/empty\.txt cannot be both a file and a folder\. Warning: Extra\.TXT differs from extra\.txt only by case/,
  );
  await closeError(page);
  const imported = await page.evaluate(() => {
    const { files, modified } = window.solsticeWeb.project;
    return { assets: 'assets' in files, extra: 'extra.txt' in files, date: modified['extra.txt'] };
  });
  assert.deepEqual(
    { ...imported, date: Number.isFinite(imported.date) },
    {
      assets: false,
      extra: true,
      date: true,
    },
  );
  // A scene that is not UTF-8: said over both editors, until an edit.
  await page.setInputFiles('#file-input', [
    {
      name: 'latin1.yaml',
      mimeType: 'text/yaml',
      buffer: Buffer.from('# été\n- sun: {dni: 1000}\n', 'latin1'),
    },
  ]);
  const notes = ['#encoding-note', '#scene-encoding-note'].map((id) => page.locator(id));
  await notes[0].waitFor();
  assert.match(await notes[0].textContent(), /latin1\.yaml is not in UTF-8/);
  const sceneBefore = await page.inputValue('#scene-select');
  await page.selectOption('#scene-select', 'latin1.yaml');
  await page.click('.layout-switch button[data-focus="scene"]');
  await notes[1].waitFor();
  if (process.env.SAVE_ENCODING_PNG) {
    await page.locator('#scene-editor canvas').waitFor();
    await page.screenshot({ path: process.env.SAVE_ENCODING_PNG });
  }
  await page.click('.layout-switch button[data-focus="both"]');
  await page.evaluate(() =>
    window.solsticeWeb.editor.view.dispatch({ changes: { from: 0, insert: '#' } }),
  );
  await notes[0].waitFor({ state: 'hidden' });
  await page.selectOption('#scene-select', sceneBefore);
  console.log(
    'ok import: clash refused and case warning shown together, other files imported, not UTF-8 told',
  );

  // An example replaces an edited project only once the user agrees, and an
  // untouched one without a question, also after a reload (AUD-22).
  {
    const context = await browser.newContext();
    const fresh = await context.newPage();
    const loaded = () => waitStatus(fresh, /Geometry loaded/);
    const scene = () => fresh.inputValue('#scene-select');
    const edit = (from, to, insert) =>
      fresh.evaluate((changes) => window.solsticeWeb.editor.view.dispatch({ changes }), {
        from,
        to,
        insert,
      });
    const edited = () =>
      fresh.evaluate(() =>
        window.solsticeWeb.editor.view.state.doc.toString().startsWith('# mine'),
      );
    await fresh.goto(url);
    await loaded();
    assert.equal(await chooseExample(fresh, 'beam-down'), false, 'asked for an untouched example');
    await loaded();
    assert.equal(await scene(), 'beam_down.yaml');
    await edit(0, 0, '# mine\n');
    assert.equal(await chooseExample(fresh, 'tower-plant', { accept: false }), true, 'not asked');
    assert.equal(await scene(), 'beam_down.yaml');
    await fresh.reload();
    await loaded();
    assert.equal(await edited(), true, 'edit lost although the user refused');
    assert.equal(await chooseExample(fresh, 'tower-plant'), true, 'not asked after a reload');
    await loaded();
    assert.equal(await scene(), 'tower-plant.yaml');
    await edit(0, 0, '# mine\n');
    await edit(0, 7, '');
    assert.equal(await chooseExample(fresh, 'beam-down'), false, 'asked for an undone edit');
    await loaded();
    await context.close();
    console.log('ok example: asks before it replaces an edited project, and only then');
  }

  // Progress of a long run: the sun positions split into invocations
  // (Solstice prints nothing within one), positions done out of the total,
  // elapsed time and time left; hidden at the end.
  await chooseExample(page, 'heliostat-field');
  await waitStatus(page, /Geometry loaded|Error/);
  await page.fill('#sun', '180,45;90,60;200,30');
  await page.fill('#realisations', '400000');
  await page.fill('#paths', '0');
  await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
  await page.click('#btn-run');
  await page.waitForFunction(
    () =>
      /^[12]\/3 sun positions · \d+:\d\d elapsed · about \d+:\d\d left$/.test(
        document.querySelector('#progress-text').textContent,
      ),
    null,
    { timeout: 120000 },
  );
  assert.equal(await page.locator('#progress').isVisible(), true);
  await waitStatus(page, /Simulation done/);
  assert.equal(await page.locator('#progress').isVisible(), false);
  assert.equal(await page.evaluate(() => window.solsticeWeb.lastSimulation.results.length), 3);
  const invocations = () =>
    page.evaluate(
      () => (document.querySelector('#log').textContent.match(/\$ solstice /g) ?? []).length,
    );
  // Geometry, the first position alone, then the other two in one or two
  // invocations, depending on the time per position of this machine (3 or 4
  // whatever its speed; the sizing rules are unit-tested in progress.test.js).
  assert.ok([3, 4].includes(await invocations()), `${await invocations()} invocations`);
  // Short positions are grouped (AUD-02): 32 positions of 10^4 realisations
  // in fewer than 32 invocations (a few on a usual machine; the bound does
  // not depend on its speed); results in order, one per position.
  const dirs32 = Array.from({ length: 32 }, (_, i) => `${(i * 11) % 360},${20 + (i % 6) * 10}`);
  await page.fill('#sun', dirs32.join(';'));
  await page.fill('#realisations', '10000');
  await page.click('#btn-run');
  await waitStatus(page, /Simulation done/);
  const grouped = (await invocations()) - 1;
  assert.ok(grouped < 32, `${grouped} simulation invocations for 32 short positions`);
  assert.deepEqual(
    await page.evaluate(() =>
      window.solsticeWeb.lastSimulation.results.map((r) => [r.sun.azimuth, r.sun.elevation]),
    ),
    dirs32.map((d) => d.split(',').map(Number)),
  );
  console.log(
    `ok progress: sun positions done, time left; 32 short positions in ${grouped} invocations`,
  );

  // A run is that of the project as it started: an edit in between changes
  // no sun position (AUD-16). Opening an example ends it, and Stop always
  // stops the run in progress (AUD-17).
  await chooseExample(page, 'tower-plant');
  await waitStatus(page, /Geometry loaded/);
  await page.click('.layout-switch button[data-focus="both"]');
  await page.fill('#sun', '180,50;210,50;240,50;270,50');
  await page.fill('#realisations', '300000');
  const running = async () => {
    await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
    await page.click('#btn-run');
  };
  await running();
  await page.waitForFunction(
    (sel) => /position/.test(document.querySelector(sel).textContent),
    STATUS,
  );
  await page.evaluate(() => {
    const { view } = window.solsticeWeb.editor;
    const from = view.state.doc.toString().indexOf('dni: 900');
    view.dispatch({ changes: { from, to: from + 8, insert: 'dni: 450' } });
  });
  await waitStatus(page, /Simulation done/);
  // Results of another state of the project say so, until it is back to it,
  // whether a file or a run option changed (AUD-23).
  const note = (tab) =>
    page.evaluate((id) => {
      const el = document.querySelector(id);
      return el.hidden ? null : [...el.children].map((p) => p.textContent);
    }, `#${tab}-note`);
  const changed = 'The project or the run options have changed since this run.';
  const [ofRun, marked] = await note('results');
  assert.match(ofRun, /^Scene tower-plant\.yaml, run of \d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  assert.equal(marked, changed, 'edited during the run');
  await page.evaluate(() => {
    const { view } = window.solsticeWeb.editor;
    const from = view.state.doc.toString().indexOf('dni: 450');
    view.dispatch({ changes: { from, to: from + 8, insert: 'dni: 900' } });
  });
  assert.equal((await note('results'))[1], '', 'edit undone');
  await page.fill('#extra', '-G 1');
  assert.equal((await note('results'))[1], changed, 'run option edited');
  await page.fill('#extra', '');
  assert.equal((await note('results'))[1], '', 'run option restored');
  await page.click('[data-tab=render]');
  await page.click('#btn-render');
  await waitStatus(page, /Rendering done/);
  assert.deepEqual((await note('render'))[1], '');
  await page.fill('#realisations', '1000');
  assert.equal((await note('render'))[1], '', 'realisations: not used by a rendering');
  await page.fill('#sun', '180,50');
  assert.equal((await note('render'))[1], changed, 'sun edited');
  await page.click('[data-tab=view]');
  const potentials = await page.evaluate(() =>
    window.solsticeWeb.lastSimulation.results.map((r) => r.global.potentialFlux.E),
  );
  assert.deepEqual(potentials, [259200, 259200, 259200, 259200]);
  const ended = () =>
    page.waitForFunction(() => document.querySelector('#btn-stop').disabled, null, {
      timeout: 5000,
    });
  await page.fill('#sun', '180,50;210,50;240,50;270,50');
  await page.fill('#realisations', '100000000');
  await running();
  await page.waitForFunction(
    (sel) => /position/.test(document.querySelector(sel).textContent),
    STATUS,
  );
  await chooseExample(page, 'heliostat-field');
  await ended();
  await waitStatus(page, /Geometry loaded/);
  assert.match(await page.textContent('#log'), /Cancelled: another project was opened/);
  assert.equal(await page.locator('#progress').isVisible(), false);
  // Nothing of the previous project stays (AUD-23).
  assert.deepEqual([await note('results'), await note('render')], [null, null]);
  assert.match(await page.textContent('#results'), /Run a simulation/);
  assert.equal(await page.locator('#render-output canvas').count(), 0);
  assert.equal(await page.evaluate(() => window.solsticeWeb.lastSimulation), null);
  await page.fill('#realisations', '100000000');
  await running();
  await page.waitForFunction(
    (sel) => /Monte Carlo/.test(document.querySelector(sel).textContent),
    STATUS,
  );
  await page.focus('#btn-stop');
  await page.keyboard.press('Enter');
  await waitStatus(page, /Cancelled\./, 5000);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-run', 'focus after Stop');
  await ended();
  // Simulate during the preview of a project just opened: the view is framed
  // on it all the same.
  await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
  await page.evaluate(async () => {
    const select = document.querySelector('#example-select');
    select.value = 'beam-down';
    select.dispatchEvent(new Event('change'));
    while (window.solsticeWeb.project.scene !== 'beam_down.yaml') {
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    document.querySelector('#btn-run').click();
  });
  await waitStatus(page, /Simulation done/);
  const [shownSize, fittedSize] = await page.evaluate(() => {
    const { viewer } = window.solsticeWeb;
    const shown = viewer.sceneSize;
    viewer.fit();
    return [shown, viewer.sceneSize];
  });
  assert.equal(shownSize, fittedSize, 'view not framed on the new project');
  // The flux chosen for the primaries: kept by the next run, not by another scene.
  const runFast = async () => {
    await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
    await page.fill('#realisations', '1000');
    await page.click('#btn-run');
    await waitStatus(page, /Simulation done/);
    return page.inputValue('.primaries-flux');
  };
  await page.click('#result-tabs button[data-tab=results]');
  assert.equal(await page.inputValue('.primaries-flux'), 'absorbedFlux');
  await page.selectOption('.primaries-flux', 'incomingFlux');
  assert.equal(await runFast(), 'incomingFlux');
  await page.selectOption('.primaries-flux', 'absorbedFlux');
  // A transparent target: with the former choice, only zeros.
  await chooseExample(page, 'heliostat-field');
  await waitStatus(page, /Geometry loaded/);
  assert.equal(await runFast(), 'incomingFlux', 'the flux chosen for another scene');
  console.log('ok results: scene and time of the run, marked after an edit, cleared by a project');
  console.log('ok run: an edit during it changes nothing, another project ends it, Stop stops it');

  // -o in Options is refused: the app names the output files it reads back.
  await page.fill('#extra', '-oout.txt');
  await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
  await page.click('#btn-run');
  await page.waitForFunction(
    (sel) => /Options: remove -oout\.txt/.test(document.querySelector(sel).textContent),
    STATUS,
  );
  await closeError(page);
  // Sun options too: the Sun selector owns the positions.
  await page.fill('#extra', '-D 10,20');
  await page.evaluate((sel) => (document.querySelector(sel).textContent = ''), STATUS);
  await page.click('#btn-run');
  await page.waitForFunction(
    (sel) =>
      /Options: remove -D; set the sun positions/.test(document.querySelector(sel).textContent),
    STATUS,
  );
  await closeError(page);
  await page.fill('#extra', '');
  console.log('ok -o and sun options refused in Options');

  // Persistence (AUD-01): a project above the old localStorage quota is
  // saved whole and comes back after a reload; a failed save is shown until
  // a save succeeds again.
  const big = Buffer.alloc(12e6, 7);
  await page.setInputFiles('#file-input', {
    name: 'big.bin',
    mimeType: 'application/octet-stream',
    buffer: big,
  });
  // The import reads the file asynchronously: wait until it is in the
  // project, so that the save checked below includes it.
  await page.waitForFunction(() => 'big.bin' in window.solsticeWeb.project.files);
  await page.fill('#realisations', '7777');
  await page.dispatchEvent('#realisations', 'change');
  // Saved as plain digits, shown with a thousands separator.
  assert.equal(await savedOption(page, 'realisations'), '7777');
  await page.reload();
  await waitStatus(page, /Geometry loaded/);
  assert.equal(
    await page.evaluate(() => window.solsticeWeb.project.files['big.bin']?.length),
    big.length,
  );
  assert.equal(await page.inputValue('#realisations'), '7\u202f777');
  assert.equal(await page.evaluate(() => document.querySelector('#save-state').hidden), true);
  await page.evaluate(() => {
    window.realPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('quota', 'QuotaExceededError');
    };
  });
  await page.fill('#realisations', '8888');
  await page.dispatchEvent('#realisations', 'change');
  assert.match(
    await waitStatus(page, /not saved in this browser/),
    /storage quota exceeded\). Use Save .zip/,
  );
  // The mark is shown (its panel may be hidden by the current layout).
  assert.equal(await page.evaluate(() => document.querySelector('#save-state').hidden), false);
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = window.realPut;
  });
  await page.dispatchEvent('#realisations', 'change');
  await waitStatus(page, /Project saved in this browser again/);
  assert.equal(await page.evaluate(() => document.querySelector('#save-state').hidden), true);
  assert.equal(await savedOption(page, 'realisations'), '8888');
  // Restoring is asynchronous: an option changed before it ends must not
  // save an empty project over the saved one; a saved project that cannot
  // be read is kept, with a warning, and the example opened instead is not
  // saved over it. (IndexedDB reads delayed or failed by a page script.)
  await page.addInitScript(() => {
    const mode = sessionStorage.getItem('restore-mode');
    if (!mode) return;
    const realGet = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (...args) {
      const fake = {};
      if (mode === 'fail') {
        fake.error = new DOMException('disk read failed', 'UnknownError');
        setTimeout(() => fake.onerror?.(), 0);
        return fake;
      }
      const req = realGet.apply(this, args);
      req.onsuccess = () =>
        setTimeout(() => {
          fake.result = req.result;
          fake.onsuccess?.();
        }, 3000);
      req.onerror = () => {
        fake.error = req.error;
        fake.onerror?.();
      };
      return fake;
    };
  });
  const bigSaved = () =>
    page.evaluate(() => window.solsticeWeb.project.files['big.bin']?.length ?? 0);
  await page.evaluate(() => sessionStorage.setItem('restore-mode', 'slow'));
  await page.reload();
  await page.fill('#realisations', '1');
  await page.dispatchEvent('#realisations', 'change');
  await waitStatus(page, /Geometry loaded/);
  assert.equal(await bigSaved(), big.length);
  assert.equal(await page.inputValue('#realisations'), '8\u202f888');
  // …and the next start still finds it.
  await page.evaluate(() => sessionStorage.removeItem('restore-mode'));
  await page.reload();
  await waitStatus(page, /Geometry loaded/);
  assert.equal(await bigSaved(), big.length, 'project lost by a save during the restore');
  await page.evaluate(() => sessionStorage.setItem('restore-mode', 'fail'));
  await page.reload();
  assert.match(
    await waitStatus(page, /Geometry loaded/),
    /could not be read \(disk read failed\)\. It is kept/,
  );
  assert.equal(await page.evaluate(() => document.querySelector('#save-state').hidden), false);
  assert.equal(await bigSaved(), 0); // the first example instead
  await page.fill('#realisations', '2');
  await page.dispatchEvent('#realisations', 'change');
  await page.evaluate(() => sessionStorage.removeItem('restore-mode'));
  await page.reload();
  await waitStatus(page, /Geometry loaded/);
  assert.equal(await bigSaved(), big.length);
  assert.equal(await page.inputValue('#realisations'), '8\u202f888');

  // IndexedDB, and its entry removed.
  const legacyContext = await browser.newContext();
  await legacyContext.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem(
      'solstice-web-project-v1',
      JSON.stringify({
        files: { 'legacy.yaml': btoa('- sun: {dni: 1000}\n'), 'x.bin': btoa('\x00\xff') },
        scene: 'legacy.yaml',
        receivers: '',
        active: 'legacy.yaml',
        realisations: '4242',
      }),
    );
  });
  const legacy = await legacyContext.newPage();
  legacy.on('pageerror', (e) => errors.push(String(e)));
  await legacy.goto(url);
  await legacy.waitForFunction(() => window.solsticeWeb?.project.scene === 'legacy.yaml');
  assert.deepEqual(Object.keys(await projectFiles(legacy)).sort(), ['legacy.yaml', 'x.bin']);
  assert.deepEqual((await projectFiles(legacy))['x.bin'], [0, 255]);
  assert.equal(await legacy.inputValue('#realisations'), '4\u202f242');
  // Nothing to draw in this project: said in the status bar only at the start,
  // where nobody asked for anything; over the page once asked for.
  await legacy.waitForFunction(
    (sel) => /^Error: .*No entity is defined/.test(document.querySelector(sel).textContent),
    STATUS,
  );
  assert.equal(await legacy.locator('#error').isVisible(), false);
  await legacy.click('#btn-run');
  assert.match(await closeError(legacy), /No entity is defined/);
  await legacy.fill('#realisations', '4343');
  await legacy.dispatchEvent('#realisations', 'change');
  assert.equal(await savedOption(legacy, 'realisations'), '4343');
  assert.equal(await legacy.evaluate(() => localStorage.getItem('solstice-web-project-v1')), null);
  await legacyContext.close();
  console.log(
    'ok persistence: 12 MB project kept, failed save shown, slow and failed restores, legacy project migrated',
  );

  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
