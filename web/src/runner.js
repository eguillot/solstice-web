// Main thread side of a Solstice run: spawns a worker per invocation.
import SolsticeWorker from './solstice.worker.js?worker';

export function solsticeModuleUrl() {
  return new URL('solstice/solstice.mjs', document.baseURI).href;
}

// The browser refusing the WebAssembly memory (shared, up to 4 GB): likely on
// phones and tablets, whose browsers grant pages less memory.
function explain(message) {
  if (!/out of memory|could not allocate memory|WebAssembly\.Memory/i.test(message)) return message;
  return `${message}\nThe browser refused the memory Solstice needs (possible on phones and tablets): try a smaller scene, or a computer.`;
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
        reject(new Error(explain(data.message)));
      }
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(explain(event.message || 'Worker error')));
    };
  });
  // Structured clone copies the buffers: no transfer, the project keeps them.
  worker.postMessage({ moduleUrl: solsticeModuleUrl(), files, args, outputs });
  return {
    promise,
    cancel: () => {
      worker.terminate();
      settle.reject(Object.assign(new Error('Cancelled'), { cancelled: true }));
    },
  };
}
