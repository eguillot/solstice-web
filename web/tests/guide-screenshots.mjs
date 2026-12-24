// Screenshots of the user guide and the README (docs/images/guide-*.png),
// taken on the production build: `npm run build` on a commit without local
// changes (the top bar shows it), then `npm run screenshots`. Look at them
// before committing. Same variable as the e2e test: CHROMIUM_PATH.
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { preview } from 'vite';

const out = (name) => fileURLToPath(new URL(`../../docs/images/${name}.png`, import.meta.url));
const server = await preview({ preview: { port: 0, open: false }, logLevel: 'warn' });
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);

try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 860 },
    deviceScaleFactor: 2,
  });
  const status = (text) =>
    page.waitForFunction((t) => document.querySelector('#status').textContent.includes(t), text, {
      timeout: 120000,
    });
  const layout = (focus) => page.click(`.layout-switch button[data-focus="${focus}"]`);

  // The first visit opens the tower plant example.
  await page.goto(server.resolvedUrls.local[0]);
  await status('Geometry loaded');
  await page.fill('#realisations', '1000000');
  await page.fill('#paths', '40');
  await page.click('#btn-run');
  await status('Simulation done');
  await page.screenshot({ path: out('guide-simulate') });

  await layout('run');
  await page.click('[data-tab=results]');
  await page.setViewportSize({ width: 1440, height: 1080 });
  await page.screenshot({ path: out('guide-results') });

  await page.setViewportSize({ width: 1440, height: 860 });
  await layout('scene');
  await page.locator('#scene-editor .sg-tree__label', { hasText: 'H01' }).click();
  await page.waitForTimeout(1000); // its 3D view is drawn
  await page.screenshot({ path: out('guide-scene-editor') });
} finally {
  await browser.close();
  server.httpServer.closeAllConnections();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
