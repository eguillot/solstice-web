// Main thread side of a Solstice run: spawns a worker per invocation.
import SolsticeWorker from './solstice.worker.js?worker';

export function solsticeModuleUrl() {
  return new URL('solstice/solstice.mjs', document.baseURI).href;
}

/**
 * Run solstice once.
 * @param {object} opts
 * @param {Record<string, string|Uint8Array>} opts.files project files
 * @param {string[]} opts.args command line arguments
 * @param {string[]} [opts.outputs] files to read back once solstice exits
 * @param {(stream: 'stdout'|'stderr', line: string) => void} [opts.onLine]
 * @returns {{ promise: Promise<{code: number, files: Record<string,string>, elapsed: number}>, cancel: () => void }}
 */
export function runSolstice({ files, args, outputs = [], onLine = () => {} }) {
  const worker = new SolsticeWorker();
  let settle;
  const promise = new Promise((resolve, reject) => {
    settle = { resolve, reject };
    worker.onmessage = ({ data }) => {
      if (data.type === 'stdout' || data.type === 'stderr') {
        onLine(data.type, data.line);
      } else if (data.type === 'exit') {
        worker.terminate();
        resolve(data);
      } else if (data.type === 'error') {
        worker.terminate();
        reject(new Error(data.message));
      }
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message || 'Worker error'));
    };
  });
  // Structured clone copies the buffers: no transfer, the project keeps them.
  worker.postMessage({ moduleUrl: solsticeModuleUrl(), files, args, outputs });
  return {
    promise,
    cancel: () => {
      worker.terminate();
      settle.reject(Object.assign(new Error('Interrompu'), { cancelled: true }));
    },
  };
}
