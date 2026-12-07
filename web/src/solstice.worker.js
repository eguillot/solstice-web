// Web Worker running one Solstice invocation.
//
// Each run gets a fresh worker and a fresh WebAssembly instance: Solstice is a
// command line program whose runtime exits at the end of main(). The worker
// writes the project files to the in-memory file system, runs solstice with
// the requested arguments and sends back stdout/stderr lines and the
// requested output files. The Solstice module itself spawns the OpenMP and
// Embree threads as nested workers (pthreads over SharedArrayBuffer).

const WORKDIR = '/project';

function mkdirs(FS, filePath) {
  const parts = filePath.split('/').slice(0, -1);
  let dir = '';
  for (const part of parts) {
    if (!part) continue;
    dir += `/${part}`;
    try {
      FS.mkdir(dir);
    } catch {
      /* exists */
    }
  }
}

self.onmessage = async ({ data }) => {
  const { moduleUrl, files, args, outputs, stdoutFile } = data;
  // With stdoutFile, the standard output is the result file (what -o would
  // write): kept here, returned at exit, and only the "#--- Sun" block headers
  // are posted, as progress (Solstice writes one when it starts a sun
  // direction or time).
  const stdout = [];
  const post = (msg) => self.postMessage(msg);
  // 'start' until the module is instantiated (its memory allocated), then
  // 'run': tells a refused memory from one exhausted by the run.
  let phase = 'start';
  try {
    const { default: createSolstice } = await import(/* @vite-ignore */ moduleUrl);
    let module = null;
    const started = performance.now();
    await createSolstice({
      arguments: args,
      print: stdoutFile
        ? (line) => {
            stdout.push(line);
            if (line.startsWith('#--- Sun')) post({ type: 'block', line });
          }
        : (line) => post({ type: 'stdout', line }),
      printErr: (line) => post({ type: 'stderr', line }),
      preRun: [
        (Module) => {
          phase = 'run';
          module = Module;
          const { FS } = Module;
          FS.mkdir(WORKDIR);
          for (const [name, content] of Object.entries(files)) {
            const target = `${WORKDIR}/${name}`;
            mkdirs(FS, target);
            FS.writeFile(target, content);
          }
          FS.chdir(WORKDIR);
        },
      ],
      onExit: (code) => {
        const result = {};
        for (const name of outputs) {
          try {
            result[name] = module.FS.readFile(`${WORKDIR}/${name}`, { encoding: 'utf8' });
          } catch {
            /* not produced */
          }
        }
        if (stdoutFile) result[stdoutFile] = stdout.length ? `${stdout.join('\n')}\n` : '';
        post({ type: 'exit', code, files: result, elapsed: performance.now() - started });
      },
      onAbort: (what) => post({ type: 'error', message: `Abort: ${what}`, phase }),
    });
  } catch (err) {
    // An exit() call surfaces as an ExitStatus exception in some code paths.
    if (err && err.name === 'ExitStatus') return;
    post({ type: 'error', message: String(err?.stack ?? err), phase });
  }
};
