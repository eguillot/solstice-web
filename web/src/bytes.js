// Byte helpers shared by share links, zip files and the legacy storage
// migration (AUD-13). Pure, no DOM: they run in browsers and Node.js.

/** Base64 (standard alphabet, padded) of bytes. */
export function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

/** Bytes of a base64 text; throws on invalid characters. */
export function fromBase64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/**
 * Run bytes through a (de)compression stream. Stops and throws `tooLarge()`
 * as soon as the output exceeds `limit` bytes, so that crafted input cannot
 * exhaust the tab's memory.
 */
export async function pipe(
  bytes,
  stream,
  { limit = Infinity, tooLarge = () => new Error(`output larger than ${limit} bytes`) } = {},
) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw tooLarge();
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
