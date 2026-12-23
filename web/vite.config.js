import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { buildInfo } from './build-info.mjs';

// Multi-threaded WebAssembly (SharedArrayBuffer) requires cross-origin
// isolation. The dev and preview servers send the headers; on static hosts
// public/coi-serviceworker.js adds them.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

// The notices of what solstice-gui bundles (React, three.js…), published with
// the app (ADR 0012): its minified code does not hold them.
const sceneEditorLicenses = {
  name: 'scene-editor-licenses',
  apply: 'build',
  generateBundle() {
    const file = new URL('node_modules/solstice-gui/THIRD_PARTY_LICENSES.txt', import.meta.url);
    this.emitFile({
      type: 'asset',
      fileName: 'THIRD_PARTY_NOTICES-solstice-gui.txt',
      source: readFileSync(file, 'utf8'),
    });
  },
};

export default defineConfig({
  plugins: [sceneEditorLicenses],
  base: './',
  // Version, commit, Solstice revision of this build (provenance.js, AUD-03).
  define: { __BUILD_INFO__: JSON.stringify(buildInfo()) },
  server: { headers: isolation },
  preview: { headers: isolation },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1024,
    rollupOptions: {
      output: {
        // Libraries in their own chunks: loaded in parallel, cached across
        // releases of the app.
        manualChunks: (id) =>
          /node_modules\/(@codemirror|@lezer|crelt|style-mod|w3c-keyname)\//.test(id)
            ? 'codemirror'
            : /node_modules\/three\//.test(id)
              ? 'three'
              : undefined,
      },
    },
  },
  assetsInclude: ['**/*.yaml', '**/*.stl'],
});
