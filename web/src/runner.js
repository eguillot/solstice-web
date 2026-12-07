// Main thread side of a Solstice run: spawns a worker per invocation.
import SolsticeWorker from './solstice.worker.js?worker';

export function solsticeModuleUrl() {
  return new URL('solstice/solstice.mjs', document.baseURI).href;
}

const MEMORY_ERROR =
  /out of memory|could not allocate memory|cannot enlarge memory|WebAssembly\.Memory|\bOOM\b/i;

// Memory errors, explained: refused when the module starts (the browser
// grants less than the build asks for: likely on phones and tablets, Q9), or
// exhausted during the run (scene, realisations or threads too large for the
// 4 GB of the build or for the device).
function explain(message, phase) {
  if (!MEMORY_ERROR.test(message)) return message;
  if (phase === 'start') {
    return `${message}\nThe browser refused the memory Solstice needs to start (possible on phones and tablets): try on a computer.`;
  }
  if (phase === 'run') {
    return `${message}\nSolstice ran out of memory during the run: try fewer threads, realisations or paths, or a smaller scene.`;
  }
  return `${message}\nOut of memory: try fewer threads, realisations or paths, a smaller scene, or a computer.`;
}

/**
 * Run solstice once.
 * @param {object} opts
 * @param {Record<string, string|Uint8Array>} opts.files project files
 * @param {string[]} opts.args command line arguments
 * @param {string[]} [opts.outputs] files to read back once solstice exits
 * @param {(stream: 'stdout'|'stderr', line: string) => void} [opts.onLine]
 * @param {string} [opts.stdoutFile] return the standard output as this file
 *   (instead of -o): the "#--- Sun" block headers then come through onBlock
 * @param {(header: string) => void} [opts.onBlock]
 * @returns {{ promise: Promise<{code: number, files: Record<string,string>, elapsed: number}>, cancel: () => void }}
 */
export function runSolstice({
  files,
  args,
  outputs = [],
  onLine = () => {},
  stdoutFile,
  onBlock = () => {},
}) {
  const worker = new SolsticeWorker();
  let settle;
  const promise = new Promise((resolve, reject) => {
    settle = { resolve, reject };
    worker.onmessage = ({ data }) => {
      if (data.type === 'stdout' || data.type === 'stderr') {
        onLine(data.type, data.line);
      } else if (data.type === 'block') {
        onBlock(data.line);
      } else if (data.type === 'exit') {
        worker.terminate();
        resolve(data);
      } else if (data.type === 'error') {
        worker.terminate();
        reject(new Error(explain(data.message, data.phase)));
      }
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(explain(event.message || 'Worker error')));
    };
  });
  // Structured clone copies the buffers: no transfer, the project keeps them.
  worker.postMessage({ moduleUrl: solsticeModuleUrl(), files, args, outputs, stdoutFile });
  return {
    promise,
    cancel: () => {
      worker.terminate();
      settle.reject(Object.assign(new Error('Cancelled'), { cancelled: true }));
    },
  };
}
