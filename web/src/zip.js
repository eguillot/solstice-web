// Minimal ZIP archives (PKWARE APPNOTE 6.3): write and read the files of a
// project, with the browsers' own deflate (CompressionStream 'deflate-raw'),
// no dependency. Pure, no DOM: runs in browsers and Node.js.
//
// Supported: stored (0) and deflated (8) entries, UTF-8 names, CRC-32
// checked. Not supported (clear error): ZIP64, encryption, multi-disk
// archives, other compression methods.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** CRC-32 (ISO-HDLC, the ZIP one) of bytes. */
export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Run bytes through a (de)compression stream; stop above `limit` output bytes. */
async function pipe(bytes, stream, limit = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error('zip entry larger than declared');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

// MS-DOS date and time of a Date (local fields, as zip tools do); 1980 at least.
function dosDateTime(date) {
  const year = Math.max(date.getFullYear(), 1980);
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    day: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/**
 * ZIP archive of `entries` ([{ name, bytes }], names with "/" separators).
 * Entries are deflated unless that does not make them smaller.
 * @returns {Promise<Uint8Array>}
 */
export async function createZip(entries, { date = new Date() } = {}) {
  const encoder = new TextEncoder();
  const { time, day } = dosDateTime(date);
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, bytes } of entries) {
    const nameBytes = encoder.encode(name);
    const deflated = await pipe(bytes, new CompressionStream('deflate-raw'));
    const stored = deflated.length >= bytes.length;
    const data = stored ? bytes : deflated;
    const crc = crc32(bytes);
    if (bytes.length > 0xfffffffe || offset > 0xfffffffe) {
      throw new Error('project too large for a zip file (4 GB)');
    }
    // Fields shared by the local and the central headers, from "version
    // needed" to the name length.
    const common = new DataView(new ArrayBuffer(26));
    common.setUint16(0, 20, true); // version needed: 2.0 (deflate)
    common.setUint16(2, 0x0800, true); // flags: UTF-8 names
    common.setUint16(4, stored ? 0 : 8, true);
    common.setUint16(6, time, true);
    common.setUint16(8, day, true);
    common.setUint32(10, crc, true);
    common.setUint32(14, data.length, true);
    common.setUint32(18, bytes.length, true);
    common.setUint16(22, nameBytes.length, true);
    common.setUint16(24, 0, true); // extra field length

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    local.set(new Uint8Array(common.buffer), 4);
    local.set(nameBytes, 30);
    locals.push(local, data);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, (3 << 8) | 20, true); // made by: Unix, 2.0
    central.set(new Uint8Array(common.buffer), 6);
    // comment length, disk, internal attributes: 0
    cv.setUint32(38, 0o100644 << 16, true); // external attributes: rw-r--r--
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centrals.push(central);

    offset += local.length + data.length;
  }
  const centralSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  if (entries.length > 0xfffe) throw new Error('too many files for a zip file');

  const parts = [...locals, ...centrals, end];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/**
 * Files of a ZIP archive: [{ name, bytes }], directories left out.
 * `maxBytes` caps the total uncompressed size (a crafted archive cannot
 * exhaust the tab's memory).
 */
export async function readZip(bytes, { maxBytes = 256 * 1024 * 1024 } = {}) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // End of central directory: the last signature within the 64 kB comment.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('not a zip file');
  if (view.getUint16(eocd + 4, true) !== 0 || view.getUint16(eocd + 6, true) !== 0) {
    throw new Error('multi-disk zip files are not supported');
  }
  const count = view.getUint16(eocd + 10, true);
  let at = view.getUint32(eocd + 16, true);
  if (count === 0xffff || at === 0xffffffff) throw new Error('ZIP64 files are not supported');

  const decoder = new TextDecoder();
  const corrupt = (what) => new Error(`corrupt zip file (${what})`);
  const names = new Set();
  const files = [];
  let total = 0;
  for (let k = 0; k < count; k += 1) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) {
      throw corrupt('central directory');
    }
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const compressedSize = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const localAt = view.getUint32(at + 42, true);
    // Names: UTF-8 (flag 11) or, from older tools, usually ASCII anyway.
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + extraLength + commentLength;
    if (name.endsWith('/')) continue; // directory
    if (flags & 1) throw new Error(`${name}: encrypted zip entries are not supported`);
    if (size === 0xffffffff || compressedSize === 0xffffffff || localAt === 0xffffffff) {
      throw new Error('ZIP64 files are not supported');
    }
    total += size;
    if (total > maxBytes) {
      throw new Error(`zip file expands beyond ${Math.round(maxBytes / 1048576)} MB`);
    }
    if (names.has(name)) throw new Error(`duplicate entry ${JSON.stringify(name)} in the zip`);
    names.add(name);
    if (localAt + 30 > bytes.length || view.getUint32(localAt, true) !== 0x04034b50) {
      throw corrupt(name);
    }
    const dataAt =
      localAt + 30 + view.getUint16(localAt + 26, true) + view.getUint16(localAt + 28, true);
    if (dataAt + compressedSize > bytes.length) throw corrupt(`${name}: truncated`);
    const data = bytes.subarray(dataAt, dataAt + compressedSize);
    let content;
    if (method === 0) content = data.slice();
    else if (method === 8) {
      try {
        content = await pipe(data, new DecompressionStream('deflate-raw'), size);
      } catch {
        throw corrupt(`${name}: invalid compressed data`);
      }
    } else throw new Error(`${name}: compression method ${method} is not supported`);
    if (content.length !== size || crc32(content) !== crc) {
      throw corrupt(`${name}: size or CRC mismatch`);
    }
    files.push({ name, bytes: content });
  }
  return files;
}
