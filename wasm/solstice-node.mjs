#!/usr/bin/env node
// Run the WebAssembly build of Solstice from the command line with Node.js.
//
//   node wasm/solstice-node.mjs [solstice options] file.yaml
//
// The current working directory is mounted in the virtual file system so that
// relative paths (input, receivers, STL files, -o output) behave as with the
// native binary. Used by the test suite to check the WebAssembly build
// against the upstream reference results.
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const modulePath =
  process.env.SOLSTICE_WASM_MODULE ??
  path.join(here, '..', 'web', 'public', 'solstice', 'solstice.mjs');
const { default: createSolstice } = await import(pathToFileURL(modulePath).href);

// Ignore EPIPE when the output is piped into e.g. head.
process.stdout.on('error', (err) => {
  if (err.code === 'EPIPE') process.exit(0);
  throw err;
});

const cwd = process.cwd();
const mountPoint = '/host';

// Host absolute paths live under the mount point in the virtual file system.
const args = process.argv.slice(2).map((arg) => (arg.startsWith('/') ? mountPoint + arg : arg));

await createSolstice({
  arguments: args,
  noExitRuntime: false,
  print: (line) => process.stdout.write(`${line}\n`),
  printErr: (line) => process.stderr.write(`${line}\n`),
  preRun: [
    (Module) => {
      // Mount the host root and move into the current directory, so that both
      // relative and absolute host paths resolve.
      Module.FS.mkdir(mountPoint);
      Module.FS.mount(Module.NODEFS, { root: '/' }, mountPoint);
      Module.FS.chdir(path.posix.join(mountPoint, cwd));
    },
  ],
  onExit: (code) => process.exit(code),
});
