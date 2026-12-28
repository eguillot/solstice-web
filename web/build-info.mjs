// Build information injected into the app by vite.config.js (`__BUILD_INFO__`,
// AUD-03): the app version, its git commit, and the Solstice revision and
// emsdk version pinned in wasm/build.sh. Read at build time only; each field
// is null when its source is missing (no git, no wasm build).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => {
  try {
    return readFileSync(new URL(path, root), 'utf8');
  } catch {
    return null;
  }
};
const git = (...args) => {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
};

export function buildInfo({ date = new Date() } = {}) {
  const app = JSON.parse(read('web/package.json')).version;
  const sceneEditor = read('web/node_modules/solstice-gui/package.json');
  const commit = git('rev-parse', 'HEAD');
  // Tracked files changed since the commit: the build is not that commit.
  const dirty = commit !== null && git('status', '--porcelain', '--untracked-files=no') !== '';
  // Commits since the tag of this version (vX.Y.Z), when the tags are fetched:
  // 0 for a release build.
  const describe = git('describe', '--tags', '--long', '--match', `v${app}`);
  const since = describe?.match(/-(\d+)-g[0-9a-f]+$/)?.[1];
  const buildSh = read('wasm/build.sh') ?? '';
  const solsticeCommit =
    buildSh.match(/^fetch solstice\s+\S+\s+([0-9a-f]{40})(?:\s+\S+)?\s*$/m)?.[1] ?? null;
  const emsdk =
    read('web/public/solstice/EMSDK_VERSION')?.trim() ||
    buildSh.match(/^EMSDK_VERSION=(\S+)$/m)?.[1] ||
    null;
  // The Solstice version of the pinned sources (config.mk), once fetched by build.sh.
  const config = read('wasm/.work/src/solstice/config.mk') ?? '';
  const part = (name) => config.match(new RegExp(`^VERSION_${name}\\s*=\\s*(\\d+)`, 'm'))?.[1];
  const solsticeVersion =
    part('MAJOR') && part('MINOR') && part('PATCH')
      ? `${part('MAJOR')}.${part('MINOR')}.${part('PATCH')}`
      : null;
  return {
    app,
    commit,
    commitsSinceTag: since === undefined ? null : Number(since),
    dirty,
    date: date.toISOString().replace(/\.\d+Z$/, 'Z'),
    solstice: { version: solsticeVersion, commit: solsticeCommit },
    emsdk,
    gui: sceneEditor && JSON.parse(sceneEditor).version,
  };
}
