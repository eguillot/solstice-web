import { defineConfig } from 'vite';

// Multi-threaded WebAssembly (SharedArrayBuffer) requires cross-origin
// isolation. The dev and preview servers send the headers; on static hosts
// public/coi-serviceworker.js adds them.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  base: './',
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
