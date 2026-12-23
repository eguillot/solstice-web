// Project persistence in the browser (ADR 0011): one record in IndexedDB,
// files kept as bytes (no base64), saves serialized and coalesced, every
// failure reported to the caller. No DOM: the backend is injected, so the
// logic is unit-tested with an in-memory one.

import { fromBase64 } from './bytes.js';

/** The localStorage entry of versions up to 0.2.0 (base64 files, JSON). */
export const LEGACY_KEY = 'solstice-web-project-v1';

const DB_NAME = 'solstice-web';
const DB_STORE = 'projects';
const RECORD_KEY = 'current';

/**
 * A project as saved: `{ files: {path: Uint8Array}, scene, receivers, active,
 * options: {runOption: string} }`.
 */
export function projectRecord({ files, scene, receivers, active, modified }, options) {
  return {
    version: RECORD_VERSION,
    files: { ...files },
    // Last-modified times (ms) of imported files, for input checksums.
    modified: { ...modified },
    scene: scene ?? '',
    receivers: receivers ?? '',
    active: active ?? '',
    options: { ...options },
  };
}

/**
 * The project of the legacy localStorage entry, as a record, or null when
 * there is none or it cannot be read. Run options were stored next to the
 * files, at the top level.
 */
export function decodeLegacyProject(json) {
  if (typeof json !== 'string') return null;
  try {
    const { files, scene, receivers, active, ...options } = JSON.parse(json);
    if (!files || typeof files !== 'object' || !Object.keys(files).length) return null;
    const bytes = {};
    for (const [name, b64] of Object.entries(files)) {
      bytes[name] = fromBase64(b64);
    }
    const strings = Object.fromEntries(
      Object.entries(options).filter(([, value]) => typeof value === 'string'),
    );
    return projectRecord({ files: bytes, scene, receivers, active }, strings);
  } catch {
    return null;
  }
}

/** Version of the record format; a record of another version is not read. */
export const RECORD_VERSION = 1;

/** Whether a record holds at least one file. */
const hasFiles = (record) =>
  Boolean(record?.files && typeof record.files === 'object' && Object.keys(record.files).length);

/** Check a stored record: a broken one, or of another version, is no project. */
function validRecord(record) {
  return (
    record &&
    typeof record === 'object' &&
    record.version === RECORD_VERSION &&
    record.files &&
    typeof record.files === 'object' &&
    Object.keys(record.files).length > 0 &&
    Object.values(record.files).every((f) => f instanceof Uint8Array)
  );
}

/**
 * The project store.
 *
 * backend: `{ get(): Promise<record|undefined>, has(): Promise<boolean>,
 * put(record): Promise }` (indexedDbBackend() in the browser). legacy: `{ read(): string|null,
 * remove() }`, the localStorage entry of older versions, migrated on the
 * first load and removed once a save succeeds.
 *
 * save() returns at once; the record is written after the save in progress,
 * if any, and a burst of saves writes only the last one. A record without
 * files is never written: it would replace a project by nothing (the caller
 * may still be restoring it). onSaved(error) runs after each write: error is
 * null on success.
 *
 * saveNow(record) is for a page being left: written at once, without waiting
 * for the save in progress (the backend keeps the order of its writes).
 * Without a record, the one waiting, if any.
 *
 * load() and has() reject when the backend cannot be read, as opposed to
 * holding no project: the caller must not then save over the record.
 */
export function createProjectStore({ backend, legacy = null, onSaved = () => {} }) {
  let pending = null; // record waiting for the write in progress
  let writing = null; // promise of the write in progress
  let legacyRemoved = false;

  async function write(record) {
    let error = null;
    try {
      await backend.put(record);
      if (legacy && !legacyRemoved) {
        legacyRemoved = true;
        try {
          legacy.remove();
        } catch {
          /* nothing to free */
        }
      }
    } catch (err) {
      error = err instanceof Error ? err : new Error(String(err));
    }
    onSaved(error);
  }

  async function drain() {
    while (pending) {
      const record = pending;
      pending = null;
      await write(record);
    }
    writing = null;
  }

  return {
    /** The saved project (record), the legacy one, or null. */
    async load() {
      const record = await backend.get();
      if (record && typeof record === 'object' && record.version !== RECORD_VERSION) {
        // Written by another version of the app: not read, and not replaced.
        throw new Error(`project saved in an unknown format (version ${record.version})`);
      }
      if (validRecord(record)) return record;
      return legacy ? decodeLegacyProject(legacy.read()) : null;
    },
    /** Whether a project is saved, without reading its files. */
    async has() {
      if (await backend.has()) return true;
      return legacy ? legacy.read() !== null : false;
    },
    save(record) {
      if (!hasFiles(record)) return writing ?? Promise.resolve();
      pending = record;
      if (!writing) writing = drain();
      return writing;
    },
    saveNow(record = pending) {
      pending = null;
      if (!hasFiles(record)) return writing ?? Promise.resolve();
      const both = Promise.all([writing, write(record)]).then(() => {
        if (writing === both) writing = null;
        if (pending && !writing) writing = drain();
      });
      writing = both;
      return both;
    },
    /** Resolves once every save requested so far is written (or failed). */
    flush() {
      return writing ?? Promise.resolve();
    },
  };
}

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** The IndexedDB backend (opened on first use; rejects where unavailable). */
export function indexedDbBackend(idb = globalThis.indexedDB) {
  let db = null;
  const open = () => {
    if (!db) {
      db = new Promise((resolve, reject) => {
        if (!idb) {
          reject(new Error('IndexedDB is not available'));
          return;
        }
        const req = idb.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE);
        req.onsuccess = () => {
          // Let a newer version of the app upgrade the database while this
          // tab is open, instead of blocking it.
          req.result.onversionchange = () => {
            req.result.close();
            db = null;
          };
          resolve(req.result);
        };
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('IndexedDB is blocked by another tab'));
      });
      db.catch(() => {
        db = null; // retry on the next call
      });
    }
    return db;
  };
  const transaction = async (mode, fn) => {
    const store = (await open()).transaction(DB_STORE, mode).objectStore(DB_STORE);
    return fn(store);
  };
  return {
    get: () => transaction('readonly', (store) => request(store.get(RECORD_KEY))),
    has: async () =>
      (await transaction('readonly', (store) => request(store.count(RECORD_KEY)))) > 0,
    put: (record) =>
      transaction('readwrite', (store) => {
        const tx = store.transaction;
        store.put(record, RECORD_KEY);
        // Now, not once the page has seen the request succeed: a page being
        // left never does, and its last save would be aborted.
        tx.commit?.();
        // Resolved when committed: a quota error surfaces on the transaction.
        return new Promise((resolve, reject) => {
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error ?? new Error('save aborted'));
          tx.onerror = () => reject(tx.error);
        });
      }),
  };
}

/** The localStorage entry of older versions. */
export function legacyLocalStorage(storage = globalThis.localStorage) {
  return {
    read: () => {
      try {
        return storage?.getItem(LEGACY_KEY) ?? null;
      } catch {
        return null;
      }
    },
    remove: () => storage?.removeItem(LEGACY_KEY),
  };
}
